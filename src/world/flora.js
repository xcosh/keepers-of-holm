// Зелень подземелья: трава на моховых пятнах, папоротники по углам, плющ на стенах,
// камыш и кувшинки у прудов. Растёт ровно там, где шейдер рисует мох.
import * as THREE from 'three';
import { U } from '../gfx/shared.js';
import { detailA } from '../gfx/forge.js';
import { foliageMaterial } from '../gfx/materials.js';
import { FLOOR, WALL, WATER } from './grid.js';
import { WY, bedY } from './water.js';
import { codeOf } from './veil.js';
import { LOOK } from './look.js';
import { archLine } from './props.js';
import { TAU, clamp, lerp, smooth, lin } from '../core/util.js';

/** Накопитель листьев: куски 16×16, одна сетка на кусок. */
class Leaves {
  constructor() { this.m = new Map(); this.tris = 0; this.wall = 0; this.code = 0; }
  at(x, z) { const k = Math.floor(x / 16) + ',' + Math.floor(z / 16); let b = this.m.get(k); if (!b) this.m.set(k, b = { p: [], n: [], c: [], f: [], i: [], v: 0 }); return (this.b = b); }
  v(x, y, z, nx, ny, nz, c, k, sway, ph, gl = 0, wall = this.wall) { const b = this.b; b.p.push(x, y, z); b.n.push(nx, ny, nz); b.c.push(c[0] * k, c[1] * k, c[2] * k); b.f.push(sway, ph, gl, wall); return b.v++; }
  t(a, b, c) { this.b.i.push(a, b, c); this.tris++; }
  build(mat) {
    const g = new THREE.Group(); for (const b of this.m.values()) { if (!b.v) continue; const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); q.setAttribute('aF', new THREE.Float32BufferAttribute(b.f, 4)); q.setIndex(b.v > 65535 ? new THREE.Uint32BufferAttribute(b.i, 1) : new THREE.Uint16BufferAttribute(b.i, 1)); const m = new THREE.Mesh(q, mat); m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; g.add(m); }
    return g;
  }
}
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Кустик травы: изогнутые листки, тёмные у корня и светлые на концах. */
function tuft(L, x, y, z, rng, { h = .32, n = 7, r = .11, w = .021, c0, c1, lean = .62, gl = 0 }) {
  L.at(x, z); const ph = rng.next();
  for (let k = 0; k < n; k++) {
    const a = rng.range(0, TAU), d = r * Math.sqrt(rng.next()), H = h * rng.range(.55, 1.12), b = a + rng.range(-.8, .8), dx = Math.cos(b), dz = Math.sin(b), le = lean * rng.range(.25, 1) * H, W = w * rng.range(.8, 1.35), bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d, sx = -dz * W, sz = dx * W, br = rng.range(.82, 1.2), cm = mix3(c0, c1, .55), nx = dx * .35, nz = dz * .35, sw = H / .34;
    const p0 = L.v(bx - sx, y, bz - sz, nx - sx * 9, .85, nz - sz * 9, c0, br, 0, ph), p1 = L.v(bx + sx, y, bz + sz, nx + sx * 9, .85, nz + sz * 9, c0, br, 0, ph);
    const q0 = L.v(bx + dx * le * .36 - sx * .85, y + H * .62, bz + dz * le * .36 - sz * .85, nx - sx * 9, .9, nz - sz * 9, cm, br, sw * .45, ph), q1 = L.v(bx + dx * le * .36 + sx * .85, y + H * .62, bz + dz * le * .36 + sz * .85, nx + sx * 9, .9, nz + sz * 9, cm, br, sw * .45, ph), t = L.v(bx + dx * le, y + H * .97, bz + dz * le, nx, 1, nz, c1, br * 1.12, sw, ph, gl);
    L.t(p0, p1, q0); L.t(q0, p1, q1); L.t(q0, q1, t);
  }
}
/** Широкий лист со складкой по середине. */
function leaf(L, x, y, z, ang, len, wid, rise, droop, c0, c1, ph, { gl = 0, wall = 0, seg = 4, sway = 1 } = {}) {
  const dx = Math.cos(ang), dz = Math.sin(ang), sx = -dz, sz = dx; let pr = null;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, o = t * len, py = y + rise * Math.sin(t * 1.9) - droop * t * t, W = wid * Math.sin(Math.PI * Math.pow(clamp(t * .94 + .05), .72)) * (i === seg ? .0 : 1), px = x + dx * o, pz = z + dz * o, c = mix3(c0, c1, t), s = sway * t;
    const m = L.v(px, py, pz, dx * -.1, 1, dz * -.1, c, .82, s, ph, 0, wall), a = L.v(px - sx * W, py + W * .28, pz - sz * W, -sx * .45, .9, -sz * .45, c, 1.08, s, ph, gl, wall), b = L.v(px + sx * W, py + W * .28, pz + sz * W, sx * .45, .9, sz * .45, c, 1.18, s, ph, gl, wall);
    if (pr) { L.t(pr[1], pr[0], a); L.t(a, pr[0], m); L.t(pr[0], pr[2], m); L.t(m, pr[2], b); } pr = [m, a, b];
  }
}
function broad(L, x, y, z, rng, { s = .4, n = 6, c0, c1, gl = 0 }) { L.at(x, z); const ph = rng.next(), a0 = rng.range(0, TAU); for (let i = 0; i < n; i++) leaf(L, x, y + .01, z, a0 + i / n * TAU + rng.range(-.3, .3), s * rng.range(.7, 1.1), s * rng.range(.17, .24), s * rng.range(.45, .8), s * rng.range(.3, .55), c0, mix3(c0, c1, rng.range(.6, 1.1)), ph, { gl }); }
/** Папоротник: дуги с парными листочками. */
function fern(L, x, y, z, rng, { s = .6, n = 7, c0, c1, gl = 0 }) {
  L.at(x, z); const ph = rng.next(), a0 = rng.range(0, TAU);
  for (let i = 0; i < n; i++) {
    const a = a0 + i / n * TAU + rng.range(-.25, .25), dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, len = s * rng.range(.75, 1.1), up = rng.range(.55, .85), K = 9, P = t => [x + dx * len * t, y + len * (up * Math.sin(t * 2.0) - .28 * t * t), z + dz * len * t];
    for (let j = 1; j <= K; j++) {
      const t = j / (K + .4), p = P(t), q = P(Math.min(1, t + .085)), W = len * .27 * Math.sin(Math.PI * Math.pow(t, .62)) + .012, c = mix3(c0, c1, t), sw = t * s * 1.6;
      for (const e of [-1, 1]) { const b0 = L.v(p[0], p[1], p[2], e * sx * .3, 1, e * sz * .3, c, .74, sw, ph), b1 = L.v(q[0], q[1], q[2], e * sx * .3, 1, e * sz * .3, c, .95, sw, ph), tp = L.v(p[0] + e * sx * W + dx * W * .45, p[1] - W * .22, p[2] + e * sz * W + dz * W * .45, e * sx * .55, .85, e * sz * .55, c1, 1.12, sw * 1.1, ph, gl); e > 0 ? L.t(b0, tp, b1) : L.t(b0, b1, tp); }
    }
  }
}
/** Цветы на тонких стеблях. */
function flower(L, x, y, z, rng, { c0, c1, pet, core, h = .34, n = 3, gl = .25, s = .055 }) {
  L.at(x, z); const ph = rng.next(); tuft(L, x, y, z, rng, { h: h * .6, n: 4, r: .07, c0, c1 });
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, TAU), d = rng.range(.02, .15), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d, H = h * rng.range(.7, 1.2), tx = Math.cos(a) * .09, tz = Math.sin(a) * .09, sw = H / .34, S = s * rng.range(.8, 1.25), w = .008, m = 6;
    const p0 = L.v(X - w, y, Z, 0, 1, 0, c0, 1, 0, ph), p1 = L.v(X + w, y, Z, 0, 1, 0, c0, 1, 0, ph), q = L.v(X + tx, y + H, Z + tz, 0, 1, 0, c1, .9, sw, ph); L.t(p0, p1, q);
    const cc = L.v(X + tx, y + H + .004, Z + tz, 0, 1, 0, mix3(pet, [1, 1, 1], .35), 1, sw, ph, gl);
    for (let j = 0; j < m; j++) { const b = j / m * TAU + ph * 6, e = .40, l = L.v(X + tx + Math.cos(b - e) * S * .72, y + H + .012, Z + tz + Math.sin(b - e) * S * .72, Math.cos(b) * .3, 1, Math.sin(b) * .3, pet, .85, sw, ph, gl), r = L.v(X + tx + Math.cos(b + e) * S * .72, y + H + .012, Z + tz + Math.sin(b + e) * S * .72, Math.cos(b) * .3, 1, Math.sin(b) * .3, pet, .95, sw, ph, gl), t = L.v(X + tx + Math.cos(b) * S * 1.3, y + H + .022, Z + tz + Math.sin(b) * S * 1.3, Math.cos(b) * .5, .9, Math.sin(b) * .5, pet, 1.2, sw, ph, gl); L.t(cc, r, l); L.t(l, r, t); }
    const k = S * .34, o = []; for (let j = 0; j < 5; j++) { const b = j / 5 * TAU; o.push(L.v(X + tx + Math.cos(b) * k, y + H + .020, Z + tz + Math.sin(b) * k, 0, 1, 0, core, 1, sw, ph, 1.1)); } const tp = L.v(X + tx, y + H + .034, Z + tz, 0, 1, 0, core, 1.25, sw, ph, 1.3); for (let j = 0; j < 5; j++) L.t(o[j], tp, o[(j + 1) % 5]);
  }
}
/** Камыш. */
function reeds(L, x, y, z, rng, { c0, c1, h = 1.0, n = 7 }) {
  tuft(L, x, y, z, rng, { h, n, r: .16, w: .020, c0, c1, lean: .28 }); const br = lin(0x6b3f1e), br1 = lin(0xa8703a);
  for (let i = 0; i < 2; i++) { const X = x + rng.range(-.13, .13), Z = z + rng.range(-.13, .13), H = h * rng.range(.82, 1.08), ph = rng.next(), w = .007, sw = H * 1.6, p0 = L.v(X - w, y, Z, 0, 1, 0, c0, 1, 0, ph), p1 = L.v(X + w, y, Z, 0, 1, 0, c0, 1, 0, ph), q = L.v(X, y + H + .05, Z, 0, 1, 0, c1, 1, sw, ph); L.t(p0, p1, q); const R = .024, a = [], b = []; for (let j = 0; j < 6; j++) { const f = j / 6 * TAU, c = Math.cos(f), s = Math.sin(f); a.push(L.v(X + c * R, y + H - .20, Z + s * R, c, .3, s, br, 1, sw * .8, ph)); b.push(L.v(X + c * R * .9, y + H, Z + s * R * .9, c, .6, s, br1, 1, sw * .95, ph)); } const tp = L.v(X, y + H + .02, Z, 0, 1, 0, br1, 1.2, sw, ph); for (let j = 0; j < 6; j++) { const k = (j + 1) % 6; L.t(a[j], b[j], a[k]); L.t(a[k], b[j], b[k]); L.t(b[j], tp, b[k]); } }
}
/** Кувшинка, иногда с цветком. */
function lily(L, x, z, rng, o) { L.wall = -1; lily0(L, x, z, rng, o); L.wall = 0; }
function lily0(L, x, z, rng, { c0, c1, pet, core, s = .22, bloom = false }) {
  L.at(x, z); const ph = rng.next(), a0 = rng.range(0, TAU), m = 13, y = WY + .010 + rng.next() * .008, c = L.v(x, y, z, 0, 1, 0, c0, 1.05, .8, ph), rim = mix3(c1, lin(0xb0483c), .28); let pr = -1, q0 = -1;
  for (let i = 0; i <= m; i++) { const a = a0 + .16 + i / m * (TAU - .42), r = s * (1 + .05 * Math.sin(a * 3)), q = L.v(x + Math.cos(a) * r, y + .016, z + Math.sin(a) * r, Math.cos(a) * -.25, 1, Math.sin(a) * -.25, i % 2 ? c1 : mix3(c0, c1, .6), 1, .8, ph), e = L.v(x + Math.cos(a) * r * 1.08, y + .030, z + Math.sin(a) * r * 1.08, Math.cos(a) * .4, .9, Math.sin(a) * .4, rim, 1, .8, ph); if (pr >= 0) { L.t(c, q, pr); L.t(pr, q, q0); L.t(q0, q, e); } pr = q; q0 = e; }
  if (!bloom) return; const X = x + Math.cos(a0 - .02) * s * .35, Z = z + Math.sin(a0 - .02) * s * .35, S = s * .62;
  for (const [n, R, H, o, k] of [[8, 1, .22, 0, .92], [7, .74, .46, .4, 1.05], [5, .42, .62, .2, 1.2]]) for (let j = 0; j < n; j++) { const b = o + j / n * TAU, dx = Math.cos(b), dz = Math.sin(b), w = S * .27, b0 = L.v(X, y + .02, Z, dx * -.3, 1, dz * -.3, mix3(pet, [1, 1, 1], .1), k * .8, .8, ph, .12), l = L.v(X + dx * S * R * .55 - dz * w, y + .03 + S * H * .55, Z + dz * S * R * .55 + dx * w, dx * -.4 - dz * .3, .9, dz * -.4 + dx * .3, pet, k, .8, ph, .16), r = L.v(X + dx * S * R * .55 + dz * w, y + .03 + S * H * .55, Z + dz * S * R * .55 - dx * w, dx * -.4 + dz * .3, .9, dz * -.4 - dx * .3, pet, k, .8, ph, .16), t = L.v(X + dx * S * R, y + .03 + S * H, Z + dz * S * R, dx * -.2, 1, dz * -.2, mix3(pet, [1, 1, 1], .45), k, .8, ph, .22); L.t(b0, r, l); L.t(l, r, t); }
  const o = []; for (let j = 0; j < 6; j++) { const b = j / 6 * TAU; o.push(L.v(X + Math.cos(b) * S * .15, y + .045, Z + Math.sin(b) * S * .15, 0, 1, 0, core, 1, .8, ph, 1.1)); } const tp = L.v(X, y + .075, Z, 0, 1, 0, core, 1.3, .8, ph, 1.4); for (let j = 0; j < 6; j++) L.t(o[j], tp, o[(j + 1) % 6]);
}
/** Лист плюща на стене: вершины вокруг точки, плоскость прижата к стене. */
function ivyLeaf(L, x, y, z, nx, nz, rng, s, c, br, ph, sway) {
  const a = rng.range(-1.15, 1.15) - Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a), tx = nz, tz = -nx, off = .025 + rng.next() * .055, tl = rng.range(-.3, .3), q = (u, v, d, k) => { const r = u * ca - v * sa, h = u * sa + v * ca; return L.v(x + tx * r + nx * (off + d), y + h, z + tz * r + nz * (off + d), nx * .8 + tx * (tl + v * 3), .55, nz * .8 + tz * (tl + v * 3), c, br * k, sway, ph, 0, L.code || 1); };
  const b = q(-s * .5, 0, 0, .75), l = q(-s * .12, -s * .55, .012, 1), r = q(-s * .12, s * .55, .012, 1.05), t = q(s * .75, 0, .02, 1.2), m = q(0, 0, .035, .95); L.t(b, r, m); L.t(m, r, t); L.t(m, t, l); L.t(b, m, l);
}
function ivy(L, P, len, H, rng, { c0, c1, dens = 1, fall }) { // P(t) → точка у стены
  const n = Math.max(2, Math.round(len * 2.2 * dens));
  for (let i = 0; i < n; i++) {
    let t = rng.range(.05, len - .05), y = fall ? H - .1 : 0, a = (fall ? -1 : 1) * (Math.PI / 2 + rng.range(-.5, .5)), left = fall ? rng.range(.7, H * .75) : rng.range(.9, H * 1.05), e = .085; const p0 = P(t); L.at(p0.x, p0.z); const ph = rng.next();
    while (left > 0) { t += Math.cos(a) * e; y += Math.sin(a) * e; left -= e; a += rng.range(-.42, .42); a += ((fall ? -1 : 1) * Math.PI / 2 - a) * .10; if (t < .04 || t > len - .04 || y < .02 || y > H - .02) break; const p = P(t), g = clamp(rng.next() * .8 + y / H * .35); ivyLeaf(L, p.x, y, p.z, p.nx, p.nz, rng, rng.range(.075, .135), mix3(c0, c1, g), rng.range(.8, 1.2), ph, .25); if (rng.chance(.55)) ivyLeaf(L, p.x + (rng.next() - .5) * .16 * Math.abs(p.nz), y + (rng.next() - .5) * .14, p.z + (rng.next() - .5) * .16 * Math.abs(p.nx), p.nx, p.nz, rng, rng.range(.06, .11), mix3(c0, c1, rng.next()), rng.range(.75, 1.1), ph, .25); }
  }
}
/** Свисающие плети: чем ниже, тем сильнее качаются. */
function vine(L, x, y, z, nx, nz, rng, len, { c0, c1 }) { L.at(x, z); const ph = rng.next(), n = Math.round(len / .075); for (let i = 0; i < n; i++) { const t = i / n; ivyLeaf(L, x + Math.sin(i * 1.3 + ph * 9) * .02 * nz, y - i * .075, z, nx, nz, rng, lerp(.10, .055, t), mix3(c0, c1, t * .8 + rng.next() * .2), rng.range(.85, 1.15), ph, t * len * 1.1); } }

let fm = null; const mat = () => fm || (fm = foliageMaterial());

/** Насколько здесь замшело: повторяет формулу шейдера мира. */
export function mossField(out) {
  const { lvl, grid: g, shore } = out, d = lvl.image.data, W = lvl.image.width, S = 4, tex = U.uDetail.value, k = U.uMoss.value.z, sp = U.uSeep.value;
  return (x, z) => { const o = (Math.floor(z * S) * W + Math.floor(x * S)) * 4; if (o < 0 || o >= d.length) return 0; const n1 = detailA(tex, x * .045, z * .045), n2 = detailA(tex, x * .017 + .37, z * .017 + .37), s = shore.any ? shore(x, z) : -3; void g; return k * ((1 - d[o] / 255) * .40 + d[o + 1] / 255 * .16 + sp * smooth(.78, .95, d[o + 2] / 255) * .35 + .66 * smooth(-1.5, .05, s) + (n1 - .5) * 1.5 + (n2 - .5) * 1.3 - .16); };
}

/** Засадить уровень. */
export function growFlora(out, runs, rng, blockedArch) {
  const T = out.theme.flora, g = out.grid, H = out.theme.wallH, L = new Leaves(); if (!T) return null; const F = mossField(out), shore = out.shore, C = T.c, pal = (i = 0) => { const p = C.green[(i + C.green.length) % C.green.length], k = rng.range(.88, 1.14); return { c0: p[0].map(v => v * k), c1: p[1].map(v => v * k) }; }, fl = () => rng.pick(C.flower), zone = (x, z) => Math.floor(detailA(U.uDetail.value, x * .03 + .2, z * .03 + .6) * 5.2 + rng.next() * .9);
  const spots = [];
  for (let j = 1; j < g.h - 1; j++) for (let i = 1; i < g.w - 1; i++) {
    const c = g.at(i, j); if (c !== FLOOR && c !== WATER) continue; const wall = g.at(i - 1, j) === WALL || g.at(i + 1, j) === WALL || g.at(i, j - 1) === WALL || g.at(i, j + 1) === WALL;
    for (let q = 0; q < 9; q++) {
      const x = i + rng.next(), z = j + rng.next(), s = shore.any ? shore(x, z) : -3; if (s > .02) continue; const m = F(x, z) + (out.warm ? out.warm(s, rng) : 0); if (m < .24 + rng.next() * .62) continue; const y = c === WATER ? bedY(s) : 0, near = smooth(-1.4, -.1, s), p = pal(zone(x, z));
      const kind = rng.weighted([[T.grass * 6, 0], [T.fern * (wall ? 1.3 : .25) + near * T.fern * .6, 1], [T.broad * (wall ? .5 : .08) + T.broad * near * .9, 2], [T.flower * (.55 + near * .5), 3]]);
      if (kind === 0) tuft(L, x, y, z, rng, { ...p, h: rng.range(.17, .33) * (1 + near * .45 + (m - .5) * .3) * (T.tall || 1), n: rng.int(6, 10), r: .13, w: .019, gl: T.glow || 0 });
      else if (kind === 1) { if (!spots.some(e => (e[0] - x) ** 2 + (e[1] - z) ** 2 < .55)) { spots.push([x, z]); fern(L, x, y, z, rng, { ...p, s: rng.range(.42, .74), n: rng.int(6, 8), gl: T.glow || 0 }); } }
      else if (kind === 2) broad(L, x, y, z, rng, { ...p, s: rng.range(.20, .38), n: rng.int(5, 7), gl: T.glow || 0 });
      else { const f = fl(); flower(L, x, y, z, rng, { ...p, pet: f[0], core: f[1], n: rng.int(2, 4), h: rng.range(.24, .4), gl: T.fglow ?? .25 }); }
    }
    if (c === WATER) { // сам пруд
      const x = i + rng.next(), z = j + rng.next(), s = shore(x, z); if (s > -.12 && s < .30 && rng.chance(.5 * T.reed) && !out.basin) reeds(L, x, bedY(s), z, rng, { ...pal(1), h: rng.range(.7, 1.15), n: rng.int(5, 9) });
      if (s > .42 && rng.chance(.62 * T.lily)) { const f = fl(), n = rng.int(1, 3); for (let q = 0; q < n; q++) { const X = x + rng.range(-.4, .4), Z = z + rng.range(-.4, .4); if (shore(X, Z) > .3) lily(L, X, Z, rng, { ...pal(q), pet: f[0], core: f[1], s: rng.range(.13, .25), bloom: q === 0 && rng.chance(.45) }); } }
    }
  }
  // трава и камыш у подножия стен, прямо из воды: закрывают ровную линию
  if (shore.any && LOOK.edge) for (let j = 1; j < g.h - 1; j++) for (let i = 1; i < g.w - 1; i++) { if (g.at(i, j) !== WATER) continue;
    for (const [a, b] of [[-1, 0], [0, -1], [1, 0], [0, 1]]) { if (g.at(i + a, j + b) !== WALL) continue; for (let q = 0; q < 4; q++) { const t = rng.next(), o = rng.range(.09, .24), x = a ? (a < 0 ? i + o : i + 1 - o) : i + t, z = a ? j + t : (b < 0 ? j + o : j + 1 - o), m = detailA(U.uDetail.value, x * .21 + .1, z * .21 + .8); if (rng.next() > (m - .28) * 1.9 * (out.basin ? .45 : 1)) continue; const p = pal(zone(x, z)); if (T.reed && !out.basin && rng.chance(.16 * T.reed)) reeds(L, x, WY - .30, z, rng, { ...p, h: rng.range(.6, 1.05), n: rng.int(4, 7) }); else if (rng.chance(.12 * T.broad)) broad(L, x, WY - .05, z, rng, { ...p, s: rng.range(.18, .30), n: 5, gl: T.glow || 0 }); else tuft(L, x, WY - .10, z, rng, { ...p, h: rng.range(.24, .46), n: rng.int(5, 9), r: .11, w: .020, lean: .75, gl: T.glow || 0 }); } } }
  // плющ на стенах: камера крутится, поэтому со всех сторон
  const pt = r => t => { const p = r.s + t; return r.hor ? { x: p, z: r.line, nx: 0, nz: r.nz } : { x: r.line, z: p, nx: r.nx, nz: 0 }; };
  for (const r of runs) { const len = r.e - r.s; if (len < 1.5) continue; const P = pt(r); L.code = codeOf(-r.nx, -r.nz);
    for (let t = 0; t < len; t += 2.2) { const q = P(Math.min(len - .5, t + 1)), wet = shore.any && shore(q.x + q.nx * .4, q.z + q.nz * .4) > -1, m = F(q.x + q.nx * .4, q.z + q.nz * .4); if (!rng.chance(T.ivy * clamp(.16 + m * .55 + wet * .3, 0, .9))) continue; const w = Math.min(rng.range(1, 2.4), len - t); if (w < .6) continue; ivy(L, u => P(t + u), w, H - .05, rng, { ...pal(rng.int(0, 3)), dens: rng.range(.7, 1.4), fall: rng.chance(.45) }); }
  }
  for (const a of blockedArch) if (rng.chance(T.ivy * .55)) { L.code = 100 + out.D.doors.indexOf(a); const n = rng.int(3, 7), s = rng.sign(), Y = archLine(a.w, H, out.theme.arch); for (let i = 0; i < n; i++) { const u = rng.range(-a.w / 2, a.w / 2), nx = a.dx ? s : 0, nz = a.dx ? 0 : s, y = Y(u) + rng.range(-.10, .08); /* корни на самом камне */ vine(L, a.dx ? a.x + .36 * s : a.x + u, y, a.dx ? a.z + u : a.z + .36 * s, nx, nz, rng, rng.range(.3, .95), pal(rng.int(0, 3))); } }
  const m = L.build(mat()); m.userData.tris = L.tris; return m;
}
