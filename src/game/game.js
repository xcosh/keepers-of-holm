// Игра целиком: время, камера, прицел, взаимодействия, сохранение.
import * as THREE from 'three';
import { Gfx } from '../gfx/renderer.js';
import { Forge } from '../gfx/forge.js';
import { FX } from '../gfx/fx.js';
import { U } from '../gfx/shared.js';
import { HERO as CL } from '../gfx/clips.js';
import { runJobs } from '../gfx/body.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Hero } from './hero.js';
import { Combat, Director } from './combat.js';
import { Loot } from './loot.js';
import { Places, TIDE, FLOORS, mendRun, mendCount } from './places.js';
import { Aid } from './aid.js';
import { Wreck } from './wreck.js';
import { Snares } from './snares.js';
import { Hoard } from './hoard.js';
import { Secrets } from './secret.js';
import { Holm } from './holm.js';
import { Deep } from './deep.js';
import { Soul } from './soul.js';
import { Alarm } from './alarm.js';
import { Warm } from './warm.js';
import { Toll } from './toll.js';
import { Strays } from './stray.js';
import { Hearth } from './hearth.js';
import { Salute } from './salute.js';
import { Watch } from './watch.js';
import { Mentor } from './mentor.js';
import { Idol } from './idol.js';
import { DIFF } from './data.js';
import { isOwnKey, load, putHero, store, taken } from './save.js';
import { TAU, clamp, damp, dampAng, lerp, rnd, hyp, noise2 } from '../core/util.js';

const V = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), YAW0 = Math.PI / 4, DIST0 = 16.5;
/** Расстояние от точки до отрезка на экране. */
const seg = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)); return hyp(x - ax - dx * t, y - ay - dy * t); };

export class Game {
  constructor(canvas) {
    const g = this.gfx = new Gfx(canvas); this.fx = new FX(g); this.audio = new Audio(); this.forge = new Forge(g.r, 512, 16); U.uTexA.value = this.forge.A.texture; U.uTexN.value = this.forge.N.texture; this.CL = CL;
    this.db = load(); this.set = this.db.set; this.ui = null; this.hero = null; this.diff = DIFF.norm; this.place = this.floor = this.town = this.run = this.back = null; this.foes = []; this.live = []; this.loot = []; this.ghosts = []; this.props = []; this.inter = []; this.dir = new Director(this); this.wreck = new Wreck(this); this.snares = []; this.resetCombat(); this.look = null; this.mode = 'title'; this.L = 1;
    this.input = new Input(this, canvas); this.cursor = { x: 0, z: 0, foe: null, inter: null, loot: null }; this.yaw = this.yawT = YAW0; this.dist = this.distT = DIST0; this.eye = { x: 0, y: 0, z: 0 }; this.t = this.vt = 0; this.playing = false; this.busy = false; this.hold = false; this.hurt = 0; this.deadK = 0; this.waterSlow = .75; this.st = {}; this.flowT = this.liveT = 0; this.tick = this.tick.bind(this); this.cpuMs = 0;
    addEventListener('resize', () => { g.resize(); clearTimeout(this.sizeT); this.sizeT = setTimeout(() => this.weigh(), 400); }); this.setQuality(this.set.quality); this.audio.vol = { all: this.set.all, fx: this.set.fx, mus: this.set.mus }; addEventListener('beforeunload', () => this.saveNow()); addEventListener('storage', e => { if (isOwnKey(e.key) && taken()) this.part(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { this.saveNow(); this.ui?.onHide?.(); } this.audio.hush(document.hidden); });
  }
  setQuality(q) { this.set.quality = q; const g = this.gfx; g.auto = true; g.can = q === 'auto'; g.setQuality(g.can ? 'mid' : q); }
  /** Поменялись размер окна или картинка: без таймера видеокарты цену кадра надо узнать заново. */
  weigh() { if (this.place && !this.hold && !this.blind && !this.busy && !document.hidden && !this.ui?.covering && !this.ui?.starting) this.gfx.gauge(() => this.gfx.render(1 / 60, this.vt)); }

  // ---------- герой ----------
  useHero(d) { if (!(d.crystals >= 0)) d.crystals = 0; if (this.hero) { this.deactivate(); if (this.run) this.run.gift = 0; /* прежнему герою её отдаст его собственная запись */ this.endRun(); this.hero.body?.dispose(); if (this.hero.cape) this.gfx.scene.remove(this.hero.cape.mesh); } this.diff = DIFF[d.diff] || DIFF.norm; if (d.run?.due) { (d.owed ||= []).push(...d.run.due); delete d.run.due; } /* раньше награды записывались за походом */ this.hero = new Hero(this, d); if (d.dark && d.lost === undefined) d.lost = 1; /* костёр погас ещё в прежней версии: натиск был проигран */ if (d.sealed) d.dark = 0; /* с тринадцатой сборки печать сразу возвращает и огонь */ this.run = d.run ? mendRun({ ...d.run, t0: this.t - (d.run.time || 0) }, d) : null; if (this.run) { if (this.run.hot && !this.run.bag[FLOORS]) this.dropBag(); else this.bank(); } /* страницу закрыли в пути: герой очнётся уже в Хольме, и кристаллы при нём, если только он не бросил бой */ mendCount(d, this.run); this.oweGift(true); /* ларцы хозяина остались в закрытой странице, а обещанная вещь при герое */ if (this.runOver()) { this.lastRun = this.run; this.run = null; } this.gateTxt(); return this.hero; }
  saveNow() { if (!this.hero || !this.playing || this.parted) return; this.saveT = 0; if (taken()) return this.part(); this.hero.d.siege = this.fireLeft(); putHero(this.hero.save()); }
  /** Героя взяли в другой вкладке: здесь игра останавливается и больше ничего не пишет. */
  part() { if (this.parted) return; this.parted = true; this.input.clear(); this.ui?.parted(); }
  saveSoon() { this.saveT = this.saveT || 1.5; }
  saveSet() { store(); }

  // ---------- время ----------
  start() { this.last = performance.now(); requestAnimationFrame(this.tick); }
  tick(now) { requestAnimationFrame(this.tick); const ms = now - this.last; this.last = now; if (this.hold || this.blind) return; if (this.playing && !this.busy && !this.paused && ms < 1000) { const q = (this.pace0 ||= {})[this.mode === 'dungeon' ? 'low' : 'holm'] ||= { n: 0, t: 0, d: 0, slow: 0 }; q.n++; q.t += ms; q.d += ms * this.gfx.dyn; if (ms > 50) q.slow++; } /* для отзыва автору */ const a = performance.now(), js = this.js || 0; this.frame(this.even(ms) / 1000); this.js = performance.now() - a; this.cpuMs = this.cpuMs * .95 + this.js * .05; this.gfx.adapt(ms, js, this.busy || !this.ui || this.ui.covering); }
  /** Одинокий опоздавший кадр (замер рабочий стол или браузер): герой не прыгает вперёд, а продолжает с того же места. Если кадры долгие всегда, время идёт как есть. */
  even(ms) {
    const P = this.pace_ ||= new Float32Array(16).fill(16.7), S = [...P].sort((a, b) => a - b), typ = S[10]; P[this.paceN = ((this.paceN ?? -1) + 1) % 16] = Math.min(ms, 250);
    return clamp(ms > 30 && ms > typ * 2.4 ? typ * 1.5 : ms, 1, 100);
  }
  get paused() { return !!this.parted || !!this.ui?.modal && this.mode !== 'title' && (this.mode !== 'town' || this.strayN > 0); }
  frame(real) {
    this.vt += real; this.input.turn(real); let k = this.paused ? 0 : 1; if (k && this.stopT > 0) { k = 1 - .86 * this.stopT / (this.stop0 || .05); this.stopT -= real; } /* удар вязнет и плавно отпускает */ if (k && this.slowT > 0) { this.slowT -= real; k *= this.slowK; } const dt = real * k; if (dt > 0) { this.aim(); this.bot?.think?.(dt); const n = Math.max(1, Math.ceil(dt / .034)); for (let i = 0; i < n; i++) this.step(dt / n); } else if (this.paused && !this.parted) this.hero?.rest(real); this.audio.still = this.paused && (!!this.parted || document.hasFocus?.() === false || !!this.ui?.deadw || !!this.ui?.midw); { const most = this.hero?.sewing ? (this.ui?.modal ? 11 : 6) : this.ui?.icons?.hot ? 7 : this.alarm ? 5 : this.raid?.wave === 0 || this.raid?.late ? 7 : 3, t0 = performance.now(); runJobs(this.ui?.modal ? most : clamp(14 - (this.js || 0) + (this.jobMs || 0), 1, most)); this.jobMs = performance.now() - t0; } /* в бою лепка берёт только то время, что осталось от кадра */ this.view(real, dt); this.ui?.update(real, dt); if (this.saveT > 0 && (this.saveT -= real) <= 0) this.saveNow();
  }
  /** Лишний кадр под занавесом: видеокарта успевает собрать шейдеры. */
  warmFrame() { this.view(1 / 60, 1 / 60); }
  step(dt) {
    this.t += dt; const H = this.hero, g = this.grid; if (!g) return; if (H && this.playing) {
      H.update(dt); this.flowT -= dt; if (this.mode !== 'town' || this.strayN > 0) { const i = Math.floor(H.x), j = Math.floor(H.z); if (this.flowT <= 0 || i !== this.fi || j !== this.fj) { this.fi = i; this.fj = j; this.flowT = .3; g.flow(H.x, H.z, 420); } } this.liveT -= dt; if (this.liveT <= 0) { this.liveT = .25; this.sweep(); }
      for (const f of [...this.live]) if (!f.gone) f.update(dt); this.updCombat(dt); this.updLoot(dt); this.updGhosts(dt); this.updPlace(dt); this.updHearth(dt); if (this.mode === 'dungeon' && !H.dead && !this.calm() && (this.tideT = (this.tideT || 0) + dt) > 5) { this.tide(TIDE.sec * this.tideT); this.tideT = 0; }
    } else this.place?.up?.(dt, this);
  }
  updGhosts(dt) { for (const q of [...this.ghosts]) { q.t += dt; const e = q.t >= q.dur; if (e) q.t = q.dur; q.up?.(dt, q); if (e) { q.end?.(); q.done = true; } } this.ghosts = this.ghosts.filter(q => !q.done); for (const q of this.props) { q.t += dt; const k = q.t < 0 ? 0 : q.t < .12 ? q.t / .12 : q.t > q.dur - .25 ? Math.max(0, (q.dur - q.t) / .25) : 1; q.m.visible = k > 0; q.m.scale.set(q.s, q.s * (.02 + .98 * k), q.s); if (q.t > q.dur) { this.gfx.scene.remove(q.m); q.done = true; } } this.props = this.props.filter(q => !q.done); }
  /** Недолгий предмет, вырастающий из пола. */
  prop(geo, mat, x, z, dur, delay = 0, s = 1) { const m = new THREE.Mesh(geo, mat); m.position.set(x, 0, z); m.rotation.y = rnd.range(0, TAU); m.visible = false; m.receiveShadow = true; this.gfx.scene.add(m); this.props.push({ m, t: -delay, dur, s }); }
  /** Кто рядом с героем, тот и живёт; дальние спят без тел. */
  sweep() { const H = this.hero || this.eye, L = []; this.foes = this.foes.filter(f => !f.gone && !(f.dead && !f.body && (f.deadT || 0) > .4)); let hot = 0; for (const f of this.foes) { const d = f.dist = hyp(f.x - H.x, f.z - H.z); if (d < 34 || (f.state === 'fight' && d < 46) || f.boss) { L.push(f); if (f.state === 'fight' && !f.dead && !f.dummy && d < 15) hot++; } else { if (f.body) f.hide(); if (f.hp < f.max) f.mend(); if (f.post) this.backToPost(f, H); } } this.live = L; /* кто далеко, успевает зализать раны */ if (this.place) this.place.foes = this.foes; this.hot = hot; if (hot && document.hasFocus?.() === false) this.onBlur(); const a = this.audio; a.fight = damp(a.fight, hot ? 1 : 0, 1.2, .25); let k = 0; for (const l of this.level.lights) if (l.torch && l.now > .2) k = Math.max(k, 1 - hyp(l.x - H.x, l.z - H.z) / 7); a.fireK = k * .7; }
  stat(k, v) { const s = this.mode === 'dungeon' && this.run?.st; if (s) s[k] = (s[k] || 0) + v; }

  // ---------- прицел ----------
  aim() {
    const C = this.cursor; if (this.bot) return; const I = this.input, cam = this.gfx.cam, w = innerWidth, h = innerHeight, busy = !this.playing || this.ui?.modal || this.busy || this.hero?.dead || this.hero?.soul; V.set(I.x / w * 2 - 1, 1 - I.y / h * 2, .5).unproject(cam).sub(cam.position); if (V.y < -.01) { const k = -cam.position.y / V.y; C.x = cam.position.x + V.x * k; C.z = cam.position.z + V.z * k; } const old = C.foe; C.foe = C.inter = null; if (busy) { C.loot = null; return; } const px = h / (2 * Math.tan(cam.fov * Math.PI / 360));
    const M = this.ui?.map, P = this.place, H = this.hero, near = (x, z) => H && hyp(x - H.x, z - H.z) < 26 && (!M || !P || !!M.known(P, x, z) || this.grid.los(H, { x, z })); /* рядом и уже на карте или на виду */
    const hit = (x, y0, y1, z, r) => { A.set(x, y0, z).project(cam); B.set(x, y1, z).project(cam); if (A.z > 1 || B.z > 1) return 9; /* за спиной камеры */ const d = V.set(x, (y0 + y1) / 2, z).distanceTo(cam.position); return seg(I.x, I.y, (A.x + 1) * w / 2, (1 - A.y) * h / 2, (B.x + 1) * w / 2, (1 - B.y) * h / 2) / (r * px / d + 7); }; let bs = 1;
    if (!I.over) { for (const f of this.live) { if (f.dead || f.gone || f.hidden || f.state === 'tomb' || !f.body || f.dist > 21) continue; const q = hit(f.x, f.y + f.gy + .15, f.y + f.gy + 1.55 * f.scale, f.z, f.r * 1.15) * (f === old ? .72 : 1); if (q < bs) { bs = q; C.foe = f; } } if (!C.foe) { bs = 1; for (const q of this.inter) { if (q.off || !(near(q.x, q.z) || near(q.px ?? q.x, q.pz ?? q.z))) continue; const s = hit(q.px ?? q.x, .1, q.h || 1, q.pz ?? q.z, q.pick || .7); if (s < bs) { bs = s; C.inter = q; } } } }
    if (C.loot?.gone) C.loot = null; const SX = this.place?.secret; if (!C.foe && !I.over && SX?.stands && !C.label) { bs = 1; let b = null; for (const l of SX.stands) { if (l.gone || l.barred || !near(l.x, l.z)) continue; const q = hit(l.x, .1, 1.7, l.z, .5); if (q < bs) { bs = q; b = l; } } if (b) { C.loot = b; C.near = false; } else if (C.loot?.stand) C.loot = null; } if (!C.loot && !C.foe && !I.over) for (const l of this.loot) if (l.kind === 'item' && l.rest && !l.barred && hyp(l.x - C.x, l.z - C.z) < .5) { C.loot = l; C.near = true; break; } C.brk = null; if (!C.foe && !C.inter && !C.loot && !I.over) { bs = 1; for (const b of this.level?.breakables || []) { if (b.deaf || hyp(b.x - C.x, b.z - C.z) > 2.5 || (b.secret ? hyp(b.x - H.x, b.z - H.z) > 5 : !near(b.x, b.z))) continue; const q = hit(b.x, .1, b.h || .85, b.z, b.r); if (q < bs) { bs = q; C.brk = b; } } } if (C.near && C.loot && hyp(C.loot.x - C.x, C.loot.z - C.z) > .6 && !C.label) { C.loot = null; C.near = false; }
  }
  /** Ближайшее, с чем можно что-то сделать клавишей. */
  nearest() { const H = this.hero; let b = null, bs = 1e9; if (!H || H.dead || H.soul) return null; for (const q of this.inter) { if (q.off) continue; const d = hyp(q.x - H.x, q.z - H.z); if (d < (q.r || 1.3) + .5 && d < bs) { bs = d; b = q; } } if (b) return b; for (const l of this.loot) if (l.kind === 'item' && l.rest && !l.barred) { const d = hyp(l.x - H.x, l.z - H.z); if (d < 1.7 && d < bs) { bs = d; b = l; } } return b; }
  useNear() { const q = this.nearest(); if (!q) return; if (q.kind) { q.skip = false; this.pick(q); } else this.interact(q); }
  interact(q) { if (this.busy || q.off) return; const H = this.hero; this.used = q; H.goal = null; H.yaw = Math.atan2((q.px ?? q.x) - H.x, (q.pz ?? q.z) - H.z); q.act?.(q, this); }

  // ---------- камера ----------
  turn(d) { this.yawT += d; } zoom(d) { this.distT = clamp(this.distT + d, 9.5, 21); }
  /** Home: и поворот, и расстояние как в начале. */
  resetCam() { this.resetYaw(); this.distT = DIST0; }
  resetYaw() { this.yawT = this.yaw + Math.atan2(Math.sin(YAW0 - this.yaw), Math.cos(YAW0 - this.yaw)); }
  /** Взгляд тянется к боссу, чтобы тот помещался в кадр вместе с головой: сильнее, пока он просыпается, и чуть-чуть в бою. */
  regard(real) {
    const q = this.gaze ||= { x: 0, z: 0, h: 0, d: 0, a: [0, 0, 0, 0] }, B = this.boss, H = this.hero, t = [0, 0, 0, 0]; let k = 1.8;
    if (B?.body && !H.dead && !(B.dead && B.deadT > 2.4) && (B.awake || B.see)) {
      const show = B.act?.id === 'roar', dx = B.x - H.x, dz = B.z - H.z, l = hyp(dx, dz) || 1, up = clamp(.5 - (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / 5), w = B.awake ? 1 : clamp((18.5 - l) / 5) /* спящий открывается взгляду постепенно, пока герой подходит */, m = show ? Math.min(.54 * l, 6.2) : B.awake ? clamp(.36 * (l - 2), 0, 2.2) /* рядом с боссом камера стоит, чтобы не раскачиваться от его прыжков */ : Math.min(.42 * l, 4.4) * w;
      t[0] = dx / l * m; t[1] = dz / l * m; t[2] = (show ? 2.1 : 1.1) * up * w; t[3] = (show ? 4.8 : B.awake ? 3.2 : 4.4) * w; if (show) k = 4.2;
    }
    const fell = H.dead && !H.soul && H.down && H.body?.joint('spine', this._fell ||= {}); if (fell) { t[0] = clamp(fell.x - H.x, -2.5, 2.5); t[1] = clamp(fell.z - H.z, -2.5, 2.5); t[2] = -.5; t[3] = -2.4; k = 1.5; } /* герой пал: взгляд тихо опускается к нему */
    const a = q.a; for (let i = 0; i < 4; i++) a[i] = damp(a[i], t[i], k, real); /* два сглаживания подряд: трогается и встаёт мягко */ q.x = damp(q.x, a[0], k, real); q.z = damp(q.z, a[1], k, real); q.h = damp(q.h, a[2], k, real); q.d = damp(q.d, a[3], k, real); return q;
  }
  view(real, dt) {
    const g = this.gfx, cam = g.cam, H = this.hero, e = this.eye, P = this.place, title = this.mode === 'title' || !H?.body; let y, d, p, hx, hz;
    if (title) { const c = P?.view || { x: e.x, z: e.z, yaw: .9, d: 20, p: .55, y: 1 }; y = c.yaw + Math.sin(this.vt * .05) * .35; d = c.d; p = c.p; hx = c.x; hz = c.z; cam.position.set(hx + Math.sin(y) * Math.cos(p) * d, Math.sin(p) * d + c.y, hz + Math.cos(y) * Math.cos(p) * d); cam.lookAt(hx, c.y, hz); this.yaw = y; this.yawT = y; }
    else {
      this.yaw = damp(this.yaw, this.yawT, 13, real); const q = this.regard(real); this.dist = damp(this.dist, this.distT, 5, real); const lx = clamp(H.vx * .10, -.8, .8), lz = clamp(H.vz * .10, -.8, .8), f = 8; e.x = damp(e.x, H.x + lx, f, real); e.z = damp(e.z, H.z + lz, f, real); e.y = damp(e.y, H.y * .35, 8, real); this.shk = Math.max(0, this.shk - real * 1.9); const s = this.shk * this.shk * .55, n = this.vt * 19; hx = e.x + q.x; hz = e.z + q.z; y = this.yaw; d = this.dist + q.d; p = lerp(.80, .98, (d - 9.5) / 12) - q.h * .03; const sx = (noise2(n, 1) - .5) * s, sy = (noise2(n, 9) - .5) * s, sz = (noise2(n, 17) - .5) * s;
      this.panK = damp(this.panK || 0, this.ui?.shift || 0, 6, real); d = lerp(d, Math.min(d, 11), this.panK); p = lerp(p, .74, this.panK); const w = this.panK * d * .20 * Math.min(1.25, cam.aspect / 1.6), rx = Math.cos(y) * w, rz = -Math.sin(y) * w;
      cam.position.set(hx + rx + Math.sin(y) * Math.cos(p) * d + sx, Math.sin(p) * d + e.y + q.h + sy, hz + rz + Math.cos(y) * Math.cos(p) * d + sz); cam.lookAt(hx + rx + sx * .5, .7 + e.y + q.h + sy * .5, hz + rz + sz * .5);
    }
    const fx = title ? hx : H.x, fz = title ? hz : H.z; U.uCamG.value.set(Math.sin(y), Math.cos(y)); U.uHero.value.set(fx, 0, fz, title ? 0 : 1); U.uWallCut.value.x = title ? 0 : 1; const vl = this.fx.veil = P?.level?.veil || null; if (vl) vl.update(y, real); this.silh(y, title); const k = g.key, K = P?.key?.p ? P.key : KEY; k.position.set(fx + K.p[0], K.p[1], fz + K.p[2]); k.target.position.set(fx, 0, fz); k.angle = K.ang; k.penumbra = K.pen ?? 1; k.intensity = K.i * (P?.kind === 'town' ? 1 - .55 * this.dark : 1); k.color.setRGB(...K.c); k.shadow.camera.near = K.near; k.shadow.camera.far = K.far;
    const L = g.lf; L.hero.x = fx; L.hero.z = fz; L.hero.i = title ? 0 : (P?.heroI ?? 1) * (1 - .35 * this.dark); const pu = U.uPush.value; pu[0].set(fx, fz, .62, title ? 0 : 1); let i = 1; for (const f of this.live) { if (i > 5) break; if (!f.dead && f.dist < 12 && f.body) pu[i++].set(f.x, f.z, .6 * f.scale, 1); } for (; i < 6; i++) pu[i].w = 0;
    this.hurt = Math.max(0, this.hurt - real * 1.5); const low = H && !H.dead && !H.soul && this.playing && H.hp < H.s.maxHp * .3 ? (.30 + .16 * Math.sin(this.vt * 5.2)) * (1 - H.hp / H.s.maxHp / .3) + .12 : 0; g.post.hurt = clamp(Math.max(this.hurt, low)); const dk = H?.dead ? (this.rite ? .5 : 1) /* пока видно, что стало с добычей, краски не гаснут до конца */ : H?.soul ? .95 - .15 * clamp(H.soul.t / H.soul.T) : 0; this.deadK = damp(this.deadK, dk, dk ? 1.6 : 4, real); g.post.dead = this.deadK * .85; const a = this.audio; a.ear.x = fx; a.ear.z = fz; a.yaw = y; if (low && this.vt - (this.beat || 0) > 1.05) { this.beat = this.vt; a.play('heart', { v: .5 }); }
    this.fx.update(dt, cam); L.update(real, this.vt, fx, fz, title && P?.kind !== 'town' ? null : this.grid || null); g.render(real, this.vt);
  }

  // ---------- гибель ----------
  onDeath(o) { const P = this.place, b = this.boss; this.slowmo(.45, 1.1); this.audio.play('dead'); if (P?.kind !== 'town' && !this.calm(P)) this.tide(TIDE.death); /* натиск крепнет от гибели внизу; в Хольме и так есть что терять */ const r = this.run, lost = this.raid ? null : this.loseBag(), toll = this.raid ? this.raid.prey : this.rob(o?.src); this.farewell(toll, lost); if (r && P?.kind === 'boss' && b?.awake && !b.dead) r.fell = (r.fell || 0) + 1; if (r && P?.kind === 'floor' && !this.raid) r.falls[P.n] = (r.falls[P.n] || 0) + 1; this.input.clear(); const s = o?.src; this.ui?.death(s ? (s.name || s.d?.name) : null, false, lost, toll); this.saveSoon(); if (this.boss?.endDark) this.boss.endDark(false); }
  /** Игрок ушёл в другое окно. Игра ждёт его, если идёт отсчёт, натиск или рядом враги; если враг подошёл позже, её остановит sweep. */
  onBlur() { if (this.playing && !this.busy && this.mode !== 'title' && !this.bot && (this.hot || this.alarm || this.raid) && !this.ui?.modal) this.ui?.pause(); }
}
/** Кого заслонили колонны и арки: им включаем силуэт. */
Game.prototype.silh = function (yaw, title) {
  const O = this.level?.occ, H = this.hero, on = !title && O && this.mode !== 'town', sx = Math.sin(yaw), sz = Math.cos(yaw), L = on ? O.filter(o => Math.abs(o.x - H.x) < 15 && Math.abs(o.z - H.z) < 15) : 0;
  const hid = (x, z, r) => { for (const o of L) { const dx = x - o.x, dz = z - o.z, a = -(dx * sx + dz * sz), b = Math.abs(dx * sz - dz * sx); if (a > -.2 && a < o.h * .95 + .6 && b < o.r + r + .35) return true; } return false; };
  const B = this.boss, cov = f => { if (!f?.body || f.dead || f.fade < .3) return false; const dx = H.x - f.x, dz = H.z - f.z, a = -(dx * sx + dz * sz); return a > .4 && a < 2 * f.scale && Math.abs(dx * sz - dz * sx) < .68 * f.scale; }; /* босс встал перед камерой: героя видно сквозь него */
  if (H?.body?.sil) { const c = !title && !H.dead && !!B && (cov(B) || !!B.copies?.some(cov)), s = H.body.sil; s.visible = c || (!!on && !H.dead && hid(H.x, H.z, .4)); s.renderOrder = c ? 3 : 1; /* поверх босса, но под колоннами как раньше */ } for (const f of this.live) if (f.body?.sil) f.body.sil.visible = !!on && !f.dead && f.dist < 16 && hid(f.x, f.z, f.r);
};
const KEY = { p: [.8, 8.2, -.6], ang: .80, i: 1.5, c: [.80, .88, 1], near: 2, far: 16 };
// Части игры складываются в один класс. Два одинаковых имени тихо затёрли бы друг друга, поэтому такая сборка не запустится.
for (const part of [Aid, Combat, Snares, Hoard, Secrets, Loot, Places, Holm, Deep, Soul, Alarm, Warm, Strays, Toll, Hearth, Salute, Watch, Mentor, Idol]) for (const k in part) { if (Object.hasOwn(Game.prototype, k)) throw new Error('имя занято дважды: ' + k); Game.prototype[k] = part[k]; }
