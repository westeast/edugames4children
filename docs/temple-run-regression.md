# 神庙逃亡回归测试报告（T-40 阶段 1）

- **日期**：2026-12-07
- **范围**：T-40 阶段 1（准备 + 回归测试）。**未执行 commit/push/部署**（等待放行）。
- **测试环境**：Windows 11，Playwright 1.61.1（chromium，`--use-gl=swiftshader --enable-unsafe-swiftshader`），本地静态服务器 `http://localhost:8765/`（`npx http-server -p 8765 --cors -c-1`）。
- **测试脚本**：`templerun/regression-t40.mjs`（全流程）、`templerun/regression-t40-topdown.mjs`（顶视/侧视连续性截图）。

## 1. 未提交改动盘点

### 已修改（11 个文件，+293/−96）

| 文件 | 变更行数 |
|---|---|
| `templerun/js/track.js` | 171 |
| `templerun/js/game.js` | 44 |
| `templerun/js/chaser.js` | 32 |
| `templerun/js/education.js` | 31 |
| `templerun/js/player.js` | 24 |
| `templerun/js/coins.js` | 22 |
| `templerun/js/powerups.js` | 20 |
| `templerun/js/controls.js` | 16 |
| `templerun/js/engine.js` | 14 |
| `templerun/js/config.js` | 13 |
| `templerun/js/trackData.js` | 2 |

### 未跟踪（新增）

- 文档：`docs/temple-run-changelog.md`、`docs/temple-run-defects.md`、`docs/temple-run-track-continuous*.png`、`docs/evidence-t37/`、`docs/evidence-t40/`（本轮新增）
- 探针/脚本：`templerun/probe-*.mjs`（20 个）、`templerun/capture-evidence.mjs`、`templerun/regression-t40.mjs`、`templerun/regression-t40-topdown.mjs`（本轮新增）、`templerun/base_pieces_full.json`、`templerun/coordsys-*`

## 2. 远程仓库与部署方式

- **远程**：`origin → git@github.com:westeast/edugames4children.git`（fetch/push 同址），当前分支 `main`。
- **部署方式**：仓库内**无部署脚本/CI 配置**。依据根目录 `CLAUDE.md` 的既有约定：
  `scp -r templerun root@nuwaos.cn:/home/wwwroot/edugame.nuwaos.cn/`，线上地址 `https://edugame.nuwaos.cn/templerun/`。
- **阻塞点**：无技术阻塞；部署需 SSH 凭据（root@nuwaos.cn），按约定在阶段 2 放行后执行。

## 3. 回归测试结果

### 3.1 语法检查

`node --check` 全部 16 个 `templerun/js/*.js`：**16/16 OK**（含未修改的 audio/character/trackLoader/ui/utils）。

### 3.2 全流程回归（`regression-t40.mjs`，两次运行均 9/9 通过）

| # | 测试项 | 结果 | 实测 |
|---|---|---|---|
| 1 | 加载 → 菜单 | ✅ | `#menuScreen` 可见 |
| 2 | 开局（phase=playing） | ✅ | 点击 `#playButton` 后进入 playing |
| 3 | 主动游玩（变道/跳跃/滑铲 ~20s） | ✅ | distance 0.2 → 129.3 |
| 4 | 暂停冻结距离 | ✅ | 129.29 == 129.29（1.5s 内不变） |
| 5 | 恢复继续游玩 | ✅ | 129.3 → 143.4 |
| 6 | 死亡 → gameover | ✅ | 自然碰撞（转弯窗口超时/障碍）触发 |
| 7 | 重启重置距离 | ✅ | 重启后 distance=3.11；金币清零（死亡前 11） |
| 8 | 教育答题出现且可作答 | ✅ | 题目「15 ÷ 3 = ?」4 选项，点击后反馈显示（错选红/正确绿） |
| 9 | 道路连续性（逻辑接缝） | ✅ | 采样 d−20…d+60（步长 0.5）最大相邻步长 **0.500** = 采样步长 → 路径连续无跳变 |

- **PageErrors：0**；**ConsoleErrors：0**（两次运行）。
- 金币/追逐者表现（20s 观察探针）：金币收集 0 → 7（逻辑收集正常）；`chaserDistance` 在 8.0 ↔ 17.7 间按周期振荡（D-16 追逐压力生效）；道具在观察窗口内未刷新（随机生成，无报错）。

### 3.3 截图（`docs/evidence-t40/`）

| 文件 | 内容 |
|---|---|
| `01-menu.png` | 主菜单 |
| `02-running-a.png` ~ `04-running-c.png` | 游玩中（含教育浮层） |
| `05-paused.png` | 暂停界面 |
| `06-gameover.png` | 结算界面（得分 763 / 金币 11 / 距离 213M） |
| `07-restarted.png` | 重启后 |
| `08-education-question.png`、`09-education-feedback.png` | 教育答题与反馈 |
| `10-final.png` | 终态 |
| `11-topdown-continuity.png`、`12-side-continuity.png` | 顶视/侧视（见 3.4 缺陷） |
| `13-before-enable.png`、`14-after-enable-root.png`、`15-after-enable-all.png` | 缺陷定位实验（见 3.4） |

## 4. 回归中发现的缺陷（非本轮改动引入，HEAD 同样存在）

**D-NEW（建议编号 D-42）：道路/金币/道具网格在游玩时不可见（棕色空背景）。**

- **现象**：第三人称跟随视角下仅见角色与追逐者，道路、金币、道具均不渲染；顶视/侧视同样为空（`11/12`）。
- **根因**：`trackLoader.js:106`、`coins.js:25`、`powerups.js:38` 将 GLB 源网格/模板 `setEnabled(false)`；Babylon.js 中 InstancedMesh 的渲染挂在源网格绘制调用上，**源网格被禁用时其实例不渲染**。实测：运行时将全部 120 个被禁用网格 `setEnabled(true)` 后道路立即出现（`15-after-enable-all.png`）。
- **是否回归**：**否**。`trackLoader.js` 无未提交改动（`git status` 干净），HEAD 版本同样在 `trackLoader.js:106` 禁用源网格、`track.js:230` 仅启用实例 → 该视觉缺陷在已提交代码中即存在，与本轮 11 个文件的改动无关。
- **影响**：逻辑层（碰撞、收集、连续性、流程）全部正常（3.2 表）；仅视觉层道路/金币/道具不可见。
- **建议**：阶段 2 部署前由用户判定是否修复（修复方向：保留源网格 enabled 但移出视野/`isVisible=false` 需实测实例是否仍渲染，或改用 `sourceMesh.setEnabled(true)` + 实例化隐藏源的方式）。本轮按任务边界**未修改代码**。

## 5. 阶段 2 就绪状态

- **逻辑修复部分：就绪**（9/9 回归通过、0 PageErrors、语法全过）。
- **部署建议**：鉴于 3.4 的视觉缺陷在 HEAD 即存在且影响线上观感，建议用户先判定 D-NEW 是否纳入本轮修复，再放行 commit/push/scp。
## 6. 阶段 2：线上冒烟测试（2026-12-07，commit `049a4dc` 部署后）

- **部署目标**：`root@nuwaos.cn:/home/wwwroot/edugame.nuwaos.cn/templerun/`（scp -r，EXIT=0）
- **线上地址**：`https://edugame.nuwaos.cn/templerun/index.html`
- **代码一致性**：线上 `game.js/player.js/track.js/chaser.js/config.js` 与本地 md5 逐一比对 **SAME**（部署生效确认）。
- **冒烟脚本**：`templerun/smoke-live-t40.mjs`（Playwright + SwiftShader，1280×720）
- **结果**：**9/9 通过，PageErrors=0，ConsoleErrors=0**
  - 开局（menu→playing）✅；主动游玩距离 0.1→129.3 ✅；暂停冻结距离 ✅；恢复续跑 ✅
  - 死亡→gameover ✅（注：线上 SwiftShader 下 FPS 较低，`game.js:82` dt 钳制 0.05 使游戏内时间慢于墙钟，死亡等待需 ~30-60s 墙钟，脚本已用分段等待适配）
  - 重启重置距离 ✅（coins 26→0）；教育答题「3 + 5 = ?」4 选项、反馈可见 ✅
  - 道路连续性 maxStep=0.500 < 1.0 ✅
- **截图**：`docs/evidence-t40-live/01-menu.png` ~ `10-final.png`
- **视觉缺陷复现**：`02-running-a.png` 等确认第 4 节 D-NEW（建议 D-42）在线上同样存在（道路/金币/道具网格不可见，仅角色渲染）。该缺陷 HEAD 即存在、非本轮引入，逻辑层不受影响；是否修复待用户另行判定。
