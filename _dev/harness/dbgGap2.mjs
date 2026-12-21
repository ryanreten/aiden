import * as X from './clientEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, finish } = X;
emit('tiles', { now: Date.now(), reset: true, add: [mkTile(-1, 2), mkTile(-1, 1), mkTile(0, 1), mkTile(0, 2)], warn: [], drop: [], gone: [] });
const me = enterMatch(); advance(200);
const SB = A.S.world.solidBoxes, K = A.S.keys;
SB.length = 0; SB.push([-27.28,0,37.83,-26.98,1.2,40.83,-1],[-25.69,0,39.92,-24.95,2.46,40.66,-1]);
me.pos.set(-26.09, 0, 43); me.vel.set(0, 0, 0); me.onGround = true; me.yaw = -0.08; K.KeyW = true;
for (let i = 0; i < 60; i++) { advance(16.7); if (i > 28) console.log(i, me.pos.x.toFixed(4), me.pos.z.toFixed(4), 'vel', me.vel.x.toFixed(3), me.vel.z.toFixed(3), me.onGround); }
finish();
