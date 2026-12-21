// Z1: build a hero GLB. usage: node build.mjs <kai|captain> <0|1> [outDir]
import fs from 'node:fs';
import { THREE, ROOT, UBC_TEX, UBC_BASE } from './lib.mjs';
import { setup } from './common.mjs';
import { assembleHero, eyeTexPNG } from './heroes.mjs';
import { skinMeshFromBody, clothMesh, baseExtra } from './assemble.mjs';
import { writeHeroGLB } from './glb.mjs';
import { loadClips, retarget } from './anim.mjs';
import { decodePNG, encodePNG, downscale } from './png.mjs';
export const SCALES = { Head: 1.25, hand_l: 1.35, hand_r: 1.35, foot_l: 1.12, foot_r: 1.12 };
export const CLIPS = ['Idle_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Walk_Loop', 'Pistol_Aim_Neutral', 'Pistol_Aim_Up', 'Pistol_Aim_Down', 'Pistol_Idle_Loop', 'Pistol_Shoot', 'Pistol_Reload', 'Jump_Start', 'Jump_Loop', 'Jump_Land', 'Death01', 'Hit_Head', 'Hit_Chest', 'Hit_Knockback', 'Dance_Loop', 'Sword_Attack', 'Punch_Jab', 'Crouch_Idle_Loop', 'Crouch_Fwd_Loop', 'Roll', 'Interact', 'PickUp_Table', 'Slide_Start', 'Slide_Loop', 'Slide_Exit'];
export async function buildHero(which, variant, outFile, H = null) {
  H = H || await setup(); const B = H.B;
  const A = await loadClips();
  const clips = CLIPS.filter((c) => A.clips[c]).map((c) => retarget(H, A, A.clips[c]));
  const { skin, cloth, eyes, tex, tris } = assembleHero(H, which, variant, 1024);
  const skinTex = encodePNG(tex, true), eyeTex = eyeTexPNG();
  const r = writeHeroGLB(outFile, { B, scales: SCALES, meshes: [skin, cloth, eyes], materials: { skin: { map: 'skin', color: [1, 1, 1], roughness: 0.7 }, cloth: { doubleSided: true, roughness: 0.85 }, eyes: { map: 'eyes', roughness: 0.3 } }, textures: { skin: skinTex, eyes: eyeTex }, clips });
  const bb = restBBox(H, [skin, cloth, eyes]);
  return { ...r, bboxH: +bb.h.toFixed(3), tris };
}
import { poseMatrices, skinMesh } from './preview.mjs';
// rest-pose bounding height of all meshes with the chunky scales applied (what heroH5 normalises)
export function restBBox(H, meshes) {
  const B = H.B, mats = poseMatrices(B, (b) => { for (const x of b.bones) x.scale.copy(b.restLocal[x.name].s); for (const x of b.bones) { x.position.copy(b.restLocal[x.name].p); x.quaternion.copy(b.restLocal[x.name].q); } for (const [n, k] of Object.entries(SCALES)) b.bones[b.boneIdx[n]].scale.setScalar(k); });
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const m of meshes) { const { P } = skinMesh({ ...m, nor: m.nor }, mats); for (let i = 0; i < P.length / 3; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i * 3 + k]); mx[k] = Math.max(mx[k], P[i * 3 + k]); } }
  return { min: mn, max: mx, h: mx[1] - mn[1] };
}
export const HERO_CLIPS_CFG = { run: 'Jog_Fwd_Loop', aim: 'Pistol_Aim_Neutral', idle: 'Idle_Loop', jump: 'Jump_Start', fall: 'Jump_Loop', land: 'Jump_Land', shoot: 'Pistol_Shoot', hit: 'Hit_Chest', dead: 'Death01', cheer: 'Dance_Loop', chop: 'Sword_Attack' };
export function heroCfg(bboxH, bodyScale) { return { yaw: 0, height: +(bboxH * bodyScale).toFixed(3), hand: 'hand_r', handL: 'hand_l', head: 'Head', spine: 'spine_03', hips: 'pelvis', armIK: true, clips: HERO_CLIPS_CFG }; }
