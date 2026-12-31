// Конструктор неподвижной геометрии: бруски со скосами, тела вращения, камни, кровли.
// Всё складывается в крупные куски по 16×16, чтобы рисовать сцену малым числом вызовов.
import * as THREE from 'three';
import { TAU, clamp, lerp, noise2, RNG } from '../core/util.js';

const V = new THREE.Vector3(), Nn = new THREE.Vector3(), NM = new THREE.Matrix3();

class Buf {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.l = []; this.i = []; }
  get count() { return this.p.length / 3; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aL', new THREE.Float32BufferAttribute(this.l, 4));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    return g;
  }
}

/** Разделить сетку на две с общими вершинами: треугольники, для которых far — нет и да. */
export function split(g, far) {
  const p = g.attributes.position.array, I = g.index.array, A = [[], []];
  for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; A[far(Math.min(p[a], p[b], p[c]), Math.min(p[a + 2], p[b + 2], p[c + 2]), Math.max(p[a], p[b], p[c]), Math.max(p[a + 2], p[b + 2], p[c + 2])) ? 1 : 0].push(I[i], I[i + 1], I[i + 2]); }
  if (!A[1].length) return [g]; if (!A[0].length) return [null, g];
  return A.map(L => { const q = new THREE.BufferGeometry(), B = new THREE.Box3(); for (const n in g.attributes) q.setAttribute(n, g.attributes[n]); q.setIndex(new THREE.BufferAttribute(new I.constructor(L), 1)); for (const i of L) B.expandByPoint(V.fromArray(p, i * 3)); q.boundingSphere = B.getBoundingSphere(new THREE.Sphere()); return q; });
}

/** Описание материала детали: слой текстуры, накладка (мох/снег), опускаемость, металл, оттенок, масштаб. */
export const M = (layer, o = {}) => ({ layer, over: o.over ?? .5, cut: o.cut ?? 0, metal: o.metal ?? 0, c: o.c || [1, 1, 1], uv: o.uv ?? .5, along: o.along, world: o.world, ao: o.ao ?? 0, glow: o.glow });

export class Kit {
  constructor(chunk = 16) { this.chunk = chunk; this.solid = new Map(); this.glow = new Map(); this.wall = null; /* отдельные куски для стен: включает splitWalls */ this.code = 0; /* метка высоких и низких стен, см. world/veil.js */ this.stack = []; this.m = new THREE.Matrix4(); this.rng = new RNG(7); this.shift = 0; }
  splitWalls() { this.wall = new Map(); return this; }
  /** Всё, что построит fn, получит метку code. */
  coded(code, fn) { const o = this.code; this.code = code; fn(this); this.code = o; return this; }
  // --- преобразования ---
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    this.stack.push(this.m.clone()); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
    const t = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s)); this.m.multiply(t); return this;
  }
  pop() { this.m = this.stack.pop(); return this; }
  with(args, fn) { this.push(...args); fn(this); this.pop(); return this; }

  _buf(mt, cx, cz) {
    const map = mt.glow ? this.glow : this.wall && (this.code || mt.cut) ? this.wall : this.solid, k = this.chunk ? `${Math.floor(cx / this.chunk)},${Math.floor(cz / this.chunk)}` : '0';
    let b = map.get(k); if (!b) map.set(k, b = new Buf()); return b;
  }
  /** Сырая сетка: точки, нормали, треугольники и правило развёртки (местные координаты). */
  mesh(P, N, I, mt, uvf) {
    const n = P.length / 3; let cx = 0, cz = 0; const wp = new Float64Array(n * 3); NM.getNormalMatrix(this.m);
    for (let k = 0; k < n; k++) { V.set(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]).applyMatrix4(this.m); wp[k * 3] = V.x; wp[k * 3 + 1] = V.y; wp[k * 3 + 2] = V.z; cx += V.x; cz += V.z; }
    const b = this._buf(mt, cx / n, cz / n), o = b.count, s = mt.uv, sh = mt.world ? 0 : (this.shift = (this.shift + .377) % 1), g = mt.glow || 0;
    for (let k = 0; k < n; k++) {
      const x = wp[k * 3], y = wp[k * 3 + 1], z = wp[k * 3 + 2]; b.p.push(x, y, z);
      Nn.set(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]); const nl = [Nn.x, Nn.y, Nn.z]; Nn.applyMatrix3(NM).normalize(); b.n.push(Nn.x, Nn.y, Nn.z);
      if (uvf) { const q = uvf(k); b.u.push(q[0] * s + sh, q[1] * s + sh); }
      else {
        const [px, py, pz, nx, ny, nz] = mt.world ? [x, y, z, Nn.x, Nn.y, Nn.z] : [P[k * 3], P[k * 3 + 1], P[k * 3 + 2], ...nl];
        const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz); let u, v;
        if (ay >= ax && ay >= az) { u = px; v = pz; if (mt.along === 'x') [u, v] = [pz, px]; } else if (ax >= az) { u = pz; v = py; if (mt.along === 'z') [u, v] = [py, pz]; } else { u = px; v = py; if (mt.along === 'x') [u, v] = [py, px]; }
        b.u.push(u * s + sh, v * s + sh);
      }
      const a = mt.ao ? lerp(1 - mt.ao, 1, clamp(y / .7)) : 1; b.c.push(mt.c[0] * a, mt.c[1] * a, mt.c[2] * a); b.l.push(mt.layer, mt.over, this.code || mt.cut, mt.glow ? g.flick || 0 : mt.metal);
    }
    const flip = this.m.determinant() < 0; for (let k = 0; k < I.length; k += 3) flip ? b.i.push(I[k] + o, I[k + 2] + o, I[k + 1] + o) : b.i.push(I[k] + o, I[k + 1] + o, I[k + 2] + o);
    return this;
  }
  /** Брусок со скошенными рёбрами, центр в начале координат (или base: стоит на полу). */
  box(w, h, d, mt, { bevel = .03, base = false, taper = 1 } = {}) {
    const H = [w / 2, h / 2, d / 2], b = Math.min(bevel, w * .45, h * .45, d * .45), P = [], N = [], I = [], id = (a, sx, sy, sz) => a * 8 + (sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0);
    for (let a = 0; a < 3; a++) for (let k = 0; k < 8; k++) {
      const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1], p = [0, 1, 2].map(i => s[i] * (i === a ? H[i] : H[i] - b)); const t = p[1] > 0 ? taper : 1;
      P.push(p[0] * t, p[1] + (base ? h / 2 : 0), p[2] * t); N.push(a === 0 ? s[0] : 0, a === 1 ? s[1] : 0, a === 2 ? s[2] : 0);
    }
    const tri = (i, j, k) => { // ориентация по нормалям
      const g = q => [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]], A = g(i), B = g(j), C = g(k), u = [0, 1, 2].map(q => B[q] - A[q]), v = [0, 1, 2].map(q => C[q] - A[q]);
      const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], n = [0, 1, 2].map(q => N[i * 3 + q] + N[j * 3 + q] + N[k * 3 + q]);
      c[0] * n[0] + c[1] * n[1] + c[2] * n[2] >= 0 ? I.push(i, j, k) : I.push(i, k, j);
    }, quad = (a, b2, c, d2) => { tri(a, b2, c); tri(a, c, d2); };
    for (const s of [-1, 1]) { quad(id(0, s, -1, -1), id(0, s, 1, -1), id(0, s, 1, 1), id(0, s, -1, 1)); quad(id(1, -1, s, -1), id(1, 1, s, -1), id(1, 1, s, 1), id(1, -1, s, 1)); quad(id(2, -1, -1, s), id(2, 1, -1, s), id(2, 1, 1, s), id(2, -1, 1, s)); }
    if (b > .001) {
      for (const s of [-1, 1]) for (const t of [-1, 1]) { quad(id(0, s, t, -1), id(0, s, t, 1), id(1, s, t, 1), id(1, s, t, -1)); quad(id(0, s, -1, t), id(0, s, 1, t), id(2, s, 1, t), id(2, s, -1, t)); quad(id(1, -1, s, t), id(1, 1, s, t), id(2, 1, s, t), id(2, -1, s, t)); }
      for (let k = 0; k < 8; k++) tri(k, 8 + k, 16 + k);
    }
    return this.mesh(P, N, I, mt);
  }
  /** Тело вращения по точкам [r, y]; резкие изломы разрезаются автоматически. */
  lathe(pr, seg, mt, { arc = TAU, sq = 0, crease = .7 } = {}) {
    const n = pr.length, nr = []; for (let i = 0; i < n - 1; i++) { const dx = pr[i + 1][0] - pr[i][0], dy = pr[i + 1][1] - pr[i][1], l = Math.hypot(dx, dy) || 1; nr.push([dy / l, -dx / l]); }
    const rows = []; let vv = 0;
    for (let i = 0; i < n - 1; i++) {
      const a = i > 0 && nr[i - 1][0] * nr[i][0] + nr[i - 1][1] * nr[i][1] > crease ? [(nr[i - 1][0] + nr[i][0]) / 2, (nr[i - 1][1] + nr[i][1]) / 2] : nr[i];
      const b = i < n - 2 && nr[i + 1][0] * nr[i][0] + nr[i + 1][1] * nr[i][1] > crease ? [(nr[i + 1][0] + nr[i][0]) / 2, (nr[i + 1][1] + nr[i][1]) / 2] : nr[i];
      const l = Math.hypot(pr[i + 1][0] - pr[i][0], pr[i + 1][1] - pr[i][1]); rows.push([pr[i], a, vv], [pr[i + 1], b, vv + l]); vv += l;
    }
    const P = [], N = [], I = [], UV = [], mr = Math.max(...pr.map(p => p[0]));
    for (const [p, m, v] of rows) for (let s = 0; s <= seg; s++) {
      const a = s / seg * arc; let c = Math.cos(a), z = Math.sin(a), k = 1; if (sq) k = 1 / Math.max(Math.abs(c), Math.abs(z)) * sq + (1 - sq);
      P.push(p[0] * c * k, p[1], p[0] * z * k); const l = Math.hypot(m[0], m[1]) || 1; N.push(m[0] / l * c, m[1] / l, m[0] / l * z); UV.push([a * mr, v]);
    }
    const w = seg + 1; for (let r = 0; r < rows.length; r += 2) for (let s = 0; s < seg; s++) { const a = r * w + s, b = a + 1, c = a + w, d = c + 1; I.push(a, c, b, b, c, d); }
    return this.mesh(P, N, I, mt, k => UV[k]);
  }
  cyl(r0, r1, h, seg, mt, { cap = true, bevel = .02 } = {}) {
    const b = Math.min(bevel, h * .3), pr = cap ? [[0, 0], [r0 - b, 0], [r0, b], [r1, h - b], [r1 - b, h], [0, h]] : [[r0, 0], [r1, h]]; return this.lathe(pr, seg, mt);
  }
  /** Камень: шар, помятый шумом, с гранями. */
  rock(r, mt, { seed = 0, sq = [1, 1, 1], rough = .45, det = 1 } = {}) {
    const g = new THREE.IcosahedronGeometry(1, det), a = g.attributes.position, P = [], N = [], I = [];
    for (let i = 0; i < a.count; i++) { V.fromBufferAttribute(a, i); const k = r * (1 - rough / 2 + rough * noise2(V.x * 1.6 + V.z * 1.1 + seed, V.y * 1.6 - V.z * .7 + seed * 2, 3)); P.push(V.x * k * sq[0], V.y * k * sq[1], V.z * k * sq[2]); I.push(i); }
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let i = 0; i < a.count; i += 3) { A.fromArray(P, i * 3); B.fromArray(P, i * 3 + 3); C.fromArray(P, i * 3 + 6); V.subVectors(B, A).cross(C.clone().sub(A)).normalize(); for (let q = 0; q < 3; q++) { const w = new THREE.Vector3().fromArray(P, (i + q) * 3).normalize().multiplyScalar(.55).add(V).normalize(); N.push(w.x, w.y, w.z); } }
    g.dispose(); return this.mesh(P, N, I, mt);
  }
  /** Двускатная крыша: ширина (поперёк конька), высота, длина. */
  gable(w, h, d, mt, { t = .12, over = .35, side = null } = {}) {
    const L = d / 2 + over, sl = Math.atan2(h, w / 2), len = Math.hypot(w / 2, h) + over;
    for (const s of [-1, 1]) this.with([s * (w / 4 + Math.cos(sl) * over / 2), h / 2 - Math.sin(sl) * over / 2, 0, 0, 0, -s * sl], k => k.slab(len, t, L * 2, mt, s));
    this.with([0, h + t * .35, 0], k => k.box(.2, .14, L * 2 + .06, { ...mt, c: mt.c.map(v => v * .8) }, { bevel: .04 }));
    if (side) for (const s of [-1, 1]) { const P = [-w / 2, 0, s * d / 2, w / 2, 0, s * d / 2, 0, h, s * d / 2], N = [0, 0, s, 0, 0, s, 0, 0, s]; this.mesh(P, N, s > 0 ? [0, 1, 2] : [0, 2, 1], side); }
    return this;
  }
  slab(len, t, w, mt, s) { // плоскость ската: v текстуры вниз по скату
    const H = [len / 2, t / 2, w / 2], P = [], N = [], I = [], UV = [];
    const face = (a, b, c, d, n, uv) => { const o = P.length / 3; for (const q of [a, b, c, d]) P.push(...q); for (let i = 0; i < 4; i++) N.push(...n); UV.push(...uv); I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const [x, y, z] = H; const u = [[z * 2, 0], [0, 0], [0, len], [z * 2, len]];
    const top = s > 0 ? u : [u[3], u[2], u[1], u[0]];
    face([-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z], [0, 1, 0], [[0, s > 0 ? len : 0], [0, s > 0 ? 0 : len], [z * 2, s > 0 ? 0 : len], [z * 2, s > 0 ? len : 0]]); void top;
    face([-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], [0, -1, 0], [[0, 0], [len, 0], [len, 1], [0, 1]]);
    face([x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z], [1, 0, 0], [[0, 0], [2 * z, 0], [2 * z, t], [0, t]]); face([-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z], [-1, 0, 0], [[0, 0], [2 * z, 0], [2 * z, t], [0, t]]);
    face([-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], [0, 0, 1], [[0, 0], [len, 0], [len, t], [0, t]]); face([x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z], [0, 0, -1], [[0, 0], [len, 0], [len, t], [0, t]]);
    return this.mesh(P, N, I, mt, k => UV[k]);
  }
  /** Профиль, протянутый вдоль оси x: точки [вынос по z, высота y]. */
  profile(pr, x0, x1, mt, { m0 = 0, m1 = 0, step = 1 } = {}) {
    const n = Math.max(1, Math.round((x1 - x0) / step)), P = [], N = [], I = [], UV = []; let vv = 0;
    for (let i = 0; i < pr.length - 1; i++) {
      const [z0, y0] = pr[i], [z1, y1] = pr[i + 1], dz = z1 - z0, dy = y1 - y0, l = Math.hypot(dz, dy) || 1, nz = dy / l, ny = -dz / l, o = P.length / 3;
      for (let k = 0; k <= n; k++) for (const [z, y, v] of [[z0, y0, vv], [z1, y1, vv + l]]) { const a = x0 + m0 * z, b = x1 + m1 * z, x = lerp(a, b, k / n); P.push(x, y, z); N.push(0, ny, nz); UV.push([x, mt.world ? (Math.abs(ny) > .8 ? z : y) : v]); }
      for (let k = 0; k < n; k++) { const a = o + k * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } vv += l;
    }
    return this.mesh(P, N, I, mt, mt.world ? undefined : k => UV[k]);
  }
  quad(a, b, c, d, n, mt, uv) { const P = [...a, ...b, ...c, ...d]; return this.mesh(P, [...n, ...n, ...n, ...n], [0, 1, 2, 0, 2, 3], mt, uv ? k => uv[k] : undefined); }
  /** Готовая геометрия (например, вылепленный череп). */
  add(geo, mt) {
    const p = geo.attributes.position.array, n = geo.attributes.normal.array, c = geo.attributes.color, I = geo.index ? geo.index.array : Array.from({ length: p.length / 3 }, (_, i) => i);
    const o = { ...mt }; const before = this._cnt(); this.mesh(p, n, I, o); if (c) { const b = this.last; void before; const st = b.count - p.length / 3; for (let i = 0; i < c.count; i++) { b.c[(st + i) * 3] *= c.array[i * 3]; b.c[(st + i) * 3 + 1] *= c.array[i * 3 + 1]; b.c[(st + i) * 3 + 2] *= c.array[i * 3 + 2]; } }
    return this;
  }
  _cnt() { return 0; }

  /** Готовые сетки. */
  /** dry = { mat, far(x0, z0, x1, z1) } — треугольники, что целиком далеко от воды, рисует своя, короткая программа. */
  build(matSolid, matGlow, { cast = true, wall = matSolid, dry = null } = {}) {
    const g = new THREE.Group();
    for (const [map, mat, sh] of [[this.solid, matSolid, cast], [this.wall || new Map(), wall, cast], [this.glow, matGlow, false]]) for (const b of map.values()) {
      const q = b.geometry(), two = dry && mat === matSolid ? split(q, dry.far) : [q]; two.forEach((q, i) => { if (!q) return; const m = new THREE.Mesh(q, i ? dry.mat : mat); m.castShadow = sh; m.receiveShadow = mat !== matGlow; m.matrixAutoUpdate = false; if (mat === matSolid && wall !== matSolid) m.renderOrder = 1; /* пол после стен: то, что за ними, видеокарта пропустит */ g.add(m); });
    }
    return g;
  }
  /** Одна геометрия (для отдельных предметов). */
  one(glow = false) { const b = (glow ? this.glow : this.solid).values().next().value; return b ? b.geometry() : null; }
}
const buf0 = Kit.prototype._buf; Kit.prototype._buf = function (...a) { return (this.last = buf0.apply(this, a)); };
