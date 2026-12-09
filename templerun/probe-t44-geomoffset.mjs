// T-44 diagnostic: per-piece geometry world-bbox vs path region, + same-session mirror A/B.
// 1) Dump each road instance's world bbox (z-span, x-span) next to its piece's path region.
// 2) Same session, same RNG: measure missRate with mirror ON, then flip all instances to
//    mirror OFF and measure again, then back ON. Isolates the mirror effect from RNG.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    const track = await import('./js/track.js');
    const engine = await import('./js/engine.js');
    window.__state = cfg.state;
    window.__getWorldPos = track.getWorldPositionAt;
    window.__scene = engine.getScene();
});
await page.click('#playButton');
await page.waitForTimeout(6000);

// 1) geometry offset dump
const dump = await page.evaluate(() => {
    const scene = window.__scene;
    const s = window.__state;
    const insts = scene.meshes.filter(m => m.name.endsWith('_inst'));
    const byType = {};
    for (const m of insts) {
        const base = m.name.replace(/_inst$/, '').replace(/\.\d+$/, '');
        const bi = m.getBoundingInfo().boundingBox;
        const e = byType[base] || (byType[base] = []);
        e.push({
            z: [+bi.minimumWorld.z.toFixed(2), +bi.maximumWorld.z.toFixed(2)],
            x: [+bi.minimumWorld.x.toFixed(2), +bi.maximumWorld.x.toFixed(2)],
        });
    }
    const pieces = s.trackPieces.map(p => ({ t: p._pieceType, Z: +p._pieceZ.toFixed(2), L: +p._pieceLength.toFixed(2) }));
    return { byType, pieces, worldRotY: s.worldRotationY };
});
console.log('PIECES', JSON.stringify(dump.pieces));
for (const [t, list] of Object.entries(dump.byType)) {
    console.log('GEOM', t, JSON.stringify(list));
}

// 2) same-session mirror A/B
async function missRateFor(seconds) {
    const t0 = Date.now();
    let samples = 0, misses = 0;
    while (Date.now() - t0 < seconds * 1000) {
        const r = await page.evaluate(() => {
            const B = window.BABYLON;
            const scene = window.__scene;
            const s = window.__state;
            let m = 0;
            for (let k = 0; k < 8; k++) {
                const p = window.__getWorldPos(s.distance + 0.5 + k);
                const ray = new B.Ray(new B.Vector3(p.x, 8, p.z), new B.Vector3(0, -1, 0));
                const hit = scene.pickWithRay(ray, mm => mm.name.endsWith('_inst'));
                if (!(hit && hit.hit)) m++;
            }
            return { m, phase: s.gamePhase };
        });
        if (r.phase !== 'playing') break;
        samples += 8; misses += r.m;
        await page.waitForTimeout(150);
    }
    return +(misses / samples).toFixed(4);
}
const onRate = await missRateFor(20);
await page.evaluate(() => { for (const m of window.__scene.meshes) if (m.name.endsWith('_inst')) m.scaling.set(1, 1, 1); });
const offRate = await missRateFor(20);
await page.evaluate(() => { for (const m of window.__scene.meshes) if (m.name.endsWith('_inst')) m.scaling.set(-1, 1, -1); });
const onRate2 = await missRateFor(20);
console.log('MIRROR_AB_SAME_SESSION', JSON.stringify({ onRate, offRate, onRate2 }));
console.log('PAGEERRORS', errs.length);
await browser.close();