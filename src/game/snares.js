// То, что хозяева чертогов ставят в бой: чаши жизни, костяная ограда, могильные плиты. Чаши и ограду ломает герой, а плиту только сам колосс.
import * as THREE from 'three';
import { cupGeo, dropGeo2, fenceGeo } from '../gfx/snares.js';
import { slabGeo } from '../gfx/lords.js';
import { propMaterial } from './combat.js';
import { TAU, clamp, damp, rnd, hyp } from '../core/util.js';

const geo = new Map(), one = (k, f) => { let g = geo.get(k); if (!g) geo.set(k, g = f()); return g; };
export const LIFE = [1.75, .16, .22]; /* цвет чужой жизни: тот же, что у красных сфер здоровья */
const cupOf = c => one('c' + c.map(v => v.toFixed(2)), () => cupGeo(c)), lifeDrop = () => one('drop', () => dropGeo2([1.0, .07, .10])), fenceOf = i => one('f' + i, () => fenceGeo(i)), slabOf = st => one('p' + st, () => slabGeo(st));
/** Сетки собираются под занавесом, а не посреди боя. */
export const snareKit = (kind, c) => (kind === 'weeper' ? [cupOf(c), lifeDrop()] : kind === 'king' ? [0, 1, 2].map(fenceOf) : kind === 'colossus' ? [0, 1, 2].map(slabOf) : []);

const SHADE = .50; /* плита закрывает собой чуть меньше, чем занимает: край тени на полу честный */

export const Snares = {
  /** Поставить предмет. rise — за сколько он вырастает из пола; block — радиус преграды; hp — сколько ударов держит; own — его бьют и удары самого хозяина; deaf — удары героя ему нипочём, а преграда такая же прочная, как колонна. */
  snare(o) {
    const q = { snare: true, t: 0, rise: .5, hp: 1, r: .5, h: 1, s: 1, ry: 0, block: 0, life: 99, own: false, hitT: -9, wob: 0, dx: 0, dz: 0, up: null, broke: null, ...o }, m = q.mesh = new THREE.Mesh(q.geo, propMaterial());
    m.castShadow = true; m.position.set(q.x, -q.h, q.z); m.rotation.y = q.ry; m.scale.setScalar(q.s); this.gfx.scene.add(m); q.lv = this.level; q.grid = this.grid; this.snares.push(q); q.lv.breakables.push(q); return q;
  },
  updSnares(dt) {
    if (!this.snares.length) return; for (const q of [...this.snares]) {
      if (q.gone) continue; q.t += dt; const m = q.mesh, k = clamp(q.t / q.rise), e = 1 - (1 - k) ** 3; q.wob = damp(q.wob, 0, 7, dt); const w = Math.sin(q.t * 34) * q.wob;
      if (q.out > 0) { q.out -= dt; m.position.y = -q.h * (1 - clamp(q.out / .55)) ** 2; if (q.out <= 0) this.dropSnare(q); continue; }
      m.position.y = -q.h * (1 - e) + (k < 1 ? Math.sin(q.t * 60) * .02 : 0); m.rotation.set(q.dz * w, q.ry, -q.dx * w);
      if (k >= .6 && q.block && !q.blk) { q.blk = q.grid.addBlocker(q.x, q.z, q.block, q.deaf ? null : q); }
      if (q.t > q.life) { this.sinkSnare(q); continue; } q.up?.(dt, q);
    } this.snares = this.snares.filter(q => !q.gone);
  },
  /** Удар по предмету. Частые удары вихря или летящего клинка считаются по одному. foe — бил не герой. */
  hitSnare(q, dir, foe) {
    if (q.gone || q.out > 0 || q.t < q.rise * .6 || (foe && !q.own)) return; if (q.deaf && !foe) return q.ring?.(dir); if (this.t - q.hitT < .17) return; q.hitT = this.t; q.dx = dir[0]; q.dz = dir[1]; q.wob = .16;
    if (q.struck) return q.struck(q, dir, foe); if (--q.hp > 0) { this.audio.play(q.kind === 'cup' ? 'ice' : 'hitBone', { x: q.x, z: q.z, v: .8 }); this.fx.burst(9, q.x, .8 * q.h, q.z, { r: .25, dir: [dir[0], .5, dir[1]], cone: .8, v0: 1.2, v1: 3.6, life: .7, c: q.chip || [.6, .5, .4], s: .045, tile: 8, g: -10, add: 0, lit: 1, spin: 12, floor: 1 }); if (!foe) { this.shake(.08); this.hitStop(.03); } return; }
    this.breakSnare(q, dir, foe);
  },
  breakSnare(q, dir = [0, 0], foe) { if (q.gone) return; this.dropSnare(q); if (!foe && hyp(q.x - this.hero.x, q.z - this.hero.z) < 9) { this.shake(.16); this.hitStop(.045); } q.broke?.(q, dir, foe); },
  /** Отслужило: уходит в пол. */
  sinkSnare(q) { if (q.gone || q.out > 0) return; q.out = .55; this.freeSnare(q); q.fade?.(q); },
  freeSnare(q) { const B = q.lv.breakables, i = B.indexOf(q); if (i >= 0) B.splice(i, 1); if (q.blk) { q.grid.removeBlocker(q.blk); q.blk = null; } },
  dropSnare(q) { q.gone = true; this.freeSnare(q); q.mesh.removeFromParent(); q.drop?.removeFromParent(); if (q.line) q.line.alive = false; },
  /** Бой кончился. now — сразу и без следа (уходим с яруса), иначе всё рассыпается само. */
  clearSnares(now) { for (const q of [...this.snares]) if (now) this.dropSnare(q); else this.after(rnd.range(.1, .9), () => { if (!q.gone) this.breakSnare(q, [rnd.range(-1, 1), rnd.range(-1, 1)], true); }); if (now) this.snares = []; },
  cups() { let n = 0; for (const q of this.snares) if (q.kind === 'cup' && !q.gone && !(q.out > 0)) n++; return n; },

  // ---------- Ильва: чаши жизни ----------
  /** Чаша поит Ильву, пока цела. Разбитая отдаёт герою красную сферу. */
  cup(b, x, z, { hp = 2, life = 13, rate = .005 } = {}) {
    const c = b.color, q = this.snare({ kind: 'cup', geo: cupOf(c), x, z, r: .42, h: 1.36, s: 1.12, hp, rise: .75, life, block: .30, ry: rnd.range(0, TAU), chip: c.map(v => .25 + v * .45) }), d = q.drop = new THREE.Mesh(lifeDrop(), propMaterial()); d.position.set(x, -1, z); this.gfx.scene.add(d);
    this.fx.p({ x, y: .06, z, life: .9, c, a: .7, s: .3, s1: 1.5, tile: 5, mode: 2 }); this.audio.play('ice', { x, z, v: .55 }); q.full = 1;
    q.up = (dt, q) => {
      const on = q.t > q.rise + .25, H = this.hero; q.full = clamp(1 - (q.t - q.rise) / (q.life - q.rise)); const born = clamp((q.t - q.rise * .75) / .35); d.visible = q.full > .02 && born > 0; d.scale.setScalar((.35 + .85 * q.full) * born * (2 - born) + .001); d.position.set(x, 1.32 + Math.sin(q.t * 2.2) * .05, z); d.rotation.y += dt * .8; this.gfx.lf.add(x, 1.2, z, 3.8, [1.3, .22, .26], (.55 + .12 * Math.sin(q.t * 5)) * (.35 + .65 * q.full), .4);
      if (!on || b.dead) return; if (!q.line) { q.line = this.fx.thread({ a: { x, y: 1.36, z }, c: LIFE, c1: c.map((v, i) => .35 * LIFE[i] + .65 * v), w: .10, ta: .9, sag: .30 }); } const s = b.scale; q.line.b.x = damp(q.line.b.x || b.x, b.x, 14, dt); q.line.b.z = damp(q.line.b.z || b.z, b.z, 14, dt); q.line.b.y = b.y + 1.32 * s; q.line.ta = b.hidden ? .15 : .9; b.sip(b.max * rate * dt);
      if (rnd.chance(dt * 7)) this.fx.p({ x: x + rnd.range(-.15, .15), y: 1.35, z: z + rnd.range(-.15, .15), vy: .5, life: .7, c: LIFE, s: .06, s1: .01, tile: 0 }); void H;
    };
    q.broke = (q, dir) => { this.audio.play('smash', { x, z, v: .9 }); this.audio.play('ice', { x, z }); this.flash(x, z, [1.6, .3, .35], 5.5, 1.8, .4); const C = c.map(v => .2 + v * .7); this.fx.burst(26, x, .9, z, { r: .25, dir: [dir[0], .7, dir[1]], cone: 1, v0: 1.4, v1: 5, life: .8, c: C, s: .065, s1: .02, tile: 8, g: -10, add: .35, lit: .5, spin: 14, floor: 1 }); this.fx.burst(18, x, 1.3, z, { r: .12, v0: .6, v1: 2.6, up: .5, life: .9, c: LIFE, s: .07, s1: .01, tile: 0, drag: 1.4 }); this.fx.p({ x, y: .07, z, life: .45, c, a: .7, s: .3, s1: 1.8, tile: 5, mode: 2 }); if (q.full > .12 && !b.dead) this.spawnOrb(x, z); };
    q.fade = () => { if (q.line) q.line.alive = false; d.visible = false; }; return q;
  },

  // ---------- Вальгрим: костяная ограда ----------
  /** Кольцо кости вокруг боя. gap — сколько звеньев не выросло: туда можно выбежать. */
  fence(b, C, R, { gap = 0, life = 9, hp = 2, side = 0 } = {}) {
    const n = Math.round(R * TAU / 1.42), H = this.hero, L = []; for (let i = 0; i < n; i++) {
      const a = side + (i + .5) / n * TAU, off = Math.min(i, n - 1 - i); if (off < gap / 2) continue; /* проход смотрит в сторону side */ const r = [0, -.55, .55, -1, 1].map(v => R + v).find(r => this.grid.free(C.x + Math.sin(a) * r, C.z + Math.cos(a) * r, .30)); if (!r) continue; /* у колонны звено отступает, чтобы не осталось щели */ const x = C.x + Math.sin(a) * r, z = C.z + Math.cos(a) * r;
      this.after(off * .012, () => { if (b.dead || b.gone || this.level !== b.G.level) return; const q = this.snare({ kind: 'fence', geo: fenceOf(i % 3), x, z, r: .62, h: 2.0, s: rnd.range(.90, 1.06), hp, rise: .34, life: life + rnd.range(0, .5), block: .62, ry: a + rnd.range(-.10, .10), own: true, chip: [.72, .64, .48] }); this.fx.burst(5, x, .1, z, { r: .4, v0: .8, v1: 2.6, up: 1, life: .8, c: [.42, .37, .30], tile: 1, s: .16, s1: .50, add: 0, lit: 1, a: .5, drag: 2.2 }); this.fx.burst(4, x, .1, z, { r: .4, v0: 1.6, v1: 4, up: 1.4, life: .8, c: [.42, .38, .32], s: .06, tile: 8, g: -11, add: 0, lit: 1, spin: 12, floor: 1 });
        q.broke = (q, dir) => { this.audio.play('bones', { x, z, v: .8 }); this.fx.burst(20, x, .9, z, { r: .4, dir: [dir[0], .55, dir[1]], cone: .9, v0: 1.6, v1: 5.6, life: .95, c: [.74, .66, .50], s: .085, tile: 8, g: -11, add: 0, lit: 1, spin: 14, floor: 1 }); this.fx.burst(7, x, .5, z, { r: .4, v0: .5, v1: 1.8, life: 1.1, c: [.40, .35, .28], tile: 1, s: .24, s1: .8, add: 0, lit: 1, a: .42, drag: 2 }); }; }); L.push(i);
    }
    const d = hyp(H.x - C.x, H.z - C.z) || .01; if (!H.dead && Math.abs(d - R) < .8 && H.y < .6) this.hitHero(b.dmg * .7, { src: b, type: 'phys', dir: [(C.x - H.x) / d, (C.z - H.z) / d], kb: 7, heavy: true, parry: false }); /* вырос прямо под ногами */ return L.length;
  },

  // ---------- Колосс: могильные плиты ----------
  /** Плита с горба колосса. Герою её не разбить: она держит три удара самого хозяина. За ней не видно рёва, а на бегу он расшибается о неё. */
  slab(b, x, z, { ry = 0, i = 0, life = 28 } = {}) {
    const G = this, q = this.snare({ kind: 'slab', geo: slabOf(0), x, z, r: .56, h: 1.75, hp: 3, rise: .01, life, block: .56, own: true, deaf: true, ry, i, by: b }), chips = (n, d, y0 = .4, y1 = 1.4) => { G.fx.burst(n, x, rnd.range(y0, y1), z, { r: .35, dir: [d[0], .5, d[1]], cone: .9, v0: 1.4, v1: 5, life: .9, c: [.50, .48, .43], s: .075, tile: 8, g: -11, add: 0, lit: 1, spin: 13, floor: 1 }); G.fx.burst(Math.ceil(n / 3), x, .8, z, { r: .4, v0: .4, v1: 1.7, up: .3, life: 1.1, c: [.40, .38, .33], tile: 1, s: .24, s1: .85, add: 0, lit: 1, a: .42, drag: 2 }); };
    q.mesh.position.y = 0; q.tight = !this.unwedge(x, z, .56);
    q.ring = d => { if (G.t - (q.rt ?? -9) < .17) return; q.rt = G.t; q.wob = .02; q.dx = d[0]; q.dz = d[1]; G.audio.play('clang', { x, z, v: .5 }); G.fx.burst(6, x - d[0] * .3, 1.0, z - d[1] * .3, { r: .15, dir: [-d[0], .4, -d[1]], cone: .7, v0: 1.2, v1: 3.6, life: .35, c: [1.7, 1.1, .5], s: .04, s1: .01, tile: 6, g: -8 }); };
    q.struck = (q, d) => { if (--q.hp <= 0) return G.breakSnare(q, d, true); q.mesh.geometry = slabOf(3 - q.hp); q.wob = .05; chips(q.hp > 1 ? 16 : 26, d, q.hp > 1 ? .8 : 1.1, 1.5); G.audio.play('crash', { x, z, v: .8 }); };
    q.broke = (q, d) => { G.audio.play('crash', { x, z, v: 1.1 }); G.audio.play('slam', { x, z, v: .45 }); G.shake(.3); chips(40, d, .2, 1.4); G.fx.burst(9, x, .4, z, { r: .5, v0: .5, v1: 1.8, life: 1.4, c: [.38, .35, .30], tile: 1, s: .40, s1: 1.4, add: 0, lit: 1, a: .45, drag: 2 }); for (let k = 0; k < 14; k++) G.wreck.add('brick', x + rnd.range(-.4, .4), rnd.range(.2, 1.4), z + rnd.range(-.4, .4), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd.range(-1, 1), rnd.range(0, 6), rnd.range(-1, 1))), d[0] * rnd.range(1, 4) + rnd.range(-1.4, 1.4), rnd.range(.8, 3.4), d[1] * rnd.range(1, 4) + rnd.range(-1.4, 1.4), rnd.range(-1, 1), rnd.range(-1, 1), rnd.range(-1, 1), rnd.range(3, 9), rnd.range(.8, 1.75)); };
    q.fade = () => { G.audio.play('gate', { x, z, v: .22 }); G.fx.burst(12, x, .15, z, { r: .5, v0: .4, v1: 1.6, up: .6, life: 1, c: [.30, .24, .17], tile: 1, s: .24, s1: .8, add: 0, lit: 1, a: .45, drag: 2 }); }; return q;
  },
  slabs() { return this.snares.filter(q => q.kind === 'slab' && !q.gone && !(q.out > 0)); },
  /** Встало новое и прочное: кто оказался под ним, того сдвигает к краю. Нет — герою сдвинуться некуда. */
  unwedge(x, z, r) { let fit = true; for (const e of [this.hero, ...this.foes]) { if (!e || e.dead || e.gone || e.boss || e.fly) continue; const q = e === this.hero ? .36 : Math.min(.45, e.r), d = hyp(e.x - x, e.z - z); if (d >= r + q) continue; const k = d > .05 ? (r + q + .06) / d : 0, X = x + (k ? (e.x - x) * k : 0), Z = z + (k ? (e.z - z) * k : r + q + .06), p = this.grid.free(X, Z, q) ? { x: X, z: Z } : this.grid.near(X, Z, q, 2.5, (a, b) => hyp(a - x, b - z) >= r + q); if (p) { e.x = p.x; e.z = p.z; } else if (e === this.hero) fit = false; } return fit; },
  /** Докуда из точки видно в эту сторону: мешают стены, колонны и плиты. */
  sight(x, z, dx, dz, max, S = this.slabs()) { let m = this.grid.ray(x, z, dx, dz, max); for (const q of S) { const u = (q.x - x) * dx + (q.z - z) * dz, v = Math.abs((q.x - x) * dz - (q.z - z) * dx); if (u > 0 && v < SHADE) m = Math.min(m, Math.max(0, u - Math.sqrt(SHADE * SHADE - v * v))); } return m; },
  /** Видна ли из точки o точка p. */
  seen(o, x, z, S) { const d = hyp(x - o.x, z - o.z); return d < .05 || this.sight(o.x, o.z, (x - o.x) / d, (z - o.z) / d, d + .02, S) >= d - .02; },
  /** Ближайшее место, куда не достаёт взгляд босса: за плитой или за колонной. */
  cover(b, H, far = 9) {
    const g = this.grid, S = this.slabs(), L = S.map(q => ({ x: q.x, z: q.z, r: .56 + .40 })); for (const p of this.place?.D?.pillars || []) if (hyp(p.i + .5 - H.x, p.j + .5 - H.z) < far + 1) L.push({ x: p.i + .5, z: p.j + .5, r: 1.12 }); let best = null, bs = far;
    for (const q of L) { const a = hyp(q.x - b.x, q.z - b.z) || .01, ux = (q.x - b.x) / a, uz = (q.z - b.z) / a; for (const o of [0, .22, -.22]) { const c = Math.cos(o), s = Math.sin(o), x = q.x + (ux * c - uz * s) * q.r, z = q.z + (uz * c + ux * s) * q.r, d = hyp(x - H.x, z - H.z); if (d < bs && g.free(x, z, .33) && !this.seen(b, x, z, S)) { bs = d; best = { x, z, d }; } } } return best;
  },
};
