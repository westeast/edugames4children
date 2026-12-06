import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:8765/virtual-flight/index.html?test', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__flightSimDebug?.ready, null, { timeout: 60000 });
await page.waitForFunction(() => window.__flightSimDebug.phase === 'menu');
await page.click('#startBtn');
await page.waitForFunction(() => window.__flightSimDebug.phase === 'flying', null, { timeout: 20000 });
await page.evaluate(() => window.__flightSimDebug.pause());
await page.evaluate(() => { const el = document.getElementById('pauseOverlay'); if (el) el.style.display = 'none'; });
await page.evaluate(() => {
  const d = window.__flightSimDebug;
  const w = d.world;
  const local = w.outpost.soldiers[0].group.position.clone();
  const island = w.localToWorld(local);
  const b = w.basisAt(island);
  d.camera.position.copy(island).addScaledVector(b.east, 230).addScaledVector(b.up, 55).addScaledVector(b.north, -40);
  d.camera.up.copy(b.up);
  d.camera.lookAt(island.clone().addScaledVector(b.up, 2));
  d.camera.updateMatrixWorld();
});
await new Promise((r) => setTimeout(r, 700));
await page.screenshot({ path: 'test-shots/probe-outpost.png' });

await page.evaluate(() => {
  const d = window.__flightSimDebug;
  const w = d.world;
  const local = w.outpost.soldiers[0].group.position.clone();
  const island = w.localToWorld(local);
  const b = w.basisAt(island);
  d.camera.position.copy(island).addScaledVector(b.up, 150).addScaledVector(b.east, 60).addScaledVector(b.north, 60);
  d.camera.up.copy(b.north);
  d.camera.lookAt(island);
  d.camera.updateMatrixWorld();
});
await new Promise((r) => setTimeout(r, 500));
await page.screenshot({ path: 'test-shots/probe-outpost-top.png' });
console.log('outpost', await page.evaluate(() => {
  const w = window.__flightSimDebug.world;
  return { soldiers: w.outpost.soldiers.length, rockets: w.outpost.soldiers.filter(s => s.rocket).length, villagers: w.villagerCount, mountains: w.mountainCount };
}));
console.log('errors', JSON.stringify(errors));
await browser.close();
