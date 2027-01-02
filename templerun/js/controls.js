// Temple Run - Input Controls

import { state, GAME_PHASE } from './config.js';

let resumeFromPause = () => {};
export function setResumeHandler(fn) { resumeFromPause = fn; }

const actions = [];
const bindings = {
    ArrowLeft: 'moveLeft', KeyA: 'moveLeft',
    ArrowRight: 'moveRight', KeyD: 'moveRight',
    ArrowUp: 'jump', KeyW: 'jump', Space: 'flip',
    ArrowDown: 'slide', KeyS: 'slide',
    Escape: 'pause', KeyP: 'pause'
};

export function getNextAction() {
    return actions.shift() ?? null;
}

export function clearActions() {
    actions.length = 0;
    state.swipeStart = null;
    state.keys = {};
}

function queueAction(action) {
    if (action === 'pause') clearActions();
    if (actions.length < 3) actions.push(action);
}

export function setupKeyboardControls() {
    window.addEventListener('keydown', e => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
        const action = bindings[e.code];
        if (!action) return;
        const resume = state.gamePhase === GAME_PHASE.PAUSED && action === 'pause';
        if (!resume && state.gamePhase !== GAME_PHASE.PLAYING) return;

        e.preventDefault();
        if (e.repeat) return;
        if (resume) {
            clearActions();
            resumeFromPause();
            return;
        }
        state.keys[e.code] = true;
        queueAction(action);
    });
    window.addEventListener('keyup', e => { state.keys[e.code] = false; });
    window.addEventListener('blur', clearActions);
}

// A pointer produces at most one action. Dispatch as soon as the finger
// crosses the threshold so a late release doesn't miss an obstacle.
export function setupTouchControls() {
    const canvas = document.querySelector('canvas');
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => {
        if (state.gamePhase !== GAME_PHASE.PLAYING) return;
        if (!e.isPrimary || state.swipeStart) {
            state.swipeStart = null;
            return;
        }
        if (e.button !== 0) return;
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        state.swipeStart = { id: e.pointerId, x: e.clientX, y: e.clientY };
        state.swipeStartTime = performance.now();
    });
    canvas.addEventListener('pointermove', readGesture);
    canvas.addEventListener('pointerup', readGesture);
    const cancel = e => {
        if (state.swipeStart?.id === e.pointerId) state.swipeStart = null;
    };
    canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('lostpointercapture', cancel);
}

function readGesture(e) {
    const start = state.swipeStart;
    if (!start || start.id !== e.pointerId) return;
    const elapsed = performance.now() - state.swipeStartTime;
    if (state.gamePhase !== GAME_PHASE.PLAYING || elapsed > 450) {
        state.swipeStart = null;
        return;
    }

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const major = Math.max(Math.abs(dx), Math.abs(dy));
    const minor = Math.min(Math.abs(dx), Math.abs(dy));
    const threshold = 40 - state.sensitivity * 2;
    if (major >= threshold && major > minor * 1.15) {
        state.swipeStart = null;
        if (Math.abs(dx) > Math.abs(dy)) queueAction(dx > 0 ? 'moveRight' : 'moveLeft');
        else queueAction(dy < 0 ? 'jump' : 'slide');
    } else if (e.type === 'pointerup') {
        state.swipeStart = null;
        if (elapsed <= 250 && major <= 10 && !start.moved) queueAction('flip');
    } else if (major > 10) {
        start.moved = true;
    }
}

// Both orientations are playable. Keep the existing game.js entry point.
export function setupMobileOrientation() {
    const prompt = document.getElementById('landscapePrompt');
    if (prompt) prompt.style.display = 'none';
}
