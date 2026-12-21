// jitterDeterministic (round 4, clientA4): the jitterProbe scenarios and metric (second difference of the camera position per frame) on the FAKE 60 fps clock,
// so a loaded machine cannot add frame-time noise. Same scenes as jitterProbe.mjs (25 flat tiles, a 0.3 m wall beside the path, a roof slab).
// Usage: node --import ./register.mjs jitterDeterministic.mjs [port]
import * as X from './clientEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, ok, finish, FRAME_MS } = X;
const S = A.S, me = S.me, cam = A.camera, K = S.keys;
const tiles25 = [-2, -1, 0, 1, 2].flatMap(gx => [-2, -1, 0, 1, 2].map(gz => mkTile(gx, gz)));
function rec(ms, label, limit) {
  const out = [];
  const n = Math.round(ms / FRAME_MS);
  for (let i = 0; i < n; i++) { advance(FRAME_MS); out.push([cam.position.x, cam.position.y, cam.position.z, me.onGround ? 1 : 0, me.pos.y]); }
  let j2 = 0, j2max = 0, jy = 0, flips = 0;
  for (let i = 2; i < out.length; i++) {
    const a = out[i - 2], b = out[i - 1], c = out[i];
    const ddx = (c[0] - b[0]) - (b[0] - a[0]), ddy = (c[1] - b[1]) - (b[1] - a[1]), ddz = (c[2] - b[2]) - (b[2] - a[2]);
    const m = Math.hypot(ddx, ddy, ddz); j2 += m; j2max = Math.max(j2max, m); jy += Math.abs(ddy);
    if (c[3] !== b[3]) flips++;
  }
  const nn = Math.max(1, out.length - 2), mean = j2 / nn * 1000;
  console.log(`JITTER ${label}: frames ${out.length}, cam jerk mean ${mean.toFixed(2)} mm, max ${(j2max * 1000).toFixed(1)} mm, y-jerk mean ${(jy / nn * 1000).toFixed(2)} mm, ground flips ${flips}`);
  if (limit !== undefined) ok(mean < limit, `${label}: cam jerk mean ${mean.toFixed(2)} mm < ${limit} mm`);
  return mean;
}
emit('tiles', { now: Date.now(), reset: true, add: tiles25, warn: [], drop: [], gone: [] });
enterMatch(); S.locked = true; me.yaw = 0; me.pitch = -0.1; me.pos.set(0, 0, 20); advance(300);
rec(3000, 'idle flat', 15);
me.pos.set(0, 0, 20); K.KeyW = true; rec(3000, 'walk flat', 15); K.KeyW = false; advance(400);
me.pos.set(0, 0, 30); advance(200); K.ShiftLeft = true; K.KeyW = true; rec(3000, 'sprint flat', 15); K.KeyW = K.ShiftLeft = false; advance(400);
const wallTile = mkTile(0, 0, { solids: [[1.2, 0, -11, 1.5, 3.2, 11, 'w'], [-6, 3.2, -6, -2, 3.5, -2, 'roof']] });
emit('tiles', { now: Date.now(), reset: true, add: [wallTile, mkTile(1, 0), mkTile(0, 1), mkTile(0, -1), mkTile(-1, 0)], warn: [], drop: [], gone: [] });
me.pos.set(0.6, 0, 8); me.vel.set(0, 0, 0); me.yaw = 0; advance(300);
K.KeyW = true; rec(3000, 'walk along wall', 15); K.KeyW = false; advance(400);
me.pos.set(-4, 3.6, -4); me.vel.set(0, 0, 0); advance(600);
rec(2500, 'idle on roof slab', 15);
K.KeyW = true; rec(2000, 'walk off roof'); K.KeyW = false; // not asserted (the known exception)
// a server correction in the middle of a walk must not make the camera jerk either
me.pos.set(0, 0, 20); me.vel.set(0, 0, 0); me.yaw = 0; emit('tiles', { now: Date.now(), reset: true, add: tiles25, warn: [], drop: [], gone: [] }); advance(300);
K.KeyW = true; advance(500); emit('correct', { p: [me.pos.x + 0.6, me.pos.y, me.pos.z + 0.4] }); const jc = rec(1500, 'walk with a 0.7 m soft correction', 40); K.KeyW = false;
finish();
