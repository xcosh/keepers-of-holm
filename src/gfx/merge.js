// Слить несколько геометрий с одинаковыми атрибутами в одну.
import * as THREE from 'three';
export function mergeGeometries(list) {
  const out = new THREE.BufferGeometry(); let n = 0, m = 0; for (const g of list) { n += g.attributes.position.count; m += g.index.count; }
  for (const k in list[0].attributes) { const a0 = list[0].attributes[k], T = a0.array.constructor, a = new T(n * a0.itemSize); let o = 0; for (const g of list) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, a0.itemSize)); }
  const two = list.some(g => g.userData.low), part = (g, k) => g.userData[k] || [0, g.index.count]; if (two) m = list.reduce((a, g) => a + part(g, 'main')[1] + part(g, 'low')[1], 0); // у сетки с грубой частью: сначала все обычные части, потом все грубые
  const I = n > 65535 ? new Uint32Array(m) : new Uint16Array(m); let o = 0; const put = k => { let b = 0; for (const g of list) { const s = g.index.array, [from, c] = part(g, k); for (let i = 0; i < c; i++) I[o++] = s[from + i] + b; b += g.attributes.position.count; } return o; };
  const main = put('main'); if (two) { put('low'); out.userData.main = [0, main]; out.userData.low = [main, m - main]; out.setDrawRange(0, main); } out.setIndex(new THREE.BufferAttribute(I, 1)); return out;
}
