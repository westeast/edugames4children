import { chromium } from 'playwright';
import fs from 'fs';

const errors = [];
const browser = await chromium.launch();
const lines = [];
const log = (...a) => { const s = a.join(' '); console.log(s); lines.push(s); };

// ============ PHASE 1: preflight 演示中「装上云台」+「不展开机臂」 ============
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', m => { if (m.type() === 'error') errors.push('P1 CONSOLE: ' + m.text()); });
  page.on('pageerror', e => errors.push('P1 PAGEERROR: ' + e.message));
  await page.goto('http://localhost:8765/flight/index.html');
  // 等模块就绪且进入 preflight placement
  await page.waitForFunction(() =>
    window.selectDrone && window.preflightDebug && window.gameState && window.gameState.isPreflight === true,
    null, { timeout: 15000 });
  // 立即切到 Inspire 3（跳过 UI 弹窗，直接确认）
  await page.evaluate(() => { window.selectDrone(8); window.confirmInspire3(); });
  const idx = await page.evaluate(() => window.gameState.currentDroneIdx);
  log('[P1] preflight 中已切 Inspire 3, idx =', idx, '(expect 8)');

  // 开始部署（模拟回车放下背包）
  await page.evaluate(() => window.preflightDebug.pressEnter());
  log('[P1] 已按 Enter 开始部署');

  // 轮询演示机云台 y + 记录通知文字
  const r = await page.evaluate(() => new Promise(resolve => {
    const t0 = performance.now();
    const ys = [], notifs = [];
    let lastNotif = '';
    const tick = setInterval(() => {
      const scene = window.__flightDebug && window.__flightDebug.scene;
      let fg = null;
      if (scene) scene.traverse(c => { if (c.name === 'foldedGimbal') fg = c; });
      if (fg) ys.push(+fg.position.y.toFixed(2));
      const el = document.getElementById('notification');
      if (el && el.textContent && el.textContent !== lastNotif) { notifs.push(el.textContent); lastNotif = el.textContent; }
      if (performance.now() - t0 > 18000) { clearInterval(tick); resolve({ ys, notifs }); }
    }, 150);
  }));
  log('[P1] 装上云台 折叠机云台 y 序列:', r.ys.length ? r.ys.join(' → ') : '(未捕获 foldedGimbal)');
  const minY = r.ys.length ? Math.min(...r.ys) : 0.62;
  log('[P1] 云台下移到位:', minY < 0.2 ? 'PASS (从上方装入机身)' : 'FAIL (未降到机身)');
  log('[P1] 部署期间通知:', r.notifs.join(' | '));
  log('[P1] 出现「装上云台」:', r.notifs.some(n => n.includes('装上云台')));
  log('[P1] 未出现「展开机臂」:', !r.notifs.some(n => n.includes('展开')));

  // 等 preflight 完成
  await page.waitForFunction(() => window.gameState.isPreflight === false, null, { timeout: 30000 });
  log('[P1] preflight 完成，isLanded =', await page.evaluate(() => window.gameState.isLanded));
  await page.screenshot({ path: 'test-shots/inspire3-preflight-done.png' });
  await page.close();
}

// ============ PHASE 2: 弹窗交互 + 模型 + 起飞机臂 + 云台摇杆 + 状态 + 规划 ============
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', m => { if (m.type() === 'error') errors.push('P2 CONSOLE: ' + m.text()); });
  page.on('pageerror', e => errors.push('P2 PAGEERROR: ' + e.message));
  await page.goto('http://localhost:8765/flight/index.html');
  // 等模块就绪 → 按回车开始部署 → 等 preflight 完成（左面板显示）
  await page.waitForFunction(() =>
    window.selectDrone && window.preflightDebug && window.gameState, null, { timeout: 15000 });
  await page.evaluate(() => window.preflightDebug.pressEnter());
  await page.waitForFunction(() => window.gameState.isPreflight === false, null, { timeout: 35000 });
  await page.waitForTimeout(300);

  // 1. Inspire 3 卡片存在
  log('[P2] droneCard8 exists:', (await page.locator('#droneCard8').count()) > 0);

  // 2. 点卡片 → 中间确认弹窗（含取消/确认）
  await page.click('#droneCard8');
  await page.waitForTimeout(300);
  log('[P2] modal visible:', await page.evaluate(() => document.getElementById('inspire3Modal').style.display === 'flex'));
  const mText = await page.evaluate(() => document.getElementById('inspire3Modal').innerText);
  log('[P2] 提示含「极限机型」:', mText.includes('极限机型'), '| 取消:', mText.includes('取消'), '| 确认切换:', mText.includes('确认切换'));
  await page.screenshot({ path: 'test-shots/inspire3-modal.png' });

  // 3. 取消 → 保持当前机型 (Mini 5 Pro idx 7)
  await page.evaluate(() => document.getElementById('inspire3Modal').querySelector('.modal-btn.cancel').click());
  await page.waitForTimeout(200);
  log('[P2] 取消后 idx:', await page.evaluate(() => window.gameState.currentDroneIdx), '(expect 7)');

  // 4. 确认 → 切到 Inspire 3 (idx 8)
  await page.click('#droneCard8');
  await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById('inspire3Modal').querySelector('.modal-btn.primary').click());
  await page.waitForTimeout(500);
  log('[P2] 确认后 idx:', await page.evaluate(() => window.gameState.currentDroneIdx), '(expect 8)');

  // 5. 模型部件：前置高机身 + 下置云台 + 折叠机臂
  const m = await page.evaluate(() => {
    const g = window.__flightDebug.droneGroup;
    const names = [];
    g.traverse(c => { if (c.name) names.push(c.name); });
    return { hasGimbal: names.includes('inspireGimbal'), hasArms: names.some(n => n.startsWith('inspireArm')),
             hasBodyFront: names.includes('body_front'), hasBodySlope: names.includes('body_slope'),
             hasSkidFront: names.includes('skid_front') };
  });
  log('[P2] 模型部件:', JSON.stringify(m));

  // 6. 地面（未起飞）机臂在下方（rotation.z 约 -0.4）
  const armFold = await page.evaluate(() => {
    const g = window.__flightDebug.droneGroup;
    const r = [];
    g.traverse(c => { if (c.name && c.name.startsWith('inspireArm')) r.push(+c.rotation.z.toFixed(3)); });
    return r;
  });
  log('[P2] 地面机臂角度(负=在机身下方):', JSON.stringify(armFold));
  await page.screenshot({ path: 'test-shots/inspire3-grounded.png' });

  // 7. 云台摇杆显示（起飞后）
  await page.waitForTimeout(300);
  log('[P2] gimbalPad 显示:', await page.evaluate(() => document.getElementById('gimbalPad').style.display !== 'none'));

  // 8. 空格起飞 → 机臂慢慢升到机身上方（约 +0.35）
  await page.keyboard.press('Space');
  await page.waitForTimeout(1500);
  const armMid = await page.evaluate(() => {
    const g = window.__flightDebug.droneGroup;
    const r = [];
    g.traverse(c => { if (c.name && c.name.startsWith('inspireArm')) r.push(+c.rotation.z.toFixed(3)); });
    return r;
  });
  await page.waitForTimeout(3000);
  const armUp = await page.evaluate(() => {
    const g = window.__flightDebug.droneGroup;
    const r = [];
    g.traverse(c => { if (c.name && c.name.startsWith('inspireArm')) r.push(+c.rotation.z.toFixed(3)); });
    return r;
  });
  log('[P2] 起飞1.5s机臂:', JSON.stringify(armMid), ' 起飞4.5s机臂:', JSON.stringify(armUp), '(正=升到机身上方)');
  log('[P2] 起飞高度:', await page.evaluate(() => +window.gameState.dronePos.y.toFixed(1)));
  await page.screenshot({ path: 'test-shots/inspire3-airborne.png' });

  // 9. 云台摇杆拖动：上=俯仰上，右=转向右
  const pad = await page.evaluate(() => {
    const b = document.getElementById('gimbalPadBase');
    const r = b.getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  });
  await page.mouse.move(pad.cx, pad.cy); await page.mouse.down();
  await page.mouse.move(pad.cx, pad.cy - 22, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(200);
  let st = await page.evaluate(() => ({ pitch: window.gameState.gimbalPitch, pan: window.gameState.gimbalPan }));
  log('[P2] 摇杆向上 pitch/pan:', JSON.stringify(st), '(expect pitch>0)');
  await page.mouse.move(pad.cx, pad.cy); await page.mouse.down();
  await page.mouse.move(pad.cx + 22, pad.cy, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(200);
  st = await page.evaluate(() => ({ pitch: window.gameState.gimbalPitch, pan: window.gameState.gimbalPan }));
  log('[P2] 摇杆向右 pitch/pan:', JSON.stringify(st), '(expect pan>0)');
  await page.screenshot({ path: 'test-shots/inspire3-gimbal.png' });

  // 10. 飞行器状态
  const status = await page.evaluate(() => ({
    name: window.gameState.droneSpec.name, idx: window.gameState.currentDroneIdx,
    gear: window.gameState.currentGear, fpv: window.gameState.fpvMode,
    alt: +window.gameState.dronePos.y.toFixed(1), speed: +window.gameState.droneVel.length().toFixed(1),
    gimbalPitch: window.gameState.gimbalPitch, gimbalPan: window.gameState.gimbalPan,
    battery: +window.gameState.battery.toFixed(0),
  }));
  log('[P2] STATUS:', JSON.stringify(status));

  // 11. 规划模式
  await page.evaluate(() => window.toggleWaypoint());
  await page.waitForTimeout(400);
  log('[P2] waypoint modal 显示:', await page.evaluate(() => document.getElementById('waypointModal').style.display === 'flex'));
  await page.screenshot({ path: 'test-shots/inspire3-waypoint.png' });
  await page.close();
}

await browser.close();
log('ERRORS:', errors.length ? JSON.stringify(errors, null, 2) : 'none');
fs.writeFileSync('test-shots/inspire3-result.txt', lines.join('\n') + '\n\nERRORS:\n' + (errors.length ? errors.join('\n') : 'none'));
process.exit(errors.length ? 1 : 0);
