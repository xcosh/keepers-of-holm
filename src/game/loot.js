// Добыча: что падает с врагов, как она лежит на полу и подбирается.
import * as THREE from 'three';
import { GRADES, LEGEND } from './data.js';
import { makeItem, dropLevel } from './items.js';
import { itemGeo, coinGeo } from '../gfx/itemgeo.js';
import { propMaterial } from './combat.js';
import { crystalMaterial } from '../world/objects.js';
import { RNG, TAU, rnd, hyp, damp, clamp } from '../core/util.js';
import { _t } from '../lang.js';

let orbGeo = null, orbMat = null; const R = new RNG();
export const Loot = {
  dropLoot(f) {
    const H = this.hero, L = Math.max(1, f.L), g0 = (4 + 5 * R.next()) * (1 + .17 * (L - 1)) * H.s.gold; if (f.raised && R.chance(.8)) return;
    if (f.boss) {
      this.spawnItem(this.find({ min: 1, top: 3, bonus: 3 }), f.x, f.z, .2); for (let i = 0; i < 4; i++) this.spawnGold(g0 * 3, f.x, f.z, i * .08); this.spawnOrb(f.x, f.z); this.spawnOrb(f.x, f.z); /* остальное в ларцах, см. hoard.js */
    } else if (f.elite) { this.spawnItem(this.find({ min: 1, top: 3, bonus: 1.6 }), f.x, f.z, .1); if (R.chance(.35)) this.spawnItem(this.find({ top: 3, bonus: 1.3 }), f.x, f.z, .25); for (let i = 0; i < 3; i++) this.spawnGold(g0 * 1.6, f.x, f.z, i * .08); if (R.chance(.6)) this.spawnOrb(f.x, f.z); }
    else { H.dry = (H.dry || 0) + 1; if (R.chance(.075 * (f.d.big ? 3 : 1)) || H.dry > 24) { H.dry = 0; this.spawnItem(this.find(), f.x, f.z); } if (f.d.rich) { for (let i = 0; i < 2; i++) this.spawnGold(g0 * 1.7, f.x, f.z, i * .1); if (R.chance(.25)) this.spawnItem(this.find({ bonus: 1.2 }), f.x, f.z, .15); } else if (R.chance(.24)) this.spawnGold(g0, f.x, f.z); if (R.chance(H.hp < H.s.maxHp * .4 ? .13 : .06)) this.spawnOrb(f.x, f.z); }
  },
  dropSmash(b) { const H = this.hero, L = this.L || 1; if (this.mode === 'town') return; if (R.chance(.36)) this.spawnGold((1 + 1.2 * R.next()) * (1 + .15 * (L - 1)) * H.s.gold, b.x, b.z); else if (R.chance(.05)) this.spawnOrb(b.x, b.z); else if (R.chance(.022)) this.spawnItem(this.find(), b.x, b.z); },
  /** Находка: её уровень около уровня героя, иногда на вырост. Простые враги, ящики и урны дают не лучше редкой, вожаки, хозяин чертога, сундуки и дары Хольма — не лучше эпической.
   *  Легендарные вещи бывают только в тайниках, в последнем ларце хозяина и за печать. В лавках их нет. */
  find(o, r = R) { return makeItem(r, { L: dropLevel(r, this.hero.level), mf: this.hero.s.mf, top: 2, ...o }); },
  /** Жребий больших наград: у одного похода он всегда один, сколько ни перезаходи в игру. */
  lot(k) { return new RNG((this.run?.seed || 1) + k * 7919 + (this.hero.d.seals || 0) * 104729); },
  _put(o) { // дуга: вещь вылетает и падает рядом, но не за стену
    const g = this.grid, a = R.range(0, TAU), d = R.range(.5, 1.25), to = { x: 0, z: 0 }, see = g.opaque(Math.floor(o.x), Math.floor(o.z)) ? null : (x, z) => { to.x = x; to.z = z; return g.los(o, to); }, p = g.near(o.x + Math.cos(a) * d, o.z + Math.sin(a) * d, .42, 7, see) || { x: o.x, z: o.z }; const l = { t: -(o.delay || 0), x0: o.x, z0: o.z, x: o.x, z: o.z, y: .6, tx: p.x, tz: p.z, rest: false, ...o }; l.x = o.x; l.z = o.z; this.loot.push(l); return l;
  },
  spawnItem(item, x, z, delay = 0) {
    const l = this._put({ kind: 'item', item, x, z, delay }), g = new THREE.Group(); l.mesh = g; g.visible = false; this.gfx.scene.add(g);
    itemGeo(item, geo => { if (l.gone) return; const m = new THREE.Mesh(geo, propMaterial()), w = item.slot === 'weapon', k = { weapon: .92, helm: 1.25, chest: .95, gloves: 1.35, boots: 1.1, amulet: 1.1, ring: 1.35 }[item.slot]; m.castShadow = true; m.scale.setScalar(k); if (w) { m.rotation.set(Math.PI / 2 - .10, 0, R.range(0, TAU)); m.position.y = .05; } else if (item.slot === 'ring' || item.slot === 'amulet') { m.rotation.set(-1.15, 0, R.range(-.5, .5)); m.position.y = .08; } else { m.rotation.set(item.slot === 'chest' ? -1.05 : -.25, 0, 0); m.position.y = (geo.boundingBox ? -geo.boundingBox.min.y * k : .15) * (item.slot === 'chest' ? .45 : .95) + .02; } g.add(m); });
    g.rotation.y = R.range(0, TAU); return l;
  },
  /** Показать находку: вещь поднимается из сундука, поворачивается в своём свете и только потом ложится на пол. from — откуда {x, y, z}, to — куда {x, z}. */
  presentItem(item, from, to, delay = 0) {
    const l = this.spawnItem(item, to.x, to.z), p = this.grid.near(to.x, to.z, .42, 3) || to, up = new THREE.Group(), K = { weapon: 1.05, helm: 1.5, chest: 1.1, gloves: 1.6, boots: 1.35, amulet: 1.9, ring: 2.3 }[item.slot]; l.tx = p.x; l.tz = p.z; l.hold = 1.5; l.show = { t: -delay, ...from, up, beam: null }; l.mesh.add(up);
    itemGeo(item, geo => { if (l.gone || !l.show) return; const m = new THREE.Mesh(geo, propMaterial()); m.castShadow = true; m.scale.setScalar(K); if (item.slot === 'weapon') { m.position.y = -(geo.userData.tip || .9) * K * .42; m.rotation.z = .16; } else { geo.computeBoundingBox(); const b = geo.boundingBox; m.position.y = -(b.min.y + b.max.y) / 2 * K; } up.add(m); }, false, true); return l;
  },
  /** Ход показа: подъём, пауза, спуск. true — вещь ещё в воздухе. */
  updShow(l, dt) {
    const S = l.show, g = l.mesh, A = .80, B = 1.25, C = .55; if ((S.t += dt) < 0) { g.visible = false; return true; } if (!S.beam && !S.up.children.length && (S.late = (S.late || 0) + dt) < 2) { S.t = 0; g.visible = false; return true; } /* вещь ещё лепится: пустой луч не показываем */ const c = GRADES[l.item.grade].rgb, k = clamp(S.t / A), q = clamp((S.t - A - B) / C), e = 1 - (1 - k) ** 3, w = q * q * (3 - 2 * q), top = 1.72 + Math.sin(S.t * 2.2) * .035, on = Math.min(1, k * 1.4) * (1 - q);
    if (!S.beam) { S.beam = this.fx.beam({ x: S.x, z: S.z, y: S.y, h: 3.0, w: .24, c: c.map(v => v * .8), ta: .55 }); this.audio.play('holy', { x: S.x, z: S.z, v: .55 }); this.flash(S.x, S.z, c, 7, 2, .9); g.visible = true; g.rotation.set(0, 0, 0); } for (const m of g.children) m.visible = m === S.up; /* лежачая копия может долепиться посреди показа */
    if (S.t >= A + B + C) { this.endShow(l); return false; }
    l.x = S.x + (l.tx - S.x) * w; l.z = S.z + (l.tz - S.z) * w; l.y = (S.y + (top - S.y) * e) * (1 - w) + .30 * w + Math.sin(w * Math.PI) * .25; S.beam.ta = .55 * (1 - q); g.position.set(l.x, l.y, l.z); g.scale.setScalar((.25 + .75 * e) * (1 - .15 * w)); S.up.rotation.y = this.yaw + .5 + (1 - e) * 5 + Math.max(0, S.t - A * .5) * 1.5; this.gfx.lf.add(l.x, l.y, l.z, 4.2, c, 1.15 * on + .2);
    this.fx.p({ x: l.x, y: l.y, z: l.z, life: .10, c, s: 1.05, s1: 1.15, a: .20 * on, tile: 0 }); for (let n = dt * 30 * on + rnd.next(); n > 1; n--) { const a = rnd.range(0, TAU), r = rnd.range(.45, .75); this.fx.p({ x: l.x + Math.cos(a) * r, y: l.y + rnd.range(-.45, .35), z: l.z + Math.sin(a) * r, vx: -Math.sin(a) * .9, vy: rnd.range(.15, .6), vz: Math.cos(a) * .9, life: rnd.range(.5, .9), c, s: .05, s1: .01, tile: rnd.chance(.35) ? 6 : 0, drag: 1 }); } return true;
  },
  endShow(l) { const S = l.show, g = l.mesh; if (S.beam) S.beam.alive = false; g.remove(S.up); for (const m of g.children) m.visible = true; l.show = null; l.t = .55; l.x = l.tx; l.z = l.tz; l.y = 0; g.scale.setScalar(1); },
  /** Главная награда записана за героем, пока он её не поднимет: ни закрытая страница, ни конец похода, ни полная сумка её не отнимут. */
  owe(it) { (this.hero.d.owed ||= []).push(it); return it; },
  paid(it) { const D = this.hero.d.owed, i = D ? D.indexOf(it) : -1; if (i >= 0) D.splice(i, 1); },
  /** Герой в Хольме: что записано за ним и нигде больше не лежит, попадает в сумку, а если она полна, ложится рядом. Скажет об этом foundLate. */
  payOwed() {
    this.oweGift(); const H = this.hero, here = new Set([...this.loot, ...(this.floor?.loot || [])].filter(l => !l.gone).map(l => l.item)); for (const it of (H.d.owed || []).slice()) { if (here.has(it)) continue; if (H.take(it)) { this.paid(it); (this.late ||= []).push(it); } else { this.spawnItem(it, H.x + .9, H.z + .9); (this.lateOut ||= []).push(it); } }
  },
  /** Выбранная вещь летит к герою, а не исчезает на месте. */
  flyTo(l) {
    const m = l.mesh, H = this.hero, c = GRADES[l.item.grade].rgb, x = l.x, y = l.y, z = l.z; this.gfx.scene.remove(m); l.mesh = new THREE.Group(); this.gfx.scene.add(m); this.flash(x, z, c, 6, 2, .7); this.fx.burst(26, x, y + .5, z, { r: .25, v0: .3, v1: 1.8, up: .9, life: 1.1, c, s: .06, s1: .01, tile: [0, 6], drag: 1.2 });
    this.ghosts.push({ t: 0, dur: .95, up: (dt, q) => { const k = clamp(q.t / q.dur), e = k * k * (3 - 2 * k), s = 1 - .8 * clamp((k - .55) / .45); m.position.set(x + (H.x - x) * e, y + Math.sin(k * Math.PI) * .75 + (.85 - y) * e, z + (H.z - z) * e); m.scale.setScalar(s); m.rotation.y += dt * (3 + 8 * k); this.gfx.lf.add(m.position.x, m.position.y + .5, m.position.z, 3.4, c, .9); this.fx.p({ x: m.position.x + rnd.range(-.12, .12), y: m.position.y + .45 + rnd.range(-.3, .3), z: m.position.z + rnd.range(-.12, .12), life: .55, c, s: .07, s1: .01, tile: 0 }); }, end: () => { this.gfx.scene.remove(m); this.fx.burst(14, H.x, 1.1, H.z, { r: .3, v0: .4, v1: 1.6, up: .5, life: .7, c, s: .05, s1: .01, tile: 6 }); } });
  },
  /** Золото рассыпается отдельными монетами и само летит к герою. */
  spawnGold(n, x, z, delay = 0) {
    n = Math.max(1, Math.round(n)); const k = Math.min(n, clamp(Math.round(2 + Math.sqrt(n) * .55), 3, 9)); let left = n; for (let i = 0; i < k; i++) {
      const q = i === k - 1 ? left : Math.floor(n / k); left -= q; const l = this._put({ kind: 'gold', n: q, x, z, delay: delay + i * .03, first: !i, wait: .30 + R.next() * .35, sp: R.range(14, 24), rx: R.range(-.25, .25), rz: R.range(-.25, .25) }); l.mesh = new THREE.Mesh(coinGeo(), propMaterial()); l.mesh.castShadow = true; l.mesh.scale.setScalar(R.range(.92, 1.12)); l.mesh.rotation.y = R.range(0, TAU); l.mesh.visible = false; this.gfx.scene.add(l.mesh);
    }
  },
  spawnOrb(x, z, delay = 0) { orbGeo ||= new THREE.IcosahedronGeometry(.13, 2); orbMat ||= crystalMaterial([1.5, .10, .12], 1.2, [1.6, .4, .3]); const l = this._put({ kind: 'orb', x, z, delay }); l.mesh = new THREE.Mesh(orbGeo, orbMat); l.mesh.visible = false; this.gfx.scene.add(l.mesh); return l; },
  updLoot(dt) {
    const H = this.hero, fx = this.fx, now = this.t; for (const l of this.loot) {
      if (l.show && this.updShow(l, dt)) continue; const pt = l.t; l.t += dt; if (l.t < 0) continue; const m = l.mesh; if (pt <= 0) m.visible = true; const d = hyp(H.x - l.x, H.z - l.z), far = d > 18;
      if (l.t < .55) { const k = l.t / .55; l.x = l.x0 + (l.tx - l.x0) * k; l.z = l.z0 + (l.tz - l.z0) * k; l.y = .5 * (1 - k) + Math.sin(k * Math.PI) * (l.kind === 'gold' ? 1.35 : 1.15); m.rotation.x = l.kind === 'item' ? k * TAU : l.kind === 'gold' ? l.t * l.sp : 0; }
      else if (l.kind === 'gold' && l.t < .78) { if (pt < .55) this.audio.play('clink', { x: l.x, z: l.z, v: .5 }); const k = (l.t - .55) / .23; l.x = l.tx; l.z = l.tz; l.y = Math.sin(k * Math.PI) * .24; m.rotation.x = l.t * l.sp; }
      else if (!l.rest) { l.rest = true; l.x = l.tx; l.z = l.tz; l.y = 0; m.rotation.x = l.rx || 0; m.rotation.z = l.rz || 0; if (l.kind === 'item') { const G = GRADES[l.item.grade]; this.audio.play('drop', { x: l.x, z: l.z, grade: l.item.grade }); if (l.item.grade >= 2) { l.beam = fx.beam({ x: l.x, z: l.z, h: 1.6 + l.item.grade * .75, w: .10 + l.item.grade * .035, c: G.rgb.map(v => v * .75), ta: .42 + l.item.grade * .10 }); fx.burst(8 + l.item.grade * 4, l.x, .2, l.z, { v0: .6, v1: 2.4, up: 1, life: .9, c: G.rgb, s: .06, s1: .01, tile: 6, g: -2 }); } if (l.item.grade === 4) { this.flash(l.x, l.z, G.rgb, 9, 2.4, .8); this.ui?.legendFound(l); } } }
      else { // притяжение золота и сфер
        const mag = l.kind === 'gold' ? (l.t > .78 + l.wait ? 11 : 0) : l.kind === 'orb' ? (H.hp < H.s.maxHp * .995 ? 2.4 : 0) : 0; if (H.soul) l.pull = false; if (mag && d < mag && !H.dead && !H.soul) l.pull = true; if (l.pull && !H.dead) { l.pv = (l.pv || 2) + dt * 26; const s = Math.min(d, l.pv * dt); l.x += (H.x - l.x) / (d || 1) * s; l.z += (H.z - l.z) / (d || 1) * s; l.y = damp(l.y, .95, 8, dt); if (l.kind === 'gold') { m.rotation.x += dt * 16; if (d < 14 && rnd.chance(dt * 26)) fx.p({ x: l.x, y: l.y, z: l.z, vy: -.2, life: .35, c: [1.6, 1.05, .30], s: .045, s1: .01, tile: 0 }); } if (d < .5) { this.pick(l); continue; } }
        else if (l.kind === 'item' && l.t > .8 + (l.hold || 0) && d < 1.05 && !H.dead && !H.soul && this.set.pickup >= 0 && l.item.grade >= this.set.pickup && !l.skip && !l.stand) { this.pick(l); continue; }
      }
      m.position.set(l.x, l.y + (l.kind === 'orb' ? .30 + Math.sin(now * 2.4 + l.x) * .05 : l.kind === 'gold' ? .035 : 0), l.z); if (far) continue;
      if (l.kind === 'gold') { if (l.first) this.gfx.lf.add(l.x, .5, l.z, 2.1, [1.25, .85, .30], .42); if (l.rest && !l.pull && rnd.chance(dt * 2.4)) fx.p({ x: l.x + rnd.range(-.04, .04), y: .10, z: l.z + rnd.range(-.04, .04), life: .42, c: [2.2, 1.7, .8], s: .02, s1: .15, a: .9, tile: 6, rot: rnd.range(0, 1) }); }
      if (l.kind === 'orb') { this.gfx.lf.add(l.x, .5, l.z, 2.6, [1.3, .18, .16], .5); m.rotation.y = now * 1.5; if (rnd.chance(dt * 5)) fx.p({ x: l.x + rnd.range(-.15, .15), y: .3, z: l.z + rnd.range(-.15, .15), vy: .5, life: .8, c: [1.5, .2, .18], s: .035, s1: .01, tile: 0 }); }
      else if (l.kind === 'item' && l.rest && l.item.grade >= 2) { const c = GRADES[l.item.grade].rgb; this.gfx.lf.add(l.x, .6 + l.y, l.z, 2 + l.item.grade * .5, c, .28 + l.item.grade * .08); if (rnd.chance(dt * (2 + l.item.grade * 2))) fx.p({ x: l.x + rnd.range(-.3, .3), y: .1 + l.y, z: l.z + rnd.range(-.3, .3), vy: rnd.range(.4, 1.1), life: 1.2, c, s: .035, s1: .008, tile: l.item.grade === 4 ? 6 : 0 }); }
    } this.loot = this.loot.filter(l => !l.gone); if (this.goldAcc && now > this.goldAt) { this.text(H.x, 2.25, H.z, _t`+${this.goldAcc} золота`, { c: '#ffd75c', s: 18 }); this.goldAcc = 0; }
  },
  pick(l) {
    if (l.gone) return true; const H = this.hero; if (l.stand && !this.mayTake(l)) return false; if (l.kind === 'item') { if (!H.take(l.item)) { if (!l.said || this.t - l.said > 4) { l.said = this.t; this.text(H.x, 2.2, H.z, _t('сумка полна'), { c: '#ff9a7a', s: 17 }); this.audio.play('deny'); } l.skip = true; return false; } this.audio.play('item', { x: l.x, z: l.z }); this.ui?.gotItem(l.item); this.paid(l.item); if (l.stand) this.tookStand(l); }
    else if (l.kind === 'gold') { H.gold += l.n; H.tl.gold += l.n; this.stat('gold', l.n); this.coinK = this.t - (this.coinT ?? -9) < .5 ? Math.min(8, (this.coinK || 0) + 1) : 0; this.coinT = this.t; this.goldAcc = (this.goldAcc || 0) + l.n; this.goldAt = this.t + .25; this.audio.play('coin', { k: this.coinK, v: .7 }); this.ui?.touch('gold'); }
    else { H.heal(H.s.maxHp * .15 * (1 + .20 * H.rank('breath')), 'orb'); this.audio.play('orb'); }
    this.dropMesh(l); return true;
  },
  dropMesh(l) { l.gone = true; this.gfx.scene.remove(l.mesh); if (l.beam) l.beam.alive = false; if (l.show?.beam) l.show.beam.alive = false; this.ui?.unlabel(l); },
};
export { LEGEND };
