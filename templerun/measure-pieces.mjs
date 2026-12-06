import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();

// Serve the templerun dir via a simple data URL won't work for GLB; use file access
await page.goto('about:blank');
await page.addScriptTag({ url: 'https://cdn.babylonjs.com/babylon.js' });
await page.addScriptTag({ url: 'https://cdn.babylonjs.com/loaders/babylonjs.loaders.min.js' });
await page.waitForFunction(() => window.BABYLON !== undefined);

const result = await page.evaluate(async () => {
    const B = BABYLON;
    // NullEngine works headless for loading + bounding computation
    const engine = new B.NullEngine();
    const scene = new B.Scene(engine);

    // Load GLB via fetch from local file (Playwright can serve via route)
    const resp = await fetch('http://localhost:8765/templerun/assets/tracks/Machu/Base/base_pack.glb');
    const buf = await resp.arrayBuffer();
    const blob = new Blob([buf], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);

    const result = await B.SceneLoader.ImportMeshAsync(null, '', url, scene);
    URL.revokeObjectURL(url);

    // Group meshes by base name (same as trackLoader.js)
    const meshGroups = {};
    for (const mesh of result.meshes) {
        const baseName = mesh.name.replace(/\.\d+$/, '');
        if (!meshGroups[baseName]) meshGroups[baseName] = [];
        meshGroups[baseName].push(mesh);
    }

    // For each key piece, compute combined world bbox of its meshes
    const keys = ['straight_a', 'turn_left_a', 'turn_right_a', 'curve_a', 'jump_over_a', 'slide_under_a'];
    const out = {};
    for (const k of keys) {
        const meshes = meshGroups[k];
        if (!meshes) { out[k] = null; continue; }
        let min = new B.Vector3(Infinity, Infinity, Infinity);
        let max = new B.Vector3(-Infinity, -Infinity, -Infinity);
        for (const m of meshes) {
            const bi = m.getBoundingInfo();
            min = B.Vector3.Minimize(min, bi.boundingBox.minimumWorld);
            max = B.Vector3.Maximize(max, bi.boundingBox.maximumWorld);
        }
        out[k] = {
            meshCount: meshes.length,
            min: [min.x.toFixed(2), min.y.toFixed(2), min.z.toFixed(2)],
            max: [max.x.toFixed(2), max.y.toFixed(2), max.z.toFixed(2)],
        };
    }
    return out;
});

console.log(JSON.stringify(result, null, 1));
await browser.close();
