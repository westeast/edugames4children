// T-44 diagnostic: is the raycast continuity metric defeated by instance.isPickable=false?
// Casts downward rays at the player's own position under 3 predicates and reports hit/miss,
// then flips isPickable=true on all road instances and repeats.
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

const out = await page.evaluate(() => {
    const B = window.BABYLON;
    const scene = window.__scene;
    const s = window.__state;
    const insts = scene.meshes.filter(m => m.name.endsWith('_inst'));
    const pickableCounts = {};
    for (const m of insts) pickableCounts[String(m.isPickable)] = (pickableCounts[String(m.isPickable)] || 0) + 1;

    function castAt(d, pred) {
        const p = window.__getWorldPos(d);
        const ray = new B.Ray(new B.Vector3(p.x, 8, p.z), new B.Vector3(0, -1, 0));
        const hit = scene.pickWithRay(ray, pred);
        return hit && hit.hit ? (hit.pickedMesh ? hit.pickedMesh.name : 'hit-noname') : null;
    }
    const predInst = m => m.name.endsWith('_inst');
    const predAll = () => true;

    const results = { instCount: insts.length, pickableCounts, samples: [] };
    for (let k = 0; k < 8; k++) {
        const d = s.distance + 0.5 + k;
        results.samples.push({
            d: +d.toFixed(1),
            instPred: castAt(d, predInst),
            allPred: castAt(d, predAll),
        });
    }
    // Now make all road instances pickable and repeat
    for (const m of insts) m.isPickable = true;
    results.afterPickable = [];
    for (let k = 0; k < 8; k++) {
        const d = s.distance + 0.5 + k;
        results.afterPickable.push({ d: +d.toFixed(1), instPred: castAt(d, predInst) });
    }
    return results;
});
console.log(JSON.stringify(out, null, 1));
console.log('PAGEERRORS', errs.length);
await browser.close();