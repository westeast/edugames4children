// Probe D-17: fallback polyhedron mesh must be hidden when GLB power-up model is used.
// Usage: node templerun/probe-d17-fallback-mesh.mjs
import { chromium } from 'playwright';

const URL = process.env.TEMPLERUN_URL || 'http://localhost:8765/templerun/index.html';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL, { waitUntil: 'load' });
await page.waitForFunction(() => window.BABYLON && document.getElementById('menuScreen')?.style.display === 'flex', null, { timeout: 60000 });

await page.click('#playButton');
await page.waitForTimeout(500);

// Force-spawn power-ups through the real spawn code path (bypasses distance/chance gating).
const result = await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    const puMod = await import('./js/powerups.js');
    // Spawn 6 power-ups at the player's current track position using a synthetic piece.
    const fakePiece = { _pieceZ: cfg.state.distance, _pieceLength: 30, _trackAngle: 0 };
    // Bypass the distance gate each attempt; the 15% chance gate needs several tries.
    for (let i = 0; i < 300 && cfg.state.activePowerups.length < 3; i++) {
        cfg.state.distanceSinceLastPowerup = 9999;
        puMod.spawnPowerupForPiece(fakePiece, null);
    }
    const pus = cfg.state.activePowerups;
    const rows = pus.map((pu) => ({
        type: pu._type,
        hasGlbInstances: !!(pu._instances && pu._instances.length > 0),
        fallbackEnabled: pu._fallbackMesh ? pu._fallbackMesh.isEnabled() : null,
        fallbackVisibleInScene: pu._fallbackMesh ? pu._fallbackMesh.isEnabled() && pu.isEnabled() : null,
    }));
    // Also count enabled polyhedron fallback meshes in the scene (should be 0 when all GLB power-ups active)
    const scene = cfg.state.scene || (window.BABYLON && window.BABYLON.EngineLastCreatedScene);
    let enabledPolyhedra = null;
    if (scene) {
        enabledPolyhedra = scene.meshes.filter((m) => m.name === 'powerupMesh' && m.isEnabled()).length;
    }
    return { count: pus.length, rows, enabledPolyhedra };
});

console.log('D-17 probe:', JSON.stringify(result, null, 2));
console.log('PageErrors:', errors.length);
if (errors.length) console.log(errors.join('\n'));

await browser.close();

const glbRows = result.rows.filter((r) => r.hasGlbInstances);
const ok = result.count > 0
    && glbRows.length > 0
    && glbRows.every((r) => r.fallbackEnabled === false)
    && errors.length === 0;
console.log(ok ? 'D-17 OK: fallback polyhedron hidden when GLB in use' : 'D-17 FAIL');
process.exit(ok ? 0 : 1);