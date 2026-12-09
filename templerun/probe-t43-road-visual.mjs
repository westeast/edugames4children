// T-43: capture player-visible road discontinuity screenshots (analysis round, no game code changes).
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });
await page.click('#playButton');
await page.waitForTimeout(4000);
const shots = [];
for (const waitMs of [3000, 4000, 4000, 4000]) {
    await page.waitForTimeout(waitMs);
    const st = await page.evaluate(() => {
        const s = window.__state;
        return { phase: s.gamePhase, distance: +s.distance.toFixed(1), pieces: s.trackPieces.length };
    });
    const file = `../docs/evidence-t43/t43-road-d${Math.round(st.distance)}.png`;
    await page.screenshot({ path: file });
    shots.push({ ...st, file });
    console.log(JSON.stringify(st));
}
console.log('PAGEERRORS', errs.length, errs.slice(0, 3));
await browser.close();