import * as X from './clientEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, finish } = X;
emit('tiles', { now: Date.now(), reset: true, add: [mkTile(-1, 2), mkTile(-1, 1), mkTile(0, 1), mkTile(0, 2)], warn: [], drop: [], gone: [] });
const me = enterMatch(); advance(200);
const SB = A.S.world.solidBoxes, K = A.S.keys;
SB.length = 0; SB.push([-27.28,0,37.83,-26.98,1.2,40.83,-1],[-25.69,0,39.92,-24.95,2.46,40.66,-1]);
for (const [x0, yaw] of [[-26.09, -0.08], [-26.0, -0.2], [-26.2, 0.15], [-25.9, 0], [-26.5, -0.3], [-25.75, 0.1]]) {
  me.pos.set(x0, 0, 43); me.vel.set(0, 0, 0); me.onGround = true; me.yaw = yaw; K.KeyW = true;
  const out = []; for (let i = 0; i < 14; i++) { advance(100); out.push(`${me.pos.x.toFixed(2)},${me.pos.z.toFixed(2)}`); }
  K.KeyW = false; console.log(x0, yaw, out.join(' '));
}
finish();
