// 飞行物理：球面大地、滑跑、起飞、协调转弯、翻滚、VTOL、燃油与碰撞
import * as THREE from 'three';
import { createAircraftInstance } from './assets.js';
import { clamp, damp } from './config.js';

const LOCAL_X = new THREE.Vector3(1, 0, 0);
const LOCAL_Y = new THREE.Vector3(0, 1, 0);
const LOCAL_Z = new THREE.Vector3(0, 0, 1);
const WORLD_Y = new THREE.Vector3(0, 1, 0);

function qAxis(axis, angle) {
  return new THREE.Quaternion().setFromAxisAngle(axis, angle);
}

function forwardOf(q) {
  return new THREE.Vector3(0, 0, -1).applyQuaternion(q);
}

function upOf(q) {
  return new THREE.Vector3(0, 1, 0).applyQuaternion(q);
}

function rightOf(q) {
  return new THREE.Vector3(1, 0, 0).applyQuaternion(q);
}

function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

// 相对当地“上”方向的坡度（滚转角）
function bankAngle(q, localUp) {
  const right = rightOf(q);
  const up = upOf(q);
  return Math.atan2(right.dot(localUp), up.dot(localUp));
}

// 罗盘航向：北 0°，东 90°
function headingOf(pos, q, world) {
  const b = world.basisAt(pos);
  const f = forwardOf(q);
  return Math.atan2(f.dot(b.east), f.dot(b.north));
}

function levelOrientation(pos, q, world, dt, rate = 6, headingDelta = 0) {
  const b = world.basisAt(pos);
  const f = forwardOf(q);
  let hdg = Math.atan2(f.dot(b.east), f.dot(b.north));
  hdg += headingDelta;
  const target = world.orientAt(pos, -hdg);
  q.slerp(target, Math.min(1, dt * rate));
}

function groundRadius(player, world, pos) {
  return world.surfaceAtPosition(pos).h + player.halfHeight + 0.12;
}

// 沿球面大圆向前移动（水平距离 dist），同时可改变半径
function moveOnGlobe(pos, q, dist, climb, radius) {
  const oldUp = pos.clone().normalize();
  const f = forwardOf(q);
  let horiz = f.clone().addScaledVector(oldUp, -f.dot(oldUp));
  const horizLen = horiz.length();
  let newUp;
  if (horizLen < 1e-5 || Math.abs(dist) < 1e-7) {
    newUp = oldUp.clone();
  } else {
    horiz.divideScalar(horizLen);
    const arc = dist / Math.max(1, pos.length());
    newUp = oldUp.clone().multiplyScalar(Math.cos(arc)).addScaledVector(horiz, Math.sin(arc)).normalize();
  }
  const r = (radius ?? pos.length()) + climb;
  pos.copy(newUp).multiplyScalar(r);
  // 姿态随球面运输（不引入额外滚转）
  const transport = new THREE.Quaternion().setFromUnitVectors(oldUp, newUp);
  q.premultiply(transport);
  return { oldUp, newUp };
}

export function createPlayer(spec, world, scene) {
  const object = createAircraftInstance(spec);
  const halfHeight = object.userData.halfHeight || spec.halfHeight;
  const surface = world.surfaceAtPosition(world.spawn);
  const startDir = world.spawn.clone().normalize();
  const player = {
    spec,
    object,
    halfHeight,
    quaternion: object.quaternion,
    fuel: spec.fuelMax,
    speed: 0,
    throttle: 0,
    pitchInput: 0,
    rollInput: 0,
    yawInput: 0,
    verticalSpeed: 0,
    engineOn: true,
    onGround: true,
    airborne: false,
    crashed: false,
    crashTime: 0,
    crashReason: '',
    vtol: false,
    vtolBlend: 0,
    nozzleAngle: 0,
    autoTakeoff: null,
    missiles: spec.missiles,
    missileCooldown: 0,
    altitude: 0,
    bank: 0,
    heading: 0,
    gForce: 1,
    distanceTravelled: 0,
    lastPos: new THREE.Vector3(),
    started: false,
    // ---- 起落架 / 反桨（地面模式）状态机 ----
    gearDeployed: false,     // 任务三：按下右下角按钮放下起落架
    gearShown: 0,            // 0..1 伸出动画进度
    reverseActive: false,    // 任务二：地面模式下螺旋桨反转推空气向前减速
    reverseCrashed: false    // 空中开反桨 → 垂直低头失控坠毁标记
  };

  object.position.copy(startDir).multiplyScalar(surface.h + halfHeight + 0.14);
  object.quaternion.copy(world.spawnQuat);
  object.name = 'player';
  scene.add(object);
  player.lastPos.copy(object.position);
  return player;
}

export function placePlayerAtSpawn(player, world) {
  const surface = world.surfaceAtPosition(world.spawn);
  const dir = world.spawn.clone().normalize();
  player.object.position.copy(dir).multiplyScalar(surface.h + player.halfHeight + 0.14);
  player.object.quaternion.copy(world.spawnQuat);
  player.speed = 0;
  player.throttle = 0;
  player.verticalSpeed = 0;
  player.engineOn = true;
  player.onGround = true;
  player.airborne = false;
  player.crashed = false;
  player.vtol = false;
  player.vtolBlend = 0;
  player.nozzleAngle = 0;
  player.autoTakeoff = null;
  player.fuel = player.spec.fuelMax;
  player.missiles = player.spec.missiles;
  player.missileCooldown = 0;
  player.gearDeployed = false;
  player.gearShown = 0;
  player.reverseActive = false;
  player.reverseCrashed = false;
  player.lastPos.copy(player.object.position);
}

export function toggleVTOL(player) {
  if (!player.spec.vtol || player.crashed) return false;
  player.vtol = !player.vtol;
  if (player.vtol && player.speed > 70) player.speed = Math.max(45, player.speed * 0.72);
  if (!player.vtol && player.altitude > 2) {
    player.speed = Math.max(player.speed, 28);
    player.onGround = false;
    player.airborne = true;
  }
  return player.vtol;
}

// ---- 起落架 / 反桨（地面模式）----

// 任务三：非战斗机可放下/收起起落架。空中也能放（这是解锁反桨的前提）。
export function toggleGear(player, callbacks = {}) {
  if (!player.spec.gearable || player.crashed) return false;
  player.gearDeployed = !player.gearDeployed;
  if (player.gearDeployed) {
    callbacks.onGear?.(true);
  } else {
    // 收轮时若正开着反桨，一并关闭
    if (player.reverseActive) player.reverseActive = false;
    callbacks.onGear?.(false);
  }
  return player.gearDeployed;
}

// 强制机头垂直向下、滚转清零（用户要求：只低头，不翻滚）
// three.js 约定机头本地朝 -Z；物体世界 forward = M·(0,0,-1) = -(矩阵第三列 Z)。
// 要让 forward = 垂直向下(-localUp)，需 Z 列 = +localUp，且基必须右手正交(det=+1)：X×Y=Z。
function forceNoseDown(player, world) {
  const pos = player.object.position;
  const q = player.object.quaternion;
  const localUp = pos.clone().normalize();
  // 水平右向：优先用地理东向去掉竖直分量；退化时退回机体右向
  let right = world.basisAt(pos).east.clone();
  right.addScaledVector(localUp, -right.dot(localUp));
  if (right.lengthSq() < 1e-6) {
    right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    right.addScaledVector(localUp, -right.dot(localUp));
  }
  right.normalize();
  // 右手正交基：X=right, Y=? , Z=localUp，满足 X×Y=Z → Y = Z×X = localUp×right
  const yAxis = new THREE.Vector3().crossVectors(localUp, right).normalize();
  const zAxis = localUp.clone();                       // 第三列 = 朝上 → forward=-Z=向下 ✓
  const m = new THREE.Matrix4().makeBasis(right, yAxis, zAxis);
  q.setFromRotationMatrix(m);
}

/**
 * 任务二：切换反桨（地面模式）。
 * 返回 {ok, crashed, reason}
 * - 未放起落架 → 拒绝（游戏检测你在空中，不能解锁反桨）
 * - 在地面且已放起落架 → 开启反桨，螺旋桨反转把空气向前推，飞机减速
 * - 在空中开反桨 → 立即机头垂直向下失控坠毁（不翻滚）
 */
export function toggleReverse(player, world, callbacks = {}) {
  if (!player.spec.gearable || player.crashed) return { ok: false, crashed: false, reason: 'locked' };
  if (!player.gearDeployed) return { ok: false, crashed: false, reason: 'no-gear' };
  const airborneNow = !player.onGround && player.altitude > 1.2;
  if (airborneNow) {
    // —— 空中打开地面模式/反桨：立刻垂直低头失控坠机 ——
    player.reverseActive = true;
    player.reverseCrashed = true;
    forceNoseDown(player, world);
    fail(player, 'reverse-crash', callbacks);
    return { ok: false, crashed: true, reason: 'crash' };
  }
  player.reverseActive = !player.reverseActive;
  callbacks.onReverse?.(player.reverseActive);
  return { ok: true, crashed: false, reason: player.reverseActive ? 'on' : 'off' };
}

export function startAutoTakeoff(player) {
  if (player.crashed || !player.onGround || player.autoTakeoff) return false;
  if (!player.spec.autoTakeoff) return false;
  if (player.throttle < 0.95) return false;
  if (player.spec.vtol && player.vtol) {
    player.autoTakeoff = { t: 0, duration: 0.9, vtol: true, ...player.spec.autoTakeoff };
    return true;
  }
  player.autoTakeoff = { t: 0, ...player.spec.autoTakeoff };
  return true;
}

function fail(player, reason, callbacks) {
  if (player.crashed) return;
  player.crashed = true;
  player.crashTime = 0;
  player.crashReason = reason;
  player.engineOn = false;
  callbacks.onCrash?.(reason);
}

function updateVisuals(player, dt, input) {
  const ud = player.object.userData;
  if (ud.propellers) {
    // 反桨时螺旋桨反向高速旋转（把空气向前推），平时随油门"呼呼转"
    const dir = player.reverseActive ? -1 : 1;
    const spin = dt * dir * (player.engineOn ? 8 + player.throttle * 34 : 0);
    for (const p of ud.propellers) p.rotation.z += spin;
  } else if (ud.propeller) {
    const dir = player.reverseActive ? -1 : 1;
    ud.propeller.rotation.z += dt * dir * (player.engineOn ? 8 + player.throttle * 34 : 0);
  }
  if (ud.gearGroup) {
    // 起落架伸出/收起动画
    const target = player.gearDeployed ? 1 : 0;
    player.gearShown = damp(player.gearShown, target, 6, dt);
    const s = Math.max(0.001, player.gearShown);
    ud.gearGroup.visible = player.gearShown > 0.02;
    ud.gearGroup.scale.setScalar(s);
  }
  if (ud.elevators) {
    const p = clamp(player.pitchInput, -1, 1);
    for (const e of ud.elevators) e.rotation.x = damp(e.rotation.x, -p * 0.3, 10, dt);
  }
  if (ud.afterburner) {
    const on = player.engineOn && player.throttle > 0.65 && !player.vtol;
    ud.afterburner.material.opacity = damp(ud.afterburner.material.opacity, on ? 0.85 : 0, 8, dt);
    ud.afterburner.scale.setScalar(1 + Math.sin(performance.now() * 0.03) * 0.08 + player.throttle * 0.25);
  }
  if (ud.nozzlePivot) ud.nozzlePivot.rotation.x = player.nozzleAngle;
  const vt = player.vtolBlend;
  if (ud.liftFanBlades) ud.liftFanBlades.rotation.y += dt * vt * 24;
  if (ud.wingFans) for (const w of ud.wingFans) w.rotation.y += dt * vt * 26;
  if (ud.vtolGlow) ud.vtolGlow.material.opacity = vt * 0.7;
  if (ud.missileGroup) ud.missileGroup.visible = player.missiles > 0;
}

export function updatePlayer(player, input, world, dt, callbacks = {}) {
  if (player.crashed) {
    player.crashTime += dt;
    return;
  }
  const spec = player.spec;
  const obj = player.object;
  const pos = obj.position;
  const q = obj.quaternion;

  player.throttle = clamp(input.throttle ?? player.throttle, 0, 1);
  player.pitchInput = clamp(input.pitch ?? 0, -1, 1);
  player.rollInput = clamp(input.roll ?? 0, -1, 1);
  player.yawInput = clamp(input.yaw ?? 0, -1, 1);

  // 燃油
  if (player.engineOn) {
    player.fuel -= spec.fuelBurn * (0.32 + 0.68 * player.throttle + (player.vtol ? 0.3 : 0)) * dt;
    if (player.fuel <= 0) {
      player.fuel = 0;
      player.engineOn = false;
      callbacks.onFuelOut?.();
    }
  }

  // VTOL 过渡与喷管
  const vtolTarget = player.vtol ? 1 : 0;
  player.vtolBlend = damp(player.vtolBlend, vtolTarget, 3.2, dt);
  let nozzleTarget = player.vtol ? Math.PI / 2 : 0;
  if (player.autoTakeoff?.short && player.autoTakeoff.t < 0.85) nozzleTarget = Math.PI / 4;
  player.nozzleAngle = damp(player.nozzleAngle, nozzleTarget, 2.6, dt);

  let localUp = pos.clone().normalize();
  let groundR = groundRadius(player, world, pos);
  const wasOnGround = player.onGround;
  let turn = 0;

  // 自动起飞序列
  if (player.autoTakeoff) {
    player.autoTakeoff.t += dt;
    player.throttle = 1;
    player.started = true;
    localUp = pos.clone().normalize();
    if (player.autoTakeoff.vtol) {
      if (player.autoTakeoff.t > 0.45) {
        player.onGround = false;
        player.airborne = true;
        const oldLen = pos.length();
        pos.copy(localUp).multiplyScalar(oldLen + 11 * dt);
        levelOrientation(pos, q, world, dt, 5);
      }
    } else {
      const avg = player.autoTakeoff.runway / Math.max(0.4, player.autoTakeoff.duration);
      player.speed = Math.max(player.speed, avg);
      const g = groundRadius(player, world, pos);
      moveOnGlobe(pos, q, avg * dt, 0, g);
      localUp = pos.clone().normalize();
      levelOrientation(pos, q, world, dt, 5);
    }
    if (player.autoTakeoff.t >= player.autoTakeoff.duration) {
      player.onGround = false;
      player.airborne = true;
      const short = player.autoTakeoff.short;
      player.autoTakeoff = null;
      if (!short && spec.category === 'fighter' && !player.vtol) {
        player.speed = Math.max(player.speed, spec.takeoffSpeed * 1.2);
      }
      localUp = pos.clone().normalize();
      q.multiply(qAxis(LOCAL_X, 0.11));
      const r = Math.max(groundRadius(player, world, pos) + 0.9, pos.length());
      pos.copy(localUp).multiplyScalar(r);
      callbacks.onTakeoff?.();
    }
  }

  if (player.vtolBlend > 0.55 && !player.autoTakeoff) {
    // ---------- VTOL 悬停 ----------
    localUp = pos.clone().normalize();
    // 先保持水平，再按输入绕当地上方向偏航
    levelOrientation(pos, q, world, dt, 4.5);
    if (Math.abs(player.yawInput) > 0.02) {
      q.premultiply(qAxis(localUp, -player.yawInput * 1.35 * dt));
    }
    player.speed = damp(player.speed, 0, 2.4, dt);

    const right = rightOf(q).addScaledVector(localUp, -rightOf(q).dot(localUp)).normalize();
    const vertical = player.pitchInput * 13.5;
    const lateral = player.rollInput * 11;
    player.verticalSpeed = damp(player.verticalSpeed, vertical, 5, dt);
    const r = pos.length() + player.verticalSpeed * dt;
    pos.copy(localUp).multiplyScalar(r).addScaledVector(right, lateral * dt);
    // 侧移后重新贴回球面半径
    const r2 = pos.length();
    const dir2 = pos.clone().normalize();
    pos.copy(dir2).multiplyScalar(r2);
    const transport = new THREE.Quaternion().setFromUnitVectors(localUp, dir2);
    q.premultiply(transport);

    const g = groundRadius(player, world, pos);
    if (pos.length() > g + 0.35) {
      player.onGround = false;
      player.airborne = true;
    }
    if (pos.length() <= g) {
      pos.copy(pos.clone().normalize()).multiplyScalar(g);
      player.verticalSpeed = Math.max(0, player.verticalSpeed);
      player.onGround = true;
      player.airborne = false;
    }
  } else if (player.onGround && !player.autoTakeoff) {
    // ---------- 地面滑跑 ----------
    localUp = pos.clone().normalize();
    const speedTarget = player.engineOn && !player.reverseActive
      ? player.throttle * Math.min(spec.maxSpeed, spec.takeoffSpeed * 1.45)
      : 0;
    // 反桨（地面模式）：螺旋桨把空气向前推，飞机快速减速直到停下
    const rate = player.reverseActive ? 3.2 : (player.throttle > 0.02 ? (spec.category === 'fighter' ? 1.9 : 0.8) : 2.4);
    player.speed = damp(player.speed, speedTarget, rate, dt);
    player.verticalSpeed = 0;

    const steer = (player.rollInput * 0.55 + player.yawInput * 0.4) * clamp(player.speed / 18, 0, 1);
    levelOrientation(pos, q, world, dt, 5, steer * dt);
    groundR = groundRadius(player, world, pos);
    const oldLen = pos.length();
    pos.copy(pos.clone().normalize()).multiplyScalar(damp(oldLen, groundR, 18, dt));

    if (player.speed >= spec.takeoffSpeed && player.pitchInput > 0.28) {
      player.onGround = false;
      player.airborne = true;
      q.multiply(qAxis(LOCAL_X, 0.14));
      pos.copy(pos.clone().normalize()).multiplyScalar(groundR + 0.65);
      callbacks.onTakeoff?.();
    }
  } else if (!player.autoTakeoff) {
    // ---------- 空中飞行 ----------
    localUp = pos.clone().normalize();
    const authority = clamp(player.speed / (spec.stall * 1.55), 0.12, 1);
    const pitch = player.pitchInput * spec.pitchRate * authority;
    q.multiply(qAxis(LOCAL_X, pitch * dt));

    // 横滚：客机限制倾斜角，其他机型可连续翻滚
    let bank = bankAngle(q, localUp);
    if (spec.bankLimit != null) {
      let target = clamp(bank + player.rollInput * 0.85, -spec.bankLimit, spec.bankLimit);
      if (Math.abs(player.rollInput) < 0.04) target = 0;
      const diff = wrapAngle(target - bank);
      q.multiply(qAxis(LOCAL_Z, clamp(diff, -2.2, 2.2) * Math.min(1, dt * 4.6)));
    } else {
      q.multiply(qAxis(LOCAL_Z, player.rollInput * spec.rollRate * dt));
      if (Math.abs(player.rollInput) < 0.03 && spec.autoLevel > 0) {
        bank = wrapAngle(bankAngle(q, localUp));
        q.multiply(qAxis(LOCAL_Z, -bank * Math.min(0.95, spec.autoLevel * dt)));
      }
    }
    if (Math.abs(player.yawInput) > 0.02) {
      q.multiply(qAxis(LOCAL_Y, player.yawInput * 0.42 * dt));
    }

    // 协调转弯：绕当地上方向
    bank = bankAngle(q, localUp);
    turn = (9.8 / Math.max(player.speed, 24)) * Math.tan(clamp(bank, -1.32, 1.32));
    turn = clamp(turn, -spec.maxTurn, spec.maxTurn);
    q.premultiply(qAxis(localUp, turn * dt));

    // 速度
    const target = player.engineOn ? player.throttle * spec.maxSpeed : 0;
    const rate = target > player.speed ? (spec.category === 'fighter' ? 1.7 : spec.category === 'airliner' ? 0.45 : 0.8) : 1.0;
    player.speed = damp(player.speed, target, rate, dt);

    const forward = forwardOf(q);
    const climbDot = forward.dot(localUp);
    const stallSink = Math.max(0, spec.stall - player.speed) * 0.6;
    const engineSink = player.engineOn ? 0 : 5;
    let vertical = climbDot * player.speed - stallSink - engineSink;
    vertical -= Math.abs(turn) * player.speed * 0.055;

    // 缓慢回正（螺旋桨/客机）
    if (spec.autoLevel > 0 && Math.abs(player.rollInput) < 0.03 && player.speed > spec.stall) {
      const b = wrapAngle(bankAngle(q, localUp));
      q.multiply(qAxis(LOCAL_Z, -b * Math.min(0.9, spec.autoLevel * 0.35 * dt)));
    }

    // 重力：油尽或失速时更明显
    if (!player.engineOn) {
      const down = 6 + Math.max(0, spec.stall - player.speed) * 0.9;
      vertical = Math.min(vertical, -down);
    }
    player.verticalSpeed = vertical;

    const horizontalSpeed = Math.sqrt(Math.max(0, 1 - climbDot * climbDot)) * player.speed;
    const oldR = pos.length();
    moveOnGlobe(pos, q, horizontalSpeed * dt, vertical * dt, oldR);

    // 地面/水面碰撞（按球心半径判断）
    localUp = pos.clone().normalize();
    const groundNow = world.surfaceAtPosition(pos);
    const gy = groundNow.h + player.halfHeight + 0.12;
    if (pos.length() <= gy + 0.05) {
      const hard = player.speed > 46 || Math.abs(bankAngle(q, localUp)) > 0.6 || player.verticalSpeed < -14;
      if (groundNow.type === 'water') {
        pos.copy(localUp).multiplyScalar(gy);
        fail(player, 'water', callbacks);
      } else if (hard) {
        pos.copy(localUp).multiplyScalar(gy);
        fail(player, 'crash', callbacks);
      } else {
        pos.copy(localUp).multiplyScalar(gy);
        player.onGround = true;
        player.airborne = false;
        player.verticalSpeed = 0;
        player.speed = Math.min(player.speed, 42);
        levelOrientation(pos, q, world, dt, 8);
        callbacks.onLand?.();
      }
    }
    // 球面没有边界：一直飞会绕地球一圈回到原地
  }

  if (player.vtolBlend <= 0.55 && !player.onGround) player.airborne = true;
  if (wasOnGround && !player.onGround) player.started = true;

  const groundNow = world.surfaceAtPosition(pos);
  player.altitude = pos.length() - (groundNow.h + player.halfHeight);
  player.bank = bankAngle(q, pos.clone().normalize());
  player.heading = ((headingOf(pos, q, world) * 180 / Math.PI) + 360) % 360;
  player.gForce = 1 + Math.abs(turn) * Math.max(player.speed, 20) / 9.8 * 0.25;
  player.distanceTravelled += pos.distanceTo(player.lastPos);
  player.lastPos.copy(pos);

  updateVisuals(player, dt, input);
}

export function playerHUD(player) {
  const fuelPct = Math.max(0, Math.min(100, player.fuel));
  const burn = player.spec.fuelBurn * (0.32 + 0.68 * player.throttle);
  const minutes = burn > 0.0001 ? fuelPct / (burn * 60) : 0;
  return {
    altitude: Math.max(0, player.altitude),
    speed: player.speed,
    throttle: player.throttle,
    fuel: fuelPct,
    minutes,
    bank: (player.bank * 180) / Math.PI,
    heading: player.heading,
    verticalSpeed: player.verticalSpeed,
    vtol: player.vtol,
    vtolBlend: player.vtolBlend,
    onGround: player.onGround,
    crashed: player.crashed,
    missiles: player.missiles,
    autoTakeoff: !!player.autoTakeoff,
    engineOn: player.engineOn,
    canToggleGear: !!player.spec.gearable,
    gearDeployed: player.gearDeployed,
    reverseUnlocked: player.gearDeployed && !player.crashed,
    reverseActive: player.reverseActive
  };
}
