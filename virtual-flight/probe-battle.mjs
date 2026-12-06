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
await page.evaluate(() => {
  const d = window.__flightSimDebug;
  const w = d.world;
  const p = d.player;
  const island = w.localToWorld(w.outpost.soldiers[0].group.position.clone());
  const b = w.basisAt(island);
  p.object.position.copy(island)
    .addScaledVector(b.up, 75)
    .addScaledVector(b.east, 130)
    .addScaledVector(b.north, -170);
  p.lastPos.copy(p.object.position);
  p.onGround = false;
  p.airborne = true;
  p.speed = 55;
  p.throttle = 0.55;
  p.altitude = 75;
  p.distanceTravelled = 3000;
  for (const s of w.outpost.soldiers) {
    s.nextShot = 0.05 + Math.random() * 0.4;
    if (s.rocket) s.nextRocket = 0.35;
  }
});
await new Promise((r) => setTimeout(r, 450));
await page.screenshot({ path: 'test-shots/probe-battle.png' });
await new Promise((r) => setTimeout(r, 1400));
await page.screenshot({ path: 'test-shots/probe-battle-rocket.png' });
console.log(await page.evaluate(() => {
  const d = window.__flightSimDebug;
  return {
    phase: d.phase,
    enemyMissiles: d.snapshot.enemyMissileCount,
    soldiersAlive: d.snapshot.soldiersAlive,
    altitude: d.snapshot.altitude,
    tracers: d.world.group.children.filter?.length
  };
}));
console.log('errors', JSON.stringify(errors));
await browser.close();
