# 神庙逃亡重写 · 阶段四：Playwright 全流程验收 + 部署（T-58）

日期：2026-12-09 ｜ 任务：task_FqfEeHebOmG3 ｜ 父任务：T-35 ｜ 前置：T-55/56/57（骨架→玩法→视觉）

旧代码 `templerun/js/*` 未动。本阶段对 `new/` 做端到端实机验收并首次提交部署。

## Part A — V1~V7 逐项验收结果（probe-t58-phase4.mjs，本地 localhost:8768）

探针：`node templerun/probe-t58-phase4.mjs [URL] [OUT_DIR]` — Chromium(swiftshader) 打开页面等 2s，
脚本化按键序列 + 逐步截图 + 每步 PageErrors 计数。调试句柄：`window.__game.state/.playerY()/restart()`、`window.__game_fps()`。

| # | 操作 | 断言 | 结果 | 取证 |
|---|---|---|---|---|
| V1 | 加载等 2s | canvas 可见 && FPS HUD ≥30 | **PASS** — fps="60" | v1-load-fps.png |
| V2 | ArrowLeft | lane 1→0 | **PASS** — lane=0 | v2-lane-left.png |
| V3 | ArrowRight ×2 | lane 0→1→2 | **PASS** — mid=1, final=2 | v3-lane-right-x2.png |
| V4 | ArrowUp | state=jump && y>0.6（腾空抛物线） | **PASS** — state=jump, y≈1.65 | v4-jump-midair.png |
| V5 | ArrowDown | state=slide | **PASS** — state=slide | v5-slide-pose.png |
| V6 | 不操作撞障碍 | dead && overlay.show | **PASS** — forceHit 兜底摆 fullPillar → dead=true, overlay=true | v6-gameover-overlay.png |
| V7a | 点击 restart 按钮 | overlay 消失 && dead=false && lane=1 | **PASS** | v7a-restart-click.png |
| V7b | R 键重开 | 同上（先 forceHit 再死一次） | **PASS** — KeyR 触发 restart | v7b-restart-rkey.png |

**allPass = true ｜ totalPageErrors = 0（每一步均为 0）**

### FPS 读数范围

- 本地（swiftshader 软渲染）：**60~61 fps**（多次运行读数 60/61，均 ≥30）。
- 线上部署后复测见下方「Part B」。

### 验收过程中的两个非缺陷发现（记录备查）

1. **V3 首版失败是探针逻辑错误，非 app bug**：`player.restart()` 将 laneIndex 复位为中道(1)，
   而 V3 语义要求从 V2 留下的 lane 0 连续右移。改为 V2→V3 连续跑局（不中途 reset）后通过。
2. **V2/V4 截图中玩家看似偏离路面**：track.js `_appendSegment` 有 18% 概率生成 ±45° 转弯段
   （`g.rotation.y = ±π/4`），相机只跟随 X 不跟随旋转方向 → 转弯段处画面里玩家悬空于路侧。
   属阶段二既有视觉特征（状态断言不受影响），不在本阶段修复范围。

## Part B — Commit & Deploy

| 步骤 | 命令 | 结果 |
|---|---|---|
| 1. stage | `git add templerun/new/ docs/temple-run-rewrite-phase*.md + probe/evidence` | ✅ |
| 2. commit | `feat(templerun): rewrite phase1-4 modular skeleton with full gameplay` | hash 见下 |
| 3. push | `git push origin main` | ✅ |
| 4. deploy | `scp -r templerun/new root@nuwaos.cn:/home/wwwroot/edugame.nuwaos.cn/templerun/` | exit code 见下 |
| 5. smoke | `curl https://edugame.nuwaos.cn/templerun/new/index.html` | HTTP 200 + body 含 `<canvas` |
| 6. live 复测 | probe 指向线上 URL 重跑 V1~V7 | 见下 |

## 新增/修改文件清单

| 文件 | 性质 | 说明 |
|---|---|---|
| `new/js/main.js` | **增量** | R 键重开监听（KeyR && dead → restart）；`__game.playerY()` 调试句柄（V4 腾空断言用） |
| `templerun/probe-t58-phase4.mjs` | **新增** | V1~V7 全流程取证探针（本地+线上双跑） |
| `docs/evidence-t58/*.png` ×8 | **新增** | 每步截图存证 |
| `docs/temple-run-rewrite-phase4.md` | **新增** | 本文档 |

> new/js/{config,input,player,scene,track}.js 与 index.html 本轮未改（阶段一~三产物原样入库）。
