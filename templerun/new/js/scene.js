/**
 * scene.js — Three.js 场景/相机/灯光/渲染循环管理（重写阶段一）
 *
 * 职责单一：只负责「画面」——renderer、scene、camera、lights、resize、RAF 主循环。
 * 不持有任何游戏逻辑；gameLoop 由 main.js 提供回调，本模块只做帧驱动 + resize 适配。
 */
import * as THREE from 'three';

export class SceneManager {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{onFrame?: (dt:number)=>void}} hooks 每帧回调（main.js 注入 update(dt)）
   */
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.clock = new THREE.Clock();

    // ---- renderer ----
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    // 阶段三：开启 shadowMap，玩家/障碍向地面投射阴影
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // ---- scene & fog ----
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a1330);
    this.scene.fog = new THREE.Fog(0x1a1330, 40, 90); // 远端淡出掩盖赛道尽头

    // ---- camera ----
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
    this.camera.position.set(0, 4.2, 8);
    this.camera.lookAt(0, 1.2, -4);

    // ---- lights（阶段三：hemi + ambient + directional w/ shadow）----
    const hemi = new THREE.HemisphereLight(0xfff2d9, 0x2a1c4a, 1.1);
    this.scene.add(hemi);
    const amb = new THREE.AmbientLight(0xffffff, 0.35);
    this.scene.add(amb);
    const dir = new THREE.DirectionalLight(0xffe9b8, 1.6);
    dir.position.set(-6, 12, 6);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -14;
    dir.shadow.camera.right = 14;
    dir.shadow.camera.top = 14;
    dir.shadow.camera.bottom = -14;
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 40;
    this.scene.add(dir);

    this.dirLight = dir; // main.js/player.js 引用以便随玩家移动更新 shadow camera target

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  /** 启动 RAF 主循环：逐帧调用 hooks.onFrame(dt) 后渲染 */
  start() {
    const loop = () => {
      this._rafId = requestAnimationFrame(loop);
      const dt = Math.min(this.clock.getDelta(), 0.05); // clamp 防止切后台回来跳帧
      if (this.hooks.onFrame) this.hooks.onFrame(dt);
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  stop() {
    if (this._rafId != null) cancelAnimationFrame(this._rafId);
    this._rafId = null;
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }
}
