// Прогрев под занавесом: всё, что может встретиться, рисуется один раз заранее.
// Иначе на бегу видеокарта останавливается, чтобы собрать новый шейдер или загрузить сетку, и картинка дёргается.
import * as THREE from 'three';
import { charMaterial } from '../gfx/materials.js';
import { portalMesh, barrierMesh, crystalMaterial } from '../world/objects.js';
import { flyers } from './combat.js';
import { KIND } from './wreck.js';
import { snareKit } from './snares.js';
import { propMaterial } from './combat.js';

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export const Warm = {
  /** Образцы того, что появляется редко: призраки, их оружие, порталы, преграды, летящий свет. Живут всегда, поэтому шейдеры не забываются. */
  warmKit() {
    if (this.wkit) return this.wkit; const b = this.hero.body, W = this.wkit = new THREE.Group(), tri = new THREE.IcosahedronGeometry(.1, 0), gm = charMaterial({ ghost: true });
    const s = new THREE.SkinnedMesh(b.mesh.geometry, gm); s.bindMode = 'detached'; s.skeleton = b.skel; s.boundingSphere = b.mesh.boundingSphere; W.add(s); this.wskins = [s];
    if (this.hero.sw) W.add(new THREE.Mesh(this.hero.sw.geo, charMaterial({ ghost: true, share: gm.userData.u }))); W.add(portalMesh(), barrierMesh([1, 1, 1], 1), new THREE.Mesh(tri, crystalMaterial([1, 1, 1])), ...flyers());
    for (const side of [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide]) { // тени рисует один общий материал, и на каждую сторону и род сетки у него своя программа
      const m = charMaterial(); m.shadowSide = side; const a = new THREE.SkinnedMesh(b.mesh.geometry, m), i = new THREE.InstancedMesh(tri, m, 1); a.bindMode = 'detached'; a.skeleton = b.skel; a.boundingSphere = b.mesh.boundingSphere; i.setMatrixAt(0, ZERO); this.wskins.push(a);
      for (const q of [a, new THREE.Mesh(tri, m), i]) { q.castShadow = true; q.scale.setScalar(.001); W.add(q); }
    } return W;
  },
  /** Один кадр со всем, что есть на ярусе: без отсечения и вместе со спрятанным. Экран в это время закрыт. */
  warmAll() {
    const g = this.gfx, H = this.hero; if (!H?.body) return this.warmFrame(); this.warmFrame(); const S = g.scene, W = this.warmKit(), was = [], seen = new Set(), shown = [];
    for (const s of this.wskins) { s.geometry = H.body.mesh.geometry; s.skeleton = H.body.skel; } W.position.set(H.x, 0, H.z); S.add(W); const B = this.place?.kind === 'boss' && this.place.boss, X = B ? snareKit(B.kind, B.color).map(q => new THREE.Mesh(q, propMaterial())) : []; for (const m of X) W.add(m); /* чем хозяин чертога уставит зал */
    for (const f of this.foes) { const k = `${f.type}:${f.variant}:${f.elite ? 1 : 0}`; if (f.body || f.dead || f.dummy || !f.show || seen.has(k)) continue; seen.add(k); f.show(); shown.push(f); }
    for (const k in KIND) { const m = this.wreck._mesh(k).g; if (!m.count) { m.setMatrixAt(0, ZERO); m.count = 1; shown.push({ hide() { m.count = 0; } }); } }
    for (const r of [S, g.dist, g.over]) r.traverse(o => {
      was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; const q = o.geometry; if (!q) return;
      // следы клинков, предупреждения, полоски здоровья: пока их нет, рисовать нечего, и видеокарта собрала бы их программу прямо в бою, на первом взмахе
      if (q.instanceCount === 0) { q.instanceCount = 1; shown.push({ hide() { q.instanceCount = 0; } }); } if (q.drawRange.count === 0) { q.setDrawRange(0, 6); shown.push({ hide() { q.setDrawRange(0, 0); } }); }
    });
    const a = g.dist.userData.active; g.dist.userData.active = 1; g.render(1 / 60, this.vt); g.spare(() => g.render(1 / 60, this.vt)); g.sync(); g.dist.userData.active = a; for (const [o, v, c] of was) { o.visible = v; o.frustumCulled = c; } for (const f of shown) f.hide(); for (const m of X) W.remove(m); S.remove(W);
  },
};
