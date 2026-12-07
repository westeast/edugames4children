// World-space continuity probe: measure actual seams between adjacent track pieces.
// For each adjacent pair (A, B): compute A's path end in world coords
// (instance.position + R(instance.rotation.y) * lastPt from TRACK_PIECE_DATA)
// and compare with B's anchor (instance.position). Reports gap per seam.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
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
await page.waitForTimeout(6000);

const result = await page.evaluate(() => {
    const B = window.BABYLON;
    const s = window.__state;
    const DATA = window.__TRACK_PIECE_DATA;
    const pieces = s.trackPieces;

    // 1) Verify Babylon RotationY convention with a known vector
    const convTest = (() => {
        const m = B.Matrix.RotationY(Math.PI / 2); // 90°
        const v = new B.Vector3(0, 0, -5.12);      // local -Z
        const w = B.Vector3.TransformCoordinates(v, m);
        return { input: [v.x, v.y, v.z], output: [+w.x.toFixed(3), +w.y.toFixed(3), +w.z.toFixed(3)] };
    })();

    // 2) Per-seam world gap measurement
    const seams = [];
    for (let i = 0; i < pieces.length - 1; i++) {
        const A = pieces[i], Bp = pieces[i + 1];
        const aType = A._pieceType, bType = Bp._pieceType;
        const aData = DATA[aType];
        // A's anchor in world = first instance position
        const aInst = (A._instances && A._instances.length) ? A._instances[0] : null;
        const bInst = (Bp._instances && Bp._instances.length) ? Bp._instances[0] : null;
        if (!aInst || !bInst) { seams.push({ i, aType, bType, err: 'no instances' }); continue; }

        const aPos = aInst.position;
        const aRotY = aInst.rotation.y;
        // A's path end in world: aPos + R(aRotY) * lastPt(local)
        let endWorld = null;
        if (aData && aData.pts) {
            const lp = aData.pts[aData.pts.length - 1];
            const phi = aRotY;
            const cosP = Math.cos(phi), sinP = Math.sin(phi);
            // Babylon row-vector convention: x' = x*cos + z*sin ; z' = -x*sin + z*cos
            endWorld = {
                x: aPos.x + (lp[0] * cosP + lp[1] * sinP),
                z: aPos.z + (-lp[0] * sinP + lp[1] * cosP),
            };
        }
        const bPos = bInst.position;
        const gap = endWorld ? Math.hypot(endWorld.x - bPos.x, endWorld.z - bPos.z) : null;
        seams.push({
            i, aType, bType,
            aRotDeg: +(aRotY * 180 / Math.PI).toFixed(1),
            aLen: A._pieceLength,
            aAnchor: [+aPos.x.toFixed(2), +aPos.z.toFixed(2)],
            aEndWorld: endWorld ? [+endWorld.x.toFixed(2), +endWorld.z.toFixed(2)] : null,
            bAnchor: [+bPos.x.toFixed(2), +bPos.z.toFixed(2)],
            gap: gap === null ? null : +gap.toFixed(3),
        });
    }

    // 3) Instance bounding boxes for a few types (to compare with pts data)
    const bboxSample = {};
    for (const p of pieces.slice(0, 30)) {
        const t = p._pieceType;
        if (bboxSample[t] || !p._instances || !p._instances.length) continue;
        const inst = p._instances[0];
        inst.computeWorldMatrix(true);
        const bi = inst.getBoundingInfo();
        bboxSample[t] = {
            min: [+bi.boundingBox.minimumWorld.x.toFixed(2), +bi.boundingBox.minimumWorld.y.toFixed(2), +bi.boundingBox.minimumWorld.z.toFixed(2)],
            max: [+bi.boundingBox.maximumWorld.x.toFixed(2), +bi.boundingBox.maximumWorld.y.toFixed(2), +bi.boundingBox.maximumWorld.z.toFixed(2)],
        };
    }

    return {
        phase: s.gamePhase,
        distance: +s.distance.toFixed(1),
        pieceCount: pieces.length,
        convTest,
        seams,
        bboxSample,
        worldRotationY: +s.worldRotationY.toFixed(4),
        nextPiecePosition: s.nextPiecePosition ? [+s.nextPiecePosition.x.toFixed(2), +s.nextPiecePosition.z.toFixed(2)] : null,
    };
});

console.log(JSON.stringify(result, null, 1));
console.log('PageErrors:', errors.length, errors.slice(0, 3));
await page.screenshot({ path: 'probe-world-continuity.png' });
await browser.close();