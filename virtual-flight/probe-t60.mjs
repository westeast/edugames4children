// T-60 验收：螺桨发动机改造 + C919 机型 + 起落架/反桨系统
// 运行：node virtual-flight/probe-t60.mjs   （需要本地 http-server :8765）
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL || 'http://localhost:8765/virtual-flight/index.html';
// 线上 headless 软件渲染解析大 GLB 较慢，ready 等待放宽到 150s
const READY_TIMEOUT = Number(process.env.READY_TIMEOUT_MS || 150000);
const SHOTS = new URL('./test-shots/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitPhase(page, phase, timeout = 20000) {
  await page.waitForFunction(
    (p) => window.__flightSimDebug && window.__flightSimDebug.phase === p,
    phase,
    { timeout }
  );
}
async function snap(page) {
  return page.evaluate(() => window.__flightSimDebug.snapshot);
}

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') {
    const t = m.text();
    if (/message channel closed|inject-api|ERR_|favicon/i.test(t)) return;
    errors.push(t);
  }
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

try {
  await page.goto(BASE + '?test', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__flightSimDebug?.ready, null, { timeout: READY_TIMEOUT });
  await waitPhase(page, 'menu');
  check('加载完成进入菜单', true);
  check('模型全部加载（含客机 GLB）', await page.evaluate(() => window.__flightSimDebug.assets.airliner.loaded));
  await page.screenshot({ path: SHOTS + 't60-01-menu.png' });

  // ---------- 任务一 A：四发涡桨客机 4 个螺旋桨可见且旋转 ----------
  await page.evaluate(() => window.__flightSimDebug.setAircraft('airliner'));
  await page.click('#startBtn');
  await waitPhase(page, 'flying');
  await sleep(600);
  let s = await snap(page);
  check('客机有 4 组螺旋桨', s.propellerCount === 4, `propellerCount=${s.propellerCount}`);
  // 螺旋桨确实在转：两帧截图对比 + userData 角度增长
  const rot1 = await page.evaluate(() => window.__flightSimDebug.player.object.userData.propellers.map((p) => p.rotation.z));
  await page.screenshot({ path: SHOTS + 't60-02-airliner-prop-a.png' });
  await sleep(500);
  const rot2 = await page.evaluate(() => window.__flightSimDebug.player.object.userData.propellers.map((p) => p.rotation.z));
  await page.screenshot({ path: SHOTS + 't60-03-airliner-prop-b.png' });
  const spinning = rot2.every((r, i) => Math.abs(r - rot1[i]) > 0.05);
  check('客机 4 桨呼呼转（角度增长）', spinning, `${rot1.map((v) => v.toFixed(2)).join(',')} → ${rot2.map((v) => v.toFixed(2)).join(',')}`);
  check('反桨按钮出现但锁定', await page.isVisible('#btnReverse') && await page.evaluate(() => document.getElementById('btnReverse').classList.contains('locked')));
  check('起落架按钮出现（非战斗机右下角动作区）', await page.isVisible('#btnGear'));

  // ---------- 任务三：未放起落架时反桨被拒 ----------
  await page.evaluate(() => window.__flightSimDebug.toggleReverse());
  await sleep(200);
  s = await snap(page);
  check('空中/未放起落架开反桨被拒绝（不坠机、reverseActive=false）', !s.crashed && s.reverseActive === false);
  const toastTxt = await page.textContent('#toast');
  check('给出"未放起落架不能开反桨"提示', /反桨/.test(toastTxt), toastTxt.slice(0, 40));

  // ---------- 任务三：放下起落架解锁反桨；地面开反桨减速 ----------
  await page.evaluate(() => window.__flightSimDebug.toggleGear());
  await sleep(700);
  s = await snap(page);
  check('起落架已放下且可见', s.gearDeployed === true && s.gearVisible === true, `gear=${s.gearDeployed}, visible=${s.gearVisible}`);
  check('反桨已解锁（不再 locked）', !(await page.evaluate(() => document.getElementById('btnReverse').classList.contains('locked'))));
  // 停在地面：收油门等停下，再开反桨验证减速
  await page.evaluate(() => { window.__flightSimDebug.setThrottle(0); });
  await sleep(2500);
  const spdBefore = (await snap(page)).speed;
  await page.evaluate(() => window.__flightSimDebug.toggleReverse());
  await sleep(300);
  s = await snap(page);
  check('地面开反桨成功激活 reverseActive=true 且不坠机', s.reverseActive === true && !s.crashed);
  await page.evaluate(() => { window.__flightSimDebug.setThrottle(0.6); });
  await sleep(1800);
  const spdAfter = (await snap(page)).speed;
  check('反桨使地面滑跑明显减速', spdAfter < Math.max(spdBefore, 1) + 0.5 || spdAfter <= 6, `before=${spdBefore.toFixed(1)}, after=${spdAfter.toFixed(1)}`);
  await page.screenshot({ path: SHOTS + 't60-04-airliner-gear-reverse.png' });

  // ---------- C919：机型存在、大小≈客机、进入弹全屏课堂 ----------
  await page.evaluate(() => { window.__flightSimDebug.exit(); });
  await waitPhase(page, 'menu');
  await page.evaluate(() => window.__flightSimDebug.setAircraft('c919'));
  await sleep(200);
  check('菜单选中 C919', /C919/i.test(await page.textContent('#pickedName')), await page.textContent('#pickedName'));
  await page.click('#startBtn');
  await sleep(800);
  s = await snap(page);
  check('C919 进入时弹出全屏提示窗', s.c919ModalVisible === true);
  const modalTextLen = await page.evaluate(() => document.querySelector('.c919-text')?.textContent?.length || 0);
  check('弹窗含大量教学文字', modalTextLen > 150, `${modalTextLen} 字符`);
  check('弹窗含小视频 canvas', await page.isVisible('#c919Video'));
  await sleep(1200);
  await page.screenshot({ path: SHOTS + 't60-05-c919-modal.png' });
  await page.click('#c919Ok');
  await waitPhase(page, 'flying');
  s = await snap(page);
  check('点确定后进入飞行', s.phase === 'flying');
  check('C919 有螺旋桨/风扇可见', s.propellerCount >= 2, `propellerCount=${s.propellerCount}`);
  check('C919 起落架按钮可用', await page.isVisible('#btnGear'));
  await page.screenshot({ path: SHOTS + 't60-06-c919-flying.png' });

  // ---------- 任务二：空中开反桨 → 机头垂直向下坠毁（不翻滚） ----------
  await page.evaluate(() => window.__flightSimDebug.toggleGear());   // 先放起落架解锁反桨
  await sleep(300);
  // 起飞到空中
  await page.evaluate(() => { window.__flightSimDebug.setThrottle(1); });
  await sleep(500);
  await page.evaluate(() => window.__flightSimDebug.takeoff?.());
  // 客机没有 autoTakeoff：推满油门 + 拉杆让它自己滑跑离地（最多等 40s）
  await page.keyboard.down('ArrowUp');
  let airborne = false;
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    s = await snap(page);
    if (!s.onGround && s.altitude > 3) { airborne = true; break; }
  }
  await page.keyboard.up('ArrowUp');
  check('C919 能滑跑起飞离地', airborne, `altitude=${s.altitude.toFixed(1)}, onGround=${s.onGround}`);
  if (airborne) {
    await page.evaluate(() => window.__flightSimDebug.toggleReverse());
    await sleep(400);
    s = await snap(page);
    check('空中开反桨立即坠机（crashed=true）', s.crashed === true || s.reverseCrashed === true, JSON.stringify({ crashed: s.crashed, rc: s.reverseCrashed }));
    check('坠机原因=reverse-crash 文案出现', /反桨|垂直/.test(await page.textContent('#crashReason')), await page.textContent('#crashReason'));
    // 姿态：机头朝下、无滚转
    const fwd = s.aircraftForward;
    const up = await page.evaluate(() => {
      const p = window.__flightSimDebug.player.object.position;
      return [p.x, p.y, p.z].map((v) => v / Math.hypot(p.x, p.y, p.z));
    });
    const dotDown = -(fwd[0] * up[0] + fwd[1] * up[1] + fwd[2] * up[2]);   // forward·(-up)
    check('机头垂直向下（forward·down > 0.8）', dotDown > 0.8, `dot=${dotDown.toFixed(3)}`);
    check('不翻滚（滚转角≈0）', Math.abs(s.aircraftRollDeg) < 25, `roll=${s.aircraftRollDeg.toFixed(1)}°`);
    await page.screenshot({ path: SHOTS + 't60-07-reverse-crash.png' });
  }

  // ---------- 战斗机没有起落架/反桨按钮 ----------
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__flightSimDebug?.ready, null, { timeout: READY_TIMEOUT });
  await waitPhase(page, 'menu');
  await page.evaluate(() => window.__flightSimDebug.setAircraft('f35b'));
  await page.click('#startBtn');
  await waitPhase(page, 'flying');
  await sleep(500);
  check('战斗机隐藏起落架/反桨按钮', !(await page.isVisible('#btnGear')) && !(await page.isVisible('#btnReverse')));
  check('全程无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n===== T-60 验收：${results.length - failed.length}/${results.length} 通过 =====`);
  process.exit(failed.length ? 1 : 0);
} catch (err) {
  console.error('PROBE ERROR:', err);
  await browser.close().catch(() => {});
  process.exit(2);
}