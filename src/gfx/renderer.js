// Конвейер кадра: световое поле → тени → сцена в HDR → туман с объёмным светом → сияние → цветокоррекция.
import * as THREE from 'three';
import { U, Pass, GLSL_NOISE } from './shared.js';
import { LightField } from './lightfield.js';
import { makeDetail } from './forge.js';
import { Adapt } from './adapt.js';
import { clamp } from '../core/util.js';

const CU = 'vec2 cu(vec2 u, vec4 s){ return min(u*s.xy, s.zw); }\n'; // точка в занятой части буфера
const QUAL = {
  low: { msaa: 0, scale: .62, shadow: 768, fog: 4, max: 1.0 },
  mid: { msaa: 2, scale: .8, shadow: 1024, fog: 6, max: 1.25 },
  high: { msaa: 2, scale: 1, shadow: 1536, fog: 8, max: 1.5 }, // сглаживание ×4 стоило четверть кадра, и чёткость падала; ×2 при полной чёткости выглядит лучше
};

export class Gfx {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.autoClear = false;
    r.info.autoReset = false;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = true;
    this.cam = new THREE.PerspectiveCamera(33, 1.6, 2, 90);
    this.lf = new LightField(r);
    U.uDetail.value = makeDetail(r);

    // Один и тот же ключевой источник с тенями: в подземелье это свет над героем, в городе — луна
    const k = this.key = new THREE.SpotLight(0xffffff, 1, 0, 1, 1, 0);
    k.castShadow = true; k.shadow.mapSize.set(1024, 1024); k.shadow.bias = -.0012; k.shadow.normalBias = .02; k.shadow.radius = 2.2;
    k.shadow.camera.near = 1; k.shadow.camera.far = 90;
    this.scene.add(k, k.target);

    // Даль для тумана лежит в четвёртом канале картинки. Прозрачное рисуется после этой пустышки и меняет только цвет.
    const gl = r.getContext(), lid = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'void main(){ gl_Position = vec4(2., 2., 2., 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }' }));
    lid.frustumCulled = false; lid.renderOrder = -1e9; lid.onBeforeRender = () => gl.colorMask(true, true, true, false); this.scene.add(lid);

    this.void = new THREE.Color(0, 0, 0); // цвет темноты за стенами
    this.dist = new THREE.Scene(); // спрайты искажения воздуха
    this.over = new THREE.Scene(); // поверх всего, без тумана (полоски здоровья)
    this.post = {
      expo: 1.12, bloom: .5, thr: 1.0, vig: .55, sat: 1.12, con: 1.04,
      lift: new THREE.Color(0, 0, 0), gain: new THREE.Color(1, 1, 1), sh: new THREE.Color(1, 1, 1), hi: new THREE.Color(1, 1, 1), // оттенки теней и светов
      hurt: 0, fade: 0, dead: 0,
    };
    this.fog = { dens: .10, height: 1.1, amb: new THREE.Color(.02, .025, .035), amb2: new THREE.Color(.02, .025, .035), noise: .22, light: 1, depthC: new THREE.Color(.01, .012, .02), drift: .12 };
    this.quality = 'high'; this.auto = true; this.scale = 1;
    this.gpuMs = 0; this.ad = new Adapt();
    this._initPasses();
    this._initTimer();
    this.setQuality('high');
  }

  _initPasses() {
    const v = x => ({ value: x });
    this.pFog = new Pass(GLSL_NOISE + /* glsl */`
      uniform sampler2D tD, uLF0; uniform vec4 uLFRect, uF; uniform vec2 uPZ; uniform vec3 uAmb, uAmb2, uDeep, uCam; uniform vec4 uZone; uniform mat4 uIVP; uniform float uTime, uL, uN; out vec4 o;
      float zoneK(vec2 p){ float a = sin(p.x*uZone.x + uZone.z + 1.4*sin(p.y*uZone.y*.7 + uZone.w)) * .5 + cos(p.y*uZone.y*1.25 - uZone.z + .9*sin(p.x*uZone.x*.6)) * .5; return smoothstep(-.55, .55, a); }
      void main(){
        float z = texelFetch(tD, ivec2(gl_FragCoord.xy)*2 + 1, 0).a; vec4 p = uIVP * vec4(vUv*2.-1., uPZ.x + uPZ.y/max(z, 1e-3), 1.); vec3 w = p.xyz/p.w, d = w - uCam;
        if (z > .95) { o = vec4(0,0,0,1); return; } // пустота за стенами: только её собственный цвет
        float H = uF.y*2.4, t0 = clamp((H - uCam.y)/d.y, 0., 1.);
        if (w.y >= H) { o = vec4(0,0,0,1); return; }
        vec3 aB = mix(uAmb, uAmb2, zoneK(w.xz)); float j = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715)))), len = length(d)*(1.-t0), ds = len/uN, T = 1.; vec3 L = vec3(0);
        for (float i=0.; i<uN; i++) {
          vec3 q = uCam + d*(t0 + (1.-t0)*(i+j)/uN);
          vec2 m = q.xz*uF.z + vec2(uTime*uF.w, uTime*uF.w*.6);
          float n = vn(m*1.7 + q.y*.6)*.6 + vn(m*4.1 - uTime*uF.w*1.3)*.4;
          float de = uF.x*exp(-max(q.y,0.)/uF.y)*(.25 + 1.5*n*n*1.6);
          vec3 li = texture(uLF0, (q.xz-uLFRect.xy)*uLFRect.z).rgb*exp2(-max(0.,q.y-1.6)*.7); { float m = max(li.r, max(li.g, li.b)); li *= uL / (1. + m * .75); }
          vec3 am = q.y < 0. ? mix(aB, uDeep, clamp(-q.y*.35,0.,1.)) : aB; if(q.y<0.) { de *= 1. - .1*q.y; li *= exp2(q.y*1.2); }
          float a = 1.-exp(-de*ds); L += T*a*(li + am); T *= 1.-a;
        }
        o = vec4(L, T);
      }`, { tD: v(null), uLF0: U.uLF0, uLFRect: U.uLFRect, uF: v(new THREE.Vector4()), uAmb: v(this.fog.amb), uAmb2: v(this.fog.amb2), uZone: U.uZone, uDeep: v(this.fog.depthC), uCam: v(new THREE.Vector3()), uIVP: v(new THREE.Matrix4()), uTime: U.uTime, uL: v(1), uN: v(8), uPZ: v(new THREE.Vector2()) });
    this.pBright = new Pass(CU + /* glsl */`uniform sampler2D t; uniform vec4 sT; uniform vec2 px; uniform float thr; out vec4 o;
      vec3 s(vec2 d){ vec3 c = min(texture(t, cu(vUv+d*px, sT)).rgb, vec3(24.)); float l = max(c.r,max(c.g,c.b)); float k = max(0., l-thr)/max(l,1e-4); float soft = clamp(l-thr*.6,0.,thr*.8); soft = soft*soft/(3.2*thr); k = max(k, soft/max(l,1e-4)); return c*k; }
      void main(){ vec3 a=s(vec2(-.5)),b=s(vec2(.5,-.5)),c=s(vec2(-.5,.5)),d=s(vec2(.5)); 
        float wa=1./(1.+dot(a,vec3(.33))),wb=1./(1.+dot(b,vec3(.33))),wc=1./(1.+dot(c,vec3(.33))),wd=1./(1.+dot(d,vec3(.33)));
        o = vec4((a*wa+b*wb+c*wc+d*wd)/(wa+wb+wc+wd),1.); }`, { t: v(null), sT: v(null), px: v(new THREE.Vector2()), thr: v(1) });
    this.pDown = new Pass(CU + /* glsl */`uniform sampler2D t; uniform vec4 sT; uniform vec2 px; out vec4 o; vec4 T(float x, float y){ return texture(t, cu(vUv + px*vec2(x, y), sT)); } void main(){
      o = (T(0.,0.)*4. + T(-1.,-1.) + T(1.,-1.) + T(-1.,1.) + T(1.,1.))/8.; }`, { t: v(null), sT: v(null), px: v(new THREE.Vector2()) });
    this.pUp = new Pass(CU + /* glsl */`uniform sampler2D t, tb; uniform vec4 sT, sB; uniform vec2 px; uniform float k; out vec4 o; vec4 T(float x, float y){ return texture(t, cu(vUv + px*vec2(x, y), sT)); } void main(){
      vec4 s = T(-1.,0.)+T(1.,0.)+T(0.,1.)+T(0.,-1.); s = s*2. + T(-.7,-.7)+T(.7,-.7)+T(-.7,.7)+T(.7,.7);
      o = texture(tb, cu(vUv, sB)) + s/12.*k; }`, { t: v(null), tb: v(null), sT: v(null), sB: v(null), px: v(new THREE.Vector2()), k: v(1) });
    // crisp(): выборка Катмулла и Рома в пять касаний, по MJP (лицензия MIT), https://gist.github.com/TheRealMJP/c83b8c0f46b63f3a88a5986f4fa982b1
    this.pFinal = new Pass(GLSL_NOISE + CU + /* glsl */`
      uniform sampler2D tS, tB, tV, tX; uniform vec4 uG, sS, sB, sV, sX; uniform vec3 uLift, uGain, uSh, uHi; uniform vec4 uE; uniform vec2 px, pv; uniform float uTime, uDist, uAA, uUp; out vec4 o;
      vec3 tone(vec3 x){ x = max(x,0.); float l = max(x.r,max(x.g,x.b)); // мягкое плечо с сохранением оттенка
        vec3 a = (x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); float m = (l*(2.51*l+.03))/(l*(2.43*l+.59)+.14); vec3 b = x/max(l,1e-4)*m; return clamp(mix(a,b,.45),0.,1.); }
      vec3 scene(vec2 uv){ return texture(tS, cu(uv, sS)).rgb; }
      vec4 W(vec2 u){ vec3 c = max(texture(tS, cu(u, sS)).rgb, 0.); return vec4(c/(1.+max(c.r,max(c.g,c.b))), 1.); }
      vec3 crisp(vec2 uv){ // бикубическая выборка в пять касаний: увеличенная картинка без ступенек и мыла
        vec2 s = uv/px, b = floor(s-.5)+.5, f = s-b, w0 = f*(-.5+f*(1.-.5*f)), w1 = 1.+f*f*(-2.5+1.5*f), w2 = f*(.5+f*(2.-1.5*f)), w3 = f*f*(-.5+.5*f), w = w1+w2, a = (b-1.)*px, m = (b+w2/w)*px, e = (b+2.)*px;
        vec4 r = W(m)*w.x*w.y + W(vec2(m.x,a.y))*w.x*w0.y + W(vec2(a.x,m.y))*w0.x*w.y + W(vec2(e.x,m.y))*w3.x*w.y + W(vec2(m.x,e.y))*w.x*w3.y;
        vec3 c = max(r.rgb/r.a, 0.); return c/max(1.-max(c.r,max(c.g,c.b)), .03); }
      void main(){
        vec2 uv = vUv; float ab = 0.;
        if (uDist > .5) { vec2 d = texture(tX, cu(uv, sX)).rg; uv += d*.06; ab = length(d); }
        vec3 c = uUp > .5 ? crisp(uv) : scene(uv);
        if (uAA > .5) { // лёгкое сглаживание для режима без MSAA
          vec3 L = vec3(.3,.59,.11); vec3 cn=scene(uv+vec2(0,px.y)), cs=scene(uv-vec2(0,px.y)), ce=scene(uv+vec2(px.x,0)), cw=scene(uv-vec2(px.x,0));
          float n=dot(cn,L)/(1.+dot(cn,L)), s=dot(cs,L)/(1.+dot(cs,L)), e=dot(ce,L)/(1.+dot(ce,L)), w=dot(cw,L)/(1.+dot(cw,L)), m=dot(c,L)/(1.+dot(c,L));
          float mx=max(m,max(max(n,s),max(e,w))), mn=min(m,min(min(n,s),min(e,w)));
          if (mx-mn > max(.02,mx*.10)) { vec2 g = vec2(n-s, w-e); g = g/(abs(g.x)+abs(g.y)+1e-4); vec3 q = .5*(scene(uv+g*px*.75)+scene(uv-g*px*.75)); c = mix(c,q,.75); } }
        vec4 f = (texture(tV,cu(uv+pv*vec2(.7,.3),sV))+texture(tV,cu(uv+pv*vec2(-.7,-.3),sV))+texture(tV,cu(uv+pv*vec2(-.3,.7),sV))+texture(tV,cu(uv+pv*vec2(.3,-.7),sV)))*.25;
        c = c*f.a + f.rgb;
        c += texture(tB, cu(uv, sB)).rgb*uG.y;
        vec2 q = vUv-.5; float r2 = dot(q,q);
        c *= uG.x * (1. - uG.z*smoothstep(.08,.62,r2*1.35));
        c = tone(c);
        float l = dot(c, vec3(.2126,.7152,.0722));
        { float mxc = max(c.r,max(c.g,c.b)), mnc = min(c.r,min(c.g,c.b)), sat = (mxc-mnc)/max(mxc,1e-3); float hot = smoothstep(.10,.42,c.r-c.b)*smoothstep(-.02,.14,c.r-c.g); c = mix(vec3(l), c, uG.w*(1.+.28*(1.-sat))*(1.-uE.z*.85*(1.-.8*hot))); c *= mix(vec3(1.), vec3(.42,.50,.66), uE.z*(1.-hot)); } // бледные цвета усиливаем больше, чем яркие
        c *= mix(mix(uSh, uHi, smoothstep(.015,.42,l)), vec3(1.), uE.z);
        c = c*uGain + uLift*(1.-c);
        c = mix(c, c*c*(3.-2.*c), uE.w);
        float ed = smoothstep(.10,.55,r2); // красная кромка при ранении
        c = mix(c, vec3(.35,.01,.005)*(.4+l), ed*uE.x);
        c = pow(max(c,0.), vec3(1./2.2));
        c += (h21(gl_FragCoord.xy + fract(uTime)*61.) - .5)*.018;
        o = vec4(c*(1.-uE.y), 1.);
      }`, { tS: v(null), tB: v(null), tV: v(null), tX: v(null), uG: v(new THREE.Vector4()), uLift: v(this.post.lift), uGain: v(this.post.gain), uSh: v(this.post.sh), uHi: v(this.post.hi), uE: v(new THREE.Vector4()), px: v(new THREE.Vector2()), pv: v(new THREE.Vector2()), uTime: U.uTime, uDist: v(0), uAA: v(0), uUp: v(0), sS: v(null), sB: v(null), sV: v(null), sX: v(null) });
  }

  _initTimer() {
    const gl = this.r.getContext(); this.tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.queries = []; this.qLive = null;
  }

  setQuality(q) {
    const c = QUAL[q], duo = !!this.can && q !== 'high', s = duo ? QUAL.mid.shadow : c.shadow, K = this.key.shadow, keep = duo && this.duo; this.quality = q; this.duo = duo;
    if (K.mapSize.x !== s) { K.mapSize.set(s, s); K.map?.dispose(); K.map = null; }
    this.pFog.u.uN.value = c.fog; this.dyn = 1; this.ad.reset(); this.resize(!keep);
  }

  /** Размер холста и буферов. «Авто» переходит с mid на low прямо в бою, поэтому буферы у них общие (duo), отдельный только кадр без сглаживания. Буферы сразу полного размера: при смене чёткости рисуем в их угол, а память не трогаем, поэтому нет рывка. */
  resize(force) {
    const w = innerWidth, h = innerHeight, q = QUAL[this.duo ? 'mid' : this.quality], even = x => Math.max(2, Math.round(x / 2) * 2), full = q => q.scale * Math.min(devicePixelRatio || 1, q.max), part = this.duo ? full(QUAL.low) / full(QUAL.mid) : 1;
    const dpr = Math.min(devicePixelRatio || 1, q.max), cw = Math.max(2, Math.round(w * dpr)), ch = Math.max(2, Math.round(h * dpr)), W = even(cw * q.scale), H = even(ch * q.scale);
    if (this.cw !== cw || this.ch !== ch) { this.r.setPixelRatio(1); this.r.setSize(cw, ch, false); }
    this.cw = cw; this.ch = ch; this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    if (force || this.W !== W || this.H !== H) {
      this.W = W; this.H = H; for (const t of [this.rtA, this.rtB, this.rf, this.rx, ...(this.bl || []), ...(this.bu || [])]) t?.dispose();
      const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
      const mk = (w, h, o) => { const t = new THREE.WebGLRenderTarget(w, h, o); t.S = new THREE.Vector4(); t.W = w; t.H = h; return t; };
      const main = (w, h, samples) => mk(w, h, { ...o, depthBuffer: true, resolveDepthBuffer: false, samples }); this.rtA = main(W, H, q.msaa); this.rtB = this.duo ? main(even(W * part), even(H * part), 0) : null;
      this.rf = mk(W >> 1, H >> 1, o); this.rx = mk(W >> 2, H >> 2, o); this.bl = [];
      for (let i = 0, bw = W >> 1, bh = H >> 1; i < 6 && bw > 8 && bh > 8; i++, bw >>= 1, bh >>= 1) this.bl.push(mk(bw, bh, o));
      this.bu = this.bl.slice(0, -1).map(t => mk(t.W, t.H, o)); for (const t of [this.rtA, this.rtB, this.rf, this.rx, ...this.bl, ...this.bu]) if (t) this.r.initRenderTarget(t); this.r.setRenderTarget(null);
    }
    // внутренний размер подстраивается под скорость видеокарты
    const low = this.duo && this.quality === 'low', rt = this.rt = low ? this.rtB : this.rtA, k = this.dyn * (low ? part : 1), iw = this.iw = Math.min(rt.W, even(W * k)), ih = this.ih = Math.min(rt.H, even(H * k)), use = (t, w, h) => { w = Math.max(1, w); h = Math.max(1, h); t.width = w; t.height = h; t.viewport.set(0, 0, w, h); t.S.set(w / t.W, h / t.H, (w - .5) / t.W, (h - .5) / t.H); };
    use(this.rt, iw, ih); use(this.rf, iw >> 1, ih >> 1); use(this.rx, iw >> 2, ih >> 2); this.bl.forEach((t, i) => use(t, iw >> i + 1, ih >> i + 1)); this.bu.forEach((t, i) => use(t, iw >> i + 1, ih >> i + 1));
  }

  _least() { const q = QUAL[this.quality]; return clamp((this.quality === 'low' ? .48 : .56) / (q.scale * Math.min(devicePixelRatio || 1, q.max)), .5, 1); }
  /** Открывается новое место: чёткость выбираем заранее. */
  enter(kind) { if (!this.auto) return; const d = this.ad.enter(kind, this.gpuMs, this._least()); if (d) { this.dyn = d; this.resize(); } }
  /** Подстройка внутреннего разрешения под скорость видеокарты. */
  adapt(ms, js, skip) {
    if (!this.auto) return; const d = this.ad.push(ms, js, this.gpuMs, skip, this._least());
    if (d) { this.dyn = d; this.resize(); }
    if (!this.can || skip) return; const A = this.ad; // «Авто»: на слабой видеокарте переходим на простой режим, а когда стало легко, возвращаемся
    if (this.quality === 'mid') { this.stuck = A.d <= this._least() + .01 && A.med > 24 ? (this.stuck || 0) + 1 : 0; if (this.stuck > 200) { this.stuck = this.easy = 0; this.setQuality('low'); } }
    else if (this.quality === 'low') { this.easy = A.d > .99 && (A.med < 19 || (A.med < 26 && A.late < 4)) /* на экране в 50 Гц короче двадцати не бывает */ && !(this.gpuMs > 7) ? (this.easy || 0) + 1 : 0; if (this.easy > (this.back ||= 1500)) { this.easy = 0; this.back *= 3; this.setQuality('mid'); } }
  }

  /** Нарисовать кадр и в запасном режиме, чтобы переход на него в бою ничего не стоил. Только под занавесом. */
  spare(draw) { if (!this.duo) return; const q = this.quality; this.quality = q === 'low' ? 'mid' : 'low'; this.resize(); draw(); this.quality = q; this.resize(); }
  /** Без таймера видеокарты (Firefox, Safari) цену кадра узнаём под занавесом: рисуем его несколько раз подряд и ждём, пока видеокарта закончит. */
  gauge(draw) {
    if (this.tq || !this.auto) return; const run = n => { const t = performance.now(); for (let i = 0; i < n; i++) draw(); this.sync(); return (performance.now() - t) / n; };
    this.dyn = 1; this.resize();
    try { let ms = run(2) /* видеокарта разгоняется не сразу */; if (ms < 60) { run(2); ms = Math.min(run(5), run(5)); } this.dyn = this.ad.price(ms, this._least()); } catch (e) { console.warn(e); } // без замера чёткость подберётся на ходу
    this.resize(); draw();
  }
  /** Дождаться, пока видеокарта дорисует. Только под занавесом. */
  sync() { const gl = this.r.getContext(); this.r.setRenderTarget(null); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }

  render(dt, t) {
    const r = this.r, gl = r.getContext(), P = this.post, cam = this.cam;
    U.uTime.value = t;
    r.info.reset();
    // замер времени видеокарты
    if (this.tq && !this.qLive && this.queries.length < 3) { this.qLive = gl.createQuery(); gl.beginQuery(this.tq.TIME_ELAPSED_EXT, this.qLive); }

    cam.updateMatrixWorld();
    r.setRenderTarget(this.rt); r.setClearColor(this.void, 1); r.clear();
    r.render(this.scene, cam); gl.colorMask(true, true, true, true);

    // туман и лучи
    const f = this.pFog.u, F = this.fog;
    { const e = cam.projectionMatrix.elements; f.uPZ.value.set(-e[10], e[14] * .01); } f.tD.value = this.rt.texture; f.uF.value.set(F.dens, F.height, F.noise, F.drift); f.uCam.value.copy(cam.position); f.uL.value = F.light;
    f.uIVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
    this.pFog.render(r, this.rf);

    // сияние
    const bl = this.bl, bu = this.bu;
    this.pBright.u.t.value = this.rt.texture; this.pBright.u.sT.value = this.rt.S; this.pBright.u.px.value.set(1 / this.iw, 1 / this.ih); this.pBright.u.thr.value = P.thr;
    this.pBright.render(r, bl[0]);
    for (let i = 1; i < bl.length; i++) { this.pDown.u.t.value = bl[i - 1].texture; this.pDown.u.sT.value = bl[i - 1].S; this.pDown.u.px.value.set(1 / bl[i - 1].width, 1 / bl[i - 1].height); this.pDown.render(r, bl[i]); }
    let src = bl[bl.length - 1];
    for (let i = bl.length - 2; i >= 0; i--) {
      const u = this.pUp.u; u.t.value = src.texture; u.sT.value = src.S; u.tb.value = bl[i].texture; u.sB.value = bl[i].S; u.px.value.set(1 / src.width, 1 / src.height); u.k.value = .82;
      this.pUp.render(r, bu[i]); src = bu[i];
    }
    // искажения воздуха
    const hasX = this.dist.userData.active > 0;
    if (hasX) { r.setRenderTarget(this.rx); r.setClearColor(0x000000, 0); r.clear(true, false, false); r.render(this.dist, cam); }

    const u = this.pFinal.u;
    u.tS.value = this.rt.texture; u.tB.value = src.texture; u.tV.value = this.rf.texture; u.tX.value = this.rx.texture; u.sS.value = this.rt.S; u.sB.value = src.S; u.sV.value = this.rf.S; u.sX.value = this.rx.S;
    u.uG.value.set(P.expo, P.bloom / this.bl.length * 1.6, P.vig, P.sat); u.uE.value.set(P.hurt, P.fade, P.dead, (P.con - 1) * 4);
    u.px.value.set(1 / this.iw, 1 / this.ih); u.pv.value.set(1 / this.rf.width, 1 / this.rf.height); u.uDist.value = hasX ? 1 : 0; u.uAA.value = QUAL[this.quality].msaa ? 0 : 1; u.uUp.value = this.iw < this.cw * .97 ? 1 : 0;
    this.pFinal.render(r, null);
    if (this.over.children.length) r.render(this.over, cam);

    if (this.qLive) { gl.endQuery(this.tq.TIME_ELAPSED_EXT); this.queries.push(this.qLive); this.qLive = null; }
    while (this.queries.length && gl.getQueryParameter(this.queries[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.queries.shift();
      if (!gl.getParameter(this.tq.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpuMs = this.gpuMs ? this.gpuMs * .9 + ms * .1 : ms; }
      gl.deleteQuery(q);
    }
  }
}
