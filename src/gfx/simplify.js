// Упрощение сетки: рёбра стягиваются к одному из концов, пока форма, цвет и сгибы почти не меняются.
// Точки остаются исходными, поэтому меняется только список треугольников. За один проход получаются
// и обычная сетка, и совсем грубая — для теней.

/** Очередь по возрастанию цены. */
class Queue {
  constructor(n) { this.c = new Float64Array(n); this.d = new Int32Array(n * 4); this.h = new Int32Array(n); this.n = 0; this.m = 0; }
  _grow() { const g = (a, k) => { const b = new a.constructor(a.length * k); b.set(a); return b; }; this.c = g(this.c, 2); this.d = g(this.d, 2); this.h = g(this.h, 2); }
  push(c, u, v, su, sv) {
    if (this.m === this.c.length) this._grow(); const e = this.m++, d = this.d, C = this.c, h = this.h; C[e] = c; d[e * 4] = u; d[e * 4 + 1] = v; d[e * 4 + 2] = su; d[e * 4 + 3] = sv;
    let i = this.n++; while (i) { const p = (i - 1) >> 1; if (C[h[p]] <= c) break; h[i] = h[p]; i = p; } h[i] = e;
  }
  pop() { const h = this.h, C = this.c, r = h[0], e = h[--this.n], c = C[e], n = this.n; let i = 0; for (;;) { let k = i * 2 + 1; if (k >= n) break; if (k + 1 < n && C[h[k + 1]] < C[h[k]]) k++; if (C[h[k]] >= c) break; h[i] = h[k]; i = k; } h[i] = e; return r; }
}

/** errs — допустимые отклонения в метрах по возрастанию; на каждое возвращается свой список треугольников.
 *  crisp > 0 держит на месте точки у границы цветов: иначе треугольник у края растёт и цвет расплывается по нему пятном.
 *  hold — то же для мелкого рельефа (рот, веки): 1 / наибольшая длина ребра в этом месте. */
export function* simplify({ pos, nor, col, aS, si, sw, idx, N, hold }, errs, crisp = 0) {
  const T = idx.length / 3, tri = Int32Array.from(idx), live = new Uint8Array(T).fill(1), vt = new Array(N), Q = new Float64Array(N * 10), A = new Float64Array(N), ver = new Int32Array(N), mark = new Int32Array(N), out = []; let stamp = 0;
  for (let v = 0; v < N; v++) vt[v] = [];
  for (let t = 0; t < T; t++) { // каждая точка помнит плоскости своих треугольников
    if (t % 2048 === 0) yield; const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2], x = pos[a * 3], y = pos[a * 3 + 1], z = pos[a * 3 + 2], ux = pos[b * 3] - x, uy = pos[b * 3 + 1] - y, uz = pos[b * 3 + 2] - z, vx = pos[c * 3] - x, vy = pos[c * 3 + 1] - y, vz = pos[c * 3 + 2] - z;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-20; nx /= l; ny /= l; nz /= l; const w = l / 2, d = -(nx * x + ny * y + nz * z);
    for (let k = 0; k < 3; k++) { const v = tri[t * 3 + k], o = v * 10; vt[v].push(t); A[v] += w; Q[o] += w * nx * nx; Q[o + 1] += w * nx * ny; Q[o + 2] += w * nx * nz; Q[o + 3] += w * nx * d; Q[o + 4] += w * ny * ny; Q[o + 5] += w * ny * nz; Q[o + 6] += w * ny * d; Q[o + 7] += w * nz * nz; Q[o + 8] += w * nz * d; Q[o + 9] += w * d * d; }
  }
  const bend = (u, v) => { const p = u * 10, q = v * 10, x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; return Math.max(0, x * ((Q[p] + Q[q]) * x + 2 * ((Q[p + 1] + Q[q + 1]) * y + (Q[p + 2] + Q[q + 2]) * z + Q[p + 3] + Q[q + 3])) + y * ((Q[p + 4] + Q[q + 4]) * y + 2 * ((Q[p + 5] + Q[q + 5]) * z + Q[p + 6] + Q[q + 6])) + z * ((Q[p + 7] + Q[q + 7]) * z + 2 * (Q[p + 8] + Q[q + 8])) + Q[p + 9] + Q[q + 9]) / (A[u] + A[v] + 1e-12); };
  const tone = (u, v) => { const a = u * 3, b = v * 3, r = col[a] - col[b], g = col[a + 1] - col[b + 1], c = col[a + 2] - col[b + 2]; return .55 * Math.sqrt(r * r + g * g + c * c) / ((col[a] + col[a + 1] + col[a + 2] + col[b] + col[b + 1] + col[b + 2]) * .33 + .04); };
  const differ = (u, v) => { // насколько разнятся цвет, поверхность, наклон и привязка к костям
    const a = u * 3, b = v * 3, p = u * 4, q = v * 4; let w = 0;
    if (sw[p] === 1 && sw[q] === 1) w = si[p] === si[q] ? 0 : 2; else for (let i = 0; i < 4; i++) { const wu = sw[p + i]; if (wu > 0) { let o = 0; for (let j = 0; j < 4; j++) if (sw[q + j] > 0 && si[q + j] === si[p + i]) o = sw[q + j]; w += Math.abs(wu - o); } const wv = sw[q + i]; if (wv > 0) { let has = false; for (let j = 0; j < 4; j++) if (sw[p + j] > 0 && si[p + j] === si[q + i]) has = true; if (!has) w += wv; } }
    return tone(u, v) + .30 * Math.abs(aS[p + 2] - aS[q + 2]) + .10 * Math.abs(aS[p + 1] - aS[q + 1]) + .06 * Math.abs(aS[p] - aS[q]) + .20 * w + .10 * (1 - nor[a] * nor[b] - nor[a + 1] * nor[b + 1] - nor[a + 2] * nor[b + 2]) + .012;
  };
  const rim = crisp || hold ? new Float32Array(N) : null; if (hold) for (let v = 0; v < N; v++) rim[v] = hold[v] * errs[0]; if (crisp) for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) { const u = tri[t * 3 + k], v = tri[t * 3 + (k + 1) % 3], d = crisp * tone(u, v); if (d > crisp * .08) { rim[u] = Math.max(rim[u], d); rim[v] = Math.max(rim[v], d); } }
  const E = new Queue(Math.max(64, T * 3)), offer = (u, v) => { const x = pos[u * 3] - pos[v * 3], y = pos[u * 3 + 1] - pos[v * 3 + 1], z = pos[u * 3 + 2] - pos[v * 3 + 2], l2 = x * x + y * y + z * z, k = differ(u, v), c = k * k * l2, a = bend(u, v) + (rim ? rim[u] * rim[u] * l2 : 0), b = bend(v, u) + (rim ? rim[v] * rim[v] * l2 : 0); if (a <= b) E.push(a + c, u, v, ver[u], ver[v]); else E.push(b + c, v, u, ver[v], ver[u]); };
  for (let t = 0; t < T; t++) { if (t % 512 === 0) yield; for (let k = 0; k < 3; k++) { const u = tri[t * 3 + k], v = tri[t * 3 + (k + 1) % 3]; if (u < v) offer(u, v); } }
  const fits = (u, v) => { // стянуть можно, если у концов ровно два общих соседа и ни один треугольник не вывернется
    const U = vt[u], V = vt[v], s = ++stamp; let n = 0; for (const t of U) for (let k = 0; k < 3; k++) mark[tri[t * 3 + k]] = s; mark[u] = mark[v] = 0; for (const t of V) for (let k = 0; k < 3; k++) { const w = tri[t * 3 + k]; if (mark[w] === s) { mark[w] = 0; n++; } } if (n !== 2) return false;
    const vx = pos[v * 3], vy = pos[v * 3 + 1], vz = pos[v * 3 + 2], x = pos[u * 3], y = pos[u * 3 + 1], z = pos[u * 3 + 2];
    for (const t of U) {
      const i = t * 3, k = tri[i] === u ? 0 : tri[i + 1] === u ? 1 : 2, b = tri[i + (k + 1) % 3], c = tri[i + (k + 2) % 3]; if (b === v || c === v) continue;
      const bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2], ex = pos[c * 3] - bx, ey = pos[c * 3 + 1] - by, ez = pos[c * 3 + 2] - bz, ox = x - bx, oy = y - by, oz = z - bz, px = vx - bx, py = vy - by, pz = vz - bz;
      const ax = ey * oz - ez * oy, ay = ez * ox - ex * oz, az = ex * oy - ey * ox, nx = ey * pz - ez * py, ny = ez * px - ex * pz, nz = ex * py - ey * px, la = Math.sqrt(ax * ax + ay * ay + az * az), ln = Math.sqrt(nx * nx + ny * ny + nz * nz), e2 = Math.max(ex * ex + ey * ey + ez * ez, px * px + py * py + pz * pz);
      if (ln < e2 * .06 || ax * nx + ay * ny + az * nz < .35 * la * ln) return false;
    }
    return true;
  };
  const list = () => { let n = 0; for (let t = 0; t < T; t++) n += live[t]; const r = new Uint32Array(n * 3); let o = 0; for (let t = 0; t < T; t++) if (live[t]) { r[o++] = tri[t * 3]; r[o++] = tri[t * 3 + 1]; r[o++] = tri[t * 3 + 2]; } return r; };
  let steps = 0; for (const err of errs) { const lim = err * err;
    while (E.n && E.c[E.h[0]] <= lim) {
      if (++steps % 96 === 0) yield; const e = E.pop() * 4, u = E.d[e], v = E.d[e + 1]; if (ver[u] !== E.d[e + 2] || ver[v] !== E.d[e + 3] || !fits(u, v)) continue;
      const V = vt[v].filter(t => tri[t * 3] !== u && tri[t * 3 + 1] !== u && tri[t * 3 + 2] !== u); for (const t of vt[u]) { const i = t * 3; if (tri[i] === v || tri[i + 1] === v || tri[i + 2] === v) { live[t] = 0; const w = tri[i] !== u && tri[i] !== v ? tri[i] : tri[i + 1] !== u && tri[i + 1] !== v ? tri[i + 1] : tri[i + 2], W = vt[w], q = W.indexOf(t); if (q >= 0) { W[q] = W[W.length - 1]; W.pop(); } continue; } for (let k = 0; k < 3; k++) if (tri[i + k] === u) tri[i + k] = v; V.push(t); }
      vt[v] = V; vt[u] = []; ver[u] = -1; ver[v]++; A[v] += A[u]; for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k];
      const s = ++stamp; mark[v] = s; for (const t of V) for (let k = 0; k < 3; k++) { const w = tri[t * 3 + k]; if (mark[w] !== s) { mark[w] = s; offer(v, w); } }
    }
    out.push(list()); yield;
  }
  return out;
}
