// Whole match through a jitter proxy (FIX_PLAN round 4 'Online'): 4 human raw clients behind a WebSocket proxy (one-way delay 60-250 ms per connection,
// +0-80 ms jitter per packet, order kept like TCP, 2% of the volatile packets snap/move/lpos/rtt dropped) + 8 bots play a whole match.
// Ports: 3730 server, 3731 proxy, 3732 direct observer (served by the same server).   node netTest.mjs
import { createRequire } from 'node:module';
import { sleep, ok, note, startServer, client, ROOT, finish } from './lib.mjs';
const { WebSocketServer, WebSocket } = createRequire(ROOT + '/package.json')('ws');

const SP = 3730, PP = 3731;
const S = startServer(SP, { BUS_SECONDS: '6', STORM_SPEED: '3', TICK_PROFILE: '1' });
if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }

// ---------------------------------------------------------------- jitter proxy
const px = { dropped: 0, relayed: 0, conns: 0, delays: [] };
const VOLATILE = ['42["snap"', '42["move"', '42["lobbyPos"', '42["lpos"', '42["rtt"'];
const wss = new WebSocketServer({ port: PP });
wss.on('connection', (down, req) => {
  px.conns++;
  const base = 60 + Math.random() * 190; // this connection's one-way delay, 60..250 ms
  px.delays.push(Math.round(base));
  const up = new WebSocket(`ws://localhost:${SP}${req.url}`);
  const pipe = (from, to) => {
    let last = 0;
    from.on('message', (data, isBinary) => {
      const s = isBinary ? data : data.toString();
      if (typeof s === 'string' && VOLATILE.some(v => s.startsWith(v)) && Math.random() < 0.02) { px.dropped++; return; }
      const at = Math.max(last, Date.now() + base + Math.random() * 80); // never reorder (TCP)
      last = at; px.relayed++;
      setTimeout(() => { if (to.readyState === 1) to.send(s); else if (to.readyState === 0) to.once('open', () => to.send(s)); }, Math.max(0, at - Date.now()));
    });
    from.on('close', () => setTimeout(() => { try { to.close(); } catch (e) { /* gone */ } }, 400));
    from.on('error', () => { /* ignore */ });
  };
  pipe(down, up); pipe(up, down);
});

// ---------------------------------------------------------------- clients
const names = ['Ann', 'Ben', 'Cy', 'Dee'];
const cs = names.map(n => client(PP, n));
const t00 = Date.now();
for (const c of cs) {
  c.log = []; c.rows = new Map(); c.snapIdx = 0; c.cSeen = 0; c.snapN = 0;
  await c.open;
  const orig = c.ws.onmessage;
  c.ws.onmessage = (m) => {
    const s = String(m.data);
    if (s.startsWith('42["')) { const e = s.slice(4, s.indexOf('"', 4)); if (e === 'snap') c.snapN++; else { let extra = ''; if (e === 'phase') extra = ':' + (JSON.parse(s.slice(2))[1].phase); if (e === 'tiles') { const d = JSON.parse(s.slice(2))[1]; extra = (d.reset ? ':reset' : ':upd') + ' ' + d.now; } c.log.push(e + extra); } }
    orig(m);
  };
  await c.wait('welcome', 8000);
  c.send('join', { name: c.name, color: '#ff4f81', char: 'captain' }); await sleep(250);
}
ok(cs.every(c => c.seen.welcome && c.seen.welcome[0].map.tiles.length > 20), `4 clients joined through the proxy (one-way delays ${px.delays.join('/')} ms)`);
for (const c of cs) c.send('ready', { ready: true }); await sleep(900);
const arena0 = cs[0].seen.welcome[0].map.tiles.map(t => t.k + ':' + t.kind).sort().join(' ');
cs[0].send('start', { bots: 8 });
const ms = await cs[0].wait('matchStart', 8000);
ok(!!ms && ms.bots.length === 8, `matchStart arrived with 8 bots (${ms && ms.bots.length})`);
const playing = await cs[0].wait('phase', 12000, p => p.phase === 'PLAYING'); ok(!!playing, 'PLAYING reached');
const tPlay = Date.now();
await sleep(400);
for (const c of cs) c.send('jump', {});
const js = await Promise.all(cs.map(c => c.wait('jumped', 5000, j => j.id === c.id)));
ok(js.every(Boolean), 'all 4 humans jumped off the bus');
cs.forEach((c, i) => { c.pos = js[i].p.slice(); });

let stop = false;
const eyeOf = (c) => [c.pos[0], c.pos[1] + 1.45, c.pos[2]];
async function drive(c, i) {
  let tx = Math.cos(i * 1.6) * 14, tz = Math.sin(i * 1.6) * 14, spd = 14, lastShot = 0;
  while (!stop) {
    // keep an own copy of the other players' latest rows (rows are only sent when they changed)
    const snaps = c.seen.snap || [];
    for (; c.snapIdx < snaps.length; c.snapIdx++) for (const r of snaps[c.snapIdx].pl) c.rows.set(r[0], r);
    c.storm = (snaps.length && [...snaps.slice(-12)].reverse().map(x => x.storm).find(Boolean)) || c.storm;
    // a correction resets the player (like the real client)
    const cn = c.count('correct');
    if (cn > c.cSeen) { c.pos = c.seen.correct[cn - 1].p.slice(); c.cSeen = cn; }
    const me = c.rows.get(c.id);
    if (me && !me[10]) { await sleep(250); continue; } // eliminated
    const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz);
    if (d < 1) {
      const st = c.storm || { x: 0, z: 0, r: 40 }, a = Math.random() * 6.28, rr = Math.random() * Math.max(5, (st.nr || st.r) * 0.5);
      tx = (st.nx !== undefined ? st.nx : st.x) + Math.cos(a) * rr; tz = (st.nz !== undefined ? st.nz : st.z) + Math.sin(a) * rr; spd = 6 + Math.random() * 2.5;
    }
    const step = Math.min(spd * 0.05, d), ny = Math.max(0, c.pos[1] - 0.5);
    c.pos = [c.pos[0] + (d > 0.01 ? dx / d * step : 0), ny, c.pos[2] + (d > 0.01 ? dz / d * step : 0)];
    c.send('move', { p: c.pos.map(v => Math.round(v * 100) / 100), yaw: Math.atan2(-dx, -dz), pitch: 0, anim: ny > 1 ? 7 : 1, slot: 0 });
    const now = Date.now();
    if (ny < 1 && now - lastShot > 700) { // shoot at the nearest living player within 40 m
      let best = null, bd = 40;
      for (const r of c.rows.values()) { if (r[0] === c.id || !r[10] || r[13]) continue; const dd = Math.hypot(r[1] - c.pos[0], r[3] - c.pos[2]); if (dd < bd) { bd = dd; best = r; } }
      if (best) { const e = eyeOf(c), t = [best[1], best[2] + 1, best[3]], L = Math.hypot(t[0] - e[0], t[1] - e[1], t[2] - e[2]) || 1; c.send('shoot', { slot: 0, o: e, d: t.map((v, k) => (v - e[k]) / L) }); lastShot = now; }
    }
    if (Math.random() < 0.01) c.send('build', { kind: 'floor', gx: Math.floor(c.pos[0] / 4), gz: Math.floor(c.pos[2] / 4), mat: 'wood', lvl: 0 });
    await sleep(50);
  }
}
const drivers = cs.map((c, i) => drive(c, i));

// ---- mid match: late direct observer vs the tile set a proxied client reconstructed from events
await sleep(36000);
let tilesOk = null;
{
  const O = client(SP, 'Observer'); await O.open; const w = await O.wait('welcome', 4000);
  if (w) {
    const srvSet = new Map(w.map.tiles.map(t => [t.k, t]));
    const c = cs[1], now = Date.now();
    const live = new Map(), sched = new Map(); // reconstruct from the proxied client's events
    let n = 0;
    for (const ev of c.seen.tiles || []) {
      n++;
      if (ev.reset) { live.clear(); sched.clear(); }
      for (const t of ev.add || []) { live.set(t.k, t); if (t.dropAt) sched.set(t.k, t.dropAt); }
      for (const d of ev.drop || []) sched.set(d.k, d.at);
    }
    const cliSet = new Set([...live.keys()].filter(k => !(sched.get(k) && sched.get(k) + 800 < now)));
    const diff = [...new Set([...srvSet.keys(), ...cliSet])].filter(k => srvSet.has(k) !== cliSet.has(k));
    const boundary = diff.filter(k => { const at = sched.get(k) || (srvSet.get(k) && srvSet.get(k).dropAt) || 0; return Math.abs(at - now) < 2500; });
    tilesOk = { diff, boundary, n, sched: sched.size, srv: srvSet.size, cli: cliSet.size };
    note(`tile sets mid match: server ${srvSet.size}, proxied client ${cliSet.size} (${n} tiles events, ${sched.size} scheduled drops); differing: ${diff.length} (${boundary.length} within 2.5 s of a drop)`);
  }
  O.ws.close();
}
ok(!!tilesOk && tilesOk.sched >= 1 && tilesOk.diff.length === tilesOk.boundary.length, `tile set seen through the proxy equals the server's (apart from tiles dropping right now): ${tilesOk && tilesOk.diff.length} differing, ${tilesOk && tilesOk.boundary.length} at a drop boundary`);

// ---- wait for the end of the match and the way back to the lobby
const deadline = Date.now() + 200000;
while (Date.now() < deadline && !cs.every(c => c.seen.end)) await sleep(500);
const tEnd = Date.now();
const ended = cs.every(c => c.seen.end);
ok(ended, `the match ended for all clients (${((tEnd - tPlay) / 1000).toFixed(0)} s after PLAYING)`);
stop = true; await Promise.all(drivers);
const back = ended ? await Promise.all(cs.map(c => c.wait('phase', 20000, p => p.phase === 'LOBBY'))) : [];
await sleep(600);
const mins = Math.max(0.2, (tEnd - tPlay) / 60000);

// 1. no crash, clean stderr
let alive = true; try { alive = (await (await fetch(`http://localhost:${SP}/health`)).json()); } catch (e) { alive = false; }
ok(!!alive && S.srv.exitCode === null, `server still running (health ${alive && JSON.stringify(alive)})`);
ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 400) : ''));
// 2. corrections
const cor = cs.map(c => c.count('correct'));
note(`corrections per player: ${cor.join('/')} over ${mins.toFixed(2)} min; proxy relayed ${px.relayed} packets and dropped ${px.dropped} volatile ones`);
ok(cor.every(n => n / mins < 1), `fewer than 1 'correct' per player per minute (${cor.map(n => (n / mins).toFixed(2)).join('/')})`);
ok(px.dropped >= 20, `the proxy really dropped volatile packets (${px.dropped})`);
// 3. snapshots arrive; ordering of tiles / phase events
ok(cs.every(c => c.snapN > 200), `snapshots arrived (${cs.map(c => c.snapN).join('/')})`);
const key = (c) => c.log.filter(e => /^(tiles|matchStart|phase|end)/.test(e));
const seq = key(cs[0]);
ok(cs.every(c => JSON.stringify(key(c)) === JSON.stringify(seq)), `all 4 clients saw the same ordered sequence of tiles / matchStart / phase / end events (${seq.length} events)`);
const idx = (re, from = 0) => { for (let i = from; i < seq.length; i++) if (re.test(seq[i])) return i; return -1; };
const iReset = idx(/^tiles:reset/), iMs = idx(/^matchStart/), iPlay = idx(/^phase:PLAYING/), iEnd = idx(/^end/), iReset2 = idx(/^tiles:reset/, iEnd), iLobby = idx(/^phase:LOBBY/, iEnd);
ok(iReset >= 0 && iReset < iMs && iMs < iPlay && iPlay < iEnd && iEnd < iReset2 && iReset2 <= iLobby, `order: tiles reset (${iReset}) < matchStart (${iMs}) < PLAYING (${iPlay}) < end (${iEnd}) < tiles reset (${iReset2}) <= LOBBY (${iLobby})`);
const upd = seq.map((e, i) => ({ e, i })).filter(x => x.e.startsWith('tiles:upd')).map(x => Number(x.e.split(' ')[1]));
ok(upd.length >= 2 && upd.every((v, i) => i === 0 || v >= upd[i - 1]), `tiles events carry a non-decreasing server clock (${upd.length} updates)`);
const nonReset = cs[0].seen.tiles.filter(t => !t.reset);
ok(nonReset.some(t => t.add && t.add.length) && nonReset.some(t => t.drop && t.drop.length && t.warn.length === t.drop.length), 'moving phases announced new tiles and warn/drop schedules');
const phases = cs[0].log.filter(e => e.startsWith('phase:'));
ok(phases[0] === 'phase:PLAYING' && phases[phases.length - 1] === 'phase:LOBBY', `phase events in order: ${phases.join(' > ')}`);
// 4. end stats
const E = cs[0].seen.end[0], partIds = new Set([...cs.map(c => c.id), ...ms.bots.map(b => b.id)]);
ok(E && E.stats.length === 12 && [...partIds].every(id => E.stats.some(s => s.id === id)), `end event has stats for all ${partIds.size} participants (${E && E.stats.length} rows)`);
ok(E && E.stats.every(s => typeof s.kills === 'number' && typeof s.dmg === 'number' && typeof s.place === 'number' && s.name), 'every stats row has name, kills, dmg, place');
note(`winner ${E && E.winner} reason '${E && E.reason}'; top 3: ${E && E.stats.slice(0, 3).map(s => `${s.name} k${s.kills} d${s.dmg} #${s.place}`).join(', ')}`);
ok(cs.every(c => JSON.stringify(c.seen.end[0].stats) === JSON.stringify(E.stats)), 'all clients got the same end table');
// 5. back in the lobby with a fresh arena
ok(back.length === 4 && back.every(Boolean), 'every client got phase LOBBY after the end screen');
const h2 = await (await fetch(`http://localhost:${SP}/health`)).json();
ok(h2.phase === 'LOBBY' && h2.players === 4, `server /health: ${JSON.stringify(h2)}`);
const lastReset = [...cs[0].seen.tiles].reverse().find(t => t.reset);
const arena1 = lastReset.add.map(t => t.k + ':' + t.kind).sort().join(' ');
ok(arena1 !== arena0 && lastReset.add.length > 20 && lastReset.add.every(t => !t.dropAt), `the lobby arena is fresh (${lastReset.add.length} tiles, different layout than the match start: ${arena1 !== arena0})`);
const O2 = client(SP, 'Check'); await O2.open; const w2 = await O2.wait('welcome', 4000);
ok(!!w2 && w2.phase === 'LOBBY' && w2.map.tiles.map(t => t.k + ':' + t.kind).sort().join(' ') === arena1 && w2.builds.length === 0 && w2.loot.length === 0 && w2.bots.length === 0, 'a new joiner gets the same fresh arena, no builds / loot / bots left over');
const lb = w2 && w2.lobby; ok(!!lb && JSON.stringify(lb).includes('"ready":false') && !JSON.stringify(lb).includes('"ready":true'), 'nobody is ready in the fresh lobby');
O2.ws.close();
note('last server tick profile: ' + S.state.out.split('\n').filter(l => l.startsWith('[tick]')).slice(-3).join(' || '));
for (const c of cs) c.ws.close();
await sleep(300); wss.close(); S.stop();
finish();
