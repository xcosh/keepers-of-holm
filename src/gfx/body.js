// Видимое тело существа: вылепленная сетка на скелете, оружие в руках, вспышки, растворение.
import * as THREE from 'three';
import { Humanoid, Cloth } from './rig.js';
import { charMaterial } from './materials.js';
import { clamp, damp } from '../core/util.js';
import { LOOK } from '../world/look.js';

const geoCache = new Map();
/** Построить (или взять готовую) сетку. def — результат функции лепки. */
export function sculptGeo(key, make) {
  let e = geoCache.get(key); if (!e) { const i = jobs.findIndex(j => j.key === key); if (i >= 0) return finish(jobs.splice(i, 1)[0]); /* уже лепится понемногу: доделаем сразу */ const d = make(), g = d.sculpt.build({ voxel: d.voxel, ...d.opt }); e = { geo: g, joints: d.joints, names: d.sculpt.names }; geoCache.set(key, e); } return e;
}
/** То же, но в несколько кадров: готовую сетку отдаёт в cb. Очередь двигает runJobs. */
const jobs = [], done = (j, geo) => { const e = { geo, joints: j.d.joints, names: j.d.sculpt.names }; geoCache.set(j.key, e); for (const f of j.cb) f(e); j.pre?.geo.dispose(); return e; }, finish = j => { let r; do r = j.gen.next(); while (!r.done); return done(j, r.value); };
/** first — вне очереди, soon — отдать сетку сразу, как только она вылеплена, а упрощённую вслед за ней: cb тогда зовётся дважды. */
export function sculptLater(key, make, cb, first = false, soon = false) {
  const e = geoCache.get(key); if (e) return cb(e); const i = jobs.findIndex(j => j.key === key);
  if (i >= 0) { const j = jobs[i]; j.cb.push(cb); if (j.pre) cb(j.pre); if (first && i) { jobs.splice(i, 1); jobs.unshift(j); } return; }
  const d = make(), j = { key, d, cb: [cb], pre: null }; j.gen = d.sculpt.steps({ voxel: d.voxel, ...d.opt, show: soon ? geo => { j.pre = { geo, joints: d.joints, names: d.sculpt.names }; for (const f of j.cb) f(j.pre); } : null }); if (first) jobs.unshift(j); else jobs.push(j);
}
/** Ещё в очереди: вылепится понемногу. */
export const isQueued = key => jobs.some(j => j.key === key);
export function runJobs(ms = 4) {
  const t0 = performance.now(); while (jobs.length && performance.now() - t0 < ms) { const j = jobs[0], r = j.gen.next(); if (!r.done) continue; jobs.shift(); done(j, r.value); } return jobs.length;
}
export function dropGeo(key) { const i = jobs.findIndex(j => j.key === key); if (i >= 0) jobs.splice(i, 1); const e = geoCache.get(key); if (e) { e.geo.dispose(); geoCache.delete(key); } }

const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
class FakeSkeleton { // материалы three.js ждут текстуру костей; кости считаем сами
  constructor(n) { const w = 32, h = Math.ceil(n / 8); this.data = new Float32Array(w * h * 4); this.boneTexture = new THREE.DataTexture(this.data, w, h, THREE.RGBAFormat, THREE.FloatType); this.bones = []; this.boneInverses = []; }
  update() { this.boneTexture.needsUpdate = true; } dispose() { this.boneTexture.dispose(); }
}
// Пропорции «покрупнее»: издалека лучше читаются головы, руки и ступни
export const BULK = {
  hero: { head: 1.26, hand: 1.22, foot: 1.16, arm: 1.10, leg: 1.06 }, skel: { head: 1.22, hand: 1.35, foot: 1.28, arm: 1.42, leg: 1.40 }, robe: { head: 1.14, hand: 1.30, foot: 1.1, arm: 1.1 },
  ghoul: { head: 1.16, hand: 1.40, foot: 1.25, arm: 1.16, leg: 1.10 }, brute: { head: 1.10, hand: 1.18, foot: 1.12, arm: 1.10, leg: 1.04 }, bloat: { head: 1.08, hand: 1.25, foot: 1.18, arm: 1.12, leg: 1.05 }, king: { head: 1.12, hand: 1.25, foot: 1.15, arm: 1.12, leg: 1.12 }, lady: { head: 1.12, hand: 1.16, arm: 1.02 }, npc: { head: 1.18, hand: 1.24, foot: 1.15, arm: 1.06, leg: 1.04 },
};
/** Силуэт: рисуется только там, где существо заслонили колонна, арка или статуя. */
const silMat = (c, off = .45) => new THREE.ShaderMaterial({
  uniforms: { uC: { value: new THREE.Vector3(...c) }, uOff: { value: off } }, depthFunc: THREE.GreaterDepth, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  vertexShader: `#include <common>
    #include <skinning_pars_vertex>
    uniform float uOff; varying vec3 vN, vV; void main(){
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    vec4 mv = modelViewMatrix*vec4(transformed, 1.); vN = normalize(normalMatrix*objectNormal); vV = -mv.xyz; vec4 a = projectionMatrix*mv, b = projectionMatrix*(mv + vec4(0., 0., uOff, 0.)); gl_Position = vec4(a.xy, b.z/b.w*a.w, a.w); }`, // чуть ближе к камере: пол и собственные ступни не считаются преградой
  fragmentShader: 'uniform vec3 uC; varying vec3 vN, vV; void main(){ float f = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uC*(.34 + .95*f*f), 0.); }', // ноль: из двух расстояний останется то, что было
});
let silH = null, silF = null; const silOf = (bulk, scale) => (bulk === 'hero' ? (silH ||= silMat([.42, .29, .11])) : bulk === 'npc' || scale > 1.8 /* хозяин чертога выше колонн, его и так видно */ ? null : (silF ||= silMat([.46, .085, .05])));
/** В карту теней идёт грубая часть сетки: разницы в тени не видно, а рисовать втрое меньше. */
const range = k => (r, o, c, s, g) => { const l = g.userData[k]; if (l) g.setDrawRange(l[0], l[1]); }, toLow = range('low'), toMain = range('main');
const matPool = { n: [], g: [] };
const getMat = ghost => (ghost ? matPool.g : matPool.n).pop() || charMaterial({ ghost });

export class Body {
  constructor(entry, { style = {}, scale = 1, ghost = false, rig = null, shadow = true, bulk = null } = {}) {
    if (bulk && LOOK.chunky) style = { ...style, bulk: BULK[bulk] || bulk };
    this.ghost = ghost; this.scale = scale; this.mat = getMat(ghost); this.u = this.mat.userData.u; this._reset();
    this.group = new THREE.Group(); this.group.scale.setScalar(scale); this.rig = rig || new Humanoid(entry.joints, style); this.skel = new FakeSkeleton(this.rig.n); this.rig.mat = this.skel.data;
    const m = this.mesh = new THREE.SkinnedMesh(entry.geo, this.mat); m.bindMode = 'detached'; m.skeleton = this.skel; m.boundingSphere = entry.geo.boundingSphere.clone(); m.boundingSphere.radius += .5; m.castShadow = shadow && !ghost; m.receiveShadow = !ghost; m.onBeforeShadow = toLow; m.onAfterShadow = toMain; this.group.add(m);
    m.renderOrder = ghost ? 10 : 2; const sm = silOf(bulk, scale); if (sm) { const s = this.sil = new THREE.SkinnedMesh(entry.geo, sm); s.bindMode = 'detached'; s.skeleton = this.skel; s.boundingSphere = m.boundingSphere; s.renderOrder = 1; s.visible = false; this.group.add(s); } this.att = []; this.flash = 0; this.vis = true; this.dis = 0;
  }
  _reset() { const u = this.u; u.uFlash.value.set(1, 1, 1, 0); u.uDis.value = 0; u.uDisC.value.setRGB(2.2, .8, .2); u.uTint.value.set(1, 1, 1, 0); u.uGlow.value.set(1, 1, 1); u.uRimK.value.set(1, 1, 1, .46); u.uFade.value = 1; }
  setGeo(entry) { this.mesh.geometry = entry.geo; if (this.sil) this.sil.geometry = entry.geo; }
  /** Вложить оружие в кулак: ось y сетки — вдоль клинка, x — вдоль кисти (куда смотрит лезвие). Оружие держит кулак, но повёрнуто само по себе. */
  hold(geo, side = 'R', { roll = 0, off = [0, 0, 0], flip = false, mat = null, shield = 0 } = {}) {
    const J = this.rig.J, h = J['hand' + side], f = J['farm' + side], X = _x.set(h[0] - f[0], h[1] - f[1], h[2] - f[2]).normalize().clone(), Y = new THREE.Vector3(0, 0, flip ? -1 : 1), Z = new THREE.Vector3().crossVectors(X, Y), k = this.rig.bs['hand' + side], w = k ? 1 + (k - 1) * .45 : 1; // оружие растёт меньше кисти
    const b = new THREE.Matrix4().makeBasis(X, Y, Z); if (roll) b.multiply(_m.makeRotationY(roll)); b.multiply(_m.makeTranslation(...off)); b.premultiply(_m.makeScale(w, w, w)); const a = this.attach(geo, 'hand' + side, b, mat); a.grip = side; if (shield) { a.face = shield; a.k = w; a.off = .050 * (k || 1) + .012 * w; a.rel = new THREE.Matrix4(); } this._grip(a); return a;
  }
  _grip(a) { const W = this.rig.wr[a.grip], m = W.m, g = W.g; _m.set(m[0], m[1], m[2], g[0], m[3], m[4], m[5], g[1], m[6], m[7], m[8], g[2], 0, 0, 0, 1); if (a.face) this._shield(a, W); else a.m.matrix.multiplyMatrices(_m, a.bind); a.m.matrixWorldNeedsUpdate = true; }
  /** Щит стоит перед кулаком, лицом наружу: кулак и предплечье всегда за ним. face: 0 — лицом туда же, куда тыльная сторона руки, 1 — прямо вперёд, на врага. */
  _shield(a, W) {
    const n = W.n, h = W.h, M = a.m.matrix, q = a.face; if (this.rig.rag) { M.multiplyMatrices(_m, a.rel); return; } // упал: щит остаётся в руке, как был
    _z.set(n[1] * h[2] - n[2] * h[1], n[2] * h[0] - n[0] * h[2], n[0] * h[1] - n[1] * h[0]); if (_z.lengthSq() < .01) { M.multiplyMatrices(_m, a.bind); return; }
    _z.normalize().multiplyScalar(1 - q); _z.z += q; let d = _z.x * h[0] + _z.y * h[1] + _z.z * h[2]; if (d < 0) { _z.x -= h[0] * d; _z.y -= h[1] * d; _z.z -= h[2] * d; d = 0; } /* локоть не должен протыкать щит */ _z.normalize();
    _y.set(n[0], n[1] + .9, n[2]); _y.addScaledVector(_z, -_y.dot(_z)).normalize(); _x.crossVectors(_y, _z); const s = .07 * (1 - clamp(d)), o = a.off, g = W.g, k = a.k;
    M.makeBasis(_x, _y, _z); const e = M.elements; for (let i = 0; i < 11; i++) e[i] *= k; M.setPosition(g[0] - h[0] * s + _z.x * o, g[1] - h[1] * s + _z.y * o, g[2] - h[2] * s + _z.z * o); a.rel.copy(_m).invert().multiply(M);
  }
  attach(geo, bone, matrix, mat) {
    const m = geo.isObject3D ? geo : new THREE.Mesh(geo, mat || (this.mat.userData.mate ||= charMaterial({ ghost: this.ghost, share: this.u }))); /* у тела с костями и у оружия без костей материалы разные, иначе программа перенастраивается каждый кадр */ m.matrixAutoUpdate = false; m.castShadow = !this.ghost; m.frustumCulled = false; m.renderOrder = this.ghost ? 10 : 2; this.group.add(m); const a = { m, bone: this.rig.id[bone], bind: matrix, geo }; this.att.push(a); return a;
  }
  detach(a) { const i = this.att.indexOf(a); if (i >= 0) { this.att.splice(i, 1); this.group.remove(a.m); } }
  /** Точка оружия в мире: y — вдоль клинка. */
  weaponPoint(a, x, y, z, out) { _y.set(x, y, z).applyMatrix4(a.bind); return a.grip ? this.rig.gripWorld(a.grip, _y.x, _y.y, _y.z, out) : this.rig.toWorld(this.rig.names[a.bone], _y.x, _y.y, _y.z, out); }
  joint(n, out) { return this.rig.jointWorld(n, out); }

  hit(c = null, k = 1) { this.flash = k; if (c) this.u.uFlash.value.set(...c, k); else this.u.uFlash.value.set(1.4, 1.25, 1.1, k); }
  update(dt, st) {
    this.flash = Math.max(0, this.flash - dt * 9); this.u.uFlash.value.w = this.flash * .75; const g = this.group; g.position.set(st.x, st.y || 0, st.z); g.rotation.y = this.rig.rag ? this.rig.rag.yaw : st.yaw; st.scale = this.scale;
    this.rig.update(dt, st); const M = this.skel.data; for (const a of this.att) { if (a.grip) { this._grip(a); continue; } _m.fromArray(M, a.bone * 16); a.m.matrix.multiplyMatrices(_m, a.bind); a.m.matrixWorldNeedsUpdate = true; }
  }
  tint(r, g, b, k) { this.u.uTint.value.set(r, g, b, k); }
  dissolve(k, c) { this.u.uDis.value = k; if (c) this.u.uDisC.value.setRGB(...c); this.mesh.castShadow = k < .3 && !this.ghost; }
  dispose() { this.group.removeFromParent(); this.skel.dispose(); this._reset(); (this.ghost ? matPool.g : matPool.n).push(this.mat); }
}

/** Плащ героя: ткань, приколотая к плечам. */
export class Cape {
  constructor(color, { w = 11, h = 11, sx = .047, sy = .102, scale = 1, tatter = 0 } = {}) {
    this.sc = scale; this.c = new Cloth(w, h, sx * scale, sy * scale); this.w = w; this.h = h; const n = w * h, g = new THREE.BufferGeometry(); this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); const col = new Float32Array(n * 3), aS = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const r = Math.floor(i / w), e = i % w === 0 || i % w === w - 1 || r === h - 1, k = (e ? 1.5 : 1) * (1 - .25 * r / h); col.set([color[0] * k, color[1] * k, color[2] * k], i * 3); aS.set([.86, 0, 0, .8], i * 4); }
    const I = []; for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { if (tatter && j > h * (1 - tatter * (.35 + .65 * ((i * 7 + 3) % 5) / 4))) continue; const a = j * w + i, b = a + 1, c = a + w, d = c + 1; I.push(a, c, b, b, c, d); } g.setIndex(I); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aS', new THREE.BufferAttribute(aS, 4));
    this.mat = charMaterial(); this.mat.side = THREE.DoubleSide; this.mat.shadowSide = THREE.DoubleSide; this.mesh = new THREE.Mesh(g, this.mat); this.mesh.renderOrder = 4; /* после силуэта: свой плащ герою не преграда */ this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.t = { x: 0, y: 0, z: 0 }; this.pv = null;
  }
  /** Верх и низ плаща: цвет перетекает по длине, кромка ярче. */
  color(c, c2 = c) { const a = this.mesh.geometry.attributes.color, w = this.w, h = this.h; for (let i = 0; i < a.count; i++) { const r = Math.floor(i / w), e = i % w === 0 || i % w === w - 1 || r === h - 1, t = Math.min(1, Math.max(0, r / (h - 1) * 1.25 - .15)), k = (e ? 1.6 : 1) * (1 - .15 * r / h); a.setXYZ(i, (c[0] + (c2[0] - c[0]) * t) * k, (c[1] + (c2[1] - c[1]) * t) * k, (c[2] + (c2[2] - c[2]) * t) * k); } a.needsUpdate = true; }
  update(dt, body, vel) {
    const r = body.rig, c = this.c, t = this.t, w = this.w; for (let i = 0; i < w; i++) { const u = i / (w - 1) * 2 - 1; r.toWorld('chest', u * .185, 1.470 - Math.abs(u) * .010 - u * u * .014, -.112 + u * u * .070 + (i % 2 ? .012 : -.012), t); /* складки у плеч */ c.pins[i * 3] = t.x; c.pins[i * 3 + 1] = t.y; c.pins[i * 3 + 2] = t.z; }
    const caps = [], cap = (b, x0, y0, z0, b1, x1, y1, z1, R) => { r.toWorld(b, x0, y0, z0, t); const a = [t.x, t.y, t.z]; r.toWorld(b1, x1, y1, z1, t); caps.push([...a, t.x, t.y, t.z, R * this.sc]); };
    cap('chest', .05, 1.36, -.01, 'spine', .04, 1.10, -.01, .155); cap('chest', -.05, 1.36, -.01, 'spine', -.04, 1.10, -.01, .155); const J = r.J; for (const s of ['L', 'R']) { const a = J['thigh' + s], b = J['shin' + s], f = J['foot' + s]; cap('thigh' + s, a[0], a[1] + .05, -.03, 'thigh' + s, b[0], b[1], b[2] - .02, .125); cap('shin' + s, b[0], b[1], b[2] - .02, 'shin' + s, f[0], f[1], f[2], .09); }
    for (const e of [-.055, .055]) cap('skB', e, .96, -.060, 'skB', e, .70, -.066, .088); /* кожаная пола сзади не прорезает плащ */ const yaw = r.w.yaw, cr = r.rot[r.id.chest], cy = Math.atan2(cr[2], cr[8]) + yaw, lies = this.fallen && cr[4] < .4; c.flat = !!this.fallen; c.fwd = lies ? null : [Math.sin(cy), Math.cos(cy)];
    if (this.fallen === 2) caps.length = lies ? 0 : 2; /* падает на спину: плащ остаётся под телом */ else if (lies) { caps.forEach((q, i) => { q[6] *= i < 2 ? .99 : .92; }); for (const e of [-.06, .06]) cap('skB', e, .98, -.05, 'skB', e, .72, -.07, .10); for (const [s, k] of [['skL', 1], ['skR', -1]]) cap(s, k * .160, .97, -.015, s, k * .185, .80, -.015, .092); } /* ничком: плащ ложится поверх спины, полы пояса и пластин на бёдрах */
    // после рывков и телепортов ткань не должна растягиваться через полэкрана
    if (this.pv && Math.hypot(c.pins[0] - this.pv[0], c.pins[2] - this.pv[1]) > 1.6 * this.sc) c.init = false; this.pv = [c.pins[0], c.pins[2]];
    const wk = this.fallen === 2 ? -4 : .8; c.update(dt, caps, [-(vel?.x || 0) * .9 - Math.sin(yaw) * wk, .6, -(vel?.z || 0) * .9 - Math.cos(yaw) * wk]); this.pos.set(c.p); this._normals(); const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  }
  _normals() { const { pos: p, nor: n, w, h } = this; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = (j * w + Math.max(0, i - 1)) * 3, b = (j * w + Math.min(w - 1, i + 1)) * 3, c = (Math.max(0, j - 1) * w + i) * 3, d = (Math.min(h - 1, j + 1) * w + i) * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[c], vy = p[d + 1] - p[c + 1], vz = p[d + 2] - p[c + 2]; let x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux; const l = Math.hypot(x, y, z) || 1, k = (j * w + i) * 3; n[k] = x / l; n[k + 1] = y / l; n[k + 2] = z / l; } }
}
export { clamp, damp };
