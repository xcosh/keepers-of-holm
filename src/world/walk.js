// Ходьба героя. Если прямая свободна, он бежит прямо; если нет — один раз находит дорогу по полуметровой сетке и держится её,
// срезая до самой дальней видимой точки. Дорогу герой не меняет, пока не изменится цель или сам ярус, поэтому не топчется.
import { FLOOR, WATER } from './grid.js';
import { angDiff, clamp, hyp } from '../core/util.js';

const R0 = .32, PULL = .335, WIDE = .37, SOFT = 1.6; // радиус героя, запас на прямой, запас в узлах сетки, цена полуметра сквозь бочки
/** Квадрат расстояния от отрезка до клетки. */
function gap2(x0, z0, dx, dz, d2, i, j) {
  let a = 0, b = 1; const cut = (p, d, lo) => { if (Math.abs(d) < 1e-9) { if (p < lo || p > lo + 1) b = -1; return; } let u = (lo - p) / d, v = (lo + 1 - p) / d; if (u > v) { const t = u; u = v; v = t; } if (u > a) a = u; if (v < b) b = v; }; cut(x0, dx, i); cut(z0, dz, j); if (a <= b) return 0;
  const box = (x, z) => (x - clamp(x, i, i + 1)) ** 2 + (z - clamp(z, j, j + 1)) ** 2; let m = Math.min(box(x0, z0), box(x0 + dx, z0 + dz));
  for (let q = 0; q < 4; q++) { const cx = i + (q & 1), cz = j + (q >> 1), k = d2 > 1e-9 ? clamp(((cx - x0) * dx + (cz - z0) * dz) / d2) : 0; m = Math.min(m, (cx - x0 - dx * k) ** 2 + (cz - z0 - dz * k) ** 2); } return m;
}
/** Пройдёт ли круг радиуса r по прямой. what: 1 — смотрим только стены, 2 — только вещи, 3 — всё. То, от чего уходим или чего касаемся боком, не мешает. */
export function clear(g, x0, z0, x1, z1, r, what = 3) {
  const dx = x1 - x0, dz = z1 - z0, d2 = dx * dx + dz * dz, d = Math.sqrt(d2) || 1e-9, ux = dx / d, uz = dz / d, ax = Math.min(x0, x1) - r, bx = Math.max(x0, x1) + r, az = Math.min(z0, z1) - r, bz = Math.max(z0, z1) + r;
  if (what & 1) for (let j = Math.floor(az); j <= Math.floor(bz); j++) for (let i = Math.floor(ax); i <= Math.floor(bx); i++) {
    const c = g.at(i, j); if (c === FLOOR || c === WATER || Math.abs((i + .5 - x0) * uz - (j + .5 - z0) * ux) > r + .7072 || gap2(x0, z0, dx, dz, d2, i, j) >= r * r) continue;
    const px = clamp(x0, i, i + 1) - x0, pz = clamp(z0, j, j + 1) - z0; if (px * px + pz * pz < r * r && px * ux + pz * uz <= .02) continue; return false;
  }
  if (what & 2) for (let j = Math.max(0, Math.floor(az / 4)); j <= Math.min(g.oh - 1, Math.floor(bz / 4)); j++) for (let i = Math.max(0, Math.floor(ax / 4)); i <= Math.min(g.ow - 1, Math.floor(bx / 4)); i++) for (const b of g.occ[j * g.ow + i]) {
    const vx = b.x - x0, vz = b.z - z0, k = vx * ux + vz * uz; if (k <= 0) continue; const q = Math.min(k, d), D = Math.min(r + b.r, Math.sqrt(vx * vx + vz * vz) - .004); if ((vx - ux * q) ** 2 + (vz - uz * q) ** 2 < D * D) return false;
  }
  return true;
}
const TR = new Int32Array(24);
/** Куда идти по полю расстояний, чтобы не ступать от клетки к клетке: самая дальняя клетка дороги, до которой круг радиуса r пройдёт по прямой. */
export function ahead(g, x, z, r, out, most = 14) {
  const w = g.w; let k = Math.floor(z) * w + Math.floor(x), n = 0; while (n < most && (k = g.down(k)) >= 0) TR[n++] = k; if (!n) return false;
  let q = n - 1; while (q > 0 && !clear(g, x, z, TR[q] % w + .5, ((TR[q] / w) | 0) + .5, r)) q--; out.x = TR[q] % w + .5; out.z = ((TR[q] / w) | 0) + .5; return true;
}
/** Есть ли здесь место кругу радиуса r: 1 — да, 0 — нет, 3 — мешают только бочки и урны, их герой выбивает плечом. */
function room(g, x, z, r) {
  for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) if (!g.pass(i, j) && (x - clamp(x, i, i + 1)) ** 2 + (z - clamp(z, j, j + 1)) ** 2 < r * r) return 0;
  let v = 1; const q = g.occ[Math.floor(z / 4) * g.ow + Math.floor(x / 4)]; if (q) for (const b of q) if ((b.x - x) ** 2 + (b.z - z) ** 2 < (b.r + r) ** 2) { if (!b.soft || b.soft.snare) return 0; v = 3; } return v;
}

/** Полуметровая сетка яруса: где герой помещается и как добраться. */
class Net {
  constructor(g) { this.g = g; this.w = g.w * 2 + 1; this.h = g.h * 2 + 1; const n = this.w * this.h; this.ok = new Uint8Array(n); this.c = new Float32Array(n); this.from = new Int32Array(n); this.m = new Uint32Array(n); this.q = 0; this.rev = -1; this.H = []; }
  can(i, j) { if (i < 0 || j < 0 || i >= this.w || j >= this.h) return 0; const k = j * this.w + i; let v = this.ok[k]; if (!v) v = this.ok[k] = room(this.g, i / 2, j / 2, WIDE) || 2; return v === 2 ? 0 : v; }
  push(k, f) { const H = this.H; let i = H.length; H.push([f, k]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= f) break; H[i] = H[p]; H[p] = [f, k]; i = p; } }
  pop() { const H = this.H, r = H[0], e = H.pop(); if (H.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= e[0]) break; H[i] = H[c]; i = c; } H[i] = e; } return r; }
  /** Дорога от o к точке. Ищем место, где меньше всего «сколько не дошли + w × сколько пробежали»: далеко в обход ради малого не бежим.
   *  (hx, hz) — куда уже бежим: повернуть назад дороже. back — цена начать от цели прочь. */
  route(o, x, z, w, hx = 0, hz = 0, back = 0) {
    const g = this.g, W = this.w, st = ++this.q, D = hyp(x - o.x, z - o.z), ux = (x - o.x) / (D || 1), uz = (z - o.z) / (D || 1), aim = room(g, x, z, R0 - .01) === 1; if (this.rev !== g.rev) { this.ok.fill(0); this.rev = g.rev; } this.H.length = 0;
    const put = (k, c, from, h) => { if (this.m[k] === st && this.c[k] <= c) return; this.m[k] = st; this.c[k] = c; this.from[k] = from; this.push(k, c + h); }, a = Math.round(o.x * 2), b = Math.round(o.z * 2);
    for (let q = 1, n = 0; q < 4 && !n; q++) for (let j = -q; j <= q; j++) for (let i = -q; i <= q; i++) { if (this.can(a + i, b + j) !== 1) continue; const X = (a + i) / 2, Z = (b + j) / 2, vx = X - o.x, vz = Z - o.z, l = hyp(vx, vz) || 1e-6; if (q < 3 && !clear(g, o.x, o.z, X, Z, R0 - .03)) continue; n++; put((b + j) * W + a + i, l + (hx || hz ? .7 * (1 - (vx * hx + vz * hz) / l) : 0) + back * Math.max(0, -(vx * ux + vz * uz) / l), -1, hyp(x - X, z - Z)); }
    let best = D, end = -1, fin = false;
    while (this.H.length) {
      const [f, k] = this.pop(); if (w * f >= best - 1e-6) break; const i = k % W, j = (k - i) / W, X = i / 2, Z = j / 2, c = this.c[k], h = hyp(x - X, z - Z); if (c + h < f - 1e-4) continue;
      const full = aim && h < .85 && clear(g, X, Z, x, z, R0 - .01), s = full ? w * (c + h) : h + w * c; if (s < best - 1e-6) { best = s; end = k; fin = full; }
      for (let q = 0; q < 8; q++) { const u = NI[q], v = NJ[q], y = this.can(i + u, j + v); if (!y) continue; if (u && v && !(this.can(i + u, j) && this.can(i, j + v)) && !room(g, X + u / 4, Z + v / 4, R0)) continue; const e = (j + v) * W + i + u; put(e, c + (u && v ? .70711 : .5) + (y === 3 ? SOFT : 0), k, hyp(x - (i + u) / 2, z - (j + v) / 2)); }
    }
    const p = []; for (let k = end; k >= 0; k = this.from[k]) p.push({ x: (k % W) / 2, z: Math.floor(k / W) / 2 }); p.reverse(); if (fin) p.push({ x, z }); let l = p.length ? hyp(p[0].x - o.x, p[0].z - o.z) : 0; for (let i = 1; i < p.length; i++) l += hyp(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); return { p, l, fin };
  }
}
const NI = [1, -1, 0, 0, 1, 1, -1, -1], NJ = [0, 0, 1, -1, 1, -1, 1, -1];

export class Walker {
  constructor(r = R0) { this.r = r; this.side = 0; this.sideT = -9; this.reset(); }
  reset() { this.rt = null; this.sx = this.sz = 1e9; this.st = 0; }
  plan(g, o, x, z, w, t, back = 0) { const n = g.net || (g.net = new Net(g)), v = hyp(o.vx || 0, o.vz || 0), q = v > 1 ? 1 / v : 0, R = n.route(o, x, z, w, (o.vx || 0) * q, (o.vz || 0) * q, back); R.i = 0; R.gx = x; R.gz = z; R.rev = g.rev; R.t = t; return (this.rt = R); }
  /** По найденной дороге: к самой дальней видимой её точке. null — пришли. */
  follow(g, o) {
    const R = this.rt, p = R.p, n = p.length - 1; if (n < 0) return null; let k = Math.min(n, R.i + 60); while (k > R.i && !clear(g, o.x, o.z, p[k].x, p[k].z, PULL)) k--; while (k < n && hyp(p[k].x - o.x, p[k].z - o.z) < .22) k++; R.i = k;
    const q = p[k], vx = q.x - o.x, vz = q.z - o.z, l = hyp(vx, vz); if (k === n && (R.done ||= l < (R.fin ? .1 : .2) || (l < .5 && vx * (o.vx || 0) + vz * (o.vz || 0) < 0))) return null; return Math.atan2(vx, vz);
  }
  /** Застрял: почти не сдвинулся за время T. */
  slow(o, t, T = .5) { if (t - this.st < T) return false; const s = this.st && hyp(o.x - this.sx, o.z - this.sz) < .3; this.sx = o.x; this.sz = o.z; this.st = t; return s; }
  /** Куда шагнуть, чтобы прийти к точке; stop — на каком расстоянии от неё уже хорошо, far — ради неё бежим и в далёкий обход (вещь, сундук, лестница). null — ближе не подойти. */
  to(g, o, x, z, t, stop = 0, far = false) {
    const dx = x - o.x, dz = z - o.z, D = hyp(dx, dz), e = Math.max(0, D - stop), w = far ? .01 : D / (4 * D + 10); if (D < .03) return null; if (clear(g, o.x, o.z, o.x + dx / D * e, o.z + dz / D * e, PULL - .02)) { this.rt = null; return Math.atan2(dx, dz); }
    const R = this.rt; if (!R || R.hold || R.rev !== g.rev || hyp(R.gx - x, R.gz - z) > .5 || (this.slow(o, t) && t - R.t > .5)) this.plan(g, o, x, z, w, t); return this.follow(g, o);
  }
  /** Зажатая кнопка: бежим за курсором, а он едет вместе с камерой. Начатый обход доводим до конца, пока курсор на экране не сдвинули. */
  hold(g, o, x, z, t) {
    const dx = x - o.x, dz = z - o.z, D = hyp(dx, dz), f = Math.min(1, 9 / D), X = o.x + dx * f, Z = o.z + dz * f; if (D < .45) { this.rt = null; return null; } if (clear(g, o.x, o.z, X, Z, PULL - .02)) { this.rt = null; return Math.atan2(dx, dz); }
    let R = this.rt; const n = R?.p.length, left = n ? hyp(R.p[n - 1].x - o.x, R.p[n - 1].z - o.z) : 0;
    if (!R?.hold || R.rev !== g.rev || (R.far ? hyp(dx - R.dx, dz - R.dz) > 1.2 || left < .4 || this.slow(o, t) : t - R.t > .2 || hyp(dx - R.dx, dz - R.dz) > .5)) { R = this.plan(g, o, X, Z, D * f / (1.6 * D * f + 2), t, 3); R.hold = true; R.dx = dx; R.dz = dz; const q = R.p[R.p.length - 1]; R.far = !!q && R.l > 1.25 * hyp(q.x - o.x, q.z - o.z) + .4; if (R.l < .35) R.p.length = 0; } return this.follow(g, o);
  }
  /** Бег клавишами: круглую вещь на дороге герой огибает сам, стены не обходит. */
  glide(g, o, a0, t) {
    const L = .95, most = 1.35, B = [], q0 = L + 1.4; for (let j = Math.max(0, Math.floor((o.z - q0) / 4)); j <= Math.min(g.oh - 1, Math.floor((o.z + q0) / 4)); j++) for (let i = Math.max(0, Math.floor((o.x - q0) / 4)); i <= Math.min(g.ow - 1, Math.floor((o.x + q0) / 4)); i++) for (const b of g.occ[j * g.ow + i]) {
      const vx = b.x - o.x, vz = b.z - o.z, d = hyp(vx, vz), R = b.r + this.r + .04; if (d < 1e-6 || d - R > L || B.some(e => e.b === b)) continue; B.push({ b, a: Math.atan2(vx, vz), d, R, h: d > R ? Math.asin(R / d) : Math.PI / 2 + Math.min(.45, (R - d) * 3) });
    }
    const hit = a => B.some(b => Math.abs(angDiff(a, b.a)) < b.h - .002); if (!B.length || !hit(a0)) return a0;
    const s0 = t - this.sideT < .5 ? this.side : 0; let best = null, bs = 1e9;
    for (const b of B) for (const s of [-1, 1]) { const a = b.a + s * (b.h + .012), e = angDiff(a0, a), q = Math.abs(e) + (s0 && Math.sign(e) !== s0 ? 1.1 : 0); if (q >= bs || Math.abs(e) > most || hit(a)) continue; const l = Math.min(L, Math.sqrt(Math.max(0, b.d * b.d - b.R * b.R)) + .35); if (!clear(g, o.x, o.z, o.x + Math.sin(a) * l, o.z + Math.cos(a) * l, this.r - .02, 1)) continue; bs = q; best = a; }
    if (best !== null) { this.side = Math.sign(angDiff(a0, best)); this.sideT = t; } return best ?? a0;
  }
  /** Щелчок по полу: куда на самом деле идти. За стену, к которой далеко в обход, герой не бежит: он идёт в ту сторону, пока можно.
   *  held — кнопку держали и отпустили: герой добегает туда, куда уже бежал, и новых обходов не начинает. */
  spot(g, o, x, z, t = 0, held = false) { const H = this.rt; if (held && H?.hold) { const q = H.p[H.p.length - 1]; H.hold = false; if (!q || H.done) return null; H.gx = q.x; H.gz = q.z; return { x: q.x, z: q.z }; } if (clear(g, o.x, o.z, x, z, PULL - .02) && room(g, x, z, R0 - .01) === 1) { this.rt = null; return { x, z }; } const D = hyp(x - o.x, z - o.z), R = this.plan(g, o, x, z, D / (2.2 * D + 3), t, 1.5), q = R.p[R.p.length - 1]; if (!q) return { x: o.x, z: o.z }; R.gx = q.x; R.gz = q.z; return { x: q.x, z: q.z }; }
}
