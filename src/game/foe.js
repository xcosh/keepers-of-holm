// Враги: восприятие, движение, роли, атаки, ранения и смерть.
import * as THREE from 'three';
import { FOES, ELITE, ELITE_NAMES, ELITE_FEM, foeHP, foeDM, xpOf, PACE, bossDM } from './data.js';
import { IDLE } from '../gfx/rig.js';
import { FOE as CL } from '../gfx/clips.js';
import { Body, sculptGeo, sculptLater, isQueued } from '../gfx/body.js';
import * as MD from '../gfx/models.js';
import * as LD from '../gfx/lords.js';
import { enemyWeapon, shieldGeo } from '../gfx/gear.js';
import { lured } from './watch.js';
import { ahead, clear } from '../world/walk.js';
import { RNG, TAU, clamp, lerp, damp, dampAng, angDiff, turnTo, rnd, wob, hyp } from '../core/util.js';

/** Оболочка щита: полуширина и полувысота вокруг тела. */
const SHELL = { skel: [.66, .98], archer: [.66, .98], shield: [.80, .98], necro: [.72, 1.00], cultist: [.72, 1.02], wraith: [.72, 1.00], ghoul: [.80, .74], angler: [.95, .86], brute: [.92, 1.06], bloat: [.92, .92] };
const BULKS = { skel: 'skel', archer: 'skel', shield: 'skel', necro: 'robe', cultist: 'robe', ghoul: 'ghoul', brute: 'brute', bloat: 'bloat', king: 'king', colossus: 'brute', weeper: 'lady', angler: 'ghoul' };
/** Сетки и оружие для вида врага. Облик меняется от похода к походу: tone и зерно задаёт поход. */
export const foeSoon = (type, v, look) => foeLook(type, v, look, true), foeQueued = (type, v, look) => isQueued(`${type}:${v}:${look.id}`);
export function foeLook(type, v, look, soon = false) {
  const key = `${type}:${v}:${look.id}`, R = () => new RNG(look.seed + v * 77 + type.length * 13), T = look.tone; const mk = {
    skel: () => MD.skeletonSculpt('warrior', R(), T), archer: () => MD.skeletonSculpt('archer', R(), T), shield: () => MD.skeletonSculpt('shield', R(), T), necro: () => MD.skeletonSculpt('mage', R(), T),
    ghoul: () => MD.ghoulSculpt(R(), T), bloat: () => MD.bloatSculpt(R(), T), wraith: () => MD.wraithSculpt(R(), T), cultist: () => MD.cultistSculpt(R(), T), angler: () => MD.anglerSculpt(R(), T), brute: () => MD.bruteSculpt(R(), T),
    king: () => LD.kingSculpt(R(), T), weeper: () => LD.weeperSculpt(R(), T), colossus: () => LD.colossusSculpt(R(), T),
  }[type], thin = type === 'king' || type === 'colossus' || type === 'weeper' ? [.0018, .010] : [.0030, .013], make = () => { const d = mk(); d.opt = { lod: thin, ...d.opt }; return d; }; return soon ? sculptLater(key, make, () => {}) : sculptGeo(key, make); // soon — в несколько кадров, про запас
}
const STYLE = {
  skel: { idle: 'skel', sway: 1.35, armSwing: 1.1, runArms: 'sword' }, archer: { idle: 'archer', sway: 1.1, runArms: 'keep' }, shield: { idle: 'shield', sway: .8, runArms: 'keep', stride: .85 }, necro: { idle: 'mage', sway: .6, runArms: 'keep' },
  ghoul: { idle: 'ghoul', sway: 1.5, armSwing: 1.5, runArms: 'free', hunch: 1, lean: 1.4, stride: 1.05 }, bloat: { idle: 'bloat', sway: 2.2, armSwing: .7, runArms: 'free', stride: .62, wide: .05 }, wraith: { idle: 'wraith', sway: .5, runArms: 'keep' }, cultist: { idle: 'mage', sway: .6, runArms: 'keep' },
  angler: { idle: 'ghoul', sway: 1.9, armSwing: 1.2, runArms: 'free', hunch: 1, lean: 1.1, stride: .78, wide: .04 },
  brute: { idle: 'brute', sway: 1.7, armSwing: .9, runArms: 'free', stride: .95, wide: .06 }, king: { idle: 'king', sway: 1, runArms: 'keep', stride: .95 }, weeper: { idle: 'ilva', sway: .4, runArms: 'keep', lean: 1.6 }, colossus: { idle: 'brute', sway: 1.8, armSwing: .9, runArms: 'free', stride: .95, wide: .08 },
};
const SCALE = { skel: 1, archer: .98, shield: 1.06, necro: 1.04, ghoul: 1, bloat: 1.12, wraith: 1.06, cultist: 1, angler: 1.15, brute: 1.42, king: 2.05, weeper: 1.90, colossus: 2.15, shade: 1.06 };
const EYE = { x: 0, y: 0, z: 0 }, FD = { x: 0, z: 0 }, SK = {}, PUSH = 2.6, AH = { x: 0, z: 0 };

export class Foe {
  constructor(G, type, o) {
    const d = this.d = FOES[type] || o.def; this.G = G; this.type = type; this.role = d.role; this.x = o.x; this.z = o.z; this.y = 0; this.yaw = o.yaw ?? rnd.range(0, TAU); this.vx = this.vz = 0; this.kx = this.kz = 0; this.L = o.L; this.pack = o.pack || null; this.home = { x: o.x, z: o.z }; this.variant = o.v ?? rnd.int(0, 1);
    const D = G.diff; this.max = this.hp = Math.round(d.hp * foeHP(o.L) * D.hp * (o.hpK || 1) * rnd.range(.94, 1.06)); this.dmg = d.dmg * foeDM(o.L) * D.dmg * (d.role === 'boss' ? (D.boss || 1) * bossDM(o.L) : 1) * (o.dmgK || 1); this.spd = d.spd * rnd.range(.94, 1.06); this.xp = d.xp * xpOf(o.L); this.r = d.r; this.mat = d.mat; this.scale = SCALE[type] * rnd.range(.96, 1.05); this.elite = null; this.boss = false;
    this.state = 'idle'; this.t = 0; this.think = rnd.range(0, .3); this.see = false; this.seen = 0; this.dist = 99; this.act = null; this.cd = { a: rnd.range(.3, 1.2), b: rnd.range(2, 5), c: rnd.range(3, 7), dodge: 0 }; this.tok = null; this.slot = rnd.range(0, TAU); this.slotR = rnd.range(2.5, 3.6); this.strafe = rnd.sign(); this.seed = rnd.range(0, 99);
    this.st = { stun: 0, slow: 0, slowK: 1, burn: 0, burnD: 0, bleed: 0, bleedD: 0, vuln: 0, vulnK: 0, blind: 0, fear: 0, root: 0, buff: 0 }; this.poise = 0; this.shield = 0; this.guard = 1; this.dead = false; this.fade = 1; this.body = null; this.hitT = 0; this.barT = 0; this.speedK = 1; this.path = null; this.gy = 0; this.wet = false;
    if (o.elite) this.makeElite(o.elite); if (o.state) this.state = o.state;
  }
  makeElite(aff) {
    this.elite = aff; const D = this.G.diff; this.max = this.hp = Math.round(this.max * 3.4 * D.eliteP); this.dmg *= 1.28; this.xp *= 4.5; this.scale *= 1.20; this.r *= 1.12; { const n = rnd.pick(ELITE_NAMES), E = ELITE[aff[0]]; this.name = RUS ? `${n}, ${mid(ELITE_FEM.has(n) && E.f || E.n)}` : `${n} the ${E.n}`; } this.color = ELITE[aff[0]].c; this.cd.e = 3; if (this.has('swift')) this.spd *= 1.35; if (this.has('ward')) this.shield = this.max * .25;
  }
  /** Герой вернулся на ярус сильнее, чем ушёл: враги подтягиваются до уровня L. */
  grow(L) { if (this.dead || this.dummy || L <= this.L) return; const k = foeHP(L) / foeHP(this.L), m = this.max; this.max = Math.round(m * k); this.hp = Math.min(this.max, this.hp * this.max / m); this.shield *= k; this.dmg *= foeDM(L) / foeDM(this.L); this.xp *= xpOf(L) / xpOf(this.L); this.L = L; }
  has(k) { return this.elite && this.elite.includes(k); }
  /** Чары вожака: огонь, холод и молнии. На «Мученике» они выросли меньше, чем удары: броня гасит их лишь наполовину. */
  spellDmg(k) { return this.dmg * k * (this.G.diff.trait || 1); }

  // ---------- тело ----------
  show() {
    if (this.body) return; const G = this.G, LK = this.lk || G.look, L = foeLook(this.type, this.variant, LK), st = STYLE[this.type], ghost = this.mat === 'ghost'; const b = this.body = new Body(L, { style: { ...st, idle: IDLE[st.idle] }, scale: this.scale, ghost, bulk: BULKS[this.type] }); G.gfx.scene.add(b.group);
    const g = LK.tone.eye, W = { skel: this.variant ? 'sword' : 'axe', archer: 'bow', shield: 'mace', necro: 'staff', cultist: 'staff', brute: 'hammer', king: 'great' }[this.type]; if (W) this.wp = b.hold(this.type === 'king' ? kingBlade(g) : weaponGeo(W, this.variant + (LK.seed % 7), W === 'staff' ? g : this.type === 'king' ? g : null), W === 'bow' ? 'L' : 'R', W === 'bow' ? { roll: Math.PI } : {}); this.shd = this.type === 'shield' ? b.hold(shieldCache(this.variant), 'L', { shield: .85 }) : null; this.wk = W;
    if (this.has('thorn')) b.attach(LD.thornsGeo(L.geo, b.rig.J), 'chest', new THREE.Matrix4()); if (this.elite) this.sheen(); else if (ghost) b.u.uGlow.value.set(1.35, 1.35, 1.35); b.rig.onStep = (s, x, z, run) => G.footstep(this, x, z, run); b.update(1 / 60, this._st());
  }
  /** Свечение вожака: цвет главного умения, а в ярости багровый контур и горящие глаза. */
  sheen() { const u = this.body?.u, c = this.color; if (!u || !this.elite) return; if (this.enr) { u.uRimK.value.set(2.4, .22, .12, 3.2); u.uGlow.value.set(3, 1.6, 1.4); } else { u.uRimK.value.set(c[0], c[1], c[2], 1.9); u.uGlow.value.set(1.5, 1.5, 1.5); } }
  hide() { if (!this.body) return; this.body.dispose(); this.body = null; if (this.rib) { this.rib.alive = false; this.rib = null; } }
  _st() { const s = this._s || (this._s = {}); s.x = this.x; s.y = this.y + this.gy; s.z = this.z; s.yaw = this.yaw; s.busy = !!this.act && !this.act.walk; const k = s.busy ? 1 : this.pace ?? 1; s.vx = this.vx * k; s.vz = this.vz * k; return s; }
  play(c, d, o) { this.body?.rig.play(c, d, o); }

  // ---------- главный шаг ----------
  update(dt) {
    const G = this.G, H = G.hero, s = this.st; this.t += dt; if (this.dead) return this.updDead(dt); const near = this.dist < 26; if (near) this.show(); else if (this.dist > 32) this.hide();
    this.wade(dt); const dx = H.x - this.x, dz = H.z - this.z; this.dist = hyp(dx, dz); this.think -= dt; if (this.think <= 0) { this.think = .12 + rnd.next() * .1; this.see = this.dist < 19 && !H.dead && G.grid.los(this, H); if (this.see) this.seen = G.t; }
    for (const k in this.cd) if (this.cd[k] > 0) this.cd[k] -= dt / PACE * (s.buff > 0 ? 1.35 : 1); this.hitT = Math.max(0, this.hitT - dt); this.barT = Math.max(0, this.barT - dt); this.poise = Math.max(0, this.poise - dt * .22);
    this.status(dt); if (this.dead) return; if (this.state === 'fight' || this.boss || this.dummy || H.dead) this.calmT = 0; else if (this.hp < this.max && (this.calmT = (this.calmT || 0) + dt) > 2.5) { this.hp = Math.min(this.max, this.hp + this.max * .14 * dt); if (this.hp >= this.max) this.mend(); } // потерял героя: раны затягиваются
    let fx = 0, fz = 0; const x0 = this.x, z0 = this.z; this.wish = 0;
    if (s.stun > 0) { s.stun -= dt; if (s.stun <= 0) this.body?.rig.stop(.25); this.vx = damp(this.vx, 0, 12, dt); this.vz = damp(this.vz, 0, 12, dt); }
    else if (s.fear > 0) { s.fear -= dt; if (G.grid.flowDir(this.x, this.z, FD, true)) this.move(FD.x, FD.z, this.spd * 1.15, dt); else this.move(-dx / this.dist, -dz / this.dist, this.spd, dt); }
    else if (this.act) this.updAct(dt); else if (this.errand && H.dead) { const q = this.errand; /* идёт за добычей павшего, см. toll.js */ if (hyp(q.x - this.x, q.z - this.z) < q.r + this.r) this.stand(dt, Math.atan2(q.x - this.x, q.z - this.z)); else this.go(q.x, q.z, this.spd * .8, dt); } else if (this.state === 'idle' || this.state === 'patrol') this.updIdle(dt); else if (this.state === 'tomb') { /* ждёт в гробу */ } else this.brain(dt);
    // толчки и расталкивание
    this.kx = damp(this.kx, 0, 7, dt); this.kz = damp(this.kz, 0, 7, dt); fx = this.vx + this.kx; fz = this.vz + this.kz; if (this.role !== 'bossfixed' && this.state !== 'tomb') { const q = G.near(this.x, this.z, this.r + .7); let sx = 0, sz = 0; for (const o of q) if (o !== this && !o.dead && o.y < .5 && this.y < .5) { const ox = this.x - o.x, oz = this.z - o.z, d = hyp(ox, oz) || .01, m = this.r + o.r; if (d < m) { const k = (m - d) * 7 * (o.r / m) * 2; sx += ox / d * k; sz += oz / d * k; } } const l = hyp(sx, sz), k = l > PUSH ? PUSH / l : 1; /* в давке толчки не складываются в бросок */ fx += sx * k; fz += sz * k; }
    const hd = this.dist, hm = this.r + H.r; if (hd < hm && hd > .001 && !H.dead && !H.soul && H.ghost <= 0 && this.y < .5 && this.state !== 'tomb') { const k = (hm - hd) * 9; fx -= dx / hd * k; fz -= dz / hd * k; }
    const fly = this.fly || (this.role === 'phase' && (this.see || !this.aloft())); /* призрак, потерявший героя за стеной, возвращается на пол и сквозь неё */ if (fx || fz || (this.state !== 'tomb' && !this.boss && G.grid.off(this.x, this.z, fly))) this.wall = G.grid.move(this, fx * dt, fz * dt, this.slim > 0 ? this.lean() : Math.min(.45, this.r), fly); else this.wall = false; if (this.slim > 0 && (this.slim -= dt) <= 0 && G.grid.deep(this.x, this.z, Math.min(.45, this.r)) > .04) this.slim = .3; /* ещё в щели */ if (!this.boss) this.gain(x0, z0, dt); if (this.bumped) G.shove(this, dt, this.state !== 'fight' ? .9 : this.d.big || this.act ? .06 : .45);
    if (this.elite) this.updElite(dt); if (this.body) this.updBody(dt);
  }
  /** В пруду: опускаемся на дно, поднимаем круги; призраки парят над водой. */
  wade(dt) {
    const G = this.G, w = G.grid.wet(this.x, this.z), fly = this.role === 'phase' || this.type === 'weeper'; this.wet = w && !fly && this.y < .3; const gy = w ? (fly ? -.10 : G.grid.ground(this.x, this.z)) : 0; if (gy !== this.gy) this.gy = damp(this.gy, gy, 11, dt); if (Math.abs(this.gy - gy) < .002) this.gy = gy;
    if (this.wet) { if (this.st.burn > 0) { this.st.burn = 0; G.steam(this.x, this.z); } this.wt2 = (this.wt2 || 0) - dt * (.6 + hyp(this.vx, this.vz)); if (this.wt2 < 0 && this.dist < 16) { this.wt2 = .9; G.level?.life?.ripple(this.x, this.z, .7); } }
  }
  status(dt) {
    const s = this.st, G = this.G; for (const k of ['slow', 'vuln', 'blind', 'root', 'buff']) if (s[k] > 0) s[k] -= dt; if (s.vuln <= 0) s.vulnK = 0; if (s.burn <= 0) { s.burnD = 0; if (this._burn) this._burn.v = 0; } if (s.bleed <= 0) { s.bleedD = 0; if (this._bleed) this._bleed.v = 0; } let c = null;
    for (const [k, col, type] of [['burn', [1.8, .7, .15], 'fire'], ['bleed', [.55, .02, .02], 'phys']]) if (s[k] > 0) { const q = this['_' + k] || (this['_' + k] = { t: 0, v: 0 }); q.t += dt; q.v += s[k + 'D'] * Math.min(dt, s[k]); s[k] -= dt; if (q.t > .5 || s[k] <= 0) { const v = q.v; q.t = q.v = 0; G.hitFoe(this, { dmg: v, src: 'dot', type, quiet: true }); if (this.dead) return; } if (this.body && rnd.chance(dt * 14)) G.fx.p({ x: this.x + rnd.range(-.2, .2), y: rnd.range(.4, 1.4) * this.scale, z: this.z + rnd.range(-.2, .2), vy: k === 'burn' ? 1.2 : -.5, g: k === 'burn' ? 0 : -6, life: .5, c: col, s: k === 'burn' ? .10 : .035, s1: .02, tile: k === 'burn' ? 0 : 7, add: k === 'burn' ? 1 : 0, floor: k === 'bleed' }); c = c || k; }
    const b = this.body; if (b) { if (s.stun > 0 && this.frozen) b.tint(.55, .85, 1.25, .75); else if (s.slow > 0) b.tint(.55, .80, 1.15, .42); else if (s.vuln > 0) b.tint(1.2, .55, .45, .22); else if (this.tintOn) b.tint(1, 1, 1, 0); this.tintOn = s.slow > 0 || s.vuln > 0 || (s.stun > 0 && this.frozen); } if (s.stun <= 0) this.frozen = false; this.speedK = (s.slow > 0 ? s.slowK : 1) * (s.root > 0 ? .12 : 1) * (s.buff > 0 ? 1.2 : 1) * (this.wet ? G.waterSlow : 1);
  }
  updBody(dt) {
    const b = this.body, G = this.G; b.update(dt, this._st()); if (this.mat === 'ghost') { b.u.uFade.value = damp(b.u.uFade.value, this.fade, 9, dt); } else if (this.mat === 'veil') { const k = this.fk = damp(this.fk ?? 1, this.fade, 8, dt); b.dissolve(k > .985 ? 0 : 1 - k, this.color.map(v => v * .9 + .1)); } b.group.visible = this.state !== 'tomb'; b.rig.lookT = this.state === 'fight' && this.see ? clamp(angDiff(this.yaw, Math.atan2(G.hero.x - this.x, G.hero.z - this.z)), -1, 1) * .6 : 0;
    if (this.rib) { const a = this.act; if (a && a.trail && a.k > a.trail[0] && a.k < a.trail[1] && this.wp) { const g = this.wp.geo.userData, p = {}, q = {}, o = b.joint('uarmR', {}); b.weaponPoint(this.wp, g.cx || 0, g.tip || .9, 0, p); b.weaponPoint(this.wp, g.cx || 0, g.base || .3, 0, q); this.rib.pts.push({ ax: q.x, ay: q.y, az: q.z, bx: p.x, by: p.y, bz: p.z, ox: o.x, oy: o.y, oz: o.z, t: 0, brk: this.ribBrk }); this.ribBrk = false; } else this.ribBrk = true; }
    if (this.barT > 0 && !this.boss && !this.dead && this.fade > .3 && this.state !== 'tomb') G.fx.bars.push({ x: this.x, y: 1.98 * this.scale + this.y + this.gy, z: this.z, w: this.elite ? 46 : 26, v: this.hp / this.max, g: this.ghostHp = damp(this.ghostHp ?? this.hp / this.max, this.hp / this.max, 5, dt), k: (this.elite ? 2 : 0) + Math.min(.49, this.shield / this.max * 1.9) /* дробь — доля щита */, a: Math.min(1, this.barT * 2) });
    this.shK = damp(this.shK || 0, this.shield > 0 && !this.dead ? 1 : 0, this.shield > 0 ? 7 : 16, dt); this.shHit = Math.max(0, (this.shHit || 0) - dt * 3.5); if (this.shK > .02 && this.fade > .3 && this.state !== 'tomb') { const S = this.scale, B = SHELL[this.type] || SHELL.skel; G.fx.shell(this, { x: this.x, y: this.y + this.gy + B[1] * S, z: this.z, w: B[0] * S * (1 + .05 * this.shHit), h: B[1] * 1.08 * S * (1 + .03 * this.shHit), a: this.shK * .62, k: this.shHit, seed: this.shS ??= rnd.range(0, 9) }); if (rnd.chance(dt * 6)) { const a = rnd.range(0, TAU); G.fx.p({ x: this.x + Math.cos(a) * B[0] * S, y: rnd.range(.2, 1.6) * S, z: this.z + Math.sin(a) * B[0] * S, vy: .3, life: .6, c: [1.2, .95, .45], s: .05, s1: .01, tile: 6 }); } }
  }

  // ---------- движение ----------
  /** Шаг в сторону (dx, dz): сторонимся соседей и огня. Тело поворачивается за настоящим ходом, а не вслед за каждым толчком. */
  move(dx, dz, spd, dt, face) {
    const G = this.G; if (this.yieldT > G.t) return this.stand(dt, this.state === 'fight' ? this.toHero() : face); spd *= this.speedK; const W = G.mode === 'dungeon' || this.d.big || this.bait ? null : G.sentry, q = W && this.skirt(W, dx, dz); if (q) { if (!this.duck) return this.stand(dt, this.state === 'fight' ? this.toHero() : face); dx = q.x; dz = q.z; } let px = 0, pz = 0;
    for (const o of G.near(this.x, this.z, 1.5)) if (o !== this && !o.dead) { const ox = this.x - o.x, oz = this.z - o.z, d = hyp(ox, oz) || .01, m = this.r + o.r + .35; if (d < m) { const k = (m - d) / m * 1.3; px += ox / d * k; pz += oz / d * k; } }
    for (const z of G.zones) if (z.hurtsFoes && !z.fromHero) { const ox = this.x - z.x, oz = this.z - z.z, d = hyp(ox, oz) || .01; if (d < z.r + .8) { px += ox / d * .8; pz += oz / d * .8; } }
    this.px = damp(this.px || 0, px, 7, dt); this.pz = damp(this.pz || 0, pz, 7, dt); const ax = dx + this.px, az = dz + this.pz, l = hyp(ax, az) || 1, k = Math.min(1, l); this.wish = spd * k; this.vx = damp(this.vx, ax / l * spd * k, 9, dt); this.vz = damp(this.vz, az / l * spd * k, 9, dt);
    if (face === undefined && hyp(this.vx, this.vz) > .35) face = Math.atan2(this.vx, this.vz); if (face !== undefined) this.yaw = dampAng(this.yaw, face, 8, dt);
  }
  /** Отто встал на пути: обходим его там, где есть место. Прохода нет ни справа, ни слева — ждём. */
  skirt(o, dx, dz) {
    const G = this.G, ox = o.x - this.x, oz = o.z - this.z, d = hyp(ox, oz) || .01, R = .30 + this.r; if (d > R + .5 || ox * dx + oz * dz < d * .2) return null; const tx = oz / d, tz = -ox / d;
    if (!(G.t < this.duckT)) { const ok = s => clear(G.grid, this.x, this.z, o.x + tx * s * (R + .06), o.z + tz * s * (R + .06), this.girth()), s = this.duck && G.t < this.duckT + 1 ? this.duck : tx * dx + tz * dz > 0 ? 1 : -1; this.duck = ok(s) ? s : ok(-s) ? -s : 0; this.duckT = G.t + (this.duck ? .5 : .3); }
    const k = clamp((R + .1 - d) / .3); SK.x = tx * this.duck - ox / d * k; SK.z = tz * this.duck - oz / d * k; const l = hyp(SK.x, SK.z) || 1; SK.x /= l; SK.z /= l; return SK;
  }
  stand(dt, face) { this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt); if (face !== undefined) this.yaw = turnTo(this.yaw, face, 7 * dt); }
  toHero() { return Math.atan2(this.G.hero.x - this.x, this.G.hero.z - this.z); }
  /** Полуширина, с которой ищем проход: чуть меньше той, с которой идём. */
  girth() { return (this.slim > 0 ? this.lean() : Math.min(.45, this.r)) - .02; }
  /** Протискиваясь, мёртвый идёт боком. */
  lean() { return Math.max(.26, Math.min(.45, this.r * .5)); }
  /** Идти к точке: прямо, а если прямо не пройти — найденной дорогой, срезая углы до самой дальней видимой её точки. */
  go(x, z, spd, dt, face) {
    const G = this.G, dx = x - this.x, dz = z - this.z, d = hyp(dx, dz); if (d < (this.here ? .4 : .15)) { this.here = true; this.stand(dt, face); return true; } this.here = false; let P = this.path;
    if (!P || G.t > P.t || (hyp(P.gx - x, P.gz - z) > .7 && G.t > P.t0 + .4)) { const far = !!this.post && this.state === 'idle', ok = clear(G.grid, this.x, this.z, x, z, this.girth()); P = this.path = { gx: x, gz: z, i: 0, n: 0, t0: ok ? -9 : G.t, p: ok ? null : G.grid.path(this.x, this.z, x, z, far ? 9000 : 2200, true) || [], t: G.t + (ok ? rnd.range(.14, .22) : far ? 6 : rnd.range(1.3, 1.9)) }; }
    if (!P.p) { this.move(dx / d, dz / d, Math.min(spd, d * 5), dt, face); return false; } const q = this.trail(P) || (this.state === 'fight' && G.barrier(this, x, z)); if (!q) { if (P.p.length) P.t = Math.min(P.t, G.t + .1); /* дорога кончилась, а до самой точки ещё шаг */ this.stand(dt, face); return false; }
    const e = hyp(q.x - this.x, q.z - this.z) || 1; this.move((q.x - this.x) / e, (q.z - this.z) / e, spd, dt); return false;
  }
  trail(P) {
    const n = P.p.length, g = this.G.grid, t = this.G.t; while (P.i < n && hyp(P.p[P.i].x - this.x, P.p[P.i].z - this.z) < .3) P.i++; if (P.i >= n) return null;
    if (t > P.n) { P.n = t + .12; const r = this.girth(); let k = Math.min(n - 1, P.i + 12); while (k > P.i && !clear(g, this.x, this.z, P.p[k].x, P.p[k].z, r)) k--; P.i = k; } return P.p[P.i];
  }
  /** Что вышло из шага на деле. Упёрся — ноги на месте не бегут; скоро он протискивается боком, а не вышло и так — отступается и переводит дух. */
  gain(x0, z0, dt) {
    x0 = this.lx ?? x0; z0 = this.lz ?? z0; this.lx = this.x; this.lz = this.z; /* считаем от прошлого кадра: могли и оттолкнуть */ const G = this.G, v = this.vx * this.vx + this.vz * this.vz; this.pace = damp(this.pace ?? 1, v > .05 ? clamp(((this.x - x0) * this.vx + (this.z - z0) * this.vz) / (v * dt)) : 1, 14, dt);
    const J = this.clog ||= { x: this.x, z: this.z, t: 0, n: 0 }; if (!(this.wish > .5) || hyp(this.x - J.x, this.z - J.z) > Math.min(.35, this.wish * .3)) { /* замедленный тоже идёт, только тише */ if (this.wish > .5) J.n = 0; J.x = this.x; J.z = this.z; J.t = 0; return; } if ((J.t += dt) < .6) return;
    J.t = 0; this.path = this.lead = null; if (J.n++ < 1) this.slim = 1.8; else { J.n = 0; this.yieldT = G.t + rnd.range(.6, 1.3); this.strafe *= -1; this.arc = -(this.arc || 1); }
  }
  hop(dx, dz, len, dur = .32, o = {}) { const l = hyp(dx, dz) || 1; this.act = { id: 'hop', t: 0, dur, k: 0, up: d => { const a = this.act, s = len / dur * (1 - .4 * a.k); this.vx = dx / l * s; this.vz = dz / l * s; this.y = Math.sin(a.k * Math.PI) * (o.h ?? .35); }, end: () => { this.y = 0; this.vx *= .3; this.vz *= .3; } }; }

  // ---------- покой и тревога ----------
  updIdle(dt) {
    const G = this.G, H = G.hero, R = G.mode === 'raid' ? 40 : this.state === 'patrol' ? 9.5 : 8.2; if (!H.dead && this.dist < R && this.see && (this.dist < 4.5 || Math.abs(angDiff(this.yaw, this.toHero())) < 1.9)) return this.alarm(); if (G.mode === 'raid' && !H.dead) return this.alarm();
    if (this.deep && G.mode === 'dungeon') { if (this.wet) return this.dive(); const c = this.deep.near(this.x, this.z); if (c) return void this.go(c.x, c.z, this.spd * .7, dt); }
    if (this.post && this.state === 'idle' && hyp(this.post.x - this.x, this.post.z - this.z) > 3) { this.wp0 = null; this.go(this.post.x, this.post.z, this.spd * .62, dt); return; } /* страж погнался за героем и потерял его: возвращается к тому, что стережёт */
    if (this.state === 'patrol' && this.pack) { const P = this.pack.route, q = P[this.pack.ri % P.length]; if (this === this.pack.list.find(f => !f.dead)) { if (this.go(q.x, q.z, this.spd * .42, dt) || hyp(q.x - this.x, q.z - this.z) < 1.2) this.pack.ri++; } else { const L = this.pack.list.find(f => !f.dead), i = this.pack.list.indexOf(this), a = L.yaw + Math.PI + (i % 2 ? .7 : -.7), r = .9 + i * .45; const x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; if (hyp(x - this.x, z - this.z) > .6) this.go(x, z, this.spd * .5, dt); else this.stand(dt, L.yaw); } return; }
    this.wt = (this.wt ?? rnd.range(1, 6)) - dt; if (this.wt < 0) { this.wt = rnd.range(3, 8); if (rnd.chance(.6)) { const a = rnd.range(0, TAU), r = rnd.range(.8, 2.4), p = { x: this.home.x + Math.sin(a) * r, z: this.home.z + Math.cos(a) * r }; if (G.grid.free(p.x, p.z, .45)) this.wp0 = p; } else this.wy = this.yaw + rnd.range(-1.4, 1.4); } if (this.wp0) { if (this.go(this.wp0.x, this.wp0.z, this.spd * .32, dt)) this.wp0 = null; } else this.stand(dt, this.wy);
  }
  alarm(src = 'see') {
    if (this.state === 'fight' || this.dead) return; const was = this.state; this.state = 'fight'; this.cd.a = Math.max(this.cd.a, rnd.range(.25, .9)); const G = this.G; if (was === 'tomb' && this.deep) this.surface(); else if (was === 'tomb') { this.yaw = this.toHero() + rnd.range(-.6, .6); /* встаёт лицом к герою, а не к стене */ this.show(); if (this.body) this.body.rig.feet.L.init = this.body.rig.feet.R.init = false; this.play(CL.rise, 1.1, { blend: .01 }); this.act = { id: 'rise', t: 0, dur: 1.0, k: 0 }; G.fx.burst(14, this.x, .2, this.z, { v0: .6, v1: 2, life: .9, c: [.35, .32, .28], tile: 1, s: .18, s1: .5, add: 0, lit: 1, a: .5, up: .4, drag: 2 }); G.audio.play('rattle', this); }
    G.audio.play({ bone: 'rattle', flesh: 'growl', ghost: 'moan' }[this.mat], { x: this.x, z: this.z, v: this.elite ? 1 : .55 }); if (this.pack) for (const o of this.pack.list) if (o !== this && !o.dead && o.state !== 'fight') G.after(rnd.range(.1, .55), () => o.alarm('pack')); if (src !== 'pack') for (const o of G.near(this.x, this.z, 5)) if (o.state !== 'fight' && o.state !== 'tomb') G.after(rnd.range(.2, .7), () => o.alarm('pack'));
  }

  /** Удильщик выскакивает из воды: сначала брызги, потом он сам. */
  surface() {
    const G = this.G, L = G.level?.life; this.show(); this.y = -1.5; this.vx = this.vz = 0; this.yaw = this.toHero(); this.wet = true; this.play(CL.rise, .95, { blend: .01 }); this.act = { id: 'rise', t: 0, dur: .85, k: 0, up: () => { this.y = -1.5 * (1 - clamp(this.act.t / .42)) ** 2; this.vx = this.vz = 0; }, end: () => { this.y = 0; } }; this.foam(1);
  }
  /** Уходит под воду: там раны затягиваются, а потом он всплывает ближе к герою. */
  dive(hurt = false) { const q = this.deep; this.free(); this.start({ id: 'dive', clip: CL.pounceUp, dur: .62, po: { blend: .08 }, up: () => { this.y = -1.7 * this.act.k ** 2; this.vx = this.vz = 0; }, end: () => { this.y = 0; this.state = 'tomb'; this.st.burn = this.st.bleed = this.st.slow = 0; q.boil = q.heat = 0; q.hunt = hurt; q.wait = hurt ? rnd.range(1.4, 2.1) : 1; if (hurt) { this.dived = true; this.hp = Math.min(this.max, this.hp + this.max * .20); } else this.hp = this.max; } }); this.foam(.7); }
  foam(k) {
    const G = this.G, w = G.level?.life; G.audio.play('splash', { x: this.x, z: this.z, v: k }); for (let i = 0; i < 3; i++) w?.ripple(this.x + rnd.range(-.3, .3), this.z + rnd.range(-.3, .3), 1.5); const c = G.level?.drop || [.7, .85, .95];
    G.fx.burst(Math.round(46 * k), this.x, -.2, this.z, { r: .35, v0: 1.4, v1: 4.6 * k, up: 2.0, life: .75, c, s: .045, s1: .02, g: -9, tile: 9, add: .4, lit: 1, a: .85 }); G.fx.burst(Math.round(12 * k), this.x, -.1, this.z, { r: .4, v0: .5, v1: 1.6, up: 1.4, life: .7, c: c.map(v => v * .8), s: .16, s1: .55, tile: 1, add: 0, lit: 1, a: .40, drag: 2.4 });
  }

  // ---------- действия ----------
  start(a) { this.act = { t: 0, k: 0, ev: 0, ...a }; if (a.clip) this.play(a.clip, a.dur, a.po); if (a.trail && !this.rib && this.wp) { this.rib = this.G.fx.ribbon(a.tc || this.tc || [.75, .72, .68], 30); this.rib.sph = true; this.rib.life = .19; this.rib.a = .72; } this.ribBrk = true; return this.act; }
  updAct(dt) {
    const a = this.act; a.t += dt * (a.slow ? this.speedK : 1); a.k = Math.min(1, a.t / a.dur); if (a.track && a.k < a.track) this.yaw = dampAng(this.yaw, this.toHero(), a.trackK || 8, dt); if (a.up) a.up(dt); else { const s = a.step && a.k > a.step[1] && a.k < a.step[2] ? a.step[0] / ((a.step[2] - a.step[1]) * a.dur) : 0; this.vx = damp(this.vx, Math.sin(this.yaw) * s, s ? 30 : 12, dt); this.vz = damp(this.vz, Math.cos(this.yaw) * s, s ? 30 : 12, dt); }
    if (this.act !== a) return; while (a.evs && a.ev < a.evs.length && a.k >= a.evs[a.ev][0]) { const e = a.evs[a.ev++]; e[1](); if (this.act !== a) return; } if (a.k >= 1) { this.act = null; if (a.hold) this.body?.rig.stop(.2); if (a.end) a.end(); if (!this.act) this.free(); }
  }
  cancel() { const a = this.act; if (!a) return; this.act = null; if (a.warn) a.warn.dead = true; for (const w of a.warns || []) w.dead = true; if (a.off) a.off(); if (this.y && !a.fly) this.y = 0; this.fly = false; this.body?.rig.stop(.12); this.free(); }
  free() { if (this.tok) { this.G.dir.release(this); this.tok = null; } }
  get tele() { return this.G.diff.tele * (this.st.buff > 0 ? .85 : 1); }
  /** Удар ближнего боя: дуга перед собой. */
  melee({ clip, dur, hit, dmg = 1, range, arc = 1.2, step = .7, kb = 2.5, heavy = false, cd = 1.6, then }) {
    const T = dur * this.tele, G = this.G; this.cd.a = cd * rnd.range(.8, 1.3); this.start({ id: 'melee', clip, dur: T, track: hit - .16, step: [step, hit - .18, hit + .02], trail: this.wp ? [hit - .12, hit + .16] : null, evs: [[hit - .15, () => { G.audio.play('swing', { x: this.x, z: this.z, v: .5, heavy }); if (this.body) this.glint(); }], [hit, () => this.strike({ range: (range || this.d.range) * (this.scale > 1.15 ? 1.12 : 1), arc, dmg, kb, heavy })]], end: then });
  }
  glint() { const p = this.wp && this.body ? this.body.weaponPoint(this.wp, 0, (this.wp.geo.userData.tip || .8) * .8, 0, EYE) : (EYE.x = this.x, EYE.y = 1.2 * this.scale, EYE.z = this.z, EYE); this.G.fx.p({ x: p.x, y: p.y, z: p.z, life: .16, c: [1.6, 1.3, .9], s: .26, s1: .05, tile: 6, spin: 4 }); }
  strike({ range, arc, dmg = 1, kb = 2.5, heavy, type = 'phys', x = this.x, z = this.z, yaw = this.yaw, parry = true, fx }) {
    const G = this.G, H = G.hero, d = hyp(H.x - x, H.z - z), blind = this.st.blind > 0 && rnd.chance(.65); G.ottoHurt(x, z, range, yaw, arc); if (H.y > .8 || d > range + H.r || (d > .5 && Math.abs(angDiff(yaw, Math.atan2(H.x - x, H.z - z))) > arc) || !G.grid.los({ x, z }, H)) return false; if (blind) { G.text(H.x, 1.9, H.z, _t('мимо'), { c: '#b9b2a4', s: 15 }); return false; }
    const r = G.hitHero(this.dmg * dmg, { src: this, type, dir: [Math.sin(yaw), Math.cos(yaw)], kb, heavy, parry }); if (r === 'hit' && fx) fx(); return r === 'hit';
  }
  /** Кровопийца пьёт с удара: кровь летит из героя к нему, и рана затягивается. */
  drink(v) {
    if (this.dead || this.hp >= this.max) return; const G = this.G, H = G.hero, w = Math.min(v, this.max - this.hp); this.hp += w; this.barT = 3; if (!this.body) return; const c = [1.5, .07, .14], y1 = 1.15 * this.scale + this.y; G.text(this.x, 2.25 * this.scale, this.z, '+' + Math.max(1, Math.round(w)), { c: '#ff8b86', s: 16 });
    for (let i = 0; i < 12; i++) { const T = rnd.range(.26, .46), x = H.x + rnd.range(-.16, .16), y = 1.1 + rnd.range(-.25, .25), z = H.z + rnd.range(-.16, .16); G.fx.p({ x, y, z, vx: (this.x - x) / T, vy: (y1 - y) / T + 2.2 * T, vz: (this.z - z) / T, g: -4.4, life: T, delay: i * .012, c, s: rnd.range(.05, .10), s1: .03, tile: 0, a: .95 }); } G.gfx.lf.add(this.x, 1, this.z, 2.6, [1.4, .1, .12], .7, .3);
  }
  heal(v) { if (this.dead) return; this.hp = Math.min(this.max, this.hp + v); if (this.body) this.G.fx.burst(6, this.x, 1, this.z, { v0: .2, v1: .8, up: .5, life: .7, c: [.9, .1, .15], s: .06, s1: .01, tile: 0 }); }

  /** Снова как новый: герой ушёл далеко или в город. */
  mend() { if (this.dead) return; this.hp = this.max; const s = this.st; s.burn = s.bleed = s.slow = s.vuln = 0; if (this.enr) { this.enr = false; s.buff = 0; this.sheen(); } /* раны зажили, ярость прошла */ if (this.has('ward')) this.shield = Math.max(this.shield, this.max * .25); this.ghostHp = 1; }

  // ---------- мозг ----------
  brain(dt) {
    const G = this.G, H = G.hero; if (H.dead) { this.stand(dt); this.state = 'idle'; return; } if (!this.see && G.t - this.seen > 9 && this.dist > 14 && G.mode !== 'raid') { this.state = this.stray ? 'patrol' : 'idle'; this.home = this.post ? { ...this.post } : { x: this.x, z: this.z }; return; }
    if (this.dodgeCheck()) return; if (this.bait && lured(this, dt)) return; this['ai_' + this.role]?.(dt, H);
  }
  /** Уклониться, когда герой замахнулся: чем выше сложность, тем чаще. */
  dodgeCheck() {
    const G = this.G, H = G.hero, a = H.act; if (!a || a.noticed === this || !a.threat || this.cd.dodge > 0 || this.dist > (a.reach || 2.4) + .5 || this.role === 'brute' || this.role === 'bomb' || this.role === 'shield' || this.boss || this.st.root > 0) return false; if ((a.seen || (a.seen = new Set())).has(this)) return false; a.seen.add(this); if (Math.abs(angDiff(H.yaw, Math.atan2(this.x - H.x, this.z - H.z))) > 1.1) return false;
    const p = G.diff.dodge * (this.has('swift') ? 1.9 : 1) * ({ pack: 1.1, ranged: .9, melee: .55, phase: .8, caster: .7, necro: .5 }[this.role] || .5); if (!rnd.chance(p)) return false; this.cd.dodge = rnd.range(2.5, 5); const s = rnd.sign(), ax = this.x - H.x, az = this.z - H.z, d = this.dist || 1; this.hop(ax / d - az / d * s * .8, az / d + ax / d * s * .8, 1.9, .30); return true;
  }
  /** Держать место в кольце вокруг героя, ожидая очереди. К своему месту идём по дуге, а не сквозь героя; дальше стена или вода — остаёмся тут и ищем место с другой стороны. */
  ring(dt, r = this.slotR, spd = .72) {
    const G = this.G, H = G.hero, w = wob(this.t * .35, this.seed), R = r + w * .5; if (this.dist > r + 2.5 || !this.see /* герой за углом: места вокруг него отсюда не занять */ || this.aloft()) return this.chase(dt); const own = Math.atan2(this.x - H.x, this.z - H.z); this.slot += this.strafe * dt * .30 * (1 + w);
    const left = angDiff(own, this.slot); if (!this.arc || Math.abs(left) < 2.6) this.arc = Math.sign(left) || 1; const a = own + Math.min(.5, Math.abs(left)) * this.arc, at = q => ({ x: H.x + Math.sin(q) * R, z: H.z + Math.cos(q) * R }), ok = q => clear(G.grid, this.x, this.z, q.x, q.z, this.girth()) && (this.wet || !G.grid.wet(q.x, q.z)) && !this.packed(q.x, q.z) && G.grid.los(q, H) /* и оттуда видно героя */; let q = at(a);
    if (!(this.ringT > G.t)) { this.ringT = G.t + rnd.range(.12, .20); this.ringK = ok(q) ? 1 : 0; if (!this.ringK) { this.ringT = G.t + rnd.range(.4, .8); this.slot = own - this.arc * rnd.range(.2, .7); this.arc = this.strafe = -this.arc; if (Math.abs(this.dist - R) > .6 && ok(at(own))) this.ringK = 2; } }
    if (this.ringK === 2) q = at(own); const dx = q.x - this.x, dz = q.z - this.z, d = hyp(dx, dz); if (!this.ringK || d < .06) return this.stand(dt, this.toHero()); this.move(dx / d, dz / d, Math.min(this.spd * spd, d * 2.5), dt, this.toHero());
  }
  /** Шаг в ту сторону упрётся в своего: он стоит прямо на дороге. */
  packed(x, z) {
    const dx = x - this.x, dz = z - this.z, d = hyp(dx, dz) || 1; for (const o of this.G.near(this.x, this.z, 1.2)) if (o !== this && !o.dead && o.y < .5) { const ox = o.x - this.x, oz = o.z - this.z, t = (ox * dx + oz * dz) / d; if (t > .05 && t < Math.min(d, .5) + this.r + o.r && Math.abs(ox * dz - oz * dx) / d < (this.r + o.r) * .8) return true; } return false;
  }
  /** К герою: прямо, если путь чист, иначе по полю расстояний. Решает несколько раз в секунду, а не каждый кадр. */
  chase(dt, k = 1) {
    const G = this.G, H = G.hero; if (this.see && this.aloft()) { const d = this.dist || 1; return this.move((H.x - this.x) / d, (H.z - this.z) / d, this.spd * k, dt); } let L = this.lead; if (!L || G.t > L.t || (L.how === 1 && hyp(L.x - this.x, L.z - this.z) < .3)) {
      const r = this.girth(), d = this.dist || 1, e = Math.max(0, 1 - .9 / d) /* вплотную к герою подходить незачем */; L = this.lead ||= { x: 0, z: 0, how: 0, back: 0, turn: 0, dir: null, t: 0 }; if (G.t > L.t + .4) { L.how = L.back = 0; L.dir = null; } /* давно не гнался: прежнее направление не в счёт */ L.t = G.t + rnd.range(.14, .22); const goes = L.how === 1 && hyp(L.x - this.x, L.z - this.z) >= .3;
      if (d < 19 && clear(G.grid, this.x, this.z, this.x + (H.x - this.x) * e, this.z + (H.z - this.z) * e, r)) { L.how = L.back = 0; L.dir = null; } else if (!ahead(G.grid, this.x, this.z, r, AH)) L.how = 2;
      else { const a = Math.atan2(AH.x - this.x, AH.z - this.z), rev = L.dir !== null && Math.abs(angDiff(L.dir, a)) > 2; if (rev && goes && G.t - (L.back ||= G.t) < .45) L.how = 1; /* другой обход чуть короче: сразу назад не поворачиваем */ else if (rev && G.t < L.turn) { L.how = 3; L.x = AH.x; L.z = AH.z; } /* только что развернулся: стоит, прислушивается */ else { if (rev) L.turn = G.t + rnd.range(1.3, 1.9); L.how = 1; L.back = 0; L.x = AH.x; L.z = AH.z; L.dir = a; } }
    }
    if (L.how === 3) return this.stand(dt, Math.atan2(L.x - this.x, L.z - this.z)); if (L.how === 2) return this.go(H.x, H.z, this.spd * k, dt); const dx = (L.how ? L.x : H.x) - this.x, dz = (L.how ? L.z : H.z) - this.z, d = hyp(dx, dz) || 1; this.move(dx / d, dz / d, this.spd * k, dt);
  }
  /** Призрак над провалом или за оградой: дорог там нет, он летит прямо. */
  aloft() { return this.role === 'phase' && !this.G.grid.pass(Math.floor(this.x), Math.floor(this.z)); }
  /** Подбираться к герою сбоку или со спины, а не в лоб. */
  flank(dt, reach) {
    const G = this.G, H = G.hero; if (this.dist > reach + 1.6 && this.see && G.diff.guard > 0) {
      const a = Math.atan2(this.x - H.x, this.z - H.z); this.side = damp(this.side || 0, clamp(angDiff(a, H.yaw + Math.PI + this.strafe * .9), -.75, .75), 2.5, dt); const x = H.x + Math.sin(a + this.side) * reach * .8, z = H.z + Math.cos(a + this.side) * reach * .8, dx = x - this.x, dz = z - this.z, d = hyp(dx, dz) || 1;
      if (!(this.sideT > G.t)) { this.sideT = G.t + rnd.range(.12, .20); this.sideK = clear(G.grid, this.x, this.z, x, z, this.girth()); } if (this.sideK) return this.move(dx / d, dz / d, this.spd, dt);
    } this.chase(dt);
  }
  ai_melee(dt) {
    const G = this.G, reach = this.d.range + .25; if (this.cd.a <= 0 && !this.tok && this.dist < 7 && this.see) G.dir.request(this, 'melee'); if (!this.tok) { if (this.dist < 2 && G.diff.guard && !(this.st.root > 0) && rnd.chance(dt * .6)) { const d = this.dist || 1; return this.hop(this.x - G.hero.x, this.z - G.hero.z, 1.4, .3); } return this.ring(dt); }
    if (this.dist > reach) return this.flank(dt, reach); const c = rnd.next(); if (c < .55) this.melee({ clip: CL.chop, dur: .92, hit: .53, arc: .85, dmg: 1, cd: 1.7 }); else if (c < .85 || !G.diff.guard) this.melee({ clip: CL.swing, dur: .95, hit: .54, arc: 1.35, dmg: .85, cd: 1.7 }); else this.melee({ clip: CL.swing, dur: .78, hit: .54, arc: 1.3, dmg: .7, cd: .3, then: () => { if (!this.dead && this.dist < reach + .8) this.melee({ clip: CL.chop, dur: .74, hit: .53, dmg: 1, step: 1, cd: 2.4 }); } });
  }
  ai_shield(dt, H) {
    const G = this.G; this.guard = Math.min(1, this.guard + dt * .12); if (this.cd.a <= 0 && !this.tok && this.dist < 6 && this.see) G.dir.request(this, 'melee'); const up = !this.act; if (up && this.body && this.dist < 7 && !this.body.rig.clip && this.guard > .1) this.body.rig.play(CL.block, 1, { loop: true, blend: .25 });
    if (!this.tok) { // прикрывает стрелка или чародея
      if (G.diff.guard) { const W = this.ward ||= { t: 0, f: null, x: 0, z: 0, at: -9 }; if (G.t > W.t) { W.t = G.t + rnd.range(.4, .7); W.f = null; let bd = 9; for (const o of G.near(this.x, this.z, 9)) if (['ranged', 'necro', 'caster'].includes(o.role) && !o.dead) { const d = hyp(o.x - this.x, o.z - this.z); if (d < bd) { bd = d; W.f = o; } } } const w = W.f; if (w && !w.dead) { const d = hyp(H.x - w.x, H.z - w.z) || 1, k = Math.min(d * .5, 2.6), x = w.x + (H.x - w.x) / d * k, z = w.z + (H.z - w.z) / d * k; if (G.grid.free(x, z, .4)) { W.x = x; W.z = z; W.at = G.t; } if (G.t - W.at < 1) return this.go(W.x, W.z, this.spd * 1.1, dt, this.toHero()); W.f = null; W.t = G.t + rnd.range(1.6, 2.6); /* заслонить не выходит: не мечемся между ним и героем */ } } return this.dist > 3.4 ? this.chase(dt, .8) : this.ring(dt, 2.6, .6);
    } if (this.dist > 1.7) return this.chase(dt, .95); if (rnd.chance(.5)) this.melee({ clip: CL.bash, dur: .85, hit: .50, dmg: .75, arc: .9, step: 1.1, kb: 7, heavy: true, cd: 2.4 }); else this.melee({ clip: CL.chop, dur: .95, hit: .53, dmg: 1, cd: 2.2 });
  }
  /** Точка на расстоянии выстрела, откуда видно героя. */
  perch(r0, r1) { const G = this.G, H = G.hero; let b = null, bs = 1e9; const a0 = Math.atan2(this.x - H.x, this.z - H.z); for (let i = 0; i < 10; i++) { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .42, r = lerp(r0, r1, rnd.next()), x = H.x + Math.sin(a) * r, z = H.z + Math.cos(a) * r; if (!G.grid.free(x, z, .45) || !G.grid.los({ x, z }, H)) continue; const s = hyp(x - this.x, z - this.z) + rnd.next() + (clear(G.grid, this.x, this.z, x, z, this.girth()) ? 0 : 4); if (s < bs) { bs = s; b = { x, z }; } } return b; }
  /** Держать дистанцию: общий рисунок для стрелков и чародеев. */
  kite(dt, near, far) {
    const G = this.G; if (!this.see) { this.spot = null; this.seekT = G.t + .5; } if (this.seekT > G.t) return this.chase(dt); /* героя не видно: идём к нему дорогой, и ещё полсекунды после того, как он показался, чтобы не топтаться за углом */
    this.pt = (this.pt || 0) - dt; const off = this.dist < near || this.dist > far; if (this.pt <= 0 || (off && !this.spot && !(this.hasteT > G.t))) { this.pt = rnd.range(1.6, 3.2); this.hasteT = G.t + .5; this.spot = off || rnd.chance(.5) ? this.perch(near + .8, far - .6) : null; } /* место сменил — постоит, осмотрится */
    if (this.spot) { if (this.go(this.spot.x, this.spot.z, this.spd * (this.dist < near ? 1.15 : .85), dt, this.dist > near ? this.toHero() : undefined)) this.spot = null; return; } this.stand(dt, this.toHero());
  }
  aim(speed) { // упреждение: на высокой сложности стрелок целит туда, где герой окажется
    const H = this.G.hero, k = this.G.diff.lead * rnd.range(.7, 1.1), t = this.dist / speed; return Math.atan2(H.x + H.mx * t * k - this.x, H.z + H.mz * t * k - this.z) + (this.st.blind > 0 ? rnd.range(-.7, .7) : rnd.range(-.05, .05));
  }
  ai_ranged(dt, H) {
    const G = this.G; if (this.dist < 2.3 && this.cd.dodge <= 0 && !(this.st.root > 0)) { this.cd.dodge = rnd.range(3, 5); return this.hop(this.x - H.x, this.z - H.z, 2.6, .36); } if (this.cd.a <= 0 && this.see && this.dist < 11 && !this.blocked(H) && G.dir.request(this, 'ranged')) {
      const multi = this.elite || (G.diff.guard > 1 && rnd.chance(.25)), T = .95 * this.tele; let arrow = null; this.cd.a = rnd.range(2, 3.4); this.start({ id: 'draw', clip: CL.draw, dur: T, po: { blend: .16 }, hold: false, track: .93, trackK: 9, evs: [[.30, () => { if (this.body) arrow = this.body.hold(arrowGeo(), 'R', {}); }]], off: () => { if (arrow) this.body?.detach(arrow); }, end: () => { if (arrow) this.body?.detach(arrow); if (this.dead) return; const sp = 15, a = this.aim(sp); this.yaw = a; for (const o of multi ? [-.22, 0, .22] : [0]) G.shoot({ kind: 'arrow', x: this.x + Math.sin(a) * .5, y: 1.25 * this.scale, z: this.z + Math.cos(a) * .5, ang: a + o, spd: sp, dmg: this.dmg, src: this, r: .16, life: 1.5 }); G.audio.play('bow', this); this.start({ id: 'loose', clip: CL.loose, dur: .5, po: { blend: .04 } }); } }); return;
    } this.kite(dt, 4.6, 9);
  }
  blocked(H) { for (const o of this.G.foes) if (o !== this && !o.dead && o.dist < this.dist && o.dist > 1) { const t = ((o.x - this.x) * (H.x - this.x) + (o.z - this.z) * (H.z - this.z)) / (this.dist * this.dist || 1); if (t > .05 && t < .95 && hyp(this.x + (H.x - this.x) * t - o.x, this.z + (H.z - this.z) * t - o.z) < o.r * .8) return true; } return false; }
  ai_necro(dt, H) {
    const G = this.G; if (this.dist < 2.6 && this.cd.c <= 0 && !(this.st.root > 0)) return this.blink(); if (this.cd.b <= 0) { const c = G.corpses.find(c => c.bone && !c.used && hyp(c.x - this.x, c.z - this.z) < 9 && c.age > .7); if (c) { c.used = true; this.cd.b = rnd.range(5, 8); const T = 1.5 * this.tele, b = G.fx.beam({ x: c.x, z: c.z, h: 2.6, w: .3, c: G.look.tone.eye.map(v => v * .6), ta: .8 }); G.audio.play('cast', this); this.start({ id: 'raise', clip: CL.raise, dur: T, off: () => { b.alive = false; c.used = false; }, evs: [[.6, () => G.fx.decal({ x: c.x, z: c.z, s: .9, tile: 14, c: G.look.tone.eye, a: .8, life: 2, add: 1, self: 1 })]], end: () => { b.alive = false; if (!this.dead) G.raise(c, this); } }); return; } }
    if (this.cd.a <= 0 && this.see && this.dist < 10 && G.dir.request(this, 'ranged')) { this.cd.a = rnd.range(2.4, 3.8); this.start({ id: 'cast', clip: CL.spell, dur: 1.05 * this.tele, track: .5, evs: [[.18, () => this.chargeFx(G.look.tone.eye)], [.55, () => { const a = this.aim(9), n = G.diff.guard ? 3 : 2; for (let i = 0; i < n; i++) G.shoot({ kind: 'bone', x: this.x + Math.sin(a) * .6, y: 1.2, z: this.z + Math.cos(a) * .6, ang: a + (i - (n - 1) / 2) * .24, spd: 9, dmg: this.dmg * .75, src: this, r: .2, life: 1.7, c: G.look.tone.eye }); G.audio.play('cast', this); }]] }); return; } this.kite(dt, 5, 9.5);
  }
  chargeFx(c) { const G = this.G, p = this.wp && this.body ? this.body.weaponPoint(this.wp, 0, this.wp.geo.userData.tip || .7, 0, {}) : { x: this.x, y: 1.5, z: this.z }; for (let i = 0; i < 12; i++) { const a = rnd.range(0, TAU), e = rnd.range(-1, 1), r = .7; G.fx.p({ x: p.x + Math.cos(a) * r, y: p.y + e * .5, z: p.z + Math.sin(a) * r, vx: -Math.cos(a) * r * 2.4, vy: -e * 1.2, vz: -Math.sin(a) * r * 2.4, life: .4, delay: i * .02, c, s: .06, s1: .02, tile: 0 }); } G.fx.p({ ...p, life: .5, c, s: .1, s1: .45, tile: 0, a: .7 }); }
  blink() { const G = this.G, p = this.perch(6, 9) || this.perch(3, 5.5) /* в тесной комнате хотя бы за спину герою */; if (!p) return this.shove(); this.cd.c = rnd.range(6, 10); const puff = () => G.fx.burst(16, this.x, .9, this.z, { v0: .4, v1: 2, life: .7, c: G.look.tone.eye.map(v => v * .5), tile: [1, 0], s: .16, s1: .5, a: .5, drag: 3 }); puff(); G.audio.play('cast', this); this.x = p.x; this.z = p.z; puff(); this.start({ id: 'blink', dur: .3 }); }
  /** Прижали, и уйти некуда: отталкивает посохом, а потом снова чарует. */
  shove() { this.cd.c = rnd.range(2.6, 4); this.melee({ clip: CL.swing, dur: .95, hit: .54, dmg: .60, arc: 1.25, range: 1.5, step: .2, kb: 8, heavy: true, cd: .5 }); }
  ai_caster(dt, H) {
    const G = this.G; if (this.dist < 2.4 && this.cd.c <= 0 && !(this.st.root > 0)) return this.blink(); const fire = [1.6, .55, .12]; if (this.cd.b <= 0) { const o = G.near(this.x, this.z, 8).find(o => o !== this && !o.dead && o.shield <= 0 && o.state === 'fight' && o.role !== 'bomb'); if (o) { this.cd.b = rnd.range(8, 12); const to = Math.atan2(o.x - this.x, o.z - this.z); this.start({ id: 'ward', clip: CL.raise, dur: 1.0 * this.tele, up: q => { this.vx = damp(this.vx, 0, 10, q); this.vz = damp(this.vz, 0, 10, q); if (this.act.k < .5) this.yaw = turnTo(this.yaw, to, 7 * q); }, evs: [[.6, () => { o.shield = Math.max(o.shield, o.max * .30); G.fx.beam({ x: o.x, z: o.z, h: 2.2, w: .4, c: [1.1, .8, .3], ta: .7 }).alive = false; G.fx.burst(14, o.x, 1, o.z, { r: .6, v0: .1, v1: .5, life: .8, c: [1.3, 1, .4], s: .06, s1: .01, tile: 6 }); G.audio.play('shrine', { ...pos(this), v: .4 }); }]] }); return; } this.cd.b = 2; }
    if (this.cd.a <= 0 && this.see && this.dist < 10 && G.dir.request(this, 'ranged')) { this.cd.a = rnd.range(2.6, 4); if (rnd.chance(.45)) { const T = 1.0 * this.tele; let x = H.x + H.mx * .5 * G.diff.lead, z = H.z + H.mz * .5 * G.diff.lead; if (G.grid.solid(Math.floor(x), Math.floor(z))) { x = H.x; z = H.z; } const w = G.fx.warn({ x, z, r: 1.55, dur: T, c: [1.7, .42, .08] }); this.start({ id: 'pyre', clip: CL.spell, dur: T * 1.25, warn: w, evs: [[.1, () => this.chargeFx(fire)], [.8, () => { G.blast({ x, z, r: 1.55, dmg: this.dmg * 1.25, type: 'fire', src: this }); G.zone({ x, z, r: 1.25, life: 2.6, dps: this.dmg * .5, type: 'fire', src: this }); }]] }); } else this.start({ id: 'orb', clip: CL.spell, dur: 1.0 * this.tele, track: .5, evs: [[.15, () => this.chargeFx(fire)], [.55, () => { const a = this.aim(7); G.shoot({ kind: 'fire', x: this.x + Math.sin(a) * .6, y: 1.2, z: this.z + Math.cos(a) * .6, ang: a, spd: 7.2, dmg: this.dmg, src: this, r: .28, life: 2.4, home: G.diff.lead * 1.1, c: fire, type: 'fire' }); G.audio.play('fire', this); }]] }); return; } this.kite(dt, 5, 9);
  }
  ai_pack(dt, H) {
    const G = this.G; if (this.hp < this.max * .30 && !this.fled && !this.elite && G.diff.guard) { this.fled = true; const n = G.near(this.x, this.z, 9).filter(o => o.type === 'ghoul' && !o.dead).length; if (n > 1) { this.st.fear = rnd.range(1.6, 2.6); return; } }
    if (this.dist > 9) return this.chase(dt); const mates = G.near(this.x, this.z, 8).filter(o => o.role === 'pack' && !o.dead && o.state === 'fight').length, turned = Math.abs(angDiff(H.yaw, Math.atan2(this.x - H.x, this.z - H.z))) > 1.7; if (this.cd.b <= 0 && this.see && !(this.st.root > 0) && this.dist > 2.2 && this.dist < 6.2 && (mates > 1 || turned || this.t % 9 > 6) && G.dir.request(this, 'melee')) return this.pounce(H);
    if (this.cd.a <= 0 && this.dist < 3.4 && !this.tok) G.dir.request(this, 'melee'); if (this.tok) { if (this.dist > this.d.range + .15) return this.flank(dt, 1); return this.melee({ clip: CL.claw, dur: .86, hit: .40, dmg: .72, arc: 1.05, step: .6, cd: 1.5, kb: 1.5 }), this.act.evs.push([.67, () => { G.audio.play('swing', { x: this.x, z: this.z, v: .4 }); this.strike({ range: this.d.range + .1, arc: 1.05, dmg: .72, kb: 1.5 }); }]); } this.ring(dt, this.slotR + 1.3, .85);
  }
  /** Удильщик: на суше неуклюж, плюётся водой; раненым ползёт обратно в пруд и всплывает в другом месте. */
  ai_angler(dt, H) {
    const G = this.G, q = this.deep; if (q && !this.dived && !this.tok && this.hp < this.max * .42 && !(this.st.root > 0)) { if (this.wet) return this.dive(true); const c = q.near(this.x, this.z); this.fl = (this.fl || 0) + dt; if (c && c.d < 8 && this.fl < 3.2) return void this.go(c.x, c.z, this.spd * 1.55, dt); this.dived = true; }
    if (this.cd.b <= 0 && this.see && this.dist > 2.3 && this.dist < 8.5 && !this.blocked(H) && G.dir.request(this, 'ranged')) return this.spit(); if (this.cd.a <= 0 && this.dist < 3.6 && !this.tok) G.dir.request(this, 'melee');
    if (this.tok) { if (this.dist > this.d.range + .15) return this.chase(dt); this.melee({ clip: CL.claw, dur: 1.02, hit: .40, dmg: .80, arc: 1.15, step: .6, cd: 1.9, kb: 2.5 }); this.act.evs.push([.67, () => { G.audio.play('swing', { x: this.x, z: this.z, v: .5 }); this.strike({ range: this.d.range + .2, arc: 1.15, dmg: .80, kb: 2.5 }); }]); return; }
    if (this.dist > 4.2) return this.chase(dt); this.ring(dt, this.slotR, .7);
  }
  spit() {
    const G = this.G, T = 1.0 * this.tele, n = G.diff.guard > 1 ? 3 : 1; this.cd.b = rnd.range(3.4, 5.2); this.start({ id: 'spit', clip: CL.roar, dur: T, track: .48, trackK: 9, evs: [[.08, () => G.audio.play('gurgle', { x: this.x, z: this.z, v: .8 })], [.52, () => { const sp = 9, a = this.aim(sp); this.yaw = a; for (let i = 0; i < n; i++) G.shoot({ kind: 'water', x: this.x + Math.sin(a) * .55, y: 1.35, z: this.z + Math.cos(a) * .55, ang: a + (i - (n - 1) / 2) * .24, spd: sp, dmg: this.dmg * .75, src: this, r: .24, life: 1.25, c: [.30, .72, .92] }); G.audio.play('splash', { x: this.x, z: this.z, v: .35 }); }]] });
  }
  pounce(H) {
    const G = this.G, T = .46 * this.tele; this.cd.b = rnd.range(3.2, 5.5); G.audio.play('growl', { ...pos(this), v: .5 }); this.start({ id: 'crouch', clip: CL.pounceUp, dur: T, track: .8, trackK: 10, end: () => {
      if (this.dead) return; const lead = .35 * G.diff.lead, tx = H.x + H.mx * lead, tz = H.z + H.mz * lead, a = Math.atan2(tx - this.x, tz - this.z), sn = Math.sin(a), cs = Math.cos(a), r = Math.min(.36, this.r); let d = clamp(hyp(tx - this.x, tz - this.z), 1.5, 6); d = Math.min(d, G.grid.hop(this.x, this.z, sn, cs, d + r) - r); while (d > .8 && (G.grid.off(this.x + sn * d, this.z + cs * d) || G.grid.deep(this.x + sn * d, this.z + cs * d, r) > .05)) d -= .2; /* приземляется там, где можно встать */ if (d <= .8) return; const D = .42 + d * .02; this.yaw = a; this.fly = true; let hit = false; this.start({ id: 'pounce', clip: CL.pounce, dur: D + .22, fly: true, po: { blend: .06 }, off: () => { this.fly = false; this.y = 0; }, up: () => { const A = this.act, k = A.t / D; if (k < 1) { this.vx = Math.sin(a) * d / D; this.vz = Math.cos(a) * d / D; this.y = Math.sin(k * Math.PI) * (.55 + d * .08); if (!hit && k > .62 && this.dist < 1.05 + H.r) { hit = true; this.strike({ range: 1.3, arc: 3.2, dmg: 1.1, kb: 3 }); } } else { this.y = 0; this.fly = false; this.vx *= .8; this.vz *= .8; } }, end: () => { this.y = 0; this.fly = false; if (!hit && G.diff.guard && rnd.chance(.5)) this.cd.a = .1; } });
    } });
  }
  ai_bomb(dt, H) {
    if (this.dist > 1.75) return this.chase(dt); this.swell(1.0 * this.tele, 2.5, 1);
  }
  swell(T, r, k) { const G = this.G; if (this.boomed) return; this.boomed = true; const w = G.fx.warn({ x: this.x, z: this.z, r, dur: T, c: [.6, 1.5, .25] }), s0 = this.scale; G.audio.play('growl', this); this.start({ id: 'swell', clip: CL.roar, dur: T, warn: w, off: () => { this.boomed = false; this.scale = s0; if (this.body) this.body.scale = s0, this.body.group.scale.setScalar(s0); }, up: dt => { w.x = this.x; w.z = this.z; const q = s0 * (1 + .28 * this.act.k ** 2 + .02 * Math.sin(this.act.t * 40)); if (this.body) { this.body.scale = q; this.body.group.scale.setScalar(q); this.body.hit([.7, 1.4, .3], this.act.k * .6); } this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt); }, end: () => { this.burst(r, k); G.kill(this, { silent: true }); } }); }
  burst(r, k) { const G = this.G; G.blast({ x: this.x, z: this.z, r, dmg: this.dmg * k, type: 'poison', src: this, foes: this.max * 1.1 * k, c: [.6, 1.4, .25] }); G.zone({ x: this.x, z: this.z, r: r * .72, life: 5, dps: this.dmg * .28, type: 'poison', src: this }); G.audio.play('splat', this); }
  ai_phase(dt, H) {
    const G = this.G; if (this.cd.b <= 0 && this.dist < 9 && !this.tok && !(this.st.root > 0) && G.dir.request(this, 'melee')) { this.cd.b = rnd.range(4.5, 7.5); this.fade = 0; G.audio.play('moan', this); this.start({ id: 'vanish', dur: .55, off: () => { this.fade = 1; }, end: () => { const a = H.yaw + Math.PI + rnd.range(-.6, .6), p = G.grid.near(H.x + Math.sin(a) * 1.7, H.z + Math.cos(a) * 1.7, .35, 2) || { x: this.x, z: this.z }; this.x = p.x; this.z = p.z; this.yaw = this.toHero(); this.fade = 1; if (this.body) { this.body.rig.feet.L.init = this.body.rig.feet.R.init = false; } G.fx.burst(14, this.x, 1, this.z, { r: .5, v0: .2, v1: 1, life: .7, c: [.4, 1.1, 1.3], s: .08, s1: .3, tile: [0, 1], a: .5, drag: 2 }); if (G.dir.request(this, 'melee')) this.melee({ clip: CL.claw, dur: .95, hit: .44, dmg: 1.1, arc: 1.2, range: 1.5, step: .5, cd: 2 }); } }); return; }
    if (this.cd.a <= 0 && this.dist < 4 && !this.tok) G.dir.request(this, 'melee'); if (this.tok) { if (this.dist > 1.4) return this.chase(dt, 1.1); return this.melee({ clip: CL.claw, dur: .95, hit: .40, dmg: .95, arc: 1.1, range: 1.5, cd: 2.2 }); } this.y = .06 + Math.sin(this.t * 2 + this.seed) * .05; this.ring(dt, this.slotR + .8, .8);
  }
  ai_brute(dt, H) {
    const G = this.G, face = Math.abs(angDiff(this.yaw, this.toHero())); if (this.cd.b <= 0 && this.see && !(this.st.root > 0) && this.dist > 3.6 && this.dist < 11 && face < .5 && G.grid.walkLine(this.x, this.z, H.x, H.z, .5)) return this.charge(H); if (this.dist > 2.2) return this.chase(dt); if (this.cd.a > 0) { if (rnd.chance(dt * .8)) this.strafe *= -1; return this.stand(dt, this.toHero()); }
    if (rnd.chance(.55)) this.slam(1.0); else { const w = G.fx.warn({ kind: 1, x: this.x, z: this.z, r: 2.9, w: 1.25, ang: this.toHero(), dur: 1.25 * this.tele * .54 }); this.melee({ clip: CL.swing, dur: 1.25, hit: .54, dmg: 1, arc: 1.25, range: 2.6, step: .5, kb: 8, heavy: true, cd: 2.0 }); this.act.warn = w; const u = this.act; u.up = dt2 => { w.x = this.x; w.z = this.z; if (u.k < .38) w.ang = this.yaw; this.vx = damp(this.vx, 0, 10, dt2); this.vz = damp(this.vz, 0, 10, dt2); }; }
  }
  slam(k = 1, r = 2.1, off = 1.7) { const G = this.G, T = 1.35 * this.tele, w = G.fx.warn({ x: this.x, z: this.z, r, dur: T * .58 }); this.cd.a = rnd.range(1.6, 2.6); const at = () => { w.x = this.x + Math.sin(this.yaw) * off * this.scale / 1.4; w.z = this.z + Math.cos(this.yaw) * off * this.scale / 1.4; }; at(); this.start({ id: 'slam', clip: CL.slam, dur: T, track: .34, warn: w, up: dt => { if (this.act.k < .36) at(); this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt); }, evs: [[.40, () => G.audio.play('swing', { ...pos(this), heavy: true })], [.58, () => { G.blast({ x: w.x, z: w.z, r, dmg: this.dmg * 1.35 * k, type: 'phys', src: this, kb: 9, heavy: true, quake: true, on: () => { if (this.act) this.act.got = true; } }); }]] }); }
  charge(H) {
    const G = this.G, T = .85 * this.tele, q = Math.max(1, this.speedK) /* озверевший бежит быстрее и дальше */, w = G.fx.warn({ kind: 2, x: this.x, z: this.z, r: 9, w: this.r + .4, ang: this.toHero(), dur: T }); this.cd.b = rnd.range(6, 9); G.audio.play('roar', { ...pos(this), v: .6 }); const line = () => { /* полоса шириной с сам удар и до того места, куда добежит */ const s = Math.sin(this.yaw), c = Math.cos(this.yaw); w.r = G.sight(this.x, this.z, s, c, 11.5 * q + this.r + .4); w.x = this.x + s * w.r / 2; w.z = this.z + c * w.r / 2; w.ang = this.yaw; }; line();
    this.start({ id: 'windup', clip: CL.roar, dur: T, track: .72, trackK: 7, warn: w, up: dt => { line(); this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt); }, end: () => {
      if (this.dead) return; let run = 0, hit = false; const a = this.yaw, x0 = this.x, z0 = this.z, lane = this.r + .4 + H.r, far = w.r + H.r; this.start({ id: 'charge', clip: CL.charge, dur: 1.1, walk: true, po: { blend: .1, loop: true }, hold: true, up: dt => { const v = 10.5 * Math.min(this.speedK, q); if (this.ram?.(a)) return; this.vx = Math.sin(a) * v; this.vz = Math.cos(a) * v; run += v * dt; if (rnd.chance(dt * 40)) G.fx.p({ x: this.x, y: .1, z: this.z, vx: rnd.range(-.6, .6), vy: .5, vz: rnd.range(-.6, .6), life: .8, c: [.4, .37, .33], tile: 1, s: .25, s1: .7, add: 0, lit: 1, a: .45, drag: 2 }); if (!hit && this.dist < this.r + .75 && (H.x - this.x) * Math.sin(a) + (H.z - this.z) * Math.cos(a) > 0 && Math.abs((H.x - x0) * Math.cos(a) - (H.z - z0) * Math.sin(a)) < lane && (H.x - x0) * Math.sin(a) + (H.z - z0) * Math.cos(a) < far /* кто за спиной, сбоку или дальше конца полосы, того не задевает */) { hit = true; this.strike({ range: this.r + 1.2, arc: 3.2, dmg: 1.45, kb: 12, heavy: true }); } for (const o of G.near(this.x, this.z, this.r + .6)) if (o !== this && !o.boss) { /* своих раздвигает в стороны: каждого туда, где он стоит */ const c = Math.cos(a), s = -Math.sin(a), l = (o.x - this.x) * c + (o.z - this.z) * s < 0 ? -1 : 1, k = (o.d.big ? 2 : 5) - (o.kx * c + o.kz * s) * l; if (k > 0) { o.kx += c * l * k; o.kz += s * l * k; } }
        if (this.wall && run > 1.2 && G.grid.ray(this.x, this.z, Math.sin(a), Math.cos(a), this.r + .8) < this.r + .7) { this.act = null; this.free(); G.shake(.5); G.audio.play('slam', this); G.fx.burst(26, this.x + Math.sin(a) * this.r, 1.1, this.z + Math.cos(a) * this.r, { v0: 1, v1: 4, life: .8, c: [.45, .42, .38], tile: 8, s: .07, g: -9, add: 0, lit: 1, floor: 1 }); this.stun(1.9, true); G.text(this.x, 2.6, this.z, ELITE_FEM.has(this.name?.split(',')[0]) ? _t('оглушена') : _t('оглушён'), { c: '#ffd98a', s: 17 }); } }, end: () => { this.cd.a = .5; } });
    } });
  }

  // ---------- вожаки ----------
  updElite(dt) {
    const G = this.G, H = G.hero; if (this.state !== 'fight') return; const c = this.color; if (this.body && this.dist < 16) { G.gfx.lf.add(this.x, 1.1, this.z, 3.4, c, .55, .6); if (rnd.chance(dt * 9)) G.fx.p({ x: this.x + rnd.range(-.4, .4), y: rnd.range(.1, 1.2) * this.scale, z: this.z + rnd.range(-.4, .4), vy: .7, life: .9, c: ELITE[rnd.pick(this.elite)]?.c || c, s: .05, s1: .01, tile: 0 }); if (this.enr && this.body && rnd.chance(dt * 22)) { const a = rnd.range(0, TAU), q = this.r * rnd.range(.3, .9); G.fx.p({ x: this.x + Math.cos(a) * q, y: rnd.range(.9, 1.5) * this.scale, z: this.z + Math.sin(a) * q, vx: -this.vx * .1, vy: rnd.range(.7, 1.3), vz: -this.vz * .1, life: rnd.range(.6, 1), c: [1.1, .10, .05], c1: [.30, .02, .02], s: .12, s1: .36, tile: rnd.chance(.5) ? 1 : 2, a: .42, add: .7, drag: .6 }); } }
    if (this.has('flame') && hyp(this.vx, this.vz) > 1) { this.ft = (this.ft || 0) - dt; if (this.ft < 0) { this.ft = .42; G.zone({ x: this.x, z: this.z, r: .75, life: 3.2, dps: this.spellDmg(.45), type: 'fire', src: this }); } } if (this.has('rage') && this.hp < this.max * .5 && !this.enr) { this.enr = true; this.st.buff = 1e9; this.sheen(); G.fx.burst(26, this.x, 1.1 * this.scale, this.z, { r: .3, v0: 1, v1: 3.4, up: .8, life: .8, c: [1.7, .16, .08], s: .10, s1: .02, tile: 0, drag: 1.6 }); G.audio.play('roar', { ...pos(this), v: .6 }); G.text(this.x, 2.3, this.z, _t('звереет'), { c: '#ff7a5a', s: 18 }); }
    if (this.cd.e > 0 || this.act) return; this.cd.e = rnd.range(5.5, 8.5);
    if (this.has('frost') && this.dist < 7) { const w = this.rime = G.fx.warn({ x: this.x, z: this.z, r: 3.2, dur: 1.0 * this.tele, c: [.3, .75, 1.7] }); G.after(1.0 * this.tele, () => { if (this.dead || w.dead) return; G.blast({ x: w.x, z: w.z, r: 3.2, dmg: this.spellDmg(.9), type: 'ice', src: this }); }); }
    if (this.has('storm') && this.dist < 11 && (this.zaps = [])) for (let i = 0; i < 2 + G.diff.guard; i++) G.after(i * .35, () => { if (this.dead || H.dead) return; const x = H.x + H.mx * .5 + rnd.range(-1, 1) * i * .7, z = H.z + H.mz * .5 + rnd.range(-1, 1) * i * .7; this.zaps.push(G.fx.warn({ x, z, r: 1.15, dur: .85 * this.tele, c: [.6, .7, 1.8] })); G.after(.85 * this.tele, () => { if (this.dead) return; G.fx.bolt({ x: x + rnd.range(-1, 1), y: 7, z }, { x, y: 0, z }, { w: .16 }); G.blast({ x, z, r: 1.15, dmg: this.spellDmg(.9), type: 'storm', src: this }); }); });
    if (this.has('ward') && this.shield <= 0) { this.shield = this.max * .18; G.audio.play('shrine', { ...pos(this), v: .4 }); G.text(this.x, 2.3, this.z, _t('щит'), { c: '#ffe2a0', s: 16 }); } if (this.has('call') && this.pack && this.pack.list.filter(f => !f.dead).length < 5) { this.start({ id: 'call', clip: CL.roar, dur: 1.2, evs: [[.45, () => { G.audio.play('roar', { ...pos(this), v: .5 }); for (let i = 0; i < 2; i++) { const a = rnd.range(0, TAU), p = G.grid.near(this.x + Math.sin(a) * 2.2, this.z + Math.cos(a) * 2.2, .4, 3); if (p) G.summon(G.look.minion, p.x, p.z, this.pack, .55); } }]] }); }
  }

  // ---------- ранения ----------
  stun(t, force) { if (this.boss && !force) return; if (this.elite && !force) { const n = this.G.t; if (n - (this.stunAt ?? -9) < 4) t *= .5; this.stunAt = n; } /* вожака не держать оглушённым подряд */ this.cancel(); this.st.stun = Math.max(this.st.stun, t * (this.boss ? 1 : 1 + .2 * this.G.hero.rank('tread'))); this.play(STUN, .9, { loop: true, blend: .1 }); }
  stagger(t = .38, dx = 0, dz = 0) { if (this.boss) return; const a = this.act; if (a && a.armor) return; this.cancel(); this.st.stun = Math.max(this.st.stun, t * (1 + .2 * this.G.hero.rank('tread'))); this.body?.rig.flinch(dx, dz, 1.6); }
  /** Щит щитоносца: спереди почти непробиваем. */
  blocks(dir) { return this.role === 'shield' && !this.st.stun && this.guard > .1 && (!this.act || this.act.id === 'hop') && dir && (dir[0] || dir[1]) && Math.abs(angDiff(this.yaw, Math.atan2(-dir[0], -dir[1]))) < 1.15; }
  die(dir, power) {
    this.dead = true; this.cancel(); this.free(); for (const w of [this.rime, ...(this.zaps || [])]) if (w) w.dead = true; /* заклятия гаснут вместе с ним, и круги на полу тоже */ this.deadT = 0; this.y = Math.max(0, this.y); const b = this.body, G = this.G; if (this.rib) { this.rib.alive = false; this.rib = null; } if (!b) return; b.u.uGlow.value.set(.15, .15, .15); b.u.uRimK.value.w = .3; if (this.mat === 'ghost') { b.dissolve(.02, [.5, 1.6, 1.9]); return; } if (this.mat === 'veil') { b.u.uGlow.value.set(1, 1, 1); b.rig.play(LAST, this.copy ? .6 : 2.6, { blend: .3 }); return; }
    const vx = dir[0] * power + this.vx * .3, vz = dir[1] * power + this.vz * .3; b.rig.w.y = Math.max(b.rig.w.y, this.gy); /* убит под водой: тело всплывает со дна */ b.rig.ragdoll({ x: vx, y: 1.2 + power * .22, z: vz }, G.grid, power); if (this.wp && this.wk !== 'bow') { const m = this.wp; b.detach(m); G.debris(m.geo, this, dir, power); } if (this.shd) { const m = this.shd; m.m.updateWorldMatrix(true, false); b.detach(m); G.debris(m.geo, this, dir, power * .6, { at: m.m.matrixWorld, flat: true }); this.shd = null; }
  }
  updDead(dt) {
    this.deadT += dt; const b = this.body, G = this.G; if (!b) return; const s = this._st(); s.y = b.rig.rag ? b.rig.w.y : this.gy + (this.mat === 'veil' ? .1 + .30 * this.deadT : 0); b.update(dt, s); const veil = this.mat === 'veil', ghost = this.mat === 'ghost' || veil, T0 = veil && !this.copy ? 1.1 : ghost ? 0 : this.keep ?? 5, T = veil && !this.copy ? 1.9 : ghost ? .9 : 1.6; if (veil && !this.copy && rnd.chance(dt * 26)) { const a = rnd.range(0, TAU), r = rnd.range(.2, 1.1); G.fx.p({ x: this.x + Math.sin(a) * r, y: rnd.range(.2, 2.6), z: this.z + Math.cos(a) * r, vy: rnd.range(.6, 1.6), life: 1.4, c: this.color, s: .12, s1: .01, tile: rnd.chance(.3) ? 6 : 0 }); } if (this.deadT > T0) { const k = clamp((this.deadT - T0) / T); b.dissolve(k, ghost ? [.5, 1.6, 1.9] : [1.5, .55, .15]); if (k >= 1) this.hide(); }
  }
}
const pos = o => ({ x: o.x, z: o.z });
import { ILVA } from './bossfx.js';
const LAST = ILVA.last;
import { HERO } from '../gfx/clips.js';
import { _t, RUS, mid } from '../lang.js';
const STUN = HERO.stun;
const wg = new Map(); function weaponGeo(k, s, g) { const id = k + s + (g ? g.join() : ''); if (!wg.has(id)) { if (wg.size > 40) { for (const o of wg.values()) o.dispose(); wg.clear(); } wg.set(id, enemyWeapon(k, s + 1, g)); } return wg.get(id); }
const sg = new Map(); function shieldCache(v) { if (!sg.has(v)) sg.set(v, shieldGeo(v ? 'tower' : 'round', v + 2)); return sg.get(v); }
const kg = new Map(), kingBlade = e => { const k = e.join(); if (!kg.has(k)) kg.set(k, LD.kingBladeGeo(e)); return kg.get(k); };
let ag = null; export function arrowGeo() { return ag || (ag = enemyWeapon('arrow', 1)); }
export { pos, THREE };
