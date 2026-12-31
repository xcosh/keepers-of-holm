// Рыбы в прудах: плоские силуэты у самой поверхности. Хвост гнёт шейдер, от героя рыбы удирают.
import * as THREE from 'three';
import { U, GLSL_LF, GLSL_WAVE } from '../gfx/shared.js';
import { TAU, clamp, damp, turnTo, rnd } from '../core/util.js';

const FISH = { // раскраска по местам
  town: [[1, .40, .08], [.98, .92, .82], [.90, .16, .07]], flooded: [[1, .46, .12], [.92, .90, .78], [.16, .80, .66]], ossuary: [[.82, .72, .52], [.52, .42, .30]],
  frozen: [[.50, .72, 1], [.86, .92, 1]], fungal: [[.34, 1, .62], [.78, .46, 1]], royal: [[1, .60, .14], [1, .24, .08], [.95, .92, .84]], defiled: [[.16, .02, .04], [.40, .10, .10]],
};
let geo = null, mat = null;
function fishGeo() {
  if (geo) return geo; const R = [[.50, 0], [.44, .05], [.32, .115], [.14, .150], [-.06, .125], [-.24, .062], [-.35, .030], [-.44, .080], [-.54, .150]], P = [], I = []; // от носа к хвосту: место и полуширина
  R.forEach(([z, w], n) => { P.push(-w, 0, z - (n === 8 ? .04 : 0), 0, .02, z + (n === 8 ? .09 : 0), w, 0, z - (n === 8 ? .04 : 0)); if (n) { const o = n * 3; I.push(o - 3, o - 2, o, o, o - 2, o + 1, o - 2, o - 1, o + 1, o + 1, o - 1, o + 2); } });
  geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); return geo;
}
function fishMat() {
  if (mat) return mat; const pick = {}; for (const n of ['uTime', 'uLF0', 'uLF1', 'uLFRect', 'uZone', 'uAmbS', 'uAmbB', 'uWatC', 'uHero']) pick[n] = U[n];
  return (mat = new THREE.ShaderMaterial({
    uniforms: pick, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 iC; attribute vec4 iP; uniform float uTime; varying vec3 vC, vW; varying vec3 vQ; ${GLSL_WAVE}
      void main(){ vec3 p = position; float b = .5 - p.z; p.x += sin(iP.x - b*3.4)*b*b*.26*iP.y; vQ = vec3(position.x, position.z, iP.z); vC = iC; vec4 w = modelMatrix*instanceMatrix*vec4(p, 1.); w.y += waveH(w.xz, uTime); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uAmbS, uWatC; uniform vec4 uHero; varying vec3 vC, vW, vQ; ${GLSL_LF}
      void main(){ vec3 lc, ld; float lf; lfSample(vW, vec2(0.), lc, ld, lf); vec3 amb = mix(uAmbS, uAmbB, zoneK(vW.xz)); lc += vec3(.55,.62,.72)*.16*smoothstep(7., 1., length(vW.xz - uHero.xz));
        float sp = smoothstep(.15, .35, sin(vQ.y*13. + vQ.z*40.)*.5 + sin(vQ.x*26. + vQ.z*17.)*.5), back = 1. - .45*smoothstep(.05, .0, abs(vQ.x)); // пятна и тёмная спинка
        vec3 c = mix(vC, mix(vC, vec3(.95,.90,.82), .8), sp*step(.45, fract(vQ.z*7.)))*back; c = mix(c, uWatC*1.4, .34)*(lc*.95 + amb*2.); gl_FragColor = vec4(c, .74); }`,
  }));
}

export class Shoal {
  /** out — уровень с прудами [{cells}] и полем берега shore. */
  constructor(out, rng, key, n = 40) {
    const C = FISH[key] || FISH.flooded; this.o = out; this.f = []; for (const p of out.ponds) { const m = Math.min(5, Math.round(p.cells.length / 8 + rng.range(-.4, 1.3)), n - this.f.length); for (let i = 0; i < m; i++) { const c = rng.pick(p.cells); this.f.push({ p, x: c[0] + .5, z: c[1] + .5, tx: c[0] + .5, tz: c[1] + .5, a: rng.range(0, TAU), v: .3, t: 0, ph: rng.range(0, 9), s: rng.range(.36, .62), c: rng.pick(C), id: rng.next(), sd: rng.sign() }); } }
    const N = this.f.length; this.mesh = null; if (!N) return; const g = fishGeo().clone(); g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(this.f.flatMap(f => f.c)), 3)); this.ip = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.ip.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', this.ip);
    const m = this.mesh = new THREE.InstancedMesh(g, fishMat(), N); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.renderOrder = 2; m.matrixAutoUpdate = false; this.f.forEach((f, i) => this._put(f, i));
  }
  _put(f, i) { const M = this.mesh.instanceMatrix.array, o = i * 16, s = f.s, c = Math.cos(f.a) * s, n = Math.sin(f.a) * s; M.fill(0, o, o + 16); M[o] = c; M[o + 2] = -n; M[o + 5] = s; M[o + 8] = n; M[o + 10] = c; M[o + 12] = f.x; M[o + 13] = -.226; M[o + 14] = f.z; M[o + 15] = 1; this.ip.array.set([f.ph, .55 + Math.min(1.2, f.v), f.id, 0], i * 4); }
  /** hx, hz — герой; wade — он в воде и пугает рыбу. */
  update(dt, hx, hz, wade) {
    if (!this.mesh) return; const sh = this.o.shore; let any = false;
    this.f.forEach((f, i) => {
      const ex = f.x - hx, ez = f.z - hz, e = Math.hypot(ex, ez); if (e > 15) return; any = true; const flee = e < (wade ? 2.6 : 1.5), dx = f.tx - f.x, dz = f.tz - f.z; f.t -= dt;
      if (!flee && (Math.hypot(dx, dz) < .3 || f.t < 0)) { f.t = 3 + rnd.next() * 5; const c = f.p.cells[Math.floor(rnd.next() * f.p.cells.length)]; f.tx = c[0] + .2 + rnd.next() * .6; f.tz = c[1] + .2 + rnd.next() * .6; if (rnd.next() < .25) f.v = 1.1; }
      f.a = turnTo(f.a, flee ? Math.atan2(ex, ez) : Math.atan2(dx, dz), (flee ? 7 : 1.5) * dt); f.v = damp(f.v, flee ? 2.4 : .34, flee ? 6 : 1.4, dt);
      const nx = f.x + Math.sin(f.a) * f.v * dt, nz = f.z + Math.cos(f.a) * f.v * dt; if (sh(nx + Math.sin(f.a) * f.s * .5, nz + Math.cos(f.a) * f.s * .5) > .14) { f.x = nx; f.z = nz; } else { f.a += f.sd * dt * 3.2; f.v *= clamp(1 - dt * 4); if (rnd.next() < dt * .5) f.sd *= -1; if (sh(f.x, f.z) < .08) { const c = f.p.cells[0]; f.tx = c[0] + .5; f.tz = c[1] + .5; f.x += (f.tx - f.x) * dt * .6; f.z += (f.tz - f.z) * dt * .6; } }
      f.ph += dt * (3.2 + f.v * 9); this._put(f, i);
    });
    if (any) { this.mesh.instanceMatrix.needsUpdate = true; this.ip.needsUpdate = true; }
  }
}
