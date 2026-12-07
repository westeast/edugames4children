// T-40 Phase-2 live smoke test against https://edugame.nuwaos.cn/templerun/
// Flow: menu -> start -> turns/lane changes -> pause/resume -> death -> restart -> education question
// Screenshots -> docs/evidence-t41-live/
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = 'https://edugame.nuwaos.cn/templerun/index.html';
const SHOT_DIR = new URL('../docs/evidence-t41-live/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
mkdirSync(SHOT_DIR, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', e => pageErrors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

const results = [];
const log = (name, pass, detail = '') => {
    results.push({ name, pass, detail });
    console.log(`${pass ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`);
};

try {
    // === 1. Load & menu ===
    await page.goto(BASE, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 90000 });
    await page.screenshot({ path: SHOT_DIR + '01-menu.png' });
    log('load+menu (live)', true);

    await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });

    // === 2. Start game ===
    await page.click('#playButton');
    await page.waitForFunction(() => window.__state.gamePhase === 'playing', { timeout: 20000 });
    log('start game (phase=playing)', true);

    // === 3. Active play: lane changes, jumps, slides (~20s) ===
    const d0 = await page.evaluate(() => window.__state.distance);
    const keys = ['ArrowLeft', 'ArrowRight', 'Space', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
    for (let i = 0; i < 14; i++) {
        await page.keyboard.press(keys[i % keys.length]);
        await page.waitForTimeout(1400);
        if (i === 4) await page.screenshot({ path: SHOT_DIR + '02-running-a.png' });
        if (i === 9) await page.screenshot({ path: SHOT_DIR + '03-running-b.png' });
    }
    await page.screenshot({ path: SHOT_DIR + '04-running-c.png' });
    const d1 = await page.evaluate(() => window.__state.distance);
    const phaseAfterPlay = await page.evaluate(() => window.__state.gamePhase);
    log('active play advances distance', d1 > d0, `distance ${d0.toFixed(1)} -> ${d1.toFixed(1)}, phase=${phaseAfterPlay}`);

    // === 4. Pause / resume ===
    if (phaseAfterPlay === 'playing') {
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => window.__state.gamePhase === 'paused', { timeout: 5000 });
        await page.waitForSelector('#pauseScreen', { state: 'visible', timeout: 5000 });
        await page.screenshot({ path: SHOT_DIR + '05-paused.png' });
        const dp = await page.evaluate(() => window.__state.distance);
        await page.waitForTimeout(1500);
        const dp2 = await page.evaluate(() => window.__state.distance);
        log('pause freezes distance', Math.abs(dp2 - dp) < 0.01, `${dp.toFixed(2)} == ${dp2.toFixed(2)}`);
        await page.click('#resumeButton');
        await page.waitForFunction(() => window.__state.gamePhase === 'playing', { timeout: 5000 });
        await page.waitForTimeout(2000);
        const dr = await page.evaluate(() => window.__state.distance);
        log('resume continues play', dr > dp2, `distance ${dp2.toFixed(1)} -> ${dr.toFixed(1)}`);
    } else {
        log('pause/resume', false, `skipped, phase=${phaseAfterPlay}`);
    }

    // === 5. Death: stop inputting, wait for natural collision ===
    // NOTE: live site may run at reduced FPS (SwiftShader); dt is clamped to 0.05 in game.js,
    // so in-game time can advance slower than wall-clock. Use a generous timeout and log progress.
    let died = false;
    const deathWaitStart = Date.now();
    for (let attempt = 0; attempt < 6 && !died; attempt++) {
        try {
            await page.waitForFunction(() => window.__state.gamePhase === 'gameover', { timeout: 60000 });
            died = true;
        } catch (e) {
            const d = await page.evaluate(() => window.__state.distance);
            const ph = await page.evaluate(() => window.__state.gamePhase);
            console.log(`  [death-wait ${((Date.now() - deathWaitStart) / 1000).toFixed(0)}s] phase=${ph} distance=${d.toFixed(1)}`);
        }
    }
    await page.waitForTimeout(1500);
    await page.screenshot({ path: SHOT_DIR + '06-gameover.png' });
    log('death -> gameover phase', died, `phase=${await page.evaluate(() => window.__state.gamePhase)}`);

    // === 6. Restart ===
    if (died) {
        await page.waitForSelector('#gameOverScreen', { state: 'visible', timeout: 10000 });
        const coinsBefore = await page.evaluate(() => window.__state.coins);
        await page.click('#playAgainButton');
        await page.waitForFunction(() => window.__state.gamePhase === 'playing', { timeout: 10000 });
        await page.waitForTimeout(500);
        const dAfter = await page.evaluate(() => window.__state.distance);
        log('restart resets distance', dAfter < 5, `distance after restart=${dAfter.toFixed(2)}, coins before=${coinsBefore}`);
        await page.screenshot({ path: SHOT_DIR + '07-restarted.png' });

        // === 7. Education question ===
        let qSeen = false;
        try {
            await page.waitForFunction(() => {
                const q = document.getElementById('educationQuestion');
                return q && q.style.display !== 'none' && q.textContent.trim().length > 0;
            }, { timeout: 180000 });
            qSeen = true;
        } catch (e) { /* timeout */ }
        if (qSeen) {
            await page.screenshot({ path: SHOT_DIR + '08-education-question.png' });
            const qText = await page.textContent('#educationQuestion');
            const optCount = await page.locator('.education-option').count();
            const coinsB = await page.evaluate(() => window.__state.coins);
            await page.locator('.education-option').first().click();
            // Feedback auto-hides 1000ms after the click; the scene is heavier post-D-42
            // (road/coin instances now render), so poll instead of a fixed wait.
            let fbText = null;
            const fbT0 = Date.now();
            while (Date.now() - fbT0 < 3000) {
                fbText = await page.evaluate(() => {
                    const f = document.getElementById('educationFeedback');
                    return (f && f.style.display !== 'none' && f.textContent.trim().length > 0) ? f.textContent.trim() : null;
                });
                if (fbText) break;
                await page.waitForTimeout(50);
            }
            const fbVisible = !!fbText;
            const coinsA = await page.evaluate(() => window.__state.coins);
            log('education question shown+answerable', optCount >= 2 && fbVisible,
                `q="${qText.trim()}", options=${optCount}, feedback=${fbVisible}, coins ${coinsB}->${coinsA}`);
            await page.screenshot({ path: SHOT_DIR + '09-education-feedback.png' });
        } else {
            log('education question shown+answerable', false, 'no question within 90s');
        }
    } else {
        log('restart', false, 'skipped, no death');
        log('education', false, 'skipped, no death');
    }

    // === 8. Road continuity check ===
    const seam = await page.evaluate(async () => {
        const track = await import('./js/track.js');
        const { state } = await import('./js/config.js');
        const d = state.distance;
        let maxStep = 0, prev = null;
        for (let x = d - 20; x <= d + 60; x += 0.5) {
            const p = track.getWorldPositionAt(x);
            const cur = { x: p.x, z: p.z };
            if (prev) {
                const step = Math.hypot(cur.x - prev.x, cur.z - prev.z);
                if (step > maxStep) maxStep = step;
            }
            prev = cur;
        }
        return { maxStep, distance: d };
    });
    log('road continuity (max seam step < 1.0)', seam.maxStep < 1.0, `maxStep=${seam.maxStep.toFixed(3)} at distance=${seam.distance.toFixed(1)}`);
    await page.screenshot({ path: SHOT_DIR + '10-final.png' });

} catch (e) {
    log('FATAL', false, String(e).split('\n')[0]);
    try { await page.screenshot({ path: SHOT_DIR + '99-fatal.png' }); } catch {}
}

console.log('\n=== SUMMARY ===');
console.log('PageErrors:', pageErrors.length);
pageErrors.slice(0, 5).forEach(e => console.log('  PE:', e.split('\n')[0]));
console.log('ConsoleErrors:', consoleErrors.length);
consoleErrors.slice(0, 5).forEach(e => console.log('  CE:', e.split('\n')[0]));
console.log('Checks:', results.filter(r => r.pass).length + '/' + results.length + ' passed');
await browser.close();
process.exit(results.every(r => r.pass) && pageErrors.length === 0 ? 0 : 1);