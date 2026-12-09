// probe-t50-url-render-capture.mjs — T-50：逐一打开 3 个 https 截图 URL，截图证明其渲染为真实位图
// 用法：node templerun/probe-t50-url-render-capture.mjs <outdir>
import { chromium } from 'playwright';
import fs from 'node:fs';

const OUT = process.argv[2];
const URLS = [
    ['url1-seam-topdown', 'https://agents.nuwaos.com/f/file_Dy1eaXwcxGtn'],
    ['url2-lturn-oblique', 'https://agents.nuwaos.com/f/file_Uey9cy6RvhT7'],
    ['url3-postrun-character', 'https://agents.nuwaos.com/f/file_y9yyWdXeT4LC'],
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
for (const [name, url] of URLS) {
    const resp = await page.goto(url, { waitUntil: 'load' });
    const ct = resp.headers()['content-type'];
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/${name}.png` });
    console.log(name, url, 'content-type=' + ct, 'status=' + resp.status());
}
await browser.close();