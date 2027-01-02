// Temple Run - Power-up System with Real GLB Models

const B = window.BABYLON;

import { TRACK, POWERUP, POWERUP_TYPE, POWER_MODES, GAME_PHASE, state } from './config.js';
import { clearActions } from './controls.js';
import { ObjectPool } from './utils.js';
import { playPowerupCollect } from './audio.js';
import { getWorldPositionAt, getWorldHeadingAt } from './track.js';

let scene = null;
let powerupPool = null;
let powerupTemplates = {};
let powerupMaterials = {};

// GLB model paths
const POWERUP_MODELS = {
    [POWERUP_TYPE.SHIELD]: 'assets/objects/pickups/pickupShield.glb',
    [POWERUP_TYPE.BOOST]: 'assets/objects/pickups/pickupBoost.glb',
    [POWERUP_TYPE.MAGNET]: 'assets/objects/pickups/pickupVacuum.glb',
};

// Each ring has a continuous hue gradient and a luminous rim. The lightning
// and rings face the runner, even on roads turned through 90 degrees.
function createBadge(type) {
    const texture = new B.DynamicTexture(type+'Badge', 256, scene, true);
    const ctx = texture.getContext();
    ctx.translate(128,128);
    const rainbow = type===POWERUP_TYPE.ALL;
    const color = rainbow ? ctx.createConicGradient(0,0,0) : '#168aff';
    if (rainbow) {
        for(let i=0;i<=12;i++) color.addColorStop(i/12,'hsl('+i*30+',100%,60%)');
    }
    ctx.shadowColor = rainbow ? '#ffdd66' : '#32afff';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#081f55';
    ctx.beginPath();
    ctx.arc(0,0,104,0,Math.PI*2);
    ctx.fill();
    for (const radius of rainbow ? [96,49] : [100]) {
        ctx.beginPath();
        ctx.arc(0,0,radius,0,Math.PI*2);
        ctx.strokeStyle = 'white';
        ctx.lineWidth = 28;
        ctx.stroke();
        ctx.strokeStyle = color;
        ctx.lineWidth = 21;
        ctx.stroke();
    }
    if (!rainbow) {
        ctx.beginPath();
        ctx.moveTo(42,-85);
        for(const [x,y] of [[-63,9],[-12,9],[-42,85],[63,-9],[12,-9]]) ctx.lineTo(x,y);
        ctx.closePath();
        ctx.fillStyle = '#29baff';
        ctx.fill();
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#c4f9ff';
        ctx.stroke();
    }
    texture.hasAlpha = true;
    texture.update();
    const badge = B.MeshBuilder.CreatePlane(type+'Badge',{size:1.17},scene);
    const mat = badge.material = new B.StandardMaterial(type+'Glow',scene);
    mat.diffuseTexture = texture;
    mat.useAlphaFromDiffuseTexture = true;
    mat.disableLighting = true;
    mat.emissiveColor = B.Color3.White();
    mat.backFaceCulling = false;
    badge.isPickable = false;
    badge.setEnabled(false);
    return badge;
}

let chooser;
function initChoice() {
    chooser = document.getElementById('powerChoice');
    chooser.oncancel = event=>event.preventDefault();
    const options = document.getElementById('powerOptions');
    for (const [type,mode] of Object.entries(POWER_MODES)) {
        if (type===POWERUP_TYPE.ALL) continue;
        const button = document.createElement('button');
        button.dataset.mode = type;
        button.style.setProperty('--tint',mode.color);
        button.innerHTML = '<b>'+mode.name+'</b><small>'+mode.effect+'</small>';
        button.onclick = ()=>{
            if (state.gamePhase!==GAME_PHASE.CHOOSING) return;
            chooser.close();
            activatePowerup(type);
            clearActions();
            state.lastTime = performance.now();
            state.gamePhase = GAME_PHASE.PLAYING;
        };
        options.append(button);
    }
}

// === Load Power-up GLB Models ===
export async function loadPowerupModels(sceneRef) {
    scene = sceneRef;

    for (const [type, path] of Object.entries(POWERUP_MODELS)) {
        try {
            const result = await B.SceneLoader.ImportMeshAsync(
                null,
                '',
                path,
                scene
            );

            // Keep the glTF hierarchy, including its authored child transforms.
            const root = result.meshes[0];
            root.setEnabled(false);
            for (const mesh of result.meshes) {
                mesh.isPickable = false;
                if (/shadow/i.test(mesh.name)) mesh.isVisible = false;
            }
            powerupTemplates[type] = root;
        } catch (e) {
            console.warn('Failed to load powerup GLB:', path, e.message);
            // Fallback to procedural
            powerupTemplates[type] = null;
        }
    }

    initPowerups(sceneRef);
}

function createFallbackMaterials() {
    powerupMaterials[POWERUP_TYPE.SHIELD] = new B.StandardMaterial('shieldMat', scene);
    powerupMaterials[POWERUP_TYPE.SHIELD].diffuseColor = new B.Color3(0.2, 0.6, 1.0);
    powerupMaterials[POWERUP_TYPE.SHIELD].emissiveColor = new B.Color3(0.1, 0.3, 0.5);

    powerupMaterials[POWERUP_TYPE.BOOST] = new B.StandardMaterial('boostMat', scene);
    powerupMaterials[POWERUP_TYPE.BOOST].diffuseColor = new B.Color3(1.0, 0.3, 0.0);
    powerupMaterials[POWERUP_TYPE.BOOST].emissiveColor = new B.Color3(0.5, 0.15, 0.0);

    powerupMaterials[POWERUP_TYPE.MAGNET] = new B.StandardMaterial('magnetMat', scene);
    powerupMaterials[POWERUP_TYPE.MAGNET].diffuseColor = new B.Color3(0.8, 0.0, 0.8);
    powerupMaterials[POWERUP_TYPE.MAGNET].emissiveColor = new B.Color3(0.4, 0.0, 0.4);
}

function createPowerupFallback() {
    const root = new B.TransformNode('powerupRoot', scene);
    const mesh = B.MeshBuilder.CreatePolyhedron('powerupMesh', { type: 1, size: 0.3 }, scene);
    mesh.parent = root;
    mesh.isPickable = false;
    mesh.position.y = 1.0;

    root._fallbackMesh = mesh;
    root._model = null;
    root._type = null;
    root._trackDist = 0;   // along-track distance (FIX A7/A8)
    root._lane = 0;        // lane offset
    root._pieceAngle = 0;
    root._collected = false;
    root.setEnabled(false);

    return root;
}

function resetPowerup(pu) {
    pu.setEnabled(false);
    pu._collected = false;
    pu._type = null;

    pu._model?.dispose();
    pu._model = null;
}

// === Initialize Power-up System (Legacy) ===
export function initPowerups(sceneRef) {
    if (scene === sceneRef && powerupPool) return;
    scene = sceneRef;
    createFallbackMaterials();
    initChoice();
    for(const type of [POWERUP_TYPE.ALL, POWERUP_TYPE.SUPER]) {
        powerupTemplates[type] = createBadge(type);
    }

    powerupPool = new ObjectPool(
        () => createPowerupFallback(),
        (pu) => resetPowerup(pu),
        10
    );
}

// === Convert track-relative (dist, lane) to world position ===
// FIX(D-14): Use path-aware getWorldPositionAt/getWorldHeadingAt instead of straight-line assumption.
function trackToWorld(trackDist, lane, angle) {
    const pos = getWorldPositionAt(trackDist);
    const heading = getWorldHeadingAt(trackDist);
    const laneOffset = lane * TRACK.LANE_WIDTH;
    // Lateral direction perpendicular to heading: (cos(heading), -sin(heading))
    return {
        y: pos.y,
        x: pos.x + Math.cos(heading) * laneOffset,
        z: pos.z - Math.sin(heading) * laneOffset,
    };
}

// === Spawn Power-up for a Track Piece ===
export function spawnPowerupForPiece(piece, sceneRef) {
    if (!powerupPool) initPowerups(sceneRef);
    // A pickup every four 24 m sections, skipping bends.
    if (state.distanceSinceLastPowerup < POWERUP.SPAWN_MIN_DISTANCE) return;
    const cycle = [POWERUP_TYPE.ALL, POWERUP_TYPE.SUPER, POWERUP_TYPE.SHIELD,
        POWERUP_TYPE.BOOST, POWERUP_TYPE.MAGNET];
    const type = cycle[state.pickupIndex++ % cycle.length];

    const pu = powerupPool.acquire();
    pu.setEnabled(true);
    pu._type = type;
    pu._collected = false;

    const lane = type===POWERUP_TYPE.ALL ? 0 : Math.floor(Math.random() * 3) - 1;
    const trackDist = piece._pieceZ + 4;

    // Use the piece's own track angle (not global state.trackAngle)
    const pieceAngle = piece._trackAngle || 0;

    // Store track-relative coordinates (FIX A7)
    pu._trackDist = trackDist;
    pu._lane = lane;
    pu._pieceAngle = pieceAngle;

    // Convert to world position for rendering
    const world = trackToWorld(trackDist, lane, pieceAngle);
    pu._groundY = world.y;
    pu.position.set(world.x, world.y, world.z);
    pu.rotation.y = pieceAngle;

    const template = powerupTemplates[type];
    pu._fallbackMesh.setEnabled(!template);
    if (type===POWERUP_TYPE.ALL || type===POWERUP_TYPE.SUPER) {
        pu._model = template.clone(type+'Pickup',pu);
        pu._model.position.y = 1;
        pu._model.setEnabled(true);
    } else if (template) {
        const model = template.clone(type + 'Pickup', null);
        model.setEnabled(true);
        // Normalize the pickup size independently of the GLB's authored scale.
        const { min, max } = model.getHierarchyBoundingVectors(true, mesh => mesh.isVisible);
        const size = max.subtract(min);
        const scale = .9 / Math.max(size.x, size.y, size.z, .001);
        model.scaling.scaleInPlace(scale);
        model.position.copyFrom(min.add(max).scale(-.5 * scale));
        model.position.y += 1;
        model.parent = pu;
        pu._model = model;
    } else {
        pu._fallbackMesh.material = powerupMaterials[type];
    }

    state.activePowerups.push(pu);
    state.distanceSinceLastPowerup = 0;
}

// === Check Power-up Collection ===
export function checkPowerupCollection(playerBounds, gameState) {
    let collected = false;
    // FIX A7: collect in track-relative coordinates
    const playerDist = gameState.distance;
    const playerLane = gameState.playerX / TRACK.LANE_WIDTH;

    for (let i = state.activePowerups.length - 1; i >= 0; i--) {
        const pu = state.activePowerups[i];
        if (!pu.isEnabled() || pu._collected) continue;

        const dDist = playerDist - pu._trackDist;
        const dLane = (playerLane - pu._lane) * TRACK.LANE_WIDTH;
        const dist = Math.sqrt(dDist * dDist + dLane * dLane);

        if (dist < .85) {
            collected = true;
            pu._collected = true;
            activatePowerup(pu._type);
            if (gameState.soundEnabled) playPowerupCollect();

            state.activePowerups.splice(i, 1);
            powerupPool.release(pu);
            continue;
        }
    }
    return collected;
}

// === Activate a Power-up ===
function activatePowerup(type) {
    switch (type) {
        case POWERUP_TYPE.ALL:
            clearActions();
            state.gamePhase = GAME_PHASE.CHOOSING;
            chooser.showModal();
            break;
        case POWERUP_TYPE.SHIELD:
            state.shieldActive = true;
            state.shieldTimer = POWERUP.SHIELD_DURATION;
            break;
        case POWERUP_TYPE.SUPER:
        case POWERUP_TYPE.BOOST:
            state.boostActive = true;
            state.strongBoost = type===POWERUP_TYPE.SUPER;
            state.boostTimer = state.strongBoost ? POWERUP.STRONG_DURATION : POWERUP.BOOST_DURATION;
            break;
        case POWERUP_TYPE.MAGNET:
            state.magnetActive = true;
            state.magnetTimer = POWERUP.MAGNET_DURATION;
            break;
    }
}

// === Update Power-up Animations ===
export function updatePowerups(dt) {
    for (const pu of state.activePowerups) {
        if (pu._type!==POWERUP_TYPE.ALL && pu._type!==POWERUP_TYPE.SUPER) pu.rotation.y += 1.8 * dt;
        pu.position.y = pu._groundY + Math.sin(performance.now() * .003) * .12;
    }

    // Update timers
    if (state.shieldActive) {
        state.shieldTimer -= dt;
        if (state.shieldTimer <= 0) {
            state.shieldActive = false;
            state.shieldTimer = 0;
        }
    }

    if (state.boostActive) {
        state.boostTimer -= dt;
        if (state.boostTimer <= 0) {
            state.boostActive = false;
            state.strongBoost = false;
            state.boostTimer = 0;
        }
    }

    if (state.magnetActive) {
        state.magnetTimer -= dt;
        if (state.magnetTimer <= 0) {
            state.magnetActive = false;
            state.magnetTimer = 0;
        }
    }
}

// === Remove Power-ups Behind ===
export function removePowerupsBehind(zThreshold) {
    if (!powerupPool) return;
    const toRemove = state.activePowerups.filter(pu => pu._trackDist < zThreshold - TRACK.PIECE_LENGTH * 2);
    for (const pu of toRemove) {
        const idx = state.activePowerups.indexOf(pu);
        if (idx !== -1) state.activePowerups.splice(idx, 1);
        powerupPool.release(pu);
    }
}