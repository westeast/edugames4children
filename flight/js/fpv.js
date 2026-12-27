import * as THREE from 'three';
import { camera, scene, renderer, skyMesh } from './engine.js';
import { state } from './config.js';
import { mapState } from './maps/map-base.js';
import { updateTerrainChunks } from './terrain.js';
import * as mountain from './maps/mountain-map.js';
import { createRadio } from './radio.js';
import { resetFpv, stepFpv, getFpvQuaternion, ground } from './fpv-physics.js';
import { field, buildField, highlight, passGate, gateHint, gateCount } from './fpv-field.js';

const $ = id => document.getElementById(id);
const training = new URLSearchParams(location.search).get('map') !== 'mountain';
const keys = new Set(), previous = new THREE.Vector3();
const keyboardHelp = $('source').textContent;
let mode = 'angle', phase = 'loading', elapsed = 0, throttle = 0, gate = 0, needsRender = true;
const radio = createRadio(() => {
  if (phase === 'flying') pause();
  $('status').textContent = '遥控器已断开。请重新连接并启用，或切换到键盘。';
});
$('radio').addEventListener('close', () => {
  $('source').textContent = radio.enabled() ? 'USB 四轴 · 左杆油门与偏航，右杆俯仰与横滚（美国手）' : keyboardHelp;
  $('status').textContent = radio.enabled() ? '请把油门调到 ' + Math.round(throttle*100) + '% 后开始。' : '键盘已就绪，按住 W 平稳加油。';
});

function panel(next, title, message) {
  keys.clear();
  phase = next;
  $('panel').hidden = false;
  $('panel').scrollTop = 0;
  $('title').textContent = title;
  $('status').textContent = message;
  $('start').textContent = next === 'paused' ? '继续飞行' : next === 'ready' ? '开始飞行' : '再飞一次';
  $('start').disabled = false;
  $('pause').disabled = true;
  $('restart').hidden = next !== 'paused';
}

function reset() {
  needsRender = true;
  resetFpv();
  updateTerrainChunks();
  radio.reset();
  elapsed = throttle = gate = 0;
  highlight(0);
  panel('ready', training ? '穿越机训练场' : '山地自由飞', radio.enabled() ?
    '油门拉到最低，其他摇杆回中。' : '连接 T20 后拨动摇杆，或直接用键盘试飞。');
}

function pause() {
  if (phase === 'flying') panel('paused','飞行暂停','恢复前请将摇杆回中，油门保持 ' + Math.round(throttle*100) + '%。');
}

function start() {
  if (phase === 'loading' || phase === 'flying' || $('radio').open) return;
  if (phase === 'crash' || phase === 'finish') reset();
  if (!radio.ready()) {
    $('status').textContent = '未检测到遥控器，请重新启用或切换键盘。';
    return;
  }
  if (radio.enabled()) {
    radio.match(throttle);
    const input = radio.read(false);
    radio.clearNotice();
    if (!input || !radio.canTakeoff()) {
      $('status').textContent = '请将遥控器油门调到 ' + Math.round(throttle*100) + '%，再点击开始。';
      return;
    }
  }
  phase = 'flying';
  $('panel').hidden = true;
  $('pause').disabled = false;
  document.activeElement.blur();
}

for (const id of ['angle','acro']) {
  $(id).onclick = () => {
    if (phase === 'loading' || id === mode) return;
    mode = id;
    $('modeLabel').textContent = id.toUpperCase();
    $('angle').setAttribute('aria-pressed',mode === 'angle');
    $('acro').setAttribute('aria-pressed',mode === 'acro');
    $('lesson').textContent = mode === 'angle' ?
      '松开右杆会自动回平。轻推油门离地，保持高度后小幅前推右杆。' :
      '松杆后保持当前姿态，需反向打杆回平。先用小幅动作练习。';
    reset();
  };
}
$('start').onclick = start;
$('pause').onclick = pause;
$('restart').onclick = reset;
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('keydown', e => {
  if ($('radio').open || e.repeat || e.ctrlKey || e.metaKey || e.altKey || phase === 'loading') return;
  if (e.code === 'Escape') {
    if (phase === 'flying') pause();
    else if (phase === 'paused') start();
  } else if (e.code === 'KeyR') reset();
  else if (phase === 'flying') keys.add(e.code);
});
window.addEventListener('keyup', e => keys.delete(e.code));

function keyboard(dt) {
  const diff = (a,b) => Number(keys.has(a)) - Number(keys.has(b));
  return {
    throttle: THREE.MathUtils.clamp(throttle + diff('KeyW','KeyS') * dt * .42,0,1),
    roll: diff('ArrowLeft','ArrowRight') * .32,
    pitch: diff('ArrowDown','ArrowUp') * .32,
    yaw: diff('KeyA','KeyD') * .38
  };
}

function fly(dt) {
  const input = radio.enabled() ? radio.read(false) : keyboard(dt);
  if (!input || phase !== 'flying') return;
  throttle = input.throttle;
  previous.copy(state.dronePos);
  const crashed = stepFpv(dt,input,mode);
  if (!state.isLanded || elapsed) elapsed += dt;
  if (crashed) {
    panel('crash','碰撞 · 训练中止','撞击速度 ' + state.impactSpeed.toFixed(1) + ' m/s。降低速度，重新挑战。');
  } else if (training && passGate(gate,previous,state.dronePos)) {
    highlight(++gate);
    if (gate === gateCount) panel('finish','穿环完成','通过全部六个圆环，用时 ' + elapsed.toFixed(1) + ' 秒。');
  }
  updateTerrainChunks();
}

function render() {
  const p = state.dronePos;
  camera.position.copy(p);
  camera.quaternion.copy(getFpvQuaternion());
  skyMesh.position.copy(p);
  $('height').textContent = Math.max(0,p.y-ground(p.x,p.z)-.35).toFixed(1);
  $('speed').textContent = state.droneVel.length().toFixed(1);
  $('power').textContent = Math.round(throttle*100) + '%';
  $('bar').value = throttle;
  $('course').textContent = training ? gateHint(gate,p) : '山地自由飞　·　距起点 ' + Math.round(p.distanceTo(state.homePos)) + ' m';
  $('clock').textContent = String(Math.floor(elapsed/60)).padStart(2,'0') + ':' + (elapsed%60).toFixed(1).padStart(4,'0');
  $('tip').textContent = state.isLanded ? '缓推油门超过 50% 起飞' : (mode === 'angle' ? '回中自稳 · 水平时约 50% 悬停' : '手动姿态 · 反向打杆回平');
  renderer.render(scene,camera);
}

async function init() {
  mapState.currentMap = training ? field : mountain;
  mapState.currentMapType = training ? 'field' : 'mountain';
  $(mapState.currentMapType).setAttribute('aria-current','page');
  if (training) buildField();
  else await mountain.initMap();
  camera.fov = 84;
  camera.near = .05;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  state.fpvMode = true;
  reset();
  let last = performance.now();
  window.addEventListener('resize', () => { needsRender = true; });
  function frame(now) {
    const dt = Math.min(.05,Math.max(0,(now-last)/1000));
    last = now;
    if (phase === 'flying') {
      fly(dt);
      render();
    } else if (needsRender) {
      render();
      needsRender = false;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

init().catch(error => {
  $('status').textContent = '场景加载失败，请刷新页面重试。';
  console.error(error);
});
