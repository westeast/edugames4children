// Controlled experiment: does createInstance() inherit the source mesh transform?
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.waitForTimeout(1500);

const result = await page.evaluate(() => {
    const B = window.BABYLON;
    const scene = B.Engine.LastCreatedScene;
    const out = {};

    // Find source mesh for straight_a (names carry .NNN suffixes)
    const src = scene.meshes.find(m => m.name === 'straight_a' || m.name.startsWith('straight_a.'));
    if (!src) return { err: 'straight_a source not found', names: scene.meshes.map(m => m.name).filter(n => n.includes('straight')).slice(0, 10) };

    // raw vertex extents
    const vd = src.getVerticesData(B.VertexBuffer.PositionKind);
    let vmin = [Infinity, Infinity, Infinity], vmax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < vd.length; i += 3)
        for (let k = 0; k < 3; k++) {
            if (vd[i + k] < vmin[k]) vmin[k] = vd[i + k];
            if (vd[i + k] > vmax[k]) vmax[k] = vd[i + k];
        }
    out.rawVertexExtents = { min: vmin.map(v => +v.toFixed(2)), max: vmax.map(v => +v.toFixed(2)) };
    out.sourceTransform = {
        position: src.position.asArray(),
        rotation: src.rotation.asArray(),
        scaling: src.scaling.asArray(),
        parent: src.parent ? src.parent.name : null,
    };
    src.computeWorldMatrix(true);
    const sbi = src.getBoundingInfo();
    out.sourceWorldBounds = {
        min: [+sbi.boundingBox.minimumWorld.x.toFixed(2), +sbi.boundingBox.minimumWorld.y.toFixed(2), +sbi.boundingBox.minimumWorld.z.toFixed(2)],
        max: [+sbi.boundingBox.maximumWorld.x.toFixed(2), +sbi.boundingBox.maximumWorld.y.toFixed(2), +sbi.boundingBox.maximumWorld.z.toFixed(2)],
    };

    // Create an instance with identity transform and measure
    const inst = src.createInstance('test_inst');
    inst.position.set(0, 0, 0);
    inst.rotation.set(0, 0, 0);
    inst.scaling.set(1, 1, 1);
    inst.computeWorldMatrix(true);
    const ibi = inst.getBoundingInfo();
    out.instanceIdentityWorldBounds = {
        min: [+ibi.boundingBox.minimumWorld.x.toFixed(2), +ibi.boundingBox.minimumWorld.y.toFixed(2), +ibi.boundingBox.minimumWorld.z.toFixed(2)],
        max: [+ibi.boundingBox.maximumWorld.x.toFixed(2), +ibi.boundingBox.maximumWorld.y.toFixed(2), +ibi.boundingBox.maximumWorld.z.toFixed(2)],
    };
    out.instanceWorldMatrix = inst.getWorldMatrix().asArray().map(v => +v.toFixed(3));
    out.sourceWorldMatrix = src.getWorldMatrix().asArray().map(v => +v.toFixed(3));

    // Now test: set instance rotation.y = 90deg, measure again
    inst.rotation.y = Math.PI / 2;
    inst.computeWorldMatrix(true);
    const ibi2 = inst.getBoundingInfo();
    out.instanceRot90WorldBounds = {
        min: [+ibi2.boundingBox.minimumWorld.x.toFixed(2), +ibi2.boundingBox.minimumWorld.y.toFixed(2), +ibi2.boundingBox.minimumWorld.z.toFixed(2)],
        max: [+ibi2.boundingBox.maximumWorld.x.toFixed(2), +ibi2.boundingBox.maximumWorld.y.toFixed(2), +ibi2.boundingBox.maximumWorld.z.toFixed(2)],
    };

    inst.dispose();
    return out;
});

console.log(JSON.stringify(result, null, 1));
console.log('PageErrors:', errors.length);
await browser.close();