// D-18 probe: verify keyboard Esc/P resumes from PAUSED.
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
});

await page.click('#playButton');
await page.waitForTimeout(1500);

const phase = () => page.evaluate(() => window.__state.gamePhase);

const results = [];
async function testKey(key, label) {
    // ensure PLAYING first
    await page.evaluate(() => { window.__state.gamePhase = 'playing'; });
    await page.waitForTimeout(100);
    // pause via keyboard
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
    const afterPause = await phase();
    // resume via same keyboard key
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
    const afterResume = await phase();
    results.push({ label, key, afterPause, afterResume, ok: afterPause === 'paused' && afterResume === 'playing' });
}

await testKey('Escape', 'Esc');
await testKey('KeyP', 'P');

console.log(JSON.stringify(results, null, 1));
console.log('PageErrors:', errors.length, errors.slice(0, 3));
await browser.close();