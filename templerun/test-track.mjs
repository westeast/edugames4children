import { chromium } from 'playwright';

const app = await chromium.launch();
const page = await app.newPage();

let errors = [];

page.on('console', msg => {
  const text = msg.text();
  if (text.includes('error') || text.includes('Error') || text.includes('Failed')) {
    console.log('CONSOLE:', text);
  }
});

page.on('pageerror', err => {
  errors.push(err.message);
  console.log('PAGE ERROR:', err.message);
});

await page.goto('http://localhost:8765/templerun/index.html');
await new Promise(r => setTimeout(r, 3000));

console.log('\n=== Errors found ===');
for (const e of errors) {
  console.log(e);
}
if (errors.length === 0) {
  console.log('No JS errors detected');
}

await app.close();
