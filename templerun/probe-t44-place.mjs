// T-44 diagnostic: per-instance placement truth — position, rotationQuaternion, scaling, world bbox,
// vs player world position. Tells us whether road Y offset (-9.7) is path elevation or a placement bug.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => {
    const engine = await import('./js/engine.js');
    window.__scene = engine.getScene();
});
await page.click('#playButton');
await page.waitForTimeout(6000);

const out = await page.evaluate(() => {
    const scene = window.__scene;
    const rows = [];
    const insts = scene.meshes.filter(m => m.name.endsWith('_inst'));
    // group by base name, first 2 of each
    const seen = {};
    for (const m of insts) {
        const base = m.name.replace(/\.\d+_inst$/, '');
        seen[base] = (seen[base] || 0);
        if (seen[base] >= 2) continue;
        seen[base]++;
        const bi = m.getBoundingInfo().boundingBox;
        const q = m.rotationQuaternion;
        rows.push({
            n: m.name,
            pos: [+m.position.x.toFixed(2), +m.position.y.toFixed(2), +m.position.z.toFixed(2)],
            quat: q ? [+q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3), +q.w.toFixed(3)] : null,
            scl: [+m.scaling.x.toFixed(2), +m.scaling.y.toFixed(2), +m.scaling.z.toFixed(2)],
            wY: [+bi.minimumWorld.y.toFixed(2), +bi.maximumWorld.y.toFixed(2)],
            wZ: [+bi.minimumWorld.z.toFixed(2), +bi.maximumWorld.z.toFixed(2)],
            wX: [+bi.minimumWorld.x.toFixed(2), +bi.maximumWorld.x.toFixed(2)],
        });
    }
    // player position
    let player = null;
    for (const m of scene.meshes) {
        if (/guy|player|character/i.test(m.name) && m.getClassName && m.getClassName() === 'Mesh') { player = m; break; }
    }
    return { rows, player: player ? { n: player.name, pos: [+player.position.x.toFixed(2), +player.position.y.toFixed(2), +player.position.z.toFixed(2)] } : null };
});
for (const r of out.rows) console.log(JSON.stringify(r));
console.log('PLAYER', JSON.stringify(out.player));
console.log('PAGEERRORS', errs.length);
await browser.close();