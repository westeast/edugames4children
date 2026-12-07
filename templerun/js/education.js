// Temple Run - Educational Content System
// FIX(A19): Add educational elements for children (math, literacy, colors)

import { state } from './config.js';

// === Educational Content Database ===
const MATH_QUESTIONS = [
    { q: '3 + 5 = ?', options: ['6', '7', '8', '9'], answer: 2 },
    { q: '12 - 4 = ?', options: ['6', '7', '8', '9'], answer: 1 },
    { q: '6 × 3 = ?', options: ['15', '16', '18', '21'], answer: 2 },
    { q: '15 ÷ 3 = ?', options: ['3', '4', '5', '6'], answer: 2 },
    { q: '7 + 8 = ?', options: ['13', '14', '15', '16'], answer: 2 },
];

const CHINESE_QUESTIONS = [
    { q: '哪个字是"山"？', options: ['川', '山', '水', '火'], answer: 1 },
    { q: '哪个字是"水"？', options: ['山', '石', '水', '土'], answer: 2 },
    { q: '哪个字是"人"？', options: ['入', '人', '八', '义'], answer: 1 },
    { q: '哪个字是"大"？', options: ['太', '犬', '夫', '大'], answer: 3 },
    { q: '哪个字是"上"？', options: ['下', '上', '卜', '卡'], answer: 1 },
];

const COLOR_QUESTIONS = [
    { q: '红色是哪种颜色？', options: ['🔴', '🔵', '🟢', '🟡'], answer: 0 },
    { q: '蓝色是哪种颜色？', options: ['🔴', '🔵', '🟢', '🟡'], answer: 1 },
    { q: '绿色是哪种颜色？', options: ['🔴', '🔵', '🟢', '🟡'], answer: 2 },
    { q: '黄色是哪种颜色？', options: ['🔴', '🔵', '🟢', '🟡'], answer: 3 },
];

const ALL_QUESTIONS = [...MATH_QUESTIONS, ...CHINESE_QUESTIONS, ...COLOR_QUESTIONS];

// === Educational State ===
let educationEnabled = true;
let currentQuestion = null;
let questionTimer = 0;
let questionsAnswered = 0;
let questionsCorrect = 0;
let lastQuestionDistance = 0;

// === Initialize Education System ===
export function initEducation() {
    // Create question display element
    const questionEl = document.createElement('div');
    questionEl.id = 'educationQuestion';
    questionEl.className = 'education-question';
    questionEl.style.cssText = `
        position: fixed;
        top: 80px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(0, 0, 0, 0.8);
        color: white;
        padding: 20px 30px;
        border-radius: 15px;
        font-size: 24px;
        text-align: center;
        z-index: 1000;
        display: none;
        max-width: 600px;
    `;
    document.body.appendChild(questionEl);

    // Create options container
    const optionsEl = document.createElement('div');
    optionsEl.id = 'educationOptions';
    optionsEl.className = 'education-options';
    optionsEl.style.cssText = `
        position: fixed;
        top: 180px;
        left: 50%;
        transform: translateX(-50%);
        display: none;
        gap: 15px;
        z-index: 1000;
    `;
    document.body.appendChild(optionsEl);

    // Create feedback element
    const feedbackEl = document.createElement('div');
    feedbackEl.id = 'educationFeedback';
    feedbackEl.className = 'education-feedback';
    feedbackEl.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        font-size: 48px;
        font-weight: bold;
        z-index: 1001;
        display: none;
        animation: feedbackPop 0.5s ease-out;
    `;
    document.body.appendChild(feedbackEl);

    // Add CSS animation
    const style = document.createElement('style');
    style.textContent = `
        @keyframes feedbackPop {
            0% { transform: translate(-50%, -50%) scale(0); }
            50% { transform: translate(-50%, -50%) scale(1.2); }
            100% { transform: translate(-50%, -50%) scale(1); }
        }
        .education-option {
            background: rgba(255, 255, 255, 0.9);
            color: #333;
            padding: 15px 25px;
            border-radius: 10px;
            font-size: 20px;
            cursor: pointer;
            transition: all 0.2s;
            border: 3px solid transparent;
        }
        .education-option:hover {
            transform: scale(1.1);
            border-color: #ffd700;
        }
        .education-option.correct {
            background: #4caf50;
            color: white;
            border-color: #2e7d32;
        }
        .education-option.wrong {
            background: #f44336;
            color: white;
            border-color: #c62828;
        }
    `;
    document.head.appendChild(style);
}

// === Show Question ===
function showQuestion() {
    if (!educationEnabled || state.gamePhase !== 'playing') return;

    // Select random question
    currentQuestion = ALL_QUESTIONS[Math.floor(Math.random() * ALL_QUESTIONS.length)];
    questionTimer = 10; // 10 seconds to answer

    const questionEl = document.getElementById('educationQuestion');
    const optionsEl = document.getElementById('educationOptions');

    if (!questionEl || !optionsEl) return;

    // Display question
    questionEl.textContent = currentQuestion.q;
    questionEl.style.display = 'block';

    // Display options
    optionsEl.innerHTML = '';
    optionsEl.style.display = 'flex';

    currentQuestion.options.forEach((option, index) => {
        const optionEl = document.createElement('div');
        optionEl.className = 'education-option';
        optionEl.textContent = option;
        optionEl.onclick = () => handleAnswer(index);
        optionsEl.appendChild(optionEl);
    });

    questionsAnswered++;
}

// === Handle Answer ===
function handleAnswer(selectedIndex) {
    if (!currentQuestion) return;

    const isCorrect = selectedIndex === currentQuestion.answer;
    const feedbackEl = document.getElementById('educationFeedback');
    const optionsEl = document.getElementById('educationOptions');

    if (isCorrect) {
        questionsCorrect++;
        state.coins += 2; // Bonus coins for correct answer
        state.scoreBonus += 100; // FIX(D-19): persistent bonus score (survives player.js recalc)

        if (feedbackEl) {
            feedbackEl.textContent = '✓ 正确！+2 🪙';
            feedbackEl.style.color = '#4caf50';
            feedbackEl.style.display = 'block';
            setTimeout(() => {
                feedbackEl.style.display = 'none';
            }, 1000);
        }
    } else {
        if (feedbackEl) {
            feedbackEl.textContent = '✗ 错误';
            feedbackEl.style.color = '#f44336';
            feedbackEl.style.display = 'block';
            setTimeout(() => {
                feedbackEl.style.display = 'none';
            }, 1000);
        }
    }

    // Highlight correct/wrong answers
    if (optionsEl) {
        const options = optionsEl.querySelectorAll('.education-option');
        options.forEach((opt, index) => {
            opt.onclick = null;
            if (index === currentQuestion.answer) {
                opt.classList.add('correct');
            } else if (index === selectedIndex && !isCorrect) {
                opt.classList.add('wrong');
            }
        });
    }

    // Hide question after delay
    setTimeout(() => {
        const questionEl = document.getElementById('educationQuestion');
        if (questionEl) questionEl.style.display = 'none';
        if (optionsEl) optionsEl.style.display = 'none';
        currentQuestion = null;
    }, 1500);
}

// === Update Education System (called each frame) ===
export function updateEducation(dt) {
    if (!educationEnabled || state.gamePhase !== 'playing') return;

    // Show question every 50 meters
    if (state.distance - lastQuestionDistance >= 50) {
        lastQuestionDistance = state.distance;
        showQuestion();
    }

    // Countdown timer for current question
    if (currentQuestion) {
        questionTimer -= dt;
        if (questionTimer <= 0) {
            // Time's up - auto-fail
            handleAnswer(-1);
        }
    }
}

// === Get Education Stats ===
export function getEducationStats() {
    return {
        answered: questionsAnswered,
        correct: questionsCorrect,
        accuracy: questionsAnswered > 0 ? (questionsCorrect / questionsAnswered * 100).toFixed(1) : 0
    };
}

// === Reset Education State (FIX D-20: called on restart so question cadence resets) ===
export function resetEducation() {
    lastQuestionDistance = 0;
    currentQuestion = null;
    questionTimer = 0;
    questionsAnswered = 0;
    questionsCorrect = 0;
    // Hide any visible question UI from the previous run
    const questionEl = document.getElementById('educationQuestion');
    const optionsEl = document.getElementById('educationOptions');
    const feedbackEl = document.getElementById('educationFeedback');
    if (questionEl) questionEl.style.display = 'none';
    if (optionsEl) optionsEl.style.display = 'none';
    if (feedbackEl) feedbackEl.style.display = 'none';
}

// === Hide Education Overlay (FIX D-41: called on death so the question overlay
// (z-index:1000) doesn't stay on top of the game-over screen (z-index:10)) ===
export function hideEducationOverlay() {
    currentQuestion = null;
    questionTimer = 0;
    const questionEl = document.getElementById('educationQuestion');
    const optionsEl = document.getElementById('educationOptions');
    const feedbackEl = document.getElementById('educationFeedback');
    if (questionEl) questionEl.style.display = 'none';
    if (optionsEl) optionsEl.style.display = 'none';
    if (feedbackEl) feedbackEl.style.display = 'none';
}

// === Toggle Education Mode ===
export function toggleEducation(enabled) {
    educationEnabled = enabled;
    if (!enabled) {
        // Hide any visible questions
        const questionEl = document.getElementById('educationQuestion');
        const optionsEl = document.getElementById('educationOptions');
        if (questionEl) questionEl.style.display = 'none';
        if (optionsEl) optionsEl.style.display = 'none';
        currentQuestion = null;
    }
}