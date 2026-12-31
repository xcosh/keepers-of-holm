// Утварь и архитектурные детали. Каждая функция рисует предмет в местных координатах (пол y=0).
import { Kit, M } from '../gfx/kit.js';
import { Sculpt } from '../gfx/sculpt.js';
import { LAYER as L } from './themes.js';
import { TAU } from '../core/util.js';

const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };

// --- вылепленные детали ---
export const skullGeo = () => memo('skull', () => {
  const s = new Sculpt({ r: [0, 0, 0] }).mat('b', [1, 1, 1]).mat('d', [.10, .08, .07]);
  s.ell('r', [0, .105, -.01], [.082, .078, .098], 'b').ell('r', [0, .055, .045], [.052, .05, .05], 'b', { k: .04 }).box('r', [0, .012, .055], [.036, .018, .032], 'b', { k: .02 });
  for (const k of [-1, 1]) { s.ell('r', [k * .034, .078, .088], [.022, .024, .03], 'd', { op: '-', k: .012 }); s.ell('r', [k * .034, .078, .072], [.024, .024, .016], 'd', { op: 'p' }); } s.ell('r', [0, .046, .098], [.010, .016, .02], 'd', { op: '-', k: .006 });
  return s.build({ voxel: .0125, skin: false });
});
export const statueGeo = v => memo('statue' + v, () => {
  const s = new Sculpt({ r: [0, 0, 0] }).mat('m', [1, 1, 1]);
  // фигура в плаще: 0 и 1 опираются на меч, 1 и 2 крылатые, 2 держит ладони чашей
  s.cap('r', [0, .1, 0], [0, 1.12, 0], .30, .17, 'm', { flat: [1.05, .8] }).ell('r', [0, 1.26, 0], [.235, .20, .15], 'm', { k: .1 }).cap('r', [0, 1.42, 0], [0, 1.52, .01], .08, .07, 'm', { k: .05 }).ell('r', [0, 1.62, .015], [.098, .125, .11], 'm', { k: .05 });
  s.ell('r', [0, 1.62, .105], [.055, .08, .05], 'm', { op: '-', k: .03 });
  for (const k of [-1, 1]) { s.cap('r', [k * .22, 1.36, 0], [k * .27, 1.08, .06], .085, .07, 'm', { k: .06 }); s.cap('r', [k * .27, 1.08, .06], v === 2 ? [k * .085, 1.09, .27] : [k * .05, 1.0, .235], .065, .05, 'm', { k: .05 }); if (v === 2) s.ell('r', [k * .055, 1.12, .31], [.066, .034, .078], 'm', { k: .03, rot: [0, 0, k * .42] }); s.cap('r', [k * .16, 1.2, -.10], [k * .28, .12, -.12], .10, .14, 'm', { k: .09 }); if (v) { s.cap('r', [k * .14, 1.32, -.12], [k * .52, 1.72, -.26], .07, .035, 'm', { k: .06 }); s.ell('r', [k * .46, 1.22, -.25], [.12, .46, .03], 'm', { k: .05, rot: [0, 0, k * .3] }); } }
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; s.cap('r', [Math.cos(a) * .30, .06, Math.sin(a) * .24], [Math.cos(a) * .16, .95, Math.sin(a) * .12], .028, .018, 'm', { op: '-', k: .05 }); }
  if (v !== 2) s.box('r', [0, .56, .255], [.030, .46, .012], 'm', { r: .006 }).box('r', [0, 1.03, .255], [.13, .018, .018], 'm').cap('r', [0, 1.03, .255], [0, 1.17, .255], .018, .02, 'm'); s.box('r', [0, .06, 0], [.40, .06, .34], 'm', { r: .02, k: .02 });
  return s.build({ voxel: .026, skin: false, bump: .012, bumpF: 9 });
});

const stone = (o = {}) => M(L.trim, { ao: .45, over: .35, uv: .42, ...o });
const wood = (o = {}) => M(L.wood, { ao: .4, over: .15, uv: .55, along: 'y', ...o });
const iron = (o = {}) => M(L.metal, { metal: .85, over: 0, uv: .8, c: [.9, .9, .92], ...o });
const bone = (o = {}) => M(L.bone, { ao: .35, over: .1, uv: 1.4, ...o });
export const mats = { stone, wood, iron, bone };

export function column(k, kind, h, rng, cut = 1) {
  const s = stone({ cut }), r = .36;
  k.box(1.02, .22, 1.02, s, { base: true, bevel: .05 }); k.with([0, .22, 0], q => q.lathe([[.48, 0], [.50, .05], [.48, .11], [.40, .15], [.40, .20]], 18, s));
  k.with([0, .42, 0], q => {
    const H = h - .42 - .42; if (kind === 'square') q.box(.62, H, .62, s, { base: true, bevel: .09 }); else if (kind === 'oct') q.lathe([[r + .02, 0], [r - .03, H]], 8, s, { crease: 2 });
    else if (kind === 'twist') { const n = 14; for (let i = 0; i < 4; i++) for (let j = 0; j < n; j++) { const a = i / 4 * TAU + j / n * 3.4; q.with([Math.cos(a) * .17, j / n * H, Math.sin(a) * .17, -a], p => p.cyl(.17, .17, H / n + .06, 7, s, { bevel: .01 })); } }
    else { q.lathe([[r, 0], [r - .01, H * .3], [r - .05, H]], 18, s); for (const y of [.02, H - .10]) q.with([0, y, 0], p => p.lathe([[r - .02, 0], [r + .05, .03], [r + .05, .07], [r - .02, .10]], 18, s)); }
  });
  k.with([0, h - .42, 0], q => { q.lathe([[.33, 0], [.36, .06], [.46, .18], [.50, .22]], 18, s); q.with([0, .22, 0], p => p.box(1.06, .20, 1.06, s, { base: true, bevel: .04 })); }); void rng;
}
export function brokenColumn(k, rng) {
  const s = stone(), h = rng.range(.6, 1.5); k.box(1, .2, 1, s, { base: true, bevel: .05 }); k.with([0, .2, 0], q => q.lathe([[.45, 0], [.46, .08], [.37, .16], [.36, h]], 16, s)); k.with([0, .2 + h, 0, rng.range(0, 6), .2], q => q.rock(.35, s, { seed: rng.range(0, 90), sq: [1, .32, 1], det: 1 }));
  const a = rng.range(0, TAU), d = rng.range(.9, 1.3); k.with([Math.cos(a) * d, .30, Math.sin(a) * d, rng.range(0, 6), Math.PI / 2 + rng.range(-.1, .1)], q => q.lathe([[0, 0], [.32, 0], [.34, .03], [.33, .7], [0, .74]], 14, s)); rubble(k, rng, 5, 1.2);
}
export function rubble(k, rng, n = 6, R = .9, c) { for (let i = 0; i < n; i++) { const a = rng.range(0, TAU), d = R * Math.sqrt(rng.next()), r = rng.range(.05, .19); k.with([Math.cos(a) * d, r * .45, Math.sin(a) * d, rng.range(0, 6), rng.range(-.4, .4)], q => q.rock(r, stone({ over: .5, c: c || [.9, .9, .9] }), { seed: rng.range(0, 99), sq: [1, rng.range(.5, .8), rng.range(.7, 1.1)], det: r > .12 ? 1 : 0 })); } }
export function skull(k, x, y, z, ry, rx = 0, s = 1, c = [1, 1, 1]) { k.with([x, y, z, ry, rx, 0, s], q => q.add(skullGeo(), bone({ c, uv: 4 }))); }
export function boneStick(k, x, y, z, ry, l = .34, rz = 0, w = 1.35) { const q = w; k.with([x, y, z, ry, 0, Math.PI / 2 + rz], g => { g.with([0, -l / 2, 0], p => p.lathe([[0, -.02], [.030 * q, -.012], [.036 * q, .014], [.020 * q, .055], [.016 * q, l * .5], [.019 * q, l - .055], [.036 * q, l - .014], [.030 * q, l + .012], [0, l + .02]], 7, bone(), { crease: .2 })); }); }
/** Груда костей: холмик земли, на нём черепа лицом к проходу, рёбра и крупные кости. face — куда смотрит. */
export function bonePile(k, rng, n = 9, R = .55, face = null) {
  const big = Math.min(1, n / 10), H = .10 + .12 * big, top = d => H * Math.max(0, 1 - (d / R) ** 2);
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + rng.range(-.4, .4), d = R * .30; k.with([Math.cos(a) * d, -H * .10, Math.sin(a) * d, rng.range(0, 6)], q => q.rock(R * .56, M(L.dirt, { over: .2, ao: .6, uv: .9, c: [.60, .52, .45] }), { seed: rng.range(0, 99), sq: [1.15, H / R * 1.7, 1], rough: .5, det: 2 })); }
  for (let i = 0; i < n; i++) { const a = rng.range(0, TAU), d = R * .95 * Math.sqrt(rng.next()), t = top(d); boneStick(k, Math.cos(a) * d, t + .032, Math.sin(a) * d, a + Math.PI / 2 + rng.range(-.7, .7), rng.range(.28, .46), -d / R * .25 + rng.range(-.12, .12)); }
  const s = Math.max(1, Math.round(n / 5)); for (let i = 0; i < s; i++) { const a = i / s * TAU + rng.range(-.4, .4), d = i ? R * rng.range(.35, .62) : 0; skull(k, Math.cos(a) * d, top(d) + (i ? .01 : .04), Math.sin(a) * d, (face ?? rng.range(0, 6)) + rng.range(-.7, .7), rng.range(-.35, .1), rng.range(1.15, 1.35), [.98, .94, .86]); }
  if (n > 6) { const a = rng.range(0, TAU), d = R * .55; k.with([Math.cos(a) * d, top(d) - .03, Math.sin(a) * d, rng.range(0, 6)], q => { for (let i = 0; i < 5; i++) q.with([0, 0, i * .062 - .124, 0, Math.PI / 2], r => r.lathe([[.150 - Math.abs(i - 2) * .012, 0], [.166 - Math.abs(i - 2) * .012, .013], [.150 - Math.abs(i - 2) * .012, .026]], 10, bone(), { arc: Math.PI, crease: .1 })); q.with([0, .152, 0, 0, Math.PI / 2], r => r.lathe([[.016, -.15], [.020, 0], [.016, .15]], 6, bone())); }); }
}
export function urn(k, rng, v = 0) {
  const c = [[.85, .60, .42], [.55, .62, .60], [.75, .70, .62]][v % 3], m = stone({ c, over: .3, uv: .9 });
  const P = [[[0, 0], [.13, 0], [.15, .02], [.22, .16], [.24, .28], [.20, .42], [.11, .52], [.10, .57], [.15, .61], [.14, .63], [.08, .60], [.06, .5]], [[0, 0], [.15, 0], [.17, .03], [.25, .20], [.25, .34], [.15, .46], [.14, .50], [.18, .53], [.17, .55], [.10, .52]], [[0, 0], [.10, 0], [.11, .03], [.17, .22], [.19, .44], [.15, .60], [.08, .70], [.08, .76], [.13, .80], [.12, .82], [.05, .78]]][v % 3];
  k.lathe(P, 14, m, { crease: .4 }); const y = P[4][1]; k.with([0, y - .06, 0], q => q.lathe([[P[4][0] * .97, 0], [P[4][0] + .012, .015], [P[4][0] + .012, .035], [P[4][0] * .97, .05]], 14, stone({ c: c.map(v => v * .55), over: 0 }))); void rng;
}
export function barrel(k) {
  k.lathe([[0, 0], [.25, 0], [.27, .03], [.33, .28], [.34, .42], [.33, .56], [.27, .81], [.25, .84], [.24, .80], [0, .80]], 14, wood({ uv: .8 }), { crease: .5 });
  for (const [y, r] of [[.12, .295], [.32, .337], [.50, .337], [.70, .297]]) k.with([0, y, 0], q => q.lathe([[r, 0], [r + .014, .008], [r + .014, .038], [r, .046]], 14, iron(), { crease: .2 }));
}
export function crate(k, s = .62) { const w = wood({ uv: .9 }); k.box(s, s, s, w, { base: true, bevel: .02 }); for (const y of [.05, s - .05]) for (const a of [0, Math.PI / 2]) for (const e of [-1, 1]) k.with([0, y, 0, a], q => q.with([0, 0, e * s / 2], p => p.box(s + .05, .09, .05, wood({ along: 'x', c: [.8, .8, .8] }), { bevel: .012 }))); for (const a of [-1, 1]) for (const b of [-1, 1]) k.with([a * s / 2, 0, b * s / 2], q => q.box(.08, s, .08, wood({ c: [.75, .75, .75] }), { base: true, bevel: .015 })); }
/** Обломки: клёпка бочки, обруч, доска ящика, черепок урны, донышко. */
export function debris(k, kind, v = 0) {
  if (kind === 'stave') k.box(.115, .70, .035, wood({ uv: .8 }), { bevel: .008 }); else if (kind === 'hoop') k.lathe([[.27, -.02], [.285, -.016], [.285, .016], [.27, .02], [.262, 0], [.27, -.02]], 14, iron(), { arc: Math.PI * 1.35, crease: .2 });
  else if (kind === 'lid') k.lathe([[0, -.02], [.24, -.02], [.24, .02], [0, .02]], 9, wood({ uv: .8, along: 'x' }), { crease: 2, arc: Math.PI }); else if (kind === 'plank') k.box(.13, .56, .040, wood({ uv: .9 }), { bevel: .009 }); else if (kind === 'brick') k.rock(.17, stone({ over: .15, uv: .9 }), { seed: 5, sq: [1.05, .52, .74], det: 0, rough: .22 });
  else { const c = [[.85, .60, .42], [.55, .62, .60], [.75, .70, .62]][v % 3], R = [.24, .25, .19][v % 3]; k.with([0, 0, -R * .92], q => q.lathe([[R * .86, -.13], [R, -.02], [R * .92, .12], [R * .88, .12], [R * .95, -.02], [R * .82, -.13], [R * .86, -.13]], 5, stone({ c, over: 0, uv: .9 }), { arc: 1.15, crease: .5 })); }
}
export function coffin(k, rng, { open = 0, grand = false, lid: withLid = true } = {}) { // саркофаг вдоль z
  const s = stone({ over: .4 }), w = grand ? 1.12 : .92, l = grand ? 2.3 : 2.05, h = grand ? .72 : .58; k.box(w + .16, .12, l + .16, s, { base: true, bevel: .03 });
  k.with([0, .12, 0], q => {
    if (open) { for (const e of [-1, 1]) { q.with([e * (w / 2 - .06), 0, 0], p => p.box(.12, h, l, s, { base: true, bevel: .02 })); q.with([0, 0, e * (l / 2 - .06)], p => p.box(w - .2, h, .12, s, { base: true, bevel: .02 })); } q.with([0, .02, 0], p => p.box(w - .2, .08, l - .2, M(L.dirt, { c: [.35, .33, .3], over: 0 }), { base: true })); } else q.box(w, h, l, s, { base: true, bevel: .03 });
    for (const e of [-1, 1]) for (let i = 0; i < 4; i++) q.with([e * (w / 2 + .005), h * .5, (i - 1.5) * l * .23, e * Math.PI / 2], p => { p.with([0, 0, .0], t => t.box(l * .17, h * .62, .05, stone({ c: [.78, .78, .78], over: .6 }), { bevel: .02 })); });
    const lid = p => coffinLid(p, grand);
    if (!withLid) return; if (open) q.with([w * .62, h * .28, rng.range(-.2, .2), rng.range(-.25, .25), 0, -.95], lid); else q.with([rng.range(-.03, .03), h, 0, rng.range(-.04, .04)], lid);
  });
}
export function coffinLid(p, grand = false) { const s = stone({ over: .4 }), w = grand ? 1.12 : .92, l = grand ? 2.3 : 2.05; p.box(w + .12, .12, l + .12, s, { base: true, bevel: .04 }); p.with([0, .12, 0], t => { t.box(w * .72, .10, l * .82, s, { base: true, bevel: .045, taper: .9 }); if (grand) { t.with([0, .10, -.05], g => { g.with([0, .05, 0, 0, Math.PI / 2], r => r.with([0, 0, 0], e => e.box(.10, 1.25, .035, s, { bevel: .012 }))); g.with([0, .055, -.42], r => r.box(.44, .05, .07, s, { bevel: .015 })); g.with([0, .06, .78], r => r.rock(.15, s, { rough: .1, det: 2, sq: [.85, .6, 1] })); }); } else t.with([0, .10, 0], g => { g.box(.08, .04, l * .66, s, { base: true, bevel: .01 }); g.with([0, 0, l * .14], r => r.box(.36, .04, .08, s, { base: true, bevel: .01 })); }); }); }
export function altar(k, c = [1, 1, 1]) { const s = stone({ c }); k.box(1.7, .16, 1.0, s, { base: true, bevel: .04 }); k.with([0, .16, 0], q => { q.box(1.3, .62, .66, s, { base: true, bevel: .05, taper: .94 }); q.with([0, .62, 0], p => p.box(1.56, .14, .86, s, { base: true, bevel: .04 })); }); }
export function pedestal(k, h = .8, r = .42) { const s = stone(); k.lathe([[0, 0], [r + .18, 0], [r + .18, .09], [r + .06, .14], [r, .2], [r * .72, .28], [r * .66, h - .22], [r * .82, h - .12], [r + .04, h - .07], [r + .04, h], [0, h]], 8, s, { crease: .75 }); }
export function shelf(k, rng, w = 1.7, h = 2.0) {
  const m = wood({ along: 'y' }), b = wood({ along: 'x' }); for (const e of [-1, 1]) k.with([e * w / 2, 0, 0], q => q.box(.09, h, .42, m, { base: true })); k.with([0, 0, -.19], q => q.box(w, h, .04, wood({ c: [.5, .5, .5] }), { base: true })); const n = 4;
  for (let i = 0; i <= n; i++) k.with([0, .08 + i * (h - .16) / n, 0], q => q.box(w, .05, .40, b, { bevel: .01 }));
  for (let i = 0; i < n; i++) { let x = -w / 2 + .1; const y = .11 + i * (h - .16) / n; while (x < w / 2 - .15) { if (rng.chance(.16)) { x += rng.range(.08, .3); continue; } const t = rng.range(.035, .075), H = rng.range(.24, .36), c = rng.pick([[.40, .12, .10], [.14, .20, .32], [.24, .30, .16], [.42, .32, .16], [.20, .16, .22]]); k.with([x + t / 2, y, rng.range(-.02, .04), 0, 0, rng.chance(.12) ? .18 : 0], q => q.box(t, H, .26, M(L.cloth, { c: c.map(v => v * 4), over: 0, uv: .3 }), { base: true, bevel: .008 })); x += t + .004; } if (rng.chance(.3)) skull(k, rng.range(-.5, .5), y, .1, rng.range(-.5, .5)); }
}
export function cobweb(k, h = 1.6) { void k; void h; }
const CAPS = [[[1.05, .20, .34], [1.3, .72, .55]], [[.74, .26, 1.1], [1.15, .70, 1.35]], [[1.2, .58, .14], [1.35, 1.05, .50]], [[.14, .72, .80], [.62, 1.35, 1.2]]]; // шляпка: верх и край
export function mushroom(k, rng, s, c) { // c — цвет свечения пластинок
  const g = { flick: .25 }, st = M(L.bone, { c: [1.0, 1.0, .88], over: 0, uv: 2, ao: .35 }), n = rng.int(3, 6), P = rng.pick(CAPS), top = M(L.bone, { c: P[0], over: 0, uv: 3 }), rim = M(L.bone, { c: P[1], over: 0, uv: 3 });
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, TAU), d = i ? rng.range(.12, .40) * s : 0, h = rng.range(.16, .46) * s * (i ? .7 : 1.25), r = h * rng.range(.46, .66);
    k.with([Math.cos(a) * d, 0, Math.sin(a) * d, 0, rng.range(-.22, .22), rng.range(-.22, .22)], q => {
      q.lathe([[r * .26, 0], [r * .16, h * .35], [r * .15, h * .7], [r * .21, h]], 8, st);
      q.with([0, h * .88, 0], p => {
        p.lathe([[r * 1.0, -r * .16], [r * 1.05, -r * .04], [r * .90, r * .22]], 12, rim, { crease: .2 }); p.lathe([[r * .90, r * .22], [r * .66, r * .44], [r * .34, r * .57], [0, r * .62]], 12, top, { crease: .2 }); p.lathe([[r * .98, -r * .15], [r * .20, .0]], 12, M(0, { glow: g, c: c.map(v => .10 + v * 1.5) }));
        for (let j = 0; j < 6; j++) { const b = j * 2.4 + a, e = (.22 + .11 * j) * r, y = r * (.60 - .42 * (e / r) ** 2); p.with([Math.cos(b) * e, y, Math.sin(b) * e, 0, Math.sin(b) * e / r * .7, -Math.cos(b) * e / r * .7], t => t.lathe([[r * (.15 - j * .012), 0], [r * .09, r * .045], [0, r * .055]], 7, M(L.bone, { c: [1.5, 1.45, 1.25], over: 0, uv: 3 }))); }
      });
    });
  }
}
export function iceShard(k, rng, s, c) { const n = rng.int(3, 6), m = M(L.over, { c: [1.1, 1.15, 1.2], over: 0, uv: .6 }); for (let i = 0; i < n; i++) { const a = rng.range(0, TAU), d = i ? rng.range(.12, .3) * s : 0, h = rng.range(.5, 1.25) * s * (i ? .65 : 1), r = h * rng.range(.13, .2); k.with([Math.cos(a) * d, -.03, Math.sin(a) * d, rng.range(0, 6), i ? rng.range(.1, .42) * Math.sin(a) : 0, i ? -rng.range(.1, .42) * Math.cos(a) : 0], q => q.lathe([[r * .8, 0], [r, h * .25], [r * .72, h * .72], [0, h]], 6, m, { crease: 2 })); } void c; }
export function roots(k, rng, len = 2.2) { const m = M(L.over, { c: [.8, .72, .62], over: 0, uv: .7 }); for (let i = 0; i < 4; i++) { let x = rng.range(-.5, .5), z = 0, y = rng.range(1.2, 2.6), a = rng.range(-.6, .6), r = rng.range(.05, .10); for (let j = 0; j < 11; j++) { const st = len / 8; const nx = x + Math.sin(a) * st * .6, ny = Math.max(.03, y - st * rng.range(.5, 1)), nz = ny <= .04 ? z + st * .8 : z + rng.range(-.01, .04); limb(k, [x, y, z], [nx, ny, nz], r, r * .88, 6, m); x = nx; y = ny; z = nz; r *= .88; a += rng.range(-.7, .7); } } }
/** Сужающийся отросток между точками. */
export function limb(k, a, b, r0, r1, seg, m) { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || .01; const ry = Math.atan2(dx, dz), rx = Math.acos(Math.max(-1, Math.min(1, dy / l))); k.with([a[0], a[1], a[2], ry, rx], q => q.lathe([[r0, -r0 * .3], [r1, l + r1 * .3]], seg, m)); }
export function chain(k, h, n) { for (let i = 0; i < n; i++) k.with([0, h - i * .11, 0, i % 2 ? Math.PI / 2 : 0], q => { for (const [x, y, w, t] of [[-.035, 0, .018, .10], [.035, 0, .018, .10], [0, .055, .085, .018], [0, -.055, .085, .018]]) q.with([x, y, 0], p => p.box(w, t, .018, iron({ cut: 1 }), { bevel: .005 })); }); }

export function sconce(k) { // факел на стене, лицом к +z
  const m = iron({ cut: 1 }); k.with([0, 1.62, .03], q => q.box(.12, .42, .05, m)); k.with([0, 1.60, .05, 0, .62], q => q.box(.045, .34, .045, m, { base: true })); k.with([0, 1.86, .27], q => { q.lathe([[.0, -.04], [.05, -.03], [.12, .07], [.13, .10], [.10, .09], [0, .05]], 9, m); });
  return [0, 1.95, .27];
}
export function brazier(k) {
  const m = iron(); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; k.with([Math.cos(a) * .24, 0, Math.sin(a) * .24, -a + Math.PI / 2, -.22], q => q.box(.05, .80, .05, m, { base: true, bevel: .012 })); } k.with([0, .40, 0], q => q.lathe([[.13, 0], [.15, .01], [.15, .035], [.13, .045]], 12, m, { crease: .2 })); k.with([0, .72, 0], q => q.lathe([[0, 0], [.14, .02], [.29, .15], [.33, .22], [.35, .25], [.32, .26], [.27, .19], [0, .15]], 14, m, { crease: .4 }));
  k.with([0, .90, 0], q => { for (let i = 0; i < 7; i++) { const a = i * 2.4, d = .06 * Math.sqrt(i) * 1.25; q.with([Math.cos(a) * d, .01, Math.sin(a) * d], p => p.rock(.065, M(0, { glow: { flick: .35 }, c: i % 2 ? [2.1, .55, .10] : [1.1, .22, .04] }), { seed: i * 7, det: 0 })); } }); return [0, 1.0, 0];
}
export function candles(k, rng, n = 5, R = .3) { const F = []; for (let i = 0; i < n; i++) { const a = rng.range(0, TAU), d = R * Math.sqrt(rng.next()), h = rng.range(.06, .26), r = rng.range(.022, .040), x = Math.cos(a) * d, z = Math.sin(a) * d; k.with([x, 0, z], q => q.lathe([[r * 1.7, 0], [r * 1.35, .012], [r, .03], [r, h], [r * .7, h + .006], [0, h - .01]], 8, M(L.bone, { c: [1.05, .95, .72], over: 0, uv: 3 }))); F.push([x, h, z]); } return F; }
const BOWL = [[0, 0], [.07, 0], [.06, .05], [.15, .13], [.165, .17], [.13, .16], [0, .10]];
/** Чаша с огнём на низкой стене: заменяет факел, когда верх стены не виден. */
export function wallBowl(k, y) { k.with([0, y - .05, .02], q => q.box(.62, .11, .26, stone(), { base: true, bevel: .03 })); k.with([0, y + .06, .02], q => q.lathe(BOWL, 12, iron())); }
export function banner(k, rng, w = .9, h = 1.7) { const m = M(L.cloth, { cut: 1, over: 0, uv: .55 }), n = 8, P = [], N = [], I = [], UV = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= 6; i++) { const u = i / 6 - .5, v = j / n, tip = v > .85 ? (1 - Math.abs(u) * 2) * .18 * (v - .85) / .15 : 0; P.push(u * w, 2.42 - v * h - tip, .07 + Math.sin(u * 9 + v * 2) * .022 * (.3 + v)); const nx = -Math.cos(u * 9 + v * 2) * .2; N.push(nx, 0, 1); UV.push([u * w, v * h]); if (i < 6 && j < n) { const a = j * 7 + i; I.push(a, a + 7, a + 1, a + 1, a + 7, a + 8); } } k.mesh(P, N, I, m, q => UV[q]); k.with([0, 2.45, .07, 0, 0, Math.PI / 2], q => q.with([0, -w / 2 - .06, 0], p => p.cyl(.022, .022, w + .12, 7, iron({ cut: 1 })))); void rng; }
export function grateDoor(k, w, h) { const m = iron(); const n = Math.round(w / .26); for (let i = 0; i <= n; i++) k.with([-w / 2 + i * w / n, 0, 0], q => { q.box(.055, h, .055, m, { base: true, bevel: .015 }); q.with([0, h, 0], p => p.lathe([[.045, 0], [0, .14]], 6, m)); }); for (const y of [.25, h * .55, h - .2]) k.with([0, y, 0], q => q.box(w, .07, .045, m)); }
export function stairsDown(k, w = 3, n = 7) { // спуск вниз вдоль +z, по бокам на тумбах чаши для огня
  const s = stone(); for (let i = 0; i < n; i++) k.with([0, -.22 * (i + 1), .2 + i * .38], q => q.box(w, .24, .46, stone({ c: [1 - i * .10, 1 - i * .10, 1 - i * .10].map(v => Math.max(.25, v)) }), { base: true, bevel: .025 })); for (const e of [-1, 1]) { k.with([e * (w / 2 + .18), 0, n * .19 + .1], q => q.box(.36, .52, n * .38 + .5, s, { base: true, bevel: .05 })); k.with([e * (w / 2 + .18), 0, -.12], q => { q.box(.52, .95, .52, s, { base: true, bevel: .05 }); q.with([0, .95, 0], p => p.lathe(BOWL.map(v => [v[0] * 1.5, v[1] * 1.5]), 12, iron())); }); }
}
/** Середина камня над проёмом на расстоянии u от его оси: и для самой арки, и для того, что на ней растёт. */
export function archLine(w, h, kind) {
  const y0 = h * .56 + .14, R = w / 2 + .14, rise = Math.min(h - y0 + .12, R * (kind === 'pointed' ? 1.05 : .82)), c = u => Math.min(1, Math.abs(u) / R); return kind === 'beam' ? () => y0 + .18 : kind === 'pointed' ? u => y0 + .08 + rise * (1 - c(u) ** 1.55) : u => y0 + .08 + rise * Math.sqrt(1 - c(u) ** 2);
}
export function archway(k, w, h, kind, mt) { // проём шириной w в плоскости z=0
  const s = mt || stone({ cut: 1 }), t = .62; for (const e of [-1, 1]) k.with([e * (w / 2 + .16), 0, 0], q => { q.box(.44, .30, t + .14, s, { base: true, bevel: .04 }); q.with([0, .30, 0], p => p.box(.34, h * .56 - .30, t, s, { base: true, bevel: .04 })); q.with([0, h * .56, 0], p => p.box(.46, .14, t + .12, s, { base: true, bevel: .04 })); });
  const y0 = h * .56 + .14, R = w / 2 + .14, rise = kind === 'beam' ? 0 : Math.min(h - y0 + .12, R * (kind === 'pointed' ? 1.05 : .82));
  if (kind === 'beam') { k.with([0, y0, 0], q => q.box(w + .9, .36, t - .04, s, { base: true, bevel: .05 })); return; }
  const n = 9; for (let i = 0; i < n; i++) { const f = a => { const c = Math.cos(a), sn = Math.sin(a); return kind === 'pointed' ? [Math.sign(c) * R * (1 - (1 - Math.abs(c)) ** 1) * 1, rise * (1 - Math.abs(c) ** 1.55)] : [c * R, sn * rise]; }; const a0 = Math.PI * i / n, a1 = Math.PI * (i + 1) / n, p = f(a0), q = f(a1), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, l = Math.hypot(q[0] - p[0], q[1] - p[1]); k.with([mx, y0 + my + .08, 0, 0, 0, Math.atan2(q[1] - p[1], q[0] - p[0])], g => g.box(l + .05, i === 4 ? .42 : .32, t - (i === 4 ? -.06 : .02), s, { bevel: .035 })); }
}
