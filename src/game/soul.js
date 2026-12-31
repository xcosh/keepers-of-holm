// Душа и костёр. Пока на площади горит огонь, павший во время натиска ещё может вернуться:
// душу относит к вратам, и она должна добежать до костра сквозь мёртвых. Каждое возвращение забирает часть огня.
import { Body, sculptGeo } from '../gfx/body.js';
import { heroSculpt } from '../gfx/models.js';
import { HERO as CL } from '../gfx/clips.js';
import { GATE } from '../world/town.js';
import { TAU, clamp, damp, lerp, rnd, hyp, smooth } from '../core/util.js';
import { _t, point } from '../lang.js';

const FX = 23, FZ = 23, EMBER = [1.9, .80, .20], GOLD = [1.85, 1.12, .34], PALE = [.40, .76, 1.55];
/** Сила костра в начале натиска: столько раз он вернёт героя. */
export const FIRE = 3;
/** Сколько секунд держится душа: чем слабее огонь, тем меньше. touch — сколько крадёт прикосновение, pull — тяга врат. */
export const SOUL = { hold: [12, 9.5, 7], touch: 2.5, pull: .95, hp: .6, ember: 18 };
const LEVEL = [.12, .38, .70, 1];

export const Soul = {
  // ---------- костёр ----------
  /** Как ярко горит костёр: 0 — погас, 1 — как обычно. */
  fireK() { const d = this.hero?.d, R = this.raid; return R ? (R.lost || d?.dark ? 0 : LEVEL[R.fire]) : d?.dark ? 0 : d?.sealed ? 1.3 /* праздник: дров не жалеют */ : d?.siege !== undefined ? LEVEL[d.siege] : d?.warm ? 1.2 : 1; },
  /** Сколько огня останется, если закрыть страницу посреди натиска: он начнётся с первой волны, но потраченный огонь не вернётся. Душа, которая ещё бежит к костру, свою долю уже взяла. Пока натиска нет, прежняя запись ждёт его. */
  fireLeft() { const R = this.raid, H = this.hero, d = H.d; return !R ? d.siege : R.done || R.lost || d.dark ? undefined : Math.max(0, R.fire - (H.soul || H.dead ? 1 : 0)); },
  updFire(P, dt) {
    const F = P.level.fire, fx = this.fx, H = this.hero, k = this.fireK(); this.darkT = H?.soul ? .82 : P.level.feast.rest > 8 ? .64 /* пока летят ракеты, глаза смотрят в небо, и вокруг темнее */ : .92 * (1 - Math.min(1, k)); /* без огня на площади темнеет */ P.boost = Math.max(0, (P.boost || 0) - dt * .9); F.l.on = k + P.boost; if (P.dimK !== this.darkT) { P.dimK = this.darkT; for (const l of P.level.lights) if (!l.own) l.on = 1 - .55 * this.darkT; } /* и фонари еле теплятся */ { const h = P.level.hearth, w = k > 0 ? 1 - .55 * this.darkT : 0; h.k = damp(h.k ?? w, w, 1.2, dt); h.l.on = Math.max(.02, h.k); } /* очаг Марты без костра гаснет: остаются угли */ if (P.fireQ) P.fireQ.off = !H?.d.dark || !!this.raid || P.boost > 0 || !!this.lighting || !!this.sealing;
    if (k > 0 && rnd.chance(dt * (3 + 8 * k + 45 * P.boost))) fx.p({ x: FX + rnd.range(-.5, .5), y: .7, z: FZ + rnd.range(-.5, .5), vx: .25, vy: rnd.range(1.2, 2.6) * (1 + P.boost), vz: .1, life: rnd.range(1, 2.2), c: [2.2, .85, .2], s: .035, s1: .008, tile: 0, sway: .9 });
    if (!k && rnd.chance(dt * 3.2)) fx.p({ x: FX + rnd.range(-.4, .4), y: .45, z: FZ + rnd.range(-.4, .4), vx: .22, vy: .60, vz: .10, life: 3, c: [.20, .20, .25], tile: rnd.int(1, 2), s: .20, s1: .95, add: 0, lit: 0, a: .26, drag: .3, rot: rnd.range(0, 6), spin: rnd.range(-.3, .3) });
  },
  /** Погасший костёр берётся только от сухих дров, а они есть у Йорна. */
  askFire() { const d = this.hero.d; if (!d.dark || this.lighting || this.sealing) return; if (d.logs) return this.kindle(); this.audio.play('deny'); this.ui?.note(_t('Угли ещё тёплые'), _t('Сырые дрова не загорятся, нужны сухие')); },

  /** Огонь успели зажечь, когда натиск уже начался: душа сможет вернуться. */
  fireLit() { const R = this.raid; if (R && !R.done && !R.lost) R.fire = FIRE; },

  // ---------- душа ----------
  /** Герой пал, но огонь ещё горит: тело остаётся лежать, душа поднимается. */
  soulOut() { this.slowmo(.35, 1.1); this.audio.play('dead'); this.shake(.4); this.input.clear(); this.ui?.closeAll?.(true); this.after(.55, () => this.soulRise()); },
  soulRise() {
    const H = this.hero, R = this.raid; if (!R || R.done || !H.dead || H.soul) return; const L = H.look(), b = new Body(sculptGeo(H.bodyKey, () => heroSculpt(L)), { bulk: 'hero', ghost: true }), c = Math.SQRT1_2 * 4.7, q = this.grid.near(GATE.x + c, GATE.z + c, .4, 4) || { x: 14, z: 14 }, T = SOUL.hold[FIRE - R.fire] * (this.diff.soul || 1);
    R.corpse = { body: H.body, cape: H.cape, fall: H.down, e: { x: H.x, y: H.y, z: H.z, yaw: H.yaw }, s: { x: H.x, y: H.gy || 0, z: H.z, yaw: H.yaw, vx: 0, vz: 0, busy: false } }; H.down = null; H.body = b; H.cape = null; this.gfx.scene.add(b.group);
    H.soul = { t: T, T, fly: 1.2, fly0: 1.2, x0: H.x, z0: H.z, x1: q.x, z1: q.z, hit: 0, w: 0, beat: .4, beam: this.fx.beam({ x: FX, z: FZ, y: .3, h: 8.5, w: 1.0, c: [1.25, .62, .18], ta: .55 }), ring: this.fx.warn({ kind: 3, x: H.x, z: H.z, r: 2, w: .10, dur: 99, c: GOLD, a: 0 }) }; H.dead = false; H.hp = 1; H.gy = 0; H.wet = false; /* павший в пруду оставляет в воде только тело */ H.ghost = 0; H.dash = H.dashMax; H.act = null; H.goal = H.path = null; H.follow = false; H.stunT = 0; H.kx = H.kz = H.vx = H.vz = 0; H.b = H.b.oath > 0 ? { oath: H.b.oath } : {}; /* дар усыпальницы остаётся и с душой */ H.buf = null; this.input.clear();
    this.audio.mood = 'title'; this.audio.play('moan'); this.audio.play('holy', { v: .4 }); this.fx.burst(40, H.x, .6, H.z, { r: .4, v0: .3, v1: 1.8, up: 1.4, life: 1.2, c: GOLD, s: .07, s1: .01, tile: [0, 6], drag: 1.2 }); this.flash(H.x, H.z, GOLD, 7, 2, .6); this.ui?.banner(_t('К огню!'), _t('Врата тянут вашу душу к себе'), 2.4); this.ui?.touch('buffs'); this.after(1.0, () => this.hero.soul && this.cheer('soul', true));
  },
  soulStep(dt) {
    const H = this.hero, S = H.soul, fx = this.fx, gx = GATE.x + .6 - H.x, gz = GATE.z + .6 - H.z, gd = hyp(gx, gz) || 1; S.hit = Math.max(0, S.hit - dt);
    if (S.fly > 0) { // душу выбивает из тела и несёт к вратам
      S.fly -= dt; const u = clamp(1 - S.fly / S.fly0), e = smooth(0, 1, u); H.x = lerp(S.x0, S.x1, e); H.z = lerp(S.z0, S.z1, e); H.y = Math.sin(u * Math.PI) * 1.5; H.vx = (S.x1 - S.x0) * .25; H.vz = (S.z1 - S.z0) * .25; H.yaw = Math.atan2(S.x0 - S.x1, S.z0 - S.z1); for (let i = 0; i < 2; i++) fx.p({ x: H.x + rnd.range(-.2, .2), y: H.y + rnd.range(.3, 1.5), z: H.z + rnd.range(-.2, .2), life: .6, c: GOLD.map(v => v * .7), s: .16, s1: .03, tile: 0, a: .6 }); if (S.fly <= 0) { H.y = 0; H.vx = H.vz = 0; H.ghost = .6; for (const f of this.near(H.x, H.z, 3)) { const d = hyp(f.x - H.x, f.z - H.z) || 1; f.stagger?.(.55, (f.x - H.x) / d, (f.z - H.z) / d); f.kx += (f.x - H.x) / d * 7; f.kz += (f.z - H.z) / d * 7; } fx.wave({ x: H.x, y: .2, z: H.z, r: 4, dur: .5, k: .7 }); fx.p({ x: H.x, y: .06, z: H.z, life: .5, c: GOLD, a: .7, s: .4, s1: 3.2, tile: 5, mode: 2 }); this.audio.play('wave', { v: .5 }); }
    } else {
      S.t -= dt; H.mx0 = H.mz0 = 0; H.want = false; this.soulControl(); if (H.act) H.updAct(dt); if (!H.act) { const v = H.s.ms * 1.12 * (S.hit > .5 ? .5 : 1); H.vx = damp(H.vx, H.mx0 * v, 9, dt); H.vz = damp(H.vz, H.mz0 * v, 9, dt); if (H.mx0 || H.mz0) H.face(Math.atan2(H.mx0, H.mz0), .12, dt); }
      const p = SOUL.pull * (this.diff.pull || 1) * (1.5 - .5 * S.t / S.T); H.kx = damp(H.kx, 0, 6, dt); H.kz = damp(H.kz, 0, 6, dt); this.grid.move(H, (H.vx + H.kx + gx / gd * p) * dt, (H.vz + H.kz + gz / gd * p) * dt, .30); H.mx = H.vx; H.mz = H.vz; if (H.yvT !== H.t) H.yv = 0;
      if (H.ghost <= 0) for (const f of this.near(H.x, H.z, .26)) if (f.state === 'fight') { this.soulTouch(f); break; }
      if (hyp(H.x - FX, H.z - FZ) < 2.1) return this.soulHome(); if (S.t <= 0 || gd < 1.9) return this.soulLost();
    }
    const k = clamp(S.t / S.T), c = GOLD.map((v, i) => lerp(PALE[i], v, k)), u = H.body.u, q = 1 - .5 * S.hit / .95; H.body.tint(1, .96, .90, .72); u.uGlow.value.set(...c.map(v => v * 1.25)); u.uFade.value = (1.35 + .25 * k + .06 * Math.sin(H.t * 5)) * q; this.gfx.lf.add(H.x, 1.2 + H.y, H.z, 7, c.map(v => v * .8), 1.25); fx.p({ x: H.x, y: H.y + .95, z: H.z, life: .10, c, s: 1.05, s1: 1.05, tile: 0, a: .20 * q });
    const g = S.ring; g.x = H.x; g.z = H.z; g.r = lerp(.62, 1.9, k); g.c = c.map(v => v * .5); g.a = S.fly > 0 ? 0 : .9; // кольцо сжимается вместе со временем
    for (S.w += dt; S.w > .028; S.w -= .028) { // искры бегут к костру, дымка тянется к вратам
      const a = rnd.range(0, TAU), r = rnd.range(.1, .4), dx = FX - H.x, dz = FZ - H.z, l = hyp(dx, dz) || 1, v = rnd.range(3.5, 6.5), o = { x: H.x + Math.cos(a) * r, y: H.y + rnd.range(.3, 1.5), z: H.z + Math.sin(a) * r }; fx.p({ ...o, vx: dx / l * v, vy: rnd.range(-.1, .4), vz: dz / l * v, life: Math.min(1.1, l / v), c: [2.0, .95, .28], s: .05, s1: .012, tile: 0, sway: .5 });
      if (rnd.chance(.45)) fx.p({ ...o, vx: gx / gd * rnd.range(1, 2.6), vy: .1, vz: gz / gd * rnd.range(1, 2.6), life: .9, c: PALE.map(v => v * .5), s: .10, s1: .32, tile: rnd.int(1, 2), a: .20 });
    }
    if ((S.beat -= dt) < 0) { S.beat = lerp(.42, .95, k); this.audio.play('heart', { v: lerp(.9, .5, k) }); } H.pose(dt);
  },
  /** Душа только бежит и рвётся вперёд рывком: ни меча, ни навыков у неё нет. */
  soulControl() {
    const H = this.hero, I = this.input, C = this.cursor; if (H.buf) { if (H.buf.a === 'dash') { if (H.doDash()) H.buf = null; } else { H.nope(_t('душа бесплотна')); H.buf = null; } if (H.buf && this.t - (H.buf.t0 ??= this.t) > .4) H.buf = null; } if (this.ui?.modal) return;
    const W = I.dir(this.yaw); if (W) { H.mode = 'wasd'; H.goal = null; H.mx0 = W.x; H.mz0 = W.z; I.lDown = I.lUp = false; return; } if (I.lDown) { I.lDown = false; H.mode = 'mouse'; H.goal = { x: C.x, z: C.z }; } if (I.l && H.mode === 'mouse') H.goal = { x: C.x, z: C.z }; I.lUp = false;
    const g = H.goal; if (!g) return; if (hyp(g.x - H.x, g.z - H.z) < .25) H.goal = null; else H.walk(g.x, g.z);
  },
  /** Мёртвый коснулся души: крадёт время и отбрасывает. */
  soulTouch(f) {
    const H = this.hero, S = H.soul; if (!S || S.hit > 0 || S.fly > 0) return; S.hit = .95; S.t -= SOUL.touch; const a = f ? Math.atan2(H.x - f.x, H.z - f.z) : H.yaw + Math.PI; H.kx += Math.sin(a) * 4.5; H.kz += Math.cos(a) * 4.5; this.audio.play('moan', { v: .9 }); this.shake(.2); this.text(H.x, 2.2, H.z, _t`−${point(SOUL.touch)} с`, { c: '#a9d6ff', s: 21 }); this.fx.burst(22, H.x, 1.1, H.z, { r: .25, v0: .6, v1: 3, up: .3, life: .7, c: PALE, s: .07, s1: .01, tile: [0, 6], drag: 1.5 });
  },
  /** Душа у костра: герой встаёт из пламени, мёртвых вокруг отбрасывает и жжёт. */
  soulHome() {
    const H = this.hero, R = this.raid, S = H.soul, P = this.town, fx = this.fx, a = Math.atan2(H.x - FX, H.z - FZ), p = this.grid.near(FX + Math.sin(a) * 1.8, FZ + Math.cos(a) * 1.8, .36, 3) || { x: H.x, z: H.z }; S.beam.alive = false; S.ring.dead = true; H.soul = null; R.fire--; R.falls = (R.falls || 0) + 1; this.dropCorpse(true); P.boost = 1.2;
    H.revive({ hp: SOUL.hp, rage: 60 }); H.place(p.x, p.z, a); H.ghost = 1.8; H.buff('ember', SOUL.ember); H.start({ id: 'rise', clip: CL.cry, dur: .85, lock: true, armor: true, hold: true, out: .34 }); const b = H.body, cu = H.cape.mat.userData.u; b.dissolve(1, EMBER); this.ghosts.push({ t: 0, dur: .8, up: (dt, q) => { const k = 1 - smooth(0, 1, q.t / q.dur); if (H.body !== b) return; b.dissolve(k); cu.uDis.value = k; }, end: () => { if (H.body === b) { b.dissolve(0); cu.uDis.value = 0; } } });
    this.audio.mood = 'boss'; this.audio.play('boom'); this.audio.play('holy'); this.audio.play('cry'); this.shake(.7); this.fxBlast('fire', FX, FZ, 5); this.flash(FX, FZ, [1.9, .92, .30], 15, 3.4, 1.1, 1.6); fx.wave({ x: FX, y: 1, z: FZ, r: 10, dur: .9, k: 1, flat: 0 }); fx.p({ x: FX, y: .07, z: FZ, life: .65, c: EMBER, a: .75, s: .6, s1: 6.4, tile: 5, mode: 2 }); fx.burst(110, FX, .9, FZ, { r: .5, v0: 1.5, v1: 7.5, up: .9, life: 1.5, c: [2.2, .95, .22], c1: [1.2, .20, .03], s: .09, s1: .01, tile: [0, 4], drag: 1.3 }); const q = fx.beam({ x: FX, z: FZ, h: 9, w: 1.7, c: [1.5, .70, .20], ta: 1.1 }); this.after(.45, () => { q.alive = false; });
    for (const f of this.near(FX, FZ, 6.4)) { const d = hyp(f.x - FX, f.z - FZ) || 1; this.hitFoe(f, { dmg: H.roll(3.2), src: 'zone', type: 'fire', kb: 9, heavy: true, stag: 3, dir: [(f.x - FX) / d, (f.z - FZ) / d] }); if (!f.dead) { H.burn(f, H.roll(1.8), 4); f.stun?.(1.1); } }
    const n = R.fire; this.ui?.banner(_t('Из огня'), n ? _t('Клинок пылает, но костёр горит слабее') : _t('Клинок пылает, а костёр едва тлеет'), 2.6); if (!n) this.after(1.2, () => this.ui?.note(_t('Костёр догорает'), _t('Больше он никого не вернёт'), 'bad')); this.after(1.5, () => this.cheer('back', true)); this.ui?.touch('all');
  },
  /** Натиск проигран. Пишем сразу: перезагрузка страницы у окна гибели уже ничего не отменит. */
  raidLost(src) { const R = this.raid, d = this.hero.d; if (!R || R.lost) return; R.lost = true; this.hero.tl.fell++; R.was = d.dark || 0; d.tide = 60; d.dark = Math.min(this.diff.chill.length, R.was + 1); /* каждый проигранный подряд натиск остужает Хольм сильнее */ d.lost = 1; d.warm = 0; R.prey = this.rob(src); R.toll = this.plunder(); if (R.toll) { d.robbed = 1; this.carryOff(); } this.saveNow(); },
  /** Костёр погас, и один кристалл срывается с камня: его утаскивают за врата. */
  carryOff() {
    const P = this.town, i = this.hero.d.crystals, s = P.level.seals[i], fx = this.fx; if (!s || P.shown <= i) return; P.shown = i; s.l.on = 0; this.audio.play('moan', { v: .7 }); this.audio.play('crystal', { v: .5 }); fx.burst(26, s.x, 1.0, s.z, { r: .3, v0: .5, v1: 2.4, up: .5, life: 1.0, c: PALE, s: .07, s1: .01, tile: [0, 6], drag: 1.3 });
    this.ghosts.push({ t: 0, dur: 1.7, up: (dt, q) => { const u = q.t / q.dur, k = u < .3 ? 0 : ((u - .3) / .7) ** 2, y = .82 + .9 * smooth(0, .3, u) + Math.sin(k * Math.PI) * .5, x = lerp(s.x, GATE.x + .3, k), z = lerp(s.z, GATE.z + .3, k); s.m.visible = true; s.m.position.set(x + (u < .3 ? rnd.range(-.03, .03) : 0), y, z); s.m.rotation.y += dt * 7; this.gfx.lf.add(x, y, z, 4, PALE, .9); fx.p({ x: x + rnd.range(-.1, .1), y: y + rnd.range(-.1, .1), z: z + rnd.range(-.1, .1), life: .7, c: PALE, s: .13, s1: .02, tile: [0, 6][rnd.int(0, 1)] }); }, end: () => { s.m.visible = false; s.m.position.set(s.x, .82, s.z); fx.burst(18, GATE.x + .4, 1.7, GATE.z + .4, { r: .3, v0: .5, v1: 2.6, life: .8, c: PALE, s: .07, s1: .01, tile: 6, drag: 1.5 }); } });
  },
  /** Не успела: врата забирают душу, огонь на площади гаснет. */
  soulLost() {
    const H = this.hero, R = this.raid, S = H.soul, b = H.body, x0 = H.x, z0 = H.z; S.beam.alive = false; S.ring.dead = true; H.soul = null; H.dead = true; H.hp = 0; H.vx = H.vz = 0; H.act = null; H.goal = null; this.raidLost(); H.tl.deaths++; H.d.deaths++; this.slowmo(.45, 1.2); this.audio.play('dead'); this.audio.play('moan'); this.input.clear();
    this.ghosts.push({ t: 0, dur: .9, up: (dt, q) => { const k = (q.t / q.dur) ** 2; H.x = lerp(x0, GATE.x + .4, k); H.z = lerp(z0, GATE.z + .4, k); if (H.body === b) b.u.uFade.value = .55 * (1 - k); this.fx.p({ x: H.x + rnd.range(-.2, .2), y: rnd.range(.3, 1.4), z: H.z + rnd.range(-.2, .2), life: .6, c: PALE.map(v => v * .7), s: .16, s1: .03, tile: 0, a: .6 }); } });
    this.fx.burst(24, FX, .5, FZ, { r: .5, v0: .3, v1: 1.2, up: 1.4, life: 2.2, c: [.22, .21, .26], tile: [1, 2], s: .3, s1: 1.2, add: 0, lit: 0, a: .4, drag: .8 }); if (R.prey) this.preyOff(R.prey); this.ui?.death(null, true, null, R.prey); this.saveSoon();
  },
  /** Оболочка, лежащая на площади. burn — рассыпается искрами: герой уже встал в другом месте. */
  dropCorpse(burn) { const R = this.raid, c = R?.corpse; if (!c) return; R.corpse = null; if (burn) { const w = c.body.rig.w || c.s; this.fx.burst(40, w.x ?? c.s.x, .4, w.z ?? c.s.z, { r: .5, v0: .4, v1: 2.2, up: 1.6, life: 1.2, c: EMBER, c1: [.9, .12, .02], s: .08, s1: .01, tile: [0, 4], drag: 1.2 }); for (const j of this.junk) if (j.hero) j.t = 99; } c.fall?.sw?.geo.dispose(); c.body.dispose(); c.body.rig.rag = null; if (c.cape) this.gfx.scene.remove(c.cape.mesh); },
  updCorpse(dt) { const c = this.raid?.corpse; if (!c) return; if (c.fall) { const e = c.e, s = c.s; c.fall.step(dt, e); s.x = e.x; s.z = e.z; s.y = e.y + c.fall.h; s.yaw = e.yaw; } c.body.update(dt, c.s); c.cape?.update(dt, c.body, { x: 0, z: 0 }); },
};
