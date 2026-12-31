// Звук синтезируется: удары, шаги, магия, огонь, ветер и негромкая музыка. Записаны только голоса мёртвых в натиск, они лежат в horde.js.
// Частые звуки заранее записываются в память по тем же рецептам: в бою остаётся запустить запись, поэтому толпа не тормозит ни звук, ни кадр.
import { TAU, clamp, rnd } from '../core/util.js';
import { RATE, VOICE, unpack } from './horde.js';

export class Audio {
  constructor() { this.ctx = null; this.vol = { all: .8, fx: .9, mus: .55 }; this.last = {}; this.tape = {}; this.voices = 0; this.mood = 'town'; this.fight = 0; this.ear = { x: 0, z: 0 }; }
  /** Браузер разрешает звук только после первого нажатия. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; } let C; try { C = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: .03 }); } catch { return; }
    const lim = C.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6; lim.connect(C.destination); this.out = C.createGain(); this.out.connect(lim); this.fx = C.createGain(); this.fx.connect(this.out); this.mus = C.createGain(); this.mus.connect(this.out);
    const n = C.sampleRate * 2, b = this.noise = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    /* Отзвук помещения: шум, который гаснет и глохнет. */
    const tail = (T, amp, dim) => { const n = C.sampleRate * T | 0, B = C.createBuffer(2, n, C.sampleRate), k = C.createConvolver(); for (let c = 0; c < 2; c++) { const x = B.getChannelData(c); let lp = 0, g = 0, b = 0; for (let i = 0; i < n; i++) { if (!(i & 31)) { g = amp(i / n); b = dim(i / n); } lp += ((Math.random() * 2 - 1) - lp) * b; x[i] = lp * g; } } k.buffer = B; return k; };
    this.rev = tail(2.6, t => (1 - t) ** 2.6, t => .55 - .45 * t); this.hall = tail(HALL.ring, t => Math.min(1, t * 55) * (1 - t) * Math.exp(-5.4 * t), t => .36 - .28 * t); this.revG = C.createGain(); this.revG.gain.value = .5; this.rev.connect(this.revG); this.hall.connect(this.revG); this.revG.connect(this.out); this.fxR = C.createGain(); this.upR = C.createGain(); this.dnR = C.createGain(); this.dnR.gain.value = 0; const cut = C.createBiquadFilter(); cut.type = 'highpass'; cut.frequency.value = 150; this.fxR.connect(this.upR); this.upR.connect(this.rev); this.fxR.connect(this.dnR); this.dnR.connect(cut); cut.connect(this.hall); /* внизу низы в эхо не идут: они бы гудели */ this.musR = C.createGain(); this.musR.connect(this.rev); // эхо звуков и эхо музыки слушаются своих ползунков
    this.tape.wade = this._wade(); this.setVol(); this._ambient(); this._music(); this._bake();
  }
  /** Вкладку спрятали — звук замирает вместе с игрой, вернулись — идёт дальше. */
  hush(on) { const C = this.ctx; if (C) (on ? C.suspend() : C.resume())?.catch?.(() => {}); }
  setVol(v) { if (v) Object.assign(this.vol, v); if (!this.ctx) return; const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(this.vol.all, t, .05); this.fx.gain.setTargetAtTime(this.vol.fx, t, .05); this.mus.gain.setTargetAtTime(this.vol.mus, t, .1); this.fxR.gain.setTargetAtTime(this.vol.fx / .9 * (this.under ? HALL.all : 1), t, .05); this.upR.gain.setTargetAtTime(this.under ? 0 : 1, t, .05); this.dnR.gain.setTargetAtTime(this.under ? 1 : 0, t, .05); this.musR.gain.setTargetAtTime(this.vol.mus / .55, t, .1); }
  /** Громкость с учётом расстояния, панорама, эхо. */
  _ch(v, pan, rev) { const C = this.ctx, g = C.createGain(); g.gain.value = v; const p = C.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.fx); if (rev) { const r = C.createGain(); r.gain.value = rev; p.connect(r); r.connect(this.fxR); } return g; }
  /** Запись звуков по одному, между делом. Рецепт сначала выписывается на черновик, чтобы узнать длину. */
  _bake() {
    const O = window.OfflineAudioContext || window.webkitOfflineAudioContext, sr = this.ctx.sampleRate, Q = []; if (!O || this.baking) return; this.baking = true; for (let i = 0; i < 3; i++) for (const [k, n, o] of TAPES) if (i < n) Q.push([k, o]);
    const next = () => {
      const j = Q.shift(); if (!j) { this.tape.boil ||= this._boil(); this.tape.horde ||= [this._rec(unpack(), RATE)]; this.tape.snarl ||= VOICE.map(s => this._rec(unpack(s), RATE / 2)); this.baked = true; return; } const [k, o] = j, L = []; let end = 0; const w = m => q => { L.push([m, q]); end = Math.max(end, (q.dl || 0) + q.d + .06); }, dry = { n: w('n'), t: w('t'), voice: w('voice'), m: Audio.prototype.m }; S[k].f(dry, null, 1, o || {});
      try { const C = new O(1, Math.ceil(end * sr), sr), A = Object.create(Audio.prototype); A.ctx = C; A.noise = this.noise; for (const [m, q] of L) { q.to = C.destination; A[m](q); } C.startRendering().then(b => { (this.tape[tapeOf(k, o || {})] ||= []).push(b); setTimeout(next, 12); }, () => setTimeout(next, 12)); } catch { this.baked = true; }
    }; setTimeout(next, 60);
  }
  n(o) { // шумовой удар
    const C = this.ctx, t = C.currentTime + (o.dl || 0), s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(); s.buffer = this.noise; s.playbackRate.value = o.rate || 1; s.loop = true; f.type = o.type || 'bandpass'; f.Q.value = o.q ?? 1; f.frequency.setValueAtTime(o.f0, t); if (o.fm) f.frequency.exponentialRampToValueAtTime(o.fm, t + o.d * (o.tm ?? .45)); f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f1 || o.f0), t + o.d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(o.g ?? .5, t + (o.a ?? .004)); g.gain.exponentialRampToValueAtTime(.0001, t + o.d); s.connect(f); f.connect(g); g.connect(o.to); s.start(t, Math.random()); s.stop(t + o.d + .05);
  }
  t(o) { // тон
    const C = this.ctx, t = C.currentTime + (o.dl || 0), s = C.createOscillator(), g = C.createGain(); s.type = o.w || 'sine'; s.frequency.setValueAtTime(o.f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 || o.f0), t + (o.sw || o.d)); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(o.g ?? .3, t + (o.a ?? .004)); g.gain.exponentialRampToValueAtTime(.0001, t + o.d); s.connect(g); g.connect(o.to); s.start(t); s.stop(t + o.d + .05);
  }
  /** Созвучие металла или дерева: чистые тоны, каждый гаснет в своё время; дребезжать нечему. */
  m(to, f, M) { for (const [k, d, g] of M) this.t({ to, f0: f * k, f1: f * k * .992, d, g, a: .0015 }); }
  /** Голос: дрожащая пила за двойным фильтром, поэтому рык глухой и не жужжит. rough — хрип: громкость часто дрожит, как у зверя. */
  voice(o) {
    const C = this.ctx, t = C.currentTime + (o.dl || 0), f = C.createBiquadFilter(), h = C.createBiquadFilter(), g = C.createGain(); for (const q of [f, h]) { q.type = 'lowpass'; q.Q.value = .6; q.frequency.setValueAtTime(o.lp, t); q.frequency.linearRampToValueAtTime(o.lm || o.lp * 1.5, t + o.d * .3); q.frequency.exponentialRampToValueAtTime(o.l1 || o.lp * .6, t + o.d); }
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(o.g ?? .3, t + (o.a ?? .06)); g.gain.exponentialRampToValueAtTime(.0001, t + o.d); f.connect(h); h.connect(g); if (o.rough) { const m = C.createGain(), l = C.createOscillator(), w = C.createGain(); m.gain.value = 1 - .5 * o.rough; w.gain.value = .5 * o.rough; l.frequency.setValueAtTime(o.rr || 27, t); l.frequency.linearRampToValueAtTime((o.rr || 27) * .62, t + o.d); l.connect(w); w.connect(m.gain); g.connect(m); m.connect(o.to); l.start(t); l.stop(t + o.d + .05); } else g.connect(o.to);
    for (const k of o.k || [1]) { const s = C.createOscillator(), n = 9; s.type = 'sawtooth'; s.frequency.setValueAtTime(o.f0 * k, t); for (let i = 1; i <= n; i++) s.frequency.linearRampToValueAtTime((o.f0 + ((o.f1 || o.f0) - o.f0) * i / n) * k * (.94 + Math.random() * .12), t + o.d * i / n); s.connect(f); s.start(t); s.stop(t + o.d + .05); }
  }
  /** Сколько секунд назад звук начался — по часам самой записи: она идёт и под окном, и в свёрнутой вкладке. */
  ago(k) { return this.ctx ? this.ctx.currentTime - (this.last[k]?.t ?? -99) : 99; }
  play(k, o = {}) {
    const C = this.ctx; if (!C || C.state !== 'running') return; const f = S[k]; if (!f) return; const now = C.currentTime, l = this.last[k] ||= { t: -9, n: 0 }, dt = now - l.t; if (o.again) l.to?.gain.setTargetAtTime(0, now, .05); else if (dt < (f.gap ?? .035)) return;
    let v = (o.v ?? 1) * (f.g ?? 1), pan = 0; if (o.x !== undefined) { const dx = o.x - this.ear.x, dz = o.z - this.ear.z, y = this.yaw ?? .785; v *= clamp(1.15 - Math.hypot(dx, dz) / (o.far || 17)); pan = clamp((dx * Math.cos(y) - dz * Math.sin(y)) * .085, -.7, .7); }
    l.n = Math.max(0, l.n - dt * 4); v /= 1 + .30 * l.n; if (v <= .012 || (this.voices > 20 && v < .30) || (this.voices > 30 && v < .9)) return; l.t = now; l.n++; // частые повторы звучат тише, в давке слышно главное
    const to = this._ch(v, pan, o.rev ?? f.rev ?? .15), T = this.tape[tapeOf(k, o)]; if (!T) return void f.f(this, to, (.94 + Math.random() * .12) * (o.p || 1), o);
    const s = C.createBufferSource(); s.buffer = T[Math.random() * T.length | 0]; s.playbackRate.value = (f.rec ? 1 : .94 + Math.random() * .12) * (o.p || 1) * (k === 'coin' ? 1 + (o.k || 0) * .06 : 1); s.connect(to); if (f.rec) l.to = to; this.voices++; s.onended = () => { this.voices--; to.disconnect(); }; if (o.from) { to.gain.setValueAtTime(.0001, now); to.gain.linearRampToValueAtTime(v, now + .05); } s.start(0, o.from || 0); // from — с какой секунды играть запись
  }
  _rec(y, r) { const B = this.ctx.createBuffer(1, y.length, r); B.copyToChannel(y, 0); return B; }
  /** Через s секунд ударит барабан: в натиск он подхватывает рык, как только тот пошёл на спад. */
  march(s) { if (this.ctx) this.beat = this.ctx.currentTime + s; }
  /** Фон без ровного шума. Наверху ветер приходит плавными порывами, внизу гулко вздыхают пустые залы и далеко отдаётся эхо, а между ними тихо. Всё ниже 130 Гц срезано: на больших колонках оно сливалось в гул. */
  _ambient() {
    const C = this.ctx, R = Math.random, sr = 16000, n = sr * 9, A = C.createBuffer(1, n, sr), d = A.getChannelData(0); for (let i = 0; i < n; i++) d[i] = R() * 2 - 1;
    const mk = (buf, f, q, lo, hi, wet) => { const s = C.createBufferSource(), v = C.createGain(), L = [['highpass', lo, .7], ['lowpass', hi, .5]]; s.buffer = buf; s.loop = true; if (q) L.unshift(['bandpass', f, q]); let b = null, e = s; for (const [type, fr, Q] of L) { const k = C.createBiquadFilter(); k.type = type; k.frequency.value = fr; k.Q.value = Q; e.connect(k); e = k; b ||= k; } v.gain.value = 0; e.connect(v); v.connect(this.fx); if (wet) { const r = C.createGain(); r.gain.value = wet; v.connect(r); r.connect(this.fxR); } s.start(0, R() * 8); return { b, v, s }; };
    this.wind = mk(A, 480, 1.5, 240, 1300); this.cave = mk(this._hollow(), 0, 0, 130, 900, HALL.wet); this.fire = mk(A, 700, .8, 300, 2600); let g = { t: 0, d: 1, a: 0, f: 500, q: 0 }, was = null, blaze = 0, far = 0;
    this._amb = setInterval(() => {
      if (C.state !== 'running') return; const t = C.currentTime, up = !this.under, K = this.fireK || 0;
      if (up !== was) { was = up; far = t + 2 + R() * 3; this.setVol(); g = { t: t - 99, d: 1, a: 0, f: 500, q: 0, end: t + 1.5 + R() * 2.5 }; }
      if (t > g.end) { const d = up ? 8 + R() * 6 : 6 + R() * 3; g = { t, d, a: up ? .030 + R() * .03 : HALL.a * (.75 + R() * .5), f: up ? 380 + R() * 180 : .90 + R() * .18, q: R() * TAU }; g.end = t + d + (up ? 3 + R() * 7 : HALL.rest * (.5 + R())); }
      const p = (t - g.t) / g.d, e = p < 1 ? Math.sin(Math.PI * p) ** 2 * (1 + .15 * Math.sin(t * .8 + g.q) + .09 * Math.sin(t * 1.9 + 2 * g.q)) : 0; (up ? this.wind : this.cave).v.gain.setTargetAtTime(g.a * e, t, .5); if (up) this.wind.b.frequency.setTargetAtTime(g.f * (.85 + .5 * e), t, .8); else if (p < 1) this.cave.s.playbackRate.setTargetAtTime(g.f * (1.04 - .12 * p), t, .6); /* к концу выдох опускается */ (up ? this.cave : this.wind).v.gain.setTargetAtTime(0, t, .5);
      const P = this.mood === 'town' && this.pot; this._pot(P ? .15 * clamp(1.3 - Math.hypot(P.x - this.ear.x, P.z - this.ear.z) / 6) : 0, t);
      blaze += (.006 + .05 * R() ** 2 - blaze) * .35; this.fire.v.gain.setTargetAtTime(K * blaze * (up ? 1 : .22), t, .3); /* внизу у факела слышен треск, а не шипение */ if (K > .1) for (let i = R() * (up ? 2.6 : 1.7) | 0; i > 0; i--) this.n({ to: this.fx, dl: R() * .3, f0: up ? 1500 + R() * 3000 : 800 + R() * 1500, d: .012 + R() * .03, g: (.03 + .14 * R() ** 3) * K * (up ? 1 : .7), q: 2.6 });
      if (!up && t > far) { const q = R(), k = q < .34 ? 'echo' : q < .66 ? 'rock' : q < .86 ? 'slab' : 'far'; far = t + HALL.far * (.5 + R()); this.play(k, { x: this.ear.x + (R() - .5) * 16, z: this.ear.z + (R() - .5) * 16, v: HALL.v }); }
    }, 330);
  }
  /** Вздох пустых залов: несколько узких тонов, как если подуть в горлышко кувшина. Шипеть тут нечему, выше полутысячи герц ничего нет. Конец переходит в начало, стыка не слышно. */
  _hollow() {
    const sr = 16000, n = sr * 11, w = sr, B = this.ctx.createBuffer(1, n, sr), y = B.getChannelData(0), N = new Float32Array(n + w), R = Math.random; let top = 0;
    for (const [f, a, bw, m = 1] of HALL.tones) { const r = Math.exp(-Math.PI * bw / sr), k = a * Math.sqrt(1 - r * r) * Math.sin(TAU * f / sr), ph = R() * TAU; let c = 0, u = 0, v = 0, e = 1; for (let i = -sr; i < n + w; i++) { if (!(i & 63)) { c = 2 * r * Math.cos(TAU * f * (1 + .012 * Math.sin(TAU * 2 * i / n + ph)) / sr); e = .7 + .3 * Math.sin(TAU * m * i / n + 3 * ph); } const q = (R() * 2 - 1) * k + c * u - r * r * v; v = u; u = q; if (i >= 0) N[i] += q * e; } }
    for (let i = 0; i < n; i++) { const q = i / w; y[i] = i < w ? N[i] * Math.sin(q * Math.PI / 2) + N[n + i] * Math.cos(q * Math.PI / 2) : N[i]; top = Math.max(top, Math.abs(y[i])); } for (let i = 0; i < n; i++) y[i] /= top; return B;
  }
  /** Котёл Фенрика слышен только рядом. Пузыри лопаются кучками, а между ними тихо: ровного шума тут нет, и запись не ходит по кругу. */
  _pot(v, t) {
    if (v < .01 || t < (this.potT || 0)) return;
    const C = this.ctx, R = Math.random, s = C.createBufferSource(), g = C.createGain(), T = this.tape.boil ||= this._boil(); s.buffer = T[R() * T.length | 0]; s.playbackRate.value = .9 + R() * .24; g.gain.value = v * (.6 + .4 * R()); s.connect(g); g.connect(this.fx); s.onended = () => g.disconnect(); s.start(t + R() * .3); this.potT = t + BOIL.rest * (.4 + 1.2 * R());
  }
  /** Кучка пузырей: каждый — короткий тон, который чуть поднимается у поверхности. В половине записей первым булькает крупный. */
  _boil() {
    const sr = 22050, n = sr * 1.6 | 0, R = Math.random; return Array.from({ length: 10 }, (_, j) => {
      const B = this.ctx.createBuffer(1, n, sr), y = B.getChannelData(0), pop = (t, f, a, up) => bubble(y, sr, t, f, a * BOIL.g, up); let t = .01; if (j & 1) { pop(t, 170 + 70 * R(), .75, .30); pop(t + .045, 240 + 90 * R(), .45, .30); t += .12; }
      for (let i = 2 + R() * 3 | 0; i > 0; i--) { const k = R(); pop(t, 260 + 260 * k, .30 + .25 * R(), .10 + .14 * R()); if (R() < .4) pop(t + .05 + .05 * R(), 330 + 300 * k, .22, .16); if (R() < .5) pop(t + .1 * R(), 600 + 800 * R(), .05 + .08 * R(), .08); t += .08 + .17 * R(); } return B;
    });
  }
  /** Шаг по воде: нога входит — горсть пузырей разом, выходит — стекают капли. Один шум слышался как снег. */
  _wade(q = WADE) {
    const sr = 22050, n = sr * .7 | 0, R = Math.random; return [0, 1, 2, 3, 4].map(() => {
      const B = this.ctx.createBuffer(1, n, sr), y = B.getChannelData(0); let top = 0, lp = 0; bubble(y, sr, .004, q.lo * (.62 + .16 * R()), q.deep, .06); bubble(y, sr, .03 + .02 * R(), q.lo * (.85 + .2 * R()), q.deep * .7, .10);
      for (let i = 0; i < q.n; i++) bubble(y, sr, .01 + q.t * R() ** 1.5, q.lo * q.hi ** R(), .06 + .42 * R() ** 3, .08 + .20 * R()); for (let t = q.t + .07 + .05 * R(); t < q.t + .32; t += .025 + q.gap * R()) bubble(y, sr, t, q.lo * 1.5 * (q.hi * .8) ** R(), (.05 + .16 * R() ** 2) * q.drip, .15 + .25 * R());
      for (let i = 0; i < n; i++) { const s = i / sr; lp += ((R() * 2 - 1) - lp) * .16; y[i] += lp * q.air * Math.min(1, s / .02) * Math.exp(-s / .07); } for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(y[i])); for (let i = 0; i < n; i++) y[i] *= q.g / top; return B;
    });
  }
  _music() { // редкие ноты и тихие созвучия, между ними тишина; в бою созвучия идут подряд, и добавляется низкий барабан
    const C = this.ctx, low = C.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 900; const cut = C.createBiquadFilter(); cut.type = 'highpass'; cut.frequency.value = 130; low.connect(cut); cut.connect(this.mus); const send = C.createGain(); send.gain.value = .9; cut.connect(send); send.connect(this.musR); const R = { town: 146.83, title: 146.83, dungeon: 110, boss: 98 }, SC = [0, 2, 3, 5, 7, 8, 10, 12], PR = { town: [[0, 7, 15], [-4, 3, 12], [-2, 5, 14], [0, 7, 12]], dungeon: [[0, 7, 13], [0, 6, 12], [-4, 3, 8], [-2, 5, 13]] }; let bar = 0, next = 0, was = this.mood, held = false, lead = false, B = null;
    /* У такта свои ручки громкости, B[0] созвучия, B[1] барабан: бой начался или кончился посреди такта — прежний такт гаснет, а не звучит поверх нового. */
    const quit = (t, s) => { if (B) for (const g of B) g.gain.setTargetAtTime(0, t, s); };
    const note = (f, t, d, g, w = 'triangle', a = .38) => { for (const det of [-4, 5]) { const s = C.createOscillator(), v = C.createGain(); s.type = w; s.frequency.value = f; s.detune.value = det; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + d * a); v.gain.linearRampToValueAtTime(0, t + d); s.connect(v); v.connect(B[0]); s.start(t); s.stop(t + d + .1); } };
    const pluck = (f, t, g) => { const s = C.createOscillator(), v = C.createGain(); s.type = 'triangle'; s.frequency.value = f; v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(g, t + .012); v.gain.exponentialRampToValueAtTime(.0001, t + 2.2); s.connect(v); v.connect(B[0]); s.start(t); s.stop(t + 2.3); };
    this._mus = setInterval(() => {
      if (C.state !== 'running') return; const t = C.currentTime, stop = !!this.still, war = !stop && (this.mood === 'boss' || this.fight > .5); low.frequency.setTargetAtTime(war && this.fight > .5 ? 1500 : 850, t, 1.5);
      if (stop !== held) { held = stop; if (stop) B?.[1].gain.setTargetAtTime(0, t, .05); else if (war && next > t + .4) { quit(t, .15); next = t + .4; } } // игра стоит: барабан молчит, а потом сразу возвращается
      if (this.mood !== was) { const war0 = was === 'boss'; was = this.mood; if (was === 'boss') { quit(t, .3); lead = this.beat > t; next = lead ? this.beat : t + .7; } else if (war0) { quit(t, .5); next = t + 2; } }
      if (t < next - .2) return; /* такт назначается чуть заранее и начинается точно в срок: барабан не сбивается на стыке */ const m = this.mood === 'boss' ? 'dungeon' : this.mood === 'title' ? 'town' : this.mood, r = R[this.mood] || 110, L = !war ? 8 : this.mood === 'boss' ? 4.4 : 5, ch = PR[m][bar % 4], T = Math.max(t + .03, next); next = T + L; bar++; B = [C.createGain(), C.createGain()]; B[0].connect(low); B[1].connect(this.mus);
      if (war || bar % 3) ch.forEach((s, i) => note(r * 2 ** (s / 12), T, war ? L * 1.15 : 5, war ? (lead ? .055 : .034) : .017, i === 2 ? 'sine' : 'triangle', lead ? .05 : .38));
      const N = m === 'town' ? 5 : 2; for (let i = 0; i < N; i++) if (Math.random() < (m === 'town' ? .7 : .4)) pluck(r * 2 * 2 ** (SC[Math.floor(Math.random() * 8)] / 12), T + L * i / N + Math.random() * .15, m === 'town' ? .055 : .030);
      if (war) { const n = this.mood === 'boss' ? 8 : 6; for (let i = 0; i < n; i++) if (i % 2 === 0 || Math.random() < .4) this._drum(T + L * i / n, i % 4 === 0 ? (lead ? .75 : .55) : lead ? .40 : .28, B[1]); } lead = false;
    }, 180);
  }
  /** Удар барабана: низкий тон, над ним тон кожи, чтобы удар был слышен и на маленьких динамиках, и короткий стук колотушки. В эхо не идёт: удары сливались в гул. */
  _drum(t, g, to) {
    const C = this.ctx, D = DRUM; for (const [f, e, d, k] of [D.low, D.skin]) { const s = C.createOscillator(), v = C.createGain(); s.frequency.setValueAtTime(f, t); s.frequency.exponentialRampToValueAtTime(e, t + d * .6); v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(g * k, t + .005); v.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(v); v.connect(to); s.start(t); s.stop(t + d + .05); }
    this.n({ to, dl: Math.max(0, t - C.currentTime), f0: D.stick[0], f1: D.stick[0] * .4, d: .035, g: g * D.stick[1], type: 'lowpass', a: .001 });
  }
}
/** Капля — это пузырёк воздуха в воде: шлепок, а за ним чистый тон, который быстро гаснет и чуть поднимается. Если тон падает, выходит птичий писк. */
const drop = (A, to, f, g, dl = 0) => { A.n({ to, f0: 1000, f1: 450, d: .016, g: g * .45, dl, type: 'lowpass', a: .001 }); A.t({ to, f0: f, f1: f * 1.35, d: .16, g, dl, a: .0015 }); A.t({ to, f0: f * 1.62, f1: f * 2.2, d: .07, g: g * .2, dl: dl + .018, a: .001 }); };
/** Пузырёк в воде: чистый тон, который быстро гаснет и чуть поднимается; крупный ниже и дольше. Конец записи переходит в начало. */
const bubble = (y, sr, t, f, a, up) => { const n = y.length, d = .055 * f + .003 * f ** 1.5, m = Math.min(n, sr * 5 / d | 0), i0 = t * sr | 0; let ph = 0; for (let i = 0; i < m; i++) { const s = i / sr; ph += TAU * f * (1 + up * d * s) / sr; y[(i0 + i) % n] += Math.sin(ph) * a * Math.exp(-d * s) * Math.min(1, i / 26); } };
/** Шаг по воде: n — сколько пузырей и t — за сколько секунд, lo и hi — от какой частоты и во сколько раз выше, deep — глубина хлюпа, drip и gap — сколько стекает и как редко, air — доля шума, g — громкость. */
const WADE = { n: 26, t: .13, lo: 330, hi: 3.6, deep: .55, drip: 1, gap: .07, air: .5, g: .08 };
/** Барабан в бою. Тон: с какой частоты и до какой, сколько секунд, громкость. stick — частота и громкость стука. */
const DRUM = { low: [128, 62, .42, .55], skin: [246, 168, .20, .42], stick: [1300, .4] };
/** Котёл: rest — средний промежуток между кучками пузырей в секундах, g — громкость. */
const BOIL = { rest: 1.1, g: .8 };
/** Залы внизу. Вздох: a — сила, tones — тоны (частота, доля, ширина, сколько раз колышется; ноты те же, что у музыки), wet — доля эха, rest — пауза между вздохами. Эхо: ring — сколько секунд гаснет, far и v — через сколько секунд и как громко вдали что-то отзывается, all — во сколько раз сильнее отдаются шаги и удары. */
const HALL = { a: .07, wet: .7, rest: 9, far: 12, v: .55, all: 1.6, ring: 3.8, tones: [[220, 1, 12, 1], [330, .75, 16, 2], [440, .24, 24, 3], [196, .5, 50, 2], [290, .5, 80, 1]] };
/** Что записывать заранее: имя, сколько разных записей, особый вид. Редкие и длинные звуки собираются на ходу. */
const TAPES = [['swing', 2, { n: 0 }], ['swing', 2, { n: 1 }], ['swing', 2, { n: 2 }], ['swing', 2, { heavy: true }], ['hitFlesh', 2], ['hitBone', 3], ['hitGhost', 2], ['crit', 2], ['block', 2], ['parry', 1], ['hurt', 2], ['step', 3, {}], ['step', 3, { snow: true }], ['dash', 2], ['slam', 2], ['wave', 2], ['pillar', 1], ['bow', 2], ['cast', 2], ['boom', 2], ['splat', 2], ['zap', 3], ['ice', 3], ['fire', 2], ['growl', 3], ['rattle', 3], ['moan', 2], ['die', 2], ['bones', 3], ['roar', 2], ['cry', 1], ['gold', 1], ['coin', 1], ['clink', 2], ['item', 1], ['drop', 1], ['orb', 1], ['smash', 3], ['crash', 3], ['clack', 3], ['clang', 2], ['shard', 3], ['splash', 2], ['drip', 3], ['forge', 3, {}], ['forge', 3, { soft: true }], ['ui', 1], ['knock', 1, { k: 0 }], ['knock', 1, { k: 1 }], ['drum', 1]];
const tapeOf = (k, o) => (k === 'swing' ? (o.heavy ? 'swingH' : 'swing' + (o.n || 0)) : k === 'step' && o.snow ? 'stepS' : k === 'forge' && o.soft ? 'forgeS' : k === 'knock' && o.k ? 'knockB' : k === 'drop' && o.grade > 1 ? '' : k);
const S = {
  swing: { gap: .05, f: (A, to, p, o) => { const k = o.heavy ? .72 : [1, 1.10, .9][o.n || 0]; A.n({ to, f0: 240 * p * k, fm: 980 * p * k, f1: 340 * k, d: .27, a: .11, g: .40, q: .75 }); A.n({ to, f0: 1200, fm: 3000 * k, f1: 1300, d: .19, a: .09, g: .045, q: .6 }); if (o.heavy) A.n({ to, f0: 100, fm: 340, f1: 130, d: .38, a: .15, g: .44, q: .7 }); } },
  thud: { f: (A, to, p) => { A.t({ to, f0: 96 * p, f1: 38, d: .26, g: .72 }); A.n({ to, f0: 620 * p, f1: 110, d: .20, g: .62, type: 'lowpass', q: .5 }); A.n({ to, f0: 1500, f1: 500, d: .07, g: .10, q: .6, dl: .03 }); } },
  hitFlesh: { f: (A, to, p) => { A.t({ to, f0: 138 * p, f1: 47, d: .17, g: .66 }); A.n({ to, f0: 1500 * p, f1: 170, d: .12, g: .80, type: 'lowpass', q: .5 }); A.n({ to, f0: 3400, f1: 1500, d: .045, g: .15, q: .6 }); } },
  hitBone: { f: (A, to, p) => { A.t({ to, f0: 172 * p, f1: 60, d: .13, g: .52 }); A.m(to, 415 * p, [[1, .075, .26], [2.24, .045, .12], [3.75, .028, .06]]); A.n({ to, f0: 3000 * p, f1: 800, d: .05, g: .52, type: 'lowpass', q: .5 }); A.n({ to, f0: 1050 * p, d: .035, g: .13, q: 1.1, dl: .05 + Math.random() * .035 }); } },
  hitGhost: { rev: .5, f: (A, to, p) => { A.n({ to, f0: 700, fm: 1500 * p, f1: 420, d: .30, a: .03, g: .30, q: .8 }); A.t({ to, f0: 400 * p, f1: 190, d: .30, g: .14 }); } },
  crit: { rev: .35, f: (A, to, p) => { A.t({ to, f0: 112, f1: 36, d: .34, g: .74 }); A.n({ to, f0: 2500 * p, f1: 240, d: .17, g: .36, type: 'lowpass', q: .5 }); } },
  block: { rev: .3, f: (A, to, p) => { A.m(to, 455 * p, [[1, .26, .17], [1.55, .17, .11], [2.27, .10, .06], [3.05, .05, .03]]); A.t({ to, f0: 150 * p, f1: 66, d: .12, g: .42 }); A.n({ to, f0: 2300, f1: 900, d: .045, g: .34, q: .6 }); } },
  parry: { rev: .55, f: (A, to) => { A.m(to, 620, [[1, .62, .17], [1.5, .50, .12], [2.02, .34, .07], [2.98, .16, .03]]); A.n({ to, f0: 3600, f1: 1600, d: .06, g: .36, q: .6 }); A.t({ to, f0: 170, f1: 54, d: .26, g: .55 }); } },
  hurt: { gap: .12, f: (A, to, p) => { A.n({ to, f0: 820 * p, f1: 150, d: .17, g: .75, type: 'lowpass', q: .5 }); A.t({ to, f0: 160 * p, f1: 70, d: .18, g: .34 }); } },
  step: { gap: .11, rev: .08, f: (A, to, p, o) => { if (o.snow) { A.n({ to, f0: 1500 * p, f1: 800, d: .10, g: .16, a: .02, q: .7 }); A.n({ to, f0: 3200, d: .05, g: .06, dl: .03 }); } else { A.n({ to, f0: 380 * p, f1: 170, d: .07, g: .34, type: 'lowpass' }); A.n({ to, f0: 2300 * p, d: .022, g: .06, q: 2 }); } } },
  dash: { f: (A, to) => A.n({ to, f0: 320, f1: 1500, d: .24, a: .05, g: .4, q: .8 }) },
  slam: { rev: .6, f: (A, to) => { A.t({ to, f0: 110, f1: 28, d: .6, g: 1 }); A.n({ to, f0: 900, f1: 80, d: .5, g: .8, type: 'lowpass' }); for (let i = 0; i < 5; i++) A.n({ to, f0: 700 + Math.random() * 1600, d: .06, g: .2, q: 3, dl: .08 + Math.random() * .3 }); } },
  wave: { rev: .5, f: (A, to, p) => { A.n({ to, f0: 420, fm: 2300, f1: 900, d: .42, a: .12, g: .42, q: .7 }); A.m(to, 392 * p, [[1, .5, .10], [1.5, .42, .07], [2, .30, .04]]); A.t({ to, f0: 120, f1: 60, d: .25, g: .34 }); } },
  holy: { rev: .9, f: (A, to) => { [523, 659, 784, 1046].forEach((f, i) => A.t({ to, f0: f, d: 1.1, g: .06, dl: i * .05, a: .03 })); A.n({ to, f0: 2500, f1: 6000, d: .5, a: .1, g: .07, q: 1 }); } },
  pillar: { rev: .9, f: (A, to) => { A.t({ to, f0: 70, f1: 34, d: .8, g: .9 }); A.n({ to, f0: 6000, f1: 700, d: .55, g: .5, q: .6 }); [659, 988, 1318].forEach(f => A.t({ to, f0: f, d: 1.2, g: .06 })); } },
  cry: { rev: .6, f: (A, to) => { A.voice({ to, f0: 128, f1: 168, k: [1, 1.5], lp: 520, lm: 980, l1: 380, d: .80, a: .05, g: .27 }); A.n({ to, f0: 520, fm: 900, f1: 420, d: .65, a: .06, g: .42, q: 1 }); A.t({ to, f0: 92, f1: 44, d: .42, g: .60 }); } },
  bow: { f: (A, to, p) => { A.t({ to, f0: 260 * p, f1: 110, d: .12, g: .28, w: 'triangle' }); A.n({ to, f0: 2200, f1: 900, d: .14, g: .2 }); } },
  cast: { rev: .5, f: (A, to, p) => { A.t({ to, f0: 196 * p, f1: 392, d: .38, g: .17, a: .08 }); A.t({ to, f0: 294 * p, f1: 588, d: .34, g: .08, a: .10 }); A.n({ to, f0: 500, fm: 1500, f1: 800, d: .38, a: .12, g: .20, q: .8 }); } },
  boom: { rev: .6, f: (A, to, p) => { A.t({ to, f0: 130 * p, f1: 32, d: .5, g: .85 }); A.n({ to, f0: 2200, f1: 120, d: .5, g: .8, type: 'lowpass' }); } },
  splat: { rev: .3, f: (A, to, p) => { A.n({ to, f0: 700 * p, f1: 120, d: .3, g: .9, type: 'lowpass', q: 3 }); A.t({ to, f0: 120, f1: 45, d: .3, g: .5 }); } },
  zap: { rev: .3, f: (A, to, p) => { let q = 0; for (let i = 0; i < 4; i++) { A.n({ to, f0: (1700 + Math.random() * 2300) * p, f1: 900, d: .04 + Math.random() * .03, g: .34 - i * .06, q: .5, dl: q }); q += .018 + Math.random() * .055; } A.n({ to, f0: 3800, f1: 420, d: .17, g: .26, type: 'lowpass', q: .4 }); A.t({ to, f0: 210 * p, f1: 58, d: .16, g: .34 }); } },
  ice: { rev: .45, f: (A, to, p) => { for (let i = 0; i < 5; i++) A.t({ to, f0: (900 + Math.random() * 1300) * p, d: .07 + Math.random() * .05, g: .055, dl: i * .022 + Math.random() * .02 }); A.n({ to, f0: 3600, f1: 900, d: .16, g: .30, q: .6 }); A.t({ to, f0: 190, f1: 80, d: .12, g: .28 }); } },
  fire: { rev: .3, f: (A, to) => A.n({ to, f0: 380, f1: 1100, d: .42, a: .06, g: .55, type: 'lowpass' }) },
  growl: { gap: .5, rev: .3, f: (A, to, p) => { A.voice({ to, f0: 78 * p, f1: 56 * p, k: [1, 1.51], lp: 260, lm: 440, l1: 170, d: .55, g: .24 }); A.n({ to, f0: 380, f1: 220, d: .5, a: .06, g: .26, q: 1 }); } },
  rattle: { gap: .4, rev: .25, f: (A, to, p) => { let q = 0; for (let i = 0; i < 4; i++) { A.m(to, (330 + Math.random() * 260) * p, [[1, .05, .13], [2.3, .03, .05]]); A.n({ to, f0: 1500 * p, f1: 700, d: .03, g: .14, q: .8, dl: q }); q += .05 + Math.random() * .08; } } },
  moan: { gap: .8, rev: .8, f: (A, to, p) => { A.t({ to, f0: 236 * p, f1: 168, d: 1.2, g: .11, a: .28 }); A.t({ to, f0: 472 * p, f1: 336, d: 1.1, g: .030, a: .34 }); A.n({ to, f0: 480 * p, fm: 780, f1: 340, d: 1.15, a: .32, g: .34, q: 2.2 }); } },
  /** Начало натиска: из-за врат ревёт один, самый большой, и ему отзываются остальные. */
  horde: { gap: 5.3, rec: true, g: .56, f: (A, to) => S.gate.f(A, to) }, // играет запись, гул нужен, только если она ещё не распакована
  /** Голос мёртвого в натиск: негромкий хрип, слышен через всю площадь. */
  snarl: { gap: .5, rev: .45, g: .31, f: (A, to, p) => S.growl.f(A, to, p) },
  roar: { gap: .6, rev: .8, f: (A, to, p) => { A.voice({ to, f0: 84 * p, f1: 46, k: [1, 1.34, 2.02], lp: 380, lm: 820, l1: 190, d: 1.35, a: .09, g: .26 }); A.n({ to, f0: 420, fm: 640, f1: 170, d: 1.2, a: .1, g: .85, type: 'lowpass', q: .8 }); } },
  die: { rev: .3, f: (A, to, p) => { A.n({ to, f0: 640 * p, f1: 110, d: .36, g: .56, type: 'lowpass', q: .5 }); A.t({ to, f0: 148 * p, f1: 44, d: .34, g: .32 }); } },
  bones: { rev: .3, f: (A, to, p) => { let q = .01; for (let i = 0; i < 7; i++) { const k = 1 - i / 9; A.n({ to, f0: (900 + Math.random() * 900) * p, f1: 500, d: .04, g: .34 * k, q: 1, dl: q }); A.t({ to, f0: (300 + Math.random() * 420) * p, d: .05, g: .15 * k, dl: q, a: .002 }); q += .035 + i * .012 + Math.random() * .04; } } },
  gold: { rev: .2, f: (A, to, p) => { for (let i = 0; i < 4; i++) A.t({ to, f0: (2300 + i * 390) * p, d: .16, g: .055, dl: i * .035, w: 'triangle' }); } },
  item: { rev: .3, f: (A, to) => { A.n({ to, f0: 1600, f1: 700, d: .09, g: .3, q: 1 }); A.t({ to, f0: 440, d: .16, g: .08, w: 'triangle' }); } },
  drop: { rev: .5, f: (A, to, p, o) => { const g = o.grade || 0; if (g < 2) { A.n({ to, f0: 1300, f1: 600, d: .1, g: .26 }); return; } const R = g === 4 ? [392, 523, 659, 784, 1046] : g === 3 ? [440, 554, 659] : [523, 784]; R.forEach((f, i) => A.t({ to, f0: f, d: g === 4 ? 1.6 : .8, g: g === 4 ? .11 : .07, dl: i * .06, w: 'triangle' })); if (g === 4) A.t({ to, f0: 65, f1: 49, d: 1.4, g: .5 }); } },
  equip: { f: (A, to) => { A.n({ to, f0: 2100, f1: 900, d: .1, g: .3, q: 1.5 }); A.t({ to, f0: 620, f1: 480, d: .14, g: .1, w: 'triangle' }); A.n({ to, f0: 700, d: .07, g: .3, dl: .07 }); } },
  potion: { f: (A, to) => { for (let i = 0; i < 4; i++) A.t({ to, f0: 320 + i * 70, f1: 520 + i * 90, d: .10, g: .16, dl: i * .09 }); } },
  orb: { rev: .4, f: (A, to, p) => { A.t({ to, f0: 392 * p, f1: 590, d: .28, g: .13 }); A.t({ to, f0: 784 * p, d: .22, g: .05, dl: .05 }); } },
  level: { rev: 1, f: (A, to) => { [262, 330, 392, 523, 659, 784].forEach((f, i) => { A.t({ to, f0: f, d: 1.7, g: .10, dl: i * .075, w: 'triangle' }); }); A.t({ to, f0: 65, d: 1.6, g: .5 }); } },
  crystal: { rev: 1, f: (A, to) => { [659, 988, 1319, 1976, 2637].forEach((f, i) => A.t({ to, f0: f, d: 2.0, g: .065, dl: i * .09 })); } },
  portal: { rev: .9, f: (A, to) => { A.t({ to, f0: 110, f1: 220, d: 1.2, g: .25, a: .2 }); A.n({ to, f0: 400, f1: 2400, d: 1.1, a: .3, g: .25, q: 2 }); } },
  chest: { rev: .3, f: (A, to) => { A.n({ to, f0: 420, fm: 760, f1: 520, d: .34, a: .1, g: .24, q: 1.6 }); A.t({ to, f0: 130, f1: 96, d: .22, g: .30 }); A.n({ to, f0: 300, d: .12, g: .55, dl: .3, type: 'lowpass' }); A.t({ to, f0: 105, f1: 58, d: .16, g: .24, dl: .3 }); } },
  smash: { rev: .25, f: (A, to, p) => { A.n({ to, f0: 2200 * p, f1: 420, d: .17, g: .62, q: .6 }); A.t({ to, f0: 150, f1: 64, d: .13, g: .34 }); let q = .02; for (let i = 0; i < 4; i++) { A.t({ to, f0: (1100 + Math.random() * 1100) * p, d: .05, g: .05, dl: q }); q += .02 + Math.random() * .04; } } },
  crash: { rev: .3, gap: .05, f: (A, to, p) => { A.t({ to, f0: 165 * p, f1: 62, d: .20, g: .75, w: 'triangle' }); A.n({ to, f0: 900 * p, f1: 240, d: .22, g: .8, type: 'lowpass', q: 1 }); for (let i = 0; i < 6; i++) A.n({ to, f0: (700 + Math.random() * 1500) * p, d: .045, g: .42, q: 3.5, dl: .015 + Math.random() * .13 }); } },
  clack: { rev: .2, gap: .05, f: (A, to, p) => { A.n({ to, f0: (620 + Math.random() * 500) * p, d: .05, g: .55, q: 4 }); A.t({ to, f0: 260 * p, f1: 170, d: .06, g: .22, w: 'triangle' }); } }, clang: { rev: .3, gap: .07, f: (A, to, p) => { A.m(to, 520 * p, [[1, .18, .11], [1.58, .11, .07], [2.4, .06, .035]]); A.n({ to, f0: 1900, d: .025, g: .16, q: .7 }); } }, shard: { rev: .25, gap: .04, f: (A, to, p) => { A.t({ to, f0: (1000 + Math.random() * 800) * p, d: .05, g: .13 }); A.n({ to, f0: 2300, f1: 1200, d: .035, g: .20, q: .8 }); } },
  coin: { rev: .25, gap: .045, f: (A, to, p, o) => { const k = 1 + (o.k || 0) * .06; for (const [f, g] of [[2093, .11], [3136, .07], [4699, .03]]) A.t({ to, f0: f * k * (.98 + p * .02), d: .24, g, w: 'triangle' }); } }, clink: { rev: .25, gap: .05, f: (A, to, p) => { A.t({ to, f0: 3400 * p, f1: 3300 * p, d: .10, g: .10, w: 'triangle' }); A.t({ to, f0: 5100 * p, d: .06, g: .05, w: 'triangle' }); } },
  shrine: { rev: 1, f: (A, to) => { [294, 440, 587, 880].forEach((f, i) => A.t({ to, f0: f, d: 1.8, g: .10, dl: i * .04, a: .04 })); } },
  ui: { gap: .02, rev: 0, f: (A, to) => { A.n({ to, f0: 1900, d: .025, g: .22, q: 2 }); A.t({ to, f0: 480, f1: 380, d: .05, g: .07, w: 'triangle' }); } },
  /** Ракеты Фенрика: шипит запал, ракета уходит с мягким свистом, хлопок глухой, искры трещат тихо. */
  fuse: { gap: 1, rev: .2, f: (A, to) => { A.n({ to, f0: 3200, f1: 5200, d: .55, a: .06, g: .20, q: .8 }); } },
  rocket: { gap: .1, rev: .5, f: (A, to, p) => { A.n({ to, f0: 620 * p, fm: 1500 * p, f1: 2300 * p, d: .74, a: .06, g: .52, q: 1.2 }); A.t({ to, f0: 430 * p, f1: 900 * p, d: .66, a: .12, g: .045 }); } },
  salute: { gap: .1, rev: 1, f: (A, to, p) => { A.t({ to, f0: 118 * p, f1: 44, sw: .22, d: .46, g: .34 }); A.n({ to, f0: 2600 * p, f1: 260, d: .50, g: .74, type: 'lowpass', q: .5 }); A.n({ to, f0: 640 * p, f1: 240, d: .85, a: .02, g: .42, q: .7 }); } },
  crackle: { gap: .2, rev: .6, f: (A, to) => { for (let i = 0; i < 15; i++) A.n({ to, dl: .45 + Math.random() * .85, f0: 1900 + Math.random() * 1500, d: .038, g: .22 + Math.random() * .24, q: 1.6 }); } },
  star: { rev: .8, f: (A, to) => { [784, 1175, 1568].forEach((f, i) => A.t({ to, f0: f, d: 1.0, g: .075, dl: i * .06 })); } },
  deny: { gap: .2, rev: 0, f: (A, to) => { A.t({ to, f0: 170, f1: 130, d: .14, g: .16, w: 'triangle' }); } },
  forge: { rev: .10, f: (A, to, p, o) => { const s = o.soft; A.t({ to, f0: (s ? 210 : 150) * p, f1: s ? 92 : 58, d: s ? .07 : .12, g: s ? .26 : .46 }); const k = s ? .8 : 1; A.m(to, (s ? 640 : 505) * p, [[1, .17, .34 * k], [1.52, .12, .22 * k], [2.29, .07, .12 * k], [3.4, .04, .05 * k]]); A.n({ to, f0: 1900 * p, f1: 500, d: .045, g: .80, type: 'lowpass', q: .5 }); A.n({ to, f0: 3600 * p, d: .03, g: .70, q: .5 }); } }, // раскалённое железо гасит звон: коротко, без гула
  splash: { gap: .06, rev: .35, f: (A, to, p) => { A.n({ to, f0: 2600 * p, f1: 420, d: .42, a: .015, g: .55, type: 'lowpass', q: .8 }); A.n({ to, f0: 900 * p, f1: 260, d: .30, g: .40, q: 1.2 }); for (let i = 0; i < 5; i++) drop(A, to, (380 + Math.random() * 420) * p, .045, .12 + Math.random() * .35); } },
  gurgle: { gap: .3, rev: .4, f: (A, to, p) => { for (let i = 0; i < 9; i++) { const f = (150 + Math.random() * 190) * p; A.t({ to, f0: f, f1: f * 1.9, sw: .07, d: .09, g: .16, dl: i * .055 + Math.random() * .03 }); } A.n({ to, f0: 320, f1: 190, d: .55, a: .08, g: .28, type: 'lowpass', q: 3 }); } },
  wade: { gap: .12, rev: .25, f: () => {} }, // шаг по воде: записи готовит _wade
  drip: { rev: .8, f: (A, to, p) => drop(A, to, (350 + Math.random() * 250) * p, .085) }, far: { rev: 1, f: (A, to, p) => { A.voice({ to, f0: 110 * p, f1: 78, lp: 200, d: 1.3, g: .22, a: .35 }); } },
  /* Вдали: капля, осыпь, сдвинулась плита. Звук один, а дальше его долго держит сам зал: повторы подряд слышались как «кап-кап-кап». */
  echo: { gap: 1, rev: 4, f: (A, to, p) => drop(A, to, (330 + Math.random() * 170) * p, .13) },
  rock: { gap: 5, rev: 2.4, f: (A, to, p) => { let dl = 0, g = .24; for (let i = 2 + Math.random() * 3 | 0; i >= 0; i--) { const k = (.9 + Math.random() * .5) * p; A.t({ to, f0: 270 * k, f1: 170 * k, d: .13, g, dl, a: .005 }); A.n({ to, f0: 760 * k, f1: 300, d: .06, g: g * .8, dl, type: 'lowpass', a: .004 }); dl += .08 + Math.random() * .30; g *= .62; } } },
  slab: { gap: 9, rev: 2.2, f: (A, to, p) => { A.m(to, 156 * p, [[1, .55, .26], [1.46, .50, .20], [2.13, .36, .13], [2.9, .20, .06]]); A.n({ to, f0: 640, f1: 200, d: .20, g: .20, type: 'lowpass', a: .012 }); } },
  drum: { gap: .5, rev: 1, f: (A, to) => { A.t({ to, f0: 96, f1: 52, d: .34, g: .55 }); A.n({ to, f0: 420, f1: 160, d: .10, g: .22, q: .6 }); } }, // глухой удар: последние секунды перед натиском
  knock: { gap: .3, rev: .55, f: (A, to, p, o) => { const f = (o.k ? 392 : 466) * (.985 + p * .015); A.m(to, f, [[1, .11, .26], [1.72, .06, .10], [2.9, .03, .04]]); A.n({ to, f0: 1300, f1: 500, d: .035, g: .20, type: 'lowpass', q: .5 }); } }, // колотушка стражника: отсчитывает секунды до натиска, на два лада
  heart: { gap: .6, rev: 0, f: (A, to) => { A.t({ to, f0: 62, f1: 40, d: .14, g: .6 }); A.t({ to, f0: 56, f1: 38, d: .16, g: .42, dl: .19 }); } },
  gate: { rev: 1, f: (A, to) => { A.t({ to, f0: 48, f1: 36, d: 2.4, g: .8, a: .2 }); A.n({ to, f0: 260, f1: 120, d: 2.2, a: .3, g: .9, type: 'lowpass' }); } },
  /* Набат: звонкий, с медленным биением. Пары соседних частот и дают это биение, верхние гаснут первыми. */
  bell: { gap: .8, rev: 1, f: (A, to) => { A.m(to, 311, [[.5, 5.2, .07], [1, 4.4, .085], [1.004, 4.4, .065], [1.19, 3.4, .075], [1.194, 3.4, .05], [1.5, 2.4, .04], [2, 2.8, .12], [2.006, 2.8, .07], [2.52, 1.5, .035], [2.67, 1.4, .05], [3.01, 1.2, .055], [4.12, .8, .045], [5.4, .45, .03], [6.8, .28, .02]]); A.n({ to, f0: 3600, f1: 1500, d: .035, g: .16, q: .9 }); } },
  dead: { rev: 1, f: (A, to) => { A.t({ to, f0: 98, f1: 49, d: 2.6, g: .5, a: .03 }); [196, 233, 294].forEach((f, i) => A.t({ to, f0: f, f1: f * .94, d: 2.6, g: .07, dl: i * .1, w: 'triangle' })); } },
};
export { rnd };
