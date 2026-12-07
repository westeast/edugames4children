// Temple Run - Main Game Entry Point

import { state, GAME_PHASE } from './config.js';
import { initEngine, updateCamera, render } from './engine.js';
import { setupKeyboardControls, setupTouchControls, setupMobileOrientation, getNextAction, clearActions, setResumeHandler } from './controls.js';
import { loadCharacter, updateCharacterPosition, playAnimation } from './character.js';
import { updatePlayer, playerHit, resetPlayer } from './player.js';
import { initTrack, updateTrack, resetTrack, getWorldPositionAt, getWorldHeadingAt } from './track.js';
import { initCoins, updateCoins, maybeSpawnCoinRun } from './coins.js';
import { initPowerups, updatePowerups, loadPowerupModels } from './powerups.js';
import { loadChaser, updateChaser, chaserCatchUp } from './chaser.js';
import { initUI, showScreen, showHUD, updateHUD, showGameOver, updateLoadingProgress, updateMenuStats } from './ui.js';
import { playJump, playSlide, playCoinCollect, playPowerupCollect, playHit, playDeath, playTurn, playChaserGrowl, playShieldBreak, playBoostStart } from './audio.js';
import { initEducation, updateEducation, toggleEducation, resetEducation, hideEducationOverlay } from './education.js';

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

    // Load chaser (demon monkey)
    updateLoadingProgress(50);
    const chaserRoot = await loadChaser(scene);
    updateLoadingProgress(55);

    // Initialize track system (NOW ASYNC - loads real GLB track pieces)
    await initTrack(scene);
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

    console.log('Temple Run initialized with real track pieces!');
}

// === Main Game Loop ===
let lastCoinSoundTime = 0;
let lastGrowlTime = 0;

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
            updateEducation(dt);

            // Get path-aware world position and heading at player's along-track distance
            // FIX(D-28): use state.distance (canonical) instead of removed state.playerZ
            const worldPos = getWorldPositionAt(state.distance);
            const trackHeading = getWorldHeadingAt(state.distance);

            // Update character position (world X from piece, Y from state, world Z from piece)
            updateCharacterPosition(
                worldPos.x,
                state.playerY,
                worldPos.z,
                trackHeading,
                state.isSliding
            );

            // Update camera using path-aware coordinates
            const playerWorldX = worldPos.x;
            const playerWorldZ = worldPos.z;
            updateCamera(playerWorldX, state.playerY, playerWorldZ, trackHeading, dt);

            // Update HUD
            updateHUD();

            // Handle coin collection sound (FIX A3: only when a coin was actually collected)
            const coinCollected = checkCoinCollectionSound();
            if (coinCollected && state.soundEnabled && timestamp - lastCoinSoundTime > 80) {
                playCoinCollect();
                lastCoinSoundTime = timestamp;
            }

            // Chaser growl (when close)
            if (state.chaserDistance < 10 && state.soundEnabled && timestamp - lastGrowlTime > 3000) {
                playChaserGrowl();
                lastGrowlTime = timestamp;
            }

            // Handle collision
            if (collision) {
                handleCollision(collision);
            }
        }

    } else if (state.gamePhase === GAME_PHASE.PAUSED) {
        // Don't update game state, just render
    } else if (state.gamePhase === GAME_PHASE.MENU || state.gamePhase === GAME_PHASE.GAMEOVER) {
        // Slow camera rotation for visual interest on menu
        if (state.gamePhase === GAME_PHASE.MENU) {
            // Gentle camera animation
        }
    }

    // Always render (FIX A2: pause no longer skips this)
    render();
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

    // Player dies
    const died = playerHit();
    if (died) {
        state.gamePhase = GAME_PHASE.GAMEOVER;
        hideEducationOverlay(); // FIX(D-41): education question overlay (z-index:1000) must not cover the game-over screen (z-index:10)
        if (state.soundEnabled) playDeath();

        // Chaser catches up
        chaserCatchUp();

        // Show game over screen after brief delay
        setTimeout(() => {
            if (state.gamePhase === GAME_PHASE.GAMEOVER) showGameOver();
        }, 1000);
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
    resetPlayer();
    resetTrack();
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

    // Education toggle (FIX A19)
    document.getElementById('educationToggle')?.addEventListener('change', (e) => {
        toggleEducation(e.target.checked);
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
        startGame();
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
