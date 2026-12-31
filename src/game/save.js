// Сохранения лежат в браузере. Если хранилище закрыто (частный режим), игра идёт без них.
// Вкладок с игрой может быть несколько: пишет та, где героя взяли последней, остальные её записи не трогают.
const K = 'triablo.v1', OWN = K + '.own', COPY = K + '.b', ME = Math.random().toString(36).slice(2, 10), DEF = { v: 1, heroes: [], last: null, set: {} };
export const SET0 = { quality: 'auto', all: .8, fx: .9, mus: .5, shake: 1, numbers: true, pickup: 1, labels: true, trial: false };
let mem = null, mine = false;
const get = k => { try { const d = JSON.parse(localStorage.getItem(k)); return d && d.v === 1 && Array.isArray(d.heroes) ? d : null; } catch { return null; } };
/** Запись и её копия. О каждом герое верим той, у которой больше номер: вкладка со старой игрой могла закрыться позже новой. */
function read() {
  const a = get(K), b = get(COPY); if (!a || !b) return a || b; const L = a.heroes.slice();
  for (const h of b.heroes) { const i = L.findIndex(q => q.id === h.id); if (i < 0) L.push(h); else if ((h.rev || 0) > (L[i].rev || 0)) L[i] = h; } return { ...a, heroes: L };
}
function write() { const s = JSON.stringify(mem); let ok = false; try { localStorage.setItem(K, s); ok = true; localStorage.setItem(COPY, s); } catch { /* нет доступа или места */ } return ok; }
/** Пока здесь никто не играет, герои каждый раз берутся из хранилища заново. */
export function load() {
  if (!mem) { mem = read() || structuredClone(DEF); mem.set = { ...SET0, ...mem.set }; } else if (!mine) { const s = read(); if (s) { mem.heroes = s.heroes; mem.last = s.last; } } return mem;
}
/** Героя берут в этой вкладке. Отдаёт самую свежую запись о нём. */
export function claim(d) { const m = load(); mine = true; try { localStorage.setItem(OWN, ME); } catch { /* нет доступа */ } return m.heroes.find(h => h.id === d.id) || d; }
/** Героя уже взяли в другой вкладке? */
export function taken() { if (!mine) return false; try { const o = localStorage.getItem(OWN); return !!o && o !== ME; } catch { return false; } }
export function store() { load(); return taken() ? false : write(); }
export function putHero(d) { const m = load(); if (taken()) return false; const i = m.heroes.findIndex(h => h.id === d.id); d.rev = 1 + Math.max(d.rev || 0, i < 0 ? 0 : m.heroes[i].rev || 0); if (i >= 0) m.heroes[i] = d; else m.heroes.push(d); m.last = d.id; return write(); }
export function delHero(id) { const m = load(); if (taken()) return; m.heroes = m.heroes.filter(h => h.id !== id); if (m.last === id) m.last = null; write(); }
export const isOwnKey = k => k === OWN;
/** Даёт ли браузер сохранять. */
export function keeps() { try { localStorage.setItem(K + '.t', '1'); localStorage.removeItem(K + '.t'); return true; } catch { return false; } }
