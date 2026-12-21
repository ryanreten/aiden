import * as THREE from 'three';
import fs from 'node:fs';
const PUB = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public';
const H = await import('file:///' + PUB + '/heroes.js'); const A = await import('file:///' + PUB + '/heroAnim.js');
const buf = fs.readFileSync(PUB + '/anim/ual-pack.bin'); H.installHeroMocap(THREE, A.decodePack(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)));
const toon = (o) => new THREE.MeshStandardMaterial(o), addRim = (m) => m;
const b = H.buildHeroBody(THREE, toon, addRim, 'captain', 0, 0xffffff, {});
const root = new THREE.Group(), facing = new THREE.Group(); facing.rotation.order = 'YXZ'; facing.rotation.y = Math.PI; root.add(facing); facing.add(b.wrap);
const rig = { root, facing, ...b, t: 0 }; const dt = 1 / 60, v = new THREE.Vector3(), w = new THREE.Vector3(); let pl = null, pr = null; const rows = [];
for (let i = 0; i < 260; i++) {
  root.position.z -= 6 * dt * Math.min(1, i / 20); rig.t += dt; H.animateHero(rig, 'run', { yaw: 0, pitch: 0, alive: true }, dt); root.updateMatrixWorld(true);
  rig.extras.ankleL.getWorldPosition(v); rig.extras.ankleR.getWorldPosition(w);
  if (i > 150 && pl) { const sl = Math.hypot(v.x - pl.x, v.z - pl.z) / dt, sr = Math.hypot(w.x - pr.x, w.z - pr.z) / dt; const f = rig._ha.fl; rows.push(`${i} L y${v.y.toFixed(2)} s${sl.toFixed(1)} w${f[0].w.toFixed(2)}${f[0].on ? '*' : ' '} | R y${w.y.toFixed(2)} s${sr.toFixed(1)} w${f[1].w.toFixed(2)}${f[1].on ? '*' : ' '}`); }
  pl = v.clone(); pr = w.clone();
}
console.log(rows.slice(0, 60).join('\n'));
