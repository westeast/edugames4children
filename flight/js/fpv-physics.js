// FPV uses body +Y for thrust, -Z forward, +X right. All distances are metres.
import * as THREE from 'three';
import { state, CHUNK_SIZE, CHUNK_RES } from './config.js';
import { getTerrainHeight, chunkObjects, mapState } from './maps/map-base.js';

const G = 9.81, CLEARANCE = 0.35, MAX_TILT = THREE.MathUtils.degToRad(40);
const attitude = new THREE.Quaternion(), delta = new THREE.Quaternion();
const up = new THREE.Vector3(), axis = new THREE.Vector3();
const angles = new THREE.Euler(0, 0, 0, 'YXZ');
const bounds = new WeakMap();
let heading = 0;

// Use the same diagonal as the two rendered PlaneGeometry triangles in each
// mountain grid cell. The original noise can vary by metres between vertices.
export function ground(x, z) {
  if (mapState.currentMap?.getMapInfo?.().type !== 'mountain') return getTerrainHeight(x, z);
  const size = CHUNK_SIZE / CHUNK_RES;
  const x0 = Math.floor(x / size) * size, z0 = Math.floor(z / size) * size;
  const a = (x - x0) / size, b = (z - z0) / size;
  const hx = getTerrainHeight(x0 + size, z0), hz = getTerrainHeight(x0, z0 + size);
  if (a + b <= 1) return a * hx + b * hz + (1 - a - b) * getTerrainHeight(x0, z0);
  return (1 - b) * hx + (1 - a) * hz + (a + b - 1) * getTerrainHeight(x0 + size, z0 + size);
}

function hitsScenery(pos) {
  if (!chunkObjects.size) return false;
  // Mountain objects are static. Keep per-mesh bounds so that the tree trunk
  // and crown do not occupy the entire bounding box of the tree.
  const cx = Math.round(pos.x / CHUNK_SIZE), cz = Math.round(pos.z / CHUNK_SIZE);
  for (let x = cx - 1; x <= cx + 1; x++) {
    for (let z = cz - 1; z <= cz + 1; z++) {
      const objects = chunkObjects.get(x + ',' + z);
      if (!objects) continue;
      for (const object of objects) {
        if (object.geometry?.type === 'CircleGeometry') {
          const p = object.position;
          if (pos.y <= p.y && Math.hypot(p.x - pos.x, p.z - pos.z) <= object.geometry.parameters.radius) return true;
          continue;
        }
        let boxes = bounds.get(object);
        if (!boxes) {
          object.updateMatrixWorld(true);
          boxes = (object.isGroup ? object.children : [object]).map(mesh =>
            new THREE.Box3().setFromObject(mesh).expandByScalar(0.18));
          bounds.set(object, boxes);
        }
        for (const box of boxes) if (box.containsPoint(pos)) return true;
      }
    }
  }
  return false;
}

// Borrowed reference; callers should use camera.quaternion.copy(...).
export function getFpvQuaternion() {
  return attitude;
}

export function resetFpv() {
  attitude.identity();
  heading = state.dronePitch = state.droneRoll = state.droneYaw = 0;
  state.dronePos.set(0, ground(0, 0) + CLEARANCE, 0);
  state.homePos.copy(state.dronePos);
  state.droneVel.set(0, 0, 0);
  state.isLanded = true;
  state.isCrashed = false;
  state.totalDist = state.impactSpeed = state.propSpeed = 0;
}

function rotate(dt, pitch, roll, yaw, mode) {
  if (mode === 'acro') {
    // Body rates, not Euler increments. Pitch and roll reach 360°/s, yaw 180°/s.
    axis.set(pitch * 2, yaw, roll * 2);
    const rate = axis.length();
    if (rate) attitude.multiply(delta.setFromAxisAngle(axis.divideScalar(rate), rate * Math.PI * dt)).normalize();
    heading = angles.setFromQuaternion(attitude).y;
  } else {
    heading += yaw * Math.PI * dt;
    const tilt = MAX_TILT / Math.max(1, Math.hypot(pitch, roll));
    delta.setFromEuler(angles.set(pitch * tilt, heading, roll * tilt));
    attitude.slerp(delta, 1 - Math.exp(-10 * dt));
  }
  angles.setFromQuaternion(attitude);
  state.dronePitch = angles.x;
  state.droneYaw = angles.y;
  state.droneRoll = angles.z;
}

function crash() {
  state.impactSpeed = state.droneVel.length();
  state.isCrashed = true;
  state.propSpeed = 0;
  return true;
}

export function stepFpv(dt, input, mode) {
  if (state.isCrashed || !(dt > 0)) return state.isCrashed;
  const { dronePos: pos, droneVel: vel } = state;
  const clamp = THREE.MathUtils.clamp;
  const throttle = clamp(input.throttle || 0, 0, 1);
  const pitch = clamp(input.pitch || 0, -1, 1);
  const roll = clamp(input.roll || 0, -1, 1);
  const yaw = clamp(input.yaw || 0, -1, 1);
  state.propSpeed = 50 * Math.sqrt(throttle);
  if (state.isLanded && throttle <= 0.5) return false;

  // Limit catch-up after a suspended tab. Small steps keep ground contacts
  // stable even when rendering slows down.
  dt = Math.min(dt, 0.1);
  const steps = Math.ceil(dt * 120), h = dt / steps;
  for (let i = 0; i < steps; i++) {
    rotate(h, pitch, roll, yaw, mode);
    up.set(0, 1, 0).applyQuaternion(attitude);
    vel.addScaledVector(up, 2 * G * throttle * h);
    vel.y -= G * h;
    vel.multiplyScalar(Math.exp(-(0.16 + 0.018 * vel.length()) * h));
    pos.addScaledVector(vel, h);
    state.totalDist += vel.length() * h;
    if (pos.y > 500) {
      pos.y = 500;
      vel.y = Math.min(0, vel.y);
    }
    if (hitsScenery(pos)) return crash();
    const floor = ground(pos.x, pos.z) + CLEARANCE;
    if (pos.y <= floor) {
      pos.y = floor;
      if (vel.y < -4 || Math.hypot(vel.x, vel.z) > 5 || up.y < Math.cos(MAX_TILT)) return crash();
      vel.set(0, 0, 0);
      state.isLanded = true;
      state.dronePitch = state.droneRoll = 0;
      heading = state.droneYaw;
      attitude.setFromEuler(angles.set(0, heading, 0));
      break;
    }
    state.isLanded = false;
  }
  return false;
}
