// Temple Run - Main Game Entry Point

import { state, GAME_PHASE } from './config.js';
import { initEngine, updateCamera, render } from './engine.js';
import { setupKeyboardControls, setupTouchControls, setupMobileOrientation, getNextAction, clearActions, setResumeHandler } from './controls.js';
import { loadCharacter, updateCharacterPosition, playAnimation } from './character.js';
import { updatePlayer, resetPlayer } from './player.js';
import { initTrack, updateTrack, resetTrack, getWorldPositionAt, getWorldHeadingAt } from './track.js';
import { initCoins, updateCoins, maybeSpawnCoinRun } from './coins.js';
import { initPowerups, updatePowerups, loadPowerupModels } from './powerups.js';
import { loadChaser, updateChaser, beginCatch, updateCatch, resetCatch } from './chaser.js';
import { initUI, showScreen, showHUD, updateHUD, showGameOver, updateLoadingProgress, updateMenuStats } from './ui.js';
import { playJump, playSlide, playCoinCollect, prepareSounds, playTurn, playChaserGrowl, playShieldBreak } from './audio.js';
import { beginFall, updateFall, resetFall } from './fall.js';
import { initEducation, updateEducation, resetEducation, hideEducationOverlay } from './education.js';

// === Game Initialization ===
async function init() {
    state.gamePhase = GAME_PHASE.LOADING;

    // Initialize UI
    initUI();
    updateLoadingProgress(10);

    // Initialize Babylon.js engine
    const { engine: babylonEngine, scene, camera } = initEngine();
    updateLoadingProgress(20);

    // Load player character
    updateLoadingProgress(30);
    const playerRoot = await loadCharacter(scene);
    updateLoadingProgress(40);

    await initTrack(scene);
    // Load chaser (demon monkey)
    updateLoadingProgress(50);
    const chaserRoot = await loadChaser(scene);
    updateLoadingProgress(55);

    updateLoadingProgress(70);

    // Initialize sub-systems
    await initCoins(scene);
    await loadPowerupModels(scene);
    initPowerups(scene);
    initEducation(); // FIX(A19): Initialize educational content system
    updateLoadingProgress(85);

    // Setup controls
    setupKeyboardControls();
    // FIX(D-18): keyboard Esc/P resume reuses the same resume path as the button
    setResumeHandler(resumeGame);
    setupTouchControls();
    setupMobileOrientation();
    updateLoadingProgress(90);

    // Setup button handlers
    setupButtonHandlers();
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && state.gamePhase === GAME_PHASE.PLAYING) {
            state.gamePhase = GAME_PHASE.PAUSED;
            showScreen('pause');
        }
    });
    updateLoadingProgress(100);

    // Start game loop
    state.lastTime = performance.now();
    requestAnimationFrame(gameLoop);

    // Show menu after brief delay
    setTimeout(() => {
        state.gamePhase = GAME_PHASE.MENU;
        showScreen('menu');
        updateMenuStats();
    }, 500);

    console.log('Temple Run initialized with procedural bridge!');
}

// === Main Game Loop ===
let lastCoinSoundTime = 0;
let growlArmed = true;

function flipProgress() {
    const flight = (1-state.playerVelocityY/state.flipSpeed)/2;
    const t = Math.min(1,Math.max(0,(flight-.05)/.84));
    return t*t*(3-2*t);
}

function gameLoop(timestamp) {
    requestAnimationFrame(gameLoop);

    const dt = Math.min((timestamp - state.lastTime) / 1000, 0.05);
    state.lastTime = timestamp;

    if (state.gamePhase === GAME_PHASE.PLAYING) {
        // Get next input action
        const action = getNextAction();

        // Handle pause action (FIX A2: do NOT return early — fall through to render())
        if (action === 'pause') {
            state.gamePhase = GAME_PHASE.PAUSED;
            showScreen('pause');
        } else {
            // Tick invincibility timer (post-hit grace period)
            if (state.invincibleTimer > 0) {
                state.invincibleTimer = Math.max(0, state.invincibleTimer - dt);
            }

            // === Turn mechanic: consume the input if it matches the pending turn ===
            // FIX(D-29): consume pendingTurn BEFORE updatePlayer so a turn input does
            // not also change lane. When the action is consumed as a turn, pass null to
            // updatePlayer (turn input = turn only, no lane change).
            let turnConsumed = false;
            if (state.pendingTurn && action === 'moveLeft' && state.pendingTurn.dir === -1) {
                state.pendingTurn = null; // Turn succeeded
                state.turnDirection = -1;
                state.distanceSinceLastTurn = 0; // FIX(D-06): reset turn-frequency counter on successful turn
                turnConsumed = true;
            } else if (state.pendingTurn && action === 'moveRight' && state.pendingTurn.dir === 1) {
                state.pendingTurn = null; // Turn succeeded
                state.turnDirection = 1;
                state.distanceSinceLastTurn = 0; // FIX(D-06): reset turn-frequency counter on successful turn
                turnConsumed = true;
            }

            // Update player movement (turn input must not change lane — FIX D-29)
            updatePlayer(dt, turnConsumed ? null : action);

            // Play sound effects based on action
            if (state.soundEnabled) {
                switch (action) {
                    case 'flip':
                    case 'jump': playJump(); break;
                    case 'slide': playSlide(); break;
                    case 'moveLeft':
                    case 'moveRight': playTurn(); break;
                }
            }

            // Update track (generates new pieces, removes old ones)
            const collision = updateTrack(dt);

            // Update coins (spin animation)
            updateCoins(dt);

            // Spawn coin runs ahead of the player (player-position-driven)
            maybeSpawnCoinRun();

            // Update power-ups (timers, spin)
            updatePowerups(dt);

            // Update chaser
            updateChaser(dt);

            // Update educational content (FIX A19)
            updateEducation(action);

            // Get path-aware world position and heading at player's along-track distance
            // FIX(D-28): use state.distance (canonical) instead of removed state.playerZ
            const worldPos = getWorldPositionAt(state.distance);
            const trackHeading = getWorldHeadingAt(state.distance);

            // Update character position (world X from piece, Y from state, world Z from piece)
            updateCharacterPosition(
                worldPos.x + Math.cos(trackHeading) * state.playerX,
                worldPos.y + state.playerY,
                worldPos.z - Math.sin(trackHeading) * state.playerX,
                trackHeading,
                state.isSliding,
                state.flipSpeed ? flipProgress() : 0
            );

            // Update camera using path-aware coordinates
            const playerWorldX = worldPos.x;
            const playerWorldZ = worldPos.z;
            updateCamera(playerWorldX, worldPos.y + state.playerY * .24, playerWorldZ, trackHeading, dt);

            // Update HUD
            updateHUD();

            // Handle coin collection sound (FIX A3: only when a coin was actually collected)
            const coinCollected = checkCoinCollectionSound();
            if (coinCollected && state.soundEnabled && timestamp - lastCoinSoundTime > 80) {
                playCoinCollect();
                lastCoinSoundTime = timestamp;
            }

            // One roar per approach. The chaser must retreat before rearming.
            if (state.chaserDistance >= 5.8) growlArmed = true;
            if (collision) {
                handleCollision(collision);
            } else if (growlArmed && state.chaserDistance <= 4.1 &&
                       state.gamePhase === GAME_PHASE.PLAYING) {
                growlArmed = false;
                if (state.soundEnabled) playChaserGrowl();
            }
        }
    } else if (state.gamePhase === GAME_PHASE.FALLING) {
        if (updateFall(dt)) endRun();
    } else if (state.gamePhase === GAME_PHASE.CAUGHT) {
        if (updateCatch(dt)) endRun();
    }
    render(state.gamePhase === GAME_PHASE.PAUSED || state.gamePhase === GAME_PHASE.LEARNING ||
        state.gamePhase === GAME_PHASE.CHOOSING || state.gamePhase === GAME_PHASE.GAMEOVER);
}

function endRun() {
    state.isDead = true;
    state.gamePhase = GAME_PHASE.GAMEOVER;
    showGameOver();
}

// Track whether a coin was collected this frame (set by coins.js via state.coinCollectedFlag)
function checkCoinCollectionSound() {
    if (state.coinCollectedFlag) { state.coinCollectedFlag = false; return true; }
    return false;
}

// === Handle Collision ===
function handleCollision(collision) {
    // FIX A10: invincibility frames — after a shield break or hit, the player is
    // briefly immune so the same obstacle doesn't re-trigger every frame.
    if (state.invincibleTimer > 0) return;

    if (state.shieldActive) {
        // Shield absorbs the hit
        state.shieldActive = false;
        state.shieldTimer = 0;
        state.invincibleTimer = 1.0; // 1s grace period
        if (state.soundEnabled) playShieldBreak();
        return;
    }

    document.getElementById('advice').textContent = '下次记得  ' + collision.advice;
    clearActions();
    hideEducationOverlay();
    showHUD(false);
    if (['ledge','gap','left','right'].includes(collision.type)) {
        state.gamePhase = GAME_PHASE.FALLING;
        beginFall(collision);
    } else {
        state.gamePhase = GAME_PHASE.CAUGHT;
        beginCatch();
    }
}

// === Resume from pause (FIX D-18: shared by keyboard Esc/P and resume button) ===
function resumeGame() {
    if (state.gamePhase !== GAME_PHASE.PAUSED) return;
    state.gamePhase = GAME_PHASE.PLAYING;
    showScreen(null);
    showHUD(true);
    clearActions(); // drop any queued actions from before the pause
    state.lastTime = performance.now(); // Reset delta time
}

// === Start Game ===
function startGame() {
    state.gamePhase = GAME_PHASE.PLAYING;
    resetFall();
    resetCatch();
    resetPlayer();
    growlArmed = true;
    if (state.soundEnabled) prepareSounds();
    resetTrack();
    updateCamera(0, 0, 0, 0, 1);
    resetEducation(); // FIX(D-20): reset question cadence on restart
    clearActions();

    showScreen(null);
    showHUD(true);
}

// === Setup Button Handlers ===
function setupButtonHandlers() {
    // Play button (menu)
    document.getElementById('playButton')?.addEventListener('click', () => {
        startGame();
    });

    // Settings button
    document.getElementById('settingsButton')?.addEventListener('click', () => {
        showScreen('settings');
    });

    // Settings back
    document.getElementById('settingsBackButton')?.addEventListener('click', () => {
        showScreen('menu');
    });

    // Sound toggle
    document.getElementById('soundToggle')?.addEventListener('change', (e) => {
        state.soundEnabled = e.target.checked;
    });

    // Sensitivity slider
    document.getElementById('sensitivitySlider')?.addEventListener('input', (e) => {
        state.sensitivity = parseInt(e.target.value);
    });

    // Pause button
    document.getElementById('pauseButton')?.addEventListener('click', () => {
        if (state.gamePhase === GAME_PHASE.PLAYING) {
            state.gamePhase = GAME_PHASE.PAUSED;
            showScreen('pause');
        }
    });

    // Resume
    document.getElementById('resumeButton')?.addEventListener('click', () => {
        resumeGame();
    });

    // Restart (from pause)
    document.getElementById('restartButtonPause')?.addEventListener('click', () => {
        startGame();
    });

    // Menu (from pause)
    document.getElementById('menuButtonPause')?.addEventListener('click', () => {
        state.gamePhase = GAME_PHASE.MENU;
        showScreen('menu');
        showHUD(false);
        updateMenuStats();
    });

    // Play again (game over)
    document.getElementById('playAgainButton')?.addEventListener('click', () => {
        if (state.gamePhase === GAME_PHASE.GAMEOVER) startGame();
    });

    // Menu (game over)
    document.getElementById('menuButtonGameOver')?.addEventListener('click', () => {
        state.gamePhase = GAME_PHASE.MENU;
        showScreen('menu');
        showHUD(false);
        updateMenuStats();
    });
}

// === Boot ===
init();
