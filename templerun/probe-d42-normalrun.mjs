// D-42 clean test: enable source meshes, then let the player run NORMALLY (game loop advances
// distance). Screenshot at increasing distances to see if the track stays rendered as the player
// moves away from the origin (where the source/template meshes sit).
import { chromium } from 'playwright';
import fs from 'fs';

const SHOT = 'C:/Users/admin/git/edugames4children/docs/evidence-t41/';
fs.mkdirSync(SHOT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 90000 });
await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });
await page.click('#playButton');
await page.waitForFunction(() => window.__state.gamePhase === 'playing', { timeout: 20000 });

// Enable all disabled meshes once.
await page.evaluate(() => {
    const scene = window.BABYLON.Engine.LastCreatedEngine.scenes[0];
    for (const m of scene.meshes) { if (!m.isEnabled()) m.setEnabled(true); }
});

async function snap(label) {
    const d = await page.evaluate(() => Math.round(window.__state.distance));
    await page.screenshot({ path: SHOT + label + '.png' });
    return d;
}

const d0 = await snap('10-run-d0');
await page.waitForTimeout(4000);
const d1 = await snap('11-run-d1');
await page.waitForTimeout(6000);
const d2 = await snap('12-run-d2');
await page.waitForTimeout(8000);
const d3 = await snap('13-run-d3');

console.log('distances:', d0, d1, d2, d3);
console.log('PageErrors:', errors.length);
await browser.close();