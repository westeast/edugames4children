// T-38: top-down + side views of the track around the player, to visually confirm continuity.
import { chromium } from 'playwright';
const OUT = 'C:/Users/admin/git/edugames4children/docs/evidence-t37';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
page.on('pageerror', e => console.log('PAGEERR', String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });
await page.click('#playButton');
await page.waitForTimeout(6000);
// Freeze the game loop (PAUSED skips updateCamera) so our debug camera survives.
await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    window.__state.gamePhase = cfg.GAME_PHASE.PAUSED;
});
await page.waitForTimeout(200);
await page.evaluate(async () => {
    const eng = await import('./js/engine.js');
    const trk = await import('./js/track.js');
    const s = window.__state;
    const cam = eng.getCamera();
    const p = trk.getWorldPositionAt(s.playerZ);
    cam.position.set(p.x, 60, p.z);          // top-down
    cam.setTarget(new window.BABYLON.Vector3(p.x, 0, p.z));
});
await page.waitForTimeout(150);
await page.screenshot({ path: OUT + '/view-topdown.png' });
await page.evaluate(async () => {
    const eng = await import('./js/engine.js');
    const trk = await import('./js/track.js');
    const s = window.__state;
    const cam = eng.getCamera();
    const p = trk.getWorldPositionAt(s.playerZ);
    cam.position.set(p.x + 40, 12, p.z);     // side view
    cam.setTarget(new window.BABYLON.Vector3(p.x, 0, p.z));
});
await page.waitForTimeout(150);
await page.screenshot({ path: OUT + '/view-side.png' });
console.log('done');
await browser.close();