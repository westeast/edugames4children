// Measure TEMPLATE mesh local-space bounds (before instancing) to verify
// that TRACK_PIECE_DATA pts match the actual GLB geometry orientation.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.waitForTimeout(2000);

const result = await page.evaluate(async () => {
    const B = window.BABYLON;
    const td = await import('./js/trackData.js');
    const DATA = td.TRACK_PIECE_DATA;

    // Find the template meshes in the scene (they are disabled but present)
    const scene = B.Engine.LastCreatedScene;
    const out = {};
    const names = ['straight_a', 'straight_b', 'straight_d', 'turn_left_a', 'turn_right_a', 'curve_a', 'curve_b', 'straight_organic_a', 'hill_a', 'gap_large_a', 'bridge_a', 'jump_over_a', 'slide_under_a'];
    for (const name of names) {
        // template meshes have names like name or name.001 etc; find first enabled=false mesh starting with name
        const meshes = scene.meshes.filter(m => m.name === name || m.name.startsWith(name + '.'));
        if (!meshes.length) { out[name] = 'NOT FOUND'; continue; }
        // local bounds of first mesh
        const m = meshes[0];
        m.computeWorldMatrix(true);
        const bi = m.getBoundingInfo();
        const locMin = bi.boundingBox.minimum, locMax = bi.boundingBox.maximum;
        out[name] = {
            count: meshes.length,
            localMin: [+locMin.x.toFixed(2), +locMin.y.toFixed(2), +locMin.z.toFixed(2)],
            localMax: [+locMax.x.toFixed(2), +locMax.y.toFixed(2), +locMax.z.toFixed(2)],
            pts: DATA[name] ? DATA[name].pts : null,
            rot: DATA[name] ? DATA[name].rot : null,
            len: DATA[name] ? DATA[name].len : null,
        };
    }
    return out;
});

console.log(JSON.stringify(result, null, 1));
console.log('PageErrors:', errors.length);
await browser.close();