import * as X from './clientEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, finish } = X;
emit('tiles', { now: Date.now(), reset: true, add: [mkTile(0, 0), mkTile(1, 0), mkTile(0, 1), mkTile(-1, 0)], warn: [], drop: [], gone: [] });
const me = enterMatch(); advance(200);
const SB = A.S.world.solidBoxes, K = A.S.keys;
for (const seams of [false, true]) {
  SB.length = 0;
  if (seams) for (let i = 0; i < 6; i++) SB.push([5, 0, -24 + i * 4, 5.25, 3.2, -20 + i * 4, i]); else SB.push([5, 0, -24, 5.25, 3.2, 0, 1]);
  me.pos.set(4.5, 0, 4); me.vel.set(0, 0, 0); me.onGround = true; me.yaw = -0.14;
  K.KeyW = true; K.ShiftLeft = true;
  const out = [];
  for (let i = 0; i < 12; i++) { advance(200); out.push(`${me.pos.x.toFixed(2)},${me.pos.z.toFixed(2)}`); }
  K.KeyW = K.ShiftLeft = false;
  console.log(seams ? 'seams ' : 'single', out.join(' '));
}
finish();
