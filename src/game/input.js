// Мышь и клавиатура. Игра спрашивает состояние, разовые нажатия уходят в onKey.
import { clamp } from '../core/util.js';
import { CELLS } from './data.js';

export const KEYS = { flask: 'KeyQ', use: 'KeyE', dash: 'Space', bag: 'KeyI', stars: 'KeyT', hero: 'KeyC', map: 'Tab', portal: 'KeyR', s1: 'Digit1', s2: 'Digit2', s3: 'Digit3', s4: 'Digit4', s5: 'Digit5', s6: 'Digit6', s7: 'Digit7', s8: 'Digit8' };
const STEP = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
export class Input {
  constructor(G, el) {
    this.G = G; this.el = el; this.shut = null; /* чьё окно закрыл этот щелчок */ this.down = new Set(); this.x = innerWidth / 2; this.y = innerHeight / 2; this.over = false; this.l = this.lDown = this.lUp = false; this.shift = false; this.held = Array(CELLS).fill(false); this.rot = 0; this.moved = 0;
    const on = (t, k, f, o) => t.addEventListener(k, f, o), C = () => G.playing && !G.ui?.modal;
    /** Нажатие на игровом поле; сюда же приходят нажатия поверх подписей вещей. */
    this.press = e => {
      const was = !C(), used = G.used; G.audio.start(); this.at(e); if (was) { if (!G.playing || e.button === 1 || !G.ui?.away?.() || e.button) return; } /* щелчок мимо окна закрывает его, и герой сразу идёт */ el.setPointerCapture?.(e.pointerId); if (e.button === 0) { this.l = this.lDown = true; this.shut = was ? used : null; } else if (e.button === 2) { this.held[0] = true; G.hero.press('skill', 0); } else if (e.button === 1) { this.rot = 1; this.moved = 0; e.preventDefault(); }
    }; on(el, 'pointerdown', this.press);
    on(window, 'pointermove', e => { if (this.rot) { const dx = e.clientX - this.x; this.moved += Math.abs(dx); G.turn(-dx * .0062); } this.at(e); });
    on(window, 'pointerup', e => { if (e.button === 0) { if (this.l) this.lUp = true; this.l = false; } else if (e.button === 2) this.held[0] = false; else if (e.button === 1) { if (this.rot && this.moved < 4) G.resetYaw(); this.rot = 0; } });
    on(window, 'pointercancel', () => this.clear()); on(window, 'blur', () => { this.clear(); G.onBlur?.(); });
    on(el, 'contextmenu', e => e.preventDefault()); on(el, 'auxclick', e => e.preventDefault()); on(el, 'mousedown', e => { if (e.button === 1) e.preventDefault(); });
    on(window, 'wheel', e => { if (e.target !== el && !(C() && e.target.closest?.('.labs'))) return; e.preventDefault(); G.zoom(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * .0042); }, { passive: false });
    on(window, 'keydown', e => {
      if ((e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) && e.code !== 'Escape') return; G.audio.start(); const k = e.code; if (k === 'Tab' && e.target.closest?.('.letter')) return; /* в окне отзыва Tab ходит по кнопкам */ if (['Tab', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault(); if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.repeat) return; this.down.add(k); this.shift = e.shiftKey; if (!G.playing) { G.ui?.onKey?.(k); return; }
      if (k === 'Escape') return G.ui?.escape(); if (k === KEYS.bag) return G.ui?.toggle('bag'); if (k === KEYS.hero) return G.ui?.toggle('bag'); if (k === KEYS.stars || k === 'KeyK') return G.ui?.toggle('stars'); if (k === KEYS.map || k === 'KeyM') return G.ui?.toggleMap(); if (k === 'Home') return G.resetCam(); if (!C()) { if (STEP.includes(k) && G.ui?.away?.()) this.down.add(k); return; }
      if (k === KEYS.dash) return G.hero.press('dash'); if (k === KEYS.flask) return G.hero.press('flask'); if (k === KEYS.use) return G.hero.press('use'); if (k === KEYS.portal) return G.townPortal(); for (let i = 1; i < CELLS; i++) if (k === KEYS['s' + i]) { this.held[i] = true; G.hero.press('skill', i); return; }
    });
    on(window, 'keyup', e => { this.down.delete(e.code); this.shift = e.shiftKey; for (let i = 1; i < CELLS; i++) if (e.code === KEYS['s' + i]) this.held[i] = false; });
  }
  at(e) { this.x = e.clientX; this.y = e.clientY; }
  clear() { this.down.clear(); this.l = this.lDown = this.lUp = false; this.held.fill(false); this.rot = 0; this.shift = false; }
  key(n) { const d = this.down; return n === 'wasd' ? d.has('KeyW') || d.has('KeyA') || d.has('KeyS') || d.has('KeyD') || d.has('ArrowUp') || d.has('ArrowDown') : d.has(n); }
  /** Направление с клавиш относительно камеры. */
  dir(yaw) {
    const d = this.down, f = (d.has('KeyW') || d.has('ArrowUp') ? 1 : 0) - (d.has('KeyS') || d.has('ArrowDown') ? 1 : 0), r = (d.has('KeyD') ? 1 : 0) - (d.has('KeyA') ? 1 : 0); if (!f && !r) return null; const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), x = fx * f + rx * r, z = fz * f + rz * r, l = Math.hypot(x, z); return { x: x / l, z: z / l };
  }
  /** Поворот камеры стрелками. */
  turn(dt) { const d = this.down, k = (d.has('ArrowLeft') ? 1 : 0) - (d.has('ArrowRight') ? 1 : 0); if (k) this.G.turn(k * dt * 2.2); }
}
