// Z1: assemble a hero from the base body + garment Parts -> mesh list (preview + GLB writer share it)
import { THREE } from './lib.mjs';
import { lin } from './geom.mjs';

// kept body triangles (head / neck / hands ...) as a compact mesh with the base UVs
export function skinMeshFromBody(B, keepGroups, opt = {}) {
  const keepV = (v) => keepGroups.includes(B.vGroup[v]);
  const used = new Map(), pos = [], nor = [], uv = [], sIdx = [], sW = [], idx = [];
  const add = (v) => { let k = used.get(v); if (k === undefined) { k = used.size; used.set(v, k); pos.push(B.pos[v * 3], B.pos[v * 3 + 1], B.pos[v * 3 + 2]); nor.push(B.nor[v * 3], B.nor[v * 3 + 1], B.nor[v * 3 + 2]); uv.push(B.uv[v * 2], B.uv[v * 2 + 1]); for (let j = 0; j < 4; j++) { sIdx.push(B.sIdx[v * 4 + j]); sW.push(B.sW[v * 4 + j]); } } return k; };
  const drop = opt.dropTri || (() => false);
  for (let t = 0; t < B.nT; t++) {
    const a = B.idx[t * 3], b = B.idx[t * 3 + 1], c = B.idx[t * 3 + 2];
    const n = (keepV(a) ? 1 : 0) + (keepV(b) ? 1 : 0) + (keepV(c) ? 1 : 0);
    if (n < (opt.minKeep || 1) || drop(t, a, b, c)) continue;
    idx.push(add(a), add(b), add(c));
  }
  return { name: 'skin', pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), col: null, sIdx: new Uint16Array(sIdx), sW: new Float32Array(sW), idx: new Uint32Array(idx), vmap: [...used.keys()] };
}
export function clothMesh(part) {
  return { name: 'cloth', pos: new Float32Array(part.pos), nor: part.normals(), uv: new Float32Array(part.uv), col: new Float32Array(part.col), sIdx: new Uint16Array(part.sIdx), sW: new Float32Array(part.sW), idx: new Uint32Array(part.idx) };
}
// original eye / eyebrow meshes of the base (skinned to the same skeleton)
export function baseExtra(B, name) {
  const m = B.parts[name], g = m.geometry;
  return { name, pos: new Float32Array(g.attributes.position.array), nor: new Float32Array(g.attributes.normal.array), uv: new Float32Array(g.attributes.uv.array), col: null, sIdx: new Uint16Array(g.attributes.skinIndex.array), sW: new Float32Array(g.attributes.skinWeight.array), idx: new Uint32Array(g.index.array) };
}
export function applyBoneScales(B, sc) { // sc: { Head: 1.25, hand_l: 1.35, ... }; resets everything else to 1
  for (const b of B.bones) b.scale.setScalar(1);
  for (const [n, k] of Object.entries(sc)) { const b = B.bones[B.boneIdx[n]]; if (b) b.scale.setScalar(k); }
}
