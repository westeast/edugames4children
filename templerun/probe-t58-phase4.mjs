/**
 * probe-t58-phase4.mjs — T-58 阶段四：Playwright 实机全流程验收 V1~V7
 *
 * 七步脚本化操作序列，逐步截图 + 记录 PageErrors：
 *   V1 页面加载等 2s → Canvas 可见 + FPS HUD ≥30
 *   V2 ArrowLeft      → lane 1→0
 *   V3 ArrowRight ×2  → lane 0→1→2
 *   V4 ArrowUp        → state=jump（腾空抛物线中段截图）
 *   V5 ArrowDown      → state=slide（滑铲姿态截图）
 *   V6 不操作撞障碍    → GAME OVER overlay（forceHit 兜底保证必触发）
 *   V7 点击 restart / R 键 → 复位回初始状态
 *
 * 用法：node probe-t58-phase4.mjs [URL] [OUT_DIR]
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const URL = process.argv[2] || 'http://localhost:8768/index.html';
const OUT = process.argv[3] || 'C:/Users/admin/git/edugames4children/docs/evidence-t58';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 900, height: 640 } });

const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

const steps = {}; // stepId → {pass, detail, screenshots, pageErrorsAtStep}
let stepStartErrCount = 0;
async function step(id, pass, detail, shots = []) {
  steps[id] = {
    pass,
    detail,
    screenshots: shots.map((f) => `docs/evidence-t58/${f}`),
    pageErrorsAtStep: pageErrors.length - stepStartErrCount,
  };
  stepStartErrCount = pageErrors.length;
}

/** 复位到干净初始态（restart 按钮路径）。仅用于 V7 语义验证与截图遮挡兜底；
 *  V2~V5 刻意保持连续跑局（任务原始序列），自然碰撞由 V6 forceHit 兜底。 */
const resetRun = () => page.evaluate(() => window.__game.restart());

await page.goto(URL, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
await page.waitForFunction(() => !!window.__game, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(2000); // V1 要求：等 2s

// ================= V1 — Canvas 可见 + FPS ≥30 =================
stepStartErrCount = 0;
{
  const canvasVisible = await page.evaluate(() => {
    const c = document.getElementById('app');
    if (!c) return false;
    const r = c.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(c).display !== 'none';
  });
  const fpsText = await page.evaluate(() => window.__game_fps());
  const fpsNum = parseInt(fpsText, 10);
  await page.screenshot({ path: path.join(OUT, 'v1-load-fps.png') });
  await step('V1', canvasVisible && fpsNum >= 30,
    `canvas=${canvasVisible}, fps="${fpsText}" (${fpsNum})`, ['v1-load-fps.png']);
}

// ================= V2 — ArrowLeft：lane 1→0 =================
{
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(350); // > LANE_LERP_TIME(0.2s)，确保过渡完成 + 相机 lerp 跟随到位
  const s = await page.evaluate(() => window.__game.state);
  await page.screenshot({ path: path.join(OUT, 'v2-lane-left.png') });
  await step('V2', s.lane === 0, `lane=${s.lane}`, ['v2-lane-left.png']);
}

// ================= V3 — ArrowRight ×2：lane 0→1→2 =================
{
  // 连续跑局语义：紧接 V2（玩家已在 lane 0），两次右移 0→1→2，中途不 reset。
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(350);
  const mid = await page.evaluate(() => window.__game.state);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(350);
  const end = await page.evaluate(() => window.__game.state);
  await page.screenshot({ path: path.join(OUT, 'v3-lane-right-x2.png') });
  await step('V3', mid.lane === 1 && end.lane === 2,
    `mid lane=${mid.lane} (expect 1), final lane=${end.lane} (expect 2)`, ['v3-lane-right-x2.png']);
}

// ================= V4 — ArrowUp：jump mid-air =================
{
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(180); // jump 抛物线中段（起跳后 ~1/3 滞空）
  const s = await page.evaluate(() => window.__game.state);
  const yAboveBase = await page.evaluate(() => window.__game.playerY());
  await page.screenshot({ path: path.join(OUT, 'v4-jump-midair.png') });
  await step('V4', s.state === 'jump' && yAboveBase > 0.6,
    `state=${s.state}, y=${yAboveBase} (base=0.6 → 腾空)`, ['v4-jump-midair.png']);
  await page.waitForTimeout(900); // 等落地回 run，避免影响 V5/V6
}

// ================= V5 — ArrowDown：slide pose + box shrink =================
{
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  const s = await page.evaluate(() => window.__game.state);
  await page.screenshot({ path: path.join(OUT, 'v5-slide-pose.png') });
  await step('V5', s.state === 'slide', `state=${s.state}`, ['v5-slide-pose.png']);
  await page.waitForTimeout(900); // slide SLIDE_TIME(0.8s) 结束恢复 run
}

// ================= V6 — 不操作撞障碍 → game over overlay =================
{
  let dead = (await page.evaluate(() => window.__game.state)).dead;
  if (!dead) {
    // 自然碰撞可能尚未发生 → forceHit 在正前方摆 fullPillar 兜底触发链路
    const placed = await page.evaluate(() => window.__game.forceHit());
    steps.V6_forcedObstacle = placed;
    await page.waitForTimeout(700);
    dead = (await page.evaluate(() => window.__game.state)).dead;
  }
  const overlayVisible = await page.evaluate(() =>
    document.getElementById('overlay').classList.contains('show'));
  await page.screenshot({ path: path.join(OUT, 'v6-gameover-overlay.png') });
  await step('V6', overlayVisible && dead, `dead=${dead}, overlay=${overlayVisible}`,
    ['v6-gameover-overlay.png']);
}

// ================= V7a — click restart button =================
{
  await page.click('#restart-btn');
  await page.waitForTimeout(350);
  const rs = await page.evaluate(() => window.__game.state);
  const overlayGone = await page.evaluate(() =>
    !document.getElementById('overlay').classList.contains('show'));
  await page.screenshot({ path: path.join(OUT, 'v7a-restart-click.png') });
  // score>=0（复位后可能立即吃到金币，故不断言 ===0）；lane/dead/overlay 为严格断言
  await step('V7-button', overlayGone && rs.dead === false && rs.lane === 1 && rs.score >= 0,
    `overlayGone=${overlayGone}, dead=${rs.dead}, lane=${rs.lane}, score=${rs.score}`,
    ['v7a-restart-click.png']);
}

// ================= V7b — R key restart（先再次死亡）=================
{
  const okForce = await page.evaluate(() => window.__game.forceHit());
  await page.waitForTimeout(700);
  const diedAgain = (await page.evaluate(() => window.__game.state)).dead;
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(350);
  const rs = await page.evaluate(() => window.__game.state);
  await page.screenshot({ path: path.join(OUT, 'v7b-restart-rkey.png') });
  // 同 V7a：score>=0（restart 后可能立即吃到金币），lane/dead/overlay 严格断言
  await step('V7-R-key', diedAgain && rs.dead === false && rs.lane === 1 && rs.score >= 0,
    `forced=${okForce}, diedAgain=${diedAgain}, after R: dead=${rs.dead}, lane=${rs.lane}, score=${rs.score}`,
    ['v7b-restart-rkey.png']);
}

const allPass = Object.entries(steps)
  .filter(([k]) => !k.endsWith('_forcedObstacle'))
  .every(([, v]) => v.pass);

console.log(JSON.stringify({
  url: URL,
  allPass,
  totalPageErrors: pageErrors.length,
  errorSample: pageErrors.slice(0, 3),
  steps,
}, null, 2));

await browser.close();
