// Предметы: выпадение, свойства, имена, цена. И сводка характеристик героя.
import { GRADES, BASES, AFFIX, TAILS, SUFFIX, LEGEND, STARS, SLOT_ORDER, SERIES, HITK, GROW, SWIFT, OATH, powHP, powDM, CAP } from './data.js';
import { RNG, clamp, thou } from '../core/util.js';
import { _t, _k, RUS, mid, point } from '../lang.js';

let uid = Date.now() % 1e9;
export const newId = () => ++uid;
export const CRIT = .75, RES = .6, DODGE = .35, CDR = .45; // выше этих пределов свойства не растут
const ARM = { helm: 9, chest: 16, gloves: 6, boots: 6 };
/** Внешний вид вещи: 0 кожа, 1 кольчуга, 2 латы, 3 узорные латы. */
const tierOf = (g, L) => Math.min(3, g >= 4 ? 3 : g === 3 ? 2 + (L > 12) : g === 2 ? 1 + (L > 9) + (L > 20) : (L > 5) + (L > 13) + (L > 23));

/** Уровень находки: от героя не дальше двух уровней в обе стороны, середина чаще краёв. Уровень врагов тут ни при чём: после нескольких печатей они всегда сильнее героя, и надеть было бы нечего. */
export const dropLevel = (rng, level) => clamp(Math.min(level, CAP) + rng.int(0, 2) - rng.int(0, 2), 1, CAP);
/** Дорос ли герой до вещи. */
export const canWear = (h, it) => it.L <= h.level;

/** Разряд находки. min и top — не хуже и не лучше какого, bonus — во сколько раз чаще редкие и лучше, up — шанс, что выпадет на разряд выше. */
export function rollGrade(rng, { mf = 0, min = 0, top = 4, bonus = 1, up = 0 } = {}) {
  const k = (1 + mf / 100) * bonus, w = [[60, 0], [30, 1], [4.6 * k, 2], [.70 * k, 3], [.09 * k, 4]].filter(e => e[1] >= min && e[1] <= top), g = rng.weighted(w); return g < top && up && rng.chance(up) ? g + 1 : g;
}
export function rollAffix(rng, slot, L, g, used) {
  const L1 = Object.entries(AFFIX).filter(([k, a]) => a.s.includes(slot) && !used.has(k) && !(a.el && [...used].some(u => AFFIX[u].el))); if (!L1.length) return null;
  const [k, a] = rng.weighted(L1.map(e => [e[1].w, e])); used.add(k); const q = clamp(rng.range(.10, .78) + g * .06 + (rng.chance(.12) ? .2 : 0)); let v = a.r[0] + (a.r[1] - a.r[0]) * q; if (a.g) v = GROW[a.g](v, L, q);
  return { k, v: a.d ? Math.max(.1, Math.round(v * 10) / 10) : Math.max(1, Math.round(v)), q: Math.round(q * 100) };
}
export function makeItem(rng, { L = 1, slot, grade, power, mf = 0, min = 0, top = 4, bonus = 1, up = 0 } = {}) {
  L = Math.min(L, CAP); slot = slot || rng.weighted([[1.5, 'weapon'], [1, 'helm'], [1.1, 'chest'], [1, 'gloves'], [1, 'boots'], [.8, 'amulet'], [1.3, 'ring']]); let g = grade ?? rollGrade(rng, { mf, min, top, up, bonus: bonus * (1 + .012 * (L - 1)) }); const seed = Math.floor(rng.next() * 1e6);
  if (power) { g = 4; slot = LEGEND[power].slot; } else if (g === 4) { const o = Object.keys(LEGEND).filter(k => LEGEND[k].slot === slot); power = rng.pick(o); }
  const t = tierOf(g, L), G = GRADES[g], r0 = slot === 'weapon' ? rng.int(0, BASES.weapon.length - 1) : t, base = (power && LEGEND[power].base) ?? r0, B = BASES[slot][Math.min(base, BASES[slot].length - 1)], used = new Set(), it = { id: newId(), slot, base, tier: t, grade: g, L, seed, aff: [] };
  if (slot === 'weapon') { const s = B[2], v = 11 * powHP(L) * G.mul * rng.range(.93, 1.07) / s; it.spd = s; it.dmg = [Math.max(1, Math.round(v * .82)), Math.round(v * 1.18)]; }
  if (ARM[slot]) it.arm = Math.max(1, Math.round(ARM[slot] * powDM(L) * G.mul * rng.range(.92, 1.08)));
  let n = G.aff + (g === 0 ? 0 : g < 4 && rng.chance(.18) ? 1 : 0); if (slot === 'ring' || slot === 'amulet') n = Math.max(1, n); while (n-- > 0) { const a = rollAffix(rng, slot, L, g, used); if (a) it.aff.push(a); }
  if (power) it.power = power; it.el = power ? LEGEND[power].el || null : (it.aff.find(a => AFFIX[a.k].el) || {}).k || null;
  if (!power && it.aff.length > 2) it.sx = TAILS.indexOf(rng.pick(TAILS)); it.name = nameOf(it); if (!RUS) it.en = 1;
  it.price = Math.round((9 + it.aff.length * 2) * G.price * (1 + .11 * (L - 1)) * rng.range(.92, 1.08)); return it;
}
const baseOf = it => BASES[it.slot][Math.min(it.base, BASES[it.slot].length - 1)];
export const kindName = it => baseOf(it)[0];
const OLD = _k('Старый меч');
/** Имя вещи на языке игры: первое свойство, вид и хвост («волчьей тропы»), номер которого вещь помнит. */
export const nameOf = it => { const B = baseOf(it), a = it.aff[0]; return it.power ? LEGEND[it.power].name : it.old ? _t(OLD) : !a ? B[0] : `${AFFIX[a.k].n[B[1]]} ${mid(B[0])}${it.sx >= 0 ? ' ' + SUFFIX[it.sx] : ''}`; };
/** Героя сохранили на одном языке, а открыли на другом: его вещи называются заново. Русское имя вещь хранит и возвращает буква в букву. */
export function rename(o) {
  if (!o || typeof o !== 'object') return; if (!Array.isArray(o.aff) || !o.slot) { for (const k in o) rename(o[k]); return; }
  if (RUS === !o.en) return; if (RUS) { o.name = o.ru || nameOf(o); delete o.en; delete o.ru; return; }
  if (o.sx === undefined) { const i = TAILS.findIndex(s => o.name.endsWith(' ' + s)); if (i >= 0) o.sx = i; } if (o.name === OLD) o.old = 1; o.ru = o.name; o.en = 1; o.name = nameOf(o);
}
export const genOf = it => baseOf(it)[1];
export const slotFits = (it, slot) => it.slot === slot || (it.slot === 'ring' && (slot === 'ring1' || slot === 'ring2'));
/** Во сколько раз покупка дороже продажи: чем выше разряд, тем больше. */
const MARKUP = [8, 9, 12, 15, 18];
export const buyPrice = it => Math.round(it.price * MARKUP[it.grade]);
export const sellPrice = it => Math.max(1, Math.round(it.price));

/** Сводка характеристик: уровень, распределённые очки, вещи, пассивные звёзды. */
export function computeStats(h) {
  const L = h.level, s = { str: h.attr.str, dex: h.attr.dex, vit: h.attr.vit, spi: h.attr.spi, dmg: 0, hp: 0, hpP: 0, arm: 0, crit: 0, critD: 0, as: 0, ms: 0, loh: 0, lok: 0, regen: 0, rage: 0, cdr: 0, skill: 0, elite: 0, res: 0, dodge: 0, thorn: 0, gold: 0, mf: 0, fire: 0, ice: 0, storm: 0 }, P = {};
  let armor = 0, w = null; for (const sl of SLOT_ORDER) { const it = h.gear[sl]; if (!it) continue; if (it.arm) armor += it.arm; if (sl === 'weapon') w = it; for (const a of it.aff) s[a.k] += a.v; if (it.power) P[it.power] = true; }
  for (const k in h.stars) { const st = STARS[k], r = h.stars[k]; if (r && st && st.st) { const o = st.st(r); for (const q in o) s[q] += o[q]; } }
  const wd = w ? w.dmg : [4 * powHP(L) * .6, 6 * powHP(L) * .6], ws = w ? w.spd : 1, o = { raw: s, P, L };
  o.str = s.str; o.dex = s.dex; o.vit = s.vit; o.spi = s.spi; o.maxHp = Math.round((118 * powDM(L) + s.hp) * (1 + .012 * s.vit) * (1 + s.hpP / 100) * (h.d?.warm ? 1.10 : 1) * (1 - (h.cold || 0)) * (h.b?.oath > 0 ? 1 + OATH.hp : 1)); /* тепло костра, озноб без него, дар усыпальницы */
  { const k = (1 + (s.str + s.dmg) / 100) * (1 - (h.cold || 0)) * (h.b?.oath > 0 ? 1 + OATH.dmg : 1); o.lo = wd[0] * k; o.hi = wd[1] * k; } const cr = .05 + (s.crit + .3 * s.dex) / 100; o.crit = Math.min(CRIT, cr); o.critO = Math.max(0, cr - CRIT) * 1.5; o.critD = 1.6 + s.critD / 100 + o.critO; /* шанс сверх предела делает криты сильнее */
  o.as = ws * (1 + (s.as + .3 * s.dex) / 100); o.ms = 5.0 * (1 + Math.min(40, s.ms) / 100); o.armor = armor * (1 + s.arm / 100); o.red = o.armor / (o.armor + 62 * powDM(L)); o.res = Math.min(RES, s.res / 100); o.dodge = Math.min(DODGE, s.dodge / 100);
  o.skill = 1 + (s.skill + 1.2 * s.spi) / 100; o.rage = 1 + (s.rage + .6 * s.spi) / 100; o.cdr = 1 - Math.min(CDR, s.cdr / 100); o.elite = 1 + s.elite / 100; o.loh = s.loh * HITK; o.lok = s.lok; o.regen = s.regen + .25 * powDM(L); o.thorn = s.thorn; o.gold = 1 + s.gold / 100; o.mf = s.mf; o.fire = s.fire / 100; o.ice = s.ice / 100; o.storm = s.storm / 100;
  { const U = h.soup; if (U) { const k = U.dmg || 1; o.lo *= k; o.hi *= k; o.ms *= U.ms || 1; o.rage *= U.rage || 1; o.gold *= U.gold || 1; o.regen += (U.heal || 0) * o.maxHp; } } // суп Марты, см. hearth.js
  o.one = (o.lo + o.hi) / 2 * (1 + o.crit * (o.critD - 1)) * (1 + o.fire + o.ice + o.storm); o.dps = o.one * o.as * SERIES.dmg; o.aps = Math.min(o.as, SWIFT) * SERIES.hits; o.over = Math.max(0, o.as / SWIFT - 1); return o;
}
/** Куда вещь наденется: кольцо — на свободный палец, а если заняты оба, вместо того, которое слабее. Снятое кольцо помнит (back), с какого пальца и ради какого кольца его сняли: пока то на месте, оно просится обратно, и стрелки на нём ровно обратные тем, что были на новом. */
export function slotFor(h, it) { if (it.slot !== 'ring') return it.slot; if (!h.gear.ring1) return 'ring1'; if (!h.gear.ring2) return 'ring2'; const [S, id] = Array.isArray(it.back) ? it.back : []; if (S && h.gear[S]?.id === id) return S; return compare(h, it, 'ring2').score > compare(h, it, 'ring1').score + 1e-9 ? 'ring2' : 'ring1'; }
const P0 = v => `${Math.round(v * 100)}%`, P1 = v => `+${P0(v - 1)}`, N1 = v => point(Math.round(v * 10) / 10), N0 = v => String(Math.round(v));
/** Остальные числа, которые видит игрок: подпись, значение, с какой разницы её замечаем (0 — с десятой доли), запись. */
const SIDE = [[_t('Критический удар'), s => s.crit, .01, P0], [_t('Урон критических ударов'), s => s.critD, .05, v => '×' + N1(v)], [_t('Ударов в секунду'), s => s.aps, .05, N1], [_t('Урон навыков'), s => s.skill, .01, P1], [_t('Скорость бега'), s => s.ms / 5, .01, P1], [_t('Сокращение перезарядки'), s => 1 - s.cdr, .01, P0], [_t('Защита от стихий'), s => s.res, .01, P0], [_t('Уклонение'), s => s.dodge, .01, P0], [_t('Набор ярости'), s => s.rage, .03, P1], [_t('Здоровье за удар'), s => s.loh, 0, N1], [_t('Здоровье за убийство'), s => s.lok, 0, N0], [_t('Здоровье в секунду'), s => s.regen, 0, N1], [_t('Урон по вожакам и боссам'), s => s.elite, .02, P1], [_t('Урон шипов'), s => s.thorn, 0, N0], [_t('Золото'), s => s.gold, .03, P1], [_t('Шанс редкой находки'), s => s.mf / 100, .03, v => '+' + P0(v)]];
/** Чем ещё отличается герой с новой вещью: [подпись, было, стало, стало лучше]. */
export const sides = c => SIDE.flatMap(([n, f, e, w]) => { const x = f(c.a), y = f(c.b); return Math.abs(y - x) < (e || Math.max(.05, .1 * Math.max(x, y))) - 1e-9 ? [] : [[n, w(x), w(y), y > x]]; });
/** Легендарные свойства, которых не станет вместе со старой вещью. */
export const lost = c => Object.keys(c.a.P).filter(p => !c.b.P[p]);
/** И те, которые вместе с новой появятся. */
export const won = c => Object.keys(c.b.P).filter(p => !c.a.P[p]);
/** На сколько изменилось число, в долях большего из двух: при обратном обмене меняется только знак. */
const rel = (x, y) => { const m = Math.max(x, y); return m > 0 ? (y - x) / m : 0; };
/** Всё, что изменится у героя с новой вещью: [подпись, было, стало, стало лучше]. Это и строки подсказки, и основа стрелок, поэтому они не могут разойтись, а при обратном обмене переворачиваются. */
export function rows(c) {
  const { a, b } = c, R = [], big = k => Math.abs(k) >= .005, span = s => `${Math.round(s.lo)}–${Math.round(s.hi)}`, add = (n, x, y, k) => { if (x !== y) R.push([n, x, y, k > 0]); };
  const d = rel(a.dps, b.dps), h = rel(a.lo + a.hi, b.lo + b.hi), k = rel(a.one * a.skill, b.one * b.skill), hp = rel(a.maxHp, b.maxHp), ar = rel(a.armor, b.armor);
  if (big(d)) add(_t('Урон в секунду'), thou(a.dps), thou(b.dps), d); if (big(h) && !(big(d) && h > 0 === d > 0)) add(_t('Урон'), span(a), span(b), h); /* бьёт быстрее, но слабее, или наоборот */
  if (big(k) && big(k - d)) add(_t('Навыки'), '', _t`на ${Math.max(1, Math.abs(Math.round(c.skl * 100)))}% ${k > 0 ? _t('сильнее') : _t('слабее')}`, k); if (big(hp)) add(_t('Здоровье'), thou(a.maxHp), thou(b.maxHp), hp); if (big(ar)) add(_t('Броня'), thou(a.armor), thou(b.armor), ar);
  for (const r of sides(c)) if (r[1] !== r[2]) R.push(r); const L = lost(c).length, W = won(c).length; if (L) R.push([W ? _t('Прежнее свойство') : _t('Легендарное свойство'), '', _t('пропадёт'), false]); if (W) R.push([L ? _t('Новое свойство') : _t('Легендарное свойство'), '', _t('появится'), true]); return R;
}
/** Что перевешивает в целом: 1 — вещь лучше, -1 — хуже, 0 — примерно поровну. */
export const tilt = c => { const s = Math.log(1 + c.score); return s >= .02 ? 1 : s <= -.02 ? -1 : 0; };
/** Стрелки: 2 — что-то растёт и ничего не падает, -2 — только падает, 0 — разницы не видно. Если одно растёт, а другое падает: 1 и -1 — в целом лучше и хуже, .5 — поровну. */
export const verdict = c => { const R = rows(c), up = R.some(r => r[3]), dn = R.some(r => !r[3]); return up ? (dn ? tilt(c) || .5 : 2) : dn ? -2 : 0; };
/** С чем сравнивать вещь: обычно с одной надетой, а кольцо, когда заняты оба пальца, — с каждым. Первым идёт то место, куда вещь наденется по щелчку. */
export function choices(h, it) { const s = slotFor(h, it), c = compare(h, it, s); return it.slot === 'ring' && h.gear.ring1 && h.gear.ring2 ? [c, compare(h, it, s === 'ring1' ? 'ring2' : 'ring1')] : [c]; }
/** Стоит ли советовать вещь: выигрыш заметен, даже если какая-то мелочь потеряется. */
export const worth = c => { const v = verdict(c); return v === 2 ? c.score >= .03 : v === 1 && c.score >= .05 && !lost(c).length; };
/** Из чего складывается сила героя: удары, навыки, прочность, лечение, бой с вожаками, ярость, перезарядка, бег, добыча, легендарные свойства. Каждое слагаемое — логарифм со своим весом: главное весит больше, мелочь меньше, а при обратном обмене меняется только знак. Свойство навыка, который ещё не открыт, почти ничего не стоит. */
const ln = Math.log, heals = s => s.loh * s.aps + s.regen + .35 * s.lok;
const POWER = [s => ln(s.dps + .5 * s.thorn), s => ln(1 + .5 * (s.skill - 1)), s => .8 * ln(sturdy(s)), s => .8 * ln(1 + 10 * heals(s) / s.maxHp), s => .3 * ln(s.elite), s => .15 * ln(s.rage), s => -.25 * ln(s.cdr), s => .35 * ln(s.ms), s => .08 * ln(s.gold) + .1 * ln(1 + s.mf / 100), (s, h) => Object.keys(s.P).reduce((a, p) => a + (LEGEND[p].sk && !h.stars?.[LEGEND[p].sk] ? .03 : .15), 0)];
/** Сколько урона выдержит герой с учётом брони, уклонения и защиты от стихий. */
const sturdy = s => s.maxHp / (1 - s.red) / (1 - s.dodge) / (1 - s.res * .35);
/** Насколько вещь лучше надетой. score — в целом, по всем свойствам сразу; by — чем именно, слагаемые из POWER. */
export function compare(h, it, slot) {
  slot = slot || slotFor(h, it); const U = h.soup; h.soup = null; /* суп вещам не судья */ const a = computeStats(h), old = h.gear[slot]; h.gear[slot] = it; const b = computeStats(h); h.gear[slot] = old || null; if (!old) delete h.gear[slot]; h.soup = U; const by = POWER.map(q => q(b, h) - q(a, h));
  return { a, b, slot, hit: (b.lo + b.hi) / (a.lo + a.hi) - 1, dps: b.dps / a.dps - 1, skl: b.one * b.skill / (a.one * a.skill) - 1, ehp: sturdy(b) / sturdy(a) - 1, by, score: Math.exp(by.reduce((p, q) => p + q, 0)) - 1 };
}
export function startGear(rng) {
  const w = makeItem(rng, { L: 1, slot: 'weapon', grade: 0 }); w.base = 0; w.spd = 1; w.dmg = [9, 13]; w.old = 1; w.name = nameOf(w); const c = makeItem(rng, { L: 1, slot: 'chest', grade: 0 }), b = makeItem(rng, { L: 1, slot: 'boots', grade: 0 }), g = makeItem(rng, { L: 1, slot: 'gloves', grade: 0 }); return { weapon: w, chest: c, boots: b, gloves: g };
}
export const newRng = () => new RNG();
