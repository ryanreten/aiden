// Server load probe: 4 raw human clients moving + 8 bots, STORM_SPEED=3, BUS_SECONDS=6, TICK_PROFILE=1.  Ports 3728 (run) / 3729 (spare).
// Reports per-tick server work (p50/p95/max from the server's own [tick] lines), server CPU %, snapshot bytes per client per second.
//   node netLoad.mjs            (SERVER_FILE=server.old.js node netLoad.mjs measures another server file placed in the project folder)
import { sleep, ok, note, startServer, client, finish } from './lib.mjs';

const PORT = 3728, MAXMS = Number(process.env.NETLOAD_MS) || 80000;
const S = startServer(PORT, { BUS_SECONDS: '6', STORM_SPEED: '3', TICK_PROFILE: '1' });
if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
const names = ['Ann', 'Ben', 'Cy', 'Dee'];
const cs = names.map(n => client(PORT, n));
const stat = new Map(); // client -> { snapBytes, snapN, allBytes, since }
for (const c of cs) {
  await c.open; await c.wait('welcome');
  const st = { snapBytes: 0, snapN: 0, allBytes: 0, on: false, t0: 0 }; stat.set(c, st);
  const orig = c.ws.onmessage;
  c.ws.onmessage = (m) => { const s = String(m.data); if (st.on) { st.allBytes += Buffer.byteLength(s); if (s.startsWith('42["snap"')) { st.snapBytes += Buffer.byteLength(s); st.snapN++; } } orig(m); };
  c.send('join', { name: c.name, color: '#ff4f81', char: 'captain' }); await sleep(120);
}
for (const c of cs) c.send('ready', { ready: true }); await sleep(300);
cs[0].send('start', { bots: 8 });
ok(!!(await cs[0].wait('phase', 12000, p => p.phase === 'PLAYING')), '4 humans + 8 bots: PLAYING'); await sleep(250);
for (const c of cs) c.send('jump', {});
const js = await Promise.all(cs.map(c => cs[0].wait('jumped', 3000, j => j.id === c.id)));
cs.forEach((c, i) => { c.pos = js[i].p.slice(); c.alive = true; });

const lastSnap = () => (cs[0].seen.snap || []).at(-1);
let stop = false;
async function drive(c, i) {
  // glide down to a spot near the centre, then wander toward the storm centre at ~7 m/s with 20 Hz packets
  let tx = Math.cos(i * 1.6) * 14, tz = Math.sin(i * 1.6) * 14, y = 0, spd = 14;
  while (!stop) {
    const sn = lastSnap(), me = sn && sn.pl.find(r => r[0] === c.id);
    if (me && !me[10]) { c.alive = false; await sleep(200); continue; } // eliminated: stop moving
    const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz);
    if (d < 1) {
      const stm = sn && sn.storm ? sn.storm : { x: 0, z: 0, r: 40, nx: 0, nz: 0 };
      const a = Math.random() * 6.28, rr = Math.random() * Math.max(5, (stm.nr || stm.r) * 0.55);
      tx = (stm.nx !== undefined ? stm.nx : stm.x) + Math.cos(a) * rr; tz = (stm.nz !== undefined ? stm.nz : stm.z) + Math.sin(a) * rr; spd = 7;
    }
    const st = Math.min(spd * 0.05, d), ny = Math.max(y, c.pos[1] - 0.5);
    c.pos = [c.pos[0] + (d > 0.01 ? dx / d * st : 0), ny, c.pos[2] + (d > 0.01 ? dz / d * st : 0)];
    c.send('move', { p: c.pos.map(v => Math.round(v * 100) / 100), yaw: Math.atan2(dx, dz), pitch: 0, anim: ny > 1 ? 7 : 1, slot: 0 });
    await sleep(50);
  }
}
const drivers = cs.map((c, i) => drive(c, i));
// measure from 8 s after PLAYING (the blimp is gone, bots are on the ground) to the end / MAXMS
await sleep(8000);
const t0 = Date.now(); for (const st of stat.values()) { st.on = true; st.t0 = t0; }
const cpuStart = S.state.out.length;
let ended = null;
while (Date.now() - t0 < MAXMS) { ended = cs[0].seen.end && cs[0].seen.end[0]; if (ended) break; await sleep(500); }
const secs = (Date.now() - t0) / 1000;
for (const st of stat.values()) st.on = false;
stop = true; await Promise.all(drivers);
const lines = S.state.out.split('\n').filter(l => l.startsWith('[tick]'));
const win = lines.map(l => { const g = l.match(/n=(\d+) work_ms p50=([\d.]+) p95=([\d.]+) max=([\d.]+) cpu=([\d.]+)% phase=(\w+) players=(\d+)/); return g && { n: +g[1], p50: +g[2], p95: +g[3], max: +g[4], cpu: +g[5], phase: g[6], players: +g[7] }; }).filter(w => w && w.phase === 'PLAYING' && w.players >= 12);
const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
note(`measured ${secs.toFixed(1)} s of PLAYING with 12 players (match ${ended ? 'ended' : 'still running'}); ${win.length} server windows of 10 s`);
note(`SERVER tick work ms: p50 ${avg(win.map(w => w.p50)).toFixed(3)} | p95 ${avg(win.map(w => w.p95)).toFixed(3)} (worst window ${Math.max(0, ...win.map(w => w.p95)).toFixed(3)}) | max ${Math.max(0, ...win.map(w => w.max)).toFixed(3)}`);
note(`SERVER cpu: mean ${avg(win.map(w => w.cpu)).toFixed(1)}% of one core (max window ${Math.max(0, ...win.map(w => w.cpu)).toFixed(1)}%)`);
const per = cs.map(c => { const st = stat.get(c); return { snap: st.snapBytes / secs, all: st.allBytes / secs, snaps: st.snapN / secs }; });
note(`PER CLIENT down: snap ${per.map(p => (p.snap / 1024).toFixed(1)).join(' / ')} KB/s, all messages ${per.map(p => (p.all / 1024).toFixed(1)).join(' / ')} KB/s, ${avg(per.map(p => p.snaps)).toFixed(1)} snaps/s`);
note(`bytes per snapshot: ${(avg(per.map(p => p.snap)) / Math.max(0.1, avg(per.map(p => p.snaps)))).toFixed(0)}`);
if (process.env.SHOWWIN) for (const l of lines) note(l);
ok(win.length >= 1, 'got server [tick] profile windows');
ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
note('heavy calls: ' + S.state.out.split(String.fromCharCode(10)).filter(l => /blocked the loop/.test(l)).map(l => l.replace('[tick] ', '')).join(' ; '));
note(`corrections: ${cs.map(c => c.count('correct')).join('/')}`);
console.log('SLOW ' + S.state.out.split(String.fromCharCode(10)).filter(l => l.startsWith('[slow]')).join(' ; '));
console.log('RESULT ' + JSON.stringify({ secs: +secs.toFixed(1), tickP50: +avg(win.map(w => w.p50)).toFixed(3), tickP95: +avg(win.map(w => w.p95)).toFixed(3), tickMax: Math.max(0, ...win.map(w => w.max)), cpuMean: +avg(win.map(w => w.cpu)).toFixed(1), snapKBps: +(avg(per.map(p => p.snap)) / 1024).toFixed(1), allKBps: +(avg(per.map(p => p.all)) / 1024).toFixed(1) }));
for (const c of cs) c.ws.close(); await sleep(200); S.stop();
finish();
