// Дозор Отто. Пока в городе мёртвые, стражник не стоит столбом: идёт за теми, кто прошёл мимо него,
// бьёт и возвращается к вратам. Бьёт слабо, по единице, и его самого задевают тоже по единице.
// Польза в другом: кого он достал мечом, тот оборачивается на него и на время забывает про героя.
import { FOE as CL } from '../gfx/clips.js';
import { angDiff, damp, dampAng, rnd, hyp } from '../core/util.js';
import { _t } from '../lang.js';

/** see — как далеко замечает; leash — как далеко отходит от поста; hp — сколько ударов держит; rest — сколько секунд переводит дух; bait — на сколько секунд отвлекает. */
export const OTTO = { see: 9, leash: 13, reach: 1.15, spd: 3.5, back: 2.2, hp: 10, rest: 10, bait: 3.4, every: 1.7 };
const SAY = { go: [_t('Стой, тварь!'), _t('Куда? Ко мне!'), _t('Не пройдёшь!')], down: [_t('Дух… переведу…'), _t('Сейчас… встану…')], up: [_t('Ещё держусь!'), _t('Рано меня хоронить!')], home: [_t('Все? Тогда я снова на посту.'), _t('Ну вот. Тихо.')] };

export const Watch = {
  /** Чья очередь: ближайший мёртвый недалеко от поста. Того, за кем уже идёт, Отто не бросает. */
  ottoPrey(o) {
    let b = null, bs = 1e9; for (const f of this.live) { if (f.dead || f.gone || f.hidden || f.dummy || !f.body || f.state === 'tomb' || hyp(f.x - o.home.x, f.z - o.home.z) > OTTO.leash) continue; const d = hyp(f.x - o.x, f.z - o.z), s = d - (f === o.duty.prey ? 2 : 0) + (f.bait ? 1.5 : 0); if (d < OTTO.see && s < bs) { bs = s; b = f; } } return b;
  },
  /** Сквозь стражника не пройти: и героя, и мёртвых он мягко отодвигает. */
  ottoRoom(o) {
    const H = this.hero, out = (q, r) => { const dx = q.x - o.x, dz = q.z - o.z, d = hyp(dx, dz) || .01, m = .30 + r; if (d < m) this.grid.move(q, dx / d * (m - d), dz / d * (m - d), Math.min(r, .3)); }; if (!H.dead && !H.soul && H.ghost <= 0 && H.y < .5) out(H, H.r);
    this.sentry = this.mode === 'raid' || this.strayN > 0 ? o : null; /* мёртвые видят, где он стоит, и обходят */ if (this.sentry) for (const f of this.near(o.x, o.z, .3)) if (!f.dummy && !f.d.big && f.state !== 'tomb') out(f, f.r * .8);
  },
  ottoSay(o, k) { if (o.body && hyp(o.x - this.hero.x, o.z - this.hero.z) < 14) this.ui?.bubble?.(o, rnd.pick(SAY[k])); },
  /** Шаг дозора. true — Отто занят, обычные дела жителя подождут. */
  ottoStep(o, dt) {
    this.ottoRoom(o); const W = o.duty ||= { hp: OTTO.hp, down: 0, cd: 0, act: 0, prey: null, out: false }, on = W.on = this.raid ? !this.raid.done : this.strayN > 0; o.q.off = on || W.out; /* на службе не до разговоров, и подпись не закрывает врагов */ W.cd -= dt; if (!on && !W.out && W.down <= 0 && W.act <= 0) { W.hp = OTTO.hp; return false; }
    const step = (x, z, v, k) => { o.vx = damp(o.vx, x * v, k, dt); o.vz = damp(o.vz, z * v, k, dt); this.grid.move(o, o.vx * dt, o.vz * dt, .3); }, turn = (a, k = 9) => { o.yaw = dampAng(o.yaw, a, k, dt); }; W.out = true;
    if (W.down > 0) { step(0, 0, 0, 9); if ((W.down -= dt) <= 0) { W.hp = OTTO.hp; o.body?.rig.stop(.5); this.ottoSay(o, 'up'); } return true; } // присел, опершись на меч
    if (W.act > 0) { W.act -= dt; step(0, 0, 0, 10); if (W.prey && !W.prey.dead) turn(Math.atan2(W.prey.x - o.x, W.prey.z - o.z)); return true; }
    const f = on ? this.ottoPrey(o) : null; if (f && f !== W.prey && !W.said) { W.said = true; this.ottoSay(o, 'go'); } W.prey = f;
    if (f) {
      const dx = f.x - o.x, dz = f.z - o.z, d = hyp(dx, dz) || .01; o.path = d < f.r + 2.5 || this.grid.walkLine(o.x, o.z, f.x, f.z, .3) ? null : o.path; if (d < f.r + OTTO.reach) { step(0, 0, 0, 10); turn(Math.atan2(dx, dz)); if (W.cd <= 0) this.ottoHit(o, f); return true; }
      const q = o.path === null ? { x: dx, z: dz, d } : o.way(this, Math.round(f.x), Math.round(f.z), dt) || { x: dx, z: dz, d }; step(q.x / q.d, q.z / q.d, OTTO.spd, 7); turn(Math.atan2(q.x, q.z)); if (o.path === null) o.path = undefined; return true;
    }
    const hx = o.home.x - o.x, hz = o.home.z - o.z, h = hyp(hx, hz); if (h < .22) { W.out = W.said = false; o.path = null; o.vx = o.vz = 0; if (!on) this.ottoSay(o, 'home'); return false; } // снова на посту
    const q = o.way(this, o.home.x, o.home.z, dt) || { x: hx, z: hz, d: h }; step(q.x / q.d, q.z / q.d, Math.min(OTTO.back, h * 3 + .3), 6); turn(Math.atan2(q.x, q.z), 6); return true;
  },
  ottoHit(o, f) {
    const W = o.duty; W.cd = OTTO.every * rnd.range(.9, 1.3); W.act = .85; o.body?.rig.play(rnd.chance(.6) ? CL.swing : CL.chop, .95, { blend: .12 }); this.after(.34, () => { if (W.down <= 0) this.audio.play('swing', { x: o.x, z: o.z, v: .35 }); });
    this.after(.5, () => {
      const dx = f.x - o.x, dz = f.z - o.z, d = hyp(dx, dz) || 1; if (W.down > 0 || f.dead || f.gone || f.state === 'tomb' || d > f.r + OTTO.reach + .8) return; this.hitFoe(f, { dmg: 1, src: 'foe', type: 'phys', x: o.x, z: o.z }); if (f.dead) return; if (f.state !== 'fight') f.alarm('pack');
      if (!f.d.big) { f.kx += dx / d * 2.4; f.kz += dz / d * 2.4; } if (!f.act?.armor) f.body?.rig.flinch(dx / d, dz / d, .7); f.bait = { o, t: OTTO.bait };
    });
  },
  /** Удар пришёлся рядом с Отто: каждый снимает единицу. Возвращает true, если задело. */
  ottoHurt(x, z, r, yaw = 0, arc = 9) {
    if (this.mode === 'dungeon') return false; const o = this.town?.folk?.find(f => f.id === 'guard'), W = o?.duty; if (!W || !(W.on || W.out) || W.down > 0 || o.hid) return false; const dx = o.x - x, dz = o.z - z, d = hyp(dx, dz); if (d > r + .35 || (d > .5 && Math.abs(angDiff(yaw, Math.atan2(dx, dz))) > arc)) return false;
    if (this.t - (W.hurtT ?? -9) < .3) return true; W.hurtT = this.t; W.hp--; this.audio.play('block', { x: o.x, z: o.z, v: .5 }); if (this.set.numbers) this.text(o.x, 2.0, o.z, '−1', { c: '#d8cfc0', s: 14 }); this.fx.burst(5, o.x, 1.15, o.z, { v0: 1, v1: 3, life: .3, c: [1.6, 1.2, .6], s: .035, s1: .01, tile: 3, mode: 1, g: -6 });
    if (W.hp > 0) { if (W.act <= 0) o.body?.rig.flinch(dx / (d || 1), dz / (d || 1), .8); return true; } W.down = OTTO.rest; W.act = 0; W.prey = null; o.body?.rig.play(CL.kneel, .9, { blend: .2 }); this.ottoSay(o, 'down'); return true;
  },
};

/** Приманка: мёртвый, которого достал Отто, идёт на него и бьёт, пока герой не подойдёт сам. Вызывается из Foe.brain. */
export function lured(f, dt) {
  const G = f.G, B = f.bait, o = B.o; if ((B.t -= dt) <= 0 || o.hid || !o.duty || o.duty.down > 0 || f.dist < 2.4 || f.boss || f.has('call') || !['melee', 'shield', 'pack', 'phase', 'brute'].includes(f.role)) { f.bait = null; return false; }
  if (f.tok) f.free(); const dx = o.x - f.x, dz = o.z - f.z, d = hyp(dx, dz), face = Math.atan2(dx, dz); if (d > f.r + 1.05) { f.go(o.x, o.z, f.spd * .9, dt); return true; } f.stand(dt, face); if (f.cd.a > 0 || Math.abs(angDiff(f.yaw, face)) > .6) return true;
  f.cd.a = rnd.range(1.5, 2.4); const claw = f.role === 'pack' || f.role === 'phase'; f.start({ id: 'jab', clip: claw ? CL.claw : CL.swing, dur: .95 * f.tele, trail: f.wp ? [.42, .70] : null, up: q => { f.vx = damp(f.vx, 0, 10, q); f.vz = damp(f.vz, 0, 10, q); if (f.act.k < .4) f.yaw = dampAng(f.yaw, Math.atan2(o.x - f.x, o.z - f.z), 8, q); }, evs: [[.38, () => G.audio.play('swing', { x: f.x, z: f.z, v: .4 })], [claw ? .42 : .54, () => f.strike({ range: Math.max(1.3, f.d.range || 1.5), arc: 1.2, dmg: .85 })]] }); return true;
}
