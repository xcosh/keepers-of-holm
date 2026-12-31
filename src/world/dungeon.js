// Генератор катакомб: четыре разных плана (залы, лабиринт, собор, кольца) и арена босса.
import { Grid, WALL, FLOOR, PIT, WATER } from './grid.js';
import { clamp } from '../core/util.js';

const inRect = (r, i, j) => i >= r.x0 && i <= r.x1 && j >= r.z0 && j <= r.z1;
const mkRoom = (x, z, w, h, shape) => ({ x0: x, z0: z, x1: x + w - 1, z1: z + h - 1, w, h, cx: x + w / 2, cz: z + h / 2, shape });

function inShape(r, i, j) {
  if (!inRect(r, i, j)) return false; const u = (i + .5 - r.cx) / (r.w / 2), v = (j + .5 - r.cz) / (r.h / 2), a = Math.abs(u), b = Math.abs(v);
  switch (r.shape) {
    case 'round': return u * u + v * v < 1.04;
    case 'oct': return a + b < 1.42;
    case 'cross': return a < .5 || b < .5;
    case 'ell': return !(u > .1 && v < -.1);
    default: return true;
  }
}
function carveRoom(g, r, id) { r.id = id; r.cells = []; for (let j = r.z0; j <= r.z1; j++) for (let i = r.x0; i <= r.x1; i++) if (inShape(r, i, j)) { g.set(i, j, FLOOR); g.room[j * g.w + i] = id; r.cells.push([i, j]); } }
function carve(g, x0, z0, x1, z1, w) { // прямой коридор
  const a = Math.floor(w / 2), b = w - 1 - a, sx = Math.sign(x1 - x0), sz = Math.sign(z1 - z0); let x = x0, z = z0;
  for (let n = 0; n < 300; n++) { for (let q = -a; q <= b; q++) for (let p = -a; p <= b; p++) { const i = x + p, j = z + q; if (i > 1 && j > 1 && i < g.w - 2 && j < g.h - 2 && g.at(i, j) === WALL) g.set(i, j, FLOOR); } if (x === x1 && z === z1) break; if (x !== x1) x += sx; else z += sz; }
}
function link(g, a, b, rng, w) { // колено между комнатами
  const p = [Math.floor(a.cx), Math.floor(a.cz)], q = [Math.floor(b.cx), Math.floor(b.cz)];
  // если проекции комнат перекрываются — идём прямо
  const ox0 = Math.max(a.x0, b.x0) + 1, ox1 = Math.min(a.x1, b.x1) - 1, oz0 = Math.max(a.z0, b.z0) + 1, oz1 = Math.min(a.z1, b.z1) - 1;
  if (ox1 - ox0 >= w - 1) { const x = clamp(Math.floor((ox0 + ox1) / 2) + rng.int(-1, 1), ox0 + (w >> 1), ox1 - (w >> 1)); carve(g, x, p[1], x, q[1], w); return; }
  if (oz1 - oz0 >= w - 1) { const z = clamp(Math.floor((oz0 + oz1) / 2) + rng.int(-1, 1), oz0 + (w >> 1), oz1 - (w >> 1)); carve(g, p[0], z, q[0], z, w); return; }
  if (rng.chance(.5)) { carve(g, p[0], p[1], q[0], p[1], w); carve(g, q[0], p[1], q[0], q[1], w); } else { carve(g, p[0], p[1], p[0], q[1], w); carve(g, p[0], q[1], q[0], q[1], w); }
}
const SHAPES = [[4, 'rect'], [1.6, 'oct'], [1.2, 'round'], [1.3, 'cross'], [1, 'ell']];
const fits = (rooms, r, m) => rooms.every(o => r.x1 + m < o.x0 || o.x1 + m < r.x0 || r.z1 + m < o.z0 || o.z1 + m < r.z0);

function planHalls(rng, big) {
  const S = 58 + big * 6, g = new Grid(S, S), rooms = [], want = 9 + big * 2;
  for (let t = 0; t < 900 && rooms.length < want; t++) {
    const sh = rng.weighted(SHAPES), large = rooms.length < 2; let w = large ? rng.int(12, 16) : rng.int(7, 12), h = large ? rng.int(11, 15) : rng.int(7, 12);
    if (sh === 'round' || sh === 'oct') { w = h = Math.max(9, Math.round((w + h) / 2)); } if (sh === 'cross') { w = Math.max(w, 11); h = Math.max(h, 11); }
    const r = mkRoom(rng.int(3, S - w - 3), rng.int(3, S - h - 3), w, h, sh); if (fits(rooms, r, 3)) rooms.push(r);
  }
  connect(g, rooms, rng, .3); return { g, rooms };
}
function connect(g, rooms, rng, loops) {
  const E = []; rooms.forEach((a, i) => rooms.forEach((b, j) => { if (i < j) E.push([Math.hypot(a.cx - b.cx, a.cz - b.cz), i, j]); })); E.sort((a, b) => a[0] - b[0]);
  const p = rooms.map((_, i) => i), find = i => (p[i] === i ? i : (p[i] = find(p[i]))), used = [];
  for (const [d, i, j] of E) { const a = find(i), b = find(j); if (a !== b) { p[a] = b; used.push([i, j]); } else if (d < 26 && rng.chance(loops)) used.push([i, j]); }
  for (const [i, j] of used) link(g, rooms[i], rooms[j], rng, rng.weighted([[3, 3], [1.4, 2], [.8, 4]]));
  rooms.forEach((r, i) => carveRoom(g, r, i));
}
function planMaze(rng, big) { // коридоры лабиринта с петлями и врезанными комнатами
  const n = 8 + big, c = 7, S = n * c + 6, g = new Grid(S, S), seen = new Set(), key = (i, j) => j * n + i, open = [], st = [[rng.int(0, n - 1), rng.int(0, n - 1)]]; seen.add(key(...st[0]));
  const at = (i, j) => [4 + i * c + 2, 4 + j * c + 2];
  while (st.length) { const [i, j] = st[st.length - 1], N = rng.shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]]).filter(([a, b]) => i + a >= 0 && j + b >= 0 && i + a < n && j + b < n && !seen.has(key(i + a, j + b))); if (!N.length) { st.pop(); continue; } const q = [i + N[0][0], j + N[0][1]]; seen.add(key(...q)); open.push([[i, j], q]); st.push(q); }
  const deg = new Map(); for (const [a, b] of open) { deg.set(key(...a), (deg.get(key(...a)) || 0) + 1); deg.set(key(...b), (deg.get(key(...b)) || 0) + 1); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (deg.get(key(i, j)) === 1 && rng.chance(.72)) { const [a, b] = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => i + a >= 0 && j + b >= 0 && i + a < n && j + b < n)); open.push([[i, j], [i + a, j + b]]); }
  for (const [a, b] of open) { const p = at(...a), q = at(...b); carve(g, p[0], p[1], q[0], q[1], rng.chance(.8) ? 3 : 2); }
  const rooms = []; for (let t = 0; t < 500 && rooms.length < 8 + big; t++) { const i = rng.int(0, n - 1), j = rng.int(0, n - 1), [x, z] = at(i, j), sh = rng.weighted([[3, 'rect'], [2, 'oct'], [1.5, 'round']]); let w = rng.int(9, 13), h = rng.int(9, 13); if (sh !== 'rect') w = h; const r = mkRoom(clamp(x - (w >> 1), 3, S - w - 3), clamp(z - (h >> 1), 3, S - h - 3), w, h, sh); if (fits(rooms, r, 4)) rooms.push(r); }
  rooms.forEach((r, i) => carveRoom(g, r, i)); return { g, rooms };
}
function planCathedral(rng, big) { // симметричный собор: неф, трансепт, боковые капеллы
  const W = 62, H = 64 + big * 4, g = new Grid(W, H), rooms = [], cx = W / 2, nw = rng.int(6, 7) * 2; let z = 5;
  const vest = mkRoom(cx - 5, z, 10, 8, rng.pick(['rect', 'oct'])); rooms.push(vest); z += 8 + 3; const navL = rng.int(22, 26), nave = mkRoom(cx - nw / 2, z, nw, navL, 'rect'); nave.hall = true; rooms.push(nave);
  carve(g, cx, 8, cx, z + 2, 4); const zt = z + navL - 2; const n = 2 + (navL > 24 ? 1 : 0), step = Math.floor(navL / n);
  for (let k = 0; k < n; k++) { const w = rng.int(8, 10), h = clamp(rng.int(6, 8), 6, step - 2), sh = rng.pick(['rect', 'oct', 'rect', 'round']), hh = sh === 'round' ? w : h, gp = rng.int(3, 5), zz = z + k * step + 1; if (sh === 'round' && w > step - 1) continue; for (const s of [-1, 1]) { const x = s < 0 ? cx - nw / 2 - gp - w : cx + nw / 2 + gp; const r = mkRoom(x, zz, w, hh, sh); rooms.push(r); carve(g, Math.floor(r.cx), Math.floor(r.cz), cx, Math.floor(r.cz), 2 + rng.int(0, 1)); if (k && rng.chance(.55)) { const p = rooms[rooms.length - 3]; if (p.hall !== true) carve(g, Math.floor(r.cx), Math.floor(r.cz), Math.floor(r.cx), Math.floor(p.cz), 2); } } }
  const aw = rng.int(6, 7) * 2, apse = mkRoom(cx - aw / 2, zt + 6, aw, aw, rng.pick(['round', 'oct'])); rooms.push(apse); carve(g, cx, zt - 2, cx, Math.floor(apse.cz), 4);
  for (const s of [-1, 1]) { const w = rng.int(8, 10), r = mkRoom(s < 0 ? apse.x0 - 5 - w : apse.x1 + 6, Math.floor(apse.cz - w / 2), w, w, 'rect'); if (r.x0 > 2 && r.x1 < W - 3 && r.z1 < H - 3 && fits(rooms, r, 2)) { rooms.push(r); carve(g, Math.floor(r.cx), Math.floor(r.cz), cx, Math.floor(r.cz), 3); } }
  rooms.forEach((r, i) => carveRoom(g, r, i)); if (rng.chance(.5)) flip(g, rooms); return { g, rooms };
}
function planRings(rng, big) { // кольцевые галереи вокруг сердцевины
  const S = 66 + big * 4, g = new Grid(S, S), c = S / 2, rooms = [], core = mkRoom(c - 7, c - 7, 14, 14, rng.pick(['round', 'oct'])); core.hall = true; rooms.push(core);
  const R1 = 15, R2 = S / 2 - 9, sq = rng.chance(.5); const ring = (R, w) => { for (let j = 2; j < S - 2; j++) for (let i = 2; i < S - 2; i++) { const x = Math.abs(i + .5 - c), y = Math.abs(j + .5 - c), d = sq ? Math.max(x, y, (x + y) * .76) : Math.hypot(x, y); if (Math.abs(d - R) < w / 2) g.set(i, j, FLOOR); } }; ring(R1, 3); ring(R2, 3);
  const a0 = rng.range(0, 6.28), k = rng.int(3, 4); for (let i = 0; i < k; i++) { const a = Math.round((a0 + i / k * 6.283) / 1.5708) * 1.5708 + (i > 3 ? .7 : 0), dx = Math.round(Math.cos(a)), dz = Math.round(Math.sin(a)); carve(g, Math.floor(c), Math.floor(c), Math.floor(c + dx * R1), Math.floor(c + dz * R1), 3); }
  const m = 7 + big; for (let i = 0; i < m; i++) { const a = a0 + (i + rng.range(-.2, .2)) / m * 6.283, sh = rng.pick(['rect', 'oct', 'round', 'rect']), w = rng.int(8, 11), h = sh === 'rect' ? rng.int(7, 11) : w, R = R2 + rng.int(-2, 1), r = mkRoom(clamp(Math.round(c + Math.cos(a) * R - w / 2), 3, S - w - 3), clamp(Math.round(c + Math.sin(a) * R - h / 2), 3, S - h - 3), w, h, sh); if (fits(rooms, r, 2)) { rooms.push(r); if (rng.chance(.55)) { const x = Math.floor(r.cx), z = Math.floor(r.cz), hz = Math.abs(x - c) > Math.abs(z - c); if (hz) carve(g, x, z, Math.floor(c + Math.sign(x - c) * (R1 - 1)), z, 2); else carve(g, x, z, x, Math.floor(c + Math.sign(z - c) * (R1 - 1)), 2); } } }
  rooms.forEach((r, i) => carveRoom(g, r, i)); return { g, rooms };
}
function flip(g, rooms) { const c = g.c.slice(), r = g.room.slice(); for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { const q = (g.h - 1 - j) * g.w + i; g.c[j * g.w + i] = c[q]; g.room[j * g.w + i] = r[q]; } for (const o of rooms) { const a = o.z0; o.z0 = g.h - 1 - o.z1; o.z1 = g.h - 1 - a; o.cz = g.h - o.cz; o.cells = o.cells.map(([i, j]) => [i, g.h - 1 - j]); } }

/** Герой входит с ближней к камере стороны: босс поворачивается к нему, а значит, и к игроку, лицом. */
function planBoss(rng) { // преддверие → коридор → арена → хранилище
  const S = 60, g = new Grid(S, S), d = rng.int(11, 12) * 2, c = 30, Z = (z, h = 1) => S - z - h, rooms = [mkRoom(c - 5, Z(3, 8), 10, 8, 'oct'), mkRoom(c - d / 2, Z(18, d), d, d, rng.pick(['round', 'oct', 'round'])), mkRoom(c - 4, Z(18 + d + 4, 7), 8, 7, 'rect')];
  carve(g, c, Z(20), c, Z(7), 4); carve(g, c, Z(18 + d + 6), c, Z(18 + d - 3), 3); rooms.forEach((r, i) => carveRoom(g, r, i)); rooms[1].arena = true; rooms[1].hall = true; return { g, rooms };
}

export const LAYOUTS = { halls: 'Залы и галереи', maze: 'Лабиринт', cathedral: 'Подземный собор', rings: 'Кольцевые галереи', boss: 'Чертог' };
const PLAN = { halls: planHalls, maze: planMaze, cathedral: planCathedral, rings: planRings, boss: planBoss };

/** water 0…1 — сколько воды: часть провалов становится прудами, в толще стен появляются гроты. */
export function genDungeon(rng, { layout, big = 0, pits = .5, water = 0, secret = null } = {}) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const L = layout || rng.pick(['halls', 'maze', 'cathedral', 'rings']), plan = PLAN[L](rng, big), rooms = plan.rooms, g = secret ? padded(plan.g, rooms, PAD) : plan.g;
    // убрать касания углами: такие щели выглядят дырами
    for (let it = 0; it < 3; it++) for (let j = 2; j < g.h - 2; j++) for (let i = 2; i < g.w - 2; i++) { const a = g.at(i, j), b = g.at(i + 1, j), c = g.at(i, j + 1), d = g.at(i + 1, j + 1); if (a && d && !b && !c) g.set(i + 1, j, FLOOR); else if (b && c && !a && !d) g.set(i, j, FLOOR); }
    const D = { grid: g, rooms, layout: L, pillars: [], doors: [], seed: rng.seed };
    if (rooms.length < (L === 'boss' ? 3 : 6)) continue;
    // стартовая комната: крайняя; выход — самая дальняя по пути
    let s = rooms[0]; if (L === 'halls' || L === 'maze') s = rng.pick([...rooms].sort((a, b) => a.w * a.h - b.w * b.h).slice(0, 4)); else if (L === 'rings') s = rng.pick(rooms.slice(1));
    decorate(D, rng, s, pits, water);
    const m = distances(g, s.cx, s.cz); let ok = true; for (const r of rooms) { const p = g.near(r.cx, r.cz, .4, 7); r.p = p; r.dist = p ? m[Math.floor(p.z) * g.w + Math.floor(p.x)] : 65535; if (r.dist === 65535) ok = false; } if (!ok) continue;
    g.fd.fill(65535); const far = [...rooms].filter(r => r !== s).sort((a, b) => b.dist - a.dist); s.kind = 'start'; const near = (r, way, gap) => r.dist < way * 10 /* шаг сетки в дороге считается за 10 */ || Math.hypot(r.p.x - s.p.x, r.p.z - s.p.z) < gap; // близко от входа: по дороге или по прямой, в метрах
    if (L === 'boss') { rooms[1].kind = 'boss'; rooms[2].kind = 'vault'; D.exit = rooms[2]; } else {
      const mid = g.w / 2 + (secret ? PAD / 2 : 0) /* запас камня лежит только слева и сверху */, ex = L === 'cathedral' ? far.find(r => Math.abs(r.cx - mid) < 3 && !r.hall) || far[0] : far[0]; if (near(ex, 42, 26) && attempt < 24) continue; ex.kind = 'exit'; D.exit = ex; if (ex.deco === 'pit') { for (const [i, j] of ex.cells) if (g.at(i, j) === PIT || g.at(i, j) === WATER) g.set(i, j, FLOOR); ex.deco = null; } // лестнице нужен ровный пол
      const rest = far.filter(r => r !== ex && !r.hall); const off = rest.filter(r => !near(r, 34, 22)); if (off.length < 1 && attempt < 24) continue; // хранилище кристалла — в стороне от прямого пути и не у самого входа
      const cr = (off.length ? off : rest).sort((a, b) => (Math.hypot(b.cx - ex.cx, b.cz - ex.cz) + b.dist * .06) - (Math.hypot(a.cx - ex.cx, a.cz - ex.cz) + a.dist * .06))[0]; cr.kind = 'crystal'; D.crystal = cr;
      const pool = rng.shuffle(rest.filter(r => r !== cr)); const K = ['treasure', 'shrine', 'ambush', 'crypt', 'library']; for (const r of pool) r.kind = K.length && rng.chance(.72) ? K.shift() : 'normal'; for (const r of rooms) r.kind ||= r.hall ? 'hall' : 'normal';
    }
    findDoors(D); if (water > 0) grottos(D, rng, water); D.start = s; if (secret && !(D.secret = hideRoom(D, rng.fork(), secret)) && attempt < 24) continue; /* негде спрятать комнату: складываем ярус заново */ return D;
  }
  throw new Error('не удалось построить подземелье');
}
const PAD = 8; // запас камня вокруг: в нём прячется тайная комната
/** Сетка с запасом камня слева и сверху: оттуда комната видна, когда камера стоит как обычно. */
function padded(g, rooms, n) {
  const q = new Grid(g.w + n, g.h + n); for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { const a = j * g.w + i, b = (j + n) * q.w + i + n; q.c[b] = g.c[a]; q.room[b] = g.room[a]; }
  for (const r of rooms) { r.x0 += n; r.x1 += n; r.z0 += n; r.z1 += n; r.cx += n; r.cz += n; r.cells = r.cells.map(([i, j]) => [i + n, j + n]); } return q;
}
/** Тайная комната в толще камня за глухой стеной. В сетке она остаётся камнем, пока стену не проломят. */
function hideRoom(D, rng, kind) {
  const g = D.grid, W = g.w, C = [], pil = new Set(D.pillars.map(p => p.j * W + p.i)), rock = (i, j) => i > 1 && j > 1 && i < W - 2 && j < g.h - 2 && g.at(i, j) === WALL && !pil.has(j * W + i), S = D.start;
  for (const [nx, nz] of [[1, 0], [0, 1]]) { const tx = nz, tz = nx; // стена смотрит на игрока: вправо или вниз
    for (let j = 3; j < g.h - 3; j++) for (let i = 3; i < W - 3; i++) {
      let ok = true; for (let q = -1; q <= 2 && ok; q++) { const a = i + tx * q, b = j + tz * q; if (!rock(a, b)) ok = false; for (let d = 1; d <= 2 && ok; d++) if (g.at(a + nx * d, b + nz * d) !== FLOOR || pil.has((b + nz * d) * W + a + nx * d)) ok = false; } if (!ok) continue; // ровная стена, перед ней пол
      const x = i + (nx ? 1 : 1), z = j + (nz ? 1 : 1), R = g.room[(j + nz) * W + i + nx], r = R >= 0 ? D.rooms[R] : null; if (r && (r === S || r.kind === 'crystal' || r.kind === 'exit')) continue; if (D.doors.some(d => Math.hypot(d.x - x, d.z - z) < 3.4) || Math.hypot(S.p.x - x, S.p.z - z) < 12) continue;
      for (const [w, h] of [[8, 6], [7, 6], [7, 5], [6, 5]]) for (const o of [2, 1, 3, w - 4]) { // w вдоль стены, h в глубину, o — отступ прохода от края
        if (o < 1 || o > w - 3) continue; const u0 = nz ? i - o : i - h, v0 = nz ? j - h : j - o, u1 = nz ? u0 + w - 1 : i - 1, v1 = nz ? j - 1 : v0 + w - 1; let fit = true;
        for (let b = v0 - 2; b <= v1 + 2 && fit; b++) for (let a = u0 - 2; a <= u1 + 2; a++) { const front = nz ? b > v1 : a > u1; if (front && (nz ? b > v1 + 1 : a > u1 + 1)) continue; if (!rock(a, b)) { fit = false; break; } } if (!fit) continue;
        C.push({ i, j, nx, nz, x0: u0, z0: v0, x1: u1, z1: v1, w: nz ? w : h, h: nz ? h : w, room: R, s: w * h * .05 + (R >= 0 ? .9 : 0) + rng.next() * 2.4 }); break; }
    } }
  if (!C.length) return null; const s = C.reduce((a, b) => (b.s > a.s ? b : a)); s.kind = kind; s.cx = (s.x0 + s.x1 + 1) / 2; s.cz = (s.z0 + s.z1 + 1) / 2; s.cells = []; for (let b = s.z0; b <= s.z1; b++) for (let a = s.x0; a <= s.x1; a++) s.cells.push([a, b]);
  s.door = [[s.i, s.j], [s.i + s.nz, s.j + s.nx]]; s.x = s.i + 1; s.z = s.j + 1; /* лицо стены: середина прохода */ if (s.nz) s.fx = s.i + 1, s.fz = s.j + 1; else s.fx = s.i + 1, s.fz = s.j + 1; s.n = C.length; return s;
}
function distances(g, x, z) { const p = g.near(x, z, .3, 5); g.flow(p.x, p.z, 1e6, true); return g.fd; }

function decorate(D, rng, start, pits, water) {
  const g = D.grid, pil = (i, j, k = 'column') => { if (g.at(i, j) !== FLOOR) return; g.set(i, j, WALL); D.pillars.push({ i, j, k }); };
  for (const r of D.rooms) {
    const cx = r.x0 + r.w / 2, cz = r.z0 + r.h / 2, big = r.w >= 11 && r.h >= 11;
    if (r.arena) { r.deco = rng.pick(['ring', 'four', 'ring']); const n = r.deco === 'ring' ? 8 : 4, R = r.w * .33, a0 = r.deco === 'ring' ? Math.PI / 8 : Math.PI / 4; for (let k = 0; k < n; k++) { const a = a0 + k / n * 6.283; pil(Math.floor(cx + Math.cos(a) * R), Math.floor(cz + Math.sin(a) * R)); } continue; }
    if (r.hall && r.h > r.w * 1.4) { for (let j = r.z0 + 3; j < r.z1 - 1; j += 4) { pil(r.x0 + 2, j); pil(r.x1 - 2, j); } r.deco = 'nave'; continue; }
    if (r === start) continue;
    const t = rng.next();
    if (r.w >= 8 && r.h >= 8 && rng.chance(water * .55) && cornerPond(g, r, rng)) { r.deco = 'pond'; continue; }
    if (big && t < pits * .55) { // провал в центре с проходом по краю
      const HOLE = rng.chance(water) ? WATER : PIT, m = 3, save = g.c.slice(); const rd = r.shape === 'round' || r.shape === 'oct'; for (const [i, j] of r.cells) { const u = Math.abs(i + .5 - cx), v = Math.abs(j + .5 - cz); if (rd ? Math.hypot(u, v) < r.w / 2 - m - .4 : u < r.w / 2 - m && v < r.h / 2 - m) g.set(i, j, HOLE); }
      const br = rng.next(); if (br < .6) for (const [i, j] of r.cells) if (g.at(i, j) === HOLE && (br < .3 ? Math.abs(i + .5 - cx) < 1.6 : Math.abs(j + .5 - cz) < 1.6)) g.set(i, j, FLOOR); r.deco = 'pit'; if (r.cells.filter(([i, j]) => g.at(i, j) === HOLE).length < 6) { g.c.set(save); r.deco = null; }
    } else if (big && t < pits * .55 + .3) { r.deco = 'columns'; const o = r.w > 13 ? 3 : 2; for (const [a, b] of [[r.x0 + o, r.z0 + o], [r.x1 - o, r.z0 + o], [r.x0 + o, r.z1 - o], [r.x1 - o, r.z1 - o]]) if (r.cells.some(([i, j]) => i === a && j === b)) pil(a, b); }
    else if (r.w >= 9 && r.h >= 9 && t > .86) { r.deco = 'cpillar'; const a = Math.floor(cx), b = Math.floor(cz); for (const [i, j] of [[a - 1, b - 1], [a, b - 1], [a - 1, b], [a, b]]) g.set(i, j, WALL); }
  }
}
/** Заводь в углу зала (в дальних от камеры углах, где её хорошо видно); проходы не трогаем. */
function cornerPond(g, r, rng) {
  const spots = rng.shuffle([[r.x0, r.z0], [r.x0, r.z0], [r.x0, r.cz], [r.cx, r.z0], [r.x1 + 1, r.z0], [r.x0, r.z1 + 1]]), a = rng.range(0, 6.28), ex = rng.range(.75, 1.3);
  for (const [x, z] of spots) {
    const R = Math.min(4.2, Math.min(r.w, r.h) * rng.range(.34, .46)), L = r.cells.filter(([i, j]) => { const u = (i + .5 - x) * ex, v = (j + .5 - z) / ex; return Math.hypot(u, v) < R * (1 + .16 * Math.sin(Math.atan2(v, u) * 3 + a)); });
    if (L.length < 5) continue;
    // рядом не должно быть входов в зал
    if (L.some(([i, j]) => { for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) if (g.at(i + p, j + q) === FLOOR && g.room[(j + q) * g.w + i + p] !== r.id) return true; return false; })) continue;
    for (const [i, j] of L) g.set(i, j, WATER);
    return true;
  }
  return false;
}
/** Гроты: в толще стены вынимается полость с водой, открытая в проход, а иногда и насквозь, в соседний зал. */
function grottos(D, rng, k) {
  const g = D.grid, W = g.w, H = g.h, bad = new Uint8Array(W * H), C = []; let floor = 0; for (const c of g.c) if (c === FLOOR) floor++;
  for (const d of D.doors) for (let q = -2; q <= 2; q++) for (let p = -2 - Math.ceil(d.w / 2); p <= 2 + Math.ceil(d.w / 2); p++) { const i = Math.floor(d.dx ? d.x + q : d.x + p), j = Math.floor(d.dx ? d.z + p : d.z + q); if (i >= 0 && j >= 0 && i < W && j < H) bad[j * W + i] = 1; }
  for (const p of D.pillars) bad[p.j * W + p.i] = 1;
  const SZ = [[3, 2], [4, 2], [5, 2], [6, 2], [2, 3], [2, 4], [2, 5], [2, 6], [3, 3], [4, 3], [5, 3], [6, 3], [3, 4], [3, 5], [3, 6], [4, 4], [5, 4], [4, 5], [6, 4], [4, 6]];
  const look = (i, j, w, h) => { // окна с каждой стороны: сколько клеток пола подряд
    for (let b = j; b < j + h; b++) for (let a = i; a < i + w; a++) if (g.at(a, b) !== WALL || bad[b * W + a]) return null;
    const run = (n, f) => { let best = 0, c = 0; for (let q = 0; q < n; q++) { const v = f(q); if (v === FLOOR) best = Math.max(best, ++c); else if (v === WALL) c = 0; else return -1; } return best; };
    const N = run(w, q => g.at(i + q, j - 1)), S = run(w, q => g.at(i + q, j + h)), O = run(h, q => g.at(i - 1, j + q)), E = run(h, q => g.at(i + w, j + q)); if (N < 0 || S < 0 || O < 0 || E < 0) return null;
    for (const [a, b, da, db] of [[i - 1, j - 1, 1, 1], [i + w, j - 1, -1, 1], [i - 1, j + h, 1, -1], [i + w, j + h, -1, -1]]) if (g.at(a, b) !== WALL && g.at(a + da, b) === WALL && g.at(a, b + db) === WALL) return null;
    if (D.layout === 'boss') { let id = null; for (let b = j - 1; b <= j + h; b++) for (let a = i - 1; a <= i + w; a++) if (g.at(a, b) === FLOOR) { const q = g.room[b * W + a]; if (q < 0 || (id !== null && q !== id)) return null; id = q; } } // в чертоге пруд открыт только в одну комнату: иначе по воде обойти бы преграду
    return { N, S, O, E };
  };
  for (let j = 3; j < H - 4; j++) for (let i = 3; i < W - 4; i++) { if (g.at(i, j) !== WALL) continue; for (const [w, h] of SZ) { if (i + w > W - 3 || j + h > H - 3) continue; const o = look(i, j, w, h); if (!o || Math.max(o.S, o.E) < 2) continue; const thru = (o.S >= 2 && o.N >= 2) || (o.E >= 2 && o.O >= 2); C.push({ i, j, w, h, o, s: rng.next() * 1.6 + (o.S >= 2) + (o.E >= 2) + thru * 1.2 + w * h * .05 }); } }
  C.sort((a, b) => b.s - a.s); D.ponds = []; const max = Math.min(9, Math.max(1, Math.round(floor / 170 * k)));
  for (const c of C) {
    if (D.ponds.length >= max) break; const x = c.i + c.w / 2, z = c.j + c.h / 2; if (D.ponds.some(p => Math.hypot(p.x - x, p.z - z) < 9) || !look(c.i, c.j, c.w, c.h)) continue;
    for (let b = c.j; b < c.j + c.h; b++) for (let a = c.i; a < c.i + c.w; a++) g.set(a, b, WATER);
    // скруглить глухие углы
    if (c.w > 2 && c.h > 2) for (const [a, b, da, db] of [[c.i, c.j, -1, -1], [c.i + c.w - 1, c.j, 1, -1], [c.i, c.j + c.h - 1, -1, 1], [c.i + c.w - 1, c.j + c.h - 1, 1, 1]]) if (rng.chance(.6) && g.at(a + da, b) === WALL && g.at(a, b + db) === WALL) g.set(a, b, WALL);
    D.ponds.push({ x, z, w: c.w, h: c.h });
  }
}
function findDoors(D) { // проёмы между комнатами и коридорами — для арок
  const g = D.grid; for (const r of D.rooms) { r.doors = [];
    const scan = (dx, dz) => { const S = new Map(); for (const [i, j] of r.cells) { const a = i + dx, b = j + dz; if (g.at(a, b) === FLOOR && g.room[b * g.w + a] !== r.id && g.at(i, j) === FLOOR) { const k = dx ? a : b; if (!S.has(k)) S.set(k, []); S.get(k).push(dx ? b : a); } } for (const [k, l] of S) { l.sort((a, b) => a - b); let s = l[0], p = s; const end = e => { const w = e - s + 1; if (w >= 2 && w <= 5) { const a = s - 1, b = e + 1, ok = dx ? !g.at(k, a) && !g.at(k, b) : !g.at(a, k) && !g.at(b, k); if (ok) { const d = dx ? { x: k + (dx > 0 ? 0 : 1), z: s + w / 2, w, dx, dz } : { x: s + w / 2, z: k + (dz > 0 ? 0 : 1), w, dx, dz }; r.doors.push(d); D.doors.push(d); } } }; for (let n = 1; n < l.length; n++) { if (l[n] !== p + 1) { end(p); s = l[n]; } p = l[n]; } end(p); } };
    scan(1, 0); scan(-1, 0); scan(0, 1); scan(0, -1);
  }
}
