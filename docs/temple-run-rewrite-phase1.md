# 神庙逃亡重写 · 阶段一：模块化骨架（T-55）

日期：2026-12-09 ｜ 任务：task_hb0mbrWJPayp ｜ 父任务：T-35

## 模块结构图

```
templerun/new/
├── index.html          ← import map: three@0.169.0 (cdn.jsdelivr.net)
└── js/
    ├── main.js         ← 引导链：scene → player/input/track → RAF 主循环 + 相机跟随
    │                     （输入事件路由：swipeLeft/Right/Up/Down → player 语义方法）
    ├── scene.js        ← SceneManager：renderer / scene+fog / camera / lights / resize / start()
    ├── player.js       ← Player：三车道状态、run/jump/slide 动画状态机占位、跳跃抛物线积分
    ├── input.js        ← InputManager：键盘+触摸采集 → 语义事件队列（drainEvents），与渲染解耦
    └── track.js        ← TrackGenerator：分段拼接、对象池复用(POOL_SIZE=9)、弯道接缝处理
                          （吸取旧版 scaling=(-1,1,-1) 镜像教训：Three.js 侧用正尺寸几何
                           + Group.rotation.y ±45° 转向，避免逐实例镜像翻转问题）
```

依赖方向：`main.js` 是唯一知道全部四个模块的地方；四模块之间零相互引用。

## 每模块行数（wc -l 实测，2026-12-09）

| 文件 | 行数 |
|---|---|
| `new/js/main.js` | 59 |
| `new/js/scene.js` | 75 |
| `new/js/player.js` | 90 |
| `new/js/input.js` | 79 |
| `new/js/track.js` | 153 |
| **合计** | **456** |

## 运行取证

- 本地服务：`npx serve templerun/new -l 8766`
- Playwright 探针：`templerun/probe-t55-phase1.mjs`
- 截图 URL（线上部署后实抓）：**https://edugame.nuwaos.cn/templerun/new/index.html**
- PageErrors 数：**0**（console errors 亦为 0）
- 截图存证：`docs/evidence-t55/phase1-live.png`（无限赛道含弯道接缝 + 静止玩家方块）、
  `docs/evidence-t55/phase1-skeleton.png`（本地同帧）

## 阶段一边界（本阶段不做）

碰撞判定、难度曲线、道具、GLB 模型、音效——仅验证骨架能跑通。
