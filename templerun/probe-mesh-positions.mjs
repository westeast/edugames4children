// T-38: list enabled track meshes + their world positions vs player, to find the offset source.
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
    const p = trk.getWorldPositionAt(s.playerZ);
    const all = scene.meshes.map(m => ({
        name: m.name, enabled: m.isEnabled(), vis: m.isVisible,
        x: +m.getAbsolutePosition().x.toFixed(1), y: +m.getAbsolutePosition().y.toFixed(1), z: +m.getAbsolutePosition().z.toFixed(1),
        verts: m.getTotalVertices(),
    }));
    const trackish = all.filter(m => /straight|turn|curve|jump|slide|hill|gap|bridge|track|piece/i.test(m.name));
    return {
        playerWorld: { x: +p.x.toFixed(1), z: +p.z.toFixed(1) },
        totalMeshes: all.length,
        trackishCount: trackish.length,
        trackishEnabled: trackish.filter(m => m.enabled).length,
        sample: trackish.slice(0, 30),
        names: [...new Set(all.map(m => m.name))].slice(0, 60),
    };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();