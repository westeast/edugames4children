// T-44 diagnostic: compare each track piece type's authored GLB geometry (after the runtime
// placement transform scaling(-1,1,-1) + node rotationQuaternion) against the path-data centerline
// in trackData.js. Tells us whether the mesh shape and the player path shape agree (rigid placement
// can align them) or diverge (no placement can), and how many source-mesh variants each type has.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => {
    const engine = await import('./js/engine.js');
    window.__scene = engine.getScene();
});
// wait for track pieces to load (menu loads them lazily? force via trackLoader)
await page.evaluate(async () => {
    const loader = await import('./js/trackLoader.js');
    await loader.loadTrackPieces(window.__scene);
});

const rows = await page.evaluate(() => {
    const B = window.BABYLON;
    const scene = window.__scene;
    const out = [];
    const names = [...new Set(scene.meshes.map(m => m.name.replace(/\.\d+$/, '')))];
    for (const base of names.sort()) {
        const srcs = scene.meshes.filter(m => m.name.replace(/\.\d+$/, '') === base && m.name.indexOf('_inst') === -1);
        if (!srcs.length) continue;
        const per = [];
        for (const src of srcs) {
            const pos = src.getVerticesData(B.VertexBuffer.PositionKind);
            if (!pos || !pos.length) { per.push({ n: src.name, empty: true }); continue; }
            // apply the runtime placement transform: scaling(-1,1,-1) then node rotationQuaternion
            const q = src.rotationQuaternion
                ? src.rotationQuaternion.clone()
                : (src.rotation ? B.Quaternion.FromEulerAngles(src.rotation.x, src.rotation.y, src.rotation.z) : B.Quaternion.Identity());
            const m = null;
            const rot = B.Matrix.Identity();
            B.Matrix.FromQuaternionToRef(q, rot);
            const scl = B.Matrix.Scaling(-1, 1, -1);
            // Babylon row-vector convention: v_world = v·S·R·T, i.e. scaling applied first.
            const world = scl.multiply(rot);
            const v = new B.Vector3();
            let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
            const bins = {};
            for (let i = 0; i < pos.length; i += 3) {
                v.set(pos[i], pos[i + 1], pos[i + 2]);
                const w = B.Vector3.TransformCoordinates(v, world);
                minX = Math.min(minX, w.x); maxX = Math.max(maxX, w.x);
                minY = Math.min(minY, w.y); maxY = Math.max(maxY, w.y);
                minZ = Math.min(minZ, w.z); maxZ = Math.max(maxZ, w.z);
                const b = Math.floor(((w.z - minZ) / Math.max(1e-6, maxZ - minZ)) * 8);
                (bins[b] = bins[b] || []).push(w.x);
            }
            const center = [];
            for (let b = 0; b < 8; b++) {
                const xs = bins[b];
                if (xs && xs.length) center.push(+(xs.reduce((a, c) => a + c, 0) / xs.length).toFixed(2));
            }
            per.push({
                n: src.name,
                bbox: [+minX.toFixed(2), +maxX.toFixed(2), +minY.toFixed(2), +maxY.toFixed(2), +minZ.toFixed(2), +maxZ.toFixed(2)],
                centerline: center,
            });
        }
        out.push({ base, count: srcs.length, per });
    }
    return out;
});

const data = await page.evaluate(async () => {
    const d = await import('./js/trackData.js');
    const o = {};
    for (const [k, v] of Object.entries(d.TRACK_PIECE_DATA)) o[k] = { len: v.len, pts: v.pts };
    return o;
});

const fixes = await page.evaluate(async () => {
    const loader = await import('./js/trackLoader.js');
    const out = {};
    for (const n of loader.ALL_PIECE_NAMES) {
        const q = loader.getOrientationFix(n);
        out[n] = q ? [q.x, q.y, q.z, q.w].map(v => +v.toFixed(3)) : null;
        out[n + '__off'] = loader.getPlacementOffset(n);
        out[n + '__floor'] = loader.getFloorTopOffset(n);
        out[n + '__lat'] = loader.getLateralCenter(n);
    }
    return out;
});
console.log('FIXES', JSON.stringify(fixes));

for (const r of rows) {
    const pd = data[r.base];
    console.log('TYPE', JSON.stringify({
        base: r.base, srcCount: r.count,
        pts: pd ? { len: pd.len, first: pd.pts[0], last: pd.pts[pd.pts.length - 1], n: pd.pts.length } : null,
        per: r.per,
    }));
}
console.log('PAGEERRORS', errs.length);
await browser.close();