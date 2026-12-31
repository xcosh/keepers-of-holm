// Статуя хранителя. Когда на Хольм идут мёртвые, в её ладонях загорается огонёк: камень узнаёт звёзды героя.
// Прикоснёшься, и огонёк уходит к тебе золотым щитом (IDOL). Ладони пустеют, а через минуту он загорается снова.
// Пока горит печать, огонёк не гаснет, но щита не даёт: защищаться не от кого.
import { IDOL } from './data.js';
import { damp, rnd } from '../core/util.js';

export const Idol = {
  /** Горит ли огонёк: только в натиск, для живого героя и когда прошла минута с прошлого раза. */
  idolLit() { const R = this.raid, H = this.hero; return this.mode === 'raid' && !!R && !R.done && !(R.idol > 0) && !!H && !H.dead && !H.soul; },
  touchIdol() {
    if (!this.idolLit()) return; const H = this.hero, I = this.town.level.idol, fx = this.fx, c = [1.5, 1.15, .45]; this.raid.idol = IDOL.wait; H.d.seen.idol = 1; H.shelter(IDOL.k, IDOL.t); this.town.idolQ.off = true;
    fx.burst(14, I.x, I.y + .05, I.z, { r: .10, v0: .4, v1: 1.6, up: .8, life: .6, c, s: .05, s1: .01, tile: 6 }); fx.burst(22, H.x, 1.0, H.z, { r: .6, v0: .3, v1: 1.6, up: .9, life: .8, c, s: .06, s1: .01, tile: 6 }); this.flash(H.x, H.z, [1.3, .95, .40], 4, .8); this.audio.play('holy', { v: .6 });
  },
  updIdol(P, dt) {
    const I = P.level.idol, S = P.level.star, R = this.raid, lit = this.idolLit(), on = lit || P.level.feast.w > Math.hypot(I.x - S.x, I.z - S.z) /* волна света от звезды дошла до статуи */; if (R?.idol > 0) R.idol -= dt; P.idolQ.off = !lit; I.f.on = I.l.on = damp(I.f.on, on ? 1 : 0, on ? 2.5 : 6, dt); if (on && rnd.chance(dt * 1.6)) this.fx.p({ x: I.x + rnd.range(-.04, .04), y: I.y + .12, z: I.z + rnd.range(-.04, .04), vy: rnd.range(.25, .5), life: 1.1, c: [1.6, 1.0, .35], s: .022, s1: .005, tile: 0 });
  },
};
