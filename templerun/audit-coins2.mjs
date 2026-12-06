// Debug: call spawnCoinRunAhead directly and inspect.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('PAGEERROR:', String(e)));
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE-ERR:', m.text()); });
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });

await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    window.__state = cfg.state;
    const coins = await import('./js/coins.js');
    window.__coins = coins;
});

await page.click('#playButton');
await page.waitForTimeout(2000);

// Force a coin run spawn
const result = await page.evaluate(() => {
    const s = window.__state;
    const before = s.activeCoins.length;
    window.__coins.spawnCoinRunAhead();
    const after = s.activeCoins.length;
    const sample = s.activeCoins.slice(0, 3).map(c => ({
        trackDist: +c._trackDist.toFixed(2), lane: c._lane, enabled: c.isEnabled(), collected: c._collected
    }));
    return { before, after, playerDist: +s.distance.toFixed(2), lastCoinRunDist: +s._lastCoinRunDist.toFixed(2), sample };
});
console.log('spawnCoinRunAhead result:', JSON.stringify(result, null, 1));

// Wait and see if they get collected
for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => ({
        coinsTotal: window.__state.activeCoins.length,
        collected: window.__state.coins,
        playerDist: +window.__state.distance.toFixed(2),
        coinTrackDists: window.__state.activeCoins.slice(0,3).map(c => +c._trackDist.toFixed(1)),
    }));
    console.log(`t=${(i+1)*0.5}s`, JSON.stringify(after));
}
await browser.close();