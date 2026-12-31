// Строит видимое подземелье по плану: стены с карнизами, полы, арки, утварь, факелы.
import * as THREE from 'three';
import { Kit, M } from '../gfx/kit.js';
import { U, zoneAt } from '../gfx/shared.js';
import { WALL, FLOOR, PIT, LOW, WATER } from './grid.js';
import { WY, DEPTH, bedY, shoreField, buildBanks, buildWater, pickSeeps, seepMark, WaterLife } from './water.js';
import { growFlora } from './flora.js';
import { Shoal } from './fish.js';
import { LAYER as L } from './themes.js';
import * as P from './props.js';
import { worldMat, wallMat, glowMat, meshOf } from './objects.js';
import { Veil, CUT, DIR4, codeOf } from './veil.js';
import { LOOK } from './look.js';
import { cutRuns, frontCells, windowOf, buildSecret } from './secret.js';
import { angDiff, clamp, noise2, fbm2, TAU, smooth } from '../core/util.js';

/** Карта уровня для шейдеров: затенение у стен, грязь, влага (выше .75 — струйки и лужи), расстояние до берега. */
export function levelTexture(grid, { seed = 0, extra } = {}) {
  const S = 4, W = grid.w * S, H = grid.h * S, d = new Uint8Array(W * H * 4); paint(d, grid, seed, extra, 0, 0, W, H);
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.userData = { seed, extra }; t.needsUpdate = true; return t;
}
/** Стену проломили: тени у стен внутри окна посчитать заново. */
export function repaint(t, grid, w) { const S = 4; paint(t.image.data, grid, t.userData.seed, t.userData.extra, Math.max(0, w.i0) * S, Math.max(0, w.j0) * S, Math.min(grid.w, w.i1 + 1) * S, Math.min(grid.h, w.j1 + 1) * S); t.needsUpdate = true; }
function paint(d, grid, seed, extra, x0, y0, x1, y1) {
  const S = 4, W = grid.w * S; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const wx = (x + .5) / S, wz = (y + .5) / S, ci = Math.floor(wx), cj = Math.floor(wz); let m = 9;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) if (grid.opaque(i, j)) { const px = clamp(wx, i, i + 1), pz = clamp(wz, j, j + 1), q = Math.hypot(wx - px, wz - pz); if (q < m) m = q; }
    const o = (y * W + x) * 4, open = smooth(-.05, .95, m), n = fbm2(wx * .21, wz * .21, seed, 3), n2 = fbm2(wx * .13, wz * .13, seed + 40, 3); d[o] = 255 * open; d[o + 1] = 255 * smooth(.42, .70, n + (1 - open) * .12); d[o + 2] = 188 * smooth(.38, .66, n2); d[o + 3] = 0; if (extra) extra(d, o, wx, wz);
  }
}
/** Отрезки стен: {x0,x1 вдоль, направление нормали, концы внутр./внеш.} */
export function wallRuns(grid, isWall, isOpen, cb) {
  const at = (i, j) => (i < 0 || j < 0 || i >= grid.w || j >= grid.h ? 'w' : isWall(i, j) ? 'w' : isOpen(i, j) ? 'o' : 'x');
  const DIR = [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]];
  for (const [nx, nz, ry] of DIR) {
    const hor = nz !== 0, A = hor ? grid.h : grid.w, B = hor ? grid.w : grid.h, cell = (a, b) => (hor ? [b, a] : [a, b]);
    for (let a = 0; a < A; a++) { let s = -1; const face = b => { if (b < 0 || b >= B) return false; const [i, j] = cell(a, b); return at(i, j) === 'o' && at(i - nx, j - nz) === 'w'; };
      for (let b = 0; b <= B; b++) { const f = b < B && face(b); if (f && s < 0) s = b; if (!f && s >= 0) { const end = (q, d) => { const [i, j] = cell(a, q); return at(i, j) === 'w' ? -1 : at(i - nx, j - nz) === 'w' ? 0 : 1; }; const e0 = end(s - 1), e1 = end(b), line = hor ? (nz > 0 ? a : a + 1) : (nx > 0 ? a : a + 1); cb({ nx, nz, ry, line, s, e: b, e0, e1, hor }); s = -1; } } }
  }
}
/** Поставить строителя вдоль отрезка: x — вдоль, z — от стены. */
export function onRun(k, r, fn) { // начало координат — левый (в местных осях) конец
  const len = r.e - r.s, rev = r.nz < 0 || r.nx > 0; const p = rev ? r.e : r.s; const x = r.hor ? p : r.line, z = r.hor ? r.line : p; const a = rev ? r.e1 : r.e0, b = rev ? r.e0 : r.e1; k.with([x, 0, z, r.ry], q => fn(q, len, a, b)); }
export const runPoint = (r, t, off = 0) => { const p = r.s + t; return r.hor ? { x: p, z: r.line + r.nz * off } : { x: r.line + r.nx * off, z: p }; };

/** Верх стен: чуть заметная кромка у проходов, дальше темнота. Одна сетка на уровень, тянется и за край карты. */
export function wallTops(g, H, isPil, { B = 13, code = 1, k0 = .15, far = 99, win = null, only = false } = {}) {
  const x0 = only ? win.i0 : -B, z0 = only ? win.j0 : -B, W = (only ? win.i1 + 1 : g.w + B) - x0 + 1, h = (only ? win.j1 + 1 : g.h + B) - z0 + 1, P = [], N = [], T = [], C = [], A = [], I = [], D = [], solid = (i, j) => i < 0 || j < 0 || i >= g.w || j >= g.h || (g.at(i, j) === WALL && !isPil(i, j));
  for (let q = 0; q < h; q++) for (let p = 0; p < W; p++) {
    const x = p + x0, z = q + z0; let m = 9; for (let b = -4; b < 4; b++) for (let a = -4; a < 4; a++) if (!solid(x + a, z + b)) { const dx = a >= 0 ? a : -a - 1, dz = b >= 0 ? b : -b - 1; m = Math.min(m, Math.hypot(dx, dz)); }
    const k = m > 3.6 ? 0 : k0 * Math.exp(-1.25 * m) * smooth(3.6, 2.2, m); D.push(m); P.push(x, H, z); N.push(0, 1, 0); T.push(x * .3, z * .3); C.push(k * .82, k, k * 1.14); A.push(L.trim, -.45 * Math.exp(-m), code, 0);
  }
  for (let q = 0; q < h - 1; q++) for (let p = 0; p < W - 1; p++) if (solid(p + x0, q + z0) && (only || !win || !win.has(p + x0, q + z0))) { const a = q * W + p, b = a + 1, c = a + W, d = c + 1; if (Math.min(D[a], D[b], D[c], D[d]) <= far) I.push(a, c, d, a, d, b); }
  const o = new THREE.BufferGeometry(); for (const [n, d, s] of [['position', P, 3], ['normal', N, 3], ['uv', T, 2], ['color', C, 3], ['aL', A, 4]]) o.setAttribute(n, new THREE.Float32BufferAttribute(d, s)); o.setIndex(I); const m = new THREE.Mesh(o, wallMat()); m.castShadow = code === 1; m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
}

export function buildDungeon(gfx, fx, D, theme, rng) {
  const g = D.grid, H = theme.wallH, k = new Kit(16).splitWalls(), lights = [], T = theme, pil = new Set(D.pillars.map(p => p.j * g.w + p.i)), out = { grid: g, group: null, lights, inter: [], breakables: [], theme, D, spots: [], tombs: [], traps: [], occ: [] /* что может заслонить бойца */ };
  if (T.zone) U.uZone.value.set(...T.zone); const AC = (x, z) => (zoneAt(x, z) > .5 ? T.accent2 : T.accent), mixC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const isPil = (i, j) => pil.has(j * g.w + i), holes = new Set(), key = (i, j) => j * g.w + i, used = new Uint8Array(g.w * g.h);
  // спуск: вырез в полу
  if (D.exit && D.layout !== 'boss') { const r = D.exit, dry = (x, z, open) => { const a = Math.floor(x) - 1, b = Math.floor(z) - 1; if (g.roomAt(x, z) !== r.id) return false; for (let j = b - 1; j < b + 3; j++) for (let i = a; i < a + 3; i++) { const q = g.at(i, j); if (q === WATER || (q === WALL && (open || j >= b))) return false; } return true; }, c = g.near(r.cx, r.cz, .9, 6, (x, z) => dry(x, z, true)) /* у верхней ступени не должно быть ни пруда, ни столба */ || g.near(r.cx, r.cz, .9, 6, (x, z) => dry(x, z)) || g.near(r.cx, r.cz, .9, 6), i0 = Math.floor(c.x) - 1, j0 = Math.floor(c.z) - 1; D.stairs = { x: i0 + 1.5, z: j0 + .2, i0, j0 }; for (let j = j0; j < j0 + 3; j++) for (let i = i0; i < i0 + 3; i++) { if (g.at(i, j) === WALL) continue; g.set(i, j, LOW); holes.add(key(i, j)); } }
  // вода и сырость: берега, струйки по стенам
  const basin = T.pond.style === 'basin', shore = shoreField(g, rng.int(0, 999), basin), allRuns = []; wallRuns(g, (i, j) => g.at(i, j) === WALL && !isPil(i, j), (i, j) => { const c = g.at(i, j); return c === FLOOR || c === WATER || c === LOW || isPil(i, j); }, r => allRuns.push(r)); const S = D.secret, win = S && windowOf(S); if (S) cutRuns(allRuns, S);
  const seeps = pickSeeps(allRuns, rng, T.seep, shore), wetAt = seepMark(seeps); g.bed = shore.any ? (basin ? () => -DEPTH * .75 : (x, z) => bedY(shore(x, z))) : null; Object.assign(out, { shore, basin, seeps, pondPts: [], ponds: [], drop: T.accent.map(v => .55 + v * .35), fly: T.pond.c.map((v, i) => .25 + v * 2.4 + T.accent[i] * .5) });
  U.uLvl.value?.dispose(); out.lvl = U.uLvl.value = levelTexture(g, { seed: rng.int(0, 999), extra: (d, o, x, z) => { const m = wetAt(x, z); if (m > .01) d[o + 2] = Math.max(d[o + 2], 255 * (.74 + .26 * m)); d[o + 3] = 255 * clamp(.5 + shore(x, z) / 6); } }); U.uLvlRect.value.set(0, 0, 1 / g.w, 1 / g.h);
  U.uWater.value.set(WY, DEPTH, shore.any ? T.pond.glow : 0, shore.any ? 1 : 0); U.uMoss.value.set(L.moss, 1.6, T.moss, .30); U.uSoil.value.set(...T.soil, basin || !shore.any ? 0 : 1); U.uSeep.value = seeps.length ? 1 : 0; { const e = T.pond.edge || { c: [.2, .4, .1], kind: 0, k: 0 }; U.uWatE.value.set(...e.c, e.kind); U.uWatK.value = LOOK.edge ? e.k : 0; }
  U.uWet.value = T.wet; U.uSnow.value = 0; U.uOver.value.set(...T.over); U.uOverTint.value.setRGB(...T.overTint);

  // --- полы ---
  const roomLayer = D.rooms.map(r => (r.kind === 'boss' || r.kind === 'crystal' || r.kind === 'vault' || (r.hall && rng.chance(.6)) || (T.T.fancy && rng.chance(.5)) ? L.fancy : rng.chance(.72) ? L.floor : L.floor2)), fm = {};
  const FM = l => fm[l] || (fm[l] = M(l, { world: true, uv: l === L.fancy ? .25 : T.uvF, over: l === L.fancy ? .75 : 1 }));
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
    const c = g.at(i, j), id = key(i, j); if ((c === FLOOR || c === LOW || isPil(i, j)) && !holes.has(id)) { const r = g.room[id], l = r >= 0 ? roomLayer[r] : L.floor2; k.quad([i, 0, j], [i, 0, j + 1], [i + 1, 0, j + 1], [i + 1, 0, j], [0, 1, 0], FM(l)); }
    if (c === PIT) k.quad([i, -6.9, j], [i, -6.9, j + 1], [i + 1, -6.9, j + 1], [i + 1, -6.9, j], [0, 1, 0], M(L.dirt, { world: true, uv: .3, over: 0, c: [.05, .05, .05] }));
  }
  const topsOf = (g, o) => [wallTops(g, H, isPil, o), wallTops(g, CUT, isPil, { code: 9, k0: .30, far: 3, ...o })], [tops, lows] = topsOf(g, { win }), veil = out.veil = new Veil(g, (i, j) => g.at(i, j) === WALL && !isPil(i, j), D.doors);
  // --- стены ---
  const wm = M(L.wall, { world: true, uv: T.uvW, cut: 1, over: .8, ao: .25 }), tm = M(L.trim, { world: true, uv: .4, cut: 1, over: .55, ao: .25 }), isW = (i, j) => g.at(i, j) === WALL && !isPil(i, j), isWx = isW, runs = [];
  const mit = e => (e < 0 ? -1 : e > 0 ? 1 : 0), seg = (q, pr, len, a, b, m) => q.profile(pr, 0, len, m, { m0: -mit(a), m1: mit(b) });
  // стена и её низкий вариант: каменная кромка на высоте среза
  const inC = r => codeOf(-r.nx, -r.nz), wallOf = (r, fn, k0 = k) => { k0.coded(inC(r), () => onRun(k0, r, fn)); k0.coded(inC(r) + 6, () => onRun(k0, r, (q, len, a, b) => seg(q, [[0, CUT - .17], [.055, CUT - .13], [.07, CUT - .10], [.07, CUT - .025], [.045, CUT], [0, CUT]], len, a, b, tm))); };
  const plain = (q, len, a, b) => { seg(q, [[.13, 0], [.13, .20], [.07, .29], [.03, .33]], len, a, b, tm); seg(q, [[.03, .33], [0, .36], [0, H * .45], [0, H - .52]], len, a, b, wm); seg(q, [[0, H - .52], [.06, H - .46], [.06, H - .38], [.03, H - .34], [.13, H - .20], [.15, H - .14], [.15, H], [0, H]], len, a, b, tm); };
  wallRuns(g, isW, (i, j) => { const c = g.at(i, j); return c === FLOOR || c === LOW || isPil(i, j); }, r => runs.push(r)); if (S) cutRuns(runs, S); for (const r of runs) wallOf(r, plain);
  // торцы: там, где высокая стена встречается с низкой
  const stepsOf = (kc, isWx, ok) => { const m = M(L.wall, { world: true, uv: T.uvW, over: .3, c: [.34, .34, .37] }), near = (i, j) => { for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (!isWx(i + a, j + b)) return true; return false; }; for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { if (!ok(i, j) || !isWx(i, j) || !near(i, j)) continue; DIR4.forEach(([a, b], d) => { if (!isWx(i + a, j + b) || i + a < 0 || j + b < 0 || i + a >= g.w || j + b >= g.h) return; const x0 = a > 0 ? i + 1 : i, x1 = a < 0 ? i : i + 1, z0 = b > 0 ? j + 1 : j, z1 = b < 0 ? j : j + 1, e = a ? [[x0, a > 0 ? z1 : z0], [x0, a > 0 ? z0 : z1]] : [[b > 0 ? i : i + 1, z0], [b > 0 ? i + 1 : i, z0]]; void x1; kc.coded(16 + d, q => q.quad([e[0][0], CUT, e[0][1]], [e[1][0], CUT, e[1][1]], [e[1][0], H, e[1][1]], [e[0][0], H, e[0][1]], [a, 0, b], m)); }); } return kc; }, kc = stepsOf(new Kit(16).splitWalls(), isWx, (i, j) => !win || !win.has(i, j));
  // стены над провалом и край провала
  const deep = (c, y0, y1) => { const P0 = []; for (let i = 0; i <= 5; i++) { P0.push([0, y0 + (y1 - y0) * i / 5]); } return P0; };
  wallRuns(g, isW, (i, j) => g.at(i, j) === PIT, r => wallOf(r, (q, len, a, b) => { for (let s = 0; s < 4; s++) { const y0 = -7 + s * 1.75, c = [.04, .14, .34, .7][s]; seg(q, deep(0, y0, y0 + 1.75), len, a, b, { ...wm, c: [c, c, c], ao: 0 }); } seg(q, [[0, 0], [0, H - .4]], len, a, b, wm); seg(q, [[0, H - .4], [.13, H - .2], [.15, H], [0, H]], len, a, b, tm); }));
  wallRuns(g, (i, j) => { const c = g.at(i, j); return c === FLOOR || isPil(i, j); }, (i, j) => g.at(i, j) === PIT, r => onRun(k, r, (q, len, a, b) => { const cm = M(L.trim, { world: true, uv: .4, over: .5 }); seg(q, [[0, -.36], [.10, -.28], [.10, .07], [-.22, .07], [-.22, 0]], len, a, b, cm); for (let s = 0; s < 4; s++) { const y0 = -7 + s * 1.66, c = [.05, .16, .38, .75][s]; seg(q, deep(0, y0, y0 + 1.66), len, a, b, { ...wm, cut: 0, ao: 0, c: [c, c, c] }); } }));
  // пруды: дно и берега, стены уходят в воду, у бассейна каменный бортик
  if (shore.any) {
    buildBanks(k, g, shore, T, basin);
    wallRuns(g, isW, (i, j) => g.at(i, j) === WATER, r => wallOf(r, (q, len, a, b) => { seg(q, [[.12, -DEPTH - .1], [.10, -.62], [.05, -.40], [.02, -.12], [0, .06], [0, H * .45], [0, H - .52]], len, a, b, wm); seg(q, [[0, H - .52], [.06, H - .46], [.06, H - .38], [.03, H - .34], [.13, H - .20], [.15, H - .14], [.15, H], [0, H]], len, a, b, tm); }));
    if (basin) wallRuns(g, (i, j) => { const c = g.at(i, j); return c === FLOOR || isPil(i, j); }, (i, j) => g.at(i, j) === WATER, r => onRun(k, r, (q, len, a, b) => { const cm = M(L.trim, { world: true, uv: .4, over: .7, c: [1.12, 1.1, 1.06] }); seg(q, [[0, -DEPTH], [0, -.10], [.12, -.03], [.12, .10], [-.24, .10], [-.24, 0]], len, a, b, cm); }));
    // у подножия стен из воды выглядывают обломки: линия воды у камня нигде не ровная
    wallRuns(g, isW, (i, j) => g.at(i, j) === WATER, r => { if (!LOOK.edge) return; const len = r.e - r.s; for (let t = rng.range(.1, .8); t < len - .1; t += rng.range(.35, basin ? 2.6 : 1.5)) { const n = rng.weighted([[2, 1], [1.2, 2], [.6, 3]]); for (let q = 0; q < n; q++) { const s = rng.range(.07, q ? .17 : .30), p = runPoint(r, clamp(t + rng.range(-.35, .35), .05, len - .05), rng.range(.02, .13) + s * .35), sy = rng.range(.55, .85); k.with([p.x, WY - s * sy * rng.range(.15, .85), p.z, rng.range(0, 6), rng.range(-.35, .35)], e => e.rock(s, P.mats.stone({ over: 1, c: [.62, .64, .62] }), { seed: rng.range(0, 99), sq: [1, sy, rng.range(.7, 1.1)], det: 1, rough: .35 })); } } });
    const seen = new Uint8Array(g.w * g.h); // каждый пруд слегка светится сам
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { if (g.at(i, j) !== WATER || seen[key(i, j)]) continue; const Q = [[i, j]]; seen[key(i, j)] = 1; for (let n = 0; n < Q.length; n++) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = Q[n][0] + a, z = Q[n][1] + b; if (g.at(x, z) === WATER && !seen[key(x, z)]) { seen[key(x, z)] = 1; Q.push([x, z]); } }
      const X = Q.reduce((s, c) => s + c[0] + .5, 0) / Q.length, Z = Q.reduce((s, c) => s + c[1] + .5, 0) / Q.length, near = Q.reduce((m, c) => (Math.hypot(c[0] + .5 - X, c[1] + .5 - Z) < Math.hypot(m[0] + .5 - X, m[1] + .5 - Z) ? c : m)), c = T.pond.c, mx = Math.max(...c); for (const q of Q) out.pondPts.push({ x: q[0] + .5, z: q[1] + .5 }); out.ponds.push({ x: near[0] + .5, z: near[1] + .5, cells: Q });
      lights.push({ x: near[0] + .5, y: .5, z: near[1] + .5, r: 3.4 + Math.sqrt(Q.length) * .75, color: c.map(v => .30 + v / mx * .70), i: .16 + .39 * smooth(3, 18, Q.length), fall: .30, flick: .06 });
      if (!basin) for (const q of Q) for (let n = 0; n < 2; n++) { const x = q[0] + rng.next(), z = q[1] + rng.next(), s = shore(x, z); if (s < -.14 || s > .22 || !rng.chance(.55)) continue; const r = rng.range(.07, .24); k.with([x, WY + r * .15, z, rng.range(0, 6), rng.range(-.3, .3)], e => e.rock(r, P.mats.stone({ over: 1 }), { seed: rng.range(0, 99), sq: [1, rng.range(.55, .8), rng.range(.75, 1.15)], det: 1, rough: .3 })); } }
  }
  const isStair = new Set(); if (D.stairs) { const s = D.stairs; k.with([s.x, 0, s.z], q => P.stairsDown(q, 2.3, 7)); for (let i = 0; i < 3; i++) isStair.add(i); // стенки колодца
    const w = { ...wm, cut: 0, c: [.35, .35, .35], ao: 0, over: .2 }, x0 = s.i0, z0 = s.j0; k.quad([x0, -3, z0 + 3], [x0 + 3, -3, z0 + 3], [x0 + 3, 0, z0 + 3], [x0, 0, z0 + 3], [0, 0, -1], w); k.with([s.x, 0, z0 + 3.16], q => q.box(3.5, .5, .34, P.mats.stone(), { base: true })); out.inter.push({ type: 'exit', x: s.x, z: s.j0 - .55, lx: s.x, lz: s.j0 + 1.5, r: 1.5 }); lights.push({ x: s.x, y: .9, z: s.j0 + 1.9, r: 5, color: AC(s.x, s.j0), i: 1.1, fall: .5, flick: .1 });
    out.lamps = [-1, 1].map(e => { const l = { x: s.x + e * 1.33, y: 1.55, z: s.z - .12, r: 6.4, color: T.torch, i: T.torchI * .8, fall: .24, flick: T.flick, torch: true, on: 0 }; lights.push(l); fx.addFlame({ x: l.x, y: 1.14, z: l.z, s: .42, c: T.torch.map(v => v * 1.5), on: l, seed: e + 3 }); return l; }); /* горят, только когда путь вниз открыт */ }

  // --- проёмы ---
  const doorCells = new Set(), arches = []; if (S) for (const [i, j] of frontCells(S)) doorCells.add(key(i, j)); /* перед тайной стеной ничего не ставим */ for (const d of D.doors) { const n = Math.ceil(d.w / 2) + 1; for (let a = -n; a <= n; a++) for (let b = -2; b <= 2; b++) doorCells.add(key(Math.floor(d.dx ? d.x + b : d.x + a), Math.floor(d.dx ? d.z + a : d.z + b))); if (rng.chance(.86)) { arches.push(d); k.with([d.x, 0, d.z, d.dx ? Math.PI / 2 : 0], q => { const e = D.doors.indexOf(d); q.coded(100 + e, () => P.archway(q, d.w, H, T.arch, P.mats.stone())); q.coded(200 + e, () => { for (const e of [-1, 1]) q.with([e * (d.w / 2 + .16), CUT - .06, 0], p => p.box(.46, .12, .74, P.mats.stone(), { base: true, bevel: .035 })); }); }); } }
  for (const d of arches) out.occ.push({ x: d.x, z: d.z, r: d.w / 2 + .5, h: H }); for (const p of D.pillars) out.occ.push({ x: p.i + .5, z: p.j + .5, r: .55, h: H * .82 });
  for (const p of D.pillars) k.with([p.i + .5, 0, p.j + .5], q => P.column(q, T.column, H * .82, rng, 0));

  // --- пилястры, факелы, знамёна вдоль стен ---
  const tor = [], ribs = [], lit = (x, z, d) => tor.every(t => Math.hypot(t.x - x, t.z - z) > d), bare = (w, d) => lit(w.x, w.z, d) && ribs.every(p => Math.hypot(p.x - w.x, p.z - w.z) > .85) /* на стене нет ни факела, ни пилястры */, addTorch = (r, t, k0 = k) => { const c = runPoint(r, t, 0), w = runPoint(r, t, .34); k0.with([c.x, 0, c.z, r.ry], q => { q.coded(inC(r), () => { q.with([0, 0, .02], p => p.box(.62, H - .1, .14, P.mats.stone(), { base: true, bevel: .04 })); q.with([0, 0, .08], p => P.sconce(p)); }); q.coded(inC(r) + 6, () => P.wallBowl(q, CUT)); }); const col = rng.chance(T.accentP) ? AC(w.x, w.z) : T.torch, l = { x: w.x, y: 2.05, z: w.z, r: 8.8, color: col, i: T.torchI * rng.range(.85, 1.15), fall: .20, flick: T.flick, torch: true }; lights.push(l); const wc = runPoint(r, t, -.5), wl = [Math.floor(wc.x), Math.floor(wc.z)], lb = runPoint(r, t, .02), fl = { c: col.map(v => v * 1.5), on: l, wall: wl }; fx.addFlame({ ...fl, x: w.x, y: 1.93, z: w.z, s: .46, seed: rng.range(0, 9) }); fx.addFlame({ ...fl, x: lb.x, y: CUT + .20, z: lb.z, s: .42, low: true, seed: rng.range(0, 9) }); tor.push(l); return l; };
  const order = rng.shuffle([...runs]); const open = (r, t) => { const p = runPoint(r, t, .5); return !doorCells.has(key(Math.floor(p.x), Math.floor(p.z))); };
  for (const rm of D.rooms) { // в каждой комнате хотя бы один огонь, в больших — больше
    const rr = order.filter(r => r.e - r.s >= 3 && (() => { const p = runPoint(r, (r.e - r.s) / 2, .5); return g.roomAt(p.x, p.z) === rm.id; })()); let n = rm.kind === 'boss' ? 6 : rm.kind === 'start' ? 2 : T.light === 'dim' ? 1 : rm.w * rm.h > 120 ? 3 : 2; for (const r of rr) { if (!n) break; const t = Math.floor((r.e - r.s) / 2) + .5; const p = runPoint(r, t); if (open(r, t) && lit(p.x, p.z, rm.kind === 'boss' ? 4.5 : 5.5)) { addTorch(r, t); n--; } }
  }
  for (const r of order) { const len = r.e - r.s; if (len < 3) continue; const t = rng.int(1, len - 2) + .5, p = runPoint(r, t); if (g.roomAt(p.x + r.nx * .5, p.z + r.nz * .5) >= 0 || !open(r, t)) continue; if (lit(p.x, p.z, T.torchStep) && tor.length < 60) addTorch(r, t); }
  for (const r of runs) { const len = r.e - r.s; if (len < 5) continue; const n = Math.round(len / T.pilaster); for (let i = 1; i < n; i++) { const t = Math.round(len * i / n - .5) + .5, p = runPoint(r, t); if (!open(r, t) || !lit(p.x, p.z, 1.2)) continue; ribs.push(p); k.with([p.x, 0, p.z, r.ry], q => { q.with([0, 0, .06], e => { e.coded(inC(r), () => { e.box(.62, .38, .34, tmL(tm), { base: true, bevel: .04 }); e.with([0, .38, 0], f => f.box(.50, H - .85, .26, tmL(tm), { base: true, bevel: .05 })); e.with([0, H - .48, 0], f => f.box(.66, .22, .36, tmL(tm), { base: true, bevel: .04 })); }); e.coded(inC(r) + 6, () => e.with([0, CUT - .05, 0], f => f.box(.62, .13, .34, tmL(tm), { base: true, bevel: .035 }))); }); }); } }

  // --- утварь ---
  const wC = w => codeOf(-w.nx, w.corner ? 0 : -w.nz); // к какой стене прижата вещь
  const W = T.props, chance = (n, p) => rng.chance(Math.min(.95, p * (W[n] || 0)));
  const free = (i, j) => g.at(i, j) === FLOOR && !used[key(i, j)] && !doorCells.has(key(i, j)), take = (x, z, r) => { for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) used[key(i, j)] = 1; };
  const flame = (x, y, z, s, c, l) => fx.addFlame({ x, y, z, s, c: c.map(v => v * 1.45), on: l || 1 });
  const addL = (x, y, z, r, c, i, o = {}) => { const l = { x, y, z, r, color: c, i, ...o }; lights.push(l); return l; };
  const BR = { barrel: .33, crate: .36, urn: .25 }, beside = (kind, x, z) => out.breakables.find(b => Math.hypot(b.x - x, b.z - z) < BR[kind] + BR[b.kind] - .01);
  const taken = (x, z) => out.inter.some(q => q.type === 'chest' && Math.hypot(q.x - x, q.z - z) < .95) || out.tombs.some(t => Math.abs(t.x - x) < .84 && Math.abs(t.z - z) < 1.44) || (D.stairs && Math.abs(x - D.stairs.x) < 1.95 && z > D.stairs.j0 - 1.5 && z < D.stairs.j0 + 3.4) || D.doors.some(d => { const u = x - d.x, v = z - d.z; return Math.abs(d.dx ? u : v) < 1.3 && Math.abs(d.dx ? v : u) < d.w / 2 + .1; }) || (S && Math.abs((x - S.fx) * S.nz + (z - S.fz) * S.nx) < 1.25 && Math.abs((x - S.fx) * S.nx + (z - S.fz) * S.nz - .7) < 1.1); /* сундук, саркофаг, ступени, дверь или место перед тайным ходом */
  out.addBreak = (kind, x, z) => {
    const v = rng.int(0, 2), ry = rng.range(0, TAU); for (let n = 0, b; n < 3 && (b = beside(kind, x, z)); n++) { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 1, k = (BR[kind] + BR[b.kind]) / d; x = b.x + dx * k; z = b.z + dz * k; } /* встаёт рядом с соседом, а не в него */
    if (!g.free(x, z, .25) || beside(kind, x, z) || taken(x, z)) return; out.breakables.push({ kind, x, z, v, ry, r: kind === 'crate' ? .36 : .27 }); take(x, z, .28);
  };
  for (const r of D.rooms) {
    const wallSpots = [], cells = r.cells.filter(([i, j]) => free(i, j)); // места у стен: клетка и куда она смотрит
    for (const [i, j] of cells) { const n = [[0, -1], [0, 1], [-1, 0], [1, 0]].filter(([a, b]) => isW(i + a, j + b)); if (n.length === 1) wallSpots.push({ x: i + .5, z: j + .5, i, j, nx: -n[0][0], nz: -n[0][1] }); else if (n.length === 2) wallSpots.push({ x: i + .5, z: j + .5, i, j, nx: -(n[0][0] + n[1][0]), nz: -(n[0][1] + n[1][1]), corner: true }); }
    rng.shuffle(wallSpots); const at = f => { const q = wallSpots.findIndex(w => free(w.i, w.j) && (!f || f(w))); return q < 0 ? null : wallSpots.splice(q, 1)[0]; }, face = w => Math.atan2(w.nx, w.nz), K = r.kind, fire = w => { const x = w.x - w.nx * .13, z = w.z - w.nz * .13; let y; k.with([x, 0, z], q => { y = P.brazier(q); }); g.addBlocker(x, z, .34); return { x, y: y[1], z }; }; // жаровня вплотную к стене
    if (K === 'boss' || K === 'start') { if (K === 'start') continueStart(r, at, face); if (K === 'boss') for (let i = 0; i < 4; i++) { const w = at(); if (w) { k.with([w.x, 0, w.z, rng.range(0, 6)], q => P.bonePile(q, rng, 11, .62, Math.PI / 4)); take(w.x, w.z, .4); } } continue; }
    if (K === 'crystal' || K === 'vault') { out.inter.push({ type: 'crystal', x: r.p.x, z: r.p.z, r: 1.5, room: r }); take(r.p.x, r.p.z, 1.6); /* огни — по углам и у стен: середина нужна для боя и для бега с кристаллом */ for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .785; let b = -1, bs = .75; wallSpots.forEach((w, n) => { const vx = w.x - r.p.x, vz = w.z - r.p.z, d = Math.hypot(vx, vz); if (d < 2.4 || d > 9 || !free(w.i, w.j)) return; const s = Math.abs(angDiff(a, Math.atan2(vz, vx))) + Math.abs(d - 5.5) * .06 - (w.corner ? .12 : 0); if (s < bs) { bs = s; b = n; } }); if (b < 0) continue; const w = wallSpots.splice(b, 1)[0], ac = i % 2 ? T.accent2 : T.accent, y = fire(w); flame(y.x, y.y, y.z, .5, ac, addL(y.x, 1.2, y.z, 5.4, ac, .66)); take(w.x, w.z, .3); } }
    if (K === 'treasure') { const w = at(w => !w.corner) || { x: r.p.x, z: r.p.z, nx: 0, nz: 1 }; out.inter.push({ type: 'chest', tier: rng.weighted([[5, 1], [2, 2]]), x: w.x + w.nx * .27, z: w.z + w.nz * .27, ry: face(w), r: 1.2 }); /* место за спиной, чтобы крышка откинулась */ take(w.x, w.z, 1); addL(w.x + w.nx * .5, 1.1, w.z + w.nz * .5, 4, [1, .75, .35], .7, { flick: .05 }); for (let i = 0; i < 5; i++) { const q = at(); if (q) out.addBreak('urn', q.x, q.z); } }
    if (K === 'shrine') { out.inter.push({ type: 'shrine', x: r.p.x, z: r.p.z, r: 1.3 }); take(r.p.x, r.p.z, 1.4); }
    if (K === 'crypt' || K === 'ambush') { const n = Math.min(6, Math.floor(r.cells.length / 16)); const rows = r.w >= r.h; for (let i = 0; i < n; i++) { const a = (i % Math.ceil(n / 2) + .5) / Math.ceil(n / 2), s = i < n / 2 ? -1 : 1, x = rows ? r.x0 + a * r.w : r.cx + s * r.w * .24, z = rows ? r.cz + s * r.h * .24 : r.z0 + a * r.h; const ok = [[0, 0], [0, .9], [0, -.9], [.5, 0], [-.5, 0]].every(([p, q]) => free(Math.floor(x + p), Math.floor(z + q))); if (!ok) continue; const open = rng.chance(.25); k.with([x, 0, z, rng.range(-.05, .05)], q => P.coffin(q, rng, { open, grand: rng.chance(.3) })); for (const d of [-.62, 0, .62]) g.addBlocker(x, z + d, .52); take(x, z, .9); out.tombs.push({ x, z, open, room: r.id }); } }
    if (K === 'library') for (let i = 0; i < 5; i++) { const w = at(w => !w.corner && bare(w, 1.2) && free(Math.floor(w.x + w.nz), Math.floor(w.z + w.nx))); if (w) { k.with([w.x - w.nx * .22, 0, w.z - w.nz * .22, face(w)], q => P.shelf(q, rng)); for (const d of [-.5, .5]) g.addBlocker(w.x - w.nx * .22 + w.nz * d, w.z - w.nz * .22 + w.nx * d, .32); take(w.x, w.z, .6); } }
    // общее наполнение
    const n = Math.round(r.cells.length / 9); for (let i = 0; i < n; i++) {
      const w = at(); if (!w) break; const cx = w.x - w.nx * .12, cz = w.z - w.nz * .12, ry = face(w), pick = rng.weighted([[1.4 * (W.urn || .3), 'urn'], [1.1, 'barrel'], [.6, 'crate'], [W.bones || .2, 'bones'], [W.rubble || .2, 'rubble'], [(W.candle || .2) * .9, 'candle'], [W.mush || 0, 'mush'], [W.ice || 0, 'ice'], [(W.statue || .25) * .65, 'statue'], [(W.root || 0) * .7, 'root'], [(W.banner || .15) * .8, 'banner'], [(W.skullwall || 0) * .6, 'skulls'], [.35, 'brazier'], [(W.chain || .2) * .4, 'chain']]);
      if (pick === 'urn' || pick === 'barrel' || pick === 'crate') { const m = rng.int(1, 3); out.addBreak(pick, cx, cz); for (let q = 1; q < m; q++) out.addBreak(pick === 'crate' ? 'barrel' : pick, cx + w.nz * .68 * q + rng.range(-.08, .08) + w.nx * .15, cz + w.nx * .68 * q + rng.range(-.08, .08) + w.nz * .15); }
      else if (pick === 'bones') k.with([w.x - w.nx * .08, 0, w.z - w.nz * .08], q => P.bonePile(q, rng, rng.int(8, 14), rng.range(.46, .62), w.nx + w.nz > 0 ? ry : Math.PI / 4)); else if (pick === 'rubble') { if (rng.chance(.25) && !w.corner) { k.with([w.x + w.nx * .3, 0, w.z + w.nz * .3], q => P.brokenColumn(q, rng)); out.occ.push({ x: w.x + w.nx * .3, z: w.z + w.nz * .3, r: .5, h: 1.6 }); g.addBlocker(w.x + w.nx * .3, w.z + w.nz * .3, .52); } else k.with([w.x, 0, w.z], q => P.rubble(q, rng, rng.int(4, 9), .65)); }
      else if (pick === 'candle') { let F; k.with([w.x, 0, w.z], q => { F = P.candles(q, rng, rng.int(4, 8), .34); }); for (const f of F) flame(w.x + f[0], f[1], w.z + f[2], .075, [1, .62, .25]); addL(w.x, .6, w.z, 4.2, [1, .62, .28], .55, { fall: .6 }); }
      else if (pick === 'mush') { const c = rng.chance(.8) ? AC(w.x, w.z) : T.accent; k.with([w.x, 0, w.z], q => P.mushroom(q, rng, rng.range(.9, 1.7), c)); if (rng.chance(.6)) addL(w.x, .7, w.z, 4.4, c, .55, { fall: .5, flick: .06 }); }
      else if (pick === 'ice') { k.with([w.x, 0, w.z], q => P.iceShard(q, rng, rng.range(.9, 1.5), AC(w.x, w.z))); if (rng.chance(.35)) addL(w.x, .8, w.z, 4, AC(w.x, w.z), .45, { fall: .5, flick: .03 }); g.addBlocker(w.x, w.z, .24); }
      else if (pick === 'statue' && !w.corner && bare(w, .85)) { k.with([cx, 0, cz, ry], q => { q.box(1, .34, .9, P.mats.stone(), { base: true, bevel: .05 }); q.with([0, .34, 0], p => p.add(P.statueGeo(rng.int(0, 1)), P.mats.stone({ uv: .8 }))); }); out.occ.push({ x: cx, z: cz, r: .55, h: 2.3 }); g.addBlocker(cx, cz, .5); }
      else if (pick === 'root') { const p = { x: w.x - w.nx * .46, z: w.z - w.nz * .46 }; k.with([p.x, 0, p.z, ry], q => q.coded(wC(w), () => P.roots(q, rng, 2.2))); }
      else if (pick === 'banner' && !w.corner && bare(w, .85)) k.with([w.x - w.nx * .46, 0, w.z - w.nz * .46, ry], q => q.coded(wC(w), () => P.banner(q, rng))); else if (pick === 'skulls' && !w.corner) k.with([w.x - w.nx * .40, 0, w.z - w.nz * .40, ry], q => { for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (rng.chance(.93 - y * .12)) P.skull(q, (x - 2) * .185 + (y % 2) * .09, y * .165, rng.range(-.02, .03), rng.range(-.25, .25), rng.range(-.1, .1), 1.05, [.92, .88, .8]); });
      else if (pick === 'brazier') { const y = fire(w); flame(y.x, y.y, y.z, .52, T.torch, addL(y.x, 1.3, y.z, 6.5, T.torch, 1.05, { flick: T.flick })); } else if (pick === 'chain') k.with([w.x - w.nx * .3, 0, w.z - w.nz * .3], q => q.coded(wC(w), () => P.chain(q, H - .1, rng.int(7, 14))));
      take(w.x, w.z, .3);
    }
    for (let i = 0; i < Math.round(r.cells.length / 34); i++) { const c = rng.pick(r.cells); if (free(c[0], c[1])) k.with([c[0] + .5, 0, c[1] + .5], q => P.rubble(q, rng, rng.int(2, 5), .4, [.8, .8, .8])); }
  }
  // мягкий цветной свет без источника: зал переливается от одного угла к другому
  for (const r of D.rooms) { if (lights.length > 150) break; const w = r.w, h = r.h; if (w * h < 30) continue; const q = zoneAt(r.cx, r.cz), sgn = rng.sign(), k0 = T.light === 'accent' ? .55 : .36; for (const s of [-1, 1]) { const x = r.cx + s * w * .30, z = r.cz + s * sgn * h * .30; if (g.solid(Math.floor(x), Math.floor(z))) continue; addL(x, 2.4, z, 5.5 + Math.min(w, h) * .35, s > 0 ? mixC(T.accent, T.accent2, q) : mixC(T.accent2, T.accent, q), k0 * rng.range(.8, 1.2), { fall: 1.1, flick: .02 }); } }
  // мелочь в коридорах
  for (let j = 1; j < g.h - 1; j++) for (let i = 1; i < g.w - 1; i++) if (g.at(i, j) === FLOOR && g.room[key(i, j)] < 0 && !doorCells.has(key(i, j)) && (isW(i - 1, j) || isW(i + 1, j) || isW(i, j - 1) || isW(i, j + 1))) { if (rng.chance(.05)) k.with([i + .5, 0, j + .5], q => P.rubble(q, rng, 4, .4)); else if (chance('mush', .035)) { const c = AC(i, j); k.with([i + .5, 0, j + .5], q => P.mushroom(q, rng, 1, c)); addL(i + .5, .6, j + .5, 3.6, c, .45, { fall: .6, flick: .05 }); } else if (rng.chance(.018)) out.addBreak('urn', i + .5, j + .5); }

  function continueStart(r, at, face) { const w = at(w => !w.corner); if (w) { out.inter.push({ type: 'entry', x: r.p.x, z: r.p.z }); let F; k.with([w.x, 0, w.z], q => { F = P.candles(q, rng, 6, .3); }); for (const f of F) flame(w.x + f[0], f[1], w.z + f[2], .075, [1, .62, .25]); addL(w.x, .6, w.z, 4.5, [1, .62, .28], .6); } void face; }
  if (S) out.secret = buildSecret({ S, g, H, T, D, rng: rng.fork(), out, win, isPil, wallOf, plain, torch: addTorch, FM, topsOf, stepsOf, flame, addL, lights });
  out.group = k.build(worldMat(), glowMat(), { wall: wallMat() }); if (out.secret) out.group.add(out.secret.A, out.secret.B); out.group.add(tops, lows, kc.build(worldMat(), glowMat(), { wall: wallMat(), cast: false })); buildBreakables(out, rng);
  const water = buildWater(g), green = growFlora(out, allRuns, rng, arches); if (water) out.group.add(water); if (green) out.group.add(green); out.green = green;
  if (LOOK.fish && out.ponds.length) { const s = out.shoal = new Shoal(out, rng.fork(), T.key); if (s.mesh) out.group.add(s.mesh); }
  out.life = new WaterLife(out, fx, null); return out;
}
const tmL = m => ({ ...m, world: false });

/** Бьющаяся утварь — отдельные сетки с общей геометрией. */
const geoC = new Map();
export function buildBreakables(out, rng) {
  const one = b => {
    const id = b.kind + (b.kind === 'urn' ? b.v : ''); if (!geoC.has(id)) { const k = new Kit(0); if (b.kind === 'urn') P.urn(k, rng, b.v); else if (b.kind === 'barrel') P.barrel(k); else P.crate(k); geoC.set(id, k); } const m = meshOf(geoC.get(id)); m.position.set(b.x, 0, b.z); m.rotation.y = b.ry; m.scale.setScalar(b.kind === 'urn' ? 1.05 : .95); out.group.add(m); b.mesh = m; b.block = out.grid.addBlocker(b.x, b.z, b.r, b);
  };
  for (const b of out.breakables) one(b); out.lateBreak = b => { one(b); out.breakables.push(b); }; // утварь тайной комнаты появляется вместе с проломом
}
