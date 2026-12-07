// D-42 (D-NEW) probe: determine which source-mesh hiding mode keeps InstancedMesh rendering.
// Babylon.js instances render through the source mesh's draw call. The game disables the
// source/template mesh (trackLoader.js:106, coins.js:25, powerups.js:38), so instances vanish.
// This probe tests 4 candidate fixes using PIXEL READBACK (definitive): an instance is placed
// dead-center in front of a camera; if the center pixel is white the instance rendered.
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

    // Dedicated camera at origin looking down +Z; instance placed at (0,0,5) => dead center.
    const cam = new B.FreeCamera('d42_cam', new B.Vector3(0, 0, 0), scene);
    cam.setTarget(new B.Vector3(0, 0, 5));
    scene.activeCamera = cam;
    scene.clearColor = new B.Color4(0, 0, 0, 1); // black background
    scene.fogEnabled = false;

    const mat = new B.StandardMaterial('d42_mat', scene);
    mat.emissiveColor = new B.Color3(1, 1, 1);
    mat.disableLighting = true;

    const out = {};

    async function sampleCenter() {
        scene.render();
        // Read the center pixel from the WebGL framebuffer.
        const gl = engine._gl;
        const px = new Uint8Array(4);
        const w = engine.getRenderWidth(), h = engine.getRenderHeight();
        gl.readPixels(Math.floor(w / 2), Math.floor(h / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return { r: px[0], g: px[1], b: px[2], a: px[3] };
    }

    function isWhite(p) { return p.r > 200 && p.g > 200 && p.b > 200; }

    async function testMode(label, applyMode) {
        const src = B.MeshBuilder.CreateBox(label + '_src', { size: 2 }, scene);
        src.material = mat;
        src.position.set(0, 0, 5);
        const inst = src.createInstance(label + '_inst');
        inst.position.set(0, 0, 5);
        applyMode(src);
        const px = await sampleCenter();
        out[label] = { rendered: isWhite(px), pixel: px };
        src.dispose(); inst.dispose();
    }

    // Mode A: source setEnabled(false)  (current game behavior)
    await testMode('A_setEnabledFalse', s => s.setEnabled(false));
    // Mode B: source isVisible=false
    await testMode('B_isVisibleFalse', s => { s.isVisible = false; });
    // Mode C: source enabled, moved far away (y=-500)
    await testMode('C_movedAway', s => { s.position.set(0, -500, 5); });
    // Mode D: source visibility=0
    await testMode('D_visibility0', s => { s.visibility = 0; });
    // Mode E (control): source fully enabled & visible at origin -> instance should render
    await testMode('E_control_enabled', s => { /* no-op */ });

    scene.activeCamera = gameCamera;
    return out;
});

console.log(JSON.stringify(result, null, 2));
console.log('PageErrors:', errors.length);
await browser.close();