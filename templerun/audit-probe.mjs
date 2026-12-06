// Deep probe: inspect internal game state during play.
import { chromium } from 'playwright';

const URL = process.argv[2] || 'http://localhost:8765/templerun/index.html';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(URL, { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });

// Expose module state by importing config.js in page context
await page.evaluate(async () => {
    const mod = await import('./js/config.js');
    window.__state = mod.state;
    window.__GAME_PHASE = mod.GAME_PHASE;
});

await page.click('#playButton');

const probe = () => page.evaluate(() => {
    const s = window.__state;
    return {
        phase: s.gamePhase, dead: s.isDead, z: +s.playerZ.toFixed(1), x: +s.playerX.toFixed(2),
        y: +s.playerY.toFixed(2), speed: +s.runSpeed.toFixed(2), score: s.score, coins: s.coins,
        dist: +s.distance.toFixed(1), pieces: s.trackPieces.length, coinsActive: s.activeCoins.length,
        puActive: s.activePowerups.length, chaserDist: +s.chaserDistance.toFixed(1),
        shield: s.shieldActive, boost: s.boostActive, magnet: s.magnetActive,
        difficulty: s.difficultyLevel, jump: s.isJumping, slide: s.isSliding,
        overScreen: document.getElementById('gameOverScreen')?.style.display,
    };
});

console.log('t=0  ', JSON.stringify(await probe()));
for (let i = 1; i <= 12; i++) {
    await page.waitForTimeout(2000);
    console.log(`t=${i*2}s`, JSON.stringify(await probe()));
    // press jump occasionally
    if (i % 3 === 0) await page.keyboard.press('ArrowUp');
}
console.log('pageErrors:', errs.length, errs.slice(0, 5));
await page.screenshot({ path: 'templerun/audit-probe.png' });
await browser.close();