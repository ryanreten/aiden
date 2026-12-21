// Z1: the UBC male body as plain arrays + zone queries + ray casting + skin-weight transfer
import { THREE, parseGltf, UBC_BASE } from './lib.mjs';
export async function loadBody(which = 'Male') {
  const g = await parseGltf(UBC_BASE + `/Superhero_${which}_FullBody.gltf`);
  g.scene.updateMatrixWorld(true);
  const parts = {};
  g.scene.traverse((o) => { if (o.isSkinnedMesh) parts[/^Super/i.test(o.name) ? 'body' : o.name] = o; });
  const sm = parts.body, geo = sm.geometry, sk = sm.skeleton;
  const B = { scene: g.scene, sm, parts, skeleton: sk, bones: sk.bones, boneIdx: {}, pos: geo.attributes.position.array, uv: geo.attributes.uv.array, nor: geo.attributes.normal.array,
    sIdx: geo.attributes.skinIndex.array, sW: geo.attributes.skinWeight.array, idx: geo.index.array, nV: geo.attributes.position.count, nT: geo.index.count / 3 };
  sk.bones.forEach((b, i) => { B.boneIdx[b.name] = i; });
  B.restLocal = {}; for (const b of sk.bones) B.restLocal[b.name] = { p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() };
  B.world = {}; const p = new THREE.Vector3();
  for (const b of sk.bones) { b.getWorldPosition(p); B.world[b.name] = p.clone(); }
  // dominant bone group per vertex
  const grp = (name) => /^(clavicle|upperarm|lowerarm)/.test(name) ? 'arm' : /^(hand|index|middle|ring|pinky|thumb)/.test(name) ? 'hand' : /^(thigh)/.test(name) ? 'thigh' : /^calf/.test(name) ? 'calf' : /^(foot|ball)/.test(name) ? 'foot'
    : /^(Head)$/.test(name) ? 'head' : /^neck/.test(name) ? 'neck' : /^(pelvis|spine|root)/.test(name) ? 'torso' : 'other';
  B.vGroup = new Array(B.nV);
  for (let v = 0; v < B.nV; v++) { const s = {}; for (let k = 0; k < 4; k++) { const w = B.sW[v * 4 + k]; if (w > 0) { const gname = grp(sk.bones[B.sIdx[v * 4 + k]].name); s[gname] = (s[gname] || 0) + w; } } B.vGroup[v] = Object.entries(s).sort((a, b) => b[1] - a[1])[0][0]; }
  B.vSide = new Int8Array(B.nV); // +1 left (x>0), -1 right
  for (let v = 0; v < B.nV; v++) B.vSide[v] = B.pos[v * 3] >= 0 ? 1 : -1;
  return B;
}
export function groupTriangles(B, test) { const out = []; for (let t = 0; t < B.nT; t++) { const a = B.idx[t * 3], b = B.idx[t * 3 + 1], c = B.idx[t * 3 + 2]; if (test(a, b, c, t)) out.push(t); } return out; }
