// Световое поле: все факелы, заклинания и свет героя рисуются в карту «вид сверху»
// с учётом стен, а материалы берут из неё цвет и направление света.
// Так десятки источников с тенями стоят почти как один.
import * as THREE from 'three';
import { U, Pass } from './shared.js';
import { wob, clamp, damp } from '../core/util.js';

const MAX = 256, DYN0 = 176, HERO = 255; // номера: 0…175 неподвижные, 176…254 подвижные, 255 герой
const VERT = /* glsl */`
precision highp float; precision highp int;
in vec3 position; // x, z, номер источника; у подвижных x,z = угол квадрата
uniform sampler2D uL; uniform vec4 uLFRect;
flat out vec4 vC; flat out vec4 vP; out vec2 vW;
void main(){
  int i = int(position.z + .5);
  vC = texelFetch(uL, ivec2(i,0), 0); vP = texelFetch(uL, ivec2(i,1), 0);
  vec2 w = position.xy;
  if(i >= ${DYN0} && i < ${HERO}) w = vP.xz + position.xy * vP.w;
  vW = w;
  vec2 ndc = (w - uLFRect.xy) * uLFRect.z * 2. - 1.;
  gl_Position = (vC.a <= 0.0) ? vec4(2.,2.,2.,1.) : vec4(ndc, 0., 1.);
}`;
const FRAG = /* glsl */`
precision highp float;
flat in vec4 vC; flat in vec4 vP; in vec2 vW;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){
  vec3 d = vec3(vP.x - vW.x, vP.y - .35, vP.z - vW.y);
  float r2 = dot(d.xz,d.xz), q = r2/(vP.w*vP.w);
  if(q >= 1.) discard;
  float win = 1. - q*q; win *= win;
  float at = win / (1. + r2 * vC.a);
  vec3 c = vC.rgb * at;
  float w = dot(c, vec3(.3,.5,.2)) + 1e-5;
  o0 = vec4(c, w);
  o1 = vec4(normalize(d) * w, 0.);
}`;

export class LightField {
  constructor(renderer, size = 512, extent = 40) {
    this.r = renderer; this.extent = extent; this.size = size;
    const mk = () => new THREE.WebGLRenderTarget(size, size, {
      count: 2, type: THREE.HalfFloatType, depthBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    this.a = mk(); this.b = mk();
    this.data = new Float32Array(MAX * 2 * 4);
    this.tex = new THREE.DataTexture(this.data, MAX, 2, THREE.RGBAFormat, THREE.FloatType);
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uL: { value: this.tex }, uLFRect: U.uLFRect },
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true,
    });
    this.scene = new THREE.Scene();
    this.cam = new THREE.Camera();
    // квадраты подвижных источников
    const dp = [];
    for (let i = DYN0; i < HERO; i++) for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) dp.push(x, z, i);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
    this.dynMesh = new THREE.Mesh(dg, this.mat); this.dynMesh.frustumCulled = false; this.scene.add(this.dynMesh);
    // веер видимости героя
    this.heroPos = new Float32Array(720 * 3 * 3);
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(this.heroPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.heroMesh = new THREE.Mesh(hg, this.mat); this.heroMesh.frustumCulled = false; this.scene.add(this.heroMesh);
    this.statMesh = null;
    this.lights = []; this.dyn = [];
    this.hero = { x: 0, y: 2.1, z: 0, r: 7.8, color: [1, .86, .66], i: 1, fall: .19 };
    this.blur = new Pass(/* glsl */`
      uniform sampler2D t0; uniform sampler2D t1; uniform vec2 uD;
      layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
      void main(){
        o0 = texture(t0,vUv)*.4; o1 = texture(t1,vUv)*.4;
        for(int i=1;i<=2;i++){ vec2 d=uD*(float(i)*1.4-.2); float w = i==1?.2:.1;
          o0 += (texture(t0,vUv+d)+texture(t0,vUv-d))*w; o1 += (texture(t1,vUv+d)+texture(t1,vUv-d))*w; }
      }`, { t0: { value: null }, t1: { value: null }, uD: { value: new THREE.Vector2() } });
    U.uLF0.value = this.a.textures[0]; U.uLF1.value = this.a.textures[1];
  }

  clear() {
    this.lights.length = 0; this.dyn.length = 0;
    if (this.statMesh) { this.scene.remove(this.statMesh); this.statMesh.geometry.dispose(); this.statMesh = null; }
    this.data.fill(0);
  }

  /** Неподвижные источники. grid — сетка уровня для теней (или null). */
  setStatic(list, grid) {
    if (this.statMesh) { this.scene.remove(this.statMesh); this.statMesh.geometry.dispose(); this.statMesh = null; }
    this.lights = list.slice(0, DYN0);
    this._fans(this.lights.map((l, i) => {
      l.on = l.on ?? 1; l.cur = l.on; l.seed = l.seed ?? i * 1.37; l.fall = l.fall ?? .22; l.flick = l.flick ?? .18; return this._fan(l, i, grid);
    }));
  }
  /** Треугольники, которые освещает источник i. */
  _fan(l, i, grid) {
    const pos = [], jit = grid ? [[0, 0], [.16, .1], [-.12, .15]] : [[0, 0]]; // три чуть сдвинутых источника дают мягкую полутень
    for (const [jx, jz] of jit) {
      const poly = grid ? visFan(grid, l.x + jx, l.z + jz, l.r, 64) : circle(l.x, l.z, l.r);
      for (let k = 0; k < poly.length; k += 2) {
        const n = (k + 2) % poly.length;
        pos.push(l.x + jx, l.z + jz, i, poly[k], poly[k + 1], i, poly[n], poly[n + 1], i);
      }
    }
    l.parts = jit.length; return pos;
  }
  _fans(L) {
    const a = new Float32Array(L.reduce((s, p) => s + p.length, 0)); let o = 0; L.forEach((p, i) => { const l = this.lights[i]; l.o0 = o; a.set(p, o); l.o1 = o += p.length; });
    if (this.statMesh) { this.scene.remove(this.statMesh); this.statMesh.geometry.dispose(); this.statMesh = null; } if (!o) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.statMesh = new THREE.Mesh(g, this.mat); this.statMesh.frustumCulled = false; this.scene.add(this.statMesh);
  }
  /** Стены изменились: тени пересчитываются только у тех источников, которых это касается. */
  relight(grid, near) { const a = this.statMesh?.geometry.attributes.position.array; if (a) this._fans(this.lights.map((l, i) => (near(l) ? this._fan(l, i, grid) : a.subarray(l.o0, l.o1)))); }

  /** Подвижный источник на один кадр. */
  add(x, y, z, r, color, i, fall = .25) { if (this.dyn.length < HERO - DYN0) this.dyn.push([x, y, z, r, color, i, fall]); }

  update(dt, t, cx, cz, grid) {
    const e = this.extent, s = this.size, cell = e / s;
    const ox = Math.floor((cx - e / 2) / cell) * cell, oz = Math.floor((cz - e / 2) / cell) * cell;
    U.uLFRect.value.set(ox, oz, 1 / e, 1);
    const d = this.data, put = (i, x, y, z, r, c, k, fall) => {
      const o = i * 4, q = (MAX + i) * 4;
      d[o] = c[0] * k; d[o + 1] = c[1] * k; d[o + 2] = c[2] * k; d[o + 3] = k > 1e-4 ? fall : 0;
      d[q] = x; d[q + 1] = y; d[q + 2] = z; d[q + 3] = r;
    };
    this.lights.forEach((l, i) => {
      l.cur = damp(l.cur, l.on, l.on > l.cur ? 5 : 3, dt);
      const f = 1 + l.flick * (wob(t * 7 + l.seed * 9, l.seed) * .6 + wob(t * 2.3, l.seed + 3) * .5);
      const far = Math.abs(l.x - cx) > e * .5 + l.r || Math.abs(l.z - cz) > e * .5 + l.r;
      l.now = l.cur * f;
      put(i, l.x, l.y, l.z, l.r, l.color, far ? 0 : l.i * l.now / l.parts, l.fall);
    });
    for (let i = DYN0; i < HERO; i++) {
      const q = this.dyn[i - DYN0];
      if (q) put(i, q[0], q[1], q[2], q[3], q[4], q[5], q[6]); else d[i * 4 + 3] = 0;
    }
    this.dyn.length = 0;
    const h = this.hero;
    put(HERO, h.x, h.y, h.z, h.r, h.color, h.i, h.fall);
    const poly = grid ? visFan(grid, h.x, h.z, h.r, 72) : circle(h.x, h.z, h.r);
    let n = 0; const p = this.heroPos;
    for (let k = 0; k < poly.length && n < p.length - 9; k += 2) {
      const m = (k + 2) % poly.length;
      p[n++] = h.x; p[n++] = h.z; p[n++] = HERO; p[n++] = poly[k]; p[n++] = poly[k + 1]; p[n++] = HERO; p[n++] = poly[m]; p[n++] = poly[m + 1]; p[n++] = HERO;
    }
    this.heroMesh.geometry.setDrawRange(0, n / 3);
    this.heroMesh.geometry.attributes.position.needsUpdate = true;
    this.tex.needsUpdate = true;
    const r = this.r;
    r.setRenderTarget(this.a); r.setClearColor(0, 0); r.clear(true, false, false); r.render(this.scene, this.cam);
    const b = this.blur;
    b.u.t0.value = this.a.textures[0]; b.u.t1.value = this.a.textures[1]; b.u.uD.value.set(1.3 / s, 0); b.render(r, this.b);
    b.u.t0.value = this.b.textures[0]; b.u.t1.value = this.b.textures[1]; b.u.uD.value.set(0, 1.3 / s); b.render(r, this.a);
  }
}

function circle(x, z, r) { const o = []; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; o.push(x + Math.cos(a) * r * 1.02, z + Math.sin(a) * r * 1.02); } return o; }

/** Многоугольник видимости: лучи по кругу и в углы стен. */
const angs = new Float64Array(2048);
export function visFan(grid, x, z, r, base) {
  let n = 0;
  for (let i = 0; i < base; i++) angs[n++] = -Math.PI + (i + .5) / base * Math.PI * 2;
  const x0 = Math.floor(x - r), x1 = Math.ceil(x + r), z0 = Math.floor(z - r), z1 = Math.ceil(z + r);
  for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
    // угол решётки интересен, если вокруг него 1 или 3 непрозрачных клетки (или диагональ)
    const a = grid.opaque(i - 1, j - 1), b = grid.opaque(i, j - 1), c = grid.opaque(i - 1, j), d = grid.opaque(i, j);
    const k = a + b + c + d;
    if (k === 0 || k === 4 || (k === 2 && (a === b || a === c))) continue;
    const dx = i - x, dz = j - z;
    if (dx * dx + dz * dz > r * r || n > 2040) continue;
    const t = Math.atan2(dz, dx);
    angs[n++] = t - 2e-4; angs[n++] = t + 2e-4;
  }
  const arr = angs.subarray(0, n); arr.sort();
  const out = new Array(n * 2);
  for (let i = 0; i < n; i++) {
    const cx = Math.cos(arr[i]), cz = Math.sin(arr[i]);
    const d = Math.min(r * 1.02, grid.ray(x, z, cx, cz, r * 1.02) + .22); // чуть заходим в стену, чтобы осветить её лицо
    out[i * 2] = x + cx * d; out[i * 2 + 1] = z + cz * d;
  }
  return out;
}
