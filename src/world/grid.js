// Сетка уровня: проходимость, видимость, столкновения, поиск пути.
import { clamp, rnd } from '../core/util.js';

export const WALL = 0, FLOOR = 1, PIT = 2, LOW = 3, WATER = 4; // стена, пол, провал, низкое препятствие (видно поверх), пруд
const SHUT = .42, TIGHT = .52; // ближе к вещи врагу не протиснуться; ближе — тесно, лучше обойти

export class Grid {
  constructor(w, h, fill = WALL) {
    this.w = w; this.h = h; this.c = new Uint8Array(w * h).fill(fill);
    this.room = new Int16Array(w * h).fill(-1);
    this.occ = Array.from({ length: Math.ceil(w / 4) * Math.ceil(h / 4) }, () => []); // круглые препятствия
    this.ow = Math.ceil(w / 4); this.oh = Math.ceil(h / 4);
    this.fd = new Uint16Array(w * h); this.block = new Uint8Array(w * h); // клетки под мебелью: обходятся поиском пути
    this.soft = new Uint8Array(w * h); // из них под бочками и урнами: пройти можно, разбив
    this.firm = new Uint8Array(w * h); // из них под костяной оградой: ломать её долго, лучше поискать лаз
    this.gap = new Uint8Array(w * h * 8); // по два счёта на шаг из клетки вправо, вниз и наискось: сколько вещей закрывают его и сколько теснят
    this.eb = [0, -1, 0, -w, 0, 0, w - 1, -w - 1]; // у встречного шага та же запись, что у прямого
    this.rev = 0; /* растёт, когда меняется, где можно пройти */ this.stamp = 0; this.heap = []; this.gs = new Float32Array(w * h); this.from = new Int32Array(w * h); this.mark = new Uint32Array(w * h);
    this.pen = [-1, 1e9]; // строки закрытых завес: сквозь них видно, но места по ту сторону — чужие
  }
  at(i, j) { return i < 0 || j < 0 || i >= this.w || j >= this.h ? WALL : this.c[j * this.w + i]; }
  set(i, j, v) { if (i >= 0 && j >= 0 && i < this.w && j < this.h) { this.c[j * this.w + i] = v; this.rev++; } }
  opaque(i, j) { return i < 0 || j < 0 || i >= this.w || j >= this.h || this.c[j * this.w + i] === WALL ? 1 : 0; }
  solid(i, j) { return this.at(i, j) !== FLOOR; }
  /** Можно ли здесь стоять: пол или пруд (в воде идут вброд). Ставить вещи и врагов — только на пол, см. solid. */
  pass(i, j) { const c = this.at(i, j); return c === FLOOR || c === WATER; }
  hard(i, j) { const c = this.at(i, j); return c === WALL || c === LOW; }
  walk(i, j) { if (i < 0 || j < 0 || i >= this.w || j >= this.h) return false; const k = j * this.w + i, c = this.c[k]; return (c === FLOOR || c === WATER) && !this.block[k]; }
  /** Как walk, но бочки не считаются преградой: их ломают на ходу. */
  way(i, j) { if (i < 0 || j < 0 || i >= this.w || j >= this.h) return false; const k = j * this.w + i, c = this.c[k]; return (c === FLOOR || c === WATER) && this.block[k] <= this.soft[k]; }
  wet(x, z) { return this.at(Math.floor(x), Math.floor(z)) === WATER; }
  /** Высота опоры: дно пруда или пол. bed задаёт уровень. */
  ground(x, z) { return this.bed && this.wet(x, z) ? this.bed(x, z) : 0; }
  floorY(x, z) { const c = this.at(Math.floor(x), Math.floor(z)); return c === PIT ? -30 : c === WATER ? (this.bed ? this.bed(x, z) : -.55) : 0; }
  roomAt(x, z) { const i = Math.floor(x), j = Math.floor(z); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : this.room[j * this.w + i]; }

  addBlocker(x, z, r, soft = null) {
    this.rev++; const b = { x, z, r, soft }; for (let j = Math.floor((z - r - .6) / 4); j <= Math.floor((z + r + .6) / 4); j++) for (let i = Math.floor((x - r - .6) / 4); i <= Math.floor((x + r + .6) / 4); i++) if (i >= 0 && j >= 0 && i < this.ow && j < this.oh) this.occ[j * this.ow + i].push(b);
    for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) if ((i + .5 - x) ** 2 + (j + .5 - z) ** 2 < (r + .22) ** 2 && i >= 0 && j >= 0 && i < this.w && j < this.h) { this.block[j * this.w + i]++; if (soft) this.soft[j * this.w + i]++; if (soft?.snare) this.firm[j * this.w + i]++; }
    if (!soft) this.pinch(b, 1); return b;
  }
  /** Прочная вещь сужает проходы вокруг себя: отмечаем шаги из клетки в клетку, которые идут к ней вплотную. */
  pinch(b, s) {
    const R = b.r + TIGHT, w = this.w; for (let j = Math.max(0, Math.floor(b.z - R - 1.5)); j <= Math.min(this.h - 1, Math.floor(b.z + R + .5)); j++) for (let i = Math.max(0, Math.floor(b.x - R - 1.5)); i <= Math.min(w - 1, Math.floor(b.x + R - .5)); i++) for (let n = 0; n < 4; n++) {
      const u = SI[n], v = SJ[n], x = i + .5 - b.x, z = j + .5 - b.z, k = clamp(-(x * u + z * v) / (u * u + v * v)), d = Math.hypot(x + u * k, z + v * k) - b.r; if (d < TIGHT) this.gap[((j * w + i) * 4 + n) * 2 + (d < SHUT ? 0 : 1)] += s;
    }
  }
  /** Чего стоит шаг n из клетки k: в щель идут, только если другой дороги рядом нет. */
  toll(k, n) { const q = ((k + this.eb[n]) * 4 + ED[n]) * 2; return this.gap[q] ? 60 : this.gap[q + 1] ? 12 : 0; }
  removeBlocker(b) {
    let was = false; this.rev++; for (const l of this.occ) { const i = l.indexOf(b); if (i >= 0) { l.splice(i, 1); was = true; } } if (was && !b.soft) this.pinch(b, -1);
    for (let j = Math.floor(b.z - b.r); j <= Math.floor(b.z + b.r); j++) for (let i = Math.floor(b.x - b.r); i <= Math.floor(b.x + b.r); i++) if ((i + .5 - b.x) ** 2 + (j + .5 - b.z) ** 2 < (b.r + .22) ** 2 && i >= 0 && j >= 0 && i < this.w && j < this.h && this.block[j * this.w + i]) { this.block[j * this.w + i]--; if (b.soft) this.soft[j * this.w + i]--; if (b.soft?.snare) this.firm[j * this.w + i]--; }
  }

  /** Расстояние луча до непрозрачной клетки. */
  ray(x, z, dx, dz, max, test) {
    let i = Math.floor(x), j = Math.floor(z); const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, ax = Math.abs(dx) > 1e-9 ? 1 / Math.abs(dx) : 1e9, az = Math.abs(dz) > 1e-9 ? 1 / Math.abs(dz) : 1e9;
    let tx = (dx > 0 ? i + 1 - x : x - i) * ax, tz = (dz > 0 ? j + 1 - z : z - j) * az, t = 0;
    for (let n = 0; n < 200; n++) {
      if (tx < tz) { t = tx; tx += ax; i += si; } else { t = tz; tz += az; j += sj; }
      if (t > max) return max;
      if (test ? test(i, j) : this.opaque(i, j)) return t;
    }
    return max;
  }
  /** Сколько можно пролететь по прямой: до стены или до закрытой завесы. */
  hop(x, z, dx, dz, max) { return this.ray(x, z, dx, dz, max, this._hop ||= (i, j) => this.opaque(i, j) || j <= this.pen[0] || j >= this.pen[1]); }
  los(a, b) { const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); return d < .01 || this.ray(a.x, a.z, dx / d, dz / d, d) >= d - .001; }
  /** Можно ли пройти по прямой кругом радиуса r. */
  walkLine(x0, z0, x1, z1, r = .34) {
    const dx = x1 - x0, dz = z1 - z0, d = Math.hypot(dx, dz); if (d < .01) return true; const nx = -dz / d * r, nz = dx / d * r;
    if (!this._bw) this._bw = (i, j) => !this.walk(i, j);
    for (const k of [-1, 0, 1]) if (this.ray(x0 + nx * k, z0 + nz * k, dx / d, dz / d, d, this._bw) < d - .001) return false; return true;
  }

  /** Здесь стоять нельзя: стена, ограда, провал. Летящему мешают только стены и закрытая завеса. */
  off(x, z, fly = false) { const i = Math.floor(x), j = Math.floor(z); return !this.pass(i, j) && !(fly && this.at(i, j) !== WALL && j !== this.pen[0] && j !== this.pen[1]); }
  /** Кто всё же очутился в таком месте, выходит к ближайшему полу, откуда есть дорога к герою, а не наружу. */
  back(e) {
    const i = Math.floor(e.x), j = Math.floor(e.z), m = Math.max(this.w, this.h); let b = null, spare = null;
    for (let q = 1, bd = 1e9, sd = 1e9; q < m && !b && !(spare && q > 14); q++) for (let v = -q; v <= q; v++) for (let u = -q; u <= q; u += Math.abs(v) === q ? 1 : 2 * q) if (this.walk(i + u, j + v)) { const d = Math.hypot(i + u + .5 - e.x, j + v + .5 - e.z); if (this.fd[(j + v) * this.w + i + u] < 65535) { if (d < bd) { bd = d; b = [i + u + .5, j + v + .5]; } } else if (d < sd) { sd = d; spare = [i + u + .5, j + v + .5]; } }
    b ||= spare; if (!b) return; const dx = b[0] - e.x, dz = b[1] - e.z, d = Math.hypot(dx, dz) || 1, s = Math.min(d, .12); e.x += dx / d * s; e.z += dz / d * s;
  }
  /** Сдвинуть круг с учётом стен и препятствий. fly — пролетает над провалами и утварью, но не сквозь закрытую завесу. */
  move(e, dx, dz, r, fly = false) {
    if (this.off(e.x, e.z, fly)) { this.back(e); return true; } const st = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * .7))); let hit = false;
    for (let s = 0; s < st; s++) {
      const x0 = e.x, z0 = e.z; let push = false; e.x += dx / st; e.z += dz / st;
      for (let it = 0; it < 2; it++) {
        push = false; const i0 = Math.floor(e.x - r), i1 = Math.floor(e.x + r), j0 = Math.floor(e.z - r), j1 = Math.floor(e.z + r);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const c = this.at(i, j); if (c === FLOOR || c === WATER || (fly && c !== WALL && j !== this.pen[0] && j !== this.pen[1])) continue;
          const px = clamp(e.x, i, i + 1), pz = clamp(e.z, j, j + 1); let ox = e.x - px, oz = e.z - pz, d = Math.hypot(ox, oz);
          if (d >= r) continue; hit = push = true;
          if (d < 1e-5) { // центр внутри клетки: выталкиваем к ближайшей свободной стороне
            const L = e.x - i, R = i + 1 - e.x, T = e.z - j, B = j + 1 - e.z, o = [[!this.pass(i - 1, j) ? 9 : L, -1, 0, L], [!this.pass(i + 1, j) ? 9 : R, 1, 0, R], [!this.pass(i, j - 1) ? 9 : T, 0, -1, T], [!this.pass(i, j + 1) ? 9 : B, 0, 1, B]].sort((a, b) => a[0] - b[0])[0]; if (o[0] === 9) continue; /* кругом стена: дальше выведет back */
            e.x += o[1] * (o[3] + r); e.z += o[2] * (o[3] + r);
          } else { e.x += ox / d * (r - d); e.z += oz / d * (r - d); }
        }
        const q = this.occ[Math.floor(e.z / 4) * this.ow + Math.floor(e.x / 4)];
        if (q && !fly) for (const b of q) { const ox = e.x - b.x, oz = e.z - b.z, R = r + b.r, d2 = ox * ox + oz * oz; if (d2 < R * R && d2 > 1e-8) { const d = Math.sqrt(d2); e.x += ox / d * (R - d); e.z += oz / d * (R - d); hit = push = true; if (b.soft) e.bumped = b.soft; } }
      }
      if (push && !fly) { const p = this.deep(e.x, e.z, r); if (p > .05 && p > this.deep(x0, z0, r) + .001) { e.x = x0; e.z = z0; } } /* щель уже самого круга: силой в неё не втискиваемся, иначе шагом оттуда не выйти */
    }
    return hit;
  }
  /** Насколько круг вдавлен в стену или прочную вещь. Утварь, которая бьётся, не в счёт. */
  deep(x, z, r) {
    let d = 0; for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) if (!this.pass(i, j)) d = Math.max(d, r - Math.hypot(x - clamp(x, i, i + 1), z - clamp(z, j, j + 1)));
    const q = this.occ[Math.floor(z / 4) * this.ow + Math.floor(x / 4)]; if (q) for (const b of q) if (!b.soft) d = Math.max(d, r + b.r - Math.hypot(b.x - x, b.z - z)); return d;
  }
  /** Место по ту сторону закрытой завесы. */
  shut(z) { return z < this.pen[0] + 1 || z > this.pen[1]; }
  free(x, z, r) {
    if (this.shut(z)) return false;
    for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) if (this.solid(i, j)) { const px = clamp(x, i, i + 1), pz = clamp(z, j, j + 1); if ((x - px) ** 2 + (z - pz) ** 2 < r * r) return false; }
    const q = this.occ[Math.floor(z / 4) * this.ow + Math.floor(x / 4)]; if (q) for (const b of q) if ((b.x - x) ** 2 + (b.z - z) ** 2 < (b.r + r) ** 2) return false; return true;
  }
  /** Место, куда может лечь оброненное: пол или вода, и ничего на нём не стоит. */
  bare(x, z, r) {
    for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) if (!this.pass(i, j)) return false;
    const q = this.occ[Math.floor(z / 4) * this.ow + Math.floor(x / 4)]; if (q) for (const b of q) if ((b.x - x) ** 2 + (b.z - z) ** 2 < (b.r + r) ** 2) return false; return !this.shut(z);
  }
  /** Ближайшая свободная точка. */
  near(x, z, r = .4, max = 6, ok = null) {
    if (this.free(x, z, r) && (!ok || ok(x, z))) return { x, z };
    for (let d = .4; d < max; d += .4) for (let a = 0, n = Math.ceil(d * 6); a < n; a++) { const t = a / n * 6.283, X = x + Math.cos(t) * d, Z = z + Math.sin(t) * d; if (this.free(X, Z, r) && (!ok || ok(X, Z))) return { x: X, z: Z }; }
    return null;
  }

  /** Случайное свободное место не ближе r0 и не дальше r1, до которого от героя недалеко и пешком (поле пути уже посчитано). */
  about(x, z, r0, r1, far) {
    let best = null, n = 0; for (let j = Math.floor(z - r1); j <= z + r1; j++) for (let i = Math.floor(x - r1); i <= x + r1; i++) { const X = i + .5, Z = j + .5, d = Math.hypot(X - x, Z - z); if (d < r0 || d > r1 || this.fdAt(X, Z) >= far || !this.free(X, Z, .5)) continue; if (rnd.next() * ++n < 1) best = { x: X, z: Z }; } return best;
  }

  /** Последняя проверка яруса: до важных мест можно дойти, а тесные карманы за мебелью закрыты.
   *  goals — точки {x, z, r}; soft — бьющаяся утварь, она не преграда. Возвращает, что пришлось исправить. */
  tidy(start, goals, soft = []) {
    const w = this.w, n = w * this.h, B = Int16Array.from(this.block), rep = { freed: 0, closed: 0, lost: [] }, cellsOf = (b, f) => { for (let j = Math.floor(b.z - b.r); j <= Math.floor(b.z + b.r); j++) for (let i = Math.floor(b.x - b.r); i <= Math.floor(b.x + b.r); i++) if ((i + .5 - b.x) ** 2 + (j + .5 - b.z) ** 2 < (b.r + .22) ** 2 && i >= 0 && j >= 0 && i < w && j < this.h) f(j * w + i); }; for (const b of soft) if (b) cellsOf(b, k => { B[k]--; });
    const pass = k => this.c[k] === FLOOR || this.c[k] === WATER, D4 = [1, -1, w, -w], s0 = Math.floor(start.z) * w + Math.floor(start.x), flood = (k0, ok, seen, id) => { const Q = [k0]; seen[k0] = id; for (let c = 0; c < Q.length; c++) for (const d of D4) { const q = Q[c] + d; if (q >= 0 && q < n && !seen[q] && ok(q)) { seen[q] = id; Q.push(q); } } return Q; };
    let seen; const fill = () => { seen = new Int16Array(n); flood(s0, k => pass(k) && B[k] <= 0, seen, 1); }, hit = o => { const r = o.r + .3; for (let j = Math.floor(o.z - r); j <= Math.floor(o.z + r); j++) for (let i = Math.floor(o.x - r); i <= Math.floor(o.x + r); i++) if (Math.hypot(i + .5 - o.x, j + .5 - o.z) <= r && seen[j * w + i] === 1) return true; return false; }; fill();
    for (const o of goals) { if (hit(o)) continue; // путь с наименьшим числом преград: их и убираем
      const cost = new Int32Array(n).fill(1e9), from = new Int32Array(n).fill(-1), L = [[s0]]; cost[s0] = 0; for (let c = 0; c < L.length; c++) for (let a = 0; L[c] && a < L[c].length; a++) { const k = L[c][a]; if (cost[k] !== c) continue; for (const d of D4) { const q = k + d; if (q < 0 || q >= n || !pass(q)) continue; const e = c + (B[q] > 0 ? 1 : 0); if (e < cost[q]) { cost[q] = e; from[q] = k; (L[e] || (L[e] = [])).push(q); } } }
      let best = -1, bc = 1e9; const r = o.r + .3; for (let j = Math.floor(o.z - r); j <= Math.floor(o.z + r); j++) for (let i = Math.floor(o.x - r); i <= Math.floor(o.x + r); i++) { const k = j * w + i, d = Math.hypot(i + .5 - o.x, j + .5 - o.z); if (d <= r && B[k] <= 0 && cost[k] < bc) { bc = cost[k]; best = k; } } if (best < 0) { rep.lost.push(o.type || 'зал'); continue; }
      for (let k = best; k >= 0; k = from[k]) if (B[k] > 0) { const x = k % w + .5, z = Math.floor(k / w) + .5; for (const b of new Set(this.occ.flat())) if (Math.hypot(b.x - x, b.z - z) < b.r + .3) { this.removeBlocker(b); cellsOf(b, q => { B[q]--; }); rep.freed++; } } fill(); }
    let id = 2; for (let k = 0; k < n; k++) if (!seen[k] && pass(k) && B[k] <= 0) { const Q = flood(k, q => pass(q) && B[q] <= 0, seen, id++); if (Q.length <= 90) { for (const q of Q) this.c[q] = LOW; rep.closed += Q.length; } else rep.lost.push(`клеток: ${Q.length}`); } return rep;
  }

  /** Поле расстояний до цели: по нему монстры обходят стены. plain — просто длина дороги, без цены за тесноту: так считает расстановка яруса. */
  flow(x, z, max = 420, plain = false) {
    const F = this.fd, w = this.w; F.fill(65535); const si = Math.floor(x), sj = Math.floor(z); if (this.at(si, sj) === WALL) return;
    const B = []; const put = (d, k) => { (B[d] || (B[d] = [])).push(k); }; F[sj * w + si] = 0; put(0, sj * w + si); this.fx = si; this.fz = sj;
    for (let d = 0; d < B.length && d <= max; d++) {
      const l = B[d]; if (!l) continue;
      for (const k of l) {
        if (F[k] !== d) continue; const i = k % w, j = (k / w) | 0;
        for (let n = 0; n < 8; n++) {
          const di = DI[n], dj = DJ[n], a = i + di, b = j + dj; if (!this.way(a, b)) continue; if (n > 3 && (!this.walk(i + di, j) || !this.walk(i, j + dj))) continue;
          const q = b * w + a, c = d + (this.c[q] === WATER ? (n > 3 ? 21 : 15) : n > 3 ? 14 : 10) + (this.block[q] ? 50 : 0) + (plain ? 0 : this.toll(k, n)); if (c < F[q]) { F[q] = c; put(c, q); }
        }
      }
    }
  }
  fdAt(x, z) { const i = Math.floor(x), j = Math.floor(z); return i < 0 || j < 0 || i >= this.w || j >= this.h ? 65535 : this.fd[j * this.w + i]; }
  /** Следующая клетка по дороге к цели (away — прочь от неё) или -1. */
  down(k, away = false) {
    const w = this.w, i = k % w, j = (k / w) | 0, here = this.fd[k], s = away ? -1 : 1; let best = 1e9, to = -1; if (away && here === 65535) return -1;
    for (let n = 0; n < 8; n++) { const a = i + DI[n], b = j + DJ[n]; if (!this.way(a, b) || (n > 3 && (!this.walk(a, j) || !this.walk(i, b)))) continue; const f = this.fd[b * w + a]; if (f === 65535 || (f - here) * s >= 0) continue; const c = f * s + this.toll(k, n); if (c < best) { best = c; to = b * w + a; } }
    return to;
  }
  /** Направление к цели по полю (away — прочь от неё). */
  flowDir(x, z, out, away = false) {
    const i = Math.floor(x), j = Math.floor(z), w = this.w, k = i < 0 || j < 0 || i >= w || j >= this.h ? -1 : this.down(j * w + i, away); if (k < 0) return false; const tx = k % w + .5 - x, tz = ((k / w) | 0) + .5 - z, d = Math.hypot(tx, tz) || 1; out.x = tx / d; out.z = tz / d; return true;
  }

  /** A* со спрямлением. raw — все клетки подряд, без спрямления: его сделает сам идущий, см. walk.js. */
  path(x0, z0, x1, z1, limit = 9000, raw = false) {
    if (!raw && this.walkLine(x0, z0, x1, z1)) return [{ x: x1, z: z1 }];
    const w = this.w, near = (x, z) => { const i = Math.floor(x), j = Math.floor(z); if (this.walk(i, j)) return j * w + i; for (let r = 1; r < 7; r++) { let b = -1, bd = 1e9; for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if (Math.max(Math.abs(di), Math.abs(dj)) === r && this.walk(i + di, j + dj)) { const d = (i + di + .5 - x) ** 2 + (j + dj + .5 - z) ** 2; if (d < bd) { bd = d; b = (j + dj) * w + i + di; } } if (b >= 0) return b; } return -1; };
    const s = near(x0, z0), g = near(x1, z1); if (s < 0 || g < 0) return null; const gi = g % w, gj = (g / w) | 0, st = ++this.stamp, H = this.heap; H.length = 0;
    const h = k => { const a = Math.abs(k % w - gi), b = Math.abs(((k / w) | 0) - gj); return Math.max(a, b) + .414 * Math.min(a, b); };
    const push = (f, k) => { let i = H.length; H.push([f, k]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= f) break; H[i] = H[p]; i = p; } H[i] = [f, k]; };
    const pop = () => { const t = H[0], e = H.pop(); if (H.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= e[0]) break; H[i] = H[c]; i = c; } H[i] = e; } return t[1]; };
    this.gs[s] = 0; this.from[s] = -1; this.mark[s] = st; push(h(s), s); let n = 0, best = s, bh = h(s);
    while (H.length && n++ < limit) {
      const k = pop(); if (k === g) { best = g; break; } const i = k % w, j = (k / w) | 0, hk = h(k); if (hk < bh) { bh = hk; best = k; }
      for (let q = 0; q < 8; q++) { const a = i + DI[q], b = j + DJ[q]; if (!this.way(a, b) || (q > 3 && (!this.walk(a, j) || !this.walk(i, b)))) continue; const m = b * w + a, c = this.gs[k] + (q > 3 ? 1.414 : 1) * (this.c[m] === WATER ? 1.5 : 1) + (this.firm[m] ? 40 : this.block[m] ? 5 : 0) + this.toll(k, q) / 10; if (this.mark[m] !== st || c < this.gs[m] - 1e-4) { this.mark[m] = st; this.gs[m] = c; this.from[m] = k; push(c + h(m), m); } }
    }
    const pts = []; for (let k = best; k >= 0; k = this.from[k]) pts.push({ x: k % w + .5, z: ((k / w) | 0) + .5 }); pts.reverse();
    if (best === g && this.walk(Math.floor(x1), Math.floor(z1))) pts.push({ x: x1, z: z1 }); if (raw) return pts;
    const out = []; let ax = x0, az = z0, i = 0; while (i < pts.length) { let j = Math.min(pts.length - 1, i + 24); while (j > i && !this.walkLine(ax, az, pts[j].x, pts[j].z)) j--; out.push(pts[j]); ax = pts[j].x; az = pts[j].z; i = j + 1; } return out;
  }
}
const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1], SI = [1, 0, 1, 1], SJ = [0, 1, 1, -1], ED = [0, 0, 1, 1, 2, 3, 3, 2];
