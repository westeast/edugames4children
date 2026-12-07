// Live coin-render check post-D-42 redeploy: play normally, screenshot at increasing
// distances; coins are gold discs arcing above the track — visible iff instances render.
import { chromium } from 'playwright';
import fs from 'fs';

const SHOT = 'C:/Users/admin/git/edugames4children/docs/evidence-t41-live/';
fs.mkdirSync(SHOT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(String(e)));

await page.goto('https://edugame.nuwaos.cn/templerun/index.html', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 90000 });
await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });
await page.click('#playButton');
await page.waitForFunction(() => window.__state.gamePhase === 'playing', { timeout: 20000 });

// Programmatic check: coin source mesh enabled + instances exist in the live scene
const coinInfo = await page.evaluate(() => {
    const eng = window.BABYLON.Engine.Instances[0];
    const scene = eng.scenes[0];
    const coinMeshes = scene.meshes.filter(m => /coin/i.test(m.name));
    return coinMeshes.slice(0, 6).map(m => ({ name: m.name, enabled: m.isEnabled(), instances: m.instances ? m.instances.length : 0 }));
});
console.log('coin meshes in live scene:', JSON.stringify(coinInfo));

for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(5000);
    const d = await page.evaluate(() => Math.round(window.__state.distance));
    // Active coin instances must report enabled (root parent enabled) while the source
    // template is enabled — that combination is what makes instances render (D-42 mechanism).
    const active = await page.evaluate(async () => {
        const cfg = await import('./js/config.js');
        const list = cfg.state.activeCoins;
        return {
            activeCount: list.length,
            enabledRoots: list.filter(c => c.isEnabled()).length,
            enabledMeshes: list.filter(c => c._mesh && c._mesh.isEnabled()).length,
        };
    });
    console.log(`shot coin-live-d${i} at distance=${d} activeCoins=${JSON.stringify(active)}`);
    await page.screenshot({ path: SHOT + `coin-live-d${i}.png` });
}
console.log('PageErrors:', pageErrors.length);
await browser.close();
process.exit(pageErrors.length === 0 ? 0 : 1);