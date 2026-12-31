// Праздничная ель на площади: неровные пучки плоских острых лап, крупные шары, тёплые огоньки, гранёная звезда и подарки.
import * as THREE from 'three';
import { M } from '../gfx/kit.js';
import { firMaterial } from '../gfx/materials.js';
import { LAYER as L } from './themes.js';
import { TAU, clamp, lerp } from '../core/util.js';

const LEAF = 0, GLASS = 1, BULB = 3, GILT = 4;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Куча треугольников одной сетки: точка, нормаль, цвет и вид поверхности. */
class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(p, n, c, kind, em = 0, ao = 1) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]); this.k.push(kind, em, 0, ao); return this.count - 1; }
  /** Сетка рядами: точки по рядам и столбцам, нормали считаются сами; out: куда смотрит наружа. */
  sheet(G, cols, color, kind, { em = 0, out = null, ao = 1, ring = false } = {}) {
    const rows = G.length / cols, N = G.map(() => [0, 0, 0]), T = []; for (let r = 0; r < rows - 1; r++) for (let q = 0; q < cols - (ring ? 0 : 1); q++) { const a = r * cols + q, b = r * cols + (q + 1) % cols, c = a + cols, d = b + cols; T.push([a, b, c], [b, d, c]); }
    for (const [a, b, c] of T) { const n = cross(sub(G[b], G[a]), sub(G[c], G[a])); for (const e of [a, b, c]) N[e] = add(N[e], n); }
    let s = 0; if (out) for (let e = 0; e < G.length; e++) { const o = out(G[e], e); s += N[e][0] * o[0] + N[e][1] * o[1] + N[e][2] * o[2]; } const sg = s < 0 ? -1 : 1, o = this.count;
    G.forEach((p, e) => this.v(p, unit(N[e]).map(q => q * sg), typeof color === 'function' ? color(e) : color, kind, em, ao)); for (const [a, b, c] of T) sg > 0 ? this.i.push(o + a, o + b, o + c) : this.i.push(o + a, o + c, o + b);
  }
  ball(C, r, color, kind, { em = 0, seg = 14, rows = 9, sy = 1 } = {}) {
    const o = this.count; for (let j = 0; j <= rows; j++) { const f = j / rows * Math.PI, y = Math.cos(f), w = Math.sin(f); for (let i = 0; i < seg; i++) { const a = i / seg * TAU, n = [Math.cos(a) * w, y, Math.sin(a) * w]; this.v([C[0] + n[0] * r, C[1] + y * r * sy, C[2] + n[2] * r], n, typeof color === 'function' ? color(j / rows, i) : color, kind, em); } }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = o + j * seg + i, b = o + j * seg + (i + 1) % seg; if (j) this.i.push(a, b, a + seg); if (j < rows - 1) this.i.push(b, b + seg, a + seg); }
  }
  /** Плоская грань: одна нормаль на все точки, поэтому читается одним тоном; up — в какую сторону она смотрит. */
  face(P, up, color) { let n = [0, 0, 0]; for (let i = 1; i < P.length - 1; i++) n = add(n, cross(sub(P[i], P[0]), sub(P[i + 1], P[0]))); n = unit(n); if (n[0] * up[0] + n[1] * up[1] + n[2] * up[2] < 0) n = mul(n, -1); const o = this.count; P.forEach((p, i) => this.v(p, n, Array.isArray(color[0]) ? color[i] : color, LEAF)); for (let i = 1; i < P.length - 1; i++) this.i.push(o, o + i, o + i + 1); }
  /** Каждый огонёк тепло подсвечивает хвою вокруг себя: считается один раз при постройке. */
  shine(L, R) {
    const G = new Map(), key = (x, y, z) => (Math.floor(x / R) + 64) * 16384 + (Math.floor(y / R) + 64) * 128 + Math.floor(z / R) + 64; for (const l of L) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const k = key(l.p[0] + a * R, l.p[1] + b * R, l.p[2] + c * R); let q = G.get(k); if (!q) G.set(k, q = []); q.push(l); }
    this.g = new Float32Array(this.p.length); for (let i = 0; i < this.count; i++) { if (this.k[i * 4] === BULB) continue; const x = this.p[i * 3], y = this.p[i * 3 + 1], z = this.p[i * 3 + 2], q = G.get(key(x, y, z)); if (!q) continue; for (const l of q) { const d = Math.hypot(x - l.p[0], y - l.p[1], z - l.p[2]); if (d > R) continue; const w = (1 - d / R) ** 2 * .60; for (let e = 0; e < 3; e++) this.g[i * 3 + e] += l.c[e] * w * (this.c[i * 3 + e] + .02); } }
  }
  /** Сколько света каждой точке достанется от звезды, когда та горит. */
  beam(P, R) { for (let i = 0; i < this.count; i++) { const d = Math.hypot(this.p[i * 3] - P[0], this.p[i * 3 + 1] - P[1], this.p[i * 3 + 2] - P[2]); if (d < R) this.k[i * 4 + 2] = (1 - d / R) ** 1.5; } }
  mesh() { const g = new THREE.BufferGeometry(); for (const [n, d, s] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['aK', this.k, 4], ['aG', this.g, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(d, s)); g.setIndex(new THREE.Uint32BufferAttribute(this.i, 1)); const m = new THREE.Mesh(g, firMaterial()); m.castShadow = m.receiveShadow = true; return m; }
}

/** Лист лапы: плоский, острый, с ребром посередине; у основания тёмный, к кончику светлее, на кончике иней. Возвращает точку на ребре. */
function blade(S, { a, r0, y0, R, y1, w, roll, c, snow, skew, root, deep }) {
  const L = Math.hypot(R - r0, y1 - y0), dr = (R - r0) / L, dy = (y1 - y0) / L, ca = Math.cos(a), sa = Math.sin(a), cr = Math.cos(roll), sr = Math.sin(roll), M = .60;
  const at = (q, s, u) => { const S1 = s * cr - u * sr, U1 = s * sr + u * cr, r = r0 + dr * q * L - dy * U1, y = y0 + dy * q * L + dr * U1; return [ca * r - sa * S1, y, sa * r + ca * S1]; };
  const bow = L * .05, up = w * .20, P0 = at(0, 0, 0), P1 = at(M, 0, bow + up), P2 = at(1, 0, 0), out = sub(at(.5, 0, 1), at(.5, 0, 0)), dn = mul(out, -1), E = [0, 0], F = [0, 0];
  [-1, 1].forEach((e, i) => { E[i] = at(0, e * w * root, -.01); F[i] = at(M + .05 + skew * e, e * w * .5, bow * .5); const k = i ? .72 : 1.08, tone = q => c.map(z => z * q * k), tip = mix(tone(1.25), i ? [.60, .76, 1.0] : [.88, .98, 1.10], snow); S.face([P0, P1, F[i], E[i]], out, [tone(deep), tone(lerp(deep, 1, .5)), tone(lerp(deep, 1, .6)), tone(deep)]); S.face([P1, P2, F[i]], out, [tone(lerp(deep, 1, .5)), tip, tone(lerp(deep, 1, .6))]); });
  const dark = c.map(q => q * .14); S.face([E[0], E[1], F[1], F[0]], dn, dark); S.face([F[0], F[1], P2], dn, dark);
  return (q, u) => at(q, 0, u + (bow + up) * (q < M ? q / M : (1 - q) / (1 - M)));
}
/** Подарки под елью: угол и расстояние от ствола, ширина, высота, глубина, цвет коробки, цвет ленты, поворот. Их выносят на праздник, см. feast.js. */
export const GIFTS = [[.62, 1.68, .46, .32, .38, [.92, .13, .13], [1.35, .95, .35], .35], [1.08, 1.84, .32, .36, .32, [.16, .34, .95], [1.1, 1.15, 1.25], .95], [.22, 1.78, .36, .24, .32, [.16, .58, .30], [1.30, .90, .34], -.3], [1.46, 1.66, .40, .28, .34, [.56, .24, .84], [1.35, .95, .35], 1.6], [.84, 2.16, .26, .20, .24, [1.15, .92, .62], [1.0, .14, .13], .1]];
export function gift(k, w, h, d, c, r) { // коробка с лентой и бантом
  const box = M(L.plaster, { cut: 2, over: .55, uv: .3, c }), tape = M(L.snow, { cut: 2, over: .3, uv: .4, metal: .35, c: r }); k.box(w, h, d, box, { base: true, bevel: .018 }); k.with([0, h * .86, 0], q => q.box(w * 1.06, h * .20, d * 1.06, box, { base: true, bevel: .014 })); k.box(w * .17, h * 1.075, d * 1.075, tape, { base: true, bevel: .006 }); k.box(w * 1.075, h * 1.075, d * .17, tape, { base: true, bevel: .006 });
  for (const e of [-1, 1]) k.with([e * w * .13, h * 1.10, 0, .5, 0, e * -.55], q => q.lathe([[.012, 0], [w * .13, w * .10], [w * .10, w * .22], [0, w * .25]], 7, tape, { crease: .2 })); k.with([0, h * 1.10, 0], q => q.rock(w * .07, tape, { det: 1, rough: .1 }));
}
/** Звезда: пять лучей с гранями; светлые и тёмные грани чередуются, поэтому она выглядит объёмной. Сама она золочёная и лежит в сетке ели, а свет — отдельная оболочка поверх: горит, только пока горит печать. */
function star(S, y0, ry, R, D) {
  const F = [[1.15, .74, .24], [.62, .34, .09]], G = [[2.6, 1.86, .62], [1.55, .92, .20]], ca = Math.cos(ry), sa = Math.sin(ry), at = (u, v, w) => [u * ca + w * sa, y0 + v, w * ca - u * sa], pt = (i, k = 1) => { const a = i / 10 * TAU + Math.PI / 2, r = (i % 2 ? R * .42 : R) * k; return [Math.cos(a) * r, Math.sin(a) * r]; }, P = [], C = [];
  for (const z of [1, -1]) for (let i = 0; i < 10; i++) {
    const n = ((i % 2) + (z > 0 ? 0 : 1)) % 2, tri = k => { const a = pt(i, k), b = pt(i + 1, k), T = [at(0, 0, z * D * k), at(a[0], a[1], 0), at(b[0], b[1], 0)]; return z > 0 ? T : [T[0], T[2], T[1]]; }, T = tri(1), N = unit(cross(sub(T[1], T[0]), sub(T[2], T[0]))), o = S.count;
    for (const p of T) S.v(p, N, F[n], GILT, .16); S.i.push(o, o + 1, o + 2); for (const p of tri(1.03)) { P.push(...p); C.push(...G[n]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.visible = false;
  const n = 64, B = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const r = Math.hypot(i - 31.5, j - 31.5) / 31.5, a = Math.max(0, 1 - r) ** 2.4 * 255; B.fill(a, (j * n + i) * 4, (j * n + i) * 4 + 4); } const map = new THREE.DataTexture(B, n, n); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.position.set(0, y0, 0); halo.scale.setScalar(R * 7.5); m.add(halo); m.userData.halo = halo; return m; // мягкий ореол
}

const RED = [.92, .020, .030], GOLD = [1.0, .54, .08], BLUE = [.07, .34, 1.0], WARM = [2.7, 1.25, .28], NEEDLE = [[.016, .128, .060], [.026, .172, .070], [.018, .112, .088]], ROWS = 16;
/** Ставит ель на площадь: ствол и держатель звезды уходят в общий набор k, сама крона возвращается отдельной сеткой. */
export function festiveFir(k, rng, X, Z, h = 4.9) {
  const S = new Soup(), paws = [], twigs = [], bulbs = [], gold = 2.39996, side = rng.range(0, TAU), C = [];
  for (let i = 0; i < ROWS; i++) { // живое дерево: лапы пучками по три, разной длины и наклона, один бок пышнее, ярусы не ровные
    const t = i / (ROWS - 1), last = i === ROWS - 1, g = t * 1.32 - t * t * .32, y = .52 + 3.96 * g, R = 1.56 * (1 - g) ** .98 + .115 * g, wild = 1 - .85 * t ** 1.3, n = last ? 3 : Math.round(lerp(7, 4.4, t) + rng.range(-.4, .4)), step = last ? .05 : lerp(.34, .17, t), lit = lerp(1, 1.45, t), a0 = rng.range(0, TAU);
    for (let j = 0; j < n; j++) {
      const a = a0 + (j + rng.range(-.20, .20) * wild) / n * TAU, big = 1 + (.055 * Math.cos(a - side - y * 1.7) + .05 * Math.sin(a * 2 + y * 2.3)) * wild, len = R * big * (1 + rng.range(-.16, .13) * wild), y1 = y + rng.range(-.42, .34) * step * wild, fall = Math.tan(lerp(.36, 1.14, t ** 1.5) + rng.range(-.10, .10) * wild), c = NEEDLE[Math.floor(rng.next() * 2.999)], w = TAU * R / (n * 3) * (last ? 1.5 : lerp(1.20, 1.55, t)), ice = !last ? (rng.next() < .30 ? .12 : rng.range(.55, .95)) : 0;
      const one = (da, ln, dyy, ww) => { const r = len * ln, r0 = last ? .004 : r * .20, yy = y1 + dyy; return blade(S, { a: a + da, r0, y0: last ? h * .99 : yy + (r - r0) * fall, R: r, y1: yy, w: ww, roll: rng.range(-.16, .16), c: c.map(q => q * lit * rng.range(.90, 1.12)), snow: ice * rng.range(.75, 1), skew: rng.range(-.04, .04), root: last ? .05 : .26, deep: last ? .8 : lerp(.16, .62, t ** 1.6) }); };
      const sp = TAU / (n * 3); for (const e of [-1, 1]) { const da = e * sp * rng.range(.80, 1.15), ln = last ? 1 : rng.range(.78, .94); twigs.push({ a: a + da, r: len * ln, y: y1, i, ridge: one(da, ln, -.035 - rng.range(0, .05), w * rng.range(.84, 1)) }); } paws.push({ a, r: len, y: y1, i, k: len / R, ridge: one(0, 1, 0, w * 1.08) });
    }
    for (let j = 0; j < 12; j++) { const a = j / 12 * TAU; C.push([Math.cos(a) * R * .50, y + .12, Math.sin(a) * R * .50]); }
  }
  S.sheet(C, 12, [.003, .022, .018], LEAF, { ring: true, out: q => [q[0], 0, q[2]], ao: .5 }); // тёмная середина, чтобы сквозь лапы не было видно площадь
  const spread = (n, i) => .50 + 3.05 * (1 - (1 - (i + .5) / n) ** .76), near = (y, a, from) => { let b = from[0], e = 1e9; for (const q of from) { if (q.used || q.i > ROWS - 2) continue; const f = Math.atan2(Math.sin(q.a - a), Math.cos(q.a - a)) * q.r, d = f * f + (q.y - y) ** 2 * 1.6 + (q.k > 1 ? (q.k - 1) * 1.2 : 0); if (d < e) { e = d; b = q; } } b.used = 1; return b; }, hung = [];
  for (let i = 0, n = 28, up = 6; i < n + up; i++) { const top = i >= n, y = top ? lerp(3.42, 4.30, (i - n) / (up - 1)) : spread(n, i), b = near(y, top ? i * gold + .35 : i * gold, paws), r = lerp(.150, .070, clamp((b.y - .5) / 3.8)) * rng.range(.92, 1.08), p = b.ridge(.70, r * .42); let c = null, e = 1e9; for (const [q, k1] of [[RED, .8], [GOLD, 1], [BLUE, 1.5]]) { let f = 0; for (const z of hung) if (z.c === q) f += 1 / (.05 + (z.p[0] - p[0]) ** 2 + (z.p[1] - p[1]) ** 2 + (z.p[2] - p[2]) ** 2); if (f * k1 < e) { e = f * k1; c = q; } } hung.push({ p, c }); S.ball(p, r, c, GLASS, { em: .34, seg: 16, rows: 11 }); S.ball([p[0], p[1] + r * 1.02, p[2]], r * .22, [1.0, .62, .18], GILT, { em: .10, seg: 8, rows: 5 }); }
  for (let i = 0, n = 34; i < n; i++) { const p = near(spread(n, i), i * gold + 1.1, twigs).ridge(.80, .018); bulbs.push({ p, c: WARM }); S.ball(p, .029, WARM, BULB, { seg: 7, rows: 5 }); }
  const top = h * 1.045 + .08, shell = star(S, top, Math.PI / 4, .36, .10); S.shine(bulbs, .36); S.beam([0, top, 0], 2.3);
  k.with([X, 0, Z], q => {
    const bark = M(L.bark, { cut: 2, over: .1, uv: .9 }), gilt = M(L.snow, { cut: 2, over: 0, uv: .4, metal: .82, c: [1.35, .86, .26] });
    q.lathe([[.27, 0], [.19, .14], [.16, .5], [.10, h * .5], [.02, h * .93]], 9, bark);
    q.with([0, top - .44, 0], e => e.cyl(.055, .03, .32, 8, gilt));
  });
  const m = S.mesh(); m.position.set(X, 0, Z); m.add(shell); m.userData.star = { shell, u: m.material.userData.uStar, x: X, y: top, z: Z }; return m;
}
