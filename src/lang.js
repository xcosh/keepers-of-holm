// Язык игры. В коде лежат русские строки, английские — в en.js под теми же строками. Язык узнаётся один раз, при загрузке (index.src.html): чтобы сменить его, страница открывается заново.
import { EN } from './en.js';

export const LANG = globalThis.LANG0 === 'en' ? 'en' : 'ru', RUS = LANG === 'ru';
export const LANGS = { ru: 'Русский', en: 'English' };
/** Чего в словаре не нашлось: в игре такая строка останется русской, а проверка её увидит. */
export const missing = new Set();
const find = k => { const v = EN[k]; if (v === undefined) missing.add(k); return v ?? k; };
/** Перевод с подстановками: {0} — значение, {0|star|stars} — слово по числу. Разбирается один раз на каждый шаблон. */
const parse = s => s.split(/(\{\d+(?:\|[^{}]*)?\})/).map(p => { const m = /^\{(\d+)(?:\|([^|{}]*)\|([^|{}]*))?\}$/.exec(p); return !m ? p : m[2] === undefined ? v => `${v[m[1]]}` : v => (`${v[m[1]]}`.replace(/\D/g, '') === '1' ? m[2] : m[3]); });
const made = new Map();
/** _t('строка') и _t`шаблон ${x}`: по-русски то же самое, по-английски перевод. */
export const _t = RUS
  ? (s, ...v) => { if (typeof s === 'string') return s; let o = s[0]; for (let i = 0; i < v.length; i++) o += `${v[i]}` + s[i + 1]; return o; }
  : (s, ...v) => { if (typeof s === 'string') return find(s); let P = made.get(s); if (!P) made.set(s, P = parse(find(s.reduce((a, q, i) => `${a}{${i - 1}}${q}`)))); let o = ''; for (const p of P) o += typeof p === 'string' ? p : p(v); return o; };
/** Помечает строку для словаря, но не переводит: нужна там, где русская строка служит и ключом. */
export const _k = s => s;
/** Слово по числу: одна звезда, две звезды, пять звёзд; one star, two stars. */
export const many = (n, one, few, lots) => (RUS ? (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : lots) : n === 1 ? one : lots);
/** Дробная черта и разделитель тысяч у каждого языка свои. */
export const point = s => (RUS ? String(s).replace('.', ',') : String(s));
export const GROUP = RUS ? ' ' : ',';
/** Название посреди фразы: по-русски со строчной буквы, по-английски имена остаются с прописной. */
export const mid = s => (RUS ? s.toLowerCase() : s);
/** Новый язык, и страница открывается заново. Если браузер ничего не хранит, язык едет в адресе: ?lang=ru. */
export function setLang(l) {
  let kept = false; try { localStorage.setItem('triablo.lang', l); kept = localStorage.getItem('triablo.lang') === l; } catch { /* хранилище закрыто */ }
  const u = new URL(location.href); if (kept) u.searchParams.delete('lang'); else u.searchParams.set('lang', l); if (u.href === location.href) location.reload(); else location.replace(u.href);
}
