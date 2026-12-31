// Скелет-гуманоид: поза — вектор чисел, ноги и руки решаются обратной кинематикой,
// шаги привязаны к пройденному пути (ступни не скользят), смена движений — с сохранением инерции,
// смерть — физическая «тряпичная кукла».
import { clamp, lerp, smooth, damp, wob, TAU, Spring, angDiff } from '../core/util.js';

// ---------- матрицы 3×3 (по строкам) и векторы ----------
const m3 = () => new Float64Array(9), v3 = () => new Float64Array(3);
function mE(o, yaw, pit, rol) { // Y·X·Z
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pit), sx = Math.sin(pit), cz = Math.cos(rol), sz = Math.sin(rol);
  o[0] = cy * cz + sy * sx * sz; o[1] = -cy * sz + sy * sx * cz; o[2] = sy * cx;
  o[3] = cx * sz; o[4] = cx * cz; o[5] = -sx;
  o[6] = -sy * cz + cy * sx * sz; o[7] = sy * sz + cy * sx * cz; o[8] = cy * cx; return o;
}
function mM(o, a, b) {
  const [a0, a1, a2, a3, a4, a5, a6, a7, a8] = a, [b0, b1, b2, b3, b4, b5, b6, b7, b8] = b;
  o[0] = a0 * b0 + a1 * b3 + a2 * b6; o[1] = a0 * b1 + a1 * b4 + a2 * b7; o[2] = a0 * b2 + a1 * b5 + a2 * b8;
  o[3] = a3 * b0 + a4 * b3 + a5 * b6; o[4] = a3 * b1 + a4 * b4 + a5 * b7; o[5] = a3 * b2 + a4 * b5 + a5 * b8;
  o[6] = a6 * b0 + a7 * b3 + a8 * b6; o[7] = a6 * b1 + a7 * b4 + a8 * b7; o[8] = a6 * b2 + a7 * b5 + a8 * b8; return o;
}
function mV(o, m, x, y, z) { o[0] = m[0] * x + m[1] * y + m[2] * z; o[1] = m[3] * x + m[4] * y + m[5] * z; o[2] = m[6] * x + m[7] * y + m[8] * z; return o; }
const nrm = v => { const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Базис по главному направлению d и подсказке p: столбцы d, p⊥, d×p⊥. */
function basis(o, d, p) {
  let k = d[0] * p[0] + d[1] * p[1] + d[2] * p[2], x = p[0] - d[0] * k, y = p[1] - d[1] * k, z = p[2] - d[2] * k, l = Math.sqrt(x * x + y * y + z * z);
  if (l < 1e-4) { x = Math.abs(d[1]) < .9 ? 0 : 1; y = Math.abs(d[1]) < .9 ? 1 : 0; z = 0; k = d[0] * x + d[1] * y; x -= d[0] * k; y -= d[1] * k; z -= d[2] * k; l = Math.sqrt(x * x + y * y + z * z); }
  x /= l; y /= l; z /= l;
  o[0] = d[0]; o[3] = d[1]; o[6] = d[2]; o[1] = x; o[4] = y; o[7] = z;
  o[2] = d[1] * z - d[2] * y; o[5] = d[2] * x - d[0] * z; o[8] = d[0] * y - d[1] * x; return o;
}
const tr = a => new Float64Array([a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]]);

// ---------- вектор позы ----------
const G = { pp: [0, 3], pv: [3, 3], sp: [6, 3], ch: [9, 3], hd: [12, 3], rh: [15, 3], rs: [18, 1], bl: [19, 3], lh: [22, 3], ls: [25, 1], lb: [26, 3], grip: [29, 1], sh: [30, 2], fl: [32, 5], fr: [37, 5], ff: [42, 1], sk: [43, 1], cu: [44, 1], ed: [45, 3], kl: [48, 3], kr: [51, 3] }; // kl, kr — куда смотрит колено [наружу, вверх, вперёд], 0 — вперёд; cu — сгиб пальцев левой руки: 0 — раскрыта, 1 — кулак; ed — куда смотрит лезвие
export const POSE_N = 54;
/** Разворот клинка: 'h' — плашмя к небу (мах по кругу, хорошо видно сверху), 'v' — лезвием по ходу удара сверху вниз. */
const edgeOf = (e, bl) => { if (typeof e !== 'string') return e; const [x, y, z] = bl, v = e === 'v' ? [.45, -z, y] : [z, 0, -x], l = Math.hypot(...v) || 1; return v.map(q => q / l); };
/** Собрать позу из коротких записей. rh/lh: [вбок наружу, вверх, вперёд] в длинах руки от плеча. */
export function pose(o, base) {
  const p = base ? Float32Array.from(base) : new Float32Array(POSE_N);
  for (const k in o) { const g = G[k]; if (!g) { if (k === 't') continue; throw new Error('поза: ' + k); } const v = k === 'ed' ? edgeOf(o.ed, o.bl) : o[k]; if (g[1] === 1) p[g[0]] = v; else for (let i = 0; i < v.length; i++) p[g[0] + i] = v[i]; }
  return p;
}
export class Clip {
  /** keys: [{t, rh:[…], …}] по возрастанию t∈[0,1]. В начале и конце — базовая стойка, если не hold. */
  constructor(keys, o = {}) {
    this.o = o; this.tracks = [];
    const byP = new Map();
    for (const k of keys) for (const g in k) {
      if (g === 't') continue; const [s, n] = G[g], v = n === 1 ? [k[g]] : g === 'ed' ? edgeOf(k.ed, k.bl) : k[g];
      v.forEach((x, i) => { const p = s + i; if (!byP.has(p)) byP.set(p, []); byP.get(p).push([k.t, x]); });
    }
    for (const [p, l] of byP) {
      if (l[0][0] > 0) l.unshift([0, NaN]);
      if (!o.hold && l[l.length - 1][0] < 1) l.push([1, NaN]);
      this.tracks.push([p, l]);
    }
  }
  sample(u, base, out) {
    out.set(base);
    for (const [p, l] of this.tracks) {
      const n = l.length, b = base[p], V = i => { const v = l[i][1]; return v !== v ? b : v; };
      if (u <= l[0][0]) { out[p] = V(0); continue; } if (u >= l[n - 1][0]) { out[p] = V(n - 1); continue; }
      let i = 1; while (l[i][0] < u) i++;
      const t0 = l[i - 1][0], t1 = l[i][0], h = t1 - t0, s = (u - t0) / h, a = V(i - 1), c = V(i);
      const m0 = i > 1 ? (c - V(i - 2)) / (t1 - l[i - 2][0]) * h : 0, m1 = i < n - 1 ? (V(i + 1) - a) / (l[i + 1][0] - t0) * h : 0;
      const s2 = s * s, s3 = s2 * s; out[p] = (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * c + (s3 - s2) * m1;
    }
    return out;
  }
}

// ---------- пропорции ----------
export function humanJoints(o = {}) {
  const h = { hip: .93, hipW: .095, knee: .5, ankle: .085, spine: 1.05, chest: 1.25, neck: 1.49, head: 1.575, headZ: .015, shW: .195, shH: 1.435, shZ: -.005, arm: .285, fore: .26, ang: .87, ...o };
  const J = { pelvis: [0, h.hip + .03, 0], spine: [0, h.spine, 0], chest: [0, h.chest, 0], neck: [0, h.neck, 0], head: [0, h.head, h.headZ] };
  const c = Math.cos(h.ang), s = Math.sin(h.ang);
  for (const [k, S] of [[1, 'L'], [-1, 'R']]) {
    J['uarm' + S] = [k * h.shW, h.shH, h.shZ]; J['farm' + S] = [k * (h.shW + c * h.arm), h.shH - s * h.arm, h.shZ]; J['hand' + S] = [k * (h.shW + c * (h.arm + h.fore)), h.shH - s * (h.arm + h.fore), h.shZ];
    J['thigh' + S] = [k * h.hipW, h.hip, 0]; J['shin' + S] = [k * h.hipW * 1.04, h.knee, .012]; J['foot' + S] = [k * h.hipW * 1.08, h.ankle, -.02];
  }
  J.skF = [0, h.hip + .02, .1]; J.skB = [0, h.hip + .02, -.1]; J.skL = [.13, h.hip + .02, 0]; J.skR = [-.13, h.hip + .02, 0]; // полы одежды
  J.jaw = [0, h.head + .01, h.headZ + .03];
  if (o.fingers) { const H = J.handL, d = [c, -s], n = [s, c], P = (a, b) => [H[0] + d[0] * (.075 + a) + n[0] * b, H[1] + d[1] * (.075 + a) + n[1] * b, H[2]]; J.fingA = P(.004, .027); J.fingB = P(.043, .026); } // костяшки и средние суставы
  return J;
}
const ORDER = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uarmL', 'farmL', 'handL', 'thighL', 'shinL', 'footL', 'uarmR', 'farmR', 'handR', 'thighR', 'shinR', 'footR', 'skF', 'skB', 'skL', 'skR', 'jaw'];

export const IDLE = {
  sword: pose({ cu: .62, pp: [0, -.055, 0], pv: [-.30, .03, 0], sp: [.05, .05, 0], ch: [-.02, .03, 0], hd: [.26, -.13, 0], rh: [.32, -.81, .15], rs: .05, bl: [.45, -.17, .88], ed: 'h', lh: [.18, -.76, .32], ls: .1, lb: [.2, .1, .97], fl: [.15, 0, .21, -.02, 0], fr: [.17, 0, -.21, .6, 0] }),
  relaxed: pose({ cu: .42, pp: [0, -.012, 0], pv: [-.08, 0, 0], ch: [.03, .02, 0], hd: [.06, .02, 0], rh: [.26, -.90, .08], rs: 0, bl: [.34, -.50, .80], ed: 'h', lh: [.20, -.93, .10], ls: 0, lb: [.1, -.1, 1], fl: [.12, 0, .04, .14, 0], fr: [.12, 0, -.05, .22, 0] }),
};
IDLE.guard = pose({ rh: [.26, -.82, .20], bl: [.30, -.30, .91], ed: 'h', lh: [.12, -.62, .40], ls: .1, lb: [0, 1, .1] }, IDLE.relaxed); // меч опущен, щит на виду
IDLE.staff = pose({ pv: [.10, .02, 0], hd: [-.06, .04, 0], rh: [.20, -.50, .52], rs: .05, bl: [.04, 1, .02], ed: [0, 0, 1] }, IDLE.relaxed); // кулак вокруг посоха, посох стоит на земле

const T1 = v3(), T2 = v3(), T3 = v3(), D = v3(), P = v3(), E = v3(), U_ = v3(), L_ = v3(), Z = v3(), M1 = m3(), M2 = m3(), MB = m3();
/** Угол от a к b вокруг оси f. */
const ang = (a, b, f) => Math.atan2((a[1] * b[2] - a[2] * b[1]) * f[0] + (a[2] * b[0] - a[0] * b[2]) * f[1] + (a[0] * b[1] - a[1] * b[0]) * f[2], dot(a, b));
/** Повернуть вектор v вокруг единичной оси a. */
const turn = (v, a, t) => { const cs = Math.cos(t), sn = Math.sin(t), k = dot(a, v) * (1 - cs), x = a[1] * v[2] - a[2] * v[1], y = a[2] * v[0] - a[0] * v[2], z = a[0] * v[1] - a[1] * v[0]; v[0] = v[0] * cs + x * sn + a[0] * k; v[1] = v[1] * cs + y * sn + a[1] * k; v[2] = v[2] * cs + z * sn + a[2] * k; return v; };

export class Humanoid {
  constructor(joints, style = {}) {
    this.J = joints; this.names = Object.keys(joints);
    const id = this.id = {}; this.names.forEach((n, i) => (id[n] = i));
    this.n = this.names.length;
    this.rest = this.names.map(n => Float64Array.from(joints[n]));
    this.pos = this.rest.map(r => Float64Array.from(r)); this.rot = this.rest.map(() => { const m = m3(); m[0] = m[4] = m[8] = 1; return m; });
    this.mat = new Float32Array(this.n * 16);
    const d = (a, b) => Math.hypot(...[0, 1, 2].map(i => joints[a][i] - joints[b][i]));
    this.la = d('uarmL', 'farmL'); this.lb = d('farmL', 'handL'); this.arm = this.la + this.lb;
    this.ta = d('thighL', 'shinL'); this.tb = d('shinL', 'footL'); this.leg = this.ta + this.tb; this.ank = joints.footL[1];
    this.B0 = {}; // обратные базисы покоя
    const dir = (a, b) => nrm(Float64Array.from([0, 1, 2].map(i => joints[b][i] - joints[a][i])));
    for (const S of ['L', 'R']) {
      const ad = dir('uarm' + S, 'farm' + S), k = S === 'L' ? 1 : -1;
      this.B0['uarm' + S] = tr(basis(m3(), ad, [0, 0, -1])); this.B0['farm' + S] = tr(basis(m3(), dir('farm' + S, 'hand' + S), [0, 0, -1]));
      this.B0['hand' + S] = tr(basis(m3(), [0, 0, 1], ad));
      this.B0['thigh' + S] = tr(basis(m3(), dir('thigh' + S, 'shin' + S), [0, 0, 1])); this.B0['shin' + S] = tr(basis(m3(), dir('shin' + S, 'foot' + S), [0, 0, 1]));
      this['ad' + S] = ad; this['k' + S] = k;
    }
    this._bulk(style.bulk); this.ank *= this.bs.footL || 1; // крупная ступня стоит на полу, а не тонет в нём
    this.s = { idle: IDLE.sword, stride: 1, lift: 1, sway: 1, armSwing: 1, breathe: 1, lean: 1, runArms: 'sword', hunch: 0, ...style };
    this.cur = Float32Array.from(this.s.idle); this.tgt = new Float32Array(POSE_N); this.off = new Float32Array(POSE_N); this.offV = new Float32Array(POSE_N); this.vel = new Float32Array(POSE_N); this.offT = 9; this.offD = .15; this.base = new Float32Array(POSE_N);
    this.phase = Math.random(); this.run = 0; this.move = 0; this.seed = Math.random() * 100; this.t = Math.random() * 10;
    this.clip = null; this.clipT = 0; this.clipD = 1;
    this.feet = { L: { w: v3(), from: v3(), to: v3(), t: 1, yaw: 0, y0: 0, y1: 0, init: false }, R: { w: v3(), from: v3(), to: v3(), t: 1, yaw: 0, y0: 0, y1: 0, init: false } };
    this.fl = { yaw: new Spring(0, 3.2, .42), pit: new Spring(0, 3.2, .42), rol: new Spring(0, 3.2, .42), y: new Spring(0, 3.5, .5) };
    this.lean = { x: new Spring(0, 1.8, .7), z: new Spring(0, 1.8, .7) }; this.pv = [0, 0]; this.look = 0; this.lookT = 0;
    this.sk = { F: new Spring(0, 2.2, .35), B: new Spring(0, 2.2, .35), L: new Spring(0, 2.2, .35), R: new Spring(0, 2.2, .35) };
    this.wr = { R: this._wr0('R'), L: this._wr0('L') };
    this.onStep = null; this.rag = null; this.jawO = 0; this.w = { x: 0, y: 0, z: 0, yaw: 0, s: 1 };
  }

  /** Запястье: b — клинок, n — сторона большого пальца, h — ось кисти, g — середина кулака, m — оси оружия. */
  _wr0(s) { const m = m3(); m[0] = m[4] = m[8] = 1; return { b: v3(), n: v3(), h: Float64Array.from(this['ad' + s]), g: Float64Array.from(this.J['hand' + s]), m, ok: false, rel: null }; }

  /** Запустить движение; длительность в секундах. */
  play(clip, dur, { blend = .12, from = 0, loop = false } = {}) {
    this._inertia(blend); this.clip = clip; this.clipT = from * dur; this.clipD = dur; this.loop = loop; this.fresh = true;
  }
  stop(blend = .18) { if (!this.clip) return; this._inertia(blend); this.clip = null; this.fresh = true; }
  _inertia(d) { this.off.set(this.cur); this.offV.set(this.vel); this.offT = 0; this.offD = d; this.needOff = true; }
  flinch(dx, dz, k = 1) { // направление удара в мировых осях
    const y = this.w.yaw, lx = dx * Math.cos(y) - dz * Math.sin(y), lz = dx * Math.sin(y) + dz * Math.cos(y);
    this.fl.pit.kick(lz * 5.5 * k); this.fl.rol.kick(-lx * 5 * k); this.fl.yaw.kick(lx * 4 * k); this.fl.y.kick(-.5 * k);
  }

  /** st: {x,y,z,yaw,vx,vz,scale,busy,turn} */
  update(dt, st) {
    if (this.rag) return this._ragUpdate(dt, st);
    const w = this.w, s = this.s, sc = st.scale || 1; w.x = st.x; w.y = st.y || 0; w.z = st.z; w.yaw = st.yaw; w.s = sc;
    this.t += dt;
    const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw), vx = (st.vx * cy - st.vz * sy) / sc, vz = (st.vx * sy + st.vz * cy) / sc, v = Math.hypot(vx, vz);
    this.move = damp(this.move, v > .25 && !st.busy ? 1 : 0, 12, dt); this.run = damp(this.run, smooth(1.6, 4.2, v), 8, dt);
    const run = this.run, mv = this.move, t = this.t;

    // --- базовая стойка с дыханием ---
    const b = this.base; b.set(s.idle);
    const br = Math.sin(t * 1.9 + this.seed) * s.breathe, nz = wob(t * .45, this.seed) * s.breathe, nz2 = wob(t * .37, this.seed + 9) * s.breathe;
    b[10] += br * .018; b[7] += br * .010; b[1] += br * .004; b[16] += br * .012; b[23] += br * .012; b[30] += br * .006; b[31] += br * .006;
    b[0] += nz * .012; b[5] += nz * .012; b[12] += nz2 * .10; b[13] += nz * .03;

    // --- шаг ---
    const L = (.66 + .56 * v) * s.stride, be = Math.min(lerp(.62, .30, run), .97 * this.leg / L); // доля опоры: нога не тянется дальше своей длины
    if (mv < .06 && v > .05) this.phase = (be + .5) % 1; // первый шаг делает задняя нога
    if (v > .05) this.phase = (this.phase + v / L * dt) % 1;
    const f = this.phase, c = Math.cos(f * TAU), sn = Math.sin(f * TAU), dx = v > .05 ? vx / v : 0, dz = v > .05 ? vz / v : 1, amp = Math.min(1, v / 1.4);
    if (mv > .001) {
      const bob = Math.cos((f - be / 2) * 2 * TAU), bob2 = Math.cos((f - be / 2 - .06) * 2 * TAU), k = mv;
      const A = lerp(.016, -.046, run) * s.sway, yw = (.10 + .13 * run) * s.sway * amp, I = s.idle;
      const L2 = i => { b[i] *= 1 - k; };
      b[0] = lerp(b[0], .018 * Math.sin((f - be / 2 + .25) * TAU) * (1 - run * .5) * s.sway, k);
      b[1] = lerp(b[1], -.046 - .034 * run + bob * A - s.hunch * .02, k);
      b[2] = lerp(b[2], .0, k);
      b[3] = lerp(b[3], -yw * c * dz + dx * .35, k); b[4] = lerp(b[4], (.05 + .15 * run) * dz * s.lean + I[4] * .6, k); b[5] = lerp(b[5], .045 * sn * s.sway - dx * .06, k);
      b[6] = lerp(b[6], yw * .9 * c * dz - dx * .15, k); b[7] = lerp(b[7], .04 + .05 * run * dz + I[7] * .7 - .020 * run * bob2, k); b[8] = lerp(b[8], -.05 * sn * s.sway, k);
      b[9] = lerp(b[9], yw * 1.2 * Math.cos((f - .03) * TAU) * dz - dx * .18, k); b[10] = lerp(b[10], .02 + .03 * run + I[10] * .7 - .018 * run * bob2, k); L2(11);
      b[12] = lerp(b[12], -yw * 1.05 * c * dz - dx * .05, k); b[13] = lerp(b[13], -.31 * run + I[13] * .8 + .026 * run * bob2, k); /* взгляд вперёд, хотя корпус наклонён */ b[14] = lerp(b[14], 0, k);
      b[30] = lerp(b[30], -.010 * run * bob2, k); b[31] = lerp(b[31], -.010 * run * bob2, k);
      // руки ходят дугой от плеча и чуть отстают от ног; правая идёт вперёд вместе с левой ногой
      const sw = s.armSwing * amp, aR = Math.cos((f - .045) * TAU) * dz, aL = -aR, la = this.la / this.arm, lb = 1 - la;
      const arc = (q, i) => { const al = lerp(.02 + .38 * q * sw, -.10 + .84 * q * sw, run), el = lerp(.32 + .10 * q * sw, 1.40 + .26 * q * sw, run), fr = Math.max(0, q) * sw;
        b[i] = lerp(b[i], lerp(.15, .17, run) - .20 * fr * run + .05 * Math.max(0, -q) * run, k); b[i + 1] = lerp(b[i + 1], -(la * Math.cos(al) + lb * Math.cos(al + el)), k); b[i + 2] = lerp(b[i + 2], la * Math.sin(al) + lb * Math.sin(al + el), k); };
      if (s.runArms !== 'keep') {
        if (s.runArms === 'sword') { // оружие остаётся там же, где в стойке, и лишь покачивается
          const q = aR * sw; b[15] = lerp(b[15], I[15] + .05 * run - .03 * q, k); b[16] = lerp(b[16], I[16] + .02 * run + .05 * q * run + .015 * bob2 * run, k); b[17] = lerp(b[17], I[17] - .10 * run + (.08 + .09 * run) * q, k); b[18] = lerp(b[18], I[18], k);
          const bx = lerp(b[19], I[19] + .12 * run - .04 * q, k), bz = lerp(b[21], I[21] - .14 * run + .05 * q, k); b[19] = bx; b[20] = lerp(b[20], I[20] + .02 * run - .05 * q * run - .03 * bob2 * run, k); b[21] = bz; if (I[45] || I[47]) { const l = Math.hypot(bx, bz) || 1; b[45] = bz / l; b[46] = 0; b[47] = -bx / l; }
        } else { arc(aR, 15); b[18] = lerp(b[18], .1, k); b[19] = lerp(b[19], .1, k); b[20] = lerp(b[20], .1, k); b[21] = lerp(b[21], 1, k); }
        arc(aL, 22); b[25] = lerp(b[25], 0, k); b[44] = lerp(b[44], .86, k * run); L2(29); b[26] = lerp(b[26], .1, k); b[27] = lerp(b[27], .25, k); b[28] = lerp(b[28], 1, k);
      } else { b[16] += c * .03 * k; b[23] -= c * .03 * k; b[17] += .04 * c * k; }
    }

    // --- действие ---
    let act = b;
    if (this.clip) {
      this.clipT += dt; let u = this.clipT / this.clipD;
      if (this.loop) u %= 1; else if (u >= 1 && !this.clip.o.hold) { this._inertia(.22); this.clip = null; }
      if (this.clip) act = this.clip.sample(clamp(u), b, this.tgt);
    }
    const cur = this.cur;
    if (this.needOff) { for (let i = 0; i < POSE_N; i++) this.off[i] -= act[i]; this.needOff = false; }
    this.offT += dt; const oy = 4.6 / this.offD, oe = this.offT < this.offD * 2.4 ? Math.exp(-oy * this.offT) : 0, vk = 1 / Math.max(dt, .004), V = this.vel;
    for (let i = 0; i < POSE_N; i++) { const x0 = this.off[i], o = oe ? (x0 + (clamp(this.offV[i], -9, 9) * .8 + oy * x0) * this.offT) * oe : 0, n = act[i] + o; V[i] = (n - cur[i]) * vk; cur[i] = n; }

    // --- добавки: наклон от ускорения, отдача от ударов, взгляд ---
    const ax = clamp((vx - this.pv[0]) / Math.max(dt, .004), -40, 40), az = clamp((vz - this.pv[1]) / Math.max(dt, .004), -40, 40); this.pv[0] = vx; this.pv[1] = vz;
    const lx = this.lean.x.update(clamp(ax * .010, -.22, .22), dt), lz = this.lean.z.update(clamp(az * .010, -.22, .22), dt);
    const F = this.fl, fy = F.yaw.update(0, dt), fp = F.pit.update(0, dt), fr = F.rol.update(0, dt), fh = F.y.update(0, dt);
    this.look = damp(this.look, this.lookT, 7, dt);
    const X = this.X || (this.X = new Float32Array(POSE_N)); X.set(cur);
    X[4] += lz * .6 + fp * .35; X[5] += -lx * .6 + fr * .35; X[7] += lz * .4 + fp * .5; X[8] += -lx * .4 + fr * .5; X[10] += fp * .5; X[11] += fr * .3; X[9] += fy * .7; X[6] += fy * .3; X[13] += -fp * .4; X[12] += this.look * .8 - fy * .4; X[9] += this.look * .2; X[1] += fh * .05;
    this._solve(X, dt, { L, be, f, v, dx, dz, run, mv, st, sc });
    return this;
  }

  _solve(p, dt, g) {
    const { pos: O, rot: Q, rest: R0, id } = this, S = (b, par) => { // дочерняя кость: положение от родителя
      const i = id[b], j = id[par], r = R0[i], q = R0[j]; mV(T1, Q[j], r[0] - q[0], r[1] - q[1], r[2] - q[2]); O[i][0] = O[j][0] + T1[0]; O[i][1] = O[j][1] + T1[1]; O[i][2] = O[j][2] + T1[2]; return i;
    };
    const ip = id.pelvis;
    O[ip][0] = R0[ip][0] + p[0]; O[ip][1] = R0[ip][1] + p[1]; O[ip][2] = R0[ip][2] + p[2]; mE(Q[ip], p[3], p[4], p[5]);
    // ноги: сначала цели ступней, затем при нехватке длины опускаем таз
    this._feet(p, dt, g);
    { let need = 0; const m = this.leg * .985;
      for (const s of ['L', 'R']) { const i = S('thigh' + s, 'pelvis'), T = this.ft[s], a = O[i], dx = T[0] - a[0], dz = T[2] - a[2], n = a[1] - T[1] - Math.sqrt(Math.max(m * m - dx * dx - dz * dz, .01)); need = Math.hypot(need, .5 * (n + Math.sqrt(n * n + 9e-4))); }
      need = Math.min(need, .35); this.drop = this.drop === undefined || Math.abs(need - this.drop) > .22 ? need : damp(this.drop, need, need > this.drop ? 30 : 16, dt);
      O[ip][1] -= this.drop; S('thighL', 'pelvis'); S('thighR', 'pelvis'); }
    let i = S('spine', 'pelvis'); mM(Q[i], Q[ip], mE(M1, p[6], p[7], p[8]));
    i = S('chest', 'spine'); mM(Q[i], Q[id.spine], mE(M1, p[9], p[10], p[11]));
    i = S('neck', 'chest'); mM(Q[i], Q[id.chest], mE(M1, p[12] * .4, p[13] * .4, p[14] * .4));
    i = S('head', 'neck'); mM(Q[i], Q[id.neck], mE(M1, p[12] * .6, p[13] * .6, p[14] * .6));
    i = S('jaw', 'head'); mM(Q[i], Q[id.head], mE(M1, 0, this.jawO, 0));
    this._arm('R', p, 15, p[18], 19, p[30], 0, dt); this._arm('L', p, 22, p[25], 26, p[31], p[29], dt); if (id.fingA !== undefined) this._fingers(Math.max(p[44], p[29]));
    this._leg('L', p); this._leg('R', p);
    // полы одежды: маятники, которые толкают бёдра
    const tl = Q[id.thighL], th = Q[id.thighR], up = clamp(Q[ip][4] * 1.05), fz = Math.max(-tl[7], -th[7], 0) * up, bz = Math.max(tl[7], th[7], 0) * up, gw = this.s.gown || 0; let nf = fz * .85, nb = bz * .7; /* лежачему полы не подпирают */
    if (gw) { nf = nb = 0; for (const f of [id.footL, id.footR]) { const z = O[f][2] - O[ip][2]; nf = Math.max(nf, (z + .24 - gw) / .9); nb = Math.max(nb, (.13 - z - gw) / .9); } } // длинную юбку толкают ступни: gown — радиус подола
    const V = clamp(g.v * .05, 0, .3), k = this.sk; // m[7] = −sin(наклона вперёд)
    let aF = k.F.update(Math.max(nf, -V * .3), dt), aB = k.B.update(Math.min(-nb - V * 1.1, 0), dt); if (gw) { aF = Math.max(aF, nf); aB = Math.min(aB, -nb); } /* длинный подол не отстаёт от ступни */
    const aL = k.L.update(.05 + V * .2, dt), aR = k.R.update(.05 + V * .2, dt);
    i = S('skF', 'pelvis'); mM(Q[i], Q[ip], mE(M1, 0, -Math.asin(clamp(aF, -.9, .9)), 0)); i = S('skB', 'pelvis'); mM(Q[i], Q[ip], mE(M1, 0, -Math.asin(clamp(aB, -.9, .9)), 0));
    // боковые пластины висят у бёдер, а у лежащего ложатся вдоль них
    const q = Q[ip], lie = clamp((.75 - q[4]) / .45), hang = (s, t, a, e) => {
      const y = lie && -(t[1] * q[1] + t[4] * q[4] + t[7] * q[7]), z = lie && -(t[1] * q[2] + t[4] * q[5] + t[7] * q[8]), x = lie && -(t[1] * q[0] + t[4] * q[3] + t[7] * q[6]);
      i = S(s, 'pelvis'); mM(Q[i], q, mE(M1, 0, lie * Math.atan2(-z, -y || 1e-6), lerp(a * e, Math.asin(clamp(x, -1, 1)), lie))); };
    hang('skL', tl, aL, 1); hang('skR', th, aR, -1);
    this._out();
  }

  _ik(S, T, a, b, pole, soft = 0) { // → E, U_, L_, P(полюс)
    D[0] = T[0] - S[0]; D[1] = T[1] - S[1]; D[2] = T[2] - S[2]; let l = Math.sqrt(dot(D, D)) || 1e-5; D[0] /= l; D[1] /= l; D[2] /= l;
    if (soft) { const c = (a + b) * .998, d = (a + b) * soft; if (l > c - d) l = c - d * Math.exp((c - d - l) / d); }
    l = clamp(l, Math.abs(a - b) + .02, (a + b) * .9985);
    const k = dot(D, pole); P[0] = pole[0] - D[0] * k; P[1] = pole[1] - D[1] * k; P[2] = pole[2] - D[2] * k; nrm(P);
    const ca = clamp((a * a + l * l - b * b) / (2 * a * l), -1, 1), sa = Math.sqrt(1 - ca * ca);
    for (let i = 0; i < 3; i++) { E[i] = S[i] + D[i] * a * ca + P[i] * a * sa; U_[i] = (E[i] - S[i]) / a; L_[i] = S[i] + D[i] * l; }
    for (let i = 0; i < 3; i++) L_[i] = (L_[i] - E[i]) / b; return l;
  }

  /** Рука. Кисть продолжает предплечье: запястье гнётся лишь немного, рукоять лежит в кулаке наискось,
   *  остальное добирают поворот предплечья и отведённый локоть. Куда смотрит клинок, задаёт движение. */
  _arm(s, p, hi, swv, bi, shr, grip, dt) {
    const { pos: O, rot: Q, rest: R0, id } = this, k = this['k' + s], c = id.chest, u = id['uarm' + s], f = id['farm' + s], h = id['hand' + s], r = R0[u], q = R0[c], W = this.wr[s], fist = .075 * (this.bs['hand' + s] || 1), B = W.b, N = W.n, H = W.h;
    mV(T1, Q[c], r[0] - q[0], r[1] - q[1] + shr, r[2] - q[2]); for (let i = 0; i < 3; i++) O[u][i] = O[c][i] + T1[i];
    mV(T2, Q[c], k * p[hi] * this.arm, p[hi + 1] * this.arm, p[hi + 2] * this.arm); for (let i = 0; i < 3; i++) T2[i] += O[u][i];
    mV(B, Q[c], k * p[bi], p[bi + 1], p[bi + 2]); nrm(B);
    if (grip > .001) { const R = this.wr.R; for (let i = 0; i < 3; i++) { T2[i] = lerp(T2[i], R.g[i] - R.b[i] * .125 - H[i] * fist, grip); B[i] = lerp(B[i], R.b[i], grip); } nrm(B); } // вторая рука ложится на рукоять ниже первой
    mV(T3, Q[c], k * .55, -.62, -.56); // локоть наружу-вниз-назад
    if (swv) { for (let i = 0; i < 3; i++) D[i] = T2[i] - O[u][i]; nrm(D); turn(T3, D, swv * k); }
    this._ik(O[u], T2, this.la, this.lb, T3); const kz = .30 * (1 - .6 * grip); let tw = this._twist(W, dt, kz); // ладонь далеко от удобного положения: помогаем локтем
    if (Math.abs(tw) > .05) { turn(T3, D, .55 * Math.sin(tw)); this._ik(O[u], T2, this.la, this.lb, T3); tw = this._twist(W, dt, kz); }
    for (let i = 0; i < 3; i++) { O[f][i] = E[i]; O[h][i] = E[i] + L_[i] * this.lb; }
    mM(Q[u], basis(M1, U_, P), this.B0['uarm' + s]); turn(P, L_, .70 * Math.sin(tw)); mM(Q[f], basis(M1, L_, P), this.B0['farm' + s]);
    // клинок к предплечью: угол th; его делят наклон кисти (de) и наклон рукояти в кулаке
    const F = L_, co = dot(B, F); let th = Math.atan2(dot(B, N), co); if (th < 0) th = co > 0 ? 0 : Math.PI; th = th < .50 ? .30 + th * .40 : th > 2.15 ? 2.15 + (th - 2.15) * .30 : th; const a = Math.PI / 2 - th, de = clamp(a * .5, -.31, .52), cd = Math.cos(de), sd = Math.sin(de), ct = Math.cos(th), st = Math.sin(th);
    for (let i = 0; i < 3; i++) { H[i] = cd * F[i] - sd * N[i]; T1[i] = cd * N[i] + sd * F[i]; B[i] = ct * F[i] + st * N[i]; W.g[i] = O[h][i] + H[i] * fist; }
    mM(Q[h], basis(M1, T1, H), this.B0['hand' + s]);
    // оружие поворачивается в кулаке само: лезвие смотрит туда, куда велит движение
    mV(T3, Q[c], 0, -.22, -.05); for (let i = 0; i < 3; i++) T3[i] += F[i];
    if (s === 'R') { const w = smooth(.02, .40, Math.hypot(p[45], p[46], p[47])); if (w > 0) { nrm(T3); mV(T2, Q[c], k * p[45], p[46], p[47]); nrm(T2); for (let i = 0; i < 3; i++) T3[i] = T3[i] * (1 - w) + T2[i] * w; } }
    mM(W.m, basis(M1, B, T3), this.B0['hand' + s]);
  }
  /** Сторона большого пальца: поперёк предплечья, туда, куда уходит клинок; если клинок почти вдоль руки — туда, где кисти удобно (kz).
   *  Возвращает, насколько предплечье повёрнуто от удобного положения. */
  _twist(W, dt, kz) {
    const F = L_, B = W.b, N = W.n, co = dot(B, F), pk = dot(P, F); for (let i = 0; i < 3; i++) Z[i] = -(P[i] - pk * F[i]); nrm(Z); if (!W.ok) { W.ok = true; N.set(Z); }
    const nk = dot(N, F); for (let i = 0; i < 3; i++) { N[i] -= nk * F[i]; T1[i] = B[i] - co * F[i] + kz * Z[i]; } if (dot(N, N) < 1e-4) N.set(Z); nrm(N);
    const w = 1 - Math.pow(1 - smooth(.04, .30, Math.sqrt(dot(T1, T1))), dt * 60), mx = 15 * dt; turn(N, F, clamp(ang(N, T1, F) * w, -mx, mx)); return ang(Z, N, F);
  }

  /** Пальцы левой руки сгибаются в двух суставах. */
  _fingers(c) {
    const { pos: O, rot: Q, rest: R0, id } = this, h = id.handL, a = id.fingA, b = id.fingB, k = this.bs.handL || 1, r = R0[h], q = R0[a], u = R0[b]; c = clamp(c, -.12, 1.05);
    mV(T1, Q[h], (q[0] - r[0]) * k, (q[1] - r[1]) * k, (q[2] - r[2]) * k); for (let i = 0; i < 3; i++) O[a][i] = O[h][i] + T1[i]; mM(Q[a], Q[h], mE(M1, 0, 0, -1.02 * c));
    mV(T1, Q[a], (u[0] - q[0]) * k, (u[1] - q[1]) * k, (u[2] - q[2]) * k); for (let i = 0; i < 3; i++) O[b][i] = O[a][i] + T1[i]; mM(Q[b], Q[a], mE(M1, 0, 0, -1.70 * c));
  }

  _leg(s, p) {
    const { pos: O, rot: Q, id } = this, th = id['thigh' + s], sh = id['shin' + s], ft = id['foot' + s], T = this.ft[s], yaw = T[3], k = this['k' + s];
    const y = yaw * .7 + p[3] * .3; T3[0] = Math.sin(y) + k * .06; T3[1] = .12; T3[2] = Math.cos(y);
    { const o = s === 'L' ? 48 : 51, a = p[o], b = p[o + 1], c = p[o + 2], w = Math.min(1, Math.sqrt(a * a + b * b + c * c)); if (w > .001) { T3[0] = T3[0] * (1 - w) + k * a; T3[1] = T3[1] * (1 - w) + b; T3[2] = T3[2] * (1 - w) + c; } }
    this._ik(O[th], T, this.ta, this.tb, T3, .035);
    mM(Q[th], basis(M1, U_, P), this.B0['thigh' + s]); mM(Q[sh], basis(M1, L_, P), this.B0['shin' + s]);
    for (let i = 0; i < 3; i++) { O[sh][i] = E[i]; O[ft][i] = E[i] + L_[i] * this.tb; }
    let pit = T[4]; if (T[5] > .001) pit = lerp(pit, Math.atan2(-(L_[0] * Math.sin(yaw) + L_[2] * Math.cos(yaw)), -L_[1]) + T[6], T[5]);
    mE(Q[ft], yaw, pit, 0);
  }

  /** Цели ступней в осях персонажа: шаговый цикл в движении, опорные точки на месте. */
  _feet(p, dt, g) {
    const { L, be, f, v, dx, dz, run, mv, st, sc } = g, ft = this.ft || (this.ft = { L: new Float64Array(7), R: new Float64Array(7) }), a = this.ank, q1 = this.leg * .148, S = be * L, af = lerp(.50, .37, run), to = lerp(.60, .86, run), pc = lerp(-.28, -.08, run);
    // перекат через носок: сдвиг и подъём лодыжки при подъёме пятки на угол t
    const rz0 = t => q1 * (1 - Math.cos(t)) + a * Math.sin(t), ry0 = t => a * (Math.cos(t) - 1) + q1 * Math.sin(t), hm = (p0, m0, p1, m1, u) => { const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * p1 + (u3 - u2) * m1; };
    const k1 = (1 - be) / be, w1 = 3.2 * to, z0 = S * (af - 1) + rz0(to), km = Math.min(k1, 2.3 / S), mz = (-S + (q1 * Math.sin(to) + a * Math.cos(to)) * w1) * km, y1 = ry0(to), my = (q1 * Math.cos(to) - a * Math.sin(to)) * w1 * k1, Hk = lerp(.10, .44, run) * this.s.lift * this.leg / .845;
    const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw);
    for (const s of ['L', 'R']) {
      const k = this['k' + s], F = this.feet[s], o = s === 'L' ? 32 : 37, T = ft[s], other = this.feet[s === 'L' ? 'R' : 'L'];
      // цикл шага
      const ph = (f + (s === 'L' ? 0 : .5)) % 1; let sf, hy, pit, ws = 0, rl = 0;
      if (ph < be) { const u = ph / be, t = u > .5 ? ((u - .5) * 2) ** 1.6 * to : 0; sf = S * (af - u) + rz0(t); hy = ry0(t); pit = t || pc * (1 - smooth(0, .22, u));
        if (F.air && u < .4) { F.air = false; if (mv > .5 && this.onStep) { const hw = (lerp(.10, .06, run) + (this.s.wide || 0)) * k, ax = hw + sf * dx, az = sf * dz; this.onStep(s, st.x + (ax * cy + az * sy) * sc, st.z + (-ax * sy + az * cy) * sc, run); } } }
      else { const u = (ph - be) / (1 - be); sf = hm(z0, mz, S * af, -S * km, u); hy = u < .4 ? hm(y1, my * .4, Hk, 0, u / .4) : hm(Hk, 0, 0, -.07 * this.leg, (u - .4) / .6); ws = smooth(0, .25, u) * (1 - smooth(.55, 1, u)); rl = lerp(.30, -.06, smooth(.15, .7, u)); pit = u < .5 ? to : pc; F.air = true; }
      const hw = (lerp(.10, .06, run) + (this.s.wide || 0)) * k, gx = hw + sf * dx, gz = sf * dz + .02, gy = a + hy;
      // опорная точка на месте
      const hx = k * p[o], hz = p[o + 2], hyaw = k * p[o + 3], wx = st.x + (hx * cy + hz * sy) * sc, wz = st.z + (-hx * sy + hz * cy) * sc;
      if (!F.init || mv > .6) { F.init = true; F.w[0] = st.x + (gx * cy + gz * sy) * sc; F.w[2] = st.z + (-gx * sy + gz * cy) * sc; F.w[1] = mv > .6 ? gy : a; F.yaw = st.yaw + (mv > .6 ? 0 : hyaw); if (mv <= .6) { F.w[0] = wx; F.w[2] = wz; } F.t = 1; F.py = gy; }
      else if (F.t < 1) {
        F.t = Math.min(1, F.t + dt / F.d); const u = F.t, e = u * u * (3 - 2 * u); F.to[0] = lerp(F.to[0], wx, .25); F.to[2] = lerp(F.to[2], wz, .25);
        F.w[0] = lerp(F.from[0], F.to[0], e); F.w[2] = lerp(F.from[2], F.to[2], e); F.w[1] = lerp(F.from[1], a, e) + Math.sin(Math.PI * u) * F.h; F.yaw = F.y0 + angDiff(F.y0, st.yaw + hyaw) * e;
        if (F.t >= 1 && F.h > .05 && this.onStep) this.onStep(s, F.w[0], F.w[2], .3);
      } else {
        const d = Math.hypot(wx - F.w[0], wz - F.w[2]) / sc, ya = Math.abs(angDiff(F.yaw, st.yaw + hyaw)), high = F.w[1] - a;
        const need = Math.max(d / .15, ya / .55, high / .02);
        if (need > 1 && (other.t >= 1 || need > 2.2)) { F.from.set(F.w); F.to[0] = wx; F.to[2] = wz; F.t = 0; F.d = clamp(.29 - d * .10, .15, .29); F.h = clamp(d * .27, .02, .16); F.y0 = F.yaw; }
      }
      const rx = (F.w[0] - st.x) / sc, rz = (F.w[2] - st.z) / sc, px = rx * cy - rz * sy, pz = rx * sy + rz * cy, w = mv > .6 ? 1 : smooth(0, .6, mv);
      T[0] = lerp(px, gx, w); T[1] = lerp(F.w[1], gy, w); T[2] = lerp(pz, gz, w); T[3] = lerp(angDiff(st.yaw, F.yaw), dx * .25, w); T[4] = lerp(F.t < 1 ? .35 * Math.sin(Math.PI * Math.min(1, F.t * 1.3)) : 0, pit, w); T[5] = ws * w; T[6] = rl;
      const ff = p[42]; if (ff > .001) { T[0] = lerp(T[0], k * p[o], ff); T[1] = lerp(T[1], a + p[o + 1], ff); T[2] = lerp(T[2], p[o + 2], ff); T[3] = lerp(T[3], k * p[o + 3], ff); T[4] = lerp(T[4], p[o + 4], ff); T[5] *= 1 - ff; if (ff > .5) { F.w[0] = st.x + (T[0] * cy + T[2] * sy) * sc; F.w[2] = st.z + (-T[0] * sy + T[2] * cy) * sc; F.w[1] = T[1]; F.yaw = st.yaw + T[3]; F.t = 1; } }
    }
  }

  /** Укрупнение частей тела: голова, кисти и ступни целиком, руки и ноги — только в толщину. */
  _bulk(b) {
    this.bulk = null; this.bs = {}; if (!b) return; const J = this.J, S = this.bulk = this.names.map(() => null), set = (n, k, to) => { if (!k || k === 1 || this.id[n] === undefined) return; const m = m3(); let d = [0, 0, 0]; if (to) { d = [0, 1, 2].map(i => J[to][i] - J[n][i]); const l = Math.hypot(...d) || 1; d = d.map(v => v / l); } for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 3 + j] = (i === j ? k : 0) + (to ? (1 - k) * d[i] * d[j] : 0); S[this.id[n]] = m; this.bs[n] = k; };
    set('head', b.head); set('jaw', b.head); set('fingA', b.hand); set('fingB', b.hand); for (const s of ['L', 'R']) { set('hand' + s, b.hand); set('foot' + s, b.foot); set('uarm' + s, b.arm, 'farm' + s); set('farm' + s, b.arm, 'hand' + s); set('thigh' + s, b.leg, 'shin' + s); set('shin' + s, b.leg, 'foot' + s); }
    this.jawK = b.head || 1;
  }
  _out() {
    const m = this.mat, B = this.bulk; if (B) { const h = this.id.head, j = this.id.jaw, R = this.rot[h], a = this.rest[j], c = this.rest[h], k = this.jawK, x = (a[0] - c[0]) * k, y = (a[1] - c[1]) * k, z = (a[2] - c[2]) * k, p = this.pos[h], o = this.pos[j]; o[0] = p[0] + R[0] * x + R[1] * y + R[2] * z; o[1] = p[1] + R[3] * x + R[4] * y + R[5] * z; o[2] = p[2] + R[6] * x + R[7] * y + R[8] * z; }
    for (let i = 0; i < this.n; i++) {
      const q = B && B[i] ? mM(MB, this.rot[i], B[i]) : this.rot[i], p = this.pos[i], r = this.rest[i], o = i * 16;
      m[o] = q[0]; m[o + 1] = q[3]; m[o + 2] = q[6]; m[o + 4] = q[1]; m[o + 5] = q[4]; m[o + 6] = q[7]; m[o + 8] = q[2]; m[o + 9] = q[5]; m[o + 10] = q[8];
      m[o + 12] = p[0] - (q[0] * r[0] + q[1] * r[1] + q[2] * r[2]); m[o + 13] = p[1] - (q[3] * r[0] + q[4] * r[1] + q[5] * r[2]); m[o + 14] = p[2] - (q[6] * r[0] + q[7] * r[1] + q[8] * r[2]); m[o + 15] = 1;
    }
  }
  /** Точка в осях кости (координаты лепки) → мир. */
  toWorld(bone, x, y, z, out) {
    const o = this.id[bone] * 16, m = this.mat, w = this.w, X = m[o] * x + m[o + 4] * y + m[o + 8] * z + m[o + 12], Y = m[o + 1] * x + m[o + 5] * y + m[o + 9] * z + m[o + 13], Z = m[o + 2] * x + m[o + 6] * y + m[o + 10] * z + m[o + 14];
    const c = Math.cos(w.yaw), s = Math.sin(w.yaw); out.x = w.x + (X * c + Z * s) * w.s; out.y = w.y + Y * w.s; out.z = w.z + (-X * s + Z * c) * w.s; return out;
  }
  /** Точка оружия: оси оружия с началом в середине кулака → мир. */
  gripWorld(side, x, y, z, out) {
    const W = this.wr[side], m = W.m, g = W.g, w = this.w, X = m[0] * x + m[1] * y + m[2] * z + g[0], Y = m[3] * x + m[4] * y + m[5] * z + g[1], Q = m[6] * x + m[7] * y + m[8] * z + g[2], c = Math.cos(w.yaw), s = Math.sin(w.yaw); out.x = w.x + (X * c + Q * s) * w.s; out.y = w.y + Y * w.s; out.z = w.z + (-X * s + Q * c) * w.s; return out;
  }
  jointWorld(bone, out) { const r = this.J[bone]; return this.toWorld(bone, r[0], r[1], r[2], out); }

  // ---------- тряпичная кукла ----------
  /** imp: {x,y,z} начальная скорость; spin — раскрутка. */
  ragdoll(imp, grid, power = 1) {
    const N = ['pelvis', 'chest', 'head', 'uarmL', 'farmL', 'handL', 'uarmR', 'farmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'], id = {}; N.forEach((n, i) => (id[n] = i));
    const w = this.w, t = { x: 0, y: 0, z: 0 }, P = [], hy = this.J.head[1];
    N.forEach((n, i) => {
      this.jointWorld(n, t); const hgt = clamp((t.y - w.y) / (hy * w.s)), k = .45 + .85 * hgt, r = () => (Math.random() - .5) * 1.1 * power;
      const v = [(imp.x * k + r()), (imp.y || 0) * (.6 + .4 * hgt) + r() * .5, (imp.z * k + r())];
      P.push({ x: t.x, y: t.y, z: t.z, px: t.x - v[0] / 60, py: t.y - v[1] / 60, pz: t.z - v[2] / 60, r: (n === 'pelvis' || n === 'chest' ? .12 : n === 'head' ? .11 : .055) * w.s });
    });
    const C = [], d = (a, b) => Math.hypot(...[0, 1, 2].map(i => this.J[a][i] - this.J[b][i])) * w.s, st = (a, b, k = 1) => C.push([id[a], id[b], d(a, b), k]);
    const mn = (a, b, f) => C.push([id[a], id[b], d(a, b) * f, -1]);
    st('pelvis', 'chest'); st('chest', 'head'); st('pelvis', 'head', .25); st('uarmL', 'uarmR'); st('thighL', 'thighR');
    for (const s of ['L', 'R']) { const o = s === 'L' ? 'R' : 'L'; st('uarm' + s, 'farm' + s); st('farm' + s, 'hand' + s); st('thigh' + s, 'shin' + s); st('shin' + s, 'foot' + s); st('uarm' + s, 'chest'); st('thigh' + s, 'pelvis'); st('uarm' + s, 'pelvis'); st('uarm' + s, 'thigh' + o, .9); st('uarm' + s, 'head', .8); st('chest', 'thigh' + s, .9); mn('hand' + s, 'uarm' + s, .35); mn('foot' + s, 'thigh' + s, .45); mn('hand' + s, 'chest', .5); mn('shin' + s, 'chest', .45); mn('foot' + s, 'pelvis', .5); }
    mn('shinL', 'shinR', .7); mn('footL', 'footR', .6);
    for (const s of ['L', 'R']) this.wr[s].rel = mM(m3(), tr(this.rot[this.id['hand' + s]]), this.wr[s].m); // оружие остаётся в кулаке, как было
    this.rag = { P, C, id, t: 0, grid, yaw: w.yaw, acc: 0, s: w.s, y: w.y };
  }
  _ragUpdate(dt, st) {
    const R = this.rag, P = R.P; R.t += dt; if (R.t > 4) return; R.acc = Math.min(R.acc + dt, .05); const h = 1 / 60, gr = R.grid;
    while (R.acc >= h) {
      R.acc -= h; const dr = R.t < .4 ? .992 : .975;
      for (const p of P) {
        let vx = (p.x - p.px) * dr, vy = (p.y - p.py) * dr, vz = (p.z - p.pz) * dr; p.px = p.x; p.py = p.y; p.pz = p.z; p.x += vx; p.y += vy - 15.5 * h * h; p.z += vz;
      }
      for (let k = 0; k < 7; k++) {
        for (const [a, b, l, s] of R.C) {
          const A = P[a], B = P[b], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4; if (s < 0 && d >= l) continue;
          const e = (d - l) / d * .5 * (s < 0 ? .6 : s); A.x += dx * e; A.y += dy * e; A.z += dz * e; B.x -= dx * e; B.y -= dy * e; B.z -= dz * e;
        }
        for (const p of P) {
          const fl = gr && gr.floorY ? gr.floorY(p.x, p.z) : 0, gy = (fl < -.3 ? fl : 0) + p.r; if (gy - p.y > .35 && gr && gr.floorY && gr.floorY(p.px, p.pz) < -.3) { p.x = p.px; p.z = p.pz; } /* берег пруда: тело упирается в него, а не взлетает */ else if (p.y < gy) { p.y = gy; const f = .62; p.px = p.x - (p.x - p.px) * f; p.pz = p.z - (p.z - p.pz) * f; if (p.y - p.py < 0) p.py = p.y + (p.y - p.py) * .25; else if (p.y - p.py > .012) p.py = p.y - .012; /* подняло на ступень: это не толчок вверх */ }
          if (gr && gr.hard(Math.floor(p.x), Math.floor(p.z))) { if (!gr.hard(Math.floor(p.px), Math.floor(p.z))) { p.x = p.px; } else if (!gr.hard(Math.floor(p.x), Math.floor(p.pz))) { p.z = p.pz; } else { p.x = p.px; p.z = p.pz; } }
        }
      }
    }
    let m = 0; for (const p of P) m = Math.max(m, Math.abs(p.x - p.px) + Math.abs(p.y - p.py) + Math.abs(p.z - p.pz)); R.still = m < .007 ? (R.still || 0) + dt : 0; // сколько секунд тело уже лежит спокойно
    // восстановить кости из точек
    const w = this.w; w.x = st.x; w.z = st.z; w.yaw = R.yaw; const c = Math.cos(w.yaw), s = Math.sin(w.yaw), O = this.pos, Q = this.rot, id = this.id, sc = R.s;
    const L = n => { const p = P[R.id[n]], x = (p.x - w.x) / sc, z = (p.z - w.z) / sc; return [x * c - z * s, (p.y - w.y) / sc, x * s + z * c]; };
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], J = this.J, B = (d, p) => basis(m3(), nrm(Float64Array.from(d)), p), set = (n, p, m) => { const i = id[n]; O[i].set(p); Q[i].set(m); };
    const pe = L('pelvis'), ch = L('chest'), he = L('head'), tl = L('thighL'), tR = L('thighR'), ul = L('uarmL'), ur = L('uarmR');
    const up1 = sub(ch, pe), sd1 = sub(tl, tR), up2 = sub(he, ch), sd2 = sub(ul, ur), R1 = tr(B([0, 1, 0], [1, 0, 0]));
    set('pelvis', pe, mM(M2, B(up1, sd1), R1)); const mid = [0, 1, 2].map(i => lerp(pe[i], ch[i], (J.spine[1] - J.pelvis[1]) / (J.chest[1] - J.pelvis[1])));
    set('spine', mid, mM(M2, B(up1, [sd1[0] + sd2[0], sd1[1] + sd2[1], sd1[2] + sd2[2]]), R1)); set('chest', ch, mM(M2, B(up2, sd2), R1));
    const nk = [0, 1, 2].map(i => lerp(ch[i], he[i], (J.neck[1] - J.chest[1]) / (J.head[1] - J.chest[1]))); set('neck', nk, Q[id.chest]); set('head', he, Q[id.chest]); set('jaw', he, Q[id.chest]); { const i = id.jaw, h = id.head; mV(T1, Q[h], J.jaw[0] - J.head[0], J.jaw[1] - J.head[1], J.jaw[2] - J.head[2]); for (let q = 0; q < 3; q++) O[i][q] = O[h][q] + T1[q]; }
    for (const k of ['L', 'R']) {
      const a = L('uarm' + k), e = L('farm' + k), h = L('hand' + k), t = L('thigh' + k), n = L('shin' + k), f = L('foot' + k);
      const bend = (x, y, z, d) => { const q = sub(z, x), m = [0, 1, 2].map(i => y[i] - x[i] - q[i] * .5), l = Math.hypot(...m); return l > .02 ? m : d; };
      const cq = Q[id.chest], pq = Q[id.pelvis], pa = bend(a, e, h, [-cq[2], -cq[5], -cq[8]]), pl = bend(t, n, f, [pq[2], pq[5], pq[8]]);
      set('uarm' + k, a, mM(M2, B(sub(e, a), pa), this.B0['uarm' + k])); set('farm' + k, e, mM(M2, B(sub(h, e), pa), this.B0['farm' + k])); set('hand' + k, h, Q[id['farm' + k]]);
      set('thigh' + k, t, mM(M2, B(sub(n, t), pl), this.B0['thigh' + k])); set('shin' + k, n, mM(M2, B(sub(f, n), pl), this.B0['shin' + k])); set('foot' + k, f, Q[id['shin' + k]]);
    }
    for (const k of ['F', 'B', 'L', 'R']) { const i = id['sk' + k], j = id.pelvis, r = this.rest[i], q = this.rest[j]; Q[i].set(Q[k === 'F' || k === 'B' ? id.pelvis : id['thigh' + k]]); mV(T1, Q[j], r[0] - q[0], r[1] - q[1], r[2] - q[2]); for (let n = 0; n < 3; n++) O[i][n] = O[j][n] + T1[n]; }
    for (const k of ['L', 'R']) { const W = this.wr[k], h = id['hand' + k], a = this['ad' + k], e = .075 * (this.bs['hand' + k] || 1); mM(W.m, Q[h], W.rel); mV(T1, Q[h], a[0], a[1], a[2]); for (let q = 0; q < 3; q++) W.g[q] = O[h][q] + T1[q] * e; }
    if (id.fingA !== undefined) this._fingers(.5); this._out();
  }
}

/** Лёгкая ткань (плащ): сетка точек, верхний ряд закреплён на теле. */
export class Cloth {
  constructor(w, h, sx, sy) {
    this.w = w; this.h = h; const n = w * h; this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.sx = sx; this.sy = sy; this.init = false; this.pins = new Float32Array(w * 3); this.acc = 0; this.t = 0; this.floor = .03;
  }
  /** caps: [[ax,ay,az,bx,by,bz,r],…] в мире; ширина книзу шире на flare. */
  update(dt, caps, wind, flare = 1.4) {
    const { w, h, p, o, pins } = this, n = w * h;
    if (!this.init) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j * w + i) * 3; p[k] = pins[i * 3]; p[k + 1] = pins[i * 3 + 1] - j * this.sy; p[k + 2] = pins[i * 3 + 2]; } o.set(p); this.init = true; }
    this.acc = Math.min(this.acc + dt, .06); const H = 1 / 90;
    while (this.acc >= H) {
      this.acc -= H; this.t += H;
      for (let k = w; k < n; k++) { const i = k * 3, g = wob(this.t * 1.7 + p[i] * .6, 1) * .6 + .4; for (let a = 0; a < 3; a++) { const v = (p[i + a] - o[i + a]) * .985; o[i + a] = p[i + a]; p[i + a] += v; } p[i] += wind[0] * g * H * H; p[i + 1] += (-9.5 + wind[1]) * H * H; p[i + 2] += wind[2] * g * H * H; }
      for (let i = 0; i < w * 3; i++) { o[i] = p[i]; p[i] = pins[i]; }
      for (let it = 0; it < 4; it++) {
        const con = (a, b, l, wa, wb, k = 1) => { const A = a * 3, B = b * 3, dx = p[B] - p[A], dy = p[B + 1] - p[A + 1], dz = p[B + 2] - p[A + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5, e = (d - l) / d / (wa + wb || 1) * k; p[A] += dx * e * wa; p[A + 1] += dy * e * wa; p[A + 2] += dz * e * wa; p[B] -= dx * e * wb; p[B + 1] -= dy * e * wb; p[B + 2] -= dz * e * wb; };
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i, wa = j ? 1 : 0, f = lerp(1, flare, j / (h - 1)); if (j < h - 1) con(k, k + w, this.sy, wa, 1); if (i < w - 1 && j) con(k, k + 1, this.sx * f, wa, wa); if (j < h - 2) con(k, k + 2 * w, this.sy * 2, wa, 1, .25); if (this.flat && i < w - 2 && j) con(k, k + 2, this.sx * f * 2, 1, 1, .6); /* на лежащем ткань не сбивается гармошкой */ if (i < w - 1 && j < h - 1) { con(k, k + w + 1, Math.hypot(this.sx * f, this.sy), wa, 1, .4); con(k + 1, k + w, Math.hypot(this.sx * f, this.sy), wa, 1, .4); } }
        for (let k = w; k < n; k++) {
          const i = k * 3; for (const c of caps) { const bx = c[3] - c[0], by = c[4] - c[1], bz = c[5] - c[2], px = p[i] - c[0], py = p[i + 1] - c[1], pz = p[i + 2] - c[2], t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1e-6)), dx = px - bx * t, dy = py - by * t, dz = pz - bz * t, d2 = dx * dx + dy * dy + dz * dz; if (d2 < c[6] * c[6]) { const d = Math.sqrt(d2) || 1e-4, e = (c[6] - d) / d; p[i] += dx * e; p[i + 1] += dy * e; p[i + 2] += dz * e; } }
          { const f = this.floor + (k / w | 0) / h * .016 + k % w / w * .007; if (p[i + 1] < f) p[i + 1] = f; } /* слои сложенной ткани не лежат в одной плоскости */
          if (this.fwd) { // ткань не перелетает через плечи и не закрывает голову
            const c = k % w * 3, r = (k / w | 0) / h, top = pins[c + 1] - r * .10; if (p[i + 1] > top) { p[i + 1] = top; o[i + 1] = Math.max(o[i + 1], top); }
            const f = this.fwd, q = (p[i] - pins[c]) * f[0] + (p[i + 2] - pins[c + 2]) * f[1] - (.02 + r * .34); if (q > 0) { p[i] -= f[0] * q; p[i + 2] -= f[1] * q; }
          }
        }
      }
    }
  }
}
