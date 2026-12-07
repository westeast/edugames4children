// Deep probe: template mesh scaling/rotation/position + actual vertex extents +
// instance world bounds, to understand the true local geometry orientation.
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
    const scene = B.Engine.LastCreatedScene;
    const out = {};
    const names = ['straight_a', 'straight_b', 'straight_d', 'turn_left_a', 'turn_right_a', 'curve_a', 'straight_organic_a', 'hill_a'];
    for (const name of names) {
        const meshes = scene.meshes.filter(m => m.name === name || m.name.startsWith(name + '.'));
        if (!meshes.length) { out[name] = 'NOT FOUND'; continue; }
        const m = meshes[0];
        // vertex data extents (geometry space)
        const vd = m.getVerticesData(B.VertexBuffer.PositionKind);
        let vmin = [Infinity, Infinity, Infinity], vmax = [-Infinity, -Infinity, -Infinity];
        if (vd) {
            for (let i = 0; i < vd.length; i += 3) {
                for (let k = 0; k < 3; k++) {
                    if (vd[i + k] < vmin[k]) vmin[k] = vd[i + k];
                    if (vd[i + k] > vmax[k]) vmax[k] = vd[i + k];
                }
            }
        }
        out[name] = {
            count: meshes.length,
            scaling: m.scaling ? [+m.scaling.x.toFixed(3), +m.scaling.y.toFixed(3), +m.scaling.z.toFixed(3)] : null,
            position: m.position ? [+m.position.x.toFixed(3), +m.position.y.toFixed(3), +m.position.z.toFixed(3)] : null,
            rotation: m.rotation ? [+m.rotation.x.toFixed(3), +m.rotation.y.toFixed(3), +m.rotation.z.toFixed(3)] : null,
            parent: m.parent ? m.parent.name : null,
            vertexMin: vmin.map(v => +v.toFixed(2)),
            vertexMax: vmax.map(v => +v.toFixed(2)),
            vertexCount: vd ? vd.length / 3 : 0,
        };
    }
    return out;
});

console.log(JSON.stringify(result, null, 1));
console.log('PageErrors:', errors.length);
await browser.close();