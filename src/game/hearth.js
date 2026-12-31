// Очаг. Два дела, которые держатся на костре.
// Суп Марты: она варит его на своём очаге, а огонь для всех очагов Хольма берут от костра. Пока он горит, котелок то полон, то пуст. Миска даёт на минуту слабое действие, и не всегда хорошее; на «Послушнике» плохого не бывает.
// Дрова Йорна: сухие стоят дорого, кроме самой первой вязанки, зато только ими и можно разжечь погасший костёр.
// Праздник: пока горит печать, все, кому не стоять у прилавка, собираются у огня, на ели горит звезда, а от неё гирлянды и свечи по всему Хольму.
// Под елью лежат подарки, а у частокола стоят ракеты Фенрика.
import { Kit, M } from '../gfx/kit.js';
import { LAYER as L } from '../world/themes.js';
import { meshOf } from '../world/objects.js';
import { HERO as CL, FOE as GLAD } from '../gfx/clips.js';
import { GATE } from '../world/town.js';
import { FADE, REACH, ROCKETS, RUN } from '../world/feast.js';
import { SALUTE } from './salute.js';
import { TAU, rnd, lerp, hyp, damp, clamp, smooth } from '../core/util.js';
import { _t } from '../lang.js';

const FX = 23, FZ = 23;
/** Сколько секунд действует миска; pause — сколько ждать следующего котелка, stay — сколько он стоит полный; lucky — как часто хороший суп выходит особенно удачным: вдвое сильнее или вдвое дольше. */
export const SOUP = { t: 60, first: [20, 90], pause: [480, 720], stay: [300, 480], lucky: .16 };
/** w — как часто попадается; up — на сколько меняется свойство героя (heal — доля здоровья в секунду). */
export const SOUPS = [
  { id: 'rich', w: 13, name: _t('Наваристый суп'), say: k => _t`Урон выше на ${8 * k}%`, up: { dmg: .08 } },
  { id: 'pepper', w: 13, name: _t('Суп с перцем'), say: k => _t`Бег быстрее на ${8 * k}%`, up: { ms: .08 } },
  { id: 'thick', w: 13, name: _t('Густой суп'), say: k => _t`Удары по вам слабее на ${8 * k}%`, up: { hurt: -.08 } },
  { id: 'herbs', w: 13, name: _t('Суп с травами'), say: k => _t`Раны затягиваются: ${k}% здоровья в секунду`, up: { heal: .01 } },
  { id: 'coin', w: 13, name: _t('Суп с монеткой на дне'), say: k => _t`Золота падает на ${30 * k}% больше`, up: { gold: .30 } },
  { id: 'salt', w: 9, bad: 1, name: _t('Пересоленный суп'), say: () => _t('Бег медленнее на 8%'), up: { ms: -.08 } },
  { id: 'burnt', w: 9, bad: 1, name: _t('Пригоревший суп'), say: () => _t('Урон ниже на 6%'), up: { dmg: -.06 } },
  { id: 'thin', w: 9, bad: 1, name: _t('Пустая похлёбка'), say: () => _t('Ярость копится на 15% медленнее'), up: { rage: -.15 } },
  { id: 'stale', w: 8, bad: 1, name: _t('Вчерашний суп'), say: () => _t('Удары по вам сильнее на 6%'), up: { hurt: .06 } },
];
/** Миска: что в ней, на сколько хватит и во сколько раз меняется каждое свойство. */
export function bowl(S, luck = '') { const k = luck === 'strong' ? 2 : 1, b = { id: S.id, bad: S.bad, luck, t: SOUP.t * (luck === 'long' ? 2 : 1), name: S.name + (luck === 'strong' ? _t(', самая гуща') : luck === 'long' ? _t(', двойная порция') : ''), text: S.say(k) }; for (const q in S.up) b[q] = q === 'heal' ? S.up[q] * k : 1 + S.up[q] * k; return b; }
const ATE = { good: [_t('На здоровье!'), _t('Ешьте, ешьте.'), _t('Вот, другое дело!')], luck: [_t('Ух, удался сегодня!'), _t('Это со дна, самое вкусное!')], bad: [_t('Ой. Ну, какой вышел.'), _t('Зато горячий!'), _t('Дети тоже не доели…')] };

const CHEER = [_t('Печать!'), _t('Держится!'), _t('Горит, горит!'), _t('Живём!'), _t('Слышите? Тихо!'), _t('Вот это по-нашему!'), _t('Сегодня спим спокойно!')];

let logs = null;
/** Вязанка: несколько поленьев, пока она летит в костёр. */
const bundle = () => { if (logs) return logs; const k = new Kit(0); for (const [x, y, r] of [[-.10, 0, .1], [.10, 0, -.12], [0, .15, .05]]) k.with([x, y, 0, r, Math.PI / 2], q => q.with([0, -.34, 0], p => { p.lathe([[.075, 0], [.075, .68]], 8, M(L.bark, { over: 0, uv: 1, c: [.95, .80, .66] })); for (const e of [0, .68]) p.with([0, e, 0, 0, e ? 0 : Math.PI], u => u.lathe([[.075, 0], [0, .004]], 8, M(L.plaster, { c: [1.05, .78, .46], over: 0, uv: 2 }))); })); return (logs = meshOf(k)); };

export const Hearth = {
  /** Котелок: on — суп готов, t — секунд до следующей перемены. */
  pot() { return this.hero.d.pot ||= { on: 0, t: rnd.range(...SOUP.first) }; },
  updHearth(dt) {
    const d = this.hero.d, P = this.pot(), town = this.mode === 'town';
    if (d.dark) { P.on = 0; P.t = Math.max(P.t, 60); } /* без огня супа не сварить */ else if (P.on) { if (town && (P.t -= dt) <= 0) { P.on = 0; P.t = rnd.range(...SOUP.pause); } } else if ((P.t -= dt) <= 0) { P.on = 1; P.t = rnd.range(...SOUP.stay); if (town && !this.alarm) this.folkSay('marta', _t('Суп готов!')); }
  },
  /** Котелок в городе: суп и пар видны, пока его можно съесть. */
  updPot(P, dt) {
    const p = P.level.pot; if (!p) return; const H = this.hero, on = H ? !!this.pot().on : true; p.soup.visible = on; if (P.potQ) P.potQ.off = !H || !on || !!this.raid;
    if (on && rnd.chance(dt * 5)) this.fx.p({ x: p.x + rnd.range(-.10, .10), y: p.y + .39, z: p.z + rnd.range(-.10, .10), vx: .10, vy: rnd.range(.35, .55), vz: .05, life: 1.7, c: [.62, .58, .56], tile: rnd.int(1, 2), s: .09, s1: .42, add: 0, lit: 1, a: .22, drag: .3, rot: rnd.range(0, 6), spin: rnd.range(-.4, .4) });
  },
  folkSay(id, t) { const f = this.town?.folk?.find(q => q.id === id); if (f?.body && !f.hid && hyp(f.x - this.hero.x, f.z - this.hero.z) < 15) this.ui?.bubble?.(f, t); },
  /** Миска супа. Что в ней, выясняется, только когда съешь. */
  eatSoup() {
    const H = this.hero, P = this.pot(); if (!P.on || H.dead || this.mode !== 'town') return null; const D = rnd.weighted(SOUPS.filter(s => s.id !== P.last && !(s.bad && (this.diff.id === 'easy' || H.d.sealed /* праздничный суп удаётся всегда */))).map(s => [s.w, s])), S = bowl(D, !D.bad && rnd.chance(SOUP.lucky) ? rnd.pick(['strong', 'long']) : ''); P.on = 0; P.t = rnd.range(...SOUP.pause); P.last = S.id;
    H.soup = S; H.buff('soup', S.t); H.recalc(); if (!H.act) H.body?.rig.play(CL.drink, .95, { blend: .16 }); this.audio.play('potion'); this.fx.burst(4, H.x + Math.sin(H.yaw) * .3, 1.4, H.z + Math.cos(H.yaw) * .3, { r: .10, v0: .05, v1: .25, up: .6, life: 1.0, c: [.60, .56, .54], tile: 1, s: .05, s1: .20, add: 0, lit: 1, a: .16, drag: 1 });
    this.after(.75, () => { this.ui?.note(S.name, S.text, S.bad ? 'bad' : 'good'); this.folkSay('marta', rnd.pick(S.bad ? ATE.bad : S.luck ? ATE.luck : ATE.good)); }); this.saveSoon(); return S;
  },

  // ---------- праздник ----------
  /** Печать горит, и на площади тихо. */
  festive() { return !!this.hero?.d.sealed && this.mode === 'town' && !this.raid; },
  /** Звезда на ели горит, пока горит печать. star — свет ещё летит к ней от врат. */
  updStar(P, dt) {
    const S = P.level.star, on = this.hero?.d.sealed && !P.star ? 1 : 0, k = S.k = damp(S.k ?? on, on, on ? 2.2 : 1.1, dt), w = k * (1 + .05 * Math.sin(this.vt * 1.1) + .03 * Math.sin(this.vt * 2.7)); S.shell.visible = k > .01; S.shell.material.color.setScalar(w); S.shell.userData.halo.material.color.setRGB(.62 * w, .43 * w, .17 * w); S.u.value = w; S.l.on = Math.max(.001, k);
    if (k > .6 && rnd.chance(dt * 1.5)) this.fx.p({ x: S.x + rnd.range(-.25, .25), y: S.y + rnd.range(-.2, .1), z: S.z + rnd.range(-.25, .25), vx: .12, vy: -.38, vz: .06, life: rnd.range(2, 3.2), c: [1.7, 1.15, .42], s: .035, s1: .008, tile: 0, sway: .5 });
  },
  /** Наряд площади: от зажжённой звезды бежит волна света, и за ней появляются гирлянды и свечи. Звезда гаснет — свет сбегает к ней обратно, и наряда больше нет. */
  updFeast(P, dt) {
    const F = P.level.feast, S = P.level.star, on = !!this.hero?.d.sealed && !P.star && S.k > .45, fresh = F.w === undefined; if (!fresh && F.w === 0 && !on) return;
    F.w = fresh ? (on ? REACH : 0) : on ? Math.min(REACH, F.w + RUN * dt) : Math.max(0, F.w - FADE * dt); F.uWave.value.z = F.w; F.beads.visible = F.halos.visible = F.w > 0; for (const q of F.lit) q.l.on = Math.max(.001, smooth(0, 1.6, F.w - q.d));
    for (const c of F.candles) { const v = F.w > c.d; if (v !== c.m.visible && !fresh) for (const p of c.pts) if (!v) this.fx.p({ x: p[0], y: p[1] + .2, z: p[2], vy: .45, life: 1.3, c: [.30, .31, .38], a: .30, s: .07, s1: .30, tile: 1, sway: .3 }); else this.fx.burst(5, p[0], p[1] + .15, p[2], { r: .05, v0: .15, v1: .6, up: .9, life: .9, c: [1.9, 1.15, .42], s: .04, s1: .006, tile: [0, 6], drag: 1.5 }); c.m.visible = v; }
    this.setOut(F, on && F.w > 2, fresh, dt);
  },
  /** Подарки и ящик с ракетами: появляются с праздником, исчезают вместе с ним. Пока на их месте кто-то стоит, ждут. */
  setOut(F, on, now, dt) {
    const g = this.town.grid, spots = [[F.gifts, F.giftAt.x, F.giftAt.z, F.giftAt.r], [F.stand, ROCKETS.x, ROCKETS.z, .50]], free = (x, z, r) => [this.hero, ...this.town.folk].every(q => !q || q.hid || hyp(q.x - x, q.z - z) > r + .5);
    if (!on) { if (F.block) { F.block.forEach(b => b && g.removeBlocker(b)); F.block = null; } F.up = null; F.rest = 0; for (const [m] of spots) m.visible = false; return; }
    F.block ||= [null, null]; if (!F.up) { F.up = [now ? 1 : 0, now ? 1 : 0]; this.loadRockets(F); } spots.forEach(([m, x, z, r], i) => {
      if (!F.block[i]) { if (!now && !free(x, z, r)) return; F.block[i] = g.addBlocker(x, z, r); m.visible = true; if (!now) this.fx.burst(14, x, .3, z, { r: .4, v0: .3, v1: 1.6, up: 1.2, life: 1.0, c: [2.0, 1.35, .50], s: .055, s1: .008, tile: [0, 6], drag: 1.4 }); }
      const t = F.up[i] = Math.min(1, F.up[i] + dt * 2.2), k = 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2; m.scale.set(.86 + .14 * k, Math.max(.02, k), .86 + .14 * k);
    });
    if (F.rest > 0 && (F.rest -= dt) <= 0) { F.rest = 0; this.loadRockets(F); } const H = this.hero, d = H.d; if (d.salute !== d.seals && F.up[1] === 1 && !F.rest && this.festive() && !H.dead && hyp(H.x - ROCKETS.x, H.z - ROCKETS.z) < SALUTE.see) { const first = !d.salute; d.salute = d.seals; this.salute(first); }
  },
  /** От печати отрывается огонёк, летит через площадь и зажигает звезду. */
  lightStar() {
    const P = this.town, S = P.level.star, fx = this.fx, a = { x: GATE.x + .5, y: 2.4, z: GATE.z + .5 }, cold = [.55, 1.35, 1.9], warm = [2.3, 1.55, .55]; P.star = 1; let puff = 0;
    this.after(.45, () => { this.audio.play('orb', { x: a.x, z: a.z }); this.ghosts.push({ t: 0, dur: 1.7, up: (dt, q) => {
      const u = q.t / q.dur, k = u * u * (3 - 2 * u), x = lerp(a.x, S.x, k), z = lerp(a.z, S.z, k), y = lerp(a.y, S.y, k) + Math.sin(k * Math.PI) * 1.5, c = cold.map((v, i) => lerp(v, warm[i], k)); fx.p({ x, y, z, life: .10, c, a: .95, s: .30, s1: .22, tile: 6 }); fx.p({ x, y, z, life: .10, c, a: .5, s: .55, s1: .45, tile: 0 }); this.gfx.lf.add(x, Math.min(2, y), z, 4.5, c, .55);
      for (puff += dt * 55; puff > 1; puff--) fx.p({ x: x + rnd.range(-.07, .07), y: y + rnd.range(-.07, .07), z: z + rnd.range(-.07, .07), vx: rnd.range(-.25, .25), vy: rnd.range(-.35, .1), vz: rnd.range(-.25, .25), life: rnd.range(.6, 1.3), c, s: .07, s1: .01, tile: rnd.chance(.3) ? 6 : 0 });
    }, end: () => { P.star = 0; this.audio.play('star', { x: S.x, z: S.z }); fx.burst(30, S.x, S.y, S.z, { r: .15, v0: .4, v1: 2.4, life: 1.4, c: warm, s: .07, s1: .01, tile: [0, 6], drag: 1.5 }); fx.p({ x: S.x, y: S.y, z: S.z, life: .5, c: warm, a: .8, s: .3, s1: 1.5, tile: 6 }); this.flash(S.x, S.z, [1.5, 1.05, .45], 9, 1.6, 1.1); this.after(.5, () => this.folkSay('marta', _t('Глядите, звезда!'))); } }); });
  },
  /** Печать легла: Йорн отдаёт сухие дрова, если костёр погас, у Марты готов суп, а все, кто видит врата, радуются по очереди. */
  feast(cold) {
    this.lightStar();
    const P = this.pot(); P.on = 1; P.t = rnd.range(...SOUP.stay); if (cold) this.after(1.5, () => { this.blaze(); this.ui?.note(_t('Костёр снова горит'), _t('Йорн принёс сухих дров и денег не взял'), 'good'); }); else this.after(1.5, () => { this.town.boost = .7; });
    const L = rnd.shuffle(this.town.folk.filter(f => !f.hid)), S = rnd.shuffle([...CHEER]); L.forEach((f, i) => this.after(.7 + i * .55, () => { if (!f.body || !this.festive()) return; this.ui?.bubble?.(f, S[i % S.length]); if (!f.work) f.body.rig.play(GLAD.urge, 1.7, { blend: .22 }); }));
  },

  // ---------- дрова ----------
  /** Дорого, и тем дороже, чем выше уровень: на 5-м 360, на 10-м 1040, на 22-м 3980, на 35-м 9240. */
  woodPrice() { const L = this.hero.level; return Math.max(20, Math.round(4 * L * (1 + .16 * L))) * 10; },
  /** Первая вязанка в жизни героя даром. */
  woodCost() { return this.hero.d.woods ? this.woodPrice() : 0; },
  buyWood() { const H = this.hero, d = H.d, p = this.woodCost(); if (!d.dark || d.logs || H.gold < p) return false; H.gold -= p; d.logs = 1; d.woods = (d.woods || 0) + 1; this.audio.play('ui'); this.ui?.touch('gold'); this.saveSoon(); return true; },
  /** Огонь вспыхнул: столб искр и пар от талого снега. */
  blaze() {
    const fx = this.fx; this.town.boost = .9; this.fireLit(); this.feelCold(); this.hero.recalc(); this.audio.play('boom', { v: .5 }); this.shake(.22); this.flash(FX, FZ, [1.7, .85, .28], 12, 3, 1.0, 1.3);
    fx.burst(60, FX, .6, FZ, { r: .4, v0: .6, v1: 3.6, up: 1.5, life: 1.5, c: [2.0, .85, .20], c1: [1.1, .20, .03], s: .08, s1: .01, tile: [0, 4], drag: 1.2 }); fx.burst(10, FX, .5, FZ, { r: .5, v0: .3, v1: 1.0, up: 1.2, life: 1.8, c: [.30, .28, .32], tile: [1, 2], s: .25, s1: 1.0, add: 0, lit: 0, a: .3, drag: .8 }); this.ui?.touch('all');
  },
  /** Сухие дрова занимаются сразу. */
  kindle() {
    const H = this.hero, d = H.d, P = this.town, fx = this.fx; if (!d.dark || !d.logs || this.lighting || this.sealing) return; this.lighting = P.fireQ.off = true; H.start({ id: 'seal', clip: CL.cast, dur: 1.1, po: {}, face: Math.atan2(FX - H.x, FZ - H.z) }); this.audio.play('swing', { v: .5 });
    const x0 = H.x, z0 = H.z, m = bundle(); m.rotation.set(0, Math.atan2(FX - x0, FZ - z0) + 1.2, 0); m.position.set(x0, 1.2, z0); this.gfx.scene.add(m); this.ghosts.push({ t: 0, dur: .75, up: (dt, q) => { const k = q.t / q.dur; m.position.set(lerp(x0, FX, k), 1.15 + Math.sin(k * Math.PI) * 1.0 - k * .85, lerp(z0, FZ, k)); m.rotation.x += dt * 4; }, end: () => {
      this.gfx.scene.remove(m); this.lighting = false; if (!d.dark) return; d.logs = d.dark = d.warm = 0; delete d.siege; this.blaze(); this.saveSoon(); this.ui?.note(_t('Костёр снова горит'), _t('Сухие дрова занялись от углей'), 'good'); this.after(1.2, () => this.folkSay('jorn', _t('Занялось! Не зря колол.')));
    } });
  },
};
