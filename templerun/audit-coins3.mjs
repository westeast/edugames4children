// Debug: instrument checkCoinCollection to see why coins vanish without counting.
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('PAGEERROR:', String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });

await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    window.__state = cfg.state;
    const coins = await import('./js/coins.js');
    window.__coins = coins;
    // Wrap checkCoinCollection to log
    const orig = coins.checkCoinCollection;
    window.__collectLog = [];
    coins.checkCoinCollection = function(playerBounds, gameState) {
        const before = gameState.activeCoins.length;
        const result = orig(playerBounds, gameState);
        const after = gameState.activeCoins.length;
        if (before !== after || gameState.coins > 0) {
            window.__collectLog.push({ before, after, coins: gameState.coins, playerDist: +gameState.distance.toFixed(2), result });
        }
        return result;
    };
});

await page.click('#playButton');
await page.waitForTimeout(2000);

// Force spawn coins in the player's lane (lane 0) right at the player
await page.evaluate(() => {
    const s = window.__state;
    // Spawn a few coins manually at the player's position
    const coins = window.__coins;
    // Use the internal spawn by calling spawnCoinRunAhead but force lane 0
    // Instead, directly manipulate: spawn via maybeSpawnCoinRun won't force lane.
    // Just call spawnCoinRunAhead and then move coins to lane 0
    coins.spawnCoinRunAhead();
    for (const c of s.activeCoins) { c._lane = 0; }
});

await page.waitForTimeout(4000);
const log = await page.evaluate(() => window.__collectLog.slice(0, 10));
console.log('collectLog:', JSON.stringify(log, null, 1));
const final = await page.evaluate(() => ({ coins: window.__state.coins, total: window.__state.activeCoins.length, dist: +window.__state.distance.toFixed(2) }));
console.log('final:', JSON.stringify(final));
await browser.close();