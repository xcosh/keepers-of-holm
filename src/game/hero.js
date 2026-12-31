// Герой: управление, движение, серия ударов, рывок, ярость, раны и рост.
import { tallyOf } from './tally.js';
import * as THREE from 'three';
import { HERO as CL } from '../gfx/clips.js';
import { Body, Cape, sculptGeo, sculptLater, dropGeo } from '../gfx/body.js';
import { heroSculpt, DYES, HAIRS } from '../gfx/models.js';
import { swordSpec, swordGeo, GLOWS } from '../gfx/gear.js';
import { dyeOf } from '../gfx/itemgeo.js';
import { OATH, LEGEND, STARS, SKILLS, SKC, HITK, SWIFT, xpNeed, starAt, SKILL_AT, PEAK_AT, CELLS, MAX_LEVEL, rankK, outgrown, SIPS, VENOM, DAZE } from './data.js';
import { rename, computeStats, startGear, newId, slotFor, canWear } from './items.js';
import { WILL } from './aid.js';
import { load } from './save.js';
import { CAST } from './skills.js';
import { Fall } from './fall.js';
import { TINT } from './combat.js';
import { WY } from '../world/water.js';
import { Walker } from '../world/walk.js';
import { RNG, TAU, clamp, lerp, damp, smooth, lin, rnd, hyp, angDiff } from '../core/util.js';
import { _t } from '../lang.js';

// Удары реже прежних и шире; сила каждого подобрана так, чтобы урон в секунду остался тем же (SERIES в data.js).
const SLASH = [
  { clip: CL.slash1, dur: .74, hit: .38, cancel: .70, leave: .58, arc: 1.25, mul: 1.70, step: 1.05, kb: 2.6, side: 1 },
  { clip: CL.slash2, dur: .74, hit: .37, cancel: .70, leave: .57, arc: 1.25, mul: 1.70, step: .95, kb: 2.6, side: -1 },
  { clip: CL.slash3, dur: 1.02, hit: .45, cancel: .74, leave: .64, arc: 1.0, mul: 2.90, step: 1.35, kb: 6, side: 0, heavy: true },
];
const STEEL = [.98, .96, .92], FLAME = [1.9, .78, .20];
export const BAG = 40, DASH_CD = 3.4;
const WORN = []; /* последние облики героя держим готовыми, старые отпускаем */ const worn = k => { const i = WORN.indexOf(k); if (i >= 0) WORN.splice(i, 1); WORN.push(k); while (WORN.length > 6) dropGeo(WORN.shift()); };
/** Цвет волос достаётся случайно, но не такой, как у других героев или как в прошлый раз. */
const hairFor = D => { const busy = new Set([...D.heroes.map(h => h.hair ?? HAIRS.length - 1), D.hair]), L = HAIRS.map((_, i) => i), free = L.filter(i => !busy.has(i)); return (D.hair = rnd.pick(free.length ? free : L.filter(i => i !== D.hair))); };
export const newHero = (name, diff) => ({ id: newId(), name, diff, hair: hairFor(load()), shaved: rnd.int(0, 1), level: 1, xp: 0, gold: 60, points: 0, sp: 1, attr: { str: 0, dex: 0, vit: 0, spi: 0 }, stars: { core: 1 }, vars: {}, bar: Array(CELLS).fill(null), gear: startGear(new RNG()), bag: [], stash: [], flask: 9, flaskUp: 0, seals: 0, crystals: 0, tide: 20, cycle: 0, deep: 0, kills: 0, deaths: 0, time: 0, seen: {}, dry: 0, bosses: {}, fit: 1, free: 0 });

export class Hero {
  constructor(G, d) {
    this.nav = new Walker(.32); // ходьба: прямая, обход вещей, путь
    this.G = G; this.d = d; rename(d); this.tl = tallyOf(d); for (const k of ['name', 'level', 'xp', 'gold', 'points', 'sp', 'attr', 'stars', 'vars', 'bar', 'gear', 'bag', 'stash', 'dry']) this[k] = d[k]; if (this.bar.length < CELLS) { while (this.bar.length < CELLS) this.bar.push(null); for (const k in this.stars) if (this.stars[k] && STARS[k]?.k === 'a' && !this.bar.includes(k) && this.bar.includes(null)) this.bar[this.bar.indexOf(null)] = k; } /* в прежних сборках ячеек было пять: кому не хватило места, лягут в новые */ this.x = this.z = this.y = this.vx = this.vz = this.kx = this.kz = this.mx = this.mz = 0; this.yaw = .8; this.r = .36; this.t = 0;
    this.dead = false; this.act = null; this.ghost = 0; this.parryT = 0; this.shield = this.shieldT = this.aegT = 0; this.stunT = 0; this.cd = {}; this.b = {}; this.combo = 0; this.comboT = 0; this.rage = 0; this.rageT = 0; this.healQ = 0; this.hits = 0; this.bloodN = 0; this.still = 0; this.wrathOn = false; this.litN = 0; this.counterT = 0; this.phx = 0; this.hurtT = -9; this.echoT = 0; this.stormT = 0; this.chainT = 0; this.flaskK = 0; this.buf = null; this.goal = null; this.nav.reset(); this.follow = false; this.mode = 'mouse'; this.waterT = 0; this.seq = 0; this.near = null; this.soul = null;
    for (const it of [...Object.values(this.gear), ...this.bag, ...this.stash]) if (it && LEGEND[it.power]?.base !== undefined) it.base = LEGEND[it.power].base; // у именных мечей теперь свой род клинка
    delete d.due; d.free ??= d.diff === 'norm' ? 1 : 0; if (!d.fit) { d.fit = 1; for (const it of [...Object.values(this.gear), ...this.bag, ...this.stash, ...(d.stolen || []), ...(d.owed || [])]) if (it && it.L > this.level) it.L = this.level; } // прежние находки выше уровня героя остаются при нём: теперь они его уровня
    if (d.run?.oath) { d.oath = OATH.t; delete d.run.oath; } /* в прежних сборках дар держался весь поход */ if (d.oath > 0) { this.b.oath = d.oath; this.bm = { oath: OATH.t }; } this.recalc(true); this.hp = this.s.maxHp; this.flask = this.flaskMax; this.dash = this.dashMax; this.dashT = 0;
  }
  get flaskMax() { return Math.min(SIPS, this.G.diff.flask + (this.d.flaskUp || 0)); }
  /** Какую долю здоровья возвращает глоток. */
  get flaskHeal() { return .45 * (1 + .12 * this.rank('breath')) * (this.s.P.hunger ? .5 : 1); }
  get dashMax() { return this.s.P.windwalk ? 3 : 2; }
  rank(k) { return this.stars[k] || 0; }
  /** Облик навыка: с третьей ступени. Пока игрок не выбрал сам, действует первый. */
  vr(k) { return this.rank(k) >= 3 ? this.vars[k] ?? 0 : -1; }
  recalc(full) { const k = full || !this.s ? 1 : this.hp / this.s.maxHp; this.s = computeStats(this); if (!full) this.hp = this.dead ? 0 : clamp(this.s.maxHp * k, 1, this.s.maxHp); if (this.dash > this.dashMax) this.dash = this.dashMax; }
  save() { const d = this.d; for (const k of ['level', 'xp', 'gold', 'points', 'sp', 'attr', 'stars', 'vars', 'bar', 'gear', 'bag', 'stash', 'dry']) d[k] = this[k]; d.oath = Math.ceil(Math.max(0, this.b.oath || 0)); d.run = this.G.savedRun(); return d; }

  // ---------- облик ----------
  look() { const g = this.gear, t = s => (g[s] && !(s === 'helm' && this.d.bare /* шлем надет, но скрыт */) ? g[s].tier : -1), c = g.chest; /* −1: ничего не надето */ return { chest: t('chest'), helm: t('helm'), gloves: t('gloves'), boots: t('boots'), hair: this.d.hair, shaved: this.d.shaved || undefined, dye: dyeOf(c), glow: t('chest') === 3 || t('helm') === 3 ? (g.weapon?.el ? GLOWS[g.weapon.el] : [1, .66, .22]) : null }; }
  build() {
    const L = this.look(), key = 'hero' + JSON.stringify(L); this.bodyKey = key; this.body = new Body(sculptGeo(key, () => heroSculpt(L)), { bulk: 'hero' }); this.body.u.uRimK.value.set(1, 1, 1, .34); this.body.rig.onStep = (s, x, z, run) => this.onStep(x, z, run, s); this.cape = new Cape(lin(0x6e1518)); this.dye(L); worn(key); this.G.gfx.scene.add(this.body.group, this.cape.mesh); this.arm();
  }
  /** Плащ принадлежит доспеху: его цвета, а без доспеха нет и плаща. */
  dye(L) { const c = this.cape, d = DYES[L.dye]; if (!c) return; c.color(lin(d[0]), lin(d[1])); c.mesh.visible = L.chest >= 0; }
  arm() { if (this.soul) return; const w = this.gear.weapon, k = w ? `${w.seed}/${w.grade}/${w.el}` : ''; if (k === this.wk) return; this.wk = k; if (this.sw) { this.body.detach(this.sw); this.sw.geo?.dispose(); this.sw = null; } if (!w) return; this.sw = this.body.hold(swordGeo(swordSpec(w.seed, w.grade, w.el, w.base)), 'R'); this.edge = w.el ? GLOWS[w.el] : w.grade >= 3 ? GLOWS.holy : null; if (this.rib) { this.rib.alive = false; this.rib = null; } if (this.G.ui?.modal && !this.dead && (this.calm || !this.act)) this.body.rig.play(CL.show, 1.6, { blend: .22 }); }
  /** Переодеться: новая фигура лепится по частям между кадрами, вне очереди. sewing — игрок ждёт, игра отдаёт лепке больше времени. */
  dress() {
    this.recalc(); if (!this.body) return; this.arm(); const L = this.look(), key = 'hero' + JSON.stringify(L); if (key === this.bodyKey) return; const was = this.bodyKey; this.bodyKey = key; this.sewing = true; if (!WORN.includes(was)) dropGeo(was); // этот облик так и не надели
    sculptLater(key, () => heroSculpt(L), e => { if (this.bodyKey !== key) return; this.sewing = false; if (!this.body || this.soul) return; this.body.setGeo(e); this.dye(L); worn(key); }, true, true);
  }
  place(x, z, yaw) { this.x = x; this.z = z; this.y = 0; this.vx = this.vz = this.kx = this.kz = 0; if (yaw !== undefined) this.yaw = yaw; this.goal = null; this.nav.reset(); this.follow = false; this.rib = null; if (this.act) this.endAct(true); if (this.cape) this.cape.c.init = false; if (this.body) for (const s of ['L', 'R']) this.body.rig.feet[s].init = false; this.pose(1 / 60); }
  /** Открыто окно, бой стоит: герой опускает меч, дышит и показывает то, что на нём надето. */
  rest(dt) {
    const r = this.body?.rig; if (!r || this.dead || this.soul || this.y > .05) return; if (!this.calm) { this.calm = { c: r.clip, t: r.clipT, d: r.clipD, l: r.loop }; r.stop(.22); }
    const s = this._s || (this._s = {}); s.x = this.x; s.y = this.gy || 0; s.z = this.z; s.yaw = this.yaw + (this.act?.spin ? TAU * smooth(this.act.spin[0], this.act.spin[1], this.act.k) : 0); s.vx = s.vz = 0; s.busy = false; this.body.update(dt, s); this.cape?.update(dt, this.body, { x: 0, z: 0 });
  }
  /** Бой пошёл дальше: прерванное движение продолжается с того же места. */
  wake() { const c = this.calm, r = this.body.rig; this.calm = null; if (c.c && this.act) r.play(c.c, c.d, { from: c.t / c.d, loop: c.l, blend: .15 }); else if (r.clip) r.stop(.2); }
  pose(dt) { if (this.calm) this.wake(); const s = this._s || (this._s = {}); s.x = this.x; s.y = this.y + (this.gy || 0); s.z = this.z; s.yaw = this.yaw + (this.act?.spin ? TAU * smooth(this.act.spin[0], this.act.spin[1], this.act.k) : 0); s.vx = this.vx; s.vz = this.vz; s.busy = !!this.act && !this.act.walk; this.body.update(dt, s); if (this.cape) { this.cape.c.floor = this.G.grid?.wet(this.x, this.z) ? WY + .012 : .03; this.cape.update(dt, this.body, { x: this.vx, z: this.vz }); } }
  onStep(x, z, run, s) {
    const G = this.G; if (G.grid.wet(x, z)) { this.wetF = 12; G.level?.life?.splash(x, z, .30 + run * .4); G.audio.play('wade', { v: .5 + run * .3 }); return; } G.audio.play('step', { v: (.30 + run * .30) * (G.mode === 'dungeon' ? 1 : .68), snow: G.snow, rev: G.snow ? .04 : .22 }); const a = this.yaw + (s === 'L' ? .10 : -.10); G.print(x, z, a, 1, this.wetF > 0 ? 1 - this.wetF-- / 13 : null);
    if (run > .5) { G.fx.burst(G.snow ? 4 : 3, x, .05, z, { dir: [-Math.sin(this.yaw), .9, -Math.cos(this.yaw)], cone: .7, v0: .3, v1: 1.1, life: .65, c: G.snow ? [.80, .86, .98] : [.42, .38, .33], tile: 1, s: .07, s1: .30, add: 0, lit: 1, a: .34, drag: 3 }); if (G.snow) G.fx.burst(3, x, .05, z, { dir: [-Math.sin(this.yaw), 1.4, -Math.cos(this.yaw)], cone: .6, v0: .8, v1: 1.9, life: .5, c: [.85, .90, 1], tile: 9, s: .022, g: -8, add: 0, lit: 1 }); }
  }
  /** Поворот пружиной: без рывка в начале и в конце. T — примерное время. */
  face(to, T, dt) { const w = 2 / T, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), d = angDiff(to, this.yaw), v = this.yv || 0, q = (v + w * d) * dt; this.yv = (v - w * q) * e; this.yaw = to + (d + q) * e; this.yvT = this.t; }

  // ---------- шаг ----------
  update(dt) {
    const G = this.G, s = this.s; this.t += dt; if (!G.ui?.shade) { this.d.time += dt; this.tl.t += dt; for (const k in this.b) if (this.b[k] > 0) { this.b[k] -= dt; if (this.b[k] <= 0) this.offBuff(k); } this.aegT = Math.max(0, this.aegT - dt); if (this.shieldT > 0 && (this.shieldT -= dt) <= 0) this.endShield(); } /* под окном меню стоят и часы, и временные силы, даже в Хольме */ this.cool(dt * (this.b.cry > 0 && this.cryV === 2 ? 1.4 : 1) * (this.wet ? G.pool?.cdr || 1 : 1)); if (this.soup && !(this.b.soup > 0)) { this.soup = null; this.recalc(); }
    this.ghost = Math.max(0, this.ghost - dt); this.parryT = Math.max(0, this.parryT - dt); this.phx = Math.max(0, this.phx - dt); this.counterT = Math.max(0, this.counterT - dt); this.stormT -= dt; this.chainT -= dt; if (this.bloodN && (this.bloodT -= dt) <= 0) this.bloodN = 0; if (this.comboT > 0 && !this.act && (this.comboT -= dt) <= 0) this.combo = 0;
    if (this.dash < this.dashMax && (this.dashT += dt) >= DASH_CD) { this.dashT = 0; this.dash++; }
    if (this.dead) { this.hp = 0; /* враг, истёкший кровью после его гибели, мертвеца не лечит */ this.vx = this.vz = 0; if (this.down) { this.down.step(dt, this); this.gy = this.down.h; } this.pose(dt); return; } if (this.soul) return G.soulStep(dt);
    const calm = G.t - this.hurtT > 5 && G.t - this.rageT > 5; this.hp = Math.min(s.maxHp, this.hp + s.regen * dt * (calm ? 2.5 : 1)); if (this.healQ > 0) { const h = Math.min(this.healQ, Math.max(this.healQ, s.maxHp * .1) * dt / .55); this.healQ -= h; this.hp = Math.min(s.maxHp, this.hp + h); }
    if (G.t - this.rageT > 4 && !(this.b.light > 0)) this.rage = Math.max(0, this.rage - 2 * dt); this.water(dt);
    this.still = hyp(this.vx, this.vz) < .3 ? this.still + dt : 0; let wx = 0, wz = 0; this.want = false;
    if (this.stunT > 0) { this.stunT -= dt; if (this.stunT <= 0) this.body.rig.stop(.2); } else { this.control(dt); if (this.act) this.updAct(dt); if (!this.act || this.act.walk) { const k = this.act?.walk || 1; wx = this.mx0 * k; wz = this.mz0 * k; } }
    if (!this.act || this.act.walk) { const wet = (this.wet && !this.y ? G.waterSlow : 1) * (this.b.soak > 0 ? .74 : 1), sp = s.ms * (this.b.wind > 0 ? 1.25 : 1) * wet, a = wx || wz ? 11 : 13; this.vx = damp(this.vx, wx * sp, a, dt); this.vz = damp(this.vz, wz * sp, a, dt); if ((wx || wz) && !this.act) this.face(Math.atan2(wx, wz), .095, dt); }
    else if (this.stunT > 0) { this.vx = damp(this.vx, 0, 14, dt); this.vz = damp(this.vz, 0, 14, dt); }
    this.kx = damp(this.kx, 0, 8, dt); this.kz = damp(this.kz, 0, 8, dt); G.grid.move(this, (this.vx + this.kx) * dt, (this.vz + this.kz) * dt, .32, this.y > .3); G.shove(this, dt, this.act && !this.act.walk ? 0 : .28); this.mx = this.vx; this.mz = this.vz;
    if (this.yvT !== this.t) this.yv = 0; this.pose(dt); this.trail(dt); this.glowLight(dt); this.bubble(dt); this.aura(dt); this.flame(dt); this.fester(dt);
  }
  /** Вода: идём по дну, у каждого пруда своё действие. */
  water(dt) {
    const G = this.G, w = G.grid.wet(this.x, this.z) && this.y < .3, gy = G.grid.wet(this.x, this.z) ? G.grid.ground(this.x, this.z) : 0; this.gy = damp(this.gy || 0, gy, 12, dt); if (w && !this.wet) { G.level?.life?.splash(this.x, this.z, 1); G.pool?.enter?.(this); } this.wet = w; if (w) { this.wt = (this.wt || 0) - dt * (.5 + hyp(this.vx, this.vz)); if (this.wt < 0) { this.wt = 1; G.level?.life?.ripple(this.x, this.z, .7); } if (this.b.burn) this.b.burn = 0; G.pool?.tick?.(this, dt); } else this.sipK = 0;
  }
  trail(dt) {
    const G = this.G, a = this.act, on = this.sw && a && a.trail && a.k > a.trail[0] && a.k < a.trail[1]; if (!on) { this.brk = true; return; }
    if (!this.rib) { this.rib = G.fx.ribbon([1, 1, 1], 40); this.rib.sph = true; } const R = this.rib, hot = this.b.ember > 0, c = a.tint || (hot ? FLAME : this.edge) || STEEL; R.life = a.tl || .22; R.c = c; R.a = (a.tint ? 1.05 : this.edge || hot ? 1 : .78) * (a.ta ?? 1); const g = this.sw.geo.userData, p = {}, q = {}, o = this.body.joint('uarmR', {}); this.body.weaponPoint(this.sw, g.cx, g.tip * 1.05, 0, p); this.body.weaponPoint(this.sw, g.cx * .2, g.base + .10, 0, q); const u = clamp((a.k - a.trail[0]) / .05) * clamp((a.trail[1] - a.k) / .10); R.pts.push({ ax: q.x, ay: q.y, az: q.z, bx: p.x, by: p.y, bz: p.z, ox: o.x, oy: o.y, oz: o.z, t: 0, p: u, brk: this.brk }); this.brk = false;
    if ((this.edge || a.tint || hot) && rnd.chance(dt * 70)) G.fx.p({ x: lerp(q.x, p.x, rnd.next()), y: p.y, z: lerp(q.z, p.z, rnd.next()), vy: .3, life: .5, c: c.map(v => v * 1.2), s: .055, s1: .01, tile: 0 });
  }
  /** Свечение, пока действует клич: искры поднимаются от плеч и клинка. */
  aura(dt) { if (!(this.b.cry > 0) || this.dead) return; const G = this.G, k = Math.min(1, this.b.cry), f = this.act ? 1.5 : 1; G.gfx.lf.add(this.x, 1, this.z, 3.2, [1.6, .55, .14], (.26 + .05 * Math.sin(this.t * 7)) * k); if (rnd.chance(dt * 26 * k * f)) { const a = rnd.range(0, TAU), r = rnd.range(.15, .42); G.fx.p({ x: this.x + Math.cos(a) * r, y: this.y + rnd.range(.2, 1.5), z: this.z + Math.sin(a) * r, vx: -this.vx * .1, vy: rnd.range(.7, 1.5), vz: -this.vz * .1, life: rnd.range(.5, .9), c: [1.8, .70, .14], c1: [.9, .12, .02], s: rnd.range(.03, .07), s1: .01, tile: 0, sway: .8 }); } if (rnd.chance(dt * 7 * k)) G.fx.p({ x: this.x + rnd.range(-.2, .2), y: this.y + rnd.range(.1, .9), z: this.z + rnd.range(-.2, .2), vy: .9, life: .45, c: [1.5, .50, .10], c1: [.7, .06, .01], s: .20, s1: .06, rot: 0, tile: 4, a: .42 }); }
  /** Клинок, вынутый из костра: пламя бежит по лезвию. */
  flame(dt) {
    if (!(this.b.ember > 0) || !this.sw) return; const G = this.G, g = this.sw.geo.userData, k = Math.min(1, this.b.ember / 1.5), p = this._fp || (this._fp = {}); this.body.weaponPoint(this.sw, 0, lerp(g.base, g.tip, .55), 0, p); G.gfx.lf.add(p.x, p.y, p.z, 4.4, [1.6, .62, .16], (.55 + .08 * Math.sin(this.t * 11)) * k);
    for (let n = dt * 78 * k + rnd.next(); n > 1; n--) { const u = rnd.next(); this.body.weaponPoint(this.sw, (g.cx || 0) * u, lerp(g.base + .12, g.tip, u), 0, p); G.fx.p({ x: p.x + rnd.range(-.02, .02), y: p.y, z: p.z + rnd.range(-.02, .02), vx: -this.vx * .05, vy: rnd.range(.6, 1.4), vz: -this.vz * .05, life: rnd.range(.25, .55), c: [2.0, .88, .22], c1: [1.0, .15, .02], s: rnd.range(.12, .23), s1: .03, rot: 0, tile: 4, a: .70 }); }
  }
  glowLight() { if (this.edge && this.sw) { const p = this._gp || (this._gp = {}); this.body.weaponPoint(this.sw, 0, .7, 0, p); this.G.gfx.lf.add(p.x, p.y, p.z, 2.6, this.edge, .30); } if (this.shield > 0 && rnd.chance(.2)) { const a = rnd.range(0, TAU); this.G.fx.p({ x: this.x + Math.cos(a) * .55, y: this.y + rnd.range(.2, 1.7), z: this.z + Math.sin(a) * .55, vy: .4, life: .5, c: TINT.holy, s: .05, s1: .01, tile: 6 }); } }

  // ---------- управление ----------
  press(a, v) { this.buf = { a, v, t: a === 'skill' ? .65 : .45 }; }
  control(dt) {
    const G = this.G, I = G.input, C = G.cursor; this.mx0 = this.mz0 = 0; if (this.buf) { if (this.perform(this.buf)) this.buf = null; else if ((this.buf.t -= dt) < 0) this.buf = null; } if (G.ui?.modal) { this.goal = null; this.follow = false; return; }
    for (let i = 0; i < CELLS; i++) if (I.held[i] && this.bar[i]) { const S = SKILLS[this.bar[i]]; if (!S.cd && (!this.act || this.act.id === 'slash' && this.free()) && !(S.hold && I.l && this.rage < 50 && !(this.b.light > 0)) && !(this.buf && this.buf.a === 'skill')) this.cast(i, true); /* держат обе кнопки: навык ложится между ударами, а вихрь ждёт половины шара */ }
    const W = I.dir(G.yaw); if (W) { if (!this.act) { const a = this.nav.glide(G.grid, this, Math.atan2(W.x, W.z), G.t); W.x = Math.sin(a); W.z = Math.cos(a); } this.nav.rt = null; this.mode = 'wasd'; this.goal = null; this.follow = false; this.mx0 = W.x; this.mz0 = W.z; this.want = true; }
    if (this.act?.id === 'whirl') { if (I.lDown) { this.downT = G.t; if (!W && !I.key('wasd')) this.mode = 'mouse'; this.goal = C.foe ? null : C.loot ? { loot: C.loot } : C.inter ? { inter: C.inter } : null; this.follow = !this.goal && this.mode === 'mouse'; this.once = false; } if (I.lUp) { if (this.goal?.foe && G.t - this.downT > .3) this.goal = null; this.follow = false; this.once = true; } I.lDown = I.lUp = false; /* левую нажали посреди вихря: удары начнутся, когда он стихнет */ if (!W && hyp(C.x - this.x, C.z - this.z) > .6) this.walk(C.x, C.z); return; }
    if (I.shift && (I.l || I.lDown)) { if (I.lDown) this.press('hit'); I.lDown = false; this.goal = null; this.follow = false; this.held = true; } else if (this.held) { this.held = false; if (I.l && !this.goal && this.mode === 'mouse') this.follow = true; }
    if (I.lDown && I.shut && C.inter === I.shut) { I.l = I.lDown = I.shut = false; return; } /* щелчок закрыл окно того же жителя или сундука: заново не открываем */
    if (I.lDown) { I.lDown = false; this.downT = G.t; if (!W && !I.key('wasd')) this.mode = 'mouse'; this.goal = C.foe ? { foe: C.foe } : C.loot ? { loot: C.loot } : C.inter ? { inter: C.inter } : C.brk ? { brk: C.brk } : null; this.follow = !this.goal; this.once = false; }
    if (I.lUp) { I.lUp = false; if (this.goal?.foe || this.goal?.brk) this.once = true; if (this.follow) { this.follow = false; if (this.mode === 'mouse' && hyp(C.x - this.x, C.z - this.z) > .5) this.goal = this.nav.spot(G.grid, this, C.x, C.z, G.t, G.t - this.downT > .3); } }
    if (I.l && (I.shift || this.mode === 'wasd') && !this.goal?.loot && !this.goal?.inter) { if (this.swing(this.assist(Math.atan2(C.x - this.x, C.z - this.z)), I.shift) && this.buf?.a === 'hit') this.buf = null; return; }
    if (I.l && !this.goal && !this.act && C.foe && this.mode === 'mouse') this.follow = true; /* кнопку нажали на вещи и не отпустили */
    if (I.l && this.follow && this.mode === 'mouse') { if (C.foe) { this.goal = { foe: C.foe }; this.follow = false; } else this.head(this.nav.hold(G.grid, this, C.x, C.z, G.t)); }
    const g = this.goal; if (!g || W) return;
    if (g.foe) { const f = g.foe; if (f.dead || f.gone || f.state === 'tomb') { this.goal = null; if (I.l) { const n = this.next(f); if (n) this.goal = { foe: n }; else this.follow = true; } return; } const d = hyp(f.x - this.x, f.z - this.z); if (d < this.reach() * .86 + f.r && G.grid.los(this, f)) { if (this.swing(f) && this.once) this.goal = null; } else if (!this.act) this.walk(f.x, f.z, G.grid.los(this, f) ? this.reach() * .86 + f.r - .05 : .6); return; }
    if (g.brk) { const b = g.brk, d = hyp(b.x - this.x, b.z - this.z), gone = !G.level.breakables.includes(b), R = this.reach() * .8 + b.r, at = q => this.swing(Math.atan2(q.x - this.x, q.z - this.z)); if (gone || (d < R && at(b) && (!b.snare || this.once))) { this.goal = null; this.follow = I.l; } else if (!this.act) { const F = b.kind === 'fence'; if (F ? d < (g.near ?? 99) - .03 : g.px === undefined || hyp(this.x - g.px, this.z - g.pz) > .12) { g.near = d; g.px = this.x; g.pz = this.z; g.wait = 0; } else g.wait += dt; const q = d >= R && g.wait > .3 && G.barrier(this, b.x, b.z, R); /* дорогу закрыла соседняя вещь: бьём её. За звеном ограды дальше не идём, к выбранному ящику идём */ if (q && q !== b) { if (at(q)) { g.wait = 0; if (this.once && F) this.goal = null; } } else this.walk(b.x, b.z, R - .05, true); } return; }
    const p = g.inter ? { x: g.inter.x, z: g.inter.z } : g.loot || g, d = hyp(p.x - this.x, p.z - this.z), R = g.inter ? (g.inter.r || 1.3) : g.loot ? (g.loot.stand ? 1.3 : .75) /* до вещи на постаменте тянутся рукой */ : .16; if (g.loot?.gone) { this.goal = null; return; }
    if (d < R) { this.goal = null; if (g.inter) G.interact(g.inter); else if (g.loot) { g.loot.skip = false; G.pick(g.loot); } return; } if (!this.act) { if (!this.walk(p.x, p.z, R - .04, !!(g.inter || g.loot)) && !g.inter && !g.loot) { this.goal = null; return; } if (d < 1 && !g.inter) { const k = clamp(d * 2.2, .25, 1); this.mx0 *= k; this.mz0 *= k; } if (this.stuck(dt)) this.goal = null; }
  }
  /** Почти секунду не сдвинулся с места: дальше не пройти. */
  stuck(dt) { if (hyp(this.x - (this.skx ?? 1e9), this.z - (this.skz ?? 1e9)) > .12) { this.skx = this.x; this.skz = this.z; this.sk = 0; } else this.sk += dt; if (this.sk > .9) { this.sk = 0; return true; } return false; }
  /** Шаг к точке: напрямую, огибая вещи, или по найденному пути. stop — на каком расстоянии от неё уже достаточно, far — идти и в далёкий обход. false — ближе не подойти. */
  walk(x, z, stop = 0, far = false) { return this.head(this.nav.to(this.G.grid, this, x, z, this.G.t, stop, far)); }
  head(a) { if (a === null) return false; this.want = true; this.mx0 = Math.sin(a); this.mz0 = Math.cos(a); return true; }
  /** Помощь прицелу: ближайший враг примерно в той стороне, куда указывает курсор. */
  assist(yaw) { let b = null, bs = 9; for (const f of this.G.near(this.x, this.z, this.reach() + 1.1)) { const d = hyp(f.x - this.x, f.z - this.z), a = Math.abs(angDiff(yaw, Math.atan2(f.x - this.x, f.z - this.z))); if (a > .95) continue; const s = a * 1.6 + d * .5; if (s < bs) { bs = s; b = f; } } return b || yaw; }
  next(o) { const C = this.G.cursor; let b = null, bs = 9; for (const f of this.G.near(this.x, this.z, 3.6)) if (f !== o) { const s = hyp(f.x - this.x, f.z - this.z) + hyp(f.x - C.x, f.z - C.z) * .6; if (s < bs && this.G.grid.los(this, f)) { bs = s; b = f; } } return b; }
  perform(b) { const C = this.G.cursor; if (b.a === 'hit') return this.swing(this.assist(Math.atan2(C.x - this.x, C.z - this.z)), true); if (b.a === 'dash') return this.doDash(); if (b.a === 'skill') return this.cast(b.v); if (b.a === 'flask') return this.drink(); if (b.a === 'use') { this.G.useNear(); return true; } return true; }

  // ---------- действия ----------
  free() { return !this.act || this.act.id === 'whirl' || this.act.k >= (this.act.cancel ?? 1); }
  start(a) { if (this.act) this.endAct(true); this.act = { t: 0, k: 0, ev: 0, seen: null, ...a }; if (a.clip) this.body.rig.play(a.clip, a.dur, { blend: a.blend ?? .15, ...a.po }); this.brk = true; return this.act; }
  endAct(cut) { const a = this.act; if (!a) return; this.act = null; if (a.hold || cut) this.body.rig.stop(a.out ?? .24); if (a.off) a.off(cut); if (this.y > 0) this.y = 0; }
  updAct(dt) {
    const a = this.act; a.t += dt; a.k = Math.min(1, a.t / a.dur); if (a.face !== undefined && a.k < (a.track ?? .6)) this.face(a.aim ? a.aim() : a.face, a.turnT ?? .085, dt);
    if (a.up) a.up(dt, a); else if (!a.walk) { const u = a.step ? (a.k - a.step[1]) / (a.step[2] - a.step[1]) : -1, s = u > 0 && u < 1 ? a.step[0] / ((a.step[2] - a.step[1]) * a.dur) * (1 - Math.cos(u * TAU)) : 0, y = a.face ?? this.yaw; /* шаг разгоняется и гаснет плавно */ this.vx = damp(this.vx, Math.sin(y) * s, s ? 60 : 11, dt); this.vz = damp(this.vz, Math.cos(y) * s, s ? 60 : 11, dt); }
    if (this.act !== a) return; while (a.evs && a.ev < a.evs.length && a.k >= a.evs[a.ev][0]) { const e = a.evs[a.ev++]; e[1](a); if (this.act !== a) return; }
    if (a.k >= 1 && !a.loop) { this.endAct(); a.end?.(); } else if (this.want && a.k > (a.leave ?? 1)) this.endAct(true);
  }
  reach() { return 1.62 * (this.rank('edge') ? 1.2 : 1); }
  as() { return this.s.as * (this.b.wind > 0 ? 1.25 : 1); }
  /** Скорость сверх потолка: на столько сильнее удар и щедрее ярость. */
  /** Перезарядка идёт у всех, кроме клича, пока он звучит: иначе его можно было бы держать вечно. */
  cool(t) { for (const k in this.cd) if (this.cd[k] > 0 && !(k === 'cry' && this.b.cry > 0)) this.cd[k] = Math.max(0, this.cd[k] - t); }
  /** Сколько ждать навыка и сколько пришлось бы ждать с самого начала: для кнопки на панели. */
  cdLeft(id) { const c = this.cd[id] || 0; return c > 0 && id === 'cry' ? c + Math.max(0, this.b.cry || 0) : c; }
  cdFull(id) { return (this.cdMax?.[id] || 1) + (id === 'cry' ? this.bm?.cry || 0 : 0); }
  /** Дары, которые будит навык: щит и озарённые удары. Вихрю нужно раскрутиться, касание клавиши их не даёт. */
  afterSkill() { if (this.rank('daybreak')) this.litN = 2; if (this.rank('aegis')) { this.shield = Math.max(this.shield, this.s.maxHp * .04); this.aegT = 5; if (!(this.b.idol > 0)) this.shieldT = 5; /* щит хранителя держится свой срок */ } }
  /** Перезарядка навыка с учётом вещей и звёзд: для боя и для подсказок. */
  cdOf(id) { return SKILLS[id].cd * this.s.cdr * (id === 'lunge' && this.s.P.spurs ? .5 : 1); }
  over() { return Math.max(1, this.as() / SWIFT); }
  /** Урон навыка или удара: разброс оружия × множитель × сила навыков × ступень. */
  roll(m, k) { const s = this.s; return rnd.range(s.lo, s.hi) * m * (k ? s.skill * rankK(this.rank(k)) : 1); }
  swing(t, stay) {
    if (!this.free()) return false; const foe = typeof t === 'object' ? t : null, yaw = foe ? Math.atan2(foe.x - this.x, foe.z - this.z) : t, n = this.combo, S = SLASH[n], P = this.s.P, G = this.G, dur = S.dur / Math.min(SWIFT, this.as()), R = this.reach(), step = stay ? 0 : foe ? clamp(hyp(foe.x - this.x, foe.z - this.z) - (.95 + foe.r), 0, S.step) : S.step * .35, circ = n === 2 && this.rank('dance');
    this.combo = (n + 1) % 3; this.comboT = .9; const wk = this.wrathOn ? 1 + .35 * this.rank('wrath') : 1, ck = this.counterT > 0 && this.rank('counter');
    this.start({ id: 'slash', clip: circ ? CL.slash3c : S.clip, dur, blend: n ? .20 : .17, out: .36, hold: true, spin: circ ? [.16, .62] : null, face: yaw, step: [step, S.hit - .27, S.hit + .05], trail: circ ? [.17, .66] : [S.hit - .11, S.hit + .20], tl: circ ? .26 : .22, threat: true, reach: R, cancel: S.cancel, leave: S.leave, evs: [[S.hit - .16, () => G.audio.play('swing', { heavy: S.heavy, n, v: .85 })], [S.hit, () => this.slash({ n, S, yaw, R: R * (circ ? 1.25 : 1), arc: circ ? 3.2 : S.arc, mul: S.mul * wk * (ck ? 1.7 : 1) * this.over(), crit: ck, wk })]] }); void P; return true;
  }
  thump(x, z) { // тяжёлый удар серии бьёт в пол: вспышка, кольцо, светлые трещины, искры
    const G = this.G, c = this.b.ember > 0 ? FLAME : this.edge || [1.05, .92, .74]; G.quake(x, z, 1.25, c.map(v => v * .62)); G.flash(x, z, c, 4, 1.15, .26); G.fx.p({ x, y: .09, z, life: .34, c, a: .42, s: .5, s1: 2.5, tile: 5, mode: 2 });
    G.fx.burst(14, x, .12, z, { r: .2, v0: 1.6, v1: 4.8, up: 1.3, life: .6, c: c.map(v => v * 1.5), c1: c.map(v => v * .15), s: .06, s1: .012, tile: 0, g: -8, drag: 1 });
  }
  slash({ n, S, yaw, R, arc, mul, crit, wk }) {
    const G = this.G, P = this.s.P, full = this.litN > 0 && this.rank('daybreak'), L = this.arcFoes(R * (full ? 1.35 : 1), arc, yaw); let k = 0; const hx = this.x + Math.sin(yaw) * 1.1, hz = this.z + Math.cos(yaw) * 1.1;
    for (const f of L) { const o = { dmg: this.roll(mul), src: 'hit', type: 'phys', kb: S.kb, heavy: S.heavy, crit, stag: S.heavy ? 1.4 : 1 }; const d = G.hitFoe(f, o); if (this.rank('edge')) G.hitFoe(f, { dmg: this.roll(mul * .12), src: 'zone', type: 'holy', quiet: true }); if (full) G.hitFoe(f, { dmg: this.roll(mul * .50), src: 'zone', type: 'holy', quiet: true }); if (d > 0) k++; if (n === 2 && this.rank('sunder')) { f.st.vuln = Math.max(f.st.vuln, 4); f.st.vulnK = Math.max(f.st.vulnK, .15); } }
    if (full) { if (L.length) this.litN--; const a = Math.min(arc, 2); G.fx.arc({ at: this, y: 1, yaw, a0: -a, a1: a, R: R * 1.32, r: .52, dur: .15, lag: .13, hold: .28, c: TINT.holy, a: .55 }); }
    G.smashNear(this.x, this.z, R, yaw, arc); if (S.heavy) { if (arc > 3) { G.fx.arc({ at: this, y: .85, yaw, a0: 0, a1: TAU, R: R * 1.02, r: .55, dur: .16, lag: .14, hold: .24, c: this.edge || [1.3, 1.1, .85], a: .55 }); G.fx.p({ x: this.x, y: .07, z: this.z, life: .55, c: [.46, .42, .36], a: .55, s: .8, s1: R * 1.15, tile: 18, mode: 2, add: 0, lit: 1 }); } else this.thump(this.x + Math.sin(yaw) * 1.35, this.z + Math.cos(yaw) * 1.35); }
    if (L.length) { if (wk > 1) this.wrathOn = false; if (crit) this.counterT = 0; G.hitStop(S.heavy ? .085 : .05); G.shake(S.heavy ? .22 : .055); this.gainRage((12.2 + 3.5 * (L.length - 1)) * this.over()); if (n === 2 && this.rank('dance')) this.cool(1.2 * L.length); }
    if (P.frostnova && L.length && ++this.hits % 3 === 0) { G.fxBlast('ice', this.x, this.z, 2.9); for (const f of G.near(this.x, this.z, 2.9)) { G.hitFoe(f, { dmg: this.roll(1.2), src: 'zone', type: 'ice' }); this.chill(f, 2.5); } }
    if (P.sunset && this.hp > this.s.maxHp * .8) G.shoot({ kind: 'wave', x: this.x + Math.sin(yaw) * .6, z: this.z + Math.cos(yaw) * .6, y: .85, ang: yaw, spd: 13, r: .8, life: .55, size: .75, c: TINT.holy, type: 'holy', dmg: this.roll(.80), mine: true, pierce: true, kb: .5 });
  }
  /** Враги в дуге перед героем, ближние первыми. */
  arcFoes(R, arc, yaw = this.yaw) { const o = []; for (const f of this.G.near(this.x, this.z, R)) { const d = hyp(f.x - this.x, f.z - this.z); if ((d < .55 || Math.abs(angDiff(yaw, Math.atan2(f.x - this.x, f.z - this.z))) < arc + Math.asin(Math.min(1, f.r / Math.max(d, f.r)))) && this.G.grid.los(this, f)) o.push([d, f]); } return o.sort((a, b) => a[0] - b[0]).map(e => e[1]); }
  gainRage(v) { this.rage = Math.min(100, this.rage + v * this.s.rage); this.rageT = this.G.t; }

  // ---------- последствия ударов ----------
  /** Все прибавки к урону: действуют и на удары с навыками, и на печати, пламя, вспышки. */
  power(f) {
    let k = 1 + WILL.hit * this.G.diff.will * (this.G.will || 0); const s = this.s, P = s.P; if (f.elite || f.boss) k *= s.elite; if (this.b.cry > 0) k *= 1 + this.cryK; if (this.b.might > 0) k *= 1.35; if (this.b.ember > 0) k *= 1.25; if (this.G.taught()) k *= 1 + this.G.diff.mentor; if (P.bloodedge) k *= 1 + .04 * this.bloodN; if (P.shardheart) k *= 1 + .10 * ((this.G.run?.shards || 0) + this.G.carried()); if (this.rank('exec') && f.hp < f.max * .35) k *= 1 + .15 * this.rank('exec'); if (f.st.stun > 0) k *= 1 + .08 * this.rank('tread'); if (this.wet) k *= this.G.pool?.dmg || 1; return k * (1 + s.fire + s.ice + s.storm);
  }
  chill(f, t, k = .6) { if (f.boss) k = .85; f.st.slow = Math.max(f.st.slow, t); f.st.slowK = k; }
  /** Здоровье, которое возвращает удар, даже если его принял щит вожака. */
  leech(d, basic) {
    const s = this.s; let h = 0; if (s.loh) h += s.loh * (basic ? 1 : .20); if (this.rank('warm')) h += s.maxHp * .007 * this.rank('warm') * (basic ? 1 : .33); if (this.rank('thirst')) h += s.maxHp * .003 * this.rank('thirst') * (basic ? 1 : .33); if (this.rank('fort') && this.hp < s.maxHp * .4) h += s.maxHp * .026 * (basic ? 1 : .23); if (this.b.cry > 0 && this.cryV === 1) h += Math.min(d * .06, s.maxHp * .05) * (basic ? 1 : .33); if (h) this.hp = Math.min(s.maxHp, this.hp + h);
  }
  /** Вызывается после каждого прямого попадания. */
  onHit(f, d, crit, o) {
    const G = this.G, s = this.s, P = s.P, basic = o.src === 'hit', by = o.src === 'skill'; this.leech(d, basic);
    if (f.hp > 0) {
      if (s.fire && rnd.chance(basic ? .5 : .25) && !f.wet) this.burn(f, d * (basic ? .15 : .36), 3, by); if (s.ice && rnd.chance(basic ? .85 : .3)) this.chill(f, 2); if (crit && this.rank('bleed')) this.seep(f, 'bleed', d * .15 * this.rank('bleed'), 3, by);
      if (this.b.ember > 0 && rnd.chance(basic ? .8 : .35) && !f.wet) this.burn(f, d * (basic ? .12 : .30), 3, by); if (o.src === 'skill') this.faith(f, d); if (P.hangman && !f.elite && !f.boss && f.hp < f.max * .12) { G.text(f.x, 2.3, f.z, _t('казнь'), { c: '#ff8a6a', s: 17 }); G.kill(f, { src: o.src, dir: o.dir, skill: o.skill }); }
    }
    if (s.storm && this.chainT <= 0 && rnd.chance(basic ? .7 : .35)) { this.chainT = .22; this.zap(f, d * .35, true); } if (crit && P.stormcall && this.stormT <= 0) { this.stormT = .25; this.zap(f, this.roll(1.9)); }
  }
  /** Пламя веры: навык может поджечь врага. */
  faith(f, d) { const r = this.rank('faith'); if (r && f.hp > 0 && rnd.chance(.15 * r)) this.burn(f, d * .6, 3, true); }
  /** Поджечь: sum — весь урон за t секунд, by — поджёг навык. */
  burn(f, sum, t, by) { if (f.wet) { this.G.steam(f.x, f.z); return; } this.seep(f, 'burn', sum, t, by); }
  /** Рана или ожог: обещанный урон прибавляется к тому, что ещё не вытекло, и весь уходит за t секунд. */
  seep(f, k, sum, t, by) { const s = f.st; s[k + 'D'] = ((s[k] > 0 ? s[k] * s[k + 'D'] : 0) + sum) / t; s[k] = t; if (by) f.lit = this.G.t + t + .6; /* до этого часа смерть от раны или огня — заслуга навыка */ }
  /** Молния в ближайшего соседа. chain — отскок уже посчитанного удара; иначе без соседей бьёт с высоты в самого врага. */
  zap(from, dmg, chain) { const G = this.G; let b = null, bd = 4.2; for (const f of G.near(from.x, from.z, 4.2)) if (f !== from) { const d = hyp(f.x - from.x, f.z - from.z); if (d < bd) { bd = d; b = f; } } const own = !b && !chain && from.hp > 0; if (own) b = from; if (!b) return; G.fx.bolt(own ? { x: from.x + rnd.range(-.8, .8), y: 6, z: from.z } : { x: from.x, y: 1.1, z: from.z }, { x: b.x, y: 1.1, z: b.z }, { w: .09 }); G.flash(b.x, b.z, TINT.storm, 4, 1.2, .16); G.audio.play('zap', { x: b.x, z: b.z, v: .5 }); G.hitFoe(b, { dmg, src: 'zone', type: 'storm', raw: chain }); }
  onKill(f, o) {
    const s = this.s, P = s.P, G = this.G; if (!f.copy) { this.d.kills++; this.tl.kills++; if (f.elite) this.tl.elites++; } if ((f.elite || f.boss) && !f.copy) this.gainRage(20); if (s.lok) this.hp = Math.min(s.maxHp, this.hp + s.lok); if (P.bloodedge) { this.bloodN = Math.min(10, this.bloodN + 1); this.bloodT = 6; } if (P.hunger) this.hp = Math.min(s.maxHp, this.hp + s.maxHp * .04);
    if ((o.src === 'skill' || (o.src === 'zone' && o.skill) || (o.src === 'dot' && G.t < (f.lit || 0))) && this.rank('redeem')) { this.hp = Math.min(s.maxHp, this.hp + s.maxHp * .01 * this.rank('redeem')); this.rage = Math.min(100, this.rage + 3 * this.rank('redeem')); } if (o.skill === 'lunge' && this.vr('lunge') === 0) this.cd.lunge = 0;
    if (f.copy) return; /* двойник Ильвы: ни опыта, ни глотка */ this.flaskK += f.boss ? 24 : f.elite ? 8 : f.d.big ? 3 : 1; if (this.flaskK >= 12) { this.flaskK -= 12; if (this.flask < this.flaskMax) { this.flask++; G.ui?.touch('flask'); } }
    this.gainXP(f.xp * G.diff.xp * outgrown(this.level));
  }
  gainXP(v) {
    if (this.level >= MAX_LEVEL) return; this.xp += v; let up = 0, st = 0; while (this.level < MAX_LEVEL && this.xp >= xpNeed(this.level)) { this.xp -= xpNeed(this.level); this.level++; this.points += 3; up++; if (starAt(this.level)) { this.sp++; st++; } } if (!up) return; const G = this.G; this.recalc(true); if (!this.dead) this.hp = this.s.maxHp; this.healQ = 0; this.flask = this.flaskMax; G.audio.play('level');
    G.fx.burst(46, this.x, .2, this.z, { r: .5, v0: .4, v1: 2.4, up: 2.2, life: 1.5, c: TINT.holy, s: .08, s1: .015, tile: [0, 6], drag: 1.2 }); G.fx.p({ x: this.x, y: .06, z: this.z, life: .8, c: TINT.holy, a: .9, s: .4, s1: 3.4, tile: 5, mode: 2 }); G.fx.beam({ x: this.x, z: this.z, h: 7, w: .55, c: [1.2, .85, .35], ta: 1 }).alive = false; const b = G.fx.beam({ x: this.x, z: this.z, h: 6, w: .8, c: [1, .72, .3], ta: .9 }); G.after(.6, () => { b.alive = false; }); G.flash(this.x, this.z, TINT.holy, 9, 2.6, 1); G.fx.wave({ x: this.x, y: .6, z: this.z, r: 4.5, dur: .6, k: .6 }); G.ui?.levelUp(this, up, st); this.grown(this.level - up); G.saveSoon?.();
  }
  /** Герой дорос до вещей, отложенных на вырост: напомнить о них. */
  grown(was) {
    const G = this.G, L = [...this.bag, ...this.stash].filter(i => i.L > was && canWear(this, i)); if (!L.length) return; for (const i of L) i.fresh = true; G.ui?.touch('bag'); const n = L.length - 1, a = L.sort((p, q) => q.grade - p.grade || q.L - p.L)[0];
    G.after(1.6, () => G.ui?.note(_t('Теперь по силам'), a.name + (this.bag.includes(a) ? '' : _t(' (в сундуке)')) + (n ? _t` и ещё ${n}` : ''), 'good'));
  }

  // ---------- раны ----------
  guardK(o) {
    const P = this.s.P; let k = 1 - WILL.guard * this.G.diff.will * (this.G.will || 0); if (this.b.cry > 0) k *= .85; if (this.b.stone > 0) k *= .70; if (this.b.land > 0) k *= .65; if (this.firm()) k *= .90; if (this.rank('fort') && this.hp < this.s.maxHp * .4) k *= .60; if (P.oath) k *= 1 - .15 * Math.min(2, this.still); if (this.wet) k *= this.G.pool?.guard || 1; if (this.soup?.hurt) k *= this.soup.hurt; void o; return k;
  }
  /** «Непоколебимый»: пока бьёт или применяет навык. */
  firm() { return this.rank('steady') > 0 && !!this.act && (!!this.act.skill || this.act.id === 'slash'); }
  solid() { return this.firm() || (this.b.cry > 0 && this.cryV === 2) || this.act?.armor; }
  onHurt(d, o) {
    const G = this.G, big = d > this.s.maxHp * .14; this.body.hit([1.5, .30, .20], big ? .6 : .42); G.hurt = Math.min(1, (G.hurt || 0) + .25 + d / this.s.maxHp * 2.2); G.shake(big ? .4 : .16); G.audio.play('hurt', { v: big ? 1 : .7 }); if (this.rank('wrath')) this.wrathOn = true; const dir = o.dir || [0, 0]; this.body.rig.flinch(dir[0], dir[1], big ? 1.4 : .8); G.fx.burst(big ? 10 : 5, this.x, 1.15, this.z, { dir: [dir[0], .5, dir[1]], cone: .7, v0: 1, v1: 3.6, life: .55, c: [.5, .015, .02], s: .04, s1: .03, tile: 7, g: -9, add: 0, lit: .8, floor: 1 });
    if (G.set.numbers) G.text(this.x, 2.1, this.z, `−${Math.max(1, Math.round(d))}`, { c: '#ff7a66', s: big ? 22 : 16 }); if (this.solid()) return; const kb = o.kb || 0; this.kx += dir[0] * kb; this.kz += dir[1] * kb;
    if ((o.heavy || big) && !(this.act && this.act.lock)) { this.endAct(true); this.buf = null; if (this.stunT > .4 || (o.stun && this.daze(o))) return; this.stunT = o.heavy ? .38 : .22; this.body.rig.play(CL.hurt, .42, { blend: .06 }); }
  }
  /** Удар целиком ушёл в щит: ни раны, ни заминки; видно, сколько он принял. */
  onWard(a) { const G = this.G; this.body.hit([1.5, 1.2, .5], .35); G.audio.play('block', { v: .5, p: .8 }); if (G.set.numbers) G.text(this.x + rnd.range(-.25, .25), 2.1, this.z, String(Math.max(1, Math.round(a))), { c: '#ffe2a0', s: 15 }); }
  /** Оглушён: стоит и шатается. Щит света спасает, а подряд не оглушить, чтобы герой успел опомниться. */
  daze(o) {
    const G = this.G; if (this.shield > 0 || this.hp <= 0 || G.t - (this.dazeAt ?? -99) < DAZE.gap) return false; this.dazeAt = G.t; this.stunT = o.stun; this.body.rig.play(CL.stun, 1.1, { loop: true, blend: .12 }); G.text(this.x, 2.35, this.z, _t('оглушён'), { c: '#ffd98a', s: 18 }); return true;
  }
  /** Удар пришёлся в окно парирования. */
  parried(o) {
    const G = this.G, src = o.src && !o.src.dead && o.src.st ? o.src : null, v = this.vr('parry'); this.parryT = 0; this.ghost = .35; G.audio.play('parry'); G.slowmo(.35, .22); if (this.s.P.sentinel) { for (const f of G.near(this.x, this.z, 4.5)) this.chill(f, 2.5, .45); G.fx.p({ x: this.x, y: .08, z: this.z, life: .6, c: SKC.parry, a: .6, s: .8, s1: 4.6, tile: 5, mode: 2 }); } const a = src ? Math.atan2(src.x - this.x, src.z - this.z) : o.dir ? Math.atan2(-o.dir[0], -o.dir[1]) : this.yaw, x = this.x + Math.sin(a) * .7, z = this.z + Math.cos(a) * .7; G.fx.burst(22, x, 1.25, z, { v0: 1.5, v1: 6, life: .45, c: [2, 1.5, .8], s: .06, s1: .01, tile: 3, mode: 1, g: -5 }); G.fx.p({ x, y: 1.25, z, life: .2, c: [2, 1.7, 1.2], s: .5, s1: 1.1, tile: 6 }); G.flash(x, z, [1.6, 1.3, .8], 6, 2.4, .25); G.fx.wave({ x, y: 1.1, z, r: 1.8, dur: .3, k: .8, flat: 0 }); G.text(this.x, 2.2, this.z, _t('отбито!'), { c: '#ffe08a', s: 21 }); this.gainRage(12);
    if (this.rank('wrath')) this.wrathOn = true; if (v === 1) this.heal(this.s.maxHp * .10); if (this.rank('vow')) { this.heal(this.s.maxHp * .06); G.fxBlast('holy', this.x, this.z, 3); for (const f of G.near(this.x, this.z, 3)) G.hitFoe(f, { dmg: this.roll(2), src: 'zone', type: 'holy', kb: 3 }); }
    if (src) src.boss ? src.onParried(o) : src.stagger?.(.7); const ranged = !!o.shot, near = src && hyp(src.x - this.x, src.z - this.z) < 3.4; if (!ranged || near || (v === 2 && G.near(this.x, this.z, 2.7).length)) this.riposte(a, ranged && !near ? null : src, v); else this.endAct(true); return 'parry';
  }
  reflects() { return this.vr('parry') === 0; }
  riposte(yaw, src, v) {
    const G = this.G; this.start({ id: 'riposte', skill: 'parry', clip: CL.riposte, dur: .70, face: yaw, out: .34, tint: SKC.parry, tl: .26, step: [src ? clamp(hyp(src.x - this.x, src.z - this.z) - 1.1, 0, 1.4) : .3, .08, .32], trail: [.17, .56], threat: false, cancel: .60, leave: .64, armor: true, evs: [[.16, () => G.audio.play('swing', { heavy: true })], [.31, () => { const all = v === 2, L = all ? G.near(this.x, this.z, 2.7) : this.arcFoes(2.2, v === 0 ? 1.5 : .8, yaw); let crit = false; for (const f of L) { G.hitFoe(f, { dmg: this.roll(SKILLS.parry.base, 'parry'), src: 'skill', skill: 'parry', type: 'phys', kb: 5, heavy: true, stag: 2 }); if (G.lastCrit) crit = true; } G.fx.arc({ at: this, y: 1.02, yaw, a0: all ? -Math.PI : -1.9, a1: all ? Math.PI : 1.9, R: all ? 2.7 : 2.3, r: .34, tilt: -.06, roll: .10, dur: .13, lag: .11, hold: .30, c: SKC.parry, a: .95 }); if (all && crit) this.cd.parry = 0; if (L.length) { G.hitStop(.07); G.shake(.3); } G.smashNear(this.x, this.z, 2.2, yaw, 1.4); }]] });
  }
  fall(o) {
    const G = this.G; if (this.s.P.phoenix && this.phx <= 0) { this.phx = 90; if (this.b.venom > 0) this.purge(); this.hp = this.s.maxHp * .4; this.ghost = 1.6; G.text(this.x, 2.3, this.z, _t('последний рассвет'), { c: '#ffd257', s: 23 }); G.fxBlast('holy', this.x, this.z, 4.5); G.shake(.6); for (const f of G.near(this.x, this.z, 4.5)) { G.hitFoe(f, { dmg: this.roll(2), src: 'zone', type: 'holy', kb: 8 }); if (!f.boss) f.stun(1.2); } return; }
    const R = G.raid, back = !!R && !R.done && !R.lost && R.fire > 0; /* костёр ещё вернёт */ this.hp = 0; this.dead = true; this.endAct(true); this.goal = null; if (!back) { this.d.deaths++; this.tl.deaths++; this.d.warm = 0; if (R) G.raidLost(o?.src); } this.down = new Fall(G, this, o); this.sw = null; this.wk = null; if (back) G.soulOut(); else G.onDeath?.(o);
  }
  /** Встать на ноги. Из костра (o.hp) герой поднимается раненым и с тем, что осталось во фляге. */
  revive(o = {}) { this.dead = false; this.down?.sw?.geo.dispose(); /* меч, который так и не выпал */ this.down = null; this.soul = null; this.buf = null; this.calm = null; this.recalc(true); this.hp = this.s.maxHp * (o.hp || 1); this.rage = o.rage || 0; this.flask = o.hp ? Math.max(this.flask, 2) : this.flaskMax; this.dash = this.dashMax; this.healQ = 0; this.shield = this.shieldT = this.aegT = this.shK = this.shHit = 0; this.b = this.b.oath > 0 ? { oath: this.b.oath } : {}; this.stunT = 0; this.act = null; this.cd = {}; const old = this.body; old.dispose(); old.rig.rag = null; if (this.cape) { this.G.gfx.scene.remove(this.cape.mesh); this.cape.mesh.geometry.dispose(); } this.wk = null; this.sw = null; this.rib = null; this.build(); }
  heal(v, src) { if (this.dead || this.soul) return; v = Math.min(v, this.s.maxHp - this.hp); if (v < 1) return; this.hp += v; const G = this.G; G.fx.burst(src === 'orb' ? 8 : 14, this.x, .7, this.z, { r: .4, v0: .2, v1: .8, up: 1.2, life: .9, c: [1.3, .35, .3], s: .06, s1: .01, tile: 0, drag: 1 }); if (G.set.numbers) G.text(this.x, 2.1, this.z, `+${Math.round(v)}`, { c: '#8fe07a', s: 17 }); }

  // ---------- рывок, фляга ----------
  doDash() {
    if (this.act?.lock) return false; if (this.dash < 1) { this.G.audio.play('deny'); return true; } if (this.stunT > 0) return false; /* нажали, пока оглушён: рывок сработает, как только герой опомнится */ const G = this.G, C = G.cursor, W = G.input.dir(G.yaw), mv = W || (hyp(this.mx0 || 0, this.mz0 || 0) > .1 && G.input.l ? { x: this.mx0, z: this.mz0 } : null), a = mv ? Math.atan2(mv.x, mv.z) : Math.atan2(C.x - this.x, C.z - this.z); this.dash--; this.ghost = .30; this.counterT = 1.6; if (this.goal && !this.goal.foe) this.goal = null; const hit = new Set(), D = 4.3, T = .235, wind = this.s.P.windwalk && !this.soul; G.audio.play('dash'); this.yaw = a; this.dust(8); G.stat('dash', 1);
    this.start({ id: 'dash', clip: CL.dash, dur: .33, blend: .05, face: a, lock: false, cancel: .72, leave: .74, up: (dt, A) => { const k = A.t / T, v = k < 1 ? D / T * (1.25 - .5 * k) : 1.5; this.vx = Math.sin(a) * v; this.vz = Math.cos(a) * v; if (k < 1) { this.ghostTrail(dt); if (wind) for (const f of G.near(this.x, this.z, .8)) if (!hit.has(f)) { hit.add(f); G.hitFoe(f, { dmg: this.roll(1.4), src: 'skill', type: 'phys', kb: 3 }); } } }, off: () => { this.vx *= .4; this.vz *= .4; } }); return true;
  }
  dust(n) { this.G.fx.burst(n, this.x, .08, this.z, { r: .2, v0: .5, v1: 1.8, flat: .3, life: .6, c: this.G.snow ? [.8, .85, .95] : [.42, .39, .34], tile: 1, s: .14, s1: .45, add: 0, lit: 1, a: .4, drag: 3 }); }
  ghostTrail(dt, c = [.30, .42, .75]) { this.gt = (this.gt || 0) + dt; while (this.gt > .012) { this.gt -= .012; this.G.fx.p({ x: this.x + rnd.range(-.18, .18), y: this.y + rnd.range(.2, 1.5), z: this.z + rnd.range(-.18, .18), vx: this.vx * .08, vz: this.vz * .08, life: .30, c, s: .20, s1: .05, tile: 0, a: .5 }); } }
  drink() {
    if (this.flask < 1) { this.G.audio.play('deny'); this.G.text(this.x, 2.1, this.z, _t('фляга пуста'), { c: '#ff9a7a', s: 16 }); return true; } const sick = this.b.venom > 0; if (this.hp > this.s.maxHp * .985 && !sick) return true; this.flask--; if (sick) { this.purge(); this.G.text(this.x, 2.55, this.z, _t('яд смыт'), { c: '#d8f2a0', s: 17 }); } const v = this.s.maxHp * this.flaskHeal; this.healQ += v; this.G.audio.play('potion'); if (!this.act) this.body.rig.play(CL.drink, .7, { blend: .12 }); this.G.fx.burst(16, this.x, .5, this.z, { r: .45, v0: .2, v1: .9, up: 1.6, life: 1, c: [1.4, .30, .26], s: .07, s1: .01, tile: 0, drag: 1 }); this.G.flash(this.x, this.z, [1.4, .3, .25], 4, 1, .5); if (this.G.set.numbers) this.G.text(this.x, 2.1, this.z, `+${Math.round(Math.min(v, this.s.maxHp - this.hp))}`, { c: '#8fe07a', s: 20 }); return true;
  }

  // ---------- навыки ----------
  cost(id) { let c = SKILLS[id].cost * (1 - .04 * this.rank('insight')); if (this.s.P.crown && STARS[id].b === 'dawn') c *= .7; if (id === 'whirl' && this.s.P.tempest) c *= .6; return c; }
  /** Хватает ли ярости. Без неё навык не сработает; вихрю нужен лишь запас на разгон, дальше он тратит её сам. */
  can(id) { return this.b.light > 0 || this.rage >= (id === 'whirl' ? 6 : this.cost(id)); }
  /** held — клавишу держат: ждём ярости молча. */
  cast(i, held) {
    const id = this.bar[i]; if (!id || !this.rank(id)) return true; const S = SKILLS[id], G = this.G; if (this.act?.id === 'whirl' && id === 'whirl') return true; if (!this.free() && !(this.act.id === 'slash' && this.act.k < (id === 'parry' ? this.act.evs[1][0] : .22))) return false; /* щит поднимают, даже бросив замах */ if (this.cd[id] > .05) { if (this.cd[id] < .35) return false; this.nope(_t('ещё не готово')); return true; } const c = this.cost(id); if (!this.can(id)) { if (!held) { this.nope(_t('мало ярости')); G.ui?.touch('poor', i); } return true; }
    const P = this.s.P, echo = P.echo && id !== 'whirl' && rnd.chance(.2); if (id !== 'whirl' && !echo && !(this.b.light > 0)) this.rage -= c; const cd = this.cdOf(id); if (cd && !echo) this.cd[id] = cd; if (echo) G.text(this.x, 2.4, this.z, _t('эхо'), { c: '#ffb066', s: 17 }); this.cdMax = this.cdMax || {}; this.cdMax[id] = cd; const C = G.cursor, f = C.foe && !C.foe.dead ? C.foe : null, tx = f ? f.x : C.x, tz = f ? f.z : C.z, yaw = Math.atan2(tx - this.x, tz - this.z);
    if (this.goal && !this.goal.foe) this.goal = null; if (G.mode === 'dungeon') this.tl.use[id] = (this.tl.use[id] || 0) + 1; CAST[id](this, G, { yaw, tx, tz, foe: f, v: this.vr(id), i }); if (id !== 'whirl') this.afterSkill(); this.rageT = G.t; G.ui?.touch('skill', i); return true;
  }
  nope(t) { if (this.G.t - (this.npT || -9) < .8) return; this.npT = this.G.t; this.G.audio.play('deny'); this.G.text(this.x, 2.1, this.z, t, { c: '#c9b8a4', s: 15 }); }
  /** Щит от статуи хранителя: принимает удары на себя, пока не лопнет или не выйдет время. */
  shelter(k, t) { this.shield = Math.max(this.shield, this.s.maxHp * k); this.shieldT = t; this.shHit = 1; this.buff('idol', t); }
  /** Срок щита вышел. Если навык только что дал щит звезды, тот остаётся до своего срока. */
  endShield() { this.shield = this.aegT > 0 ? Math.min(this.shield, this.s.maxHp * .04) : 0; this.shieldT = this.shield ? this.aegT : 0; }
  /** Щит лопнул. */
  unshelter() { const G = this.G; this.b.idol = this.shieldT = 0; this.offBuff('idol'); G.audio.play('smash', { v: .7 }); G.fx.burst(18, this.x, 1.1, this.z, { r: .5, v0: 1, v1: 3.5, life: .5, c: [1.4, 1.1, .5], s: .06, s1: .01, tile: 6 }); G.text(this.x, 2.35, this.z, _t('щит разбит'), { c: '#ffe2a0', s: 16 }); }
  /** Золотой пузырь вокруг героя, как у вожаков со щитом. */
  bubble(dt) { const on = this.b.idol > 0 && this.shield > 0 && !this.dead ? 1 : 0; this.shK = damp(this.shK || 0, on, on ? 7 : 14, dt); this.shHit = Math.max(0, (this.shHit || 0) - dt * 3.5); if (this.shK > .02) this.G.fx.shell(this, { x: this.x, y: this.y + 1.0, z: this.z, w: .74 * (1 + .05 * this.shHit), h: 1.08 * (1 + .03 * this.shHit), a: this.shK * .55, k: this.shHit, seed: 4.2 }); }
  buff(k, t, all = t) { this.b[k] = t; this.bm = this.bm || {}; this.bm[k] = all; this.G.ui?.touch('buffs'); }
  offBuff(k) { if (k === 'venom') return this.purge(); if (k === 'oath') { this.b.oath = 0; this.recalc(); } this.G.ui?.touch('buffs'); }
  /** Отрава колосса: точит жизнь, пока не выйдет. Щит её не пропускает, глоток из фляги смывает сразу. */
  sicken(by, dps) { if (this.dead || this.soul || this.shield > 0 || this.ghost > 0) return; const was = this.b.venom > 0; this.vn = { by, dps, t: was ? this.vn.t : 0 }; this.buff('venom', VENOM.t); if (!was) this.G.text(this.x, 2.35, this.z, _t('отравлен'), { c: '#b6ea5c', s: 18 }); }
  fester(dt) {
    if (!(this.b.venom > 0)) return; const G = this.G, v = this.vn, q = this.b.venom; if (v.by.dead || v.by.gone || !G.foes.includes(v.by)) return this.purge(); /* хозяин пал или остался позади */ const k = Math.min(1, q, (VENOM.t - q) * 5 + .1); this.body.tint(.62, 1.25, .36, .42 * k); G.gfx.lf.add(this.x, 1, this.z, 2.4, [.5, 1.4, .25], .30 * k);
    if (rnd.chance(dt * 22 * k)) { const a = rnd.range(0, TAU), r = rnd.range(.14, .32), up = rnd.chance(.45); G.fx.p({ x: this.x + Math.cos(a) * r, y: this.y + rnd.range(.5, 1.6), z: this.z + Math.sin(a) * r, vy: up ? rnd.range(.3, .8) : -.1, g: up ? 0 : -5, life: rnd.range(.5, .9), c: [.42, .92, .16], s: .035, s1: up ? .07 : .03, tile: up ? 5 : 7, a: .85, add: .4, lit: .5, floor: 1 }); }
    if ((v.t += dt) >= .5) { v.t -= .5; G.hitHero(v.dps * .5, { type: 'poison', dot: true, src: v.by }); }
  }
  purge() { this.vn = null; this.b.venom = 0; this.body?.tint(1, 1, 1, 0); this.G.ui?.touch('buffs'); }

  // ---------- вещи и звёзды ----------
  take(it) { if (this.bag.length >= BAG) return false; this.bag.push(it); it.fresh = true; this.G.ui?.icons?.want([it]); this.G.ui?.touch('bag'); this.G.saveSoon?.(); return true; }
  equip(it, slot) {
    if (!canWear(this, it)) return false; const S = slot || slotFor(this, it), old = this.gear[S], i = this.bag.indexOf(it); if (i < 0) return false; if (it.slot === 'ring') for (const q of [...this.bag, ...this.stash]) delete q.back; if (old) { this.bag[i] = old; if (it.slot === 'ring') old.back = [S, it.id]; } else this.bag.splice(i, 1); this.gear[S] = it; it.fresh = false; this.G.audio.play('equip'); this.dress(); this.G.saveSoon?.(); return true;
  }
  unequip(S) { const it = this.gear[S]; if (!it || this.bag.length >= BAG) return false; delete this.gear[S]; this.bag.push(it); this.G.audio.play('equip'); this.dress(); this.G.saveSoon?.(); return true; }
  /** Сколько боевых навыков герой уже знает. */
  known() { return Object.keys(this.stars).filter(k => this.stars[k] && STARS[k]?.k === 'a').length; }
  /** С какого уровня откроется звезда. Горящая открыта всегда, дары уровня не ждут. */
  gateOf(k) { const S = STARS[k]; return this.rank(k) || !S ? 0 : S.k === 'k' ? PEAK_AT : S.k === 'a' ? SKILL_AT[this.known()] ?? 0 : 0; }
  /** Горит ли рядом хоть одна звезда. */
  beside(k) { return Object.keys(STARS).some(q => this.rank(q) && (STARS[q].link || []).includes(k)) || (STARS[k].link || []).some(q => this.rank(q)); }
  canLearn(k) { const S = STARS[k]; if (!S || !this.sp || this.rank(k) >= S.max) return false; return !!this.rank(k) || this.level >= this.gateOf(k) && this.beside(k); }
  learn(k) { if (!this.canLearn(k)) return false; this.sp--; this.stars[k] = this.rank(k) + 1; const S = STARS[k]; if (S.k === 'a' && this.stars[k] === 1 && !this.bar.includes(k)) { const i = this.bar.indexOf(null); if (i >= 0) this.bar[i] = k; } this.recalc(); this.G.audio.play('star'); this.G.ui?.touch('bar'); this.G.saveSoon?.(); return true; }
  /** Забыть всё и вернуть очки: у наставника в городе. */
  /** Есть ли что возвращать: горит хоть одна звезда или вложено хоть одно очко. */
  spent() { return Object.keys(this.stars).length > 1 || Object.values(this.attr).some(v => v > 0); }
  respec() { let n = 0; this.d.respecs = (this.d.respecs || 0) + 1; for (const k in this.stars) if (k !== 'core') { n += this.stars[k]; } this.sp += n; this.stars = { core: 1 }; this.bar = Array(CELLS).fill(null); /* выбранные облики помнит: они вернутся вместе с третьей ступенью */ let p = 0; for (const k in this.attr) { p += this.attr[k]; this.attr[k] = 0; } this.points += p; this.recalc(); this.G.ui?.touch('bar'); }
}
export { THREE };
