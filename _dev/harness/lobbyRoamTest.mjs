// Lobby roam relay (FIX_PLAN round 4 'Online'): lpos in -> lobbyPos out at 10 Hz during LOBBY only, validated + clamped, cleaned up.   Port 3727.
import { sleep, ok, note, startServer, client, finish } from './lib.mjs';

const PORT = 3727;
const S = startServer(PORT, { BUS_SECONDS: '4' });
if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
const A = client(PORT, 'Ann'), B = client(PORT, 'Ben'), V = client(PORT, 'Viewer');
for (const c of [A, B, V]) { await c.open; await c.wait('welcome'); }
A.send('join', { name: 'Ann', color: '#ff4f81', char: 'captain' }); await sleep(120);
B.send('join', { name: 'Ben', color: '#3fa9f5', char: 'nova' }); await sleep(120);
// V connected but never joined
const rowOf = (c, id) => { const l = c.seen.lobbyPos || []; for (let i = l.length - 1; i >= 0; i--) { const r = l[i].find(q => q[0] === id); if (r) return r; } return null; };

// 1. rate + content: both send at 10 Hz for 2 s
const n0 = A.count('lobbyPos');
for (let i = 0; i < 20; i++) {
  A.send('lpos', { x: -3 + i * 0.1, z: 2, yaw: 1.5, anim: 1 });
  B.send('lpos', { x: 4, z: -2 - i * 0.05, yaw: -0.5, anim: 0 });
  await sleep(100);
}
const rate = (A.count('lobbyPos') - n0) / 2;
ok(rate >= 7 && rate <= 12.5, `lobbyPos arrives at ~10 Hz (${rate.toFixed(1)}/s)`);
const ra = rowOf(A, A.id), rb = rowOf(A, B.id);
ok(!!ra && !!rb && Array.isArray(ra) && ra.length === 5, `rows are [id,x,z,yaw,anim]: ${JSON.stringify(ra)}`);
ok(ra && Math.abs(ra[1] - (-3 + 1.9)) < 0.3 && ra[2] === 2 && ra[3] === 1.5 && ra[4] === 1, `A's position/yaw/anim relayed: ${JSON.stringify(ra)}`);
ok(rb && rb[1] === 4 && rb[4] === 0, `B's row relayed to A: ${JSON.stringify(rb)}`);
ok(!!rowOf(V, A.id) && !!rowOf(V, B.id), 'a connected, not-yet-joined viewer receives lobbyPos too (it is a lobby client)');
const bytes = JSON.stringify(A.seen.lobbyPos.at(-1)).length;
note(`one lobbyPos message is about ${bytes} bytes`);

// 2. validation: clamp to the start tile +/- 11 m, ignore NaN / strings / absurd values
A.send('lpos', { x: 50, z: -50, yaw: 0, anim: 3 }); await sleep(250);
let r = rowOf(A, A.id);
ok(r && r[1] === 11 && r[2] === -11, `x=50,z=-50 is clamped to the start tile: ${JSON.stringify(r)}`);
A.send('lpos', { x: 5, z: 5, yaw: 0.25, anim: 99 }); await sleep(250);
r = rowOf(A, A.id); ok(r && r[1] === 5 && r[4] >= 0 && r[4] <= 15, `anim is clamped to 0..15: ${JSON.stringify(r)}`);
for (const bad of [{ x: 'a', z: 1 }, { x: null, z: 1 }, { x: 1e9, z: 1 }, { x: 1, z: -1e9 }, { x: NaN, z: 1 }, { z: 1 }, 'str', 5, null, [1, 2]]) { A.send('lpos', bad); await sleep(40); }
await sleep(250);
r = rowOf(A, A.id); ok(r && r[1] === 5 && r[2] === 5, `garbage lpos is ignored, position stays ${JSON.stringify(r)}`);
V.send('lpos', { x: 1, z: 1, yaw: 0, anim: 0 }); await sleep(300);
ok(!rowOf(A, V.id), 'an un-joined socket cannot appear in lobbyPos');
const flood0 = A.count('lobbyPos'); for (let i = 0; i < 200; i++) A.send('lpos', { x: 6, z: 6, yaw: 0, anim: 0 }); await sleep(1000);
const floodRate = A.count('lobbyPos') - flood0;
ok(floodRate <= 14, `a flood of 200 lpos packets does not raise the relay rate (${floodRate} messages in 1 s)`);

// 3. cleanup when a player leaves
B.ws.close(); await sleep(500);
const m0 = A.count('lobbyPos'); await sleep(1500); // the relay re-sends once a second when the lobby is idle, so wait longer than 1 s
const after = (A.seen.lobbyPos || []).slice(m0);
ok(A.count('left') >= 0 && after.length > 0 && after.every(l => !l.some(q => q[0] === B.id)), `after B left, no row for B in ${after.length} further lobbyPos messages`);

// 4. no relay during a match; stale positions are gone when the lobby returns
const B2 = client(PORT, 'Ben2'); await B2.open; await B2.wait('welcome'); B2.send('join', { name: 'Ben2', color: '#52d273', char: 'bolt' }); await sleep(150);
A.send('ready', { ready: true }); B2.send('ready', { ready: true }); await sleep(250);
A.send('start', { bots: 0 });
await A.wait('matchStart', 4000);
const c0 = A.count('lobbyPos'); A.send('lpos', { x: 1, z: 1, yaw: 0, anim: 0 });
await A.wait('phase', 9000, p => p.phase === 'PLAYING');
for (let i = 0; i < 10; i++) { A.send('lpos', { x: 2, z: 2, yaw: 0, anim: 0 }); await sleep(100); }
await sleep(500);
ok(A.count('lobbyPos') - c0 <= 1, `no lobbyPos during the countdown / match (${A.count('lobbyPos') - c0} after matchStart)`);
// end the match: both humans alive; leave one so the solo end test works
B2.ws.close(); await sleep(600);
A.send('endTest', {});
const back = await A.wait('phase', 20000, p => p.phase === 'LOBBY');
ok(!!back, 'host endTest brought the server back to LOBBY');
const l0 = A.count('lobbyPos'); await sleep(1500);
const stale = (A.seen.lobbyPos || []).slice(l0);
ok(stale.every(l => l.length === 0), `back in the lobby with no stale roam positions (${stale.length} messages, rows: ${stale.reduce((a, l) => a + l.length, 0)})`);
A.send('lpos', { x: -1, z: 1, yaw: 0, anim: 0 }); await sleep(400);
r = rowOf(A, A.id); ok(r && r[1] === -1, `roaming works again after the match: ${JSON.stringify(r)}`);
ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
A.ws.close(); V.ws.close(); await sleep(200); S.stop();
finish();
