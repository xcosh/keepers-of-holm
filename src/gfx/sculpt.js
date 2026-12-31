// Лепка существ: тело описывается простыми объёмами (капсулы, эллипсоиды, пластины), которые
// плавно сливаются, как глина. Из поля расстояний получаем сетку с нормалями, затенением
// складок и весами костей.
import * as THREE from 'three';
import { clamp, lerp } from '../core/util.js';
import { mergeGeometries } from './merge.js';
import { simplify } from './simplify.js';

// плавное слияние форм: Inigo Quilez, лицензия MIT, https://iquilezles.org/articles/smin/
const smin = (a, b, k) => { if (k <= 0) return a < b ? a : b; const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const smax = (a, b, k) => -smin(-a, -b, k);

// Дешёвый трёхмерный шум для неровностей
const h3 = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let u = x - X, v = y - Y, w = z - Z;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h3(X, Y, Z), h3(X + 1, Y, Z), u), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v), l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v), w);
}

const rotM = r => { // обратный поворот (транспонированная матрица Эйлера XYZ)
  const e = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')).elements;
  return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]];
};

/** Список треугольников из двух частей: сначала сама сетка, за ней грубая — для тени. */
export function split(geo, main, low) { geo.userData.main = [0, main]; geo.userData.low = [main, low]; geo.setDrawRange(0, main); }

const KEEP = new Map(); // готовые части фигур: голова в этом шлеме, кисти в этих перчатках…
const SHADE = .07, SLIM = .025, GRAIN = .042; // деталь уже первого или тоньше второго (по радиусу) в тени не разглядеть; третье — клетка грубой копии
export class Sculpt {
  /** joints: {имя: [x,y,z]} — порядок задаёт номера костей. */
  constructor(joints) {
    this.names = Object.keys(joints); this.joints = joints;
    this.idx = {}; this.names.forEach((n, i) => (this.idx[n] = i));
    this.prims = []; this.lo = [9, 9, 9]; this.hi = [-9, -9, -9];
    this.mats = {}; this.tone = false; this.beads = []; this.grads = []; this.carves = []; this.off = {}; this.bend = null; // off: сдвиг всех деталей кости (например, опустить голову); tone: отдельные детали красятся теми же переходами цвета, что и лепка
  }
  /** Материал: цвет (линейный), шероховатость, металл, свечение, фактура. */
  mat(name, c, rough = .8, metal = 0, glow = 0, detail = .6) { this.mats[name] = { c, rough, metal, glow, detail, name }; return this; }

  /** Переход цвета (яркость сохраняется): по высоте y0→y1 либо, при limb, от туловища к кистям и стопам. */
  grad(c, { k = .5, y0 = 0, y1 = 1.8, limb = false, m = null, dark = 1 } = {}) { const l = c[0] * .3 + c[1] * .55 + c[2] * .15 || 1; this.grads.push({ c: c.map(v => v / l), k, y0, y1, limb, m: m && new Set(m), dark }); return this; }
  _tint(name, x, y, z, col, o) {
    const J = this.joints; for (const g of this.grads) {
      if (g.m && !g.m.has(name)) continue; let t; const ss = (a, b, v) => { const q = clamp((v - a) / (b - a)); return q * q * (3 - 2 * q); };
      if (g.limb) { const A = J.uarmL, H = J.handL, S = J.shinL, F = J.footL; t = Math.max(A && H ? ss(A[0] + .05, H[0], Math.abs(x)) : 0, S && F && Math.abs(x) < (A ? A[0] + .1 : 9) ? ss(S[1] + .16, F[1], y) : 0); } else t = ss(g.y0, g.y1, y);
      t *= g.k; if (t <= 0) continue; const l = (col[o] * .3 + col[o + 1] * .55 + col[o + 2] * .15) * (1 + (g.dark - 1) * t); for (let i = 0; i < 3; i++) col[o + i] += (g.c[i] * l - col[o + i]) * t;
    }
  }
  _push(bone, f, mat, o, cx, cy, cz, rad) {
    const p = { b: this.idx[bone] ?? 0, f, m: this.mats[mat], op: o.op || '+', k: o.k ?? .03, rigid: !!o.rigid, pr: o.pr || 0, slop: o.slop || 1 };
    if (!p.m && p.op !== '-') throw new Error('нет материала ' + mat);
    if (this.idx[bone] === undefined && p.op === '+') throw new Error('нет кости ' + bone);
    // собственные срезы и оболочка
    if (o.shell) { const t = o.shell, g = f; p.f = (x, y, z) => Math.abs(g(x, y, z)) - t; }
    if (o.fold) { const g = p.f, h = o.fold; p.f = (x, y, z) => g(x, y, z) + h(x, y, z); p.slop = 1.5; } // складки: насколько ткань уходит внутрь в этой точке
    if (o.cut) { const g = p.f, cuts = o.cut; p.f = (x, y, z) => { let d = g(x, y, z); for (const c of cuts) d = Math.max(d, c[0] * x + c[1] * y + c[2] * z - c[3]); return d; }; }
    if (o.clip) { const g = p.f, c = o.clip; p.f = (x, y, z) => { const d = g(x, y, z), e = c(x, y, z); return e > d ? e : d; }; } // срез любой формы: деталь остаётся там, где clip ≤ 0
    if (o.wave) { const g = p.f, [a, fr] = o.wave; p.f = (x, y, z) => g(x, y, z) + a * (noise3(x * fr, y * fr, z * fr) - .5); p.slop = 1.4; }
    const sh = this.off[bone]; if (sh) { const g = p.f, [a, b, c] = sh; p.f = (x, y, z) => g(x - a, y - b, z - c); cx += a; cy += b; cz += c; /* границы лепки сдвигаются вместе с деталью, иначе её край срезало бы */ }
    p.bone = bone; p.lo = [cx - rad, cy - rad, cz - rad]; p.hi = [cx + rad, cy + rad, cz + rad]; this.prims.push(p);
    if (p.op === '+') { this._grow([cx, cy, cz], rad); }
    return this;
  }
  /** Капсула с двумя радиусами. */
  cap(bone, a, b, r1, r2, mat, o = {}) {
    const [ax, ay, az] = a, bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az, l2 = bx * bx + by * by + bz * bz || 1e-9;
    const sx = o.flat ? 1 / o.flat[0] : 1, sz = o.flat ? 1 / o.flat[1] : 1, ms = Math.min(1 / sx, 1 / sz); // сплющивание по x/z
    const f = (x, y, z) => {
      const px = (x - ax) * 1, py = y - ay, pz = (z - az) * 1;
      let h = (px * bx + py * by + pz * bz) / l2; h = h < 0 ? 0 : h > 1 ? 1 : h;
      const dx = (px - bx * h) * sx, dy = py - by * h, dz = (pz - bz * h) * sz;
      return (Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * h)) * ms;
    };
    const r = Math.max(r1, r2) * Math.max(1, 1 / sx, 1 / sz);
    this._push(bone, f, mat, o, ax, ay, az, r); const p = this.prims[this.prims.length - 1], sh = this.off[bone], e = sh ? b.map((v, i) => v + sh[i]) : b; for (let i = 0; i < 3; i++) { p.lo[i] = Math.min(p.lo[i], e[i] - r); p.hi[i] = Math.max(p.hi[i], e[i] + r); } if (p.op === '+') this._grow(e, r); return this;
  }
  _grow(c, r) { for (let i = 0; i < 3; i++) { this.lo[i] = Math.min(this.lo[i], c[i] - r); this.hi[i] = Math.max(this.hi[i], c[i] + r); } }
  _local(c, rot, g) {
    const [cx, cy, cz] = c; if (!rot) return (x, y, z) => g(x - cx, y - cy, z - cz);
    const m = rotM(rot);
    return (x, y, z) => { x -= cx; y -= cy; z -= cz; return g(m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z); };
  }
  ell(bone, c, r, mat, o = {}) {
    const [a, b, d] = r, ia = 1 / a, ib = 1 / b, id = 1 / d, mn = Math.min(a, b, d);
    const g = (x, y, z) => {
      const qx = x * ia, qy = y * ib, qz = z * id, k0 = Math.sqrt(qx * qx + qy * qy + qz * qz);
      if (k0 < 1e-5) return -mn;
      const sx = qx * ia, sy = qy * ib, sz = qz * id; return k0 * (k0 - 1) / Math.sqrt(sx * sx + sy * sy + sz * sz);
    };
    return this._push(bone, this._local(c, o.rot, g), mat, { slop: 1.7, ...o }, c[0], c[1], c[2], Math.max(a, b, d));
  }
  /** Скруглённый брусок; taper сужает кверху. */
  box(bone, c, h, mat, o = {}) {
    const rd = o.r ?? .012, tp = o.taper || 0;
    const g = (x, y, z) => {
      const s = tp ? 1 - tp * clamp((y / h[1]) * .5 + .5) : 1;
      const qx = Math.abs(x) - (h[0] * s - rd), qy = Math.abs(y) - (h[1] - rd), qz = Math.abs(z) - (h[2] * s - rd);
      const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0;
      return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - rd;
    };
    return this._push(bone, this._local(c, o.rot, g), mat, o, c[0], c[1], c[2], Math.hypot(...h));
  }
  /** Цилиндр/усечённый конус вдоль местной оси y. */
  cyl(bone, c, r1, r2, hh, mat, o = {}) {
    const rd = o.r ?? .008;
    const g = (x, y, z) => {
      const t = clamp(y / hh * .5 + .5), q = Math.sqrt(x * x + z * z) - (r1 + (r2 - r1) * t - rd), w = Math.abs(y) - (hh - rd);
      const a = q > 0 ? q : 0, b = w > 0 ? w : 0; return Math.sqrt(a * a + b * b) + Math.min(Math.max(q, w), 0) - rd;
    };
    return this._push(bone, this._local(c, o.rot, g), mat, { slop: 1.3, ...o }, c[0], c[1], c[2], Math.hypot(Math.max(r1, r2), hh));
  }
  tor(bone, c, R, r, mat, o = {}) {
    const ex = o.sx || 1;
    const g = (x, y, z) => { const q = Math.sqrt((x / ex) ** 2 + z * z) - R; return Math.sqrt(q * q + y * y) - r; };
    return this._push(bone, this._local(c, o.rot, g), mat, { slop: 1.3, ...o }, c[0], c[1], c[2], (R + r) * Math.max(1, ex));
  }
  /** Чёткая бусина отдельной сеткой: глаза, самоцветы. Мелочь меньше шага лепки иначе расплывается. */
  /** Гладкие детали отдельной сеткой, край у них ровный: ring — обруч (R и толщина r, sx сужает вбок), rod — пруток, сходящийся от ra к rb. */
  ring(bone, c, R, r, mat, { rot = null, sx = 1, seg = 28, tube = 7, flat = null } = {}) { const g = new THREE.TorusGeometry(R, r, tube, seg); if (flat) { /* ремень: тонкий вширь, высокий вверх */ const A = g.attributes.position; for (let i = 0; i < A.count; i++) { const x = A.getX(i), y = A.getY(i), l = Math.hypot(x, y), q = (R + (l - R) * flat[0]) / l; A.setXYZ(i, x * q, y * q, A.getZ(i) * flat[1]); } g.computeVertexNormals(); } g.rotateX(Math.PI / 2).scale(sx, 1, 1); if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot, 'YXZ'))); return this._part(bone, g, c, mat, r < SLIM); }
  rod(bone, a, b, ra, rb, mat, { seg = 8, flat = null } = {}) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(), P = []; for (let i = 0; i <= 3; i++) { const t = -Math.PI / 2 + i / 3 * Math.PI / 2; P.push(new THREE.Vector2(Math.max(1e-4, Math.cos(t) * ra), Math.sin(t) * ra)); } for (let i = 0; i <= 3; i++) { const t = i / 3 * Math.PI / 2; P.push(new THREE.Vector2(Math.max(1e-4, Math.cos(t) * rb), l + Math.sin(t) * rb)); }
    const g = new THREE.LatheGeometry(P, seg); if (flat) g.scale(flat[0], 1, flat[1]); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return this._part(bone, g, a, mat, Math.max(ra, rb) < SLIM);
  }
  /** Гладкая трубка по точкам: кант, ремень, ворот. flat — толщина наружу от оси тела и ширина поперёк; loop — концы сходятся. */
  wire(bone, P, ra, rb, mat, { tube = 6, loop = false, flat = [1, 1], rad = null } = {}) { // rad: своя толщина в каждой точке
    const n = P.length, pos = [], nor = [], I = [], D = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], U = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }; let rows = 0;
    const row = (c, T, r, e) => { const O = Math.hypot(c[0], c[2]) > 1e-4 ? [c[0], 0, c[2]] : [0, 0, 1], q = D(O, T), N0 = O.map((v, i) => v - T[i] * q), N = U(Math.hypot(...N0) > 1e-4 ? N0 : X(T, [1, 0, 0])), B = X(T, N); for (let j = 0; j < tube; j++) { const a = j / tube * Math.PI * 2, u = Math.cos(a), w = Math.sin(a); for (let i = 0; i < 3; i++) { pos.push(c[i] + (N[i] * u * flat[0] + B[i] * w * flat[1]) * r); } nor.push(...U([0, 1, 2].map(i => T[i] * e + N[i] * u / flat[0] + B[i] * w / flat[1]))); } rows++; };
    P.forEach((c, i) => { const a = P[loop ? (i + n - 1) % n : Math.max(0, i - 1)], b = P[loop ? (i + 1) % n : Math.min(n - 1, i + 1)], T = U(b.map((v, j) => v - a[j])), r = rad ? rad[i] : loop ? ra : lerp(ra, rb, i / (n - 1)), end = (k, d) => row(c.map((v, j) => v + T[j] * r * flat[0] * d), T, r * k, d * 1.6); if (!loop && !i) { end(.02, -1); end(.72, -.70); } row(c, T, r, 0); if (!loop && i === n - 1) { end(.72, .70); end(.02, 1); } });
    for (let i = 0; i < (loop ? rows : rows - 1); i++) for (let j = 0; j < tube; j++) { const a = i * tube + j, b = i * tube + (j + 1) % tube, q = (i + 1) % rows * tube, c = q + j, d = q + (j + 1) % tube; I.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(I); return this._part(bone, g, [0, 0, 0], mat, Math.max(...(rad || [ra, rb])) < SLIM);
  }
  /** Пластина из колец: R — снизу вверх [y, rx, rz, cx, cz]; dir — куда смотрит её ось, warp — поправка точки. */
  loft(bone, c, R, mat, { seg = 20, rot = null, dir = null, warp = null } = {}) {
    const P = [], I = []; R.forEach(([y, rx, rz, cx = 0, cz = 0], i) => { for (let j = 0; j < seg; j++) { const f = j / seg * Math.PI * 2, q = [cx + rx * Math.sin(f), y, cz + rz * Math.cos(f)]; P.push(...(warp ? warp(q) : q)); if (i) { const o = (i - 1) * seg, a = o + j, b = o + (j + 1) % seg; I.push(a, b, a + seg, b, b + seg, a + seg); } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); if (dir) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize())); if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot, 'YXZ'))); return this._part(bone, g, c, mat);
  }
  /** Ткань по рядам точек R (сверху вниз, все ряды одной длины); back — изнанка: видна с другой стороны. */
  sheet(bone, R, mat, { back = false } = {}) {
    const w = R[0].length, I = []; for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; if (back) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(R.flat(2), 3)); g.setIndex(I); g.computeVertexNormals(); return this._part(bone, g, [0, 0, 0], mat);
  }
  /** Часть скорлупы эллипсоида от угла a0 до a1, считая от макушки; края завёрнуты. */
  shell(bone, c, [rx, ry, rz], mat, { a0 = 0, a1 = 1.7, e = .0045, seg = 24, n = 8, ...o } = {}) {
    const at = a => [Math.cos(a) * ry, Math.sin(a) * rx, Math.sin(a) * rz], [y1, x1, z1] = at(a1), k = Math.cos(a1) < -.3 ? -1 : 0, R = [[y1 + e * 3, x1 * .45, z1 * .45], [y1 + e, x1 - e * 3, z1 - e * 3], [y1 - e * .5, x1 - e * 1.8, z1 - e * 1.8], [y1 - e * .8, x1, z1], [y1 + e * .2, x1 + e * .9, z1 + e * .9], [y1 + e * 1.5, x1 + e * (.6 - k * .8), z1 + e * (.6 - k * .8)]];
    for (let i = 1; i <= n; i++) { const a = lerp(a1, a0, i / n); R.push(at(Math.max(a, .001))); } if (a0 > .1) { const [y, x, z] = at(a0); R.push([y - e, x - e * 3, z - e * 3]); } return this.loft(bone, c, R, mat, { seg, ...o });
  }
  /** Брусок со скруглёнными рёбрами: полы, набедренники. */
  slab(bone, c, h, r, mat, { rot = null } = {}) {
    const g = new THREE.BoxGeometry(2, 2, 2, 4, 4, 4), p = g.attributes.position, n = g.attributes.normal, T = v => { const a = Math.abs(v), s = Math.sign(v); return a < .25 ? 0 : a < .75 ? s * 1 : s * 2; }; g.deleteAttribute('uv'); // ступени по каждой оси: край, скругление, середина
    for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)].map((t, k) => { const q = T(t); return q === 0 ? 0 : Math.abs(q) === 1 ? Math.sign(q) * (h[k] - r) : Math.sign(q) * h[k]; }), q = v.map((t, k) => Math.max(-(h[k] - r), Math.min(h[k] - r, t))), d = v.map((t, k) => t - q[k]), l = Math.hypot(...d) || 1; p.setXYZ(i, q[0] + d[0] / l * r, q[1] + d[1] / l * r, q[2] + d[2] / l * r); n.setXYZ(i, d[0] / l, d[1] / l, d[2] / l); }
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot, 'YXZ'))); return this._part(bone, g, c, mat);
  }
  _part(bone, g, c, mat, thin = false) { const sh = this.off[bone] || [0, 0, 0], B = this.bend; let w = null; if (B) { const P = g.attributes.position; w = new Float32Array(P.count); for (let i = 0; i < w.length; i++) { const t = clamp((B[1] - P.getY(i) - c[1]) / (B[1] - B[2]), 0, 1); w[i] = t * t * (3 - 2 * t); } } g.translate(c[0] + sh[0], c[1] + sh[1], c[2] + sh[2]); this.beads.push({ b: this.idx[bone], m: this.mats[mat], g, w, b2: B ? this.idx[B[0]] : 0, t: this.tone, thin }); return this; } // bend [кость, y0, y1]: ниже y1 деталь идёт за этой костью, между ними гнётся
  bead(bone, c, r, mat, { rot = null, seg = 8 } = {}) { const sh = this.off[bone] || [0, 0, 0]; this.beads.push({ b: this.idx[bone], c: c.map((v, i) => v + sh[i]), r, m: this.mats[mat], rot, seg }); return this; }
  /** Рельеф: внутри рамки [x0, x1, y0, y1, z0] сетка делится мельче, и каждая точка сдвигается к +z. fn(x, y) → [высота, доля цвета tone, тень]. Поверхность остаётся одной, поэтому переход плавный. size(x, y) — длина рёбер. */
  relief(bone, box, tone, size, fn) { const [sx, sy, sz] = this.off[bone] || [0, 0, 0]; this.carves.push({ bone, tone, box: [box[0] + sx, box[1] + sx, box[2] + sy, box[3] + sy, box[4] + sz], size: (x, y) => size(x - sx, y - sy), fn: (x, y, z) => fn(x - sx, y - sy, z - sz) }); return this; }
  * _carve(q, { box: [x0, x1, y0, y1, z0], tone, size, fn }) { // hold — на сколько часто здесь нужны точки: упрощение сетки их не тронет
    const P = Array.from(q.pos), A = [['nor', 3], ['col', 3], ['aS', 4], ['si', 4], ['sw', 4]].map(([k, m]) => [k, m, Array.from(q[k])]), isIn = (x, y, z) => x > x0 && x < x1 && y > y0 && y < y1 && z > z0; let I = q.idx, n = q.N;
    for (let pass = 0, more = true; more && pass < 6; pass++) { // ребро делят обе его грани, поэтому щелей нет
      more = false; const C = new Map(), J = [], half = (a, b) => {
        const k = a < b ? a * 1e6 + b : b * 1e6 + a; let m = C.get(k); if (m !== undefined) return m; m = -1; const x = (P[a * 3] + P[b * 3]) / 2, y = (P[a * 3 + 1] + P[b * 3 + 1]) / 2, z = (P[a * 3 + 2] + P[b * 3 + 2]) / 2;
        if (isIn(x, y, z) && Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) > size(x, y)) { m = n++; more = true; P.push(x, y, z); for (const [key, w, L] of A) for (let i = 0; i < w; i++) L.push(key === 'si' || key === 'sw' ? L[a * w + i] : (L[a * w + i] + L[b * w + i]) / 2); }
        C.set(k, m); return m;
      };
      for (let i = 0; i < I.length; i += 3) {
        if (i % 9000 === 0) yield; let a = I[i], b = I[i + 1], c = I[i + 2], ab = half(a, b), bc = half(b, c), ca = half(c, a); const k = (ab >= 0) + (bc >= 0) + (ca >= 0); if (!k) { J.push(a, b, c); continue; }
        if (k === 3) { J.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); continue; } while (k === 1 ? ab < 0 : ca >= 0) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab]; // поворот до одного и того же случая
        if (k === 1) J.push(a, ab, c, ab, b, c); else J.push(ab, b, bc, a, ab, bc, a, bc, c);
      }
      I = J;
    }
    const N = A[0][2], col = A[1][2], e = .0004, hold = new Float32Array(n); if (q.hold) hold.set(q.hold); for (let v = 0; v < n; v++) { if (v % 1200 === 0) yield; const x = P[v * 3], y = P[v * 3 + 1]; if (!isIn(x, y, P[v * 3 + 2]) || N[v * 3 + 2] < .2) continue; const z = P[v * 3 + 2], nz = N[v * 3 + 2], sx = N[v * 3] / nz, sy = N[v * 3 + 1] / nz, [d, k, dark = 0] = fn(x, y, z), a = sx - (fn(x + e, y, z - e * sx)[0] - fn(x - e, y, z + e * sx)[0]) / (2 * e), b = sy - (fn(x, y + e, z - e * sy)[0] - fn(x, y - e, z + e * sy)[0]) / (2 * e), l = Math.hypot(a, b, 1); const s0 = size(x, y); hold[v] = Math.max(hold[v], (s0 < .004 ? 3 : 1.3) / s0); P[v * 3 + 2] += d; N[v * 3] = a / l; N[v * 3 + 1] = b / l; N[v * 3 + 2] = 1 / l; for (let i = 0; i < 3; i++) col[v * 3 + i] = (tone.to ? lerp(col[v * 3 + i], tone.to[i], k) : col[v * 3 + i] * (1 + (tone[i] - 1) * k)) * (1 - dark); }
    return { ...q, pos: P, nor: new Float32Array(N), col: new Float32Array(col), aS: new Float32Array(A[2][2]), si: new Uint8Array(A[3][2]), sw: new Float32Array(A[4][2]), idx: I, N: n, hold };
  }
  /** Повторить для левой (+x, суффикс L) и правой (−x, суффикс R) стороны. */
  sym(fn) { fn(1, 'L'); fn(-1, 'R'); return this; }

  /** Оставить только часть объёмов: так из фигуры героя получаются отдельные вещи. */
  only(fn) { this.prims = this.prims.filter(p => fn(p.bone, p.m?.name, p.op)); this.beads = this.beads.filter(b => fn(this.names[b.b], b.m.name, 'bead')); this.carves = this.carves.filter(c => fn(c.bone, 'skin', '+')); this.lo = [9, 9, 9]; this.hi = [-9, -9, -9]; for (const p of this.prims) if (p.op === '+') for (let i = 0; i < 3; i++) { this.lo[i] = Math.min(this.lo[i], p.lo[i]); this.hi[i] = Math.max(this.hi[i], p.hi[i]); } return this; }
  /** Построить сразу. */
  build(o) { const g = this.steps(o); let r; do r = g.next(); while (!r.done); return r.value; }
  /** То же по частям: между шагами можно рисовать кадры, и переодевание героя не вызывает рывка. */
  * steps({ fine = null, key = null, show = null, ...o } = {}) {
    if (!fine) return yield* this._steps(o); // fine: эти кости лепим мельче (лицо, кисти, ступни), остальное — обычным шагом
    // key — по нему часть запоминается: сменились сапоги — голову и кисти заново не лепим. show(сетка) — показать фигуру сразу, а упростить уже потом
    const L = [].concat(fine), all = new Set(L.flatMap(f => f.bones)), parts = [], lo = [9, 9, 9], hi = [-9, -9, -9], ball = () => new THREE.Sphere(new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + .4), join = () => { const g = mergeGeometries(parts.map(p => p.geo)); g.boundingSphere = ball(); return g; };
    const sub = fn => { const h = new Sculpt(this.joints); h.mats = this.mats; h.grads = this.grads; h.off = this.off; h.tone = this.tone; h.prims = this.prims; h.beads = this.beads; h.carves = this.carves; return h.only(fn); };
    for (const [fn, q] of [[b => !all.has(b), { key, ...o }], ...L.map(f => [b => f.bones.includes(b), { ...o, bump: 0, ...f }])]) {
      let p = q.key && KEEP.get(q.key); if (!p) { const s = sub(fn); if (!s.prims.some(p => p.op === '+')) continue; const r = yield* s._steps({ ...q, two: !!show }); p = { key: q.key, lo: s.lo, hi: s.hi, ...(r.thin ? r : { geo: r }) }; }
      parts.push(p); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.lo[i]); hi[i] = Math.max(hi[i], p.hi[i]); }
    }
    if (parts.some(p => p.thin)) { show(join()); for (const p of parts) if (p.thin) { const g = yield* p.thin(); p.geo.dispose(); p.geo = g; p.thin = null; } }
    const g = parts.length === 1 && !parts[0].key ? parts[0].geo : join(); for (const p of parts) if (p.key) { KEEP.delete(p.key); KEEP.set(p.key, p); if (KEEP.size > 24) KEEP.delete(KEEP.keys().next().value); } else if (p.geo !== g) p.geo.dispose(); return g;
  }
  * _steps({ voxel = .024, sigma = .028, bump = 0, bumpF = 14, skin = true, ao = 1, aoH = [.03, .07, .12], floorCut = false, lod = null, crisp = 0, two = false, tight = false } = {}) { // lod: [отклонение сетки, отклонение тени] в метрах
    const P = this.prims, pad = voxel * 3 + bump, B = 8;
    const lo = this.lo.map(v => v - pad), hi = this.hi.map(v => v + pad); if (floorCut) lo[1] = Math.max(lo[1], -voxel * 2);
    const nb = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / voxel / B)), n = nb.map(v => v * B + 1);
    const nx = n[0], nxy = n[0] * n[1], F = new Float32Array(n[0] * n[1] * n[2]).fill(1);
    const lists = new Array(nb[0] * nb[1] * nb[2]), R = Math.sqrt(3) * B * .5 * voxel, M = .13;
    const at = [0, 0, 0];
    const field = (L, x, y, z) => {
      let d = 1;
      for (let i = 0; i < L.length; i++) {
        const p = L[i];
        if (p.op === '+') { const e = p.f(x, y, z); d = smin(d, e, p.k); }
        else if (p.op === '-') { const e = p.f(x, y, z); d = smax(d, -e, p.k); }
        else if (p.op === '&') { const e = p.f(x, y, z); d = smax(d, e, p.k); }
      }
      if (bump && d < .1) d += (noise3(x * bumpF, y * bumpF, z * bumpF) - .5) * bump;
      return d;
    };
    this.field = field;
    // 1. грубые блоки: оставляем только те объёмы, что могут влиять
    for (let bz = 0; bz < nb[2]; bz++) for (let by = 0; by < nb[1]; by++) { for (let bx = 0; bx < nb[0]; bx++) { yield;
      at[0] = lo[0] + (bx + .5) * B * voxel; at[1] = lo[1] + (by + .5) * B * voxel; at[2] = lo[2] + (bz + .5) * B * voxel;
      const L = [], T = tight ? [] : L; let solid = false, near = false; // T: только те, что достают до поверхности в этом блоке
      for (const p of P) {
        const d = p.f(at[0], at[1], at[2]);
        if (p.op === '&' || d < (R + M) * p.slop + p.k) { L.push(p); if (tight && (p.op === '&' || d < (R + voxel * 3) * p.slop + p.k)) T.push(p); if (p.op === '+') { solid = true; if (d < R * p.slop + p.k + bump) near = true; } }
      }
      const li = bx + nb[0] * (by + nb[1] * bz); lists[li] = L;
      if (!solid || !near) continue;
      if (field(L, at[0], at[1], at[2]) < -R * 1.8) { // глубоко внутри
        for (let k = 0; k <= B; k++) for (let j = 0; j <= B; j++) for (let i = 0; i <= B; i++) F[bx * B + i + nx * (by * B + j) + nxy * (bz * B + k)] = -1;
        continue;
      }
      for (let k = 0; k <= B; k++) for (let j = 0; j <= B; j++) {
        const o = nx * (by * B + j) + nxy * (bz * B + k), y = lo[1] + (by * B + j) * voxel, z = lo[2] + (bz * B + k) * voxel;
        for (let i = 0; i <= B; i++) F[bx * B + i + o] = field(T, lo[0] + (bx * B + i) * voxel, y, z);
      }
    } }
    // 2. сетка (surface nets)
    const vid = new Int32Array(F.length).fill(-1), pos = [], idx = [], lst = [];
    const cx = n[0] - 1, cy = n[1] - 1, cz = n[2] - 1, off = [0, 1, nx, nx + 1, nxy, nxy + 1, nxy + nx, nxy + nx + 1];
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const g = new Float32Array(8);
    for (let k = 0; k < cz; k++) { if (k % 2 === 0) yield; for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
      const o = i + nx * j + nxy * k; let s = 0;
      for (let q = 0; q < 8; q++) { g[q] = F[o + off[q]]; if (g[q] < 0) s++; }
      if (s === 0 || s === 8) continue;
      let sx = 0, sy = 0, sz = 0, c = 0;
      for (const [a, b] of E) {
        if ((g[a] < 0) === (g[b] < 0)) continue;
        const t = g[a] / (g[a] - g[b]);
        sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; c++;
      }
      vid[o] = pos.length / 3; pos.push(lo[0] + (i + sx / c) * voxel, lo[1] + (j + sy / c) * voxel, lo[2] + (k + sz / c) * voxel);
      lst.push(lists[Math.floor(i / B) + nb[0] * (Math.floor(j / B) + nb[1] * Math.floor(k / B))]);
    } }
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, c, d, b); else idx.push(a, b, c, c, b, d); };
    for (let k = 1; k < cz; k++) { if (k % 8 === 0) yield; for (let j = 1; j < cy; j++) for (let i = 1; i < cx; i++) {
      const o = i + nx * j + nxy * k, a = F[o] < 0;
      if (a !== F[o + 1] < 0) quad(vid[o - nx - nxy], vid[o - nxy], vid[o - nx], vid[o], !a);
      if (a !== F[o + nx] < 0) quad(vid[o - 1 - nxy], vid[o - 1], vid[o - nxy], vid[o], !a);
      if (a !== F[o + nxy] < 0) quad(vid[o - 1 - nx], vid[o - nx], vid[o - 1], vid[o], !a);
    } }
    // 3. нормали, затенение складок, материал и кости
    const N = pos.length / 3, nor = new Float32Array(N * 3), col = new Float32Array(N * 3), aS = new Float32Array(N * 4);
    const si = new Uint8Array(N * 4), sw = new Float32Array(N * 4), nBones = this.names.length, W = new Float32Array(nBones), e = voxel * .6, cP = [], cD = [];
    for (let v = 0; v < N; v++) {
      if (v % 48 === 0) yield; const L = lst[v]; let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
      let gx = field(L, x + e, y, z) - field(L, x - e, y, z), gy = field(L, x, y + e, z) - field(L, x, y - e, z), gz = field(L, x, y, z + e) - field(L, x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
      const d0 = clamp(field(L, x, y, z), -voxel, voxel); x -= gx * d0; y -= gy * d0; z -= gz * d0; // притянуть к поверхности
      pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; nor[v * 3] = gx; nor[v * 3 + 1] = gy; nor[v * 3 + 2] = gz;
      let oc = 0; if (ao) { for (const h of aoH) oc += Math.max(0, h - field(L, x + gx * h, y + gy * h, z + gz * h)) / h; oc = clamp(1 - oc * .36 * ao, .16, 1); } else oc = 1;
      let best = null, bd = 9, rig = null; W.fill(0); let mn = 9;
      let cN = 0; for (const p of L) { // вырез отодвигает всё, что вылеплено до него: лицо в проёме шлема остаётся лицом
        if (p.op === '+') { const d = p.f(x, y, z); cP[cN] = p; cD[cN++] = d; if (d < mn) mn = d; } else if (p.op === '-') { const e = -p.f(x, y, z); for (let i = 0; i < cN; i++) if (cD[i] < e) cD[i] = e; }
      }
      for (let i = 0; i < cN; i++) { const q = cD[i] - cP[i].pr * .004; if (q < bd) { bd = q; best = cP[i]; } }
      let m = best ? best.m : null, over = false;
      for (const p of L) if (p.op === 'p' && p.f(x, y, z) < 0) { m = p.m; over = true; }
      m = m || P[0].m; if (best?.rigid) rig = best.b;
      col[v * 3] = m.c[0] * oc; col[v * 3 + 1] = m.c[1] * oc; col[v * 3 + 2] = m.c[2] * oc; let mix = 0, m2 = null;
      if (crisp && best && !over && m === best.m) { // граница с соседним материалом сглажена в пределах клетки: ни пятен, ни зубцов
        let n2 = null, b2 = 9; for (let i = 0; i < cN; i++) { const q = cD[i] - cP[i].pr * .004; if (cP[i].m !== m && q < b2) { b2 = q; n2 = cP[i]; } }
        if (n2 && b2 - bd < voxel * 2) { const h = (X, Y, Z) => n2.f(X, Y, Z) - best.f(X, Y, Z); let ax = h(x + e, y, z) - h(x - e, y, z), ay = h(x, y + e, z) - h(x, y - e, z), az = h(x, y, z + e) - h(x, y, z - e); const an = ax * gx + ay * gy + az * gz; ax -= an * gx; ay -= an * gy; az -= an * gz; const far = (b2 - bd) / Math.max(.15, Math.hypot(ax, ay, az) / (2 * e)); mix = .5 * clamp(1 - far / (voxel * .8), 0, 1); m2 = n2.m; }
        if (mix) for (let i = 0; i < 3; i++) col[v * 3 + i] = lerp(m.c[i], m2.c[i], mix) * oc;
      }
      if (this.grads.length && !m.glow) this._tint(m.name, x, y, z, col, v * 3);
      aS[v * 4] = m.rough; aS[v * 4 + 1] = m.metal; aS[v * 4 + 2] = m.glow; aS[v * 4 + 3] = m.detail; if (mix) { aS[v * 4] = lerp(m.rough, m2.rough, mix); aS[v * 4 + 1] = lerp(m.metal, m2.metal, mix); aS[v * 4 + 3] = lerp(m.detail, m2.detail, mix); }
      if (!skin) continue;
      if (rig !== null) { si[v * 4] = rig; sw[v * 4] = 1; continue; }
      for (const p of L) if (p.op === '+' && !p.rigid) W[p.b] = Math.max(W[p.b], Math.exp(-(p.f(x, y, z) - mn) / sigma));
      let sum = 0;
      for (let q = 0; q < 4; q++) { let bi = 0, bw = 0; for (let b = 0; b < nBones; b++) if (W[b] > bw) { bw = W[b]; bi = b; } if (bw < .02 && q) break; si[v * 4 + q] = bi; sw[v * 4 + q] = bw; W[bi] = 0; sum += bw; }
      if (sum > 0) for (let q = 0; q < 4; q++) sw[v * 4 + q] /= sum; else sw[v * 4] = 1;
    }
    let raw = { pos, nor, col, aS, si, sw, idx, N }; for (const c of this.carves) raw = yield* this._carve(raw, c); yield; const fin = q => (this.beads.length ? this._withBeads(q, lo, hi, skin) : this._geo(q.pos, q.nor, q.col, q.aS, q.si, q.sw, q.idx, q.N, lo, hi, skin, q.low)), thin = () => this._slim(raw, lod, crisp, fin);
    return !lod ? fin(raw) : two ? { geo: fin({ ...raw, idx: raw.idx.slice() }), thin } : yield* thin();
  }
  * _slim(raw, lod, crisp, fin) { return fin(this._thin(raw, yield* simplify(raw, lod, crisp))); }
  /** Оставить только точки, что нужны упрощённой сетке; грубая (для тени) пользуется ими же. */
  _thin(q, [main, low]) {
    const to = new Int32Array(q.N).fill(-1); let n = 0; const idx = Array.from(main, v => (to[v] < 0 ? (to[v] = n++) : to[v])), pick = (a, k) => { const r = new a.constructor(n * k); for (let v = 0; v < q.N; v++) if (to[v] >= 0) for (let i = 0; i < k; i++) r[to[v] * k + i] = a[v * k + i]; return r; };
    return { pos: pick(Float32Array.from(q.pos), 3), nor: pick(q.nor, 3), col: pick(q.col, 3), aS: pick(q.aS, 4), si: pick(q.si, 4), sw: pick(q.sw, 4), idx, low: Array.from(low, v => to[v]), N: n };
  }
  /** Видна ли отдельная деталь в тени: пластина, наплечник, капюшон — да; заклёпка, цепочка, прядь — нет. */
  _broad(b) { if (b.thin) return false; let s = b.r && b.r.map(v => v * 2); if (b.g) { b.g.computeBoundingBox(); const q = b.g.boundingBox; s = [q.max.x - q.min.x, q.max.y - q.min.y, q.max.z - q.min.z]; } return s.sort((x, y) => y - x)[1] >= SHADE; }
  /** Грубая копия детали для тени: на клетку одна точка, лишние треугольники схлопываются. */
  _shade(g, base, low) {
    const P = g.attributes.position, I = g.index.array, cell = new Map(), to = new Int32Array(P.count), seen = new Set(), at = v => Math.round(v / GRAIN) + 256;
    for (let i = 0; i < P.count; i++) { const k = (at(P.getX(i)) * 512 + at(P.getY(i))) * 512 + at(P.getZ(i)), o = cell.get(k); if (o === undefined) cell.set(k, to[i] = i); else to[i] = o; }
    for (let i = 0; i < I.length; i += 3) { const a = to[I[i]], b = to[I[i + 1]], c = to[I[i + 2]]; if (a === b || b === c || a === c) continue; const x = Math.min(a, b, c), z = Math.max(a, b, c), k = (x * 32768 + (a + b + c - x - z)) * 32768 + z; if (seen.has(k)) continue; seen.add(k); low.push(base + a, base + b, base + c); }
  }
  _withBeads(q, lo, hi, skin) {
    const P = Array.from(q.pos), A = { nor: Array.from(q.nor), col: Array.from(q.col), aS: Array.from(q.aS), si: Array.from(q.si), sw: Array.from(q.sw) }, I = q.idx, low = q.low ? Array.from(q.low) : null; let n = q.N;
    for (const b of this.beads) {
      const cast = low && this._broad(b);
      if (b.g) { const p = b.g.attributes.position, m = b.g.attributes.normal, base = n; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); const l = Math.hypot(m.getX(i), m.getY(i), m.getZ(i)) || 1; A.nor.push(m.getX(i) / l, m.getY(i) / l, m.getZ(i) / l); A.col.push(...b.m.c); if ((this.tone || b.t) && !b.m.glow) this._tint(b.m.name, p.getX(i), p.getY(i), p.getZ(i), A.col, A.col.length - 3); A.aS.push(b.m.rough, b.m.metal, b.m.glow, b.m.detail); if (b.w) { A.si.push(b.b, b.b2, 0, 0); A.sw.push(1 - b.w[i], b.w[i], 0, 0); } else { A.si.push(b.b, 0, 0, 0); A.sw.push(1, 0, 0, 0); } n++; } for (const i of b.g.index.array) I.push(base + i); if (cast) this._shade(b.g, base, low); continue; }
      const m = b.rot ? new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...b.rot, 'YXZ')) : null, v = new THREE.Vector3(), w = new THREE.Vector3(), H = Math.max(4, b.seg * .6 | 0), base = n;
      for (let j = 0; j <= H; j++) for (let i = 0; i <= b.seg; i++) {
        const t = j / H * Math.PI, f = i / b.seg * Math.PI * 2; v.set(Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)); w.set(v.x / b.r[0], v.y / b.r[1], v.z / b.r[2]).normalize(); v.set(v.x * b.r[0], v.y * b.r[1], v.z * b.r[2]); if (m) { v.applyMatrix4(m); w.applyMatrix4(m); }
        P.push(b.c[0] + v.x, b.c[1] + v.y, b.c[2] + v.z); A.nor.push(w.x, w.y, w.z); A.col.push(...b.m.c); if (this.tone && !b.m.glow) this._tint(b.m.name, b.c[0] + v.x, b.c[1] + v.y, b.c[2] + v.z, A.col, A.col.length - 3); A.aS.push(b.m.rough, b.m.metal, b.m.glow, b.m.detail); A.si.push(b.b, 0, 0, 0); A.sw.push(1, 0, 0, 0); n++;
      }
      for (let j = 0; j < H; j++) for (let i = 0; i < b.seg; i++) { const a = base + j * (b.seg + 1) + i, c = a + b.seg + 1; I.push(a, a + 1, c, a + 1, c + 1, c); if (cast) low.push(a, a + 1, c, a + 1, c + 1, c); }
    }
    return this._geo(P, new Float32Array(A.nor), new Float32Array(A.col), new Float32Array(A.aS), new Uint8Array(A.si), new Float32Array(A.sw), I, n, lo, hi, skin, low);
  }
  _geo(pos, nor, col, aS, si, sw, idx, N, lo, hi, skin, low = null) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aS', new THREE.BufferAttribute(aS, 4));
    if (skin) { geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); }
    if (low) { const m = idx.length; idx = idx.concat(low); split(geo, m, low.length); }
    geo.setIndex(N > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + .4);
    return geo;
  }
}
