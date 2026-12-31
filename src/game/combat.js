// Бой: очередь атак врагов, попадания, снаряды, взрывы, лужи огня и яда, обломки.
import * as THREE from 'three';
import { arrowGeo, Foe } from './foe.js';
import { FOES, SKC, PACE } from './data.js';
import { charMaterial } from '../gfx/materials.js';
import { U, GLSL_NOISE } from '../gfx/shared.js';
import { TAU, clamp, lerp, rnd, hyp, angDiff } from '../core/util.js';
import { _t } from '../lang.js';

export const TINT = { phys: [1.3, 1.15, .95], fire: [1.7, .55, .12], ice: [.35, .8, 1.7], storm: [.6, .75, 2], holy: [1.6, 1.12, .45], poison: [.5, 1.4, .25], blood: [.6, .03, .04] };
const TXT = { phys: '#f2e9d8', fire: '#ffab66', ice: '#9fd8ff', storm: '#b9c4ff', holy: '#ffe08a', poison: '#b7e87a' };

/** Очередь: одновременно нападает ограниченное число врагов, остальные кружат и ждут. */
export class Director {
  constructor(G) { this.G = G; this.reset(); }
  reset() { this.hold = { melee: [], ranged: [] }; this.last = -9; }
  request(f, kind) {
    if (f.tok) return true; const G = this.G, D = G.diff, L = this.hold[kind], lead = f.elite || f.boss, gap = D.gap * (kind === 'ranged' ? .8 : 1) * PACE;
    if (lead ? L.filter(h => h.f.elite || h.f.boss).length > 1 : L.length >= D[kind] + (G.mode === 'raid' ? 1 : 0) || G.t - this.last < gap) return false;
    L.push({ f, t: G.t }); f.tok = kind; this.last = G.t; return true;
  }
  release(f) { for (const k in this.hold) { const L = this.hold[k], i = L.findIndex(h => h.f === f); if (i >= 0) L.splice(i, 1); } }
  update() { // кто получил право ударить, но не дошёл, уступает место
    for (const k in this.hold) for (const h of [...this.hold[k]]) if (h.f.dead || h.f.gone) this.release(h.f); else if (!h.f.act && this.G.t - h.t > 3.2) { h.f.tok = null; h.f.cd.a = Math.max(h.f.cd.a, rnd.range(.4, 1)); this.release(h.f); }
  }
}

// --- волна света: плоский серп, летящий над полом ---
let waveGeo = null; const wavePool = [];
function waveMesh(color, k = 1) {
  if (!waveGeo) { const P = [], T = [], I = [], n = 28; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, a = u * 1.22; for (const v of [0, 1]) { const r = lerp(.30 + .52 * Math.abs(u) ** 1.6, 1.12, v); P.push(Math.sin(a) * r * 1.12, (1 - v) * -.05, Math.cos(a) * r - .55); T.push(u, v); } if (i < n) { const o = i * 2; I.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } } waveGeo = new THREE.BufferGeometry(); waveGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); waveGeo.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); waveGeo.setIndex(I); }
  const m = wavePool.pop() || new THREE.Mesh(waveGeo, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uC: { value: new THREE.Vector3() }, uK: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: GLSL_NOISE + 'varying vec2 vU; uniform float uTime,uK; uniform vec3 uC; void main(){ float e=pow(max(0.,1.-vU.x*vU.x),.7); float n=vn(vec2(vU.x*7.,vU.y*2.5-uTime*7.)), n2=vn(vec2(vU.x*17.,vU.y*4.-uTime*11.)); float q=(vU.y-.88)*9., edge=exp(-q*q), body=vU.y*vU.y*(.30+.75*n*n2*1.6); float a=e*(edge*1.05+body*.75)*smoothstep(0.,.25,vU.y)*uK; vec3 c=mix(uC,vec3(1.,.97,.9)*1.6,edge*.55); gl_FragColor=vec4(c*a,a*.22); }' }));
  m.material.uniforms.uC.value.set(...color); m.material.uniforms.uK.value = 1; m.scale.setScalar(k); m.renderOrder = 13; return m;
}
// --- клинок света: меч из лучей летит остриём вперёд, от острия расходится клин света ---
let bladeGeo = null; const bladePool = [];
function bladeMesh(color) {
  if (!bladeGeo) { bladeGeo = new THREE.BufferGeometry(); bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1.25, 0, -2.2, 1.25, 0, -2.2, 1.25, 0, 1.25, -1.25, 0, 1.25], 3)); bladeGeo.setIndex([0, 2, 1, 0, 3, 2]); }
  const m = bladePool.pop() || new THREE.Mesh(bladeGeo, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uC: { value: new THREE.Vector3() }, uK: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: GLSL_NOISE + `varying vec2 vP; uniform float uTime,uK; uniform vec3 uC;
      float sg(vec2 p, vec2 a, vec2 b){ vec2 q=p-a, d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
      void main(){
        vec2 p=vec2(abs(vP.x),vP.y); float t=clamp((p.y+.50)/1.60,0.,1.), w=mix(.135,.095,t)*(1.-smoothstep(.74,1.,t));
        float dB=max(p.x-w,max(-.50-p.y,p.y-1.10)), d=min(dB,min(sg(p,vec2(0.,-.52),vec2(.40,-.40))-.040,min(sg(p,vec2(0.,-.56),vec2(0.,-.86))-.034,length(p-vec2(0.,-.93))-.065)));
        float core=smoothstep(.022,-.035,d), rim=exp(-abs(d)*34.), halo=exp(-max(d,0.)*6.5), rg=smoothstep(.030,.0,p.x)*step(0.,-dB);
        float f=clamp((1.15-p.y)/2.1,0.,1.), v=sg(p,vec2(0.,1.16),vec2(1.12,-.75)), run=vn(vec2(vP.x*8.,vP.y*1.5+uTime*10.)), run2=vn(vec2(vP.x*19.,vP.y*2.6+uTime*16.));
        float wing=exp(-v*v*mix(900.,120.,f))*pow(1.-f,1.3), fill=smoothstep(0.,.35,(1.16-p.y)*.586-p.x)*pow(1.-f,1.6)*(.10+.75*run*run2);
        float tail=exp(-p.x*mix(5.,11.,f))*smoothstep(-2.2,-.7,p.y)*smoothstep(-.6,-1.0,p.y)*(.25+run);
        float a=(core*.62+rim*.55+rg*.55+halo*.34+wing*.80+fill*.55+tail*.60)*uK*smoothstep(1.25,1.02,p.x);
        vec3 c=mix(uC,vec3(1.,.97,.88)*1.75,clamp(core*.55+rg*.45,0.,1.)); gl_FragColor=vec4(c*a,min(.55,a*.26)); }` }));
  m.material.uniforms.uC.value.set(...color); m.material.uniforms.uK.value = 1; m.renderOrder = 13; return m;
}
/** Образцы летящего света: по ним шейдеры собираются заранее. */
export const flyers = () => { const w = waveMesh([1, 1, 1]), b = bladeMesh([1, 1, 1]); return [w, b]; };
const Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), Q = new THREE.Quaternion();
/** Убрать лежащее оружие. У врагов оно одно на всех, а меч героя свой, и его память сразу возвращается. */
const clearOut = (G, j) => { G.gfx.scene.remove(j.m); if (j.hero) j.m.geometry.dispose(); };
let propMat = null; export const propMaterial = () => propMat || (propMat = charMaterial());

export const Combat = {
  /** Живые враги рядом с точкой. */
  near(x, z, r) { const o = []; for (const f of this.live) { if (f.dead || f.gone || f.hidden || f.state === 'tomb') continue; const dx = f.x - x, dz = f.z - z, m = r + f.r; if (dx * dx + dz * dz < m * m) o.push(f); } return o; },
  after(t, fn) { this.timers.push({ t: this.t + t, fn }); },
  flash(x, z, c, r = 5, i = 1.6, dur = .22, y = 1) { this.glows.push({ x, y, z, c, r, i, dur, t: 0 }); },
  shake(k) { this.shk = Math.min(1, Math.max(this.shk, k * (this.set?.shake ?? 1))); },
  hitStop(t) { if (t > this.stopT) this.stopT = this.stop0 = t; },
  /** След сапога: в снегу глубокий, в пыли едва заметный, после воды мокрый (wet: 0 — свежий, 1 — почти высох). */
  print(x, z, yaw, k = 1, wet = null) { if (this.grid.wet(x, z)) return; const o = { x, z, rot: -yaw, tile: 16, s: .150 * k }; if (this.snow) this.fx.decal({ ...o, s: .162 * k, c: [.36, .43, .64], a: .92, life: 30 }); else if (wet !== null) this.fx.decal({ ...o, c: [.012, .016, .020], a: .80 * (1 - wet), life: 10 }); else this.fx.decal({ ...o, c: [.034, .028, .024], a: .74, life: 16 }); },
  /** Толчок земли: трещины (светятся и остывают, если дан цвет), пыльное кольцо, камни. */
  quake(x, z, r, c) {
    const fx = this.fx, n = Math.round(6 + r * 6); fx.decal({ x, z, s: r * 1.05, tile: 12, c: [.02, .018, .015], a: .8, life: 12, grow: .45, gt: .10 }); if (c) fx.decal({ x, z, s: r * 1.02, tile: 12, c, a: 1, life: 1.7, grow: .45, gt: .10, add: 1, self: 2 });
    fx.p({ x, y: .08, z, life: .75, c: [.46, .42, .36], a: .75, s: r * .45, s1: r * 1.75, tile: 18, mode: 2, add: 0, lit: 1 }); fx.burst(n, x, .06, z, { r: r * .3, v0: 1, v1: 2.6 + r, flat: .45, up: .5, life: .85, c: [.44, .40, .35], tile: 1, s: .18, s1: .62, add: 0, lit: 1, a: .42, drag: 2.6 }); fx.burst(n, x, .08, z, { r: r * .25, v0: 1.6, v1: 3.2 + r, up: 1.5, life: .9, c: [.44, .40, .36], tile: 8, s: .06 + r * .012, g: -11, add: 0, lit: 1, spin: 12, floor: 1 }); fx.wave({ x, y: .1, z, r: r * 1.8, dur: .4, k: .55 });
  },
  slowmo(k, dur) { this.slowK = k; this.slowT = dur; },
  text(x, y, z, s, o) { this.ui?.float(x, y, z, s, o); },
  steam(x, z) { this.fx.burst(9, x, .05, z, { v0: .2, v1: .7, up: 1.4, r: .25, life: .9, c: [.75, .8, .85], tile: [1, 2], s: .12, s1: .42, add: 0, lit: 1, a: .32, drag: 1.4 }); },
  footstep(f, x, z, run) {
    if (f.dist > 13) return; const w = this.grid.wet(x, z); if (w) { this.level?.life?.splash(x, z, f.d.big ? .8 : .3); return; }
    if (f.role !== 'phase' && f.mat !== 'ghost' && f.mat !== 'veil' && (this.snow || f.d.big || f.boss)) this.print(x, z, f.yaw, f.d.big || f.boss ? 1.05 * f.scale : .92 * f.scale);
    if (f.d.big || f.boss) { this.audio.play('step', { x, z, v: 1.5, snow: this.snow }); this.fx.burst(4, x, .04, z, { v0: .3, v1: .9, flat: .3, life: .7, c: [.4, .37, .33], tile: 1, s: .10, s1: .32, add: 0, lit: 1, a: .30, drag: 3 }); if (f.boss && f.dist < 9) this.shake(.10); } else if (rnd.chance(.35)) this.audio.play('step', { x, z, v: .22 + run * .15, snow: this.snow });
  },

  // ---------- удар по врагу ----------
  hitFoe(f, o) {
    this.lastCrit = false; if (f.dead || f.gone || f.hidden || f.state === 'tomb') return 0; const H = this.hero, s = f.st, direct = o.src === 'hit' || o.src === 'skill'; let d = o.dmg, crit = false, dir = o.dir;
    if (!dir) { const dx = f.x - (o.x ?? H.x), dz = f.z - (o.z ?? H.z), l = hyp(dx, dz) || 1; dir = [dx / l, dz / l]; }
    if (f.state !== 'fight' && o.src !== 'foe') f.alarm();
    if (f.immune) { if (direct) { this.text(f.x, 2.2 * f.scale, f.z, _t('неуязвим'), { c: '#c9c2d8', s: 15 }); this.audio.play('block', { x: f.x, z: f.z, v: .5 }); } return 0; }
    if (direct) {
      if (!o.pierce && f.blocks(o.face || dir)) return this.blockHit(f, d, o.face || dir, o); /* face: откуда прилетело, если не от героя */
      crit = !!o.crit || (!o.noCrit && rnd.chance(H.s.crit)); if (crit) d *= H.s.critD; d *= H.power(f) * rnd.range(.94, 1.06);
    } else if (o.src === 'zone' && !o.raw) d *= H.power(f); // печати, пламя, вспышки; raw — урон, посчитанный раньше
    if (o.src !== 'dot') { if (s.vuln > 0) d *= 1 + s.vulnK; if (f.open > 0) d *= 1.3; } /* рана уже посчитана от усиленного удара */ if (o.type === 'storm' && f.wet) d *= 1.3;
    if (f.shield > 0) { const a = Math.min(f.shield, d); f.shield -= a; d -= a; if (f.shield <= 0) { f.shield = 0; this.audio.play('smash', { x: f.x, z: f.z, v: .7 }); this.fx.burst(18, f.x, 1.1 * f.scale, f.z, { r: .5, v0: 1, v1: 3.5, life: .5, c: [1.4, 1.1, .5], s: .06, s1: .01, tile: 6 }); this.text(f.x, 2.3 * f.scale, f.z, _t('щит разбит'), { c: '#ffe2a0', s: 16 }); } f.shHit = 1; if (d <= .01) { f.barT = 3; f.body?.hit([1.5, 1.2, .5], o.quiet ? .2 : .6); if (!o.quiet) { this.fxHit(f, dir, false, 'holy', .6); if (this.set.numbers) this.text(f.x + rnd.range(-.25, .25), 1.9 * f.scale + f.y, f.z, String(Math.max(1, Math.round(a))), { c: '#ffe2a0', s: 15 }); } this.lastCrit = crit; if (direct) H.leech(a, o.src === 'hit'); return a; } }
    f.hp -= d; f.barT = 3.4; f.hitT = .2; this.stat('dealt', d); if (d > H.tl.hit && (direct || o.src === 'zone') && this.mode === 'dungeon') { H.tl.hit = Math.round(d); H.tl.by = o.skill || (o.src === 'hit' ? 'slash' : ''); }
    const sc = o.skill && SKC[o.skill]; if (!o.quiet) {
      f.body?.hit(sc ? sc.map(v => v * .5 + .35) : o.type && o.type !== 'phys' ? TINT[o.type].map(v => v * 1.1) : null, (crit ? .74 : .52) * (f.boss ? .45 : f.d.big ? .75 : 1)); this.fxHit(f, dir, crit, o.type || 'phys', o.fx ?? 1, sc);
      this.audio.play({ bone: 'hitBone', flesh: 'hitFlesh', ghost: 'hitGhost', veil: 'hitGhost' }[f.mat], { x: f.x, z: f.z, v: o.src === 'hit' ? .9 : .7 }); if (crit) this.audio.play('crit', { x: f.x, z: f.z, v: .8 });
      if (this.set.numbers) this.text(f.x + rnd.range(-.25, .25), 1.9 * f.scale + f.y, f.z, String(Math.max(1, Math.round(d))), { c: crit ? '#ffd257' : TXT[o.type || 'phys'], s: crit ? 27 : o.src === 'foe' ? 14 : 18, crit });
    } else { this._dot(f, d, o.type); f.body?.hit(sc ? sc.map(v => v * .7) : TINT[o.type || 'phys'], sc ? .12 : .22); }
    if (f.boss) f.onHit(d, o, crit);
    else if (direct) {
      const m = f.role === 'brute' ? .35 : f.elite ? .55 : 1; if (o.kb) { f.kx += dir[0] * o.kb * m; f.kz += dir[1] * o.kb * m; }
      const th = (f.role === 'brute' ? .60 : f.role === 'shield' ? .50 : .28) * (f.elite ? 1.6 : 1); f.poise += d / f.max * (o.stag || 1);
      if (f.hp > 0) { if (o.stun) f.stun(o.stun); else if (f.poise > th || (o.heavy && f.role !== 'brute' && !f.elite)) { f.poise = 0; f.stagger(.38, dir[0], dir[1]); } else f.body?.rig.flinch(dir[0], dir[1], .8); }
    }
    if (direct) H.onHit(f, d, crit, o); else if (o.src === 'zone' && o.skill) H.faith(f, d);
    if (direct && f.has('thorn')) { this.prick(f); this.hitHero(Math.min(d * .10, H.s.maxHp * .025), { type: 'phys', dot: true }); } /* потолок держит шипы одинаково опасными на всех уровнях */
    if (f.hp <= 0) this.kill(f, { ...o, dir, crit, power: (o.kb || 2) * .9 + (crit ? 2.5 : 0) + 1.8 }); this.lastCrit = crit; /* в самом конце: молнии от удара сюда уже записали своё */ return d;
  },
  /** Урон со временем: копим и показываем одним числом раз в полсекунды. */
  _dot(f, d, type) { if (!this.set.numbers) return; const q = f.dotN || (f.dotN = { v: 0, t: 0 }); q.v += d; if (this.t - q.t < .5) return; q.t = this.t; if (q.v >= 1) this.text(f.x + rnd.range(-.3, .3), 1.7 * f.scale, f.z, String(Math.round(q.v)), { c: TXT[type || 'phys'], s: 14 }); q.v = 0; },
  /** Щитоносец принял удар на щит. */
  blockHit(f, d, dir, o) {
    if (f.shade) { const x = f.x - dir[0] * .5, z = f.z - dir[1] * .5; this.audio.play('parry', { x, z, v: .8 }); this.fx.burst(14, x, 1.15, z, { dir: [-dir[0], .4, -dir[1]], cone: .8, v0: 1.8, v1: 5.5, life: .35, c: [.8, 1.3, 2.2], s: .05, s1: .01, tile: 3, mode: 1, g: -6 }); f.barT = 2; if (!f.act?.got) this.text(f.x, 2.3, f.z, _t('отбито'), { c: '#bcd6ff', s: 18 }); f.onBlock(); return 0; } /* клинок встретил клинок */
    const p = d / f.max * (o.heavy ? 1.6 : 1) * .9 + .08; f.guard -= p; const x = f.x - dir[0] * f.r, z = f.z - dir[1] * f.r; this.audio.play('block', { x, z }); this.fx.burst(9, x, 1.15 * f.scale, z, { dir: [-dir[0], .4, -dir[1]], cone: .7, v0: 1.5, v1: 4.5, life: .35, c: [1.8, 1.25, .6], s: .05, s1: .01, tile: 3, mode: 1, g: -6 }); f.kx += dir[0] * 1.6; f.kz += dir[1] * 1.6; f.barT = 2; f.body?.rig.flinch(dir[0], dir[1], .5);
    if (f.guard <= .1) { f.guard = 0; f.stun(1.7, true); this.text(f.x, 2.2, f.z, _t('щит пробит'), { c: '#ffd98a', s: 17 }); this.audio.play('smash', { x, z }); this.shake(.15); } else if (!f.said || this.t - f.said > 2.5) { f.said = this.t; this.text(f.x, 2.1, f.z, _t('блок'), { c: '#c9c2b4', s: 14 }); } return 0;
  },
  fxHit(f, dir, crit, type, k = 1, sc) {
    const fx = this.fx, n = (crit ? 1.7 : 1) * k, y = (f.boss ? 1.25 : 1.08) * f.scale + f.y + f.gy, x = f.x - dir[0] * f.r * .5, z = f.z - dir[1] * f.r * .5, D = [dir[0], .55, dir[1]], T = sc || TINT[type];
    fx.p({ x, y, z, life: .12, c: crit ? [2, 1.45, .75] : T, a: .85, s: .24 * n, s1: .46 * n, tile: 6, spin: 3 }); { const a = Math.atan2(dir[0], dir[1]) + Math.PI / 2 + rnd.range(-.5, .5), l = (sc ? .85 : .62) * n * Math.min(1.5, f.scale), ux = Math.sin(a) * l, uz = Math.cos(a) * l, uy = rnd.range(-.35, .45) * l; fx.cut(x - ux, y - uy, z - uz, x + ux, y + uy, z + uz, { w: .055 * n, c: crit ? [1.9, 1.4, .75] : sc || [1.25, 1.12, .95], a: .85, dur: .17, go: .45 }); } // рассечённый воздух
    if (sc) fx.burst(Math.round(6 * n), x, y, z, { dir: D, cone: .8, v0: 1.4, v1: 4.6, life: .5, c: sc, s: .06, s1: .01, tile: 0, g: -4, drag: 1 });
    if (f.mat === 'bone') fx.burst(Math.round(6 * n), x, y, z, { dir: D, cone: .7, v0: 1.4, v1: 4.4, life: .75, c: [.78, .70, .54], s: .045, tile: 8, g: -10, add: 0, lit: 1, spin: 14, floor: 1, drag: .5 });
    else if (f.mat === 'flesh') { const c = this.look.blood || [.34, .015, .03]; fx.burst(Math.round(8 * n), x, y, z, { dir: D, cone: .65, v0: 1.2, v1: 4.2, life: .6, c, s: .045, s1: .03, tile: 7, g: -9, add: 0, lit: .8, floor: 1 }); fx.burst(2, x, y, z, { v0: .2, v1: .6, life: .35, c, tile: 1, s: .16, s1: .4, add: 0, lit: .8, a: .45 }); }
    else fx.burst(Math.round(7 * n), x, y, z, { dir: D, cone: .9, v0: .6, v1: 2.4, life: .7, c: [.35, 1.05, 1.3], s: .07, s1: .22, tile: [0, 1], a: .5, drag: 2.5 });
    if (type !== 'phys' && !sc) fx.burst(Math.round(5 * n), x, y, z, { v0: .6, v1: 2.6, up: .4, life: .5, c: T, s: .05, s1: .01, tile: 0, g: type === 'fire' ? 1.5 : -2 });
  },

  /** Шипастый вожак: иглы бьют в того, кто его ранил. */
  prick(f) {
    if (!f.body || this.t - (f.prT ?? -9) < .10) return; f.prT = this.t; const H = this.hero, fx = this.fx, dx = H.x - f.x, dz = H.z - f.z, l = hyp(dx, dz) || 1, nx = dx / l, nz = dz / l, q = f.r * .5;
    for (let i = 0; i < 5; i++) { const s = (i - 2) * .15, y = .70 + (i % 2) * .40 + rnd.range(-.08, .08); fx.cut(f.x + nx * q - nz * s, y * f.scale, f.z + nz * q + nx * s, H.x - nz * s * 1.2, H.y + y + .12, H.z + nx * s * 1.2, { w: .075, c: [1.6, 1.75, .85], a: 1, dur: .30, go: .8, delay: i * .012 }); }
    fx.burst(6, H.x - nx * .2, H.y + 1.05, H.z - nz * .2, { r: .14, v0: .6, v1: 2.2, life: .45, c: [1.5, .18, .12], s: .055, s1: .01, tile: 0 });
  },

  // ---------- смерть врага ----------
  kill(f, o = {}) {
    if (f.dead) return; const H = this.hero, fx = this.fx, dir = o.dir || [rnd.range(-1, 1), rnd.range(-1, 1)], p = { x: f.x, z: f.z }; f.hp = 0; f.die(dir, clamp(o.power ?? 3.5, 2, 10)); this.dir.release(f);
    if (f.copy) { fx.burst(24, f.x, 1.4, f.z, { r: .5, v0: .4, v1: 1.8, life: .9, c: [.4, 1.1, 1.4], tile: [0, 1], s: .12, s1: .5, a: .5, drag: 2 }); this.audio.play('hitGhost', p); if (!o.silent && o.src !== 'foe') H.onKill(f, o); return; }
    this.corpses.push({ x: f.x, z: f.z, bone: f.mat === 'bone' && !f.boss, used: false, age: 0, f, L: f.L, type: f.type, v: f.variant, pack: f.pack });
    this.audio.play({ bone: 'bones', flesh: 'die', ghost: 'moan', veil: 'moan' }[f.mat], { ...p, v: .8 });
    if (f.mat === 'flesh') { fx.decal({ x: f.x, z: f.z, s: rnd.range(.55, .95) * f.scale, tile: 11, c: (this.look.blood || [.34, .015, .03]).map(v => v * .55), a: .75, life: 26, grow: .4, gt: .5 }); fx.burst(10, f.x, 1, f.z, { dir: [dir[0], .8, dir[1]], cone: .8, v0: 1.5, v1: 5, life: .8, c: this.look.blood || [.34, .015, .03], s: .06, s1: .04, tile: 7, g: -9, add: 0, lit: .8, floor: 1 }); }
    if (f.mat === 'ghost' || f.mat === 'veil') { fx.burst(20, f.x, 1.1, f.z, { r: .3, v0: .3, v1: 1.6, up: .6, life: 1.1, c: [.4, 1.2, 1.5], s: .08, s1: .02, tile: 0, drag: 1.5 }); this.flash(f.x, f.z, [.4, 1.1, 1.4], 4, 1, .4); }
    if (o.src === 'foe' && o.silent === undefined && !f.boss) { /* убит своими: опыт всё равно герою */ }
    // стая без вожака теряет строй
    if (f.elite && f.pack) { for (const m of f.pack.list) if (m !== f && !m.dead && !m.elite && m.role !== 'brute' && !m.boss && rnd.chance(.55) && m.dist < 14) m.st.fear = rnd.range(1.6, 2.8); this.hitStop(.06); this.shake(.22); this.audio.play('gate', { ...p, v: .25 }); }
    if (o.eaten) return; /* съеден хозяином, а не убит героем */ this.stat('kills', 1); if (f.elite) this.stat('elites', 1); H.onKill(f, o); this.dropLoot?.(f); this.onKill?.(f);
  },
  /** Кого поднял ночной гость, тот и сам гость: при нём игра так же замирает под открытой сумкой. */
  asGuest(f, by) { if (!by?.stray) return; f.stray = true; f.lk = by.lk; f.seen = this.t; this.strayN++; },
  /** Чародей поднимает кости: убитый встаёт снова, слабее прежнего. */
  raise(c, by) {
    if (c.f && !c.f.gone) { c.f.hide(); c.f.gone = true; } const i = this.corpses.indexOf(c); if (i >= 0) this.corpses.splice(i, 1); const f = new Foe(this, FOES[c.type] ? c.type : 'skel', { x: c.x, z: c.z, L: c.L, v: c.v, pack: by.pack, hpK: .55, state: 'tomb' }); f.xp *= .25; f.raised = true; this.asGuest(f, by); by.pack?.list.push(f); this.foes.push(f); this.live.push(f); f.alarm('pack'); this.flash(c.x, c.z, this.look.tone.eye, 4, 1.2, .5); return f;
  },
  summon(type, x, z, pack, hpK = .6) { const by = pack?.list.find(q => q.stray), f = new Foe(this, type, { x, z, L: by ? by.L : this.L, pack, hpK, state: 'tomb' }); f.xp *= .35; f.raised = true; if (by) this.asGuest(f, by); pack?.list.push(f); this.foes.push(f); this.live.push(f); f.alarm('pack'); return f; },

  // ---------- удар по герою ----------
  hitHero(dmg, o = {}) {
    const H = this.hero; if (H.dead || this.busy) return 'miss'; if (o.src?.boss && (o.src.dead || o.src.gone)) return 'miss'; /* хозяин пал: его последние удары уже не ранят */ if (H.soul) { if (o.dot || H.ghost > 0) return 'miss'; this.soulTouch(o.src?.x !== undefined ? o.src : null); return 'hit'; } if (o.src || !o.dot) this.foughtT = this.t; /* и мимо, и в щит — всё равно бой */ if (!o.dot && H.ghost > 0) { if (!H.dodged || this.t - H.dodged > .6) { H.dodged = this.t; this.text(H.x, 2.1, H.z, _t('мимо'), { c: '#b9d8ff', s: 14 }); } return 'miss'; }
    if (!o.dot && o.parry !== false && H.parryT > 0) return H.parried(o, dmg); if (!o.dot && rnd.chance(H.s.dodge)) { this.text(H.x, 2.1, H.z, _t('увернулся'), { c: '#b9d8ff', s: 14 }); return 'dodge'; }
    const phys = !o.type || o.type === 'phys'; let d = dmg * (o.dot ? 1 : rnd.range(.92, 1.08)) * (phys ? 1 - H.s.red : (1 - H.s.res) * (1 - H.s.red * .5)) * H.guardK(o) * (o.src?.st?.blind > 0 ? .75 : 1);
    let a = 0; if (H.shield > 0) { a = Math.min(H.shield, d); H.shield -= a; d -= a; H.shHit = 1; if (H.shield <= 0 && H.b.idol > 0) H.unshelter(); if (!o.dot) this.fx.burst(6, H.x, 1.1, H.z, { r: .5, v0: .5, v1: 1.8, life: .4, c: TINT.holy, s: .05, s1: .01, tile: 6 }); }
    H.hp -= d; this.stat('taken', d); H.hurtT = this.t; if (!o.dot) a && d <= .01 ? H.onWard(a) : H.onHurt(d, o);
    if (o.src && !o.src.dead && !o.src.gone && !o.dot && o.src.st) { let t = H.s.thorn; if (H.s.P.thornmail) t += dmg * 2.5; if (t > 0) this.hitFoe(o.src, { dmg: t, src: 'thorn', type: 'phys', quiet: true }); }
    if (!o.dot && o.src?.has?.('vamp')) o.src.drink(o.src.max * .06); if (H.hp <= 0) H.fall(o); return 'hit';
  },

  // ---------- снаряды ----------
  shoot(o) {
    const s = { t: 0, hits: new Set(), mine: false, y: 1.1, r: .2, life: 2, c: [1, 1, 1], ...o }; s.vx = Math.sin(s.ang) * s.spd; s.vz = Math.cos(s.ang) * s.spd; s.dir = [Math.sin(s.ang), Math.cos(s.ang)];
    if (s.kind === 'arrow') { s.mesh = new THREE.Mesh(arrowGeo(), propMaterial()); s.mesh.castShadow = true; } else if (s.kind === 'wave') s.mesh = waveMesh(s.c, s.size || 1); else if (s.kind === 'sword') { s.mesh = bladeMesh(s.c); s.px = s.x; s.pz = s.z; } else if (s.geo) s.mesh = new THREE.Mesh(s.geo, propMaterial()); if (s.mesh) { this.gfx.scene.add(s.mesh); this._poseShot(s); } this.shots.push(s); return s;
  },
  _poseShot(s) { const m = s.mesh; m.position.set(s.x, s.y, s.z); if (s.kind === 'arrow') { V.set(s.vx, -.6, s.vz).normalize(); m.quaternion.setFromUnitVectors(Y, V); } else if (s.geo) { V.set(-s.vx, .01, -s.vz).normalize(); m.quaternion.setFromUnitVectors(Y, V); m.scale.setScalar(2.4 * Math.min(1, .3 + s.t * 4)); } else m.rotation.set(0, Math.atan2(s.vx, s.vz), 0); if (s.kind === 'sword') { const u = Math.min(1, s.t / .13); m.scale.setScalar((s.size || 1) * (.55 + .45 * u * (2 - u))); } },
  _endShot(s, hit) {
    s.dead = true; if (s.mesh) { this.gfx.scene.remove(s.mesh); if (s.kind === 'wave') wavePool.push(s.mesh); else if (s.kind === 'sword') bladePool.push(s.mesh); } const fx = this.fx, p = { x: s.x, z: s.z };
    if (s.kind === 'arrow') { if (hit !== 'end') { fx.burst(5, s.x, s.y, s.z, { dir: [-s.dir[0], .5, -s.dir[1]], cone: .8, v0: .8, v1: 2.6, life: .4, c: [.5, .4, .28], s: .03, tile: 8, g: -9, add: 0, lit: 1, spin: 10 }); if (hit === 'wall') this.audio.play('hitBone', { ...p, v: .3 }); } }
    else if (s.kind === 'sword') { const k = s.size || 1; for (let i = 0; i < 16; i++) { const u = rnd.range(-.9, 1.05) * k, o = rnd.range(-.10, .10) * k; fx.p({ x: s.x + s.dir[0] * u + s.dir[1] * o, y: s.y, z: s.z + s.dir[1] * u - s.dir[0] * o, vx: s.vx * rnd.range(.04, .22), vy: rnd.range(.1, .9), vz: s.vz * rnd.range(.04, .22), life: rnd.range(.35, .75), c: s.c, s: rnd.range(.06, .13), s1: .01, tile: i % 4 ? 0 : 6, drag: 2 }); } this.flash(s.x, s.z, s.c, 4, .9, .24); if (hit === 'wall') { fx.p({ x: s.x, y: s.y, z: s.z, life: .22, c: s.c, a: .8, s: .3, s1: 1.1, tile: 6 }); this.audio.play('holy', { ...p, v: .3 }); } }
    else if (s.kind === 'bone') { fx.burst(8, s.x, s.y, s.z, { v0: .5, v1: 2.4, life: .5, c: s.c, s: .06, s1: .01, tile: 0 }); this.flash(s.x, s.z, s.c, 3, .8, .18); }
    else if (s.kind === 'water') { fx.burst(16, s.x, s.y, s.z, { v0: .6, v1: 2.8, up: .5, life: .5, c: [.62, .82, .95], s: .045, s1: .02, g: -9, tile: 9, add: .4, lit: 1 }); fx.burst(4, s.x, s.y, s.z, { v0: .2, v1: .8, life: .6, c: [.55, .70, .80], tile: 1, s: .14, s1: .42, add: 0, lit: 1, a: .35 }); this.audio.play('splash', { ...p, v: .35 }); if (hit === 'hero') { this.hero.buff('soak', 2.2); if (!this.hero.soaked) { this.hero.soaked = 1; this.text(this.hero.x, 2.2, this.hero.z, _t('промок: ноги тяжелеют'), { c: '#a8dcf4', s: 15 }); } } }
    else if (s.kind === 'fire') { fx.burst(14, s.x, s.y, s.z, { v0: .6, v1: 3, life: .5, c: [1.7, .6, .12], c1: [.8, .1, .02], s: .14, s1: .04, tile: 0 }); fx.burst(5, s.x, s.y, s.z, { v0: .3, v1: 1, up: .6, life: .9, c: [.12, .1, .1], tile: 1, s: .2, s1: .6, add: 0, a: .5 }); this.flash(s.x, s.z, TINT.fire, 5, 1.6, .26); this.audio.play('boom', { ...p, v: .4 }); }
  },
  updShots(dt) {
    const H = this.hero, g = this.grid, fx = this.fx; for (const s of [...this.shots]) {
      if (s.dead) continue; s.t += dt; if (s.t > s.life) { this._endShot(s, 'end'); continue; }
      if (s.home && !s.mine && s.t < s.life * .7) { const a = Math.atan2(s.vx, s.vz), w = Math.atan2(H.x - s.x, H.z - s.z), n = a + clamp(angDiff(a, w), -s.home * dt, s.home * dt); s.vx = Math.sin(n) * s.spd; s.vz = Math.cos(n) * s.spd; s.dir = [Math.sin(n), Math.cos(n)]; }
      if (s.back && s.t > s.back && !s.ret) { s.ret = true; s.hits.clear(); } if (s.ret) { const dx = H.x - s.x, dz = H.z - s.z, l = hyp(dx, dz) || 1; if (l < .7) { this._endShot(s, 'end'); continue; } s.vx = dx / l * s.spd; s.vz = dz / l * s.spd; s.dir = [dx / l, dz / l]; }
      const n = Math.max(1, Math.ceil(s.spd * dt / .22)), h = dt / n; for (let i = 0; i < n && !s.dead; i++) {
        s.x += s.vx * h; s.z += s.vz * h; if (g.opaque(Math.floor(s.x), Math.floor(s.z)) && !s.ret) { if (s.back) { s.back = s.t; break; } this._endShot(s, 'wall'); break; }
        if (!s.mine) { if (!H.dead && !s.passed && H.y < 1 && hyp(s.x - H.x, s.z - H.z) < s.r + H.r) { const r = this.hitHero(s.dmg, { src: s.src, type: s.type, dir: s.dir, kb: 1.2, shot: s }); if (r === 'parry') { if (H.reflects()) { s.mine = true; s.home = 0; s.dmg = H.roll(1.2); s.hits.clear(); const t = s.src && !s.src.dead ? Math.atan2(s.src.x - s.x, s.src.z - s.z) : Math.atan2(-s.vx, -s.vz); s.spd *= 1.25; s.vx = Math.sin(t) * s.spd; s.vz = Math.cos(t) * s.spd; s.dir = [Math.sin(t), Math.cos(t)]; s.t = 0; } else this._endShot(s, 'parry'); break; } if (r === 'dodge') s.passed = true; /* увернулся: этот снаряд уже мимо */ if (r === 'hit') { this._endShot(s, 'hero'); break; } } if (!s.dead && this.ottoHurt(s.x, s.z, s.r)) { this._endShot(s, 'foe'); break; } }
        else for (const f of this.near(s.x, s.z, s.r)) if (!s.hits.has(f)) { s.hits.add(f); s.onHit ? s.onHit(f, s) : this.hitFoe(f, { dmg: s.dmg, src: 'skill', skill: s.skill, type: s.type || 'phys', dir: s.dir, kb: s.kb ?? 2 }); if (!s.pierce) { this._endShot(s, 'foe'); break; } }
        if (s.smash) this.smashNear(s.x, s.z, s.r * .7);
      } if (s.dead) continue; if (s.mesh) this._poseShot(s);
      const L = this.gfx.lf; if (s.kind === 'arrow') { if (rnd.chance(dt * 40)) fx.p({ x: s.x, y: s.y, z: s.z, vx: s.vx * .1, vz: s.vz * .1, life: .22, c: [.55, .5, .42], a: .4, s: .10, tile: 3, mode: 1 }); }
      else if (s.kind === 'bone' && s.geo) { fx.p({ x: s.x, y: s.y, z: s.z, vx: rnd.range(-.2, .2), vy: rnd.range(-.1, .4), vz: rnd.range(-.2, .2), life: .5, c: s.c, s: .15, s1: .02, tile: 0, a: .7 }); L.add(s.x, s.y, s.z, 3, s.c, .55); }
      else if (s.kind === 'bone') { fx.p({ x: s.x, y: s.y, z: s.z, life: .16, c: s.c, s: .17, s1: .08, tile: 0 }); fx.p({ x: s.x, y: s.y, z: s.z, vx: -s.vx * .06, vz: -s.vz * .06, life: .3, c: [.75, .68, .52], s: .07, s1: .03, tile: 8, spin: 12, add: .1, lit: .6 }); L.add(s.x, s.y, s.z, 3, s.c, .55); }
      else if (s.kind === 'water') { for (let i = 0; i < 2; i++) fx.p({ x: s.x + rnd.range(-.08, .08), y: s.y + rnd.range(-.08, .08), z: s.z + rnd.range(-.08, .08), vx: s.vx * .25, vy: rnd.range(-.2, .5), vz: s.vz * .25, g: -5, life: .34, c: [.55, .80, .95], s: .085, s1: .03, tile: i ? 9 : 0, a: i ? .9 : .35, add: .55, lit: .7 }); }
      else if (s.kind === 'fire') { for (let i = 0; i < 2; i++) fx.p({ x: s.x + rnd.range(-.07, .07), y: s.y + rnd.range(-.07, .07), z: s.z + rnd.range(-.07, .07), vx: -s.vx * .05, vy: .5, vz: -s.vz * .05, life: .32, c: [1.8, .75, .16], c1: [.9, .12, .02], s: .20, s1: .05, tile: 0 }); L.add(s.x, s.y, s.z, 5, TINT.fire, 1.1); }
      else if (s.kind === 'wave') { const k = Math.min(1, (s.life - s.t) * 5, s.t * 14 + .3); s.mesh.material.uniforms.uK.value = k; L.add(s.x, s.y, s.z, 5, s.c, .95 * k); if ((s.dT = (s.dT || 0) - dt) < 0) { s.dT = .035; fx.decal({ x: s.x, z: s.z, s: .62 * (s.size || 1), tile: 20, rot: -Math.atan2(s.dir[0], s.dir[1]), c: s.c, a: .30 * k, life: .7, add: 1, self: 2 }); } if (rnd.chance(dt * 45)) fx.p({ x: s.x + rnd.range(-.7, .7) * s.dir[1], y: s.y + rnd.range(-.1, .2), z: s.z - rnd.range(-.7, .7) * s.dir[0], vx: s.vx * .12, vy: .4, vz: s.vz * .12, life: .55, c: s.c, s: .05, s1: .01, tile: 0 }); }
      else if (s.kind === 'sword') {
        const k = Math.min(1, (s.life - s.t) * 6, s.t * 12 + .25); s.mesh.material.uniforms.uK.value = k; L.add(s.x, s.y, s.z, 5.5, s.c, 1.05 * k); if ((s.dT = (s.dT || 0) - dt) < 0) { s.dT = .045; for (const o of [0, -.5, .5]) fx.cut(s.px + s.dir[1] * o, .06, s.pz - s.dir[0] * o, s.x + s.dir[1] * o, .06, s.z - s.dir[0] * o, { w: o ? .07 : .30, c: s.c, a: (o ? .55 : .42) * k, dur: o ? .34 : .55, go: 0 }); s.px = s.x; s.pz = s.z; }
        for (let n = dt * 60 + rnd.next(); n > 1; n--) { const e = rnd.chance(.5) ? 1 : -1, o = e * rnd.range(.1, .55), u = rnd.range(-.7, .5); fx.p({ x: s.x + s.dir[0] * u + s.dir[1] * o, y: s.y, z: s.z + s.dir[1] * u - s.dir[0] * o, vx: s.vx * .10 + s.dir[1] * e * .8, vy: rnd.range(.1, .7), vz: s.vz * .10 - s.dir[0] * e * .8, life: rnd.range(.35, .65), c: s.c, s: .055, s1: .01, tile: rnd.chance(.2) ? 6 : 0 }); }
      }
      else if (s.kind === 'blade') { fx.p({ x: s.x, y: s.y, z: s.z, life: .13, c: s.c, s: .46, s1: .34, tile: 15, mode: 2, rot: -s.t * 20, a: .8 }); L.add(s.x, s.y, s.z, 2.4, s.c, .4 * Math.min(1, (s.life - s.t) * 5)); }
    } this.shots = this.shots.filter(s => !s.dead);
  },

  // ---------- взрывы ----------
  blast({ x, z, r, dmg = 0, type = 'phys', src, foes = 0, kb = 0, heavy, quake, c, on, soft, stun, clear }) {
    const H = this.hero, d = hyp(H.x - x, H.z - z), T = c || TINT[type]; this.fxBlast(type, x, z, r, T); if (!soft) this.smashNear(x, z, r, undefined, 3.2, true); if (dmg) this.ottoHurt(x, z, r);
    if (quake) this.shake(clamp(.75 - d * .05, .1, .7)); else this.shake(clamp(.25 - d * .025, 0, .25));
    if (dmg && !H.dead && H.y < .8 && d < r + H.r * .6 && (!clear || clear(H))) { const l = d || 1; if (this.hitHero(dmg, { src, type, dir: [(H.x - x) / l, (H.z - z) / l], kb, heavy, stun, parry: type === 'phys' }) === 'hit') on?.(H); }
    if (foes) for (const f of this.near(x, z, r)) if (f !== src) this.hitFoe(f, { dmg: foes, src: 'foe', type, x, z });
  },
  fxBlast(type, x, z, r, T = TINT[type]) {
    const fx = this.fx, p = { x, z }, n = r * r; if (type === 'phys') {
      fx.decal({ x, z, s: r * .95, tile: 12, c: [.02, .018, .015], a: .85, life: 14, grow: .5, gt: .12 }); fx.burst(Math.round(8 + n * 2), x, .08, z, { r: r * .4, v0: 1.2, v1: 4.2, flat: .5, up: .5, life: .9, c: [.44, .40, .35], tile: 1, s: .28, s1: .85, add: 0, lit: 1, a: .42, drag: 2.6 }); fx.burst(Math.round(8 + n * 2), x, .1, z, { r: r * .3, v0: 2, v1: 5.2, up: 1.3, life: .9, c: [.42, .39, .35], tile: 8, s: .07, g: -11, add: 0, lit: 1, spin: 12, floor: 1 }); fx.wave({ x, y: .1, z, r: r * 1.5, dur: .4, k: .7 }); this.audio.play('slam', p);
    } else if (type === 'fire') {
      fx.decal({ x, z, s: r * 1.0, tile: 13, c: [.02, .014, .012], a: .8, life: 14 }); fx.burst(Math.round(14 + n * 4), x, .3, z, { r: r * .35, v0: .8, v1: 3.6, up: .9, life: .65, c: [1.8, .75, .18], c1: [.8, .10, .02], s: .26, s1: .06, tile: [0, 4], drag: 2.2 }); fx.burst(Math.round(5 + n), x, .5, z, { r: r * .4, v0: .4, v1: 1.4, up: 1, life: 1.3, c: [.10, .085, .08], tile: 1, s: .35, s1: 1, add: 0, a: .45, drag: 1.5 }); this.flash(x, z, T, r * 3 + 2, 2.2, .34); this.audio.play('boom', { ...p, v: .8 });
    } else if (type === 'ice') { fx.burst(Math.round(14 + n * 2), x, .15, z, { r: r * .3, v0: 2, v1: 5, flat: .25, up: .2, life: .5, c: T, s: .09, s1: .02, tile: [0, 6], drag: 2 }); fx.p({ x, y: .06, z, life: .45, c: T, a: .7, s: r * .3, s1: r * 1.12, tile: 5, mode: 2 }); this.flash(x, z, T, r * 2.4, 1.5, .3); this.audio.play('ice', p); }
    else if (type === 'storm') { fx.decal({ x, z, s: r * .7, tile: 13, c: [.02, .02, .03], a: .6, life: 9 }); fx.burst(16, x, .3, z, { v0: 1.5, v1: 5, life: .35, c: T, s: .08, s1: .01, tile: 3, mode: 1 }); this.flash(x, z, T, r * 3 + 1, 2, .2); this.audio.play('zap', p); }
    else if (type === 'poison') { fx.decal({ x, z, s: r * .95, tile: 11, c: [.09, .20, .02], a: .8, life: 9, grow: .4, gt: .2 }); fx.burst(Math.round(16 + n * 3), x, .6, z, { r: .3, v0: 1.2, v1: 4.4, up: .5, life: .7, c: [.30, .62, .08], s: .10, s1: .06, tile: 7, g: -8, add: .15, lit: .5, floor: 1 }); fx.burst(8, x, .5, z, { r: r * .3, v0: .4, v1: 1.4, life: 1.2, c: [.24, .5, .08], tile: [1, 2], s: .4, s1: 1.1, add: .1, a: .35, lit: .6, drag: 1.8 }); this.flash(x, z, T, r * 2.4, 1.3, .35); }
    else { fx.burst(Math.round(16 + n * 3), x, .3, z, { r: r * .3, v0: .8, v1: 3.4, up: .8, life: .8, c: T, s: .09, s1: .015, tile: [0, 6], drag: 1.6 }); fx.p({ x, y: .06, z, life: .5, c: T, a: .75, s: r * .3, s1: r * 1.12, tile: 5, mode: 2 }); this.flash(x, z, T, r * 2.6 + 1, 1.8, .34); this.audio.play('holy', { ...p, v: .7 }); }
  },
  /** Кольцо ударной волны: расходится по полу, перепрыгнуть можно рывком или прыжком. */
  ring(o) { const w = this.fx.warn({ kind: 3, r: .5, w: .42, dur: o.r / o.spd, ...o, c: o.c || TINT.phys }); this.rings.push({ hit: false, ...o, w, t: 0 }); },
  updRings(dt) { const H = this.hero; for (const q of this.rings) { q.t += dt; const R = .6 + q.t * q.spd; q.w.r = R; q.w.k = 1; if (!q.hit && !H.dead && H.y < .4 && Math.abs(hyp(H.x - q.x, H.z - q.z) - R) < .42 + H.r * .5) { const l = hyp(H.x - q.x, H.z - q.z) || 1, r = this.hitHero(q.dmg, { src: q.src, type: q.type, dir: [(H.x - q.x) / l, (H.z - q.z) / l], kb: 5, heavy: true }); q.hit = r !== 'miss' || q.hit; } if (R > q.r) { q.done = true; q.w.dead = true; } if (rnd.chance(dt * 60)) { const a = rnd.range(0, TAU); this.fx.p({ x: q.x + Math.cos(a) * R, y: .1, z: q.z + Math.sin(a) * R, vy: 1.2, life: .5, c: [.44, .40, .35], tile: 1, s: .12, s1: .35, add: 0, lit: 1, a: .4 }); } } this.rings = this.rings.filter(q => !q.done); },

  // ---------- лужи, пламя, печати ----------
  zone(o) {
    if (o.type === 'fire' && this.grid.wet(o.x, o.z)) { this.steam(o.x, o.z); return null; } if (!o.fromHero && this.zones.length > 46) { const i = this.zones.findIndex(z => !z.fromHero); if (i >= 0) this.zones.splice(i, 1); } const z = { t: 0, tick: 0, p: 0, hurtsFoes: false, ...o }; this.zones.push(z);
    if (z.type === 'fire') this.fx.decal({ x: z.x, z: z.z, s: z.r * 1.05, tile: 13, c: [.02, .014, .012], a: .6, life: z.life + 3 }); else if (z.type === 'poison') this.fx.decal({ x: z.x, z: z.z, s: z.r * 1.1, tile: 11, c: [.10, .24, .03], a: .7, life: z.life, add: .25 }); return z;
  },
  updZones(dt) {
    const H = this.hero, fx = this.fx, L = this.gfx.lf; for (const z of this.zones) {
      z.t += dt; if (z.t > z.life) { z.dead = true; z.end?.(z); continue; } if (z.up) z.up(z, dt); const k = Math.min(1, (z.life - z.t) * 1.5, z.t * 5), near = Math.abs(z.x - H.x) < 17 && Math.abs(z.z - H.z) < 17; z.tick += dt; z.p += dt * z.r * z.r * (z.type === 'fire' ? 17 : 7) * k * (z.r < 1 && z.type === 'fire' ? 1.7 : 1);
      if (near && z.type === 'fire') { while (z.p > 1) { z.p--; const a = rnd.range(0, TAU), q = Math.sqrt(rnd.next()) * z.r * .9; fx.p({ x: z.x + Math.cos(a) * q, y: .08, z: z.z + Math.sin(a) * q, vy: rnd.range(.6, 1.7), life: rnd.range(.35, .75), c: z.c || [1.7, .7, .16], c1: z.c1 || [.7, .08, .02], s: rnd.range(.12, .26), s1: .03, rot: 0, tile: rnd.chance(.5) ? 4 : 0, a: .85 }); } if (z.r > .7) L.add(z.x, .5, z.z, z.r * 2.6 + 1.2, z.lc || TINT.fire, .75 * k); }
      else if (near && z.type === 'poison') { while (z.p > 1) { z.p--; const a = rnd.range(0, TAU), q = Math.sqrt(rnd.next()) * z.r * .95; fx.p({ x: z.x + Math.cos(a) * q, y: .04, z: z.z + Math.sin(a) * q, vy: rnd.range(.1, .5), life: rnd.range(.6, 1.2), c: [.42, .95, .16], s: .035, s1: .075, tile: rnd.chance(.6) ? 5 : 1, a: .6, add: .5 }); } L.add(z.x, .5, z.z, z.r * 2 + 1, TINT.poison, .38 * k); } else z.p = Math.min(z.p, 2);
      if (z.tick >= .25) { z.tick -= .25; if (z.fromHero) { if (z.dps) for (const f of this.near(z.x, z.z, z.r * .85)) { let q = .25; if (z.trail) { q = Math.min(.25, this.t - (f.trailT ?? -1)); if (q < .1) continue; f.trailT = this.t; } this.hitFoe(f, { dmg: z.dps * q, src: 'zone', type: z.type, quiet: true, skill: z.skill }); } } else if (!H.dead && H.y < .5 && hyp(H.x - z.x, H.z - z.z) < z.r + .1) this.hitHero(z.dps * .25, { type: z.type, dot: true }); }
    } this.zones = this.zones.filter(z => !z.dead);
  },

  // ---------- обломки: выпавшее оружие ----------
  /** at — откуда вещь выпала (матрица в мире); flat — плоская вещь: щит ложится плашмя, а не вдоль рукояти. */
  debris(geo, f, dir, power, { at = null, flat = false } = {}) {
    if (this.junk.length > 16) clearOut(this, this.junk.shift()); const m = new THREE.Mesh(geo, propMaterial()); m.castShadow = true; if (at) at.decompose(m.position, m.quaternion, m.scale); else { m.scale.setScalar(f.scale); m.position.set(f.x + dir[0] * .3, 1.1 * f.scale, f.z + dir[1] * .3); m.quaternion.setFromEuler(new THREE.Euler(rnd.range(-1, 1), rnd.range(0, 6), rnd.range(-1.6, 1.6))); } this.gfx.scene.add(m);
    const j = { m, t: 0, vx: dir[0] * power * .55 + rnd.range(-1, 1), vy: flat ? rnd.range(1.2, 2.2) : rnd.range(2, 3.6), vz: dir[1] * power * .55 + rnd.range(-1, 1), ax: new THREE.Vector3(rnd.range(-1, 1), rnd.range(-.4, .4), rnd.range(-1, 1)).normalize(), w: flat ? 0 : rnd.range(5, 12), rest: false, h: flat ? .02 : .05, k: 5 }; if (flat) { V.set(0, 0, 1).applyQuaternion(m.quaternion); j.q = new THREE.Quaternion().setFromAxisAngle(Y, rnd.range(-.9, .9)).multiply(Q.setFromUnitVectors(V, Y)).multiply(m.quaternion); } this.junk.push(j);
  },
  updJunk(dt) {
    for (const j of this.junk) { j.t += dt; const m = j.m, p = m.position; if (!j.rest) { j.vy -= 13 * dt; const e = { x: p.x, z: p.z }; if (this.grid.move(e, j.vx * dt, j.vz * dt, .1, true)) { j.vx *= .4; j.vz *= .4; } p.x = e.x; p.z = e.z; p.y += j.vy * dt; if (!j.q) m.quaternion.premultiply(Q.setFromAxisAngle(j.ax, j.w * dt)); const fl = this.grid.floorY(p.x, p.z); if (p.y < fl + j.h && fl > -5) { if (fl < -.1 && !j.wet) { j.wet = true; this.level?.life?.splash(p.x, p.z, .7); } p.y = fl + j.h; if (!j.q) { V.set(0, 1, 0).applyQuaternion(m.quaternion); V.y = 0; if (V.lengthSq() < .01) V.set(1, 0, 0); j.q = new THREE.Quaternion().setFromUnitVectors(Y, V.normalize()).multiply(Q.setFromAxisAngle(Y, Math.PI / 2)); } j.k = 16; if (Math.abs(j.vy) < 1.3) j.rest = true; else { this.audio.play('hitBone', { x: p.x, z: p.z, v: .25 }); j.vy *= -.34; j.vx *= .5; j.vz *= .5; } } else if (p.y < -6) j.t = 99; }
      if (j.q && j.t < 6) m.quaternion.slerp(j.q, 1 - Math.exp(-dt * j.k)); if (j.t > 9) m.position.y -= dt * .06; if (j.t > 12) { clearOut(this, j); j.dead = true; } } this.junk = this.junk.filter(j => !j.dead);
  },


  // ---------- утварь ----------
  /** Упёрся в бочку и толкает: hold секунд — и она разбита. */
  shove(e, dt, hold) { const b = e.bumped; e.bumped = null; if (!b || (b.snare && e === this.hero)) { e.bumpT = 0; return; } /* ограду плечом не проломить */ const dx = b.x - e.x, dz = b.z - e.z, d = hyp(dx, dz) || 1, v = hyp(e.vx, e.vz); if (v < .4 || (e.vx * dx + e.vz * dz) / (d * v) < .45) return; if ((e.bumpT = (e.bumpT || 0) + dt) >= hold) { e.bumpT = 0; this.smash(b, [dx / d, dz / d], 1, e !== this.hero); } },
  /** Бочка, которая загораживает дорогу к цели. */
  barrier(e, x, z, r = 1.9) { let b = null, bs = hyp(x - e.x, z - e.z) + 2.5; for (const q of this.level?.breakables || []) { if (q.secret || (q.snare && q.kind !== 'fence')) continue; const d = hyp(q.x - e.x, q.z - e.z); if (d > r) continue; const s = d + hyp(q.x - x, q.z - z); if (s < bs) { bs = s; b = q; } } return b; },
  smashNear(x, z, r, yaw, arc = 3.2, foe = false) {
    if (!foe) for (const s of this.shots) if (s.cut && !s.mine && !s.dead) { const dx = s.x - x, dz = s.z - z, d = hyp(dx, dz); if (d < r + .35 && (yaw === undefined || d < .6 || Math.abs(angDiff(yaw, Math.atan2(dx, dz))) < arc)) { this._endShot(s, 'cut'); this.audio.play('hitGhost', { x: s.x, z: s.z, v: .5 }); this.hero.gainRage(2); } } /* огоньки можно разрубить */
    const B = this.level?.breakables; if (!B) return 0; let n = 0; for (const b of [...B]) { const dx = b.x - x, dz = b.z - z, d = hyp(dx, dz); if (d < r + b.r && (yaw === undefined || d < .5 || Math.abs(angDiff(yaw, Math.atan2(dx, dz))) < arc)) { this.smash(b, d > .01 ? [dx / d, dz / d] : [0, 1], 1, foe); n++; } } return n; },
  smash(b, dir, power = 1, foe = false) {
    if (b.snare) return this.hitSnare(b, dir, foe); const B = this.level.breakables, i = B.indexOf(b), fx = this.fx; if (i < 0) return; B.splice(i, 1); b.mesh.removeFromParent(); this.grid.removeBlocker(b.block); const clay = b.kind === 'urn', c = clay ? [.62, .42, .28] : [.50, .33, .18], d = hyp(b.x - this.hero.x, b.z - this.hero.z); this.audio.play(clay ? 'smash' : 'crash', { x: b.x, z: b.z, v: .95 });
    this.wreck.burst(b, dir, power); fx.burst(clay ? 12 : 16, b.x, .4, b.z, { r: .2, dir: [dir[0], .8, dir[1]], cone: .9, v0: 1.6, v1: 5.2, life: .8, c, s: .034, tile: 8, g: -11, add: 0, lit: 1, spin: 15, floor: 1 }); // щепа
    fx.burst(9, b.x, .28, b.z, { r: .2, v0: .5, v1: 1.7, flat: .5, up: .25, life: 1.3, c: clay ? [.34, .29, .26] : [.30, .26, .21], tile: [1, 2], s: .20, s1: .66, add: 0, lit: 1, a: .46, drag: 2.6 }); fx.decal({ x: b.x, z: b.z, s: .78, tile: 13, c: clay ? [.10, .075, .055] : [.055, .040, .026], a: .62, life: 90, grow: .5, gt: .12 }); // пыль и след
    if (d < 9) { this.shake(.13); if (this.t - (this.smT || 0) > .15) { this.smT = this.t; this.hitStop(.035); } } this.stat('smashed', 1); this.dropSmash?.(b);
  },

  /** Общий шаг всего, что летает, горит и отсчитывает время. */
  updCombat(dt) {
    if (this.timers.length) { const now = this.timers.filter(q => q.t <= this.t); if (now.length) { this.timers = this.timers.filter(q => q.t > this.t); for (const q of now) q.fn(); } }
    this.dir.update(); this.updShots(dt); this.updSnares(dt); this.updZones(dt); this.updRings(dt); this.updJunk(dt); this.wreck.update(dt, this.hero); for (const c of this.corpses) c.age += dt; if (this.corpses.length && this.corpses[0].age > 24) this.corpses.shift();
    for (const g of this.glows) { g.t += dt; const k = 1 - g.t / g.dur; if (k > 0) this.gfx.lf.add(g.x, g.y, g.z, g.r, g.c, g.i * k * k, .3); } this.glows = this.glows.filter(g => g.t < g.dur);
  },
  resetCombat() { this.clearSnares?.(true); for (const s of this.shots || []) if (s.mesh) this.gfx.scene.remove(s.mesh); for (const j of this.junk || []) clearOut(this, j); this.timers = []; this.shots = []; this.zones = []; this.rings = []; this.junk = []; this.glows = []; this.corpses = []; this.shk = 0; this.rite = null; this.stopT = 0; this.slowT = 0; this.slowK = 1; this.dir?.reset(); },
};
