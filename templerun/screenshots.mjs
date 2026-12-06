import { chromium } from 'playwright';

const app = await chromium.launch();
const page = await app.newPage();

let errors = [];
page.on('pageerror', err => {
  errors.push(err.message);
});

await page.goto('http://localhost:8765/templerun/index.html');
await new Promise(r => setTimeout(r, 3000));

// Click the PLAY button to start the game
await page.evaluate(() => {
  const playBtn = document.querySelector('.play-button') ||
                  document.querySelector('[class*="play"]');
  if (playBtn) {
    playBtn.click();
  } else {
    const allElements = document.querySelectorAll('*');
    for (const el of allElements) {
      if ((el.textContent || '').includes('PLAY')) {
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        break;
      }
    }
  }
});

// Wait for game to start and run for a bit
await new Promise(r => setTimeout(r, 3000));

const screen1 = await page.screenshot({ path: 'templerun/screenshot-running-1.png', type: 'jpeg' });

// Wait more for the track to extend further (if game is playing)
await new Promise(r => setTimeout(r, 5000));

const screen2 = await page.screenshot({ path: 'templerun/screenshot-running-2.png', type: 'jpeg' });

const screen3 = await page.screenshot({ path: 'templerun/screenshot-running-3.png', type: 'jpeg' });

if (errors.length > 0) {
  console.log('\n=== Page Errors ===');
  for (const err of errors) {
    console.log(err);
  }
}

await app.close();
