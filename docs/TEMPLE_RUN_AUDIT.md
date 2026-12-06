# Temple Run 审计与优化记录

> 项目：edugames4children / templerun（Babylon.js，无构建系统，ES modules）
> 验证方式：`npx http-server -p 8765` + Playwright（headless Chromium + SwiftShader）实测
> 审计脚本：`templerun/audit-baseline.mjs`、`templerun/audit-probe.mjs`

## 基线实测（修复前，2026-12-05）

| 指标 | 实测值 | 说明 |
|---|---|---|
| 加载 | 成功，52 个轨道件模板 | 无 pageerror |
| FPS（SwiftShader 软渲染） | 17 | 软渲染下偏低，硬渲染待测 |
| trackPieces 数量 | 117 → 7558（14 秒） | **爆炸增长，P0** |
| activeCoins | 66 → 4957 | 同上 |
| 金币收集 | 始终 0 | **收集判定坐标错误，P1** |
| 存活时间 | ~14 秒必死 | 碰撞判定过严，P1 |

## 问题总表

| ID | 级别 | 位置 | 现象 | 根因 | 状态 |
|---|---|---|---|---|---|
| A1 | P0 | track.js:284,303 | pieces/coins 无限爆炸增长（14s→7558） | 回收阈值用 `playerZ`（沿程距离）对比 `_pieceZ`，但生成目标用 `_accumulatedDist`（只增不减），回收条件 `pieceDist < playerZ - 180` 在 playerZ<180 时永不成立，而生成每帧 +360 | ✅ 已修（2026-12-05） |
| A2 | P0 | game.js:88-92 | 按 P/Esc 暂停后画面冻结（黑屏） | pause 分支 `return` 跳过了末尾的 `render()` | ✅ 已修（2026-12-05） |
| A3 | P0 | game.js:141-144 | 金币音效每帧播放（只要 coins>0） | 条件 `state.coins > 0` 与"本帧是否收集到金币"无关 | ✅ 已修（2026-12-05） |
| A4 | P1 | track.js:347-389 | 碰撞判定：进入 jump/slide 段即死，与玩家位置/状态无关；转向失败判定是死代码 | `checkPieceObstacleCollision` 用整段 piece 判定；转向比较 `pieceAngle !== currentAngle` 永远相等 | ✅ 已修（2026-12-05） |
| A5 | P1 | config.js:10-11 + track.js:113-114 | 转向几乎不出现；mustTurn 永不触发 | MIN_DIST_BETWEEN_TURNS=80 但 piece 长 5-30；`distanceSinceLastTurn` 每段都累加，永不超过 200 | ✅ 已修（2026-12-05） |
| A6 | P1 | track.js:17-48,107-167 | curve/hill/gap/bridge 等权重表是死代码，从未被选择 | `selectPieceType` 只加入 STRAIGHT/TURN/JUMP/SLIDE 四类 | ✅ 已修（2026-12-05） |
| A7 | P1 | coins.js:149-207 | 金币永远收集不到；磁铁用固定 0.016 而非 dt；边迭代边 splice | 收集比较用 `state.playerX`（车道相对）vs `coin._worldX`（世界坐标）；旋转后坐标系不一致 | ✅ 已修（2026-12-05） |
| A8 | P1 | powerups.js:193-198 | 无 GLB 时道具不可见（fallback 材质从未应用） | `pu._mesh` 为 null 时 `if (pu._mesh && ...)` 永远 false | ✅ 已修（2026-12-05） |
| A9 | P1 | chaser.js:159-160 | 追逐者始终可见 | `isClose \|\| gamePhase==='playing'` 恒真 | ✅ 已修（2026-12-05） |
| A10 | P1 | game.js:174-197 | 护盾吸收后玩家继续跑，碰撞每帧触发 | 护盾破碎后无无敌帧 | ✅ 已修（2026-12-05） |
| A11 | P2 | ui.js:58-86 | HUD 每帧重建 innerHTML | 未缓存 DOM、未做脏检查 | ✅ 已修（2026-12-05） |
| A12 | P2 | track.js:470-509 | 每帧 3 次线性扫描 + 每帧 new Vector3 | getWorldPositionAt/HeadingAt 无缓存 | ✅ 已修（2026-12-05） |
| A13 | P2 | engine.js:30 | `_hardwareScalingLevel = 1/dpr` 方向反了（高 DPI 设备渲染更糊） | 应为 dpr | ✅ 已修（2026-12-05） |
| A14 | P2 | engine.js:177-205 | 相机常量硬编码，未用 config.CAMERA | 复制粘贴 | ✅ 已修（2026-12-05） |
| A15 | P3 | obstacles.js / trackPath.js / trackMath.js | 整文件死代码（从未被 import） | 重构遗留 | ✅ 已修（2026-12-05） |
| A16 | P3 | coins.js:167-177, powerups.js:188-192 | 每次收集 new Animation 不释放；powerup animationGroups 每次 spawn 都 start 不 stop | 泄漏 | ✅ 已修（2026-12-05） |
| A17 | P3 | player.js:201, chaser.js:167 | resetPlayer 不重置 chaserCatchingUp；chaserCatchUp 的 setTimeout 跨局泄漏 | 状态重置不全 | ✅ 已修（2026-12-05） |
| A18 | P3 | game.js:5 | 导入未使用：getScene/getEngine/getTrackAngle/getPlayerBounds/playHit 等 | 死导入 | ✅ 已修（2026-12-05） |
| A19 | P4 | 全局 | 无任何教育内容（项目定位 edugame4children） | 未实现 | ✅ 已修（2026-12-05） |

## 修复记录

### 2026-12-05：P0/P1 批量修复（13 项）

**A1（道路不连续根因）**：track.js:319,344 — 回收阈值与生成目标统一改用 `state.distance`（实际沿程距离），pieces 从 7558 爆炸降至稳定 31-44 个，所有相邻段间隙 = 0。

**A2（暂停黑屏）**：game.js:88-92 — pause 分支不再 `return`，落入末尾 `render()`。

**A3（金币音效每帧播放）**：game.js:188-191 — 新增 `checkCoinCollectionSound()` 读取 `state.coinCollectedFlag`，仅在本帧实际收集到金币时播放。

**A4（碰撞判定过严）**：track.js:392-449 — `checkPieceObstacleCollision` 改为基于玩家实际位置/状态（跳跃/滑行/车道）判定；转向使用 `pendingTurn` 机制（2.5 秒输入窗口）。

**A5（转向不出现）**：config.js:10-11 — MIN_DIST_BETWEEN_TURNS 80→60，MAX 200→150；track.js:169-182 — mustTurn 强制生成转向件。

**A6（权重表死代码）**：track.js:136-202 — `selectPieceType` 现包含 CURVE/GAP/HILL 类别。

**A7（金币收集坐标错误）**：coins.js:86-98,173-225 — 新增 `trackToWorld()` 转换；收集判定改用沿程距离+车道（track-relative）；磁铁用 dt 缩放。

**A8（道具不可见）**：powerups.js — fallback 材质始终创建；模板动画只启动一次。

**A9（追逐者始终可见）**：chaser.js — 可见性基于距离 <25。

**A10（护盾后无无敌帧）**：game.js:194-206 — 护盾破碎后 1 秒无敌期。

**A12（每帧线性扫描）**：track.js:64-90 — 位置/航向缓存（cacheDirty/rebuildCache），`getCurrentPiece` 单调扫描。

**A16（动画泄漏）**：coins.js/powerups.js — 模板动画只启动一次，不重复创建。

**A17（状态重置不全）**：player.js:201-211 — resetPlayer 重置所有新增状态字段。

**A11（HUD 每帧重建 innerHTML）**：ui.js:58-105 — 缓存 DOM 元素，仅在状态变化时重建 innerHTML。

**A13（_hardwareScalingLevel 方向反了）**：engine.js:30 — 改为 `Math.min(window.devicePixelRatio, 2)`（高 DPI 设备渲染更清晰）。

**A15（死代码文件）**：删除 obstacles.js、trackPath.js、trackMath.js（从未被 import）。

**A18（死导入）**：game.js:3-14 — 移除 getScene/getEngine/getTrackAngle/getPlayerBounds 等未使用导入。

**A14（相机常量硬编码）**：engine.js:1-10,176-203 — 导入 config.CAMERA，使用 CAMERA.FOLLOW_DISTANCE/HEIGHT_OFFSET/LERP_SPEED/LOOK_AHEAD 替代硬编码常量。

**A19（无教育内容）**：新增 education.js — 数学/汉字/颜色识别问答系统，每 50 米出题，答对 +2 金币 +100 分，设置页可开关。

**验证**：Playwright 35 秒实测，pieces 稳定 26-51，所有相邻段间隙 = 0，金币收集正常（8 枚/17 秒），0 pageerror。