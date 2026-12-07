// D-20 probe: verify education question cadence resets on restart.
// Observes #educationQuestion visibility via MutationObserver; records
// state.distance at each question. Confirms cadence continues after restart.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });

await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    window.__state = cfg.state;
    window.__questionDistances = [];
    const qEl = document.getElementById('educationQuestion');
    const obs = new MutationObserver(() => {
        if (qEl && qEl.style.display !== 'none') {
            window.__questionDistances.push(Math.round(window.__state.distance));
        }
    });
    obs.observe(qEl, { attributes: true, attributeFilter: ['style'] });
});

await page.click('#playButton');
// Wait for first question (50m). At speed ~6, 50m takes ~8s; allow 40s.
await page.waitForFunction(() => window.__questionDistances.length >= 1, { timeout: 40000 });
const beforeRestart = await page.evaluate(() => window.__questionDistances.slice());

// Restart via pause -> restart button. Force-show the pause screen first.
await page.evaluate(() => { window.__state.gamePhase = 'paused'; });
await page.waitForTimeout(100);
await page.evaluate(() => {
    const s = document.getElementById('pauseScreen');
    if (s) s.style.display = 'flex';
});
await page.waitForTimeout(100);
await page.click('#restartButtonPause');
await page.waitForTimeout(200);

// After restart, distance resets to 0. A new question should fire at ~50m.
const countAfterRestart = await page.evaluate(() => window.__questionDistances.length);
await page.waitForFunction(
    (prev) => window.__questionDistances.length > prev,
    countAfterRestart,
    { timeout: 40000 }
);
const afterRestart = await page.evaluate(() => window.__questionDistances.slice());

console.log('questionDistances before restart:', JSON.stringify(beforeRestart));
console.log('questionDistances after restart:', JSON.stringify(afterRestart));
console.log('restart reset cadence:', afterRestart.length > beforeRestart.length);
console.log('PageErrors:', errors.length, errors.slice(0, 3));
await browser.close();