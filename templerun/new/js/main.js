/**
 * main.js — 引导链 + 主循环（重写阶段二入口）
 *
 * 初始化 scene → player/input/track → RAF 主循环。
 * 阶段二在此串联：输入事件路由、难度曲线推进世界、AABB 碰撞判定、金币收集、
 * game over overlay + restart 按钮。本文件是唯一同时认识四模块的地方。
 */
import * as THREE from 'three';
import { SceneManager } from './scene.js';
import { Player } from './player.js';
import { InputManager } from './input.js';
import { TrackGenerator } from './track.js';
import { speedAt } from './config.js';

const canvas = document.getElementById('app');
const hudEl = document.getElementById('hud');
const overlayEl = document.getElementById('overlay');
const finalScoreEl = document.getElementById('final-score');
const restartBtn = document.getElementById('restart-btn');
const fpsEl = document.getElementById('fps');

// ---- 阶段三：FPS 监控 HUD（每 500ms 更新一次显示当前 fps，目标 ≥30fps）----
let _fpsFrames = 0;
let _fpsLastT = performance.now();
setInterval(() => {
  const now = performance.now();
  const fps = Math.round((_fpsFrames * 1000) / (now - _fpsLastT));
  _fpsFrames = 0;
  _fpsLastT = now;
  if (fpsEl) fpsEl.textContent = String(fps);
}, 500);
window.__game_fps = () => fpsEl ? fpsEl.textContent : null; // Playwright 探针读取

// ---- 1. 场景 ----
const sm = new SceneManager(canvas, { onFrame: update });

// ---- 2. 实体 ----
const player = new Player(sm.scene);
const input = new InputManager(canvas);
const track = new TrackGenerator(sm.scene);
track.ensureAhead(8);

// ---- 3. 计分 / 距离状态 ----
let distance = 0;     // 已行进米数（驱动难度曲线）
let score = 0;        // 得分（障碍 miss +1，金币 +1）
let elapsed = 0;      // 累计秒（相机呼吸感用）

/** 重开一局：复位玩家/赛道/计分并隐藏 overlay */
function restart() {
  distance = 0; score = 0;
  player.restart();
  // 清空在场段（连同子障碍/金币归还各自池），重置首段豁免后重新铺路
  while (track.activeSegs.length) {
    const g = track.activeSegs.pop();
    releaseSegmentIntoPools(g);
    g.visible = false; g.position.set(0, -999, 0);
    track.segPool.push(g);
  }
  track._firstSpawned = false;
  track.ensureAhead(8);
  overlayEl.classList.remove('show');
}

/** 把一段的子障碍/金币归还池（restart 时手动调用，逻辑同 track._releaseSegmentContents） */
function releaseSegmentIntoPools(group) {
  for (let k = group.children.length - 1; k >= 0; k--) {
    const child = group.children[k];
    if (child.userData && child.userData.type) {
      group.remove(child); child.visible = false; child.position.set(0, -999, 0);
      track.obstaclePool.push(child);
    } else if (track.activeCoins.some(c => c.mesh === child)) {
      group.remove(child); child.visible = false; child.position.set(0, -999, 0);
      track.coinPool.push(child);
    }
  }
}

restartBtn.addEventListener('click', restart);

// 阶段四（T-58）：R 键快捷重开 —— game over overlay 出现时按 R 等价于点按钮
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyR' && player.dead) restart();
});

// ---- 4. 主循环 ----
function update(dt) {
  elapsed += dt;

  // a) 消费输入事件队列 → 路由到 player 语义方法（每帧最多消费全部排空事件）
  for (const ev of input.drainEvents()) {
    switch (ev) {
      case 'swipeLeft':  player.laneLeft();   break;
      case 'swipeRight': player.laneRight();  break;
      case 'swipeUp':    player.jump();       break;
      case 'swipeDown':  player.slide();      break;
    }
  }

  // b) 推进世界：难度曲线 speed = baseSpeed + distance*accelRate
  if (!player.dead) {
    const speed = speedAt(distance);                 // config.js speedAt()
    distance += speed * dt;
    // 以前进量驱动玩家 Z（相机/赛道跟随），等价于「玩家在原地、世界后退」
    player.mesh.position.z -= speed * dt;
    player.update(dt);

    // c) 赛道回收+预铺
    track.recycleBehind(player.mesh.position);
    track.ensureAhead(8);

    // d) 碰撞判定：AABB 相交测试（玩家 vs 前方最近障碍）
    testObstacleCollision();
    // e) 金币收集
    testCoinPickup();
    // f) miss 计分：被躲过的障碍滑到玩家身后 → +1
    scorePassedObstacles();
  } else {
    // dead：仅刷新 box 保持视觉一致，不推进
    player.refreshBox();
  }

  // f) HUD
  hudEl.querySelector('#score').textContent = score;
  hudEl.querySelector('#dist').textContent = distance.toFixed(1);
  _fpsFrames++;                                // FPS counter：update() 即一帧回调

  // g) 相机跟随（lerp，阶段二无震动特效）
  const camTarget = new THREE.Vector3(
    player.mesh.position.x * 0.6,
    4.2 + Math.sin(elapsed * 0.7) * 0.15,
    player.mesh.position.z + 8,
  );
  sm.camera.position.lerp(camTarget, Math.min(1, dt * 5));
  sm.camera.lookAt(player.mesh.position.x * 0.4, 1.2, player.mesh.position.z - 6);

  // h) 阴影相机跟随玩家：让 shadow camera 视锥始终罩住玩家附近地面
  const dir = sm.dirLight;
  if (dir) {
    dir.position.set(player.mesh.position.x - 6, 12, player.mesh.position.z + 6);
    dir.target.position.set(player.mesh.position.x, 0, player.mesh.position.z - 4);
    dir.target.updateMatrixWorld();
  }
  // i) InstancedMesh 装饰矩阵统一 flush（_scatterDecorations 只置脏标记）
  track.flushDecorations();
}

/** AABB 命中检测：遍历在场障碍，与玩家 box 相交即 hit */
function testObstacleCollision() {
  for (const ob of track.activeObstacles) {
    ob.mesh.updateWorldMatrix(true, false);
    const obox = new THREE.Box3().setFromObject(ob.mesh);
    if (player.box.intersectsBox(obox)) {
      onHit(ob.type);
      return;
    }
  }
}

/** miss 计分：障碍世界 Z 已越过玩家身后 (>+1m) 且未判 hit → 视为成功躲过，score++。
 *  标记 ob.passed 防重复加分；回收时随段一并归还池。*/
function scorePassedObstacles() {
  const pz = player.mesh.position.z;
  for (const ob of track.activeObstacles) {
    if (ob.passed) continue;
    ob.mesh.updateWorldMatrix(true, false);
    const wp = new THREE.Vector3();
    ob.mesh.getWorldPosition(wp);
    if (wp.z > pz + 1) {        // 已落到玩家身后
      ob.passed = true;
      score++;                  // miss → 得分继续
    }
  }
}

/** 金币碰触即收：相交则隐藏 mesh、score++、归还池 */
function testCoinPickup() {
  for (let i = track.activeCoins.length - 1; i >= 0; i--) {
    const coin = track.activeCoins[i];
    coin.mesh.updateWorldMatrix(true, false);
    const cbox = new THREE.Box3().setFromObject(coin.mesh);
    if (player.box.intersectsBox(cbox)) {
      score++;
      coin.mesh.parent?.remove(coin.mesh);
      track.releaseCoin(coin.mesh);          // ← pool release
      track.activeCoins.splice(i, 1);
    }
  }
}

/** hit → game over overlay。障碍被成功躲过（滑到玩家身后）→ miss → score+1。*/
function onHit(type) {
  player.gameOver();
  finalScoreEl.textContent = String(score);
  overlayEl.classList.add('show');
}

sm.start();

// 调试句柄：Playwright 探针读取状态 / 强制碰撞验证用
window.__game = {
  get state() { return { lane: player.laneIndex, state: player.state, dead: player.dead, distance, score }; },
  get stats() { return track.stats(); },
  restart,
  /** 阶段四：探针读玩家 Y 坐标验证 jump 抛物线腾空（高于 PLAYER_BASE_Y=0.6 即离地） */
  playerY() { return player.mesh.position.y; },
  /** 强制在玩家正前方摆一个 fullPillar，下一帧必判 hit（验证 AABB 命中链路） */
  forceHit() {
    const mesh = track.acquireObstacle('fullPillar');   // ← pool acquire
    if (!mesh) return false;
    // 用玩家当前 X（而非固定中车道），保证无论玩家在何道都正对相撞
    mesh.position.set(player.mesh.position.x, 1.2, player.mesh.position.z - 2);
    sm.scene.add(mesh);
    track.activeObstacles.push({ mesh, type: 'fullPillar', lane: player.laneIndex });
    return true;
  },
};
