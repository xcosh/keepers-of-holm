// Что герой успел на каждой сложности. Числа прибавляются только тогда, когда что-то случилось, кадрам это ничего не стоит.
import { DIFF } from './data.js';
import { NEED } from './pact.js';

const NUM = ['t', 'kills', 'elites', 'deaths', 'gold', 'cr', 'lost', 'won', 'fell', 'seals', 'sec'];
const blank = () => ({ ...Object.fromEntries(NUM.map(k => [k, 0])), b: {}, use: {}, hit: 0, by: '' });
/** Столбец нынешней сложности. Герои из прежних сборок приносят в него то, что считалось и раньше. */
export function tallyOf(d) {
  const k = DIFF[d.diff] ? d.diff : 'norm', B = blank(); if (!d.tally) d.tally = d.kills || d.time > 1 ? { [k]: { ...B, t: d.time || 0, kills: d.kills || 0, deaths: d.deaths || 0, seals: d.seals || 0, cr: (d.seals || 0) * NEED + (d.crystals || 0), b: { ...d.bosses } } } : {};
  const q = d.tally[k] ||= blank(); for (const n in B) q[n] ??= B[n]; return q;
}
/** Все сложности вместе: числа складываются, самый сильный удар остаётся один. */
export function tallySum(L) { const s = blank(); for (const q of L) { for (const k of NUM) s[k] += q[k] || 0; for (const g of ['b', 'use']) for (const k in q[g]) s[g][k] = (s[g][k] || 0) + q[g][k]; if (q.hit > s.hit) { s.hit = q.hit; s.by = q.by; } } return s; }
/** Навык, который герой применял чаще всех. */
export const dearest = q => Object.keys(q.use).sort((a, b) => q.use[b] - q.use[a])[0];
/** На каких сложностях герой играл: только им нужны столбцы. */
export const tallyKeys = (T, now) => Object.keys(DIFF).filter(k => T[k] && (T[k] === now || T[k].t > 1 || T[k].kills));
