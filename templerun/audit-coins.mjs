// Debug coin collection: inspect coin track-relative coords vs player.
import { chromium } from 'playwright';

const URL = 'http://localhost:8765/templerun/index.html';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('PAGEERROR:', String(e)));
await page.goto(URL, { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });

await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    window.__state = cfg.state;
});

await page.click('#playButton');

// Watch coins over time (threshold is 80 units ~ 13s of running)
for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(3000);
    const info = await page.evaluate(() => {
        const s = window.__state;
        const near = s.activeCoins.filter(c => Math.abs(c._trackDist - s.distance) < 5);
        return {
            playerDist: +s.distance.toFixed(1),
            coinsTotal: s.activeCoins.length,
            collected: s.coins,
            nearPlayer: near.length,
            lastCoinRunDist: +s._lastCoinRunDist.toFixed(1),
        };
    });
    console.log(`t=${(i+1)*3}s`, JSON.stringify(info));
}
await browser.close();