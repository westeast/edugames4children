import { chromium } from 'playwright';

const app = await chromium.launch();
const page = await app.newPage();

await page.goto('http://localhost:8765/templerun/probe-transforms.html');
await new Promise(r => setTimeout(r, 3000));

// Access the probe results from the page context
const data = await page.evaluate(() => {
  return window._meshData;
});

console.log(JSON.stringify(data, null, 2));

await app.close();
