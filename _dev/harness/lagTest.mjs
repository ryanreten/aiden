// Lag compensation: pingc ack, rtt clamp, rewound hit tests (2 humans, pistol, target runs sideways at 6 m/s).
import { sleep, ok, note, startServer, setPlateaus, gy, client, aim, finish } from './lib.mjs';
const PORT = 3164;
const S = startServer(PORT, { BUS_SECONDS: '6', ARC_CHANCE: '0' });
if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
const A = client(PORT, 'Ann'), B = client(PORT, 'Ben');
await A.open; await A.wait('welcome'); const welcome = A.seen.welcome[0]; setPlateaus([]);
A.send('join', { name: 'Ann', color: '#ff4f81', char: 'knight' }); await sleep(150);
await B.open; await B.wait('welcome'); B.send('join', { name: 'Ben', color: '#3fa9f5', char: 'barbarian' }); await sleep(250);

// ---- pingc ack (works any time, even in the lobby)
// socket.io ack: client sends '42<id>["pingc"]', server answers '43<id>[]'
const ackSeen = await new Promise(res => {
  const t0 = Date.now(); const h = (m) => { if (String(m.data).startsWith('437')) { A.ws.removeEventListener('message', h); res(Date.now() - t0); } };
  A.ws.addEventListener('message', h); A.ws.send('427' + JSON.stringify(['pingc'])); setTimeout(() => res(-1), 2000);
});
ok(ackSeen >= 0 && ackSeen < 1000, `'pingc' ack arrives immediately (${ackSeen} ms)`);

A.send('ready', { ready: true }); B.send('ready', { ready: true }); await sleep(300);
A.send('start', {});
await A.wait('matchStart', 5000);
await A.wait('phase', 9000, p => p.phase === 'PLAYING'); await sleep(200);
A.send('jump', {}); B.send('jump', {});
const jA = await A.wait('jumped', 3000, j => j.id === A.id), jB = await A.wait('jumped', 3000, j => j.id === B.id);
A.pos = jA.p.slice(); B.pos = jB.p.slice();
await Promise.all([A.fly(-6, 0), B.fly(0, -3.6)]); await sleep(300);
A.send('slot', { slot: 0 }); await sleep(200);

const eye = () => [A.pos[0], A.pos[1] + 1.4, A.pos[2]];
// B's body-centre position at server time T, from A's snapshot stream (linear interpolation)
const bAt = (T) => {
  const arr = (A.seen.snap || []).map(s => ({ t: s.t, r: s.pl.find(r => r[0] === B.id) })).filter(s => s.r);
  let lo = arr[0], hi = arr.at(-1);
  for (let i = 1; i < arr.length; i++) if (arr[i].t >= T) { lo = arr[i - 1]; hi = arr[i]; break; }
  const k = hi.t === lo.t ? 1 : Math.min(1, Math.max(0, (T - lo.t) / (hi.t - lo.t)));
  return [0, 1, 2].map(i => lo.r[1 + i] + (hi.r[1 + i] - lo.r[1 + i]) * k);
};
// One scenario: B runs +z at 6 m/s (0.3 m per 50 ms move). Mid-run A fires at where B was `behind` ms before the shot reaches the server.
// A snapshot's t is ~25 ms older than "now" on average, hence the +25.
let lastLag = 0;
async function scenario(rttMsg, behind) { // retried (up to 3x) if timing jitter made the aim point too close to B to be a meaningful lag test
  let r; for (let k = 0; k < 3; k++) { r = await scenario1(rttMsg, behind); if (r !== null) break; note('aim too close to B (jitter), retrying'); }
  return r;
}
async function scenario1(rttMsg, behind) {
  await B.walk(0, -3.6, 1.0); await sleep(450);
  if (rttMsg !== undefined) A.send('rtt', rttMsg);
  await sleep(300);
  const d0 = (A.seen.dmg || []).length;
  let skipped = false, sent = false, aimAt = null, truePos = null;
  for (let i = 0; i < 24; i++) {
    const nz = B.pos[2] + 0.3; B.pos = [0, gy(0, nz), nz];
    B.send('move', { p: B.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 });
    await sleep(50);
    if (i === 16 && !sent) {
      sent = true;
      const snaps = A.seen.snap; const latest = snaps.at(-1);
      const tgt = bAt(latest.t + 25 - behind); aimAt = [tgt[0], tgt[1] + 1.0, tgt[2]];
      truePos = bAt(latest.t); const lag = Math.hypot(truePos[2] - tgt[2]); lastLag = lag;
      if (lag < 0.6) { skipped = true; continue; } // timing jitter: no meaningful lag test, do not fire (keeps B alive)
      A.send('shoot', { slot: 0, o: eye(), d: aim(eye(), aimAt) });
      note(`rtt=${JSON.stringify(rttMsg)} behind=${behind}ms: aimed ${lag.toFixed(2)} m behind B's latest snapshot (B hp ${latest.pl.find(r => r[0] === B.id)[8]}, alive ${latest.pl.find(r => r[0] === B.id)[10]})`);
    }
  }
  await sleep(350);
  if (skipped) return null;
  return (A.seen.dmg || []).slice(d0).some(d => d.to === B.id);
}

const r200a = await scenario({ ms: 200 }, 200);
ok(r200a === true, `rtt 200: pistol shot aimed 200 ms behind a 6 m/s runner HITS`);
const r0a = await scenario({ ms: 0 }, 200);
ok(r0a === false, `rtt 0: the same shot MISSES (no dmg to B)`);
const r200b = await scenario({ ms: 200 }, 200);
ok(r200b === true, `rtt 200 again: HITS (repeatable)`);
const r0b = await scenario({ ms: 0 }, 200);
ok(r0b === false, `rtt 0 again: MISSES (repeatable)`);

// ---- hostile / malformed rtt values: clamped to 400 -> rewind 300 ms (<= 350)
const rHit = await scenario({ ms: 99999 }, 300);
ok(rHit === true, `rtt 99999 is clamped to 400: rewind 300 ms still hits an aim 300 ms behind`);
const rFar = await scenario({ ms: 99999 }, 480);
ok(rFar === false, `rtt 99999: an aim 480 ms behind MISSES (rewind never exceeds 350 ms)`);
const rNeg = await scenario({ ms: -5000 }, 200);
ok(rNeg === false, `rtt -5000 clamps to 0: no rewind (miss)`);
const rBad = await scenario({ ms: 'abc' }, 200);
ok(rBad === false, `rtt 'abc' is ignored (0): no rewind (miss)`);
A.send('rtt'); A.send('rtt', null); A.send('rtt', 5); A.send('rtt', { ms: NaN }); A.send('rtt', { ms: Infinity }); await sleep(200);
const rAfter = await scenario({ ms: 200 }, 200);
ok(rAfter === true, `server still healthy after garbage rtt packets: rtt 200 hits again`);

// ---- B (target) also reports a big rtt: does not help B's own aim at A; and B with rtt 0 stays unrewound (covered above)
ok(!S.state.err, `server stderr empty${S.state.err ? ': ' + S.state.err.slice(0, 300) : ''}`);
for (const c of [A, B]) c.ws.close();
await sleep(200); S.stop();
finish();
