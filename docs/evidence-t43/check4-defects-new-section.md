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
| 1 | **几何镜像**：原版对每块道路 rootMesh 施加 `scaling=(-1,1,-1)`（X/Z 镜像），使 GLB 几何与路径数据坐标系一致 | `64204`（构造 axisScaling）、`64212`（`rootMesh.scaling = axisScaling.clone()`）、`66230/66268/66334`（池管理器同样镜像） | `trackLoader.js:161-189` `createTrackPieceInstance` **未施加任何 scaling**；`track.js:272-273` 仅设 position/rotation.y |
| 2 | **旋转枢轴与接缝重叠**：原版绕接缝枢轴 `f` 做 `rotateAround`，并施加 0.01 epsilon 重叠消除缝隙 | `65957-65967`：`f = rootMesh.position + R(WorldRotationY)·lastPt`；`f.subtractInPlace(m*0.01)`；`rotateAround(f, Axis.Y, d)` | `track.js:272-273`：实例绕**网格原点**旋转（`inst.rotation.y = worldRotationY + pieceRotRad`），隐含假设 GLB 网格原点==路径起点，无 epsilon 重叠 |
| 3 | **玩家-道路耦合**：原版玩家沿稠密世界空间样条（GeneratedPath 经 createWorldSpline 生成）移动，段耗尽即生长新块 | `64121-64130`（createWorldSpline）、`64131-64165`（calcPointAlongTrack 沿 trackPaths 推进） | `track.js:577-660` `getWorldPositionAt` 沿**稀疏** SourcePath pts 折线插值；`track.js:369/394` 回收/生成阈值用固定 `TRACK.PIECE_LENGTH=30`（config.js:7），而真实块长 5.12-32.7 不等 |

### 8.3 根因结论

**真实根因（主）= 差异 1：缺少 `axisScaling=(-1,1,-1)` 镜像。** 原版对每块道路几何施加 X/Z 镜像（`old/bundle.js:64204/64212`），说明 GLB 几何 authored 方向与路径数据（SourcePath）坐标系**相反**；当前 `trackLoader.js:161-189` 未镜像，实例几何相对路径锚点**反向延伸**——路径数据说块向 -Z 延伸 5.12，实际几何向 +Z 延伸，于是每个接缝处几何错位/间隙，玩家看到道路不连续。

**次根因 = 差异 2：旋转枢轴假设。** 原版绕接缝枢轴 `f` 旋转并加 0.01 epsilon 重叠（`old/bundle.js:65963-65965`）；当前绕网格原点旋转（`track.js:272-273`），若 GLB 网格原点不在路径起点，每块整体偏移。

**之前修复未生效的原因**：T-37/D-02/D-42 修复的是**锚点数学**（track.js:283-291 锚点推进现已正确，30/30 接缝 gap=0）与**实例可见性**（D-42），但**未触及差异 1 的镜像缺失**——锚点链在数学上连续，几何却因未镜像而反向，玩家仍看到不连续。即：**根因判断不完整（漏了镜像这一层），非未部署**（4816a13 已确认 md5 一致、线上冒烟 9/9）。

### 8.4 修复方向（下一轮经确认后执行）

1. 在 `trackLoader.js:createTrackPieceInstance` 对实例施加 `scaling=(-1,1,-1)`（或等价地修正路径数据符号），使几何与路径数据坐标系一致——对齐原版 `old/bundle.js:64204/64212`。
2. 将实例旋转改为绕接缝枢轴（对齐原版 `rotateAround(f, Axis.Y, d)`，`old/bundle.js:65963-65965`），并加 epsilon 重叠。
3. 验证：Playwright 探针测量相邻块几何接缝间隙（应=0），线上部署后冒烟回归。
