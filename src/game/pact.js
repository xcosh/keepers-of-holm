// Уговор с вратами: кристаллы, печать и пути вниз. Только правила, без картинки и звука: так их можно проверить во всех порядках действий.
// d — герой (crystals, sealed…), r — его поход.
export const FLOORS = 4, NEED = 6; // три яруса и чертог; у врат шесть камней, больше шести кристаллов в Хольме не бывает

/** Сколько кристаллов на ярусе: по одному, а великий в чертоге стоит трёх. */
export const worth = n => (n === FLOORS ? 3 : 1);
/** Поход. far — докуда дошли; took — кристалл отсюда взят; bag — герой его несёт; way — путь с этого яруса вниз открыт; ward — стражи прибавилось; lv — уровень при первой встрече; again — сколько раз ярус сложился заново; fell, falls — гибели в чертоге и на ярусах; sec — взятые тайники; got — что на ярусе уже обобрано, первым стоит, который это раз он сложился; slain — хозяин чертога повержен; shards — донесено за поход. */
export const RUN0 = () => ({ far: 0, took: {}, way: {}, bag: {}, ward: {}, lv: {}, again: {}, falls: {}, sec: {}, got: {}, fell: 0, slain: 0, shards: 0 });

/** Сколько кристаллов герой несёт, но ещё не донёс до Хольма. */
export const carried = r => { let n = 0; for (const k in r?.bag || {}) n += r.bag[k]; return n; };
/** Сколько кристаллов этого похода лежит на камнях. Других там и не бывает: пока шести нет, поход продолжается, а печать забирает всё. */
export const home = r => { let n = 0; for (let k = 1; k <= FLOORS; k++) if (r?.took[k] && !r.bag[k]) n += worth(k); return n; };
/** Сколько ещё нужно до шести, если считать и те, что в руках. 0 — поход окончен, осталась печать. */
export const lack = (d, r) => Math.max(0, NEED - d.crystals - carried(r));
/** Сколько кристаллов ещё держит дверь чертога: он заперт, пока все три кристалла ярусов не лягут на камни в Хольме. Те, что герой ещё несёт, дверь держат. Когда хозяин повержен, держать за ней некого. */
export const bolts = r => { let n = 0; if (r && !r.slain) for (let k = 1; k < FLOORS; k++) if (!r.took[k] || r.bag[k]) n++; return n; };
/** До какого яруса из Хольма можно дойти: путь открывает только найденный спуск, а в чертог ещё и донесённые кристаллы. Пустой чертог, откуда великий уже взят, больше не ждёт. */
export const reach = r => { let n = 1; while (r && n < FLOORS && r.way[n]) n++; return n === FLOORS && (bolts(r) || r.took[FLOORS]) ? n - 1 : n; };
/** Куда врата ведут сами: туда, докуда дошёл поход, а если дальше только запертый или пустой чертог — на верхний ярус, где кристалл ещё лежит. */
export const frontier = r => { const n = reach(r); if (r && n === FLOORS - 1 && r.way[n]) for (let k = 1; k < FLOORS; k++) if (!r.took[k]) return k; return n; };
/** Что с вратами: sealed — горит печать, ripe — кристаллов хватает и вниз больше незачем, open — можно спускаться. */
export const door = d => (d.sealed ? 'sealed' : d.crystals >= NEED ? 'ripe' : 'open');

/** Герой ступил на ярус n. Пришёл сверху по лестнице — значит, путь найден, даже если лампы он не зажигал. */
export function enter(r, n) { r.begun = true; r.far = Math.max(r.far, n); for (let k = 1; k < n; k++) r.way[k] = 1; }
/** Взять кристалл яруса n. Возвращает, сколько взято; 0 — он уже взят. */
export function take(r, n) { if (r.took[n]) return 0; r.took[n] = 1; r.bag[n] = worth(n); return r.bag[n]; }
/** Донёс до Хольма. Возвращает, сколько легло на камни. */
export function bank(d, r) { const n = Math.min(carried(r), NEED - d.crystals); for (const k in r.bag) { r.shards += r.bag[k]; delete r.ward[k]; } r.bag = {}; d.crystals += n; return n; }
/** Пал, не донеся: кристаллы снова на своих местах, на ярусах прибавилось стражи. list — какие это ярусы, places — сколько их, guarded — на скольких теперь стража. */
export function lose(r) { const L = Object.keys(r.bag), G = L.filter(k => +k < FLOORS); if (!L.length) return null; for (const k of L) r.took[k] = 0; for (const k of G) r.ward[k] = 1; r.bag = {}; return { list: L.map(Number), places: L.length, guarded: G.length }; }
/** Страницу закрыли посреди боя: кристаллы остались внизу, но стражи не прибавится. */
export function drop(r) { r.left = carried(r); for (const k in r.bag) r.took[k] = 0; r.bag = {}; }
/** До какого кристалла мёртвые могут дотянуться: на камнях лежит кристалл с яруса. 0 — такого нет. Великого им не поднять, поэтому шесть в походе набираются всегда. */
export const prey = r => { for (let k = FLOORS - 1; k > 0; k--) if (r?.took[k] && !r.bag[k]) return k; return 0; };
/** Натиск проигран: мёртвые уносят один кристалл, и он снова лежит на своём ярусе n под усиленной стражей. shut — чертог из-за этого снова закрылся. */
export function steal(d, r) { const n = prey(r); if (!n) return null; const was = bolts(r); d.crystals--; r.took[n] = 0; r.ward[n] = 1; r.shards = Math.max(0, r.shards - 1); return { n, shut: !was && bolts(r) && r.way[FLOORS - 1] ? 1 : 0 }; }
/** Печать, полная или на одну ночь, забирает всё, что лежит на камнях. */
export function burn(d) { const n = d.crystals; d.crystals = 0; return n; }

/** Сохранения прежних сборок: поля, которых тогда не было; куда герой уже мог попасть, туда путь открыт. */
export function mendRun(r, d) {
  if (!r) return r; const Z = RUN0(), ways = !r.way;
  if (r.far === undefined && r.begun) { const f = Math.min(FLOORS, r.floor); r.took = {}; for (let n = 1; n <= Math.min(f, r.shards); n++) r.took[n] = 1; r.far = f && !r.took[f] ? f + 1 : f; r.fell = r.far >= FLOORS - 1 ? Math.min(2, d.deaths || 0) : 0; } // самые первые
  for (const k in Z) r[k] ??= Z[k]; if (ways) for (let n = 1; n < (r.took[r.far] && r.far < FLOORS ? r.far + 1 : r.far); n++) r.way[n] = 1; delete r.lock; /* прежде кое-кого дверь чертога пускала и без кристаллов */ return r;
}
/** Счёт кристаллов в сохранениях прежних сборок: на камнях должно лежать ровно то, что снято в этом походе. Лишние считаем снятыми с ярусов, начиная с верхнего, и путь оттуда вниз найденным; чего не хватает, то снова лежит внизу. Набранные шесть не трогаем: им осталась печать. */
export function mendCount(d, r) {
  d.crystals = Math.max(0, Math.min(NEED, Math.floor(d.crystals) || 0)); if (!r || d.crystals >= NEED) return;
  if (d.crystals > (home(r) ? 4 : 3) && !r.took[FLOORS]) { r.took[FLOORS] = r.slain = r.begun = 1; r.far = FLOORS; for (let q = 1; q < FLOORS; q++) r.way[q] = 1; } /* столько без великого не набрать: значит, он уже на камнях */ let x = d.crystals - home(r);
  for (let k = 1; k < FLOORS && x > 0; k++) if (!r.took[k]) { r.took[k] = r.begun = 1; r.far = Math.max(r.far, k); for (let q = 1; q <= k; q++) r.way[q] = 1; x--; }
  for (let k = FLOORS - 1; k > 0 && x < 0; k--) if (r.took[k] && !r.bag[k]) { r.took[k] = 0; x++; }
  d.crystals = home(r);
}
