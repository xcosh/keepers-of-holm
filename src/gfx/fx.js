// Эффекты: частицы, пламя, следы клинка, отметины на полу, предупреждения об ударах, лучи, молнии.
import * as THREE from 'three';
import { U, Pass, GLSL_NOISE, GLSL_LF } from './shared.js';
import { TAU, clamp, lerp, rnd } from '../core/util.js';

const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
export const TILE = { glow: 0, smoke: 1, smoke2: 2, streak: 3, flame: 4, ring: 5, star: 6, drop: 7, shard: 8, dot: 9, flake: 10, splat: 11, crack: 12, scorch: 13, rune: 14, slash: 15, print: 16, rays: 17, puff: 18, wind: 19, cut: 20, crest: 21 };

function makeAtlas(r) {
  const rt = new THREE.WebGLRenderTarget(1024, 1536, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  new Pass(GLSL_NOISE + /* glsl */`out vec4 o;
  float sm(float a,float b,float x){ return smoothstep(a,b,x); }
  void main(){
    vec2 g = vUv*vec2(4.,6.); int id = int(floor(g.x)) + 4*int(floor(g.y)); vec2 p = fract(g)*2.-1.; float r = length(p), a = atan(p.y,p.x), v = 0., c = 1.;
    float edge = sm(1.,.86,max(abs(p.x),abs(p.y)));
    if(id==0){ v = exp(-r*r*5.)*sm(1.,.6,r); }
    else if(id==1||id==2){ vec2 q = p*1.6+float(id)*7.3; float n = fbm(q+fbm(q*1.7)*1.2); v = sm(1.,.15,r+(n-.5)*.9)*(.35+.9*n); c = .55+.6*fbm(q*1.3+vec2(.12,.2)); }
    else if(id==3){ v = exp(-p.y*p.y*60.)*sm(1.,.0,abs(p.x))*sm(-1.,.3,p.x); v += exp(-p.y*p.y*400.)*sm(.9,.1,abs(p.x)); }
    else if(id==4){ float n = fbm(p*2.2+3.); float w = (1.-p.y)*.36*sm(-1.,-.55,p.y)+.02; v = sm(w,w*.15,abs(p.x+(n-.5)*.5*(p.y+1.))) * sm(1.,.3,p.y+n*.4); }
    else if(id==5){ v = exp(-pow((r-.80)*11.,2.)) + .35*sm(.8,.3,abs(r-.62)*4.)*step(r,.82)*r; }
    else if(id==6){ v = exp(-abs(p.x)*26.)*exp(-abs(p.y)*2.6)+exp(-abs(p.y)*26.)*exp(-abs(p.x)*2.6)+exp(-r*r*26.); v *= edge; }
    else if(id==7){ float n = fbm(p*2.+9.); v = sm(.78,.62,r+(n-.5)*.7); c = .7+.5*sm(.3,-.3,p.x+p.y); }
    else if(id==8){ float d = max(abs(p.x*1.7+p.y*.4)-.35-.25*p.y, abs(p.y)-.8); v = sm(.05,-.05,d+(fbm(p*3.)-.5)*.25); c = .6+.5*sm(-.3,.3,p.x); }
    else if(id==9){ v = sm(.55,.25,r); }
    else if(id==10){ float n = fbm(p*1.9+21.); v = sm(.5,.4,r+(n-.5)*1.1); c=.6+.7*n; }
    else if(id==11){ float n = fbm(vec2(a*1.6+4.,r*1.2)), sp = 0.; for(int i=0;i<16;i++){ vec2 h = h22(vec2(float(i),3.)); float R = .35+.55*h.x, A = h.y*6.283; vec2 q = vec2(cos(A),sin(A)); float al = dot(p,q), pe = abs(dot(p,vec2(-q.y,q.x))); sp = max(sp, sm(.06+.05*h.x,.0,pe+max(0.,al-R)*2.+max(0.,-al)*4.)); sp = max(sp, sm(.05*h.y+.025,.01,length(p-q*(R+.08)))); } float b = sm(.50,.38,r+(n-.5)*.5); v = max(b,sp)*edge; c = .75+.4*fbm(p*4.); }
    else if(id==12){ float m = 0.; for(int i=0;i<11;i++){ vec2 h=h22(vec2(float(i),8.)); float A = (float(i)+h.x*.8)/11.*6.283; vec2 q=vec2(cos(A),sin(A)); float al=dot(p,q), pe=dot(p,vec2(-q.y,q.x))+(vn(vec2(al*7.+float(i)*9.,2.))-.5)*.20*sm(0.,.3,al); float L=.55+.4*h.y; m=max(m,step(0.,al)*sm(.030*(1.-al/L),.0,abs(pe)-.004)*sm(L,L*.75,al)); } m=max(m, sm(.20,.05,r+(fbm(p*5.)-.5)*.2)); v=m; }
    else if(id==13){ float n=fbm(p*3.1+5.); v = sm(.95,.15,r+(n-.5)*.55); v*=.55+.6*fbm(p*7.); }
    else if(id==14){ float l=0.; l+=sm(.018,.006,abs(r-.90)); l+=sm(.014,.004,abs(r-.80)); l+=sm(.014,.004,abs(r-.46)); float k=6.; float s=1e9; for(int t=0;t<2;t++){ float ph=float(t)*3.14159; for(int i=0;i<3;i++){ float A=ph+float(i)*2.0944+1.5708; vec2 q=vec2(cos(A),sin(A)); s=min(s,abs(dot(p,q)+.40)+step(.8,r)); } } l+=sm(.016,.005,s); float seg=fract(a/6.2832*18.); float ru=step(.82,r)*step(r,.885)*step(.28,seg)*step(seg,.72)*step(.35,vn(vec2(floor(a/6.2832*18.)*3.,r*60.))); l+=ru*.8; v=clamp(l,0.,1.); }
    else if(id==16){ /* след сапога: подушечка, свод, каблук; по краю светлый валик */ float A=length((p-vec2(.02,.34))/vec2(.36,.50)), H=length((p-vec2(0.,-.60))/vec2(.29,.27)), W=max(abs(p.x)-.17+.10*p.y,abs(p.y+.18)-.30)*3.+1.; float d=min(min(A,H),max(W,.80)); float n=fbm(p*5.+3.); d+=(n-.5)*.10; float in_=sm(1.02,.90,d), rim=sm(.90,1.04,d)*sm(1.34,1.10,d); float tr=.75+.25*step(.45,fract(p.y*4.6+.2)); v=in_*.92+rim*.50; c=mix(1.,.30+.16*n*tr,in_); }
    else if(id==17){ /* лучи удара */ float n=vn(vec2(a*4.2+3.,1.))*.6+vn(vec2(a*11.,7.))*.55, L=.35+.65*vn(vec2(a*6.3+1.,4.)); v=pow(clamp(n,0.,1.),2.6)*2.2*sm(L,L*.25,r)*sm(.02,.16,r)+exp(-r*r*34.); v=min(v,1.)*edge; }
    else if(id==18){ /* пыльное кольцо */ float n=fbm(p*3.4+1.7), n2=fbm(vec2(a*2.6,r*3.)); float q=(r-.70+(n2-.5)*.18)*5.2; v=exp(-q*q)*(.25+1.1*n); c=.6+.6*n; }
    else if(id==19){ /* вихрь: дуги разной длины */ v=0.; for(int i=0;i<9;i++){ vec2 h=h22(vec2(float(i),21.)); float R=.34+.60*float(i)/8.+.03*h.x, s0=h.y*6.283, L=1.1+2.6*h.x; float t=mod(a-s0+12.566,6.2832); float k=t/L; float w=.010+.016*h.y; v=max(v, exp(-pow((r-R)/w,2.))*step(k,1.)*k*k*(1.-sm(.94,1.,k))); } }
    else if(id==20){ /* росчерк клинка */ float w=.075*pow(max(0.,1.-p.x*p.x),1.6)+.002; v=exp(-pow(p.y/w,2.))*sm(1.,.55,abs(p.x))+.5*exp(-pow(p.y/(w*3.2),2.))*sm(.9,.1,abs(p.x)); }
    else if(id==21){ /* щит света: гербовая форма, двойная кромка, солнце посередине */ float ax=abs(p.x), sd=p.y<.1?length(vec2(ax+.4645,p.y-.1))-1.0845:ax-.62, tp=p.y-(.64+.13*(1.-ax/.62)), sh=max(sd,tp); vec2 q=p-vec2(0.,.12); float R=length(q), A=atan(q.y,q.x); float ln=exp(-pow(sh*17.,2.))+.50*exp(-pow((sh+.115)*24.,2.)); float ry=pow(abs(cos(A*4.)),26.)*sm(.46,.14,R)*sm(.07,.14,R)+exp(-pow((R-.17)*26.,2.))*.7; v=ln+(ry*.75+.10+.10*sm(-.5,.7,p.y))*step(sh,0.); v=min(v,1.)*edge; }
    else { float R=length(p-vec2(-.35,0.)); v = sm(.0,.10,1.12-R)*sm(.72,1.12,R)*sm(1.15,.25,abs(a)); v*=v; }
    o = vec4(vec3(c), clamp(v,0.,1.)*edge);
  }`).render(r, rt);
  r.setRenderTarget(null); return rt.texture;
}

const quadGeo = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
/* side: плашмя лежащие знаки видны камере изнанкой, без этого пропадают все отметины и предупреждения на полу */
const raw = (vs, fs, u, o = {}) => new THREE.RawShaderMaterial({ side: THREE.DoubleSide, glslVersion: THREE.GLSL3, vertexShader: `precision highp float; precision highp int;\n#define texture2D texture\nuniform mat4 viewMatrix, projectionMatrix; uniform vec3 cameraPosition;\n${vs}`, fragmentShader: `precision highp float; precision highp int;\n#define texture2D texture\nout vec4 o;\n${fs}`, uniforms: u, ...PREMUL, ...o });
const LIT = GLSL_LF + `uniform vec3 uAmbS; vec3 lit(vec3 p){ vec3 c,d; float f; lfSample(p, vec2(0.), c, d, f); return c*.9 + mix(uAmbS,uAmbB,zoneK(p.xz))*1.6 + .02; }`;
const LU = { uLF0: U.uLF0, uLF1: U.uLF1, uLFRect: U.uLFRect, uAmbS: U.uAmbS, uAmbB: U.uAmbB, uZone: U.uZone, uTime: U.uTime };

export class FX {
  constructor(gfx) {
    this.gfx = gfx; this.t = 0; this.atlas = makeAtlas(gfx.r); const A = { value: this.atlas }; this.group = new THREE.Group(); gfx.scene.add(this.group);
    const add = (geo, mat, order, scene) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; (scene || this.group).add(m); return m; };

    // --- частицы: движение считает видеокарта ---
    this.PN = 7000; this.pd = new Float32Array(this.PN * 28); this.pi = 0; this.pLo = 1e9; this.pHi = -1;
    const pg = quadGeo(); this.pb = new THREE.InstancedInterleavedBuffer(this.pd, 28).setUsage(THREE.DynamicDrawUsage);
    ['aP', 'aV', 'aC0', 'aC1', 'aM', 'aN', 'aK'].forEach((n, i) => pg.setAttribute(n, new THREE.InterleavedBufferAttribute(this.pb, 4, i * 4))); pg.instanceCount = this.PN;
    this.parts = add(pg, raw(LIT + /* glsl */`
      in vec3 position; in vec4 aP,aV,aC0,aC1,aM,aN,aK; uniform float uNow; out vec2 vU; out vec4 vC; flat out float vA;
      void main(){ float age = uNow-aP.w, k = age/aV.w; if(k<0.||k>=1.||aV.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float dr = aN.x; vec3 v = aV.xyz, p = aP.xyz + (dr>.001 ? v*(1.-exp(-dr*age))/dr : v*age); p.y += .5*aN.y*age*age; vec3 cv = v*exp(-dr*age)+vec3(0.,aN.y*age,0.);
        float fl = aK.w; if(fl>0.){ float gy = .02+fl*.0; if(p.y<gy){ p.y=gy; cv=vec3(0.); } }
        p.xz += vec2(sin(age*3.+aM.z*9.),cos(age*2.6+aM.z*7.))*aK.z*age*.35;
        float s = mix(aM.x,aM.y,1.-(1.-k)*(1.-k)); float an = aM.z+aM.w*age; vec2 q = position.xy; vec3 w;
        vec3 R = vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), Up = vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        float mode = aN.w;
        if(mode>1.5){ float c=cos(an),n=sin(an); w = p+vec3(q.x*c-q.y*n,0.,q.x*n+q.y*c)*s; }
        else if(mode>.5){ vec3 to = normalize(cameraPosition-p), d = normalize(cv+vec3(1e-4)); vec3 sd = normalize(cross(d,to)); float L = s*(1.+length(cv)*.09); w = p + d*q.x*L + sd*q.y*s*.35; }
        else { float c=cos(an),n=sin(an); w = p+(R*(q.x*c-q.y*n)+Up*(q.x*n+q.y*c))*s; }
        vec4 mv = viewMatrix*vec4(w,1.); mv.z += min(s,.6)*.5; gl_Position = projectionMatrix*mv;
        float tl = aN.z; vU = (vec2(mod(tl,4.),floor(tl/4.))+(q*.5+.5)*.98+.01)/vec2(4.,6.); vC = mix(aC0,aC1,k); vC.a *= smoothstep(0.,.08,k); if(aK.y>0.) vC.rgb *= mix(vec3(1.),lit(p),aK.y); vA = aK.x; }`,
      /* glsl */`uniform sampler2D tA; in vec2 vU; in vec4 vC; flat in float vA; void main(){ vec4 t = texture(tA,vU); float a = t.a*vC.a; if(a<.004) discard; o = vec4(vC.rgb*mix(t.r,1.,vA*.7)*a, a*(1.-vA)); }`,
      { ...LU, tA: A, uNow: { value: 0 } }), 20);

    // --- языки пламени ---
    this.FN = 160; const fg = quadGeo(); this.fa = new Float32Array(this.FN * 8); this.fbuf = new THREE.InstancedInterleavedBuffer(this.fa, 8).setUsage(THREE.DynamicDrawUsage); fg.setAttribute('aF', new THREE.InterleavedBufferAttribute(this.fbuf, 4, 0)); fg.setAttribute('aG', new THREE.InterleavedBufferAttribute(this.fbuf, 4, 4)); fg.instanceCount = 0;
    this.flames = []; this.flameMesh = add(fg, raw(/* glsl */`in vec3 position; in vec4 aF,aG; out vec2 vU; flat out vec4 vG;
      void main(){ vec3 b = aF.xyz; float s = abs(aF.w); 
        vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); vec3 w=b+R*position.x*s*.62+vec3(0.,1.,0.)*(position.y*.5+.38)*s*1.5; vec4 mv=viewMatrix*vec4(w,1.); mv.z+=.12; gl_Position=projectionMatrix*mv; vU=position.xy; vG=aG; }`,
      GLSL_NOISE + /* glsl */`uniform float uTime; in vec2 vU; flat in vec4 vG; void main(){ float y=vU.y*.5+.5, sd=vG.w*7.3, t=uTime*1.55+sd; float n=fbm(vec2(vU.x*1.5+sd,y*1.7-t*1.25)), n2=vn(vec2(vU.x*3.2-sd,y*3.6-t*2.3)); float x=vU.x+(n-.5)*.95*y+(n2-.5)*.30*y; float w=.54*pow(max(1.-y,0.),.62)*smoothstep(-.02,.20,y); float d=abs(x)/max(w,.001); float f=smoothstep(1.,.05,d)*smoothstep(1.02,.35,y+(n-.4)*.55); float core=smoothstep(.55,.0,d)*smoothstep(.62,.05,y);
        vec3 c=vG.rgb; vec3 hot=mix(c,vec3(1.,.93,.78),.62); vec3 q=mix(c*.55,c,smoothstep(.1,.5,f)); q=mix(q,hot,core); float a=f*.95; float gl=exp(-dot(vec2(vU.x*1.1,(y-.30)*2.1),vec2(vU.x*1.1,(y-.30)*2.1))*4.5)*.10; o=vec4(q*(a*1.75+core*1.5)+c*gl, a*.35); }`,
      { uTime: U.uTime }), 18);

    // --- отметины на полу ---
    this.DN = 640; this.MN = 8; this.marks = []; this.mN = 0; /* последние MN ячеек отданы подвижным отметинам */ const dg = quadGeo(); this.dd = new Float32Array((this.DN + this.MN) * 16); this.di = 0; this.dbuf = new THREE.InstancedInterleavedBuffer(this.dd, 16).setUsage(THREE.DynamicDrawUsage); ['aA', 'aB', 'aC', 'aD'].forEach((n, i) => dg.setAttribute(n, new THREE.InterleavedBufferAttribute(this.dbuf, 4, i * 4))); dg.instanceCount = this.DN + this.MN;
    this.decalMesh = add(dg, raw(LIT + /* glsl */`in vec3 position; in vec4 aA,aB,aC,aD; uniform float uNow; out vec2 vU; out vec4 vC; flat out float vAd; out vec3 vL;
      void main(){ float age=uNow-aB.x, life=aB.y; if(life<=0.||age>life||age<0.){ gl_Position=vec4(2.,2.,2.,1.); return; } float s=aA.w*mix(aD.y,1.,smoothstep(0.,aD.z,age)); float c=cos(aB.z),n=sin(aB.z); vec2 q=position.xy; vec3 w=vec3(aA.x+(q.x*c-q.y*n)*s,aA.y,aA.z+(q.x*n+q.y*c)*s); vec4 mv=viewMatrix*vec4(w,1.); mv.z+=.03; gl_Position=projectionMatrix*mv; float tl=aB.w; vU=(vec2(mod(tl,4.),floor(tl/4.))+(q*.5+.5)*.98+.01)/vec2(4.,6.); vC=aC; vC.a*=aD.w>1.5?pow(max(0.,1.-age/life),1.6):smoothstep(life,life*.7,age); vAd=aD.x; vL=mix(lit(w),vec3(1.),min(aD.w,1.)); }`,
      /* glsl */`uniform sampler2D tA; in vec2 vU; in vec4 vC; flat in float vAd; in vec3 vL; void main(){ vec4 t=texture(tA,vU); float a=t.a*vC.a; if(a<.004) discard; o=vec4(vC.rgb*t.r*vL*a,a*(1.-vAd)); }`,
      { ...LU, tA: A, uNow: { value: 0 } }, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 5);

    // --- предупреждения об ударах: круг, сектор, полоса, кольцо ---
    this.TN = 64; const tg = quadGeo(); this.td = new Float32Array(this.TN * 12); this.tbuf = new THREE.InstancedInterleavedBuffer(this.td, 12).setUsage(THREE.DynamicDrawUsage); ['aA', 'aB', 'aC'].forEach((n, i) => tg.setAttribute(n, new THREE.InterleavedBufferAttribute(this.tbuf, 4, i * 4))); tg.instanceCount = 0; this.tele = [];
    this.teleMesh = add(tg, raw(/* glsl */`in vec3 position; in vec4 aA,aB,aC; out vec2 vP; flat out vec4 vB,vC; void main(){ float R=aA.w*1.06+(aB.x>2.5?aB.z*1.1+.06:0.); vec2 q=position.xy*(aB.x>1.5&&aB.x<2.5?vec2(aB.z+.15,aA.w*.5+.15):vec2(R)); vP=q; float c=cos(aB.w),s=sin(aB.w); vec3 w=vec3(aA.x+q.x*c+q.y*s,aA.y,aA.z-q.x*s+q.y*c); vec4 mv=viewMatrix*vec4(w,1.); mv.z+=.05; gl_Position=projectionMatrix*mv; vB=vec4(aB.x,aA.w,aB.z,aB.y); vC=aC; }`,
      GLSL_NOISE + /* glsl */`uniform float uTime; in vec2 vP; flat in vec4 vB,vC; void main(){ float k=clamp(vB.w,0.,1.), R=vB.y, r=length(vP), d, f; 
        if(vB.x<.5){ d=r-R; f=r/R; } else if(vB.x<1.5){ float a=abs(atan(vP.x,vP.y))-vB.z; d=max(r-R,a*r); f=r/R; } else if(vB.x<2.5){ vec2 q=abs(vP)-vec2(vB.z,R*.5); d=max(q.x,q.y); f=(vP.y+R*.5)/R; } else { d=abs(r-R)-vB.z; f=1.-abs(r-R)/vB.z; }
        float e=smoothstep(.0,-.05,d); if(e<=0.&&d>.12) discard; float ln=smoothstep(.055,.0,abs(d+.03)), gl=exp(-max(0.,-d)*3.2)*.35*e; float fill=step(f,k)*e*(.16+.12*vn(vP*3.+uTime*1.5)); float fr=smoothstep(.05,.0,abs(f-k))*e*.6; float a=(ln*.85+gl+fill+fr)*vC.a; vec3 c=vC.rgb*(1.+.9*k*k); o=vec4(c*a,a*.35); }`,
      { uTime: U.uTime }, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 6);

    // --- круговой обзор: закрашено всё, что видно из точки; за стеной, колонной и плитой остаётся тень ---
    this.VN = 420; this.VL = 40; const NV = this.VN * 2 + this.VL * 4, sg = new THREE.BufferGeometry(), si = []; this.sp = new Float32Array(NV * 3); this.sa = new Float32Array(NV * 4); for (let i = 0; i < this.VN - 1; i++) si.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2); for (let i = 0; i < this.VL; i++) { const o = this.VN * 2 + i * 4; si.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    sg.setAttribute('position', new THREE.BufferAttribute(this.sp, 3).setUsage(THREE.DynamicDrawUsage)); sg.setAttribute('aV', new THREE.BufferAttribute(this.sa, 4).setUsage(THREE.DynamicDrawUsage)); sg.setIndex(si); sg.setDrawRange(0, 0); this.view = null; this.sU = { uTime: U.uTime, uF: { value: new THREE.Vector4(0, -1, 0, 12) }, uC: { value: new THREE.Vector3(1.6, .22, .08) }, uE: { value: new THREE.Vector3(1, 1, 1) } };
    this.viewMesh = add(sg, raw(/* glsl */`in vec3 position; in vec4 aV; out vec4 vV; out vec2 vW; void main(){ vV=aV; vW=position.xz; vec4 mv=viewMatrix*vec4(position,1.); mv.z+=.05; gl_Position=projectionMatrix*mv; }`,
      GLSL_NOISE + /* glsl */`uniform float uTime; uniform vec4 uF; uniform vec3 uC,uE; in vec4 vV; in vec2 vW; void main(){ /* vV: расстояние от точки, докуда видно, род (1 — край тени), угол. uF: доля времени, где сейчас волна, сила, дальность */
        float r=vV.x, e=vV.y-r, k=uF.x, a; if(vV.z>.5) a=.34*smoothstep(uF.w,uF.w*.55,r); else { float f=r/uF.w, m=smoothstep(.0,.45,e)*smoothstep(1.,.80,f); a=m*(step(f,k)*(.012+.024*k*k+.020*vn(vW*1.6+uTime*.8))+smoothstep(.022,.0,abs(f-k))*.26); }
        vec3 c=uC*(1.+.5*k*k); float w=uF.y, g=0.; if(w>=0.){ float q=w-r; a*=smoothstep(0.,-.5,q); if(vV.z<.5){ float st=vn(vec2(vV.w*9.,r*.55-uTime*3.5))*.65+vn(vec2(vV.w*27.,r*1.3-uTime*7.))*.45; g=(q>0.?exp(-q*1.5):exp(q*7.))*(.06+.62*st*st)*smoothstep(0.,.30,e)*uF.z; } }
        a*=uF.z; o=vec4(c*a+uE*g, a*.35+g*.12); }`, this.sU, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 6);

    // --- ленты: след клинка, молнии, лучи ---
    this.RV = 9000; this.rp = new Float32Array(this.RV * 3); this.rc = new Float32Array(this.RV * 4); this.ru = new Float32Array(this.RV * 3); const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rp, 3).setUsage(THREE.DynamicDrawUsage)); rg.setAttribute('aC', new THREE.BufferAttribute(this.rc, 4).setUsage(THREE.DynamicDrawUsage)); rg.setAttribute('aU', new THREE.BufferAttribute(this.ru, 3).setUsage(THREE.DynamicDrawUsage)); rg.setDrawRange(0, 0);
    this.ribbons = []; this.bolts = []; this.beams = []; this.arcs = []; this.cuts = []; this.threads = [];
    this.ribMesh = add(rg, raw(`in vec3 position; in vec4 aC; in vec3 aU; out vec4 vC; out vec3 vU; void main(){ vC=aC; vU=aU; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      GLSL_NOISE + /* glsl */`uniform float uTime; in vec4 vC; in vec3 vU; void main(){ float a=vC.a, k; vec3 c=vC.rgb; 
        if(vU.z<.5){ /* след: u вдоль 0(старый)…1(новый), v от гарды к острию; хвост сужается к острию */ float u=clamp(vU.x,0.,1.), v=vU.y, n=vn(vec2(v*21.,u*2.6)), n2=vn(vec2(v*47.,u*4.+9.)); float in0=mix(.86,.10,smoothstep(0.,.9,u)), body=smoothstep(in0,in0+.42,v)*smoothstep(1.01,.93,v), q=(v-.93)*15., e=exp(-q*q), st=smoothstep(.25,.85,n*.62+n2*.48), ld=smoothstep(.72,1.,u); k=pow(u,1.35)*(e*1.05+body*(.20+.46*st)+body*ld*.30); c=mix(c,vec3(1.),clamp(e*.60*u+ld*body*.35,0.,1.)); a*=k; o=vec4(c*a*1.30,a*.24); }
        else if(vU.z>=3.){ /* дуга навыка: дробная часть z — возраст, край осыпается прядями */ float u=clamp(vU.x,0.,1.), v=vU.y, g=fract(vU.z), n=vn(vec2(v*16.+g*2.,u*3.4-g*2.6)), n2=vn(vec2(v*43.,u*6.+5.)), in0=max(mix(.62,.0,u),smoothstep(.84,1.,u)*.86); float body=smoothstep(in0,in0+.50,v)*smoothstep(1.,.90,v), q=(v-.90)*13., e=exp(-q*q), st=smoothstep(.28,.88,n*.64+n2*.46), er=smoothstep(g*1.15-.12,g*1.15+.16,n*.62+v*.34+.10); k=pow(u,1.15)*smoothstep(1.,.955,u)*er*(e*(1.-.6*g)+body*(.16+.68*st)); c=mix(c,vec3(1.),clamp(e*.62*u*(1.-g),0.,1.)); a*=k; o=vec4(c*a*1.45,a*.26); }
        else if(vU.z>=2.5){ /* росчерк: прямая полоса с острыми концами */ float d=abs(vU.y*2.-1.), w=pow(max(0.,4.*vU.x*(1.-vU.x)),.6); float n=vn(vec2(vU.y*9.,vU.x*3.)); k=exp(-pow(d/max(.10*w,.004),2.))+exp(-pow(d/max(.55*w,.01),2.))*.38*(.5+n); c=mix(c,vec3(1.),smoothstep(.30,.0,d)*.8*w); o=vec4(c*a*k,a*k*.12); }
        else if(vU.z>2.15&&vU.z<2.5){ /* нить: свет течёт по ней к тому, кто пьёт */ float d=abs(vU.y*2.-1.), q=(fract(vU.x*2.6-uTime*1.35+(vU.z-2.3)*7.4)-.5)*4.2, p=exp(-q*q), n=vn(vec2(vU.x*13.-uTime*6.,vU.y*2.5)), en=smoothstep(0.,.05,vU.x)*smoothstep(1.,.95,vU.x); k=(exp(-d*d*18.)*(.42+1.05*p)+exp(-d*d*3.2)*(.10+.42*p*n))*en; c=mix(c,vec3(1.),smoothstep(.34,.0,d)*(.18+.42*p)); o=vec4(c*a*k*1.35,a*k*.14); }
        else if(vU.z<1.5){ float d=abs(vU.y*2.-1.); k=exp(-d*d*28.)*1.6+exp(-d*d*4.)*.35; c=mix(c,vec3(1.),smoothstep(.35,.0,d)*.8); o=vec4(c*a*k,0.); }
        else { float d=abs(vU.y*2.-1.); float n=vn(vec2(vU.y*3.,vU.x*4.-uTime*.8)); k=(exp(-d*d*14.)*.9+exp(-d*d*3.)*.28)*pow(max(1.-vU.x,0.),1.5)*(.7+.5*n); o=vec4(c*a*k,0.); } }`,
      { uTime: U.uTime }, { side: THREE.DoubleSide }), 19);

    // --- пыль/снег/искры в объёме вокруг камеры ---
    this.motes = null; this.moteU = { uBox: { value: new THREE.Vector4(0, 0, 0, 14) }, uMC: { value: new THREE.Vector4(1, 1, 1, 1) }, uMV: { value: new THREE.Vector4(0, .1, 0, .3) }, uMS: { value: new THREE.Vector4(.02, 6, 0, 0) } };

    // --- искажение воздуха ---
    this.XN = 24; const xg = quadGeo(); this.xd = new Float32Array(this.XN * 8); this.xbuf = new THREE.InstancedInterleavedBuffer(this.xd, 8).setUsage(THREE.DynamicDrawUsage); xg.setAttribute('aA', new THREE.InterleavedBufferAttribute(this.xbuf, 4, 0)); xg.setAttribute('aB', new THREE.InterleavedBufferAttribute(this.xbuf, 4, 4)); xg.instanceCount = 0; this.waves = [];
    this.waveMesh = add(xg, raw(`in vec3 position; in vec4 aA,aB; out vec2 vP; flat out vec4 vB; void main(){ vP=position.xy; vB=aB; vec3 w=aA.xyz+(aB.w>.5?vec3(position.x,0.,position.y):vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*position.x+vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])*position.y)*aA.w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      `in vec2 vP; flat in vec4 vB; void main(){ float r=length(vP); if(r>1.) discard; float q=(r-vB.x)*vB.z, w=exp(-q*q)*smoothstep(1.,.85,r); vec2 d=normalize(vP+1e-4)*w*vB.y*.22; o=vec4(d,0.,1.); }`, {}, { depthTest: false, blending: THREE.AdditiveBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }), 0, gfx.dist);

    // --- полоски здоровья ---
    this.BN = 96; const bg = quadGeo(); this.bd = new Float32Array(this.BN * 8); this.bbuf = new THREE.InstancedInterleavedBuffer(this.bd, 8).setUsage(THREE.DynamicDrawUsage); bg.setAttribute('aA', new THREE.InterleavedBufferAttribute(this.bbuf, 4, 0)); bg.setAttribute('aB', new THREE.InterleavedBufferAttribute(this.bbuf, 4, 4)); bg.instanceCount = 0; this.bars = []; this.shells = [];
    add(bg, raw(`in vec3 position; in vec4 aA,aB; uniform vec2 uPx; out vec2 vU; flat out vec4 vB; void main(){ vec4 c=projectionMatrix*viewMatrix*vec4(aA.xyz,1.); c.xy+=position.xy*vec2(aA.w,2.6)*uPx*c.w; gl_Position=c; vU=position.xy*.5+.5; vB=aB; }`,
      `in vec2 vU; flat in vec4 vB; void main(){ float x=vU.x; vec3 c=vec3(.05,.03,.03); float a=.78; if(x<vB.y) c=vec3(.75,.62,.5); if(x<vB.x) c=mix(vB.z>1.5?vec3(.95,.55,.10):vB.z>.5?vec3(.85,.72,.18):vec3(.72,.08,.05),vec3(1.),.12+.18*step(.5,vU.y)); float sh=fract(vB.z)*2.; if(sh>.02&&x<sh&&vU.y>.5) c=vec3(1.,.84,.40); if(vU.y<.16||vU.y>.84||x<.012||x>.988){ c=vec3(0.); a=.85; } o=vec4(c*a,a)*vB.w; }`, { uPx: this.barPx = { value: new THREE.Vector2(1 / 900, 1 / 500) } }, { depthTest: false }), 0, gfx.over); this.barMesh = gfx.over.children[gfx.over.children.length - 1];
    // щит на враге: прозрачная золотистая оболочка; ярче по краю, вспыхивает от удара
    this.SN = 16; const hg = quadGeo(); this.sd = new Float32Array(this.SN * 8); this.sbuf = new THREE.InstancedInterleavedBuffer(this.sd, 8).setUsage(THREE.DynamicDrawUsage); hg.setAttribute('aA', new THREE.InterleavedBufferAttribute(this.sbuf, 4, 0)); hg.setAttribute('aB', new THREE.InterleavedBufferAttribute(this.sbuf, 4, 4)); hg.instanceCount = 0;
    this.shellMesh = add(hg, raw(`in vec3 position; in vec4 aA,aB; out vec2 vP; flat out vec4 vB; void main(){ vP=position.xy; vB=aB; float c=viewMatrix[1][1], hh=sqrt(aB.x*aB.x*c*c+aA.w*aA.w*(1.-c*c)); vec4 mv=viewMatrix*vec4(aA.xyz,1.); mv.xy+=position.xy*vec2(aA.w,hh); mv.z+=.45; gl_Position=projectionMatrix*mv; }`,
      `uniform float uTime; in vec2 vP; flat in vec4 vB; void main(){ float r=length(vP); if(r>.999) discard; float n=sqrt(1.-r*r), f=pow(1.-n,2.4), t=uTime*.55+vB.w; vec2 q=vP/(.55+.45*n)*2.6+vec2(0.,t*.35); vec2 g=abs(fract(vec2(q.x+q.y*.5,q.y))-.5); float web=smoothstep(.44,.5,max(g.x,g.y))*(.10+.22*f); float a=(f*.85+web+.045+vB.z*.30*(1.-n*.6))*smoothstep(1.,.965,r)*vB.y; vec3 c=mix(vec3(1.25,.82,.26),vec3(1.5,1.3,.85),f*.6+vB.z*.4); o=vec4(c*a,a*.25); }`, { uTime: U.uTime }));
  }

  setMotes(o) { // {n, color, size, vel:[x,y,z], sway, tile, lit, box, add}
    if (this.motes) { this.group.remove(this.motes); this.motes.geometry.dispose(); this.motes.material.dispose(); this.motes = null; } if (!o) return;
    const g = quadGeo(), a = new Float32Array(o.n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = o.n;
    const u = this.moteU; u.uBox.value.w = o.box || 13; u.uMC.value.set(...o.color, o.alpha ?? .6); u.uMV.value.set(...o.vel, o.sway ?? .4); u.uMS.value.set(o.size, o.h || 6, o.tile ?? 9, o.add ?? 0);
    this.motes = new THREE.Mesh(g, raw(LIT + /* glsl */`in vec3 position; in vec4 aR; uniform vec4 uBox,uMC,uMV,uMS; uniform float uTime; out vec2 vU; out vec4 vC;
      void main(){ vec3 B=vec3(uBox.w*2.,uMS.y,uBox.w*2.); float t=uTime*(.7+.6*aR.w); vec3 p=aR.xyz*B+uMV.xyz*t+vec3(sin(t*1.3+aR.w*40.),sin(t*.9+aR.x*30.)*.4,cos(t*1.1+aR.y*50.))*uMV.w; vec3 c=vec3(uBox.x,0.,uBox.z); p.xz=mod(p.xz-c.xz+uBox.w,B.xz)-uBox.w+c.xz; p.y=mod(p.y,B.y);
        float s=uMS.x*(.5+aR.w); vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec4 mv=viewMatrix*vec4(p+(R*position.x+Up*position.y)*s,1.); gl_Position=projectionMatrix*mv; float tl=uMS.z; vU=(vec2(mod(tl,4.),floor(tl/4.))+(position.xy*.5+.5)*.98+.01)/vec2(4.,6.); float e=smoothstep(uBox.w,uBox.w*.8,max(abs(p.x-c.x),abs(p.z-c.z)))*smoothstep(0.,.3,p.y)*smoothstep(B.y,B.y*.8,p.y); vC=vec4(uMC.rgb*${o.lit === false ? 'vec3(1.)' : 'lit(p)'}*(.6+.4*sin(t*2.+aR.x*20.)),uMC.a*e); }`,
      `uniform sampler2D tA; uniform vec4 uMS; in vec2 vU; in vec4 vC; void main(){ float a=texture(tA,vU).a*vC.a; if(a<.004) discard; o=vec4(vC.rgb*a,a*(1.-uMS.w)); }`, { ...LU, ...u, tA: { value: this.atlas } }));
    this.motes.frustumCulled = false; this.motes.renderOrder = 17; this.group.add(this.motes);
  }

  /** Одна частица. Все поля необязательны, кроме места. Возвращает номер: по нему quench гасит её раньше срока. */
  p(o) {
    const i = this.pi, d = this.pd, q = i * 28; this.pi = (i + 1) % this.PN; this.pLo = Math.min(this.pLo, i); this.pHi = Math.max(this.pHi, i);
    const c = o.c || W3, c1 = o.c1 || c, a = o.a ?? 1; d[q] = o.x; d[q + 1] = o.y; d[q + 2] = o.z; d[q + 3] = this.t + (o.delay || 0); d[q + 4] = o.vx || 0; d[q + 5] = o.vy || 0; d[q + 6] = o.vz || 0; d[q + 7] = o.life || 1;
    d[q + 8] = c[0]; d[q + 9] = c[1]; d[q + 10] = c[2]; d[q + 11] = a; d[q + 12] = c1[0]; d[q + 13] = c1[1]; d[q + 14] = c1[2]; d[q + 15] = o.a1 ?? 0; d[q + 16] = o.s ?? .1; d[q + 17] = o.s1 ?? o.s ?? .1; d[q + 18] = o.rot ?? rnd.next() * TAU; d[q + 19] = o.spin || 0; d[q + 20] = o.drag || 0; d[q + 21] = o.g || 0; d[q + 22] = o.tile ?? 0; d[q + 23] = o.mode || 0; d[q + 24] = o.add ?? 1; d[q + 25] = o.lit || 0; d[q + 26] = o.sway || 0; d[q + 27] = o.floor ? 1 : 0; return i;
  }
  /** Погасить частицу i, рождённую в миг t. Её место могла занять другая, поэтому сверяем миг рождения. */
  quench(i, t) { const d = this.pd, q = i * 28; if (i < 0 || d[q + 3] !== Math.fround(t)) return; d[q + 7] = Math.max(.001, this.t - t); this.pLo = Math.min(this.pLo, i); this.pHi = Math.max(this.pHi, i); }
  /** Пучок частиц: разброс по сфере/конусу. */
  burst(n, x, y, z, o) {
    for (let i = 0; i < n; i++) {
      const sp = lerp(o.v0 ?? 1, o.v1 ?? 3, rnd.next()); let dx = rnd.gauss(), dy = rnd.gauss(), dz = rnd.gauss(); if (o.dir) { const k = o.cone ?? .5; dx = o.dir[0] + dx * k; dy = o.dir[1] + dy * k; dz = o.dir[2] + dz * k; } if (o.up !== undefined) dy = Math.abs(dy) + o.up; if (o.flat) dy *= o.flat;
      const l = Math.hypot(dx, dy, dz) || 1, r = o.r || 0, sv = .7 + rnd.next() * .6;
      this.p({ ...o, x: x + dx / l * r, y: Math.max(.03, y + dy / l * r), z: z + dz / l * r, vx: dx / l * sp, vy: dy / l * sp, vz: dz / l * sp, life: (o.life || .6) * (.6 + rnd.next() * .7), s: (o.s ?? .1) * sv, s1: (o.s1 ?? o.s ?? .1) * sv, spin: o.spin ? (rnd.next() - .5) * o.spin : 0, rot: undefined, tile: Array.isArray(o.tile) ? rnd.pick(o.tile) : o.tile });
    }
  }
  decal(o) { // {x,z,s,tile,c,a,life,add,rot,grow,gt,self}; self: 1 — светится сама, 2 — светится и остывает
    const i = this.di, d = this.dd, q = i * 16; this.di = (i + 1) % this.DN; d[q] = o.x; d[q + 1] = (o.y || 0) + .012 + (i % 40) * .0003; d[q + 2] = o.z; d[q + 3] = o.s; d[q + 4] = this.t + (o.delay || 0); d[q + 5] = o.life || 12; d[q + 6] = o.rot ?? rnd.next() * TAU; d[q + 7] = o.tile; const c = o.c || W3; d[q + 8] = c[0]; d[q + 9] = c[1]; d[q + 10] = c[2]; d[q + 11] = o.a ?? .8; d[q + 12] = o.add || 0; d[q + 13] = o.grow ?? 1; d[q + 14] = o.gt || .001; d[q + 15] = o.self || 0;
    this.dbuf.addUpdateRange(q, 16); this.dbuf.needsUpdate = true;
  }
  /** Отметина, которую можно двигать и поворачивать каждый кадр; dead = true — гаснет. */
  mark(o) { const m = { x: 0, z: 0, s: 1, tile: 5, c: W3, a: .6, add: 1, self: 1, rot: 0, k: 0, dead: false, ...o }; this.marks.push(m); return m; }
  /** Предупреждение: kind 0 круг, 1 сектор, 2 полоса (x, z — её середина, r — длина, w — половина ширины), 3 кольцо. Возвращает объект, который можно двигать и отменять. */
  warn(o) { const w = { kind: 0, x: 0, z: 0, r: 2, w: .5, ang: 0, dur: 1, t: 0, c: [1.6, .22, .08], a: .85, k: 0, ...o }; this.tele.push(w); return w; }
  /** Обзор из точки: sight(dx, dz) — докуда видно в эту сторону, A — углы, где тень начинается и кончается. Возвращает объект: w ≥ 0 — по видимому бежит волна, dead — погасить. */
  sweepView({ x, z, r, dur, sight, A = [], c = [1.6, .22, .08], e = [.80, .84, .62], r0 = .9 }) {
    const L = []; for (let i = 0; i <= 200; i++) L.push([i / 200 * Math.PI * 2 - Math.PI, 0]); for (let a of A) { a = Math.atan2(Math.sin(a), Math.cos(a)); L.push([a - .0016, 1], [a + .0016, 1]); } L.sort((a, b) => a[0] - b[0]); if (L.length > this.VN) L.length = this.VN; const P = this.sp, V = this.sa, put = (o, a, q, d, kind, off = 0) => { const s = Math.sin(a), k = Math.cos(a); P[o * 3] = x + s * q + k * off; P[o * 3 + 1] = .038; P[o * 3 + 2] = z + k * q - s * off; V[o * 4] = q; V[o * 4 + 1] = d; V[o * 4 + 2] = kind; V[o * 4 + 3] = a; };
    let n = 0, l = 0, pd = 0, pm = 0; for (const [a, m] of L) { const d = Math.min(r, Math.max(r0 + .05, sight(Math.sin(a), Math.cos(a)))); put(n * 2, a, r0, d, 0); put(n * 2 + 1, a, d, d, 0); if (m && pm && Math.abs(d - pd) > .35 && l < this.VL) { const o = this.VN * 2 + l++ * 4, q = Math.min(d, pd), far = Math.max(d, pd); put(o, a, q, 0, 1, -.024); put(o + 1, a, far, 0, 1, -.024); put(o + 2, a, far, 0, 1, .024); put(o + 3, a, q, 0, 1, .024); } pd = d; pm = m; n++; }
    for (let i = n; i < this.VN; i++) for (const o of [i * 2, i * 2 + 1]) for (let k = 0; k < 3; k++) P[o * 3 + k] = P[(n - 1) * 6 + k]; /* лишние точки сложены в последнюю, иначе по шву идёт черта */ for (let i = l; i < this.VL; i++) for (let j = 0; j < 4; j++) { const o = this.VN * 2 + i * 4 + j; P[o * 3] = x; P[o * 3 + 1] = -9; P[o * 3 + 2] = z; }
    const g = this.viewMesh.geometry; g.attributes.position.needsUpdate = g.attributes.aV.needsUpdate = true; g.setDrawRange(0, Infinity); this.sU.uC.value.set(...c); this.sU.uE.value.set(...e); return (this.view = { t: 0, dur, w: -1, R: r, dead: false, out: 0, x, z });
  }
  wave(o) { this.waves.push({ x: 0, y: .3, z: 0, r: 3, dur: .5, k: 1, flat: 1, sharp: 9, ...o, t: -(o.delay || 0) }); }
  ribbon(color, n = 26) { const r = { c: color, pts: [], n, a: 1, alive: true, on: false }; this.ribbons.push(r); return r; }
  /** Дуга удара. a0…a1 — углы от направления yaw (плюс — влево), R — радиус, r — внутренний край, tilt/roll — наклон плоскости, at — за кем следовать, full — сразу целое кольцо. */
  arc(o) { const a = { x: 0, y: 1, z: 0, yaw: 0, a0: -1.7, a1: 1.7, R: 2, r: .35, tilt: 0, roll: 0, dur: .14, lag: .10, hold: .20, c: W3, a: .8, grow: .06, t: 0, spin: 0, ...o }; a.t = -(o.delay || 0); this.arcs.push(a); return a; }
  /** Прямой росчерк от точки к точке; go — насколько хвост догоняет голову. */
  cut(x0, y0, z0, x1, y1, z1, o = {}) { const q = { x0, y0, z0, x1, y1, z1, w: .10, c: W3, a: 1, dur: .22, go: .5, t: 0, ...o }; q.t = -(o.delay || 0); this.cuts.push(q); return q; }
  bolt(a, b, o = {}) { this.bolts.push({ a: { ...a }, b: { ...b }, c: o.c || [.6, .8, 2.2], w: o.w || .12, t: 0, dur: o.dur || .22, j: o.j ?? .35, seed: Math.random() * 99 }); }
  beam(o) { const b = { x: 0, z: 0, y: 0, h: 5, w: .35, c: [1, 1, 1], a: 0, ta: 1, alive: true, ...o }; this.beams.push(b); return b; }
  /** Нить от a к b: свет течёт к b. Концы можно двигать; alive = false — нить гаснет. */
  thread(o) { const q = { a: { x: 0, y: 1, z: 0 }, b: { x: 0, y: 1, z: 0 }, c: [1.7, .16, .22], c1: null, w: .11, k: 0, ta: 1, sag: .35, sw: .22, n: 3, seed: Math.random() * 99, alive: true, ...o }; this.threads.push(q); return q; }
  addFlame(o) { const f = { x: 0, y: 0, z: 0, s: .5, c: [1, .5, .15], on: 1, seed: Math.random() * 10, ...o }; this.flames.push(f); return f; } // wall: [i, j] — клетка стены, low — горит, только когда она низкая
  clear() { this.view = null; this.viewMesh.geometry.setDrawRange(0, 0); this.flames.length = 0; this.tele.length = 0; this.waves.length = 0; this.ribbons.length = 0; this.bolts.length = 0; this.beams.length = 0; this.arcs.length = 0; this.cuts.length = 0; this.threads.length = 0; this.bars.length = 0; this.shells.length = 0; this.pd.fill(0); this.pb.clearUpdateRanges(); this.pb.needsUpdate = true; this.marks.length = this.mN = 0; this.dd.fill(0); this.dbuf.clearUpdateRanges(); this.dbuf.needsUpdate = true; }

  update(dt, cam) {
    this.t += dt; const now = this.t; this.parts.material.uniforms.uNow.value = now; this.decalMesh.material.uniforms.uNow.value = now;
    if (this.pHi >= 0) { if (this.pLo === 0 && this.pHi === this.PN - 1) this.pb.clearUpdateRanges(); else this.pb.addUpdateRange(this.pLo * 28, (this.pHi - this.pLo + 1) * 28); this.pb.needsUpdate = true; this.pLo = 1e9; this.pHi = -1; }
    if (this.marks.length || this.mN) { // подвижные отметины переписываются каждый кадр
      const d = this.dd, o = this.DN * 16; let i = 0; for (const m of this.marks) { m.k = clamp(m.k + (m.dead ? -3.5 : 7) * dt); if (i >= this.MN) continue; const q = o + i++ * 16; d[q] = m.x; d[q + 1] = .025 + i * .0004; d[q + 2] = m.z; d[q + 3] = m.s; d[q + 4] = now; d[q + 5] = 1; d[q + 6] = m.rot; d[q + 7] = m.tile; d[q + 8] = m.c[0]; d[q + 9] = m.c[1]; d[q + 10] = m.c[2]; d[q + 11] = m.a * m.k; d[q + 12] = m.add; d[q + 13] = 1; d[q + 14] = .001; d[q + 15] = m.self; }
      for (let j = i; j < this.mN; j++) d[o + j * 16 + 5] = 0; this.mN = i; this.marks = this.marks.filter(m => !m.dead || m.k > 0); this.dbuf.addUpdateRange(o, this.MN * 16); this.dbuf.needsUpdate = true;
    }
    // пламя рядом с камерой
    let n = 0; const fa = this.fa, cx = U.uHero.value.x, cz = U.uHero.value.z; for (const f of this.flames) { const on = typeof f.on === 'number' ? f.on : f.on.now; if (on < .03 || n >= this.FN || Math.abs(f.x - cx) > 22 || Math.abs(f.z - cz) > 22) continue; let s = f.s * (.35 + .65 * Math.min(1.15, on)); if (f.wall && this.veil) { const v = this.veil.at(f.wall[0], f.wall[1]); s *= f.low ? v : 1 - v; if (s < .02) continue; } const q = n++ * 8; fa[q] = f.x; fa[q + 1] = f.y; fa[q + 2] = f.z; fa[q + 3] = s; fa[q + 4] = f.c[0]; fa[q + 5] = f.c[1]; fa[q + 6] = f.c[2]; fa[q + 7] = f.seed; } this.flameMesh.geometry.instanceCount = n; this.fbuf.needsUpdate = true;
    // предупреждения
    n = 0; this.tele = this.tele.filter(w => { w.t += dt; w.k = clamp(w.t / w.dur); return !w.dead && w.t < w.dur + .12; }); for (const w of this.tele) { if (n >= this.TN) break; const q = n++ * 12, d = this.td, f = w.t > w.dur ? 1 - (w.t - w.dur) / .12 : Math.min(1, w.t * 8); d[q] = w.x; d[q + 1] = .035; d[q + 2] = w.z; d[q + 3] = w.r; d[q + 4] = w.kind; d[q + 5] = w.k; d[q + 6] = w.w; d[q + 7] = w.ang; d[q + 8] = w.c[0]; d[q + 9] = w.c[1]; d[q + 10] = w.c[2]; d[q + 11] = w.a * f; } this.teleMesh.geometry.instanceCount = n; this.tbuf.needsUpdate = true;
    if (this.view) { const q = this.view, F = this.sU.uF.value; q.t += dt; if (q.dead || q.w > q.R + 2.5) q.out += dt; F.set(clamp(q.t / q.dur), q.w, Math.min(1, q.t * 5) * (1 - clamp(q.out / .16)), q.R); if (q.out >= .16) { this.view = null; this.viewMesh.geometry.setDrawRange(0, 0); } }
    n = 0; this.waves = this.waves.filter(w => (w.t += dt) < w.dur); for (const w of this.waves) { if (n >= this.XN) break; if (w.t < 0) continue; const q = n++ * 8, d = this.xd, k = w.t / w.dur; d[q] = w.x; d[q + 1] = w.y; d[q + 2] = w.z; d[q + 3] = w.r; d[q + 4] = 1 - (1 - k) ** 2.2; d[q + 5] = w.k * (1 - k); d[q + 6] = w.sharp; d[q + 7] = w.flat; } this.waveMesh.geometry.instanceCount = n; this.xbuf.needsUpdate = true; this.gfx.dist.userData.active = n;
    n = 0; for (const b of this.bars) { if (n >= this.BN) break; const q = n++ * 8, d = this.bd; d[q] = b.x; d[q + 1] = b.y; d[q + 2] = b.z; d[q + 3] = b.w; d[q + 4] = b.v; d[q + 5] = b.g; d[q + 6] = b.k; d[q + 7] = b.a; } this.barMesh.geometry.instanceCount = n; this.bbuf.needsUpdate = true; this.bars.length = 0; n = 0; for (const h of this.shells) { if (n >= this.SN) break; const q = n++ * 8, d = this.sd; d[q] = h.x; d[q + 1] = h.y; d[q + 2] = h.z; d[q + 3] = h.w; d[q + 4] = h.h; d[q + 5] = h.a; d[q + 6] = h.k; d[q + 7] = h.seed; } this.shellMesh.geometry.instanceCount = n; this.sbuf.needsUpdate = true; this.shells.length = 0; this.barPx.value.set(1 / innerWidth * 2 * .5, 1 / innerHeight * 2 * .5);
    this._ribbons(dt, cam);
    if (this.motes) { const u = this.moteU.uBox.value; u.x = cx; u.z = cz; }
  }

  /** Золотой пузырь: у каждого один, даже если длинный кадр сосчитан в несколько шагов. */
  shell(who, q) { const i = this.shells.findIndex(s => s.who === who); q.who = who; if (i < 0) this.shells.push(q); else this.shells[i] = q; }
  _ribbons(dt, cam) {
    const P = this.rp, C = this.rc, Uv = this.ru; let v = 0; const put = (x, y, z, c, a, u, w, k) => { P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z; C[v * 4] = c[0]; C[v * 4 + 1] = c[1]; C[v * 4 + 2] = c[2]; C[v * 4 + 3] = a; Uv[v * 3] = u; Uv[v * 3 + 1] = w; Uv[v * 3 + 2] = k; v++; };
    // след клинка: сглаживаем точки сплайном, чтобы быстрый взмах был дугой
    this.ribbons = this.ribbons.filter(r => { for (const p of r.pts) p.t += dt; while (r.pts.length && r.pts[0].t > (r.life || .16)) r.pts.shift(); return r.alive || r.pts.length; });
    const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    // быстрый взмах проходит за кадр десятки градусов: ведём острие по сфере вокруг плеча (o), а не по прямой
    const sph = (a, b, c, d, t, k, q) => { const ox = q.ox, oy = q.oy, oz = q.oz; let X = 0, Y = 0, Z = 0, R = 0; const w = [-.5 * t + t * t - .5 * t * t * t, 1 - 2.5 * t * t + 1.5 * t * t * t, .5 * t + 2 * t * t - 1.5 * t * t * t, -.5 * t * t + .5 * t * t * t], Q = [a, b, c, d]; for (let i = 0; i < 4; i++) { const p = Q[i], x = p[k + 'x'] - p.ox, y = p[k + 'y'] - p.oy, z = p[k + 'z'] - p.oz, l = Math.sqrt(x * x + y * y + z * z) || 1e-4; X += x / l * w[i]; Y += y / l * w[i]; Z += z / l * w[i]; R += l * w[i]; } const l = Math.sqrt(X * X + Y * Y + Z * Z) || 1e-4; q[k + 'x'] = ox + X / l * R; q[k + 'y'] = oy + Y / l * R; q[k + 'z'] = oz + Z / l * R; };
    for (const r of this.ribbons) {
      const L = r.pts, n = L.length; if (n < 2) continue; const life = r.life || .16; let pr = null; const S = r.sph ? 8 : 5;
      for (let i = 0; i < n - 1; i++) for (let s = i ? 1 : 0; s <= S; s++) {
        if (v > this.RV - 8) break; const t = s / S, a = L[Math.max(0, i - 1)], b = L[i], c = L[i + 1], d = L[Math.min(n - 1, i + 2)], q = {}; if (c.brk) { pr = null; continue; } const a1 = b.brk ? b : a, d1 = d.brk ? c : d; if (r.sph) { for (const k of ['ox', 'oy', 'oz']) q[k] = lerp(b[k], c[k], t); sph(a1, b, c, d1, t, 'a', q); sph(a1, b, c, d1, t, 'b', q); } else for (const k of ['ax', 'ay', 'az', 'bx', 'by', 'bz']) q[k] = cr(a1[k], b[k], c[k], d1[k], t); q.u = clamp(1 - lerp(b.t, c.t, t) / life); q.p = lerp(b.p ?? 1, c.p ?? 1, t);
        if (pr) { const A = r.a; put(pr.ax, pr.ay, pr.az, r.c, A * pr.p, pr.u, 0, 0); put(pr.bx, pr.by, pr.bz, r.c, A * pr.p, pr.u, 1, 0); put(q.ax, q.ay, q.az, r.c, A * q.p, q.u, 0, 0); put(q.ax, q.ay, q.az, r.c, A * q.p, q.u, 0, 0); put(pr.bx, pr.by, pr.bz, r.c, A * pr.p, pr.u, 1, 0); put(q.bx, q.by, q.bz, r.c, A * q.p, q.u, 1, 0); } pr = q;
      }
    }
    // дуги навыков: голова бежит по окружности в наклонной плоскости, хвост догоняет и осыпается
    this.arcs = this.arcs.filter(o => (o.t += dt) < o.dur + o.hold); for (const o of this.arcs) {
      if (o.t < 0) continue; const E = k => { k = clamp(k); return o.even ? k : k < .5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k); }, h = E(o.t / o.dur), g = clamp((o.t - o.dur * .8) / (o.hold + o.dur * .2)), tl = o.full ? 0 : clamp(E((o.t - o.lag) / o.dur) * (1 - .25 * g)), A = o.a * (1 - g) ** .8 * Math.min(1, o.t * 60 + .3), n = Math.max(3, Math.ceil(Math.abs(o.a1 - o.a0) * (h - tl) * 7)); if (h - tl < .01) continue;
      const Q = o.at || o, x0 = Q.x + (o.at ? o.x : 0), z0 = Q.z + (o.at ? o.z : 0), y0 = o.y + (o.at ? Q.y || 0 : 0), yw = o.spin ? o.yaw + o.spin * o.t : o.yaw, cy = Math.cos(yw), sy = Math.sin(yw), cr0 = Math.cos(o.roll), sr = Math.sin(o.roll), cp0 = Math.cos(o.tilt), sp = Math.sin(o.tilt), gr = 1 + o.grow * o.t / (o.dur + o.hold), z = 3 + Math.min(.98, g);
      const pt = (f, R) => { const X = Math.sin(f) * R, Z = Math.cos(f) * R, x = X * cr0, y1 = X * sr, y = y1 * cp0 + Z * sp, zz = Z * cp0 - y1 * sp; return [x0 + x * cy + zz * sy, y0 + y, z0 - x * sy + zz * cy]; };
      let pi, pj, pu; for (let i = 0; i <= n; i++) { if (v > this.RV - 8) break; const k = tl + (h - tl) * i / n, f = o.a0 + (o.a1 - o.a0) * k, u = o.full ? .84 : i / n, a = pt(f, o.R * o.r * gr), b = pt(f, o.R * gr); if (i) { put(...pi, o.c, A, pu, 0, z); put(...pj, o.c, A, pu, 1, z); put(...a, o.c, A, u, 0, z); put(...a, o.c, A, u, 0, z); put(...pj, o.c, A, pu, 1, z); put(...b, o.c, A, u, 1, z); } pi = a; pj = b; pu = u; }
    }
    const cp = cam.position; const strip = (x0, y0, z0, x1, y1, z1, w, c, a, u0, u1, k, w1 = w) => { if (v > this.RV - 8) return; const mx = cp.x - (x0 + x1) / 2, my = cp.y - (y0 + y1) / 2, mz = cp.z - (z0 + z1) / 2, dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; let sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx; const l = Math.hypot(sx, sy, sz) || 1; sx /= l; sy /= l; sz /= l; put(x0 - sx * w, y0 - sy * w, z0 - sz * w, c, a, u0, 0, k); put(x0 + sx * w, y0 + sy * w, z0 + sz * w, c, a, u0, 1, k); put(x1 - sx * w1, y1 - sy * w1, z1 - sz * w1, c, a, u1, 0, k); put(x1 - sx * w1, y1 - sy * w1, z1 - sz * w1, c, a, u1, 0, k); put(x0 + sx * w, y0 + sy * w, z0 + sz * w, c, a, u0, 1, k); put(x1 + sx * w1, y1 + sy * w1, z1 + sz * w1, c, a, u1, 1, k); };
    this.bolts = this.bolts.filter(b => (b.t += dt) < b.dur); for (const b of this.bolts) { const n = 9, k = 1 - b.t / b.dur, q = Math.floor(b.t * 30); let px = b.a.x, py = b.a.y, pz = b.a.z; for (let i = 1; i <= n; i++) { const t = i / n, m = Math.sin(t * Math.PI) * b.j, h = s => { const x = Math.sin((i * 12.9 + q * 78.2 + b.seed + s * 37.7)) * 43758.5; return (x - Math.floor(x)) * 2 - 1; }; const x = lerp(b.a.x, b.b.x, t) + h(1) * m, y = lerp(b.a.y, b.b.y, t) + h(2) * m, z = lerp(b.a.z, b.b.z, t) + h(3) * m; strip(px, py, pz, x, y, z, b.w, b.c, k, 0, 1, 1); if (i % 3 === 1) strip(x, y, z, x + h(4) * .5, y + h(5) * .4, z + h(6) * .5, b.w * .5, b.c, k * .6, 0, 1, 1); px = x; py = y; pz = z; } }
    this.cuts = this.cuts.filter(q => (q.t += dt) < q.dur); for (const q of this.cuts) { if (q.t < 0) continue; const k = q.t / q.dur, a = q.a * (1 - k) ** 1.4, s = q.go * k; strip(q.x0 + (q.x1 - q.x0) * s, q.y0 + (q.y1 - q.y0) * s, q.z0 + (q.z1 - q.z0) * s, q.x1, q.y1, q.z1, q.w * (1 - .5 * k), q.c, a, 0, 1, 2.6); }
    this.beams = this.beams.filter(b => b.alive || b.a > .01); for (const b of this.beams) { b.a += ((b.alive ? b.ta : 0) - b.a) * Math.min(1, dt * 5); if (Math.abs(b.x - cp.x) < 40) strip(b.x, b.y + .02, b.z, b.x, b.y + b.h, b.z, b.w, b.c, b.a, 0, 1, 2, b.w * .6); }
    this.threads = this.threads.filter(q => q.alive || q.k > .02); for (const q of this.threads) { // три пряди переплетаются, посередине нить чуть провисает
      q.k += ((q.alive ? q.ta : 0) - q.k) * Math.min(1, dt * (q.alive ? 4 : 9)); const N = 16, c1 = q.c1 || q.c, A = q.a, B = q.b, L = Math.hypot(B.x - A.x, B.z - A.z) || 1, nx = -(B.z - A.z) / L, nz = (B.x - A.x) / L; for (let s = 0; s < q.n; s++) {
        const ph = q.seed + s * TAU / q.n, zt = 2.3 + s * .05, W = q.w * (s ? .72 : 1), R = []; for (let i = 0; i <= N; i++) { const u = i / N, e = Math.sin(u * Math.PI), w = ph + u * 7.5 - this.t * 2.1, o = Math.sin(w) * q.sw * e, y = Math.cos(w * 1.13) * q.sw * .75 * e - q.sag * e; R.push([lerp(A.x, B.x, u) + nx * o, lerp(A.y, B.y, u) + y, lerp(A.z, B.z, u) + nz * o]); }
        let pr = null; for (let i = 0; i <= N; i++) { if (v > this.RV - 8) break; const p = R[i], a = R[Math.max(0, i - 1)], b = R[Math.min(N, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], mx = cp.x - p[0], my = cp.y - p[1], mz = cp.z - p[2]; let sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx; const l = Math.hypot(sx, sy, sz) || 1, w = W / l; sx *= w; sy *= w; sz *= w; const u = i / N, c = [lerp(q.c[0], c1[0], u), lerp(q.c[1], c1[1], u), lerp(q.c[2], c1[2], u)], e = [p[0] - sx, p[1] - sy, p[2] - sz, p[0] + sx, p[1] + sy, p[2] + sz, c, u]; if (pr) { const al = q.k * (s ? .7 : 1); put(pr[0], pr[1], pr[2], pr[6], al, pr[7], 0, zt); put(pr[3], pr[4], pr[5], pr[6], al, pr[7], 1, zt); put(e[0], e[1], e[2], c, al, e[7], 0, zt); put(e[0], e[1], e[2], c, al, e[7], 0, zt); put(pr[3], pr[4], pr[5], pr[6], al, pr[7], 1, zt); put(e[3], e[4], e[5], c, al, e[7], 1, zt); } pr = e; }
      } }
    const g = this.ribMesh.geometry; g.setDrawRange(0, v); if (v) for (const [k, s] of [['position', 3], ['aC', 4], ['aU', 3]]) { const a = g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, v * s); a.needsUpdate = true; }
  }
}
const W3 = [1, 1, 1];
