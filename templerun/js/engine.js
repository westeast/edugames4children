// Temple Run - Babylon.js Engine Setup

const B = window.BABYLON;

import { CAMERA } from './config.js';

// === Engine ===
let engine = null;
let scene = null;
let camera = null;
let sunLight = null;
let shadowGenerator = null;

// Camera target tracking
let cameraTarget = { x: 0, y: 0, z: 0 };
let cameraPosition = { x: 0, y: 3.5, z: -8 };

// FIX(D-26): module-level scratch Vector3 for camera.setTarget to avoid per-frame allocation.
let _cameraTargetScratch = null;

// === Initialize Engine & Scene ===
export function initEngine() {
    const canvas = document.createElement('canvas');
    canvas.id = 'renderCanvas';
    canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;z-index:0;outline:none;touch-action:none;';
    document.body.insertBefore(canvas, document.body.firstChild);

    engine = new B.Engine(canvas, true, {
        preserveDrawingBuffer: true,
        stencil: true,
        antialias: true,
    });

    // Set pixel ratio via public API (FIX D-27: was private _hardwareScalingLevel)
    // FIX(A13): hardwareScalingLevel should be dpr (not 1/dpr) for high-DPI displays
    engine.setHardwareScalingLevel(Math.max(1, window.devicePixelRatio / 1.5));

    scene = new B.Scene(engine);
    scene.clearColor = new B.Color4(0.64, 0.85, 0.83, 1);
    scene.ambientColor = new B.Color3(0.3, 0.2, 0.1);

    // Fog for depth
    scene.fogMode = B.Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.019;
    scene.fogColor = new B.Color3(0.64, 0.85, 0.83);

    // === Camera ===
    camera = new B.FreeCamera('gameCamera', new B.Vector3(0, 3.5, -8), scene);
    camera.fov = 0.8; // ~45 degrees
    camera.minZ = 0.1;
    camera.maxZ = 500;
    camera.position = new B.Vector3(0, 3.5, -8);
    camera.setTarget(new B.Vector3(0, 1, 5));
    scene.activeCamera = camera;

    // === Lighting ===
    // Hemispheric light (sky + ground ambient)
    const hemiLight = new B.HemisphericLight('hemiLight', new B.Vector3(0, 1, 0), scene);
    hemiLight.intensity = 0.6;
    hemiLight.diffuse = new B.Color3(0.8, 0.7, 0.5); // Warm sky
    hemiLight.groundColor = new B.Color3(0.3, 0.2, 0.1); // Dark ground

    // Directional sun
    sunLight = new B.DirectionalLight('sunLight', new B.Vector3(-1, -2, 1), scene);
    sunLight.intensity = 1.12;
    sunLight.diffuse = new B.Color3(1.0, 0.9, 0.7); // Warm sunlight
    sunLight.position = new B.Vector3(50, 100, 0);

    // Shadow generator
    shadowGenerator = new B.ShadowGenerator(1024, sunLight);
    shadowGenerator.useBlurExponentialShadowMap = true;
    shadowGenerator.blurKernel = 32;
    shadowGenerator.setDarkness(0.3);

    // === Resize handler ===
    window.addEventListener('resize', () => {
        engine.resize();
    });

    return { engine, scene, camera, shadowGenerator };
}

// === Update Camera Position ===
export function updateCamera(playerX, playerY, playerZ, trackAngle, dt) {
    // Camera follows behind the player in the current track direction
    // FIX(A14): use config.CAMERA constants instead of hardcoded values
    const behindOffset = CAMERA.FOLLOW_DISTANCE;
    const heightOffset = CAMERA.HEIGHT_OFFSET;

    // Track direction vectors (heading from path-based system)
    const dirX = Math.sin(trackAngle);
    const dirZ = Math.cos(trackAngle);

    // Camera is behind and above the player (in world coordinates)
    const targetCamX = playerX - dirX * behindOffset;
    const targetCamY = playerY + heightOffset;
    const targetCamZ = playerZ - dirZ * behindOffset;

    // Smooth interpolation
    const lerpFactor = Math.min(dt * CAMERA.LERP_SPEED, 1.0);
    cameraPosition.x += (targetCamX - cameraPosition.x) * lerpFactor;
    cameraPosition.y += (targetCamY - cameraPosition.y) * lerpFactor;
    cameraPosition.z += (targetCamZ - cameraPosition.z) * lerpFactor;

    // Look ahead of player (in world coordinates)
    const lookX = playerX + dirX * CAMERA.LOOK_AHEAD;
    const lookY = playerY + 1;
    const lookZ = playerZ + dirZ * CAMERA.LOOK_AHEAD;

    camera.position.set(cameraPosition.x, cameraPosition.y, cameraPosition.z);
    // FIX(D-26): reuse scratch Vector3 instead of allocating per frame
    if (!_cameraTargetScratch) _cameraTargetScratch = new B.Vector3(0, 0, 0);
    _cameraTargetScratch.set(lookX, lookY, lookZ);
    camera.setTarget(_cameraTargetScratch);
}

// === Render ===
export function render(paused) {
    if (scene && engine) {
        scene.animationsEnabled = !paused;
        scene.render();
    }
}

// === Getters ===
export function getEngine() { return engine; }
export function getScene() { return scene; }
export function getCamera() { return camera; }
export function getShadowGenerator() { return shadowGenerator; }
export function getSunLight() { return sunLight; }
