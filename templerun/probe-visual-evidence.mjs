// T-38 visual evidence: capture gameplay frames + camera/player/track state to prove road continuity.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const OUT = 'C:/Users/admin/git/edugames4children/docs/evidence-t37';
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

const shots = [];
for (const t of [4000, 8000, 12000]) {
    await page.waitForTimeout(t === 4000 ? 4000 : 4000);
    const info = await page.evaluate(async () => {
        const s = window.__state;
        const eng = await import('./js/engine.js');
        const cam = eng.getCamera();
        const scene = eng.getScene();
        const meshes = scene.meshes.filter(m => m.isEnabled() && m.name && /track|piece|ground|path/i.test(m.name));
        return {
            phase: s.gamePhase, distance: +s.distance.toFixed(1),
            playerX: +s.playerX.toFixed(2), playerY: +s.playerY.toFixed(2), playerZ: +s.playerZ.toFixed(1),
            pieces: s.trackPieces.length,
            cam: cam ? { x: +cam.position.x.toFixed(1), y: +cam.position.y.toFixed(1), z: +cam.position.z.toFixed(1) } : null,
            enabledTrackMeshes: meshes.length,
        };
    });
    const path = `${OUT}/gameplay-t${t / 1000}s.png`;
    await page.screenshot({ path });
    shots.push({ t, ...info, path });
    console.log(JSON.stringify(shots[shots.length - 1]));
}
writeFileSync(OUT + '/visual-evidence-summary.json', JSON.stringify({ shots, pageErrors: errors.length }, null, 1));
console.log('pageErrors=' + errors.length);
await browser.close();