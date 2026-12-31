// Тайные комнаты: глухая стена, которую надо найти и проломить, сторож за ней и то, что он сторожит.
// За поход их три, по одной на ярус, и все разные: казна, оружейная, усыпальница.
import * as THREE from 'three';
import { SECRETS, CAGE, cageKit } from '../world/secret.js';
import { repaint } from '../world/level.js';
import { FLOOR } from '../world/grid.js';
import { chest, meshOf } from '../world/objects.js';
import { coffinLid } from '../world/props.js';
import { Kit } from '../gfx/kit.js';
import { itemGeo, heapGeo } from '../gfx/itemgeo.js';
import { propMaterial } from './combat.js';
import { ELITE, GRADES, OATH, LEG } from './data.js';
import { makeItem, dropLevel } from './items.js';
import { Foe } from './foe.js';
import { Shade } from './shade.js';
import { RNG, TAU, rnd, hyp, clamp } from '../core/util.js';
import { _t } from '../lang.js';

/** GUARD и LORD: во сколько раз сторож казны и хозяин усыпальницы крепче и злее обычного вожака своего рода. Громила силён и сам по себе. */
const GUARD = { brute: [.95, .85], shield: [2.0, 1.12], necro: [2.6, 1.2], cultist: [2.6, 1.2] }, LORD = { shield: [2.4, 1.15], skel: [3.2, 1.3], necro: [3.0, 1.25] };
const DUST = [.44, .40, .35], GOLD = [1.5, 1.08, .42], VAULT = [[.52, .17, .13], [1.05, .74, .24], [.34, .05, .09]]; // дерево, оковка и подкладка сундука казны

/** Что за стеной на этом ярусе; null — там уже побывали. */
export const secretKind = (run, n) => (run.sec?.[n] ? null : new RNG(run.seed + 4177).shuffle(Object.keys(SECRETS))[n - 1]);

export const Secrets = {
  secretKind,
  /** Заселить комнату, пока она ещё замурована. */
  laySecret(P, rng, types) {
    const X = P.secret = P.level.secret || null; if (!X) return; const S = X.S, sp = X.spots, g = P.grid, add = m => { X.B.add(m); return m; }, put = (m, x, y, z, ry = sp.ry) => { m.position.set(x, y, z); m.rotation.y = ry; return add(m); }, G = this.diff.guard, kind = X.kind = S.kind; X.P = P; X.hits = 0; X.guards = []; X.inter = [];
    X.wall = { snare: true, secret: true, kind: 'wall', x: S.fx + S.nx * .12, z: S.fz + S.nz * .12, r: .9, h: 2.1, t: 99, rise: 0, hp: 3, hitT: -9, own: false, wob: 0, struck: (q, dir, foe) => { const dx = this.hero.x - S.fx, dz = this.hero.z - S.fz; if (!foe && dx * S.nx + dz * S.nz > 0 && hyp(dx, dz) < 12) this.crackWall(X); } }; P.level.breakables.push(X.wall);
    const o = this.look; this.look = P.look; const pack = { list: [], route: [], ri: 0 }, foe = (type, u, v, q = {}) => { const p = sp.at(u, v), f = new Foe(this, type, { x: p.x, z: p.z, L: P.L, v: rng.int(0, 1), yaw: sp.ry, pack, state: 'tomb', ...q }); f.tomb0 = true; pack.list.push(f); X.guards.push(f); return f; }, affix = n => rng.shuffle(Object.keys(ELITE).filter(k => k !== 'vamp')).slice(0, n) /* кровопийца с таким запасом здоровья непобедим */, nA = Math.min(this.diff.eliteAff, 1 + Math.floor(P.L / 5)), has = L => L.filter(t => types.includes(t));
    if (kind === 'vault') {
      const big = has(['brute', 'shield', 'necro', 'cultist']), small = has(['skel', 'ghoul', 'archer']); const b = big.length ? rng.pick(big.slice(0, 2)) : types[0], [hk, dk] = GUARD[b] || [2, 1.12]; foe(b, 0, 2.7, { elite: affix(nA), hpK: hk, dmgK: dk }); for (let i = 0; i < 1 + G; i++) foe(small.length ? rng.pick(small) : types[0], [-1.5, 1.5, 0][i], [3.3, 3.3, 3.9][i]);
      const c = sp.chest, m = put(chest(2, VAULT), c.x, 0, c.z); m.scale.setScalar(1.18); X.heaps = sp.heaps.map(h => { const o = put(new THREE.Mesh(heapGeo(), propMaterial()), h.x, 0, h.z, rng.range(0, TAU)); o.scale.setScalar(h.s); return { m: o, x: h.x, z: h.z, s: h.s }; }); for (const d of [-.32, .32]) g.addBlocker(c.x + Math.cos(sp.ry) * d, c.z - Math.sin(sp.ry) * d, .40); const q = sp.at(0, 1.55); X.inter.push(X.chest = { type: 'chest', x: q.x, z: q.z, px: c.x, pz: c.z, r: 1.3, h: 1, pick: .8, tier: 2, name: _t('Сундук казны'), hint: _t('Открыть'), mesh: m, off: true, act: e => this.openVault(X, e) }); X.urns = sp.urns;
    } else if (kind === 'arms') {
      const cage = meshOf(cageKit()); X.cages = sp.stands.map((p, i) => ({ m: put(i ? cage.clone() : cage, p.x, 0, p.z), k: 1, x: p.x, z: p.z })); const p = sp.at(0, 2.7), f = new Shade(this, { x: p.x, z: p.z, L: P.L, yaw: sp.ry, pack, state: 'tomb' }); pack.list.push(f); X.guards.push(f); X.forge = () => { const own = new RNG(this.run.seed + 7793 + P.n * 131) /* вещи зависят от похода, а их уровень — от героя: перезагрузка их не меняет */, slots = own.shuffle(['weapon', 'chest', 'helm', 'gloves', 'boots', 'amulet', 'ring']).slice(0, 2); if (!slots.includes('weapon')) slots[1] = 'weapon'; const third = own.pick(['amulet', 'ring', 'chest', 'helm'].filter(s => !slots.includes(s)));
        return [slots[0], slots[1], third].map((slot, i) => makeItem(own, { L: dropLevel(own, this.hero.level), slot, min: 2, top: 3, up: i === 1 ? .45 : .10, ...(i === 1 && own.chance(LEG.secret) ? { grade: 4 } : {}) })); }; X.items = X.forge(); for (const it of X.items) itemGeo(it, () => {}); /* сетки готовятся заранее */
    } else {
      const bones = has(['shield', 'skel', 'necro']); const b = bones.length ? rng.pick(bones) : types[0], [hk, dk] = LORD[b] || [2.6, 1.2]; X.lord = foe(b, 0, Math.min(sp.dep - .9, 3.95), { elite: affix(Math.max(1, nA)), hpK: hk, dmgK: dk }); const kit = new Kit(0); coffinLid(kit, true); X.lid = put(meshOf(kit), sp.lid.x, sp.lid.y, sp.lid.z);
      const c = sp.at(0, 1.95), q = sp.at(1.05, 2.4); X.inter.push(X.coffin = { type: 'coffin', x: q.x, z: q.z, px: c.x, pz: c.z, r: 1.35, h: 1, pick: 1.0, name: _t('Саркофаг'), hint: _t('Сдвинуть крышку'), off: true, act: () => this.openTomb(X) });
    }
    this.look = o; P.foes.push(...X.guards); P.inter.push(...X.inter);
  },

  // ---------- стена ----------
  /** Каждый удар по стене слышен: за ней пусто. */
  crackWall(X) {
    if (X.open) return; const S = X.S, w = X.wall, n = 3 - --w.hp, x = S.fx + S.nx * .1, z = S.fz + S.nz * .1, y = 1.1; this.audio.play('crash', { x, z, v: .9, p: .62 }); this.audio.play('slam', { x, z, v: .30 + .1 * n }); this.shake(.12 + .06 * n); this.hitStop(.04);
    this.fx.burst(10 + n * 5, x, y, z, { r: .4, dir: [S.nx, .35, S.nz], cone: .8, v0: 1, v1: 4.2, life: .9, c: DUST, s: .06, tile: 8, g: -11, add: 0, lit: 1, spin: 13, floor: 1 }); this.fx.burst(7, x, y, z, { r: .5, dir: [S.nx, .2, S.nz], cone: .9, v0: .4, v1: 1.6, life: 1.2, c: DUST, tile: 1, s: .22, s1: .85, add: 0, lit: 1, a: .42, drag: 2.2 });
    for (let i = 0; i < 1 + n; i++) this.brick(X, rnd.range(-.7, .7), rnd.range(.6, 1.8), .5); if (w.hp > 0) X.more.forEach((m, i) => { m.visible = i === n - 1; }); else this.openSecret(X);
  },
  /** Камень, вылетевший из стены: u вдоль неё, y высота. */
  brick(X, u, y, k = 1, s = rnd.range(.75, 1.25)) { const S = X.S, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd.range(-1, 1), rnd.range(0, 6), rnd.range(-1, 1))), v = rnd.range(1.2, 3.8) * k, t = rnd.range(-1, 1) * k; this.wreck.add('brick', S.fx + S.nz * u + S.nx * .12, y, S.fz + S.nx * u + S.nz * .12, q, S.nx * v + S.nz * t, rnd.range(.4, 2.2) * k, S.nz * v + S.nx * t, rnd.range(-1, 1), rnd.range(-1, 1), rnd.range(-1, 1), rnd.range(3, 11) * rnd.sign(), s); },
  /** Стена рушится: за ней комната, которой нет на карте. */
  openSecret(X) {
    if (X.open) return; const { S, P } = X, g = P.grid, L = P.level, B = L.breakables, H = this.hero, x = S.fx, z = S.fz; X.open = true; X.t = 0; B.splice(B.indexOf(X.wall), 1); X.A.visible = false; X.B.visible = true; for (const [i, j] of X.cells) { g.set(i, j, FLOOR); }
    L.veil.open(X.cells); repaint(L.lvl, g, X.win); this.gfx.lf.relight(g, l => l.x + l.r > X.win.i0 && l.x - l.r < X.win.i1 && l.z + l.r > X.win.j0 && l.z - l.r < X.win.j1); for (const l of X.lights) l.on = 1; this.ui?.map?.redo(P, X.win); this.flowT = 0;
    for (const q of X.inter) q.off = false; for (const u of X.urns || []) this.lateBreak('urn', u.x, u.z); if (X.items) { X.items = X.forge(); this.setStands(X); } /* пока стена стояла, герой мог вырасти */
    this.audio.play('slam', { x, z, v: 1 }); this.audio.play('crash', { x, z, v: 1, p: .5 }); this.audio.play('bones', { x, z, v: .5, p: .6 }); this.shake(.5); this.hitStop(.07); this.fx.wave({ x, y: .9, z, r: 4.5, dur: .55, k: .8, flat: 0 }); for (let i = 0; i < 22; i++) this.brick(X, rnd.range(-.95, .95), rnd.range(.15, 2.6));
    this.fx.burst(34, x, 1.1, z, { r: .8, dir: [S.nx, .25, S.nz], cone: 1, v0: .5, v1: 3, life: 1.9, c: DUST, tile: 1, s: .45, s1: 1.7, add: 0, lit: 1, a: .46, drag: 1.8 }); this.fx.burst(40, x, 1.2, z, { r: .7, dir: [S.nx, .5, S.nz], cone: .9, v0: 1.4, v1: 6, life: 1, c: DUST, s: .07, tile: 8, g: -11, add: 0, lit: 1, spin: 13, floor: 1 }); this.fx.burst(12, x - S.nx * .8, .8, z - S.nz * .8, { r: .8, v0: .1, v1: .5, life: 2.4, c: DUST, tile: 1, s: .7, s1: 1.9, add: 0, lit: 1, a: .34, drag: 1 });
    this.after(.75, () => { if (this.place === P && !H.dead) this.ui?.banner(SECRETS[X.kind], _t('Сюда давно никто не входил'), 3); }); if (X.kind === 'arms') this.after(.35, () => { const f = X.guards[0]; if (!f.dead) { f.state = 'idle'; f.show(); } }); this.stat('secrets', 1);
  },
  /** Утварь, которая до сих пор была замурована. */
  lateBreak(kind, x, z) { const L = this.level, b = { kind, x, z, v: rnd.int(0, 2), ry: rnd.range(0, TAU), r: .27 }; if (L.lateBreak && this.grid.free(x, z, .25)) L.lateBreak(b); },

  // ---------- внутри ----------
  /** Награда тайника: редкая или эпическая вещь, а иногда и легендарная. */
  prize(X) { const r = this.lot(20 + X.P.n); return r.chance(LEG.secret) ? this.trophy(r) : this.find({ min: 2, top: 3, up: .30 }, r); },
  purse(L) { return (11 + rnd.next() * 9) * (1 + .17 * (L - 1)) * this.hero.s.gold; },
  /** Груды золота в казне: стражи больше нет — герой подбирает их на ходу, как монеты. */
  updHeaps(X, dt) {
    const H = this.hero, all = X.heaps.reduce((s, h) => s + h.s, 0); for (const h of X.heaps) {
      if (h.got) continue; if (rnd.chance(dt * 2.4)) this.fx.p({ x: h.x + rnd.range(-.35, .35) * h.s, y: rnd.range(.15, .35), z: h.z + rnd.range(-.35, .35) * h.s, vy: .35, life: .7, c: GOLD, s: .06, s1: .01, tile: 6 }); if (H.dead || hyp(H.x - h.x, H.z - h.z) > .62 + .45 * h.s) continue;
      h.got = true; const m = h.m, s = h.s; this.spawnGold(this.purse(X.P.L) * 4 * s / all, h.x, h.z); this.audio.play('gold', { x: h.x, z: h.z }); this.fx.burst(16, h.x, .25, h.z, { r: .25 * s, v0: .5, v1: 2.2, up: 1.4, life: .8, c: GOLD, s: .05, s1: .01, tile: 6, g: -2 }); this.ghosts.push({ t: 0, dur: .28, up: (d, q) => { const k = 1 - q.t / q.dur; m.scale.set(s * (.6 + .4 * k), s * k, s * (.6 + .4 * k)); }, end: () => { m.visible = false; } });
    }
  },
  updSecret(dt) {
    const X = this.place?.secret, H = this.hero; if (!X) return; const S = X.S;
    if (!X.open) { const d = hyp(H.x - S.fx, H.z - S.fz); if (d < 8 && !H.dead && (X.next = (X.next ?? 1.2) - dt) < 0) { X.next = rnd.range(4, 8); this.sift(X, d); } return; } // из щели сыплется пыль
    X.t += dt; const i = Math.floor(H.x), j = Math.floor(H.z), inside = i >= S.x0 && i <= S.x1 && j >= S.z0 && j <= S.z1; if (inside && !X.woke && X.kind !== 'tomb') { X.woke = true; if (X.kind === 'vault') { this.audio.play('gate', { x: H.x, z: H.z, v: .6 }); this.shake(.25); X.guards.forEach((f, n) => this.after(.1 + n * .25, () => { if (!f.dead) f.alarm('pack'); })); } }
    if (!X.done && X.guards.every(f => f.dead || f.gone)) this.secretDone(X); if (X.done && X.heaps) this.updHeaps(X, dt);
    if (X.cages) this.updCages(X, dt); if (X.stands) for (const l of X.stands) { if (l.gone) continue; const k = l.barred ? .22 : X.done ? 1 : .35, c = GRADES[l.item.grade].rgb; if (!l.barred) l.mesh.rotation.y += dt * .5; this.gfx.lf.add(l.x, 1.3, l.z, 2.6, c, .55 * k); }
  },
  sift(X, d) { const S = X.S, u = rnd.range(-.5, .5), x = S.fx + S.nz * u + S.nx * .08, z = S.fz + S.nx * u + S.nz * .08; this.fx.burst(9, x, rnd.range(.9, 1.7), z, { r: .10, v0: .05, v1: .35, life: 1.1, c: DUST, s: .030, tile: 8, g: -5, add: 0, lit: 1, spin: 9, floor: 1 }); this.fx.burst(3, x, 1.2, z, { r: .15, v0: .05, v1: .25, life: 1.7, c: DUST, tile: 1, s: .10, s1: .45, add: 0, lit: 1, a: .30, drag: 1 }); if (d < 6) this.audio.play('clack', { x, z, v: .22, p: 1.3 }); },
  /** Сторожей больше нет: награда ждёт. */
  secretDone(X) {
    X.done = true; const S = X.S, H = this.hero; if (X.kind === 'arms') { this.audio.play('holy', { v: .6 }); for (const l of X.stands || []) if (!l.gone) { this.flash(l.x, l.z, GRADES[l.item.grade].rgb, 5, 1.8, .8); this.fx.burst(18, l.x, 1.1, l.z, { r: .3, v0: .3, v1: 1.6, up: 1, life: 1.1, c: GRADES[l.item.grade].rgb, s: .06, s1: .01, tile: 6 }); this.beamOf(l); } this.ui?.note(_t('Оружейная открыта'), _t('Возьмёте одну вещь, и остальные запрёт решётка'), 'good'); }
    if (X.kind === 'tomb') { const it = this.owe(this.prize(X)), c = X.spots.at(0, 1.95); H.buff('oath', OATH.t); H.recalc(); this.claim(X); this.after(.5, () => { this.audio.play('shrine', { x: c.x, z: c.z }); this.flash(c.x, c.z, GOLD, 9, 2.6, 1); this.fx.burst(46, c.x, .9, c.z, { r: .5, v0: .5, v1: 2.6, up: 1.3, life: 1.5, c: GOLD, s: .07, s1: .01, tile: [0, 6], drag: 1.4 }); this.presentItem(it, { x: c.x, y: .55, z: c.z }, { x: c.x + S.nx * 1.7, z: c.z + S.nz * 1.7 }, .35); this.ui?.note(OATH.name, OATH.text, 'good'); }); }
  },
  claim(X) { const r = this.run; if (r) { r.sec ||= {}; if (!r.sec[X.P.n]) this.hero.tl.sec++; r.sec[X.P.n] = 1; this.saveNow(); } },
  /** Сундук казны не открыть, пока жив хоть один сторож. */
  openVault(X, q) {
    if (q.open) return; const n = X.guards.filter(f => !f.dead && !f.gone).length; if (n) { this.audio.play('deny'); this.text(q.px, 1.9, q.pz, _t`стража ещё жива: ${n}`, { c: '#ffe0a8', s: 17 }); for (const f of X.guards) if (!f.dead) f.alarm('pack'); return; }
    const L = X.P.L, it = this.owe(this.prize(X)); this.claim(X); this.openChest(q); this.after(.4, () => { this.presentItem(it, { x: q.px, y: .55, z: q.pz }, { x: q.x + (q.x - q.px) * .5, z: q.z + (q.z - q.pz) * .5 }, .75); for (let i = 0; i < 2; i++) this.spawnGold(this.purse(L), q.x, q.z, .1 + i * .11); /* остальное золото комнаты лежит грудами */ this.fx.burst(40, q.px, .7, q.pz, { r: .3, v0: 1, v1: 4, up: 1.8, life: 1.3, c: GOLD, s: .06, s1: .01, tile: 6, g: -2.6 }); });
  },
  openTomb(X) {
    if (X.woke) return; X.woke = true; const q = X.coffin, m = X.lid, x0 = m.position.x, z0 = m.position.z, y0 = m.position.y, side = X.spots.at(1, 0), c0 = X.spots.at(0, 0), ux = side.x - c0.x, uz = side.z - c0.z, r0 = m.rotation.y; q.off = true; this.audio.play('gate', { x: q.px, z: q.pz, v: .9 }); this.shake(.3);
    this.ghosts.push({ t: 0, dur: 1.15, up: (dt, g) => { const k = clamp(g.t / g.dur), s = Math.min(1, k / .62), e = s * s * (3 - 2 * s), f = clamp((k - .62) / .38); m.position.set(x0 - ux * (.98 * e + .10 * f), y0 - .60 * f * f, z0 - uz * (.98 * e + .10 * f)); m.rotation.set(0, r0, 0); m.rotateZ(.95 * f * f); if (rnd.chance(dt * 30)) this.fx.p({ x: x0 + rnd.range(-.4, .4), y: y0, z: z0 + rnd.range(-.8, .8), vx: rnd.range(-.4, .4), vy: .2, vz: rnd.range(-.4, .4), life: 1.1, c: DUST, tile: 1, s: .14, s1: .55, add: 0, lit: 1, a: .4, drag: 2 }); }, end: () => { m.position.set(x0 - ux * 1.08, y0 - .60, z0 - uz * 1.08); m.rotation.set(0, r0, 0); m.rotateZ(.95); this.audio.play('slam', { x: x0, z: z0, v: .7 }); this.shake(.25); this.fx.burst(12, x0 - ux, .2, z0 - uz, { r: .5, v0: .5, v1: 1.8, life: 1, c: DUST, tile: 1, s: .2, s1: .7, add: 0, lit: 1, a: .45, drag: 2 }); } });
    this.flash(q.px, q.pz, [.5, 1.1, 1.3], 7, 1.6, 1.2); this.after(.55, () => { for (const f of X.guards) if (!f.dead) f.alarm('pack'); });
  },

  // ---------- оружейная ----------
  /** Вещи на постаментах: это обычная добыча, только взять можно одну. */
  setStands(X) {
    X.stands = X.items.map((item, i) => { const p = X.spots.stands[i], g = new THREE.Group(), l = { t: 1, kind: 'item', item, x: p.x, z: p.z, x0: p.x, z0: p.z, tx: p.x, tz: p.z, y: .74, rest: true, skip: true, stand: X, mesh: g }; this.gfx.scene.add(g); this.loot.push(l);
      itemGeo(item, geo => { if (l.gone) return; const m = new THREE.Mesh(geo, propMaterial()), k = { weapon: .98, helm: 1.35, chest: 1.0, gloves: 1.45, boots: 1.2, amulet: 1.5, ring: 1.9 }[item.slot]; m.castShadow = true; m.scale.setScalar(k); if (item.slot === 'weapon') { m.rotation.x = Math.PI; const u = geo.userData; m.position.y = .10 + (u.tip || .9) * k; } else { geo.computeBoundingBox(); const b = geo.boundingBox; m.position.y = .10 - b.min.y * k; } g.add(m); }); return l; });
  },
  beamOf(l) { const c = GRADES[l.item.grade]; if (!l.beam && l.item.grade >= 2) l.beam = this.fx.beam({ x: l.x, z: l.z, h: 1.6 + l.item.grade * .75, w: .10 + l.item.grade * .035, c: c.rgb.map(v => v * .75), ta: .42 + l.item.grade * .10 }); },
  mayTake(l) { const X = l.stand; if (l.barred) return false; if (X.done) return true; if (!l.said || this.t - l.said > 1.5) { l.said = this.t; this.audio.play('deny'); this.text(l.x, 2.2, l.z, _t('Тень ещё стоит на страже'), { c: '#bcd6ff', s: 17 }); } l.skip = true; return false; },
  /** Одну вещь взяли: вокруг остальных из пола выходят решётки, и уже насовсем. */
  tookStand(l) { const X = l.stand; X.taken = true; this.claim(X); this.flyTo(l); for (const o of X.stands) if (o !== l && !o.gone) { o.barred = o.skip = true; if (o.beam) { o.beam.alive = false; o.beam = null; } this.ui?.unlabel(o); } this.loot = this.loot.filter(o => !o.gone); },
  /** Решётки: стоят, пока жива Тень, потом уходят в пол, а когда одну вещь взяли, разом закрывают остальные. */
  updCages(X, dt) {
    X.cages.forEach((c, i) => {
      const l = X.stands?.[i], up = !X.done || !!l?.barred; if (c.up !== up) { if (c.up !== undefined) { this.audio.play(up ? 'equip' : 'gate', { x: c.x, z: c.z, v: up ? .7 : .45 }); c.wait = up ? .10 + .09 * i : .25 + .18 * i; } c.up = up; } if ((c.wait = (c.wait || 0) - dt) > 0 || c.k === +up) return;
      c.k = clamp(c.k + (up ? dt / .19 : -dt / 1.25)); const e = up ? c.k * (2 - c.k) : c.k * c.k * (3 - 2 * c.k), m = c.m; m.position.y = -(CAGE.h + .05) * (1 - e); m.visible = c.k > 0;
      if (!up) { if (rnd.chance(dt * 26)) { const a = rnd.range(0, TAU); this.fx.p({ x: c.x + Math.cos(a) * CAGE.r, y: .06, z: c.z + Math.sin(a) * CAGE.r, vy: rnd.range(.1, .35), life: rnd.range(.6, 1.1), c: DUST, tile: 1, s: .07, s1: .30, add: 0, lit: 1, a: .32, drag: 1 }); } return; }
      if (c.k === 1) { this.audio.play('block', { x: c.x, z: c.z, v: .9 }); this.audio.play('slam', { x: c.x, z: c.z, v: .35 }); this.shake(.16); for (let j = 0; j < CAGE.n; j++) { const a = (j + .5) / CAGE.n * TAU, x = c.x + Math.cos(a) * CAGE.r, z = c.z + Math.sin(a) * CAGE.r; this.fx.burst(2, x, .08, z, { r: .03, v0: .8, v1: 2.6, up: .9, life: .4, c: [2.1, 1.35, .55], s: .032, s1: .008, tile: 3, mode: 1, g: -8 }); } }
    });
  },
};
