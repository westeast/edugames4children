// Focused live probe: education question feedback after D-42 redeploy.
// The smoke test's fixed 800ms wait can miss the 1000ms feedback auto-hide window
// (scene is now heavier: road/coin instances actually render). Poll instead.
import { chromium } from 'playwright';
import fs from 'fs';

const SHOT = 'C:/Users/admin/git/edugames4children/docs/evidence-t41-live/';
fs.mkdirSync(SHOT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(String(e)));

await page.goto('https://edugame.nuwaos.cn/templerun/index.html', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 90000 });
await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });
await page.click('#playButton');
await page.waitForFunction(() => window.__state.gamePhase === 'playing', { timeout: 20000 });

// Wait for first education question (appears every 50m)
await page.waitForFunction(() => {
    const q = document.getElementById('educationQuestion');
    return q && q.style.display !== 'none' && q.textContent.trim().length > 0;
}, { timeout: 180000 });
const qText = await page.textContent('#educationQuestion');
const optCount = await page.locator('.education-option').count();
console.log(`question="${qText.trim()}" options=${optCount}`);

// Click first option, then POLL for feedback visibility (it auto-hides after 1000ms)
const coinsBefore = await page.evaluate(() => window.__state.coins);
await page.locator('.education-option').first().click();
let feedbackSeen = null;
const t0 = Date.now();
while (Date.now() - t0 < 3000) {
    feedbackSeen = await page.evaluate(() => {
        const f = document.getElementById('educationFeedback');
        return (f && f.style.display !== 'none' && f.textContent.trim().length > 0) ? f.textContent.trim() : null;
    });
    if (feedbackSeen) break;
    await page.waitForTimeout(50);
}
await page.screenshot({ path: SHOT + 'edu-feedback-live.png' });
const coinsAfter = await page.evaluate(() => window.__state.coins);
console.log(`feedback=${feedbackSeen ? '"' + feedbackSeen + '"' : 'NOT SEEN'} coins ${coinsBefore}->${coinsAfter} PageErrors=${pageErrors.length}`);
console.log(feedbackSeen && pageErrors.length === 0 ? 'EDU PASS' : 'EDU FAIL');
await browser.close();
process.exit(feedbackSeen && pageErrors.length === 0 ? 0 : 1);