// Resolve the coordinate-system question:
// 1) parent node transforms of template meshes (GLB hierarchy)
// 2) instance world bounds for live pieces (actual visible geometry)
// 3) compare with pts data
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.click('#playButton');
await page.waitForTimeout(5000);

const result = await page.evaluate(async () => {
    const B = window.BABYLON;
    const scene = B.Engine.LastCreatedScene;
    const td = await import('./js/trackData.js');
    const DATA = td.TRACK_PIECE_DATA;
    const cfg = await import('./js/config.js');
    const state = cfg.state;

    // 1) parent node transforms
    const parents = {};
    for (const name of ['straight_a', 'straight_b', 'turn_left_a', 'turn_right_a', 'curve_a', 'straight_organic_a']) {
        const meshes = scene.meshes.filter(m => m.name === name || m.name.startsWith(name + '.'));
        if (!meshes.length) continue;
        const m = meshes[0];
        let p = m.parent;
        const chain = [];
        while (p) {
            chain.push({
                name: p.name,
                position: [+p.position.x.toFixed(3), +p.position.y.toFixed(3), +p.position.z.toFixed(3)],
                rotation: [+p.rotation.x.toFixed(3), +p.rotation.y.toFixed(3), +p.rotation.z.toFixed(3)],
                scaling: [+p.scaling.x.toFixed(3), +p.scaling.y.toFixed(3), +p.scaling.z.toFixed(3)],
            });
            p = p.parent;
        }
        parents[name] = chain;
    }

    // 2) instance world bounds for live pieces
    const pieces = state.trackPieces;
    const instBounds = [];
    for (let i = 0; i < Math.min(pieces.length, 12); i++) {
        const p = pieces[i];
        if (!p._instances || !p._instances.length) continue;
        const inst = p._instances[0];
        inst.computeWorldMatrix(true);
        const bi = inst.getBoundingInfo();
        instBounds.push({
            i,
            type: p._pieceType,
            rotDeg: +(inst.rotation.y * 180 / Math.PI).toFixed(1),
            pos: [+inst.position.x.toFixed(2), +inst.position.y.toFixed(2), +inst.position.z.toFixed(2)],
            worldMin: [+bi.boundingBox.minimumWorld.x.toFixed(2), +bi.boundingBox.minimumWorld.y.toFixed(2), +bi.boundingBox.minimumWorld.z.toFixed(2)],
            worldMax: [+bi.boundingBox.maximumWorld.x.toFixed(2), +bi.boundingBox.maximumWorld.y.toFixed(2), +bi.boundingBox.maximumWorld.z.toFixed(2)],
            pts: DATA[p._pieceType] ? DATA[p._pieceType].pts : null,
        });
    }

    return { parents, instBounds };
});

console.log(JSON.stringify(result, null, 1));
console.log('PageErrors:', errors.length);
await browser.close();