// Мечи: шестнадцать родов клинка и четыре именных. Клинок собирается из чисел предмета, поэтому каждый найденный меч выглядит по-своему.
import { TAU, RNG, lerp, clamp } from '../core/util.js';
import { Forma } from './forma.js';

const BRASS = [.66, .45, .17], GOLD = [1, .70, .24], SILVER = [.74, .77, .86];
export const IRON = [.30, .29, .31], DARK = [.09, .08, .09];
export const GLOWS = { fire: [1, .38, .08], ice: [.25, .65, 1], storm: [.55, .60, 1.25], holy: [1, .82, .42], blood: [1, .07, .05], shadow: [.62, .22, 1], poison: [.35, 1, .25] };

/** Гладкая кривая по опорным точкам [[t, v], …]. */
const curve = (K, t) => {
  const n = K.length; if (t <= K[0][0]) return K[0][1]; if (t >= K[n - 1][0]) return K[n - 1][1]; let i = 1; while (K[i][0] < t) i++;
  const [t0, a] = K[i - 1], [t1, c] = K[i], h = t1 - t0, s = (t - t0) / h, m = q => { const p = K[Math.max(0, q - 1)], r = K[Math.min(n - 1, q + 1)]; return (r[1] - p[1]) / (r[0] - p[0]) * h; }, m0 = m(i - 1), m1 = m(i), s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * c + (s3 - s2) * m1;
};
const kf = (K, t) => Math.max(0, curve(K, t));

/** Силуэты в том же порядке, что названия в BASES: l и r — ширина спинки и лезвия вдоль клинка в долях w, bend и c — изгиб, sway — волна, guard — гарды от простой вещи к редкой. */
const FORMS = [
  { len: .98, w: .070, l: [[0, 1], [.5, .90], [.84, .78], [.94, .50], [1, 0]], guard: ['bar', 'down', 'bar'] }, // меч
  { len: .96, w: .064, l: [[0, .96], [.20, .78], [.60, 1.24], [.80, 1.05], [.93, .52], [1, 0]], guard: ['wing', 'wing', 'horn'] }, // клинок: лист
  { len: .92, w: .066, l: [[0, .82], [.60, .80], [.76, .84], [.90, .40], [1, 0]], r: [[0, .84], [.30, .92], [.62, 1.22], [.82, 1.52], [.94, 1.06], [1, .02]], guard: ['ess', 'bar', 'down'] }, // палаш: к острию шире
  { len: 1.02, w: .060, bend: .17, l: [[0, .84], [.5, .74], [.80, .78], [.93, .44], [1, 0]], r: [[0, .86], [.45, .84], [.74, 1.16], [.90, .80], [1, 0]], guard: ['bow', 'bow', 'ess'] }, // сабля
  { len: 1.08, w: .066, sway: .015, l: [[0, 1.08], [.10, .92], [.80, .84], [.93, .50], [1, 0]], guard: ['horn', 'wing', 'horn'], hooks: 1 }, // фламберг
  { len: 1.04, w: .054, l: [[0, 1.10], [.08, .96], [.78, .74], [.93, .44], [1, 0]], guard: ['shell', 'shell', 'shell'] }, // шпага
  { len: .90, w: .078, l: [[0, .66], [.52, .62], [.66, 1.04], [.70, 1.0], [.84, .30], [1, 0]], r: [[0, .68], [.25, .74], [.55, 1.04], [.78, 1.42], [.92, .96], [1, .02]], guard: ['ess', 'down', 'claw'], pommel: ['ball', 'disc', 'ears'] }, // фальшион: рог на спинке
  { len: 1.0, w: .064, c: [[0, 0], [.30, -.026], [.64, .026], [.84, .004], [1, -.050]], l: [[0, .76], [.5, .68], [.85, .54], [1, 0]], r: [[0, .80], [.30, .70], [.66, 1.42], [.86, 1.02], [1, .02]], guard: ['plate', 'plate', 'tsuba'], pommel: ['ears'] }, // ятаган: двойной изгиб
  { len: .74, w: .092, l: [[0, .84], [.10, .86], [.40, .66], [.64, .92], [.74, .86], [1, 0]], guard: ['ball', 'ball', 'moon'], pommel: ['ball', 'ring'] }, // гладий: короткий и широкий
  { len: 1.15, w: .072, l: [[0, 1.0], [.5, .92], [.86, .78], [.95, .46], [1, 0]], guard: ['clover', 'clover', 'clover'], pommel: ['disc', 'gem'] }, // клеймор: косая гарда с клевером
  { len: .96, w: .062, c: [[0, 0], [.32, -.004], [.40, .030], [.52, .118], [.68, .172], [.84, .134], [1, -.040]], l: [[0, .62], [.34, .60], [.60, .60], [.85, .50], [1, 0]], r: [[0, .62], [.34, .60], [.50, .98], [.70, 1.40], [.88, .92], [1, .02]], guard: ['plate', 'down', 'claw'], pommel: ['spike', 'ears'] }, // хопеш: серп
  { len: .82, w: .086, l: [[0, .54], [.07, .56], [.13, .74], [.80, .70], [.90, .62], [.955, .30], [1, 0]], r: [[0, .54], [.06, .58], [.12, .98], [.50, 1.12], [.84, 1.52], [.965, 1.74], [.985, 1.60], [1, .06]], guard: ['plate', 'bar', 'thorn'], pommel: ['ring', 'ball'], flat: 1 }, // тесак: прямой обрез
  { len: .98, w: .074, l: [[0, .70], [.18, 1.02], [.55, .92], [.82, .66], [1, 0]], guard: ['claw', 'claw', 'claw'], pommel: ['gem', 'claw'], shard: 1 }, // осколок: кристалл
  { len: 1.0, w: .082, l: [[0, 1], [.86, .92], [.95, .72], [1, .5]], guard: ['horn', 'wing', 'moon'], pommel: ['spike', 'disc'], twin: 1 }, // двуклинок
  { len: .98, w: .068, bend: .07, l: [[0, .92], [.5, .84], [.82, .74], [.94, .42], [1, 0]], r: [[0, .92], [.5, .90], [.80, .94], [.93, .56], [1, 0]], guard: ['thorn', 'thorn', 'claw'], pommel: ['spike', 'claw'], teeth: 7 }, // клык: зубья на спинке
  { len: .96, w: .084, l: [[0, 1], [.6, .92], [.85, .84], [.955, .56], [1, 0]], guard: ['block', 'block', 'block'], pommel: ['lobes'], wide: .46 }, // кладенец: широкий дол
];
const BODY = [[.40, .43, .50], [.34, .40, .52], [.46, .41, .40], [.32, .42, .46]], RICH = [[.26, .32, .50], [.36, .27, .46], [.22, .38, .42], [.44, .30, .28], [.30, .30, .36]];
/** Сталь новых клинков: воронёная, бронзовая, костяная, медная, багровая. */
const RARE = [[.13, .14, .19], [.52, .35, .17], [.62, .57, .48], [.20, .42, .36], [.42, .14, .15]], QUARTZ = [[.42, .56, .72], [.56, .40, .76], [.34, .62, .50], [.74, .46, .36], [.70, .38, .54]];
/** Легендарные мечи узнаются с первого взгляда: у каждого свой силуэт и своя гарда. */
const FAMED = {
  ice: { form: 12, steel: [.34, .66, .98], trim: SILVER, guard: 'horn', pommel: 'claw', wrap: [.07, .11, .22] },
  holy: { form: 1, steel: [.66, .27, .13], trim: GOLD, guard: 'sun', pommel: 'gem', wrap: [.30, .05, .06], fuller: true },
  storm: { form: 13, steel: [.17, .20, .42], trim: SILVER, guard: 'feather', pommel: 'gem', wrap: [.10, .08, .09], bolt: true },
  blood: { form: 10, steel: [.17, .05, .07], trim: BRASS, guard: 'claw', pommel: 'spike', wrap: [.22, .04, .05], fuller: true, teeth: 6 },
};

/** Числа меча по зерну, степени (0 обычный … 4 легендарный) и роду клинка. */
export function swordSpec(seed, grade = 0, elem = null, base = null) {
  const famed = grade >= 4 && FAMED[elem], r = new RNG(seed * 7919 + 13), g = grade / 4, form = famed ? famed.form : (base ?? r.int(0, 5)) % FORMS.length, S = FORMS[form];
  const sp = {
    grade, elem, form, len: S.len * r.range(.97, 1.03) + g * .08, w: S.w * r.range(.97, 1.05) * (1 + .12 * g), bend: (S.bend || 0) * r.range(.85, 1.15), sway: S.sway || 0, th: .0165 + .003 * g, hooks: S.hooks && r.chance(.7), nick: 0, fuller: r.chance(.75),
    guard: grade >= 4 ? r.pick(['sun', 'horn', 'sun']) : S.guard[Math.min(2, grade)], gw: r.range(.165, .185) + g * .035, grip: r.range(.18, .20) + g * .02, pommel: r.pick(grade < 1 ? ['ball', 'disc'] : ['ball', 'disc', 'gem', 'spike']),
    steel: r.pick(grade < 2 ? BODY : RICH), trim: grade < 1 ? IRON : grade < 2 ? BRASS : r.pick([GOLD, GOLD, SILVER]), wrap: r.pick([[.22, .10, .05], [.10, .08, .09], [.30, .05, .06], [.07, .11, .22], [.08, .18, .14]]), glow: elem ? GLOWS[elem] : grade >= 3 ? GLOWS.holy : null, runes: r.int(0, 999), teeth: S.teeth || 0,
  };
  if (form > 5) { // у новых клинков своя сталь, навершия и золотая насечка
    const q = new RNG(seed * 104729 + 71); sp.pommel = q.pick(S.pommel); if (S.shard) sp.steel = q.pick(QUARTZ); else if (q.chance(grade < 1 ? .25 : .5)) sp.steel = q.pick(RARE); if (S.wide) sp.fuller = true; if (S.flat) sp.fuller = false;
    sp.inlay = grade >= 1 && !S.shard && !S.twin && q.chance(grade < 2 ? .4 : .75);
  }
  return famed ? Object.assign(sp, famed, { form }) : sp;
}
const RUNES = [[[-1, -1, -1, 1], [-1, 1, 1, .2], [1, .2, -1, -.2]], [[-1, 1, 0, 0], [0, 0, 1, 1], [0, 0, 0, -1]], [[-1, -1, 0, 1], [0, 1, 1, -1]], [[0, -1, 0, 1], [-1, .3, 0, 1], [1, .3, 0, 1]], [[-1, -1, 1, 1], [-1, 1, 1, -1]], [[-1, -1, -1, 1], [1, -1, 1, 1], [-1, .5, 1, -.5]]];
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), Y0 = .062;

/** Клинок: лезвие, широкий скос, плоскость и дол; каждый поясок своего тона, чтобы меч читался издалека. */
function blade(f, sp, M, { l: lK, r: rK, cen, L = sp.len, wide = .27, teeth = 0 }) {
  const N = 30, R = [], T = [], nr = new RNG(sp.runes + 5);
  for (let i = 0; i <= N; i++) { const t = 1 - Math.pow(1 - i / N, 1.2); if (!teeth || t < .16 || t > .72) T.push([t, 1, i]); }
  for (let j = 0; j < teeth; j++) { const a = .16 + .56 * j / teeth, d = .56 / teeth; T.push([a + .001, .94, 0], [a + d * .84, 1.62, 0], [a + d * .97, .94, 0]); }
  T.sort((a, b) => a[0] - b[0]);
  for (const [t, ex, i] of T) {
    const y = Y0 + t * L, d = (cen(Math.min(1, t + .01)) - cen(Math.max(0, t - .01))) / (L * (Math.min(1, t + .01) - Math.max(0, t - .01))), q = Math.hypot(1, d), cx = cen(t), nick = sp.nick && i % 3 === 1 && t < .9 ? 1 - sp.nick * nr.next() : 1;
    const l0 = sp.w * kf(lK, t) + .0006, l = l0 * ex, r = sp.w * kf(rK, t) * nick + .0006, th = sp.th * lerp(1, .52, t) * clamp((l0 + r) / (sp.w * .7), .12, 1), fk = sp.fuller ? clamp((.80 - t) / .22) : 1, fw = wide * fk + .015, mid = sp.fuller ? th * lerp(1.05, .42, fk) : th * 1.18, P = (u, z) => [cx + u / q, y - u * d / q, z];
    R.push([P(-l, 0), P(-l0 * .64, th * .74), P(-l0 * fw, th), P(0, mid), P(r * fw, th), P(r * .64, th * .74), P(r, 0), P(r * .64, -th * .74), P(r * fw, -th), P(0, -mid), P(-l0 * fw, -th), P(-l0 * .64, -th * .74)]);
  }
  const end = R.length * .77; f.loft(R.map(q => [...q].reverse()), (i, j) => { const k = 10 - j < 0 ? 11 : 10 - j; return k === 0 || k === 5 || k === 6 || k === 11 ? M.edge : k === 1 || k === 4 || k === 7 || k === 10 ? M.st : sp.fuller && i < end ? M.deep : M.st; });
}
/** Гранёный шип от точки к точке. */
function spike(f, x0, y0, x1, y1, r, m) {
  const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l, R = (t, k) => { const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, q = r * k; return [[x + uy * q, y - ux * q, 0], [x, y, q * .8], [x - uy * q, y + ux * q, 0], [x, y, -q * .8]]; };
  f.loft([R(0, .55), R(.30, 1), R(1, .02)], m);
}
/** Кристалл: крупные неровные грани, каждая своего тона, и мелкие осколки у основания. */
function shard(f, sp, M, S, L) {
  const r = new RNG(sp.runes + 9), n = 8, R = [], base = sp.steel, lit = sp.glow, tone = Array.from({ length: 64 }, (_, i) => (i % 4 === 0 || i % 4 === 3 ? 1.0 : .52) * r.range(.74, 1.20)), g = lit ? .30 : .10, col = k => ({ c: mix(base, lit || base, sp.elem ? .55 : .30).map(v => Math.pow(v, 1.25) * k), rough: .22, metal: .35, glow: g * k, detail: .1 });
  for (let i = 0; i <= n; i++) {
    const t = i / n, e = i && i < n ? 1 : 0, y = Y0 + t * L, w = sp.w * kf(S.l, t) + .0006, a = w * (1 + e * r.range(-.16, .20)), b = w * (1 + e * r.range(-.16, .20)), x = e * w * r.range(-.34, .34), j = () => e * r.range(-.026, .026), z = sp.th * lerp(1.55, .8, t) * (i < n ? 1 : .1);
    R.push([[-a, y + j(), 0], [x, y + j(), -z], [b, y + j(), 0], [x + e * w * .12, y + j(), z]]);
  }
  f.loft(R, (i, j) => col(tone[(i * 4 + j) % 64]));
  for (const [s, y, l, k] of [[-1, .02, .19, .9], [1, .00, .23, 1.05], [1, .11, .14, .7]]) spike(f, s * sp.w * .30, Y0 + y, s * (sp.w * .80 + l * .34), Y0 + y + l, .032 * k, (i, j) => col(tone[(i * 7 + j * 3 + Math.round(y * 90)) % 64]));
}
/** Гарды. arm — ветвь от середины вбок, knob — шарик на конце. */
const GUARD = {
  bar: (G, a) => a.arm([[0, 0, .019, .021], [G * .35, 0, .0145], [G * .80, 0, .0135], [G * .93, 0, .021], [G, 0, .019], [G * 1.04, 0, .0008]]),
  down: (G, a) => { a.arm([[0, .004, .020, .021], [G * .35, .002, .015], [G * .70, -.014, .0135], [G * .95, -.042, .012], [G * .99, -.052, .0008]]); a.knob(G * .95, -.044, .019); },
  wing: (G, a) => { a.arm([[0, 0, .020, .021], [G * .35, .004, .0155], [G * .72, .024, .0135], [G * .96, .062, .010], [G * .98, .070, .0008]]); a.knob(G * .96, .064, .017); },
  horn: (G, a) => a.arm([[0, 0, .022, .022], [G * .35, .002, .018], [G * .70, .016, .016], [G * .98, .056, .012], [G * 1.06, .102, .007], [G * 1.04, .134, .0006]]),
  ess: (G, a, s) => { a.arm([[0, 0, .020, .021], [G * .35, s * .004, .0150], [G * .72, s * .022, .0130], [G * .92, s * .050, .0125], [G * .94, s * .060, .0008]]); a.knob(G * .92, s * .052, .017); },
  bow: (G, a, s) => { if (s < 0) { a.arm([[0, 0, .020, .021], [G * .35, .002, .015], [G * .62, .012, .012], [G * .74, .022, .0008]]); a.knob(G * .70, .018, .015); } else a.arm([[0, 0, .020, .021], [.055, -.002, .0150], [.092, -.022, .0115], [.108, -.070, .0095, .013], [.098, -.120, .0090, .013], [.064, -.165, .0095, .012], [.020, -.188, .010, .011]]); },
  // клевер на концах косых ветвей
  clover: (G, a) => { a.arm([[0, -.010, .021, .022], [G * .45, .018, .0165], [G * .88, .050, .0145], [G * .92, .053, .0008]]); for (const [x, y] of [[.022, .010], [-.004, .024], [.006, -.016]]) a.knob(G * .90 + x, .052 + y, .0165); },
  // плоский полумесяц рогами вверх
  moon: (G, a) => a.arm([[0, -.022, .030, .018], [G * .42, -.012, .029, .017], [G * .78, .024, .023, .014], [G * .94, .078, .014, .010], [G * .86, .130, .0006]]),
  // когти охватывают основание клинка
  claw: (G, a) => { a.arm([[.0, -.004, .022, .022], [.056, .002, .020], [.106, .030, .0165], [.116, .080, .0115], [.080, .128, .0006]]); a.arm([[.052, -.006, .015], [.094, -.026, .012], [.124, -.062, .0006]]); },
  // крыло из четырёх перьев
  feather: (G, a, s, i) => { for (let k = 0; k < 4; k++) { const w = .10 + k * .31, q = G * (1.34 - k * .20), c = Math.cos(w), h = Math.sin(w); a.arm([[.018, .002 + k * .007, .016, .010], [q * .45 * c, q * .40 * h + k * .010, .0225 - k * .0015, .008], [q * .82 * c, q * .86 * h + k * .010, .0185 - k * .0015, .006], [q * c, q * 1.12 * h + k * .010, .0006]], k % 2 ? a.dark : undefined); } },
  // брус с шипами
  thorn: (G, a) => { a.arm([[0, 0, .021, .022], [G * .45, 0, .017], [G * .86, .008, .0145], [G * 1.12, .026, .0006]]); a.arm([[G * .42, .004, .012], [G * .50, .058, .0006]]); a.arm([[G * .74, .0, .011], [G * .82, -.046, .0006]]); },
  // короткий толстый брус
  block: (G, a) => a.arm([[0, 0, .027, .029], [G * .40, 0, .026, .027], [G * .60, .001, .023, .024], [G * .68, .002, .015, .016], [G * .70, .002, .0008]]),
};
const NAVEL = { sun: 0, plate: 0, tsuba: 0, ball: 0, feather: 1 }; // без кружка посередине

export function swordGeo(sp) {
  const f = new Forma(), S = FORMS[sp.form], lit = sp.glow, light = mix(sp.steel, [.98, 1, 1.08], .72);
  const st = { c: sp.steel, rough: .30, metal: 1, detail: .5 }, edge = { c: lit ? mix(light, lit, .30) : light, rough: .15, metal: .85, glow: lit ? .16 : .07, detail: .2 }, tr = { c: sp.trim, rough: .28, metal: 1, detail: .4 }, trD = { ...tr, c: sp.trim.map(v => v * .55), rough: .45 }, wr = { c: sp.wrap, rough: .85, metal: 0, detail: .9 };
  const deep = { c: sp.steel.map(v => v * .42), rough: .42, metal: 1, detail: .6 }, gl = lit && { c: lit.map(v => v * (sp.grade >= 4 ? 1.35 : 1.05)), rough: .4, metal: 0, glow: sp.elem ? 1.25 : .95, detail: 0 }, gemM = { c: (lit || [.85, .12, .10]).map(v => v * .95), rough: .08, metal: 0, glow: lit ? 1.0 : .30, detail: 0 };
  const L = sp.len, M = { st, edge, deep }, lK = S.l, rK = S.r || S.l, cen = t => -sp.bend * t * t + (S.c ? curve(S.c, t) : 0) + Math.sin(t * TAU * 3.25) * sp.sway * Math.min(1, t * 5) * Math.min(1, (1 - t) * 4);
  if (S.shard) shard(f, sp, M, S, L);
  else if (S.twin) { // два клинка с просветом, скреплены перемычками
    const d = sp.w * .60, c = t => d * (1 - .10 * t) * clamp(.72 + t * 3, 0, 1), T = { ...sp, w: sp.w * .47 };
    blade(f, T, M, { l: [[0, .80], [.80, .70], [.93, .46], [1, 0]], r: [[0, .90], [.84, 1.0], [.95, .82], [1, .10]], cen: c, wide: .2 }); blade(f, T, M, { l: [[0, .90], [.84, 1.0], [.95, .82], [1, .10]], r: [[0, .80], [.80, .70], [.93, .46], [1, 0]], cen: t => -c(t), wide: .2 });
    for (const t of [.20, .46]) f.box([0, Y0 + t * L, 0], [d * .82, .011, sp.th * .95], tr);
    if (sp.bolt) { const r = new RNG(sp.runes + 3); let x = 0, y = Y0 + .24 * L; for (let i = 1; i <= 9; i++) { const X = (i % 2 ? 1 : -1) * d * r.range(.25, .55), Y = Y0 + (.24 + i * .072) * L; f.dash(x, y, X, Y, .0055 * (1 - i * .05), .004, gl); x = X; y = Y; } }
  } else blade(f, sp, M, { l: lK, r: rK, cen, wide: S.wide, teeth: sp.teeth });
  // руны горят в доле
  if (gl && !S.shard) { const n = 5 + (sp.grade >= 4 ? 2 : 0), rr = new RNG(sp.runes + 1), tw = S.twin ? sp.w * .57 : 0; for (let i = 0; i < n; i++) { const t = .13 + i / n * .58, y = Y0 + t * L, x = cen(t), h = .021, w = (S.twin ? .47 : 1) * sp.w * .20, z = sp.th * (sp.fuller ? 1.02 : 1.26); if (sp.bolt) break; for (const [a, b, c, d] of rr.pick(RUNES)) for (const o of tw ? [i % 2 ? tw : -tw] : [0]) f.dash(o + x + a * w, y + b * h, o + x + c * w, y + d * h, .0040, z, gl); } if (sp.elem && !S.twin && !S.flat) f.dash(cen(.76), Y0 + .74 * L, cen(.92), Y0 + .92 * L, .0046, sp.th * .95, gl); }
  // золотая насечка у гарды: две сходящиеся линии вдоль изгиба и ёлочка внутри
  if (sp.inlay && !gl) {
    const z = sp.th * (sp.fuller ? 1.04 : 1.24), at = (t, u) => [cen(t) + u * sp.w, Y0 + t * L], ln = (a, b, w) => f.dash(...a, ...b, w, z, tr);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const t = .13 + i * .0617, u = v => s * .34 * (1 - (v - .13) / .37); ln(at(t, u(t)), at(t + .0627, u(t + .0627)), .0042); }
    for (let i = 0; i < 4; i++) { const t = .15 + i * .065, u = .20 * (1 - i * .2); for (const s of [-1, 1]) ln(at(t, s * u), at(t + .040, 0), .0036); }
    if (sp.grade > 1) for (let i = 0; i < 3; i++) ln(at(.53 + i * .063, 0), at(.594 + i * .063, 0), .0038);
  }
  if (S.flat) for (const [t, q] of [[.30, .013], [.46, .015], [.62, .017]]) f.coin(cen(t) - sp.w * .47, Y0 + t * L, q, sp.th * 1.12, { ...deep, c: deep.c.map(v => v * .35), rough: .9 }, 12, .96);
  // обойма у гарды: клинок выходит из неё клином
  { const a = sp.w * kf(lK, 0) * 1.08, b = sp.w * kf(rK, 0) * 1.08, z = sp.th * 1.55, ring = (y, k, dy) => [[-a * k, y, 0], [-a * .55 * k, y + dy * .55, z], [0, y + dy, z * 1.05], [b * .55 * k, y + dy * .55, z], [b * k, y, 0], [b * .55 * k, y + dy * .55, -z], [0, y + dy, -z * 1.05], [-a * .55 * k, y + dy * .55, -z]].reverse(); f.loft([ring(.040, 1, 0), ring(.082, 1, .040), ring(.090, .97, .046)], (i) => (i ? trD : tr)); }
  if (sp.hooks) for (const s of [-1, 1]) f.tube([[s * sp.w * .7, Y0 + .10 * L, .011, .009], [s * sp.w * 1.25, Y0 + .118 * L, .010, .008], [s * sp.w * 1.75, Y0 + .155 * L, .0008]], st, 6);
  // гарда
  const G = sp.gw, y = .042, arm = (s, P, m = tr) => f.tube(P.map(([x, h, r, z]) => [s * x, y + h, r, z ?? r * 1.15]), m, 9), knob = (x, h, r) => f.lathe([[0, -r], [r * .75, -r * .66], [r, 0], [r * .75, r * .66], [0, r]], 9, tr, [x, y + h, 0]);
  if (sp.guard === 'shell') { f.lathe([[.020, -.020], [.060, -.014], [.084, .004], [.090, .022], [.080, .016], [.050, -.002], [.018, -.004]], 16, tr, [0, y, 0], [1, .74]); for (const s of [-1, 1]) { arm(s, [[.05, .0, .012], [G * .78, .004, .010], [G * .92, .010, .015], [G, .014, .0008]]); } }
  else if (sp.guard === 'sun') { f.coin(0, y + .006, .066, .017, tr, 18); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; if (Math.abs(Math.sin(a) + 1) < .1) continue; const big = i % 6 === 0 ? 2.35 : i % 2 ? 1.30 : 1.62, c = Math.cos(a), s = Math.sin(a), R0 = .058; f.tube([[c * R0, y + .006 + s * R0, .013, .010], [c * R0 * (1 + big) / 2, y + .006 + s * R0 * (1 + big) / 2, .010, .008], [c * R0 * big, y + .006 + s * R0 * big, .0006]], i % 2 ? trD : tr, 6); } }
  else if (sp.guard === 'plate') f.lathe([[.016, -.014], [.052, -.011], [.060, .000], [.050, .013], [.018, .018]], 14, tr, [0, y, 0], [1.2, .72]);
  else if (sp.guard === 'tsuba') { f.lathe([[.016, -.012], [.084, -.011], [.094, .000], [.084, .011], [.016, .012]], 22, tr, [0, y, 0], [1.12, .80]); f.lathe([[.016, .013], [.060, .012], [.060, .017], [.016, .019]], 18, trD, [0, y, 0], [1.12, .80]); }
  else if (sp.guard === 'ball') { f.lathe([[.016, -.036], [.052, -.030], [.074, -.008], [.074, .004], [.020, .006]], 16, wr, [0, y, 0], [1.16, .78]); f.lathe([[.018, .004], [.082, .004], [.084, .012], [.078, .020], [.018, .020]], 18, tr, [0, y, 0], [1.16, .78]); }
  else for (const s of [-1, 1]) GUARD[sp.guard](G, { arm: (P, m) => arm(s, P, m), knob: (x, h, r) => knob(s * x, h, r), dark: trD }, s);
  if (NAVEL[sp.guard] !== 0) f.coin(0, y, sp.grade ? .034 : .028, .027, sp.grade ? tr : trD, 12); if (sp.grade >= 1 && (NAVEL[sp.guard] !== 0 || sp.guard === 'sun')) f.gem(0, sp.guard === 'sun' ? y + .006 : y, sp.guard === 'sun' ? .017 : .026, sp.grade >= 3 ? .024 : .018, gemM);
  // рукоять с витками оплётки, кольца и навершие
  const pr = [], n = 14; for (let i = 0; i <= n; i++) pr.push([.0150 + .0024 * (i % 2) + .0022 * Math.sin(i / n * Math.PI), -sp.grip + .030 + sp.grip * i / n]); f.lathe(pr, 10, wr, [0, 0, 0], [1.15, .95]); const yp = -sp.grip + .022; f.lathe([[.015, 0], [.021, .004], [.021, .012], [.015, .016]], 10, tr, [0, yp + .004, 0]); f.lathe([[.015, 0], [.022, .004], [.022, .010], [.015, .014]], 10, tr, [0, .016, 0]);
  const k = 1.25 + .25 * sp.grade / 4, turn = (P, seg, m, o) => f.lathe(P.map(p => p.map(v => v * k)), seg, m, o);
  if (sp.pommel === 'ball') turn([[0, -.026], [.016, -.021], [.024, -.008], [.022, .004], [.012, .014]], 12, tr, [0, yp - .006, 0]);
  else if (sp.pommel === 'disc') { f.coin(0, yp - .020, .032 * k, .016, tr, 14); f.gem(0, yp - .020, .0155, .014 * k, sp.grade ? gemM : trD); }
  else if (sp.pommel === 'spike') turn([[0, -.062], [.009, -.030], [.022, -.010], [.021, .004], [.011, .014]], 8, tr, [0, yp - .004, 0]);
  else if (sp.pommel === 'lobes') { for (const [x, h, r] of [[-.027, -.012, .017], [.027, -.012, .017], [0, -.024, .024]]) f.lathe([[0, -r], [r * .72, -r * .70], [r, 0], [r * .72, r * .70], [0, r]].map(p => p.map(v => v * k)), 10, tr, [x * k, yp + h * k, 0]); f.tube([[-.046 * k, yp + .006, .0008], [-.040 * k, yp + .006, .012, .017], [.040 * k, yp + .006, .012, .017], [.046 * k, yp + .006, .0008]], trD, 8); }
  else if (sp.pommel === 'ears') for (const s of [-1, 1]) f.tube([[0, yp + .012, .018, .016], [s * .013 * k, yp - .010, .021, .015], [s * .030 * k, yp - .032, .019, .012], [s * .041 * k, yp - .043, .0008]], tr, 8);
  else if (sp.pommel === 'ring') { const P = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU + Math.PI / 2; P.push([Math.cos(a) * .024 * k, yp - .027 * k + Math.sin(a) * .024 * k, .0100 * k, .0100 * k]); } f.tube(P, tr, 7); }
  else if (sp.pommel === 'claw') { turn([[0, -.040], [.016, -.022], [.019, -.010], [0, .004]], 6, gemM, [0, yp - .008, 0]); for (const s of [-1, 1]) f.tube([[0, yp + .008, .015, .014], [s * .025 * k, yp - .008, .0105], [s * .027 * k, yp - .030, .0075], [s * .012 * k, yp - .050, .0006]], tr, 7); }
  else { turn([[0, -.010], [.020, -.006], [.023, .004], [.012, .014]], 10, tr, [0, yp - .002, 0]); turn([[0, -.030], [.015, -.016], [.017, -.008], [0, .002]], 7, gemM, [0, yp - .010, 0]); }
  const g = f.geometry(); g.userData = { tip: Y0 + L, base: Y0 + .05, cx: S.twin || S.shard ? 0 : cen(1), w: sp.w }; return g;
}
