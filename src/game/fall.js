// Как падает герой: поставленное движение вместо тряпичной куклы. Удар в спину роняет на колени, а потом ничком,
// удар в грудь отбрасывает на спину. Тело ложится туда, где есть место; меч выскальзывает из руки.
import * as THREE from 'three';
import { FALL } from '../gfx/falls.js';
import { propMaterial } from './combat.js';
import { WY } from '../world/water.js';
import { clamp, damp, lerp, rnd, smooth, angDiff } from '../core/util.js';

/** Сколько места в эту сторону: тело вытягивается на полтора метра. Сухой не падает в пруд, если можно иначе. */
const REACH = [.5, .9, 1.25, 1.55];
const room = (g, x, z, a) => { let n = 0; const w = g.wet(x, z); for (const r of REACH) { const X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r; if (!g.free(X, Z, .27)) return n; if (g.wet(X, Z) !== w) return n; n++; } for (const r of [.95, 1.3]) for (const e of [-.62, .62]) if (g.free(x + Math.sin(a) * r + Math.cos(a) * e, z + Math.cos(a) * r - Math.sin(a) * e, .12)) n += .25; return n; }; // руки лежат в стороны, им тоже нужно место
/** Куда ляжет голова: по удару, а если там стена — в ближайшую свободную сторону. */
function heading(g, x, z, a) { let best = a, bn = -9; for (let i = 0; i < 25; i++) { const d = Math.ceil(i / 2) * .262, h = a + (i % 2 ? d : -d), n = room(g, x, z, h) - d * .12; if (n > bn + .001) { bn = n; best = h; } if (!i && n > REACH.length + .9) break; } return best; }

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
/** Куда ляжет клинок длины L от точки e: сперва как упал, потом в обе стороны, пока он не окажется на полу весь — не в стене, не над провалом и не под телом. face — куда головой лежит тело, c — его середина. */
const TURN = [0, .35, -.35, .70, -.70, 1.10, -1.10, 1.55, -1.55, 2.05, -2.05, 2.6, -2.6, 3.14];
function rest(g, e, a, L, c, face) {
  const u = Math.sin(face), w = Math.cos(face); let best = a, bn = -99;
  for (const t of TURN) {
    const X = Math.sin(a + t), Z = Math.cos(a + t); let n = 0;
    for (let k = 1; k <= 6; k++) { const x = e.x + X * L * k / 6, z = e.z + Z * L * k / 6, dx = x - c.x, dz = z - c.z, s = clamp(dx * u + dz * w, -.95, .95); if (!g.bare(x, z, .02)) n -= 3; else if (Math.hypot(dx - u * s, dz - w * s) < .24) n -= 1; }
    if (n > bn) { bn = n; best = a + t; } if (!n) break;
  }
  return best;
}
/** Рука разжалась: клинок ложится на пол там, где выпал, и чуть проскальзывает. Под падающее ничком тело он не попадает: отлетает вправо (side) и ложится наискось. */
function slip(G, body, att, slide, side, face, at) {
  const a = att.m; body.group.updateMatrixWorld(true); a.matrixWorld.decompose(_p, _q, _s); body.detach(att); const m = new THREE.Mesh(att.geo, propMaterial()), p0 = _p.clone(), q0 = _q.clone(); m.castShadow = true; m.position.copy(p0); m.quaternion.copy(q0); m.scale.copy(_s); G.gfx.scene.add(m);
  const d = new THREE.Vector3(0, 1, 0).applyQuaternion(q0); d.y = 0; if (d.lengthSq() < .02) d.set(Math.sin(body.rig.w.yaw), 0, Math.cos(body.rig.w.yaw)); d.normalize(); const g = G.grid, b = body.joint('pelvis', {}), e = { x: at.x, z: at.z }, go = (dx, dz, L) => { for (let s = 0; s < L; s += .08) { const h = Math.min(.08, L - s), x = e.x + dx * h, z = e.z + dz * h; if (!g.bare(x, z, .06) && g.bare(e.x, e.z, .06)) return; e.x = x; e.z = z; } }, far = side ? Math.max(slide, .60 - (p0.x - b.x) * side[0] - (p0.z - b.z) * side[1]) : slide; if (side) d.set(side[0] * .6 + side[1] * .8, 0, side[1] * .6 - side[0] * .8); const [mx, mz] = side || [d.x, d.z];
  const hx = p0.x - e.x, hz = p0.z - e.z, hl = Math.hypot(hx, hz) || 1; go(hx / hl, hz / hl, hl); go(mx, mz, far); // от ног к руке, а оттуда в сторону — только пока под рукоятью пол: рука могла оказаться и в стене
  if (!att.geo.boundingBox) att.geo.computeBoundingBox(); const a1 = rest(g, e, Math.atan2(d.x, d.z), att.geo.boundingBox.max.y * _s.y, b, face); d.set(Math.sin(a1), 0, Math.cos(a1)); const fl = G.grid.floorY(e.x, e.z), y1 = Math.max(fl, -2) + .05, q1 = new THREE.Quaternion().setFromUnitVectors(Y, d).multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2)), T = clamp(Math.sqrt(Math.max(.05, p0.y - y1) * 2 / 13), .12, .5), j = { m, t: 0, vx: 0, vy: 0, vz: 0, ax: Y.clone(), w: 0, rest: true, hero: true }; G.junk.push(j); let hit = false;
  G.ghosts.push({ t: 0, dur: T + .22, up: (dt, o) => { const k = Math.min(1, o.t / T), b = o.t > T ? Math.sin((o.t - T) / .22 * Math.PI) * .03 : 0; m.position.set(lerp(p0.x, e.x, k), lerp(p0.y, y1, k * k) + b, lerp(p0.z, e.z, k)); m.quaternion.slerpQuaternions(q0, q1, k * k); if (k >= 1 && !hit) { hit = true; if (fl < -.1) G.level?.life?.splash(e.x, e.z, .5); else { G.audio.play('clang', { x: e.x, z: e.z, v: .5 }); G.fx.burst(5, e.x + d.x * .5, .06, e.z + d.z * .5, { v0: .5, v1: 1.8, up: .5, life: .3, c: [1.6, 1.1, .5], s: .025, s1: .005, tile: 3, g: -7 }); } } }, end: () => { m.position.set(e.x, y1, e.z); m.quaternion.copy(q1); } });
}

/** Одно падение. Живёт отдельно от героя: во время натиска тело остаётся лежать, а душа уходит. */
export class Fall {
  constructor(G, H, o = {}) {
    const d = o.dir || [0, 0], push = Math.hypot(d[0], d[1]) > .1, a = push ? Math.atan2(d[0], d[1]) : H.yaw + rnd.range(-.4, .4), h = heading(G.grid, H.x, H.z, a), back = push && Math.abs(angDiff(H.yaw, h)) > Math.PI / 2;
    this.G = G; this.body = H.body; this.sw = H.sw; this.clip = back ? FALL.supine : FALL.prone; this.back = back; this.t = push || back ? 0 : .16; /* от яда и огня оседают без толчка */ this.y0 = H.yaw; this.turn = angDiff(H.yaw, back ? h + Math.PI : h); this.dx = Math.sin(h); this.dz = Math.cos(h); this.v = push ? back ? 1.2 : 1.3 : .3; this.vy = 0; this.ev = 0; this.g = this.h = H.gy || 0; this.rp = 1.4; if (H.cape) H.cape.fallen = back ? 2 : 1;
    this.evs = back ? [[.66, () => this.thud(.55, 'pelvis')], [.84, () => this.thud(1, 'chest')], [.87, () => this.drop(.25)]] : [[.59, () => this.thud(.6, 'shinL')], [1.02, () => this.drop(.12, [-this.dz, this.dx])], [1.68, () => this.thud(1, 'chest')]];
    H.body.rig.play(this.clip, this.clip.dur, { blend: .10, from: this.t / this.clip.dur });
  }
  /** Тело улеглось и лежит. */
  get still() { return this.t > this.clip.dur + .35; }
  /** e — чьё место двигать: сам герой или оставшееся тело. */
  step(dt, e) {
    this.at = e; this.t += dt; const t = this.t, k = this.back ? smooth(0, .55, t) : smooth(.04, 1.0, t); e.yaw = this.y0 + this.turn * k; const v = this.v * clamp(1 - t / .5); if (v > 0) this.G.grid.move(e, this.dx * v * dt, this.dz * v * dt, .30, true); if (e.y > 0) { this.vy -= 18 * dt; e.y = Math.max(0, e.y + this.vy * dt); }
    const L = this.G.grid, w = L.wet(e.x, e.z); this.h = this.g = damp(this.g, w ? L.ground(e.x, e.z) : 0, 12, dt); // h — на какой высоте лежит тело: в пруду оно не тонет, а всплывает и покачивается
    if (w) { this.h = Math.max(this.g, lerp(this.g, WY - .10 + Math.sin(t * 1.7) * .018, smooth(.45, this.clip.dur * .9, t))); if ((this.rp -= dt) < 0) { this.rp = rnd.range(1.3, 2.2); this.G.level?.life?.ripple(e.x, e.z, .5); } }
    while (this.ev < this.evs.length && t >= this.evs[this.ev][0]) this.evs[this.ev++][1]();
  }
  drop(slide, side) { const w = this.sw; this.sw = null; if (w && this.body.att.includes(w)) slip(this.G, this.body, w, slide, side, Math.atan2(this.dx, this.dz), this.at); }
  thud(k, at) {
    const G = this.G, p = this.body.joint(at, {}); if (G.grid.wet(p.x, p.z)) { G.level?.life?.splash(p.x, p.z, k); return; } G.audio.play('thud', { x: p.x, z: p.z, v: k }); if (k > .8) G.shake(.14);
    G.fx.burst(Math.round(5 + 12 * k), p.x, .07, p.z, { r: .12 + .30 * k, v0: .4, v1: 1.5 * k + .4, flat: .35, life: .8, c: G.snow ? [.80, .85, .95] : [.42, .39, .34], tile: 1, s: .12, s1: .46, add: 0, lit: 1, a: .40 * k + .1, drag: 3 });
  }
}
