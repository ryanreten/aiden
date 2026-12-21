// style6 N1: reconnect / rejoin / session tokens / host hand-over / adaptive snapshots (server level, raw socket.io clients).
// A client that sends handshake auth { v: 1, token? } speaks the resume protocol: when its socket drops it is held `away` (frozen, invulnerable) for the grace period and can
// come back with its token (same id / position / hp / inventory); after the grace period it is eliminated + removed like before. Clients WITHOUT auth keep the old immediate removal.
// Run from this folder:  node reconnectTest.mjs     (ports 3951-3953, takes ~45 s)
import { sleep, ok, note, startServer, gy, aim, finish } from './lib.mjs';

// raw client that can send handshake auth in the Socket.IO CONNECT packet (lib.mjs `client` always sends a bare '40')
function rc(port, name, auth = { v: 1 }) {
  const c = { name, seen: {}, closed: false, ws: new WebSocket(`ws://localhost:${port}/socket.io/?EIO=4&transport=websocket`) };
  c.send = (e, d) => c.ws.send('42' + JSON.stringify([e, d]));
  c.ws.onmessage = (m) => {
    const s = String(m.data);
    if (s === '2') return c.ws.send('3');
    if (s.startsWith('0')) return c.ws.send('40' + (auth ? JSON.stringify(auth) : ''));
    if (s.startsWith('42')) { const [e, d] = JSON.parse(s.slice(2)); (c.seen[e] = c.seen[e] || []).push(d); if (e === 'welcome') c.id = d.id; if (e === 'inv') c.inv = d; if (e === 'session') c.token = d.token; }
  };
  c.ws.onclose = () => { c.closed = true; };
  c.open = new Promise((res, rej) => { c.ws.onopen = res; c.ws.onerror = rej; });
  c.count = (ev) => (c.seen[ev] || []).length;
  c.last = (ev) => (c.seen[ev] || []).at(-1);
  c.wait = async (ev, ms = 4000, pred = () => true, from = 0) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const hit = (c.seen[ev] || []).slice(from).find(pred); if (hit) return hit; await sleep(25); } return null; };
  c.fly = async (tx, tz) => { for (let i = 0; i < 600; i++) { const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(0.7, d); const nx = d < 0.05 ? c.pos[0] : c.pos[0] + dx / d * st, nz = d < 0.05 ? c.pos[2] : c.pos[2] + dz / d * st; const g = gy(nx, nz), ny = Math.max(g, c.pos[1] - 0.5); c.pos = [nx, ny, nz]; c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: ny > g + 22 ? 11 : 7, slot: 0 }); await sleep(50); if (d < 0.05 && ny <= g + 0.01) break; } };
  c.ping = () => c.send('pingc'); // any event counts as "the owner is talking"
  return c;
}
const GRACE = 3500, LGRACE = 2500, INUSE = 1500;
const ENV = { BUS_SECONDS: '6', ARC_CHANCE: '0', RECONNECT_GRACE_MS: String(GRACE), RECONNECT_LOBBY_GRACE_MS: String(LGRACE), RECONNECT_INUSE_MS: String(INUSE), NETQ_HOLD_MS: '1500' };
const health = async (port) => (await fetch(`http://localhost:${port}/health`)).json();
const lobbyRow = (lobby, id) => lobby && lobby.players.find(p => p.id === id);

const ONLY = process.env.ONLY || ''; // ONLY=2 runs just part 2 (debugging)
// =========================================================================================== 1. lobby: token, rejoin, host hand-over, rejected tokens
if (!ONLY || ONLY === '1') {
  const PORT = 3951; const S = startServer(PORT, ENV);
  if (!(await S.ready)) { ok(false, 'server 1 boots'); finish(1); }
  const A = rc(PORT, 'Ann'); await A.open; const wA = await A.wait('welcome');
  ok(wA && wA.resume === undefined, 'a first connection without a token has no welcome.resume');
  A.send('join', { name: 'Ann', color: '#ff4f81', char: 'captain', variant: 1 });
  const sA = await A.wait('session', 2000);
  ok(!!sA && typeof sA.token === 'string' && sA.token.length >= 20 && sA.grace === GRACE && sA.lobbyGrace === LGRACE, `join answers with a session token (${sA && sA.token ? sA.token.length : 0} chars, grace ${sA && sA.grace} / ${sA && sA.lobbyGrace})`);
  const tokA = sA && sA.token;
  const B = rc(PORT, 'Ben'); await B.open; await B.wait('welcome'); B.send('join', { name: 'Ben', color: '#3fa9f5', char: 'nova' }); await B.wait('session', 2000);
  await sleep(200);
  ok(B.last('lobby') && B.last('lobby').hostId === A.id, 'the first player is the host');

  A.ws.close(); // wifi blip: no goodbye
  const pr = await B.wait('presence', 2000, p => p.id === A.id);
  ok(pr && pr.away === true && pr.ms > 0 && pr.ms <= LGRACE, `the others hear that Ann is away (grace ${pr && pr.ms} ms)`);
  await sleep(150);
  const lb = B.last('lobby');
  ok(lb && lb.hostId === B.id, 'host hand-over: the host dropped, Ben (connected) is the host now');
  ok(lobbyRow(lb, A.id) && lobbyRow(lb, A.id).away === true, 'the lobby still lists Ann, flagged away');
  ok((await health(PORT)).players === 2, 'Ann is held, not removed (2 players)');

  // --- resume with the token
  const A2 = rc(PORT, 'Ann2', { v: 1, token: tokA }); await A2.open; const w2 = await A2.wait('welcome');
  ok(w2 && w2.resume && w2.resume.ok === true && w2.resume.token === tokA, 'the token resumes the session');
  ok(w2 && w2.id === A.id, `the resumed player keeps its id (${w2 && w2.id} === ${A.id})`);
  ok(w2 && w2.resume && w2.resume.you && w2.resume.you.wasAway === true && w2.resume.you.inMatch === false, 'welcome.resume.you describes the player (wasAway, not in a match)');
  await sleep(250);
  const lb2 = A2.last('lobby'), ra = lobbyRow(lb2, A.id);
  ok(ra && !ra.away && ra.name === 'Ann' && ra.char === 'captain' && ra.variant === 1, `back in the party list with the same name / hero / style (${JSON.stringify(ra && { n: ra.name, c: ra.char, v: ra.variant })})`);
  ok(lb2 && lb2.hostId === B.id, 'the returning host does not take the host role back');
  ok(B.last('presence') && B.last('presence').id === A.id && B.last('presence').away === false, 'the others hear that Ann is back');
  ok((await health(PORT)).players === 2, 'still 2 players (no duplicate)');

  // --- rejected tokens
  const X = rc(PORT, 'Bad', { v: 1, token: 'definitely-not-a-token' }); await X.open; const wX = await X.wait('welcome');
  ok(wX && wX.resume && wX.resume.ok === false && wX.resume.reason === 'unknown' && wX.id !== A.id, `a made-up token is rejected (${wX && wX.resume && wX.resume.reason}) and gets its own id`);
  A2.ping(); await sleep(100);
  const Y = rc(PORT, 'Thief', { v: 1, token: tokA }); await Y.open; const wY = await Y.wait('welcome');
  ok(wY && wY.resume && wY.resume.ok === false && wY.resume.reason === 'in-use' && wY.id !== A.id, `the real token while its owner is talking is rejected (${wY && wY.resume && wY.resume.reason})`);
  await sleep(150);
  ok(!A2.closed && A2.count('replaced') === 0, 'the owner was not evicted');
  ok((await health(PORT)).players === 2, 'the rejected sockets did not become players');
  X.ws.close(); Y.ws.close();

  // --- a silent (zombie) socket can be taken over
  await sleep(INUSE + 400);
  const A3 = rc(PORT, 'Ann3', { v: 1, token: tokA }); await A3.open; const w3 = await A3.wait('welcome');
  ok(w3 && w3.resume && w3.resume.ok === true && w3.id === A.id, 'a silent old socket (wifi gone, server has not noticed yet) is taken over by the same token');
  await sleep(300);
  ok(A2.count('replaced') === 1 && A2.closed, 'the old socket was told `replaced` and closed');
  ok((await health(PORT)).players === 2, 'still 2 players after the takeover');

  // --- lobby grace expiry
  const pc1 = B.count('presence'); A3.ws.close();
  await B.wait('presence', 2000, p => p.id === A.id && p.away === true, pc1);
  const left = await B.wait('left', LGRACE + 2500, l => l.id === A.id);
  ok(!!left, 'after the lobby grace period Ann is removed (left event)');
  await sleep(200);
  ok(lobbyRow(B.last('lobby'), A.id) === undefined && (await health(PORT)).players === 1, 'and gone from the party list');
  const A4 = rc(PORT, 'Ann4', { v: 1, token: tokA }); await A4.open; const w4 = await A4.wait('welcome');
  ok(w4 && w4.resume && w4.resume.ok === false && w4.resume.reason === 'expired' && w4.id !== A.id, `a comeback after the grace period is told 'expired' and is a stranger (${w4 && w4.resume && w4.resume.reason})`);
  A4.ws.close();

  // --- host hand-over chain with a client that has no resume protocol (immediate removal) and a resumable host with nobody else connected
  const C = rc(PORT, 'Cy', null); await C.open; await C.wait('welcome'); C.send('join', { name: 'Cy', color: '#52d273', char: 'bolt' });
  const D = rc(PORT, 'Di', null); await D.open; await D.wait('welcome'); D.send('join', { name: 'Di', color: '#ffb627', char: 'chef' });
  await sleep(300);
  ok(C.count('session') === 0, 'a client without auth never gets a session event (old behaviour)');
  ok(B.last('lobby').hostId === B.id, 'Ben is still the host');
  B.ws.close(); await sleep(250);
  ok(C.last('lobby').hostId === C.id, 'host leaves (resumable): the first connected player (Cy) becomes the host');
  C.ws.close(); await sleep(300);
  ok(D.last('lobby').hostId === D.id && lobbyRow(D.last('lobby'), C.id) === undefined, 'host leaves (no resume protocol): removed at once, Di is the host');
  D.ws.close(); await sleep(3200); // Ben is the last one (away); after his lobby grace everything is empty again
  ok((await health(PORT)).players === 0, 'an emptied server forgets everybody (0 players)');
  const E = rc(PORT, 'Ed'); await E.open; await E.wait('welcome'); E.send('join', { name: 'Ed', color: '#a66cff', char: 'kai' }); await sleep(250);
  ok(E.last('lobby').hostId === E.id, 'the next newcomer is the host');
  const F = rc(PORT, 'Flo'); await F.open; await F.wait('welcome'); F.send('join', { name: 'Flo', color: '#ff7a3d', char: 'sparkle' }); await sleep(200);
  E.ws.close(); await sleep(200);
  ok(F.last('lobby').hostId === F.id, 'Ed (resumable) dropped: Flo (connected) became the host');
  F.ws.close(); await sleep(150);
  const G = rc(PORT, 'Gus'); await G.open; await G.wait('welcome'); G.send('join', { name: 'Gus', color: '#2ed3c6', char: 'nova' }); await sleep(250);
  ok(G.last('lobby').hostId === G.id, 'when the old host and every other player are only held (away), a newcomer becomes the host');
  ok(S.state.err === '', 'server 1 stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
  for (const c of [A, A2, A3, B, C, D, E, F, G]) try { c.ws.close(); } catch (e) { /* closed */ }
  S.stop(); await sleep(300);
}

// =========================================================================================== 2. match: same player after a drop, invulnerable while away, removed after the grace period
if (!ONLY || ONLY === '2') {
  const PORT = 3952; const S = startServer(PORT, ENV);
  if (!(await S.ready)) { ok(false, 'server 2 boots'); finish(1); }
  const A = rc(PORT, 'Ann'); await A.open; await A.wait('welcome'); A.send('join', { name: 'Ann', color: '#ff4f81', char: 'captain' }); const sA = await A.wait('session', 2000);
  const B = rc(PORT, 'Ben'); await B.open; await B.wait('welcome'); B.send('join', { name: 'Ben', color: '#3fa9f5', char: 'nova' }); await B.wait('session', 2000); await sleep(200);
  A.send('ready', { ready: true }); B.send('ready', { ready: true }); await sleep(250);
  A.send('start', {});
  await A.wait('matchStart', 5000);
  await A.wait('phase', 9000, p => p.phase === 'PLAYING'); await sleep(200);
  A.send('jump', {}); B.send('jump', {});
  const jA = await A.wait('jumped', 3000, j => j.id === A.id), jB = await A.wait('jumped', 3000, j => j.id === B.id);
  A.pos = jA.p.slice(); B.pos = jB.p.slice();
  await Promise.all([A.fly(-6, 0), B.fly(0, -3.6)]); await sleep(300);
  A.send('slot', { slot: 0 }); await sleep(250);
  const posA = A.pos.slice(), invA = JSON.stringify({ s: A.inv.slots, a: A.inv.ammo, m: A.inv.mats, g: A.inv.mag });
  const eyeB = () => [B.pos[0], B.pos[1] + 1.4, B.pos[2]];
  const shootA = async () => { const t = [A.pos[0], A.pos[1] + 1.0, A.pos[2]]; B.send('shoot', { slot: 0, o: eyeB(), d: aim(eyeB(), t) }); await sleep(400); };

  A.ws.close(); // drop mid-match
  const pr = await B.wait('presence', 2000, p => p.id === A.id && p.away === true);
  ok(!!pr && pr.ms > 0 && pr.ms <= GRACE, `B is told that Ann is away mid-match (${pr && pr.ms} ms)`);
  await sleep(300);
  const d0 = B.count('dmg'), s0 = B.count('shot');
  for (let i = 0; i < 3; i++) await shootA();
  ok(B.count('shot') - s0 >= 3, `B's shots go off (${B.count('shot') - s0})`);
  ok(!(B.seen.dmg || []).slice(d0).some(d => d.to === A.id), 'shots at the away player do no damage (invulnerable, bullets pass through)');
  const rowA = (B.last('snap').pl || []).find(r => r[0] === A.id);
  ok(rowA && rowA[10] === 1 && rowA[8] === 100 && Math.abs(rowA[1] - posA[0]) < 0.06 && Math.abs(rowA[3] - posA[2]) < 0.06, `the away player stays in the snapshots, alive, frozen where it was (${JSON.stringify(rowA && rowA.slice(1, 4))} vs ${JSON.stringify(posA.map(v => Math.round(v * 100) / 100))})`);
  ok(rowA && rowA[6] === 0, 'and its animation is idle');

  const A2 = rc(PORT, 'Ann2', { v: 1, token: sA.token }); await A2.open; const w2 = await A2.wait('welcome');
  ok(w2 && w2.resume && w2.resume.ok && w2.id === A.id, 'rejoined mid-match with the token, same id');
  const y = w2 && w2.resume && w2.resume.you;
  ok(y && y.inMatch === true && y.alive === true && y.aboard === false && Math.hypot(y.p[0] - posA[0], y.p[1] - posA[1], y.p[2] - posA[2]) < 0.06 && y.hp === 100, `same position and health (${y && JSON.stringify(y.p)}, hp ${y && y.hp})`);
  ok(w2 && w2.phase === 'PLAYING' && Array.isArray(w2.map.tiles) && w2.map.tiles.length > 5, 'the welcome carries the live tile set for the client to resync');
  await sleep(300);
  ok(A2.inv && JSON.stringify({ s: A2.inv.slots, a: A2.inv.ammo, m: A2.inv.mats, g: A2.inv.mag }) === invA, 'the inventory is sent again and equals the one before the drop');
  ok(B.count('elim') === 0 && B.count('left') === 0 && A2.count('elim') === 0, 'Ann was not eliminated and did not leave');
  const d1 = B.count('dmg'); await shootA();
  const hit = (B.seen.dmg || []).slice(d1).find(d => d.to === A.id);
  ok(hit && hit.amt === 20 && hit.hp === 80, `after the comeback she can be hit again (${hit && hit.amt} dmg, hp ${hit && hit.hp})`);
  A.pos = posA.slice(); const mv = [posA[0] + 1.5, posA[1], posA[2]];
  for (let i = 0; i < 4; i++) { A2.send('move', { p: [posA[0] + 0.4 * (i + 1), posA[1], posA[2]], yaw: 0.5, pitch: 0, anim: 1, slot: 0 }); await sleep(55); }
  await sleep(250);
  const rowA2 = (B.last('snap').pl || []).find(r => r[0] === A.id);
  ok(rowA2 && rowA2[1] > posA[0] + 1.0 && rowA2[10] === 1, `she can move again (x ${rowA2 && rowA2[1]})`);

  // --- grace period runs out in a match: eliminated with 'left', removed, the match goes on / ends
  const pc2 = B.count('presence'); A2.ws.close();
  await B.wait('presence', 2000, p => p.id === A.id && p.away === true, pc2);
  const t0 = Date.now();
  const el = await B.wait('elim', GRACE + 3000, e => e.victim === A.id);
  const waited = Date.now() - t0;
  ok(!!el && el.w === 'left', `after the grace period the player is eliminated as 'left' (${waited} ms after the drop, grace ${GRACE})`);
  ok(waited >= GRACE - 600 && waited <= GRACE + 1200, `...and not earlier or much later than the grace period (${waited} ms)`);
  ok(!!(await B.wait('left', 1000, l => l.id === A.id)), 'and a left event follows');
  const endEv = await B.wait('end', 3000);
  ok(endEv && endEv.winner === B.id, 'the match ended with Ben as the winner (the only one left)');
  const A3 = rc(PORT, 'Ann3', { v: 1, token: sA.token }); await A3.open; const w3 = await A3.wait('welcome');
  ok(w3 && w3.resume && w3.resume.ok === false && w3.resume.reason === 'expired' && w3.id !== A.id, `a comeback after the grace period is treated as gone (${w3 && w3.resume && w3.resume.reason})`);
  ok(!(w3.resume && w3.resume.you), 'and gets none of the old player state');
  ok(S.state.err === '', 'server 2 stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
  for (const c of [A, A2, A3, B]) try { c.ws.close(); } catch (e) { /* closed */ }
  S.stop(); await sleep(300);
}

// =========================================================================================== 3. stale sockets + adaptive snapshots
if (!ONLY || ONLY === '3') {
  const PORT = 3953; const S = startServer(PORT, { ...ENV, RECONNECT_STALE_MS: '2500' });
  if (!(await S.ready)) { ok(false, 'server 3 boots'); finish(1); }
  const A = rc(PORT, 'Ann'); await A.open; await A.wait('welcome'); A.send('join', { name: 'Ann', color: '#ff4f81', char: 'captain' }); await A.wait('session', 2000);
  const B = rc(PORT, 'Ben'); await B.open; await B.wait('welcome'); B.send('join', { name: 'Ben', color: '#3fa9f5', char: 'nova' }); await B.wait('session', 2000); await sleep(200);
  // a socket that goes silent for STALE ms (dead wifi: no close frame) is declared away by the server without waiting for socket.io's 45 s ping timeout
  const t0 = Date.now(); let stale = null;
  while (Date.now() - t0 < 5000 && !stale) { B.ping(); stale = (A.seen.presence || []).concat(B.seen.presence || []).find(p => p.id === A.id && p.away === true); await sleep(200); }
  ok(!!stale, `a silent resumable socket is marked away after ~2.5 s of silence (${Date.now() - t0} ms)`);
  await sleep(300); ok(A.closed, 'and the server closed that dead socket');

  // adaptive snapshots: start a match with B + bots (so the snapshot stream is rich), then B reports a poor link
  const tokB = B.token;
  const keep = setInterval(() => B.ping(), 700); // B is a healthy client (a silent one would be swept after 2.5 s here)
  B.send('ready', { ready: true }); await sleep(100);
  B.send('start', { bots: 2 }); // B is the host now
  await B.wait('matchStart', 5000); await B.wait('phase', 9000, p => p.phase === 'PLAYING'); await sleep(300);
  const rate = async (c, ms) => { const n0 = c.count('snap'); await sleep(ms); return (c.count('snap') - n0) / (ms / 1000); };
  const r0 = await rate(B, 2000);
  const sn = B.last('snap');
  ok(r0 >= 9 && typeof sn.n === 'number' && sn.lo === undefined, `full-rate tier: ${r0.toFixed(1)} snapshots/s, numbered (n=${sn.n})`);
  const ns = B.seen.snap.slice(-20).map(s => s.n);
  ok(ns.every((v, i) => i === 0 || v > ns[i - 1]) && ns.filter((v, i) => i > 0 && v !== ns[i - 1] + 1).length <= 2, 'snapshot numbers count up (a volatile packet may really be dropped: the gap is what the client reports as loss) ' + ns.join(','));
  B.send('netq', { rtt: 480, jit: 120, loss: 0.15 }); await sleep(300);
  const r1 = await rate(B, 2500);
  const lo = B.last('snap');
  ok(lo.lo === 1 && r1 <= r0 * 0.65 && r1 >= 3.5, `a poor link gets the reduced tier: ${r1.toFixed(1)} snapshots/s (was ${r0.toFixed(1)}), flagged lo`);
  ok(lo.storm && lo.pl.length >= 3, `reduced-tier snapshots still carry every row (${lo.pl.length}) and the zone`);
  const nl = B.seen.snap.slice(-12).map(s => s.n);
  ok(nl.every((v, i) => i === 0 || v > nl[i - 1]) && nl.filter((v, i) => i > 0 && v !== nl[i - 1] + 1).length <= 2, 'reduced-tier numbers count up too ' + nl.join(','));
  B.send('netq', { rtt: 60, jit: 8, loss: 0 }); B.send('netq', { rtt: 60, jit: 8, loss: 0 }); await sleep(1900);
  B.send('netq', { rtt: 60, jit: 8, loss: 0 }); await sleep(400);
  const r2x = await rate(B, 2000);
  ok(r2x >= r0 * 0.8 && B.last('snap').lo === undefined, `a good report (after the hold time) restores the full rate: ${r2x.toFixed(1)} snapshots/s`);
  // gameplay untouched: the positions in a reduced-tier stream are the same data (spot check: own row alive, hp 100)
  const me = (B.last('snap').pl || []).find(r => r[0] === B.id);
  ok(me && me[10] === 1 && me[8] === 100, 'rows are unchanged (own row alive, hp 100)');
  // a resumable client keeps its tier decision only for its socket: after a resume it starts at full rate again
  B.send('netq', { rtt: 500, jit: 100, loss: 0.2 }); await sleep(300);
  clearInterval(keep);
  B.ws.close(); await sleep(400);
  const B2 = rc(PORT, 'Ben2', { v: 1, token: tokB }); await B2.open; const wB2 = await B2.wait('welcome');
  ok(wB2 && wB2.resume && wB2.resume.ok && wB2.id === B.id, 'Ben resumed (single human + bots: the match went on while he was away)');
  const r3 = await rate(B2, 2000);
  ok(r3 >= r0 * 0.8 && B2.last('snap') && B2.last('snap').lo === undefined, `a resumed client starts in the full-rate tier (${r3.toFixed(1)} snapshots/s)`);
  ok(S.state.err === '', 'server 3 stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
  for (const c of [A, B, B2]) try { c.ws.close(); } catch (e) { /* closed */ }
  S.stop(); await sleep(300);
}
finish();
