// Обломки разбитой утвари: клёпки, обручи, доски и черепки разлетаются, падают и остаются лежать.
import * as THREE from 'three';
import { Kit } from '../gfx/kit.js';
import { debris } from '../world/props.js';
import { worldMat } from '../world/objects.js';
import { WY } from '../world/water.js';
import { TAU, clamp, rnd, hyp } from '../core/util.js';

// сколько таких обломков помнит ярус, какая ось смотрит вверх у лежащего, полутолщина, полудлина, звук
export const KIND = {
  stave: { n: 170, up: 2, h: .022, l: .35, v: 'wood' }, plank: { n: 150, up: 2, h: .024, l: .28, v: 'wood' }, lid: { n: 44, up: 1, h: .022, l: .22, v: 'wood' }, hoop: { n: 60, up: 1, h: .018, l: .27, v: 'iron' },
  brick: { n: 110, up: 1, h: .085, l: .15, v: 'stone' }, shard0: { n: 90, up: 2, h: .02, l: .12, v: 'clay' }, shard1: { n: 90, up: 2, h: .02, l: .12, v: 'clay' }, shard2: { n: 90, up: 2, h: .02, l: .12, v: 'clay' },
};
const Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), W = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(), M4 = new THREE.Matrix4();

export class Wreck {
  constructor(G) { this.G = G; this.m = new Map(); this.live = []; this.rest = []; }
  _mesh(k) {
    let m = this.m.get(k); if (m) return m; const K = KIND[k], kit = new Kit(0); debris(kit, k.replace(/\d/, ''), +(k.match(/\d/) || 0));
    const g = new THREE.InstancedMesh(kit.one(), worldMat(), K.n); g.frustumCulled = false; g.castShadow = g.receiveShadow = true; g.count = 0; this.G.gfx.scene.add(g); m = { g, i: 0, own: new Array(K.n).fill(null) }; this.m.set(k, m); return m;
  }
  /** Добавить обломок: место, поворот, скорость, вращение. Самый старый такого вида уступает место. */
  add(k, x, y, z, q, vx, vy, vz, ax, ay, az, w, s = 1) {
    const m = this._mesh(k), i = m.i; m.i = (i + 1) % KIND[k].n; m.g.count = Math.max(m.g.count, i + 1); const o = m.own[i]; if (o) { o.gone = true; this.rest = this.rest.filter(p => p !== o); this.live = this.live.filter(p => p !== o); }
    const p = { k, K: KIND[k], m, i, x, y, z, q: q.clone(), vx, vy, vz, a: new THREE.Vector3(ax, ay, az).normalize(), w, s, t: 0, lay: 0, hit: 0, kt: 0 }; m.own[i] = p; this.live.push(p); this._put(p); return p;
  }
  _put(p) { p.m.g.setMatrixAt(p.i, M4.compose(V.set(p.x, p.y, p.z), p.q, S.setScalar(p.s))); p.m.g.instanceMatrix.needsUpdate = true; }

  /** Разнести утварь: сила направлена от удара. */
  burst(b, dir, power = 1) {
    const d = [dir[0] || 0, dir[1] || 0], put = (k, a, r, y, o = {}) => {
      const cx = Math.cos(a), cz = Math.sin(a), out = rnd.range(.7, 1.9), push = rnd.range(1.0, 2.7) * power; E.set(o.rx || 0, Math.atan2(cx, cz) + (o.ry || 0), o.rz || 0, 'YXZ'); Q.setFromEuler(E);
      this.add(k, b.x + cx * r, y, b.z + cz * r, Q, cx * out + d[0] * push, rnd.range(1.3, 3.5) * (o.up ?? 1), cz * out + d[1] * push, cz + rnd.range(-.5, .5) + d[1], rnd.range(-.6, .6), -cx + rnd.range(-.5, .5) - d[0], rnd.range(4, 12) * rnd.sign(), o.s ?? rnd.range(.86, 1.04));
    };
    if (b.kind === 'barrel') { for (let i = 0; i < 10; i++) put('stave', b.ry + i / 10 * TAU, .29, .42); for (const y of [.14, .42, .70]) put('hoop', rnd.range(0, TAU), .02, y, { up: .8, s: rnd.range(.95, 1.1) }); for (const a of [0, Math.PI]) put('lid', b.ry + a, .05, .78, { up: 1.25 }); }
    else if (b.kind === 'crate') { for (let i = 0; i < 4; i++) for (const e of [-.17, 0, .17]) if (rnd.chance(.86)) put('plank', -b.ry + i * Math.PI / 2 + e * 1.6, .28, .31, { rz: rnd.chance(.4) ? Math.PI / 2 : 0 }); for (let i = 0; i < 3; i++) put('plank', rnd.range(0, TAU), .08, .60, { rx: Math.PI / 2, up: 1.2 }); }
    else for (let i = 0; i < 10; i++) put('shard' + (b.v % 3), i / 10 * TAU + rnd.range(-.2, .2), .16, .12 + (i % 3) * .17, { up: .72, s: rnd.range(.62, 1.05), rx: rnd.range(-.4, .4) });
  }

  update(dt, H) {
    const g = this.G.grid; if (!g) return; let snd = 0;
    if (H && !H.dead && this.rest.length) { const v = hyp(H.vx || 0, H.vz || 0); if (v > 1.2) for (const p of this.rest) { if (Math.abs(p.x - H.x) > .42 || Math.abs(p.z - H.z) > .42 || this.G.t - p.kt < .5 || p.wet) continue; p.kt = this.G.t; if (!rnd.chance(.55)) continue; this._wake(p, H.vx * rnd.range(.25, .6) + rnd.range(-.5, .5), rnd.range(.5, 1.2), H.vz * rnd.range(.25, .6) + rnd.range(-.5, .5)); snd++; } }
    if (snd) this.G.audio.play('clack', { x: H.x, z: H.z, v: .35 }); if (!this.live.length) return;
    this.live = this.live.filter(p => {
      if (p.gone) return false; p.t += dt; const K = p.K; p.vy -= 13.5 * dt; const e = { x: p.x, z: p.z }; if (g.move(e, p.vx * dt, p.vz * dt, .07, true)) { p.vx *= -.25; p.vz *= -.25; p.w *= .6; } p.x = e.x; p.z = e.z; p.y += p.vy * dt;
      const fy = g.floorY(p.x, p.z), wet = fy < -.1 && fy > -5, fl = wet ? WY - .015 : fy; if (fy < -5 && p.y < -5) { p.y = -40; this._put(p); return false; }
      if (p.w && !p.lay) p.q.premultiply(Q.setFromAxisAngle(p.a, p.w * dt));
      V.set(K.up === 2 ? 0 : 1, K.up === 2 ? 1 : 0, 0).applyQuaternion(p.q); const sup = K.h * p.s + Math.abs(V.y) * K.l * p.s;
      if (p.y - sup < fl) {
        p.y = fl + sup; if (wet && !p.wet) { p.wet = true; this.G.level?.life?.splash(p.x, p.z, .5); p.vy = 0; p.vx *= .2; p.vz *= .2; } if (p.vy < -1.1 && p.hit < 3) { p.hit++; if (p.t > .05 && p.hit < 3) this.G.audio.play(K.v === 'clay' ? 'shard' : K.v === 'iron' ? 'clang' : 'clack', { x: p.x, z: p.z, v: clamp(-p.vy * .11, .1, .5), p: K.v === 'stone' ? .55 : 1 }); p.vy *= -.32; } else p.vy = Math.max(0, p.vy);
        const f = Math.exp(-7 * dt); p.vx *= f; p.vz *= f; p.w *= Math.exp(-4 * dt); if (p.hit > 1 || p.t > .8 || Math.abs(p.vy) < .9) p.lay = Math.min(1, p.lay + dt * 5);
      }
      if (p.lay) { V.set(0, K.up === 1 ? 1 : 0, K.up === 2 ? 1 : 0).applyQuaternion(p.q); W.copy(Y).multiplyScalar(V.y < 0 ? -1 : 1); if (!p.til) p.til = [rnd.range(-.07, .07), rnd.range(-.07, .07)]; W.x += p.til[0]; W.z += p.til[1]; W.normalize(); Q.setFromUnitVectors(V.normalize(), W); E.setFromQuaternion(Q); const k = Math.min(1, dt * 11); Q.slerpQuaternions(ID, Q, k); p.q.premultiply(Q).normalize(); }
      this._put(p); if (p.t > 6 || (p.lay >= 1 && Math.abs(p.vy) < .5 && hyp(p.vx, p.vz) < .12 && p.t > .5)) { if (p.lay >= 1) { p.y = fl + K.h * p.s + rnd.range(0, .022); this._put(p); } this.rest.push(p); return false; } return true;
    });
  }
  _wake(p, vx, vy, vz) { this.rest = this.rest.filter(q => q !== p); p.vx = vx; p.vy = vy; p.vz = vz; p.t = .3; p.hit = 1; p.lay = 0; p.til = null; p.a.set(rnd.range(-1, 1), rnd.range(-.5, .5), rnd.range(-1, 1)).normalize(); p.w = rnd.range(-5, 5); this.live.push(p); }
  reset() { for (const m of this.m.values()) { m.i = 0; m.g.count = 0; m.own.fill(null); } this.live = []; this.rest = []; }
}
const ID = new THREE.Quaternion();
