// style6 Z2 foot-slide lab (Node, no GL): builds the code-built heroes, moves them at a constant speed through animateHero and measures the planted foot's WORLD speed
// (ankle bone of the lower foot while it is near the floor): 0 = the foot is nailed to the ground. Run inside _dev/harness:  node --import ./register.mjs z2/footLab.mjs [heroKey] [mocap=0|1|both]
import * as THREE from 'three';
import fs from 'node:fs';
const PUB = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public';
const H = await import('file:///' + PUB + '/heroes.js');
const A = await import('file:///' + PUB + '/heroAnim.js');
const buf = fs.readFileSync(PUB + '/anim/ual-pack.bin'); const pack = A.decodePack(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
const toon = (o) => new THREE.MeshStandardMaterial(o), addRim = (m) => m;
const which = process.argv[2] || 'captain', mode = process.argv[3] || 'both';
const t0 = Date.now(); const nInst = H.installHeroMocap(THREE, pack); console.log('installHeroMocap', nInst, 'heroes in', Date.now() - t0, 'ms');
for (const k of ['captain', 'nova', 'bolt', 'chef', 'kai', 'sparkle']) { const i = H.heroMocapInfo(k); if (i) console.log('  natural speeds', k.padEnd(8), 'walk', i.walk.toFixed(2), 'jog', i.jog.toFixed(2), 'sprint', i.sprint.toFixed(2)); }

function makeRig(key) {
  const b = H.buildHeroBody(THREE, toon, addRim, key, 0, 0xffffff, {});
  const root = new THREE.Group(), facing = new THREE.Group(); facing.rotation.order = "YXZ"; facing.rotation.y = Math.PI; root.add(facing); facing.add(b.wrap);
  return { root, facing, ...b, t: 0 };
}
// a scenario: role, speed, direction in the character frame (fwd, left) in [-1,1]
function run(key, mocap, role, speed, dirF, dirL, secs = 6, extra = {}) {
  H.TUNE.mocap = mocap & 1; H.TUNE.lock = mocap >> 1;
  const rig = makeRig(key), dt = 1 / 60, yaw = 0;
  const st = { yaw, pitch: 0, alive: true, weapon: extra.weapon || null };
  const L = rig.extras.ankleL, R = rig.extras.ankleR, vl = new THREE.Vector3(), vr = new THREE.Vector3();
  const pos = []; const nrm = Math.hypot(dirF, dirL) || 1;
  const vx = -(dirL / nrm) * speed, vz = -(dirF / nrm) * speed; // forward = -Z, left = -X (yaw 0)
  const stanceV = [];
  const N = Math.round(secs / dt);
  let prevL = null, prevR = null, ymin = 1e9;
  const rec = [];
  for (let i = 0; i < N; i++) {
    const ramp = Math.min(1, i / 20);
    rig.root.position.x += vx * dt * ramp; rig.root.position.z += vz * dt * ramp; rig.t += dt;
    H.animateHero(rig, role, st, dt);
    rig.root.updateMatrixWorld(true);
    L.getWorldPosition(vl); R.getWorldPosition(vr);
    if (i > 90) rec.push({ l: vl.clone(), r: vr.clone(), rx: rig.root.position.x, rz: rig.root.position.z });
  }
  // support foot = the lower ankle of the frame, within 0.15 m of the lowest height seen, moving BACKWARD relative to the body (it is carrying the weight); its world speed = foot slide
  const ys = rec.flatMap((e) => [e.l.y, e.r.y]); const lo = Math.min(...ys);
  const sl = [], dx = vx / speed, dz = vz / speed;
  for (let i = 1; i < rec.length; i++) {
    const a = rec[i - 1], b = rec[i], s0 = a.l.y <= a.r.y ? 'l' : 'r';
    if ((b.l.y <= b.r.y ? 'l' : 'r') !== s0) continue;
    const p0 = a[s0], p1 = b[s0]; if (!(p0.y < lo + 0.15 && p1.y < lo + 0.15)) continue;
    const rvx = ((p1.x - b.rx) - (p0.x - a.rx)) / dt, rvz = ((p1.z - b.rz) - (p0.z - a.rz)) / dt;
    if (rvx * dx + rvz * dz > -0.3 * speed) continue;
    sl.push(Math.hypot(p1.x - p0.x, p1.z - p0.z) / dt);
  }
  sl.sort((p, q) => p - q);
  const mean = sl.reduce((p, q) => p + q, 0) / (sl.length || 1), p95 = sl[Math.floor(sl.length * 0.95)] || 0, med = sl[Math.floor(sl.length / 2)] || 0;
  return { n: sl.length, mean, med, p95, ratio: mean / speed, steps: null, lo };
}
const SC = [
  ['walk (ADS 3.9 m/s)', 'run', 3.9, 1, 0], ['run 6.0', 'run', 6.0, 1, 0], ['sprint 8.5', 'sprint', 8.5, 1, 0],
  ['strafe L 6.0', 'strafeL', 6.0, 0, 1], ['strafe R 6.0', 'strafeR', 6.0, 0, -1], ['back 6.0', 'back', 6.0, -1, 0],
];
const keys = which === 'all' ? ['captain', 'nova', 'bolt', 'chef', 'kai', 'sparkle'] : [which];
for (const key of keys) {
  console.log('--- ' + key);
  for (const [name, role, sp, f, l] of SC) {
    const out = [];
    for (const m of (mode === 'both' ? [0, 2, 1, 3] : [Number(mode)])) { const r = run(key, m, role, sp, f, l); out.push(`${['proc ', 'MOCAP', 'proc+L', 'MOC+L '][m]} mean ${r.mean.toFixed(2)} med ${r.med.toFixed(2)} p95 ${r.p95.toFixed(2)} m/s (ratio ${r.ratio.toFixed(2)}, n=${r.n})`); }
    console.log(name.padEnd(20), out.join('   |   '));
  }
}
