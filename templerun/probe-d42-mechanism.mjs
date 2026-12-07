// D-42 mechanism probe: determine WHY instances vanish when the source mesh is hidden/moved.
// Checks: instance world position (independent transform?), source culling state, and whether
// keeping the source enabled+visible but scaling it to ~0 still renders instances.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });

const result = await page.evaluate(async () => {
    const B = window.BABYLON;
    const engine = B.Engine.LastCreatedEngine;
    const scene = engine.scenes[0];
    const gameCamera = scene.activeCamera;

    const cam = new B.FreeCamera('d42_cam', new B.Vector3(0, 0, 0), scene);
    cam.setTarget(new B.Vector3(0, 0, 5));
    scene.activeCamera = cam;
    scene.clearColor = new B.Color4(0, 0, 0, 1);
    scene.fogEnabled = false;

    const mat = new B.StandardMaterial('d42_mat', scene);
    mat.emissiveColor = new B.Color3(1, 1, 1);
    mat.disableLighting = true;

    const out = {};

    function centerPixel() {
        scene.render();
        const gl = engine._gl;
        const px = new Uint8Array(4);
        const w = engine.getRenderWidth(), h = engine.getRenderHeight();
        gl.readPixels(Math.floor(w / 2), Math.floor(h / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return px[0] > 200 && px[1] > 200 && px[2] > 200;
    }

    // --- Mode C detail: source moved to y=-500, instance at (0,0,5) ---
    {
        const src = B.MeshBuilder.CreateBox('C_src', { size: 2 }, scene);
        src.material = mat; src.position.set(0, -500, 5);
        const inst = src.createInstance('C_inst');
        inst.position.set(0, 0, 5);
        inst.computeWorldMatrix(true);
        const rendered = centerPixel();
        out.C_detail = {
            rendered,
            instWorldY: inst.getWorldMatrix().getTranslation().y,
            instWorldZ: inst.getWorldMatrix().getTranslation().z,
            srcWorldY: src.getWorldMatrix().getTranslation().y,
            srcIsInFrustum: "skip",
            instIsInFrustum: "skip",
        };
        src.dispose(); inst.dispose();
    }

    // --- Mode F: source enabled+visible but scaling ~ 0.0001 (tiny), instance independent ---
    {
        const src = B.MeshBuilder.CreateBox('F_src', { size: 2 }, scene);
        src.material = mat; src.position.set(0, 0, 5); src.scaling.set(0.0001, 0.0001, 0.0001);
        const inst = src.createInstance('F_inst');
        inst.position.set(0, 0, 5);
        const rendered = centerPixel();
        out.F_tinySource = { rendered, instWorld: inst.getWorldMatrix().getTranslation().asArray() };
        src.dispose(); inst.dispose();
    }

    // --- Mode G: source enabled+visible, source moved BEHIND camera (z=-5), instance at (0,0,5) ---
    {
        const src = B.MeshBuilder.CreateBox('G_src', { size: 2 }, scene);
        src.material = mat; src.position.set(0, 0, -5);
        const inst = src.createInstance('G_inst');
        inst.position.set(0, 0, 5);
        const rendered = centerPixel();
        out.G_sourceBehind = { rendered, srcIsInFrustum: "skip" };
        src.dispose(); inst.dispose();
    }

    // --- Mode H: source enabled+visible+in-frustum, but source moved far in X (out of frustum laterally) ---
    {
        const src = B.MeshBuilder.CreateBox('H_src', { size: 2 }, scene);
        src.material = mat; src.position.set(500, 0, 5);
        const inst = src.createInstance('H_inst');
        inst.position.set(0, 0, 5);
        const rendered = centerPixel();
        out.H_sourceLateral = { rendered, srcIsInFrustum: "skip" };
        src.dispose(); inst.dispose();
    }

    scene.activeCamera = gameCamera;
    return out;
});

console.log(JSON.stringify(result, null, 2));
console.log('PageErrors:', errors.length);
await browser.close();