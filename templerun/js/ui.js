// Temple Run - UI Updates & Screen Management

import { state, GAME_PHASE, POWERUP, POWER_MODES } from './config.js';
import { formatNumber } from './utils.js';

// === Screen Elements ===
const screens = {};

// === Initialize UI ===
export function initUI() {
    screens.loading = document.getElementById('loadingScreen');
    screens.menu = document.getElementById('menuScreen');
    screens.settings = document.getElementById('settingsScreen');
    screens.hud = document.getElementById('gameHUD');
    screens.pause = document.getElementById('pauseScreen');
    screens.gameover = document.getElementById('gameOverScreen');

    // Set initial high score and total coins
    updateMenuStats();
}

// === Show/Hide Screens ===
export function showScreen(screenId) {
    // Hide all screens first
    for (const [id, el] of Object.entries(screens)) {
        if (el) el.style.display = 'none';
    }

    // Show requested screen
    if (screens[screenId]) {
        screens[screenId].style.display = 'flex';
    }
}

export function showHUD(show) {
    if (screens.hud) {
        screens.hud.style.display = show ? 'block' : 'none';
    }
}

// === Update HUD (called each frame) ===
export function updateHUD() {
    if (state.gamePhase !== GAME_PHASE.PLAYING) return;

    const scoreEl = document.getElementById('hudScore');
    const coinsEl = document.getElementById('hudCoins');
    const distEl = document.getElementById('hudDistance');

    if (scoreEl) scoreEl.textContent = formatNumber(state.score);
    if (coinsEl) coinsEl.textContent = state.coins;
    if (distEl) distEl.textContent = Math.floor(state.distance) + 'm';

    // Update power-up indicators
    updatePowerupIndicators();
}

// === Update Power-up Indicators ===
let lastStatus = '';
function updatePowerupIndicators() {
    const labels = [];
    function label(type, text) {
        const mode = POWER_MODES[type];
        labels.push('<span style="color:'+mode.color+'">'+mode.name+' '+text+'</span>');
    }
    if (state.fullTimer>0) {
        const shield = state.shieldActive ? '护盾 ×1' : '护盾已用';
        label('all',Math.ceil(state.fullTimer)+' 秒<small>双倍加速 · 自动吸金 · '+shield+'</small>');
    } else {
        const next = state.activePowerups.find(p=>p._trackDist>state.distance && p._trackDist-state.distance<14);
        if(next) label(next._type,['← 左','↑ 中','右 →'][next._lane+1]);
        if(state.boostActive) label(state.strongBoost?'super':'boost', Math.ceil(state.boostTimer)+'秒');
        if(state.shieldActive) label('shield', Math.ceil(state.shieldTimer)+'秒');
        if(state.magnetActive) label('magnet', Math.ceil(state.magnetTimer)+'秒');
        if (!labels.length) label('all','充能 '+state.chargeCoins+' / '+POWERUP.FULL_COINS);
    }
    const status = labels.join('');
    if(status!==lastStatus) {
        document.getElementById('hudPowerups').innerHTML = status;
        lastStatus = status;
    }
}

// === Update Menu Stats ===
export function updateMenuStats() {
    const hsEl = document.getElementById('menuHighScore');
    const tcEl = document.getElementById('menuTotalCoins');
    if (hsEl) hsEl.textContent = formatNumber(state.highScore);
    if (tcEl) tcEl.textContent = formatNumber(state.totalCoins);
}

// === Show Game Over ===
export function showGameOver() {
    // Update high score
    if (state.score > state.highScore) {
        state.highScore = state.score;
        localStorage.setItem('templeRunHighScore', state.highScore.toString());
    }
    localStorage.setItem('templeRunTotalCoins', state.totalCoins.toString());

    const finalScore = document.getElementById('finalScore');
    const finalCoins = document.getElementById('finalCoins');
    const finalDist = document.getElementById('finalDistance');
    const finalHS = document.getElementById('finalHighScore');

    if (finalScore) finalScore.textContent = formatNumber(state.score);
    if (finalCoins) finalCoins.textContent = state.coins;
    if (finalDist) finalDist.textContent = Math.floor(state.distance) + 'm';
    if (finalHS) finalHS.textContent = formatNumber(state.highScore);

    showScreen('gameover');
    showHUD(false);
}

// === Loading Progress ===
export function updateLoadingProgress(progress) {
    const bar = document.getElementById('loadingBar');
    const text = document.getElementById('loadingText');
    if (bar) bar.style.width = progress + '%';
    if (text) text.textContent = progress >= 100 ? '准备就绪!' : `加载中... ${Math.floor(progress)}%`;
}
