// Temple Run - Player Movement Logic

import { state, SPEED, TRACK, CHASER, COLLISION, GAME_PHASE } from './config.js';
import { lerp, clamp } from './utils.js';
import { playAnimation } from './character.js';

// === Process Player Movement ===
export function updatePlayer(dt, action) {
    if (state.isDead) return;

    // === Process queued action ===
    switch (action) {
        case 'moveLeft':
            if (state.targetLane > -1) {
                state.targetLane--;
                if (state.movementState === 'running') {
                    playAnimation('turn', false);
                    setTimeout(() => playAnimation('run', true), 200);
                }
            }
            break;

        case 'moveRight':
            if (state.targetLane < 1) {
                state.targetLane++;
                if (state.movementState === 'running') {
                    playAnimation('turn', false);
                    setTimeout(() => playAnimation('run', true), 200);
                }
            }
            break;

        case 'flip':
        case 'jump':
            if (!state.isJumping && !state.isSliding) {
                state.flipSpeed = action==='flip' ? state.jumpSpeed : 0;
                state.isJumping = true;
                state.playerVelocityY = state.jumpSpeed;
                state.movementState = 'jumping';
                playAnimation('jump', false);
            }
            break;

        case 'slide':
            if (!state.isSliding && !state.isJumping) {
                state.isSliding = true;
                state.slideTimer = SPEED.SLIDE_DURATION;
                state.movementState = 'sliding';
                playAnimation('slide', false);
            }
            break;
    }

    // === Lane interpolation ===
    const targetX = state.targetLane * TRACK.LANE_WIDTH;
    const laneDiff = targetX - state.playerX;
    if (Math.abs(laneDiff) > 0.01) {
        state.playerX = lerp(state.playerX, targetX, clamp(dt * SPEED.LANE_CHANGE_SPEED, 0, 1));
    } else {
        state.playerX = targetX;
    }
    state.currentLane = state.targetLane;

    // === CRITICAL: Check player position validity ===
    // Player must be on valid lane (-1, 0, 1) AND within track boundaries
    // FIX(D-24): removed dead `playerY < -5` fall check — jump physics below
    // clamps playerY to GROUND_Y=0 on landing, so playerY >= 0 always holds.

    // Check if player moved too far from center (should never happen with lane system,
    // but this is safety check)
    if (Math.abs(state.playerX) > TRACK.TRACK_WIDTH) {
        console.log('💀 OUT OF BOUNDS! X:', state.playerX, 'max:', TRACK.TRACK_WIDTH);
        state.isDead = true;
        state.movementState = 'death';
        playAnimation('death', false);
        return;
    }

    // === Jump physics ===
    if (state.isJumping) {
        state.playerVelocityY += SPEED.GRAVITY * dt;
        state.playerY += state.playerVelocityY * dt;

        // Land
        if (state.playerY <= TRACK.GROUND_Y) {
            state.playerY = TRACK.GROUND_Y;
            state.playerVelocityY = 0;
            state.flipSpeed = 0;
            state.isJumping = false;
            state.movementState = 'running';
            playAnimation('run', true);
        }
    }

    // === Slide timer ===
    if (state.isSliding) {
        state.slideTimer -= dt;
        if (state.slideTimer <= 0) {
            state.isSliding = false;
            state.slideTimer = 0;
            state.movementState = 'running';
            playAnimation('run', true);
        }
    }

    // === Forward movement ===
    const boost = state.strongBoost ? SPEED.STRONG_MULTIPLIER : SPEED.BOOST_MULTIPLIER;
    const speedMultiplier = state.boostActive && state.treasurePace === 1 ? boost : 1;
    const currentSpeed = state.runSpeed * speedMultiplier * (state.treasurePace || 1);
    // FIX(D-28): removed redundant `state.playerZ += currentSpeed * dt` —
    // state.distance (below) is the single source of truth for along-track progress.

    // === Check collision from track system ===
    // This is now handled by updateTrack() which returns collision info
    // If we get a collision here, we're dead

    // === Speed increase ===
    if (!state.boostActive) {
        state.runSpeed = Math.min(
            SPEED.MAX_RUN_SPEED,
            state.runSpeed + SPEED.SPEED_INCREASE_RATE * dt * 1000
        );
        state.jumpSpeed = Math.min(
            SPEED.MAX_JUMP_SPEED,
            state.jumpSpeed + SPEED.JUMP_INCREASE_RATE * dt * 1000
        );
    }

    // === Update distance & score ===
    state.distance += currentSpeed * dt;
    // FIX(D-19): score = distance + coins*50 + persistent bonus (education rewards)
    state.score = Math.floor(state.distance * 1.0 + state.coins * 50 + state.scoreBonus);
    state.percentageOfMaxSpeed = state.runSpeed / SPEED.MAX_RUN_SPEED;

    // === Update difficulty ===
    state.difficultyLevel = 1 + Math.floor(state.distance / 500);

    // === Update game time ===
    state.gameTime += dt;
}

// === Player Collision Bounds ===
export function getPlayerBounds() {
    const height = state.isSliding ? COLLISION.PLAYER_SLIDE_HEIGHT : COLLISION.PLAYER_HEIGHT;
    return {
        x: state.playerX,
        y: state.playerY,
        z: state.distance, // FIX(D-28): use canonical along-track distance
        radius: COLLISION.PLAYER_RADIUS,
        height: height,
        isJumping: state.isJumping,
        isSliding: state.isSliding,
    };
}

// === Player Hit / Death ===
export function playerHit() {
    if (state.shieldActive) {
        state.shieldActive = false;
        state.shieldTimer = 0;
        return false; // Shield absorbed hit
    }

    state.isDead = true;
    state.movementState = 'death';
    playAnimation('death', false);
    return true; // Player dies
}

// === Reset Player State ===
export function resetPlayer() {
    state.currentLane = 0;
    state.targetLane = 0;
    state.playerX = 0;
    state.playerY = TRACK.GROUND_Y;
    // FIX(D-28): removed `state.playerZ = 0` — state.distance is the single source of truth
    state.playerVelocityY = 0;
    state.flipSpeed = 0;
    state.isJumping = false;
    state.isSliding = false;
    state.isTurning = false;
    state.isDead = false;
    state.movementState = 'running';
    state.slideTimer = 0;
    state.turnDirection = 0;
    state.turnProgress = 0;
    state.runSpeed = SPEED.DEFAULT_RUN_SPEED;
    state.jumpSpeed = SPEED.DEFAULT_JUMP_SPEED;
    state.distance = 0;
    state.score = 0;
    state.scoreBonus = 0; // FIX(D-19): reset persistent bonus score
    state.coins = 0;
    state.gameTime = 0;
    state.difficultyLevel = 1;
    state.percentageOfMaxSpeed = 0;
    state.shieldActive = false;
    state.boostActive = false;
    state.strongBoost = false;
    state.fullTimer = state.chargeCoins = 0;
    state.pickupIndex = 0;
    state.magnetActive = false;
    state.shieldTimer = 0;
    state.boostTimer = 0;
    state.magnetTimer = 0;
    state.chaserDistance = CHASER.INITIAL_DISTANCE;
    state.chaserCatchingUp = false;
    state.chaserPressureTime = 0; // FIX(D-16): restart the chase-pressure cycle
    state.invincibleTimer = 0;
    state.pendingTurn = null;
    state.lastPassedPiece = null;
    state.coinCollectedFlag = false;
    state.nextPieceZ = 0;
    state._accumulatedDist = 0;
    state._lastCoinRunDist = 0;
    state.consecutiveObstacles = 0;

    playAnimation('run', true);
}
