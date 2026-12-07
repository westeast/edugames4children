// Objective live check that coin instances RENDER (not merely exist enabled).
// Method: pause the game (freezes the world), hide DOM overlays, clip-screenshot a
// 100x100 region around a projected active coin, count gold pixels with the coin
// enabled vs. disabled. World is frozen between the two shots, so a meaningful drop
// when the coin root is disabled proves the coin contributes rendered pixels.
// (Gold-vein texture on track rocks inflates both counts equally -> cancelled by A/B.)
import { chromium } from 'playwright';

const SHOT = 'C:/Users/admin/git/edugames4children/docs/evidence-t41-live/';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(String(e)));

await page.goto('https://edugame.nuwaos.cn/templerun/index.html', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 90000 });
await page.click('#playButton');
await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });

const decoder = await browser.newPage();
await decoder.setContent('<canvas id="c"></canvas>');
const countGold = async (buf) => decoder.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.getElementById('c');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
        if (d[i] > 180 && d[i + 1] > 140 && d[i + 2] < 120) n++;
    }
    return n;
}, buf.toString('base64'));

// Find an on-screen active coin (120px margin keeps HUD corners out of the clip)
let target = null;
for (let i = 0; i < 40 && !target; i++) {
    await page.waitForTimeout(1500);
    target = await page.evaluate(async () => {
        const cfg = await import('./js/config.js');
        const list = cfg.state.activeCoins;
        if (!list.length) return null;
        const B = window.BABYLON;
        const eng = B.Engine.Instances[0];
        const scene = eng.scenes[0];
        const cam = scene.activeCamera;
        const w = eng.getRenderWidth(), h = eng.getRenderHeight();
        for (const coin of list) {
            if (!coin.isEnabled()) continue;
            const p = B.Vector3.Project(coin.getAbsolutePosition(), B.Matrix.Identity(),
                scene.getTransformMatrix(), cam.viewport.toGlobal(w, h));
            if (p.x > 120 && p.x < w - 120 && p.y > 120 && p.y < h - 120 && p.z > 0 && p.z < 1) {
                window.__abCoin = coin;
                return { x: p.x, y: p.y, dist: cfg.state.distance };
            }
        }
        return null;
    });
}
if (!target) { console.log('NO on-screen active coin; PageErrors=' + pageErrors.length); await browser.close(); process.exit(1); }
console.log(`on-screen active coin at screen(${target.x.toFixed(0)},${target.y.toFixed(0)}) distance=${target.dist.toFixed(1)}`);

// Freeze the world and hide DOM overlays so the two clips differ only by the coin
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__state.gamePhase === 'paused', { timeout: 5000 });
await page.evaluate(() => {
    for (const id of ['pauseScreen', 'educationQuestion', 'educationOptions', 'educationFeedback']) {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    }
});
await page.waitForTimeout(500);

const clip = { x: target.x - 50, y: target.y - 50, width: 100, height: 100 };
const goldOn = await countGold(await page.screenshot({ clip }));
await page.screenshot({ path: SHOT + 'coin-pixel-context.png' });

await page.evaluate(() => { if (window.__abCoin) window.__abCoin.setEnabled(false); });
await page.waitForTimeout(500);
const goldOff = await countGold(await page.screenshot({ clip }));

await page.evaluate(() => { if (window.__abCoin) window.__abCoin.setEnabled(true); });
console.log(`goldPixels coin-on=${goldOn} coin-off=${goldOff} (100x100 clip, world frozen)`);
const pass = goldOn > goldOff && pageErrors.length === 0;
console.log(pass ? 'COIN RENDER PASS' : 'COIN RENDER FAIL');
await browser.close();
process.exit(pass ? 0 : 1);