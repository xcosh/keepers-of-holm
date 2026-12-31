// Формы того, что хозяева чертогов ставят в бой: чаши жизни Ильвы и костяная ограда короля. Плиты колосса — в lords.js, рядом с его горбом.
import { Forma } from './forma.js';
import { RNG, TAU } from '../core/util.js';

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), mul = (a, k) => a.map(v => v * k);
/** Поворот вокруг y, наклон наружу и сдвиг: v → p. */
const turn = (x, y, z, ry, lean = 0) => { const c = Math.cos(ry), s = Math.sin(ry), a = Math.cos(lean), b = Math.sin(lean), r = v => { const X = v[0] * a + v[1] * b, Y = v[1] * a - v[0] * b; return [X * c + v[2] * s, Y, v[2] * c - X * s]; }; return { p: v => { const q = r(v); return [q[0] + x, q[1] + y, q[2] + z]; }, d: r }; };
const put = (f, g, m) => { const o = f.p.length / 3; for (let i = 0; i < g.p.length; i += 3) { f.p.push(...m.p([g.p[i], g.p[i + 1], g.p[i + 2]])); f.n.push(...m.d([g.n[i], g.n[i + 1], g.n[i + 2]])); } f.c.push(...g.c); f.s.push(...g.s); for (const i of g.i) f.i.push(i + o); return f; };
/** Гранёный осколок: стоит на острие, смотрит вверх. */
const shard = (h, b, m, tip) => { const f = new Forma(), M = [0, 1, 2, 3, 4].map(k => [Math.cos(k * TAU / 5) * b, h * .34, Math.sin(k * TAU / 5) * b]); for (let k = 0; k < 5; k++) { const A = M[k], B = M[(k + 1) % 5]; f.tri([0, -.12, 0], A, B, m); f.tri([0, h, 0], B, A, tip); } return f; };

/** Чаша: ледяной цветок на витом стебле, у основания осколки. e — цвет Ильвы. */
export function cupGeo(e) {
  const f = new Forma(), r = new RNG(11), w = mix(e, [1, 1, 1], .42), ice = { c: mul(w, .34), rough: .16, metal: .1, glow: .16, detail: .15 }, lip = { c: mul(w, .60), rough: .14, metal: 0, glow: .55, detail: 0 }, deep = { c: mul(mix(e, [.02, .03, .08], .5), .30), rough: .25, metal: .1, glow: .05, detail: .2 };
  f.lathe([[.001, -.05], [.34, -.03], [.28, .05], [.13, .12], [.075, .26], [.055, .46], [.070, .62], [.13, .72], [.20, .80], [.001, .82]], 10, deep);
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, P = []; for (let k = 0; k <= 7; k++) { const u = k / 7; P.push([.07 + .27 * Math.sin(u * 1.75), .70 + .66 * u, .030 * (1 - u) + .004, (.030 + .108 * Math.sin(Math.min(1, u * 1.25) * Math.PI * .72)) * (1 - u ** 5) + .003]); } const g = new Forma(); g.tube(P, i % 2 ? ice : { ...ice, c: mul(w, .42) }, 8); put(f, g, turn(0, 0, 0, a, i % 2 ? .10 : -.02)); const q = new Forma(), t = P[7]; put(q, shard(.10, .016, lip, lip), turn(t[0], t[1] - .02, 0, 0, .25)); put(f, q, turn(0, 0, 0, a, i % 2 ? .10 : -.02)); }
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + r.range(-.2, .2), d = r.range(.26, .44); put(f, shard(r.range(.20, .46), r.range(.035, .060), ice, lip), turn(Math.cos(a) * d, 0, -Math.sin(a) * d, a, r.range(.25, .6))); }
  return f.geometry();
}
/** Капля жизни, которая висит в чаше. */
export function dropGeo2(c) { const f = new Forma(); f.lathe([[.001, -.150], [.052, -.132], [.086, -.080], [.094, -.020], [.070, .056], [.034, .132], [.001, .215]], 14, { c, rough: .12, metal: 0, glow: 1.1, detail: 0 }); return f.geometry(); }

const BONE = { c: [.60, .53, .40], rough: .62, metal: 0, glow: 0, detail: .9 }, TIP = { c: [.80, .74, .60], rough: .5, metal: 0, glow: 0, detail: .6 }, DIRT = { c: [.13, .10, .075], rough: .95, metal: 0, glow: 0, detail: 1 };
/** Кость-бивень: толстый корень в земле, острый загнутый верх. */
const tusk = (h, r, bend, m = BONE) => { const f = new Forma(), P = []; for (let k = 0; k <= 8; k++) { const u = k / 8; P.push([bend * u * u * h, -.18 + (h + .18) * u, r * (1 - u ** 1.7) * (1 + .16 * Math.sin(u * 9)) + .004]); } f.tube(P, m, 7); return f; };
const knob = (r, m = BONE) => { const f = new Forma(); f.lathe([[.001, -r], [r * .72, -r * .70], [r, 0], [r * .72, r * .70], [.001, r]], 8, m); return f; };
/** Звено ограды: сплетённые бивни и рёбра, вдоль x. v — вид. */
export function fenceGeo(v) {
  const f = new Forma(), r = new RNG(71 + v * 13), n = 5;
  for (let i = 0; i < n; i++) { const x = (i / (n - 1) - .5) * 1.32 + r.range(-.06, .06), h = r.range(1.45, 2.15) * (i % 2 ? .82 : 1); put(f, tusk(h, r.range(.085, .125), r.range(.12, .30) * (i % 2 ? -1 : 1), i % 3 ? BONE : TIP), turn(x, 0, r.range(-.10, .10), r.range(-.5, .5) + (r.chance(.5) ? 0 : Math.PI), r.range(-.16, .16))); }
  for (const e of [-1, 1]) { const g = new Forma(), P = []; for (let k = 0; k <= 9; k++) { const u = k / 9 * 2 - 1; P.push([u * .80, .62 + v * .10 + (1 - u * u) * .34 * e, .040 + .012 * Math.abs(u)]); } g.tube(P, BONE, 6); put(f, g, turn(0, .1, e * .11, 0)); for (const s of [-1, 1]) put(f, knob(.072), turn(s * .80, .72 + v * .10, e * .11, 0)); }
  f.lathe([[.001, .16], [.30, .13], [.62, .05], [.80, -.05]], 11, DIRT, [0, 0, 0], [1, .42]);
  if (v === 1) { const s = new Forma(), R = .17, dark = { c: [.03, .025, .02], rough: .9, metal: 0, glow: 0, detail: .2 }; s.lathe([[.001, -R * .8], [R * .55, -R * .72], [R * .76, -R * .2], [R, R * .25], [R * .84, R * .8], [.001, R * 1.05]], 10, TIP); for (const k of [-1, 1]) s.gem(k * R * .38, R * .12, R * .86, R * .24, dark); put(f, s, turn(.06, 1.02, .16, .2)); }
  return f.geometry();
}
