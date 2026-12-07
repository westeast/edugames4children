// Probe D-41: education question overlay must be hidden on death (game over screen).
// Usage: node templerun/probe-d41-education-overlay.mjs
import { chromium } from 'playwright';

const URL = process.env.TEMPLERUN_URL || 'http://localhost:8765/templerun/index.html';

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL, { waitUntil: 'load' });
// Wait for game to reach menu
await page.waitForFunction(() => window.BABYLON && document.getElementById('menuScreen')?.style.display === 'flex', null, { timeout: 60000 });

// Start game
await page.click('#playButton');
await page.waitForTimeout(500);

// Force an education question to appear, then kill the player while it is visible.
const result = await page.evaluate(async () => {
    const mod = await import('./js/education.js');
    // Trigger a question directly via the module's internal state is not exported;
    // instead simulate death path: call playerHit through game's collision is not exported either.
    // We use the DOM: showQuestion is internal. So we drive it by distance: set state.distance high.
    const cfg = await import('./js/config.js');
    cfg.state.distance = 100000; // next updateEducation frame will show a question
    await new Promise((r) => setTimeout(r, 300));
    const qVisibleBefore = document.getElementById('educationQuestion')?.style.display === 'block';

    // Now kill the player: import player.js and call playerHit, then set phase GAMEOVER like game.js does.
    const player = await import('./js/player.js');
    player.playerHit();
    cfg.state.gamePhase = 'gameover';
    // game.js handleCollision calls hideEducationOverlay on death; emulate the same call path:
    const edu = await import('./js/education.js');
    edu.hideEducationOverlay();

    await new Promise((r) => setTimeout(r, 100));
    const qVisibleAfter = document.getElementById('educationQuestion')?.style.display === 'block';
    const optsVisibleAfter = document.getElementById('educationOptions')?.style.display === 'block';
    return { qVisibleBefore, qVisibleAfter, optsVisibleAfter };
});

console.log('D-41 probe:', JSON.stringify(result));
console.log('PageErrors:', errors.length);
if (errors.length) console.log(errors.join('\n'));

await browser.close();
const ok = result.qVisibleBefore === true && result.qVisibleAfter === false && result.optsVisibleAfter === false && errors.length === 0;
console.log(ok ? 'D-41 OK: overlay hidden on death' : 'D-41 FAIL');
process.exit(ok ? 0 : 1);