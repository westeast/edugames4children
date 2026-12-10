/**
 * track.js — 赛道生成器（重写阶段三：视觉丰富度 + 对象池验证）
 *
 * 职责单一：分段拼接 + 对象池复用 + 障碍/金币散布。
 * 吸取旧版教训（docs/temple-run-defects.md D-NEW/D-42）：镜像用正尺寸几何 + Group.rotation.y
 * 转向，避免逐实例负 scaling 翻转法线的问题。
 *
 * 阶段三新增：
 *   - 环境装饰：路边树木/柱子/岩石随机生成器，全部走 THREE.InstancedMesh（3 draw call
 *     渲染上百个装饰件），每段激活时按概率在路旁撒实例；
 *   - 地面纹理：CanvasTexture 程序化生成砂土路面贴图（噪声斑点），替代纯色材质；
 *   - road/obstacle castShadow/receiveShadow → 配合 scene.js shadowMap 投影；
 *   - 池操作统一为 acquire()/release() 语义命名（segPool/acquireSegment/releaseSegment、
 *     obstaclePool/acquireObstacle/releaseObstacle、coinPool/acquireCoin/releaseCoin）。
 */
import * as THREE from 'three';
import { SEG_LENGTH, SEG_WIDTH, LANE_X, POOL_SEGMENTS, POOL_OBSTACLES, POOL_COINS,
         OBSTACLE_CHANCE, COIN_RUN_MIN, COIN_RUN_MAX, COIN_SPACING } from './config.js';

const STRAIGHT_RUNS = [3, 4]; // 直路段连跑段数范围（节奏控制占位）

/** 程序化生成地面砂土纹理：Canvas 上铺底色 + 随机深浅斑点 + 细颗粒噪点 */
function makeGroundTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cbb489';                       // 砂土底色
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {                  // 深浅斑点
    const v = Math.floor(Math.random() * 46) - 23; // ±23 亮度抖动
    ctx.fillStyle = `rgb(${203 + v},${180 + v},${137 + v})`;
    const r = 1 + Math.random() * 3;
    ctx.beginPath();
    ctx.arc(Math.random() * 128, Math.random() * 128, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 500; i++) {                  // 细颗粒
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(120,95,60,.35)' : 'rgba(240,225,190,.3)';
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class TrackGenerator {
  constructor(scene) {
    this.scene = scene;
    this.segPool = [];         // 空闲赛道段
    this.activeSegs = [];      // 在场段（沿 -Z 排布）
    this.obstaclePool = [];    // 空闲障碍 mesh
    this.coinPool = [];        // 空闲金币 mesh
    this.activeObstacles = []; // 在场障碍 {mesh,type,lane}
    this.activeCoins = [];     // 在场金币 {mesh,collected}
    this._firstSpawned = false;// 首段不插障碍（给玩家反应空间）

    this._buildSegmentPool();
    this._buildObstaclePool();
    this._buildCoinPool();
    this._buildDecorationInstances();

    for (let i = 0; i < 8; i++) this.ensureAhead(1); // 开局铺满前方
  }

  // ===================== 池构建 =====================

  _buildSegmentPool() {
    const roadGeo = new THREE.BoxGeometry(SEG_WIDTH, 0.4, SEG_LENGTH);
    const groundTex = makeGroundTexture();                    // 阶段三：CanvasTexture 地面贴图
    const laneMat = new THREE.MeshStandardMaterial({ color: 0xd9c49a, map: groundTex });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x4a3b6b });

    for (let i = 0; i < POOL_SEGMENTS; i++) {
      const group = new THREE.Group();
      const road = new THREE.Mesh(roadGeo, laneMat.clone());
      road.position.set(0, -0.2, -SEG_LENGTH / 2);
      road.receiveShadow = true;                              // 阶段三：接影面
      group.add(road);
      for (const side of [-1, 1]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.5, SEG_LENGTH), wallMat.clone());
        wall.position.set(side * (SEG_WIDTH / 2 + 0.15), 0.1, -SEG_LENGTH / 2);
        wall.castShadow = true;                               // 阶段三：路缘投影
        group.add(wall);
      }
      for (let li = 0; li < LANE_X.length - 1; li++) {
        const line = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, 0.02, SEG_LENGTH * 0.7),
          new THREE.MeshBasicMaterial({ color: 0xfff3d6 }),
        );
        line.position.set(LANE_X[li] + 0.7, 0.01, -SEG_LENGTH / 2);
        group.add(line);
      }
      group.visible = false;
      group.position.y = -999;
      this.scene.add(group);
      this.segPool.push(group);
    }
  }

  /**
   * 预创建三类障碍 mesh。每种独立几何：
   *   lowBar  : 低栏，需 jump —— 贴地矮横杆
   *   highLed : 高台，需 slide —— 悬空挡板（下方有缝可滑过）
   *   fullPillar: 全堵柱，需变道 —— 通体立柱，跳/滑都躲不掉
   */
  _buildObstaclePool() {
    const types = ['lowBar', 'highLed', 'fullPillar'];
    const geoByType = {
      lowBar:    new THREE.BoxGeometry(1.0, 0.5, 0.5),  // 宽 1 车道、矮 → jump
      highLed:   new THREE.BoxGeometry(1.0, 1.0, 0.5),  // 较高、底部留缝 → slide
      fullPillar:new THREE.BoxGeometry(1.0, 2.4, 0.5),  // 顶天立地 → 变道
    };
    const matByType = {
      lowBar:    new THREE.MeshStandardMaterial({ color: 0x8a5a2b }),
      highLed:   new THREE.MeshStandardMaterial({ color: 0xb04040 }),
      fullPillar:new THREE.MeshStandardMaterial({ color: 0x5a4a7a }),
    };
    // 每类各预建 POOL_OBSTACLES/3 个（向上取整），保证池够用
    const perType = Math.ceil(POOL_OBSTACLES / types.length) + 1;
    for (const type of types) {
      for (let i = 0; i < perType; i++) {
        const m = new THREE.Mesh(geoByType[type], matByType[type].clone());
        m.userData.type = type;
        m.visible = false;
        m.position.set(0, -999, 0); // 池中隐藏位
        this.scene.add(m);
        this.obstaclePool.push(m);
      }
    }
  }

  /** 预创建金币 mesh（扁平圆柱，金色发光感） */
  _buildCoinPool() {
    const coinGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 16);
    coinGeo.rotateZ(Math.PI / 2); // 立起来面向玩家
    for (let i = 0; i < POOL_COINS; i++) {
      const m = new THREE.Mesh(coinGeo, new THREE.MeshStandardMaterial({
        color: 0xffd34d, emissive: 0x6b4e00, metalness: 0.6, roughness: 0.3,
      }));
      m.visible = false;
      m.position.set(0, -999, 0);
      this.scene.add(m);
      this.coinPool.push(m);
    }
  }

  /**
   * 阶段三：环境装饰 InstancedMesh —— 树（干+冠成对实例）/ 柱子 / 岩石各一组。
   * 全场景仅 4 个 draw call；每段激活时按概率在路旁撒实例，随段回收一并清除计数。
   */
  _buildDecorationInstances() {
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.16, 1.0, 6);
    const crownGeo = new THREE.ConeGeometry(0.75, 1.8, 7);
    const pillarGeo = new THREE.CylinderGeometry(0.3, 0.38, 2.2, 8);
    const rockGeo = new THREE.DodecahedronGeometry(0.55, 0);

    const MAX = 64; // 每组实例上限（同屏可见 ~40，留余量）
    this.trunkInst = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x6b4a2f }), MAX);
    this.crownInst = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x3f7a34 }), MAX);
    this.pillarInst = new THREE.InstancedMesh(pillarGeo, new THREE.MeshStandardMaterial({ color: 0x8d7bb0 }), MAX);
    this.rockInst = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x7a7268 }), MAX);
    for (const im of [this.trunkInst, this.crownInst, this.pillarInst, this.rockInst]) {
      im.count = 0;                        // 初始空实例
      im.castShadow = true;                // 阶段三：装饰也投影
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(im);
    }
    this._decoDirty = false;               // 有待 flush 的实例数据 → render 前 needsUpdate
  }

  /** 把装饰实例矩阵刷入 GPU（每帧至多一次，避免逐段重复上传） */
  flushDecorations() {
    if (!this._decoDirty) return;
    for (const im of [this.trunkInst, this.crownInst, this.pillarInst, this.rockInst]) {
      im.instanceMatrix.needsUpdate = true;
    }
    this._decoDirty = false;
  }

  // ===================== 段推进 =====================

  ensureAhead(aheadSegs = 8) {
    while (this.activeSegs.length < aheadSegs) this._appendSegment();
  }

  _acquireSegment() { return this.segPool.pop() || null; }
  _releaseSegment(g) { g.visible = false; g.position.set(0, -999, 0); this.segPool.push(g); }
  /** 障碍 acquire：从池中取一个并标记激活（main.js forceHit / _populateSegment 共用） */
  acquireObstacle(type) {
    const mesh = this.obstaclePool.pop();
    if (!mesh) return null;
    mesh.userData.type = type;
    mesh.visible = true;
    return mesh;
  }
  /** 障碍 release：隐藏归位、归还池（随段回收调用） */
  releaseObstacle(mesh) {
    mesh.visible = false;
    mesh.position.set(0, -999, 0);
    this.obstaclePool.push(mesh);
  }
  /** 金币 acquire */
  acquireCoin() {
    const coin = this.coinPool.pop();
    if (!coin) return null;
    coin.visible = true;
    return coin;
  }
  /** 金币 release */
  releaseCoin(mesh) {
    mesh.visible = false;
    mesh.position.set(0, -999, 0);
    this.coinPool.push(mesh);
  }

  _appendSegment() {
    const g = this._acquireSegment();
    if (!g) return;

    const prev = this.activeSegs[this.activeSegs.length - 1];
    const isTurn = Math.random() < 0.18 && (!prev || !prev.userData.turning);
    if (isTurn) {
      const sign = Math.random() < 0.5 ? -1 : 1;
      g.rotation.y = sign * Math.PI / 4;
      g.userData.turning = true;
    } else {
      g.rotation.y = 0;
      g.userData.turning = false;
    }

    if (prev) {
      const localEnd = new THREE.Vector3(0, 0, -SEG_LENGTH);
      localEnd.applyAxisAngle(new THREE.Vector3(0, 1, 0), prev.rotation.y);
      g.position.copy(prev.position).add(localEnd);
    } else {
      g.position.set(0, 0, SEG_LENGTH); // 首段从玩家身后开始
    }
    g.visible = true;
    this.activeSegs.push(g);

    this._populateSegment(g);   // 在该段插入障碍/金币
    this._scatterDecorations(g);// 阶段三：路旁随机撒树/柱/岩石实例（InstancedMesh）
  }

  /** 在一段内随机散布障碍与金币串（按段局部坐标，挂到 group 上继承朝向） */
  _populateSegment(group) {
    // --- 障碍：首段豁免；其后按概率插一个 ---
    if (this._firstSpawned && Math.random() < OBSTACLE_CHANCE) {
      const types = ['lowBar', 'highLed', 'fullPillar'];
      const type = types[Math.floor(Math.random() * types.length)];
      const lane = Math.floor(Math.random() * LANE_X.length);
      const mesh = this.acquireObstacle(type);       // ← pool acquire
      if (mesh) {
        // 局部 Z 放在段中段，避开接缝；X 用车道中心；Y 依类型贴地或悬空
        let y;
        if (type === 'lowBar') y = 0.25;            // 半高 → 中心 0.25
        else if (type === 'highLed') y = 1.4;       // 抬高留底缝 → slide 钻过
        else y = 1.2;                                // fullPillar 通体
        mesh.position.set(LANE_X[lane], y, -SEG_LENGTH * (0.4 + Math.random() * 0.2));
        group.add(mesh);                            // 挂入 group：继承弯道旋转
        this.activeObstacles.push({ mesh, type, lane });
      }
    } else {
      this._firstSpawned = true;
    }

    // --- 金币：选一条车道撒一串 ---
    if (Math.random() < 0.7) {
      const lane = Math.floor(Math.random() * LANE_X.length);
      const count = COIN_RUN_MIN + Math.floor(Math.random() * (COIN_RUN_MAX - COIN_RUN_MIN + 1));
      for (let i = 0; i < count; i++) {
        const coin = this.acquireCoin();              // ← pool acquire
        if (!coin) break;
        coin.position.set(
          LANE_X[lane],
          1.0,                                       // 悬浮高度
          -SEG_LENGTH * 0.3 - i * COIN_SPACING,     // 沿 -Z 等距铺开
        );
        group.add(coin);                             // 同样挂入 group 继承朝向
        this.activeCoins.push({ mesh: coin, collected: false });
      }
    }
  }

  /**
   * 阶段三：路旁装饰随机生成器 —— 每段按概率在两侧撒树/柱/岩石。
   * 写 InstancedMesh 矩阵（世界坐标）并置 _decoDirty，main.js 帧末 flushDecorations()。
   * @param {THREE.Group} group 已定位的赛道段（其 position/rotation.y 为基准）
   */
  _scatterDecorations(group) {
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    group.updateWorldMatrix(true, false);
    const parentM = group.matrixWorld;               // 段的世界矩阵 → 局部转世界

    const place = (im, idx, lx, ly, lz, s = 1, rotY = 0) => {
      if (idx >= im.count && im.count >= im.instanceMatrix.count) return; // 满员跳过
      pos.set(lx, ly, lz).applyMatrix4(parentM);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
      scale.set(s, s, s);
      m4.compose(pos, q, scale);
      im.setMatrixAt(idx, m4);
      this._decoDirty = true;
    };

    // 树：65% 概率本段撒 0~2 棵，置于路边 ±(SEG_WIDTH/2+1.5~3)m
    if (Math.random() < 0.65) {
      const n = Math.floor(Math.random() * 3);       // 0..2
      for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const off = SEG_WIDTH / 2 + 1.5 + Math.random() * 1.5;
        const z = -Math.random() * SEG_LENGTH;
        const ti = this.trunkInst.count++;
        const ci = this.crownInst.count++;           // 干/冠共享同一索引位
        place(this.trunkInst, ti, side * off, 0.5, z, 0.9 + Math.random() * 0.4);
        place(this.crownInst, ci, side * off, 1.8, z, 0.9 + Math.random() * 0.4);
      }
    }
    // 柱子：25% 概率 1 根（神庙遗迹感），近路缘
    if (Math.random() < 0.25) {
      const side = Math.random() < 0.5 ? -1 : 1;
      place(this.pillarInst, this.pillarInst.count++,
        side * (SEG_WIDTH / 2 + 0.7), 1.1, -Math.random() * SEG_LENGTH, 1, Math.random() * Math.PI);
    }
    // 岩石：40% 概率 1~2 块
    if (Math.random() < 0.4) {
      const n = 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        place(this.rockInst, this.rockInst.count++,
          side * (SEG_WIDTH / 2 + 1 + Math.random() * 2.5), 0.25, -Math.random() * SEG_LENGTH,
          0.5 + Math.random() * 0.8, Math.random() * Math.PI);
      }
    }
  }

  /** 回收滑出玩家身后的段（连同其子障碍/金币归还各自池） */
  recycleBehind(playerPos) {
    for (let i = this.activeSegs.length - 1; i >= 0; i--) {
      const g = this.activeSegs[i];
      if (g.position.z > playerPos.z + 20) {
        this.activeSegs.splice(i, 1);
        this._releaseSegmentContents(g);
        this._releaseSegment(g);
      }
    }
  }

  _releaseSegmentContents(group) {
    for (let k = group.children.length - 1; k >= 0; k--) {
      const child = group.children[k];
      if (child.userData && child.userData.type) {
        // 是障碍 → releaseObstacle
        const idx = this.activeObstacles.findIndex(o => o.mesh === child);
        if (idx >= 0) this.activeObstacles.splice(idx, 1);
        group.remove(child);
        this.releaseObstacle(child);                 // ← pool release
      } else if (this.activeCoins.some(c => c.mesh === child)) {
        // 是金币 → releaseCoin
        const idx = this.activeCoins.findIndex(c => c.mesh === child);
        if (idx >= 0) this.activeCoins.splice(idx, 1);
        group.remove(child);
        this.releaseCoin(child);                     // ← pool release
      }
      // 其余是 road/wall/line —— 留在 group 内不动
    }
  }

  stats() {
    return {
      segs: this.activeSegs.length, segPooled: this.segPool.length,
      obstacles: this.activeObstacles.length, obstaclePooled: this.obstaclePool.length,
      coins: this.activeCoins.length, coinPooled: this.coinPool.length,
    };
  }
}
