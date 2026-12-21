// Builds each skin draft with real three.js r187 and checks the contract + triangle budget.
import * as THREE from 'three-real';
import fs from 'node:fs';
const DIR = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/.checkpoints/skin-drafts';
const toon = (p = {}) => new THREE.MeshToonMaterial(p);
let fails = 0;
for (const f of fs.readdirSync(DIR).filter(n => n.endsWith('.js')).sort()) {
  try {
    const mod = await import('file:///' + DIR + '/' + f);
    const s = mod.buildSkin(THREE, toon, '#3fa9f5');
    let tris = 0, meshes = 0, clickable = 0;
    for (const part of [s.head, s.back]) {
      if (!part) continue;
      part.updateMatrixWorld(true);
      part.traverse(o => {
        if (!o.isMesh) return;
        meshes++;
        const g = o.geometry;
        tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
        if (o.raycast === THREE.Mesh.prototype.raycast) clickable++;
      });
    }
    const box = new THREE.Box3();
    if (s.head) box.setFromObject(s.head);
    const okContract = typeof s.id === 'string' && typeof s.name === 'string' && (s.head === null || s.head.isObject3D) && (s.back === null || s.back.isObject3D) && typeof s.hideHat === 'boolean';
    const ok = okContract && tris <= 1500 && clickable === 0;
    if (!ok) fails++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${f}: "${s.name}" tint ${s.tint !== null && s.tint !== undefined ? '#' + s.tint.toString(16) : 'none'}, ${meshes} meshes, ${Math.round(tris)} tris, clickable meshes ${clickable}, head bounds y ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)} r~${Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z).toFixed(2)}`);
  } catch (e) { fails++; console.log(`FAIL ${f}: ${e.message}`); }
}
process.exit(fails ? 1 : 0);
