// D-42 real-game probe: does enabling the disabled source/template meshes make the track render,
// and does it STAY rendered as the player moves far from the origin (frustum-culling concern)?
// Captures screenshots at start and after jumping the player far along the track.
import { chromium } from 'playwright';
import fs from 'fs';

const SHOT = 'C:/Users/admin/git/edugames4children/docs/evidence-t41/';
fs.mkdirSync(SHOT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 90000 });
await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });
await page.click('#playButton');
await page.waitForFunction(() => window.__state.gamePhase === 'playing', { timeout: 20000 });
await page.waitForTimeout(1500); // let a few track pieces generate

// --- Baseline (bug state): how many meshes are disabled? ---
const baseline = await page.evaluate(() => {
    const scene = window.BABYLON.Engine.LastCreatedEngine.scenes[0];
    const disabled = scene.meshes.filter(m => !m.isEnabled());
    return { totalMeshes: scene.meshes.length, disabledCount: disabled.length,
             activeMeshes: scene.getActiveMeshes().length };
});
await page.screenshot({ path: SHOT + '01-baseline-bug.png' });

// --- Enable ALL disabled meshes at runtime (the regression doc's experiment) ---
const afterEnable = await page.evaluate(() => {
    const scene = window.BABYLON.Engine.LastCreatedEngine.scenes[0];
    let enabled = 0;
    for (const m of scene.meshes) { if (!m.isEnabled()) { m.setEnabled(true); enabled++; } }
    return { enabledNow: enabled, activeMeshes: scene.getActiveMeshes().length };
});
await page.waitForTimeout(800);
await page.screenshot({ path: SHOT + '02-after-enable-start.png' });

// --- Jump the player FAR along the track (distance 400) and see if track still renders ---
await page.evaluate(() => { window.__state.distance = 400; });
await page.waitForTimeout(1500);
const farState = await page.evaluate(() => {
    const scene = window.BABYLON.Engine.LastCreatedEngine.scenes[0];
    return { distance: window.__state.distance, activeMeshes: scene.getActiveMeshes().length };
});
await page.screenshot({ path: SHOT + '03-after-enable-far.png' });

console.log('baseline:', JSON.stringify(baseline));
console.log('afterEnable:', JSON.stringify(afterEnable));
console.log('farState:', JSON.stringify(farState));
console.log('PageErrors:', errors.length);
await browser.close();