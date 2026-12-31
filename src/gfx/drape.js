// Волосы, подолы и плащи боссов: цепочки точек тянутся за телом с запаздыванием.
// Каждая точка — затухающая пружина к своему месту, поэтому ткань плывёт плавно и не дёргается.
import * as THREE from 'three';
import { TAU, clamp, lerp } from '../core/util.js';

const T = { x: 0, y: 0, z: 0 };
export class Chains {
  /** roots: [{ b: кость, p: точка в покое, L: длина звена, d0(u), d1(u): куда смотрит звено (вправо, вверх, вперёд), ph }]; n — точек в цепочке.
   *  w — упругость у корня и на конце; core — шары, в которые ткань не заходит: [кость, x, y, z, r]; cover — такие же шары только для рисования: см. Sheet. */
  constructor(roots, n, { w = [16, 6], sway = .1, f = 1.1, yaw = 'pelvis', core = [], cover = null, floor = .03, carry = .6 } = {}) {
    this.R = roots; this.m = roots.length; this.n = n; const N = this.N = this.m * n; this.p = new Float32Array(N * 3); this.v = new Float32Array(N * 3); this.a = new Float32Array(this.m * 3); this.b = new Float32Array(this.m * 3); this.c = core.map(() => new Float32Array(4)); this.o = { w, sway, f, yaw, core, cover, floor, carry }; this.ok = false; this.t = Math.random() * 50; this.lift = 0;
    const D = f0 => { const q = new Float32Array(N * 3); roots.forEach((r, i) => { for (let j = 1; j < n; j++) { const d = (r[f0] || r.d0)((j - 1) / (n - 2)), l = Math.hypot(...d) || 1; for (let k = 0; k < 3; k++) q[(i * n + j) * 3 + k] = d[k] / l; } }); return q; }; this.D0 = D('d0'); this.D1 = D('d1');
  }
  update(dt, body) {
    const { p, v, a, b, m, n, o, D0, D1 } = this, r = body.rig, s = r.w.s, q = r.rot[r.id[o.yaw]], yaw = Math.atan2(q[2], q[8]) + r.w.yaw, cy = Math.cos(yaw), sy = Math.sin(yaw), k1 = clamp(this.lift, 0, 1); a.set(b);
    this.R.forEach((e, i) => { r.toWorld(e.b, e.p[0], e.p[1], e.p[2], T); b[i * 3] = T.x; b[i * 3 + 1] = T.y; b[i * 3 + 2] = T.z; }); o.core.forEach((e, i) => { r.toWorld(e[0], e[1], e[2], e[3], T); this.c[i].set([T.x, T.y, T.z, e[4] * s]); });
    const far = !this.ok || Math.hypot(b[0] - a[0], b[2] - a[2]) > 1.2 * s; if (far) { a.set(b); v.fill(0); } else { const dx = (b[0] - a[0]) * o.carry, dy = (b[1] - a[1]) * (b[1] < a[1] ? Math.max(.88, o.carry) : o.carry), /* в падении ткань вздувается, а не встаёт дыбом */ dz = (b[2] - a[2]) * o.carry; for (let i = 0; i < this.N; i++) { p[i * 3] += dx; p[i * 3 + 1] += dy; p[i * 3 + 2] += dz; } } const dir = (i, j, out) => { const e = (i * n + j) * 3, u = j / (n - 1), t = this.t, ph = this.R[i].ph || 0, w = o.sway * u; let x = D0[e] + (D1[e] - D0[e]) * k1, y = D0[e + 1] + (D1[e + 1] - D0[e + 1]) * k1, z = D0[e + 2] + (D1[e + 2] - D0[e + 2]) * k1; x += Math.sin(t * o.f + ph - j * .55) * w; z += Math.cos(t * o.f * .83 + ph * 1.7 - j * .5) * w; y += Math.sin(t * o.f * .71 + ph * 2.3 - j * .4) * w * .5; const l = this.R[i].L * s / (Math.sqrt(x * x + y * y + z * z) || 1); out[0] = (x * cy + z * sy) * l; out[1] = y * l; out[2] = (-x * sy + z * cy) * l; }, d = [0, 0, 0];
    if (far) for (let i = 0; i < m; i++) { let e = i * n * 3; p[e] = b[i * 3]; p[e + 1] = b[i * 3 + 1]; p[e + 2] = b[i * 3 + 2]; for (let j = 1; j < n; j++) { dir(i, j, d); e += 3; for (let k = 0; k < 3; k++) p[e + k] = p[e - 3 + k] + d[k]; } } this.ok = true;
    const S = Math.max(1, Math.ceil(Math.min(dt, .05) * 80)), h = Math.min(dt, .05) / S;
    for (let q1 = 1; q1 <= S; q1++) {
      this.t += h; for (let i = 0; i < m; i++) {
        const L = this.R[i].L * s; let e = i * n * 3; for (let k = 0; k < 3; k++) p[e + k] = lerp(a[i * 3 + k], b[i * 3 + k], q1 / S);
        for (let j = 1; j < n; j++) {
          e += 3; const u = (j - 1) / (n - 2), w = lerp(o.w[0], o.w[1], Math.sqrt(u)); dir(i, j, d); let x = p[e], y = p[e + 1], z = p[e + 2]; const px = x, py = y, pz = z, X = p[e - 3], Y = p[e - 2], Z = p[e - 1];
          v[e] += (w * w * (X + d[0] - x) - 1.8 * w * v[e]) * h; v[e + 1] += (w * w * (Y + d[1] - y) - 1.8 * w * v[e + 1]) * h; v[e + 2] += (w * w * (Z + d[2] - z) - 1.8 * w * v[e + 2]) * h; x += v[e] * h; y += v[e + 1] * h; z += v[e + 2] * h;
          for (const c of this.c) { const dx = x - c[0], dy = y - c[1], dz = z - c[2], l2 = dx * dx + dy * dy + dz * dz; if (l2 < c[3] * c[3]) { const l = Math.sqrt(l2) || 1e-4, g = c[3] / l; x = c[0] + dx * g; y = c[1] + dy * g; z = c[2] + dz * g; } }
          { const dx = x - X, dy = y - Y, dz = z - Z, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4, g = clamp(l, L * .82, L * 1.12) / l; x = X + dx * g; y = Y + dy * g; z = Z + dz * g; } if (y < o.floor) y = o.floor;
          v[e] = (x - px) / h; v[e + 1] = (y - py) / h; v[e + 2] = (z - pz) / h; p[e] = x; p[e + 1] = y; p[e + 2] = z;
        }
      }
    }
  }
}

const buffers = (n, col, aS, idx, mat) => {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), dyn = a => new THREE.BufferAttribute(a, 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', dyn(pos)); g.setAttribute('normal', dyn(nor)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aS', new THREE.BufferAttribute(aS, 4)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; return { mesh, pos, nor };
};
/** Пряди: у каждой цепочки своя сужающаяся лента с толщиной. look(i, u) → { c, r, g, w } — цвет, шероховатость, свечение, ширина. */
export class Locks extends Chains {
  constructor(roots, n, o, look, mat, seg = 5) {
    super(roots, n, o); const m = this.m, V = m * n * seg, col = new Float32Array(V * 3), aS = new Float32Array(V * 4), I = []; this.seg = seg; this.W = new Float32Array(m * n);
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const l = look(i, j / (n - 1)); this.W[i * n + j] = l.w; for (let k = 0; k < seg; k++) { const e = (i * n + j) * seg + k; col.set(l.c, e * 3); aS.set([l.r ?? .6, l.m ?? 0, l.g ?? 0, .4], e * 4); if (j < n - 1) { const A = e, B = (i * n + j) * seg + (k + 1) % seg; I.push(A, A + seg, B, B, A + seg, B + seg); } } }
    Object.assign(this, buffers(V, col, aS, I, mat)); this.cs = Array.from({ length: seg }, (_, k) => [Math.cos(k / seg * TAU), Math.sin(k / seg * TAU)]);
  }
  update(dt, body) {
    super.update(dt, body); const { p, m, n, seg, pos, nor, W, cs } = this, s = body.rig.w.s; body.rig.toWorld('head', ...(this.hc ||= [0, body.rig.J.head[1] + .07, 0]), T); const hx = T.x, hy = T.y, hz = T.z;
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
      const e = (i * n + j) * 3, A = j ? e - 3 : e, B = j < n - 1 ? e + 3 : e; let tx = p[B] - p[A], ty = p[B + 1] - p[A + 1], tz = p[B + 2] - p[A + 2], l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= l; ty /= l; tz /= l;
      let nx = p[e] - hx, ny = p[e + 1] - hy + .4 * s, nz = p[e + 2] - hz; const k0 = nx * tx + ny * ty + nz * tz; nx -= tx * k0; ny -= ty * k0; nz -= tz * k0; l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l; const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx, w = W[i * n + j] * s, h = w * .42;
      for (let k = 0; k < seg; k++) { const c = cs[k][0], q = cs[k][1], o = ((i * n + j) * seg + k) * 3; pos[o] = p[e] + bx * c * w + nx * q * h; pos[o + 1] = p[e + 1] + by * c * w + ny * q * h; pos[o + 2] = p[e + 2] + bz * c * w + nz * q * h; const X = bx * c * .42 + nx * q, Y = by * c * .42 + ny * q, Z = bz * c * .42 + nz * q, L = Math.sqrt(X * X + Y * Y + Z * Z) || 1; nor[o] = X / L; nor[o + 1] = Y / L; nor[o + 2] = Z / L; }
    }
    const g = this.mesh.geometry.attributes; g.position.needsUpdate = g.normal.needsUpdate = true;
  }
}
/** Полотно между соседними цепочками: юбка (closed), рукав, плащ. skip(i, j) — нет ткани, look(i, u) → { c, r, g }. Материал двусторонний. */
export class Sheet extends Chains {
  constructor(roots, n, o, look, mat, { closed = false, ring = 0, skip = () => false } = {}) {
    super(roots, n, o); const m = this.m, V = m * n, col = new Float32Array(V * 3), aS = new Float32Array(V * 4), I = [], R = ring || (closed ? m : 0), nx = i => (R ? i - i % R + (i % R + 1) % R : i + 1), pv = i => (R ? i - i % R + (i % R + R - 1) % R : i - 1); // ring — столько цепочек замкнуты в одно кольцо
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const l = look(i, j / (n - 1)), e = i * n + j; col.set(l.c, e * 3); aS.set([l.r ?? .7, l.m ?? 0, l.g ?? 0, .7], e * 4); if (j < n - 1 && (R || i < m - 1) && !skip(i, j)) { const f = nx(i) * n + j; I.push(e, e + 1, f, f, e + 1, f + 1); } } Object.assign(this, buffers(V, col, aS, I, mat));
    this.nb = Array.from({ length: m }, (_, i) => { return [R ? pv(i) : i && !skip(i - 1, 0) ? i - 1 : i, R ? nx(i) : i < m - 1 && !skip(i, 0) ? i + 1 : i]; });
  }
  /** Ткань, которая на рисунке ушла в спину, отодвигается наружу по направлению «назад» своей кости. Движения это не касается, поэтому ткань не мечется. */
  cover(body) {
    const r = body.rig, s = r.w.s, p = this.pos; for (const e of this.o.cover) {
      r.toWorld(e[0], e[1], e[2], e[3], T); const cx = T.x, cy = T.y, cz = T.z, R = e[4] * s; r.toWorld(e[0], e[1], e[2], e[3] - e[4], T); const bx = (T.x - cx) / R, by = (T.y - cy) / R, bz = (T.z - cz) / R;
      for (let i = 0; i < p.length; i += 3) { const dx = p[i] - cx, dy = p[i + 1] - cy, dz = p[i + 2] - cz, l2 = dx * dx + dy * dy + dz * dz; if (l2 >= R * R) continue; const q = dx * bx + dy * by + dz * bz, g = (Math.sqrt(q * q + R * R - l2) - q) * clamp(1.6 + q / R * 2.4, 0, 1) /* что спереди, то и остаётся спереди */; p[i] += bx * g; p[i + 1] = Math.max(p[i + 1] + by * g, this.o.floor) /* у лежащего на спине ткань остаётся на полу */; p[i + 2] += bz * g; }
    }
  }
  update(dt, body) {
    super.update(dt, body); const { m, n, nor, nb, pos: p } = this; p.set(this.p); if (this.o.cover) this.cover(body);
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const e = (i * n + j) * 3, a = (nb[i][0] * n + j) * 3, b = (nb[i][1] * n + j) * 3, c = j ? e - 3 : e, d = j < n - 1 ? e + 3 : e, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[c], vy = p[d + 1] - p[c + 1], vz = p[d + 2] - p[c + 2], x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux, l = Math.sqrt(x * x + y * y + z * z) || 1; nor[e] = x / l; nor[e + 1] = y / l; nor[e + 2] = z / l; }
    const g = this.mesh.geometry.attributes; g.position.needsUpdate = g.normal.needsUpdate = true;
  }
}
