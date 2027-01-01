import { state, GAME_PHASE } from './config.js';
import { clearActions } from './controls.js';
import { challenge } from './challenges.js';
import { initLibrary } from './library.js';

let subject, progress;
let mode, panel, clue, lanes, meter, result, resume;
let round, answered, correct, streak, best;

export function initEducation() {
    initLibrary();
    subject = document.getElementById('subject');
    subject.value = localStorage.getItem('runnerSubject') || 'mix';
    subject.onchange = () => localStorage.setItem('runnerSubject',subject.value);
    progress = {};
    for (const key of ['han','en','math']) {
        progress[key] = Number(localStorage.getItem('runnerProgress:'+key)) || 0;
    }
    panel = document.getElementById('treasure');
    clue = panel.querySelector('strong');
    lanes = [...panel.querySelectorAll('span')];
    meter = panel.querySelector('i');
    result = document.getElementById('treasureResult');
    mode = document.getElementById('learningMode');
    mode.value = localStorage.getItem('runnerLearningMode') ||
        (localStorage.getItem('runnerTreasure') === 'off' ? 'off' : 'run');
    subject.disabled = mode.value === 'off';
    mode.onchange = () => {
        subject.disabled = mode.value === 'off';
        localStorage.setItem('runnerLearningMode',mode.value);
    };
    resume = document.getElementById('continueRun');
    resume.onclick = continueRun;
    lanes.forEach((lane,i)=>lane.onclick=()=>choose(i));
    window.addEventListener('keydown', e=>{
        if (state.gamePhase !== GAME_PHASE.LEARNING || e.repeat) return;
        if (['1','2','3'].includes(e.key)) choose(Number(e.key)-1);
        else if (e.key==='Escape') continueRun();
        else return;
        e.preventDefault();
    });
    resetEducation();
}

export function resetEducation() {
    round = null;
    answered = correct = streak = best = 0;

    result.textContent = '';
    hideEducationOverlay();
}

export function hideEducationOverlay() {
    panel.hidden = true;
    state.treasurePace = 1;
}

function choose(index) {
    if (state.gamePhase !== GAME_PHASE.LEARNING || round.done) return;
    finish(index);
    resume.textContent = '继续跑';
    resume.focus();
}

function continueRun() {
    if (state.gamePhase !== GAME_PHASE.LEARNING) return;
    hideEducationOverlay();
    clearActions();
    state.lastTime = performance.now();
    state.gamePhase = GAME_PHASE.PLAYING;
}

function begin(piece) {
    const sequence = ['han','math','en'];
    const next = sequence[(sequence.indexOf(localStorage.getItem('runnerLastSubject'))+1)%sequence.length];
    const key = subject.value === 'mix' ? next : subject.value;
    const task = challenge(key,progress[key]);
    round = {piece, ...task, selected:-1, done:false};
    const paused = mode.value === 'pause';
    panel.classList.toggle('study',paused);
    resume.hidden = !paused;
    if (paused) {
        state.gamePhase = GAME_PHASE.LEARNING;
        clearActions();
        resume.textContent = '跳过这题';
    }
    clue.textContent = paused ? task.prompt.replace('左右换道','点选答案') : task.prompt;
    lanes.forEach((lane,i)=>{
        const [text,py] = task.choices[i];
        lane.className = '';
        lane.tabIndex = paused ? 0 : -1;
        lane.setAttribute('role',paused ? 'button' : 'presentation');
        lane.onkeydown = e=>{
            if (paused && (e.key==='Enter' || e.key===' ')) {
                e.preventDefault();
                choose(i);
            }
        };
        lane.textContent = task.kind === 'pinyin' ? py : text;
        if (task.kind === 'tone') {
            const reading = document.createElement('small');
            reading.textContent = py;
            lane.prepend(reading);
        }
    });
    panel.hidden = false;
    panel.classList.remove('solved');
}

function finish(selected) {
    const {subject:key,answer} = round;
    localStorage.setItem('runnerProgress:'+key, String(++progress[key]));
    localStorage.setItem('runnerLastSubject',key);
    round.done = true;
    answered++;
    const match = selected===answer;
    streak = match ? streak+1 : 0;
    best = Math.max(best,streak);
    const bonus = 100 + Math.min(streak-1,4)*25;
    if (match) {
        correct++;
        state.scoreBonus += bonus;
        state.coinCollectedFlag = true;
    }
    lanes[answer].className = 'winner';
    panel.classList.add('solved');
    clue.textContent = [round.reveal,
        match ? '★ +'+bonus : '下次再试'].join('  ');
    result.textContent = '寻宝成功 '+correct+' / '+answered+'　最高连中 '+best;
}

export function updateEducation() {
    if (mode.value === 'off') return;
    const piece = state.trackPieces.find(p=>p._pieceZ<=state.distance &&
        state.distance<p._pieceZ+p._pieceLength);
    if (!piece?.treasure || state.boostActive) {
        if (!panel.hidden) hideEducationOverlay();
        return;
    }
    const d = state.distance-piece._pieceZ;
    if (d<3 || d>=23.5) {
        if (!panel.hidden) hideEducationOverlay();
        return;
    }
    if (round?.piece !== piece) {
        if (d>6) return;
        begin(piece);
    }
    if (panel.hidden || state.gamePhase === GAME_PHASE.LEARNING) return;
    // Keep a readable choice window even late in a fast run.
    state.treasurePace = Math.min(1,(round.kind === 'math' ? 2.5 : 3.6)/state.runSpeed);
    if (round.done) return;
    const selected = Math.round(state.playerX)+1;
    if (selected!==round.selected) {
        lanes.forEach((el,i)=>el.classList.toggle('selected',i===selected));
        round.selected = selected;
    }
    meter.style.transform = 'scaleX('+Math.max(0,(18-d)/15)+')';
    if (d>=18) finish(selected);
}

export function getEducationStats() {
    return {answered,correct,accuracy:answered ? +(100*correct/answered).toFixed(1) : 0};
}
