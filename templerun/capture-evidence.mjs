// T-37 evidence capture: record gameplay video, screenshot the continuous track,
// and dump per-seam world gap data (should be 0 after the fix).
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const OUT = 'C:/Users/admin/git/edugames4children/docs/evidence-t37';
const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: OUT, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    window.__state = cfg.state;
    const td = await import('./js/trackData.js');
    window.__TRACK_PIECE_DATA = td.TRACK_PIECE_DATA;
});
await page.click('#playButton');
await page.waitForTimeout(9000); // let the track generate & the player run

// Screenshot the game canvas (continuous track + player position)
const canvas = await page.$('canvas');
if (canvas) await canvas.screenshot({ path: OUT + '/track-continuous.png' });
else await page.screenshot({ path: OUT + '/track-continuous.png' });

// Verification aid (runtime-only, no game code change): inject an orthographic
// top-down camera as scene.activeCamera so the track layout + seams are clearly
// visible. The game's updateCamera keeps driving its own (now inactive) camera,
// so this override sticks for the screenshot.
await page.evaluate(async () => {
    const B = window.BABYLON;
    const track = await import('./js/track.js');
    const s = window.__state;
    const scene = B.EngineStore.LastCreatedScene;
    const wp = track.getWorldPositionAt(s.distance);
    const cam = new B.FreeCamera('topdown', new B.Vector3(wp.x, 70, wp.z), scene);
    cam.rotation.set(Math.PI / 2, 0, 0); // look straight down -Y
    cam.mode = B.Camera.ORTHOGRAPHIC_CAMERA;
    cam.orthoTop = 60; cam.orthoBottom = -60;
    cam.orthoLeft = -60 * (1280 / 720); cam.orthoRight = 60 * (1280 / 720);
    scene.activeCamera = cam;
});
await page.waitForTimeout(400);
await page.screenshot({ path: OUT + '/track-topdown.png' });

// Per-seam world gap measurement (same math as probe-continuity-world.mjs)
const result = await page.evaluate(() => {
    const s = window.__state;
    const DATA = window.__TRACK_PIECE_DATA;
    const pieces = s.trackPieces;
    const seams = [];
    for (let i = 0; i < pieces.length - 1; i++) {
        const A = pieces[i], Bp = pieces[i + 1];
        const aData = DATA[A._pieceType];
        const aInst = (A._instances && A._instances.length) ? A._instances[0] : null;
        const bInst = (Bp._instances && Bp._instances.length) ? Bp._instances[0] : null;
        if (!aInst || !bInst) { seams.push({ i, aType: A._pieceType, bType: Bp._pieceType, gap: null }); continue; }
        const aPos = aInst.position, aRotY = aInst.rotation.y;
        let endWorld = null;
        if (aData && aData.pts) {
            const lp = aData.pts[aData.pts.length - 1];
            const cosP = Math.cos(aRotY), sinP = Math.sin(aRotY);
            endWorld = { x: aPos.x + (lp[0] * cosP + lp[1] * sinP), z: aPos.z + (-lp[0] * sinP + lp[1] * cosP) };
        }
        const bPos = bInst.position;
        const gap = endWorld ? Math.hypot(endWorld.x - bPos.x, endWorld.z - bPos.z) : null;
        seams.push({ i, aType: A._pieceType, bType: Bp._pieceType, gap: gap === null ? null : +gap.toFixed(4) });
    }
    return { phase: s.gamePhase, distance: +s.distance.toFixed(1), pieceCount: pieces.length, seams, pageErrors: 0 };
});
result.pageErrors = errors.length;
writeFileSync(OUT + '/seam-gaps.json', JSON.stringify(result, null, 1));

const gaps = result.seams.map(x => x.gap).filter(g => g !== null);
console.log('phase=' + result.phase, 'pieces=' + result.pieceCount, 'distance=' + result.distance);
console.log('seams=' + result.seams.length, 'maxGap=' + Math.max(...gaps).toFixed(4), 'nonzero(>0.01)=' + gaps.filter(g => g > 0.01).length, 'pageErrors=' + errors.length);

const video = page.video();
await context.close();
await browser.close();
const videoPath = await video.path();
console.log('VIDEO=' + videoPath);