import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('console', msg => { if (msg.type() === 'error') console.log('CONSOLE-ERR:', msg.text()); });
page.on('pageerror', err => console.log('PAGEERROR:', err.message));
page.on('requestfailed', req => console.log('REQFAIL:', req.url(), req.failure() && req.failure().errorText));

await page.goto('http://localhost:8765/flight/index.html');
await page.waitForTimeout(4000);
const info = await page.evaluate(() => {
  const lp = document.getElementById('leftPanel');
  return {
    leftPanelDisplay: lp ? lp.style.display : 'no-el',
    gameStarted: window.gameState ? window.gameState.gameStarted : 'no-state',
    droneIdx: window.gameState ? window.gameState.currentDroneIdx : 'no-state',
    droneGroup: window.__flightDebug ? (!!window.__flightDebug.droneGroup) : 'no-debug',
    isPreflight: window.gameState ? window.gameState.isPreflight : 'no-state',
  };
});
console.log('INFO:', JSON.stringify(info, null, 2));
await browser.close();
