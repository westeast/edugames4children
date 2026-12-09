// T-44 diagnostic: authored floor centerline per type (world X center vs Z, placement transform at
// origin, theta=0). Compare against trackData.js pts to find shape mismatches (corner vs arc).
import { chromium } from 'playwright';
import { readFileSync } from 'fs';

const td = readFileSync('js/trackData.js', 'utf8');
const ALL = Object.keys(JSON.parse(td.slice(td.indexOf('TRACK_PIECE_DATA = ') + 19, td.lastIndexOf('}') + 1)));
const TYPES = process.argv.length > 2 ? process.argv.slice(2) : ALL;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => {
    const engine = await import('./js/engine.js');
    window.__scene = engine.getScene();
});
await page.click('#playButton');
await page.waitForTimeout(4000);

const out = await page.evaluate((types) => {
    const scene = window.__scene;
    const res = {};
    for (const t of types) {
        // find ALL source meshes for this type (group may contain road + collider + decor)
        const srcs = [];
        for (const m of scene.meshes) {
            if (m.name.replace(/\.\d+$/, '') === t && !m.name.endsWith('_inst')) srcs.push(m);
        }
        if (!srcs.length) { res[t] = 'NO SOURCE'; continue; }
        res[t + '__meta'] = srcs.map(s => ({ n: s.name, en: s.isEnabled(), vis: s.isVisible, pick: s.isPickable, v: s.getTotalVertices ? s.getTotalVertices() : -1, q: s.rotationQuaternion ? [s.rotationQuaternion.x, s.rotationQuaternion.w] : null }));
        const zspans = [];
        const rows = [];
        srcs.forEach((src, mi) => {
            const tmp = src.createInstance('calibprobe_' + t + '_' + mi);
            tmp.scaling.set(-1, 1, -1);
            if (src.rotationQuaternion) tmp.rotationQuaternion = src.rotationQuaternion.clone();
            else if (src.rotation) tmp.rotationQuaternion = BABYLON.Quaternion.FromEulerAngles(src.rotation.x, src.rotation.y, src.rotation.z);
            tmp.position.set(0, 0, 0);
            tmp.computeWorldMatrix(true);
            const bi = tmp.getBoundingInfo().boundingBox;
            zspans.push([+bi.minimumWorld.z.toFixed(2), +bi.maximumWorld.z.toFixed(2)]);
            for (let z = 20; z >= -20; z -= 1) {
                const xs = [];
                for (let x = -20; x <= 20; x += 0.5) {
                    const ray = new BABYLON.Ray(new BABYLON.Vector3(x, 50, z), new BABYLON.Vector3(0, -1, 0));
                    const hit = scene.pickWithRay(ray, m => m.name === 'calibprobe_' + t + '_' + mi);
                    if (hit && hit.hit) xs.push(+hit.pickedPoint.x.toFixed(2));
                }
                if (xs.length) rows.push({ z, x0: xs[0], x1: xs[xs.length - 1], c: +((xs[0] + xs[xs.length - 1]) / 2).toFixed(2) });
            }
            tmp.dispose();
        });
        res[t] = rows;
        res[t + '__zspan'] = zspans;
    }
    return res;
}, TYPES);
for (const [t, rows] of Object.entries(out)) {
    if (typeof rows === 'string') { console.log(t, rows); continue; }
    console.log(t, JSON.stringify(rows));
}
console.log('PAGEERRORS', errs.length);
await browser.close();