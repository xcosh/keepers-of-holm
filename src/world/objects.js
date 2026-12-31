// Предметы, с которыми взаимодействует герой: кристаллы, сундуки, алтари, порталы.
import * as THREE from 'three';
import { Kit, M } from '../gfx/kit.js';
import { U, FAR_A, GLSL_NOISE, GLSL_LF } from '../gfx/shared.js';
import { worldMaterial, glowMaterial } from '../gfx/materials.js';
import { LAYER as L } from './themes.js';
import * as P from './props.js';
import { TAU, RNG } from '../core/util.js';

let wm = null, gm = null;
export const worldMat = () => wm || (wm = worldMaterial()); let vm = null; export const wallMat = () => vm || (vm = worldMaterial({ veil: true })); export const glowMat = () => gm || (gm = glowMaterial());
let sm = null; export const snowMat = () => sm || (sm = worldMaterial({ snow: true })); /** Снег вдали от озера: 1 — вещи и склоны, 2 — ровная земля. */ const dm = []; export const dryMat = k => dm[k] || (dm[k] = worldMaterial({ snow: true, dry: k }));

/** Гранёный кристалл с внутренним светом. */
export function crystalMaterial(color, power = 1, color2 = null) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uC: { value: new THREE.Vector3(...color) }, uC2: { value: new THREE.Vector3(...(color2 || color)) }, uP: { value: power }, uLF0: U.uLF0, uLF1: U.uLF1, uLFRect: U.uLFRect, uZone: U.uZone, uAmbB: U.uAmbB },
    vertexShader: `varying vec3 vN,vV,vP,vW; void main(){ vP=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: GLSL_NOISE + GLSL_LF + `uniform float uTime,uP; uniform vec3 uC,uC2; varying vec3 vN,vV,vP,vW; void main(){ vec3 uCm=mix(uC,uC2,smoothstep(.05,.95,vP.y+.35*sin(vP.x*3.+uTime*.4))); vec3 n=normalize(vN), v=normalize(vV); float nv=max(dot(n,v),0.), fr=pow(max(1.-nv,0.),2.6);
      vec3 r=refract(-v,n,.66); vec2 q=vP.xy*2.3+r.xy*1.1+vP.z; float in1=vn(q*2.1+uTime*.12), in2=vn(q*5.3-uTime*.2+7.), vein=smoothstep(.10,.0,abs(in1-.5))*.8+smoothstep(.07,.0,abs(in2-.48))*.45;
      float pulse=.82+.18*sin(uTime*1.7+vP.y*3.); vec3 h=normalize(v+normalize(vec3(-.45,.8,.35))); float sp=pow(max(dot(n,h),0.),70.)*1.6; vec3 lc,ld; float lf; lfSample(vW,vec2(0.),lc,ld,lf);
      vec3 c=uCm*(.20+.62*vein*pulse+.38*in1*in1)+mix(uCm,vec3(1.),.55)*(fr*.85+sp)+uCm*lc*.25; gl_FragColor=vec4(c*uP,${FAR_A}); }`,
  });
}
export function crystalGeo(seed = 1, n = 5, h = 1) { // друза: главный кристалл и поросль
  const k = new Kit(0), r = new RNG(seed), m = M(0, { over: 0 }), pr = (H, R) => k.lathe([[0, -H * .16], [R * .62, 0], [R, H * .30], [R * .86, H * .70], [0, H]], 6, m, { crease: 2 }); pr(h, h * .22);
  for (let i = 0; i < n; i++) { const a = i / n * TAU + r.range(-.3, .3), H = h * r.range(.3, .58), t = r.range(.35, .75); k.with([Math.cos(a) * h * .10, h * .02, Math.sin(a) * h * .10, -a + Math.PI / 2, t], () => pr(H, H * .20)); } return k.one();
}

export function meshOf(kit, { snow = false, cast = true } = {}) {
  const g = new THREE.Group(); const s = kit.one(), e = kit.one(true); if (s) { const m = new THREE.Mesh(s, snow ? snowMat() : worldMat()); m.castShadow = cast; m.receiveShadow = true; g.add(m); } if (e) g.add(new THREE.Mesh(e, glowMat())); return g;
}
const TIER_C = [[.75, .62, .45], [.62, .72, .95], [1.25, .95, .42], [1.4, .62, .22]];
/** Ларцы хозяев чертога: дерево, оковка, подкладка. */
const LAIR_C = { king: [[.62, .42, .48], [2.10, 1.50, .55], [.62, .16, .80]], weeper: [[.52, .92, 1.75], [1.15, 1.55, 2.05], [.12, .34, 1.05]], colossus: [[.78, .92, .42], [.95, 1.35, .70], [.85, .16, .10]] };
export function casket(kind) { const g = chest(2, LAIR_C[kind]); delete g.userData.lid; return g; }
/** Сундук: полый короб с подкладкой и толстая крышка, у которой есть изнанка. */
export function chest(tier = 0, skin = null) {
  const c = skin ? skin[1] : TIER_C[tier], wc = skin ? skin[0] : tier > 1 ? [.55, .42, .36] : [.95, .9, .85], w = P.mats.wood({ along: 'x', uv: .9, c: wc }), m = M(L.metal, { metal: .9, over: 0, uv: 1, c: c.map(v => v * 1.5) }), a = new Kit(0), b = new Kit(0);
  const dark = P.mats.wood({ along: 'x', uv: .9, over: 0, c: wc.map(v => v * .34) }), felt = M(L.cloth, { over: 0, uv: 1.2, c: skin ? skin[2] : [[.30, .20, .13], [.12, .17, .34], [.40, .10, .10], [.34, .10, .30]][tier] });
  const X = .525, Z = .33, H = .46, T = .055, wall = (x, z, W, D) => a.with([x, 0, z], k => k.box(W, H, D, w, { base: true, bevel: .015 }));
  for (const s of [-1, 1]) { wall(0, s * (Z - T / 2), X * 2, T); wall(s * (X - T / 2), 0, T, Z * 2 - T * 2); }
  a.with([0, 0, 0], k => k.box(1.10, .07, .71, m, { base: true, bevel: .02 })); // нижний обод
  for (const x of [-.44, 0, .44]) for (const s of [-1, 1]) { a.with([x, 0, s * (Z + .012)], k => k.box(.10, H + .01, .035, m, { base: true, bevel: .012 })); a.with([x, H + .004, s * (Z - T / 2 + .004)], k => k.box(.10, .022, T + .03, m, { bevel: .008 })); }
  { const xi = X - T - .002, zi = Z - T - .002, y0 = .11, y1 = H - .012; // подкладка: дно и стенки изнутри
    a.quad([-xi, y0, zi], [xi, y0, zi], [xi, y0, -zi], [-xi, y0, -zi], [0, 1, 0], felt);
    a.quad([-xi, y0, -zi], [xi, y0, -zi], [xi, y1, -zi], [-xi, y1, -zi], [0, 0, 1], dark); a.quad([xi, y0, zi], [-xi, y0, zi], [-xi, y1, zi], [xi, y1, zi], [0, 0, -1], dark);
    a.quad([-xi, y0, zi], [-xi, y0, -zi], [-xi, y1, -zi], [-xi, y1, zi], [1, 0, 0], dark); a.quad([xi, y0, -zi], [xi, y0, zi], [xi, y1, zi], [xi, y1, -zi], [-1, 0, 0], dark); }
  const arc = [[.33, 0], [.33, .08], [.27, .20], [.15, .28], [0, .305]], full = q => [...q, ...q.slice(0, -1).reverse().map(([z, y]) => [-z, y])], half = full(arc), inn = full(arc.map(([z, y]) => [z * .84, y * .84])), xi = X - .05;
  for (const [x0, x1, mt, e] of [[-X, X, w, 0], [-.50, -.38, m, .022], [-.06, .06, m, .022], [.38, .50, m, .022]]) b.with([0, 0, Z], k => k.profile(half.map(([z, y]) => [z * (1 + e * 2), y + (e && y > .02 ? e : 0)]), x0, x1, mt, { step: 2 }));
  b.with([0, 0, Z], k => k.profile([...inn].reverse(), -xi, xi, felt, { step: 2 })); // изнанка
  const cap = (x, pts, s, mt) => { const p = [x, 0, Z], n = [s, 0, 0], I = []; pts.forEach(([z, y]) => { p.push(x, y, Z + z); n.push(s, 0, 0); }); for (let i = 1; i < pts.length; i++) s > 0 ? I.push(0, i, i + 1) : I.push(0, i + 1, i); b.mesh(p, n, I, mt); };
  for (const s of [-1, 1]) { cap(s * X, half, s, w); cap(s * xi, inn, -s, dark); b.with([0, .010, Z + s * (Z - .026)], k => k.box(X * 2, .026, .056, m, { bevel: .008 })); b.with([s * (X - .026), .010, Z], k => k.box(.056, .026, Z * 2 - .10, m, { bevel: .008 })); }
  b.with([0, -.02, .67], k => k.box(.17, .20, .06, m, { bevel: .02 }));
  const g = meshOf(a), lid = meshOf(b); lid.position.set(0, .47, -Z); g.add(lid); g.userData.lid = lid; return g;
}
/** Портал: вихрь в кольце. */
export function portalMesh(color = [.35, .6, 2.2], w = .95, h = 1.5) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uC: { value: new THREE.Vector3(...color) }, uK: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `varying vec2 vU; uniform float uK; void main(){ vU=uv*2.-1.; vec3 p=position; p.xy*=mix(vec2(.05,.6),vec2(1.),smoothstep(0.,1.,uK)); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: GLSL_NOISE + `varying vec2 vU; uniform float uTime,uK; uniform vec3 uC; void main(){ float r=length(vU), a=atan(vU.y,vU.x); float sw=a+3.2*(1.-r)-uTime*1.1; vec2 q=vec2(cos(sw),sin(sw))*r*2.6; float n=fbm(q+vec2(uTime*.12,3.)), n2=fbm(q*2.3-uTime*.2); float ed=r+(n-.5)*.22; float m=smoothstep(1.,.90,ed); float rq=(ed-.86)*11., rim=exp(-rq*rq); vec3 c=uC*(.10+.55*n*n2*2.)+uC*rim*1.6+mix(uC,vec3(1.),.6)*pow(max(0.,1.-r*1.7),2.)*.35+vec3(1.)*rim*n2*.4; float al=m*(.86); gl_FragColor=vec4(c*m*uK+uC*rim*.3*uK,al*uK); }`,
  });
  const g = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, h * 2), m); g.renderOrder = 12; return g;
}
/** Святилище: столб с парящей сферой. */
export function shrine(color) {
  const k = new Kit(0); P.pedestal(k, 1.0, .40); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .4; k.with([Math.cos(a) * .30, .98, Math.sin(a) * .30, -a + Math.PI / 2, -.25], q => q.lathe([[.06, 0], [.045, .22], [0, .42]], 5, P.mats.stone(), { crease: 2 })); }
  const g = meshOf(k), orb = new THREE.Mesh(new THREE.IcosahedronGeometry(.17, 3), crystalMaterial(color, 1.25)); orb.position.y = 1.36; g.add(orb); g.userData.orb = orb; return g;
}
/** Преграда из света: закрывает проход, пока жив хозяин чертога. */
export function barrierMesh(color, w, h = 2.5) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uC: { value: new THREE.Vector3(...color) }, uK: { value: 0 }, uW: { value: w } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: GLSL_NOISE + `varying vec2 vU; uniform float uTime,uK,uW; uniform vec3 uC; void main(){ vec2 p=vec2(vU.x*uW,vU.y*2.5); float n=fbm(vec2(p.x*1.6,p.y*1.1-uTime*.55)), n2=vn(vec2(p.x*5.,p.y*2.6-uTime*1.3)); float col=pow(max(.5+.5*sin(p.x*7.+n*5.),0.),6.); float f=(1.-smoothstep(.15,1.,vU.y+(n-.5)*.5))*uK; float base=exp(-vU.y*7.)*1.1; float a=f*(.18+.55*n*n2*1.8+.42*col*(.4+n))+base*f*.8; gl_FragColor=vec4(uC*a*1.25,a*.30); }`,
  });
  const g = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); g.position.y = h / 2; g.renderOrder = 12; return g;
}

const iron = c => M(L.metal, { metal: .7, c, over: 0, uv: 1.2 });
/** Котелок Марты с половником: стоит на камнях у огня. Сам суп отдельно, его видно, только пока он есть. */
export function potMesh() {
  const k = new Kit(0), s = new Kit(0); k.lathe([[0, 0], [.16, .015], [.245, .13], [.25, .23], [.215, .31], [.24, .33], [.23, .35], [.20, .335], [.205, .27], [0, .265]], 14, iron([.62, .62, .70]), { crease: .3 });
  for (let i = 0; i < 7; i++) { const a = (i + .5) / 7 * Math.PI; k.with([Math.cos(a) * .235, .33 + Math.sin(a) * .22, 0, 0, 0, a], q => q.box(.022, .112, .022, iron([.8, .8, .9]), { bevel: .005 })); }
  k.with([.10, .27, -.05, .5, .30, -.50], q => { q.lathe([[.016, 0], [.018, .42], [0, .43]], 6, M(L.wood, { c: [.80, .56, .36], over: 0, uv: 1 }), { crease: 1 }); });
  s.with([0, .285, 0], q => q.lathe([[.205, 0], [0, .012]], 14, M(L.plaster, { c: [1.25, .62, .20], over: 0, uv: 1.5 }))); for (let i = 0; i < 7; i++) { const a = i * 2.4, r = .05 + .018 * i; s.with([Math.cos(a) * r, .295, Math.sin(a) * r, a], q => q.box(.036, .018, .026, M(L.plaster, { c: i % 3 ? [1.5, .55, .12] : [.45, .85, .28], over: 0 }), { bevel: .005 })); }
  const m = meshOf(k), soup = meshOf(s, { cast: false }); m.add(soup); m.userData.soup = soup; return m;
}
