// Тайная комната в толще камня. Стена перед ней глухая, но старая: трещины да крошка на полу.
// Обе картины, до пролома и после, строятся вместе с ярусом, поэтому сам пролом почти ничего не стоит.
import * as THREE from 'three';
import { Kit, M } from '../gfx/kit.js';
import { WALL, FLOOR, LOW } from './grid.js';
import { codeOf } from './veil.js';
import { LAYER as L } from './themes.js';
import * as P from './props.js';
import { worldMat, wallMat, glowMat } from './objects.js';
import { wallRuns } from './level.js';
import { TAU, RNG } from '../core/util.js';
import { _t } from '../lang.js';

export const SECRETS = { vault: _t('Тайная казна'), arms: _t('Забытая оружейная'), tomb: _t('Усыпальница') };
const lineOf = S => (S.nz ? S.j : S.i) + 1, firstOf = S => (S.nz ? S.i : S.j) - 1; // лицо стены и первая из четырёх клеток, что строятся отдельно

/** Вырезать из отрезков стены место будущего пролома. */
export function cutRuns(runs, S) {
  const line = lineOf(S), a = firstOf(S), b = a + 4; for (let q = runs.length - 1; q >= 0; q--) { const r = runs[q]; if (r.nx !== S.nx || r.nz !== S.nz || r.line !== line || r.s > a || r.e < b) continue; const L = []; if (r.s < a) L.push({ ...r, e: a, e1: 0 }); if (r.e > b) L.push({ ...r, s: b, e0: 0 }); runs.splice(q, 1, ...L); return true; } return false;
}
/** Клетки перед тайной стеной: здесь должно быть пусто. */
export function frontCells(S) { const L = []; for (let q = -1; q <= 2; q++) for (let d = 1; d <= 2; d++) L.push([S.i + S.nz * q + S.nx * d, S.j + S.nx * q + S.nz * d]); return L; }
/** Всё, что изменится от пролома, лежит внутри этого окна. */
export function windowOf(S) { const w = { i0: S.x0 - 5, j0: S.z0 - 5, i1: S.x1 + 6, j1: S.z1 + 6 }; w.has = (i, j) => i >= w.i0 && i <= w.i1 && j >= w.j0 && j <= w.j1; return w; }

/** Трещина: почти прямые отрезки зигзагом вокруг одного направления, к концу она сходит на нет. С одной стороны светлая кромка скола. */
function crack(q, rng, x, y, a, l, w, H, deep = 1) {
  const dark = M(L.dirt, { over: 0, c: [.045, .04, .045] }), edge = M(L.wall, { over: 0, uv: .8, c: [1.35, 1.28, 1.18] }), put = (x, y, X, Y, w0, w1, z, m) => { const l = Math.hypot(X - x, Y - y) || 1, ux = -(Y - y) / l, uy = (X - x) / l; q.quad([x - ux * w0, y - uy * w0, z], [X - ux * w1, Y - uy * w1, z], [X + ux * w1, Y + uy * w1, z], [x + ux * w0, y + uy * w0, z], [0, 0, 1], m); };
  const k = Math.max(2, Math.round(l / .21)); let px = x, py = y, pw = w, e = rng.sign(); for (let i = 1; i <= k; i++) {
    const b = a + e * rng.range(.10, .62), s = l / k * rng.range(.65, 1.35), X = px + Math.cos(b) * s, Y = py + Math.sin(b) * s, W = w * (1 - i / k); e = -e; if (Y < .37 || Y > H - .56 || X < .12 || X > 3.88) break;
    put(px + .008, py - .010, X + .008, Y - .010, pw + .006, W + .003, .010, edge); put(px, py, X, Y, pw, W, .016, dark); if (deep && i < k && rng.chance(.42)) crack(q, rng, X, Y, a + rng.sign() * rng.range(.55, 1.05), l * rng.range(.28, .45), W * .8, H, deep - 1); px = X; py = Y; pw = W;
  }
}
/** Звезда трещин от места удара. */
const star = (q, rng, n, x, y, l, w, H) => { const a = rng.range(0, TAU); for (let i = 0; i < n; i++) crack(q, rng, x, y, a + (i + rng.range(-.3, .3)) / n * TAU, l * rng.range(.6, 1.25), w, H); };
/** Выбитое место: темнота за кладкой и сколотые камни по краю. */
function hole(q, rng, x, y, r) {
  const n = 12, dark = M(L.dirt, { over: 0, c: [.022, .020, .026] }), rim = M(L.wall, { over: 0, uv: .9, c: [.92, .88, .84] }), R = [...Array(n)].map((_, i) => r * rng.range(.80, 1.18) * (i % 3 ? 1 : 1.12)), at = i => { const a = i / n * TAU; return [x + Math.cos(a) * R[i % n] * 1.12, y + Math.sin(a) * R[i % n] * .92]; };
  for (let i = 0; i < n; i += 2) { const A = at(i), B = at(i + 1), C = at(i + 2); q.quad([x, y, .022], [A[0], A[1], .022], [B[0], B[1], .022], [C[0], C[1], .022], [0, 0, 1], dark); }
  for (let i = 0; i < n; i++) { const p = at(i), s = r * rng.range(.17, .34) + .02; q.with([p[0], p[1], -.02, rng.range(-.5, .5), rng.range(-.5, .5), rng.range(0, 6)], e => e.rock(s, rim, { seed: rng.range(0, 99), sq: [1.1, .75, .62], det: 0, rough: .3 })); }
}

/** Решётка вокруг постамента: r — радиус, h — высота. Прутья выходят из железного кольца в полу и уходят в него целиком. */
export const CAGE = { r: .61, h: 2.12, n: 10 };
const slots = q => { const R = CAGE.r; q.lathe([[R - .07, 0], [R - .07, .035], [R + .07, .035], [R + .07, 0]], 24, P.mats.iron({ c: [.44, .42, .44] })); for (let i = 0; i < CAGE.n; i++) { const a = (i + .5) / CAGE.n * TAU; q.with([Math.cos(a) * R, .036, Math.sin(a) * R, -a], e => e.box(.085, .004, .085, M(L.dirt, { over: 0, c: [.03, .027, .032] }))); } };
export function cageKit() {
  const k = new Kit(0), { r: R, h, n } = CAGE, bar = P.mats.iron({ c: [.60, .57, .58] }), hoop = P.mats.iron({ c: [.50, .47, .48] }); for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU; k.with([Math.cos(a) * R, 0, Math.sin(a) * R, -a], q => q.lathe([[.026, 0], [.026, h - .20], [.050, h - .17], [.040, h - .11], [0, h]], 6, bar)); }
  for (const y of [.16, 1.02, h - .30]) k.lathe([[R - .034, y], [R + .040, y], [R + .040, y + .055], [R - .034, y + .055], [R - .034, y]], 24, hoop, { crease: .5 }); return k;
}

export function buildSecret(C) {
  const { S, g, H, T, rng, out, win, isPil, wallOf, plain, torch, FM, topsOf, stepsOf, flame, addL, lights } = C, a = new Kit(0).splitWalls(), b = new Kit(0).splitWalls(), hor = !!S.nz, line = lineOf(S), f0 = firstOf(S), ry = hor ? 0 : Math.PI / 2, key = (i, j) => j * g.w + i, n0 = lights.length;
  const run = { nx: S.nx, nz: S.nz, ry, line, s: f0, e: f0 + 4, e0: 0, e1: 0, hor }, code = codeOf(-S.nx, -S.nz), build = k => k.build(worldMat(), glowMat(), { wall: wallMat() });
  const cells = [...S.cells, ...S.door], mine = new Set(cells.map(([i, j]) => key(i, j))), g2 = { w: g.w, h: g.h, c: Uint8Array.from(g.c), at(i, j) { return i < 0 || j < 0 || i >= this.w || j >= this.h ? WALL : this.c[j * this.w + i]; } }; for (const k of mine) g2.c[k] = FLOOR;
  const wallIn = q => (i, j) => q.at(i, j) === WALL && !isPil(i, j), face = (k, fn) => k.coded(code, () => k.with([hor ? f0 : S.fx, 0, hor ? S.fz : f0 + 4, ry], fn)); // местные оси: x вдоль стены 0…4, z от неё

  // --- до пролома ---
  wallOf(run, plain, a); const cx = 2 + rng.range(-.25, .25), cy = rng.range(.95, 1.25), more = [];
  face(a, q => { crack(q, rng, cx, cy, Math.PI / 2 + rng.range(-.22, .22), 1.05, .017, H); crack(q, rng, cx, cy, -Math.PI / 2 + rng.range(-.35, .35), .72, .017, H); }); a.with([S.fx + S.nx * .42, 0, S.fz + S.nz * .42], q => { for (let i = 0; i < 9; i++) { const t = rng.range(-1.1, 1.1), d = rng.range(-.25, .45), r = rng.range(.025, .085); q.with([hor ? t : d, r * .4, hor ? d : t, rng.range(0, 6)], e => e.rock(r, P.mats.stone({ over: .3 }), { seed: rng.range(0, 99), sq: [1, .7, .9], det: 0 })); } });
  const s1 = rng.int(1, 1e6); for (const last of [0, 1]) { const k = new Kit(0).splitWalls(), r1 = new RNG(s1); face(k, q => { star(q, r1, 6, cx, cy, .85, .022, H); hole(q, rng, cx, cy, last ? .44 : .19); if (last) star(q, rng, 5, cx, cy, 1.45, .030, H); }); const m = build(k); m.visible = false; more.push(m); } // после первого удара и после второго
  const A = build(a); A.add(...topsOf(g, { win, only: true }), build(stepsOf(new Kit(0).splitWalls(), wallIn(g), win.has)), ...more);

  // --- после пролома ---
  const fl = FM(S.kind === 'arms' ? L.floor : L.fancy); for (const [i, j] of cells) b.quad([i, 0, j], [i, 0, j + 1], [i + 1, 0, j + 1], [i + 1, 0, j], [0, 1, 0], fl);
  let back = null; const isW2 = wallIn(g2); wallRuns(g2, isW2, (i, j) => { const c = g2.at(i, j); return c === FLOOR || c === LOW || isPil(i, j); }, r => {
    const o = (r.hor ? r.nz : r.nx) > 0 ? r.line : r.line - 1, first = r.hor ? key(r.s, o) : key(o, r.s); if (mine.has(first)) { wallOf(r, plain, b); if (r.nx === S.nx && r.nz === S.nz && r.line === (hor ? S.z0 : S.x0)) back = r; return; }
    if (r.nx === S.nx && r.nz === S.nz && r.line === line) { if (r.e === f0 + 1) wallOf({ ...r, s: f0, e0: 0 }, plain, b); else if (r.s === f0 + 3) wallOf({ ...r, e: f0 + 4, e1: 0 }, plain, b); }
  });
  const tx = S.nz, tz = S.nx, stone = P.mats.stone({ over: .4 }); for (const e of [-1, 1]) b.coded(codeOf(e * tx, e * tz), k => { // рваные края пролома
    for (let y = .1; y < H - .25; y += rng.range(.22, .40)) { const r = rng.range(.12, .25), d = rng.range(-.92, -.08); k.with([S.fx + tx * e * (1.02 + rng.range(-.02, .07)) + S.nx * d, y, S.fz + tz * e * (1.02 + rng.range(-.02, .07)) + S.nz * d, rng.range(0, 6), rng.range(-.4, .4)], q => q.rock(r, stone, { seed: rng.range(0, 99), sq: [1, rng.range(.55, .8), 1], det: 0, rough: .35 })); }
  });
  for (let i = 0; i < 15; i++) { const e = rng.sign(), t = e * rng.range(.62, 1.35), d = rng.range(-1.4, .75), r = rng.range(.06, .19) * (Math.abs(t) > .8 ? 1 : .6); b.with([S.fx + tx * t + S.nx * d, r * .35, S.fz + tz * t + S.nz * d, rng.range(0, 6)], q => q.rock(r, stone, { seed: rng.range(0, 99), sq: [1, .7, .9], det: 0 })); }

  // --- убранство: u вдоль задней стены от её середины, v от неё к пролому ---
  const wid = hor ? S.w : S.h, dep = hor ? S.h : S.w, at = (u, v) => (hor ? { x: S.cx + u, z: S.z0 + v } : { x: S.x0 + v, z: S.cz - u }), put = (u, v, a, fn) => { const p = at(u, v); b.with([p.x, 0, p.z, ry + a], fn); return p; }, half = wid / 2, spots = { ry, at, wid, dep, urns: [], block: [] }, solid = (u, v, r) => { const p = at(u, v); spots.block.push(g.addBlocker(p.x, p.z, r)); };
  if (back) for (const t of [1.5, wid - 1.5]) torch(back, t, b); const soft = at(0, dep * .5); addL(soft.x, 2.3, soft.z, 6.5, S.kind === 'vault' ? [1, .78, .36] : S.kind === 'arms' ? [.42, .62, 1.15] : T.accent, .62, { fall: .7, flick: .03 });
  const cand = (u, v) => { let F; const p = put(u, v, 0, q => { F = P.candles(q, rng, rng.int(5, 8), .32); }), c = Math.cos(ry), s = Math.sin(ry), l = addL(p.x, .6, p.z, 3.8, [1, .62, .28], .5, { fall: .6 }); for (const f of F) flame(p.x + f[0] * c + f[2] * s, f[1], p.z - f[0] * s + f[2] * c, .075, [1, .62, .25], l); };
  if (S.kind === 'vault') { spots.chest = at(0, .95); const l = at(0, 2.0); addL(l.x, 1.25, l.z, 4.6, [1, .76, .36], .85, { fall: .35, flick: .05 }); spots.heaps = [[-half + 1.2, 1.0, 1], [half - 1.2, 1.05, .88], [-half + .95, dep - 1.7, .66]].map(([u, v, s]) => { solid(u, v, .50 * s); return { ...at(u, v), s }; }); spots.urns.push(at(half - .55, dep - .6), at(half - .6, dep - 1.25), at(-half + .5, 2.2)); }
  if (S.kind === 'arms') { const w = Math.min(2.25, half - 1.15); spots.stands = [[-w, 1.35], [0, 1.0], [w, 1.35]].map(([u, v]) => { put(u, v, 0, q => { P.pedestal(q, .72, .34); slots(q); }); solid(u, v, CAGE.r + .05); return at(u, v); }); for (const u of [-w * .5, w * .5]) put(u, .04, 0, q => q.coded(code, () => P.banner(q, rng))); cand(-half + .6, dep - .7); cand(half - .6, dep - .7); }
  if (S.kind === 'tomb') { const v = 1.95; put(0, v, 0, q => P.coffin(q, rng, { open: true, grand: true, lid: false })); for (const d of [-.7, 0, .7]) solid(0, v + d, .60); const p = at(0, v); spots.lid = { x: p.x, y: .84, z: p.z, ry }; spots.rise = at(0, Math.min(dep - .9, v + 2.0)); for (const e of [-1, 1]) { const u = e * (half - .95); put(u, .75, 0, q => { q.box(.92, .34, .84, P.mats.stone(), { base: true, bevel: .05 }); q.with([0, .34, 0], p => p.add(P.statueGeo(e > 0 ? 1 : 0), P.mats.stone({ uv: .8 }))); }); solid(u, .75, .50); cand(e * 1.35, v + .95); } }
  const B = build(b), mine2 = lights.splice(n0); for (const l of mine2) { l.on = 0; } lights.unshift(...mine2); B.add(...topsOf(g2, { win, only: true }), build(stepsOf(new Kit(0).splitWalls(), isW2, win.has))); B.visible = false;
  return { S, A, B, more, win, cells, spots, lights: mine2, open: false };
}
