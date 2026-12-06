// Temple Run - Shared path math helpers
//
// Converts track-relative coordinates (distance along the path + lateral lane
// offset) into world space using each piece's placement anchor and cumulative
// rotation. All systems (player, camera, chaser, coins, powerups) use these so
// the runway stays visually continuous even through turns.

import { state, TRACK } from './config.js';

/**
 * Convert a local distance within a single piece (plus lateral offset) to world position.
 * Pieces are placed along their local +Z axis; laneOffset is perpendicular (+X side).
 */
export function pointOnPiece(piece, localDist, laneOffset = 0) {
    const r = piece._worldRotationY;
    const c = Math.cos(r);
    const s = Math.sin(r);
    return {
        x: piece.position.x + c * laneOffset + s * localDist,
        z: piece.position.z - s * laneOffset + c * localDist
    };
}

/**
 * Convert an absolute along-track distance + lateral offset to world position.
 * Clamps into the generated range so look-behind points (chaser) stay valid.
 */
export function getWorldPoint(dist, laneOffset = 0) {
    const pieces = state.trackPieces;
    if (!pieces || pieces.length === 0) return { x: laneOffset, z: dist };

    // Clamp distance into the generated range [firstStart, lastEnd)
    let clampedDist = dist;
    const firstStart = pieces[0]._pieceZ;
    const lastPiece = pieces[pieces.length - 1];
    const lastEnd = lastPiece._pieceZ + (lastPiece._pieceLength || TRACK.PIECE_LENGTH);
    if (clampedDist < firstStart) clampedDist = firstStart;
    else if (clampedDist >= lastEnd) clampedDist = lastEnd - 0.001;

    for (const piece of pieces) {
        const start = piece._pieceZ;
        const len = piece._pieceLength || TRACK.PIECE_LENGTH;
        if (clampedDist >= start && clampedDist < start + len) {
            return pointOnPiece(piece, clampedDist - start, laneOffset);
        }
    }

    // Shouldn't normally reach here; extrapolate from the last piece
    return pointOnPiece(lastPiece, dist - lastPiece._pieceZ, laneOffset);
}

/**
 * Heading (rotation.y) of the path at a given along-track distance.
 */
export function getHeadingAt(dist) {
    const pieces = state.trackPieces;
    if (!pieces || pieces.length === 0) return 0;

    for (const piece of pieces) {
        const start = piece._pieceZ;
        const len = piece._pieceLength || TRACK.PIECE_LENGTH;
        if (dist >= start && dist < start + len) {
            return piece._worldRotationY;
        }
    }

    const lastPiece = pieces[pieces.length - 1];
    return lastPiece ? lastPiece._worldRotationY : 0;
}
