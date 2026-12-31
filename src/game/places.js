// Места: город и ярусы катакомб. Построить, войти, выйти, спуститься глубже, вернуться порталом.
import * as THREE from 'three';
import { U } from '../gfx/shared.js';
import { dropGeo } from '../gfx/body.js';
import { genDungeon } from '../world/dungeon.js';
import { buildDungeon } from '../world/level.js';
import { rollTheme, forgeTheme, applyTheme, rollTone, THEMES, MOTES } from '../world/themes.js';
import { armory } from './bossfx.js';
import { crystalGeo, crystalMaterial, chest, shrine, portalMesh, barrierMesh, meshOf } from '../world/objects.js';
import { FLOOR, LOW } from '../world/grid.js';
import { Kit } from '../gfx/kit.js';
import * as PR from '../world/props.js';
import { foeLook } from './foe.js';
import { populate, cast, RETINUE } from './spawn.js';
import { lureOf } from './deep.js';
import { LOOK } from '../world/look.js';
import { Boss } from './boss.js';
import { BOSSES, GRADES, SHRINES, WATCH, crowdOf, rushOf, foeLead, CAP, TRIAL } from './data.js';
import * as PACT from './pact.js';
import { GATE } from '../world/town.js';
import { willN, willText } from './aid.js';
import { secretKind } from './secret.js';
import { RNG, TAU, clamp, damp, rnd, hyp } from '../core/util.js';
import { _t, RUS } from '../lang.js';

const LV = ['uLvl', 'uLvlRect', 'uWater', 'uMoss', 'uSoil', 'uSeep', 'uWatE', 'uWatK', 'uWet', 'uSnow', 'uOver', 'uOverTint', 'uZone'];
export const snap = () => Object.fromEntries(LV.map(k => { const v = U[k].value; return [k, v?.isTexture ? v : v?.clone ? v.clone() : v]; }));
const restore = s => { for (const k of LV) { const v = s[k]; if (v?.isTexture || !v?.clone) U[k].value = v; else U[k].value.copy(v); } };
export const nap = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); requestAnimationFrame(() => c.port2.postMessage(0)); setTimeout(r, 120); });
const LAIR = { king: ['royal', 'ossuary'], weeper: ['flooded', 'frozen'], colossus: ['fungal', 'defiled'] };
const LAYS = ['halls', 'maze', 'cathedral', 'rings'];
export const { FLOORS, NEED, mendRun, mendCount } = PACT;
const LID = -1.76; // на сколько откинута крышка открытого сундука
/** Натиск: что его двигает. sec — прирост за секунду внизу, это 1% за 25 секунд. */
export const TIDE = { crystal: -12, death: 15, floor: 6, sec: .04 };

/** Каждый пруд действует по-своему: одни помогают, другие берут плату. */
export function poolFor(key, G) {
  const say = p => () => { if (p.said) return; p.said = true; G.ui?.note(p.name, p.text, p.good ? 'good' : p.good === false ? 'bad' : ''); };
  const P = {
    flooded: { name: _t('Живая вода'), text: _t('Лечит, пока вы в ней стоите. Запас на ярус ограничен.'), good: true, left: .8, tick(h, dt) { if (this.left <= 0 || h.hp >= h.s.maxHp) return; const q = Math.min(this.left, .035 * dt); this.left -= q; h.hp = Math.min(h.s.maxHp, h.hp + q * h.s.maxHp); if (rnd.chance(dt * 12)) G.fx.p({ x: h.x + rnd.range(-.5, .5), y: .1, z: h.z + rnd.range(-.5, .5), vy: 1, life: .9, c: [.3, 1.5, .8], s: .05, s1: .01, tile: 0 }); } },
    ossuary: { name: _t('Костяной настой'), text: _t('Клинок злее: +20% к урону, пока вы в воде.'), good: true, dmg: 1.2 },
    defiled: { name: _t('Кровавая купель'), text: _t('Копит ярость, но жжёт: −1,5% здоровья в секунду.'), tick(h, dt) { h.rage = Math.min(100, h.rage + 7 * dt); h.rageT = G.t; if (h.hp > h.s.maxHp * .1) h.hp -= h.s.maxHp * .015 * dt; } },
    frozen: { name: _t('Ледяная вода'), text: _t('Сковывает всех, кто идёт вброд: скорость почти вдвое ниже.'), good: false, slow: .55 },
    fungal: { name: _t('Грибной отвар'), text: _t('Навыки восстанавливаются на 35% быстрее.'), good: true, cdr: 1.35 },
    royal: { name: _t('Освящённая вода'), text: _t('Хранит вас: −15% получаемого урона, а скелетов жжёт светом.'), good: true, guard: .85, holy: true },
    town: { name: _t('Тёплый источник'), text: _t('Раны здесь затягиваются сами, а фляга понемногу наполняется, пока вас не ударят.'), good: true, slow: .85, tick(h, dt) { h.hp = Math.min(h.s.maxHp, h.hp + h.s.maxHp * .12 * dt); G.sipUp(h, dt); } },
  }[key]; P.key = key; P.enter = say(P); return P;
}

/** На сколько уровней хозяин чертога может отстать от того, каким встретился бы герою сейчас. */
const LAG = 3;

export const Places = {
  // ---------- поход ----------
  /** Куда врата ведут сами (frontier) и до какого яруса через них можно спуститься (reach): дальше — только через найденный спуск. */
  frontier(r = this.run) { return PACT.frontier(r); },
  reach(r = this.run) { return PACT.reach(r); },
  /** Сколько кристаллов ещё держит дверь чертога; 0 — открыт. */
  bolts(r = this.run) { return PACT.bolts(r); },
  /** Ярус, который ждёт героя таким, каким он его оставил. Чертог, который успел закрыться, ждёт за дверью. */
  waiting() { const P = this.floor; return P && !(P.n === FLOORS && this.bolts()) ? P : null; },
  /** Дверь чертога не пускает: заперта кристаллами ярусов, или за ней уже пусто. */
  shutLair() { const b = this.bolts(); this.audio.play('deny'); this.ui?.note(b ? _t('Чертог заперт') : _t('В чертоге пусто'), b ? _t`Он откроется, когда все три кристалла с ярусов будут в Хольме. Осталось донести: ${b}` : _t('Великий кристалл вы оттуда уже взяли')); },
  /** Кристалл отсюда взят и путь дальше открыт: в следующий раз ярус сложится заново. Пока хоть чего-то не хватает, лабиринт прежний. */
  isAgain(n, r = this.run) { return !!(r.took[n] && r.way[n]); },
  /** Что сейчас с вратами: raid — за ними уже мёртвые, sealed — горит печать, ripe — кристаллов хватает и вниз больше незачем, open — можно спускаться. */
  doorNow() { return this.hero.d.sealed ? 'sealed' : this.raidDue() ? 'raid' : PACT.door(this.hero.d); },
  /** Натиск стоит там, откуда кристалл уже донесён до Хольма. */
  calm(P = this.place) { const r = this.run; return !!P && (!!P.again || !!(r && r.took[P.n] && !r.bag[P.n])); },
  /** Уровень врагов на ярусе n сейчас: вровень с героем при каждом входе. Хозяин чертога один на весь поход: он остаётся таким, каким встретил героя, и тянется следом, лишь когда отстал больше чем на LAG. */
  levelOf(n, r = this.run) { const L = this.hero.level + foeLead(n, this.hero.d.cycle || 0), met = n === FLOORS && r?.lv[n]; return clamp(met ? Math.max(met, L - LAG) : L, 1, CAP); },
  /** Перед возвращением на ярус P: все, кто там остался, догоняют героя. Правда, если кто-то стал сильнее. */
  catchUp(P) { const L = this.levelOf(P.n); if (L <= P.L) return false; P.L = L; if (P.boss && !P.boss.dead) { this.resetBoss(P); return true; } let up = false; for (const f of P.foes) if (!f.dead && !f.gone) { f.grow(L); up = true; } return up; },
  newRun() {
    const H = this.hero, r = new RNG(), all = Object.keys(THEMES), rest = Object.keys(BOSSES).filter(b => b !== H.d.lastBoss), fresh = rest.filter(b => !(H.d.met || {})[b] && !H.d.bosses[b]), boss = r.pick(fresh.length ? fresh : rest), /* всегда не тот, что в прошлый раз, и сначала те, с кем ещё не бились */ lair = r.pick(LAIR[boss]), keys = r.shuffle(all.filter(k => k !== lair && k !== H.d.lastKey)).slice(0, 2);
    this.run = { seed: Math.floor(r.next() * 1e9), boss, keys: [...keys, lair, lair], layouts: r.shuffle(LAYS).slice(0, 3), floor: 0, ...PACT.RUN0(), t0: this.t, st: { kills: 0, elites: 0, dealt: 0, taken: 0, gold: 0, smashed: 0, dash: 0 }, xp0: H.level }; mendCount(H.d, this.run); /* у героев прежних сборок на камнях могли остаться кристаллы */ return this.run;
  },
  /** Проверка боссов (TRIAL в data.js): сразу в чертог к любому хозяину. Пути вниз от этого не открываются. */
  trial(boss) {
    if (!TRIAL || this.busy || this.mode !== 'town' || this.doorNow() !== 'open') return; const r = this.run || this.newRun(); if (r.boss !== boss || r.slain) { if (r.took[FLOORS]) { r.took[FLOORS] = 0; this.hero.d.crystals = PACT.home(r); } this.oweGift(true); r.boss = boss; r.slain = r.fell = 0; delete r.lv[FLOORS]; const free = LAIR[boss].filter(k => k !== r.keys[0] && k !== r.keys[1]); r.keys[FLOORS - 1] = new RNG().pick(free.length ? free : LAIR[boss]); if (this.floor?.n === FLOORS) { this.dispose(this.floor); this.floor = this.back = null; } }
    return this.floor?.n === FLOORS ? this.toFloor(true) : this.descend(FLOORS, true);
  },
  /** Поход для сохранения: и тот, который ещё только показали врата, иначе хозяина чертога можно было бы менять, открывая страницу заново. Сам ярус не хранится, продолжим с его начала. */
  savedRun() { const r = this.run; return !r ? null : { ...r, floor: this.frontier(r) - 1, hot: this.inFight() ? 1 : 0, t0: 0, time: this.t - r.t0 }; },
  /** Все шесть кристаллов сняты: осталось донести их и поставить печать. */
  runOver(r = this.run) { return !!r && !PACT.lack(this.hero.d, r); },
  // ---------- кристаллы в пути ----------
  /** Сколько кристаллов герой несёт, но ещё не донёс до Хольма. */
  carried(r = this.run) { return PACT.carried(r); },
  /** Герой сам пришёл в Хольм: всё, что при нём, ложится на камни у врат. */
  bank() { const n = this.carried(); if (!n) return 0; this.hero.tl.cr += n; const got = PACT.bank(this.hero.d, this.run); this.tide(TIDE.crystal * n); return got; },
  /** Герой пал, не донеся: кристаллы возвращаются туда, где лежали. Сами предметы вернёт recall. */
  loseBag() { return this.run ? PACT.lose(this.run) : null; },
  /** Страницу закрыли посреди боя: кристаллы остались внизу, на своих местах. */
  dropBag() { PACT.drop(this.run); },
  /** Натиск проигран: мёртвые уносят с камней один кристалл, и он снова лежит на своём ярусе под усиленной стражей. На «Послушнике» не уносят. */
  plunder() {
    const q = this.diff.loot ? PACT.steal(this.hero.d, this.run) : null, P = this.floor; if (!q) return null; this.hero.tl.lost++; this.ui?.touch('all');
    if (P?.kind === 'floor' && P.n === q.n) { if (P.crystal) this.recall(P); else { this.dispose(P); this.floor = this.back = null; } } /* вместо пьедестала там стоял тайник: ярус сложится заново, уже с кристаллом */ return q;
  },
  /** Кристалл снова на постаменте, рядом новая стража; quiet — без неё: герой не пал, а сам оставил его внизу. Всего её не больше, чем WATCH.cap, сколько раз ни погибай. */
  recall(P, quiet) {
    const q = P?.crystal; if (!q?.taken || this.run?.took[P.n]) return; const m = q.mesh; q.taken = q.off = false; q.light.on = 1; m.visible = true; m.scale.setScalar(1); m.position.set(q.x, .92, q.z); if (P.kind !== 'floor' || quiet) return;
    const g = P.grid, W = WATCH[this.diff.guard], back = P.foes.filter(f => f.risen && !f.dead && !f.gone), spare = back.splice(W.cap), look = this.look; for (const f of spare) { f.hide(); f.gone = true; } P.foes = P.foes.filter(f => !f.gone);
    this.look = P.look; const add = P.watch(Math.max(0, Math.min(W.add, W.cap - back.length))); this.look = look; P.foes.push(...add); P.guards = [...back, ...add]; P.ring(P.guards, q);
  },
  /** Шаги постройки яруса: между ними кадр отдаётся экрану загрузки. */
  floorSteps(n) {
    const run = this.run, H = this.hero, turn = run.again[n] || 0, rng = new RNG(run.seed + n * 104729 + turn * 15485863), key = run.keys[n - 1], last = n === FLOORS, again = turn > 0 && this.isAgain(n), r0 = rng.fork(), r1 = rng.fork(), r2 = rng.fork(), r3 = rng.fork(), r4 = rng.fork(), types = last ? RETINUE[run.boss] : cast(rng, key), P = { kind: last ? 'boss' : 'floor', n, again, mark: again ? -turn : turn, loot: [], foes: [], inter: [], traps: [], geo: [] };
    P.L = this.levelOf(n);
    const mesh = (t, v) => () => { foeLook(t, v, P.look); P.geo.push(`${t}:${v}:${P.look.id}`); };
    return [P, [
      () => { P.theme = rollTheme(r0, key); P.D = genDungeon(r1, { layout: last ? 'boss' : again ? LAYS[(LAYS.indexOf(run.layouts[n - 1]) + turn) % LAYS.length] : run.layouts[n - 1], big: n === 3 ? 1 : 0, water: P.theme.pond.p, secret: last || !LOOK.secrets ? null : secretKind({ ...run, sec: null }, n) }); if (run.sec?.[n]) P.D.secret = null; /* комнату уже обыскали: ярус тот же, только без неё */ P.look = { id: `${run.seed}.${n}.${turn}`, seed: Math.floor(rng.next() * 1e6), tone: { ...rollTone(r2, P.theme), lure: lureOf(P.theme) }, minion: 'skel', blood: key === 'fungal' ? [.16, .22, .02] : null }; },
      () => forgeTheme(this.forge, P.theme),
      () => { this.fx.clear(); P.level = buildDungeon(this.gfx, this.fx, P.D, P.theme, r3); P.grid = P.level.grid; },
      ...types.flatMap(t => [mesh(t, 0), mesh(t, 1)]), ...(last || !LOOK.ponds || !LOOK.deep ? [] : [mesh('angler', 0)]), ...(last ? [mesh(run.boss, 0), () => armory(run.boss, P.look.tone.eye)] : []),
      () => { P.pool = poolFor(key, this); this.furnish(P, r4); const o = this.look; this.look = P.look; const q = populate(this, P, r4, { L: P.L, types, floor: n - 1, boss: last ? run.boss : null, cycle: crowdOf(H.d), ward: !run.took[n] && run.ward[n] ? WATCH[this.diff.guard].add : 0 }); this.look = o; const calm = last && run.slain; /* хозяин уже повержен, осталось забрать кристалл */ if (calm) P.boss = null; P.foes = calm ? [] : q.foes; P.traps = q.traps; P.total = P.foes.length; if (P.level.lamps && (P.open = !!run.way[n])) for (const l of P.level.lamps) l.on = 1; P.flames = this.fx.flames.slice(); P.u = snap(); P.start = last ? { ...P.D.start.p, yaw: Math.PI } : P.D.start.p; P.name = P.theme.name; P.pool.key = key; if (last && !calm) this.layHoard(P, run.boss); this.laySecret(P, r4, types); },
    ]];
  },
  /** Предметы яруса, с которыми можно что-то сделать. */
  furnish(P, rng) {
    const G = this, lv = P.level, grp = lv.group, T = P.theme, n = P.n, put = (m, x, z, ry = 0) => { m.position.x = x; m.position.z = z; m.rotation.y = ry; grp.add(m); return m; }, robbed = (q, no) => { q.no = no; if (this.spent(P, no)) { q.open = q.off = true; q.mesh.userData.lid.rotation.x = LID; } return q; };
    for (const [i, q] of lv.inter.entries()) {
      if (q.type === 'exit') { const low = n === FLOORS - 1; P.inter.push({ ...q, h: 1, pick: 1.7, px: q.lx, pz: q.lz, name: low ? _t('Чертог') : _t`Ярус ${n + 1}`, hint: _t('Спуститься'), act: () => this.goDown(n + 1), up() { const b = low ? G.bolts() : 0, e = low && !!G.run?.took[FLOORS], g = P.open ? 0 : G.stairGuard(P).length; this.hint = !g && (b || e) ? _t('Осмотреть') : _t('Спуститься'); this.lock = g > 0; this.sub = g ? _t`Стража ещё жива: ${g}` : b ? _t`Заперт, осталось донести кристаллов: ${b}` : e ? _t('Там уже пусто') : ''; } }); }
      if (q.type === 'crystal' && P.kind === 'floor' && this.run.took[n]) { // кристалл отсюда уже забрали: стража хранит тайник
        const m = put(chest(2), q.x, q.z, Math.PI * .25); m.scale.setScalar(1.25); P.grid.addBlocker(q.x, q.z, .5); const l = { x: q.x, y: 1.2, z: q.z, r: 5.5, color: [1.1, .78, .34], i: .9, fall: .4, flick: .1 }; lv.lights.push(l); P.cache = { type: 'chest', x: q.x, z: q.z, px: q.x, pz: q.z, r: 1.7, h: 1.1, pick: .85, tier: 2, name: _t('Тайник хранителей'), hint: _t('Открыть'), mesh: m, act: o => this.openCache(o) }; P.inter.push(robbed(P.cache, i)); continue;
      }
      if (q.type === 'crystal') {
        const main = P.kind === 'boss', k = new Kit(0); PR.pedestal(k, .72, .46); put(meshOf(k), q.x, q.z); P.grid.addBlocker(q.x, q.z, .55); const c = put(new THREE.Mesh(crystalGeo(rng.int(1, 99), 6, main ? 1.35 : 1), crystalMaterial(T.accent.map(v => .12 + v), 1.25, T.accent2.map(v => .10 + v))), q.x, q.z); c.position.y = .92; c.castShadow = true; const l = { x: q.x, y: 1.3, z: q.z, r: 6.5, color: T.accent.map((v, i) => .2 + v * .6 + T.accent2[i] * .3), i: 1.0, fall: .4, flick: .08 }; lv.lights.push(l);
        P.crystal = { type: 'crystal', x: q.x, z: q.z, r: 1.7, h: 2, pick: .8, name: main ? _t('Великий кристалл') : _t('Кристалл хранителей'), hint: _t('Забрать'), mesh: c, light: l, main, act: o => this.takeCrystal(o) }; P.inter.push(P.crystal);
      }
      if (q.type === 'chest') { const m = put(chest(q.tier), q.x, q.z, q.ry); for (const d of [-.3, .3]) P.grid.addBlocker(q.x + Math.cos(q.ry) * d, q.z - Math.sin(q.ry) * d, .36); P.inter.push(robbed({ type: 'chest', x: q.x + Math.sin(q.ry) * .5, z: q.z + Math.cos(q.ry) * .5, px: q.x, pz: q.z, r: 1.25, h: .9, pick: .7, tier: q.tier, name: q.tier > 1 ? _t('Кованый сундук') : RUS ? _t('Сундук') : 'Chest', hint: _t('Открыть'), mesh: m, act: o => this.openChest(o) }, i)); }
      if (q.type === 'shrine') { const k = rng.pick(Object.keys(SHRINES)), S = SHRINES[k], m = put(shrine(S.c), q.x, q.z), l = { x: q.x, y: 1.4, z: q.z, r: 5.5, color: S.c, i: 1.1, flick: .1 }; lv.lights.push(l); P.grid.addBlocker(q.x, q.z, .5); P.inter.push({ type: 'shrine', k, x: q.x, z: q.z, r: 1.6, h: 1.8, pick: .7, name: S.name, hint: _t('Прикоснуться'), sub: S.text, mesh: m, light: l, act: o => this.useShrine(o) }); }
    }
    if (n === FLOORS - 1 && P.D.stairs) { const s = P.D.stairs, m = barrierMesh(T.accent.map((v, i) => .15 + v * .8 + T.accent2[i] * .25), 3.3, 2.3); put(m, s.x, s.j0 + .05); P.bars = [{ m, x: s.x, z: s.j0 - .45, k: 0, get on() { return G.bolts() > 0; } }]; } /* завеса на лестнице в чертог: её нет, когда все три кристалла ярусов в Хольме */
    P.tidy = P.grid.tidy(P.D.start.p, [...P.inter, ...P.D.rooms.filter(r => r.p).map(r => ({ x: r.p.x, z: r.p.z, r: 2 })), ...(P.D.secret ? [{ x: P.D.secret.fx + P.D.secret.nx, z: P.D.secret.fz + P.D.secret.nz, r: .9 }] : [])], lv.breakables.map(b => b.block));
    if (P.kind === 'boss') { // преграды: за спиной и перед хранилищем
      const g = P.grid, A = P.D.rooms[1]; P.bars = []; for (const [z, on] of [[A.z1 + 2, false], [A.z0 - 3, !this.run.slain]]) { const c = []; for (let i = 0; i < g.w; i++) if (g.at(i, z) === FLOOR) c.push(i); if (!c.length) continue; const w = c[c.length - 1] - c[0] + 1, m = barrierMesh(T.accent.map((v, i) => .15 + v * .8 + T.accent2[i] * .25), w + .3, 2.5); put(m, c[0] + w / 2, z + .5); const far = z > A.z1, b = { m, z, c, x: c[0] + w / 2, w, on: false, k: 0, set(v) { this.on = v; for (const i of c) g.set(i, z, v ? LOW : FLOOR); g.pen[far ? 1 : 0] = v ? z : far ? 1e9 : -1; } }; if (on) b.set(true); P.bars.push(b); }
      const a = this.arrival(P); void a;
    }
  },
  arrival(P) { return P.start; },

  // ---------- вход и выход ----------
  activate(P, at) {
    if (this.place) this.deactivate(); const gfx = this.gfx, fx = this.fx; if (this.forged !== P.theme) { forgeTheme(this.forge, P.theme); this.forged = P.theme; } this.resetCombat(); if (this.sealing && this.town) { this.town.shown = 0; for (const s of this.town.level.seals) { s.m.visible = false; s.l.on = 0; s.m.position.set(s.x, .82, s.z); } } /* обряд оборвался: кристаллы при герое, и камни загорятся снова */ this.sealing = this.lighting = false; this.alarm = this.loose = null; this.foughtT = undefined; this.heldT = this.chaseT = 0; if (this.town?.gateQ) { this.town.sealK = this.town.ringK = this.hero?.d.sealed ? 1 : 0; this.town.gateQ.off = false; } this.wreck.reset(); this.ghosts = []; this.props = [];
    this.place = P; this.will = willN(this.run, P, this.diff); this.grid = P.grid; this.level = P.level; this.L = P.L; this.look = P.look; this.pool = P.pool; this.waterSlow = P.pool?.slow ?? .75; this.snow = P.kind === 'town'; this.mode = P.kind === 'town' ? 'town' : 'dungeon'; this.boss = P.boss || null; this.feelCold(); restore(P.u); applyTheme(gfx, U, P.theme); this.amb = [P.theme.amb, P.theme.ambB]; this.dark = this.darkT = 0; fx.clear(); fx.flames.push(...P.flames); fx.setMotes(MOTES[P.theme.motes]); if (!P.level.group.parent) gfx.scene.add(P.level.group); gfx.lf.clear(); gfx.lf.setStatic(P.level.lights, P.grid);
    if (P.boss?.dead) { /* хозяин пал, а герой ушёл раньше, чем чертог успокоился: преграды опущены, помощников больше нет */ for (const b of P.bars) b.set(false); for (const f of P.foes) { f.hide(); f.gone = true; } P.foes = []; }
    this.level.life && (this.level.life.audio = this.audio); this.inter = P.inter; this.foes = P.foes; this.live = []; this.loot = P.loot; for (const l of this.loot) { gfx.scene.add(l.mesh); if (l.rest && l.item && l.item.grade >= 2 && !l.barred && !(l.stand && !l.stand.done)) { const G = GRADES[l.item.grade]; l.beam = fx.beam({ x: l.x, z: l.z, h: 1.6 + l.item.grade * .75, w: .10 + l.item.grade * .035, c: G.rgb.map(v => v * .75), ta: .42 + l.item.grade * .10 }); } }
    const H = this.hero, p = at || P.start; if (H) { if (!H.body) H.build(); H.place(p.x, p.z, p.yaw ?? H.yaw); this.eye.x = H.x; this.eye.z = H.z; this.gaze = null; } this.flowT = 0; this.liveT = 0; this.fi = -1; this.audio.mood = P.kind === 'town' ? (H ? 'town' : 'title') : 'dungeon'; this.audio.under = P.kind !== 'town'; this.audio.fight = 0; P.enter?.(this); this.sweep(); this.ui?.place(P); gfx.enter(P.kind === 'town' ? 'town' : 'deep');
  },
  deactivate() { const P = this.place; if (!P) return; P.leave?.(this); this.resetCombat(); for (const q of this.ghosts) q.end?.(); this.ghosts = []; for (const l of this.loot) if (l.stolen && !l.gone) this.dropMesh(l); /* унесённое убийцей второй раз не поднять */ this.loot = this.loot.filter(l => !l.gone); for (const q of this.props) this.gfx.scene.remove(q.m); this.props = []; this.foes = this.foes.filter(f => { if (!f.dead && !f.dummy) { f.cancel(); f.y = 0; f.fly = false; f.fade = 1; } f.hide(); f.tok = null; return !f.dead; }); P.foes = this.foes; for (const f of P.foes) { f.errand = null; if (f.state === 'fight') f.state = 'idle'; if (!f.boss && f.hp < f.max) f.mend(); } P.loot = this.loot; for (const l of this.loot) { if (l.show) this.endShow(l); this.gfx.scene.remove(l.mesh); l.beam = null; this.ui?.unlabel(l); } this.gfx.scene.remove(P.level.group); this.place = null; },
  dispose(P) { if (!P) return; for (const f of P.foes) f.hide(); P.level.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); P.level.lvl?.dispose(); P.level.veil?.dispose(); for (const k of P.geo) dropGeo(k); P.foes = []; },
  /** Смена места под занавесом: строим по шагам, прогреваем кадр, открываем. */
  async travel(title, sub, steps, done) {
    if (this.busy) return; this.busy = true; const ui = this.ui; this.input.clear(); await ui?.cover(title, sub); this.hold = true; let i = 0; for (const s of steps) { ui?.progress(i++ / (steps.length + 1)); await nap(); await s(); } done(); ui?.progress(1); this.hold = false; this.warmAll(); for (let k = 0; k < 2; k++) { await nap(); this.warmFrame(); } this.gfx.gauge(() => this.gfx.render(1 / 60, this.vt)); this.busy = false; this.input.clear(); await ui?.uncover();
  },
  /** Спуститься на ярус to; без него — туда, до куда дошёл поход. Пройденные ярусы каждый раз складываются заново. */
  async descend(to, trial = false) {
    const P0 = this.place, town = P0?.kind === 'town'; if (this.busy || this.sealing || this.lighting || (town && this.doorNow() !== 'open')) return; const run = this.run || this.newRun(), n = to || this.frontier(run); if (n > FLOORS || (town && !trial && n > this.reach(run))) return; /* из Хольма — только туда, куда путь уже открыт */ if (n === FLOORS && !trial && (this.bolts(run) || run.took[FLOORS])) return this.shutLair(); if (P0?.kind === 'floor' && P0.crystal && !P0.crystal.taken && this.ui && !await this.ui.ask(_t('Кристалл этого яруса не взят'), _t`${run.slain ? _t('Без кристаллов врата не запечатать.') : _t('Пока он здесь, чертог внизу не откроется.')} Спуститься дальше?`, _t('Спуститься'), _t('Остаться'))) return;
    const again = this.isAgain(n, run), old = this.floor; if (again) run.again[n] = (run.again[n] || 0) + 1; const [P, steps] = this.floorSteps(n); await this.travel(n === FLOORS ? _t('Чертог') : _t`Ярус ${n}`, THEMES[run.keys[n - 1]].name, steps, () => { run.floor = n; if (trial) run.begun = true; else PACT.enter(run, n); /* жребий врат запоминаем при спуске: окно врат открывают и ради печати */ this.hero.d.lastBoss = run.boss; this.hero.d.lastKey = run.keys[0]; this.hero.d.deep = (this.hero.d.deep || 0) + 1; /* в лавках новый товар */ if ((run.paid || 0) < n) { run.paid = n; this.tide(TIDE.floor); } if (P0 && P0.kind !== 'town') this.deactivate(); if (old) this.dispose(old); this.floor = P; P.said = P.L; this.back = null; this.forged = P.theme; this.activate(P); this.saveSoon(); });
    this.audio.play('gate', { v: .5 }); const w = willN(run, P, this.diff); if (P.kind === 'boss') { this.ui?.banner(P.name, P.boss ? _t('Впереди кто-то ждёт') : _t('Здесь уже тихо')); if (w) this.ui?.note(_t`Решимость: ${w}`, _t`Вы уже знаете этого врага, поэтому ${willText(w, this.diff)}.`, 'good'); } else this.ui?.banner(_t`Ярус ${n}: ${P.name}`, this.calm(P) ? _t`Уровень врагов ${P.L}. Натиск здесь не растёт` : _t`Уровень врагов ${P.L}`);
  },
  async toTown({ dead = false } = {}) {
    if (this.busy) return; const H = this.hero, P0 = this.place, done = !dead && this.runOver(), shut = !done && this.bolts(); let got = 0; if (P0 && P0.kind !== 'town') this.back = dead || (P0.boss && !P0.boss.dead) /* к живому хозяину снова от дверей */ ? { ...P0.start } : done ? null : { x: H.x, z: H.z }; const steps = this.town ? [] : this.townSteps(); if (this.raid && dead) this.endRaid(false); await this.travel(_t('Хольм'), H.d.dark ? _t('Огонь на площади погас') : _t('Последний огонь у подножия гор'), steps, () => { if (H.dead) H.revive(); if (P0?.kind === 'boss' && P0.boss && !P0.boss.dead) this.resetBoss(P0); this.clearPortal(P0); if (!dead) got = this.bank(); this.activate(this.town, dead ? this.town.wake : this.town.portalAt); if (dead && P0?.kind !== 'town') this.recall(P0); if (done) this.endRun(); else if (!dead && P0?.kind === 'boss' && this.run?.took[FLOORS]) { this.floor = this.back = null; this.dispose(P0); this.gateTxt(); } /* великий кристалл вынесен, а на ярусах ещё лежат свои: в чертог больше незачем */ this.payOwed(); this.showGoods(); this.saveNow(); }); this.ui?.later(1.2, () => this.ui.foundLate()); if (shut && this.run && !this.bolts()) this.ui?.later(3.6, () => { if (this.run && !this.bolts()) this.ui.note(_t('Чертог открыт'), this.run.way[FLOORS - 1] ? _t('Все три кристалла с ярусов уже в Хольме, дверь больше ничто не держит') : _t('Все три кристалла с ярусов уже в Хольме. Осталось найти спуск на третьем ярусе'), 'good'); }); if (done) this.ui?.summary?.(this.lastRun); else if (this.raidDue()) return; /* дальше скажет колокол */ else if (got) this.ui?.brought(got, H.d.crystals); else if (dead) this.ui?.banner(_t('Хольм'), P0?.kind === 'town' ? _t('Вас отнесли к дому Агны') : _t('Вас вынесло к порогу врат')); else this.ui?.banner(_t('Хольм'), '');
  },
  /** Что пропадёт, если уйти с места P на другой ярус: floor — ярус не закончен, loot — на полу остались хорошие вещи или ларцы хозяина ещё не раскрылись. */
  leaving(P) {
    if (!P) return ''; if (P.kind === 'floor' && !(P.crystal ? P.crystal.taken : P.cache?.open)) return 'floor'; const own = this.hero.d.owed || [];
    return (P.hoard?.t >= 0 && !P.hoard.done) || ((this.place === P ? this.loot : P.loot) || []).some(l => !l.gone && l.kind === 'item' && l.item.grade >= 2 && !l.stand && !own.includes(l.item)) ? 'loot' : '';
  },
  /** Назад, туда, где открыт портал. */
  async toFloor(trial) { const P = trial ? this.floor : this.waiting(); if (!P || this.busy || this.sealing || (this.mode === 'town' && this.doorNow() !== 'open')) return; const b = this.back, g = P.grid, a = b && g.near(b.x, b.z, .4, 4), e = a && g.path(a.x, a.z, P.start.x, P.start.z, 30000)?.pop(), at = e && hyp(e.x - P.start.x, e.z - P.start.z) < 2 ? a : P.start; /* застрял там, откуда нет дороги, — начнёт от входа */ let up = false; await this.travel(P.kind === 'boss' ? _t('Чертог') : _t`Ярус ${P.n}`, P.name, [], () => { this.catchUp(P); up = P.L > (P.said ?? P.L); P.said = P.L; this.activate(P, at); this.back = null; }); if (up) this.ui?.banner(P.kind === 'boss' ? P.name : _t`Ярус ${P.n}: ${P.name}`, _t`Уровень врагов теперь ${P.L}`); },
  endRun() { this.oweGift(true); const P = this.floor; this.lastRun = this.run; this.run = null; this.floor = null; this.back = null; if (P) { this.dispose(P); } this.gateTxt(); this.feelCold(); },
  /** Меньше шести кристаллов — печать неполная, на одну ночь. Сгорает всё, что лежит на камнях, а за ночь внизу всё ложится заново: ярусы, вода, тайные комнаты, кристаллы и хозяин чертога. Натиск и костёр эта ночь не трогает. */
  canRestart() { return this.mode === 'town' && !this.busy && !this.sealing && !this.lighting && !this.hero.dead && this.doorNow() === 'open' && this.hero.d.crystals > 0; },
  async restart() {
    if (!this.canRestart()) return false; const H = this.hero, d = H.d, P = this.town, n = d.crystals; this.sealing = true; P.gateQ.off = true; this.offer(n); await new Promise(r => this.after(.25 + n * .28 + 1.15, r));
    if (this.place !== P || !d.crystals || H.dead || H.soul) { /* герой не довёл обряд: кристаллы возвращаются на камни */ P.shown = 0; this.sealing = P.gateQ.off = false; return false; } const run = this.run; d.lastBoss = run?.boss ?? d.lastBoss; d.lastKey = run?.keys[0] ?? d.lastKey; PACT.burn(d); P.shown = 0; P.sealK = 1; if (run) this.endRun(); this.newRun(); this.saveNow(); /* сгорело — записано: закрытая страница кристаллов не вернёт */ this.audio.play('gate'); this.shake(.45); this.flash(GATE.x + .2, GATE.z + .2, [.5, 1.1, 1.6], 14, 4, 1.4, 1.8); this.ui?.touch('all'); this.strayOff(); await new Promise(r => this.after(1.2, r)); if (this.place !== P || H.dead || H.soul) { /* героя всё же достали: кристаллы сгорели, внизу всё новое, а очнётся он у Агны */ this.sealing = P.gateQ.off = false; P.sealK = 0; return false; }
    await this.travel(_t('Проходит ночь'), _t('Неполная печать горела до утра'), [() => new Promise(r => setTimeout(r, 900))], () => { this.activate(this.town, { x: GATE.x + 3.7, z: GATE.z + 3.7, yaw: -Math.PI * .75 }); this.town.ringK = .6; this.payOwed(); this.saveNow(); }); this.shake(.3); this.audio.play('roar', { v: .35 }); this.ui?.note(_t('Внизу всё изменилось'), _t('Другие ярусы, другой хозяин чертога')); this.ui?.foundLate(); return true;
  },
  resetBoss(P) { const old = P.boss, o = this.look; this.look = P.look; /* цвет хозяина от его чертога, откуда бы ни звали */ const b = new Boss(this, old.kind, { ...old.o0, L: P.L = this.levelOf(FLOORS) }); this.look = o; for (const l of P.level.lights) if (l.on0) l.on = 1; /* погашенное Ильвой горит снова */ for (const f of new Set([...(this.place === P ? this.foes : []), ...P.foes, old, ...old.copies])) { f.hide(); f.gone = true; } /* и помощников тоже: иначе их тела остались бы стоять */ P.boss = b; P.foes = [b]; if (this.place === P) { this.foes = P.foes; this.boss = b; } P.bars[0]?.set(false); },

  // ---------- портал ----------
  townPortal() {
    const H = this.hero; if (this.mode !== 'dungeon' || this.busy || H.dead || H.act || H.stunT > 0) return; if (this.boss && this.boss.awake && !this.boss.dead) return H.nope(_t('хозяин чертога не отпустит')); H.d.seen.t_portal = 1; const p = this.grid.near(H.x + Math.sin(H.yaw) * 1.5, H.z + Math.cos(H.yaw) * 1.5, .5, 3) || { x: H.x, z: H.z }; this.audio.play('cast'); H.start({ id: 'portal', clip: this.CL.cast, dur: 1.3, po: {}, face: Math.atan2(p.x - H.x, p.z - H.z), evs: [[.55, () => this.openPortal(p.x, p.z)]] });
  },
  openPortal(x, z) {
    this.clearPortal(this.place); const m = portalMesh([.30, .62, 2.1]); m.position.set(x, 1.45, z); this.gfx.scene.add(m); this.audio.play('portal', { x, z }); this.shake(.12); const q = { type: 'portal', x, z, r: 1.25, h: 2.4, pick: .8, name: _t('Портал в Хольм'), hint: _t('Войти'), mesh: m, t: 0, tmp: true, c: [.35, .65, 1.8], lock: false, k: 1, act: () => { if (this.mayLeave()) this.toTown(); }, up(dt, G) { const w = G.portalWait(), n = G.chasers(), u = m.material.uniforms; this.t += dt; this.lock = w > 0 || n > 0; this.sub = G.heldT > G.t ? _t('Закрыт: мёртвые идут за кристаллом') : n ? _t`Закрыт, пока за вами гонятся: ${n}` : w > 0 ? _t`Закрыт, пока вас атакуют: ещё ${Math.ceil(w)} с` : ''; this.k = damp(this.k, this.lock ? 0 : 1, this.lock ? 9 : 5, dt); u.uK.value = damp(u.uK.value, .62 + .38 * this.k, 4, dt); u.uC.value.set(.95 - .65 * this.k, .16 + .46 * this.k, .42 + 1.68 * this.k); this.c = [.95 - .60 * this.k, .20 + .45 * this.k, .40 + 1.40 * this.k]; m.rotation.y = G.yaw; G.gfx.lf.add(x, 1.3, z, 5.5, this.c, .95 * m.material.uniforms.uK.value); if (rnd.chance(dt * 16)) { const a = rnd.range(0, TAU); G.fx.p({ x: x + Math.cos(a) * .9 * Math.cos(G.yaw), y: 1.45 + Math.sin(a) * 1.4, z: z - Math.cos(a) * .9 * Math.sin(G.yaw), vx: -Math.cos(a) * .5, vy: -Math.sin(a) * .5, life: .8, c: [.4, .75, 2], s: .05, s1: .01, tile: 0 }); } } }; this.place.portal = q; this.inter.push(q); return q;
  },
  clearPortal(P) { const q = P?.portal; if (!q) return; this.gfx.scene.remove(q.mesh); P.inter = P.inter.filter(i => i !== q); if (this.place === P) this.inter = P.inter; P.portal = null; },

  // ---------- находки ----------
  takeCrystal(q) {
    const P = this.place, H = this.hero; if (q.taken) return; const alive = q.main ? (P.boss && !P.boss.dead ? 1 : 0) : (P.guards || []).filter(f => !f.dead && !f.gone).length; if (alive) { this.audio.play('deny'); this.text(q.x, 2.3, q.z, q.main ? _t('его хранит хозяин чертога') : _t`стража ещё жива: ${alive}`, { c: '#c9d8ff', s: 17 }); for (const f of P.guards || []) this.wakeGuard(f); return; }
    const n = PACT.take(this.run, P.n); if (!n) return; if (!q.main && !this.run.slain && [1, 2, 3].every(k => this.run.took[k])) this.after(4.5, () => { if (!H.dead && this.place === P) this.ui?.note(_t('Все три кристалла сняты'), _t('Когда они будут в Хольме, чертог откроется'), 'good'); }); q.taken = true; q.off = true; q.light.on = 0; const m = q.mesh, y0 = m.position.y; this.audio.play('crystal'); this.shake(.35); this.slowmo(.35, .5); this.flash(q.x, q.z, q.light.color, 11, 3, 1.1, 1.4); this.fx.wave({ x: q.x, y: 1.2, z: q.z, r: 6, dur: .8, k: 1, flat: 0 }); this.fx.burst(60, q.x, 1.4, q.z, { r: .4, v0: .6, v1: 4.5, up: .3, life: 1.6, c: q.light.color.map(v => v * 1.4), s: .08, s1: .01, tile: [0, 6], drag: 1.4 });
    this.ghosts.push({ t: 0, dur: .9, up: (dt, g) => { const k = g.t / g.dur, e = k * k; m.position.set(q.x + (H.x - q.x) * e, y0 + Math.sin(k * Math.PI) * 1.1 + (1.1 - y0) * e, q.z + (H.z - q.z) * e); m.scale.setScalar(1 - .85 * e); m.rotation.y += dt * 9; }, end: () => { m.visible = !q.taken; } }); this.ui?.crystal(n); this.saveSoon();
    if (q.main) { const r = P.D.rooms[2], p = this.grid.near(r.cx, r.z0 + 1.5, .5, 4) || H, was = P.portal, by = was && hyp(was.x - p.x, was.z - p.z) < 8; this.after(Math.max(1.6, this.hoardLeft(P) + .4) /* не раньше, чем раскроются все ларцы хозяина */, () => { if (this.place === P && P.portal === was && !by) this.openPortal(p.x, p.z); }); return; } // свой портал рядом с кристаллом остаётся на месте
    this.heldT = this.t + 6; this.after(1.5, () => this.stir(P, q));
  },
  /** Мёртвые чуют пустой пьедестал и идут со всех сторон, в две волны. Отрядов: четыре, пять или шесть по сложности, на «Мученике» они крупнее и последний ведёт вожак; у кристалла, который уже возвращался, на отряд меньше. */
  stir(P, q) {
    const H = this.hero; if (H.dead || this.place !== P) return; const g = this.diff.guard, [n0, size] = this.diff.stir, n = n0 - (this.run?.ward[P.n] ? 1 : 0), one = Math.ceil(n / 2), a0 = rnd.range(0, TAU); this.audio.play('roar', { v: .5 }); this.shake(.25); this.ui?.note(_t('Мёртвые почуяли кристалл'), _t('Пока они гонятся, его отсюда не вынести'), 'bad');
    const come = i => { let s = null; for (let k = 0; k < 40 && !s; k++) { const a = a0 + i * TAU / n + k * .7, d = rnd.range(7.5, 10.5) + k * .08, p = this.grid.near(H.x + Math.sin(a) * d, H.z + Math.cos(a) * d, .5, 2); if (p && this.grid.fdAt(p.x, p.z) < 220 && hyp(p.x - H.x, p.z - H.z) > 5.5) s = p; } s ||= this.grid.about(H.x, H.z, 5.5, 13, 260); if (!s) return; /* вокруг героя, а не пьедестала: он мог уже уйти далеко */ const pk = P.squad(s.x, s.z, { k: size, elite: g > 1 && i === n - 1 }); pk.list.forEach((f, j) => { f.xp *= .7; f.risen = true; f.state = 'tomb'; f.seen = this.t + 14; /* столько помнят дорогу к герою */ this.foes.push(f); this.live.push(f); this.after(.1 + j * .13, () => { if (!f.gone) f.alarm('pack'); }); }); };
    for (let i = 0; i < one; i++) come(i); if (one >= n) return; this.heldT = this.t + 10; this.after(7, () => { if (H.dead || this.place !== P) return; this.audio.play('roar', { v: .3 }); for (let i = one; i < n; i++) come(i); });
  },
  openCache(q) { const n = (this.place.guards || []).filter(f => !f.dead && !f.gone).length; if (q.open) return; if (n) { this.audio.play('deny'); this.text(q.x, 1.9, q.z, _t`стража ещё жива: ${n}`, { c: '#ffe0a8', s: 17 }); for (const f of this.place.guards) this.wakeGuard(f); return; } this.openChest(q); },
  /** Сундук или находку номер no отсюда уже забрали: ярус, который складывается таким же, второй раз их не даёт. */
  spent(P, no) { const g = this.run?.got?.[P.n]; return !!g && g[0] === P.mark && g.includes(no, 1); },
  spend(no) { const P = this.place, g = this.run?.got; if (!g || no === undefined || P.mark === undefined) return; if (g[P.n]?.[0] !== P.mark) g[P.n] = [P.mark]; g[P.n].push(no); this.saveNow(); },
  openChest(q) {
    if (q.open) return; q.open = true; q.off = true; q.t = 0; this.spend(q.no); this.audio.play('chest', { x: q.x, z: q.z }); const n = q.tier > 1 ? 3 : 2; this.after(.35, () => { this.flash(q.px, q.pz, [1.4, 1, .5], 6, 2, .8); this.fx.burst(26, q.px, .6, q.pz, { r: .3, v0: .6, v1: 2.6, up: 1.5, life: 1.2, c: [1.6, 1.15, .4], s: .06, s1: .01, tile: 6, g: -2 }); for (let i = 0; i < n; i++) this.spawnItem(this.find({ min: i ? 0 : q.tier, top: 3, bonus: 1.6 }), q.x, q.z, i * .12).hold = 1.5; /* сначала увидеть, потом поднять */ for (let i = 0; i < 4; i++) this.spawnGold((9 + rnd.next() * 9) * (1 + .17 * (this.L - 1)) * this.hero.s.gold, q.x, q.z, .1 + i * .09); if (rnd.chance(.7)) this.spawnOrb(q.x, q.z, .3); });
    this.ghosts.push({ t: 0, dur: .5, up: (dt, g) => { const k = 1 - (1 - g.t / g.dur) ** 3; q.mesh.userData.lid.rotation.x = LID * k; }, end: () => { q.mesh.userData.lid.rotation.x = LID; } });
  },
  useShrine(q) {
    if (q.used) return; q.used = q.off = true; q.light.on = .12; const H = this.hero, S = SHRINES[q.k]; this.audio.play('shrine', { x: q.x, z: q.z }); this.flash(q.x, q.z, S.c, 9, 2.6, .9); this.fx.burst(40, q.x, 1.4, q.z, { r: .3, v0: .6, v1: 3, up: .4, life: 1.4, c: S.c, s: .07, s1: .01, tile: [0, 6], drag: 1.5 }); q.mesh.userData.orb.visible = false; if (q.k === 'light') { H.hp = H.s.maxHp; H.flask = H.flaskMax; H.buff('light', 25); this.ui?.touch('flask'); } else H.buff(q.k, 40); this.ui?.note(S.name, S.text, 'good');
  },
  tide(v) {
    const d = this.hero.d, a = d.tide || 0, b = d.tide = clamp(a + v * (v > 0 ? 1 + .15 * rushOf(d) : 1), 0, 100); this.ui?.touch('tide'); void b;
  },
  /** Предупредить о натиске один раз на порог, когда герой жив и внизу. */
  tideCall() {
    const d = this.hero.d, v = d.tide || 0, n = v >= 100 ? 2 : v >= 75 ? 1 : 0, o = d.tideN || 0; if (n === o || this.mode !== 'dungeon' || this.hero.dead || this.busy || this.ui?.covering) return; d.tideN = n; if (n < o) return;
    if (n === 2) { this.ui?.note(_t('Натиск вот-вот начнётся'), this.carried() ? _t`Донесите ${this.carried() > 1 ? _t('кристаллы') : _t('кристалл')}, и натиск ещё отступит` : _t('Как только вы окажетесь в Хольме, ударит колокол'), 'bad'); this.audio.play('roar', { v: .5 }); } else this.ui?.note(_t('Натиск близок'), _t('Земля под Хольмом дрожит'), 'bad');
  },

  // ---------- хозяин чертога ----------
  bossWake(b) { const P = this.place, D = this.hero.d; (D.met ||= {})[b.kind] = 1; this.run.lv[FLOORS] = b.L; this.boss = b; P.bars?.[0]?.set(true); this.audio.mood = 'boss'; this.ui?.bossIntro(b); const H = this.hero; if (P.bars?.[0] && H.z > P.bars[0].z - .2) { const p = this.grid.near(P.bars[0].x, P.bars[0].z - 1.4, .4, 3); if (p) { H.x = p.x; H.z = p.z; } } },
  bossDown(b) {
    const P = this.place, H = this.hero; this.slowmo(.25, 1.5); this.audio.mood = 'dungeon'; this.audio.play('dead'); H.d.bosses[b.kind] = (H.d.bosses[b.kind] || 0) + 1; H.tl.b[b.kind] = (H.tl.b[b.kind] || 0) + 1; if (this.run) this.run.slain = 1; this.pledge(); this.will = 0; for (const z of this.zones) if (z.src === b) z.life = Math.min(z.life, z.t + .6); /* его лужи высыхают */ for (const f of this.foes) if (f !== b && !f.dead) this.after(rnd.range(.2, 1), () => this.kill(f, { silent: true })); this.setDark(0); this.fx.burst(90, b.x, 1.5, b.z, { r: .8, v0: 1, v1: 7, up: .4, life: 2, c: b.color, s: .11, s1: .01, tile: [0, 6], drag: 1.3 }); this.flash(b.x, b.z, b.color, 13, 4, 1.6, 2); this.fx.wave({ x: b.x, y: 1.4, z: b.z, r: 9, dur: 1, k: 1.2, flat: 0 }); this.after(1.2, () => { for (const r of P.bars) r.set(false); }); this.raiseHoard(b); this.ui?.bossDown(b); this.saveSoon();
  },
  /** Плакальщица гасит огни: k = 1 темно, 0 обычный свет. */
  setDark(k) { this.darkT = k; for (const l of this.level.lights) if (l.on !== undefined && (l.torch || l.on0 || l.on === 1)) { l.on0 = 1; l.on = k ? 0 : 1; } },

  // ---------- лестница вниз ----------
  /** Живая стража лестницы. */
  stairGuard(P = this.place) { return (P?.door || []).filter(f => !f.dead && !f.gone); },
  /** Сначала должна пасть стража лестницы, потом загораются лампы, и только тогда она пускает вниз. */
  goDown(n) {
    const P = this.place, shut = n === FLOORS && (this.bolts() || this.run.took[FLOORS]); this.updWay(); const L = P.open ? [] : this.stairGuard(P); if (shut && !L.length) return this.shutLair(); if (P.open) { if (this.mayLeave()) this.descend(n); return; }
    this.hero.nope(L.length ? _t`стража лестницы ещё жива: ${L.length}` : _t('рядом ещё мёртвые')); for (const f of L) this.wakeGuard(f);
  },
  /** Страж слышит, что герой взялся за то, что он стережёт, и идёт к нему, где бы ни был. */
  wakeGuard(f) {
    if (f.dead || f.gone) return; const H = this.hero, g = this.grid; if (hyp(f.x - H.x, f.z - H.z) > 30) for (let i = 0; i < 12; i++) { const s = g.about(H.x, H.z, 14, 26, 420); if (!s || (g.los(H, s) && i < 11)) continue; f.x = s.x; f.z = s.z; f.path = null; f.vx = f.vz = 0; break; } f.seen = this.t + 14; /* столько помнит дорогу к герою */ f.alarm?.('pack');
  },
  /** Герой ушёл далеко: страж, который за ним погнался, снова стоит на своём месте. */
  backToPost(f, H) { const q = f.post; if (f.state === 'tomb' || hyp(f.x - q.x, f.z - q.z) < 3 || hyp(q.x - H.x, q.z - H.z) < 22) return; f.cancel(); f.x = q.x; f.z = q.z; f.state = 'idle'; f.path = f.wp0 = null; f.vx = f.vz = 0; },
  /** Герой подошёл к лестнице, стража её мертва, и рядом никого: лампы загораются, и дальше можно ходить прямо из Хольма. */
  updWay() {
    const P = this.place, H = this.hero, s = P.D?.stairs; if (!s || P.open || H.dead) return; const q = { x: s.x, z: s.j0 - .7 }; if (hyp(H.x - q.x, H.z - q.z) > 4.5 || ![[0, -.7], [0, .4], [-1.1, -.5], [1.1, -.5]].some(([a, b]) => this.grid.los(H, { x: s.x + a, z: s.j0 + b })) || this.stairGuard(P).length || this.foes.some(f => !f.dead && !f.gone && f.state !== 'tomb' && hyp(f.x - q.x, f.z - q.z) < 8)) return;
    P.open = true; this.run.way[P.n] = 1; this.saveSoon(); P.level.lamps.forEach((l, i) => this.after(.1 + i * .4, () => { l.on = 1; this.audio.play('fire', { x: l.x, z: l.z, v: .8 }); this.flash(l.x, l.z, [1.5, .75, .28], 5, 1.2, .5); this.fx.burst(14, l.x, 1.2, l.z, { r: .12, v0: .4, v1: 2, up: 1.5, life: .8, c: [2.1, .9, .25], s: .05, s1: .01, tile: 0 }); }));
    this.after(1, () => { const b = P.n + 1 === FLOORS ? this.bolts() : 0; if (P.n + 1 === FLOORS && this.run?.took[FLOORS]) this.ui?.note(_t('Спуск в чертог найден'), _t('Но там уже пусто')); else if (b) this.ui?.note(_t('Спуск в чертог найден'), _t`Но он заперт. Осталось донести до Хольма кристаллов: ${b}`); else this.ui?.note(_t('Путь вниз открыт'), _t`Теперь ${P.n + 1 === FLOORS ? _t('в чертог') : _t`на ярус ${P.n + 1}`} можно спуститься прямо из Хольма`, 'good'); });
  },

  // ---------- жизнь места ----------
  updPlace(dt) {
    const H = this.hero, P = this.place; this.level.life?.update(dt, H.x, H.z, H.wet); this.updWay(); this.updDeep(dt); this.updHoard(dt); this.updSecret(dt); this.tideCall(); for (const q of this.inter) { if (q.up) q.up(dt, this); else if (q.type === 'crystal' && !q.taken) { q.mesh.rotation.y += dt * .5; q.mesh.position.y = .94 + Math.sin(this.t * 1.5) * .05; if (hyp(H.x - q.x, H.z - q.z) < 16 && rnd.chance(dt * 9)) { const a = rnd.range(0, TAU); this.fx.p({ x: q.x + Math.cos(a) * .5, y: 1 + rnd.next(), z: q.z + Math.sin(a) * .5, vy: .5, life: 1.6, c: q.light.color, s: .05, s1: .01, tile: 6, sway: .4 }); } } else if (q.type === 'shrine' && !q.used) { q.mesh.userData.orb.position.y = 1.36 + Math.sin(this.t * 2) * .05; q.mesh.userData.orb.rotation.y += dt; } }
    for (const b of P.bars || []) { b.k = damp(b.k, b.on ? 1 : 0, 4, dt); b.m.material.uniforms.uK.value = b.k; b.m.visible = b.k > .02; if (b.k > .05) this.gfx.lf.add(b.x, 1, b.z + .5, 4.5, b.m.material.uniforms.uC.value.toArray(), .7 * b.k); }
    for (const t of P.traps) if (!t.done && !H.dead && hyp(H.x - t.x, H.z - t.z) < t.r && this.grid.los(t, H)) { t.done = true; this.audio.play('gate', { x: t.x, z: t.z, v: .8 }); this.shake(.3); this.ui?.note(_t('Гробницы открываются'), '', 'bad'); t.foes.forEach((f, i) => this.after(.15 + i * .22, () => { if (!f.dead) f.alarm('pack'); })); }
    if (this.pool?.holy) { this.holyT = (this.holyT || 0) + dt; if (this.holyT > .5) { this.holyT = 0; for (const f of this.live) if (f.wet && !f.dead && f.mat !== 'flesh' && f.dist < 20) this.hitFoe(f, { dmg: f.max * .015, src: 'zone', type: 'holy', quiet: true, raw: true }); } }
    if (this.dark !== this.darkT) { this.dark = Math.abs(this.dark - this.darkT) < .01 ? this.darkT : damp(this.dark, this.darkT, 3, dt); const k = 1 - .72 * this.dark; U.uAmbS.value.setRGB(...this.amb[0].map(v => v * k)); U.uAmbB.value.setRGB(...this.amb[1].map(v => v * k)); } P.up?.(dt, this); this.updFree(dt);
  },
};
