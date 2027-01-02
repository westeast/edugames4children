// Temple Run - Coin System

const B = window.BABYLON;

import { TRACK, COLLISION, state } from './config.js';
import { ObjectPool, randomInt } from './utils.js';
import { ledgeLane, getWorldPositionAt, getWorldHeadingAt } from './track.js';

let scene = null;
let coinPool = null;
let coinParts;
let lastLane = 0;
const RUN_INTERVAL = 18;

export function initCoins(sceneRef) {
    scene = sceneRef;
    // A thick amber edge and raised gold faces remain readable while spinning.
    coinParts = [
        ['rim', .48, .11, '#e27909'],
        ['face', .405, .125, '#ffce24'],
        ['seal', .225, .14, '#fff095']
    ].map(([name, diameter, height, color]) => {
        const part = B.MeshBuilder.CreateCylinder(name, {
            height, diameter, tessellation: name === 'seal' ? 4 : 24
        }, scene);
        part.material = new B.StandardMaterial(name, scene);
        part.material.diffuseColor = B.Color3.FromHexString(color);
        part.material.emissiveColor = part.material.diffuseColor.scale(.48);
        part.isVisible = false;
        return part;
    });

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
    for (const source of coinParts) {
        const part = source.createInstance('coin-' + source.name);
        part.parent = root;
        part.rotation.x = Math.PI / 2;
        part.isPickable = false;
    }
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
function trackToWorld(trackDist, lane) {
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

// === Spawn a coin run ahead of the player ===
// FIX: coins are spawned relative to the PLAYER's current position (not the track
// piece's absolute position), so they are always reachable. Called from the game
// loop as the player advances.
export function spawnCoinRunAhead() {
    if (!scene || !coinPool) return;

    const playerDist = state.distance;

    const first = state._lastCoinRunDist === 0;
    const count = first ? 7 : randomInt(5, Math.min(8, TRACK.MAX_COINS_PER_RUN));
    // One lane per run. Always pass through the middle between outer lanes.
    lastLane = first ? 0 : randomInt(Math.max(-1, lastLane-1), Math.min(1, lastLane+1));
    const startDist = playerDist + (first ? 5 : 10);

    for (let i = 0; i < count; i++) {
        const coin = coinPool.acquire();
        coin.setEnabled(true);

        const offsetZ = i * 1.2; // Spacing between coins along the track

        const coinY = .9;


        // Store track-relative coordinates (FIX A7)
        const trackDist = startDist + offsetZ;
        const coinLane = ledgeLane(trackDist) || lastLane;
        coin._trackDist = trackDist;
        coin._lane = coinLane;
        coin._trackY = coinY;
        coin._pieceAngle = getWorldHeadingAt(trackDist);
        coin._collected = false;

        // Convert to world position for rendering
        const world = trackToWorld(trackDist, coinLane);
        coin.position.set(world.x, world.y + coinY, world.z);
        coin.rotation.y = coin._pieceAngle + i * .17;

        state.activeCoins.push(coin);
    }

    state._lastCoinRunDist = Math.max(.001, playerDist);
}

// === Check if a coin run should spawn (called each frame from game loop) ===
export function maybeSpawnCoinRun() {
    if (!scene || !coinPool) return;
    const distSinceCoinRun = state.distance - state._lastCoinRunDist;
    if (state._lastCoinRunDist === 0 || distSinceCoinRun >= RUN_INTERVAL) {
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

        if (dist < collectRadius && (gameState.magnetActive || Math.abs(dLane) < TRACK.LANE_WIDTH * .6)) {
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
            const world = trackToWorld(coin._trackDist, coin._lane);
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
        if (coin.isEnabled()) {
            coin.rotation.y += spinSpeed * dt;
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