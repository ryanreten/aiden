import { THREE, ROOT } from './lib.mjs';
import { setup, lin } from './common.mjs';
import { buildKai, KAI_PAL } from './kai.mjs';
import { skinMeshFromBody, clothMesh, baseExtra, applyBoneScales } from './assemble.mjs';
import { poseMatrices, skinMesh, render, sheet, savePNG } from './preview.mjs';
import { loadClips, poseAt } from './anim.mjs';
import { decodePNG, downscale } from './png.mjs';
import { UBC_TEX } from './lib.mjs';
const t0 = Date.now();
const H = await setup(); const B = H.B;
const pal = KAI_PAL[+(process.argv[2] || 0)];
const { P } = buildKai(H, pal);
console.log('cloth tris', P.tris, 'verts', P.n, 'ms', Date.now() - t0);
const skin = skinMeshFromBody(B, ['head', 'neck', 'hand']);
console.log('skin tris', skin.idx.length / 3);
const light = downscale(decodePNG(UBC_TEX + '/T_Superhero_Male_Ligh.png'), 512, 512);
const meshes = [
  { ...skin, tex: light, tint: [1, 0.78, 0.6], doubleSided: false },
  { ...clothMesh(P), tex: null, tint: [1, 1, 1], doubleSided: true },
  { ...baseExtra(B, 'Eyes'), tex: null, tint: [0.15, 0.1, 0.08], doubleSided: false },
];
const sc = { Head: 1.25, hand_l: 1.35, hand_r: 1.35, foot_l: 1.12, foot_r: 1.12 };
const A = await loadClips(); const clipName = process.argv[3] || "Idle_Loop", tt = +(process.argv[4] || 0.3);
const mats = poseMatrices(B, (b) => { if (clipName !== "T") poseAt(H, A, clipName, tt); applyBoneScales(b, sc); });
for (const m of meshes) m.skinned = skinMesh(m, mats);
const W = 480, Hh = 700, T = [0, 0.93, 0];
const imgs = [0.45, 1.57, 3.14].map((yaw) => render(meshes, mats, { yaw, pitch: 0.05, target: T, dist: 5.2, fov: 30 }, W, Hh, {}));
savePNG(ROOT + '/tmp/z1/kai_prev.png', sheet(imgs, 4));
console.log('done', Date.now() - t0, 'ms');
