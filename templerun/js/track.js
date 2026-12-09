// Temple Run - Track Generation using Real GLB Models

const B = window.BABYLON;

import { state, TRACK } from './config.js';
import { weightedRandom } from './utils.js';
import { loadTrackPieces, createTrackPieceInstance, TRACK_PIECES, hasPiece, getPlacementOffset } from './trackLoader.js';
import { spawnCoinsForPiece, removeCoinsBehind, checkCoinCollection } from './coins.js';
import { spawnPowerupForPiece, removePowerupsBehind, checkPowerupCollection } from './powerups.js';
import { TRACK_PIECE_DATA } from './trackData.js';

let scene = null;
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
        bridge: 1,
        ledge: 0,
        zipline: 0,
        stairs: 0,
        junction: 0,
        special: 0,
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
        ledge: 1,
        zipline: 0,
        stairs: 1,
        junction: 0,
        special: 1,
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
        stairs: 2,
        junction: 1,
        special: 1,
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

// FIX(D-26): module-level reusable Vector3 to avoid per-frame allocation in getWorldPositionAt.
// Callers must consume the value immediately (read .x/.y/.z) before the next call.
let _worldPosScratch = null;

// === FIX(T-44): seam pivot + epsilon overlap (original _attachPiece, old/bundle.js:65960-65965) ===
// The original places each new piece's root at the seam point f = previous root position +
// R(WorldRotationY)·lastPt, pulls f back 0.01 along the travel direction m = normalize(f - prevRoot)
// so consecutive pieces overlap slightly (epsilon overlap hides hairline gaps at seams), then rotates
// around f (rotateAround(f, Axis.Y, d)). Our instances are top-level meshes whose local origin is the
// path start, so placing the instance origin at f and setting rotation.y reproduces that exactly.
const SEAM_EPSILON = 0.01;
let lastPlacementOrigin = null;

function seamPivot() {
    const seam = state.nextPiecePosition;
    let mx = 0, mz = 0;
    if (lastPlacementOrigin) {
        const dx = seam.x - lastPlacementOrigin.x;
        const dz = seam.z - lastPlacementOrigin.z;
        const len = Math.sqrt(dx * dx + dz * dz);
        if (len > 1e-8) { mx = dx / len; mz = dz / len; }
    }
    if (mx === 0 && mz === 0) {
        // First piece / degenerate seam: travel direction = local (0,-1) rotated by heading
        // (Babylon row-vector convention: x' = x·cos + z·sin, z' = -x·sin + z·cos).
        const theta = state.worldRotationY;
        mx = -Math.sin(theta);
        mz = -Math.cos(theta);
    }
    const pivot = { x: seam.x - mx * SEAM_EPSILON, z: seam.z - mz * SEAM_EPSILON };
    lastPlacementOrigin = pivot;
    return pivot;
}

// FIX(T-44): Babylon InstancedMesh does NOT inherit the source mesh node transform. Every
// base_pack.glb road node carries a rotationQuaternion (±90° about X) that orients the authored
// geometry (length along local Y) into the path direction; the original game keeps that node
// rotation (it only overrides position/scaling, old/bundle.js:65957-65967), so instances rendered
// without it stood as vertical slabs with Z-gaps — the residual road discontinuity. Compose it here:
// R_world = R_y(theta) * qSrc, matching the original's T(f)·R_pl·R_quat·S(axisScaling)·geometry.
function setInstanceOrientation(inst, theta) {
    if (inst._srcQuat) {
        inst.rotationQuaternion = B.Quaternion.RotationAxis(B.Axis.Y, theta).multiply(inst._srcQuat);
    } else {
        inst.rotation.y = theta;
    }
}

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

    // Initialize track state
    state.nextPieceZ = 0;
    state._accumulatedDist = 0;
    state.nextPiecePosition = new B.Vector3(0, 0, 0); // First piece starts at origin
    state.worldRotationY = 0;
    lastPlacementOrigin = null; // FIX(T-44): seam-pivot chain restarts with the track
    state.distanceSinceLastTurn = 0;
    state.distanceSinceLastObstacle = 0;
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

    // FIX(D-10): bridge/ledge/zipline/stairs/junction/special pieces exist in base_pack.glb
    // and are listed in TRACK_PIECES (trackLoader.js:17-26), but selectPieceType never
    // addCategory'd them, so PIECE_WEIGHTS' bridge/ledge/zipline entries were dead config.
    // Each category is gated by its weight (0 = never selected) and by hasPiece(), so a
    // missing GLB mesh simply drops out. Pieces without TRACK_PIECE_DATA path data fall
    // through generateNextPiece()'s heading-aware fallback branch (track.js:302-332) and
    // are treated as straight segments, so road continuity is preserved.
    addCategory(TRACK_PIECES.BRIDGE, weights.bridge || 0);
    addCategory(TRACK_PIECES.STAIRS, weights.stairs || 0);
    addCategory(TRACK_PIECES.ZIPLINE, weights.zipline || 0);
    addCategory(TRACK_PIECES.JUNCTION, weights.junction || 0);
    addCategory(TRACK_PIECES.SPECIAL, weights.special || 0);
    // Ledge pieces form a start/middle/end sequence; only enable them as a group when the
    // difficulty weight is > 0 (easy keeps ledge: 0 so the sequence never appears there).
    if ((weights.ledge || 0) > 0) {
        addCategory(TRACK_PIECES.LEDGE_START, weights.ledge);
        addCategory(TRACK_PIECES.LEDGE_MIDDLE, weights.ledge);
        addCategory(TRACK_PIECES.LEDGE_END, weights.ledge);
    }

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

    // FIX(T-44): seam pivot with epsilon overlap (see seamPivot above / old/bundle.js:65960-65965).
    const pivot = seamPivot();

    if (data) {
        pieceLength = data.len;

        // Position and rotate each instance directly at world coordinates
        const pieceRotRad = data.rot * Math.PI / 180;
        const thetaInst0 = state.worldRotationY + pieceRotRad;
        const off0 = getPlacementOffset(pieceType);
        const cos0 = Math.cos(thetaInst0);
        const sin0 = Math.sin(thetaInst0);
        for (const inst of instances) {
            inst.position.set(pivot.x, 0, pivot.z);
            // FIX(T-44): world = pivot + R_y(theta)*offset (getPlacementOffset): cancels the authored
            // per-type origin offset (floor height, lateral center, +Z authored span vs -Z path run).
            inst.position.x += off0.x * cos0 + off0.z * sin0;
            inst.position.z += -off0.x * sin0 + off0.z * cos0;
            inst.position.y += off0.y;
            setInstanceOrientation(inst, state.worldRotationY + pieceRotRad);
        }

        // Update anchor for next piece: world-space position of this piece's path END.
        // FIX(road continuity): the instance is rotated by thetaInst = worldRotationY + pieceRotRad,
        // so the local path end lastPt maps to nextPiecePosition + R(thetaInst)*lastPt
        // (Babylon row-vector convention: x' = x*cos+z*sin, z' = -x*sin+z*cos).
        // Previously this used -lastPt and worldRotationY (missing pieceRotRad), advancing the
        // anchor in the wrong direction/magnitude -> a gap of 2*len at every seam (probe measured
        // 10.24 for straights, 41.7 for curves). Now adjacent pieces meet exactly (gap=0).
        const lastPt = data.pts[data.pts.length - 1];
        const thetaInst = state.worldRotationY + pieceRotRad;
        const cosT = Math.cos(thetaInst);
        const sinT = Math.sin(thetaInst);
        state.nextPiecePosition = new B.Vector3(
            state.nextPiecePosition.x + (lastPt[0] * cosT + lastPt[1] * sinT),
            0,
            state.nextPiecePosition.z + (-lastPt[0] * sinT + lastPt[1] * cosT)
        );

        // Update cumulative rotation (convert degrees to radians)
        state.worldRotationY += data.rot * Math.PI / 180;
        state.trackAngle = state.worldRotationY; // Keep alias in sync for existing code
    } else {
        // Fallback for pieces without path data (e.g. jump_over_b_saw is in the GLB and
        // selectable, but missing from TRACK_PIECE_DATA). Treat as a straight segment of
        // pieceLength along the CURRENT heading.
        // FIX(D-02 road continuity): previously advanced a fixed world -Z
        // (nextPiecePosition.z -= pieceLength), ignoring state.worldRotationY, so after any
        // turn the anchor jumped backward (probe measured dZ=-30) and the road broke. Now it
        // advances along the heading, consistent with the path-based branch above.
        pieceLength = PIECE_LENGTHS[pieceType] || PIECE_LENGTHS.default;

        if (!state.nextPiecePosition) {
            state.nextPiecePosition = new B.Vector3(0, 0, 0);
        }

        // Place instance at the seam pivot (path start), rotated by current heading.
        // FIX(T-44): pivot carries the epsilon overlap, same as the path-data branch above.
        const thetaInst1 = state.worldRotationY;
        const off1 = getPlacementOffset(pieceType);
        const cos1 = Math.cos(thetaInst1);
        const sin1 = Math.sin(thetaInst1);
        for (const inst of instances) {
            inst.position.set(pivot.x, 0, pivot.z);
            inst.position.x += off1.x * cos1 + off1.z * sin1;
            inst.position.z += -off1.x * sin1 + off1.z * cos1;
            inst.position.y += off1.y;
            setInstanceOrientation(inst, state.worldRotationY);
        }

        // Advance anchor to the path end: local (0, -pieceLength) rotated by worldRotationY
        // => world offset (-pieceLength*sin, -pieceLength*cos).
        const theta = state.worldRotationY;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        state.nextPiecePosition = new B.Vector3(
            state.nextPiecePosition.x - pieceLength * sinT,
            0,
            state.nextPiecePosition.z - pieceLength * cosT
        );
    }

    // Store metadata for collision detection and recycling
    piece._pieceType = pieceType;
    piece._pieceLength = pieceLength;
    piece._trackAngle = state.worldRotationY;

    // Track accumulated distance along path (used as "Z" for recycling/collision)
    if (!state._accumulatedDist) state._accumulatedDist = 0;
    piece._pieceZ = state._accumulatedDist;
    state._accumulatedDist += pieceLength;

    // FIX(T-44): _worldPos is the path origin used by getWorldPositionAt (player/camera/chaser/
    // continuity rays). It MUST be this piece's START seam (pivot), not inst.position: the placement
    // offset (getPlacementOffset) is added to inst.position, and since the path origin moved with it,
    // an inst.position-based origin cancelled the offset in the path mapping — the authored geometry's
    // local frame (e.g. straight_f z-span [4.06,9.16]) never met the path pts frame (z-span [-5.12,0]),
    // leaving a constant along-track mismatch (probe: straight_f/turn_right_a 100% miss). The seam
    // pivot is the same origin the original game uses for root.position (old/bundle.js:65960-65965).
    piece._worldPos = new B.Vector3(pivot.x, 0, pivot.z);

    // Update distance counters along the path
    const traveledDist = data ? data.len : pieceLength;
    state.distanceSinceLastTurn += traveledDist;
    state.distanceSinceLastObstacle += traveledDist;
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
        z: state.distance, // FIX(D-28): use canonical along-track distance
        radius: 0.4,
        height: state.isSliding ? 0.6 : 1.8,
        isJumping: state.isJumping,
        isSliding: state.isSliding,
    };

    checkCoinCollection(playerBounds, state, dt);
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
    lastPlacementOrigin = null; // FIX(T-44): seam-pivot chain restarts with the track

    removeCoinsBehind(Infinity);
    removePowerupsBehind(Infinity);

    state.distanceSinceLastTurn = 0;
    state.distanceSinceLastObstacle = 0;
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
 * FIX(D-26): reuse a module-level scratch Vector3 instead of allocating a new one per call.
 */
export function getWorldPositionAt(dist) {
    if (cacheDirty) rebuildCache();
    if (cachePieces.length === 0) {
        if (!_worldPosScratch) _worldPosScratch = new B.Vector3(0, 0, 0);
        _worldPosScratch.set(0, 0, 0);
        return _worldPosScratch;
    }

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

    // FIX(D-07): interpolate along the piece's ACTUAL path polyline (TRACK_PIECE_DATA pts),
    // not a straight line between piece start points. Previously the player/camera cut the
    // inner corner of L-shaped turn pieces (e.g. turn_left_a pts [[0,0],[0,-5.12],[5.12,-5.12]]
    // was traversed as a diagonal chord, skipping the corner). Now the local polyline point at
    // normalized arc-length t is rotated by the piece's instance angle theta=cacheAngles[idx]
    // (Babylon row-vector convention: x'=x*cos+z*sin, z'=-x*sin+z*cos) and offset by the piece
    // world origin. Pieces without path data fall back to the old straight-line interpolation.
    const data = TRACK_PIECE_DATA[cacheTypes[idx]];
    if (data && data.pts && data.pts.length >= 2) {
        const pts = data.pts;
        // Cumulative arc length of the local polyline
        let totalLen = 0;
        const segLens = [];
        for (let i = 0; i < pts.length - 1; i++) {
            const dx = pts[i + 1][0] - pts[i][0];
            const dz = pts[i + 1][1] - pts[i][1];
            const segLen = Math.sqrt(dx * dx + dz * dz);
            segLens.push(segLen);
            totalLen += segLen;
        }
        const target = Math.max(0, Math.min(1, t)) * totalLen;
        // Walk the polyline to find the segment containing `target`
        let acc = 0;
        let lx = pts[0][0], lz = pts[0][1];
        for (let i = 0; i < segLens.length; i++) {
            if (acc + segLens[i] >= target || i === segLens.length - 1) {
                const segT = segLens[i] > 0 ? (target - acc) / segLens[i] : 0;
                lx = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * segT;
                lz = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * segT;
                break;
            }
            acc += segLens[i];
        }
        // Rotate local point by the piece's instance angle and offset to world
        const theta = cacheAngles[idx];
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        if (!_worldPosScratch) _worldPosScratch = new B.Vector3(0, 0, 0);
        _worldPosScratch.set(
            cacheWorldX[idx] + (lx * cosT + lz * sinT),
            0,
            cacheWorldZ[idx] + (-lx * sinT + lz * cosT)
        );
        return _worldPosScratch;
    }

    // Fallback: no path data for this piece type — straight-line interpolation
    if (idx + 1 < cachePieces.length) {
        if (!_worldPosScratch) _worldPosScratch = new B.Vector3(0, 0, 0);
        _worldPosScratch.set(
            cacheWorldX[idx] + (cacheWorldX[idx + 1] - cacheWorldX[idx]) * t,
            0,
            cacheWorldZ[idx] + (cacheWorldZ[idx + 1] - cacheWorldZ[idx]) * t
        );
        return _worldPosScratch;
    }
    if (!_worldPosScratch) _worldPosScratch = new B.Vector3(0, 0, 0);
    _worldPosScratch.set(cacheWorldX[idx], 0, cacheWorldZ[idx]);
    return _worldPosScratch;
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