// Baseline audit: load Temple Run, capture console errors, simulate play, measure FPS.
// Usage: node audit-baseline.mjs [url]
import { chromium } from 'playwright';

const URL = process.argv[2] || 'http://localhost:8765/templerun/index.html';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const consoleMsgs = [];
const pageErrors = [];
page.on('console', m => consoleMsgs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', e => pageErrors.push(String(e)));

await page.goto(URL, { waitUntil: 'load' });

// Wait for menu to appear (game init loads GLB assets)
try {
    await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
    console.log('MENU: visible');
} catch {
    console.log('MENU: NOT visible after 60s');
}

// FPS probe helper injected into page
await page.evaluate(() => {
    window.__fps = { frames: 0, start: performance.now() };
    const loop = () => { window.__fps.frames++; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
});

// Start game
await page.click('#playButton');
await page.waitForTimeout(1000);

// Simulate play: random inputs for 20s, sample state
const samples = [];
const t0 = Date.now();
let inputs = 0;
while (Date.now() - t0 < 20000) {
    const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    await page.keyboard.press(keys[Math.floor(Math.random() * keys.length)]);
    inputs++;
    await page.waitForTimeout(400);
    const s = await page.evaluate(() => {
        const st = window.__state || null;
        return {
            phase: document.getElementById('gameOverScreen')?.style.display,
            score: document.getElementById('hudScore')?.textContent,
            coins: document.getElementById('hudCoins')?.textContent,
            dist: document.getElementById('hudDistance')?.textContent,
        };
    });
    samples.push(s);
    // Check game over
    const over = await page.evaluate(() => document.getElementById('gameOverScreen')?.style.display === 'flex');
    if (over) { console.log('GAME OVER reached at input', inputs); break; }
}

const fps = await page.evaluate(() => {
    const el = window.__fps;
    return (el.frames / ((performance.now() - el.start) / 1000)).toFixed(1);
});

await page.screenshot({ path: 'templerun/audit-baseline.png' });

console.log('--- FPS:', fps);
console.log('--- inputs:', inputs);
console.log('--- last samples:', JSON.stringify(samples.slice(-3)));
console.log('--- pageErrors:', pageErrors.length);
pageErrors.slice(0, 10).forEach(e => console.log('  ERR:', e));
const warns = consoleMsgs.filter(m => m.startsWith('[error]') || m.startsWith('[warning]'));
console.log('--- console errors/warnings:', warns.length);
warns.slice(0, 20).forEach(m => console.log('  ', m.slice(0, 200)));
const logs = consoleMsgs.filter(m => m.includes('Track pieces loaded') || m.includes('initialized') || m.includes('loaded'));
console.log('--- load logs:');
logs.slice(0, 15).forEach(m => console.log('  ', m.slice(0, 200)));

await browser.close();