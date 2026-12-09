// T-44: verify road continuity after the mirror + seam-pivot + epsilon fix.
// Runs the REAL game in Playwright (SwiftShader). Measures road continuity quantitatively
// (downward raycasts along the player's path: a miss = a gap in the road under the path),
// drives jump/slide/turn inputs so the run survives to an L-turn, and captures a screenshot
// at every segment seam crossed plus at each L-turn. Prints PageErrors count at the end.
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const TAG = process.argv[2] || 't44';
const OUT = path.resolve(`../docs/evidence-${TAG}`);
fs.mkdirSync(OUT, { recursive: true });

// The sandbox blocks Chromium's outbound connection to cdn.babylonjs.com (curl succeeds, the
// browser gets ERR_CONNECTION_CLOSED). Serve the identical CDN bytes from a local cache.
// Probe-only change: game code and deployment are untouched.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, 'probe-cache');

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    '--host-resolver-rules=MAP cdn.babylonjs.com 127.0.0.1', '--ignore-certificate-errors'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
const consoleErrs = [];
page.on('pageerror', e => errs.push(String(e)));
page.on('console', m => { if (m.type() === 'error') consoleErrs.push(m.text()); });
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load', timeout: 90000 });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    const track = await import('./js/track.js');
    const data = await import('./js/trackData.js');
    const engine = await import('./js/engine.js');
    window.__state = cfg.state;
    window.__TRACK = cfg.TRACK;
    window.__getWorldPos = track.getWorldPositionAt;
    window.__DATA = data.TRACK_PIECE_DATA;
    window.__scene = engine.getScene();
    // Force L-turns to appear early so the verification run actually crosses one.
    cfg.TRACK.MIN_DIST_BETWEEN_TURNS = 8;
    cfg.TRACK.MAX_DIST_BETWEEN_TURNS = 40;
});
// FIX(T-44 evidence): the in-game chase camera clips inside rock geometry and the educational
// quiz overlay occludes the view, so neither can serve as continuity evidence. Override the
// scene's active camera with a probe-owned diagnostic camera (game code untouched) and hide the
// quiz overlay DOM during capture. Both are presentation-only; the road geometry is unmodified.
await page.evaluate(() => {
    const B = window.BABYLON;
    const cam = new B.FreeCamera('diagCam', new B.Vector3(0, 30, 10), window.__scene);
    cam.setTarget(new B.Vector3(0, 0, 0));
    window.__scene.activeCamera = cam;
    window.__diagCam = cam;
    const st = document.createElement('style');
    st.textContent = '.education-question,.education-options,.education-feedback{display:none!important}';
    document.head.appendChild(st);
});

// Position the diagnostic camera for one of two views centred on the player's path point:
// 'top' = high oblique looking down the ribbon (shows seam alignment / gaps),
// 'ob'  = low behind-the-player view (shows the character standing on the road).
async function setDiagView(view) {
    await page.evaluate((view) => {
        const B = window.BABYLON;
        const s = window.__state;
        const p0 = window.__getWorldPos(s.distance);
        const p1 = window.__getWorldPos(s.distance + 3);
        let dx = p1.x - p0.x, dz = p1.z - p0.z;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len; dz /= len;
        const cam = window.__diagCam;
        if (view === 'top') {
            cam.position.set(p0.x - dx * 6, p0.y + 26, p0.z - dz * 6);
            cam.setTarget(new B.Vector3(p0.x + dx * 4, p0.y, p0.z + dz * 4));
        } else {
            cam.position.set(p0.x - dx * 10, p0.y + 5, p0.z - dz * 10);
            cam.setTarget(new B.Vector3(p0.x + dx * 8, p0.y + 1, p0.z + dz * 8));
        }
    }, view);
}

async function diagShots(prefix, n, distance) {
    const files = [];
    for (const v of ['top', 'ob']) {
        await setDiagView(v);
        const file = `${OUT}/${TAG}-${v}-${prefix}${n}-d${Math.round(distance)}.png`;
        await page.screenshot({ path: file });
        files.push(file);
        console.log('SHOT', JSON.stringify({ view: v, prefix, n, distance: +distance.toFixed(1), file }));
    }
    return files;
}
await page.click('#playButton');

const seamShots = [];
const turnShots = [];
const seenSeams = new Set();
const seenTurns = new Set();
const progress = [];
let lastSec = -1;
const t0 = Date.now();
let endedPhase = null;
let maxDist = 0;
let turnInputs = 0;
let jumpInputs = 0;
let slideInputs = 0;
let continuitySamples = 0;
let continuityMisses = 0;
let worstMissRun = 0;
const samplesByType = {};
const missesByType = {};
const missesInFootprint = {};
const missesNoFootprint = {};

while (Date.now() - t0 < 120000) {
    const st = await page.evaluate(() => {
        const s = window.__state;
        return {
            phase: s.gamePhase,
            distance: s.distance,
            pendingTurn: s.pendingTurn ? s.pendingTurn.dir : null,
            pieces: s.trackPieces.map(p => ({ t: p._pieceType, z: p._pieceZ, l: p._pieceLength })),
            wp: (() => { const w = window.__getWorldPos(s.distance); return [+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)]; })(),
        };
    });
    if (st.phase !== 'playing') { endedPhase = st.phase; break; }
    maxDist = Math.max(maxDist, st.distance);
    const sec = Math.floor((Date.now() - t0) / 1000);
    if (sec !== lastSec) { lastSec = sec; progress.push({ sec, d: +st.distance.toFixed(2), wp: st.wp }); }

    // Drive L-turns: pendingTurn.dir -1 (turn_left_a) => ArrowLeft, 1 (turn_right_a) => ArrowRight
    if (st.pendingTurn !== null) {
        await page.keyboard.press(st.pendingTurn === -1 ? 'ArrowLeft' : 'ArrowRight');
        turnInputs++;
    }

    // Drive obstacle/gap inputs from the current piece's path data
    const cur = st.pieces.find(p => st.distance >= p.z && st.distance < p.z + p.l);
    if (cur) {
        const info = await page.evaluate(([type, localDist]) => {
            const data = window.__DATA[type];
            if (!data) return null;
            const obs = (data.obstacles || []).find(o => Math.abs(localDist - o.z) < 2.2);
            const gap = (data.gaps || []).find(g => localDist >= g.z0 - 2.2 && localDist <= g.z0 - 0.2);
            return { obs: obs ? obs.type : null, gap: !!gap };
        }, [cur.t, st.distance - cur.z]);
        if (info) {
            if (info.obs === 'jump' || info.gap) { await page.keyboard.press('ArrowUp'); jumpInputs++; }
            else if (info.obs === 'slide') { await page.keyboard.press('ArrowDown'); slideInputs++; }
        }
    }

    // Quantitative continuity: raycast straight down at 8 points ahead along the path.
    const res = await page.evaluate(() => {
        const B = window.BABYLON;
        const scene = window.__scene;
        const s = window.__state;
        const road = scene.meshes.filter(m => m.name.endsWith('_inst') && m.isEnabled() && m.isVisible &&
            m.name.indexOf('coin') === -1 && m.name.indexOf('power') === -1 &&
            m.name.indexOf('shield') === -1 && m.name.indexOf('magnet') === -1 && m.name.indexOf('boost') === -1);
        const boxes = road.map(m => { const b = m.getBoundingInfo().boundingBox; return [b.minimumWorld, b.maximumWorld]; });
        const flags = [];
        const detail = [];
        for (let k = 0; k < 8; k++) {
            const p = window.__getWorldPos(s.distance + 0.5 + k);
            const ray = new B.Ray(new B.Vector3(p.x, 50, p.z), new B.Vector3(0, -1, 0));
            const hit = scene.pickWithRay(ray, m => m.isEnabled() && m.isVisible &&
                m.name.endsWith('_inst') && m.name.indexOf('coin') === -1 &&
                m.name.indexOf('power') === -1 && m.name.indexOf('shield') === -1 &&
                m.name.indexOf('magnet') === -1 && m.name.indexOf('boost') === -1);
            const miss = !(hit && hit.hit);
            flags.push(miss);
            if (miss) {
                // Is any visible road mesh's world bbox footprint covering this ray's x,z?
                // inFootprint=false => true gap (no mesh at all under the path);
                // inFootprint=true  => mesh exists there but the ray missed it (geometry/predicate issue).
                const inFootprint = boxes.some(([mn, mx]) => p.x >= mn.x && p.x <= mx.x && p.z >= mn.z && p.z <= mx.z);
                detail.push({ k, x: +p.x.toFixed(2), z: +p.z.toFixed(2), inFootprint });
            }
        }
        return { flags, detail, visibleRoad: road.length };
    });
    const missFlags = res.flags;
    // Per-piece-type miss breakdown: which piece types leave the path centerline unsupported?
    for (let k = 0; k < missFlags.length; k++) {
        const d = st.distance + 0.5 + k;
        const cov = st.pieces.find(p => d >= p.z && d < p.z + p.l);
        const t = cov ? cov.t : 'none';
        samplesByType[t] = (samplesByType[t] || 0) + 1;
        if (missFlags[k]) missesByType[t] = (missesByType[t] || 0) + 1;
    }
    for (const det of res.detail) {
        const d = st.distance + 0.5 + det.k;
        const cov = st.pieces.find(p => d >= p.z && d < p.z + p.l);
        const t = cov ? cov.t : 'none';
        if (det.inFootprint) missesInFootprint[t] = (missesInFootprint[t] || 0) + 1;
        else missesNoFootprint[t] = (missesNoFootprint[t] || 0) + 1;
    }
    const miss = missFlags.filter(Boolean).length;
    continuitySamples += missFlags.length;
    continuityMisses += miss;
    worstMissRun = Math.max(worstMissRun, miss);

    // Seam capture: player distance within 2.0 of a piece end boundary (seam between pieces)
    for (const p of st.pieces) {
        const seam = p.z + p.l;
        const key = p.t + '@' + p.z.toFixed(2);
        if (Math.abs(st.distance - seam) < 2.0 && !seenSeams.has(key)) {
            seenSeams.add(key);
            const files = await diagShots('seam', seenSeams.size, st.distance);
            seamShots.push({ key, files, distance: +st.distance.toFixed(1) });
            console.log('SEAM', JSON.stringify({ key, distance: +st.distance.toFixed(1), files }));
        }
    }

    // L-turn capture: player currently inside a turn piece
    const onTurn = st.pieces.find(p =>
        (p.t === 'turn_left_a' || p.t === 'turn_right_a') && st.distance >= p.z && st.distance < p.z + p.l);
    if (onTurn && !seenTurns.has(onTurn.t + '@' + onTurn.z.toFixed(2))) {
        seenTurns.add(onTurn.t + '@' + onTurn.z.toFixed(2));
        const files = await diagShots('turn', seenTurns.size, st.distance);
        turnShots.push({ files, distance: +st.distance.toFixed(1), type: onTurn.t });
        console.log('TURN', JSON.stringify({ files, distance: +st.distance.toFixed(1), type: onTurn.t }));
    }

    if (seamShots.length >= 4 && seenTurns.size >= 1) break;
    await page.waitForTimeout(120);
}

fs.writeFileSync(path.join(OUT, `progression-${TAG}.log`), progress.map(p => JSON.stringify(p)).join('\n') + '\n');
console.log('PROGRESSION', JSON.stringify(progress.filter((_, i) => i % 3 === 0)));
console.log('SUMMARY', JSON.stringify({
    tag: TAG,
    endedPhase,
    maxDistance: +maxDist.toFixed(1),
    seamsCaptured: seamShots.length,
    turnsCaptured: turnShots.length,
    turnInputs, jumpInputs, slideInputs,
    continuitySamples, continuityMisses, worstMissRun,
    missRate: +(continuityMisses / continuitySamples).toFixed(4),
    missesByType, samplesByType, missesInFootprint, missesNoFootprint,
    pageErrors: errs.length,
    consoleErrors: consoleErrs.length,
    firstErrors: errs.slice(0, 5),
}));
await browser.close();
process.exit(errs.length === 0 && seamShots.length >= 3 && turnShots.length >= 1 ? 0 : 1);