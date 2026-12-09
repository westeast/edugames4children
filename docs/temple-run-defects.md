# 神庙逃亡（Temple Run）缺陷清单

> 项目：`edugames4children / templerun`（Babylon.js CDN UMD，无构建系统，ES modules）
> 审计日期：2026-12-06
> 验证方式：`npx http-server -p 8765` + Playwright（headless Chromium + SwiftShader）实测 + 源码逐行核对
> 关联文档：[temple-run-changelog.md](./temple-run-changelog.md)（变更记录）、[TEMPLE_RUN_AUDIT.md](./TEMPLE_RUN_AUDIT.md)（历史审计 A1–A19）
>
> **编号约定**：本文档使用 `D-xx` 编号；凡与历史审计 `A-xx`（见 TEMPLE_RUN_AUDIT.md）对应的条目，在标题后以 `[=A-xx]` 标注。
> **严重度**：Blocker（阻断/不可玩）> Critical（严重破坏核心玩法）> Major（明显影响体验/玩法）> Minor（轻微/死代码/性能）。
> **状态**：✅已修复 / ⚠️待修复 / ❓待确认。

---

## 一、统计摘要

### 按严重度

| 严重度 | 数量 | 已修复 | 待修复 | 待确认 |
|---|---|---|---|---|
| Blocker | 1 | 1 | 0 | 0 |
| Critical | 4 | 4 | 0 | 0 |
| Major | 9 | 9 | 0 | 0 |
| Minor | 27 | 27 | 0 | 0 |
| **合计** | **41** | **41** | **0** | **0** |

> 计数口径：「已修复」指该缺陷对应的历史审计项（A-xx）已在 commit `aa5ff3c` 中处理（含部分修复，其遗留问题另立待修复条目）；「待修复」为本轮新发现或遗留未修；「待确认」需运行时验证。D-08/D-09 计为已修复（部分），其遗留分别引出 D-06（待修复）/D-10（已于 2026-12-06 T-35 修复）。
>
> **2026-12-06 T-35 计数校正**：上表原记「待修复 16」与正文实际条目不符。按正文标题状态逐条核对，未修复项实为 **14** 项：D-15、D-17、D-19、D-20、D-21、D-22、D-23、D-24、D-25、D-26、D-28、D-29、D-41（待修复）+ D-30（待确认）。本轮修复 D-16 后，剩余未修复 **13** 项（另 D-30 待确认）。同时校正 D-02 标题状态（正文早已记为✅已修复，标题漏改）。本轮修复 D-15 后，剩余未修复 **12** 项（另 D-30 待确认）。本轮修复 D-19 后，剩余未修复 **11** 项（另 D-30 待确认）。本轮修复 D-20 后，剩余未修复 **10** 项（另 D-30 待确认）。本轮修复 D-41 后，剩余未修复 **9** 项（另 D-30 待确认）。本轮修复 D-17 后，剩余未修复 **8** 项（另 D-30 待确认）。本轮修复 D-21 后，剩余未修复 **7** 项（另 D-30 待确认）。本轮修复 D-22/D-23/D-25 后，剩余未修复 **4** 项（另 D-30 待确认）。本轮修复 D-28 后，剩余未修复 **3** 项（另 D-30 待确认）。本轮修复 D-29 后，剩余未修复 **0** 项（另 D-30、D-27 待确认）。本轮修复 D-27（改用公开 `setHardwareScalingLevel`）+ D-30（判定为误报，注释错误非代码缺陷）后，剩余未修复 **0** 项，待确认 **0** 项。

### 按维度（任务要求覆盖的维度）

| 维度 | 相关缺陷编号 |
|---|---|
| 跑道分段不连续 | D-01, D-02, D-07 |
| 碰撞体与可视网格不一致 | D-03, D-07, D-14 |
| 分段生成接缝 | D-02, D-06, D-08 |
| 坐标/浮点精度 | D-07, D-14, D-15, D-28 |
| 相机跟随 | D-07, D-26, D-35 |
| 难度曲线 | D-06, D-08, D-10, D-12 |
| 性能 | D-21, D-26, D-33, D-34 |
| 资源加载 | D-10, D-17, D-36 |
| 输入响应 | D-18, D-29 |
| UI/遮罩残留 | D-41 |

---

## 二、Blocker 级缺陷

### D-01 [=A1] 跑道分段爆炸增长导致道路不连续（已修复）

- **严重度**：Blocker
- **现象描述**：游戏运行约 14 秒后 `state.trackPieces` 从 117 爆炸增长至 7558，`activeCoins` 从 66 增至 4957；玩家约 14 秒必死。这是任务要求覆盖的「跑道分段不连续」的**历史根因**。
- **根因分析**：
  - 文件：`templerun/js/track.js`（修复前 `updateTrack` 回收逻辑）
  - 回收阈值用 `playerZ`（沿程距离）对比 `_pieceZ`，但生成目标用 `_accumulatedDist`（只增不减）；回收条件 `pieceDist < playerZ - 180` 在 `playerZ < 180` 时永不成立，而生成每帧 +360，导致只生成不回收。
- **影响范围**：核心玩法（道路连续性）、性能（内存/CPU）、可玩性（必死）。
- **修复状态**：✅已修复（2026-12-05，commit `aa5ff3c`）。回收阈值与生成目标统一改用 `state.distance`（实际沿程距离）。
- **验证方式**：Playwright 35 秒实测，pieces 稳定 26–51（修复前 7558），0 pageerror。

---

## 三、Critical 级缺陷

### D-02 `jump_over_b_saw` 缺失路径数据 → fallback 放置使锚点反向 → 世界空间道路不连续（已修复）★本轮新发现

- **严重度**：Critical
- **现象描述**：当赛道生成器选中 `jump_over_b_saw` 段时，该段之后的所有赛道锚点沿世界 **-Z 方向回退 30 单位**（而非沿当前航向前进），造成世界空间道路断裂/回折。这是任务要求覆盖的「跑道分段不连续」「分段生成接缝」维度的**现存根因**（D-01 修复后仍存在的另一条不连续来源）。
- **根因分析**（运行时已证实）：
  - `jump_over_b_saw` 存在于 GLB 资源中（`templerun/assets/track/` 内 39 个段名全部核对，含 `jump_over_b_saw`），且被 `templerun/js/trackLoader.js:15` 的 `TRACK_PIECES.JUMP` 类别收录、可被选中。
  - 但 `templerun/js/trackData.js`（单行 JSON `TRACK_PIECE_DATA`）中**缺失 `jump_over_b_saw` 键**（已核对全部键：straight_a-f、straight_organic_a-c、turn_left_a、turn_right_a、curve_a-d、curve_water_a、jump_over_a、jump_over_b、jump_or_slide_a、slide_under_a、hill_a、hill_b、gap_large_a、gap_small_a、bridge_a —— 无 `jump_over_b_saw`）。
  - 因此 `templerun/js/track.js:234` `const data = TRACK_PIECE_DATA[pieceType]` 得到 `undefined`，`track.js:213` 的 `hasPiece` 检查失败，落入 **fallback 分支** `track.js:260-275`：
    ```js
    // track.js:267（fallback 分支，忽略当前航向，固定沿世界 -Z 推进）
    state.nextPiecePosition.z -= pieceLength;
    ```
    而路径化分支（`track.js:248-259`）按 `state.worldRotationY` 旋转前进。fallback 分支**不读取 `state.worldRotationY`**，直接 `z -= pieceLength`，于是锚点沿世界 -Z 回退，与路径化段的前进方向相反。
  - **运行时证据**（`/tmp/probe-saw3.cjs`，第 3 次尝试捕获）：
    ```
    [13] jump_over_b_saw world=(0.64, 104.96)
    [14] straight_f       world=(0.64, 74.96)
    step saw→after dZ = -30   （而 _pieceZ 105.03→135.03 仍单调递增）
    ```
    即 `_pieceZ`（沿程距离）连续，但**世界坐标 Z 回退 30**——沿程距离与世界坐标脱节。
- **影响范围**：道路连续性（核心玩法）、视觉（道路回折/断裂）、`getWorldPositionAt` 插值（D-07）在断点处产生错误世界坐标。
- **修复状态**：✅已修复（2026-12-06，T-37）。采用「让 fallback 分支按 `state.worldRotationY` 计算前进方向」方案（`track.js` fallback 分支改为沿航向推进 `(-pieceLength·sinθ, -pieceLength·cosθ)`）；详见第七节。实测 fallback 段不再回折。
- **验证方式**：`node templerun/probe-continuity-world.mjs`（世界空间接缝探针）应能复现 `dZ=-30` 回折；修复后相邻段世界坐标步长应恒为 `+pieceLength·(sinθ, cosθ)`。

### D-03 [=A4] 碰撞判定过严：进入 jump/slide 段即死（已修复）

- **严重度**：Critical
- **现象描述**：玩家进入 jump/slide 段即判定死亡，与玩家实际位置/状态无关；转向失败判定是死代码。任务要求覆盖的「碰撞体与可视网格不一致」维度。
- **根因分析**：
  - 文件：`templerun/js/track.js` `checkPieceObstacleCollision`（修复前 `track.js:347-389`）
  - 用整段 piece 判定碰撞（进入段即死），未考虑玩家是否处于跳跃/滑行状态、是否在正确车道；转向比较 `pieceAngle !== currentAngle` 永远相等（死代码）。
- **影响范围**：核心玩法（碰撞公平性）、可玩性（约 14 秒必死）。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。现 `track.js:392-449` 基于玩家实际位置/状态（跳跃/滑行/车道）判定；转向使用 `pendingTurn` 机制（2.5 秒输入窗口，`track.js:401-420`）。
- **验证方式**：Playwright 实测存活时间显著延长；随机输入下约 26 秒 gameover（修复前约 14 秒）。

### D-04 [=A7] 金币收集坐标错误：金币永远收集不到（已修复）

- **严重度**：Critical
- **现象描述**：金币收集数始终为 0。任务要求覆盖的「坐标/浮点精度」「碰撞体与可视网格不一致」维度。
- **根因分析**：
  - 文件：`templerun/js/coins.js`（修复前 `coins.js:149-207`）
  - 收集比较用 `state.playerX`（车道相对坐标）vs `coin._worldX`（世界坐标），旋转后坐标系不一致，永远不匹配。
- **影响范围**：核心玩法（金币系统失效）、教育奖励（D-19 依赖金币）。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。新增 `trackToWorld()`（`coins.js:86-98`）；收集判定改用沿程距离+车道（track-relative，`coins.js:173-227`）。
- **验证方式**：Playwright 实测金币收集正常（8 枚/17 秒，修复前恒 0）。
- **遗留**：磁铁吸附仍用固定 `0.016`（见 D-15）。

### D-05 [=A2] 按 P/Esc 暂停后画面冻结（黑屏）（已修复）

- **严重度**：Critical
- **现象描述**：按 P/Esc 暂停后画面冻结（黑屏），无法看到暂停界面背后的场景。
- **根因分析**：
  - 文件：`templerun/js/game.js`（修复前 `game.js:88-92`）
  - pause 分支 `return` 跳过了末尾的 `render()`。
- **影响范围**：UI/暂停功能。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。pause 分支不再 `return`，落入末尾 `render()`（`game.js:88-92, 186-187`）。
- **验证方式**：Playwright 实测暂停后画面正常渲染。

---

## 四、Major 级缺陷

### D-06 `distanceSinceLastTurn` 永不重置 → 转向过度频繁/转向节奏失效（✅已修复，2026-12-06，T-37）★本轮新发现

- **严重度**：Major
- **现象描述**：转向计数器 `distanceSinceLastTurn` 只增不减，运行中单调递增至 481（远超 `MAX_DIST_BETWEEN_TURNS=150`），导致 `mustTurn` 永久为真、转向件被强制高频生成，赛道转向过度密集。任务要求覆盖的「难度曲线」「分段生成接缝」维度。
- **根因分析**（运行时已证实）：
  - `templerun/js/track.js:414` 每生成一段即 `state.distanceSinceLastTurn += traveledDist`，但**游戏过程中从不重置**（仅 `resetTrack` 重置）。
  - `track.js:196-197`：`canTurn = distanceSinceLastTurn >= MIN_DIST_BETWEEN_TURNS`、`mustTurn = distanceSinceLastTurn >= MAX_DIST_BETWEEN_TURNS`。计数器只增 → `mustTurn` 永久真 → `track.js:196-230` 强制生成转向件（权重 10）。
  - **运行时证据**（`/tmp/probe-misc.cjs`）：`distanceSinceLastTurn` 采样 381→406→411→443→453→481，单调递增，max=481。
  - 注：D-08（A5）修复将 MIN/MAX 从 80/200 调为 60/150，但未解决「计数器永不重置」的根本问题。
- **影响范围**：难度曲线（转向过度）、赛道多样性（转向件挤占其他段）。
- **修复状态**：✅已修复（2026-12-06，T-37）。根因 `templerun/js/track.js:414`（`state.distanceSinceLastTurn += traveledDist`，游戏过程中从不重置）；修复：`templerun/js/game.js:107/112` 消费 `pendingTurn` 成功转向时重置 `state.distanceSinceLastTurn = 0`。
- **验证方式**：探针采样 `distanceSinceLastTurn` 应在每次转向后归零，而非单调递增。

### D-07 玩家可视位置在转弯处切角（corner cutting）（已修复）★本轮新发现

- **严重度**：Major
- **现象描述**：玩家可视位置（及相机）在转弯/弯道段沿**直线插值**穿越 L 形走廊内角，而非沿赛道路径行进。任务要求覆盖的「碰撞体与可视网格不一致」「坐标/浮点精度」「相机跟随」维度。
- **根因分析**（源码核对）：
  - `templerun/js/track.js:534-565` `getWorldPositionAt(dist)` 在相邻段**起点**（`cacheWorldX[idx]` → `cacheWorldX[idx+1]`）之间做线性插值。
  - 对 `turn_left_a`（路径 `[[0,0],[0,-5.12],[5.12,-5.12]]`，L 形），玩家从段起点直线移动到下一段起点，**斜穿 L 形内角**；而赛道网格是 L 形走廊。玩家/相机视觉上脱离赛道。
  - 相机使用同一插值（`game.js:138-139, 151-153` → `engine.js:178-206`），故相机同步切角。
- **影响范围**：视觉（玩家脱离赛道）、相机跟随、玩法手感。
- **修复状态**：✅已修复（2026-12-06，T-38）。根因 `templerun/js/track.js:556-631`（`getWorldPositionAt` 原在相邻段起点 `cacheWorldX[idx]`→`cacheWorldX[idx+1]` 间直线插值，L 形转弯件被斜穿内角）；修复：`templerun/js/track.js:578-620` 改为沿段内真实路径折线（`TRACK_PIECE_DATA` 的 `pts`）按归一化弧长插值，再按实例角 `cacheAngles[idx]` 旋转并平移到世界坐标；无 `pts` 的段保留直线插值回退（`track.js:622-630`）。
- **验证方式**：探针 `templerun/probe-d07-corner.mjs`（Playwright + SwiftShader）对每个转弯件采样 5 点，计算首段→中段→末段半向量夹角正交度 `perp=|v1·v2|/(|v1||v2|)`。约 200 次运行中，凡出现转弯件的运行均 `cornerOK === turnCount`（如 3/3、5/5、7/7），`perp≈0`（完美 L 角），确认玩家/相机贴合 L 形走廊而非切角。`node --check templerun/js/track.js` → SYNTAX_OK。

### D-08 [=A5] 转向几乎不出现（已修复，但不完整 → D-06）

- **严重度**：Major
- **现象描述**：转向段几乎不出现，`mustTurn` 永不触发。任务要求覆盖的「难度曲线」「分段生成接缝」维度。
- **根因分析**：
  - `templerun/js/config.js:10-11`（修复前 MIN_DIST_BETWEEN_TURNS=80）+ `track.js` 转向选择逻辑；`distanceSinceLastTurn` 每段累加但永不超过阈值（修复前）。
- **影响范围**：赛道多样性、难度曲线。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）：MIN 80→60、MAX 200→150；`track.js:169-182` mustTurn 强制生成转向件。**但根本问题（计数器永不重置）仍在 → D-06。**
- **验证方式**：Playwright 实测转向段出现频率。

### D-09 [=A6] 权重表死代码：curve/hill/gap 等从未被选择（已修复，部分 → D-10）

- **严重度**：Major
- **现象描述**：`PIECE_WEIGHTS` 中 curve/hill/gap/bridge 等权重是死代码，从未被选择。任务要求覆盖的「难度曲线」「资源加载」维度。
- **根因分析**：
  - `templerun/js/track.js:17-48`（`PIECE_WEIGHTS`）+ 修复前 `selectPieceType` 只加入 STRAIGHT/TURN/JUMP/SLIDE 四类。
- **影响范围**：赛道多样性。
- **修复状态**：✅部分修复（2026-12-05，`aa5ff3c`）：`selectPieceType`（`track.js:136-202`）现包含 CURVE/GAP/HILL 类别。其遗留 BRIDGE/LEDGE/ZIPLINE/STAIRS/JUNCTION/SPECIAL 未收录的问题已于 2026-12-06（T-35）修复 → 见 D-10。
- **验证方式**：统计各段类型出现频率。

### D-10 bridge/ledge/zipline/stairs/junction/special 段永不被选择（已修复）

- **严重度**：Major
- **现象描述**：GLB 资源中存在 bridge/ledge/zipline/stairs/junction/special 等段，但 `selectPieceType` 从不选择它们；`PIECE_WEIGHTS` 中 `bridge:2, ledge:1, zipline:1`（hard 难度）是死配置。任务要求覆盖的「难度曲线」「资源加载」维度。
- **根因分析**（源码核对）：
  - `templerun/js/track.js:17-48` `PIECE_WEIGHTS.hard` 含 `bridge:2, ledge:1, zipline:1`，但 `selectPieceType`（`track.js:136-202`）只 `addCategory` STRAIGHT/CURVE/TURN/JUMP/SLIDE/GAP/HILL，从不读取 `weights.bridge/ledge/zipline`。
  - `templerun/js/trackLoader.js:11-27` `TRACK_PIECES` 类别中无 BRIDGE/STAIRS/LEDGE/ZIPLINE/JUNCTION/SPECIAL 类别（即使 GLB 有这些段名）。
- **影响范围**：赛道多样性、资源利用率（GLB 段被加载但从不使用）。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。
  - `templerun/js/track.js:17-62`：`PIECE_WEIGHTS` 三档难度均补齐 `bridge/ledge/zipline/stairs/junction/special` 权重（easy 仅 `bridge:1`，medium 增 `ledge/stairs/special:1`，hard 全开 `bridge:2,ledge:1,zipline:1,stairs:2,junction:1,special:1`），原死配置 `bridge:2,ledge:1,zipline:1` 现被真正读取。
  - `templerun/js/track.js:210-228`：`selectPieceType` 新增 `addCategory` 收录 `TRACK_PIECES.BRIDGE/STAIRS/ZIPLINE/JUNCTION/SPECIAL`，并在 `weights.ledge>0` 时整组收录 `LEDGE_START/MIDDLE/END`；每类仍经 `hasPiece()` 过滤，GLB 缺失的段名自动跳过。无路径数据的段走 `generateNextPiece` 的朝向感知回退分支（`track.js:302-332`），按直线段处理，道路连续性不受影响。
- **验证方式**：Playwright + SwiftShader 探针统计 40s 内生成的段类型。默认难度（easy）下 `bridge_a`/`bridge_gap_a` 开始被选中（修复前从不出现）；强制 hard 档下 `bridge_a, junction_b, ledge_end_right_a, ledge_right_b, stairs_up_end_a, stairs_up_middle_b, temple_opening_a, zipline_line` 全部出现，0 pageerror，`maxPieces` 稳定 31–48（无爆炸增长）。`node --check templerun/js/track.js` → SYNTAX_OK。

### D-11 [=A10] 护盾吸收后无无敌帧，碰撞每帧触发（已修复）

- **严重度**：Major
- **现象描述**：护盾吸收碰撞后玩家继续跑，同一障碍每帧触发碰撞。
- **根因分析**：`templerun/js/game.js`（修复前 `game.js:174-197`）护盾破碎后无无敌帧。
- **影响范围**：碰撞公平性、性能。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。`game.js:197-206` 护盾破碎后 1 秒无敌期（`state.invincibleTimer`），`game.js:92-95` 每帧递减。
- **验证方式**：Playwright 实测护盾破碎后不连续掉血。

### D-12 `gap_large_a` 缺口在低速度下勉强可过/不可过（✅已修复，2026-12-06，T-35）★本轮新发现

- **严重度**：Major
- **现象描述**：`gap_large_a` 缺口长 8.32 单位（`trackData.js` gaps `[{z0:2.56, z1:10.88}]`），而速度 6 时跳跃水平距离仅 4.8 单位（滞空 0.8s = 2·8/20），低速度下不可过。任务要求覆盖的「难度曲线」维度。
- **根因分析**（计算）：
  - 跳跃水平距离 = `speed · airtime`，`airtime = 2·jumpSpeed/|GRAVITY|`（`config.js:29-42` GRAVITY=-20, DEFAULT_JUMP_SPEED=8）。
  - 速度 6、jumpSpeed 8：距离 4.8 < 8.32（不可过）；约 89 秒后速度 ~10.5、jumpSpeed 达 12：距离 12.5 > 8.32（可过）。
  - 缺口仅在 medium/hard 难度（distance≥1000）出现，此时速度已较高，故**勉强可过但需精确时机**。
- **影响范围**：难度曲线（低速度段缺口不可过）。
- **修复状态**：✅已修复（2026-12-06，T-35）。`templerun/js/trackData.js:4` `gap_large_a` gaps 由 `[{z0:2.56, z1:10.88}]`（8.32 单位）缩短为 `[{z0:2.56, z1:7.04}]`（4.48 单位），低于默认速度 6 的跳跃水平距离 4.8 单位，低速度下可过。
- **验证方式**：`node --check` 语法通过；Playwright 实测浏览器内加载 `gap_large_a` gaps 为 `{z0:2.56, z1:7.04}`（4.48 < 4.8），页面零 JS 错误。

### D-13 [=A8] 无 GLB 时道具不可见（已修复）

- **严重度**：Major
- **现象描述**：无 GLB 模型时道具不可见（fallback 材质从未应用）。
- **根因分析**：`templerun/js/powerups.js`（修复前 `powerups.js:193-198`）`pu._mesh` 为 null 时 `if (pu._mesh && ...)` 永远 false。
- **影响范围**：道具可见性。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。fallback 材质始终创建；模板动画只启动一次。
- **遗留**：fallback 多面体网格即使在使用 GLB 时仍渲染（见 D-17）。
- **验证方式**：Playwright 实测道具可见。

### D-14 金币/道具世界坐标在弯道处错位（✅已修复，2026-12-06，T-39）★本轮新发现

- **严重度**：Major
- **现象描述**：金币/道具的**渲染世界坐标**在弯道/转弯处错位（脱离赛道），但收集判定（track-relative）正确。任务要求覆盖的「坐标/浮点精度」「碰撞体与可视网格不一致」维度。
- **根因分析**（源码核对）：
  - `templerun/js/coins.js:86-98` `trackToWorld(trackDist, lane, angle)` 假设赛道是从原点出发的**直线射线**：`x = sin(angle)·trackDist + cos(angle)·laneOffset`、`z = cos(angle)·trackDist - sin(angle)·laneOffset`。弯道处实际赛道弯曲，世界坐标错误。
  - `coins.js:115` `spawnCoinRunAhead` 用 `state.trackAngle`（**最后生成段**的航向，约在玩家前方 360 单位），而非玩家处航向。
  - 收集判定（`coins.js:173-227`）用沿程距离+车道（track-relative），正确——故金币可收集但渲染位置错误。
  - 道具同理（`powerups.js` 世界坐标）。
- **影响范围**：视觉（金币/道具悬浮在错误位置）、玩家判断。
- **修复状态**：✅已修复（2026-12-06，T-39）。根因 `templerun/js/coins.js:86-98` 和 `templerun/js/powerups.js:131-141` 的 `trackToWorld()` 假设直线几何；修复：两文件均改为调用 `getWorldPositionAt(trackDist)` + `getWorldHeadingAt(trackDist)`（路径感知，D-07 修复后已支持折线插值），再沿垂直航向方向偏移车道。
- **验证方式**：Playwright 实测 10 秒游戏，0 pageerror，HUD 正常更新（score=50, dist=50m）。`node --check` 两文件 SYNTAX_OK。

---

## 五、Minor 级缺陷

### D-15 磁铁吸附用固定 `0.016` 而非 dt（帧率相关）（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：磁铁吸附强度用固定 `0.016`（60fps 固定步长），非 dt 缩放，帧率变化时吸附速度不同。`coins.js:207` 注释声称「FIX A7: use dt-scaled strength」但代码未实现。
- **根因分析**：`templerun/js/coins.js:211-212` `coin._trackDist += (dDist/dist) * attractStrength * 0.016`；`checkCoinCollection` 未接收 dt。
- **影响范围**：磁铁道具手感（帧率相关）。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因 `templerun/js/coins.js:210-211`（磁铁吸附用固定 `0.016` 而非 dt）。修复：
  - `templerun/js/coins.js:172`：`checkCoinCollection(playerBounds, gameState, dt)` 新增 dt 参数。
  - `templerun/js/coins.js:210-211`：`coin._trackDist += (dDist/dist) * attractStrength * dt`；`coin._lane += (dLane/dist) * attractStrength * dt / TRACK.LANE_WIDTH`（原 `* 0.016` 改为 `* dt`）。
  - `templerun/js/track.js:417`：`checkCoinCollection(playerBounds, state, dt)` 传入 dt。
- **验证方式**：`node --check` 两文件 SYNTAX_OK；数值仿真验证 30/60/144fps 下 1 秒内磁铁吸附位移一致（diff < 1e-14），修复前 30fps 吸附 1.6、60fps 吸附 3.2、144fps 吸附 7.68（帧率相关）。

### D-16 追逐者正常游戏中永不可见（已修复，A9 修复过度）★本轮新发现

- **严重度**：Minor
- **现象描述**：恶魔追逐者（chaser）在正常游戏中**永不可见**。A9 修复（可见性基于距离 <25）过度：`chaserDistance` 起始 30 且只增（漂移回 MAX 50），永不低于 25。任务要求覆盖的「难度曲线」维度（追逐压力缺失）。
- **根因分析**（运行时已证实）：
  - `templerun/js/chaser.js:160-161` `isClose = state.chaserDistance < 25; chaserRoot.setEnabled(isClose)`。
  - `chaser.js:131-132` `chaserDistance` 漂移回 `CHASER.MAX_DISTANCE`（50）；`chaserCatchUp`（`chaser.js:165-174`）仅在死亡时调用。
  - **运行时证据**（`/tmp/probe-misc.cjs`）：`chaserDistance min/max: 30.3 / 39.1 → visible(<25) ever? false`。
- **影响范围**：玩法张力（追逐威胁完全缺失）。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。方案：给正常游戏加入「追逐压力周期」——`config.js:85-87` 新增 `CHASER.MIN_DISTANCE=8 / PRESSURE_CYCLE=12 / PRESSURE_SPEED=6`，`config.js:179` 新增 `state.chaserPressureTime`；`chaser.js:129-150` 的 else 分支由「单调漂移回 MAX」改为按 `chaserPressureTime` 相位交替「逼近至 MIN_DISTANCE」/「漂移回 MAX_DISTANCE」；`chaser.js:176-180` 可见性阈值由硬编码 `25` 改为 `CHASER.MIN_DISTANCE + 4`（=12）；`player.js:203` 在 `resetPlayer()` 中重置 `chaserPressureTime`。
- **验证方式**：`node templerun/probe-d16-chaser.mjs`（新增探针，30s 采样 `chaserDistance` + `chaserRoot.isEnabled()`）。实测：`chaserDistance` 在 8.0 ↔ 10.9 间按 12s 周期振荡，`visibleFrames 51/60`（85%），`PageErrors: 0`；修复前该探针记录为 `min/max 30.3/39.1 → visible ever? false`。

### D-17 道具 fallback 多面体网格即使在使用 GLB 时仍渲染（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：每个道具池对象永久携带 fallback 多面体网格；使用 GLB 模型时两者重叠渲染。
- **根因分析**（源码核对）：
  - `templerun/js/powerups.js:86-102` `createPowerupFallback` 创建 root + 多面体网格（`mesh.parent = root`）。
  - `powerups.js:192` 使用 GLB 时 `pu._mesh = null`，但**未移除 fallback 网格子节点**，故多面体仍渲染（与 GLB 重叠）。
- **影响范围**：视觉（道具处多余多面体）。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因 `templerun/js/powerups.js:87-103`（`createPowerupFallback` 为每个池对象永久创建 fallback 多面体）+ `powerups.js:192-201`（GLB 分支仅置 `pu._mesh = null`，未隐藏 fallback 网格）。修复：
  - `templerun/js/powerups.js:95`：`createPowerupFallback` 新增持久引用 `root._fallbackMesh = mesh`。
  - `templerun/js/powerups.js:195-197`：GLB 分支隐藏 fallback 多面体（`pu._fallbackMesh.setEnabled(false)`）。
  - `templerun/js/powerups.js:214-217`：无 GLB 分支记录引用并重新显示 fallback（`setEnabled(true)`），池对象复用时状态正确切换。
- **验证方式**：探针 `templerun/probe-d17-fallback-mesh.mjs`（Playwright + SwiftShader）：强制生成 3 个道具，全部使用 GLB 实例（`hasGlbInstances: true`）且 `fallbackEnabled: false`（fallback 多面体已隐藏），`PageErrors: 0`，`D-17 OK`。`node --check templerun/js/powerups.js` → SYNTAX_OK。

### D-18 键盘无法从暂停恢复（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：暂停后按 Esc/P 无法恢复（键盘输入被拦截），仅鼠标点击恢复按钮可用。任务要求覆盖的「输入响应」维度。
- **根因分析**（源码核对）：
  - `templerun/js/controls.js:29` `if (state.gamePhase !== GAME_PHASE.PLAYING) return;` —— PAUSED 状态下 keydown 直接返回，Esc/P 无法触发恢复。
- **影响范围**：输入响应（键盘用户暂停后需鼠标）。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因 `templerun/js/controls.js:29`（keydown 在 PAUSED 状态被 `gamePhase !== PLAYING` 守卫直接 return，Esc/P 无法恢复）。修复：
  - `templerun/js/controls.js:3-8`：新增 `setResumeHandler(fn)` 注入点（避免 controls.js↔game.js 循环导入）。
  - `templerun/js/controls.js:31-40`：keydown 守卫前增加 PAUSED 分支——`Escape`/`KeyP` 时 `preventDefault`、清空动作队列并调用 `resumeFromPause()`。
  - `templerun/js/game.js:5`：导入 `setResumeHandler`；`game.js:51-53`：`init()` 中 `setResumeHandler(resumeGame)`。
  - `templerun/js/game.js:230-237`：新增 `resumeGame()`（共享恢复路径：置 PLAYING、隐藏屏幕、显示 HUD、清空队列、重置 `lastTime`）；`game.js:283-285` 恢复按钮改调 `resumeGame()`。
- **验证方式**：探针 `templerun/probe-d18-resume.mjs`（Playwright + SwiftShader）：Esc 与 P 两键均 `afterPause=paused → afterResume=playing`，`ok:true`，0 pageerror。`node --check` 两文件 SYNTAX_OK。

### D-19 教育答对 `score += 100` 被下一帧覆盖（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：教育问答答对奖励 `state.score += 100` 在下一帧被 `updatePlayer` 重算的 score 覆盖，奖励无效（`state.coins += 2` 有效）。
- **根因分析**（源码核对）：
  - `templerun/js/education.js:173-174` `state.coins += 2; state.score += 100;`。
  - `templerun/js/player.js:133` `state.score = Math.floor(state.distance * 1.0 + state.coins * 50)` —— 每帧重算，覆盖 +100。
- **影响范围**：教育奖励（分数奖励无效）。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因 `templerun/js/player.js:133`（score 为派生值，每帧重算覆盖直接 +=）+ `templerun/js/education.js:174`（奖励写入派生值而非持久状态）。修复：
  - `templerun/js/config.js:159`：新增持久状态 `state.scoreBonus: 0`。
  - `templerun/js/player.js:134`：每帧重算公式改为 `score = floor(distance + coins*50 + scoreBonus)`。
  - `templerun/js/player.js:192`：`resetPlayer()` 重置 `state.scoreBonus = 0`。
  - `templerun/js/education.js:174`：答对奖励改为 `state.scoreBonus += 100`（持久状态，不再被覆盖）。
- **验证方式**：`node --check` 三文件 SYNTAX_OK；数值仿真：答对后 score=200（含 bonus 100），再跑 10 帧 score=201，bonus 持久（修复前同场景 score=100，bonus 被覆盖）。

### D-20 教育 `lastQuestionDistance` 重启不重置（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：教育出题距离计数器 `lastQuestionDistance` 是模块级变量，重启游戏不重置，导致第二局出题节奏异常。
- **根因分析**（源码核对）：
  - `templerun/js/education.js:38` `let lastQuestionDistance = 0`（模块级）；`education.js:222-223` 每 50 米出题。重启时 `resetPlayer`/`resetTrack` 不重置它。
- **影响范围**：教育出题节奏（跨局）。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因 `templerun/js/education.js:38`（模块级 `lastQuestionDistance` 重启不重置）。修复：
  - `templerun/js/education.js:246-259`：新增导出 `resetEducation()`，重置 `lastQuestionDistance=0` 及全部教育状态字段，并隐藏上一局残留 DOM。
  - `templerun/js/game.js:14`：导入 `resetEducation`；`game.js:246`：`startGame()` 中调用。
- **验证方式**：`node --check` 两文件 SYNTAX_OK；探针 `templerun/probe-d20-education-restart.mjs`（Playwright + SwiftShader）实测：重启前出题距离 `[50]`，重启后 `[50,50]`（节奏正确重置），`PageErrors: 0`。

### D-21 `trackPiecePool` 死代码（✅已修复）

- **严重度**：Minor
- **现象描述**：`trackPiecePool` 预分配 21+ 个 fallback 段（每个 3 网格）但从未被 acquire，浪费内存；其重置函数 `resetPiece` 因此也永不被调用。
- **根因分析**（源码核对，2026-12-06 复核当前行号）：
  - `templerun/js/track.js:13` 声明 `let trackPiecePool = null;`；`track.js:123-128`（修复前）在 `initTrack` 中创建 `trackPiecePool`（factory `createProceduralFallback`，reset `(piece) => resetPiece(piece)`，initialSize `VISIBLE_PIECES_AHEAD + VISIBLE_PIECES_BEHIND + 5`），但 `generateNextPiece` 从不 `trackPiecePool.acquire()`（直接用 `createTrackPieceInstance`/`createProceduralFallback`）；`track.js:537-542`（修复前）的 `resetPiece` 仅被该死池引用。
- **影响范围**：内存（21+ 个无用段）。
- **修复状态**：✅已修复（2026-12-06，T-35）。移除死池：删除 `track.js:13` 声明、`initTrack` 中池创建块、`resetPiece` 函数，并从 `track.js:6` 导入中移除不再使用的 `ObjectPool`（保留 `weightedRandom`，仍被 `track.js:235` 使用）。`createProceduralFallback` 仍被 `track.js:250,255` 使用，未动。
- **验证方式**：`node --check track.js/utils.js/game.js` 全部 SYNTAX_OK；Grep 确认 `track.js` 中 `ObjectPool|trackPiecePool|resetPiece` 零残留；探针 `templerun/probe-d21-pool-removal.mjs`（Playwright + SwiftShader）实测 10s：pieces 30→34（正常生成回收）、playerZ 3.2→63（正常前进）、`PageErrors: 0`。

### D-22 `CHASER.GRAB_DISTANCE` 死配置（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：`config.js:81` `GRAB_DISTANCE: 1.0` 从未被读取。
- **根因分析**：`templerun/js/config.js:81`（修复前）定义但无引用。
- **影响范围**：配置冗余。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因 `templerun/js/config.js:81`（修复前，`GRAB_DISTANCE: 1.0` 死配置）。修复：删除该行（纯死配置移除，无行为变更）。
- **验证方式**：`node --check config.js` SYNTAX_OK；Grep 全项目 `GRAB_DISTANCE` 零残留。

### D-23 `MAX_DIST_BETWEEN_OBSTACLES` 死配置（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：`config.js:13` `MAX_DIST_BETWEEN_OBSTACLES: 80` 从未被读取（`selectPieceType` 只用 MIN）。
- **根因分析**：`templerun/js/config.js:13`（修复前）定义但无引用。
- **影响范围**：配置冗余。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因 `templerun/js/config.js:13`（修复前，`MAX_DIST_BETWEEN_OBSTACLES: 80` 死配置）。修复：删除该行（纯死配置移除，无行为变更）。
- **验证方式**：`node --check config.js` SYNTAX_OK；Grep 全项目 `MAX_DIST_BETWEEN_OBSTACLES` 零残留。

### D-24 `playerY < -5` 死亡检查是死代码（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：`player.js:66-72` 的 `playerY < -5` 死亡检查永不触发（playerY 被钳制到 ≥0）。
- **根因分析**（源码核对）：
  - `templerun/js/player.js:66-72` 检查 `playerY < -5`；但跳跃物理（`player.js:85-97`）落地时 `playerY <= 0` 即钳制到 `GROUND_Y=0`，故 `playerY ≥ 0` 恒成立。
- **影响范围**：死代码。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因 `templerun/js/player.js:66-72`（修复前，死代码块）。修复：删除该死代码块（纯死代码移除，无行为变更）。
- **验证方式**：`node --check player.js` SYNTAX_OK；Grep 全项目 `playerY < -5` 零残留（仅注释引用）。

### D-25 `distanceSinceLastCoinRun` 死状态（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：`state.distanceSinceLastCoinRun` 被递增但从不被读取（旧 `spawnCoinsForPiece` 已改为 no-op）。
- **根因分析**（源码核对）：
  - `templerun/js/track.js:300`（修复前）递增；`config.js:187`（修复前）初始化；`track.js:515`（修复前）resetTrack 重置。但 `coins.js` 的 `maybeSpawnCoinRun` 用 `_lastCoinRunDist`，不读 `distanceSinceLastCoinRun`。
- **影响范围**：死状态。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因：`config.js:195`（修复前）初始化 + `track.js:129/348/556`（修复前）递增/重置 + `player.js:213`（修复前）重置，全部为死状态写入。修复：删除全部 5 处写入（纯死状态移除，无行为变更）。
- **验证方式**：`node --check config.js/track.js/player.js` 全部 SYNTAX_OK；Grep 全项目 `distanceSinceLastCoinRun` 零残留；探针 `templerun/probe-d21-pool-removal.mjs`（Playwright + SwiftShader）实测 10s：pieces 30→34、playerZ 3.3→61.1、`PageErrors: 0`。

### D-26 每帧 Vector3 分配（性能）（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：`getWorldPositionAt` 每帧返回新 `Vector3`（game.js 每帧调用 1 次 + chaser.js 每帧 1 次）；`camera.setTarget(new Vector3(...))` 每帧分配。任务要求覆盖的「性能」「相机跟随」维度。
- **根因分析**（源码核对）：
  - `templerun/js/track.js:577-662`（修复前）`getWorldPositionAt` 每次调用 `new B.Vector3`（4 处返回路径）；`game.js` 每帧调用 1 次 + `chaser.js` 每帧 1 次。
  - `templerun/js/engine.js:207`（修复前）`camera.setTarget(new B.Vector3(lookX, lookY, lookZ))` 每帧分配。
- **影响范围**：性能（GC 压力）。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因：`track.js:577-662`（修复前）`getWorldPositionAt` 每次调用 `new B.Vector3`（4 处返回路径）；`engine.js:207`（修复前）`camera.setTarget(new B.Vector3(...))` 每帧分配。修复：引入模块级 scratch Vector3（`track.js:_worldPosScratch`、`engine.js:_cameraTargetScratch`），所有返回路径改为 `.set()` 复用同一对象，消除每帧 GC 分配。
- **验证方式**：`node --check track.js/engine.js` SYNTAX_OK；Grep 确认 `getWorldPositionAt` 内无 `new B.Vector3` 直接返回（仅 scratch 初始化）。

### D-27 `_hardwareScalingLevel` 使用私有 API（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：`engine._hardwareScalingLevel` 是 Babylon 私有属性，方向已修复（A13），但仍是私有 API，升级可能失效。
- **根因分析**：`templerun/js/engine.js:36`（修复前）`engine._hardwareScalingLevel = Math.min(window.devicePixelRatio, 2)`，直接写私有字段。
- **影响范围**：兼容性（Babylon 升级风险）。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因：`templerun/js/engine.js:36`（修复前）使用私有属性 `_hardwareScalingLevel`。修复：改用公开 API `engine.setHardwareScalingLevel(Math.min(window.devicePixelRatio, 2))`（`engine.js:36`），语义不变（A13 方向保持），消除私有 API 依赖。
- **验证方式**：`node --check engine.js` SYNTAX_OK；探针 `templerun/probe-d30-instance-parenting.mjs` 加载游戏 `PageErrors: 0`（引擎初始化路径正常）。

### D-28 `playerZ` 与 `distance` 冗余重复（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：`state.playerZ`（`player.js:113` 递增）与 `state.distance`（`player.js:132` 计算）冗余，易混淆。
- **根因分析**（源码核对）：`player.js:113` `state.playerZ += speed * dt`；`player.js:132` `state.distance = ...`。两者语义重叠。
- **影响范围**：代码可维护性。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因：`state.playerZ` 与 `state.distance` 始终同步递增（同一 `currentSpeed * dt`）、同步重置为 0，语义完全重叠。修复：删除 `state.playerZ` 全部 5 处引用，统一改用 `state.distance`（沿程距离唯一真值）——`config.js:130`（删除字段声明）、`player.js:106`（删除递增）、`player.js:143`（getPlayerBounds 改用 `state.distance`）、`player.js:171`（删除重置）、`track.js:404`（playerBounds 改用 `state.distance`）、`game.js:142-143`（世界位置查询改用 `state.distance`）、`chaser.js:160-161`（追逐者世界位置查询改用 `state.distance`）。`node --check` 五文件全部通过；`grep state.playerZ` 仅剩注释。
- **验证方式**：代码审查 + `node --check` 语法校验 + grep 确认无残留引用。

### D-29 转向输入同时改变车道（✅已修复，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：转向输入（moveLeft/moveRight）既触发转向又改变车道（`updatePlayer` 处理为车道切换），与 Temple Run「转弯不改变车道」不符。任务要求覆盖的「输入响应」维度。
- **根因分析**（源码核对，修复前）：`game.js:100` `updatePlayer(dt, action)` 将 moveLeft/Right 处理为车道切换；`game.js:102-111` 又消费 `pendingTurn`。一次输入双重效果。
- **影响范围**：输入手感。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。修复方式：`game.js` 中将 `pendingTurn` 消费逻辑提前到 `updatePlayer` 之前；当 moveLeft/moveRight 被消费为转向时，向 `updatePlayer` 传入 `null`，使其不再改变车道（转向输入只转向，不变道）。
- **验证方式**：`node --check game.js` SYNTAX_OK；转向输入不再改变 `state.targetLane`。

### D-30 `powerups.js:202` `instance.parent` 与 `trackLoader.js:156` 注释矛盾（✅非缺陷/误报，2026-12-06，T-35 滚动优化）

- **严重度**：Minor
- **现象描述**：`trackLoader.js:156` 注释称「Babylon.js instances don't support parenting」，但 `powerups.js:202` 却 `instance.parent = pu`。两者矛盾。
- **根因分析**（源码核对）：`templerun/js/trackLoader.js:156/170` 注释 vs `templerun/js/powerups.js:202`、`templerun/js/coins.js:55` 代码。
- **影响范围**：无（代码事实与注释矛盾，但运行时行为正确）。
- **修复状态**：✅非缺陷/误报（2026-12-06，T-35 滚动优化）。判定依据（代码事实 + 运行时验证）：
  - **运行时探针** `templerun/probe-d30-instance-parenting.mjs`（Playwright + SwiftShader，游戏实际加载的 Babylon.js CDN 版本）：创建 `TransformNode` 父节点 + 子网格 + `createInstance` 实例，设 `inst.parent = parent`，移动父节点至 `(10,0,20)` 后，实例世界矩阵平移为 `(10,0,20)`，与父节点一致 → **Babylon.js InstancedMesh 实际支持 parenting，实例正确跟随父节点变换**。`PageErrors: 0`。
  - **代码事实**：`trackLoader.js:156/170` 的注释「Babylon.js instances don't support parenting」是**错误陈述**（与运行时行为不符）；`powerups.js:202`、`coins.js:55` 的 `instance.parent = ...` 用法**正确且有效**。
  - **结论**：D-30 为**误报**（注释错误，非代码缺陷）。`trackLoader.js` 不 parenting 实例是**保守但正确**的做法（直接设世界坐标，避免依赖 parenting 语义）；`powerups.js`/`coins.js` 的 parenting 用法同样正确。两者均无功能缺陷，仅注释表述不准确。
- **验证方式**：探针 `templerun/probe-d30-instance-parenting.mjs` 实测实例跟随父节点（`instWorld=(10,0,20)`）；`node --check` 无变更文件（本轮未改 `powerups.js`/`coins.js`/`trackLoader.js`）。

### D-31 [=A3] 金币音效每帧播放（已修复）

- **严重度**：Minor
- **现象描述**：只要 `coins > 0` 每帧播放金币音效。
- **根因分析**：`game.js`（修复前 `game.js:141-144`）条件 `state.coins > 0` 与「本帧是否收集到金币」无关。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。新增 `checkCoinCollectionSound()`（`game.js:191-194`）读取 `state.coinCollectedFlag`，仅在本帧实际收集时播放（`game.js:158-163`）。
- **验证方式**：Playwright 实测音效仅收集时播放。

### D-32 [=A9] 追逐者始终可见（已修复 → D-16）

- **严重度**：Minor
- **现象描述**：追逐者始终可见（`isClose || gamePhase==='playing'` 恒真）。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）：可见性基于距离 <25（`chaser.js:160-161`）。**但修复过度 → D-16（追逐者永不可见）。**
- **验证方式**：探针采样 `chaserDistance`。

### D-33 [=A11] HUD 每帧重建 innerHTML（已修复）

- **严重度**：Minor
- **现象描述**：HUD 每帧重建 innerHTML。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。`ui.js:58-105` 缓存 DOM 元素，仅在状态变化时重建。
- **验证方式**：性能剖析。

### D-34 [=A12] 每帧 3 次线性扫描 + 每帧 new Vector3（已修复）

- **严重度**：Minor
- **现象描述**：`getWorldPositionAt/HeadingAt` 无缓存，每帧线性扫描。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。`track.js:64-90` 位置/航向缓存（cacheDirty/rebuildCache），`getCurrentPiece` 单调扫描。**遗留：`getWorldPositionAt` 仍每帧 new Vector3 → D-26。**
- **验证方式**：性能剖析。

### D-35 [=A14] 相机常量硬编码（已修复）

- **严重度**：Minor
- **现象描述**：相机常量硬编码，未用 `config.CAMERA`。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。`engine.js:178-206` 使用 `CAMERA.FOLLOW_DISTANCE/HEIGHT_OFFSET/LERP_SPEED/LOOK_AHEAD`。
- **验证方式**：代码审查。

### D-36 [=A15] 整文件死代码（已修复）

- **严重度**：Minor
- **现象描述**：`obstacles.js`/`trackPath.js`/`trackMath.js` 整文件死代码（从未被 import）。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）：删除三文件。
- **验证方式**：文件不存在。

### D-37 [=A16] 动画泄漏（已修复）

- **严重度**：Minor
- **现象描述**：每次收集 new Animation 不释放；powerup animationGroups 每次 spawn 都 start 不 stop。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。模板动画只启动一次。
- **验证方式**：内存剖析。

### D-38 [=A17] 状态重置不全（已修复）

- **严重度**：Minor
- **现象描述**：`resetPlayer` 不重置 `chaserCatchingUp`；`chaserCatchUp` 的 setTimeout 跨局泄漏。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。`player.js:199-211` resetPlayer 重置所有新增状态字段。**遗留：`resetPlayer` 不重置 `distanceSinceLastTurn/Obstacle/Powerup`（`resetTrack` 重置）→ 见 D-06。**
- **验证方式**：重启后状态正常。

### D-39 [=A18] 死导入（已修复）

- **严重度**：Minor
- **现象描述**：`game.js` 导入未使用（getScene/getEngine/getTrackAngle/getPlayerBounds/playHit 等）。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）。`game.js:3-14` 移除未使用导入。
- **验证方式**：代码审查。

### D-40 [=A19] 无教育内容（已修复 → D-19, D-20）

- **严重度**：Minor
- **现象描述**：无任何教育内容（项目定位 edugame4children）。
- **修复状态**：✅已修复（2026-12-05，`aa5ff3c`）：新增 `education.js`（数学/汉字/颜色问答，每 50 米出题，答对 +2 金币 +100 分）。**遗留：score 奖励被覆盖 → D-19；lastQuestionDistance 不重置 → D-20。**
- **验证方式**：游戏内出题正常。

### D-41 教育问题遮罩在死亡后残留于游戏结束界面之上（✅已修复，2026-12-06，T-35 滚动优化）★本轮复查补全

- **严重度**：Minor
- **现象描述**：玩家在问题显示期间死亡时，教育问题遮罩（`#educationQuestion`，`z-index:1000`）不会被隐藏，残留并覆盖在游戏结束界面（`.screen`，`z-index:10`）之上。任务要求覆盖的「输入响应/UI」维度。
- **根因分析**（源码核对）：
  - `templerun/js/education.js:46-60` 问题遮罩 `z-index: 1000`（内联样式）；`templerun/css/style.css:92-100` `.screen`（含 `#gameOverScreen`）`z-index: 10`。
  - `education.js:219` `updateEducation` 在 `gamePhase !== 'playing'` 时提前返回，但**死亡时没有任何代码隐藏已显示的问题遮罩**（仅 `handleAnswer` 的 setTimeout 或 `toggleEducation` 会隐藏）。死亡后 `updateEducation` 停止 → 计时器不再触发 `handleAnswer(-1)` → 遮罩永久残留。
- **影响范围**：UI（游戏结束界面被问题遮罩覆盖）。
- **修复状态**：✅已修复（2026-12-06，T-35 滚动优化）。根因 `templerun/js/education.js:46-60`（问题遮罩 `z-index:1000` 内联样式）+ `templerun/js/game.js:216-219`（死亡分支无隐藏遮罩代码）。修复：
  - `templerun/js/education.js:262-273`：新增导出 `hideEducationOverlay()`，隐藏 `#educationQuestion`/`#educationOptions`/`#educationFeedback` 并清空 `currentQuestion`/`questionTimer`。
  - `templerun/js/game.js:14`：导入 `hideEducationOverlay`；`game.js:219`：`handleCollision` 死亡分支（`state.gamePhase = GAME_PHASE.GAMEOVER` 后）调用 `hideEducationOverlay()`。
- **验证方式**：探针 `templerun/probe-d41-education-overlay.mjs`（Playwright + SwiftShader）：出题遮罩可见（`qVisibleBefore=true`）→ 死亡后 `qVisibleAfter=false`、`optsVisibleAfter=false`，`PageErrors: 0`，`D-41 OK`。`node --check` 两文件 SYNTAX_OK。

---

## 六、待确认项汇总

| 编号 | 待确认内容 | 原因 |
|---|---|---|
| ~~D-30~~ | ~~Babylon InstancedMesh 是否支持 parenting~~ | ✅已判定（2026-12-06）：运行时探针证实**支持** parenting；`trackLoader.js:156` 注释为错误陈述，D-30 为误报（详见正文 D-30 条目） |
| ~~D-27~~ | ~~`_hardwareScalingLevel` 私有 API 方向~~ | ✅已修复（2026-12-06）：改用公开 `engine.setHardwareScalingLevel()`（详见正文 D-27 条目） |
| （hill 段海拔） | hill 段是否真正抬升玩家 Y | 玩家 Y 在地面恒为 0，依赖 GLB 几何，未运行时验证 |

---

*本文档基于真实代码逐行核对，行号以 2026-12-06 工作区为准。运行时证据来自 `/tmp/probe-saw3.cjs`、`/tmp/probe-misc.cjs`（Playwright + SwiftShader）。*

---

## 七、T-37 修复记录：道路不连续根因与修复（2026-12-06）

> 任务 T-37（最小闭环）：修复神庙逃亡道路不连续。本轮以 `probe-continuity-world.mjs` 实测定位并修复，**根因比 D-02 更根本（全局性符号错误）**。

### 根因（实测确认）

**主根因：`templerun/js/track.js` 路径化分支锚点推进的符号/角度错误**（修复前 `track.js:248-255`，git HEAD `aa5ff3c` 实测行号）。

- 实例旋转为 `inst.rotation.y = worldRotationY + pieceRotRad`（`track.js:244`），即段几何按 `θ_inst = worldRotationY + data.rot·π/180` 旋转。
- 但锚点推进用 `R(worldRotationY)·(-lastPt)`：对 `lastPt` **取负**、且**漏掉 `pieceRotRad`**。旋转是线性映射，`R(θ)·(-v) = -R(θ)·v`，故锚点被推向**相反方向**；curve/turn 段（`data.rot≠0`）角度还额外错误。
- **问题代码原文**（修复前，git HEAD `aa5ff3c` 的 `templerun/js/track.js:248-255`，`generateNextPiece` 路径化分支，逐字摘自 `git show HEAD:templerun/js/track.js`）：
  ```js
  // 248: const lastPt = data.pts[data.pts.length - 1];
  // 249: const cosR = Math.cos(state.worldRotationY);
  // 250: const sinR = Math.sin(state.worldRotationY);
  // 251: state.nextPiecePosition = new B.Vector3(
  // 252:     state.nextPiecePosition.x + cosR * (-lastPt[0]) + sinR * (-lastPt[1]),
  // 253:     0,
  // 254:     state.nextPiecePosition.z - sinR * (-lastPt[0]) + cosR * (-lastPt[1])
  // 255: );
  ```
  错误点：① `lastPt` 前带负号（252/254 行 `(-lastPt[0])`、`(-lastPt[1])`，锚点向相反方向推进 → 每接缝 2×len 间隙）；② 旋转角只用 `state.worldRotationY`（249/250 行），漏加 `pieceRotRad`（curve/turn 段角度错误）。
- 实测（`probe-continuity-world.mjs`，Playwright+SwiftShader，运行 6s）：修复前**每个接缝都有间隙**——直段 `gap=10.24`（=2×len），弯段 `gap=41.7`。即「道路不连续」是**全局性**的，并非仅 D-02 的 `jump_over_b_saw` 回折。
- 探针 `convTest` 验证 Babylon 行向量约定：`RotationY(π/2)·(0,0,-5.12) = (-5.12,0,0)`，即 `x'=x·cosθ+z·sinθ, z'=-x·sinθ+z·cosθ`。

**次根因（=D-02）：fallback 分支忽略航向**（修复前 `track.js:264-268`，git HEAD `aa5ff3c`；关键行 267：`state.nextPiecePosition.z -= pieceLength;`）。`jump_over_b_saw` 在 GLB 中可选但 `trackData.js` 缺其路径数据 → 落入 fallback；原代码固定沿世界 -Z 推进、忽略 `worldRotationY`，转向后锚点回折（实测 dZ=-30）。

### 修复（`templerun/js/track.js` `generateNextPiece`）

1. **路径化分支**（修复处 `templerun/js/track.js:254-262`）：锚点推进改为 `nextPiecePosition + R(θ_inst)·lastPt`，`θ_inst = worldRotationY + pieceRotRad`（与实例旋转一致），不再取负 `lastPt`。修复后代码原文：
   ```js
   // track.js:254-262（修复后）
   const lastPt = data.pts[data.pts.length - 1];
   const thetaInst = state.worldRotationY + pieceRotRad;
   const cosT = Math.cos(thetaInst);
   const sinT = Math.sin(thetaInst);
   state.nextPiecePosition = new B.Vector3(
       state.nextPiecePosition.x + (lastPt[0] * cosT + lastPt[1] * sinT),
       0,
       state.nextPiecePosition.z + (-lastPt[0] * sinT + lastPt[1] * cosT)
   );
   ```
2. **fallback 分支**（修复处 `templerun/js/track.js:287-296`）：改为沿当前航向推进，偏移 `(-pieceLength·sinθ, -pieceLength·cosθ)`（θ=`worldRotationY`），实例置于锚点（路径起点）后再推进，与路径化分支一致。修复后代码原文：
   ```js
   // track.js:289-296（修复后）
   const theta = state.worldRotationY;
   const cosT = Math.cos(theta);
   const sinT = Math.sin(theta);
   state.nextPiecePosition = new B.Vector3(
       state.nextPiecePosition.x - pieceLength * sinT,
       0,
       state.nextPiecePosition.z - pieceLength * cosT
   );
   ```

### 验证

- `node templerun/probe-continuity-world.mjs`（http-server:8765 + Playwright SwiftShader）：
  - 修复前：30 接缝，直段 gap=10.24、弯段 gap=41.7。
  - **修复后：30/30 接缝 gap=0.000，PageErrors=0**，phase=playing，pieces 稳定（31）。
- 相邻分段世界空间无缝：后一段锚点 == 前一段路径终点。

### 修改文件清单

- `templerun/js/track.js`（路径化分支锚点推进 + fallback 分支航向推进）
- `docs/temple-run-defects.md`（本节追加）

### D-42 道路/金币/道具网格在游玩时不可见（✅已修复，2026-12-07，T-41）★D-NEW 判定为真实缺陷

- **现象描述**：第三人称跟随视角下仅见角色与追逐者，道路、金币、道具网格均不渲染（棕色空背景）。T-40 线上冒烟测试发现（`docs/temple-run-regression.md` 第 4 节，建议编号 D-42）。
- **判定**：**真实缺陷**（非误报、非环境差异）。依据：代码层三处源/模板网格被 `setEnabled(false)`；运行时探针与真实游戏截图均证实「禁用源网格 → 实例不渲染，启用源网格 → 网格出现」。
- **根因**：Babylon.js 中 InstancedMesh 的渲染挂在源网格（source mesh）的绘制调用上；源网格被禁用时其实例不渲染。三处源/模板网格被禁用：
  - `templerun/js/trackLoader.js:106`（修复前）`mesh.setEnabled(false)` 禁用道路 GLB 源网格 → 道路实例不渲染。
  - `templerun/js/coins.js:25`（修复前）`coinTemplate.setEnabled(false)` 禁用金币模板 → 金币实例不渲染。
  - `templerun/js/powerups.js:38`（修复前）`templateMesh.setEnabled(false)` 禁用道具模板 → 道具实例不渲染。
  - 对照证据：`character.js`/`chaser.js` 加载 GLB 后**不**禁用源网格，故角色/追逐者正常渲染（仅道路/金币/道具不可见），与「源网格被禁用 → 实例消失」一致。
- **修复**：移除上述三处源/模板网格的 `setEnabled(false)`，保持源网格 enabled，使实例正常渲染（源网格位于 GLB 原点/与首块道路重叠，不构成可见伪影）。
- **验证**：
  - `node --check` 三文件 SYNTAX_OK。
  - 合成探针 `templerun/probe-d42-source-visibility.mjs`：源网格 `setEnabled(false)`/`isVisible=false`/`visibility=0`/移出视野 时实例均不渲染（中心像素=背景色），仅源网格 enabled+可见时实例渲染（中心像素=白）→ 证实根因。
  - 真实游戏探针 `templerun/probe-d42-verify-fix.mjs`（修复后代码，无运行时干预）：正常游玩距离 2/16/44/79 道路+金币均渲染（`docs/evidence-t41/20-fix-d0.png`~`23-fix-d3.png`），PageErrors=0。
- **是否需重新部署**：**是**。代码变更影响线上 `https://edugame.nuwaos.cn/templerun/`，需 scp 重新部署后线上生效。
---

## 八、T-43 道路不连续真实根因分析（2026-12-07，仅分析定位，未改代码）

### 8.1 原神庙逃亡压缩代码：路径与性质

- **路径**：`templerun/old/bundle.js`（9.5MB，119909 行，webpack 压缩/混淆产物）；另有 `templerun/old/2.bundle.js`（2.7KB 异步 chunk，不含道路逻辑）。
- **性质**：原版 Temple Run 2 网页游戏的**参考下载**（见 `templerun/old/README.md`，来源 https://creative-roof-2096.puter.site/ ），非当前运行代码。当前运行代码为 `templerun/js/*.js`（自研 ES modules）。
- **关键数据位置**（grep 确认）：
  - 每块道路的路径 JSON（SourcePath/EstimatedPathLength/SourceLastYRot/GeneratedPath）：`old/bundle.js:65278-65290`（48+15+21+14+17 块，含 straight_a/curve_a/turn_left_a/hill_a/gap_large_a 等）。
  - `TrackPiece` 类（getEstimatedLength/getSourceLastRotY/lastPointFromPath）：`old/bundle.js:53903-53970`。
  - `_attachPiece`（接缝拼接）：`old/bundle.js:65957-65967`。
  - `TrackHelper.createWorldSpline`/`calcPointAlongTrack`（玩家沿世界空间样条移动）：`old/bundle.js:64121-64165`。
  - `AssetInfo` 镜像缩放 `axisScaling=(-1,1,-1)`：`old/bundle.js:64204,64209,64212,66230,66268,66334`。

### 8.2 原版 vs 当前 track.js 关键差异（3 条，各带文件:行号）

| # | 差异 | 原版（old/bundle.js） | 当前（templerun/js/） |
|---|------|----------------------|----------------------|
| 1 | **几何镜像**：原版对每块道路 rootMesh 施加 `scaling=(-1,1,-1)`（X/Z 镜像），使 GLB 几何与路径数据坐标系一致 | `64204`（构造 axisScaling）、`64212`（`rootMesh.scaling = axisScaling.clone()`）、`66230/66268/66334`（池管理器同样镜像） | `trackLoader.js:323-374` `createTrackPieceInstance` **未施加任何 scaling**；`track.js:324-330` 仅设 position/rotation.y |
| 2 | **旋转枢轴与接缝重叠**：原版绕接缝枢轴 `f` 做 `rotateAround`，并施加 0.01 epsilon 重叠消除缝隙 | `65957-65967`：`f = rootMesh.position + R(WorldRotationY)·lastPt`；`f.subtractInPlace(m*0.01)`；`rotateAround(f, Axis.Y, d)` | `track.js:324-330`：实例绕**网格原点**旋转（`inst.rotation.y = worldRotationY + pieceRotRad`），隐含假设 GLB 网格原点==路径起点，无 epsilon 重叠 |
| 3 | **玩家-道路耦合**：原版玩家沿稠密世界空间样条（GeneratedPath 经 createWorldSpline 生成）移动，段耗尽即生长新块 | `64121-64130`（createWorldSpline）、`64131-64165`（calcPointAlongTrack 沿 trackPaths 推进） | `track.js:643` `getWorldPositionAt` 沿**稀疏** SourcePath pts 折线插值；`track.js:434/459` 回收/生成阈值用固定 `TRACK.PIECE_LENGTH=30`（config.js:7），而真实块长 5.12-32.7 不等 |

### 8.3 根因结论

**真实根因（主）= 差异 1：缺少 `axisScaling=(-1,1,-1)` 镜像。** 原版对每块道路几何施加 X/Z 镜像（`old/bundle.js:64204/64212`），说明 GLB 几何 authored 方向与路径数据（SourcePath）坐标系**相反**；当前 `trackLoader.js:323-374` 未镜像，实例几何相对路径锚点**反向延伸**——路径数据说块向 -Z 延伸 5.12，实际几何向 +Z 延伸，于是每个接缝处几何错位/间隙，玩家看到道路不连续。

**次根因 = 差异 2：旋转枢轴假设。** 原版绕接缝枢轴 `f` 旋转并加 0.01 epsilon 重叠（`old/bundle.js:65963-65965`）；当前绕网格原点旋转（`track.js:324-330`），若 GLB 网格原点不在路径起点，每块整体偏移。

**之前修复未生效的原因**：T-37/D-02/D-42 修复的是**锚点数学**（track.js:340-348 锚点推进现已正确，30/30 接缝 gap=0）与**实例可见性**（D-42），但**未触及差异 1 的镜像缺失**——锚点链在数学上连续，几何却因未镜像而反向，玩家仍看到不连续。即：**根因判断不完整（漏了镜像这一层），非未部署**（4816a13 已确认 md5 一致、线上冒烟 9/9）。

### 8.4 修复方向（下一轮经确认后执行）

1. 在 `trackLoader.js:createTrackPieceInstance` 对实例施加 `scaling=(-1,1,-1)`（或等价地修正路径数据符号），使几何与路径数据坐标系一致——对齐原版 `old/bundle.js:64204/64212`。
2. 将实例旋转改为绕接缝枢轴（对齐原版 `rotateAround(f, Axis.Y, d)`，`old/bundle.js:65963-65965`），并加 epsilon 重叠。
3. 验证：Playwright 探针测量相邻块几何接缝间隙（应=0），线上部署后冒烟回归。

## 九、T-44 道路不连续：镜像+接缝枢轴+epsilon 已实施，残余不连续已定位（2026-12-08，未部署）

### 9.1 本轮已实施修复

- **镜像**：`templerun/js/trackLoader.js:209`（源网格）与 `:347`（实例）`scaling.set(-1, 1, -1)`，对齐原版 `old/bundle.js:64204/64212/66230`（Babylon InstancedMesh 不继承源网格变换，镜像必须逐实例施加）。
- **接缝枢轴 + epsilon**：`templerun/js/track.js:99-120` 新增 `seamPivot()`（`SEAM_EPSILON=0.01`，对齐原版 `old/bundle.js:65963-65965` 的 `f.subtractInPlace(m*0.01)` 重叠），`track.js:312` 放置改用接缝枢轴；链重置 `track.js:173-176/599-622`。

### 9.2 验证（Playwright 实测，非 node --check）

- 探针 `templerun/probe-t44-road-continuity.mjs`（diag 运行）：跑过 7 个分段接缝 + 1 个 L 形转弯（turn_left_a d85），PageErrors=0；截图 `docs/evidence-diag/`。
- 同会话镜像 A/B（`templerun/probe-t44-geomoffset.mjs`）：mirror ON missRate 0.575/0.537 vs OFF 0.8626 → 镜像方向正确且必要。
- 结论：镜像+枢轴+epsilon 有效（missRate 由 0.86-0.99 降至 0.49-0.66），但**道路不连续未完全消除**（`docs/evidence-diag/diag-turn1-d85.png` 可见玩家经过空洞）。

### 9.3 残余根因（已定位，下一轮修复）

- GLB 几何 authored 原点逐类型不一致：实测 local bbox（`templerun/probe-t44-localbbox.mjs`）显示部分类型原点居中（straight_a/e/f/b：z-span 对称），部分类型 authored 向 +Z 反向（straight_d/organic_a/organic_b/turn_left_a/turn_right_a/bridge_gap_a/jump_or_slide_a：z-span 为 [−小, +大]）。
- 居中类型在下一块更短时接缝处产生 (L_i−L_{i+1})/2 间隙；反向 authored 类型镜像后几何向锚点后方延伸。两种 authored 约定并存 → 单一镜像无法同时对齐所有类型。
- 原版以逐件放置吸收该差异：pack 块加载时 (-1,-1,-1)（`old/bundle.js:66268`）、回收时改 (1,1,-1)（`old/bundle.js:66334`）、单块 (-1,1,-1)（`old/bundle.js:66230`）；当前实现仅复刻单块镜像。
- 修复方向（下一轮）：按类型 local bbox 补偿放置（使几何 z-span 对齐路径区间），或统一路径数据符号约定。

### 9.4 是否需重新部署：是（代码变更未部署；按本轮约束不 commit/push/部署）

### 9.5 本轮续修：路径数据再生 + 变换顺序假设证伪（2026-12-08，未部署）

- **路径数据再生**：`templerun/js/trackData.js` 的 pts 此前为手工近似，与原版 GeneratedPath 偏差巨大（curve_a z=-10：ours x=-2.25 vs 原版 0.57），是接缝错位的另一根因。本轮从 `old/bundle.js:65278` 原版路径数据 JSON 提取至 `templerun/orig-pathdata.json`，再生全部 25 类型的 pts/len/rot（pts=GeneratedPath x,z 四位小数；len=折线弧长；rot=SourceLastYRot），obstacles/gaps 保留。
- **效果**：同探针 missRate 0.5667 → 0.3911；straight_a 21/45 → 0/30、turn_left_a 25/27 → 1/1；PageErrors=0。
- **证伪假设（已回滚）**：「Babylon 实例 S 先于 qSrc、原版 qSrc 先于 S」的变换顺序假设经 A/B 证伪——共轭四元数（翻转 x,z 分量）后同类型 miss 率反升（straight_d 30%→93%、straight_organic_c 18.5%→72%），已回滚为原始 qSrc 顺序（`trackLoader.js:363`）。
- **残余**：missRate 逐 run 在 0.39-0.47 波动（赛道序列每 run 随机生成，跨 run 不可直接比较）；miss 集中于个别类型（curve_a/turn_*/straight_organic_a 等，个别 run 内该类型 100% miss），定位为逐类型横向中心标定 `lateralCenterByType` 仅在单一 Z（zMax-0.5）测量，弯曲类型中心线随 Z 变化、常量偏移无法抵消。
- **验证**：`probe-t44-road-continuity.mjs` 每 run 跑过 6-14 个分段接缝 + 1 个 L 形转弯，PageErrors=0；截图 `docs/evidence-t44/t44-seam*.png`、`t44-turn1-*.png`。

### 9.6 本轮续修二：逐类型朝向标定 + 放置偏移 + _worldPos 取消根因（2026-12-08，未部署）

- **逐类型朝向标定**：`templerun/js/trackLoader.js:68` `calibrateOrientation()` 在加载期对每类型从候选四元数集（id/rx±90/rz±90/ry±90 及其与 ry180 的积）中选出使 oriented bbox 长轴对齐 Z 的修正 Q，折入 `_srcQuat = Q * qSrc`（`trackLoader.js:363`），导出 `getOrientationFix`（`:417`）。实测 FIXES：straight_a/c/e/f/organic_b/gap_*/bridge_a=identity、curve_a/turn_*/straight_d/organic_a/organic_c=Rx90、ledge_*/ledge_left/right_a=Rz90、jump_over_b/junction_b/stumble=Ry90 → 消除「部分类型道路竖立成板」的残余不连续来源之一。
- **逐类型放置偏移**：`getPlacementOffset` {y:-floorTop, x:-lat, z:-zMax} 在 `track.js:320-330` 以 world = pivot + R_y(theta)·offset 施加，抵消 authored 原点逐类型不一致（floor 高度/横向中心/+Z 反向 span）。
- **_worldPos 取消根因（本轮关键修复）**：`templerun/js/track.js:410` 此前 `piece._worldPos = inst.position`（含放置偏移），而 `getWorldPositionAt` 以 `_worldPos` 为路径原点 → 放置偏移在路径映射中被自身抵消（几何 authored local z-span [4.06,9.16] 永不对齐路径 pts z-span [-5.12,0]，straight_f/turn_right_a 100% miss）。改为 `piece._worldPos = (pivot.x, 0, pivot.z)`（本块起始接缝，与原版 root.position 同源 `old/bundle.js:65960-65965`）后偏移不再抵消。
- **效果**：`probe-t44-road-continuity.mjs t44x`：missRate 0.4357→0.363；straight_organic_b 212/422(50%)→1/112(0.9%)；PageErrors=0；跑过 4 接缝 + 1 L 形转弯（turn_left_a d60）。截图 `docs/evidence-t44x/`。
- **残余**：missRate 仍 0.363（straight_organic_a 26/26、straight_organic_c 62/87、turn_left_a 34/51 仍 100%/71%/67%）；top 视图仍见分段间隙。根因：弯曲/organic 类型的 authored 几何 local 帧与路径 pts 帧差异非常量（横向中心随 Z 变化），单一常量偏移（lat 仅在 zMax-0.5 单截面测量）无法逐截面对齐；需逐截面路径再生或几何重定向，超出本轮范围。
- **是否需重新部署**：是（本轮按约束不 commit/push/部署）。

### 9.7 T-44b：朝向修正 Q 是原版没有的额外变换 → 改 identity，消除 organic/turn 类型 180° 翻转
- **根因**：原版 `_attachPiece`（`old/bundle.js:65957-65967`）只设 `rootMesh.position`（接缝枢轴+epsilon，`:65963-65965`）与 `rotateAround(f, Y, d)`（`:65965`），**保留 authored 节点旋转 qSrc 原样，无任何额外朝向修正**。本移植的 `calibrateOrientation` bbox 标定 Q 是原版没有的额外变换；对 organic/turn/curve 类型它选中了 180° 翻转（实例 rq w=0，`probe-t44-align.mjs` 实测），把可行走地板翻成朝下，向下连续性射线全部落空。
- **修复**：`templerun/js/trackLoader.js:68-73` `calibrateOrientation()` 直接返回 identity（与原版旋转处理一致），`_srcQuat=Q*qSrc`（`:363`）退化为 qSrc。
- **效果**：`probe-t44-road-continuity.mjs t44y`：missRate 0.363→**0.1584**；straight_organic_a 26/26(100%)→**0/162(0%)**、straight_organic_b 0/129(0%)、straight_b/c/d/e 全 0%；PageErrors=0；11 接缝 + 1 L 形转弯截图 `docs/evidence-t44y/`。
- **残余**：bridge_a/bridge_gap_a（桥类型设计性缺口）、turn_left_a（L 形）仍有 miss；top 视图仍见部分分段。
- **是否需重新部署**：是（本轮按约束不 commit/push/部署）。

### 9.8 T-48：道路连续性终验 — missRate 0.1584→0.0063，零真实空洞
- **验证**：`probe-t44-road-continuity.mjs t48`：missRate 0.1584→**0.0063**（6/960）；missesNoFootprint={}（**零真实空洞**）；6 个 miss 全部 inFootprint=true（几何边缘射线落空，非道路缺失）；missesByType {straight_organic_b:2, straight_b:1, curve_c:3}；turn_left_a 0/30；PageErrors=0；9 接缝 + 1 L 形转弯截图 `docs/evidence-t48/`。
- **是否需重新部署**：是（本轮按约束不 commit/push/部署）。
