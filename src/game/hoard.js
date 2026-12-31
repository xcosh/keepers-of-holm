// Добыча хозяина чертога: вокруг павшего поднимаются ларцы и раскрываются один за другим, самый богатый последним.
import { casket } from '../world/objects.js';
import { LEGEND, LEG } from './data.js';
import { TAU, clamp, rnd, hyp } from '../core/util.js';

const FROM = 1.7, GAP = .15, OPEN = 3.0, BEAT = .44, PAUSE = .55; /* когда встают, через сколько следующий; когда раскрываются; заминка перед последним */
const GOLD = [1.6, 1.12, .40], back = k => { const c = 1.9, q = k - 1; return 1 + (c + 1) * q * q * q + c * q * q; };

export const Hoard = {
  /** Ларцы строятся вместе с чертогом и до победы лежат под полом. */
  layHoard(P, kind) {
    const n = 5, one = casket(kind), L = []; for (let i = 0; i < n; i++) { const m = i ? one.clone() : one; m.visible = false; m.position.y = -3; P.level.group.add(m); L.push({ m }); }
    for (const q of L) q.lid = q.m.children[q.m.children.length - 1]; P.hoard = { list: L, t: -1, done: false };
  },
  /** Хозяин пал: места по кругу, лицом к нему и на виду. Только в самом зале и не у проходов, и каждый можно обойти кругом: дорога к великому кристаллу всегда свободна. */
  raiseHoard(b) {
    const P = this.place, h = P.hoard, H = this.hero, g = this.grid; if (!h || h.t >= 0) return; const n = h.list.length, A = P.D.rooms[1], o = { x: b.x, z: clamp(b.z, A.z0 + 2.2, A.z1 - 1.2) } /* пал в проходе — ларцы встанут перед ним, в зале */, a0 = Math.atan2(H.x - o.x, H.z - o.z) + Math.PI / n, put = [], hall = (x, z) => z > A.z0 + .3 && z < A.z1 + .7 && g.los(o, { x, z }) && !P.bars.some(e => Math.abs(x - e.x) < e.w / 2 + 1.2 && (e.z > A.z1 ? A.z1 + 1 - z : z - A.z0) < 1.5); Object.assign(h, { t: 0, x: b.x, z: b.z, L: b.L, kind: b.kind, c: b.color.map((v, i) => v * .5 + GOLD[i] * .5) });
    h.list.forEach((q, i) => {
      let s = null; for (let k = 0; k < 75 && !s; k++) { const a = a0 + i / n * TAU + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .09, r = [3.3, 2.7, 4.0, 4.7, 5.5][k % 5], x = o.x + Math.sin(a) * r, z = o.z + Math.cos(a) * r; if (g.free(x, z, 1.2) && hall(x, z) && !put.some(e => hyp(e.x - x, e.z - z) < 1.9) && !this.inter.some(e => !e.off && hyp(e.x - x, e.z - z) < 1.8)) s = { x, z }; }
      if (!s) { q.none = true; s = g.near(o.x, o.z, .5, 6, (x, z) => hall(x, z) && !put.some(e => hyp(e.x - x, e.z - z) < 1.1)) || o; } /* совсем тесно: встанет поближе, но сквозь него можно пройти */ put.push(s); q.x = s.x; q.z = s.z; q.ry = Math.atan2(b.x - s.x, b.z - s.z); q.last = i === n - 1; q.s = q.last ? 1.02 : rnd.range(.74, .80);
    });
  },
  updHoard(dt) {
    const h = this.place?.hoard; if (!h || h.t < 0 || h.done) return; h.t += dt; const n = h.list.length, L = this.gfx.lf; h.list.forEach((q, i) => {
      const u = h.t - FROM - i * GAP; if (u <= 0) return; if (!q.up) this.riseCasket(h, q, i);
      const k = clamp(u / .62), e = 1 - (1 - k) ** 3; if (k < 1 || !q.set) { q.set = k >= 1; q.m.position.set(q.x + (k < 1 ? Math.sin(u * 61 + i) * .02 : 0), -.85 * q.s * (1 - e), q.z); }
      const o = h.t - OPEN - i * BEAT - (q.last ? PAUSE : 0); if (o <= 0) { const w = clamp(1 + o / .9); L.add(q.x, .6, q.z, 2.8, h.c, .42 + .9 * w * w, .3); if (w > 0 && rnd.chance(dt * 26 * w)) this.fx.p({ x: q.x + rnd.range(-.35, .35), y: .45, z: q.z + rnd.range(-.35, .35), vy: rnd.range(.5, 1.5), life: .7, c: GOLD, s: .05, s1: .01, tile: 6 }); return; } /* щель под крышкой светится всё сильнее */
      if (!q.open) { q.open = true; this.spill(h, q); } if (o < .5) q.lid.rotation.x = -1.80 * back(clamp(o / .46)); L.add(q.x, .7, q.z, q.last ? 4.5 : 3, h.c, (q.last ? 1.1 : .7) * Math.max(.18, 1 - o / 1.6), .3);
    }); if (h.t > OPEN + n * BEAT + PAUSE + 2) { h.done = true; for (const q of h.list) q.lid.rotation.x = -1.80; }
  },
  riseCasket(h, q, i) {
    q.up = true; q.m.visible = true; q.m.rotation.y = q.ry; q.m.scale.setScalar(q.s); if (!q.none) for (const d of [-.24, .24]) this.grid.addBlocker(q.x + Math.cos(q.ry) * d, q.z - Math.sin(q.ry) * d, .30); const x = q.x, z = q.z; if (!q.none) this.unwedge(x, z, .62);
    this.audio.play('gate', { x, z, v: .30 }); if (!i) this.shake(.22); this.fx.burst(9, x, .1, z, { r: .5, v0: .6, v1: 2, flat: .5, up: .4, life: 1.1, c: [.36, .31, .26], tile: 1, s: .22, s1: .75, add: 0, lit: 1, a: .5, drag: 2.2 }); this.fx.burst(7, x, .1, z, { r: .45, v0: 1.2, v1: 3.2, up: 1.2, life: .8, c: [.42, .38, .32], s: .06, tile: 8, g: -11, add: 0, lit: 1, spin: 12, floor: 1 }); this.fx.decal({ x, z, s: 1.05 * q.s, tile: 12, c: [.02, .018, .02], a: .8, life: 60, grow: .5, gt: .15 });
  },
  /** Хозяин пал. Пока герой ниже тридцатого уровня, в последнем ларце всегда легендарная вещь, потом в половине случаев; больше одной не бывает. Решается это сразу и записано в походе. */
  pledge() { if (this.run) this.run.gift = this.hero.level < LEG.sure || this.lot(7).chance(LEG.boss) ? 1 : 0; },
  /** Обещанная вещь переходит к герою, если её ларец уже не раскроется: чертог выброшен вместе с ним или страницу закрыли раньше. gone — чертога больше нет. */
  oweGift(gone) { const R = this.run; if (R?.gift && (gone || !(this.floor?.hoard?.t >= 0))) { R.gift = 0; this.owe(this.trophy(this.lot(8))); } },
  /** Через сколько секунд раскроется последний ларец. */
  hoardLeft(P = this.place) { const h = P?.hoard; return h && h.t >= 0 && !h.done ? Math.max(0, OPEN + (h.list.length - 1) * BEAT + PAUSE - h.t) : 0; },
  /** Крышка откинулась. В последнем ларце лучшее. */
  spill(h, q) {
    const H = this.hero, first = q.last && !!this.run?.gift, x = q.x + Math.sin(q.ry) * .62, z = q.z + Math.cos(q.ry) * .62, c = first ? [1.9, .95, .30] : h.c, big = q.last ? 1 : 0; this.audio.play('chest', { x: q.x, z: q.z, v: big ? 1.2 : .9 }); this.audio.play('clink', { x: q.x, z: q.z, v: .7 });
    this.flash(q.x, q.z, c, big ? 10 : 6, big ? 3 : 1.9, big ? 1.1 : .7); this.fx.burst(big ? 60 : 24, q.x, .55, q.z, { r: .28, v0: .8, v1: big ? 4.4 : 3, up: 1.9, life: 1.3, c, s: .06, s1: .01, tile: 6, g: -2.4 }); this.fx.p({ x: q.x, y: .07, z: q.z, life: .6, c, a: .55, s: .4, s1: big ? 3.4 : 1.7, tile: 5, mode: 2 }); if (big) { this.shake(.25); this.fx.wave({ x: q.x, y: .9, z: q.z, r: 4.5, dur: .6, k: .7, flat: 0 }); }
    const g0 = (4 + 5 * rnd.next()) * (1 + .17 * (h.L - 1)) * H.s.gold; for (let i = 0; i < (big ? 3 : 2); i++) this.spawnGold(g0 * 1.7, x, z, .06 + i * .10); if (first) this.run.gift = 0; const it = first ? this.owe(this.trophy(this.lot(8))) : this.find(big ? { grade: 3 } : { min: 1, top: 3, bonus: 2 }), l = big ? this.presentItem(it, { x: q.x, y: .5, z: q.z }, { x: q.x + (x - q.x) * 2.3, z: q.z + (z - q.z) * 2.3 }, .55) : this.spawnItem(it, x, z, .12); if (big) this.saveSoon(); void l;
  },
  /** Легендарная вещь: для навыков, которые герой знает, и такая, какой у него ещё нет. */
  trophy(r = rnd) { const H = this.hero, own = new Set([...Object.values(H.gear), ...H.bag, ...(H.stash || [])].filter(i => i?.power).map(i => i.power)), all = Object.keys(LEGEND), a = all.filter(k => !own.has(k) && (!LEGEND[k].sk || H.rank(LEGEND[k].sk) > 0)); return this.find({ power: r.pick(a.length ? a : all) }, r); },
};
