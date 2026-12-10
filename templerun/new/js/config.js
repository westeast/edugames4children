/**
 * config.js — 可调参数表（重写阶段二）
 *
 * 把散落在 player.js / track.js / main.js 里的魔法数字集中到一处，
 * 便于调手感与做难度曲线。其余模块 import 本文件读取常量，禁止就地写死。
 *
 * 命名约定：全大写 = 不可变常量； DifficultyCurve.speedAt() 是唯一随距离变化的量。
 */

// ---- 车道布局 ----
export const LANE_X = [-1.4, 0, 1.4];   // 三车道横向世界坐标（米）
export const PLAYER_BASE_Y = 0.6;       // run 态玩家方块中心高度（box 高 1.2 → 底贴地）

// ---- 输入响应 ----
export const LANE_LERP_TIME = 0.2;      // 变道平滑过渡时长 ~200ms（指数逼近时间常数）
export const JUMP_VY = 7.2;             // 起跳初速度
export const GRAVITY = -19.6;           // 重力加速度（跳跃抛物线积分用）
export const SLIDE_TIME = 0.8;          // 滑铲持续时间 ~800ms，到时恢复碰撞盒高度
export const SLIDE_SCALE_Y = 0.45;      // 滑铲时压扁比例（同时缩小碰撞盒高度）

// ---- 难度曲线（占位实现）----
export const BASE_SPEED = 6.0;          // 初始前进速度（米/秒）
export const ACCEL_RATE = 0.04;         // 每跑 1 米提速的系数：speed = baseSpeed + distance*accelRate
export const MAX_SPEED = 22.0;          // 速度上限（防止长局失控）

// ---- 对象池容量 ----
export const POOL_SEGMENTS = 9;         // 赛道段池（可见段上限 ≈ 雾远端 90m / 12m）
export const POOL_OBSTACLES = 12;       // 障碍物 mesh 池：预创建后回收复用，不反复 create/dispose
export const POOL_COINS = 48;           // 金币 mesh 池（峰值同场 ~30，留余量防耗尽）

// ---- 障碍生成节奏 ----
export const OBSTACLE_CHANCE = 0.55;    // 单段插入障碍的概率（避开首段给玩家反应空间）
export const COIN_RUN_MIN = 2;          // 一条金币串最少几枚
export const COIN_RUN_MAX = 5;          // 一条金币串最多几枚
export const COIN_SPACING = 1.6;        // 同车道相邻金币间距（米）

// ---- 几何尺寸 ----
export const SEG_LENGTH = 12;           // 单段长度（米）—— track.js 与 main.js 共用
export const SEG_WIDTH = 4.6;           // 三车道总宽

/**
 * 难度曲线：随已行进距离返回当前前进速度。
 * @param {number} distance 已行进米数
 * @returns {number} 当前速度（米/秒），钳制在 [BASE_SPEED, MAX_SPEED]
 */
export function speedAt(distance) {
  return Math.min(MAX_SPEED, BASE_SPEED + distance * ACCEL_RATE);
}
