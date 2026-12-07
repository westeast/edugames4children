// T-38: dump the piece under the player + player world pos + camera, to explain the visual offset.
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
    const trk = await import('./js/track.js');
    const eng = await import('./js/engine.js');
    const scene = eng.getScene();
    const cam = eng.getCamera();
    const pw = trk.getWorldPositionAt(s.playerZ);
    // all enabled track-ish meshes with world bounds
    const meshes = scene.meshes.filter(m => m.isEnabled() && m.isVisible !== false).slice(0, 200);
    const near = meshes.map(m => {
        const p = m.getAbsolutePosition ? m.getAbsolutePosition() : m.position;
        return { name: m.name, x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), verts: m.getTotalVertices ? m.getTotalVertices() : 0 };
    }).filter(m => m.verts > 0);
    // piece list with world pos
    const pieces = s.trackPieces.map(p => ({ t: p._pieceType, z: +p._pieceZ.toFixed(1), wx: p._worldPos ? +p._worldPos.x.toFixed(1) : null, wz: p._worldPos ? +p._worldPos.z.toFixed(1) : null }));
    return {
        phase: s.gamePhase, playerZ: +s.playerZ.toFixed(1), trackAngle: +s.trackAngle.toFixed(2),
        playerWorld: { x: +pw.x.toFixed(2), y: +pw.y.toFixed(2), z: +pw.z.toFixed(2) },
        cam: { x: +cam.position.x.toFixed(1), y: +cam.position.y.toFixed(1), z: +cam.position.z.toFixed(1) },
        pieceCount: pieces.length,
        piecesNearPlayer: pieces.filter(p => Math.abs(p.z - s.playerZ) < 25),
        meshCount: near.length,
        meshesSample: near.slice(0, 25),
    };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();