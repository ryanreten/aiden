import * as THREE from 'three';
import fs from 'node:fs';
const PUB = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public';
const A = await import('file:///' + PUB + '/heroAnim.js');
A.initAnim(THREE);
const buf = fs.readFileSync(PUB + '/anim/ual-pack.bin'); const pack = A.decodePack(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
const fk = A.makeFK(pack);
const id = (s) => pack.idx.get(s);
const p = (n) => fk.bindP[id(n)].toArray().map(v => +v.toFixed(3));
console.log('bind pelvis', p('pelvis'), 'hand_l', p('hand_l'), 'hand_r', p('hand_r'), 'upperarm_l', p('upperarm_l'), 'Head', p('Head'), 'foot_l', p('foot_l'), 'ball_l', p('ball_l'), 'thigh_l', p('thigh_l'), 'calf_l', p('calf_l'));
// bone order check (parent < child)
let ok = true; pack.parent.forEach((q, b) => { if (q >= b) ok = false; }); console.log('parents before children', ok);
for (const name of ['Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Fwd_Loop']) {
  const c = pack.clips.get(name), n = c.n, iL = id('foot_l'), iR = id('foot_r');
  const ph = A.gaitPhaseFrame(pack, fk, c);
  // planted foot speed (z) in the pelvis-free frame: foot world z velocity while it is the lower foot and y < lo + 35% range
  const ys = [], zs = [];
  for (let f = 0; f <= n; f++) { fk.sample(c, f % n); ys.push([fk.P[iL].y, fk.P[iR].y]); zs.push([fk.P[iL].z, fk.P[iR].z]); }
  let sum = 0, cnt = 0; const dt = 1 / c.fps;
  for (let k = 0; k < 2; k++) { const y = ys.map(v => v[k]); const lo = Math.min(...y), hi = Math.max(...y), thr = lo + 0.35 * (hi - lo); for (let f = 1; f <= n; f++) if (y[f] <= thr && y[f - 1] <= thr) { sum += Math.abs(zs[f][k] - zs[f - 1][k]) / dt; cnt++; } }
  console.log(name, 'frames', n, 'period', (n / c.fps).toFixed(3), 'phase frame (L foot fwd)', ph.toFixed(2), 'planted foot speed', (sum / cnt).toFixed(2), 'm/s');
}
// jump: pelvis y and the lowest ankle y per frame
for (const name of ['Jump_Start', 'Jump_Land', 'Jump_Loop']) {
  const c = pack.clips.get(name), iL = id('foot_l'), iR = id('foot_r'), iH = id('pelvis'); const rows = [];
  for (let f = 0; f < c.n; f += 3) { fk.sample(c, f); rows.push(`${f}:${fk.P[iH].y.toFixed(2)}/${Math.min(fk.P[iL].y, fk.P[iR].y).toFixed(2)}`); }
  console.log(name, 'pelvisY/lowestFootY', rows.join(' '));
}
// arm sanity: hand positions relative to the shoulder in the jog
{ const c = pack.clips.get('Jog_Fwd_Loop'); fk.sample(c, 0); const h = fk.P[id('hand_l')].clone().sub(fk.P[id('upperarm_l')]); console.log('jog f0 hand_l - shoulder', h.toArray().map(v => +v.toFixed(2))); }
