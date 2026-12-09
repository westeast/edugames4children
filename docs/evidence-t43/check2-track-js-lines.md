# templerun/js/track.js 关键行段（行号真实性核对用）

## track.js:266-295 — 路径分支：实例放置 + 锚点推进（无镜像 scaling）

```js
    if (data) {
        pieceLength = data.len;

        // Position and rotate each instance directly at world coordinates
        const pieceRotRad = data.rot * Math.PI / 180;
        for (const inst of instances) {
            inst.position.set(state.nextPiecePosition.x, 0, state.nextPiecePosition.z);
            inst.rotation.y = state.worldRotationY + pieceRotRad;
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
```

## track.js:577-612 — getWorldPositionAt 稀疏折线插值

```js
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
```

## track.js:364-400 — updateTrack 固定 PIECE_LENGTH 阈值

```js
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
```
