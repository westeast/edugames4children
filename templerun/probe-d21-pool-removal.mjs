// D-21 probe: verify the dead trackPiecePool removal did not break track generation.
// Loads the game, starts play, samples track piece count + player progress, checks 0 pageerrors.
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
});

await page.click('#playButton');

// Sample for 10s of gameplay
const samples = [];
for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(500);
    samples.push(await page.evaluate(() => ({
        t: +window.__state.gameTime.toFixed(2),
        pieces: window.__state.trackPieces.length,
        z: +window.__state.playerZ.toFixed(1),
        dist: +window.__state.distance.toFixed(1),
        phase: window.__state.gamePhase,
    })));
}

const first = samples[0];
const last = samples[samples.length - 1];
console.log(JSON.stringify({
    samples: samples.length,
    pieces_first: first.pieces,
    pieces_last: last.pieces,
    playerZ_first: first.z,
    playerZ_last: last.z,
    distance_last: last.dist,
    finalPhase: last.phase,
    progressed: last.z > first.z,
}, null, 1));
console.log('PageErrors:', errors.length, errors.slice(0, 3));
await browser.close();