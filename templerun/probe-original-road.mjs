// T-44 ground truth: run the ORIGINAL game (old/index.html) and screenshot its road.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:8765/templerun/old/index.html', { waitUntil: 'load' });
await page.waitForTimeout(8000);
// Dump clickable UI so we can start the run
const ui = await page.evaluate(() => {
    const els = [...document.querySelectorAll('button, [class*=play], [id*=play], [class*=start], [id*=start]')];
    return els.slice(0, 20).map(e => ({ tag: e.tagName, id: e.id, cls: String(e.className).slice(0, 60), txt: (e.textContent || '').trim().slice(0, 30) }));
});
console.log('UI', JSON.stringify(ui));
await page.screenshot({ path: '../docs/evidence-original/orig-0.png' });
// Try common start interactions
for (const sel of ['#playButton', 'button', '[class*=play]']) {
    try { await page.click(sel, { timeout: 3000 }); break; } catch (e) { /* next */ }
}
for (let i = 1; i <= 4; i++) {
    await page.waitForTimeout(4000);
    await page.screenshot({ path: `../docs/evidence-original/orig-${i}.png` });
}
console.log('PAGEERRORS', errs.length, errs.slice(0, 3));
await browser.close();