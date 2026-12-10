/**
 * input.js — 键盘 + 触摸输入采集（重写阶段一）
 *
 * 职责单一：把原始按键/滑动翻译成四个语义事件：
 *   swipeLeft | swipeRight | swipeUp(jump) | swipeDown(slide)
 * 与渲染完全解耦——本模块只产出事件队列，不接触 Three.js、不认识 player。
 * main.js 每帧 drainEvents() 取走并路由。
 */
const SWIPE_THRESHOLD = 30; // px，低于该距离视为 tap 忽略

export class InputManager {
  /**
   * @param {HTMLElement} targetEl 监听元素（canvas 或 window）
   */
  constructor(targetEl) {
    this.el = targetEl;
    this.queue = [];          // 待消费语义事件
    this._touchStart = null;

    this._onKey = (e) => this.handleKey(e);
    this._onTouchStart = (e) => this.handleTouchStart(e);
    this._onTouchEnd = (e) => this.handleTouchEnd(e);

    window.addEventListener('keydown', this._onKey);
    targetEl.addEventListener('touchstart', this._onTouchStart, { passive: true });
    targetEl.addEventListener('touchend', this._onTouchEnd, { passive: true });
  }

  handleKey(e) {
    switch (e.code) {
      case 'ArrowLeft':  case 'KeyA': this.push('swipeLeft');  break;
      case 'ArrowRight': case 'KeyD': this.push('swipeRight'); break;
      case 'ArrowUp':    case 'KeyW': case 'Space': this.push('swipeUp');   break;
      case 'ArrowDown':  case 'KeyS': this.push('swipeDown');  break;
      default: return;
    }
    e.preventDefault();
  }

  handleTouchStart(e) {
    const t = e.changedTouches[0];
    if (!t) return;
    this._touchStart = { x: t.clientX, y: t.clientY };
  }

  handleTouchEnd(e) {
    if (!this._touchStart) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - this._touchStart.x;
    const dy = t.clientY - this._touchStart.y;
    this._touchStart = null;

    // 取绝对值更大的轴作为主方向
    if (Math.abs(dx) > Math.abs(dy)) {
      if (Math.abs(dx) >= SWIPE_THRESHOLD) this.push(dx < 0 ? 'swipeLeft' : 'swipeRight');
    } else {
      if (Math.abs(dy) >= SWIPE_THRESHOLD) this.push(dy < 0 ? 'swipeUp' : 'swipeDown');
    }
  }

  /** 入队一个语义事件 */
  push(event) {
    this.queue.push(event);
  }

  /** 排空队列（main.js 每帧调用一次） */
  drainEvents() {
    const out = this.queue;
    this.queue = [];
    return out;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey);
    this.el.removeEventListener('touchstart', this._onTouchStart);
    this.el.removeEventListener('touchend', this._onTouchEnd);
  }
}
