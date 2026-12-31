// Значок вещи рисует процессор, понемногу между кадрами. С видеокарты готовую картинку пришлось бы забирать обратно,
// и каждый такой возврат останавливал игру на 40–50 мс.
const norm = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const L1 = norm(-.55, .75, .65), L2 = norm(.85, -.10, .35), HV = norm(L1[0], L1[1], L1[2] + 1);
let W0 = 0, zb, id, b0, b1;

/** Рисует сетку g, повёрнутую матрицей m (THREE.Matrix4), в квадрат S×S. Генератор: отдаёт управление каждые 1–2 мс, в конце возвращает RGBA. */
export function* raster(g, m, S) {
  const A = g.attributes, n = A.position.count, I = g.index?.array, nt = (I ? I.length : n) / 3, e = m.elements, W = S * 2;
  const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), N = new Float32Array(n * 3), C = new Float32Array(n * 3), Q = new Float32Array(n * 3);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < n; i++) {
    let x = A.position.getX(i), y = A.position.getY(i), z = A.position.getZ(i); const u = e[0] * x + e[4] * y + e[8] * z, v = e[1] * x + e[5] * y + e[9] * z; X[i] = u; Y[i] = v; Z[i] = e[2] * x + e[6] * y + e[10] * z;
    if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v;
    x = A.normal.getX(i); y = A.normal.getY(i); z = A.normal.getZ(i); const j = i * 3; N[j] = e[0] * x + e[4] * y + e[8] * z; N[j + 1] = e[1] * x + e[5] * y + e[9] * z; N[j + 2] = e[2] * x + e[6] * y + e[10] * z;
    C[j] = A.color.getX(i); C[j + 1] = A.color.getY(i); C[j + 2] = A.color.getZ(i); Q[j] = A.aS.getX(i); Q[j + 1] = A.aS.getY(i); Q[j + 2] = A.aS.getZ(i);
    if (i % 4000 === 3999) yield;
  }
  const h = Math.max(x1 - x0, y1 - y0) / 2 * 1.10, k = W / (2 * h), ox = (x0 + x1) / 2 - h, oy = (y0 + y1) / 2 + h; for (let i = 0; i < n; i++) { X[i] = (X[i] - ox) * k; Y[i] = (oy - Y[i]) * k; }
  if (W0 !== W) { W0 = W; zb = new Float32Array(W * W); id = new Int32Array(W * W); b0 = new Float32Array(W * W); b1 = new Float32Array(W * W); } zb.fill(-1e9); id.fill(-1); yield;
  // что видно в каждой точке: ближайший треугольник и место в нём
  for (let t = 0; t < nt; t++) {
    const a = I ? I[t * 3] : t * 3, b = I ? I[t * 3 + 1] : t * 3 + 1, c = I ? I[t * 3 + 2] : t * 3 + 2, ax = X[a], ay = Y[a], bx = X[b], by = Y[b], cx = X[c], cy = Y[c], ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (t % 2500 === 2499) yield; if (ar < 1e-7 && ar > -1e-7) continue;
    const q = 1 / ar, u0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5)), u1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - .5)), v0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), v1 = Math.min(W - 1, Math.floor(Math.max(ay, by, cy) - .5));
    for (let y = v0; y <= v1; y++) for (let x = u0; x <= u1; x++) {
      const px = x + .5, py = y + .5, w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * q; if (w0 < 0) continue; const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * q; if (w1 < 0 || w0 + w1 > 1) continue;
      const z = w0 * Z[a] + w1 * Z[b] + (1 - w0 - w1) * Z[c], o = y * W + x; if (z > zb[o]) { zb[o] = z; id[o] = t; b0[o] = w0; b1[o] = w1; }
    }
  }
  // свет — тот же, что был у видеокарты; на точку значка четыре пробы, края выходят гладкими
  const out = new Uint8ClampedArray(S * S * 4), pow = Math.pow;
  for (let Y2 = 0; Y2 < S; Y2++) {
    if (Y2 % 6 === 5) yield;
    for (let X2 = 0; X2 < S; X2++) {
      let hit = 0, R = 0, G = 0, B = 0;
      for (let s = 0; s < 4; s++) {
        const o = (Y2 * 2 + (s >> 1)) * W + X2 * 2 + (s & 1), t = id[o]; if (t < 0) continue; hit++;
        const a = I ? I[t * 3] : t * 3, b = I ? I[t * 3 + 1] : t * 3 + 1, c = I ? I[t * 3 + 2] : t * 3 + 2, w0 = b0[o], w1 = b1[o], w2 = 1 - w0 - w1, a3 = a * 3, b3 = b * 3, c3 = c * 3;
        let nx = N[a3] * w0 + N[b3] * w1 + N[c3] * w2, ny = N[a3 + 1] * w0 + N[b3 + 1] * w1 + N[c3 + 1] * w2, nz = N[a3 + 2] * w0 + N[b3 + 2] * w1 + N[c3 + 2] * w2, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); if ((X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]) > 0) l = -l; nx *= l; ny *= l; nz *= l; // изнанка смотрит в другую сторону
        const cr = C[a3] * w0 + C[b3] * w1 + C[c3] * w2, cg = C[a3 + 1] * w0 + C[b3 + 1] * w1 + C[c3 + 1] * w2, cb = C[a3 + 2] * w0 + C[b3 + 2] * w1 + C[c3 + 2] * w2, ro = Math.min(1, Math.max(.08, Q[a3] * w0 + Q[b3] * w1 + Q[c3] * w2)), m1 = Q[a3 + 1] * w0 + Q[b3 + 1] * w1 + Q[c3 + 1] * w2, gl = (Q[a3 + 2] * w0 + Q[b3 + 2] * w1 + Q[c3 + 2] * w2) * 1.5;
        const d1 = Math.max(0, nx * L1[0] + ny * L1[1] + nz * L1[2]), d2 = Math.max(0, nx * L2[0] + ny * L2[1] + nz * L2[2]), rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;
        let q = Math.min(1, Math.max(0, (ry + .35) / 1.2)); const r1 = Math.max(0, rx * L1[0] + ry * L1[1] + rz * L1[2]), r2 = Math.max(0, rx * L2[0] + ry * L2[1] + rz * L2[2]), sky = q * q * (3 - 2 * q) * .85 + (r1 * r1) ** 3 * 1.2, w5 = r2 ** 5 * .55, m0 = 1 - m1, sp = pow(Math.max(0, nx * HV[0] + ny * HV[1] + nz * HV[2]), 110 - 101 * ro) * (.55 - .49 * ro), f = (1 - Math.max(0, nz)) ** 3 * .8;
        const df = (v, p, q1, q2) => v * (p + q1 * d1 + q2 * d2), tone = v => { v = v * (1 + v * .28) / (1 + v * .62); return v > 0 ? Math.min(1, pow(v, 1 / 2.1)) : 0; };
        let v = df(cr, .30, 1.35, .55); R += tone(v * m0 + (cr * (.10 + .95 * sky + .9 * w5) * 1.7 + v * .22) * m1 + sp * (m0 + cr * 1.8 * m1) + f * .34 + cr * gl);
        v = df(cg, .28, 1.22, .32); G += tone(v * m0 + (cg * (.08 + .92 * sky + .45 * w5) * 1.7 + v * .22) * m1 + sp * (m0 + cg * 1.8 * m1) + f * .36 + cg * gl);
        v = df(cb, .40, 1.05, .22); B += tone(v * m0 + (cb * (.16 + .79 * sky + .2 * w5) * 1.7 + v * .22) * m1 + sp * (m0 + cb * 1.8 * m1) + f * .62 + cb * gl);
      }
      if (hit) { const o = (Y2 * S + X2) * 4, k1 = 255 / hit; out[o] = R * k1; out[o + 1] = G * k1; out[o + 2] = B * k1; out[o + 3] = hit * 63.75; }
    }
  }
  return out;
}
