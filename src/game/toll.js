// Цена гибели, внизу и в Хольме. На «Страже» пропадает немного золота. На «Мученике» убийца уносит из сумки самую дорогую вещь:
// мёртвые всё перепродают, и она всплывает в кузнице у Торвина. Если сумка пуста, страдает кошель.
import * as THREE from 'three';
import { GRADES } from './data.js';
import { rnd, hyp, lerp, clamp, thou, TAU } from '../core/util.js';
import { crystalGeo, crystalMaterial } from '../world/objects.js';
import { FLOORS } from './pact.js';
import { GATE } from '../world/town.js';
import { _t } from '../lang.js';

const esc = s => String(s).replace(/[&<>]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));

export const TOLL = { gold: [.05, .10], price: 2.5, max: 24 }; // доля золота; во сколько раз выкуп дороже продажи; сколько вещей помнит кузнец
export const tollPrice = it => Math.round(it.price * TOLL.price);

export const Toll = {
  /** Герой пал: что пропало вместе с ним. { item, who }, { gold, who } или null, если брать нечего. who — кто унесёт. */
  rob(src) {
    const how = this.diff.rob; if (!how) return null; const H = this.hero, d = H.d; let out = null, it = null; if (how === 'item') for (const q of H.bag) if (!it || q.price > it.price) it = q;
    if (it) { H.bag.splice(H.bag.indexOf(it), 1); it.fresh = false; const L = (d.stolen ||= []); L.unshift(it); if (L.length > TOLL.max) { let w = 1; for (let i = 2; i < L.length; i++) if (L[i].price < L[w].price) w = i; L.splice(w, 1); } out = { item: it }; this.ui?.touch('bag'); }
    else { const n = Math.round(H.gold * rnd.range(...TOLL.gold)); if (n > 0) { H.gold -= n; out = { gold: n }; this.ui?.touch('gold'); } }
    if (out) { let who = src?.body && !src.dead && !src.gone && hyp(src.x - H.x, src.z - H.z) < 7 ? src : null, b = 14; if (!who) for (const f of this.foes) { if (f.dead || f.gone || f.hidden || f.dummy || !f.body) continue; const e = hyp(f.x - H.x, f.z - H.z); if (e < b) { b = e; who = f; } } out.who = who; } return out;
  },
  /** Что стало с добычей павшего. Сперва она падает рядом с телом, и убийца идёт за ней, потом кристаллы поднимаются над героем и летят обратно. Окно гибели ждёт, пока G.rite не кончится. */
  farewell(toll, bag) {
    if (!toll && !bag) return; const D = this.hero.down, R = this.rite = {}; let t = D ? (D.back ? .92 : 1.70) - D.t : .9; if (toll) { this.after(t, () => this.bagOut(toll)); t += 2.55; } if (bag) { this.after(t, () => this.giveBack(bag)); t += 2.05; } this.after(t, () => { if (this.rite === R) this.rite = null; });
  },
  /** Душа не вернулась из натиска: то, что было при павшем, тащат за врата. Начинается это на полпути от тела, чтобы игрок видел: герой сейчас у самых врат. */
  preyOff(prey) {
    const c = this.raid?.corpse?.s, to = { x: GATE.x + .35, z: GATE.z + .35 }, dx = (c?.x ?? 23) - to.x, dz = (c?.z ?? 23) - to.z, d = hyp(dx, dz) || 1, k = Math.min(1, 4.6 / d), R = this.rite = {}; this.after(.35, () => this.bagOut({ ...prey, who: to, from: { x: to.x + dx * k, z: to.z + dz * k } })); this.after(3.0, () => { if (this.rite === R) this.rite = null; });
  },
  /** Вещь или монеты выкатываются на пол, лежат у всех на виду, и их уносят. Если рядом никого, они уходят под пол. */
  bagOut({ item, gold, who, from }) {
    const H = this.hero, D = H.down, g = this.grid; if (!H.dead) return; const dx = D?.dx || 0, dz = D?.dz ?? 1, cx = from ? from.x : H.x + dx * .45, cz = from ? from.z : H.z + dz * .45; let p = null, bs = 99; for (const s of [1, -1]) for (const e of [.95, 1.25]) { const x = cx + dz * s * e, z = cz - dx * s * e, q = who ? hyp(who.x - x, who.z - z) + e : e; if (q < bs && g.free(x, z, .22) && !g.wet(x, z)) { bs = q; p = { x, z }; } } p ||= g.near(cx, cz, .3, 3) || { x: cx, z: cz };
    const n0 = this.loot.length; if (item) { const l = this.spawnItem(item, cx, cz); l.tx = p.x; l.tz = p.z; } else this.spawnGold(gold, cx, cz); const L = this.loot.slice(n0); L.forEach((l, i) => { l.stolen = true; if (!item) { l.tx = p.x + (l.tx - cx) * .45; l.tz = p.z + (l.tz - cz) * .45; } void i; });
    const c = item ? GRADES[item.grade].rgb : [1.5, 1.0, .32], what = item ? esc(item.name) : _t`${thou(gold)} золота`, tag = this.ui?.tag(L[0], `${item ? _t('Выпало из сумки') : _t('Выпало из кошеля')}: <b>${what}</b>`, item ? GRADES[item.grade].c : '#ffd75c'); this.audio.play(item ? 'item' : 'coin', { x: cx, z: cz, p: .85 }); if (who) who.errand = { x: p.x, z: p.z, r: .55 };
    this.after(1.55, () => {
      const T = .85, S = L.map(l => ({ l, x: l.x, z: l.z, y: l.y, d: item ? 0 : rnd.range(0, .22) })), tall = who ? 1.05 * (who.scale || 1) : -.55; for (const l of L) if (l.beam) l.beam.alive = false; this.audio.play(item ? 'item' : 'coin', { x: p.x, z: p.z, p: .7 }); tag?.set(`${_t`Унесено: <b>${what}</b>`}`);
      this.ghosts.push({ t: 0, dur: T + (item ? 0 : .22), up: (dt, q) => { for (const s of S) { const k = clamp((q.t - s.d) / T), e = k * k * (3 - 2 * k), l = s.l; l.x = lerp(s.x, who ? who.x : s.x, e); l.z = lerp(s.z, who ? who.z : s.z, e); l.y = lerp(s.y, tall, e) + Math.sin(k * Math.PI) * (who ? .45 : .12); l.mesh.scale.setScalar(1 - .75 * clamp((k - .62) / .38)); l.mesh.rotation.y += dt * 4; } const l = S[0].l; this.gfx.lf.add(l.x, l.y + .2, l.z, 2.8, c, .8); if (rnd.chance(dt * 45)) this.fx.p({ x: l.x + rnd.range(-.12, .12), y: l.y + rnd.range(-.05, .2), z: l.z + rnd.range(-.12, .12), vy: -.25, life: .7, c, s: .05, s1: .01, tile: item ? 6 : 0 }); },
        end: () => { for (const l of L) this.dropMesh(l); tag?.off(); const x = who ? who.x : p.x, z = who ? who.z : p.z; this.fx.burst(12, x, Math.max(.1, tall), z, { r: .2, v0: .4, v1: 1.6, up: .4, life: .7, c, s: .05, s1: .01, tile: 6 }); if (who && !who.dead) { const a = Math.atan2(who.x - H.x, who.z - H.z), w = g.near(who.x + Math.sin(a) * 6, who.z + Math.cos(a) * 6, .5, 4); who.errand = w ? { x: w.x, z: w.z, r: .2 } : null; } } });
    });
  },
  /** Кристаллы поднимаются над павшим и улетают туда, откуда он их взял: свой — к пьедесталу, чужие — сквозь своды на свои ярусы. */
  giveBack({ list }) {
    const H = this.hero, P = this.place, q0 = P?.crystal, at = H.body?.joint?.('spine', {}) || { x: H.x, z: H.z }, c = q0?.light.color || [.55, .85, 1.5], n = list.length, a0 = rnd.range(0, TAU), A = .75, B = .45, C = .80; if (!H.dead) return;
    const lead = { x: at.x, y: 1, z: at.z }, tag = this.ui?.tag(lead, n > 1 ? _t('Кристаллы возвращаются на свои ярусы') : list[0] < FLOORS ? _t`Кристалл возвращается на ярус ${list[0]}` : _t('Великий кристалл возвращается в чертог'), '#bfe2ff'); this.audio.play('crystal', { v: .7 }); this.flash(at.x, at.z, c, 6, 1.6, .8); this.fx.wave({ x: at.x, y: .4, z: at.z, r: 2.6, dur: .7, k: .7, flat: 0 });
    list.forEach((f, i) => {
      const own = q0 && P.n === f && q0.taken, m = own ? q0.mesh : new THREE.Mesh(crystalGeo(f * 7 + 3, 6, f < FLOORS ? 1 : 1.35), crystalMaterial(c.map(v => .12 + v * .8), 1.25)), r = n > 1 ? .42 : 0, ox = Math.sin(a0 + i / n * TAU) * r, oz = Math.cos(a0 + i / n * TAU) * r; if (!own) this.gfx.scene.add(m); m.visible = true;
      const far = own ? hyp(q0.x - at.x, q0.z - at.z) : 9, near = own && far < 17, tx = own ? (near ? q0.x : at.x + (q0.x - at.x) / far * 15) : at.x + ox * 3, tz = own ? (near ? q0.z : at.z + (q0.z - at.z) / far * 15) : at.z + oz * 3, ty = near ? .92 : own ? 3.4 : 10;
      this.ghosts.push({ t: 0, dur: A + B + C, up: (dt, o) => { const u = clamp(o.t / A), e = 1 - (1 - u) ** 3, k = clamp((o.t - A - B) / C), w = k * k, x = at.x + ox * e, z = at.z + oz * e, y = .15 + 1.45 * e + Math.sin(o.t * 5) * .03 * e; m.position.set(lerp(x, tx, w), lerp(y, ty, w) + (near ? Math.sin(k * Math.PI) * 1.2 : 0), lerp(z, tz, w)); m.scale.setScalar(lerp(.12 + .43 * e, near ? 1 : .5, w)); m.rotation.y += dt * (2 + 7 * k); const p = m.position; this.gfx.lf.add(p.x, p.y + .3, p.z, 4.2, c, .9 * e); if (!i) { lead.x = p.x; lead.y = p.y + .35; lead.z = p.z; if (k > .55) tag?.off(); }
        for (let s = dt * (24 + 70 * k) + rnd.next(); s > 1; s--) this.fx.p({ x: p.x + rnd.range(-.14, .14), y: p.y + rnd.range(0, .5), z: p.z + rnd.range(-.14, .14), vy: -.15, life: .8, c: c.map(v => v * 1.3), s: .06, s1: .01, tile: rnd.chance(.3) ? 6 : 0 }); },
        end: () => { tag?.off(); if (!own) { this.gfx.scene.remove(m); return; } m.position.set(q0.x, .92, q0.z); m.scale.setScalar(1); q0.light.on = 1; if (near && this.rite) { this.flash(q0.x, q0.z, c, 8, 2, .8); this.fx.wave({ x: q0.x, y: 1.1, z: q0.z, r: 3, dur: .6, k: .8, flat: 0 }); } } });
      if (!i) this.after(A + B, () => this.audio.play('wave', { x: at.x, z: at.z, v: .5 }));
    });
  },
};
