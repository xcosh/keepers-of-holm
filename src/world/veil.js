// Какие стены видны в полный рост. Решает только поворот камеры: если за стеной (вверх по экрану) есть ход,
// она стоит низкой и ничего не заслоняет, остальные — высокие. Ходьба героя здесь не меняет ничего.
import * as THREE from 'three';
import { U } from '../gfx/shared.js';

export const CUT = .78; // высота низкой стены
export const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** Метки для шейдера (aL.z): 1 — своя клетка; 4…7 — стена в стороне DIR4; 9, 10…13 — то же, но видно лишь у низких; 16…19 — срез; 100+n — арка n, 200+n — её низкий вариант. */
export const codeOf = (nx, nz) => 4 + DIR4.findIndex(d => d[0] === Math.sign(nx) && d[1] === Math.sign(nz));
const REACH = 3.0; // насколько высокая стена закрывает пол за собой
const NONE = U.uVeil.value; // пустая карта: все стены высокие

export class Veil {
  constructor(g, solid, doors = []) {
    this.g = g; this.w = g.w; this.h = g.h; const n = g.w * g.h, N = n + g.w; /* последняя строка — арки */ this.solid = new Uint8Array(n); for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) this.solid[j * g.w + i] = solid(i, j) ? 1 : 0;
    this.want = new Uint8Array(N); this.cur = new Float32Array(N); this.data = new Uint8Array(N); this.doors = doors; this.yaw = null; this.move = false;
    const t = this.tex = new THREE.DataTexture(this.data, g.w, g.h + 1, THREE.RedFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.NearestFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  }
  _solid(i, j) { return i < 0 || j < 0 || i >= this.w || j >= this.h || this.solid[j * this.w + i] === 1; }
  _calc(yaw) {
    const { w, h, want } = this, ux = -Math.sin(yaw), uz = -Math.cos(yaw), P = []; for (let t = .3; t <= REACH; t += .25) for (const o of [-.45, 0, .45]) P.push(ux * t - uz * o, uz * t + ux * o);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let v = 0; if (this._solid(i, j)) for (let k = 0; k < P.length; k += 2) if (!this._solid(Math.floor(i + .5 + P[k]), Math.floor(j + .5 + P[k + 1]))) { v = 1; break; } want[j * w + i] = v; }
    // открытые клетки берут значение соседней стены: так не остаётся полосок на углах
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (this._solid(i, j)) continue; let v = 0; for (let b = -1; b <= 1 && !v; b++) for (let a = -1; a <= 1; a++) if ((a || b) && this._solid(i + a, j + b) && i + a >= 0 && j + b >= 0 && i + a < w && j + b < h && want[(j + b) * w + i + a]) { v = 1; break; } want[j * w + i] = v; }
    // арка видна, только если обе стены по её бокам высокие
    this.doors.forEach((d, e) => { const n = Math.ceil(d.w / 2), side = s => { for (let q = n - 1; q <= n + 1; q++) { const i = Math.floor(d.dx ? d.x : d.x + s * q), j = Math.floor(d.dx ? d.z + s * q : d.z); if (this._solid(i, j)) return want[j * w + i] ?? 0; } return 0; }; if (e < w) want[w * h + e] = side(1) || side(-1) ? 1 : 0; });
  }
  /** Доля «низкости» клетки: 0 — стена высокая, 1 — низкая. */
  at(i, j) { return i < 0 || j < 0 || i >= this.w || j >= this.h ? 0 : this.cur[j * this.w + i]; }
  update(yaw, dt = 0, snap = false) {
    U.uVeil.value = this.tex; const turned = this.yaw === null || Math.abs(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw))) > .035; if (this.yaw === null) snap = true;
    if (turned) { this.yaw = yaw; this._calc(yaw); this.move = true; } if (!this.move && !snap) return; let left = false; const { cur, want, data } = this, d = snap ? 1 : dt / .28;
    for (let k = 0; k < cur.length; k++) { if (cur[k] !== want[k]) { cur[k] = want[k] > cur[k] ? Math.min(want[k], cur[k] + d) : Math.max(want[k], cur[k] - d); if (cur[k] !== want[k]) left = true; } data[k] = cur[k] * 255; } this.move = left; this.tex.needsUpdate = true;
  }
  /** Стену проломили: клетки стали проходом, высота соседних стен меняется плавно. */
  open(cells) { for (const [i, j] of cells) this.solid[j * this.w + i] = 0; if (this.yaw !== null) { this._calc(this.yaw); this.move = true; } }
  /** Убрать за собой: иначе следующий кадр загрузит старую карту заново и она останется навсегда. */
  dispose() { if (U.uVeil.value === this.tex) U.uVeil.value = NONE; this.tex.dispose(); }
}
