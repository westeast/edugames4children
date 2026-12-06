// Verify road continuity: run 35s, sample piece gaps, take screenshots.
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

// Run for 35 seconds with random inputs
const start = Date.now();
let samples = [];
while (Date.now() - start < 35000) {
    await page.waitForTimeout(2000);
    const s = await page.evaluate(() => {
        const s = window.__state;
        return {
            phase: s.gamePhase,
            distance: +s.distance.toFixed(1),
            coins: s.coins,
            pieces: s.trackPieces.length,
            activeCoins: s.activeCoins.length,
            gameTime: +s.gameTime.toFixed(1),
        };
    });
    samples.push(s);
    if (s.phase === 'gameover') break;
    // Random input
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    await page.keyboard.press(keys[Math.floor(Math.random() * keys.length)]);
}

// Check piece gaps
const gapCheck = await page.evaluate(() => {
    const s = window.__state;
    const pieces = s.trackPieces;
    const gaps = [];
    for (let i = 0; i < pieces.length - 1; i++) {
        const a = pieces[i], b = pieces[i + 1];
        const aEnd = a._pieceZ + (a._pieceLength || 30);
        const bStart = b._pieceZ;
        gaps.push({ i, aEnd: +aEnd.toFixed(2), bStart: +bStart.toFixed(2), gap: +(bStart - aEnd).toFixed(2) });
    }
    return {
        pieceCount: pieces.length,
        maxGap: Math.max(...gaps.map(g => Math.abs(g.gap))),
        nonZeroGaps: gaps.filter(g => Math.abs(g.gap) > 0.01).length,
        sample: gaps.slice(0, 5),
    };
});

console.log('Samples:', JSON.stringify(samples, null, 1));
console.log('GapCheck:', JSON.stringify(gapCheck, null, 1));
console.log('PageErrors:', errors.length, errors.slice(0, 3));

// Take screenshots
await page.screenshot({ path: 'screenshot-continuity-final.png' });
console.log('Screenshot saved: screenshot-continuity-final.png');

await browser.close();