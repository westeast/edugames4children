// 《模拟飞行 · C919 模拟飞行课堂》——程序化 Canvas 动画"小视频"
// 无外部视频资源，rAF 驱动的分镜幻灯片循环播放。分四幕：
//   ① 机身结构认知  ② 操纵与油门  ③ 起飞流程  ④ 反桨警告（空中开反桨=坠机）
export const LESSON_SCENES = [
  { id: 'structure', title: '第一课 · 认识 C919', dur: 8 },
  { id: 'controls', title: '第二课 · 操纵与油门', dur: 7 },
  { id: 'takeoff', title: '第三课 · 起飞流程', dur: 8 },
  { id: 'reverse', title: '第四课 · 反桨警告', dur: 7 }
];
const TOTAL = LESSON_SCENES.reduce((s, x) => s + x.dur, 0);

function fmt(t) { return t.toFixed(1) + 's'; }

// ---------- 各幕绘制 ----------
function drawStructure(ctx, w, h, t) {
  // C919 侧视轮廓（程序化画法）+ 依次点亮的标注
  const cx = w * 0.5, cy = h * 0.52;
  const L = w * 0.62;
  ctx.save();
  ctx.translate(cx, cy);
  // 机身
  ctx.fillStyle = '#eef3f8';
  ctx.strokeStyle = '#9fb4c8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-L / 2, 0);
  ctx.quadraticCurveTo(-L / 2 + 10, -16, -L * 0.3, -18);
  ctx.lineTo(L * 0.32, -18);
  ctx.quadraticCurveTo(L * 0.46, -16, L * 0.5, -2);      // 尾锥上沿
  ctx.lineTo(L * 0.5, 6);
  ctx.quadraticCurveTo(L * 0.2, 20, -L * 0.28, 20);       // 机腹
  ctx.quadraticCurveTo(-L * 0.46, 18, -L / 2, 4);          // 机头下沿
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // 驾驶舱风挡
  ctx.fillStyle = '#27455e';
  ctx.beginPath();
  ctx.moveTo(-L * 0.47, -8); ctx.lineTo(-L * 0.4, -14); ctx.lineTo(-L * 0.36, -8);
  ctx.closePath(); ctx.fill();
  // 机翼
  ctx.fillStyle = '#dfe8f0';
  ctx.beginPath();
  ctx.moveTo(-L * 0.05, 6); ctx.lineTo(L * 0.16, 34); ctx.lineTo(L * 0.26, 34); ctx.lineTo(L * 0.1, 6);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // 发动机短舱（LEAP-1C）
  ctx.fillStyle = '#c8d4de';
  ctx.fillRect(L * 0.02, 12, L * 0.09, 12);
  ctx.strokeRect(L * 0.02, 12, L * 0.09, 12);
  // 垂尾
  ctx.fillStyle = '#d43a2f';
  ctx.beginPath();
  ctx.moveTo(L * 0.34, -16); ctx.lineTo(L * 0.46, -52); ctx.lineTo(L * 0.5, -52); ctx.lineTo(L * 0.44, -14);
  ctx.closePath(); ctx.fill();
  ctx.restore();

  const parts = [
    { x: cx - L * 0.44, y: cy - 30, label: '驾驶舱 · 双人制玻璃座舱', at: 1.0 },
    { x: cx - L * 0.1, y: cy + 46, label: '客舱 · 单通道 158~192 座', at: 2.6 },
    { x: cx + L * 0.12, y: cy + 60, label: '超临界机翼 · 减阻省油', at: 4.2 },
    { x: cx + L * 0.06, y: cy + 40, label: 'LEAP-1C 发动机', at: 5.6 },
    { x: cx + L * 0.42, y: cy - 66, label: '红色尾翼 · 中国元素涂装', at: 6.8 }
  ];
  ctx.font = 'bold 15px "Microsoft YaHei", sans-serif';
  for (const p of parts) {
    if (t < p.at) continue;
    const a = Math.min(1, (t - p.at) / 0.5);
    ctx.globalAlpha = a;
    ctx.strokeStyle = '#ffd84a';
    ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffe9a3';
    const tx = p.x < cx ? p.x - 150 : p.x + 14;
    ctx.fillText(p.label, tx, p.y + 5);
    ctx.globalAlpha = 1;
  }
}

function drawControls(ctx, w, h, t) {
  // 左：油门杆动画；右：操纵盘（驾驶杆）动画；下方步骤字幕由通用层绘制
  const step = Math.floor(t / 2.4) % 3;   // 0 加油门 1 配平/襟翼 2 转向
  // 油门杆
  const tx = w * 0.28, ty = h * 0.78;
  ctx.save();
  ctx.translate(tx, ty);
  ctx.strokeStyle = '#8fa3b8'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-40, 0); ctx.lineTo(40, 0); ctx.stroke();
  const leverX = -40 + (step === 0 ? Math.min(1, t / 2.2) : 1) * 80;
  ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(leverX, 0); ctx.lineTo(leverX, -54); ctx.stroke();
  ctx.fillStyle = '#ff5f4d';
  ctx.beginPath(); ctx.arc(leverX, -58, 9, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#cfe0ef'; ctx.font = '14px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(step === 0 ? '① 缓慢推油门至起飞功率' : '油门已推到起飞位', tx, ty + 30);
  // 操纵盘
  const px = w * 0.7, py = h * 0.55;
  ctx.save();
  ctx.translate(px, py);
  ctx.strokeStyle = '#8fa3b8'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.stroke();
  const ang = step === 2 ? Math.sin(t * 2) * 0.5 : 0;
  ctx.rotate(ang);
  ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 40); ctx.lineTo(0, -34); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-26, -34); ctx.lineTo(26, -34); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#cfe0ef';
  ctx.fillText(step === 2 ? '③ 方向舵/前轮转向：地面滑行用方向 pedal' : '② 起飞前配平 · 襟翼取起飞位', px, py + 84);
  ctx.textAlign = 'left';
}

function drawTakeoff(ctx, w, h, t) {
  // 跑道滑跑 → 抬前轮 → 离地爬升 的侧面示意
  const groundY = h * 0.74;
  ctx.strokeStyle = '#5d7085'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, groundY); ctx.lineTo(w, groundY); ctx.stroke();
  // 跑道虚线滚动
  ctx.strokeStyle = '#9fb4c8'; ctx.setLineDash([18, 14]);
  ctx.lineDashOffset = -(t * 260) % 32;
  ctx.beginPath(); ctx.moveTo(0, groundY + 8); ctx.lineTo(w, groundY + 8); ctx.stroke();
  ctx.setLineDash([]);
  // 飞机侧影沿进度移动并抬头
  const prog = Math.min(1, t / 6.5);
  const lift = prog < 0.55 ? 0 : (prog - 0.55) / 0.45;      // 后段离地
  const ax = w * (0.12 + prog * 0.7);
  const ay = groundY - 14 - lift * h * 0.34;
  const pitch = lift > 0 ? -0.16 : (prog > 0.4 ? -0.05 : 0);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(pitch);
  ctx.fillStyle = '#eef3f8';
  ctx.beginPath();
  ctx.moveTo(-46, 0); ctx.quadraticCurveTo(-40, -9, -10, -10); ctx.lineTo(30, -10);
  ctx.quadraticCurveTo(44, -8, 46, 0); ctx.quadraticCurveTo(20, 8, -30, 8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d43a2f';                                  // 垂尾
  ctx.beginPath(); ctx.moveTo(30, -9); ctx.lineTo(42, -30); ctx.lineTo(46, -28); ctx.lineTo(40, -8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c8d4de';                                    // 发动机
  ctx.fillRect(-6, 2, 16, 8);
  ctx.restore();
  // 速度表
  ctx.fillStyle = '#ffd84a'; ctx.font = 'bold 16px "Microsoft YaHei", sans-serif';
  ctx.fillText('滑跑加速 → V2 → 抬前轮 → 正上升率', w * 0.3, h * 0.2);
}

function drawReverse(ctx, w, h, t) {
  // 警告幕：空中开反桨 → 机头垂直向下
  ctx.fillStyle = t % 1 < 0.5 ? 'rgba(212,58,47,0.16)' : 'rgba(212,58,47,0.05)';
  ctx.fillRect(0, 0, w, h);
  const cx = w * 0.5, cy = h * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  const fall = Math.min(1, t / 3.2);
  ctx.rotate(fall * Math.PI / 2);          // 机头转到垂直向下（不翻滚，只低头）
  ctx.globalAlpha = 1 - fall * 0.55;
  ctx.fillStyle = '#eef3f8';
  ctx.beginPath();
  ctx.moveTo(0, -34); ctx.quadraticCurveTo(12, -10, 10, 26); ctx.lineTo(-10, 26);
  ctx.quadraticCurveTo(-12, -10, 0, -34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c8d4de';
  ctx.fillRect(-46, 2, 36, 8); ctx.fillRect(10, 2, 36, 8);   // 机翼
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ff6b5e';
  ctx.font = 'bold 22px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  if (t > 1.2) ctx.fillText('⚠️ 空中打开地面模式/反桨 = 失控垂直坠毁！', cx, h * 0.16);
  if (t > 3.4) {
    ctx.fillStyle = '#ffe9a3'; ctx.font = '16px "Microsoft YaHei", sans-serif';
    ctx.fillText('正确做法：先放下起落架 → 落地后在地面使用反桨减速', cx, h * 0.9);
  }
  ctx.textAlign = 'left';
}

const SCENE_DRAW = { structure: drawStructure, controls: drawControls, takeoff: drawTakeoff, reverse: drawReverse };
const CAPTIONS = {
  structure: ['C919 是中国商飞研制的喷气式干线客机', '最大航程约 4000~5500 公里，能飞大城市航线'],
  controls: ['油门杆控制发动机功率，起飞要缓慢推稳', '滑行时用方向 pedal 转向，别猛打'],
  takeoff: ['滑跑加速到 V2 后柔和拉杆抬前轮', '离地后保持正上升率，收起落架'],
  reverse: ['反桨只能在地面用！空中开=坠机', '记住：放起落架 → 接地 → 反桨减速']
};

/**
 * 播放课堂动画。返回 { stop() }。canvas 尺寸由 CSS 决定，这里按 clientWidth 自适应。
 */
export function playC919Lesson(canvas, onSceneChange) {
  const ctx = canvas.getContext('2d');
  let raf = 0;
  let start = performance.now();
  let stopped = false;
  let lastSceneId = '';

  function frame(now) {
    if (stopped) return;
    const w = canvas.clientWidth || 480;
    const hgt = canvas.clientHeight || 270;
    if (canvas.width !== w * devicePixelRatio || canvas.height !== hgt * devicePixelRatio) {
      canvas.width = w * devicePixelRatio;
      canvas.height = hgt * devicePixelRatio;
    }
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    // 背景
    const grad = ctx.createLinearGradient(0, 0, 0, hgt);
    grad.addColorStop(0, '#0b1a2a');
    grad.addColorStop(1, '#123049');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, hgt);

    const elapsed = (now - start) / 1000;
    let t = elapsed % TOTAL;
    // 找当前幕
    let acc = 0, scene = LESSON_SCENES[0], local = 0;
    for (const s of LESSON_SCENES) {
      if (t < acc + s.dur) { scene = s; local = t - acc; break; }
      acc += s.dur;
    }
    SCENE_DRAW[scene.id](ctx, w, hgt, local);

    // 顶部标题条
    ctx.fillStyle = 'rgba(4,12,22,0.72)';
    ctx.fillRect(0, 0, w, 30);
    ctx.fillStyle = '#ffd84a';
    ctx.font = 'bold 15px "Microsoft YaHei", sans-serif';
    ctx.fillText('🎬 模拟飞行 · C919 模拟飞行课堂 — ' + scene.title, 10, 20);
    // 底部字幕
    const caps = CAPTIONS[scene.id] || [];
    if (caps.length) {
      const cap = caps[Math.min(caps.length - 1, Math.floor(local / (scene.dur / caps.length)))];
      ctx.fillStyle = 'rgba(4,12,22,0.72)';
      ctx.fillRect(0, hgt - 30, w, 30);
      ctx.fillStyle = '#e8f2fb';
      ctx.font = '14px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cap, w / 2, hgt - 10);
      ctx.textAlign = 'left';
    }
    // 进度点
    for (let i = 0; i < LESSON_SCENES.length; i++) {
      ctx.fillStyle = LESSON_SCENES[i].id === scene.id ? '#ffd84a' : 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.arc(w - 16 - (LESSON_SCENES.length - 1 - i) * 14, 15, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (scene.id !== lastSceneId) {
      lastSceneId = scene.id;
      onSceneChange?.(scene);
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return {
    stop() { stopped = true; cancelAnimationFrame(raf); }
  };
}