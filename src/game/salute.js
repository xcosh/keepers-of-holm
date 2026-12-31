// Залп Фенрика. Порошки он мешает на глаз, поэтому двух одинаковых залпов не бывает: цвета, фигуры, порядок и полёт каждый раз другие.
// Четыре ракеты одноцветные, каждая своего цвета, а последняя, с полосатым колпачком, разноцветная. По колпачкам видно, что полетит.
import { Vector3 } from 'three';
import { ROCKETS, capOf } from '../world/feast.js';
import { TAU, rnd, lerp, hyp } from '../core/util.js';
import { _t } from '../lang.js';

/** Сколько секунд до новых ракет и с какого расстояния герой увидит первый залп. */
export const SALUTE = { rest: 14, see: 7.5 };
/** Порошки: tip — краска на колпачке, c и c1 — искра в начале и в конце, heart — вспышка, l — свет на снегу. */
const DYE = {
  red: { tip: [.92, .10, .10], c: [2.3, .42, .20], c1: [1.1, .12, .05], heart: [2.2, 1.45, .50], l: [1.5, .42, .24] },
  gold: { tip: [.98, .64, .16], c: [2.3, 1.45, .42], c1: [1.2, .45, .08], heart: [2.2, 2.0, 1.4], l: [1.5, 1.0, .40] },
  green: { tip: [.12, .62, .30], c: [.45, 2.0, .75], c1: [.06, .75, .22], heart: [1.6, 2.0, 1.2], l: [.40, 1.3, .55] },
  blue: { tip: [.14, .34, .98], c: [.42, 1.15, 2.5], c1: [.08, .30, 1.1], heart: [1.5, 1.7, 2.0], l: [.36, .80, 1.5] },
  violet: { tip: [.58, .22, .88], c: [1.45, .55, 2.4], c1: [.50, .10, 1.0], heart: [2.0, 1.5, 2.1], l: [.95, .45, 1.5] },
  silver: { tip: [.80, .86, 1.0], c: [1.65, 1.85, 2.2], c1: [.50, .62, 1.0], heart: [2.1, 2.1, 2.1], l: [1.0, 1.1, 1.3] },
};
const NAMES = Object.keys(DYE);
/** Фигуры: у одноцветных ракет и у разноцветной. */
const ONE = ['ball', 'ring', 'snap', 'fall', 'snow', 'twist'], ALL = ['mix', 'layers', 'saturn', 'bouquet', 'snow'];
/** Когда взлетает каждая: по одной, парами, веером. */
const RHYTHM = [[0, .62, 1.24, 1.86, 2.75], [0, .16, .95, 1.11, 2.10], [0, .11, .22, .33, 1.60]];
/** Места в небе, доли экрана от середины: одноцветным и последней. */
const SPOTS = [[-.47, .30], [-.21, .53], [.22, .50], [.48, .29]], TOP = [0, .50];

const SKYP = new Vector3(), GOLD = 2.39996, other = (A, last) => rnd.pick(A.filter(v => v !== last));

/** Из одной точки: S.x, S.y, S.z — где рвётся, S.k — размах, S.R, S.U, S.W — вправо, вверх и к камере, чтобы фигуру было видно с любой стороны. */
const fig = {
  /** Искра-чёрточка: летит в сторону d, тормозит о воздух и тает. */
  spark(S, d, v, D, o) { S.fx.p({ x: S.x, y: S.y, z: S.z, vx: d[0] * v, vy: d[1] * v, vz: d[2] * v, life: rnd.range(1.0, 1.45), c: D.c, c1: D.c1, s: .37, s1: .10, tile: 3, mode: 1, drag: 2.4, g: -1.5, add: .35, ...o }); },
  /** Точка рисунка: a вправо и b вверх, в долях размаха. Все летят из середины, поэтому рисунок растёт целиком. */
  dot(S, a, b, D, s = .13) { const v = 4.5 * S.k; S.fx.p({ x: S.x, y: S.y, z: S.z, vx: (S.R[0] * a + S.U[0] * b) * v, vy: (S.R[1] * a + S.U[1] * b) * v, vz: (S.R[2] * a + S.U[2] * b) * v, life: rnd.range(1.25, 1.50), c: D.c, c1: D.c1, s, s1: .045, tile: 0, drag: 2.4, g: -.9, add: .35 }); },
  round(S, n, v, dye, o) { const spin = rnd.range(0, TAU); for (let i = 0; i < n; i++) { const h = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - h * h), a = i * GOLD + spin; fig.spark(S, [Math.cos(a) * r, h, Math.sin(a) * r], v * S.k * rnd.range(.93, 1.05), dye(i, h), o); } },
  /** Кольцо наклонено к зрителю, ребром не бывает. */
  hoop(S, n, v, D, tilt = rnd.range(.70, 1.12)) { const t = rnd.range(-.7, .7), c = Math.cos(t), s = Math.sin(t), ct = Math.cos(tilt), st = Math.sin(tilt); for (let i = 0; i < n; i++) { const a = i / n * TAU, p = Math.cos(a), q = Math.sin(a); fig.spark(S, [0, 1, 2].map(j => (S.R[j] * c + S.U[j] * s) * p + ((S.U[j] * c - S.R[j] * s) * ct + S.W[j] * st) * q), v * S.k * rnd.range(.97, 1.03), D); } },

  ball: S => fig.round(S, 84, 4.4, () => S.dye[0]),
  ring: S => { fig.hoop(S, 60, 4.6, S.dye[0]); S.fx.burst(26, S.x, S.y, S.z, { r: .05, v0: .6, v1: 2.0, life: .8, c: S.dye[0].heart, s: .06, s1: .01, tile: [0, 6], drag: 2.2, g: -1 }); },
  /** Шар, у которого концы искр вспыхивают белым и трещат. */
  snap: S => { const n = 64, dr = 2.4, spin = rnd.range(0, TAU); for (let i = 0; i < n; i++) { const h = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - h * h), a = i * GOLD + spin, d = [Math.cos(a) * r, h, Math.sin(a) * r], v = 4.4 * S.k * rnd.range(.93, 1.05); fig.spark(S, d, v, S.dye[0]); if (i % 3) continue; const t = rnd.range(.65, 1.25), e = (1 - Math.exp(-dr * t)) / dr; S.fx.p({ x: S.x + d[0] * v * e, y: S.y + d[1] * v * e - .75 * t * t, z: S.z + d[2] * v * e, delay: t, life: .20, c: [2.2, 2.3, 1.9], s: .20, s1: .04, tile: 6 }); } },
  /** Ива: искры тянут за собой хвосты и опускаются. */
  fall: S => { const n = 30, spin = rnd.range(0, TAU), D = S.dye[0]; for (let i = 0; i < n; i++) { const h = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - h * h), a = i * GOLD + spin, v = rnd.range(2.9, 3.6) * S.k, vy = h * v * .7 + 1.0; for (let j = 0; j < 9; j++) S.fx.p({ x: S.x, y: S.y, z: S.z, vx: Math.cos(a) * r * v, vy, vz: Math.sin(a) * r * v, delay: j * .07, life: 1.9 - j * .07, c: D.c, c1: D.c1, a: 1 - j * .085, s: .34 - j * .018, s1: .14, tile: 3, mode: 1, drag: 1.6, g: -2.0, add: .35 }); } },
  /** Снежинка: шесть лучей, по одному на кристалл. */
  snow: S => { const t = rnd.range(-.35, .35); for (let j = 0; j < 6; j++) { const D = S.dye[j % S.dye.length], a = t + j * TAU / 6, at = (r, w) => [Math.cos(a) * r - Math.sin(a) * w, Math.sin(a) * r + Math.cos(a) * w]; for (let i = 0; i < 9; i++) fig.dot(S, ...at(.16 + i * .105, 0), D, .150 - i * .004); for (const e of [-1, 1]) for (let i = 1; i < 4; i++) fig.dot(S, ...at(.58 + i * .062, e * i * .085), D, .12); } },
  /** Завиток: три рукава закручены в одну сторону. */
  twist: S => { const t = rnd.range(0, TAU), w = rnd.chance(.5) ? 1 : -1; for (let j = 0; j < 3; j++) for (let i = 0; i < 24; i++) { const r = .12 + i * .040, a = t + j * TAU / 3 + w * r * 3.3; fig.dot(S, Math.cos(a) * r, Math.sin(a) * r, S.dye[0], .15 - i * .002); } },

  /** Разноцветные: пёстрый шар; три шара один в другом; шар в кольце; букет из шести маленьких. */
  mix: S => fig.round(S, 112, 4.7, i => S.dye[i % 4]),
  layers: S => { fig.round(S, 70, 4.9, () => S.dye[0]); fig.round(S, 44, 3.1, () => S.dye[1]); fig.round(S, 24, 1.5, () => S.dye[2]); },
  saturn: S => { fig.round(S, 64, 2.9, () => S.dye[0]); fig.hoop(S, 66, 5.1, S.dye[1], rnd.range(1.05, 1.25)); },
  bouquet: S => { const t = rnd.range(0, TAU), far = 1.55 * S.k; for (let j = 0; j < 6; j++) { const D = S.dye[j], a = t + j * TAU / 6, d = [0, 1, 2].map(i => S.R[i] * Math.cos(a) + S.U[i] * Math.sin(a) * .85), at = .36 + j * .11, Q = { ...S, x: S.x + d[0] * far, y: S.y + d[1] * far - .2, z: S.z + d[2] * far, k: .52 }; for (let i = 0; i < 7; i++) S.fx.p({ x: S.x, y: S.y, z: S.z, vx: d[0] * far * 5, vy: d[1] * far * 5, vz: d[2] * far * 5, delay: i * .03, life: at - i * .03 + .05, c: D.c, c1: D.c1, a: .9 - i * .1, s: .10 - i * .008, s1: .05, tile: 0, drag: 5, g: -.6 }); fig.round(Q, 26, 4.4, () => D, { delay: at, life: rnd.range(.8, 1.1), s: .29, s1: .08 }); S.fx.p({ x: Q.x, y: Q.y, z: Q.z, delay: at, life: .18, c: D.heart, a: .7, s: .15, s1: .9, tile: 0 }); } },
};

export const Salute = {
  /** Какие пять ракет стоят в ящике: они и полетят. */
  mixSalute() {
    const was = this.lastSky || {}, C = rnd.shuffle([...NAMES]), F = rnd.shuffle([...ONE]), P = rnd.shuffle([...SPOTS]), end = other(ALL, was.end), T = other(RHYTHM, was.T), all = rnd.shuffle([...NAMES]); if (C[0] === was.c) C.reverse(); this.lastSky = { end, T, c: C[0] };
    const near = () => rnd.range(-.07, .07), one = i => ({ kind: F[i], dye: [DYE[C[i]]], tips: [C[i]], t: T[i], at: [P[i][0] + near(), P[i][1] + near()], y: rnd.range(3.8, 4.7), k: rnd.range(.92, 1.10), bend: rnd.range(-1, 1), curl: 0, dur: rnd.range(.62, .80) }), Q = [0, 1, 2, 3].map(one);
    if (rnd.chance(.6)) Object.assign(rnd.pick(Q), { curl: 1, bend: 0, dur: .95 }); Q.push({ kind: end, dye: all.map(n => DYE[n]), tips: all.slice(0, 3), t: T[4], at: [TOP[0] + near(), TOP[1] + near() * .6], y: 4.8, k: 1.16, bend: 0, curl: 0, dur: .95, big: 1 }); return Q;
  },
  /** Поставить в ящик новую пятёрку. Разноцветная посередине, взлетает последней. */
  loadRockets(F) { const Q = this.mixSalute(), S = rnd.chance(.5) ? [0, 1, 3, 4, 2] : [4, 3, 1, 0, 2]; Q.forEach((K, i) => { const r = F.rockets[S[i]]; r.K = K; r.m.children[0].geometry = capOf(K.tips.join(), K.tips.map(n => DYE[n].tip)); r.m.visible = true; }); F.queue = S; },
  /** Пять ракет. В первый раз за праздник их пускает Фенрик, как только герой подойдёт, дальше их можно поджигать самому. first — самый первый залп этого героя. */
  salute(first) {
    const F = this.town.level.feast; if (F.rest || !this.festive() || !F.block?.[1]) return; F.rest = SALUTE.rest; this.audio.play('fuse', { x: ROCKETS.x, z: ROCKETS.z }); for (const i of F.queue) { const r = F.rockets[i]; this.after(.35 + r.K.t, () => { if (this.festive()) this.launch(r, r.K); }); }
    this.after(1.6, () => this.folkSay('trainer', rnd.pick([first ? _t('Громко. И впервые не страшно.') : _t('Глаз не отвести.'), _t('Красиво. Внизу такого не увидишь.'), _t('Вот от такого шума я согласен вздрагивать.'), _t('Ещё! То есть… я бы посмотрел.'), _t('Фенрик говорит, двух одинаковых у него не бывает.'), _t('Вот бы и внизу было так светло.')])));
  },
  /** Точка в небе, которую видно в этом месте экрана: луч из камеры на высоте y, не дальше far метров от ракет. */
  skyAt(nx, ny, y, far = 8) {
    const c = this.gfx.cam; SKYP.set(nx, ny, .5).unproject(c).sub(c.position); const t = SKYP.y < -.01 ? (y - c.position.y) / SKYP.y : 0, x = c.position.x + SKYP.x * t - ROCKETS.x, z = c.position.z + SKYP.z * t - ROCKETS.z, l = hyp(x, z), k = l > far ? far / l : 1; return { x: ROCKETS.x + x * k, y, z: ROCKETS.z + z * k };
  },
  /** Ракета уходит вверх с искрами и дымком, по дуге или винтом, и рассыпается там, где её видно: в верхней половине экрана. */
  launch(r, K) {
    const fx = this.fx, x0 = r.x, z0 = r.z, big = K.big ? 1.35 : 1, { x: x1, y: y1, z: z1 } = this.skyAt(...K.at, K.y), e4 = this.gfx.cam.matrixWorld.elements, rx = e4[0], rz = e4[2], warm = [2.2, 1.25, .42], c = warm.map((v, i) => lerp(v, K.dye[0].c[i], K.big ? 0 : .45)); let acc = 0, puff = 0;
    r.m.visible = false; this.audio.play('rocket', { x: x0, z: z0, p: K.big ? .78 : rnd.range(.90, 1.15) }); fx.burst(9, x0, .35, z0, { r: .05, v0: .3, v1: 1.6, up: .3, life: .5, c: [2.2, 1.2, .4], s: .05, s1: .01, tile: 0, drag: 2 });
    this.ghosts.push({ t: 0, dur: K.dur, up: (dt, q) => {
      const k = q.t / q.dur, e = 1 - (1 - k) ** 1.9, w = Math.sin(Math.PI * Math.min(1, e)), a = k * 17, side = K.bend * w + K.curl * w * .24 * Math.cos(a), x = lerp(x0, x1, e) + rx * side, z = lerp(z0, z1, e) + rz * side, y = lerp(.75, y1, e) + K.curl * w * .24 * Math.sin(a); fx.p({ x, y, z, life: .06, c: [2.3, 1.5, .6], a: .9, s: .13 * big, s1: .10 * big, tile: 0 }); this.gfx.lf.add(x, Math.min(2, y), z, 3.2, [1.4, .85, .35], .5);
      for (acc += dt * 95 * big; acc > 1; acc--) fx.p({ x: x + rnd.range(-.02, .02), y: y - rnd.range(0, .22), z: z + rnd.range(-.02, .02), vx: rnd.range(-.25, .25), vy: rnd.range(-1.5, -.4), vz: rnd.range(-.25, .25), life: rnd.range(.25, .60) * big, c, c1: [1.0, .25, .04], s: .045 * big, s1: .008, tile: 0, g: -1.5 });
      for (puff += dt * 16; puff > 1; puff--) fx.p({ x, y: y - .15, z, vy: .1, life: 1.1, c: [.34, .32, .38], tile: rnd.int(1, 2), s: .07, s1: .30, add: 0, lit: 0, a: .16, drag: 1, rot: rnd.range(0, 6) });
    }, end: () => this.scatter(K, x1, y1, z1) });
  },
  /** Разрыв: вспышка, свет на снегу и своя фигура из искр. */
  scatter(K, x, y, z) {
    const e = this.gfx.cam.matrixWorld.elements, D = K.dye[0], at = (i) => [e[i], e[i + 1], e[i + 2]]; this.audio.play('salute', { x, z, p: K.big ? .80 : rnd.range(.92, 1.12) }); if (['snap', 'fall', 'bouquet', 'mix'].includes(K.kind)) this.audio.play('crackle', { x, z });
    this.fx.p({ x, y, z, life: .22, c: D.heart, a: .75, s: .25, s1: 1.7 * K.k, tile: 0 }); fig[K.kind]({ fx: this.fx, x, y, z, k: K.k, dye: K.dye, R: at(0), U: at(4), W: at(8) });
    this.flash(x, z, D.l, 10, 1.10, .80, 2.6); if (K.big) for (const i of [1, 2]) this.after(i * .24, () => this.flash(x, z, K.dye[i].l, 10, .95, .75, 2.6));
  },
};
