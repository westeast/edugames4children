// D-16 probe: verify the demon monkey chaser is actually visible during normal play.
// Samples state.chaserDistance + chaserRoot.isEnabled() over ~30s of gameplay.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });

await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    const chaserMod = await import('./js/chaser.js');
    window.__state = cfg.state;
    window.__CHASER = cfg.CHASER;
    window.__chaserRoot = chaserMod.getChaserRoot();
});

await page.click('#playButton');

// Sample for 30s (covers >2 PRESSURE_CYCLE of 12s)
const samples = [];
for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(500);
    samples.push(await page.evaluate(() => ({
        t: +window.__state.gameTime.toFixed(2),
        d: +window.__state.chaserDistance.toFixed(2),
        vis: window.__chaserRoot ? window.__chaserRoot.isEnabled() : null,
        phase: window.__state.gamePhase,
    })));
}

const dists = samples.map(s => s.d);
const visFrames = samples.filter(s => s.vis === true).length;
const minD = Math.min(...dists);
const maxD = Math.max(...dists);

console.log(JSON.stringify({
    samples: samples.length,
    chaserDistance_min: minD,
    chaserDistance_max: maxD,
    MIN_DISTANCE: await page.evaluate(() => window.__CHASER.MIN_DISTANCE),
    PRESSURE_CYCLE: await page.evaluate(() => window.__CHASER.PRESSURE_CYCLE),
    visibleFrames: visFrames,
    visiblePct: +(100 * visFrames / samples.length).toFixed(1),
    finalPhase: samples[samples.length - 1].phase,
    all: samples.map(s => `${s.t}s d=${s.d} vis=${s.vis} ${s.phase}`),
}, null, 1));
console.log('PageErrors:', errors.length, errors.slice(0, 3));
await browser.close();