// Кто и что ждёт в прудах: удильщик с огоньком и находки на дне. Рыбы живут отдельно, в world/fish.js.
import { LOOK } from '../world/look.js';
import { WY } from '../world/water.js';
import { Foe } from './foe.js';
import { RNG, rnd, hyp, clamp, damp, TAU } from '../core/util.js';
import { _t } from '../lang.js';

/** Цвет огонька спорит с цветом воды, иначе его не заметить. */
export const lureOf = T => (T.pond.c[0] > T.pond.c[2] ? [.35, 1.5, 1.3] : [1.6, .50, 1.1]);

/** Логово: клетки пруда, по которым плавает удильщик. wait — сколько ещё сидит на дне, hunt — уже ранен и вернётся сам. */
class Lair {
  constructor(cells) { this.cells = cells; this.wait = 0; this.heat = 0; this.boil = 0; this.hunt = false; this.vx = this.vz = 0; this.t = rnd.range(0, 9); this.tx = null; this.tt = 0; this.bub = 0; this.rip = 0; }
  /** Ближайшая к точке клетка, но не ближе min. */
  near(x, z, min = 0) { let b = null, bd = 1e9; for (const c of this.cells) { const d = hyp(c[0] + .5 - x, c[1] + .5 - z); if (d >= min && d < bd) { bd = d; b = c; } } return b && { x: b[0] + .5, z: b[1] + .5, d: bd }; }
}

/** Населить пруды яруса. Возвращает затаившихся врагов, находки кладёт в список предметов. */
export function stockPonds(G, place, { L, floor }) {
  const rng = new RNG(place.look.seed) /* свой ряд чисел: вернулся на тот же ярус — находки лежат в тех же прудах */, lv = place.level, g = place.grid, S = place.D.start.p, out = []; if (!LOOK.ponds || !LOOK.deep || !lv.ponds?.length) return out; g.flow(S.x, S.z, 60000, true);
  const all = lv.ponds.map(p => ({ ...p, cells: p.cells.filter(c => g.walk(c[0], c[1]) && g.fdAt(c[0] + .5, c[1] + .5) < 60000 && lv.shore(c[0] + .5, c[1] + .5) > .12) })).filter(p => p.cells.length >= 4 && hyp(p.x - S.x, p.z - S.z) > 9).sort((a, b) => b.cells.length * rng.range(.5, 1) - a.cells.length * rng.range(.5, 1));
  const n = Math.min(Math.ceil(all.length / 2), 1 + (floor > 0 ? 1 : 0) + (rng.chance(.4) ? 1 : 0)), den = all.slice(0, n), rest = rng.shuffle(all.slice(n));
  for (const p of den) { const c = rng.pick(p.cells), f = new Foe(G, 'angler', { x: c[0] + .5, z: c[1] + .5, L, v: 0, state: 'tomb' }); f.deep = new Lair(p.cells); out.push(f); }
  const spots = rest.slice(0, 1 + (rng.chance(.5) ? 1 : 0)); if (den.length && rng.chance(.35)) spots.push(den[0]); // бывает, что находку стережёт хозяин
  for (const [i, p] of spots.entries()) { const c = rng.pick(p.cells), no = 's' + i; place.inter.push({ type: 'sunk', no, off: G.spent(place, no), x: c[0] + .5, z: c[1] + .5, r: 1.1, h: .5, pick: .8, name: _t('Что-то блестит на дне'), hint: _t('Достать'), cells: p.cells, act: q => G.openSunk(q) }); } return out;
}

export const Deep = {
  updDeep(dt) {
    const H = this.hero, lf = this.gfx.lf, C = this.look.tone.lure, fx = this.fx, life = this.level.life; if (!C) return;
    for (const f of this.foes) {
      const q = f.deep; if (!q || f.dead || f.gone) continue; if (f.state !== 'tomb') { if (f.body && f.dist < 20) { const b = .85 + .15 * Math.sin(this.t * 7 + f.seed), s = f.scale; lf.add(f.x + Math.sin(f.yaw) * .45 * s, 1.9 * s + f.y + f.gy, f.z + Math.cos(f.yaw) * .45 * s, 3.6, C, .50 * b * (f.act?.id === 'spit' ? 1.7 : 1)); } continue; }
      const d = hyp(H.x - f.x, H.z - f.z); if (d > 26) continue; if (q.wait > 0) { q.wait -= dt; continue; } q.t += dt;
      if (q.boil > 0) { // вода кипит: сейчас выскочит
        q.boil -= dt; for (let i = 0; i < 2; i++) if (rnd.chance(dt * 34)) { const a = rnd.range(0, TAU), r = rnd.range(.05, .55); fx.p({ x: f.x + Math.cos(a) * r, y: WY + .02, z: f.z + Math.sin(a) * r, vy: rnd.range(.6, 1.6), g: -7, life: .4, c: [.75, .88, .95], s: .035, s1: .02, tile: 9, add: .5, lit: 1 }); } if ((q.rip -= dt) < 0) { q.rip = .16; life?.ripple(f.x, f.z, 1); } lf.add(f.x, .3, f.z, 3.4, C, 1.0); if (q.boil <= 0) f.alarm('pack'); continue;
      }
      // плывёт к герою вдоль берега или бродит по пруду
      const hunt = q.hunt || (d < 10 && !H.dead); if ((q.tt -= dt) < 0) { q.tt = hunt ? .35 : rnd.range(2, 4.5); const c = hunt ? q.near(H.x, H.z, H.wet ? .9 : 0) : null, r = c || (() => { const e = q.cells[Math.floor(rnd.next() * q.cells.length)]; return { x: e[0] + .5, z: e[1] + .5 }; })(); q.tx = r.x; q.tz = r.z; }
      const ex = q.tx - f.x, ez = q.tz - f.z, e = hyp(ex, ez), v = e > .12 ? Math.min(hunt ? (q.hunt ? 3.4 : 1.7) : .7, e * 2.4) : 0; q.vx = damp(q.vx, e > .01 ? ex / e * v : 0, 3, dt); q.vz = damp(q.vz, e > .01 ? ez / e * v : 0, 3, dt); const nx = f.x + q.vx * dt, nz = f.z + q.vz * dt; if (this.grid.wet(nx, nz)) { f.x = nx; f.z = nz; } else { q.vx = q.vz = 0; q.tt = Math.min(q.tt, .2); }
      const k = (.55 + .45 * Math.sin(q.t * 1.9)) * (.7 + .3 * Math.sin(q.t * 5.3 + 1)); if (d < 19) { // огонёк под водой, пузыри, редкие круги
        lf.add(f.x, .1, f.z, 3.1, C, .34 + .52 * k); if (rnd.chance(dt * 13)) fx.p({ x: f.x + rnd.range(-.05, .05), y: WY + .035, z: f.z + rnd.range(-.05, .05), vx: q.vx * .7, vz: q.vz * .7, life: .8, c: C.map(w => w * (.26 + .40 * k)), s: .15, s1: .46, a: .38, tile: 0, add: 1 });
        if (rnd.chance(dt * 4.5)) { const a = rnd.range(0, TAU), r = rnd.range(.05, .3); fx.p({ x: f.x + Math.cos(a) * r, y: WY + .03, z: f.z + Math.sin(a) * r, vy: .05, life: .5, c: [.75, .9, .95], s: .014, s1: .038, a: .7, tile: 9, add: .6 }); } if ((q.rip -= dt) < 0) { q.rip = rnd.range(1.1, 2.2); life?.ripple(f.x, f.z, .4); if (rnd.chance(.4)) this.audio.play('drip', { x: f.x, z: f.z, v: .5 }); }
        if (d < 8) this.ui?.tut('lure', _t('Огонёк под водой плывёт за вами.'), 8, () => f.state === 'tomb' && this.foes.includes(f) && hyp(f.x - H.x, f.z - H.z) < 12); }
      const hot = !H.dead && (q.hunt || (d < (H.wet ? 3 : 2.5) && this.grid.los(f, H))); q.heat = clamp(q.heat + (hot ? dt * (H.wet ? 2 : 1) : -dt * .5), 0, 9); if (q.heat > .45 * this.diff.tele && (!q.hunt || d < 9)) { q.boil = .60 * this.diff.tele; q.heat = 0; this.audio.play('gurgle', { x: f.x, z: f.z }); }
    }
    for (const q of this.inter) if (q.type === 'sunk' && !q.off) { const d = hyp(q.x - H.x, q.z - H.z); if (d > 15) continue; if (rnd.chance(dt * 3)) { const a = rnd.range(0, TAU), r = rnd.range(0, .30); fx.p({ x: q.x + Math.cos(a) * r, y: WY + .05, z: q.z + Math.sin(a) * r, life: .55, c: [2, 1.45, .50], s: .20, s1: .03, tile: 6, spin: 3 }); } lf.add(q.x, .1, q.z, 1.7, [1.3, .95, .35], .34 + .08 * Math.sin(this.t * 2.2 + q.x)); if (d < 7) this.ui?.tut('sunk', _t('В воде что-то блестит. Щёлкните, чтобы достать.'), 7, () => !q.off && this.inter.includes(q) && hyp(q.x - H.x, q.z - H.z) < 12); }
  },
  /** Герой достаёт находку: золото и, если повезёт, вещь. */
  openSunk(q) {
    if (q.off) return; q.off = true; this.spend(q.no); const L = this.L, gold = () => (9 + rnd.next() * 9) * (1 + .17 * (L - 1)) * this.hero.s.gold; this.level.life?.splash(q.x, q.z, 1.2); this.audio.play('splash', { x: q.x, z: q.z, v: .7 }); this.flash(q.x, q.z, [1.4, 1, .5], 4, 1.4, .6);
    this.after(.18, () => { for (let i = 0; i < 3; i++) this.spawnGold(gold(), q.x, q.z, i * .09); if (rnd.chance(.6)) this.spawnItem(this.find({ top: 3, bonus: 1.7 }), q.x, q.z, .2); if (rnd.chance(.35)) this.spawnOrb(q.x, q.z, .3); }); for (const f of this.foes) if (f.deep?.cells === q.cells && f.state === 'tomb') f.deep.heat = 9;
  },
};
