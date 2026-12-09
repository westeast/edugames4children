// T-44 diagnostic: EVERY mesh in the scene after base_pack load (name, local bbox, vertex count).
// Identifies road-surface meshes vs decoration, and whether road surfaces are excluded from templates.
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
    const rows = [];
    for (const m of scene.meshes) {
        if (m.name.endsWith('_inst')) continue; // source meshes only
        let bb = null;
        try {
            const bi = m.getBoundingInfo().boundingBox;
            bb = [+bi.minimum.x.toFixed(2), +bi.minimum.y.toFixed(2), +bi.minimum.z.toFixed(2),
                  +bi.maximum.x.toFixed(2), +bi.maximum.y.toFixed(2), +bi.maximum.z.toFixed(2)];
        } catch (e) { bb = null; }
        rows.push({ n: m.name, v: m.getTotalVertices ? m.getTotalVertices() : -1, bb });
    }
    return rows;
});
for (const r of out) console.log(JSON.stringify(r));
console.log('TOTAL', out.length, 'PAGEERRORS', errs.length);
await browser.close();