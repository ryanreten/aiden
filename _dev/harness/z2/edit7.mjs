import fs from 'node:fs';
let blk = fs.readFileSync('lockBlock.js', 'utf8');
blk = blk.replace("    _v.set(A[0] - _fc[HX], A[1] - p.hips.position.y, A[2] - _fc[HZ]).applyQuaternion(qh); // ankle relative to the hips, in the hips frame\n    const ox = (i ? -1 : 1) * (p.legL.th.position.x ? Math.abs(p.legL.th.position.x) : 0.1);\n", "    _v.set(A[0] - p.hips.position.x, A[1] - p.hips.position.y, A[2] - p.hips.position.z).applyQuaternion(qh); // ankle relative to the hips, in the hips frame\n");
blk = blk.replace("    cur = _fc === cur ? cur : cur; // (keep the free channels in `cur`; the corrected row is _fc)\n", "");
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/heroes.js';
let s = fs.readFileSync(f, 'utf8');
function rep(a, b) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('anchor not unique/found: ' + a.slice(0, 70)); s = s.replace(a, () => b); }
rep("export function animateHero(rig, role, state, dt) {", blk + "\nexport function animateHero(rig, role, state, dt) {");
rep("applyChannels(p, cur, a.gw, a.wL, a.wR, ex); // style6 Z2: the bone writes moved into applyChannels (shared with the mocap speed measurement)", "applyChannels(p, footLock(a, p, ex, cur, dt, vx, vz, yaw, (ex && ex.scale) || 1), a.gw, a.wL, a.wR, ex); // style6 Z2: the bone writes moved into applyChannels (shared with the mocap speed measurement); footLock = stance foot pinned to the ground");
rep("export const TUNE = { omF: 0.85, omMax: 17, mocap: 1 };", "export const TUNE = { omF: 0.85, omMax: 17, mocap: 1, lock: 1 };");
fs.writeFileSync(f, s); console.log('edit7 ok');
