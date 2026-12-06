// Temple Run - Track Generation using Real GLB Models

const B = window.BABYLON;

import { state, TRACK } from './config.js';
import { ObjectPool, weightedRandom } from './utils.js';
import { loadTrackPieces, createTrackPieceInstance, TRACK_PIECES, hasPiece } from './trackLoader.js';
import { spawnCoinsForPiece, removeCoinsBehind, checkCoinCollection } from './coins.js';
import { spawnPowerupForPiece, removePowerupsBehind, checkPowerupCollection } from './powerups.js';
import { TRACK_PIECE_DATA } from './trackData.js';

let scene = null;
let trackPiecePool = null;
let trackPiecesLoaded = false;

// Piece selection weights based on difficulty
const PIECE_WEIGHTS = {
    easy: {
        straight: 10,
        curve: 3,
        turn: 1,
        jump: 2,
        slide: 1,
        hill: 1,
    },
    medium: {
        straight: 8,
        curve: 4,
        turn: 2,
        jump: 3,
        slide: 2,
        hill: 2,
        gap: 1,
        bridge: 1,
    },
    hard: {
        straight: 6,
        curve: 5,
        turn: 3,
        jump: 4,
        slide: 3,
        hill: 2,
        gap: 2,
        bridge: 2,
        ledge: 1,
        zipline: 1,
    }
};

// Track piece lengths (approximate, from GLB bounds)
const PIECE_LENGTHS = {
    straight_a: 30,
    straight_b: 30,
    straight_c: 30,
    turn_left_a: 20,
    turn_right_a: 20,
    curve_a: 25,
    jump_over_a: 30,
    slide_under_a: 30,
    // Default for unknown pieces
    default: 30,
};

// === Position/heading cache (avoid per-frame linear scans + Vector3 allocation) ===
// Invalidated whenever a piece is generated or removed.
let cacheDirty = true;
let cachePieces = [];        // snapshot of state.trackPieces order
let cacheStarts = [];        // piece start distance (along-track)
let cacheEnds = [];          // piece end distance
let cacheTypes = [];         // piece type
let cacheAngles = [];        // piece heading (radians)
let cacheWorldX = [];        // piece world X
let cacheWorldZ = [];        // piece world Z
let cacheLastIdx = -1;       // last found index (player moves forward monotonically)

function invalidateCache() {
    cacheDirty = true;
}

function rebuildCache() {
    cachePieces = state.trackPieces;
    cacheStarts = cachePieces.map(p => p._pieceZ);
    cacheEnds = cachePieces.map(p => p._pieceZ + (p._pieceLength || TRACK.PIECE_LENGTH));
    cacheTypes = cachePieces.map(p => p._pieceType);
    cacheAngles = cachePieces.map(p => p._trackAngle || 0);
    cacheWorldX = cachePieces.map(p => p._worldPos ? p._worldPos.x : 0);
    cacheWorldZ = cachePieces.map(p => p._worldPos ? p._worldPos.z : 0);
    cacheLastIdx = -1;
    cacheDirty = false;
}

/**
 * Initialize track system - load GLB models first
 */
export async function initTrack(sceneRef) {
    scene = sceneRef;

    // Load real track pieces from GLB
    const loadedPieces = await loadTrackPieces(scene);
    if (!loadedPieces || Object.keys(loadedPieces).length === 0) {
        console.error('Failed to load track pieces, falling back to procedural');
        trackPiecesLoaded = false;
        return;
    }

    trackPiecesLoaded = true;
    console.log('Track system initialized with', Object.keys(loadedPieces).length, 'real pieces');

    // Create pool for track piece instances
    trackPiecePool = new ObjectPool(
        () => createProceduralFallback(scene), // Fallback if needed
        (piece) => resetPiece(piece),
        TRACK.VISIBLE_PIECES_AHEAD + TRACK.VISIBLE_PIECES_BEHIND + 5
    );

    // Initialize track state
    state.nextPieceZ = 0;
    state._accumulatedDist = 0;
    state.nextPiecePosition = new B.Vector3(0, 0, 0); // First piece starts at origin
    state.worldRotationY = 0;
    state.distanceSinceLastTurn = 0;
    state.distanceSinceLastObstacle = 0;
    state.distanceSinceLastCoinRun = 0;
    state.distanceSinceLastPowerup = 0;

    // Generate initial pieces
    for (let i = 0; i < TRACK.VISIBLE_PIECES_AHEAD; i++) {
        generateNextPiece();
    }
    invalidateCache();
}

/**
 * Select a track piece based on difficulty and constraints
 */
function selectPieceType() {
    const difficulty = state.difficultyLevel <= 2 ? 'easy' :
                       state.difficultyLevel <= 5 ? 'medium' : 'hard';
    const weights = PIECE_WEIGHTS[difficulty];

    // Check constraints
    const canTurn = state.distanceSinceLastTurn >= TRACK.MIN_DIST_BETWEEN_TURNS;
    const mustTurn = state.distanceSinceLastTurn >= TRACK.MAX_DIST_BETWEEN_TURNS;

    // Build available pieces and weights
    const available = [];
    const weightList = [];

    const addCategory = (pieces, weight) => {
        for (const piece of pieces) {
            if (hasPiece(piece)) {
                available.push(piece);
                weightList.push(weight);
            }
        }
    };

    // Always include straight pieces
    addCategory(TRACK_PIECES.STRAIGHT, weights.straight || 5);

    // Add curves (gentle bends) - part of the track variety
    addCategory(TRACK_PIECES.CURVE, weights.curve || 0);

    // Add turns if allowed
    if (canTurn) {
        addCategory(TRACK_PIECES.TURN, weights.turn || 1);
    }

    // Force turn if must turn (guarantees a turn appears within MAX_DIST_BETWEEN_TURNS)
    if (mustTurn) {
        const turnPieces = TRACK_PIECES.TURN.filter(hasPiece);
        if (turnPieces.length > 0) {
            // Remove any previously added turn pieces to force one
            for (let i = available.length - 1; i >= 0; i--) {
                if (TRACK_PIECES.TURN.includes(available[i])) {
                    available.splice(i, 1);
                    weightList.splice(i, 1);
                }
            }
            addCategory(turnPieces, 10);
        }
    }

    // Add obstacle pieces based on distance since last obstacle
    if (state.distanceSinceLastObstacle >= TRACK.MIN_DIST_BETWEEN_OBSTACLES) {
        addCategory(TRACK_PIECES.JUMP, weights.jump || 2);
        addCategory(TRACK_PIECES.SLIDE, weights.slide || 1);
    }

    // Add gap pieces (require jumping over a chasm)
    addCategory(TRACK_PIECES.GAP, weights.gap || 0);

    // Add hill pieces
    addCategory(TRACK_PIECES.HILL, weights.hill || 0);

    // Select weighted random
    if (available.length === 0) {
        return 'straight_a'; // Safe fallback
    }

    return weightedRandom(available, weightList);
}

/**
 * Generate next track piece using path-based placement for continuous tracks
 */
function generateNextPiece() {
    // Select piece type
    const pieceType = selectPieceType();

    // Create instances (uses real GLB mesh) — returns { root, instances: Mesh[] }
    let result;
    if (trackPiecesLoaded && hasPiece(pieceType)) {
        result = createTrackPieceInstance(pieceType, scene);
    } else {
        const fallbackRoot = createProceduralFallback(scene);
        result = { root: fallbackRoot, instances: [] };
    }

    if (!result) {
        const fallbackRoot = createProceduralFallback(scene);
        result = { root: fallbackRoot, instances: [] };
    }

    const piece = result.root;
    const instances = result.instances || [];

    // Enable all instances
    for (const inst of instances) {
        inst.setEnabled(true);
    }

    // Get path data for this piece type
    const data = TRACK_PIECE_DATA[pieceType];
    let pieceLength;

    if (data) {
        pieceLength = data.len;

        // Position and rotate each instance directly at world coordinates
        for (const inst of instances) {
            inst.position.set(state.nextPiecePosition.x, 0, state.nextPiecePosition.z);
            const pieceRotRad = data.rot * Math.PI / 180;
            inst.rotation.y = state.worldRotationY + pieceRotRad;
        }

        // Update anchor for next piece: last point of this piece's path, rotated by cumulative rotation
        const lastPt = data.pts[data.pts.length - 1];
        const cosR = Math.cos(state.worldRotationY);
        const sinR = Math.sin(state.worldRotationY);
        state.nextPiecePosition = new B.Vector3(
            state.nextPiecePosition.x + cosR * (-lastPt[0]) + sinR * (-lastPt[1]),
            0,
            state.nextPiecePosition.z - sinR * (-lastPt[0]) + cosR * (-lastPt[1])
        );

        // Update cumulative rotation (convert degrees to radians)
        state.worldRotationY += data.rot * Math.PI / 180;
        state.trackAngle = state.worldRotationY; // Keep alias in sync for existing code
    } else {
        // Fallback for pieces without path data
        pieceLength = PIECE_LENGTHS[pieceType] || PIECE_LENGTHS.default;

        if (!state.nextPiecePosition) {
            state.nextPiecePosition = new B.Vector3(0, 0, -pieceLength);
        } else {
            state.nextPiecePosition.z -= pieceLength;
        }

        // Position and rotate fallback instances too
        for (const inst of instances) {
            inst.position.set(state.nextPiecePosition.x, 0, state.nextPiecePosition.z + pieceLength);
            inst.rotation.y = state.worldRotationY;
        }
    }

    // Store metadata for collision detection and recycling
    piece._pieceType = pieceType;
    piece._pieceLength = pieceLength;
    piece._trackAngle = state.worldRotationY;

    // Track accumulated distance along path (used as "Z" for recycling/collision)
    if (!state._accumulatedDist) state._accumulatedDist = 0;
    piece._pieceZ = state._accumulatedDist;
    state._accumulatedDist += pieceLength;

    // Store world position from the first instance (instances have independent transforms,
    // so we read their actual world coordinates for camera/chaser lookup).
    if (instances.length > 0) {
        const inst = instances[0];
        piece._worldPos = new B.Vector3(inst.position.x, inst.position.y, inst.position.z);
    } else {
        piece._worldPos = new B.Vector3(state.nextPiecePosition.x, 0, state.nextPiecePosition.z);
    }

    // Update distance counters along the path
    const traveledDist = data ? data.len : pieceLength;
    state.distanceSinceLastTurn += traveledDist;
    state.distanceSinceLastObstacle += traveledDist;
    state.distanceSinceLastCoinRun += traveledDist;
    state.distanceSinceLastPowerup += traveledDist;

    // Spawn coins and powerups
    spawnCoinsForPiece(piece, scene);
    spawnPowerupForPiece(piece, scene);

    state.trackPieces.push(piece);
    invalidateCache();
}

/**
 * Update track - recycle old pieces, generate new ones
 */
export function updateTrack(dt) {
    // Remove pieces behind player.
    // FIX(A1): use state.distance (actual along-track travel) for BOTH removal and
    // generation targets. Previously removal compared against playerZ while generation
    // used the monotonically-growing _accumulatedDist, so pieces accumulated unboundedly.
    const behindThreshold = state.distance - TRACK.PIECE_LENGTH * (TRACK.VISIBLE_PIECES_BEHIND + 1);
    while (state.trackPieces.length > 0) {
        const firstPiece = state.trackPieces[0];
        const pieceDist = firstPiece._pieceZ;

        if (pieceDist + (firstPiece._pieceLength || TRACK.PIECE_LENGTH) < behindThreshold) {
            removeCoinsBehind(pieceDist);
            removePowerupsBehind(pieceDist);

            // Dispose instances
            if (firstPiece._instances) {
                for (const inst of firstPiece._instances) {
                    inst.dispose();
                }
            }
            firstPiece.dispose();

            state.trackPieces.shift();
            invalidateCache();
        } else {
            break;
        }
    }

    // Generate new pieces ahead, keeping a buffer of VISIBLE_PIECES_AHEAD beyond the player
    const targetDist = state.distance + TRACK.PIECE_LENGTH * TRACK.VISIBLE_PIECES_AHEAD;
    let guard = 0;
    while (state._accumulatedDist < targetDist && guard++ < 200) {
        generateNextPiece();
    }

    // Check coin/powerup collection
    const playerBounds = {
        x: state.playerX,
        y: state.playerY,
        z: state.playerZ,
        radius: 0.4,
        height: state.isSliding ? 0.6 : 1.8,
        isJumping: state.isJumping,
        isSliding: state.isSliding,
    };

    checkCoinCollection(playerBounds, state);
    checkPowerupCollection(playerBounds, state);

    // Obstacle collision: position-based check against the piece the player is on
    const currentPiece = getCurrentPiece(state.distance);
    const obstacleCollision = checkPieceObstacleCollision(currentPiece, playerBounds, dt);

    return obstacleCollision;
}

/**
 * Get the track piece the player is currently on (by along-track distance)
 */
function getCurrentPiece(dist) {
    if (cacheDirty) rebuildCache();
    // Player moves forward monotonically; scan from last known index
    for (let i = Math.max(0, cacheLastIdx); i < cachePieces.length; i++) {
        if (dist >= cacheStarts[i] && dist < cacheEnds[i]) {
            cacheLastIdx = i;
            return cachePieces[i];
        }
    }
    return null;
}

/**
 * Check collision based on the piece the player is on.
 * FIX(A4): obstacles are checked against their actual along-track position and the
 * player's real state (jumping/sliding/lane), not "anywhere on the piece".
 * Turn pieces use the pendingTurn mechanic (player must input the turn direction).
 */
function checkPieceObstacleCollision(piece, playerBounds, dt) {
    if (!piece) return null;

    const pieceType = piece._pieceType;
    const data = TRACK_PIECE_DATA[pieceType];
    const dist = state.distance;
    const localDist = dist - piece._pieceZ; // position within the piece

    // === TURN PIECES: player must input the correct direction within the window ===
    if (TRACK_PIECES.TURN.includes(pieceType)) {
        const dir = pieceType === 'turn_left_a' ? -1 : 1;

        if (!state.pendingTurn) {
            // Enter turn zone: open the input window
            state.pendingTurn = { dir, timer: TRACK.TURN_INPUT_WINDOW };
        }

        if (state.pendingTurn) {
            state.pendingTurn.timer -= dt;
            if (state.pendingTurn.timer <= 0) {
                // Failed to turn in time -> fall
                state.pendingTurn = null;
                return { type: 'fall', obstacle: null };
            }
        }
    } else if (state.pendingTurn) {
        // Passed the turn piece without dying: turn resolved (success or already handled)
        state.pendingTurn = null;
    }

    // === Obstacle zones (jump / slide) at specific positions within the piece ===
    if (data && data.obstacles) {
        for (const obs of data.obstacles) {
            const zoneHalf = 1.2; // collision window half-length along track
            if (Math.abs(localDist - obs.z) <= zoneHalf) {
                if (obs.type === 'jump' && !playerBounds.isJumping) {
                    return { type: 'jumpOver', obstacle: null };
                }
                if (obs.type === 'slide' && !playerBounds.isSliding) {
                    return { type: 'slideUnder', obstacle: null };
                }
            }
        }
    }

    // === Gap zones: must be airborne over the chasm ===
    if (data && data.gaps) {
        for (const gap of data.gaps) {
            if (localDist >= gap.z0 && localDist <= gap.z1) {
                if (playerBounds.y <= 0.1) {
                    return { type: 'fall', obstacle: null };
                }
            }
        }
    }

    return null;
}

/**
 * Procedural fallback piece (when GLB fails)
 */
function createProceduralFallback(scene) {
    const root = new B.TransformNode('fallbackPiece', scene);

    // Simple ground
    const ground = B.MeshBuilder.CreateBox('ground', {
        width: 3,
        height: 0.3,
        depth: 30
    }, scene);
    ground.position.y = -0.15;
    ground.parent = root;

    // Walls
    const leftWall = B.MeshBuilder.CreateBox('leftWall', { width: 0.4, height: 3, depth: 30 }, scene);
    leftWall.position.set(-1.7, 1.5, 0);
    leftWall.parent = root;

    const rightWall = B.MeshBuilder.CreateBox('rightWall', { width: 0.4, height: 3, depth: 30 }, scene);
    rightWall.position.set(1.7, 1.5, 0);
    rightWall.parent = root;

    root._pieceLength = 30;
    root._pieceType = 'straight_a';

    return root;
}

/**
 * Reset piece
 */
function resetPiece(piece) {
    piece.setEnabled(false);
}

/**
 * Reset entire track
 */
export function resetTrack() {
    state.trackAngle = 0;

    // Dispose all pieces
    for (const piece of state.trackPieces) {
        if (piece._instances) {
            for (const inst of piece._instances) {
                inst.dispose();
            }
        }
        piece.dispose();
    }

    state.trackPieces = [];
    state.nextPieceZ = 0;
    state.nextPiecePosition = new B.Vector3(0, 0, 0);
    state.worldRotationY = 0;
    state._accumulatedDist = 0;

    removeCoinsBehind(Infinity);
    removePowerupsBehind(Infinity);

    state.distanceSinceLastTurn = 0;
    state.distanceSinceLastObstacle = 0;
    state.distanceSinceLastCoinRun = 0;
    state.distanceSinceLastPowerup = 0;
    state.pendingTurn = null;
    state.lastPassedPiece = null;

    for (let i = 0; i < TRACK.VISIBLE_PIECES_AHEAD; i++) {
        generateNextPiece();
    }
    invalidateCache();
}

export function getTrackAngle() { return state.worldRotationY; }
export function areTrackPiecesLoaded() { return trackPiecesLoaded; }

/**
 * Get world position at a given accumulated distance along the track.
 * Used by engine.js (camera) and chaser.js for coordinate conversion.
 * FIX(A12): cached lookup, no per-frame allocation in the common case.
 */
export function getWorldPositionAt(dist) {
    if (cacheDirty) rebuildCache();
    if (cachePieces.length === 0) return new B.Vector3(0, 0, 0);

    let idx = -1;
    if (cacheLastIdx >= 0 && cacheLastIdx < cachePieces.length &&
        dist >= cacheStarts[cacheLastIdx] && dist < cacheEnds[cacheLastIdx]) {
        idx = cacheLastIdx;
    } else {
        for (let i = 0; i < cachePieces.length; i++) {
            if (dist >= cacheStarts[i] && dist < cacheEnds[i]) { idx = i; break; }
        }
    }
    if (idx === -1) {
        // Clamp to nearest piece
        idx = dist < cacheStarts[0] ? 0 : cachePieces.length - 1;
    }

    const piece = cachePieces[idx];
    const pLen = cacheEnds[idx] - cacheStarts[idx];
    const t = pLen > 0 ? (dist - cacheStarts[idx]) / pLen : 0;

    // Interpolate toward the next piece's world position for smooth corners
    if (idx + 1 < cachePieces.length) {
        return new B.Vector3(
            cacheWorldX[idx] + (cacheWorldX[idx + 1] - cacheWorldX[idx]) * t,
            0,
            cacheWorldZ[idx] + (cacheWorldZ[idx + 1] - cacheWorldZ[idx]) * t
        );
    }
    return new B.Vector3(cacheWorldX[idx], 0, cacheWorldZ[idx]);
}

/**
 * Get world direction (heading) at a given accumulated distance.
 */
export function getWorldHeadingAt(dist) {
    if (cacheDirty) rebuildCache();
    if (cachePieces.length === 0) return state.worldRotationY || 0;

    let idx = -1;
    if (cacheLastIdx >= 0 && cacheLastIdx < cachePieces.length &&
        dist >= cacheStarts[cacheLastIdx] && dist < cacheEnds[cacheLastIdx]) {
        idx = cacheLastIdx;
    } else {
        for (let i = 0; i < cachePieces.length; i++) {
            if (dist >= cacheStarts[i] && dist < cacheEnds[i]) { idx = i; break; }
        }
    }
    if (idx === -1) idx = dist < cacheStarts[0] ? 0 : cachePieces.length - 1;
    return cacheAngles[idx];
}