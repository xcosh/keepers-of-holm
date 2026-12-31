// Праздничный наряд Хольма. Он есть, только пока горит печать: в остальные ночи деревня просто зимняя.
// От звезды на ели бежит волна света, и за ней появляются гирлянды из стеклянных бусин и свечи в чашах камней и на порогах. Подарки и ракеты Фенрика жители выносят сами.
import { Kit, M } from '../gfx/kit.js';
import { bulbMaterial } from '../gfx/materials.js';
import { LAYER as L } from './themes.js';
import { meshOf, worldMat } from './objects.js';
import { gift, GIFTS } from './fir.js';
import * as THREE from 'three';
import { TAU, lerp, hyp } from '../core/util.js';

/** Фонарные столбы площади: место и куда смотрит фонарь. На них же держится гирлянда. */
export const LAMPS = [[18.9, 14.0, 0], [13.6, 19.6, 0], [27.8, 17.4, 0], [31.4, 20.6, 3], [20.4, 28.6, 0], [22.6, 32.4, 1], [30.8, 32.6, 2], [31.0, 24.4, 0], [16.6, 29.0, 3], [12.6, 21.4, 0]];
const TIE = 2.47, EAVE = [[15.10, 2.12, 28.50], [15.10, 2.12, 24.70]], AROUND = [2, 3, 7, 6, 5, 4, 8, -1, 9, 1, 0, 2]; // порядок обхода столбов; −1 — край навеса кузницы
/** Докуда добегает волна света от ели, м; её скорость, когда праздник начался и когда кончился, м/с. */
export const REACH = 27, RUN = 9, FADE = 13;
/** Где стоят ракеты: у частокола, между озером и чучелами. */
export const ROCKETS = { x: 34.1, z: 33.9 };

const ROPE = M(0, { glow: { flick: 0 }, c: [.105, .074, .052], cut: 0 }), BEAD = [[0, -.130], [.042, -.106], [.058, -.068], [.031, -.022], [0, -.004]], GLASS = [[2.0, 1.12, .38], [2.0, .30, .14], [2.0, 1.12, .38], [.30, .92, 1.95]].map(c => M(0, { glow: { flick: 0 }, c, cut: 0 }));

/** Верёвка по точкам: тонкая трубка в четыре грани. */
function cord(k, Q, r = .012) {
  const P = [], N = [], I = [], S = 4;
  Q.forEach((p, i) => { const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = hyp(dx, dz) || 1; for (let s = 0; s < S; s++) { const c = Math.cos(s / S * TAU), n = Math.sin(s / S * TAU); P.push(p[0] - dz / l * c * r, p[1] + n * r, p[2] + dx / l * c * r); N.push(-dz / l * c, n, dx / l * c); } });
  for (let i = 0; i < Q.length - 1; i++) for (let s = 0; s < S; s++) { const a = i * S + s, b = i * S + (s + 1) % S; I.push(a, a + S, b, b, a + S, b + S); } k.mesh(P, N, I, ROPE);
}
/** Гирлянда между двумя точками: верёвка с провисом и бусины на ней. Всё в одной сетке, чтобы появлялось и пропадало вместе. */
function string(B, n, a, b, sag, gap = .40) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), at = t => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)], m = Math.max(3, Math.round(len / .5)), c = Math.max(1, Math.round(len / gap));
  cord(B, Array.from({ length: m + 1 }, (_, i) => at(i / m))); for (let i = 0; i < c; i++) { const p = at((i + .5) / c), g = GLASS[n.i++ % GLASS.length]; B.with(p, q => q.lathe(BEAD, 6, g)); n.glow.push([p[0], p[1] - .068, p[2], ...g.c]); } return at(.5);
}

/** Мягкий ореол вокруг каждой бусины: пятнышко света лицом к камере. Свет до него добегает той же волной. */
function halos(L, uWave, R = .25) {
  const P = [], Q = [], C = [], I = []; L.forEach(([x, y, z, r, g, b], i) => { for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(x, y, z); Q.push(a, c); C.push(r, g, b); } const o = i * 4; I.push(o, o + 1, o + 2, o, o + 2, o + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(Q, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uWave }, vertexShader: `attribute vec2 aQ; attribute vec3 color; uniform vec3 uWave; varying vec2 vQ; varying vec3 vC; void main() { vQ = aQ; vC = color * smoothstep(0., 1.2, uWave.z - distance(position.xz, uWave.xy)); vec4 mv = viewMatrix * vec4(position, 1.); mv.xy += aQ * ${R}; mv.z += .10; gl_Position = projectionMatrix * mv; }`, fragmentShader: `varying vec2 vQ; varying vec3 vC; void main() { float a = max(0., 1. - length(vQ)); gl_FragColor = vec4(vC * a * a * (.10 + .30 * a), 1.); }` })); m.matrixAutoUpdate = false; m.renderOrder = 15; return m;
}

/** Свеча на блюдце; y — где стоит огонёк. */
const WAX = M(L.bone, { c: [1.05, .95, .72], over: 0, uv: 3 }), DISH = M(L.metal, { metal: .7, over: 0, c: [1.0, .72, .40], uv: 1 });
function candle(k, h = .17, r = .046) { k.lathe([[r * 1.2, 0], [r * 2.3, .008], [r * 2.5, .026], [r * 2.2, .022], [r * 1.2, .012]], 10, DISH, { crease: .3 }); k.lathe([[r * 1.35, .010], [r * 1.12, .03], [r, .055], [r, h], [r * .72, h + .008], [0, h - .010]], 9, WAX); return h + .012; }

/** Ракета: палочка, гильза в две полосы, острый колпачок. Красок одна или три, тогда колпачок полосатый. Каждая раскраска лепится один раз. */
const CAPS = new Map();
export function capOf(key, tips) {
  if (CAPS.has(key)) return CAPS.get(key); const k = new Kit(0), stick = M(L.bark, { c: [.86, .66, .44], over: 0, uv: 1 }), body = M(L.plaster, { c: [1.15, 1.0, .78], over: 0, uv: 1 }), [a, b, c] = [0, 1, 2].map(i => M(L.plaster, { c: tips[i % tips.length], over: 0, uv: .4 })), R = u => .096 - (.096) * (u - .005) / .17;
  k.with([.074, 0, 0], q => q.box(.028, .86, .028, stick, { base: true, bevel: .005 })); k.with([0, .46, 0], q => { q.lathe([[0, 0], [.060, .003], [.066, .02], [.066, .36]], 10, body, { crease: .4 }); q.with([0, .050, 0], p => p.lathe([[.0695, 0], [.0695, .045]], 10, b)); q.with([0, .265, 0], p => p.lathe([[.0695, 0], [.0695, .045]], 10, c)); q.with([0, .355, 0], p => { p.lathe([[.045, 0], [.096, .005], [R(.062), .062]], 10, a, { crease: .4 }); p.lathe([[R(.062), .062], [R(.115), .115]], 10, b); p.lathe([[R(.115), .115], [0, .175]], 10, c); }); });
  const g = k.one(); CAPS.set(key, g); return g;
}

/** Всё, что надевает площадь. fir — где ель, loc — место у врат, houses — дома из town.js. */
export function dressTown(k, fx, grid, lights, { fir, loc, houses }) {
  const B = new Kit(0), n = { i: 0, glow: [] }, out = { w: undefined, lit: [], gifts: null, candles: [], rockets: [], block: null }, far = (x, z) => hyp(x - fir.x, z - fir.z), post = i => [LAMPS[i][0], TIE, LAMPS[i][1]];
  /** Мягкий свет от бусин или свечей; on ведёт волна, см. updFeast. */
  const light = (x, y, z, r, color, i, flick = .03) => { const l = { x, y, z, r, color, i, fall: .5, flick, on: 0, own: 1 }; lights.push(l); out.lit.push({ l, d: far(x, z) }); return l; };
  k.coded(3, () => { for (const [x, z] of LAMPS) k.with([x, 2.33, z], q => q.lathe([[.050, 0], [.060, .05], [.034, .10], [.040, .145], [0, .175]], 7, M(L.metal, { metal: .8, over: .3, c: [1.1, .8, .45], uv: .8 }), { crease: .3 })); });
  const S = AROUND.flatMap(i => (i < 0 ? EAVE : [post(i)])); S.slice(1).forEach((b, i) => { const a = S[i], len = hyp(b[0] - a[0], b[2] - a[2]), roof = a[1] < TIE && b[1] < TIE, m = string(B, n, a, b, roof ? .02 : Math.min(.30, .035 * len)); if (len > 3) light(m[0], 1.5, m[2], 4.8, [[1, .62, .26], [1, .50, .30], [1, .62, .26], [.62, .74, 1]][i % 4], .50); });
  for (const { x, z, ry, o: { w, d, h = 2.45, rh = 1.9 } } of houses) { const c = Math.cos(ry), s = Math.sin(ry), W = (u, y, v) => [x + c * u + s * v, y, z - s * u + c * v], f = d / 2 + .50, top = [0, h + rh + .02], low = [w / 2 + .14, h - .14 * rh / (w / 2)]; for (const e of [-1, 1]) { const P = [low, [low[0] / 2, (low[1] + top[1]) / 2], top].map(p => W(e * p[0], p[1], f)); string(B, n, P[0], P[1], .11, .40); string(B, n, P[1], P[2], .11, .40); } }
  // --- свечи: шесть в пустых чашах камней и по паре на каждом пороге ---
  const stand = (list, kit = new Kit(0)) => { const F = []; let d = 1e9; for (const [x, y, z, h, on] of list) { let t = 0; kit.with([x, y, z], q => { t = candle(q, h); }); F.push(fx.addFlame({ x, y: y + t - .012, z, s: .17, c: [1.55, .86, .30], on })); d = Math.min(d, far(x, z)); } const m = meshOf(kit); m.visible = false; out.candles.push({ m, d, pts: list }); };
  { const L6 = []; for (let r = 0; r < 3; r++) { const m = loc(0, 4.6 + r * 1.75), l = light(m.x, .9, m.z, 4.6, [1, .64, .30], .60, .08); for (const s of [-1, 1]) { const p = loc(s * (2.55 + r * .10), 4.6 + r * 1.75); L6.push([p.x, .745, p.z, .16 + .02 * ((r + s + 1) % 3), l]); } } stand(L6); }
  { const L2 = []; for (const { x, z, ry, o } of houses) { const c = Math.cos(ry), s = Math.sin(ry), W = (u, v) => [x + c * u + s * v, z - s * u + c * v], u0 = (o.door || 0) * o.w, f = o.d / 2 + .52, m = W(u0, f + .35), l = light(m[0], .6, m[1], 2.6, [1, .64, .30], .55, .08); for (const e of [-1, 1]) { const p = W(u0 + e * .60, f); L2.push([p[0], .13, p[1], e < 0 ? .20 : .14, l]); } } stand(L2); }
  // --- подарки ---
  { const q = new Kit(0), X = 1.12, Z = 1.25; for (const [a, r, w, h, d, c, t, ry] of GIFTS) q.with([Math.cos(a) * r - X, .02, Math.sin(a) * r - Z, ry], p => gift(p, w, h, d, c, t)); const m = out.gifts = meshOf(q, { snow: true }); m.position.set(fir.x + X, 0, fir.z + Z); m.visible = false; out.giftAt = { x: fir.x + 1.15, z: fir.z + 1.15, r: .72 }; }
  // --- ракеты: ящик со снегом, пять палочек веером ---
  { const q = new Kit(0), wood = M(L.wood, { ao: .3, over: .35, uv: .6, along: 'x', c: [.70, .54, .44] }), ice = M(L.snow, { over: 1, uv: .5 }), a = .62; for (const e of [-1, 1]) { for (const y of [.075, .215]) q.with([0, y, e * .16], p => p.box(1.16, .125, .045, wood, { bevel: .012 })); q.with([e * .565, 0, 0], p => p.box(.06, .33, .37, wood, { base: true, bevel: .015 })); } q.with([0, .20, 0], p => p.box(1.06, .08, .28, ice, { bevel: .035 }));
    const m = out.stand = meshOf(q, { snow: true }); m.position.set(ROCKETS.x, 0, ROCKETS.z); m.rotation.y = a; m.visible = false; for (let i = 0; i < 5; i++) { const r = new THREE.Group(), g = new THREE.Mesh(capOf('blank', [[.98, .64, .16]]), worldMat()), u = (i - 2) * .215; g.castShadow = g.receiveShadow = true; r.add(g); if (i === 2) r.scale.setScalar(1.14); r.position.set(u, .13 + .03 * (i % 2), 0); r.rotation.set(.16 - .05 * (i % 3), i * 1.3, -u * .42, 'ZXY'); m.add(r); out.rockets.push({ m: r, x: ROCKETS.x + Math.cos(a) * u, z: ROCKETS.z - Math.sin(a) * u, K: null }); } }
  const g = B.one(true); out.beads = new THREE.Mesh(g, bulbMaterial()); out.beads.matrixAutoUpdate = false; out.uWave = out.beads.material.userData.uWave; out.uWave.value.set(fir.x, fir.z, 0); out.halos = halos(n.glow, out.uWave);
  out.meshes = [out.beads, out.halos, out.gifts, out.stand, ...out.candles.map(c => c.m)]; return out;
}
