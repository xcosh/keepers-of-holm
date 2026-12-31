// «Кузница» текстур: материалы рисуются видеокартой из шума при входе в уровень,
// поэтому камень, кладка, мох и т. д. каждый раз получаются другими.
import * as THREE from 'three';
import { Pass, GLSL_NOISE } from './shared.js';

const LIB = GLSL_NOISE + /* glsl */`
uniform float uSeed;
float hs(vec2 p){ return h21(p + uSeed); }
float pn(vec2 p, float per){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  vec2 j=mod(i+1.,per); i=mod(i,per);
  return mix(mix(hs(i),hs(vec2(j.x,i.y)),f.x),mix(hs(vec2(i.x,j.y)),hs(j),f.x),f.y); }
float pf(vec2 uv, float per, int o){ float a=.5,r=0.,n=0.; vec2 p=uv*per;
  for(int i=0;i<o;i++){ r+=a*pn(p,per); n+=a; p*=2.; per*=2.; a*=.55; } return r/n; }
float ridge(vec2 uv, float per, int o){ float a=.5,r=0.,n=0.; vec2 p=uv*per;
  for(int i=0;i<o;i++){ r+=a*(1.-abs(pn(p,per)*2.-1.)); n+=a; p*=2.; per*=2.; a*=.5; } return r/n; }
// ячейки по Иниго Килесу (лицензия MIT): расстояние до центра, до границы, номер
vec2 gMr; // от точки к центру её ячейки
vec4 pv(vec2 uv, float per, float jit){ vec2 p=uv*per,i=floor(p),f=fract(p),id=vec2(0),mr=vec2(0); float d1=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=mod(i+g,per),r=g+.5+(h22(c+uSeed)-.5)*jit-f; float d=dot(r,r); if(d<d1){d1=d;id=c;mr=r;} }
  float e=9.;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ vec2 g=vec2(x,y),c=mod(i+g,per),r=g+.5+(h22(c+uSeed)-.5)*jit-f; vec2 q=r-mr; if(dot(q,q)>1e-4) e=min(e,dot(.5*(mr+r),normalize(q))); }
  gMr=mr; return vec4(sqrt(d1),e,id); }
vec2 warp(vec2 uv, float per, float k){ return uv+(vec2(pf(uv+.137,per,3),pf(uv+.571,per,3))-.5)*k; }
`;

// p0,p1 — числа узора; c0,c1 — основные цвета, c2 — цвет швов/грязи
const GEN = LIB + /* glsl */`
uniform int uK; uniform vec4 uP0,uP1; uniform vec3 uC0,uC1,uC2; uniform vec2 uDir; // uDir — откуда на камень падает нарисованный свет
vec3 hueV(float h){ return mix(vec3(1.12,1.0,.86),vec3(.88,1.0,1.13),h); }
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){
  vec2 uv=vUv; vec3 col=uC0; float h=.5, ro=.8;
  float gr=pf(uv,64.,2), md=pf(uv+.31,12.,4), lo=pf(uv+.77,4.,4);
  if(uK==0){ // плиты/кладка: ряды, столбцы от-до, волнистость; шов, скос, трещины, износ
    float wear=uP1.w;
    vec2 w=warp(uv,7.,uP0.w);
    float rows=uP0.x, ry=w.y*rows, r=mod(floor(ry),rows);
    float cols=floor(mix(uP0.y,uP0.z+.999,hs(vec2(r,3.))));
    float cx=w.x*cols+hs(vec2(r,7.)); vec2 id=vec2(mod(floor(cx),cols),r);
    vec2 f=vec2(fract(cx),fract(ry)), sz=vec2(1./cols,1./rows);
    float gap=uP1.x, rad=min(sz.x,sz.y)*.12;
    vec2 q=abs(f-.5)*sz-(sz*.5-gap-rad);
    float e=-(length(max(q,0.))+min(max(q.x,q.y),0.)-rad);
    e+=(pf(uv+.4,28.,3)-.55)*.022*wear;
    float hid=hs(id+11.), hid2=hs(id+23.);
    float body=smoothstep(0.,uP1.y,e);
    vec2 tl=(h22(id+uSeed)-.5)*.35;
    float pit=smoothstep(.62,.85,pf(uv+hid,38.,3))*.22*wear;
    float ck=0.; if(hid2<uP1.z){ vec4 v=pv(warp(uv+hid,9.,.05),4.,1.); ck=smoothstep(.035,.0,v.y)*smoothstep(.35,.6,pf(uv+hid2,5.,2)); }
    vec2 lf=f-.5; float br=pf(uv+hid*3.1,6.,3); // широкие мазки вместо мелкой ряби
    float s=.62+.16*hid+dot(lf,tl)*.8+(br-.5)*.24*wear+(md-.5)*.10*wear+(gr-.5)*.03-pit*.6-ck*.32;
    h=mix((gr*.4+md*.6)*.16,s,body);
    col=mix(uC0,uC1,clamp(hid*.80+(lo-.5)*.7+(br-.5)*.5,0.,1.))*hueV(hs(id+31.));
    col*=.84+.27*br+.10*md; col*=1.+dot(lf,uDir)*.44; col*=1.-.42*ck; col*=1.-pit*.7;
    vec2 a2=abs(lf)*sz-(sz*.5-gap-rad), g2=a2.x>a2.y?vec2(sign(lf.x),0.):vec2(0.,sign(lf.y));
    float ed=smoothstep(uP1.y*3.,uP1.y*.7,e)*body, lit=dot(g2,uDir);
    col*=1.+ed*(.05+.60*max(lit,0.)-.30*max(-lit,0.)); // светлая кромка со стороны света, тёмная с другой
    col=mix(uC2*(.95+.6*gr),col,smoothstep(.08,.55,body));
    ro=mix(.92,.66+.14*gr-.10*hid,body);
  } else if(uK==1){ // булыжник
    vec4 v=pv(warp(uv,8.,.03),uP0.x,.75); vec2 lf=-gMr; float e=v.y, hid=hs(v.zw+5.), br=pf(uv+hid*2.7,7.,3);
    float b=smoothstep(uP0.y*.7,uP0.y*.7+.12,e+(gr-.5)*.03), al=dot(normalize(lf+1e-4),uDir);
    h=mix(.08+gr*.10,.42+.32*sqrt(b)+.12*hid+(br-.5)*.20+dot(lf,uDir)*.12,smoothstep(0.,.25,b));
    col=mix(uC0,uC1,clamp(hid*.85+(lo-.5)*.6,0.,1.))*hueV(hs(v.zw+17.)); col*=.84+.30*br; col*=1.+dot(lf,uDir)*.50;
    col*=1.+smoothstep(.30,.08,e-uP0.y*.7)*b*(.52*max(al,0.)-.28*max(-al,0.));
    col=mix(uC2*(.95+.6*gr),col,smoothstep(.06,.45,b)); ro=mix(.92,.64+.16*gr,b);
  } else if(uK==2){ // тёсаный гладкий камень с прожилками
    float ve=smoothstep(.93,1.,ridge(warp(uv,5.,.12),5.,3));
    float pit=smoothstep(.68,.9,pf(uv+.2,44.,3));
    h=.6+(md-.5)*.22+(gr-.5)*.12-pit*.3-ve*.12+sin((uv.y+(md-.5)*.01)*6.2832*uP0.x)*uP0.y;
    col=mix(uC0,uC1,lo)*(.8+.4*md); col=mix(col,uC2,ve*.5+pit*.6); ro=.58+.28*gr;
  } else if(uK==3){ // земля с галькой
    vec4 a=pv(warp(uv,10.,.03),uP0.x,.9), b=pv(uv+.4,uP0.x*2.6,.9);
    float pa=step(hs(a.zw+3.),uP0.y)*smoothstep(.02,.3,a.y), pb=step(hs(b.zw+9.),uP0.y*1.2)*smoothstep(.05,.3,b.y);
    h=.25+.35*md+.15*gr; h=mix(h,.55+.3*hs(a.zw),pa*.8); h=max(h,pb*.55);
    col=mix(uC2,uC0,md*1.1)*(.7+.6*gr); col=mix(col,uC1*(.6+.6*hs(a.zw+1.)),pa); col=mix(col,uC1*(.5+.5*hs(b.zw+1.)),pb*.7); ro=.92-.12*pa;
  } else if(uK==4){ // мох
    float c=pf(uv,14.,4), t=pf(uv+.3,64.,2); vec4 v=pv(warp(uv,8.,.05),15.,1.), q=pv(uv+.3,34.,1.); float dm=sqrt(max(0.,1.-v.x*v.x*1.25)), d2=1.-q.x;
    h=.12+.48*dm*(.55+.6*c)+.14*d2+.08*t; col=mix(uC2,mix(uC0,uC1,clamp(dm*.55+(c-.5)*.9+(d2-.5)*.45+dot(-gMr,uDir)*.5,0.,1.)),smoothstep(.05,.65,dm*.65+c*.45)); ro=.94;
  } else if(uK==5){ // россыпь костей
    h=.12*gr+.1*md; col=uC2*(.6+.7*gr); ro=.9;
    for(int L=0;L<4;L++){ float per=L<2?7.:11.; vec2 p=(uv+float(L)*.237)*per, i=floor(p);
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 c=mod(i+vec2(x,y),per); vec3 r=h32(c+uSeed+float(L)*31.); if(r.z>uP0.x) continue;
        vec2 d=p-(i+vec2(x,y)+.5+(r.xy-.5)*.8); float a=r.x*37., s=sin(a), k=cos(a); d=mat2(k,-s,s,k)*d;
        float ln=.42+.3*r.y, dd;
        if(r.z<uP0.x*.16 && L<2){ dd=length(d*vec2(1.,1.18))-.40; dd=max(dd,-(length(d-vec2(.15,.12))-.10)); dd=max(dd,-(length(d-vec2(-.15,.12))-.10)); dd=max(dd,-(length((d-vec2(0.,-.08))*vec2(1.4,1.))-.05)); }
        else { float t=clamp(d.x,-ln,ln); dd=length(d-vec2(t,0.))-.055-.012*r.y; dd=min(dd,length(vec2(abs(d.x)-ln,abs(d.y)-.055))-.075); }
        float m=smoothstep(.02,-.02,dd), hh=.35+.12*float(L)+min(.3,-dd*1.3);
        if(m>.5&&hh>h){ h=hh; col=mix(uC0,uC1,r.y)*(.65+.5*gr)*(.7+.3*smoothstep(0.,-.09,dd)); ro=.62; } } }
  } else if(uK==6){ // лёд
    vec4 v=pv(warp(uv,5.,.10),uP0.x,1.), q=pv(warp(uv+.3,9.,.06),uP0.x*2.7,1.);
    float c=smoothstep(.05,.0,v.y), c2=smoothstep(.04,.0,q.y)*.5;
    h=.6+(lo-.5)*.35+(md-.5)*.1-c*.3-c2*.12+hs(v.zw)*.12; col=mix(uC0,uC1,lo*.6+md*.5); col=mix(col,uC2,clamp(c*.7+c2*.5,0.,1.)); col*=.85+.3*gr; ro=.18+.35*md+.3*c;
  } else if(uK==7){ // доски
    float n=uP0.x, x=uv.x*n, id=mod(floor(x),n), f=fract(x), sh=hs(vec2(id,1.)), y=uv.y+sh;
    float cut=fract(y*uP0.y); float e=min(min(f,1.-f)/n,min(cut,1.-cut)/uP0.y);
    float g=pn(vec2(uv.x*n*9.+pf(vec2(uv.x,y),3.,3)*4.,y*4.),n*9.), g2=pn(vec2(uv.x*n*26.,y*9.),n*26.);
    float kn=0.; vec2 kp=vec2(f-.5-(sh-.5)*.4,(fract(y*2.+sh)-.5)*1.4); kn=smoothstep(.16,.05,length(kp*vec2(1.,1.3)))*step(.45,hs(vec2(id,9.+floor(y*2.+sh))));
    float b=smoothstep(.0,.007,e+(gr-.5)*.004);
    h=mix(.05,.55+.15*sh+(g-.5)*.3+(g2-.5)*.14-kn*.12,b); col=mix(uC0,uC1,clamp(g*.6+sh*.5,0.,1.))*(.72+.5*g2); col=mix(col,uC2,kn*.6); col*=mix(.25,1.,b); ro=.74+.18*g2;
  } else if(uK==8){ // металл с ржавчиной
    float s1=pn(vec2(uv.x*140.,uv.y*8.),140.), s2=pn(vec2(uv.x*10.,uv.y*170.),170.); vec4 v=pv(uv,13.,1.);
    float rs=smoothstep(1.-uP0.x,1.15-uP0.x,md*.6+lo*.5);
    h=.6+(v.x-.4)*.16*uP0.y+(s1-.5)*.05+(s2-.5)*.04+rs*(gr-.4)*.25; col=mix(uC0,uC1,md*.7+s1*.25); col=mix(col,uC2*(.6+.8*gr),rs); ro=mix(.34+.18*s1+.1*md,.9,rs);
  } else if(uK==9){ // черепица
    float rows=uP0.x, cols=uP0.y, y=uv.y*rows, r=mod(floor(y),rows), fy=fract(y), x=uv.x*cols+mod(r,2.)*.5, c=mod(floor(x),cols), fx=fract(x), id=hs(vec2(c,r));
    float ed=min(fx,1.-fx), low=fy+pow(abs(fx-.5)*2.,3.)*.16+(id-.5)*.12;
    float b=smoothstep(0.,.06,ed)*smoothstep(0.,.05,low-.02);
    h=(.25+.6*(1.-fy)+.1*id+(md-.5)*.18)*mix(.35,1.,b); col=mix(uC0,uC1,id*.7+md*.3)*(.7+.5*md)*mix(.35,1.,b); ro=.8;
  } else if(uK==10){ // штукатурка
    vec4 v=pv(warp(uv,6.,.12),3.,1.); float ck=smoothstep(.018,.0,v.y)*smoothstep(.45,.6,pf(uv,4.,2)); float sp=smoothstep(.62,.72,lo*.7+md*.35);
    h=.7+(md-.5)*.25+(gr-.5)*.12-ck*.3-sp*.35; col=mix(uC0,uC1,md)*(.85+.3*gr); col=mix(col,uC2,sp*.75+ck*.6); ro=.92;
  } else if(uK==11){ // снег
    float a=pf(uv,3.,3), b=pf(uv+.4,22.,3); h=.35+.4*a+.16*b+.05*gr; col=mix(uC2,mix(uC0,uC1,a),smoothstep(.1,.6,h)); ro=.72+.2*gr;
  } else if(uK==12){ // кора
    float r=ridge(vec2(uv.x,uv.y)+vec2(pf(uv,5.,3)*.12,0.),9.,3), s=pn(vec2(uv.x*42.,uv.y*8.),42.);
    h=.2+.6*r*s+.2*md; col=mix(uC2,mix(uC0,uC1,md),smoothstep(.1,.6,h)); ro=.93;
  } else if(uK==13){ // ткань
    vec2 p=uv*uP0.x; float w=sin(p.x*6.2832)*sin(p.y*6.2832), fo=pn(vec2(uv.x*7.,uv.y*2.),7.);
    vec2 d=abs(fract(uv*uP0.y)-.5); float or=smoothstep(.03,.0,abs(d.x+d.y-.33))+smoothstep(.02,.0,abs(length(d)-.16));
    h=.5+w*.10+(fo-.5)*.4; col=mix(uC0,uC1,clamp(or,0.,1.)*uP0.z)*(.75+.4*md+.12*w); col=mix(col,uC2,smoothstep(.6,.85,md)*.4); ro=.88-.25*or*uP0.z;
  } else if(uK==14){ // плоть и корни
    vec2 w=warp(uv,4.,.25); float r=ridge(w,5.,4), v=smoothstep(.80,.97,ridge(w+.3,9.,2));
    h=.25+.55*r+.25*v; col=mix(uC0,uC1,r)*(.6+.6*md); col=mix(col,uC2,v*.75); ro=.34+.3*gr;
  } else if(uK==15){ // мозаичный пол с узором
    float n=uP0.x; vec2 g=uv*n, id=mod(floor(g),n), f=fract(g)-.5; float ch=mod(id.x+id.y,2.), hid=hs(id+3.);
    vec2 a=abs(f); float e=.5-max(a.x,a.y), dm=a.x+a.y, rr=length(f);
    float ln=smoothstep(.022,.008,abs(dm-.40))+smoothstep(.02,.008,abs(rr-.17))+smoothstep(.018,.006,abs(rr-.21))*step(.5,ch);
    ln=max(ln,smoothstep(.016,.006,min(a.x,a.y))*step(rr,.17)); ln=clamp(ln,0.,1.)*step(hid,uP0.z);
    float b=smoothstep(.0,.05,e-uP0.y+(gr-.5)*.02);
    vec4 v=pv(warp(uv,9.,.05),5.,1.); float ck=smoothstep(.03,.0,v.y)*smoothstep(.5,.65,pf(uv+.2,4.,2));
    h=mix(.1,.65+(md-.5)*.2+(gr-.5)*.06-ln*.16-ck*.3+hid*.08,b); col=mix(uC0,uC1,ch*.75+hid*.25)*hueV(hs(id+31.))*(.86+.26*md); col*=1.+dot(f,uDir)*.34+smoothstep(.10,.02,e-uP0.y)*(dot(a.x>a.y?vec2(sign(f.x),0.):vec2(0.,sign(f.y)),uDir)*.34); col=mix(col,uC2,ln*.75); col*=1.-ck*.5; col*=mix(.22,1.,b); ro=mix(.9,.36+.28*md,b);
  }
  o0=vec4(max(col,vec3(0.)),clamp(h,0.,1.)); o1=vec4(ro,0.,0.,1.);
}`;

const TO_A = /* glsl */`uniform sampler2D t0; out vec4 o; void main(){ vec4 a=texture(t0,vUv); o=vec4(sqrt(clamp(a.rgb,0.,1.)),a.a); }`;
const TO_N = /* glsl */`uniform sampler2D t0; uniform sampler2D t1; uniform float uS; uniform float uPx; out vec4 o;
float H(vec2 d){ return texture(t0,vUv+d*uPx).a; }
void main(){
  float dx=(H(vec2(1,0))-H(vec2(-1,0)))*.6+(H(vec2(1,1))-H(vec2(-1,1))+H(vec2(1,-1))-H(vec2(-1,-1)))*.2;
  float dy=(H(vec2(0,1))-H(vec2(0,-1)))*.6+(H(vec2(1,1))-H(vec2(1,-1))+H(vec2(-1,1))-H(vec2(-1,-1)))*.2;
  vec3 n=normalize(vec3(-dx*uS,-dy*uS,1.));
  float h=H(vec2(0)), c=0.; for(int i=2;i<=5;i++) c+=textureLod(t0,vUv,float(i)).a-h; 
  float ao=clamp(1.-max(c,0.)*.55,.32,1.);
  o=vec4(n.xy*.5+.5,texture(t1,vUv).r,ao);
}`;

export class Forge {
  constructor(renderer, size = 512, layers = 16) {
    this.r = renderer; this.size = size; this.layers = layers;
    this.tmp = new THREE.WebGLRenderTarget(size, size, {
      count: 2, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    });
    const arr = () => {
      const t = new THREE.WebGLArrayRenderTarget(size, size, layers, { depthBuffer: false });
      const x = t.texture; x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter;
      x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 4; x.generateMipmaps = false;
      return t;
    };
    this.A = arr(); this.N = arr();
    const v = () => ({ value: new THREE.Vector4() }), c = () => ({ value: new THREE.Vector3() });
    this.gen = new Pass(GEN, { uK: { value: 0 }, uSeed: { value: 0 }, uP0: v(), uP1: v(), uC0: c(), uC1: c(), uC2: c(), uDir: { value: new THREE.Vector2() } });
    this.pa = new Pass(TO_A, { t0: { value: this.tmp.textures[0] } });
    this.pn = new Pass(TO_N, { t0: { value: this.tmp.textures[0] }, t1: { value: this.tmp.textures[1] }, uS: { value: 1 }, uPx: { value: 1 / size } });
  }
  /** Нарисовать слой. k — вид узора, p0/p1 — числа, c — три линейных цвета, s — сила рельефа, dir — сторона нарисованного света. */
  make(layer, { k, p0 = [0, 0, 0, 0], p1 = [0, 0, 0, 0], c, s = 6, seed = 0, dir = [-.7, -.7] }) {
    const u = this.gen.u;
    u.uK.value = k; u.uSeed.value = seed % 97 + .5; u.uP0.value.fromArray(p0); u.uP1.value.fromArray(p1);
    u.uC0.value.fromArray(c[0]); u.uC1.value.fromArray(c[1]); u.uC2.value.fromArray(c[2]); u.uDir.value.fromArray(dir);
    this.gen.render(this.r, this.tmp);
    this.pa.render(this.r, this.A, layer);
    this.pn.u.uS.value = s; this.pn.render(this.r, this.N, layer);
  }
  finish() {
    const gl = this.r.getContext(), P = this.r.properties;
    this.r.setRenderTarget(null);
    for (const t of [this.A, this.N]) {
      this.r.state.bindTexture(gl.TEXTURE_2D_ARRAY, P.get(t.texture).__webglTexture);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
    this.r.state.unbindTexture();
  }
}

/** Мелкая повторяющаяся текстура для персонажей: rg нормаль, b царапины, a пятна. */
export function makeDetail(renderer) {
  const rt = new THREE.WebGLRenderTarget(256, 256, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
  });
  new Pass(LIB + /* glsl */`out vec4 o;
    float H(vec2 u){ return pf(u,24.,3)*.6+pf(u+.3,8.,3)*.6; }
    void main(){ float e=1./256.; float h=H(vUv); vec2 d=vec2(H(vUv+vec2(e,0))-h,H(vUv+vec2(0,e))-h)*9.;
      float s=pn(vec2(vUv.x*8.+pf(vUv,4.,2)*2.,vUv.y*110.),110.); s=smoothstep(.62,.95,s)*smoothstep(.4,.6,pf(vUv+.2,6.,2));
      float s2=pn(vec2(vUv.x*96.,vUv.y*6.+pf(vUv,5.,2)*2.),96.); s=max(s,smoothstep(.7,.97,s2)*smoothstep(.45,.6,pf(vUv+.6,5.,2)));
      o=vec4(d*.5+.5,s,pf(vUv+.5,5.,4)); }`, { uSeed: { value: 4.2 } }).render(renderer, rt);
  // копия в памяти: по тем же пятнам программа рассаживает траву там, где шейдер рисует мох
  const px = new Uint8Array(256 * 256 * 4); renderer.readRenderTargetPixels(rt, 0, 0, 256, 256, px); rt.texture.userData = { px };
  renderer.setRenderTarget(null);
  return rt.texture;
}
/** Пятна шума (канал a) в точке, как их видит шейдер. */
export function detailA(tex, u, v) {
  const d = tex.userData.px, x = (u - Math.floor(u)) * 256 - .5, y = (v - Math.floor(v)) * 256 - .5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, g = (a, b) => d[(((b & 255) << 8) + (a & 255)) * 4 + 3];
  return ((g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy) / 255;
}
