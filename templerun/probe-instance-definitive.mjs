// Definitive test: does an instance's rendered position follow inst.position?
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
try {
    await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 90000 });
} catch (e) {
    // menu hidden — maybe still loading; wait and check state
    await page.waitForTimeout(5000);
}
await page.waitForTimeout(2000);

const result = await page.evaluate(() => {
    const B = window.BABYLON;
    const scene = B.Engine.LastCreatedScene;
    const src = scene.meshes.find(m => m.name === 'straight_a' || m.name.startsWith('straight_a.'));
    if (!src) return { err: 'no source' };

    const out = {};
    out.srcName = src.name;
    out.srcParent = src.parent ? src.parent.name : null;
    out.srcIsAnInstance = src.isAnInstance || false;
    out.srcClassName = src.getClassName ? src.getClassName() : src.constructor.name;

    const inst = src.createInstance('test_inst2');
    out.instClassName = inst.getClassName ? inst.getClassName() : inst.constructor.name;
    out.instParent = inst.parent ? inst.parent.name : null;

    // Test 1: identity transform
    inst.position.set(0, 0, 0);
    inst.rotation.set(0, 0, 0);
    inst.computeWorldMatrix(true);
    out.identity = {
        worldMatrixTranslation: [inst.getWorldMatrix().getTranslation().x, inst.getWorldMatrix().getTranslation().y, inst.getWorldMatrix().getTranslation().z],
        absolutePosition: [inst.absolutePosition.x, inst.absolutePosition.y, inst.absolutePosition.z],
    };

    // Test 2: move instance to (100, 0, 0)
    inst.position.set(100, 0, 0);
    inst.computeWorldMatrix(true);
    out.movedTo100 = {
        worldMatrixTranslation: [inst.getWorldMatrix().getTranslation().x, inst.getWorldMatrix().getTranslation().y, inst.getWorldMatrix().getTranslation().z],
        absolutePosition: [inst.absolutePosition.x, inst.absolutePosition.y, inst.absolutePosition.z],
    };

    // Test 3: rotation.y = 90
    inst.position.set(0, 0, 0);
    inst.rotation.y = Math.PI / 2;
    inst.computeWorldMatrix(true);
    out.rot90 = {
        worldMatrixTranslation: [inst.getWorldMatrix().getTranslation().x, inst.getWorldMatrix().getTranslation().y, inst.getWorldMatrix().getTranslation().z],
        absolutePosition: [inst.absolutePosition.x, inst.absolutePosition.y, inst.absolutePosition.z],
    };

    inst.dispose();
    return out;
});

console.log(JSON.stringify(result, null, 1));
console.log('PageErrors:', errors.length);
await browser.close();