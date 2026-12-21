// Z1: UAL clips retargeted onto the UBC male skeleton (rotation tracks + pelvis translation scaled by the pelvis height ratio; scale tracks dropped)
import { THREE, parseGltf, UAL1, UAL2 } from './lib.mjs';
let CACHE = null;
export async function loadClips() {
  if (CACHE) return CACHE;
  const a = await parseGltf(UAL1), b = await parseGltf(UAL2);
  a.scene.updateMatrixWorld(true);
  const pel = a.scene.getObjectByName('pelvis'), p = new THREE.Vector3(); pel.getWorldPosition(p);
  const clips = {}; for (const c of [...a.animations, ...b.animations]) clips[c.name] = c;
  CACHE = { clips, mannPelvisY: p.y };
  return CACHE;
}
export function retarget(H, A, clip) {
  const k = H.B.world.pelvis.y / A.mannPelvisY, tr = [];
  for (const t of clip.tracks) {
    const [bone, prop] = [t.name.slice(0, t.name.lastIndexOf('.')), t.name.slice(t.name.lastIndexOf('.') + 1)];
    if (!(bone in H.B.boneIdx)) continue;
    if (prop === 'quaternion') tr.push(t);
    else if (prop === 'position' && bone === 'pelvis') { const t2 = t.clone(); for (let i = 0; i < t2.values.length; i++) t2.values[i] *= k; tr.push(t2); }
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tr);
}
// set the skeleton to clip `name` at time t (seconds); bone scales (chunky proportions) are applied by the caller afterwards
export function poseAt(H, A, name, t) {
  const B = H.B; if (!B.mixer) B.mixer = new THREE.AnimationMixer(B.scene);
  B.mixer.stopAllAction(); const act = B.mixer.clipAction(retarget(H, A, A.clips[name])); act.play(); B.mixer.setTime(t);
}
