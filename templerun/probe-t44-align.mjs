// T-44 diagnostic: during real gameplay, compare the world bounding box of the road instances
// for the piece type under the player against the path centerline points (getWorldPositionAt).
// Tells us whether a miss is a real geometric misalignment (ribbon not under the path) or a
// predicate/mapping artifact. Prints per-type: instance bbox (world), centerline pts, containment.
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// The sandbox blocks Chromium's outbound connection to cdn.babylonjs.com (curl succeeds, the
// browser gets ERR_CONNECTION_CLOSED). Serve the identical CDN bytes from a local cache.
// Probe-only change: game code and deployment are untouched.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, 'probe-cache');

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    '--host-resolver-rules=MAP cdn.babylonjs.com 127.0.0.1', '--ignore-certificate-errors'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load', timeout: 90000 });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    cfg.TRACK.MIN_DIST_BETWEEN_TURNS = 8;
    cfg.TRACK.MAX_DIST_BETWEEN_TURNS = 40;
});
await page.click('#playButton');

const seen = new Set();
const t0 = Date.now();
while (Date.now() - t0 < 90000 && seen.size < 12) {
    const row = await page.evaluate(async () => {
        const cfg = await import('./js/config.js');
        const track = await import('./js/track.js');
        const s = cfg.state;
        if (s.gamePhase !== 'playing') return { phase: s.gamePhase };
        const d = s.distance;
        const cur = s.trackPieces.find(p => d >= p._pieceZ && d < p._pieceZ + (p._pieceLength || 0));
        if (!cur) return { phase: s.gamePhase, d: +d.toFixed(1), cur: null };
        const B = window.BABYLON;
        const scene = (await import('./js/engine.js')).getScene();
        const base = cur._pieceType;
        const insts = scene.meshes.filter(m => m.name.indexOf(base) === 0 && m.name.indexOf('_inst') !== -1 && m.isEnabled() && m.isVisible);
        const boxes = insts.slice(0, 6).map(m => {
            const bi = m.getBoundingInfo().boundingBox;
            const mn = bi.minimumWorld, mx = bi.maximumWorld;
            return {
                n: m.name,
                pos: [+m.position.x.toFixed(2), +m.position.y.toFixed(2), +m.position.z.toFixed(2)],
                scl: [m.scaling.x, m.scaling.y, m.scaling.z],
                rq: m.rotationQuaternion ? [m.rotationQuaternion.x, m.rotationQuaternion.y, m.rotationQuaternion.z, m.rotationQuaternion.w].map(v => +v.toFixed(3)) : null,
                bbox: [+mn.x.toFixed(2), +mx.x.toFixed(2), +mn.y.toFixed(2), +mx.y.toFixed(2), +mn.z.toFixed(2), +mx.z.toFixed(2)],
            };
        });
        const wp = [];
        for (const k of [0, 2, 4]) {
            const w = track.getWorldPositionAt(d + k);
            wp.push([+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)]);
        }
        return { phase: s.gamePhase, d: +d.toFixed(1), type: base, pieceZ: +cur._pieceZ.toFixed(2), pieceLen: cur._pieceLength, worldPos: cur._worldPos ? [+cur._worldPos.x.toFixed(2), +cur._worldPos.z.toFixed(2)] : null, angle: +(cur._trackAngle || 0).toFixed(3), instCount: insts.length, boxes, wp };
    });
    if (row.phase !== 'playing') break;
    if (row.type && !seen.has(row.type)) {
        seen.add(row.type);
        console.log('ALIGN', JSON.stringify(row));
    }
    await page.waitForTimeout(150);
}
console.log('PAGEERRORS', errs.length);
await browser.close();