// Рург в натиск и в праздник. Драться он уже не может: после второго спуска не гнётся колено. Зато голос при нём:
// по колоколу он идёт к костру и, пока на площади мёртвые, подбадривает ученика. Советов не даёт, но при свете костра видит, куда бить, и рядом с ним удар сильнее (DIFF.mentor).
// А пока горит печать, он греется у огня вместе со всеми.
import { FOE as CL } from '../gfx/clips.js';
import { MENTOR } from './data.js';
import { damp, dampAng, rnd, hyp } from '../core/util.js';
import { _t } from '../lang.js';

const POST = { x: 26.0, z: 25.6 }, SPD = 1.55; // место у костра и шаг
const SAY = {
  start: [_t('Вот и урок. Сегодня без чучел!'), _t('Стой крепко. Хольм у тебя за спиной!')],
  dark: [_t('Темно, хоть глаз выколи. Бей на слух!'), _t('Огня нет. Слушай шаги!')],
  wave2: [_t('Ещё идут? Ну и пусть идут!'), _t('Одну отбили, отобьём и эту!')],
  wave3: [_t('Это последние. Дожмём, и по домам!'), _t('Последние! Давай!')],
  any: [_t('Давай! Ты сможешь!'), _t('За тобой весь Хольм!'), _t('Плечо помнит. Я же говорил!'), _t('Держись! Я рядом!')],
  praise: [_t('Вот это рука!'), _t('Чучелам такое и не снилось!'), _t('Вот этому я и учил!'), _t('Так их!')],
  low: [_t('Дыши! Ты ещё на ногах!'), _t('Не сегодня, слышишь?'), _t('Рано падать! Я тебя ещё не доучил!')],
  soul: [_t('Рано тебе туда! Назад, к нам!'), _t('Я оттуда дважды возвращался. И ты вернёшься!')],
  back: [_t('Вот так! Теперь их очередь бояться!'), _t('С возвращением! Добивай!')],
  won: [_t('Всё. Можно опустить меч.'), _t('До весны, глядишь, и доживём.')],
  lost: [_t('Погас. Значит, разожжём. Живые остались.'), _t('Ничего. Огонь дело наживное, а люди целы.')],
  cold: [_t('Ушли. Живые остались, и то хорошо.'), _t('Отстояли хоть стены. И то дело.')],
};
const CALM = new Set(['won', 'lost', 'cold']);

export const Mentor = {
  /** Натиск, костёр горит, и герой бьётся на глазах у наставника. */
  taught() { const R = this.raid; return !!R && !R.done && !!R.near && R.fire > 0; },
  /** Крик от костра. Обычно он молчит между криками секунд двенадцать, но к важному (force) голос находит сразу. */
  cheer(k, force) {
    const o = this.town?.folk?.find(f => f.id === 'trainer'), C = o?.duty, L = SAY[k]; if (!C || !L || !this.hero || this.mode === 'dungeon' || (!force && this.t < C.hush)) return false; const R = this.raid; if (!CALM.has(k) && (!R || R.done || R.lost)) return false; /* пока крик ждал своей очереди, всё уже кончилось */
    const gap = 3.2 - (this.t - C.last); if (force && gap > 0) { this.after(gap, () => this.cheer(k, true)); return false; } // прежний крик ещё не отзвучал
    const i = C.said[k] = ((C.said[k] ?? rnd.int(0, L.length - 1)) + 1) % L.length; if (!this.ui?.bubble?.(o, L[i], true)) return false;
    C.last = this.t; C.hush = this.t + rnd.range(11, 16); if (hyp(o.vx, o.vz) < .4) { C.act = 1.7; o.body?.rig.play(CALM.has(k) ? CL.talk : CL.urge, 1.7, { blend: .22 }); } return true;
  },
  /** Что сейчас сказать: сначала о ранах, потом о ловком ударе, а если давно тихо, просто подбодрить. */
  mentorTalk(C) {
    const R = this.raid, H = this.hero; if (!R || R.done || H.dead || H.soul) return; let n = 0; for (const f of R.foes) if (f.dead) n++; if (n > C.n) for (let i = C.n; i < n; i++) C.kills.push(this.t); C.n = n; while (C.kills.length && this.t - C.kills[0] > 3) C.kills.shift();
    const quiet = this.t - C.last; if (H.hp < H.s.maxHp * .3 && quiet > 5 && this.t > C.lowT) { if (this.cheer('low', true)) C.lowT = this.t + 25; } else if (C.kills.length > 2 && quiet > 7) { if (this.cheer('praise', true)) C.kills.length = 0; } else if (this.t - R.at > 15) this.cheer('any');
  },
  /** Шаг Рурга, пока он не у чучел. true — занят, обычные дела жителя подождут. */
  mentorStep(o, dt) {
    const R = this.raid, C = o.duty ||= { act: 0, hush: 0, last: -99, lowT: 0, stay: 0, n: 0, kills: [], said: {}, out: false }, fest = this.festive(), on = R ? !R.done : !!this.alarm?.rung || fest; if (R) o.q.off = true; if (!on && !C.out) return false;
    if (!C.out) { C.out = true; C.hush = this.t + 6; C.path = null; if (o.stone) { this.grid.removeBlocker(o.stone); o.stone = null; } } if (on) C.stay = this.t + 5; if (R) R.near = !this.hero.dead && !this.hero.soul && hyp(this.hero.x - o.x, this.hero.z - o.z) < MENTOR.near + (R.near ? .6 : 0); this.ottoRoom(o); C.act -= dt; this.mentorTalk(C);
    const H = this.hero, to = on || this.t < C.stay ? POST : o.home, dx = to.x - o.x, dz = to.z - o.z, d = hyp(dx, dz), hx = H.x - o.x, hz = H.z - o.z, near = !on || fest ? hyp(hx, hz) < 2.6 : !R && !!o.talking; /* пока открыто окно разговора, отсчёт стоит, и он дослушает */
    const step = (x, z, v, k) => { o.vx = damp(o.vx, x * v, k, dt); o.vz = damp(o.vz, z * v, k, dt); this.grid.move(o, o.vx * dt, o.vz * dt, .3); };
    if (d < .3 && to === o.home) { C.out = false; o.path = null; o.vx = o.vz = 0; o.stone = this.grid.addBlocker(o.home.x, o.home.z, .32); return false; } // снова у чучел
    if (d < .3 || near || C.act > 0) { step(0, 0, 0, 9); o.yaw = dampAng(o.yaw, fest && !near ? Math.atan2(23 - o.x, 23 - o.z) /* смотрит в огонь */ : Math.atan2(hx, hz), 6, dt); return true; }
    const q = o.way(this, to.x, to.z, dt) || { x: dx, z: dz, d }; step(q.x / q.d, q.z / q.d, Math.min(SPD, d * 2.5 + .3), 6); o.yaw = dampAng(o.yaw, Math.atan2(q.x, q.z), 6, dt); return true;
  },
};
