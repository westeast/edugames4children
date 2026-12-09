// T-44 diagnostic: per-piece-type LOCAL-space bbox of the source mesh (authored direction).
// Tells us whether each type's geometry is authored running -Z (path direction) or +Z (backwards).
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => {
    const engine = await import('./js/engine.js');
    window.__scene = engine.getScene();
});
await page.click('#playButton');
await page.waitForTimeout(6000);

const out = await page.evaluate(() => {
    const scene = window.__scene;
    const rows = {};
    for (const m of scene.meshes) {
        if (!m.name.endsWith('_inst')) continue;
        const base = m.name.replace(/_inst$/, '').replace(/\.\d+$/, '');
        // source mesh local bbox (geometry space, pre-transform)
        const src = m.sourceMesh || m;
        const bi = src.getBoundingInfo().boundingBox;
        const mn = bi.minimum, mx = bi.maximum;
        const e = rows[base] || (rows[base] = []);
        e.push({
            local: [+mn.x.toFixed(2), +mn.y.toFixed(2), +mn.z.toFixed(2), +mx.x.toFixed(2), +mx.y.toFixed(2), +mx.z.toFixed(2)],
            scl: [m.scaling.x, m.scaling.y, m.scaling.z],
            srcScl: [src.scaling.x, src.scaling.y, src.scaling.z],
        });
    }
    return rows;
});
for (const [t, list] of Object.entries(out)) {
    console.log(t, JSON.stringify(list[0]), 'n=' + list.length);
}
console.log('PAGEERRORS', errs.length);
await browser.close();