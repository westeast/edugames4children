/**
 * player.js — 玩家实体（重写阶段三：人形模型升级）
 *
 * 职责单一：三车道状态、跳跃/滑铲动画状态机、AABB 碰撞盒维护。
 * 输入事件由 main.js 路由到本模块语义方法（laneLeft/laneRight/jump/slide）。
 *
 * 阶段三新增：
 *   - 可视化从单个 Box 升级为 Three.js BufferGeometry 拼装的简易人形
 *     （头 + 躯干 + 双臂 + 双腿，各自独立 box mesh），不依赖外部 glTF/GLB；
 *   - run/jump/slide 三态程序化关键帧变换：run 摆臂迈腿、jump 收腿展臂、slide 前倾压低；
 *   - 所有部件 castShadow → 配合 scene.js shadowMap 向地面投影。
 */
import * as THREE from 'three';
import { LANE_X, PLAYER_BASE_Y, JUMP_VY, GRAVITY, SLIDE_TIME } from './config.js';

// ---- 人形尺寸常量（米）----
const HEAD_S = 0.34;      // 头部立方体边长
const TORSO_W = 0.5;      // 躯干宽
const TORSO_H = 0.62;     // 躯干高
const TORSO_D = 0.3;      // 躯干厚
const LIMB_W = 0.16;      // 四肢截面宽
const ARM_L = 0.52;       // 臂长
const LEG_L = 0.58;       // 腿长

export class Player {
  constructor(scene) {
    this.laneIndex = 1;          // 起始中车道
    this.state = 'run';          // run | jump | slide
    this.dead = false;           // game over 后冻结世界推进
    this.velY = 0;
    this.slideTimer = 0;
    this._animT = 0;             // run 摆动相位计时器（秒）

    // ---- 变道定时插值状态 ----
    this._fromX = LANE_X[this.laneIndex];
    this._toX = this._fromX;
    this._lerpT = 1;             // >=1 表示已到位；<1 正在过渡
    this._lerpDur = 0.2;         // 单次过渡时长（秒）

    // ---- 可视化：BufferGeometry 人形模型 ----
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffb347 });
    const limbMat = new THREE.MeshStandardMaterial({ color: 0xe08a2e });
    const headGeo = new THREE.BoxGeometry(HEAD_S, HEAD_S, HEAD_S);
    const torsoGeo = new THREE.BoxGeometry(TORSO_W, TORSO_H, TORSO_D);
    const armGeo = new THREE.BoxGeometry(LIMB_W, ARM_L, LIMB_W);
    const legGeo = new THREE.BoxGeometry(LIMB_W + 0.02, LEG_L, LIMB_W + 0.04);

    // group.position.y 为「髋部高度」= PLAYER_BASE_Y - (LEG_L/2)，脚底贴地
    this.rig = new THREE.Group();
    this.mesh = this.rig; // main.js 用 mesh.position 推 Z，保持兼容

    const head = new THREE.Mesh(headGeo, skinMat.clone());
    head.position.y = TORSO_H / 2 + HEAD_S / 2 + 0.02;
    const torso = new THREE.Mesh(torsoGeo, skinMat.clone());

    this.armL = new THREE.Mesh(armGeo, limbMat.clone());
    this.armR = new THREE.Mesh(armGeo, limbMat.clone());
    this.armL.position.set(-(TORSO_W / 2 + LIMB_W / 2 + 0.02), TORSO_H * 0.18, 0);
    this.armR.position.set(TORSO_W / 2 + LIMB_W / 2 + 0.02, TORSO_H * 0.18, 0);

    this.legL = new THREE.Mesh(legGeo, limbMat.clone());
    this.legR = new THREE.Mesh(legGeo, limbMat.clone());
    this.legL.position.set(-TORSO_W * 0.25, -(TORSO_H / 2 + LEG_L / 2) + 0.06, 0);
    this.legR.position.set(TORSO_W * 0.25, -(TORSO_H / 2 + LEG_L / 2) + 0.06, 0);

    for (const m of [head, torso, this.armL, this.armR, this.legL, this.legR]) {
      m.castShadow = true; // 阶段三：向地面投影
      this.rig.add(m);
    }
    this.headMesh = head;
    this.torsoMesh = torso;

    this.rig.position.set(LANE_X[this.laneIndex], PLAYER_BASE_Y, 0);
    scene.add(this.rig);

    // ---- AABB 碰撞盒（世界坐标，随 mesh 刷新）----
    this.box = new THREE.Box3();
    this.refreshBox();
  }

  /** 把当前 mesh 变换刷入 this.box（main.js 碰撞测试用）。
   *  碰撞盒取躯干+头部包络：宽 0.54、高 ~1.0（jump/slide 态由变换体现差异时仍保守取全高度）。 */
  refreshBox() {
    const p = this.mesh.position;
    const hw = 0.27;                       // 半宽（躯干/2 + 臂间隙余量）
    if (this.state === 'slide') {
      this.box.min.set(p.x - hw, p.y - 0.3, p.z - 0.3);
      this.box.max.set(p.x + hw, p.y + 0.45, p.z + 0.3);
    } else {
      this.box.min.set(p.x - hw, p.y - 0.55, p.z - 0.2);
      this.box.max.set(p.x + hw, p.y + 0.55, p.z + 0.2);
    }
  }

  /** 左移一道（越界钳制）。启动 ~200ms 平滑过渡。 */
  laneLeft() { this._goLane(Math.max(0, this.laneIndex - 1)); }
  /** 右移一道（越界钳制）。启动 ~200ms 平滑过渡。 */
  laneRight() { this._goLane(Math.min(LANE_X.length - 1, this.laneIndex + 1)); }

  _goLane(idx) {
    if (idx === this.laneIndex && this._lerpT >= 1) return;
    this.laneIndex = idx;
    this._fromX = this.mesh.position.x;          // 从当前位置起跳（连按不瞬移）
    this._toX = LANE_X[idx];
    this._lerpT = 0;
  }

  /** 跳跃：仅 state==='run' 生效（防二段跳） */
  jump() {
    if (this.state === 'run') {
      this.state = 'jump';
      this.velY = JUMP_VY;
    }
  }

  /** 滑铲：进入 slide 态，前倾压低姿态，持续 SLIDE_TIME(~800ms) */
  slide() {
    if (this.state !== 'slide') {
      this.state = 'slide';
      this.slideTimer = SLIDE_TIME;
    }
  }

  /** game over：冻结（main.js 检测 dead 后停止推进世界） */
  gameOver() { this.dead = true; }

  /** restart：复位所有状态供 main.js 重开 */
  restart() {
    this.laneIndex = 1;
    this.state = 'run';
    this.dead = false;
    this.velY = 0;
    this.slideTimer = 0;
    this._animT = 0;
    this._fromX = this._toX = LANE_X[1];
    this._lerpT = 1;
    this.rig.position.set(LANE_X[1], PLAYER_BASE_Y, 0);
    this.rig.rotation.set(0, 0, 0);
    this.refreshBox();
  }

  // ===================== 三态程序化动画 =====================

  /** run：双臂前后摆动 + 双腿交替迈步 + 身体轻微起伏（sin/cos 相位差 π） */
  _animateRun(dt) {
    this._animT += dt * 9.5;                    // 步频系数：~1.5Hz 起步
    const s = Math.sin(this._animT);
    this.armL.rotation.x = s * 0.9;             // 摆臂 ±52°
    this.armR.rotation.x = -s * 0.9;            // 反相
    this.legL.rotation.x = -s * 0.75;           // 迈腿 ±43°
    this.legR.rotation.x = s * 0.75;
    this.torsoMesh.rotation.x = 0.12;           // 前倾感
    this.headMesh.rotation.x = -0.06;           // 抬头平衡
    this.mesh.position.y = PLAYER_BASE_Y + Math.abs(Math.cos(this._animT)) * 0.045; // 跑动弹跳
  }

  /** jump：收腿（双膝上提）+ 展臂（向后展开）+ 躯干微后仰 */
  _animateJump() {
    this.legL.rotation.x = THREE.MathUtils.lerp(this.legL.rotation.x, -1.05, 0.25);
    this.legR.rotation.x = THREE.MathUtils.lerp(this.legR.rotation.x, -1.05, 0.25);
    this.armL.rotation.x = THREE.MathUtils.lerp(this.armL.rotation.x, 0.8, 0.25);   // 后展
    this.armR.rotation.x = THREE.MathUtils.lerp(this.armR.rotation.x, 0.8, 0.25);
    this.torsoMesh.rotation.x = THREE.MathUtils.lerp(this.torsoMesh.rotation.x, -0.18, 0.25);
  }

  /** slide：整体前倾 ~65°、压低髋部，四肢并拢贴地 */
  _animateSlide(dt) {
    const targetPitch = -1.15;                  // ≈66° 前倾
    this.rig.rotation.x = THREE.MathUtils.lerp(this.rig.rotation.x, targetPitch, 0.3);
    this.legL.rotation.x = THREE.MathUtils.lerp(this.legL.rotation.x, 0.15, 0.3);
    this.legR.rotation.x = THREE.MathUtils.lerp(this.legR.rotation.x, -0.15, 0.3);
    this.armL.rotation.x = THREE.MathUtils.lerp(this.armL.rotation.x, -0.5, 0.3);   // 臂贴身向后
    this.armR.rotation.x = THREE.MathUtils.lerp(this.armR.rotation.x, -0.5, 0.3);
  }

  /**
   * 每帧更新：定时车道插值 + 跳跃抛物线 + 滑铲计时 + 三态动画 + 刷新 AABB。
   * @param {number} dt 秒
   */
  update(dt) {
    const p = this.mesh.position;

    // --- 变道：固定时长线性插值（smoothstep 缓入缓出，手感更自然）---
    if (this._lerpT < 1) {
      this._lerpT = Math.min(1, this._lerpT + dt / this._lerpDur);
      const t = this._lerpT;
      const e = t * t * (3 - 2 * t);            // smoothstep
      p.x = this._fromX + (this._toX - this._fromX) * e;
    } else {
      p.x = this._toX;                          // 已到位：锁定到目标 X
    }

    // --- 跳跃物理积分 ---
    if (this.state === 'jump') {
      this.velY += GRAVITY * dt;
      p.y += this.velY * dt;
      this._animateJump();
      if (p.y <= PLAYER_BASE_Y && this.velY < 0) { // 落回地面
        p.y = PLAYER_BASE_Y;
        this.velY = 0;
        this.state = 'run';
      }
    } else if (this.state === 'slide') {
      this.slideTimer -= dt;
      this._animateSlide(dt);
      if (this.slideTimer <= 0) {               // 到时起身复位姿态
        this.state = 'run';
        p.y = PLAYER_BASE_Y;
        this.rig.rotation.set(0, 0, 0);
      }
    } else if (this.state === 'run') {
      this._animateRun(dt);                     // run 摆臂迈腿（含弹跳起伏）
    }

    this.refreshBox();
  }
}
