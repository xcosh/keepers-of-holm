// Мелкие жёсткие детали: протяжка сечений, трубки, тела вращения, камни.
import * as THREE from 'three';
import { TAU } from '../core/util.js';

/** Построитель сеток для материала существ (цвет + aS). */
export class Forma {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.i = []; }
  v(p, n, m, k = 1) { this.p.push(...p); this.n.push(...n); this.c.push(m.c[0] * k, m.c[1] * k, m.c[2] * k); this.s.push(m.rough ?? .5, m.metal ?? 0, m.glow ?? 0, m.detail ?? .4); return this.p.length / 3 - 1; }
  tri(a, b, c, m, k) { const u = [0, 1, 2].map(i => b[i] - a[i]), w = [0, 1, 2].map(i => c[i] - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, q = n.map(x => x / l); const o = this.v(a, q, m, k); this.v(b, q, m, k); this.v(c, q, m, k); this.i.push(o, o + 1, o + 2); }
  quad(a, b, c, d, m, k) { this.tri(a, b, c, m, k); this.tri(a, c, d, m, k); }
  /** Кольца точек → поверхность с плоскими гранями. mat(i,j) — материал грани. */
  loft(rings, mat, closed = true) { for (let i = 0; i < rings.length - 1; i++) { const A = rings[i], B = rings[i + 1], n = A.length; for (let j = 0; j < (closed ? n : n - 1); j++) { const k = (j + 1) % n; this.quad(A[j], A[k], B[k], B[j], typeof mat === 'function' ? mat(i, j) : mat); } } }
  /** Гладкое тело вращения вокруг y. */
  lathe(pr, seg, m, o = [0, 0, 0], sq = [1, 1]) {
    const nr = pr.map((p, i) => { const a = pr[Math.max(0, i - 1)], b = pr[Math.min(pr.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; }), base = this.p.length / 3;
    pr.forEach((p, i) => { for (let s = 0; s <= seg; s++) { const a = s / seg * TAU, c = Math.cos(a), z = Math.sin(a); this.v([o[0] + p[0] * c * sq[0], o[1] + p[1], o[2] + p[0] * z * sq[1]], [nr[i][0] * c, nr[i][1], nr[i][0] * z], m); } });
    for (let i = 0; i < pr.length - 1; i++) for (let s = 0; s < seg; s++) { const a = base + i * (seg + 1) + s, b = a + seg + 1; this.i.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  box(c, h, m, rz = 0, tp = 1) { const cs = Math.cos(rz), sn = Math.sin(rz), V = (x, y, z) => { const t = x > 0 ? tp : 1, X = x * h[0], Y = y * h[1] * t; return [c[0] + X * cs - Y * sn, c[1] + X * sn + Y * cs, c[2] + z * h[2] * t]; }; const F = [[[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]]; for (const f of F) this.quad(...f.map(q => V(...q)), m); }
  /** Гладкая труба вдоль пути [x, y, радиус в плоскости, радиус по z]. */
  tube(P, m, seg = 8) {
    const base = this.p.length / 3, n = P.length; P.forEach(([x, y, r, q = r], i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, sl = (a[2] - b[2]) / l; for (let s = 0; s <= seg; s++) { const w = s / seg * TAU, c = Math.cos(w), z = Math.sin(w), k = Math.hypot(1, sl); this.v([x - ty * c * r, y + tx * c * r, z * q], [(-ty * c + tx * sl) / k, (tx * c + ty * sl) / k, z / k], m); } });
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < seg; s++) { const a = base + i * (seg + 1) + s, b = a + seg + 1; this.i.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  /** Диск в плоскости клинка: лицом к ±z. */
  coin(x, y, r, h, m, n = 14, k = .82) { const R = (q, z) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return [x + Math.cos(a) * q, y + Math.sin(a) * q, z]; }); this.loft([R(.0005, -h), R(r * k, -h), R(r, -h * .45), R(r, h * .45), R(r * k, h), R(.0005, h)].map(q => q.reverse()), m); }
  /** Гранёный камень на обеих сторонах. */
  gem(x, y, z, r, m, ky = 1) { for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, b = (i + 1) / 6 * TAU, p = [x + Math.cos(a) * r, y + Math.sin(a) * r * ky, s * z], q = [x + Math.cos(b) * r, y + Math.sin(b) * r * ky, s * z], t = [x, y, s * (z + r * .62)]; s > 0 ? this.tri(p, q, t, m) : this.tri(q, p, t, m); } }
  /** Штрих на плоскости клинка. */
  dash(x0, y0, x1, y1, w, z, m) { const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l * w, ny = (x1 - x0) / l * w; for (const s of [-1, 1]) { const q = [[x0 - nx, y0 - ny, s * z], [x1 - nx, y1 - ny, s * z], [x1 + nx, y1 + ny, s * z], [x0 + nx, y0 + ny, s * z]]; s > 0 ? this.quad(q[0], q[1], q[2], q[3], m) : this.quad(q[3], q[2], q[1], q[0], m); } }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(this.s, 4)); g.setIndex(this.i); return g; }
}
