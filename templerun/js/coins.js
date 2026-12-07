// Temple Run - Coin System

const B = window.BABYLON;

import { TRACK, COLLISION, state } from './config.js';
import { ObjectPool, randomInt } from './utils.js';
import { getWorldPositionAt, getWorldHeadingAt } from './track.js';

let scene = null;
let coinPool = null;
let coinTemplate = null;
let coinMaterial = null;

// === Initialize Coin System ===
export async function initCoins(sceneRef) {
    scene = sceneRef;

    // Try loading the coin GLB model
    try {
        const result = await B.SceneLoader.ImportMeshAsync(
            null, 'assets/objects/coins/', 'default_coin_gold.glb', scene
        );
        if (result.meshes.length > 0) {
            coinTemplate = result.meshes[0];
            // FIX(D-42): keep the template enabled so coin instances render (Babylon.js ties
            // InstancedMesh rendering to the source mesh being enabled). See trackLoader.js.
            coinTemplate.isPickable = false;
            console.log('Coin model loaded:', result.meshes.length, 'meshes');
        }
    } catch (e) {
        console.warn('Failed to load coin GLB, creating fallback:', e.message);
    }

    // Fallback coin material
    coinMaterial = new B.StandardMaterial('coinMat', scene);
    coinMaterial.diffuseColor = new B.Color3(1.0, 0.85, 0.0); // Gold
    coinMaterial.specularColor = new B.Color3(1.0, 0.9, 0.5);
    coinMaterial.emissiveColor = new B.Color3(0.3, 0.25, 0.0);

    // Coin pool
    coinPool = new ObjectPool(
        () => createCoin(),
        (coin) => resetCoin(coin),
        80
    );
}

// === Create a Coin ===
function createCoin() {
    const root = new B.TransformNode('coinRoot', scene);
    let mesh;

    if (coinTemplate) {
        // Instance the GLB model
        mesh = coinTemplate.createInstance('coinInstance');
        mesh.parent = root;
        mesh.scaling = new B.Vector3(0.5, 0.5, 0.5);
    } else {
        // Fallback: simple disc/cylinder
        mesh = B.MeshBuilder.CreateCylinder('coinMesh', {
            height: 0.08,
            diameter: 0.35,
            tessellation: 16
        }, scene);
        mesh.parent = root;
        mesh.material = coinMaterial;
    }

    mesh.isPickable = false;
    root._mesh = mesh;
    root._trackDist = 0;   // along-track distance (FIX A7: collection uses track-relative coords)
    root._lane = 0;        // lane offset (-1, 0, 1)
    root._trackY = 0;      // height above ground
    root._pieceAngle = 0;  // heading of the piece this coin belongs to
    root._collected = false;
    root.setEnabled(false);

    return root;
}

function resetCoin(coin) {
    coin.setEnabled(false);
    coin._collected = false;
    coin.scaling.set(1, 1, 1);
}

// === Convert track-relative (dist, lane) to world position ===
// FIX(D-14): Use path-aware getWorldPositionAt/getWorldHeadingAt instead of straight-line assumption.
function trackToWorld(trackDist, lane, angle) {
    const pos = getWorldPositionAt(trackDist);
    const heading = getWorldHeadingAt(trackDist);
    const laneOffset = lane * TRACK.LANE_WIDTH;
    // Lateral direction perpendicular to heading: (cos(heading), -sin(heading))
    return {
        x: pos.x + Math.cos(heading) * laneOffset,
        z: pos.z - Math.sin(heading) * laneOffset,
    };
}

// === Spawn a coin run ahead of the player ===
// FIX: coins are spawned relative to the PLAYER's current position (not the track
// piece's absolute position), so they are always reachable. Called from the game
// loop as the player advances.
export function spawnCoinRunAhead() {
    if (!scene || !coinPool) return;

    const playerDist = state.distance;

    // Decide coin pattern
    const pattern = Math.random();
    const count = randomInt(3, Math.min(TRACK.MAX_COINS_PER_RUN, 8 + state.difficultyLevel));
    const lane = randomInt(-1, 1);

    // Use the heading at the player's current position
    const pieceAngle = state.trackAngle || 0;

    // Spawn coins starting just ahead of the player
    const startDist = playerDist + 3; // 3 units ahead of player

    for (let i = 0; i < count; i++) {
        const coin = coinPool.acquire();
        coin.setEnabled(true);

        const offsetZ = i * 1.2; // Spacing between coins along the track

        let coinY = TRACK.DEFAULT_COIN_PLACEMENT_HEIGHT;
        let coinLane = lane;

        if (pattern < 0.3) {
            // Arc pattern
            const t = count > 1 ? i / (count - 1) : 0.5;
            coinY = TRACK.DEFAULT_COIN_PLACEMENT_HEIGHT + Math.sin(t * Math.PI) * TRACK.ARC_MAX_HEIGHT;
        } else if (pattern < 0.5) {
            // Zigzag pattern
            coinLane = (i % 2 === 0) ? lane : -lane;
        }

        // Store track-relative coordinates (FIX A7)
        const trackDist = startDist + offsetZ;
        coin._trackDist = trackDist;
        coin._lane = coinLane;
        coin._trackY = coinY;
        coin._pieceAngle = pieceAngle;
        coin._collected = false;

        // Convert to world position for rendering
        const world = trackToWorld(trackDist, coinLane, pieceAngle);
        coin.position.set(world.x, coinY, world.z);
        coin.rotation.y = pieceAngle;

        state.activeCoins.push(coin);
    }

    state._lastCoinRunDist = playerDist;
}

// === Check if a coin run should spawn (called each frame from game loop) ===
export function maybeSpawnCoinRun() {
    if (!scene || !coinPool) return;
    const distSinceCoinRun = state.distance - state._lastCoinRunDist;
    if (distSinceCoinRun >= TRACK.MIN_DIST_BETWEEN_COIN_RUNS && Math.random() < 0.5) {
        spawnCoinRunAhead();
    }
}

// === Spawn Coins for a Track Piece (legacy hook, now a no-op) ===
export function spawnCoinsForPiece(piece, sceneRef) {
    // Coin spawning is now driven by player position via maybeSpawnCoinRun().
    // Kept as a no-op for compatibility with track.js imports.
}

// === Check Coin Collection ===
export function checkCoinCollection(playerBounds, gameState, dt) {
    const collectRadius = gameState.magnetActive ? COLLISION.MAGNET_COLLECT_RADIUS : COLLISION.COIN_COLLECT_RADIUS;
    const magnetRadius = COLLISION.MAGNET_COLLECT_RADIUS * 1.5;

    // FIX A7: collect in track-relative coordinates (distance along track + lane),
    // not world coordinates. The player's along-track distance is state.distance.
    const playerDist = gameState.distance;
    const playerLane = gameState.playerX / TRACK.LANE_WIDTH; // fractional lane (-1..1)
    const playerY = gameState.playerY;

    const toRelease = [];

    for (let i = state.activeCoins.length - 1; i >= 0; i--) {
        const coin = state.activeCoins[i];
        if (!coin.isEnabled() || coin._collected) continue;

        // Along-track distance difference (accounts for magnet pull)
        const dDist = playerDist - coin._trackDist;
        const dLane = (playerLane - coin._lane) * TRACK.LANE_WIDTH;
        const dY = (playerY + 1.0) - coin._trackY;
        const dist = Math.sqrt(dDist * dDist + dLane * dLane + dY * dY);

        if (dist < collectRadius) {
            coin._collected = true;
            gameState.coinCollectedFlag = true; // FIX A3: sound trigger
            gameState.coins++;
            gameState.totalCoins++;

            // Remove from active list
            state.activeCoins.splice(i, 1);
            toRelease.push(coin);
            continue;
        }

        // Magnet: attract coins toward the player (FIX A7: use dt-scaled strength)
        if (gameState.magnetActive && dist < magnetRadius && dist > 0.001) {
            const attractStrength = 5.0 * (1 - dist / magnetRadius);
            // Pull along-track distance and lane toward the player
            // FIX(D-15): use dt instead of fixed 0.016 so magnet speed is frame-rate independent
            coin._trackDist += (dDist / dist) * attractStrength * dt;
            coin._lane += (dLane / dist) * attractStrength * dt / TRACK.LANE_WIDTH;

            // Update world position for rendering
            const world = trackToWorld(coin._trackDist, coin._lane, coin._pieceAngle);
            coin.position.x = world.x;
            coin.position.z = world.z;
        }
    }

    // Release collected coins back to the pool (after iteration)
    for (const coin of toRelease) {
        coinPool.release(coin);
    }

    return toRelease.length > 0;
}

// === Spin Coins (called each frame) ===
export function updateCoins(dt) {
    const spinSpeed = 3.0; // Radians per second
    for (const coin of state.activeCoins) {
        if (coin.isEnabled() && coin._mesh) {
            coin._mesh.rotation.y += spinSpeed * dt;
        }
    }
}

// === Remove Coins Behind ===
export function removeCoinsBehind(zThreshold) {
    const toRemove = state.activeCoins.filter(coin => coin._trackDist < zThreshold - TRACK.PIECE_LENGTH * 2);
    for (const coin of toRemove) {
        const idx = state.activeCoins.indexOf(coin);
        if (idx !== -1) state.activeCoins.splice(idx, 1);
        coinPool.release(coin);
    }
}