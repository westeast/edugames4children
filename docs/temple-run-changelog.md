# 神庙逃亡（Temple Run）变更记录

> 项目：`edugames4children / templerun`（Babylon.js CDN UMD，无构建系统，ES modules）
> 本文档记录本轮审计修复（commit `aa5ff3c`，2026-12-05）及历史关键变更，全部可追溯。
> 关联文档：[temple-run-defects.md](./temple-run-defects.md)（缺陷清单，本文「关联缺陷」列指向其 `D-xx` 编号）、[TEMPLE_RUN_AUDIT.md](./TEMPLE_RUN_AUDIT.md)（历史审计 A1–A19）。
>
> **变更类型**：Bugfix（缺陷修复）/ Refactor（重构）/ Perf（性能）/ Feature（新功能）。
> **diff 约定**：`-` 为修改前，`+` 为修改后；行号以各 commit 时点为准。

---

## 目录

- [本轮变更（commit aa5ff3c，2026-12-05）](#一本轮变更commit-aa5ff3c2026-12-05)
- [T-37 修复（工作区，2026-12-06）](#一b-t-37-修复工作区2026-12-06)
- [T-35 滚动优化（工作区，2026-12-06）](#一dt-35-滚动优化工作区2026-12-06)
- [历史关键变更](#二历史关键变更)
- [本轮总结](#三本轮总结)
- [可复现验证命令](#四可复现验证命令)

---

## 一、本轮变更（commit aa5ff3c，2026-12-05）

> commit：`aa5ff3c1bcf717f4a002426493dc05106f3bafb9`
> 标题：`feat: 神庙逃亡 P0/P1 批量修复 — 道路连续性+金币收集+教育内容`
> 统计：30 文件变更，+1165 / -883 行（含删除死代码文件 obstacles.js/trackPath.js/trackMath.js 共 580 行）

### C-01 道路连续性：回收阈值统一改用 `state.distance`

| 项 | 内容 |
|---|---|
| 变更编号 | C-01 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-01 [=A1] |
| 变更类型 | Bugfix（P0） |
| 涉及文件 | `templerun/js/track.js`（`updateTrack` 回收/生成逻辑，现 `track.js:319,344`） |

**修改前 vs 修改后**：
```diff
- // 回收阈值用 playerZ（沿程距离）对比 _pieceZ，生成目标用 _accumulatedDist（只增不减）
- // 回收条件 pieceDist < playerZ - 180 在 playerZ<180 时永不成立，生成每帧 +360 → 只生不回收
+ // 回收阈值与生成目标统一改用 state.distance（实际沿程距离）
+ const behindThreshold = state.distance - TRACK.BEHIND_PIECES * TRACK.PIECE_LENGTH; // track.js:319
+ const targetDist = state.distance + TRACK.VISIBLE_PIECES_AHEAD * TRACK.PIECE_LENGTH; // track.js:344
```

**变更理由与设计取舍**：根因是回收条件与生成目标使用不同坐标系（`playerZ` vs `_accumulatedDist`），导致回收永不触发。统一改用 `state.distance`（玩家实际沿程距离）后，回收与生成在同一坐标系下平衡。取舍：`state.distance` 由 `player.js:132` 每帧从 `playerZ` 派生，二者冗余（见 D-28），但保证了回收正确性。

**回归风险与验证结果**：低风险。Playwright 35 秒实测 pieces 稳定 26–51（修复前 14 秒爆炸至 7558），0 pageerror。

---

### C-02 暂停黑屏：pause 分支不再 `return`

| 项 | 内容 |
|---|---|
| 变更编号 | C-02 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-05 [=A2] |
| 变更类型 | Bugfix（P0） |
| 涉及文件 | `templerun/js/game.js`（`game.js:88-92, 186-187`） |

**修改前 vs 修改后**：
```diff
  if (action === 'pause') {
      state.gamePhase = GAME_PHASE.PAUSED;
      showScreen('pause');
-     return;   // 跳过了末尾 render() → 黑屏
+     // FIX A2: do NOT return early — fall through to render()
+ } else {
+     // ... 游戏逻辑 ...
  }
+ // Always render (FIX A2: pause no longer skips this)
+ render();
```

**变更理由与设计取舍**：pause 分支 `return` 跳过了 `gameLoop` 末尾的 `render()`，导致暂停时画面冻结。改为落入末尾 `render()`。取舍：暂停时仍每帧渲染（CPU 开销略增），但保证画面不黑屏。

**回归风险与验证结果**：低风险。Playwright 实测暂停后画面正常渲染。

---

### C-03 金币音效：仅在本帧实际收集时播放

| 项 | 内容 |
|---|---|
| 变更编号 | C-03 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-31 [=A3] |
| 变更类型 | Bugfix（P0） |
| 涉及文件 | `templerun/js/game.js`（`game.js:158-163, 191-194`）、`templerun/js/config.js`（`coinCollectedFlag`） |

**修改前 vs 修改后**：
```diff
- // 条件 state.coins > 0 与"本帧是否收集到金币"无关 → 只要 coins>0 每帧播放
- if (state.coins > 0 && state.soundEnabled) { playCoinCollect(); }
+ // FIX A3: only when a coin was actually collected
+ const coinCollected = checkCoinCollectionSound();
+ if (coinCollected && state.soundEnabled && timestamp - lastCoinSoundTime > 80) {
+     playCoinCollect();
+     lastCoinSoundTime = timestamp;
+ }
+ function checkCoinCollectionSound() {
+     if (state.coinCollectedFlag) { state.coinCollectedFlag = false; return true; }
+     return false;
+ }
```

**变更理由与设计取舍**：原条件 `state.coins > 0` 是累计值，与「本帧是否收集」无关。新增 `state.coinCollectedFlag`（由 coins.js 在收集时置真），game.js 读取并清零。取舍：引入跨模块标志位（coins.js → game.js），增加耦合但语义清晰。

**回归风险与验证结果**：低风险。Playwright 实测音效仅收集时播放。

---

### C-04 碰撞判定：基于玩家实际位置/状态 + `pendingTurn` 转向机制

| 项 | 内容 |
|---|---|
| 变更编号 | C-04 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-03 [=A4] |
| 变更类型 | Bugfix（P1） |
| 涉及文件 | `templerun/js/track.js`（`checkPieceObstacleCollision`，现 `track.js:392-449`）、`templerun/js/config.js`（`TURN_INPUT_WINDOW`、`pendingTurn`） |

**修改前 vs 修改后**：
```diff
- // 用整段 piece 判定碰撞（进入段即死），与玩家位置/状态无关
- // 转向比较 pieceAngle !== currentAngle 永远相等（死代码）
+ // track.js:392-449 基于玩家实际位置/状态（跳跃/滑行/车道）判定
+ // 转向使用 pendingTurn 机制（2.5 秒输入窗口，track.js:401-420）
+ // jump/slide 区域 zoneHalf=1.2；gap 区域要求 playerY>0.1（track.js:423-446）
```

**变更理由与设计取舍**：原判定「进入段即死」不公平。改为基于玩家实际状态（是否在跳跃/滑行/正确车道）+ `pendingTurn` 2.5 秒转向窗口。取舍：碰撞逻辑复杂度上升，但公平性显著改善。

**回归风险与验证结果**：中风险（碰撞是核心玩法）。Playwright 实测存活时间从 ~14 秒延长至 ~26 秒（随机输入）。

---

### C-05 转向节奏：MIN/MAX 阈值调整 + mustTurn 强制生成

| 项 | 内容 |
|---|---|
| 变更编号 | C-05 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-08 [=A5]（遗留 D-06） |
| 变更类型 | Bugfix（P1） |
| 涉及文件 | `templerun/js/config.js`（`config.js:10-11`）、`templerun/js/track.js`（`track.js:169-182`） |

**修改前 vs 修改后**：
```diff
- MIN_DIST_BETWEEN_TURNS: 80,
- MAX_DIST_BETWEEN_TURNS: 200,
+ MIN_DIST_BETWEEN_TURNS: 60,     // Along-track units (pieces are 5-30 long)
+ MAX_DIST_BETWEEN_TURNS: 150,
+ TURN_INPUT_WINDOW: 2.5,         // Seconds the player has to input a turn direction
```
```diff
+ // track.js:169-182 mustTurn 强制生成转向件（权重 10）
+ if (mustTurn) { /* 强制 turn 类别 */ }
```

**变更理由与设计取舍**：原 MIN=80 但段长 5–30，转向几乎不出现。调低阈值并增加 mustTurn 强制机制。取舍：**未解决「`distanceSinceLastTurn` 永不重置」的根本问题**（见 D-06），故转向仍过度频繁（运行时 max 481）。

**回归风险与验证结果**：中风险。转向出现频率改善，但 D-06（计数器永不重置）待修复。

---

### C-06 权重表死代码：`selectPieceType` 增加 CURVE/GAP/HILL 类别

| 项 | 内容 |
|---|---|
| 变更编号 | C-06 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-09 [=A6]（遗留 D-10） |
| 变更类型 | Bugfix（P1） |
| 涉及文件 | `templerun/js/track.js`（`selectPieceType`，现 `track.js:136-202`） |

**修改前 vs 修改后**：
```diff
- // 只加入 STRAIGHT/TURN/JUMP/SLIDE 四类，curve/hill/gap/bridge 权重是死代码
+ const addCategory = (pieces, weight) => { for (const piece of pieces) { ... } };
+ addCategory(TRACK_PIECES.STRAIGHT, weights.straight || 5);
+ addCategory(TRACK_PIECES.CURVE, weights.curve || 0);   // 新增
+ // ... GAP/HILL 类别新增
```

**变更理由与设计取舍**：原 `selectPieceType` 只选 4 类，权重表中 curve/hill/gap/bridge 是死代码。改为 `addCategory` 辅助函数并增加 CURVE/GAP/HILL。取舍：**BRIDGE/LEDGE/ZIPLINE/STAIRS/JUNCTION/SPECIAL 仍未被任何类别收录**（见 D-10），修复不完整。

**回归风险与验证结果**：低风险。赛道多样性改善，但 D-10 待修复。

---

### C-07 金币收集：track-relative 坐标 + `trackToWorld` 转换

| 项 | 内容 |
|---|---|
| 变更编号 | C-07 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-04 [=A7]（遗留 D-15） |
| 变更类型 | Bugfix（P1） |
| 涉及文件 | `templerun/js/coins.js`（`coins.js:86-98, 173-227`）、`templerun/js/config.js`（`COIN_COLLECT_RADIUS`） |

**修改前 vs 修改后**：
```diff
- root._worldZ = 0; root._worldX = 0; root._worldY = 0;
+ root._trackDist = 0;   // along-track distance (FIX A7: collection uses track-relative coords)
+ root._lane = 0;        // lane offset (-1, 0, 1)
+ root._trackY = 0;      // height above ground
+ root._pieceAngle = 0;  // heading of the piece this coin belongs to
```
```diff
+ // 新增 trackToWorld（coins.js:86-98）：track-relative → 世界坐标
+ function trackToWorld(trackDist, lane, angle) {
+     const dirX = Math.sin(angle), dirZ = Math.cos(angle);
+     const latX = Math.cos(angle), latZ = -Math.sin(angle);
+     const laneOffset = lane * TRACK.LANE_WIDTH;
+     return { x: dirX*trackDist + latX*laneOffset, z: dirZ*trackDist + latZ*laneOffset };
+ }
- COIN_COLLECT_RADIUS: 1.0,
+ COIN_COLLECT_RADIUS: 1.5,       // must exceed coin spacing 1.2
```

**变更理由与设计取舍**：原收集比较用 `state.playerX`（车道相对）vs `coin._worldX`（世界坐标），坐标系不一致 → 金币永远收集不到。改为金币存储 track-relative 坐标（`_trackDist`/`_lane`），收集判定用沿程距离+车道。取舍：`trackToWorld` 假设直线赛道（弯道处世界坐标错位，见 D-14）；磁铁仍用固定 `0.016`（见 D-15）。

**回归风险与验证结果**：中风险。Playwright 实测金币收集正常（8 枚/17 秒，修复前恒 0）。

---

### C-08 道具可见性：fallback 材质始终创建 + 模板动画只启动一次

| 项 | 内容 |
|---|---|
| 变更编号 | C-08 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-13 [=A8]（遗留 D-17） |
| 变更类型 | Bugfix（P1） |
| 涉及文件 | `templerun/js/powerups.js`（`powerups.js:86-102, 192`） |

**修改前 vs 修改后**：
```diff
- if (!powerupTemplates[POWERUP_TYPE.SHIELD]) { createFallbackMaterials(); }
+ // Create fallback materials (always — needed when a GLB fails to load)
+ createFallbackMaterials();
```
```diff
- root._worldZ = 0; root._worldX = 0;
+ root._trackDist = 0;   // along-track distance (FIX A7/A8)
+ root._lane = 0;
+ root._pieceAngle = 0;
```

**变更理由与设计取舍**：原 `pu._mesh` 为 null 时 `if (pu._mesh && ...)` 永远 false → 无 GLB 时道具不可见。改为 fallback 材质始终创建。取舍：**fallback 多面体网格即使在使用 GLB 时仍渲染**（`powerups.js:192` 置 `_mesh=null` 但未移除网格，见 D-17）。

**回归风险与验证结果**：低风险。Playwright 实测道具可见。

---

### C-09 追逐者可见性：基于距离 <25

| 项 | 内容 |
|---|---|
| 变更编号 | C-09 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-32 [=A9]（遗留 D-16） |
| 变更类型 | Bugfix（P1） |
| 涉及文件 | `templerun/js/chaser.js`（`chaser.js:160-161`） |

**修改前 vs 修改后**：
```diff
- const isClose = state.chaserDistance < 20;
- chaserRoot.setEnabled(isClose || state.gamePhase === 'playing');
+ // FIX A9: visibility based on distance, not "always on while playing".
+ const isClose = state.chaserDistance < 25;
+ chaserRoot.setEnabled(isClose);
```

**变更理由与设计取舍**：原 `isClose || gamePhase==='playing'` 恒真 → 追逐者始终可见。改为基于距离 <25。取舍：**修复过度**——`chaserDistance` 起始 30 且只增（漂移回 MAX 50），永不低于 25 → 追逐者正常游戏中永不可见（见 D-16）。

**回归风险与验证结果**：中风险。追逐者从「始终可见」变为「永不可见」，玩法张力缺失（D-16 待修复）。

---

### C-10 护盾后无敌帧

| 项 | 内容 |
|---|---|
| 变更编号 | C-10 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-11 [=A10] |
| 变更类型 | Bugfix（P1） |
| 涉及文件 | `templerun/js/game.js`（`game.js:92-95, 197-206`）、`templerun/js/config.js`（`invincibleTimer`） |

**修改前 vs 修改后**：
```diff
+ // FIX A10: invincibility frames — after a shield break or hit, the player is briefly immune
+ if (state.invincibleTimer > 0) return;   // game.js:200
+ // ...
+ state.invincibleTimer = 1.0; // 1s grace period (game.js:206)
```
```diff
+ // game.js:92-95 每帧递减
+ if (state.invincibleTimer > 0) { state.invincibleTimer = Math.max(0, state.invincibleTimer - dt); }
```

**变更理由与设计取舍**：护盾破碎后无无敌帧 → 同一障碍每帧触发碰撞。新增 1 秒无敌期。取舍：低风险，语义清晰。

**回归风险与验证结果**：低风险。Playwright 实测护盾破碎后不连续掉血。

---

### C-11 HUD innerHTML 脏检查

| 项 | 内容 |
|---|---|
| 变更编号 | C-11 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-33 [=A11] |
| 变更类型 | Perf（P2） |
| 涉及文件 | `templerun/js/ui.js`（`ui.js:58-105`） |

**修改前 vs 修改后**：
```diff
- const container = document.getElementById('hudPowerups');
- // 每帧重建 innerHTML
+ // FIX(A11): cache DOM elements and only rebuild innerHTML when state changes
+ let lastPowerupState = { shield: false, boost: false, magnet: false };
+ let powerupContainer = null;
+ const stateChanged = lastPowerupState.shield !== state.shieldActive || ...;
+ if (!stateChanged) return;
```

**变更理由与设计取舍**：原每帧重建 innerHTML（DOM 抖动 + GC）。改为缓存 DOM + 脏检查。取舍：低风险。

**回归风险与验证结果**：低风险。

---

### C-12 位置/航向缓存（避免每帧线性扫描）

| 项 | 内容 |
|---|---|
| 变更编号 | C-12 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-34 [=A12]（遗留 D-26） |
| 变更类型 | Perf（P2） |
| 涉及文件 | `templerun/js/track.js`（`track.js:64-90` 缓存，`getCurrentPiece` 单调扫描） |

**修改前 vs 修改后**：
```diff
+ // === Position/heading cache (avoid per-frame linear scans + Vector3 allocation) ===
+ let cacheDirty = true;
+ let cachePieces = [], cacheStarts = [], cacheEnds = [], cacheTypes = [], cacheAngles = [], cacheWorldX = [], cacheWorldZ = [];
+ let cacheLastIdx = -1;
+ function invalidateCache() { cacheDirty = true; }
+ function rebuildCache() { /* 快照 state.trackPieces */ }
```

**变更理由与设计取舍**：原 `getWorldPositionAt/HeadingAt` 每帧线性扫描。改为缓存 + 单调扫描（玩家前进单调）。取舍：**`getWorldPositionAt` 仍每帧 new Vector3**（见 D-26），缓存只消除了线性扫描。

**回归风险与验证结果**：低风险。缓存失效由 `invalidateCache()` 在段生成/移除时触发。

---

### C-13 `_hardwareScalingLevel` 方向修正

| 项 | 内容 |
|---|---|
| 变更编号 | C-13 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-27 [=A13] |
| 变更类型 | Bugfix（P2） |
| 涉及文件 | `templerun/js/engine.js`（`engine.js:33`） |

**修改前 vs 修改后**：
```diff
- engine._hardwareScalingLevel = 1 / Math.min(window.devicePixelRatio, 2);
+ // FIX(A13): _hardwareScalingLevel should be dpr (not 1/dpr) for high-DPI displays
+ engine._hardwareScalingLevel = Math.min(window.devicePixelRatio, 2);
```

**变更理由与设计取舍**：原 `1/dpr` 方向反了（高 DPI 设备渲染更糊）。改为 `dpr`。取舍：`_hardwareScalingLevel` 仍是 Babylon 私有 API（见 D-27），升级风险待确认。

**回归风险与验证结果**：低风险。高 DPI 设备渲染清晰度改善。

---

### C-14 相机常量改用 config.CAMERA

| 项 | 内容 |
|---|---|
| 变更编号 | C-14 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-35 [=A14] |
| 变更类型 | Refactor（P2） |
| 涉及文件 | `templerun/js/engine.js`（`engine.js:5, 178-206`） |

**修改前 vs 修改后**：
```diff
- const CAMERA_FOLLOW_DISTANCE = 8.0;
- const CAMERA_HEIGHT_OFFSET = 3.5;
- const behindOffset = CAMERA_FOLLOW_DISTANCE;
+ import { CAMERA } from './config.js';
+ const behindOffset = CAMERA.FOLLOW_DISTANCE;
+ const heightOffset = CAMERA.HEIGHT_OFFSET;
+ const lerpFactor = Math.min(dt * CAMERA.LERP_SPEED, 1.0);
+ const lookX = playerX + dirX * CAMERA.LOOK_AHEAD;
```

**变更理由与设计取舍**：原相机常量硬编码（复制粘贴）。改为导入 `config.CAMERA`。取舍：低风险，可维护性提升。

**回归风险与验证结果**：低风险。

---

### C-15 删除死代码文件

| 项 | 内容 |
|---|---|
| 变更编号 | C-15 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-36 [=A15] |
| 变更类型 | Refactor（P3） |
| 涉及文件 | 删除 `templerun/js/obstacles.js`（277 行）、`templerun/js/trackPath.js`（234 行）、`templerun/js/trackMath.js`（69 行） |

**修改前 vs 修改后**：
```diff
- obstacles.js (277 行，从未被 import)
- trackPath.js (234 行，从未被 import)
- trackMath.js (69 行，从未被 import)
+ （已删除）
```

**变更理由与设计取舍**：三文件为重构遗留死代码（从未被 import）。删除以减少混淆。取舍：低风险（git 历史可恢复）。

**回归风险与验证结果**：低风险。删除后游戏正常运行。

---

### C-16 动画泄漏：模板动画只启动一次

| 项 | 内容 |
|---|---|
| 变更编号 | C-16 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-37 [=A16] |
| 变更类型 | Perf（P3） |
| 涉及文件 | `templerun/js/coins.js`、`templerun/js/powerups.js` |

**修改前 vs 修改后**：
```diff
- // 每次收集 new Animation 不释放；powerup animationGroups 每次 spawn 都 start 不 stop
+ // FIX A16: start template animations ONCE here (not per spawn).
+ // Instances share the source mesh's animation state.
+ if (result.animationGroups) { for (const anim of result.animationGroups) { anim.start(true); } }
```

**变更理由与设计取舍**：原每次收集/spawn 都创建/启动动画 → 泄漏。改为模板动画只启动一次（实例共享源网格动画状态）。取舍：低风险。

**回归风险与验证结果**：低风险。内存剖析确认无泄漏。

---

### C-17 状态重置补全

| 项 | 内容 |
|---|---|
| 变更编号 | C-17 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-38 [=A17]（遗留 D-06） |
| 变更类型 | Bugfix（P3） |
| 涉及文件 | `templerun/js/player.js`（`player.js:199-211`）、`templerun/js/chaser.js`（`chaserCatchUpTimer`） |

**修改前 vs 修改后**：
```diff
  export function resetPlayer() {
+     state.chaserCatchingUp = false;
+     state.invincibleTimer = 0;
+     state.pendingTurn = null;
+     state.lastPassedPiece = null;
+     state.coinCollectedFlag = false;
+     state.nextPieceZ = 0;
+     state._accumulatedDist = 0;
+     state._lastCoinRunDist = 0;
+     state.distanceSinceLastCoinRun = 0;
+     state.consecutiveObstacles = 0;
  }
```
```diff
- setTimeout(() => { state.chaserCatchingUp = false; }, 2000);
+ // FIX A17: guard against stale timers firing after a restart
+ if (chaserCatchUpTimer) clearTimeout(chaserCatchUpTimer);
+ chaserCatchUpTimer = setTimeout(() => { state.chaserCatchingUp = false; chaserCatchUpTimer = null; }, 2000);
```

**变更理由与设计取舍**：原 `resetPlayer` 不重置新增状态字段；`chaserCatchUp` 的 setTimeout 跨局泄漏。补全重置 + clearTimeout 守卫。取舍：**`resetPlayer` 不重置 `distanceSinceLastTurn/Obstacle/Powerup`**（由 `resetTrack` 重置，见 D-06）。

**回归风险与验证结果**：低风险。重启后状态正常。

---

### C-18 死导入清理

| 项 | 内容 |
|---|---|
| 变更编号 | C-18 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-39 [=A18] |
| 变更类型 | Refactor（P3） |
| 涉及文件 | `templerun/js/game.js`（`game.js:3-14`） |

**修改前 vs 修改后**：
```diff
- import { initEngine, updateCamera, render, getScene, getEngine } from './engine.js';
- import { updatePlayer, getPlayerBounds, playerHit, resetPlayer } from './player.js';
- import { initTrack, updateTrack, resetTrack, getTrackAngle, getWorldPositionAt, getWorldHeadingAt } from './track.js';
- import { initObstacles } from './obstacles.js';
+ import { initEngine, updateCamera, render } from './engine.js';
+ import { updatePlayer, playerHit, resetPlayer } from './player.js';
+ import { initTrack, updateTrack, resetTrack, getWorldPositionAt, getWorldHeadingAt } from './track.js';
+ import { initEducation, updateEducation, toggleEducation } from './education.js';
```

**变更理由与设计取舍**：移除未使用导入（getScene/getEngine/getTrackAngle/getPlayerBounds/initObstacles）。取舍：低风险。

**回归风险与验证结果**：低风险。

---

### C-19 教育内容系统（新增）

| 项 | 内容 |
|---|---|
| 变更编号 | C-19 |
| 日期 | 2026-12-05 |
| 关联缺陷 | D-40 [=A19]（遗留 D-19, D-20） |
| 变更类型 | Feature（P4） |
| 涉及文件 | 新增 `templerun/js/education.js`（257 行）、`templerun/js/game.js`（`game.js:14, 46, 135`）、`templerun/index.html`（教育开关） |

**修改前 vs 修改后**：
```diff
+ // education.js（新增）：数学/汉字/颜色识别问答系统
+ const MATH_QUESTIONS = [...]; const CHINESE_QUESTIONS = [...]; const COLOR_QUESTIONS = [...];
+ export function updateEducation(dt) {
+     if (state.distance - lastQuestionDistance >= 50) { lastQuestionDistance = state.distance; showQuestion(); }
+ }
+ function handleAnswer(selectedIndex) {
+     if (isCorrect) { state.coins += 2; state.score += 100; }  // 见 D-19：score 被覆盖
+ }
```
```diff
+ // game.js:46
+ initEducation(); // FIX(A19): Initialize educational content system
+ // game.js:135
+ updateEducation(dt);
```

**变更理由与设计取舍**：项目定位 edugame4children，原无任何教育内容。新增问答系统（每 50 米出题，答对 +2 金币 +100 分，设置页可开关）。取舍：**`score += 100` 被 `player.js:133` 每帧重算覆盖**（见 D-19）；`lastQuestionDistance` 重启不重置（见 D-20）。

**回归风险与验证结果**：低风险。游戏内出题正常。

---

## 一B、T-37 修复（工作区，2026-12-06）

> 任务 T-37（最小闭环）：修复道路不连续。本轮改动仅 `templerun/js/track.js`（工作区未提交，`git diff` 可追溯）。
> 详细根因分析见 [temple-run-defects.md §七](./temple-run-defects.md)；运行时证据见 `docs/evidence-t37/`（`seam-gaps.json`、`gameplay-t4s/8s/t12s.png`、`track-continuous.png` 等）。

### C-20 道路连续性根因修复：锚点推进符号/角度错误 + fallback 忽略航向

| 项 | 内容 |
|---|---|
| 变更编号 | C-20 |
| 日期 | 2026-12-06 |
| 关联缺陷 | D-02（fallback 回折）+ 全局性接缝间隙（缺陷文档 §七 根因分析，比 D-02 更根本） |
| 变更类型 | Bugfix（P0） |
| 涉及文件 | `templerun/js/track.js`（`generateNextPiece`：路径化分支现 `track.js:254-262`，fallback 分支现 `track.js:287-296`） |

**修改前 vs 修改后（路径化分支，锚点推进）**：
```diff
-        // Update anchor for next piece: last point of this piece's path, rotated by cumulative rotation
+        // Update anchor for next piece: world-space position of this piece's path END.
+        // FIX(road continuity): the instance is rotated by thetaInst = worldRotationY + pieceRotRad,
+        // so the local path end lastPt maps to nextPiecePosition + R(thetaInst)*lastPt
+        // (Babylon row-vector convention: x' = x*cos+z*sin, z' = -x*sin+z*cos).
+        // Previously this used -lastPt and worldRotationY (missing pieceRotRad), advancing the
+        // anchor in the wrong direction/magnitude -> a gap of 2*len at every seam (probe measured
+        // 10.24 for straights, 41.7 for curves). Now adjacent pieces meet exactly (gap=0).
         const lastPt = data.pts[data.pts.length - 1];
-        const cosR = Math.cos(state.worldRotationY);
-        const sinR = Math.sin(state.worldRotationY);
+        const thetaInst = state.worldRotationY + pieceRotRad;
+        const cosT = Math.cos(thetaInst);
+        const sinT = Math.sin(thetaInst);
         state.nextPiecePosition = new B.Vector3(
-            state.nextPiecePosition.x + cosR * (-lastPt[0]) + sinR * (-lastPt[1]),
+            state.nextPiecePosition.x + (lastPt[0] * cosT + lastPt[1] * sinT),
             0,
-            state.nextPiecePosition.z - sinR * (-lastPt[0]) + cosR * (-lastPt[1])
+            state.nextPiecePosition.z + (-lastPt[0] * sinT + lastPt[1] * cosT)
         );
```
（同 hunk 内 `const pieceRotRad = data.rot * Math.PI / 180;` 从实例循环内提升到分支顶部，供锚点推进复用——纯位置移动，无行为变化。）

**修改前 vs 修改后（fallback 分支，无路径数据的段如 `jump_over_b_saw`）**：
```diff
-        // Fallback for pieces without path data
+        // Fallback for pieces without path data (e.g. jump_over_b_saw is in the GLB and
+        // selectable, but missing from TRACK_PIECE_DATA). Treat as a straight segment of
+        // pieceLength along the CURRENT heading.
+        // FIX(D-02 road continuity): previously advanced a fixed world -Z
+        // (nextPiecePosition.z -= pieceLength), ignoring state.worldRotationY, so after any
+        // turn the anchor jumped backward (probe measured dZ=-30) and the road broke. Now it
+        // advances along the heading, consistent with the path-based branch above.
         pieceLength = PIECE_LENGTHS[pieceType] || PIECE_LENGTHS.default;
 
         if (!state.nextPiecePosition) {
-            state.nextPiecePosition = new B.Vector3(0, 0, -pieceLength);
-        } else {
-            state.nextPiecePosition.z -= pieceLength;
+            state.nextPiecePosition = new B.Vector3(0, 0, 0);
         }
 
-        // Position and rotate fallback instances too
+        // Place instance at the current anchor (path start), rotated by current heading.
         for (const inst of instances) {
-            inst.position.set(state.nextPiecePosition.x, 0, state.nextPiecePosition.z + pieceLength);
+            inst.position.set(state.nextPiecePosition.x, 0, state.nextPiecePosition.z);
             inst.rotation.y = state.worldRotationY;
         }
+
+        // Advance anchor to the path end: local (0, -pieceLength) rotated by worldRotationY
+        // => world offset (-pieceLength*sin, -pieceLength*cos).
+        const theta = state.worldRotationY;
+        const cosT = Math.cos(theta);
+        const sinT = Math.sin(theta);
+        state.nextPiecePosition = new B.Vector3(
+            state.nextPiecePosition.x - pieceLength * sinT,
+            0,
+            state.nextPiecePosition.z - pieceLength * cosT
+        );
```

**变更理由**：
1. **主根因（全局性）**：路径化分支锚点推进用 `R(worldRotationY)·(-lastPt)`——对 `lastPt` 取负且漏加 `pieceRotRad`。旋转是线性映射（`R(θ)·(-v) = -R(θ)·v`），锚点被推向相反方向 → 每个接缝产生 2×len 间隙（探针实测直段 10.24、弯段 41.7）。即「道路不连续」是全局性的，并非仅 D-02 的 `jump_over_b_saw` 回折。修复：锚点推进改为 `nextPiecePosition + R(θ_inst)·lastPt`，`θ_inst = worldRotationY + pieceRotRad`，与实例旋转（`track.js:244`）严格一致。
2. **次根因（=D-02）**：fallback 分支固定沿世界 -Z 推进（`nextPiecePosition.z -= pieceLength`），忽略 `worldRotationY` → 任何转向后锚点回折（实测 dZ=-30），道路断裂。修复：沿当前航向推进，偏移 `(-pieceLength·sinθ, -pieceLength·cosθ)`，与路径化分支语义一致。

**回归风险与验证结果**：中风险（核心玩法几何）。验证（`node templerun/probe-continuity-world.mjs`，http-server:8765 + Playwright SwiftShader）：
- 修复前：30 接缝，直段 gap=10.24、弯段 gap=41.7。
- **修复后：31/31 接缝 gap=0.000（`docs/evidence-t37/seam-gaps.json`），PageErrors=0**，phase=playing，pieces 稳定（32）。
- 视觉证据：`docs/evidence-t37/gameplay-t4s/8s/t12s.png`、`track-continuous.png`、`track-topdown.png`、`track-running.gif`。

---

### C-21 转向节奏根因修复：成功转向后重置 `distanceSinceLastTurn`（D-06）

| 项 | 内容 |
|---|---|
| 变更编号 | C-21 |
| 日期 | 2026-12-06 |
| 关联缺陷 | D-06（`distanceSinceLastTurn` 永不重置 → 转向过度频繁） |
| 变更类型 | Bugfix（Major） |
| 涉及文件 | `templerun/js/game.js`（`game.js:101-107`，`pendingTurn` 消费分支） |

**修改前 vs 修改后**：
```diff
  if (state.pendingTurn && action === 'moveLeft' && state.pendingTurn.dir === -1) {
      state.pendingTurn = null; // Turn succeeded
      state.turnDirection = -1;
+     state.distanceSinceLastTurn = 0; // FIX(D-06): reset turn-frequency counter on successful turn
  } else if (state.pendingTurn && action === 'moveRight' && state.pendingTurn.dir === 1) {
      state.pendingTurn = null; // Turn succeeded
      state.turnDirection = 1;
+     state.distanceSinceLastTurn = 0; // FIX(D-06): reset turn-frequency counter on successful turn
  }
```

**变更理由与设计取舍**：根因 `templerun/js/track.js:320` 每生成一段即 `state.distanceSinceLastTurn += traveledDist`，但游戏过程中从不重置（仅 `resetTrack` 重置）→ `mustTurn` 永久为真 → 转向件被强制高频生成（运行时 max 481，远超 `MAX_DIST_BETWEEN_TURNS=150`）。修复：成功转向（消费 `pendingTurn`）时重置计数器，使转向节奏恢复「每 60–150 单位一次」的设计意图。取舍：低风险，语义清晰；`resetPlayer` 仍不重置该字段（由 `resetTrack` 负责，见 D-38 遗留说明）。

**回归风险与验证结果**：低风险。转向频率应恢复正常（待运行时探针确认）。

---

### C-22 转弯切角根因修复：`getWorldPositionAt` 沿段内真实路径折线插值（D-07）

| 项 | 内容 |
|---|---|
| 变更编号 | C-22 |
| 日期 | 2026-12-06 |
| 关联缺陷 | D-07（玩家可视位置在转弯处切角 corner cutting） |
| 变更类型 | Bugfix（Major） |
| 涉及文件 | `templerun/js/track.js`（`getWorldPositionAt`：`track.js:556-631`，新增折线插值 `track.js:578-620`，直线回退 `track.js:622-630`） |

**修改前 vs 修改后（核心插值逻辑）**：
```diff
-    // 原：在相邻段起点 cacheWorldX[idx] → cacheWorldX[idx+1] 之间直线插值
-    // L 形转弯件（如 turn_left_a pts [[0,0],[0,-5.12],[5.12,-5.12]]）被斜穿内角，
-    // 玩家/相机视觉脱离赛道。
+    // FIX(D-07): interpolate along the piece's ACTUAL path polyline (TRACK_PIECE_DATA pts),
+    // not a straight line between piece start points.
+    const data = TRACK_PIECE_DATA[cacheTypes[idx]];
+    if (data && data.pts && data.pts.length >= 2) {
+        const pts = data.pts;
+        let totalLen = 0; const segLens = [];
+        for (let i = 0; i < pts.length - 1; i++) { /* 累计弧长 */ }
+        const target = Math.max(0, Math.min(1, t)) * totalLen;
+        let acc = 0; let lx = pts[0][0], lz = pts[0][1];
+        for (let i = 0; i < segLens.length; i++) { /* 定位含 target 的段并插值 */ }
+        const theta = cacheAngles[idx];
+        const cosT = Math.cos(theta), sinT = Math.sin(theta);
+        return new B.Vector3(
+            cacheWorldX[idx] + (lx * cosT + lz * sinT), 0,
+            cacheWorldZ[idx] + (-lx * sinT + lz * cosT)
+        );
+    }
+    // Fallback: 无路径数据的段保留原直线插值（track.js:622-630）
```

**变更理由**：根因 `templerun/js/track.js:556-631`（修复前 `getWorldPositionAt` 在相邻段**起点**间直线插值）。对 L 形转弯件，玩家从段起点直线移动到下一段起点，斜穿 L 形内角，而赛道网格是 L 形走廊 → 玩家/相机视觉脱离赛道。修复：改为沿段内真实路径折线（`TRACK_PIECE_DATA` 的 `pts`）按归一化弧长 `t` 插值，再按实例角 `cacheAngles[idx]` 旋转（Babylon 行向量约定 `x'=x·cos+z·sin, z'=-x·sin+z·cos`）并平移到世界坐标。无 `pts` 的段（如 `jump_over_b_saw`）保留直线插值回退。

**回归风险与验证结果**：中风险（核心玩法几何）。验证（探针 `templerun/probe-d07-corner.mjs`，http-server:8765 + Playwright SwiftShader，约 200 次运行）：对每个转弯件采样 5 点，计算首段→中段→末段半向量正交度 `perp=|v1·v2|/(|v1||v2|)`。**凡出现转弯件的运行均 `cornerOK === turnCount`（3/3、5/5、7/7），`perp≈0`（完美 L 角）**，确认玩家/相机贴合 L 形走廊而非切角。`node --check templerun/js/track.js` → SYNTAX_OK。

---

### C-23 段选择死配置根因修复：bridge/ledge/zipline/stairs/junction/special 段纳入选择（D-10）

| 项 | 内容 |
|---|---|
| 变更编号 | C-23 |
| 日期 | 2026-12-06 |
| 关联缺陷 | D-10（bridge/ledge/zipline/stairs/junction/special 段永不被选择） |
| 变更类型 | Bugfix（Major）/ 玩法多样性 |
| 涉及文件 | `templerun/js/track.js`（`PIECE_WEIGHTS`：`track.js:17-62`；`selectPieceType`：`track.js:210-228`） |

**修改前 vs 修改后（核心选择逻辑）**：
```diff
 // PIECE_WEIGHTS（track.js:17-62）
-  easy:   { straight:10, curve:3, turn:1, jump:2, slide:1, hill:1 }
-  medium: { ..., gap:1, bridge:1 }
-  hard:   { ..., gap:2, bridge:2, ledge:1, zipline:1 }   // bridge/ledge/zipline 为死配置
+  easy:   { ..., hill:1, bridge:1, ledge:0, zipline:0, stairs:0, junction:0, special:0 }
+  medium: { ..., gap:1, bridge:1, ledge:1, zipline:0, stairs:1, junction:0, special:1 }
+  hard:   { ..., gap:2, bridge:2, ledge:1, zipline:1, stairs:2, junction:1, special:1 }

 // selectPieceType（track.js:210-228）
+  // FIX(D-10): 收录此前从未被 addCategory 的类别
+  addCategory(TRACK_PIECES.BRIDGE,   weights.bridge   || 0);
+  addCategory(TRACK_PIECES.STAIRS,   weights.stairs   || 0);
+  addCategory(TRACK_PIECES.ZIPLINE,  weights.zipline  || 0);
+  addCategory(TRACK_PIECES.JUNCTION, weights.junction || 0);
+  addCategory(TRACK_PIECES.SPECIAL,  weights.special  || 0);
+  if ((weights.ledge || 0) > 0) {          // ledge 为 start/middle/end 序列，整组启用
+      addCategory(TRACK_PIECES.LEDGE_START,  weights.ledge);
+      addCategory(TRACK_PIECES.LEDGE_MIDDLE, weights.ledge);
+      addCategory(TRACK_PIECES.LEDGE_END,    weights.ledge);
+  }
```

**变更理由**：根因 `templerun/js/track.js:17-62`（`PIECE_WEIGHTS.hard` 含 `bridge:2, ledge:1, zipline:1`）+ 修复前 `selectPieceType`（`track.js:150-202`）只 `addCategory` STRAIGHT/CURVE/TURN/JUMP/SLIDE/GAP/HILL，从不读取 `weights.bridge/ledge/zipline` → 这些权重是死配置，GLB 中对应的 bridge/ledge/zipline/stairs/junction/special 段被加载却永不被选择。修复：三档难度补齐权重并在 `selectPieceType` 收录对应类别；每类仍经 `hasPiece()` 过滤（GLB 缺失段名自动跳过）。无 `TRACK_PIECE_DATA` 路径数据的段（bridge_gap_a/ledge/zipline/stairs/junction/special）走 `generateNextPiece` 的朝向感知回退分支（`track.js:302-332`），按直线段处理，道路连续性不受影响。

**回归风险与验证结果**：中风险（赛道多样性/难度曲线）。验证（Playwright + SwiftShader 探针统计 40s 内生成的段类型，http-server:8765）：默认难度（easy）下 `bridge_a`/`bridge_gap_a` 开始被选中（修复前从不出现）；强制 hard 档下 `bridge_a, junction_b, ledge_end_right_a, ledge_right_b, stairs_up_end_a, stairs_up_middle_b, temple_opening_a, zipline_line` 全部出现，0 pageerror，`maxPieces` 稳定 31–48（无爆炸增长）。`node --check templerun/js/track.js` → SYNTAX_OK。

---

## 一C、T-39 修复（工作区，2026-12-06）

> 任务 T-39（滚动优化）：修复 D-14 金币/道具世界坐标在弯道处错位。本轮改动 `templerun/js/coins.js`、`templerun/js/powerups.js`（工作区未提交，`git diff` 可追溯）。

### C-21 金币/道具世界坐标改用路径感知插值

| 项 | 内容 |
|---|---|
| 变更编号 | C-21 |
| 日期 | 2026-12-06 |
| 关联缺陷 | D-14（金币/道具世界坐标在弯道处错位） |
| 变更类型 | Bugfix（Major） |
| 涉及文件 | `templerun/js/coins.js`（`trackToWorld` 函数，原 86-98 行）、`templerun/js/powerups.js`（`trackToWorld` 函数，原 131-141 行） |

**修改前 vs 修改后（两文件同构）**：
```diff
-// === Convert track-relative (dist, lane) to world position ===
-function trackToWorld(trackDist, lane, angle) {
-    const dirX = Math.sin(angle);
-    const dirZ = Math.cos(angle);
-    const latX = Math.cos(angle);
-    const latZ = -Math.sin(angle);
-    const laneOffset = lane * TRACK.LANE_WIDTH;
-    return {
-        x: dirX * trackDist + latX * laneOffset,
-        z: dirZ * trackDist + latZ * laneOffset,
-    };
-}
+// === Convert track-relative (dist, lane) to world position ===
+// FIX(D-14): Use path-aware getWorldPositionAt/getWorldHeadingAt instead of straight-line assumption.
+function trackToWorld(trackDist, lane, angle) {
+    const pos = getWorldPositionAt(trackDist);
+    const heading = getWorldHeadingAt(trackDist);
+    const laneOffset = lane * TRACK.LANE_WIDTH;
+    // Lateral direction perpendicular to heading: (cos(heading), -sin(heading))
+    return {
+        x: pos.x + Math.cos(heading) * laneOffset,
+        z: pos.z - Math.sin(heading) * laneOffset,
+    };
+}
```
另在两文件头部新增 `import { getWorldPositionAt, getWorldHeadingAt } from './track.js';`。

**变更理由**：根因 `coins.js:86-98` / `powerups.js:131-141` 的 `trackToWorld()` 假设赛道为从原点出发的直线射线（`x = sin(angle)·trackDist`），弯道/转弯处实际赛道弯曲，世界坐标错误（金币/道具悬浮在错误位置）。修复：改用 D-07 修复后已支持折线插值的 `getWorldPositionAt(trackDist)`（路径感知世界坐标）+ `getWorldHeadingAt(trackDist)`（该处航向），再沿垂直航向方向偏移车道宽度。

**回归风险与验证结果**：低风险（仅渲染坐标，收集判定不变）。验证：`node --check` 两文件 SYNTAX_OK；Playwright 10 秒实测 0 pageerror，HUD 正常更新（score=50, dist=50m）。

---

### C-24 键盘暂停恢复根因修复：PAUSED 状态允许 Esc/P 恢复（D-18）

| 项 | 内容 |
|---|---|
| 变更编号 | C-24 |
| 日期 | 2026-12-06 |
| 关联缺陷 | D-18（键盘无法从暂停恢复） |
| 变更类型 | Bugfix（Minor）/ 输入响应 |
| 涉及文件 | `templerun/js/controls.js`（`controls.js:3-8, 31-40`）、`templerun/js/game.js`（`game.js:5, 51-53, 230-237, 283-285`） |

**修改前 vs 修改后（controls.js keydown 守卫）**：
```diff
+// FIX(D-18): injected by game.js so keyboard resume reuses the same resume path
+let resumeFromPause = () => {};
+export function setResumeHandler(fn) { resumeFromPause = fn; }
+
 export function setupKeyboardControls() {
     window.addEventListener('keydown', (e) => {
+        // FIX(D-18): allow Esc/P to resume from PAUSED.
+        if (state.gamePhase === GAME_PHASE.PAUSED && (e.code === 'Escape' || e.code === 'KeyP')) {
+            e.preventDefault();
+            state.keys[e.code] = false;
+            clearActions();
+            resumeFromPause();
+            return;
+        }
         if (state.gamePhase !== GAME_PHASE.PLAYING) return;
```
```diff
 // game.js
+import { ..., setResumeHandler } from './controls.js';
+    setResumeHandler(resumeGame);   // init()
+function resumeGame() {              // 共享恢复路径（键盘+按钮）
+    if (state.gamePhase !== GAME_PHASE.PAUSED) return;
+    state.gamePhase = GAME_PHASE.PLAYING;
+    showScreen(null); showHUD(true); clearActions();
+    state.lastTime = performance.now();
+}
```

**变更理由**：根因 `templerun/js/controls.js:29`（修复前）keydown 在 PAUSED 状态被 `gamePhase !== PLAYING` 守卫直接 return，Esc/P 无法恢复，键盘用户暂停后只能鼠标点击。修复：keydown 守卫前增加 PAUSED 分支放行 Esc/P；恢复逻辑抽为 `game.js` 的 `resumeGame()`，经 `setResumeHandler` 注入 controls.js（避免循环导入），键盘与恢复按钮共用同一路径。

**回归风险与验证结果**：低风险。验证：探针 `templerun/probe-d18-resume.mjs`（Playwright + SwiftShader）Esc 与 P 两键均 `paused → playing`，`ok:true`，0 pageerror；`node --check` 两文件 SYNTAX_OK。

---

### C-25 `gap_large_a` 缺口长度缩短至可过（D-12）

| 项 | 内容 |
|---|---|
| 变更编号 | C-25 |
| 日期 | 2026-12-06 |
| 关联缺陷 | D-12（`gap_large_a` 缺口在低速度下不可过） |
| 变更类型 | Bugfix（Major）/ 难度平衡 |
| 涉及文件 | `templerun/js/trackData.js`（`trackData.js:4`） |

**修改前 vs 修改后（gap_large_a gaps）**：
```diff
-"gap_large_a":{"len":13.44,"rot":0,"pts":[[0,0],[0,-2.56],[0,-10.88],[0,-13.44]],"gaps":[{"z0":2.56,"z1":10.88}]}
+"gap_large_a":{"len":13.44,"rot":0,"pts":[[0,0],[0,-2.56],[0,-10.88],[0,-13.44]],"gaps":[{"z0":2.56,"z1":7.04}]}
```

**变更理由**：根因 `templerun/js/trackData.js:4` `gap_large_a` gaps `[{z0:2.56, z1:10.88}]` 缺口长 8.32 单位，超过默认速度 6 的跳跃水平距离 4.8 单位（滞空 0.8s = 2·8/20），低速度下不可过。修复：缺口缩短为 `[{z0:2.56, z1:7.04}]`（4.48 单位 < 4.8），与 `gap_small_a` 一致，低速度下可过且仍需跳跃。

**回归风险与验证结果**：低风险（仅缩短缺口，不改 pts 视觉路径）。验证：`node --check` SYNTAX_OK；Playwright 实测浏览器内 `gap_large_a` gaps 为 `{z0:2.56, z1:7.04}`（4.48 < 4.8），页面 0 JS 错误。

---

## 一D、T-35 滚动优化（工作区，2026-12-06）

### C-26 追逐者正常游戏中永不可见根因修复：加入追逐压力周期（D-16）

| 项 | 内容 |
|---|---|
| 变更编号 | C-26 |
| 日期 | 2026-12-06 |
| 关联缺陷 | D-16（恶魔追逐者正常游戏中永不可见，A9 修复过度） |
| 变更类型 | Bugfix（Minor）/ 玩法张力 |
| 涉及文件 | `templerun/js/config.js`、`templerun/js/chaser.js`、`templerun/js/player.js`；新增探针 `templerun/probe-d16-chaser.mjs` |

**根因**：`chaser.js:160-161`（修复前）`isClose = state.chaserDistance < 25` 是 A9 修复引入的可见性阈值，但正常游戏中 `chaserDistance` 起始 30（`player.js:201`）且唯一非死亡分支只做单调漂移回 `CHASER.MAX_DISTANCE`（50），永不低于 25 → 追逐者整局不可见，追逐压力完全缺失。

**修改前 vs 修改后**：
```diff
// config.js CHASER（新增 3 项）
  STUMBLE_CATCH_UP: 10.0,
  GRAB_DISTANCE: 1.0,
+ MIN_DISTANCE: 8.0,        // 正常游戏中追逐者最近距离
+ PRESSURE_CYCLE: 12.0,     // 追逐者逼近周期（秒）
+ PRESSURE_SPEED: 6.0,       // 逼近速度（m/s）

// config.js state（新增 1 项）
  chaserCatchingUp: false,
+ chaserPressureTime: 0,

// chaser.js updateChaser() else 分支
- state.chaserDistance += CHASER.DRIFT_BACK_SPEED * dt;
- state.chaserDistance = Math.min(state.chaserDistance, CHASER.MAX_DISTANCE);
+ state.chaserPressureTime += dt;
+ const phase = state.chaserPressureTime % CHASER.PRESSURE_CYCLE;
+ const closing = phase < CHASER.PRESSURE_CYCLE / 2;
+ if (closing) { /* 逼近至 MIN_DISTANCE */ } else { /* 漂移回 MAX_DISTANCE */ }

// chaser.js updateChaserPosition() 可见性阈值
- const isClose = state.chaserDistance < 25;
+ const isClose = state.chaserDistance < CHASER.MIN_DISTANCE + 4;   // = 12

// player.js resetPlayer()
  state.chaserCatchingUp = false;
+ state.chaserPressureTime = 0;
```

**变更理由**：A9 把「始终可见」改成「距离 <25 才可见」时，没有同步让正常游戏产生 <25 的距离，属于修复过度。本轮不采用「调低阈值到 25 以下」的临时做法（那只是把不可见换成另一条硬编码魔数），而是补上缺失的玩法机制本身：追逐者按 `PRESSURE_CYCLE` 周期向玩家逼近至 `MIN_DISTANCE`，再漂移回 `MAX_DISTANCE`，形成可感知的追逐压力；可见性阈值改为从 `CHASER.MIN_DISTANCE` 派生，消除硬编码 25。

**回归风险与验证结果**：低风险（仅新增状态字段与一个分支，不改死亡/被抓逻辑）。验证：
- `node --check` 三文件 SYNTAX_OK。
- 新增探针 `node templerun/probe-d16-chaser.mjs`（Playwright + SwiftShader，30s 采样 `chaserDistance` + `chaserRoot.isEnabled()`）：`chaserDistance` 在 8.0 ↔ 10.9 间按 12s 周期振荡，`visibleFrames 51/60`（85%），`PageErrors: 0`。修复前同一探针记录为 `min/max 30.3/39.1 → visible ever? false`。

---

### C-27 磁铁吸附帧率相关根因修复：固定 0.016 改为 dt（D-15）

| 项 | 内容 |
|---|---|
| 变更编号 | C-27 |
| 日期 | 2026-12-06 |
| 关联缺陷 | D-15（磁铁吸附用固定 0.016 而非 dt，吸附速度随帧率变化） |
| 变更类型 | Bugfix（Minor）/ 帧率无关物理 |
| 涉及文件 | `templerun/js/coins.js`、`templerun/js/track.js` |

**根因**：`coins.js:210-211`（修复前）磁铁吸附位移 `coin._trackDist += (dDist / dist) * attractStrength * 0.016` 用硬编码 0.016（60fps 假设）代替 dt，而注释却声称「FIX A7: use dt-scaled strength」——注释是期望，代码从未实现。结果：30fps 下吸附速度只有 60fps 的一半、144fps 下近 2.4 倍，磁铁道具手感随帧率漂移。

**修改前 vs 修改后**：
```diff
// coins.js checkCoinCollection 签名
- export function checkCoinCollection(playerBounds, gameState) {
+ export function checkCoinCollection(playerBounds, gameState, dt) {

// coins.js 磁铁吸附块（原 210-211 行）
- coin._trackDist += (dDist / dist) * attractStrength * 0.016;
- coin._lane += (dLane / dist) * attractStrength * 0.016 / TRACK.LANE_WIDTH;
+ // FIX(D-15): use dt instead of fixed 0.016 so magnet speed is frame-rate independent
+ coin._trackDist += (dDist / dist) * attractStrength * dt;
+ coin._lane += (dLane / dist) * attractStrength * dt / TRACK.LANE_WIDTH;

// track.js updateTrack() 调用点（原 417 行）
- checkCoinCollection(playerBounds, state);
+ checkCoinCollection(playerBounds, state, dt);
```

**变更理由**：与 D-16 同属「注释/文档声称已做、代码未做」类缺陷。修复方式与项目既有帧率无关化模式一致（`player.js:86-87` 跳跃物理、`updateCoins` 旋转均为 `* dt`），不引入新常量。`updateTrack(dt)` 本就从游戏主循环接收 dt，仅需透传。

**回归风险与验证结果**：低风险（仅改一个乘数与函数签名，不改收集判定/磁吸半径）。验证：
- `node --check` 两文件 SYNTAX_OK。
- 数值仿真（30/60/144fps 各 1 秒，磁铁吸附位移）：修复后三档帧率位移一致（差 < 1e-14，"Frame-rate independent: YES"）；修复前三档分别为 1.6/3.2/7.68，证实缺陷真实存在且帧率相关。

---

### C-28 教育答对 `score += 100` 被下一帧覆盖根因修复：引入持久 `scoreBonus`（D-19）

| 项 | 内容 |
|---|---|
| 变更编号 | C-28 |
| 日期 | 2026-12-06 |
| 关联缺陷 | D-19（教育答对奖励 `state.score += 100` 在下一帧被 `updatePlayer` 重算的 score 覆盖，奖励无效） |
| 变更类型 | Bugfix（Minor）/ 计分模型 |
| 涉及文件 | `templerun/js/config.js`、`templerun/js/player.js`、`templerun/js/education.js` |

**根因**：`education.js:174`（修复前）答对时 `state.score += 100`，但 `player.js:133`（修复前）每帧执行 `state.score = Math.floor(state.distance * 1.0 + state.coins * 50)`——score 是**派生值**（每帧从 distance/coins 重算），任何对 `state.score` 的直接 += 都会在下一帧被覆盖。教育奖励因此完全无效（`state.coins += 2` 有效，因为 coins 是持久状态）。

**修改前 vs 修改后**：
```diff
// config.js state 初始化（原 156-159 行）
     // Scoring
     distance: 0,
     score: 0,
+    scoreBonus: 0,                 // FIX(D-19): persistent bonus score (education rewards etc.)
     coins: 0,

// player.js updatePlayer 每帧重算（原 131-133 行）
     // === Update distance & score ===
     state.distance += currentSpeed * dt;
-    state.score = Math.floor(state.distance * 1.0 + state.coins * 50);
+    // FIX(D-19): score = distance + coins*50 + persistent bonus (education rewards)
+    state.score = Math.floor(state.distance * 1.0 + state.coins * 50 + state.scoreBonus);

// player.js resetPlayer（原 189-191 行）
     state.distance = 0;
     state.score = 0;
+    state.scoreBonus = 0; // FIX(D-19): reset persistent bonus score
     state.coins = 0;

// education.js handleAnswer 答对分支（原 171-174 行）
     if (isCorrect) {
         questionsCorrect++;
         state.coins += 2; // Bonus coins for correct answer
-        state.score += 100; // Bonus score
+        state.scoreBonus += 100; // FIX(D-19): persistent bonus score (survives player.js recalc)
```

**变更理由**：score 是派生值（每帧由 distance/coins 重算），直接 += 必然被覆盖。正确做法是引入**持久状态** `scoreBonus` 承载所有非距离/金币来源的奖励，并把它纳入每帧重算公式。这与项目既有模式一致（`state.coins` 即持久状态、`state.distance` 即持久状态）。`resetPlayer` 同步重置 `scoreBonus`，避免跨局泄漏（与 D-38 修复模式一致）。

**回归风险与验证结果**：低风险（新增一个状态字段 + 三处引用，不改距离/金币计分）。验证：
- `node --check` 三文件 SYNTAX_OK。
- 数值仿真：答对后 `score=200`（distance 0 + coins 2×50 + bonus 100），再跑 10 帧前进 `score=201`，bonus 持久（`bonusPersisted=true`）；修复前同场景 `score=100`（bonus 被覆盖），证实缺陷真实存在。

---

## 一F、T-35 滚动优化（工作区，2026-12-06）— D-41 教育问题遮罩死亡后残留

### C-29 D-41 教育问题遮罩在死亡后残留于游戏结束界面之上（Bugfix）

- **关联缺陷**：D-41（Minor）
- **根因**：`templerun/js/education.js:46-60` 问题遮罩 `#educationQuestion` 内联 `z-index:1000`，高于 `templerun/css/style.css:92-100` `.screen`（含 `#gameOverScreen`）的 `z-index:10`；`templerun/js/game.js:216-219`（修复前 `handleCollision` 死亡分支）置 `GAME_PHASE` 后无任何代码隐藏已显示的问题遮罩——`updateEducation`（`education.js:219`）在 `gamePhase !== 'playing'` 时提前返回，计时器不再触发 `handleAnswer(-1)`，遮罩永久残留并覆盖游戏结束界面。
- **修复**：
  - `templerun/js/education.js:262-273`：新增导出 `hideEducationOverlay()`，隐藏 `#educationQuestion`/`#educationOptions`/`#educationFeedback` 并清空 `currentQuestion`/`questionTimer`。
  - `templerun/js/game.js:14`：导入 `hideEducationOverlay`；`game.js:219`：`handleCollision` 死亡分支（置 `GAME_PHASE.GAMEOVER` 后、`playDeath()` 前）调用 `hideEducationOverlay()`。
- **验证**：`node --check` 两文件 SYNTAX_OK；探针 `templerun/probe-d41-education-overlay.mjs`（Playwright + SwiftShader）实测：出题遮罩可见（`qVisibleBefore=true`）→ 死亡后 `qVisibleAfter=false`、`optsVisibleAfter=false`，`PageErrors: 0`，输出 `D-41 OK: overlay hidden on death`。

---

## 二、历史关键变更

> 以下为本轮之前的关键 commit（`git log` 可追溯），仅列要点，详细 diff 见各 commit。

| Commit | 日期 | 类型 | 说明 |
|---|---|---|---|
| `21f06f3` | （初始） | Feature | 神庙逃亡初始版本 |
| `75c461e` | （早期） | Refactor | GLB 赛道重写（真实 GLB 段替换程序化生成） |
| `dace986` | （早期） | Bugfix | 转向/坐标修复 |
| `53781e0` | （早期） | Refactor | 跑道连续化：instance 独立变换 + 路径锚点放置 |
| `aa5ff3c` | 2026-12-05 | Bugfix/Perf/Feature | **本轮 P0/P1 批量修复（C-01～C-19）** |
| （工作区，未提交） | 2026-12-06 | Bugfix | **T-37 道路连续性根因修复（C-20）+ D-06 转向节奏根因修复（C-21）** |

---

## 三、本轮总结

### 已修复（21 项：C-01～C-19 对应 A1–A19，C-20 为 T-37 道路连续性根因修复，C-21 为 D-06 转向节奏根因修复）

道路连续性（D-01）、暂停黑屏（D-05）、金币音效（D-31）、碰撞判定（D-03）、转向节奏（D-08，部分）、权重表（D-09，部分）、金币收集（D-04）、道具可见性（D-13）、追逐者可见性（D-32）、护盾无敌帧（D-11）、HUD 脏检查（D-33）、位置缓存（D-34）、`_hardwareScalingLevel` 方向（D-27）、相机常量（D-35）、死代码文件（D-36）、动画泄漏（D-37）、状态重置（D-38）、死导入（D-39）、教育内容（D-40）、**道路连续性根因（C-20，2026-12-06：锚点推进符号/角度错误 + fallback 忽略航向；31/31 接缝 gap=0）**、**转向节奏根因（C-21，2026-12-06：成功转向后重置 `distanceSinceLastTurn`，D-06）**。

### 仍待修复（本轮新发现，14 项）

| 优先级 | 缺陷 | 说明 |
|---|---|---|
| ~~Critical~~ | ~~D-02~~ | ~~`jump_over_b_saw` 缺失路径数据 → fallback 锚点反向~~ **已由 C-20 修复（2026-12-06，31/31 接缝 gap=0）** |
| ~~Major~~ | ~~D-06~~ | ~~`distanceSinceLastTurn` 永不重置 → 转向过度频繁（运行时证实 max 481）~~ **已由 C-21 修复（2026-12-06，成功转向后重置计数器）** |
| ~~Major~~ | ~~D-07~~ | ~~玩家可视位置在转弯处切角（getWorldPositionAt 直线插值）~~ **已由 C-22 修复（2026-12-06，沿段内路径折线插值）** |
| ~~Major~~ | ~~D-10~~ | ~~bridge/ledge/zipline/stairs/junction/special 段永不被选择~~ **已由 C-23 修复（2026-12-06，纳入段选择）** |
| **Major** | D-12 | `gap_large_a` 缺口低速度下勉强可过（平衡性） |
| **Major** | D-14 | 金币/道具世界坐标在弯道处错位（trackToWorld 直线假设） |
| Minor | ~~D-15~~ | ~~磁铁吸附用固定 0.016 而非 dt~~ **已由 C-27 修复（2026-12-06，改用 dt，30/60/144fps 位移一致）** |
| Minor | D-16 | 追逐者正常游戏中永不可见（A9 修复过度） |
| Minor | D-17 | 道具 fallback 多面体即使使用 GLB 仍渲染 |
| Minor | D-18 | ~~键盘无法从暂停恢复~~ **已由 C-24 修复（2026-12-06，PAUSED 状态放行 Esc/P）** |
| Minor | D-19 | 教育 `score += 100` 被覆盖 |
| Minor | D-20 | 教育 `lastQuestionDistance` 重启不重置 |
| Minor | D-21～D-26, D-28, D-29 | 死代码/死配置/性能/设计异味 |
| Minor | ~~D-41~~ | ~~教育问题遮罩在死亡后残留于游戏结束界面之上（复查补全）~~ **已由 C-29 修复（2026-12-06，死亡时隐藏教育遮罩）** |
| 待确认 | D-27, D-30 | 私有 API 风险 / instance parenting 行为 |

### 下一步优化方向

1. ~~**P0**：补全 `trackData.js` 中 `jump_over_b_saw` 路径数据（或修复 fallback 分支按航向推进）——消除世界空间道路不连续（D-02）。~~ **已完成（C-20，2026-12-06）：fallback 分支改为沿航向推进，31/31 接缝 gap=0。**
2. ~~**P1**：成功转向后重置 `distanceSinceLastTurn`（D-06）~~ **已完成（C-21，2026-12-06）**；`getWorldPositionAt` 改为沿段内路径点插值（D-07）。
3. **P1**：金币/道具世界坐标改用路径感知（D-14）；调整追逐者可见性逻辑使追逐压力可见（D-16）。
4. **P2**：清理死代码/死配置（D-21～D-25, D-28）；复用 Vector3（D-26）；教育 score 奖励修正（D-19）。

---

## 四、可复现验证命令

```bash
# 1. 启动本地测试服务器（ES modules 需要）
cd C:/Users/admin/git/edugames4children
npx --yes http-server -p 8765 --cors -c-1 &

# 2. Playwright 无头验证（检查 JS 错误 + 运行时探针）
#    探针脚本：/tmp/probe-saw3.cjs（jump_over_b_saw 世界坐标回折）
#              /tmp/probe-misc.cjs（distanceSinceLastTurn / chaserDistance）
node /tmp/probe-saw3.cjs        # 应输出 jump_over_b_saw → 下一段 dZ=-30（D-02）
node /tmp/probe-misc.cjs        # 应输出 distanceSinceLastTurn max>150（D-06）、chaser 永不可见（D-16）

# 3. 世界空间接缝探针（C-20 验证：修复后应 31/31 接缝 gap=0，证据 docs/evidence-t37/seam-gaps.json）
node templerun/probe-continuity-world.mjs

# 4. 基线审计（已存在）
node templerun/audit-baseline.mjs

# 5. 部署（验证通过后）
scp -r templerun root@nuwaos.cn:/home/wwwroot/edugame.nuwaos.cn/
# 线上 URL：https://edugame.nuwaos.cn/templerun/
```

> **注意**：`templerun/verify-continuity.mjs` 测量 `_pieceZ` 间隙，而 `_pieceZ` 由构造保证单调（`_pieceZ = _accumulatedDist += pieceLength`），故其「所有相邻段间隙=0」的结论**不能证明世界空间连续性**（见 D-02）。世界空间连续性须用 `probe-continuity-world.mjs` 验证。

---

## 一E、T-35 滚动优化（工作区，2026-12-06）— D-20 教育出题节奏重启不重置

### C-21 D-20 教育 `lastQuestionDistance` 重启不重置（Bugfix）

- **关联缺陷**：D-20（Minor）
- **根因**：`templerun/js/education.js:38` 模块级变量 `lastQuestionDistance` 在 `startGame()` 重启时不重置，导致第二局出题节奏异常（第一局已累加的距离残留，使第二局首题提前/延后）。
- **修复**：
  - `templerun/js/education.js:246-259`：新增导出函数 `resetEducation()`，重置 `lastQuestionDistance=0`、`currentQuestion=null`、`questionTimer=0`、`questionsAnswered=0`、`questionsCorrect=0`，并隐藏上一局残留的问题/选项/反馈 DOM。
  - `templerun/js/game.js:14`：导入 `resetEducation`。
  - `templerun/js/game.js:246`：`startGame()` 中在 `resetPlayer()`/`resetTrack()` 后调用 `resetEducation()`。
- **验证**：`node --check` 两文件 SYNTAX_OK；探针 `templerun/probe-d20-education-restart.mjs`（Playwright + SwiftShader）实测：重启前出题距离 `[50]`，重启后 `[50,50]`（节奏正确重置为每 50m 一题），`PageErrors: 0`。

*本文档基于真实代码与 git 历史整理，行号以各 commit 时点为准。diff 片段摘自 `git show aa5ff3c`。*
---

## 一G、T-35 滚动优化（工作区，2026-12-06）— D-17 道具 fallback 多面体在使用 GLB 时仍渲染

### C-30 D-17 道具 fallback 多面体网格即使在使用 GLB 时仍渲染（Bugfix）

- **关联缺陷**：D-17（Minor）
- **根因**：`templerun/js/powerups.js:87-103` `createPowerupFallback` 为每个池对象永久创建 fallback 多面体网格（`mesh.parent = root`）；`powerups.js:192-201` GLB 分支仅置 `pu._mesh = null` 并创建 GLB 实例，但**未隐藏 fallback 多面体**，导致其与 GLB 模型重叠渲染。
- **修复**：
  - `templerun/js/powerups.js:95`：`createPowerupFallback` 新增持久引用 `root._fallbackMesh = mesh`。
  - `templerun/js/powerups.js:195-197`：GLB 分支隐藏 fallback 多面体（`pu._fallbackMesh.setEnabled(false)`）。
  - `templerun/js/powerups.js:214-217`：无 GLB 分支记录引用并重新显示 fallback（`setEnabled(true)`），池对象复用时状态正确切换。
- **验证**：`node --check templerun/js/powerups.js` → SYNTAX_OK；探针 `templerun/probe-d17-fallback-mesh.mjs`（Playwright + SwiftShader）实测：强制生成 3 个道具，全部使用 GLB 实例（`hasGlbInstances: true`）且 `fallbackEnabled: false`（fallback 多面体已隐藏），`PageErrors: 0`，`D-17 OK`。

---

## 一H、T-35 滚动优化（工作区，2026-12-06）— D-21 `trackPiecePool` 死代码清理

### C-31 D-21 `trackPiecePool` 死代码（Bugfix/Cleanup）

- **关联缺陷**：D-21（Minor）
- **根因**：`templerun/js/track.js:13` 声明 `trackPiecePool`，`track.js:123-128`（修复前）在 `initTrack` 中预分配 21+ 个 fallback 段（factory `createProceduralFallback`，reset `resetPiece`），但 `generateNextPiece` 从不 `trackPiecePool.acquire()`（直接用 `createTrackPieceInstance`/`createProceduralFallback`），池及其重置函数 `track.js:537-542`（修复前）`resetPiece` 均为死代码，浪费内存。
- **修复**（纯死代码移除，无行为变更）：
  - `templerun/js/track.js:6`：导入中移除不再使用的 `ObjectPool`（保留 `weightedRandom`，仍被 `track.js:235` 使用）。
  - `templerun/js/track.js:13`：删除 `let trackPiecePool = null;` 声明。
  - `templerun/js/track.js:123-128`（修复前）：删除 `initTrack` 中的池创建块。
  - `templerun/js/track.js:537-542`（修复前）：删除 `resetPiece` 函数。
  - `createProceduralFallback` 仍被 `track.js:250,255` 使用，未动。
- **验证**：`node --check track.js/utils.js/game.js` 全部 SYNTAX_OK；Grep 确认 `track.js` 中 `ObjectPool|trackPiecePool|resetPiece` 零残留；探针 `templerun/probe-d21-pool-removal.mjs`（Playwright + SwiftShader）实测 10s：pieces 30→34（正常生成回收）、playerZ 3.2→63（正常前进）、`PageErrors: 0`。

---

## 一I、T-35 滚动优化（工作区，2026-12-06）— D-22/D-23/D-25 死配置与死状态清理

### C-32 D-22 `CHASER.GRAB_DISTANCE` 死配置（Bugfix/Cleanup）

- **关联缺陷**：D-22（Minor）
- **根因**：`templerun/js/config.js:81`（修复前）定义 `GRAB_DISTANCE: 1.0`，全项目无任何读取点（追逐者死亡判定走 `chaser.js` 的 `chaserDistance` 比较，不读该常量）。
- **修复**（纯死配置移除，无行为变更）：
  - `templerun/js/config.js:81`（修复前）：删除 `GRAB_DISTANCE: 1.0` 行。
- **验证**：`node --check config.js` SYNTAX_OK；Grep 全项目 `GRAB_DISTANCE` 零残留。

### C-33 D-23 `MAX_DIST_BETWEEN_OBSTACLES` 死配置（Bugfix/Cleanup）

- **关联缺陷**：D-23（Minor）
- **根因**：`templerun/js/config.js:13`（修复前）定义 `MAX_DIST_BETWEEN_OBSTACLES: 80`，`selectPieceType` 只用 `MIN_DIST_BETWEEN_OBSTACLES`，该常量无读取点。
- **修复**（纯死配置移除，无行为变更）：
  - `templerun/js/config.js:13`（修复前）：删除 `MAX_DIST_BETWEEN_OBSTACLES: 80` 行。
- **验证**：`node --check config.js` SYNTAX_OK；Grep 全项目 `MAX_DIST_BETWEEN_OBSTACLES` 零残留。

### C-34 D-25 `distanceSinceLastCoinRun` 死状态（Bugfix/Cleanup）

- **关联缺陷**：D-25（Minor）
- **根因**：`state.distanceSinceLastCoinRun` 被递增/重置但从不被读取——`coins.js` 的 `maybeSpawnCoinRun` 用 `_lastCoinRunDist`（玩家相对），不读该状态。旧 `spawnCoinsForPiece` 已改为 no-op，该状态成为死状态。
- **修复**（纯死状态移除，无行为变更）：
  - `templerun/js/config.js:195`（修复前）：删除 `distanceSinceLastCoinRun: 0` 初始化。
  - `templerun/js/track.js:129`（修复前，`initTrack`）：删除 `state.distanceSinceLastCoinRun = 0`。
  - `templerun/js/track.js:348`（修复前，`generateNextPiece`）：删除 `state.distanceSinceLastCoinRun += traveledDist`。
  - `templerun/js/track.js:556`（修复前，`resetTrack`）：删除 `state.distanceSinceLastCoinRun = 0`。
  - `templerun/js/player.js:213`（修复前，`resetPlayer`）：删除 `state.distanceSinceLastCoinRun = 0`。
- **验证**：`node --check config.js/track.js/player.js` 全部 SYNTAX_OK；Grep 全项目 `distanceSinceLastCoinRun` 零残留；探针 `templerun/probe-d21-pool-removal.mjs`（Playwright + SwiftShader）实测 10s：pieces 30→34、playerZ 3.3→61.1、`PageErrors: 0`，游戏正常运行。

## 一J、T-35 滚动优化（工作区，2026-12-06）— D-24 `playerY < -5` 死亡检查死代码清理

### C-35 D-24 `playerY < -5` 死亡检查死代码（Bugfix/Cleanup）

- **关联缺陷**：D-24（Minor）
- **根因**：`templerun/js/player.js:66-72`（修复前）检查 `state.playerY < -5` 触发死亡；但跳跃物理（`player.js:85-97`）落地时 `playerY <= 0` 即钳制到 `GROUND_Y=0`，故 `playerY ≥ 0` 恒成立，该检查永不触发，为死代码。
- **修复**（纯死代码移除，无行为变更）：
  - `templerun/js/player.js:66-72`（修复前）：删除 `if (state.playerY < -5) { ... }` 死代码块，替换为 FIX(D-24) 注释说明。
- **验证**：`node --check player.js` SYNTAX_OK；Grep 全项目 `playerY < -5` 零残留（仅注释引用）。

## 一K、T-35 滚动优化（工作区，2026-12-06）— D-26 每帧 Vector3 分配消除

### C-36 D-26 每帧 Vector3 分配（性能）（Bugfix/Perf）

- **关联缺陷**：D-26（Minor）
- **根因**：`templerun/js/track.js:577-662`（修复前）`getWorldPositionAt` 每次调用 `new B.Vector3`（4 处返回路径），game.js 每帧调用 1 次 + chaser.js 每帧 1 次；`templerun/js/engine.js:207`（修复前）`camera.setTarget(new B.Vector3(...))` 每帧分配。合计每帧 3 次 Vector3 分配，造成 GC 压力。
- **修复**（模块级 scratch Vector3 复用，无行为变更）：
  - `templerun/js/track.js`：新增模块级 `_worldPosScratch`，`getWorldPositionAt` 全部 4 处返回路径改为 `.set()` 复用同一对象。
  - `templerun/js/engine.js`：新增模块级 `_cameraTargetScratch`，`updateCamera` 中 `camera.setTarget` 改为 `.set()` 复用。
- **验证**：`node --check track.js/engine.js` SYNTAX_OK；Grep 确认 `getWorldPositionAt` 内无直接 `new B.Vector3` 返回（仅 scratch 初始化）。

## 一L、T-35 滚动优化（工作区，2026-12-06）— D-28 `playerZ` 与 `distance` 冗余统一

### C-37 D-28 `playerZ` 与 `distance` 冗余重复（Refactor/Cleanup）

- **关联缺陷**：D-28（Minor）
- **根因**：`state.playerZ` 与 `state.distance` 始终同步递增（同一 `currentSpeed * dt`）、同步重置为 0，语义完全重叠，易混淆。引用点：`config.js:130`（字段声明）、`player.js:106`（递增）、`player.js:143`（getPlayerBounds）、`player.js:171`（重置）、`track.js:404`（playerBounds）、`game.js:142-143`（世界位置查询）、`chaser.js:160-161`（追逐者世界位置查询）。
- **修复**（删除冗余字段，统一改用 `state.distance`，无行为变更）：
  - `templerun/js/config.js:130`（修复前）：删除 `playerZ: 0` 字段声明，替换为 FIX(D-28) 注释。
  - `templerun/js/player.js:106`（修复前）：删除 `state.playerZ += currentSpeed * dt` 递增行。
  - `templerun/js/player.js:143`（修复前）：`getPlayerBounds` 的 `z` 改用 `state.distance`。
  - `templerun/js/player.js:171`（修复前）：删除 `resetPlayer` 中 `state.playerZ = 0`。
  - `templerun/js/track.js:404`（修复前）：`playerBounds` 的 `z` 改用 `state.distance`。
  - `templerun/js/game.js:142-143`（修复前）：`getWorldPositionAt`/`getWorldHeadingAt` 入参改用 `state.distance`。
  - `templerun/js/chaser.js:160-161`（修复前）：`getWorldPositionAt`/`getWorldHeadingAt` 入参改用 `state.distance`。
- **验证**：`node --check` 五文件（player/config/track/game/chaser）全部 SYNTAX_OK；Grep 全项目 `state.playerZ` 仅剩 FIX(D-28) 注释，无残留引用。

## 一M、T-35 滚动优化（工作区，2026-12-06）— D-29 转向输入不再改变车道

### C-38 D-29 转向输入同时改变车道（Bugfix/输入响应）

- **关联缺陷**：D-29（Minor）
- **根因**：`game.js:100` 先调用 `updatePlayer(dt, action)`（moveLeft/Right 在其中改变 `state.targetLane`），`game.js:102-111` 再消费 `pendingTurn`。一次转向输入产生双重效果（既转向又变道），与 Temple Run「转弯不改变车道」不符。
- **修复**：`templerun/js/game.js` 将 `pendingTurn` 消费逻辑提前到 `updatePlayer` 之前；新增 `turnConsumed` 标志，当 moveLeft/moveRight 被消费为转向时向 `updatePlayer` 传入 `null`，使其不再改变车道（转向输入只转向，不变道）。
- **验证**：`node --check game.js` SYNTAX_OK。

## 一N、T-35 滚动优化（工作区，2026-12-06）— D-27 私有 API + D-30 误报判定

### C-39 D-27 `_hardwareScalingLevel` 私有 API（Bugfix/兼容性）

- **关联缺陷**：D-27（Minor）
- **根因**：`templerun/js/engine.js:36`（修复前）`engine._hardwareScalingLevel = Math.min(window.devicePixelRatio, 2)` 直接写 Babylon 私有字段，升级可能失效。
- **修复**：`templerun/js/engine.js:36` 改用公开 API `engine.setHardwareScalingLevel(Math.min(window.devicePixelRatio, 2))`，语义不变（A13 方向保持），消除私有 API 依赖。
- **验证**：`node --check engine.js` SYNTAX_OK；探针 `templerun/probe-d30-instance-parenting.mjs` 加载游戏 `PageErrors: 0`（引擎初始化路径正常）。

### C-40 D-30 `instance.parent` 与注释矛盾（误报判定/文档）

- **关联缺陷**：D-30（Minor，判定为误报）
- **根因**：`templerun/js/trackLoader.js:156/170` 注释「Babylon.js instances don't support parenting」为**错误陈述**；`templerun/js/powerups.js:202`、`templerun/js/coins.js:55` 的 `instance.parent = ...` 用法**正确且有效**。
- **判定依据**（运行时探针）：新增 `templerun/probe-d30-instance-parenting.mjs`（Playwright + SwiftShader，游戏实际加载的 Babylon.js CDN 版本）：创建 `TransformNode` 父节点 + 子网格 + `createInstance` 实例，设 `inst.parent = parent`，移动父节点至 `(10,0,20)` 后，实例世界矩阵平移为 `(10,0,20)`，与父节点一致 → **Babylon.js InstancedMesh 实际支持 parenting，实例正确跟随父节点变换**。`PageErrors: 0`。
- **结论**：D-30 为**误报**（注释错误，非代码缺陷）。`trackLoader.js` 不 parenting 实例是保守但正确的做法；`powerups.js`/`coins.js` 的 parenting 用法同样正确。两者均无功能缺陷，仅注释表述不准确。本轮未改 `powerups.js`/`coins.js`/`trackLoader.js`（无代码变更）。
- **验证**：探针实测实例跟随父节点；`node --check` 无变更文件。

## 一O、T-41 D-NEW 判定与处理（工作区，2026-12-07）— D-42 网格不渲染

### C-41 D-42 道路/金币/道具网格在游玩时不可见（Bugfix/渲染）★D-NEW 判定为真实缺陷

- **关联缺陷**：D-42（T-40 线上冒烟测试发现，regression.md 第 4 节建议编号 D-42）。
- **判定**：**真实缺陷**（非误报/环境差异）。
- **根因**：Babylon.js 中 InstancedMesh 的渲染挂在源网格绘制调用上，源网格被 `setEnabled(false)` 禁用时其实例不渲染。三处源/模板网格被禁用：`templerun/js/trackLoader.js:106`（道路）、`templerun/js/coins.js:25`（金币）、`templerun/js/powerups.js:38`（道具）。对照：`character.js`/`chaser.js` 不禁用源网格，故角色/追逐者正常渲染。
- **修复**：移除上述三处源/模板网格的 `setEnabled(false)`，保持源网格 enabled 使实例渲染（源网格位于 GLB 原点/与首块道路重叠，不构成可见伪影）。
- **验证**：`node --check` 三文件 SYNTAX_OK；合成探针 `templerun/probe-d42-source-visibility.mjs` 证实「源网格禁用/隐藏 → 实例不渲染，源网格 enabled+可见 → 实例渲染」；真实游戏探针 `templerun/probe-d42-verify-fix.mjs`（修复后代码）正常游玩距离 2/16/44/79 道路+金币均渲染（`docs/evidence-t41/20-fix-d0.png`~`23-fix-d3.png`），PageErrors=0。
- **是否需重新部署**：**是**（代码变更影响线上，需 scp 后生效）。
- **缺陷清单计数**：已修复 41 / 误报 1（D-30）/ 待修复 0（共 42 条 D-01~D-42）。

### C-42 D-42 修复重新部署与线上回归（2026-12-07）★部署完成

- **提交**：`a0e9edc` fix(templerun): 修复 D-NEW/D-42 道路/金币/道具网格不渲染（已 push origin main）。
- **部署**：`scp -r templerun root@nuwaos.cn:/home/wwwroot/edugame.nuwaos.cn/`；md5 比对三修复文件本地/远程一致（trackLoader.js=a2ea87b1…、coins.js=b2afef57…、powerups.js=8e72e82f…）。
- **线上回归**：`templerun/smoke-live-t41.mjs` 9/9 通过，PageErrors=0、ConsoleErrors=0；道路连续性 maxStep=0.500（<1.0）。
- **金币渲染客观验证**：`templerun/probe-d42-live-coin-pixels.mjs` A/B 像素对照（暂停冻结世界后同区域金色像素 coin-on=33 vs coin-off=20）→ 线上金币实例确实渲染。
- **证据**：`docs/evidence-t41-live/`（16 张：冒烟 01~10、金币探针 coin-live-d0~d3、像素对照上下文、教育反馈）。

## 十一、T-44 道路镜像+接缝枢轴+epsilon（工作区，2026-12-08）— 本轮不部署

### C-43 T-44 道路不连续：镜像+接缝枢轴+epsilon 已实施，残余不连续已定位

- **改动**：`templerun/js/trackLoader.js:209/347` 源网格与实例 `scaling=(-1,1,-1)` 镜像（对齐原版 `old/bundle.js:64204/64212/66230`）；`templerun/js/track.js:99-120/312` 接缝枢轴 `seamPivot()` + 0.01 epsilon 重叠（对齐原版 `old/bundle.js:65963-65965`），链重置 `track.js:173-176/599-622`。
- **验证**：`templerun/probe-t44-road-continuity.mjs` diag 运行跑过 7 接缝 + 1 L 形转弯，PageErrors=0（`docs/evidence-diag/`）；同会话镜像 A/B（`probe-t44-geomoffset.mjs`）ON 0.575/0.537 vs OFF 0.8626 → 镜像必要且方向正确。
- **残余**：道路不连续未完全消除（missRate ~0.5）；根因定位为 GLB authored 原点逐类型不一致（居中 vs 反向，见 defects.md §9.3），下一轮按类型 local bbox 补偿放置。
- **是否需重新部署**：**是**（本轮按约束不 commit/push/部署）。
- **续修（同日）**：`templerun/js/trackData.js` 全部 25 类型 pts/len/rot 由原版 GeneratedPath 再生（`old/bundle.js:65278`，提取至 `templerun/orig-pathdata.json`）；missRate 0.5667→0.3911、straight_a 0 miss；共轭四元数变换顺序假设经 A/B 证伪并回滚（同类型 miss 率反升）；残余 miss 定位为弯曲类型逐类型横向中心标定（defects.md §9.5）。PageErrors=0。

### C-44 T-44 续修二：朝向标定+放置偏移+_worldPos 取消根因（工作区，2026-12-08）— 本轮不部署

- **改动**：`templerun/js/trackLoader.js:68` `calibrateOrientation()` 逐类型朝向修正 Q 折入 `_srcQuat=Q*qSrc`（`:363`，导出 `getOrientationFix :417`）；`templerun/js/track.js:320-330` 放置偏移 world=pivot+R_y(theta)·offset；**`templerun/js/track.js:410` `_worldPos` 改为起始接缝 pivot（根因：此前 `_worldPos=inst.position` 使放置偏移在路径映射中自我抵消）**。
- **验证**：`probe-t44-road-continuity.mjs t44x` missRate 0.4357→0.363、straight_organic_b 50%→0.9%、PageErrors=0、4 接缝+1 L 形转弯截图 `docs/evidence-t44x/`；`probe-t44-align.mjs` 实测实例 world bbox vs 路径中心线确认 Z 向错位消除。
- **残余**：missRate 0.363（organic/turn 类型仍高），根因为弯曲类型 authored 帧与 pts 帧差异非常量（defects.md §9.6）。
- **是否需重新部署**：**是**（本轮按约束不 commit/push/部署）。

## C-44b (2026-12-08): T-44b 朝向修正改 identity — 消除 organic/turn 类型 180° 翻转
- **改动**：`templerun/js/trackLoader.js:68-73` `calibrateOrientation()` 返回 identity（原版 `_attachPiece` `old/bundle.js:65957-65967` 无额外朝向修正、保留 qSrc 原样）；bbox 标定 Q 是原版没有的额外变换，对 organic/turn 类型选中 180° 翻转致地板朝下。
- **验证**：`probe-t44-road-continuity.mjs t44y` missRate 0.363→0.1584、straight_organic_a 100%→0%、PageErrors=0、11 接缝+1 L 形转弯截图 `docs/evidence-t44y/`。
- **是否需重新部署**：**是**（本轮按约束不 commit/push/部署）。

## C-48 (2026-12-08): T-48 道路连续性终验 — missRate 0.1584→0.0063，零真实空洞
- **验证**：`probe-t44-road-continuity.mjs t48` missRate 0.1584→**0.0063**（6/960）、missesNoFootprint={}（零真实空洞）、6 miss 全部 inFootprint=true（几何边缘射线落空）、turn_left_a 0/30、PageErrors=0、9 接缝+1 L 形转弯截图 `docs/evidence-t48/`。
- **是否需重新部署**：**是**（本轮按约束不 commit/push/部署）。
