// Тень мечника: двойник героя. Те же удары, выпад, вихрь и рывок, один раз за бой фляга. Встречает клинок клинком.
import { Foe } from './foe.js';
;
import { HERO as CL } from '../gfx/clips.js';
import { Body, sculptGeo } from '../gfx/body.js';
import { heroSculpt } from '../gfx/models.js';
import { TAU, clamp, damp, angDiff, rnd } from '../core/util.js';
import { _t } from '../lang.js';

export const SHADE = { name: _t('Тень мечника'), hp: 540, dmg: 14.5, spd: 3.9, r: .40, xp: 90, role: 'shade', mat: 'ghost', range: 1.70 };
const C = [.42, .74, 1.75], CUTS = [{ clip: CL.slash1, dur: 1.02, hit: .38, dmg: .80, arc: 1.25, kb: 2 }, { clip: CL.slash2, dur: .96, hit: .37, dmg: .80, arc: 1.25, kb: 2 }, { clip: CL.slash3, dur: 1.30, hit: .45, dmg: 1.45, arc: 1.0, kb: 6, heavy: true }];

export class Shade extends Foe {
  constructor(G, o) { super(G, 'shade', { ...o, v: 0, def: SHADE }); this.elite = []; this.name = SHADE.name; this.color = C; this.shade = true; this.cd = { a: .6, b: rnd.range(2, 4), c: rnd.range(5, 8), g: rnd.range(1.5, 3), dodge: 1, e: 99 }; }
  show() {
    if (this.body) return; const G = this.G, H = G.hero, L = H.look(), b = this.body = new Body(sculptGeo('hero' + JSON.stringify(L), () => heroSculpt(L)), { bulk: 'hero', ghost: true, scale: this.scale }); G.gfx.scene.add(b.group); if (H.sw) this.wp = b.hold(H.sw.geo, 'R'); this.wk = 'sword'; this.tc = C;
    b.u.uGlow.value.set(.85, 1.15, 1.75); b.u.uRimK.value.set(.55, .95, 2.1, 1.7); b.rig.onStep = (s, x, z, run) => G.footstep(this, x, z, run); b.update(1 / 60, this._st());
  }
  _st() { const s = super._st(); s.yaw = this.yaw + (this.turn || 0); return s; }
  update(dt) { super.update(dt); if (this.dead || this.state === 'tomb' || !this.body) return; if (this.dist < 18) { this.G.gfx.lf.add(this.x, 1.1, this.z, 3.6, C, .5, .5); if (rnd.chance(dt * 14)) this.G.fx.p({ x: this.x + rnd.range(-.3, .3), y: rnd.range(.2, 1.7), z: this.z + rnd.range(-.3, .3), vy: rnd.range(.2, .6), life: 1.1, c: [.20, .42, .95], s: .14, s1: .40, tile: [0, 1], a: .32, drag: 1 }); } }
  /** Поднимает меч и принимает вызов. */
  alarm() {
    if (this.state === 'fight' || this.dead) return; const G = this.G; this.state = 'fight'; this.show(); this.cd.a = .3; this.yaw = this.toHero(); G.audio.play('moan', { x: this.x, z: this.z, v: .9 }); G.flash(this.x, this.z, C, 7, 1.6, .7); this.start({ id: 'rise', clip: CL.show, dur: 1.45, po: { blend: .3 }, track: 1, trackK: 5, armor: true });
  }
  cancel() { this.turn = 0; super.cancel(); }
  mend() { super.mend(); this.drunk = false; }

  ai_shade(dt, H) {
    const G = this.G, g = G.diff.guard, d = this.dist; if (!this.drunk && this.hp < this.max * .42) return this.quaff();
    if (g && this.cd.g <= 0 && d < 2.7 && H.act?.threat && (H.act.k || 0) < .30 && Math.abs(angDiff(this.yaw, this.toHero())) < .9) { this.cd.g = rnd.range(4.5, 7) - g * .8; if (rnd.chance(g > 1 ? .60 : .42)) return this.guardUp(); }
    if (this.cd.b <= 0 && this.see && d > 3.1 && d < 7 && G.grid.walkLine(this.x, this.z, H.x, H.z, .4)) return this.lunge(); if (this.cd.c <= 0 && d < 2.4) return this.whirl();
    if (this.cd.a > 0) return this.ring(dt, 2.9, .62); if (d > this.d.range + .15) return this.chase(dt); this.combo(0);
  }
  combo(n) {
    const G = this.G, S = CUTS[n], last = n === (G.diff.guard ? 2 : 1); this.melee({ ...S, range: this.d.range + .15, step: clamp(this.dist - 1.0, .2, 1.3), cd: last ? 2.0 * G.diff.rare ** .5 : .5, then: () => { if (!this.dead && !last && this.dist < 3.2) this.combo(n + 1); } }); this.act.tcut = n;
    if (S.heavy) this.act.evs.push([S.hit + .01, () => { const x = this.x + Math.sin(this.yaw) * 1.3, z = this.z + Math.cos(this.yaw) * 1.3; G.quake(x, z, 1.1, C.map(v => v * .5)); G.audio.play('slam', { x, z, v: .5 }); }]);
  }
  /** Выпад: клинок отведён, полоса на полу, потом рывок сквозь неё. */
  lunge() {
    const G = this.G, T = .62 * this.tele, D = 4.9, w = G.fx.warn({ kind: 2, x: this.x, z: this.z, r: D + .8, w: .72, ang: this.yaw, dur: T, c: [.35, .75, 1.8] }), line = () => { const r = (D + .8) / 2; w.x = this.x + Math.sin(this.yaw) * r; w.z = this.z + Math.cos(this.yaw) * r; w.ang = this.yaw; }; this.cd.b = rnd.range(5, 8) * G.diff.rare; line(); this.play(CL.lunge, T / .20, { blend: .15 });
    this.start({ id: 'aim', dur: T, track: .72, trackK: 9, warn: w, up: dt => { line(); this.stand(dt); }, evs: [[.6, () => this.glint()]], end: () => {
      if (this.dead) return; let hit = false, run = 0; const a = this.yaw, DUR = .62; this.play(CL.lunge, DUR, { from: .20, blend: .05 }); G.audio.play('dash', { x: this.x, z: this.z }); this.start({ id: 'lunge', dur: DUR * .80, trail: [0, .4], armor: true, up: dt => { const k = this.act.t / .17; if (k < 1) { const v = D / .17 * (1.4 - .8 * k); this.vx = Math.sin(a) * v; this.vz = Math.cos(a) * v; run += v * dt; this.smoke(dt); if (!hit && this.dist < 1.10 && (G.hero.x - this.x) * Math.sin(a) + (G.hero.z - this.z) * Math.cos(a) > 0) { hit = true; this.strike({ range: 1.4, arc: 3.2, dmg: 1.20, kb: 5, heavy: true }); } } else this.stand(dt); }, end: () => { this.cd.a = rnd.range(.5, 1.0); } });
    } });
  }
  smoke(dt) { this.gt = (this.gt || 0) + dt; while (this.gt > .012) { this.gt -= .012; this.G.fx.p({ x: this.x + rnd.range(-.18, .18), y: rnd.range(.2, 1.5), z: this.z + rnd.range(-.18, .18), life: .32, c: [.28, .52, 1.2], s: .22, s1: .05, tile: 0, a: .5 }); } }
  whirl() {
    const G = this.G, T = .55 * this.tele, R = 2.15, w = G.fx.warn({ x: this.x, z: this.z, r: R, dur: T, c: [.35, .75, 1.8] }); this.cd.c = rnd.range(8, 12) * G.diff.rare; this.play(CL.spin, .42, { loop: true, blend: .2 });
    this.start({ id: 'wind', dur: T, warn: w, hold: false, up: dt => { w.x = this.x; w.z = this.z; this.turn = .7 * this.act.k; this.stand(dt, this.toHero()); }, off: () => { this.turn = 0; }, end: () => {
      if (this.dead) return; let tick = 0, band = 0; const t0 = this.turn, dur = 1.25; this.start({ id: 'whirl', dur, walk: true, hold: true, armor: true, trail: [-1, 2], off: () => { this.turn = 0; this.body?.rig.stop(.25); }, end: () => { this.turn = 0; this.cd.a = rnd.range(.9, 1.5); this.body?.rig.stop(.3); }, up: dt => {
        const H = G.hero, d = this.dist || 1; this.turn = t0 - 10.5 * this.act.t; this.vx = damp(this.vx, (H.x - this.x) / d * 2.7, 5, dt); this.vz = damp(this.vz, (H.z - this.z) / d * 2.7, 5, dt); if ((band -= dt) < 0) { band = .17; G.audio.play('swing', { x: this.x, z: this.z, v: .5 }); G.fx.arc({ at: this, y: rnd.range(.4, 1.3), yaw: rnd.range(0, TAU), a0: 0, a1: -rnd.range(2.6, 4.2), R: rnd.range(1.7, 2.2), r: .75, tilt: rnd.range(-.14, .14), dur: .30, lag: .20, hold: .24, even: true, grow: .16, c: C, a: .5 }); }
        if ((tick -= dt) < 0) { tick = .36; if (this.dist < R + .1) this.strike({ range: R, arc: 3.2, dmg: .48, kb: 1.5, parry: false }); }
      } });
    } });
  }
  /** Стойка: удар в неё отбит, следом ответный. */
  guardUp() { const G = this.G, p = { x: this.x + Math.sin(this.yaw) * .55, z: this.z + Math.cos(this.yaw) * .55 }, T = .70; G.audio.play('equip', { x: this.x, z: this.z, v: .6 }); G.fx.p({ x: p.x, y: 1.12, z: p.z, life: T, c: C, a: .7, a1: .15, s: .36, s1: .62, tile: 21, rot: 0 }); this.start({ id: 'guard', clip: CL.guard, dur: T, po: { blend: .08 }, hold: true, track: 1, trackK: 6, armor: true, up: dt => this.stand(dt, this.toHero()) }); }
  blocks(dir) { return this.act?.id === 'guard' && dir && Math.abs(angDiff(this.yaw, Math.atan2(-dir[0], -dir[1]))) < 1.3; }
  /** Герой ударил в стойку. */
  onBlock() {
    const G = this.G; if (this.act?.id !== 'guard' || this.act.got) return; this.act.got = true; G.flash(this.x, this.z, C, 5, 1.6, .25); G.hitStop(.06); G.shake(.14); G.after(.10, () => { if (this.dead || this.act?.id !== 'guard') return; this.act = null; this.start({ id: 'riposte', clip: CL.riposte, dur: .92 * this.tele, po: { blend: .10 }, track: .28, step: [clamp(this.dist - 1.0, 0, 1.2), .16, .36], trail: [.20, .56], armor: true, evs: [[.14, () => { this.glint(); G.audio.play('swing', { x: this.x, z: this.z, heavy: true, v: .8 }); }], [.36, () => this.strike({ range: 2.0, arc: 1.3, dmg: 1.05, kb: 4 })]], end: () => { this.cd.a = rnd.range(.8, 1.3); } }); });
  }
  quaff() {
    const G = this.G; this.drunk = true; let ok = false; const T = 1.35 * this.tele; this.start({ id: 'quaff', clip: CL.drink, dur: T, po: { blend: .2 }, track: .8, trackK: 4, up: dt => { this.stand(dt, this.toHero()); G.gfx.lf.add(this.x, 1.3, this.z, 3, [1.6, .2, .25], .5 + .6 * this.act.k, .4); if (rnd.chance(dt * 26)) { const a = rnd.range(0, TAU); G.fx.p({ x: this.x + Math.cos(a) * .6, y: rnd.range(.2, .8), z: this.z + Math.sin(a) * .6, vx: -Math.cos(a) * .5, vy: 1.1, vz: -Math.sin(a) * .5, life: .7, c: [1.6, .18, .22], s: .06, s1: .01, tile: 0 }); } }, evs: [[.70, () => { ok = true; this.heal(this.max * .22); G.audio.play('potion', { x: this.x, z: this.z }); G.text(this.x, 2.3, this.z, _t('фляга'), { c: '#ff9a9a', s: 17 }); }]], off: () => { if (!ok && !this.dead) G.text(this.x, 2.3, this.z, _t('фляга выбита'), { c: '#ffd98a', s: 18 }); }, end: () => { this.cd.a = .3; } });
  }
  /** Рывок в сторону от удара и сразу ответ. */
  dodgeCheck() {
    const G = this.G, H = G.hero, a = H.act; if (!a?.threat || this.cd.dodge > 0 || this.dist > (a.reach || 2.4) + .5 || (a.seen || (a.seen = new Set())).has(this)) return false; a.seen.add(this); if (!rnd.chance([.18, .34, .50][G.diff.guard])) return false; this.cd.dodge = rnd.range(3, 5.5);
    const s = rnd.sign(), ax = (this.x - H.x) / (this.dist || 1), az = (this.z - H.z) / (this.dist || 1); this.hop(ax * .7 - az * s, az * .7 + ax * s, 2.6, .30, { h: 0 }); this.play(CL.dash, .34, { blend: .05 }); const u = this.act.up, e = this.act.end; this.act.up = dt => { u(dt); this.smoke(dt); }; this.act.end = () => { e(); if (!this.dead && G.diff.guard && this.dist < 3.4 && rnd.chance(.6)) { this.cd.a = 0; this.combo(1); } }; G.audio.play('dash', { x: this.x, z: this.z, v: .6 }); return true;
  }
}
