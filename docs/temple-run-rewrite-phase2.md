# 神庙逃亡重写 · 阶段二：核心玩法可玩性（T-56）

日期：2026-12-09 ｜ 任务：task_4WyPKym7Ozvg ｜ 父任务：T-35 ｜ 前置：T-55（阶段一骨架）

在 T-55 的 `new/js/` 四模块骨架上添加交互逻辑，使游戏真正可玩。旧代码 `templerun/js/*` 未动，只新增 `config.js` + 改写 `new/` 内文件。

## 交付物对照（7 项全完成）

| # | 交付物 | 落点 | 状态 |
|---|---|---|---|
| 1 | input→player 事件串联（三车道 lerp ~200ms / jump / slide ~800ms / main 每帧消费队列） | `main.js:72-74` drainEvents 路由；`player.js:_goLane`(60)+smoothstep 定时插值（`LANE_LERP_TIME=0.2`）、`jump()`、`slide()`（`SLIDE_TIME=0.8`） | ✅ |
| 2 | track 生成三类障碍 + 对象池复用 | `track.js:_buildObstaclePool`(76)/`_populateSegment`(155)（lowBar→jump / highLed→slide / fullPillar→变道）；预创建入池，回收再分配不 create/dispose | ✅ |
| 3 | player AABB 碰撞检测（hit→overlay+restart；miss→score++） | `player.js:refreshBox`(48)+`this.box`(43)；`main.js:testObstacleCollision`(119)/`onHit`(164)/`scorePassedObstacles`(132) | ✅ hit test pass |
| 4 | 金币收集（碰触即消失 score++，磁铁留 TODO） | `track.js:_buildCoinPool`；`main.js:testCoinPickup`。**TODO：磁铁道具未做** | ✅ |
| 5 | 难度曲线占位 speed = baseSpeed + distance*accelRate | `config.js:speedAt()`（`BASE_SPEED=6.0`、`ACCEL_RATE=0.04`、`MAX_SPEED=22`），`main.js:update` 调用 | ✅ |
| 6 | Playwright 取证（左→右→上→下各一次 + 截图 + wc -l + PageErrors=0 + https 直链） | `probe-t56-phase2.mjs`；见下方「运行取证」 | ✅ 10/10 |
| 7 | docs/temple-run-rewrite-phase2.md | 本文件 | ✅ |

## 新增/修改文件清单（wc -l 实测，2026-12-09）

| 文件 | 行数 | 性质 |
|---|---|---|
| `new/js/config.js` | 48 | **新增** — 集中可调参数表 + `speedAt()` 难度曲线 |
| `new/js/player.js` | 144 | 改写 — 加 AABB box、定时车道插值、gameOver/restart |
| `new/js/main.js` | 189 | 改写 — 串联碰撞/计分/难度/restart overlay + `__game.forceHit` 调试句柄 |
| `new/js/track.js` | 240 | 改写 — 障碍/金币对象池 + 段内散布 |
| `new/index.html` | 57 | 改写 — HUD（SCORE/DIST）+ game over overlay + restart 按钮 |
| `templerun/probe-t56-phase2.mjs` | 126 | **新增** — 阶段二取证探针 |
| **合计** | **804** | （不含本文档） |

> scene.js(75) / input.js(79) 本轮未改。

## 模块依赖方向（不变）

`main.js` 仍是唯一认识全部模块的地方；四模块零相互引用，统一从 `config.js` 读常量。

## 碰撞判定是否生效

**PASS。** 玩家每帧把 mesh 变换刷入 `player.box`（THREE.Box3），`testObstacleCollision()` 对每个在场障碍 `setFromObject` 取世界盒做 `intersectsBox`。命中 → `onHit()` → `player.gameOver()` 冻结世界 + 显示 overlay。探针用 `__game.forceHit()` 在玩家正前方摆 fullPillar 确定性触发：本地与线上两次运行均 `sawGameOver=true / overlayVisible=true`。restart 点击后 `dead=false` 世界解冻继续。

hit/miss 语义：**hit** = AABB 相交 → game over；**miss** = 障碍成功躲过（滑到玩家身后 wp.z > pz+1）→ score++。两者均由 `scorePassedObstacles()` 标记防重复加分。

## 运行取证

- **部署**：`scp -r templerun/new root@nuwaos.cn:/home/wwwroot/edugame.nuwaos.cn/templerun/`；线上 `https://edugame.nuwaos.cn/templerun/new/index.html`（HTTP 200）。
- **探针**：`templerun/probe-t56-phase2.mjs`（chromium + swiftshader）。输入断言顺序刻意排在死亡前，避免自然碰撞穿插造成时序错位。
- **结果**：**10/10 input+logic checks passed**，**PageErrors=0、ConsoleErrors=0**（本地 + 线上各跑一次）。
  - swipeLeft lane→0 ✅ / swipeRight lane→1 ✅ / swipeRight lane→2 ✅
  - swipeUp state=jump(midair) ✅ / land back to run ✅
  - swipeDown state=slide ✅ / slide recovers to run ✅
  - score grows (coins/miss) ✅（线上实测 3→5）
  - hit → game over overlay ✅ / restart unfreezes world (dead=false) ✅
- **对象池复用验证**：baselineStats `{segs:8, segPooled:1}` 全程稳定——段不增不减只回收复用；金币池 `POOL_COINS=48` 留余量防耗尽。

### 截图 https 直链（coze-coding-project.tos.coze.site，curl 实测 content-type=image/png · HTTP 200）

| # | 状态 | 直链 |
|---|---|---|
| p2-01-baseline | 基线：赛道+fullPillar障碍+金币串+橙色玩家方块 | [p2-01-baseline.png](https://coze-coding-project.tos.coze.site/cli_attachment/2026-12-10/3273694294318224_459f028f25cf6647d86c856a8caf77c1_p2-01-baseline.png?sign=1796956138-4c7fe9f819-0-fcb279a7d1fe942baafe918f59ce58c817a5ee81cf65ec3dc8407ae333e53d55) |
| p2-02-after-lane-move | 变道后 | [p2-02-after-lane-move.png](https://coze-coding-project.tos.coze.site/cli_attachment/2026-12-10/3273694294318224_46446be9dcc53d7ea88fa9e58f8c9f50_p2-02-after-lane-move.png?sign=1796956175-519440bbd8-0-dd9c9b17a79ca59ee6102ffc9e904652635d0ff7e51eac6ba4b2eff4a1a55b50) |
| p2-03-jump-midair | 跳跃腾空 | [p2-03-jump-midair.png](https://coze-coding-project.tos.coze.site/cli_attachment/2026-12-10/3273694294318224_63b1cb2e361b2dc0ee2bce426c8ca20f_p2-03-jump-midair.png?sign=1796956141-1677c1b775-0-d6b60955724c44164971bccbff66ca010404de51fbc477216d882cea7e11fb46) |
| p2-04-slide | 滑铲压扁 | [p2-04-slide.png](https://coze-coding-project.tos.coze.site/cli_attachment/2026-12-10/3273694294318224_4f09b72ffe7c2c07f2cf68c717701e03_p2-04-slide.png?sign=1796956177-006eeee229-0-1abd25ee1600bb428624d8d1a12136bbcb42cda2180a6b2a917d3960d2c7db2b) |
| p2-05-gameover-overlay | GAME OVER · 得分 5 · 再来一局按钮 | [p2-05-gameover-overlay.png](https://coze-coding-project.tos.coze.site/cli_attachment/2026-12-10/3273694294318224_00ed54abe01b02694b6fea5a934016d1_p2-05-gameover-overlay.png?sign=1796956143-7e190eb413-0-886b8bddd0ebed0c3d86fed6ca7bfd0538a4f13587395b46b37e6cc7952b4602) |
| p2-06-after-restart | restart 后世界解冻 | [p2-06-after-restart.png](https://coze-coding-project.tos.coze.site/cli_attachment/2026-12-10/3273694294318224_6ceb4922cc78cebb49eb1199f6584ea1_p2-06-after-restart.png?sign=1796956180-388ce1878e-0-0dcaa0f0e95c99cbf78381a119ed7be017ba7bedbe43bced998b967caa312ea1) |
| p2-07-scoring | 计分增长中 | [p2-07-scoring.png](https://coze-coding-project.tos.coze.site/cli_attachment/2026-12-10/3273694294318224_8272817be27328a9367e9b943c205934_p2-07-scoring.png?sign=1796956146-d1b5f0f0b8-0-45aa54529becf76c10a6744e17d5b12b0a51f579148af97684a4946972399060) |

本地副本：`docs/evidence-t56/p2-0*.png`（7 张）。

## config.js 可调参数表（节选）

```
LANE_X=[-1.4,0,1.4]   LANE_LERP_TIME=0.2s   JUMP_VY=7.2   GRAVITY=-19.6   SLIDE_TIME=0.8s
BASE_SPEED=6.0        ACCEL_RATE=0.04       MAX_SPEED=22          ← speedAt(distance)=min(MAX, BASE+dist*RATE)
POOL_SEGMENTS=9       POOL_OBSTACLES=12     POOL_COINS=48         ← 对象池容量
OBSTACLE_CHANCE=0.55  COIN_RUN_MIN/MAX=2/5  COIN_SPACING=1.6m
SEG_LENGTH=12         SEG_WIDTH=4.6
```

## 阶段二边界（本阶段不做）

磁铁道具（已留 TODO）、护盾/加速道具、GLB 角色模型、音效、教育答题——均顺延到后续阶段。障碍仅 3 类基础几何，无转弯窗口超时机制。
