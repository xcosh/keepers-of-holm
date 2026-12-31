// Заселение яруса: отряды по ролям, дозоры, вожаки, засады в гробницах.
import { POOL, ELITE } from './data.js';
import { Foe } from './foe.js';
import { Boss } from './boss.js';
import { stockPonds } from './deep.js';
import { TAU, hyp } from '../core/util.js';

// [вид, от, до, …]: отряды, где враги помогают друг другу
const SQUADS = [
  ['skel', 2, 4, 'archer', 1, 2], ['shield', 1, 2, 'archer', 1, 2, 'skel', 0, 2], ['shield', 1, 2, 'necro', 1, 1, 'skel', 1, 3], ['necro', 1, 1, 'skel', 3, 4], ['ghoul', 4, 6], ['ghoul', 2, 3, 'bloat', 1, 2], ['cultist', 1, 2, 'ghoul', 2, 4], ['cultist', 1, 2, 'skel', 2, 3], ['cultist', 1, 1, 'brute', 1, 1, 'ghoul', 1, 2],
  ['wraith', 2, 3], ['wraith', 1, 2, 'archer', 1, 2], ['wraith', 1, 2, 'skel', 2, 3], ['brute', 1, 1, 'skel', 2, 3], ['brute', 1, 1, 'ghoul', 2, 3], ['bloat', 1, 2, 'archer', 1, 2], ['bloat', 2, 3, 'cultist', 1, 1], ['shield', 2, 2, 'wraith', 1, 2],
];
const LEAD = { brute: 1.4, shield: 1.2, necro: 1.1, skel: 1, cultist: 1.1, ghoul: .9, wraith: 1, archer: .6, bloat: 0 };
/** Виды врагов, которые встретятся на ярусе: по ним заранее готовятся сетки. */
export function cast(rng, key) { const P = POOL[key], k = Object.keys(P); while (k.length > 5) { const l = k.filter(t => t !== 'skel' && t !== 'ghoul'); k.splice(k.indexOf(rng.pick(l)), 1); } return k; }
/** Кого приводит с собой босс. */
export const RETINUE = { king: ['skel', 'shield', 'archer'], weeper: [], colossus: ['ghoul'] };

export function populate(G, place, rng, { L, types, floor = 0, boss = null, cycle = 0, ward = 0 }) {
  const D = place.D, g = place.grid, P = POOL[place.theme.key], out = [], traps = [], squads = SQUADS.map(s => { let w = 1; for (let i = 0; i < s.length; i += 3) w *= types.includes(s[i]) ? P[s[i]] : 0; return [Math.pow(w, 1 / (s.length / 3)), s]; }).filter(e => e[0] > 0); if (!squads.length) squads.push([1, [types[0], 2, 4]]);
  const add = (type, x, z, o) => { const p = g.near(x, z, .45, 5); if (!p) return null; const f = new Foe(G, type, { x: p.x, z: p.z, L: place.L, v: rng.int(0, 1), ...o }); out.push(f); return f; }; const minion = types.includes('ghoul') ? 'ghoul' : 'skel'; G.look.minion = minion;
  const affix = n => { const k = rng.shuffle(Object.keys(ELITE)); return k.slice(0, n); };
  const squad = (r, x, z, { elite = false, k = 1, patrol = false, spread = 1.7 } = {}) => {
    const s = rng.weighted(squads), pack = { list: [], route: [], ri: 0 }, list = []; for (let i = 0; i < s.length; i += 3) { let n = rng.int(s[i + 1], s[i + 2]); if (s[i] !== 'brute' && s[i] !== 'necro') n = Math.round(n * k); for (let q = 0; q < n; q++) list.push(s[i]); }
    let li = -1; if (elite) { li = list.reduce((b, t, i) => (LEAD[t] > (LEAD[list[b]] ?? -1) ? i : b), 0); } const yaw = rng.range(0, TAU); list.forEach((t, i) => { const a = i / list.length * TAU + rng.range(-.4, .4), d = i ? spread * rng.range(.6, 1.15) : 0, f = add(t, x + Math.cos(a) * d, z + Math.sin(a) * d, { pack, yaw: yaw + rng.range(-.8, .8), elite: i === li ? affix(Math.min(G.diff.eliteAff, 1 + floor + Math.floor(cycle / 2), 1 + Math.floor(place.L / 5))) : null, state: patrol ? 'patrol' : 'idle' }); if (f) pack.list.push(f); });
    if (elite) pack.list.sort((a, b) => !!b.elite - !!a.elite); if (patrol && r) { const cs = r.cells.filter(([i, j]) => g.free(i + .5, j + .5, .6)); for (let i = 0; i < 4 && cs.length; i++) { const c = rng.pick(cs); pack.route.push({ x: c[0] + .5, z: c[1] + .5 }); } if (pack.route.length < 2) for (const f of pack.list) f.state = 'idle'; } return pack;
  };
  const spot = r => { for (let i = 0; i < 30; i++) { const c = rng.pick(r.cells); if (g.free(c[0] + .5, c[1] + .5, .7)) return { x: c[0] + .5, z: c[1] + .5 }; } return r.p; }, K = .85 + floor * .10 + cycle * .06 + (G.diff.guard - 1) * .08;
  place.squad = (x, z, o) => squad(null, x, z, o); place.guards = []; place.door = []; // стража кристалла и стража лестницы
  /** Новая стража для вернувшегося кристалла: кто встанет, решает жребий. */
  place.watch = n => { const duo = types.filter(t => t !== 'brute' && t !== 'bloat' && t !== 'necro'), c = D.rooms.find(r => r.kind === 'crystal'), out2 = []; for (let i = 0; i < n; i++) { const f = add(rng.pick(duo.length ? duo : [minion]), c.p.x + 3, c.p.z, {}); if (f) out2.push(f); } return out2; };
  /** Расставить стражу вокруг: парами и поодаль, чтобы осторожный герой мог выманивать их по очереди. */
  place.ring = (list, q) => {
    const m = Math.ceil(list.length / 2), a0 = rng.range(0, TAU); let pack = null; list.forEach((f, i) => { const k = i >> 1, a = a0 + k / m * TAU + (i % 2) * .30, p = g.near(q.x + Math.sin(a) * 4.4, q.z + Math.cos(a) * 4.4, .45, 5); if (!(i % 2)) pack = { list: [], route: [], ri: 0 }; if (p) { f.x = f.home.x = p.x; f.z = f.home.z = p.z; f.post = { x: p.x, z: p.z }; } f.vx = f.vz = f.kx = f.kz = 0; f.risen = true; f.state = 'idle'; f.seen = 0; f.path = null; f.pack = pack; pack.list.push(f); f.yaw = f.wy = Math.atan2(f.x - q.x, f.z - q.z); });
  };
  if (boss) { const r = D.rooms[1], b = new Boss(G, boss, { x: r.cx, z: r.cz, L, hpK: cycle ? 1 : .9, dmgK: cycle ? 1 : .88, yaw: Math.atan2(D.start.p.x - r.cx, D.start.p.z - r.cz) }); out.push(b); place.boss = b; return { foes: out, traps }; }
  for (const r of D.rooms) {
    if (r.kind === 'start') continue; const area = r.cells.filter(([i, j]) => g.at(i, j) === 1).length; if (r.kind === 'crystal') { place.guards.push(...squad(r, r.p.x + 1.4, r.p.z + 1.4, { elite: true, k: K, spread: 2.2 }).list); if (floor > 0 || G.diff.guard > 1) { const s = spot(r); place.guards.push(...squad(r, s.x, s.z, { k: K * .7 }).list); } if (ward) { const w = place.watch(ward); place.ring(w, r.p); place.guards.push(...w); } continue; }
    if (r.kind === 'ambush' || r.kind === 'crypt') { const T = place.level.tombs.filter(t => t.room === r.id), foes = [], bones = ['skel', 'archer', 'shield'].filter(t => types.includes(t)); for (const t of T) if (rng.chance(r.kind === 'ambush' ? .9 : .5)) { const p = g.near(t.x + rng.sign() * 1.1, t.z, .4, 3); if (p) { const f = add(bones.length ? rng.pick(bones) : minion, p.x, p.z, { state: 'tomb' }); if (f) foes.push(f); } } if (foes.length) { traps.push({ x: r.p.x, z: r.p.z, r: Math.min(r.w, r.h) * .32 + .8, foes, room: r }); if (r.kind === 'ambush') continue; } }
    if (r.kind === 'exit') { const s = spot(r); place.door.push(...squad(r, s.x, s.z, { elite: floor > 0 || rng.chance(.5), k: K }).list); continue; } if (r.kind === 'shrine' && rng.chance(.5)) continue; const n = area > 130 ? 2 : area > 26 ? 1 : rng.chance(.5) ? 1 : 0, used = []; for (let i = 0; i < n; i++) { let s = spot(r); for (let q = 0; q < 12 && used.some(u => hyp(u.x - s.x, u.z - s.z) < 6); q++) s = spot(r); used.push(s); squad(r, s.x, s.z, { k: K, patrol: r.hall || rng.chance(.4), elite: rng.chance(.05 + cycle * .02 + (G.diff.guard === 2 ? .04 : 0)) }); }
  }
  // дозоры в коридорах, подальше от входа
  const S = D.start.p, cor = []; for (let j = 2; j < g.h - 2; j++) for (let i = 2; i < g.w - 2; i++) if (g.at(i, j) === 1 && g.room[j * g.w + i] < 0 && hyp(i - S.x, j - S.z) > 13 && g.free(i + .5, j + .5, .5)) cor.push([i, j]); for (let n = Math.min(2 + floor, Math.floor(cor.length / 90)); n > 0; n--) { const c = rng.pick(cor); if (out.some(f => hyp(f.x - c[0], f.z - c[1]) < 7)) continue; squad(null, c[0] + .5, c[1] + .5, { k: K * .75, spread: 1.1 }); }
  // у самого входа тихо
  const deep = stockPonds(G, place, { L, floor }); const far = f => hyp(f.x - S.x, f.z - S.z) > 8.5 || f.state === 'tomb'; place.guards = place.guards.filter(far); place.door = place.door.filter(far); for (const f of [...place.guards, ...place.door]) f.post = { x: f.home.x, z: f.home.z }; /* сюда страж вернётся, потеряв героя */ return { foes: out.filter(far).concat(deep), traps };
}
