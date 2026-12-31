// Вещи в окнах: значок рисуется с настоящей сетки предмета, рядом описание и сравнение.
import { thou } from '../core/util.js';
import * as THREE from 'three';
import { itemGeo, dyeOf } from '../gfx/itemgeo.js';
import { AFFIX, GRADES, LEGEND } from '../game/data.js';
import { kindName, genOf, choices, verdict, rows, canWear } from '../game/items.js';
import { arrows } from './icons.js';
import { raster } from './iconraster.js';
import { _t, mid, point } from '../lang.js';

const POSE = { weapon: [.0, .35, -.72], helm: [.10, -.48, 0], chest: [.04, -.38, 0], gloves: [.05, -.15, 0], boots: [.18, -.75, 0], amulet: [0, .12, 0], ring: [-.12, .5, .12] };
const turn = slot => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...POSE[slot], slot === 'weapon' ? 'ZYX' : 'XYZ'));
const keyOf = it => it.slot === 'weapon' ? `w${it.seed}:${it.grade}:${it.el || ''}` : it.slot === 'ring' || it.slot === 'amulet' ? `${it.slot}${it.seed}:${it.grade}` : `${it.slot}${it.tier}:${it.slot === 'chest' ? dyeOf(it) : 0}`;

export class ItemIcons {
  constructor() { this.done = new Map(); this.busy = new Map(); this.q = []; this.jobs = []; this.live = new Set(); this.S = 112; }
  /** Ждёт ли какой-нибудь видимый значок: тогда лепке даётся больше времени. */
  get hot() { for (const i of this.live) { if (i.isConnected) return true; this.live.delete(i); } return false; }
  /** Приготовить значки заранее, чтобы сумка открывалась уже с картинками. */
  want(list) { for (const it of list) if (it && !this.done.has(keyOf(it))) this.q.push({ it, k: keyOf(it), img: null }); }
  /** Поставить значок в <img>; если его ещё нет, он появится, как только нарисуется. */
  put(img, it) { const k = keyOf(it), u = this.done.get(k); img.dataset.k = k; if (u) { img.src = u; return; } this.live.add(img); this.q.unshift({ it, k, img }); }
  /** Каждый кадр: заказать до n новых сеток и рисовать начатые значки не дольше ms. */
  step(n = 2, ms = 1) {
    while (this.q.length && n-- > 0) {
      const j = this.q.shift(), u = this.done.get(j.k), w = this.busy.get(j.k); if (u) { this._set(j, u); continue; }
      if (w) { w.push(j); if (j.img) itemGeo(j.it, null, false, true); continue; } // уже готовится; видимому значку — без очереди
      this.busy.set(j.k, [j]); itemGeo(j.it, g => this.jobs.push({ k: j.k, gen: raster(g, turn(j.it.slot), this.S) }), false, !!j.img?.isConnected);
    }
    if (!this.jobs.length) return; const t = performance.now(), seen = q => this.busy.get(q.k)?.some(j => j.img?.isConnected); if (this.jobs.length > 1 && !this.jobs[0].on) { const i = this.jobs.findIndex(seen); if (i > 0) this.jobs.unshift(this.jobs.splice(i, 1)[0]); }
    do { const q = this.jobs[0], r = q.gen.next(); q.on = true; if (r.done) { this.jobs.shift(); this._save(q.k, r.value); } } while (this.jobs.length && performance.now() - t < ms);
  }
  _set(j, u) { if (!j.img) return; this.live.delete(j.img); if (j.img.dataset.k === j.k) j.img.src = u; }
  _save(k, px) {
    if (!this.cv) { this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = this.S; this.cx = this.cv.getContext('2d', { willReadFrequently: true }); } // холст в обычной памяти, видеокарта не нужна
    this.cx.putImageData(new ImageData(px, this.S, this.S), 0, 0);
    this.cv.toBlob(b => { const u = URL.createObjectURL(b), w = this.busy.get(k) || []; this.busy.delete(k); this.done.set(k, u); if (this.done.size > 400) { const [o, v] = this.done.entries().next().value; this.done.delete(o); URL.revokeObjectURL(v); } for (const j of w) this._set(j, u); });
  }
}

export const num = v => point(Math.round(v * 10) / 10);
export { thou };
/** Сколько сыграно: 48 мин, 11 ч 32 мин. */
export const hours = t => { const m = Math.floor(t / 60); return m < 60 ? _t`${m} мин` : _t`${thou(Math.floor(m / 60))} ч ${m % 60} мин`; };
const SPEED = v => { const q = Math.round(v * 10); return q > 10 ? _t('высокая') : q < 10 ? _t('низкая') : _t('средняя'); }; // по округлённому числу: игрок видит его рядом
export const gradeName = it => GRADES[it.grade].f[genOf(it)];
/** Вторая строка описания: «Редкая кольчуга». У легендарных своё имя, поэтому называем только место: «Легендарный шлем». */
const LEG = { helm: _t('Легендарный шлем'), chest: _t('Легендарный доспех'), gloves: _t('Легендарные перчатки'), boots: _t('Легендарные сапоги'), amulet: _t('Легендарный амулет'), ring: _t('Легендарное кольцо') };
const whatIs = it => (it.power && LEG[it.slot]) || gradeName(it) + (it.name === kindName(it) ? '' : ' ' + mid(kindName(it)));
const body = (it, high) => `<div class="nm g${it.grade}">${it.name}</div><div class="dim">${whatIs(it)} · ${high ? `<b class="bad">${_t`нужен уровень ${it.L}`}</b>` : _t`уровень ${it.L}`}</div><hr>${it.dmg ? `<div class="big1">${it.dmg[0]}–${it.dmg[1]}</div><div class="dim">${_t`урон · скорость ударов ${num(it.spd)} (${SPEED(it.spd)})`}</div>` : ''}${it.arm ? `<div class="big1">${it.arm}</div><div class="dim">${_t('броня')}</div>` : ''}${it.aff.length ? (it.dmg || it.arm ? '<hr>' : '') + it.aff.map(a => `<div class="ln aff">${AFFIX[a.k].t(point(a.v))}</div>`).join('') : ''}${it.power ? `<hr><div class="pw">${LEGEND[it.power].text}</div>` : ''}`;
/** Что изменится у героя, если надеть вещь: было → станет, теми же словами, что в окне героя. */
function change(c) {
  const v = verdict(c), T = v === 2 ? ['good', _t('Лучше')] : v === -2 ? ['bad', _t('Хуже')] : v ? ['', _t`Одно растёт, другое падает${v === 1 ? _t(': в целом лучше') : v === -1 ? _t(': в целом хуже') : ''}`] : ['dim', _t('Почти то же самое')];
  return `<hr><div class="cmp"><div class="ct ${T[0]}">${arrows(v)}${T[1]}</div>${rows(c).map(([n, x, y, up]) => `<div class="r"><span>${n}</span><b>${x === '' ? '' : `${x} → `}<i class="${up ? 'good' : 'bad'}">${y}</i></b></div>`).join('')}</div>`;
}
/** Описание вещи. h — герой для сравнения, on — вещь уже надета. Рядом показываем ту, что надета сейчас. */
export function itemTip(it, { h, on, price, sell, foot } = {}) {
  let s = body(it, h && !canWear(h, it)), old = ''; if (h && !on) { const [c, c2] = choices(h, it), was = c => h.gear[c.slot]; const worn = (q, t, on = '') => `<div class="was${on}"><div class="dim">${t}</div>${body(was(q))}</div>`; s += change(c); /* вывод всегда под новой вещью, а рядом то, что надето: из двух колец одно снимется, другое останется */ if (c2) old = worn(c, _t('Снимется'), ' on') + worn(c2, _t('Останется')); else if (was(c)) old = worn(c, _t('Сейчас надето')); }
  if (on) s += `<hr><div class="dim">${_t('Надето')}</div>`; if (price) s += `<hr><div>${_t('Цена:')} <b class="${h && h.gold < price ? 'bad' : 'gold'}">${thou(price)}</b></div>`; if (sell) s += `<hr><div>${_t('Продать за')} <b class="gold">${thou(sell)}</b></div>`; if (foot) s += `<div class="dim" style="margin-top:.35rem;font-size:.95rem">${foot}</div>`;
  return old ? `<div class="duo"><div>${s}</div>${old}</div>` : s;
}
