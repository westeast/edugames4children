// T-44 diagnostic: top-down + side orthographic-ish views of the placed road, to see the true layout
// (continuous ribbon vs gaps vs on-edge slabs) independent of the chase camera.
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

// freeze the game loop so the view is stable, then move camera top-down above the player
await page.evaluate(() => {
    const scene = window.__scene;
    const cam = scene.activeCamera;
    window.__cam = cam;
    // find player mesh (visual root)
    let p = null;
    for (const m of scene.meshes) { if (m.name === 'GuyDangerous') p = m; }
    window.__player = p;
    const target = p ? p.getAbsolutePosition() : new BABYLON.Vector3(0, 0, -50);
    cam.position.set(target.x, 120, target.z);
    cam.setTarget(new BABYLON.Vector3(target.x, 0, target.z));
    if (cam.mode !== BABYLON.Camera.ORTHOGRAPHIC_CAMERA) cam.mode = BABYLON.Camera.ORTHOGRAPHIC_CAMERA;
    cam.orthoTop = 60; cam.orthoBottom = -60; cam.orthoLeft = -106; cam.orthoRight = 106;
});
await page.waitForTimeout(800);
await page.screenshot({ path: 'docs/evidence-topview/top-0.png' });

// side view: look along +X at the track profile (shows Y heights of pieces)
await page.evaluate(() => {
    const cam = window.__cam;
    const p = window.__player;
    const target = p ? p.getAbsolutePosition() : new BABYLON.Vector3(0, 0, -50);
    cam.position.set(target.x + 120, 0, target.z);
    cam.setTarget(new BABYLON.Vector3(target.x, 0, target.z));
    cam.orthoTop = 40; cam.orthoBottom = -40; cam.orthoLeft = -120; cam.orthoRight = 120;
});
await page.waitForTimeout(800);
await page.screenshot({ path: 'docs/evidence-topview/side-0.png' });

// raycast truth: downward rays along the path centerline, report hit Y of road top
const rays = await page.evaluate(() => {
    const scene = window.__scene;
    const out = [];
    for (let z = 5; z > -220; z -= 5) {
        const ray = new BABYLON.Ray(new BABYLON.Vector3(0, 30, z), new BABYLON.Vector3(0, -1, 0));
        const hit = scene.pickWithRay(ray, m => m.name.endsWith('_inst'));
        out.push({ z, hit: hit && hit.hit ? +hit.pickedPoint.y.toFixed(2) : null });
    }
    return out;
});
console.log('RAYS', JSON.stringify(rays));
console.log('PAGEERRORS', errs.length);
await browser.close();