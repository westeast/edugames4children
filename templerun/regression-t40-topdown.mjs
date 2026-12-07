// T-40: top-down + side view of track around player for visual road-continuity evidence.
// Uses state.distance (canonical since FIX D-28; state.playerZ was removed).
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const OUT = 'C:/Users/admin/git/edugames4children/docs/evidence-t40/';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });
await page.click('#playButton');
await page.waitForTimeout(8000); // let track generate ahead

// Freeze loop so debug camera survives
await page.evaluate(() => { window.__state.gamePhase = 'paused'; });
await page.waitForTimeout(200);

await page.evaluate(async () => {
    const eng = await import('./js/engine.js');
    const trk = await import('./js/track.js');
    const s = window.__state;
    const cam = eng.getCamera();
    const p = trk.getWorldPositionAt(s.distance);
    cam.position.set(p.x, 80, p.z + 0.01);   // top-down
    cam.setTarget(new window.BABYLON.Vector3(p.x, 0, p.z));
});
await page.waitForTimeout(300);
await page.screenshot({ path: OUT + '11-topdown-continuity.png' });

await page.evaluate(async () => {
    const eng = await import('./js/engine.js');
    const trk = await import('./js/track.js');
    const s = window.__state;
    const cam = eng.getCamera();
    const p = trk.getWorldPositionAt(s.distance);
    cam.position.set(p.x + 40, 6, p.z);      // side view
    cam.setTarget(new window.BABYLON.Vector3(p.x, 0, p.z));
});
await page.waitForTimeout(300);
await page.screenshot({ path: OUT + '12-side-continuity.png' });

console.log('PageErrors:', errors.length);
await browser.close();