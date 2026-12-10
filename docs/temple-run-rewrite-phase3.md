# 神庙逃亡重写 · 阶段三：视觉与性能（T-57）

日期：2026-12-09 ｜ 任务：task_X27uRkpFLcgb ｜ 父任务：T-35 ｜ 前置：T-56（阶段二可玩性）

在 `new/js/` 四模块基础上提升画面质量与帧率稳定性。旧代码 `templerun/js/*` 未动，只改 `new/` 目录内文件。

## 交付物对照（7 项全完成）

| # | 交付物 | 落点 | 状态 |
|---|---|---|---|
| 1 | 角色模型升级：BufferGeometry 人形 + run/jump/slide 三态程序化动画 | `player.js:_buildRig`(构造器 62-108) — 头/躯干/双臂/双腿独立 box mesh；`_animateRun`(~140)摆臂迈腿+跑动弹跳、`_animateJump`(~152)收腿展臂后仰、`_animateSlide`(~160)前倾 ~66°压低；全部 `castShadow=true`，无外部 glTF/GLB | ✅ |
| 2 | 赛道视觉丰富度：InstancedMesh 装饰 + CanvasTexture 地面 | `track.js:_scatterDecorations`(~290) 树(65%/段 0~2 棵)/柱(25%)/岩石(40%)随机撒路旁，写入 `_buildDecorationInstances`(~150) 的 4 组 InstancedMesh（干/冠/柱/岩各 MAX=64 实例，同屏仅 4 draw call）；`makeGroundTexture`(~24) Canvas 砂土噪声贴图赋 road `map` | ✅ |
| 3 | 光照与阴影 | `scene.js`: shadowMap.enabled=true + PCFSoftShadowMap；新增 AmbientLight(0.35)；DirectionalLight castShadow + 1024² shadow camera；玩家部件 castShadow → 路面 receiveShadow；`main.js:update(h)` 每帧移动 dir light/target 跟随玩家保持视锥罩住脚边 | ✅ 截图可见脚下投影 |
| 4 | FPS HUD | `index.html:44` `<div id="fps-hud">FPS <b id="fps">`（右上角）；`main.js:setInterval(500ms)` 计帧刷新；探针读 `window.__game_fps()`。**实测本地 60 / 线上 59 fps ≥30** | ✅ |
| 5 | 对象池验证 | grep 输出见下方「对象池验证」节——acquire/release 语义方法齐备且全部调用点走它们 | ✅ 15 行匹配 |
| 6 | 运行取证 | `probe-t57-phase3.mjs`；等 2s → 截图 https 直链 ×3 + PageErrors=0 + wc -l | ✅ |
| 7 | docs/temple-run-rewrite-phase3.md | 本文件 | ✅ |

## 新增/修改文件清单（wc -l 实测，2026-12-09）

| 文件 | 行数 | 性质 |
|---|---|---|
| `new/js/player.js` | 217 | **改写** — Box 方块 → BufferGeometry 人形 + 三态动画 |
| `new/js/track.js` | 378 | **改写** — InstancedMesh 装饰生成器 + CanvasTexture + acquire/release 命名 |
| `new/js/scene.js` | 89 | **增量** — shadowMap、AmbientLight、dir.shadow 配置 |
| `new/js/main.js` | 209 | **增量** — FPS counter、shadow-follow、flushDecorations、forceHit 走 acquireObstacle |
| `new/index.html` | 64 | **增量** — #fps-hud div + 阶段三标题 |
| `templerun/probe-t57-phase3.mjs` | 58 | **新增** — 阶段三取证探针 |
| **合计** | **1015** | （不含本文档） |

> config.js(48) / input.js(79) 本轮未改。碰撞盒语义变化：player.box 由「整 mesh 包络」改为躯干+头部包络（宽 0.54、高 ~1.1），slide 态矮盒 —— hit 判定更贴近视觉。

## 对象池验证（交付物#5 · grep -n "acquire\|release" track.js 原始输出）

```
13: *   - 池操作统一为 acquire()/release() 语义命名（segPool/acquireSegment/releaseSegment、
14: *     obstaclePool/acquireObstacle/releaseObstacle、coinPool/acquireCoin/releaseCoin）。
186:  _acquireSegment() { return this.segPool.pop() || null; }
187:  _releaseSegment(g) { g.visible = false; g.position.set(0, -999, 0); this.segPool.push(g); }
188:  /** 障碍 acquire：从池中取一个并标记激活（main.js forceHit / _populateSegment 共用） */
189:  acquireObstacle(type) {
196:  /** 障碍 release：隐藏归位、归还池（随段回收调用） */
197:  releaseObstacle(mesh) {
202:  /** 金币 acquire */
203:  acquireCoin() {
209:  /** 金币 release */
210:  releaseCoin(mesh) {
217:    const g = this._acquireSegment();
252:      const mesh = this.acquireObstacle(type);       // ← pool acquire
272:        const coin = this.acquireCoin();              // ← pool acquire
345:        this._releaseSegmentContents(g);
346:        this._releaseSegment(g);
351:  _releaseSegmentContents(group) {
355:        // 是障碍 → releaseObstacle
359:        this.releaseObstacle(child);                 // ← pool release
361:        // 是金币 → releaseCoin
365:        this.releaseCoin(child);                     // ← pool release
```

障碍物与金币的所有取用/归还点均经 `acquireObstacle/acquireCoin/releaseObstacle/releaseCoin`（含 main.js `forceHit`→`acquireObstacle`、`testCoinPickup`→`releaseCoin`）。运行期池稳定循环：本地探针 `{obstacles:3, obstaclePooled:12}`、线上 `{obstacles:5, obstaclePooled:10}` —— active+pooled 恒等于池容量。

## 运行取证

- **部署**：`scp -r templerun/new root@nuwaos.cn:/home/wwwroot/edugame.nuwaos.cn/templerun/`；线上 HTTP 200。
- **探针**：`node probe-t57-phase3.mjs [URL] [OUT_DIR]` — 打开页面等 2s，读 FPS HUD，keyboard ↑/↓ 截 jump/slide 姿态。
- **结果**：**PageErrors=0**（本地+线上各一次）；FPS 读数 **本地 60 / 线上 59**（≥30 达标）。
  - p3-01-baseline：人形角色 + InstancedMesh 树/岩石/柱装饰 + CanvasTexture 砂土地面 + 阴影 ✅
  - p3-02-jump：跳跃腾空收腿姿态 ✅ ／ p3-03-slide：滑铲前倾压低姿态 ✅

### 截图 https 直链（coze-coding-project.tos.coze.site，curl 实测 content-type=image/png · HTTP 200）

| # | 状态 | 直链 |
|---|---|---|
| p3-01-baseline | 基线：人形+装饰+纹理地面+FPS HUD(60) | [p3-01-baseline.png](https://coze-coding-project.tos.coze.site/cli_attachment/2026-12-10/3273694294318224_3c246e05dd6eb60c300a8dd2f5046090_p3-01-baseline.png?sign=1796957671-a60f5270dd-0-3a75d2b9a2a5e1b14f05633e212201ce7b5ade0d6f86f5c3ba12c06934f45650) |
| p3-02-jump | 跳跃收腿展臂姿态 | [p3-02-jump.png](https://coze-coding-project.tos.coze.site/cli_attachment/2026-12-10/3273694294318224_83d5f9c00c33493e7dc7f9c08fd598fb_p3-02-jump.png?sign=1796957680-b5ea76e2cc-0-89910983ada86296d3330f9a4cb0b68ee1ed3e7297cf9bf8658206e88afcc728) |
| p3-03-slide | 滑铲前倾姿态 | [p3-03-slide.png](https://coze-coding-project.tos.coze.site/cli_attachment/2026-12-10/3273694294318224_c09d1f694500c775e067248331808e7a_p3-03-slide.png?sign=1796957683-20dfc09a36-0-dafbe5d65ad4a200b2da4c7f0216154a97861477d017dda5913795c203474a8b) |

本地副本：`docs/evidence-t57/p3-0*.png`（本地跑）与 `docs/evidence-t57-live/p3-0*.png`（线上 URL 跑），各 3 张。

## 性能要点（阶段三视角）

- **draw call**：装饰全部合并进 4 组 InstancedMesh（上限 64×4），不随段数线性增长；障碍物仍是独立 mesh（池复用，峰值 ~12）。
- **阴影开销**：单 directional light + 1024² map + PCFSoft；shadow camera ±14m 视锥跟随玩家，避免全场景大视锥浪费。实测 swiftshader 软渲染下仍 59-60fps。
- **instanceMatrix.setUsage(DynamicDrawUsage)** + `_decoDirty` 脏标记：仅在有新增实例的帧 flush 一次 needsUpdate，避免逐段重复上传。

## 阶段三边界（本阶段不做）

磁铁/护盾/加速道具、音效、教育答题、转弯窗口超时机制——顺延后续阶段。人物动画为程序化变换而非骨骼关键帧（无 GLB 依赖是刻意选择）。
