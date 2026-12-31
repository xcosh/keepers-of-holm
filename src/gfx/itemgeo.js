// Сетки вещей: лежат на полу и рисуются на значках. Доспехи берутся из той же лепки, что и сам герой.
import * as THREE from 'three';
import { mergeGeometries } from './merge.js';
import { heroSculpt } from './models.js';
import { gloveSculpt, bootSculpt } from './wear.js';
import { sculptGeo, sculptLater, dropGeo } from './body.js';
import { swordSpec, swordGeo, Forma, GLOWS } from './gear.js';
import { RNG, TAU } from '../core/util.js';

const PART = {
  helm: (b, m, op) => b === 'head' ? !['skin', 'hair', 'eye'].includes(m) : false,
  chest: (b, m) => ['chest', 'spine', 'pelvis', 'uarmL', 'uarmR', 'skF', 'skB', 'skL', 'skR'].includes(b) && m !== 'hp' && !(b.startsWith('uarm') && (m === 'cloth' || m === 'mail')),
};
const part = (slot, t, dye) => () => { if (slot === 'gloves') return gloveSculpt(t); if (slot === 'boots') return bootSculpt(t); const d = heroSculpt({ chest: t, helm: slot === 'helm' ? t : 0, gloves: 0, boots: 0, dye, item: true, glow: t >= 3 ? [1, .62, .18] : null }); d.sculpt.only(PART[slot]); d.voxel = slot === 'chest' ? .0165 : .0120; return d; };
export const dyeOf = it => (it ? (it.grade >= 4 ? 8 : it.grade === 0 ? [3, 1, 0, 8][it.tier] : it.seed % 10) : 3);
const done = new Map(), uniq = []; // uniq: мечи и украшения, каждое со своей сеткой; храним последние
/** Поставить вещь в начало координат, лицом к зрителю. */
function settle(slot, geo) {
  let g = geo.clone(); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight');
  const flip = q => { const b = q.clone(); b.scale(-1, 1, 1); const i = b.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 2]; i[k + 2] = t; } return b; }; // правая пара к левой
  if (slot === 'boots') { const b = flip(g); g.rotateY(.30); g.translate(.076, 0, .02); b.rotateY(-.22); b.translate(-.070, 0, -.04); g = mergeGeometries([g, b]); }
  if (slot === 'gloves') { const b = flip(g); g.rotateZ(-.30); g.translate(.080, 0, .035); b.rotateZ(.36); b.translate(-.078, .012, -.035); g = mergeGeometries([g, b]); g.scale(1.2, 1.2, 1.2); }
  g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}
function trinket(it) {
  const f = new Forma(), r = new RNG(it.seed + 5), GOLD = { c: [.95, .66, .24], rough: .28, metal: 1, detail: .4 }, SIL = { c: [.74, .76, .84], rough: .25, metal: 1, detail: .4 }, m = r.chance(.6) ? GOLD : SIL, gemC = r.pick([[.10, .34, 1], [1, .10, .14], [.12, .85, .35], [.75, .22, 1], [1, .62, .10], [.2, .85, .95]]), gem = { c: it.grade >= 4 ? [1.2, .5, .1] : gemC, rough: .08, metal: 0, glow: .35 + it.grade * .22, detail: 0 };
  const torus = (R, q, n, k, y, sq = 1, rx = 0) => { const rings = []; for (let i = 0; i <= n; i++) { const a = i / n * TAU, l = []; for (let j = 0; j < k; j++) { const b = j / k * TAU, d = R + Math.cos(b) * q; l.push([Math.cos(a) * d, y + Math.sin(a) * d * sq, Math.sin(b) * q + rx]); } rings.push(l); } f.loft(rings.map(l => [...l].reverse()), m); };
  if (it.slot === 'ring') { torus(.12, .018 + .004 * (it.grade > 1), 26, 8, 0); f.lathe([[0, .10], [.045, .115], [.052, .135], [.040, .150], [0, .152]], 10, m); f.lathe([[0, .135], [.040, .150], [.046, .172], [.028, .196], [0, .200]], 6, gem); if (it.grade >= 2) for (const s of [-1, 1]) f.lathe([[0, .10], [.016, .112], [.014, .128], [0, .134]], 6, gem, [s * .062, -.006, 0]); }
  else { torus(.17, .0075, 34, 5, .10, 1.12); const k = r.int(0, 2); if (k === 0) { f.lathe([[0, -.030], [.062, -.024], [.072, 0], [.062, .024], [0, .030]], 14, m, [0, -.12, 0], [1, .5]); f.lathe([[0, -.044], [.040, -.018], [.044, .006], [0, .034]], 8, gem, [0, -.12, .022], [1, .6]); } else if (k === 1) { f.lathe([[0, -.10], [.030, -.03], [.040, .02], [.020, .06], [0, .07]], 6, gem, [0, -.14, 0]); f.lathe([[0, .02], [.044, .03], [.040, .052], [.014, .075], [0, .08]], 10, m, [0, -.14, 0]); } else { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; f.lathe([[0, -.014], [.016, 0], [0, .014]], 6, m, [Math.cos(a) * .070, -.13 + Math.sin(a) * .070, 0]); } torus(.070, .009, 24, 6, -.13); f.lathe([[0, -.034], [.034, -.006], [.036, .008], [0, .034]], 8, gem, [0, -.13, .006], [1, .7]); } }
  const g = f.geometry(); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z); g.computeBoundingSphere(); return g;
}
const keyOf = it => it.slot === 'weapon' ? `w${it.seed}:${it.grade}:${it.el || ''}` : it.slot === 'ring' || it.slot === 'amulet' ? `${it.slot}${it.seed}:${it.grade}` : `${it.slot}${it.tier}:${it.slot === 'chest' ? dyeOf(it) : 0}`;
/** Сетка вещи. Если её ещё нет, вернёт null и отдаст готовую в cb. first — лепить раньше остальных. */
export function itemGeo(it, cb, now = false, first = false) {
  const k = keyOf(it), e = done.get(k); if (e) { cb?.(e); return e; } let g;
  if (it.slot === 'weapon') { g = swordGeo(swordSpec(it.seed, it.grade, it.el, it.base)); g.computeBoundingSphere(); } else if (it.slot === 'ring' || it.slot === 'amulet') g = trinket(it);
  if (g) { done.set(k, g); uniq.push(k); if (uniq.length > 64) { const o = uniq.shift(); done.get(o)?.dispose(); done.delete(o); } cb?.(g); return g; }
  const mk = part(it.slot, it.tier, it.slot === 'chest' ? dyeOf(it) : 0), fin = q => { let r = done.get(k); if (!r) { r = settle(it.slot, q.geo); done.set(k, r); dropGeo('it' + k); } cb?.(r); return r; }; if (now) return fin(sculptGeo('it' + k, mk)); sculptLater('it' + k, mk, fin, first); return done.get(k) || null;
}
let coin = null, flaskG = null;
/** Монета: крупнее настоящей и чуть светится, чтобы её было видно в темноте. */
export function coinGeo() { if (coin) return coin; const f = new Forma(), m = { c: [1, .66, .17], rough: .26, metal: 1, detail: .3, glow: .30 }, e = { ...m, c: [1, .80, .34], glow: .42 }; f.lathe([[0, -.012], [.076, -.012], [.076, .012], [0, .012]], 14, m); for (const s of [-1, 1]) f.lathe(s > 0 ? [[.066, .010], [.070, .018], [.082, .016], [.084, 0]] : [[.084, 0], [.082, -.016], [.070, -.018], [.066, -.010]], 14, e); f.lathe([[0, .010], [.034, .012], [.020, .020], [0, .021]], 4, e); f.lathe([[0, -.021], [.020, -.020], [.034, -.012], [0, -.010]], 4, e); return (coin = f.geometry()); }
let heap = null; /** Груда монет: горка, на ней и вокруг неё монеты вразброс. */
export function heapGeo() {
  if (heap) return heap; const f = new Forma(), r = new RNG(31), base = { c: [.92, .50, .10], rough: .42, metal: 1, detail: .6, glow: .035 }, tone = [{ c: [1, .62, .15], rough: .24, metal: 1, detail: .2, glow: .085 }, { c: [1, .74, .28], rough: .22, metal: 1, detail: .2, glow: .13 }, { c: [.95, .50, .10], rough: .3, metal: 1, detail: .2, glow: .05 }], R = .56, T = .31, hgt = d => (d < R ? T * (1 - (d / R) ** 1.7) : 0), coin = tone.map(m => { const c = new Forma(); c.lathe([[0, -.011], [.066, -.011], [.066, .011], [0, .011]], 9, m); return c; }), e = new THREE.Euler(), q = new THREE.Matrix4(), v = new THREE.Vector3();
  f.lathe([...Array(9)].map((_, i) => { const d = R * (1 - i / 8); return [d, hgt(d)]; }), 16, base);
  for (let i = 0; i < 104; i++) {
    const a = r.range(0, TAU), d = R * 1.36 * Math.sqrt(r.next()), on = d < R, k = on ? Math.atan(1.7 * T / R * (d / R) ** .7) : 0, w = on ? .34 : .05, g = coin[i % 3], o = f.p.length / 3, s = r.range(.92, 1.14); q.makeRotationFromEuler(e.set(Math.sin(a) * k + r.range(-w, w), r.range(0, 6), -Math.cos(a) * k + r.range(-w, w), 'XZY'));
    for (let j = 0; j < g.p.length; j += 3) { v.set(g.p[j] * s, g.p[j + 1] * s, g.p[j + 2] * s).applyMatrix4(q); f.p.push(v.x + Math.cos(a) * d, Math.max(.002, v.y + hgt(d) + .013), v.z + Math.sin(a) * d); v.set(g.n[j], g.n[j + 1], g.n[j + 2]).applyMatrix4(q); f.n.push(v.x, v.y, v.z); } f.c.push(...g.c); f.s.push(...g.s); for (const j of g.i) f.i.push(j + o);
  }
  return (heap = f.geometry());
}
export function flaskGeo() { if (flaskG) return flaskG; const f = new Forma(); f.lathe([[0, -.12], [.07, -.11], [.10, -.05], [.09, .02], [.045, .07], [.035, .12]], 14, { c: [1, .05, .08], rough: .1, glow: .5, detail: 0 }); f.lathe([[.030, .115], [.046, .12], [.046, .14], [.030, .145]], 12, { c: [.85, .6, .25], rough: .3, metal: 1 }); f.lathe([[0, .14], [.028, .14], [.030, .175], [0, .18]], 8, { c: [.4, .24, .12], rough: .9 }); return (flaskG = f.geometry()); }
export { GLOWS };
