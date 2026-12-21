import * as THREE from 'three';
import fs from 'node:fs';
const PUB = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public';
const H = await import('file:///' + PUB + '/heroes.js');
const toon = (o) => new THREE.MeshStandardMaterial(o), addRim = (m) => m;
H.TUNE.mocap = 0;
const b = H.buildHeroBody(THREE, toon, addRim, 'captain', 0, 0xffffff, {});
const root = new THREE.Group(), facing = new THREE.Group(); facing.rotation.order = 'YXZ'; root.add(facing); facing.add(b.wrap);
const rig = { root, facing, ...b, t: 0 }; const dt = 1 / 60, v = new THREE.Vector3(), w = new THREE.Vector3();
for (let i = 0; i < 200; i++) {
  root.position.z -= 6 * dt; rig.t += dt; H.animateHero(rig, 'run', { yaw: 0, pitch: 0, alive: true }, dt); root.updateMatrixWorld(true);
  if (i > 120 && i % 3 === 0) { rig.extras.ankleL.getWorldPosition(v); rig.extras.ankleR.getWorldPosition(w); console.log(i, 'root z', root.position.z.toFixed(3), 'L y', v.y.toFixed(3), 'z-root', (v.z - root.position.z).toFixed(3), '| R y', w.y.toFixed(3), 'z-root', (w.z - root.position.z).toFixed(3)); }
}
