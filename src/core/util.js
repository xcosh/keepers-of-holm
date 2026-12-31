// Общая математика: случайность с зерном, плавности, пружины, шум.
import { GROUP } from '../lang.js';
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, x) => clamp((x - a) / (b - a));
export const smooth = (a, b, x) => { const t = inv(a, b, x); return t * t * (3 - 2 * t); };
/** Экспоненциальное сближение, не зависящее от частоты кадров. */
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
export const wrapAng = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
export const angDiff = (a, b) => wrapAng(b - a);
export const dampAng = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));
/** Поворот к цели с предельной скоростью. */
export const turnTo = (a, b, max) => { const d = angDiff(a, b); return Math.abs(d) <= max ? b : a + Math.sign(d) * max; };
export const hyp = (x, y) => Math.sqrt(x * x + y * y);
export const dist = (a, b) => hyp(a.x - b.x, a.z - b.z);
export const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export const angTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
export const fmt = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
export const pct = n => `${Math.round(n * 1000) / 10}%`.replace('.', ',');

export const ease = {
  inQ: t => t * t, outQ: t => 1 - (1 - t) * (1 - t),
  inOut: t => t * t * (3 - 2 * t),
  outC: t => 1 - (1 - t) ** 3, inC: t => t * t * t,
  outBack: t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
  outElastic: t => t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 8 - 0.75) * TAU / 3) + 1,
};

/** Воспроизводимый генератор случайных чисел (sfc32). */
export class RNG {
  constructor(seed = (Math.random() * 2 ** 32) >>> 0) {
    this.seed = seed >>> 0;
    let h = this.seed ^ 0xdeadbeef;
    const mix = () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
    this.a = mix(); this.b = mix(); this.c = mix(); this.d = 1;
    for (let i = 0; i < 12; i++) this.next();
  }
  next() {
    const t = (this.a + this.b + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return (t >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  chance(p) { return this.next() < p; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  gauss() { return (this.next() + this.next() + this.next() + this.next() - 2) * 1.0; }
  /** Взвешенный выбор: [[вес, значение], …] */
  weighted(list) {
    let sum = 0; for (const [w] of list) sum += w;
    let r = this.next() * sum;
    for (const [w, v] of list) if ((r -= w) <= 0) return v;
    return list[list.length - 1][1];
  }
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr;
  }
  fork() { return new RNG((this.next() * 2 ** 32) >>> 0); }
}
export const rnd = new RNG();

/** Пружина с заданной частотой и затуханием: основа «живых» вторичных движений. */
export class Spring {
  constructor(x = 0, freq = 4, damp = 0.6) { this.x = x; this.v = 0; this.f = freq; this.z = damp; }
  update(target, dt) {
    const w = this.f * TAU, n = Math.max(1, Math.ceil(dt * this.f * 8));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (w * w * (target - this.x) - 2 * this.z * w * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  kick(v) { this.v += v; }
}

// Гладкий шум на решётке, для расстановки и неровностей геометрии
const hash2 = (x, y, s) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise2(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return lerp(lerp(hash2(xi, yi, s), hash2(xi + 1, yi, s), u), lerp(hash2(xi, yi + 1, s), hash2(xi + 1, yi + 1, s), u), v);
}
export function fbm2(x, y, s = 0, o = 4) {
  let a = 0.5, r = 0, n = 0;
  for (let i = 0; i < o; i++) { r += a * noise2(x, y, s + i * 17); n += a; x *= 2.03; y *= 2.03; a *= 0.5; }
  return r / n;
}
/** Одномерный плавный шум −1…1, для дрожания огня и дыхания. */
export function wob(t, s = 0) { return noise2(t, s * 13.7, 5) * 2 - 1; }

export const hexRGB = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
/** sRGB hex → линейный цвет */
export const lin = h => hexRGB(h).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
export function hsl(h, s, l) {
  h = ((h % 1) + 1) % 1; const a = s * Math.min(l, 1 - l);
  const f = n => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
export const css = c => `rgb(${c.map(v => Math.round(clamp(v) ** (1 / 2.2) * 255)).join(',')})`;

/** Очень маленькая шина событий. */
export class Bus {
  constructor() { this.m = new Map(); }
  on(k, f) { if (!this.m.has(k)) this.m.set(k, new Set()); this.m.get(k).add(f); return () => this.m.get(k).delete(f); }
  emit(k, ...a) { const s = this.m.get(k); if (s) for (const f of [...s]) f(...a); }
}
export const bus = new Bus();
/** Число с пробелами между тысячами. */
export const thou = v => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, GROUP);
