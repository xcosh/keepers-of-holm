// Тревога. Два правила, которые должны быть видны игроку, а не случаться сами собой.
// 1. Натиск созрел: как бы герой ни попал в Хольм (порталом, на носилках, после загрузки), бьёт колокол и идёт отсчёт.
// 2. Портал и лестница закрыты, пока по герою бьют. С кристаллом не уйти, пока за героем гонятся.
// И выход для того, кто застрял: «Освободиться» в меню.
import { rnd } from '../core/util.js';
import { GATE } from '../world/town.js';
import { foeSoon, foeQueued } from './foe.js';
import { GROWL } from './horde.js';
import { _t } from '../lang.js';

export const MUSTER = 30, LOCK = 4, FREE = 10; // секунд на сборы; секунд без ударов, после которых пускают портал и лестница; секунд, чтобы освободиться
const CRY = { marta: [_t('Дети, в дом!'), _t('Закрывайте ставни!')], jorn: [_t('Дров побольше в костёр!'), _t('Идут…')], smith: [_t('Клинки к бою!'), _t('Опять по нашу душу.')], alch: [_t('Записываю: колокол, снова.'), _t('Прячу склянки!')], keeper: [_t('Держитесь у огня.'), _t('Я слышу их.')], guard: [_t('К оружию!'), _t('Все к костру!')], trainer: [_t('Стойку!'), _t('Меч к бою!')] };
const BLIND = { jorn: [_t('Идут…'), _t('И огня нет, как назло…')], keeper: [_t('Я слышу их.'), _t('Держитесь вместе.')], guard: [_t('К оружию!'), _t('Ко мне, спиной к стене!')] }; // то же без костра

export const Alarm = {
  // ---------- портал ----------
  /** Сколько секунд портал ещё закрыт: после удара по герою или пока мёртвые идут за кристаллом (heldT). */
  portalWait() { return Math.max(0, this.foughtT === undefined ? 0 : LOCK - (this.t - this.foughtT), (this.heldT || 0) - this.t); },
  /** Сколько мёртвых гонится за кристаллом. Погоня начинается ближе шестнадцати метров, а отстаёт за тридцать или когда потеряла след: оторвавшись, герой успевает открыть портал и войти. */
  chasers() {
    if (this.mode !== 'dungeon' || !this.carried()) return 0; if (this.t < this.chaseT) return this.chaseN; this.chaseT = this.t + .2; let n = 0; const g = this.grid;
    for (const f of this.foes) { const R = f.hunt ? 30 : 16; f.hunt = f.state === 'fight' && !f.dead && !f.gone && !f.boss && !f.dummy && ((f.see && f.dist < R) || (g.fdAt(f.x, f.z) < R * 10 && this.t - f.seen < 9 /* давно потерял героя — уже не гонится */)); if (f.hunt) n++; } return (this.chaseN = n);
  },
  /** Герой посреди боя: его недавно били, за ним гонятся или хозяин чертога ещё жив. */
  inFight() { const b = this.boss; return this.mode === 'dungeon' && (this.portalWait() > 0 || this.chasers() > 0 || !!(b && b.awake && !b.dead)); },
  /** Можно ли сейчас уйти порталом или по лестнице. Если нет, герой сам говорит почему. */
  mayLeave() {
    const held = Math.max(0, (this.heldT || 0) - this.t), w = this.portalWait(), n = this.chasers(); if (w <= 0 && !n) return true;
    this.hero.nope(held > 0 ? _t('мёртвые идут за кристаллом') : n ? _t`с кристаллом не уйти, пока за вами гонятся: ${n}` : _t`пока бьют, не уйти: ещё ${Math.ceil(w)} с`); return false;
  },

  // ---------- «Освободиться» ----------
  /** Герой застрял посреди боя. Десять секунд на месте и без ударов, и звёзды хранителя выносят его в Хольм. Удар начинает отсчёт заново, шаг обрывает. */
  freeSelf() { const H = this.hero; if (this.mode !== 'dungeon' || this.busy || H.dead || this.loose) return; H.goal = null; H.follow = false; H.buf = null; this.loose = { t: FREE, n: 0, f: this.foughtT, a: H.act }; this.audio.play('shrine', { x: H.x, z: H.z, v: .5 }); },
  updFree(dt) {
    const L = this.loose, H = this.hero; if (!L) return; if (this.mode !== 'dungeon' || this.busy || H.dead) { this.loose = null; return; }
    if (this.foughtT !== L.f) { L.f = this.foughtT; if (L.t < FREE - 1) this.text(H.x, 2.5, H.z, _t('удар сбил отсчёт'), { c: '#ffb59a', s: 16 }); L.t = FREE; L.n = 0; return; }
    if (L.a && H.act === L.a && !H.want) return; /* удар, начатый до паузы, доигрывает, отсчёт его ждёт */ L.a = null;
    if (H.want || H.act) { this.loose = null; this.audio.play('deny'); this.text(H.x, 2.3, H.z, _t`не освободились: ${H.want ? _t('вы сошли с места') : _t('нужно стоять спокойно')}`, { c: '#c9b8a4', s: 15 }); return; }
    const k = 1 - (L.t -= dt) / FREE, n = Math.ceil(L.t), c = [.55, .85, 1.7]; this.gfx.lf.add(H.x, 1.2, H.z, 3 + 2.5 * k, c, .25 + .75 * k);
    if (n > 0 && n !== L.n) { L.n = n; this.text(H.x, 2.35, H.z, String(n), { c: '#d5e6ff', s: 25 }); this.audio.play('knock', { k: n & 1, v: .20 }); this.fx.p({ x: H.x, y: .06, z: H.z, life: .9, c, a: .30 + .35 * k, s: .5, s1: 2.6, tile: 5, mode: 2 }); }
    if (rnd.chance(dt * (8 + 34 * k))) { const a = rnd.range(0, 6.283), r = rnd.range(.25, .75); this.fx.p({ x: H.x + Math.cos(a) * r, y: rnd.range(.05, .6), z: H.z + Math.sin(a) * r, vy: .8 + 1.8 * k, life: rnd.range(.8, 1.3), c, s: rnd.range(.04, .08), s1: .01, tile: rnd.chance(.3) ? 6 : 0, sway: .5 }); } if (L.t <= 0) this.fliedHome();
  },
  /** Кристаллы, которые он нёс, снова на своих местах; стражи не прибавляется: герой не пал. */
  async fliedHome() {
    this.loose = null; const H = this.hero, P = this.place, r = this.run, n = r?.bag && !r.bag[4] ? this.carried() : 0; this.audio.play('holy'); this.flash(H.x, H.z, [.8, 1.1, 1.8], 12, 4, 1, 2); if (n) { this.dropBag(); delete r.left; this.recall(P, true); } await this.toTown(); this.ui?.note(_t('Звёзды вынесли вас в Хольм'), n > 1 ? _t('Кристаллы остались внизу, на своих местах') : n ? _t('Кристалл остался внизу, на своём месте') : '');
  },

  // ---------- натиск ----------
  /** Каждый кадр в городе: шкала полна — бьёт колокол, потом отсчёт. Пока открыто окно, отсчёт стоит. */
  updAlarm(dt) {
    const A = this.alarm, ui = this.ui; if (this.mode !== 'town' || !this.raidDue()) { if (A) { this.alarm = null; this.gateTxt(); this.town.level.gateL.on = 1; } return; }
    if (this.sealing || this.busy || ui?.covering || this.hero.dead) return; if (!A) { this.alarm = { t: MUSTER, wait: .7, rung: false }; this.raidForms(); this.gateTxt(); if (document.hasFocus?.() === false) this.onBlur(); return; }
    this.town.level.gateL.on = 1 + 1.1 * (1 - A.t / MUSTER); if (ui?.modal) return; if (!A.rung) { if ((A.wait -= dt) <= 0) { A.rung = true; this.toll(); } return; }
    const a = Math.ceil(A.t / 7.5), b = Math.ceil((A.t -= dt) / 7.5); if (A.t <= 0) return this.muster(); if (A.t <= GROWL && !A.heard) { A.heard = true; this.audio.play('horde'); } /* когти и шаги слышны ещё до срока, рык — ровно в срок, а мёртвые выходят через три секунды после него */ if (a !== b) { this.shake(.10 + .05 * (4 - b)); this.audio.play('gate', { x: GATE.x, z: GATE.z, v: .5 }); this.flash(GATE.x + 1, GATE.z + 1, [.3, .9, 1.3], 9, 1.6, .9); }
  },
  toll() {
    for (let i = 0; i < 3; i++) this.after(i * 1.7, () => this.audio.play('bell')); this.shake(.25); this.ui?.banner(_t('Натиск начинается'), _t('Мёртвые будут на площади через полминуты')); const F = this.town.folk.filter(f => f.body); rnd.shuffle?.(F); F.slice(0, 3).forEach((f, i) => this.after(1 + i * 1.3, () => this.alarm && this.ui?.bubble?.(f, rnd.pick((this.hero.d.dark && BLIND[f.id]) || CRY[f.id]))));
  },
  /** Встретить мёртвых: по отсчёту или раньше, прямо у врат. */
  muster() { if (this.sealing) return; const A = this.alarm, left = A?.heard ? GROWL - this.audio.ago('horde') : -1, rest = left > -1 ? Math.max(0, left) : -1; /* сколько осталось до рыка, если запись ещё звучит: под окном отсчёт стоит, а запись идёт. Рык отзвучал — прозвучит снова */ this.alarm = null; this.gateTxt(); this.town.level.gateL.on = 1; this.ui?.closeAll(true); this.startRaid(rest); },
  /** Тела натиска лепятся понемногу, пока идёт отсчёт: кадры не проседают. */
  raidForms() { for (const f of this.raidSteps(foeSoon)) f(); },
  /** Облик мёртвого, чьё тело готово. -1 — оба ещё лепятся (отсчёта не стали ждать): пусть выйдет чуть позже, иначе сетка доделывалась бы рывком и кадр замирал. */
  raidForm(kind, R) { const a = [0, 1].filter(v => !foeQueued(kind, v, R.look)); return a.length ? rnd.pick(a) : -1; },
};
