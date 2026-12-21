// Move budget (FIX_PLAN round 4): jittery / bunched legit movement is never corrected, cheating still is.   Ports 3725 (legit) and 3726 (cheats).
import { sleep, ok, note, startServer, client, finish } from './lib.mjs';

const P1 = 3725, P2 = 3726;
let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

async function lobbyStart(port, names) {
  const S = startServer(port, { BUS_SECONDS: '6' });
  if (!(await S.ready)) { ok(false, 'server boots on ' + port); finish(1); }
  const cs = names.map(n => client(port, n));
  for (const c of cs) { await c.open; await c.wait('welcome'); c.send('join', { name: c.name, color: '#3fa9f5', char: 'nova' }); await sleep(150); }
  for (const c of cs) c.send('ready', { ready: true }); await sleep(300);
  cs[0].send('start', {});
  ok(!!(await cs[0].wait('phase', 12000, p => p.phase === 'PLAYING')), `PLAYING on ${port}`); await sleep(250);
  for (const c of cs) c.send('jump', {});
  const js = await Promise.all(cs.map(c => cs[0].wait('jumped', 3000, j => j.id === c.id)));
  cs.forEach((c, i) => { c.pos = js[i].p.slice(); });
  return { S, cs };
}
// glide straight to (x,y,z) at 14 m/s (not jittered), like the real game
async function glideTo(c, x, y, z) {
  for (let i = 0; i < 1500; i++) {
    const dx = x - c.pos[0], dz = z - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(0.7, d), ny = Math.max(y, c.pos[1] - 0.5);
    if (d < 0.05 && ny <= y + 0.001) break;
    c.pos = [d < 0.05 ? c.pos[0] : c.pos[0] + dx / d * st, ny, d < 0.05 ? c.pos[2] : c.pos[2] + dz / d * st];
    c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 7, slot: 0 }); await sleep(50);
  }
}
// A packet stream generated every 50 ms of client time, but DELIVERED with a random 0..maxDelay ms lag; order is preserved (TCP), so late packets bunch up.
function jitterSender(c, maxDelay) {
  let last = 0; const timers = [];
  return {
    send(msg) { const at = Math.max(last, Date.now() + rnd() * maxDelay); last = at; timers.push(setTimeout(() => c.send('move', msg), Math.max(0, at - Date.now()))); },
    async drain() { await sleep(Math.max(0, last - Date.now()) + 150); },
  };
}
// run a leg: speed (m/s) along direction (dx,dz), vy per packet, for secs; the client thinks in 50 ms ticks
async function leg(c, js, dx, dz, spd, secs, vyPerPacket = 0, anim = 1) {
  const n = Math.round(secs / 0.05);
  for (let i = 0; i < n; i++) {
    c.pos = [c.pos[0] + dx * spd * 0.05, c.pos[1] + vyPerPacket, c.pos[2] + dz * spd * 0.05];
    js.send({ p: c.pos.slice(), yaw: 0, pitch: 0, anim, slot: 0 });
    await sleep(50);
  }
}
const lastRow = (c, id) => { const sn = c.seen.snap || []; for (let i = sn.length - 1; i >= 0; i--) { const r = sn[i].pl.find(q => q[0] === id); if (r) return r; } return null; };

// ================================================================= 1. legit movement under jitter
{
  const { S, cs: [A] } = await lobbyStart(P1, ['Ann']);
  await glideTo(A, -50, 0, 0); await sleep(200);
  const c0 = A.count('correct');
  const J = jitterSender(A, 400);
  await leg(A, J, 1, 0, 6, 14);                      // walk 6 m/s (+x)
  await leg(A, J, -1, 0, 8.5, 12);                   // sprint 8.5 m/s (-x)
  await leg(A, J, 0, 1, 6, 4, 1.0, 5);               // launch pad: +20 m/s up for 4 s while walking
  await leg(A, J, 0, 1, 14, 3, -0.5, 7);             // glide: 14 m/s forward, 10 m/s down
  await leg(A, J, 0, -1, 8.5, 6, 0, 1);              // sprint on
  await J.drain(); await sleep(300);
  const sc = A.count('correct') - c0;
  ok(sc === 0, `legit walk 6 / sprint 8.5 / launch +20 m/s / glide 14 m/s with 0-400 ms delay + bunching: ${sc} correct events`);
  const r = lastRow(A, A.id);
  ok(!!r && Math.hypot(r[1] - A.pos[0], r[3] - A.pos[2]) < 1 && Math.abs(r[2] - A.pos[1]) < 1, `server position follows the client (${r && r.slice(1, 4)} vs ${A.pos.map(v => +v.toFixed(2))})`);
  // heavier: a 0.8 s stall then everything arrives at once (still under the 0.8 s budget cap at sprint speed)
  const c1 = A.count('correct');
  const hold = []; for (let i = 0; i < 16; i++) { A.pos = [A.pos[0] + 8.5 * 0.05, A.pos[1], A.pos[2]]; hold.push({ p: A.pos.slice(), yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50); }
  for (const m of hold) A.send('move', m); await sleep(400);
  ok(A.count('correct') === c1, `a 0.8 s stall flushed in one burst is not corrected (${A.count('correct') - c1})`);
  ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
  A.ws.close(); await sleep(200); S.stop();
}

// ================================================================= 2. cheating is still corrected (softly, rate limited)
{
  const { S, cs: [A, B] } = await lobbyStart(P2, ['Ann', 'Ben']);
  await Promise.all([glideTo(A, -60, 0, 0), glideTo(B, -60, 0, 20)]); await sleep(300);
  // speed hack: 40 m/s for 4 s (2 m per 50 ms packet)
  const b0 = B.count('correct'), start = B.pos.slice(), t0 = Date.now();
  for (let i = 0; i < 80; i++) { B.pos = [B.pos[0] + 2.0, B.pos[1], B.pos[2]]; B.send('move', { p: B.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50); }
  const secs = (Date.now() - t0) / 1000, nc = B.count('correct') - b0, claimed = B.pos[0] - start[0];
  await sleep(300);
  const rb = lastRow(B, B.id), srvDist = rb[1] - start[0];
  note(`cheater claimed ${claimed.toFixed(1)} m in ${secs.toFixed(1)} s; server accepted ${srvDist.toFixed(1)} m; ${nc} corrections`);
  ok(nc >= 1, `speed hack at 40 m/s is corrected (${nc} correct events)`);
  ok(nc <= Math.ceil(secs / 0.7) + 1, `corrections are rate limited, not one per packet (${nc} in ${secs.toFixed(1)} s)`);
  ok(srvDist < 15 + 19 * secs + 3 && srvDist > 5, `server only allowed ~budget (${srvDist.toFixed(1)} m of ${claimed.toFixed(1)} m claimed)`);
  // teleport: +100 m in one packet
  const t1 = B.count('correct'); await sleep(900);
  const before = lastRow(B, B.id).slice();
  B.pos = [B.pos[0] - 5, B.pos[1], B.pos[2]]; B.send('move', { p: [before[1] + 100, before[2], before[3]], yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(300);
  const after = lastRow(B, B.id);
  ok(after[1] - before[1] < 20 && B.count('correct') > t1, `a 100 m teleport is clamped (${(after[1] - before[1]).toFixed(1)} m accepted) and corrected`);
  // the honest player on the same server was left alone
  ok(A.count('correct') === 0, `honest player on the same server: ${A.count('correct')} corrections`);
  // upward cheat: +30 m in 50 ms is refused
  const u0 = lastRow(A, A.id).slice(), uc = A.count('correct');
  A.send('move', { p: [u0[1], u0[2] + 60, u0[3]], yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(300);
  ok(lastRow(A, A.id)[2] - u0[2] < 30 && A.count('correct') > uc, `a +60 m vertical jump is clamped (${(lastRow(A, A.id)[2] - u0[2]).toFixed(1)} m) and corrected`);
  ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
  A.ws.close(); B.ws.close(); await sleep(200); S.stop();
}
finish();
