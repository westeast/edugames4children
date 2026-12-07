// D-30 probe: verify Babylon.js InstancedMesh parenting behavior at runtime.
// Creates a parent TransformNode + child mesh, then an instance of the child mesh,
// sets instance.parent = parent, moves parent, and checks whether the instance follows.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });

const result = await page.evaluate(async () => {
    const B = window.BABYLON;
    const engine = B.Engine.LastCreatedEngine;
    const scene = engine.scenes[0];

    // Build a minimal parent/child/instance chain
    const parent = new B.TransformNode('d30_parent', scene);
    parent.position.set(0, 0, 0);

    const child = B.MeshBuilder.CreateBox('d30_child', { size: 1 }, scene);
    child.parent = parent;
    child.position.set(0, 0, 0);

    const inst = child.createInstance('d30_inst');
    inst.parent = parent;

    // Move the parent and see if the instance follows
    parent.position.set(10, 0, 20);
    parent.computeWorldMatrix(true);
    child.computeWorldMatrix(true);
    inst.computeWorldMatrix(true);

    const instWorld = inst.getWorldMatrix
        ? inst.getWorldMatrix().getTranslation()
        : null;

    // Also check the source mesh's world matrix
    const childWorld = child.getWorldMatrix().getTranslation();

    return {
        instParent: inst.parent ? inst.parent.name : null,
        instWorld: instWorld ? { x: instWorld.x, y: instWorld.y, z: instWorld.z } : null,
        childWorld: { x: childWorld.x, y: childWorld.y, z: childWorld.z },
        parentPos: { x: parent.position.x, y: parent.position.y, z: parent.position.z },
    };
});

console.log('D-30 probe result:', JSON.stringify(result, null, 2));
console.log('PageErrors:', errors.length);
await browser.close();