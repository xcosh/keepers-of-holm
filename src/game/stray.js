// Ночные гости. Проигранный натиск не проходит бесследно: мёртвые запомнили дорогу и выползают в город поодиночке.
// Костёр горит — редко и слабые. Костра нет — чаще, сильнее и иногда вдвоём.
// Так продолжается, пока Хольм не отобьёт следующий натиск или на камнях не лягут все шесть кристаллов: они закрывают врата в обе стороны.
import { RNG, rnd, hyp } from '../core/util.js';
import { GATE } from '../world/town.js';
import { THEMES, rollTone } from '../world/themes.js';
import { FOE as CL } from '../gfx/clips.js';
import { ELITE, CAP, chillOf } from './data.js';
import { Foe, foeSoon } from './foe.js';
import { NEED } from './pact.js';
import { _t } from '../lang.js';

/** first, next — секунды до первого и до следующих; max — сколько сразу; hp, dmg — сила; big — доля крупных; lead — доля вожаков; kinds — из скольких видов выбирать. */
export const STRAY = { lit: { first: [45, 90], next: [110, 190], max: 1, hp: .55, dmg: .55, big: 0, lead: 0, kinds: 2 }, dark: { first: [12, 22], next: [32, 55], max: 2, hp: .95, dmg: .85, big: .22, lead: .16, kinds: 3 } };
const CAST = { ossuary: ['skel', 'shield', 'archer', 'brute'], defiled: ['ghoul', 'skel', 'cultist', 'brute'], frozen: ['skel', 'wraith', 'archer', 'brute'] };
const WALK = [[18.5, 18.5], [23.2, 19.6], [26.6, 23.4], [21.6, 26.2], [17.4, 22.0]].map(([x, z]) => ({ x, z })); // куда бредёт мёртвый, если никого не видит
const SEEN = { marta: [_t('Мёртвый! Там, у врат!'), _t('Опять один выбрался!')], jorn: [_t('Глядите, ползёт!'), _t('Из-под снега лезет!')], smith: [_t('Эй, у врат!'), _t('Ещё один!')], alch: [_t('Он… шевелится!'), _t('Живой образец. То есть нет.')], guard: [_t('Вижу его!'), _t('Стой, тварь!')], trainer: [_t('Не зевай!'), _t('Вот тебе и чучело.')], keeper: [_t('Врата не держат…'), _t('Один вырвался.')] };

export const Strays = {
  /** Кто сейчас выползает в город: никто, слабые или сильные. */
  strayKind() { const d = this.hero?.d; return !d?.lost || d.sealed || d.crystals >= NEED /* врата закрыты в обе стороны */ ? null : d.dark ? STRAY.dark : STRAY.lit; },
  /** Без костра герой в Хольме слабее, насколько — решает сложность. Силы пересчитываются на входе, на выходе, когда меняется огонь или сложность. */
  feelCold() { const H = this.hero; if (!H) return; const c = this.place?.kind === 'town' && H.d.dark ? chillOf(this.diff, H.d.dark) : 0; if ((H.cold || 0) === c) return; H.cold = c; H.recalc(); this.ui?.touch('all'); },
  /** Облик у гостей свой: облик натиска меняется каждый раз, пока они ещё могут бродить по площади. */
  strayForms() {
    const P = this.town; if (P.guests) return P.guests; const r = new RNG(), key = r.pick(Object.keys(CAST)), look = { id: 'stray' + r.int(1, 1e6), seed: r.int(1, 1e6), tone: rollTone(r, { T: { tone: THEMES[key].tone } }), minion: CAST[key][0], blood: null }, v = CAST[key].map(() => r.int(0, 1)); P.guests = { types: CAST[key], v, look }; CAST[key].forEach((t, i) => foeSoon(t, v[i], look)); return P.guests;
  },

  updStrays(dt) {
    const S = this.strayKind(), P = this.town, ui = this.ui; let n = 0; for (const f of this.foes) if (f.stray && !f.dead && !f.gone) { n++; this.strayFolk(f); } this.strayN = n;
    if (!S) { P.strayS = null; return; } if (this.alarm || this.sealing || this.busy || this.hero.dead || ui?.covering || ui?.modal) return;
    if (P.strayS !== S) { const t = rnd.range(...S.first); P.strayT = P.strayS && P.strayT < t ? P.strayT : t; P.strayS = S; } this.strayForms(); if (n >= S.max || (P.strayT -= dt) > 0) return; P.strayT = rnd.range(...S.next); this.strayUp(S);
  },
  /** Мёртвый поднимается из-под снега у врат. */
  strayUp(S = this.strayKind() || STRAY.lit) {
    const F = this.strayForms(), big = rnd.chance(S.big), i = big ? 3 : rnd.int(0, S.kinds - 1), c = Math.cos(GATE.a), u = rnd.range(-1.7, 1.7), w = rnd.range(2.4, 3.8), q = this.grid.near(GATE.x + w + c * u, GATE.z + w - c * u, .5, 3); if (!q) return null;
    const lead = !big && rnd.chance(S.lead) ? [rnd.pick(Object.keys(ELITE).filter(k => k !== 'call'))] /* подмогу в город не зовут */ : null, pack = { list: [], route: WALK, ri: 0 }, f = new Foe(this, F.types[i], { x: q.x, z: q.z, L: Math.min(CAP, this.hero.level), v: F.v[i], pack, yaw: GATE.a, state: 'tomb', hpK: S.hp * (lead ? .6 : 1), dmgK: S.dmg, elite: lead }); f.stray = true; f.lk = F.look; f.xp *= .6; f.seen = this.t; pack.list.push(f); this.foes.push(f); this.live.push(f); this.strayN++;
    this.audio.play('gate', { x: GATE.x, z: GATE.z, v: .35 }); this.flash(GATE.x + 1, GATE.z + 1, [.3, .9, 1.3], 8, 1.4, .9); this.fx.burst(12, q.x, .1, q.z, { r: .45, v0: .3, v1: 1.1, up: 1.1, life: .9, c: [.80, .86, .96], tile: 1, s: .16, s1: .5, add: 0, lit: 1, a: .55, drag: 2 }); this.after(.45, () => { if (!f.gone && !f.dead) f.alarm('pack'); });
    const O = this.town.folk.filter(o => o.body && !o.hid && hyp(o.x - q.x, o.z - q.z) < 17).sort((a, b) => hyp(a.x - q.x, a.z - q.z) - hyp(b.x - q.x, b.z - q.z))[0]; if (O) this.after(1.1, () => { if (O.body && !f.dead && !f.gone) this.ui?.bubble?.(O, rnd.pick(SEEN[O.id])); }); return f;
  },
  /** Жители замирают и смотрят на мёртвого, а Отто не стоит без дела: кто проходит мимо, получает мечом. */
  strayFolk(f) { // жители оборачиваются на шум; Отто идёт навстречу сам, см. watch.js
    if (f.state !== 'fight' && f.state !== 'patrol') return; for (const o of this.town.folk) if (o.id !== 'guard' && o.body && !o.hid && hyp(f.x - o.x, f.z - o.z) < 7.5) o.face = { yaw: Math.atan2(f.x - o.x, f.z - o.z), t: .5 };
  },
  /** Один из гостей рядом и нападает: не до разговоров. */
  strayNear(r = 12) { return this.strayN > 0 && !this.raid && this.foes.some(f => f.stray && !f.dead && !f.gone && f.state === 'fight' && f.dist < r); },
  /** Свет печати сметает всех, кто успел выбраться. */
  strayOff() { for (const f of this.foes) if (f.stray && !f.dead) { if (f.body) this.fx.burst(18, f.x, .9, f.z, { r: .3, v0: .3, v1: 1.6, up: .6, life: 1.1, c: [.4, 1.2, 1.7], s: .08, s1: .01, tile: [0, 6], drag: 1.4 }); f.cancel(); f.hide(); f.gone = true; } this.strayN = 0; },
};
