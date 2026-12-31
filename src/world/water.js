// Вода: пруды с неровным берегом, струйки по стенам, капли и круги.
import * as THREE from 'three';
import { U, FAR_A, GLSL_LF, GLSL_NOISE, GLSL_WATER, GLSL_WAVE } from '../gfx/shared.js';
import { M } from '../gfx/kit.js';
import { WALL, FLOOR, PIT, LOW, WATER } from './grid.js';
import { CUT } from './veil.js';
import { LAYER as L } from './themes.js';
import { clamp, smooth, fbm2, rnd } from '../core/util.js';

export const WY = -.24, DEPTH = 1.1; // уровень воды и глубина
const BANK = .20, SLOPE = .5;

/** Расстояние до кромки: больше нуля в воде, меньше нуля на суше. Углы скруглены, берег неровный. */
export function shoreField(grid, seed, basin = false) {
  const W = grid.w, H = grid.h, near = new Uint8Array(W * H); let any = false;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (grid.at(i, j) === WATER) { any = true; for (let q = -3; q <= 3; q++) for (let p = -3; p <= 3; p++) if (i + p >= 0 && j + q >= 0 && i + p < W && j + q < H) near[(j + q) * W + i + p] = 1; }
  const dist = (x, z, i, j) => Math.hypot(x - clamp(x, i, i + 1), z - clamp(z, j, j + 1));
  const f = (x, z) => {
    const ci = Math.floor(x), cj = Math.floor(z); if (ci < 0 || cj < 0 || ci >= W || cj >= H || !near[cj * W + ci]) return -3; const own = grid.at(ci, cj);
    if (own !== WATER && own !== WALL) { let d = 3; for (let j = cj - 3; j <= cj + 3; j++) for (let i = ci - 3; i <= ci + 3; i++) if (grid.at(i, j) === WATER) d = Math.min(d, dist(x, z, i, j)); return -d - (basin ? .02 : BANK); }
    let sum = 0; for (let j = cj - 3; j <= cj + 3; j++) for (let i = ci - 3; i <= ci + 3; i++) { const c = grid.at(i, j); if (c === WATER || c === WALL) continue; sum += Math.exp(-4.5 * dist(x, z, i, j)); }
    let d = sum > 1e-6 ? Math.max(0, -Math.log(sum) / 4.5) : 3; if (basin) return Math.min(3, d + .02);
    d += (fbm2(x * .85, z * .85, seed, 3) - .5) * .85 * smooth(0, .4, d); return clamp(d - BANK, -BANK, 3);
  };
  f.any = any; return f;
}
/** Высота дна по расстоянию до кромки. */
export const bedY = s => (s < 0 ? WY * (1 - clamp(-s / BANK)) : WY - (DEPTH + WY) * (1 - Math.exp(-s / SLOPE)));

/** Берега и дно. */
export function buildBanks(k, grid, shore, theme, basin) {
  const m = M(L.dirt, { world: true, uv: theme.uvF, over: 1, c: theme.soil || [1, 1, 1] }), N = 5, e = .04;
  for (let j = 0; j < grid.h; j++) for (let i = 0; i < grid.w; i++) {
    if (grid.at(i, j) !== WATER) continue;
    if (basin) { k.quad([i, -DEPTH * .75, j], [i, -DEPTH * .75, j + 1], [i + 1, -DEPTH * .75, j + 1], [i + 1, -DEPTH * .75, j], [0, 1, 0], M(L.fancy, { world: true, uv: .25, over: .2 })); continue; }
    const P = [], Q = [], I = [], UV = [];
    for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) {
      // точка чуть внутри клетки, чтобы на границе с полом высота была ровно нулевой
      const x = i + clamp(a / N, 1e-4, 1 - 1e-4), z = j + clamp(b / N, 1e-4, 1 - 1e-4), h = (u, v) => bedY(shore(clamp(u, i + 1e-4, i + 1 - 1e-4), clamp(v, j + 1e-4, j + 1 - 1e-4))), y = h(x, z), dx = h(x + e, z) - h(x - e, z), dz = h(x, z + e) - h(x, z - e), l = Math.hypot(dx, 2 * e, dz);
      P.push(i + a / N, y, j + b / N); Q.push(-dx / l, 2 * e / l, -dz / l); { const g = Math.hypot(dx, dz) || 1; UV.push([i + a / N - y * dx / g * .9, j + b / N - y * dz / g * .9]); } // на откосе рисунок не растягивается
      if (a < N && b < N) { const o = b * (N + 1) + a; I.push(o, o + N + 1, o + 1, o + 1, o + N + 1, o + N + 2); }
    }
    k.mesh(P, Q, I, m, n => UV[n]);
  }
}

let mat = null;
/** Поверхность: глубина цветом, рябь, круги, отсветы огней, пена у берега. */
export function waterMat() {
  if (mat) return mat; const pick = {}; for (const n of ['uTime', 'uLvl', 'uLvlRect', 'uDetail', 'uLF0', 'uLF1', 'uLFRect', 'uZone', 'uAmbS', 'uAmbB', 'uWater', 'uWatC', 'uWatD', 'uWatE', 'uWatK', 'uRip', 'uHero']) pick[n] = U[n];
  mat = new THREE.ShaderMaterial({
    uniforms: pick, transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `uniform float uTime; uniform vec4 uLvlRect; uniform sampler2D uLvl; varying vec3 vW; ${GLSL_WAVE}
      void main(){ vec4 w = modelMatrix*vec4(position,1.); w.y += waveH(w.xz, uTime); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`uniform sampler2D uLvl, uDetail; uniform vec4 uLvlRect, uWater, uWatE, uRip[10], uHero; uniform vec3 uAmbS, uWatC, uWatD; uniform float uTime, uWatK; varying vec3 vW;
      ${GLSL_NOISE} ${GLSL_LF} ${GLSL_WATER}
      void main(){
        vec2 p = vW.xz; float t = uTime; vec4 lv = texture2D(uLvl, (p - uLvlRect.xy)*uLvlRect.zw); float h = waveH(p, t), s = shoreS(lv.a) + h*1.8; // набегает на берег и отходит
        vec2 n = (texture2D(uDetail, p*.15 + vec2(t*.010, t*.007)).rg + texture2D(uDetail, p*.21 - vec2(t*.008, -t*.011) + .37).rg - 1.) * .30;
        n -= vec2(waveH(p + vec2(.05, 0.), t) - h, waveH(p + vec2(0., .05), t) - h) * 62.;
        float nz = texture2D(uDetail, p*.09 + t*.004).a - .5, nq = texture2D(uDetail, p*.41 + 3.7).a - .5;
        for (int i=0;i<10;i++) { vec4 r = uRip[i]; if (r.w <= 0.) continue; vec2 d = p - r.xy; float l = length(d) + 1e-3, w = l - r.z*.95, k = r.w*exp(-w*w*55.)*exp(-r.z*1.5); n += d/l*sin(clamp(w*24., -7.8, 7.8))*k; }
        // у самой стены вода мелеет для взгляда: камень уходит вглубь постепенно, без ровной линии
        float mW = .45 - sin(asin(clamp(1. - 2.*lv.r, -1., 1.))/3.), wl = max(0., mW - .085 + nz*.16 + nq*.07 + dot(n, vec2(.05)));
        float dep = (uWater.y + uWater.x) * (1. - exp(-max(s, 0.)/${SLOPE.toFixed(2)})) * (1. - exp(-wl*3.6)), sh = mix(.42, 1., smoothstep(-.02, .62, mW + nz*.22));
        vec3 N = normalize(vec3(n.x, 1., n.y)), V = normalize(cameraPosition - vW), R = reflect(-V, N), lc, ld, lr, l2; float lf, f2;
        lfSample(vW, n*.7, lc, ld, lf); lfSample(vW, R.xz/max(R.y, .3)*1.3, lr, l2, f2);
        vec3 amb = mix(uAmbS, uAmbB, zoneK(p)); lc += vec3(.55,.62,.72)*.16*smoothstep(7., 1., length(p - uHero.xz)); lc *= sh; amb *= .35 + .65*sh; lr *= .4 + .6*sh;
        float fr = .04 + .96*pow(1. - max(dot(N, V), 0.), 5.), T = exp(-dep*1.9);
        vec3 body = mix(uWatC, uWatD, smoothstep(.05, .80, dep));
        vec3 c = body*(lc*1.15 + amb*2.4 + .10*sh)*(1. - T);
        c += uWatC*caust(p*1.55 + n*.6, t*1.3)*(lc*.42 + amb*.7 + .015)*(1. - .6*T)*smoothstep(.0, .5, wl); // светлая сетка у поверхности
        c += (lr*.55 + amb*1.2)*fr*1.5 + lc*pow(max(dot(normalize(vec3(R.x*.8, R.y, R.z*.8)), normalize(ld)), 0.), 90.)*.55*lf;
        // кромка: пена и бегущие к берегу полоски
        float ed = s + nz*.10 + .018*sin(t*1.4 + p.x*2.3 + p.y*1.7), foam = smoothstep(.075, .0, ed), ln = smoothstep(.80, 1., sin(ed*24. - t*1.25 + nz*9.))*smoothstep(.62, .08, ed)*smoothstep(.02, .10, ed);
        foam *= smoothstep(.02, .30, wl); ln *= smoothstep(.02, .30, wl);
        c += (lc + amb*1.6)*mix(vec3(1.), uWatC/max(uWatC.r, max(uWatC.g, uWatC.b)), .45)*(foam*.42 + ln*.15);
        float al = clamp((1. - T)*.92 + fr*(.25 + .75*smoothstep(0., .2, wl)) + foam*.45 + ln*.12, 0., 1.);
        // в тихих местах у стен и берега собирается ряска, намерзает лёд или держится тёмная пена
        float mk = uWatK*(1. - smoothstep(.02, .74, min(mW, max(s, 0.)*.8 + .16) - nz*1.25 - nq*.35)); vec3 lt = lc*1.15 + amb*2.2;
        if (mk > .03) {
          if (uWatE.w > .5 && uWatE.w < 1.5) { // тонкий ломаный лёд
            vec2 q = p*2.1, c0 = floor(q); float d1 = 9., d2 = 9., id = 0.; for (int b=-1;b<=1;b++) for (int a=-1;a<=1;a++) { vec2 o = c0 + vec2(float(a), float(b)), r = o + .15 + .7*h22(o) - q; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; id = h21(o + 3.1); } else d2 = min(d2, d); }
            float cr = sqrt(d2) - sqrt(d1), pl = smoothstep(.0, .05, mk*1.25 - id*.85)*smoothstep(.02, .06, cr), rim = pl*smoothstep(.15, .05, cr);
            c = mix(c, uWatE.rgb*lt*(.42 + .34*id + .25*nq) + rim*lt*.28, pl*.72); al = mix(al, .80, pl);
          } else {
            vec2 q = (p + n*.03 + vec2(h, -h)*1.4 + vec2(sin(t*.21 + p.y), cos(t*.17 + p.x))*.02)*(uWatE.w > 1.5 ? 8. : 10.5), c0 = floor(q); float best = 1., id = 0.;
            for (int b=-1;b<=1;b++) for (int a=-1;a<=1;a++) { vec2 o = c0 + vec2(float(a), float(b)); vec3 r = h32(o); if (r.z > mk*1.15) continue; float d = length(q - o - .15 - .7*r.xy)/(.30 + .34*fract(r.z*7.3)); if (d < best) { best = d; id = fract(r.x*5.1 + r.y*3.7); } }
            float lf0 = smoothstep(1., .80, best); if (uWatE.w > 1.5) lf0 *= .35 + .65*smoothstep(.35, .95, best);
            c = mix(c, uWatE.rgb*lt*(.55 + .75*id)*(1.08 - .45*best*best), lf0); al = max(al, lf0*.96);
          }
        }
        gl_FragColor = vec4(c, al);
      }`,
  });
  return mat;
}
/** Туман над прудом кончается у воды, а не у дна: перед самой водой её расстояние пишется в четвёртый канал картинки. */
let far = null; const farMat = () => far || (far = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime }, transparent: true, depthWrite: false, blending: THREE.NoBlending, vertexShader: `uniform float uTime; ${GLSL_WAVE}\n void main(){ vec4 w = modelMatrix*vec4(position,1.); w.y += waveH(w.xz, uTime); gl_Position = projectionMatrix*viewMatrix*w; }`, fragmentShader: `void main(){ gl_FragColor = vec4(${FAR_A}); }` }));
export function buildWater(grid) {
  const P = [], I = []; for (let j = 0; j < grid.h; j++) for (let i = 0; i < grid.w; i++) if (grid.at(i, j) === WATER) for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) { const o = P.length / 3, x0 = i + a / 3, z0 = j + b / 3, x1 = i + (a + 1) / 3, z1 = j + (b + 1) / 3; P.push(x0, WY, z0, x0, WY, z1, x1, WY, z1, x1, WY, z0); I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  if (!P.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const m = new THREE.Mesh(g, waterMat()); m.renderOrder = 1; m.matrixAutoUpdate = false;
  const d = new THREE.Mesh(g, farMat()); d.renderOrder = .5; d.matrixAutoUpdate = false; d.onBeforeRender = r => r.getContext().colorMask(false, false, false, true); d.onAfterRender = r => r.getContext().colorMask(true, true, true, false); m.add(d); return m;
}

/** Места, где по стене сочится вода: только на стенах, обращённых к камере. */
export function pickSeeps(runs, rng, k, shore) {
  const S = []; if (k <= 0) return S;
  for (const r of rng.shuffle([...runs])) {
    const len = r.e - r.s; if (len < 2) continue;
    for (let n = 0; n < Math.ceil(len / 7); n++) {
      const t = rng.range(.6, len - .6), x = r.hor ? r.s + t : r.line, z = r.hor ? r.line : r.s + t, wet = shore(x + r.nx * .5, z + r.nz * .5) > -1.2; if (!rng.chance(k * (wet ? 1.5 : .62)) || S.some(q => Math.hypot(q.x - x, q.z - z) < 3.6)) continue;
      S.push({ x, z, nx: r.nx, nz: r.nz, w: rng.range(.45, 1.15), run: r, t });
    }
  }
  return S;
}
/** Вписать струйки в карту уровня: высокие значения влаги. */
export function seepMark(S) {
  const C = new Map(); for (const q of S) { const i0 = Math.floor(q.x - 2), j0 = Math.floor(q.z - 2); for (let j = j0; j < j0 + 5; j++) for (let i = i0; i < i0 + 5; i++) { const k = i + ',' + j; if (!C.has(k)) C.set(k, []); C.get(k).push(q); } }
  return (x, z) => { const l = C.get(Math.floor(x) + ',' + Math.floor(z)); if (!l) return 0; let m = 0; for (const q of l) { const dx = x - q.x, dz = z - q.z, a = Math.abs(q.nx ? dz : dx), d = q.nx ? dx * q.nx : dz * q.nz; m = Math.max(m, smooth(q.w + .35, q.w * .55, a) * (d < 0 ? smooth(-.8, -.4, d) : smooth(1.05, .35, d))); } return m; };
}

/** Жизнь воды рядом с героем: капли со стен, круги, светляки над прудом. */
export class WaterLife {
  constructor(out, fx, audio) { this.o = out; this.fx = fx; this.audio = audio; this.rip = 0; this.wait = []; this.t = 0; this.pondT = 0; this.hush = 2 + 5 * rnd.next(); for (const r of U.uRip.value) r.set(0, 0, 9, 0); for (const s of out.seeps) s.next = rnd.next() * 3; }
  ripple(x, z, k = 1) { U.uRip.value[this.rip = (this.rip + 1) % 10].set(x, z, 0, k * .55); }
  /** Всплеск: круги и брызги, если место в воде. */
  splash(x, z, k = 1) {
    const g = this.o.grid, wet = g.at(Math.floor(x), Math.floor(z)) === WATER, c = this.o.drop; if (wet) this.ripple(x, z, k);
    this.fx.burst(Math.round(2 + k * 5), x, wet ? WY + .02 : .02, z, { v0: .5 + k * .5, v1: 1.1 + k * 1.6, up: 1.2, r: .03, c, a: .75, life: .28 + k * .1, s: .012 + k * .012, g: -9, tile: 9, add: .4, lit: 1 }); return wet;
  }
  update(dt, x, z, wade) {
    this.t += dt; this.o.shoal?.update(dt, x, z, wade); for (const r of U.uRip.value) if (r.w > 0) { r.z += dt; if (r.z > 3) r.w = 0; }
    const fx = this.fx, H = this.o.theme.wallH, c = this.o.drop;
    for (const s of this.o.seeps) {
      if (Math.abs(s.x - x) > 13 || Math.abs(s.z - z) > 13 || (s.next -= dt) > 0) continue; s.next = .5 + rnd.next() * 2.6; // капля срывается с карниза
      const a = (rnd.next() - .5) * s.w * 1.6, px = s.x + s.nx * .2 + (s.nx ? 0 : a), pz = s.z + s.nz * .2 + (s.nx ? a : 0), y0 = (this.o.veil && this.o.veil.at(Math.floor(s.x - s.nx * .5), Math.floor(s.z - s.nz * .5)) > .5 ? CUT : H) - .16, gy = this.o.grid.floorY(px, pz) < -.3 ? WY : 0, T = Math.sqrt(2 * (y0 - gy) / 9.8);
      fx.p({ x: px, y: y0, z: pz, vy: -.01, g: -9.8, life: T, s: .030, c, a: .9, a1: .9, tile: 3, mode: 1, add: .35, lit: 1 }); this.wait.push({ t: this.t + T, x: px, z: pz });
    }
    for (let i = this.wait.length - 1; i >= 0; i--) { const w = this.wait[i]; if (w.t > this.t) continue; this.wait.splice(i, 1); const wet = this.splash(w.x, w.z, wet0(this.o.grid, w) ? .55 : .15); if (this.audio && this.t > this.hush && Math.hypot(w.x - x, w.z - z) < 10) { this.hush = this.t + (rnd.next() < .15 ? .35 + .5 * rnd.next() : 4 + 12 * rnd.next() ** 1.4); this.audio.play('drip', { x: w.x, z: w.z, v: wet ? .8 : .5 }); } } // падают часто, слышно редкую, и паузы всё время разные
    if ((this.pondT -= dt) < 0 && this.o.pondPts.length) { // над прудом: редкие круги и светляки
      this.pondT = .28; const q = this.o.pondPts[Math.floor(rnd.next() * this.o.pondPts.length)]; if (Math.abs(q.x - x) < 13 && Math.abs(q.z - z) < 13) { const X = q.x + rnd.next() - .5, Z = q.z + rnd.next() - .5; if (rnd.next() < .22) this.ripple(X, Z, .35); fx.p({ x: X, y: WY + .1 + rnd.next() * .5, z: Z, vx: (rnd.next() - .5) * .25, vy: .10 + rnd.next() * .16, vz: (rnd.next() - .5) * .25, life: 3.2 + rnd.next() * 2, s: .020, s1: .034, c: this.o.fly, a: .95, a1: 0, sway: .8, tile: 0, add: 1 }); }
    }
  }
}
const wet0 = (g, w) => g.at(Math.floor(w.x), Math.floor(w.z)) === WATER;
void WALL; void FLOOR; void PIT; void LOW;
