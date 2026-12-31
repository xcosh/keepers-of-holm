// Облачение боссов: ткани, ореолы и мелкие вещи, которые живут рядом с телом и помогают читать приёмы.
import * as THREE from 'three';
import { charMaterial } from '../gfx/materials.js';
import { Sheet, Locks } from '../gfx/drape.js';
import * as LD from '../gfx/lords.js';
import { propMaterial } from './combat.js';
import { TAU, clamp, damp, lerp, rnd, hyp } from '../core/util.js';
import { WY } from '../world/water.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q2 = new THREE.Quaternion(), _m2 = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
const place = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
/** Двусторонний материал ткани: вспышки, растворение и окраска — общие с телом. */
const clothMat = B => { let m = B.mat.userData.cloth; if (!m) { m = B.mat.userData.cloth = charMaterial({ share: B.u }); m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide; } return m; };
const cache = new Map(), once = (k, f) => { let g = cache.get(k); if (!g) { if (cache.size > 24) { for (const o of cache.values()) o.dispose(); cache.clear(); } cache.set(k, g = f()); } return g; };

/** Общая часть: ткани в сцене, видимость и тени вместе с телом. */
class Regalia {
  constructor(b, parts) { this.b = b; this.B = b.body; this.parts = parts; for (const p of parts) b.G.gfx.scene.add(p.mesh); this.t = rnd.range(0, 9); }
  update(dt) { const B = this.B, show = B.group.visible, sh = B.u.uDis.value < .3; for (const p of this.parts) { p.mesh.visible = show; p.mesh.castShadow = sh; p.update(dt, B); } this.t += dt; }
  spend() { /* приём забрал украшения */ }
  end() { for (const p of this.parts) { p.mesh.removeFromParent(); p.mesh.geometry.dispose(); } this.parts = []; }
}

// ---------- Ильва ----------
/** Дорожка слезы по щеке, в мерках головы: от нижнего века к подбородку. */
const CHEEK = [[.0300, 1.7285, .0850], [.0318, 1.7140, .0852], [.0338, 1.7040, .0835], [.0340, 1.6940, .0795], [.0322, 1.6840, .0768], [.0292, 1.6740, .0728], [.0262, 1.6640, .0715], [.0225, 1.6540, .0690], [.0190, 1.6460, .0640]];
const LIFT = { tears: 1, cups: 1, drink: .85, dark: 1, scream: .75, wisps: .55, rage: 1, roar: .8 }, DROPS = 7;
class Weeper extends Regalia {
  constructor(b) {
    const B = b.body, e = b.color, M = clothMat(B), g = LD.gownOf(e), h = LD.hairOf(e), s = LD.sleevesOf(e, B.rig.J), v = LD.overskirtOf(e); const gown = new Sheet(g.roots, g.n, g.o, g.look, M, g.op), hair = new Locks(h.roots, h.n, h.o, h.look, M), sl = new Sheet(s.roots, s.n, s.o, s.look, M, s.op), over = new Sheet(v.roots, v.n, v.o, v.look, M, v.op); super(b, [gown, over, hair, sl]); this.gown = gown; this.over = over; for (const k of ['chest', 'pelvis', 'head']) B.attach(once('ag' + k + e, () => LD.jewelGeo(k, e)), k, new THREE.Matrix4()); this.hair = hair; this.sl = sl;
    this.halo = B.attach(once('halo' + e, () => LD.haloGeo(e)), 'head', place(0, 1.800, -.105, -.34)); this.h0 = this.halo.bind.clone(); this.hk = 1; this.up = 0; this.drops = []; if (!b.copy) for (let i = 0; i < DROPS; i++) { const m = new THREE.Mesh(once('tear' + e, () => LD.tearGeo(e)), propMaterial()); m.frustumCulled = false; b.G.gfx.scene.add(m); this.drops.push({ m, k: 0, a: i / DROPS * TAU, on: 1 }); }
    this.cry = b.copy ? null : B.attach(once('tear' + e, () => LD.tearGeo(e)), 'head', new THREE.Matrix4().makeScale(0, 0, 0)); this.wt = 1.2; this.eye = 1; this.p = {};
  }
  /** Раз в пару секунд одна слеза набухает под глазом, скатывается по щеке, падает и оставляет на полу круг света. */
  weep(dt) {
    const c = this.cry, b = this.b, G = b.G, T = 1.35; if (!c) return; if (b.dead || b.dark || b.fade < .9 || b.dist > 20 || !this.B.group.visible) { this.wt = Math.max(this.wt, .3); c.bind.makeScale(0, 0, 0); return; } this.wt -= dt; if (this.wt > 0) return;
    const q = clamp(-this.wt / T), s = clamp(q * 5), u = clamp((q - .18) / .82) ** 1.7 * (CHEEK.length - 1), i = Math.min(CHEEK.length - 2, Math.floor(u)), k = u - i, A = CHEEK[i], D = CHEEK[i + 1], x = lerp(A[0], D[0], k) * this.eye, y = lerp(A[1], D[1], k), z = lerp(A[2], D[2], k);
    if (q < 1) { c.bind.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(-.12, 0, -.22 * this.eye * clamp(u - 2))), _s.set(.075 * s, (.060 + .035 * clamp(u)) * s, .055 * s)); return; }
    c.bind.makeScale(0, 0, 0); this.wt = b.phase > 1 ? rnd.range(.5, 1.3) : rnd.range(1.4, 2.8); this.eye = rnd.chance(.7) ? -this.eye : this.eye; const S = b.scale, p = this.B.rig.toWorld('head', x, y, z, this.p), e = b.color.map(v => v * .8 + .35), at = G.place, t = Math.sqrt(2 * Math.max(.05, p.y - b.y - 1.12 * S) / 9.8), o = { c: e, a: 1, a1: 1, tile: 3, mode: 1 };
    G.fx.p({ ...o, x: p.x, y: p.y, z: p.z, vx: Math.sin(b.yaw) * .25, vy: -.01, vz: Math.cos(b.yaw) * .25, g: -9.8, life: t, s: .055 });
    G.after(t, () => { // упала на платье и стекает к подолу
      if (G.place !== at || b.dead) return; const w = b.yaw + rnd.range(-.35, .35), i = Math.sin(w), k = Math.cos(w), L = .62, r = .74 * S, X = b.x + i * r, Z = b.z + k * r, wet = G.grid.wet(X, Z), fy = wet ? WY : 0; G.fx.p({ ...o, x: b.x + i * .20 * S, y: b.y + 1.02 * S, z: b.z + k * .20 * S, vx: i * .54 * S / L, vy: -1.02 * S / L, vz: k * .54 * S / L, life: L, s: .060 });
      G.after(L, () => { if (G.place !== at) return; if (wet) G.level?.life?.splash(X, Z, .5); else G.fx.decal({ x: X, z: Z, s: .36, tile: 5, c: e, a: .8, life: 1.0, grow: .12, gt: .6, add: 1, self: 1 }); G.fx.burst(5, X, fy + .03, Z, { v0: .3, v1: 1, up: 1.2, r: .02, c: e, life: .35, s: .025, s1: .005, tile: 0, g: -5 }); G.audio.play('drip', { x: X, z: Z, v: .30 }); });
    });
  }
  /** Слёзы улетели в приём и вернутся через t секунд. */
  spend(t) { this.gone = t; }
  update(dt) {
    const b = this.b, G = b.G, a = b.act, k = b.dead ? 1 : a ? (LIFT[a.id] || 0) * clamp(a.k * 4) * clamp((1 - a.k) * 5) : 0; this.up = damp(this.up, k, k > this.up ? 4.5 : 2.2, dt); this.hair.lift = Math.max(this.up, b.phase > 1 ? .22 : 0); this.gown.lift = this.up * .55; this.over.lift = this.up * .70; this.sl.lift = this.up * .8;
    this.hk = damp(this.hk, 1 + .30 * this.up + (b.phase > 1 ? .22 : 0), 5, dt); this.halo.bind.copy(this.h0).multiply(_m.makeScale(this.hk, this.hk, 1)); super.update(dt); this.weep(dt); if (!this.drops.length) return;
    // слёзы кружат вокруг неё; во тьме и после удара гаснут
    const S = b.scale, show = (this.gone = Math.max(0, (this.gone || 0) - dt)) <= 0 && b.awake && b.fade > .5 && !b.dead && !b.dark && this.B.group.visible; for (const d of this.drops) { d.k = damp(d.k, show ? d.on : 0, 5, dt); d.a += dt * (.55 + .5 * this.up); const q = d.a, r = (.66 + .06 * Math.sin(this.t * .9 + q * 2)) * S, y = (1.05 + .22 * Math.sin(q * 2 + this.t * .7) + .75 * this.up) * S + b.y; d.m.visible = d.k > .02; if (!d.m.visible) continue; d.m.position.set(b.x + Math.sin(q) * r, y, b.z + Math.cos(q) * r); d.m.scale.setScalar(d.k * S * .92); d.m.rotation.set(.25 * Math.sin(this.t + q), q, 0); }
    if (b.dist < 22 && !b.dead && b.fade > .5) { this.mist = (this.mist || 0) + dt * (5 + hyp(b.vx, b.vz) * 3); while (this.mist > 1) { this.mist--; const q = rnd.range(0, TAU), r = rnd.range(.5, 1.15) * S * .62; G.fx.p({ x: b.x + Math.sin(q) * r, y: .16, z: b.z + Math.cos(q) * r, vx: Math.sin(q) * .25, vy: .10, vz: Math.cos(q) * .25, life: rnd.range(1.2, 2.2), c: b.color.map(v => .05 + v * .16), s: .30, s1: .75, tile: 1, a: .20, lit: .3, spin: .4 }); } }
  }
  end() { super.end(); for (const d of this.drops) d.m.removeFromParent(); this.drops = []; }
}

// ---------- Вальгрим ----------
class King extends Regalia {
  constructor(b) {
    const B = b.body, e = b.color, c = LD.capeOf(), cape = new Sheet(c.roots, c.n, c.o, c.look, clothMat(B), c.op); super(b, [cape]); this.cape = cape; const J = B.rig.J, I = new THREE.Matrix4();
    B.attach(once('crown' + e, () => LD.crownGeo(e)), 'head', place(0, 1.703, .032, -.12, 0, 0, .93)); this.pl = []; for (const [S, k] of [['L', 1], ['R', -1]]) this.pl.push(B.attach(once('pld' + S, () => LD.pauldronGeo(k)), 'uarm' + S, new THREE.Matrix4().makeTranslation(k * (J.uarmL[0] - .012), J.uarmL[1] + .022, 0))); B.attach(once('swords', () => LD.backSwordsGeo()), 'chest', I); this.fl = 0; this.sp = 0; this.p = {}; this.q = {};
  }
  update(dt) {
    super.update(dt); const b = this.b, G = b.G, r = this.B.rig, S = b.scale, M = this.B.skel.data;
    // наплечник поворачивается за рукой только наполовину, иначе при замахе видна изнанка
    if (!r.rag) for (const a of this.pl) { _m.fromArray(M, r.id.chest * 16).decompose(_v, _q, _s); _m.fromArray(M, a.bone * 16).decompose(_v2, _q2, _s); const j = r.rest[a.bone]; _v.set(...j).applyMatrix4(_m); _q.slerp(_q2, .42); _m.compose(_v, _q, ONE).multiply(_m2.makeTranslation(-j[0], -j[1], -j[2])); a.m.matrix.multiplyMatrices(_m, a.bind); a.m.matrixWorldNeedsUpdate = true; }
    if (b.dead || b.dist > 20 || !b.awake) return; const c = b.color, hot = c.map(v => v * .8 + .5);
    // призрачный огонь в короне и на клинке
    this.fl += dt * (b.phase > 1 ? 46 : 28); while (this.fl > 1) { this.fl--; const a = rnd.range(0, TAU), q = rnd.range(0, .075); r.toWorld('head', Math.cos(a) * q, 1.755 + rnd.range(0, .06), .030 + Math.sin(a) * q, this.p); G.fx.p({ ...this.p, vx: rnd.range(-.15, .15) - b.vx * .2, vy: rnd.range(.8, 1.7), vz: rnd.range(-.15, .15) - b.vz * .2, life: rnd.range(.35, .7), c: hot, c1: c, s: .20 * S * .5, s1: .02, tile: 0, a: .8, drag: .6 }); }
    if (b.wp) { const sw = b.act && b.act.trail && b.act.k > b.act.trail[0] && b.act.k < b.act.trail[1]; this.sp += dt * (sw ? 110 : b.phase > 1 ? 34 : 14); while (this.sp > 1) { this.sp--; this.B.weaponPoint(b.wp, 0, rnd.range(.25, 1.38), 0, this.q); G.fx.p({ ...this.q, vx: rnd.range(-.2, .2), vy: rnd.range(.3, 1.1), vz: rnd.range(-.2, .2), life: rnd.range(.3, .65), c: hot, c1: c, s: .13 * S * .5, s1: .01, tile: 0, a: .7, drag: 1 }); }
      this.B.weaponPoint(b.wp, 0, 1.40, 0, this.q); if (this.q.y < .16 && hyp(b.vx, b.vz) > .6) { if (rnd.chance(dt * 40)) G.fx.p({ x: this.q.x, y: .06, z: this.q.z, vx: rnd.range(-1.2, 1.2) - b.vx * .3, vy: rnd.range(.8, 2.4), vz: rnd.range(-1.2, 1.2) - b.vz * .3, g: -7, life: .4, c: [2, 1.2, .5], s: .035, s1: .01, tile: 6 }); } }
  }
}

// ---------- Гнилой колосс ----------
class Colossus extends Regalia {
  constructor(b) {
    const w = LD.ragsOf(); super(b, [new Sheet(w.roots, w.n, w.o, w.look, clothMat(b.body), w.op)]); const B = b.body, J = B.rig.J, I = new THREE.Matrix4(), step = B.rig.onStep; B.attach(once('graves', () => LD.gravesGeo()), 'chest', I); this.back = LD.BACK.map((q, i) => ({ q, a: B.attach(once('back' + i, () => LD.backGeo(i)), 'chest', new THREE.Matrix4()), k: 1 })); B.attach(once('fist', () => LD.fistGeo(J)), 'farmR', I); B.attach(once('coffin', () => LD.coffinGeo(J)), 'farmL', I); for (const S of ['L', 'R']) { const [u, t] = LD.seamsOf(J, S); B.attach(once('su' + S, () => LD.seamGeo(u)), 'uarm' + S, I); B.attach(once('st' + S, () => LD.seamGeo(t)), 'thigh' + S, I); } this.p = {}; this.ac = 0;
    B.rig.onStep = (s, x, z, run) => { step(s, x, z, run); if (b.dist < 16) for (let i = 0; i < 5; i++) { B.rig.toWorld('chest', rnd.range(-.34, .34), rnd.range(1.45, 1.75), rnd.range(-.42, .05), this.p); b.G.fx.p({ ...this.p, vx: rnd.range(-.4, .4), vy: rnd.range(-.2, .4), vz: rnd.range(-.4, .4), g: -9, life: 1.1, c: [.20, .15, .10], s: rnd.range(.04, .09), tile: 8, add: 0, lit: 1, spin: 8, floor: 1 }); } };
  }
  update(dt) {
    super.update(dt); const b = this.b, G = b.G, r = this.B.rig, S = b.scale, p = this.p; for (const [i, t] of this.back.entries()) { const k = Math.max(0, b.tombs[i]); if (k === t.k) continue; t.k = k; const s = k * (2 - k), [x, y, z] = t.q; t.a.m.visible = s > .01; t.a.bind.makeScale(s, s, s).setPosition(x * (1 - s), y * (1 - s), z * (1 - s)); } b.act?.held?.pose(); if (b.dead || b.dist > 20) return; r.toWorld('chest', .415, 1.985, -.26, p); const f = .85 + .15 * Math.sin(this.t * 9) * Math.sin(this.t * 5.3); G.gfx.lf.add(p.x, p.y, p.z, 4.2, [1.5, .72, .22], .55 * f, .3); this.ac += dt * (b.phase > 1 ? 16 : 7);
    while (this.ac > 1) { this.ac--; r.toWorld('spine', rnd.range(-.08, .08), 1.12 + rnd.range(-.08, .08), .27, p); G.fx.p({ ...p, vx: Math.sin(b.yaw) * .4 + rnd.range(-.2, .2), vy: rnd.range(.3, 1), vz: Math.cos(b.yaw) * .4 + rnd.range(-.2, .2), life: rnd.range(.8, 1.6), c: b.color, s: .07 * S * .6, s1: .01, tile: 0, a: .8, drag: .8 }); }
  }
}

const KIND = { weeper: Weeper, king: King, colossus: Colossus };
export const dress = b => (KIND[b.kind || b.type] ? new KIND[b.kind || b.type](b) : null);
void [_q, _e, _v, _s, lerp];
