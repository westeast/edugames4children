// T-38: measure player world pos vs track piece instance positions (lateral offset check).
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
page.on('pageerror', e => console.log('PAGEERR', String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });
await page.click('#playButton');
await page.waitForTimeout(6000);
const info = await page.evaluate(async () => {
    const s = window.__state;
    const eng = await import('./js/engine.js');
    const scene = eng.getScene();
    const cam = eng.getCamera();
    // player mesh: find root mesh with the character name or by position near state
    const playerMesh = scene.meshes.find(m => m.name && /guy|player|character|dangerous/i.test(m.name)) ||
        scene.transformNodes.find(t => t.name && /guy|player|character/i.test(t.name));
    const pw = playerMesh ? playerMesh.getAbsolutePosition() : null;
    const pieces = s.trackPieces.slice(0, 6).map(p => {
        const inst = p._instances && p._instances[0];
        return { type: p._pieceType, pos: inst ? { x: +inst.position.x.toFixed(2), y: +inst.position.y.toFixed(2), z: +inst.position.z.toFixed(2) } : null, rotY: inst ? +inst.rotation.y.toFixed(3) : null };
    });
    return {
        phase: s.gamePhase, distance: +s.distance.toFixed(1), trackAngle: +s.trackAngle.toFixed(3),
        playerWorld: pw ? { x: +pw.x.toFixed(2), y: +pw.y.toFixed(2), z: +pw.z.toFixed(2) } : null,
        playerMeshName: playerMesh ? playerMesh.name : null,
        cam: { x: +cam.position.x.toFixed(2), y: +cam.position.y.toFixed(2), z: +cam.position.z.toFixed(2) },
        pieces,
    };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();