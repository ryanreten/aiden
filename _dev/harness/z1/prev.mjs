// usage: node prev.mjs <kai|captain> <variant> <clip|T> <time> [yaws=0.45,1.57,3.14] [zoom]
import { THREE, ROOT, UBC_TEX } from './lib.mjs';
import { setup } from './common.mjs';
import { assembleHero } from './heroes.mjs';
import { skinMeshFromBody, clothMesh, baseExtra, applyBoneScales } from './assemble.mjs';
import { poseMatrices, skinMesh, render, sheet, savePNG } from './preview.mjs';
import { decodePNG, downscale } from './png.mjs';
import { loadClips, poseAt } from './anim.mjs';
const [which, vr, clipName, tt, yawsArg, zoom] = [process.argv[2] || 'kai', +(process.argv[3] || 0), process.argv[4] || 'Idle_Loop', +(process.argv[5] || 0.3), process.argv[6] || '0.45,1.57,3.14', process.argv[7] || ''];
const H = await setup(), B = H.B;
const asm = assembleHero(H, which, vr, 512); const skin = asm.skin, P = { tris: asm.cloth.idx.length / 3 };
const meshes = [{ ...asm.skin, tex: asm.tex, tint: [1, 1, 1], doubleSided: false }, { ...asm.cloth, tex: null, tint: [1, 1, 1], doubleSided: true }, { ...asm.eyes, tex: null, tint: [0.15, 0.1, 0.08], doubleSided: false }];console.log('tris cloth', P.tris, 'skin', skin.idx.length / 3, 'eyes 768 total', Math.round(P.tris + skin.idx.length / 3 + 768));
const A = await loadClips(), sc = { Head: 1.25, hand_l: 1.35, hand_r: 1.35, foot_l: 1.12, foot_r: 1.12 };
const mats = poseMatrices(B, (b) => { if (clipName !== 'T') poseAt(H, A, clipName, tt); applyBoneScales(b, sc); });
for (const m of meshes) m.skinned = skinMesh(m, mats);
const near = zoom === 'head' ? { target: [0, 1.70, 0], dist: 1.1, fov: 30 } : zoom === 'upper' ? { target: [0, 1.28, 0], dist: 2.6, fov: 30 } : { target: [0, 0.93, 0], dist: 5.2, fov: 30 };
const imgs = yawsArg.split(',').map(Number).map((yaw) => render(meshes, mats, { yaw, pitch: 0.05, ...near }, 480, 700, {}));
savePNG(ROOT + `/tmp/z1/prev_${which}.png`, sheet(imgs, imgs.length));
