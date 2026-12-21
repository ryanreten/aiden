// style6 N1: the client half of reconnect / rejoin + the connection indicator (real game.js in Node against a real server, fake clock for frames).
// Usage: node --import ./register.mjs netResumeTest.mjs [port]      (default 3957)
import './sessShim.mjs';
import * as X from './clientEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, ok, note, finish, clock, el, sleep } = X;
const S = A.S, NQ = S.nq;
const OV = () => el('netOverlay');

ok(!!NQ && typeof NQ.level === 'number', 'the client exposes its connection state (S.nq)');
await X.untilReal(() => !!sessionStorage.getItem('abr-session'), 8000, 'session token stored');
const tok0 = sessionStorage.getItem('abr-session'), id0 = S.id;
ok(typeof tok0 === 'string' && tok0.length >= 20, `the session token from the server is kept in sessionStorage (${tok0 && tok0.length} chars)`);
ok(typeof A.socket.auth === 'function', 'the socket hands its token to the server in the handshake (auth callback)');

// ---- 1. a dropped connection shows the overlay and comes back as the SAME player
A.socket.io.engine.close(); // the transport dies (wifi blip)
await X.untilReal(() => NQ.down, 4000, 'client notices the drop');
ok(NQ.down && !OV().classList.contains('hidden') && /Reconnecting/.test(el('noTitle').textContent), `overlay shows "${el('noTitle').textContent}" / "${el('noSub').textContent}"`);
await X.untilReal(() => !NQ.down, 10000, 'client reconnects');
ok(S.id === id0, `resumed as the same player (id ${S.id === id0 ? 'unchanged' : S.id + ' != ' + id0})`);
ok(/Back in/.test(el('noTitle').textContent) && !OV().classList.contains('hidden'), `"Back in!" is shown (${el('noTitle').textContent})`);
ok(sessionStorage.getItem('abr-session') === tok0, 'the token stays valid for the session');
await X.untilReal(() => OV().classList.contains('hidden'), 4000, 'overlay hides');
ok(S.view === 'lobby' && S.lobby && S.lobby.players.some(p => p.id === id0 && !p.away), 'back in the lobby list, not flagged away');

// ---- 2. a token the server does not know -> new player, honest message, token replaced
sessionStorage.setItem('abr-session', 'not-a-real-token');
A.socket.io.engine.close();
await X.untilReal(() => NQ.down, 4000, 'second drop noticed');
await X.untilReal(() => !NQ.down && S.id !== id0, 10000, 'reconnects as a new player');
ok(S.id !== id0, 'an unknown token is NOT resumed: the client became a new player');
await X.untilReal(() => sessionStorage.getItem('abr-session') && sessionStorage.getItem('abr-session') !== 'not-a-real-token', 6000, 'new token');
ok(sessionStorage.getItem('abr-session') !== 'not-a-real-token', 'and got a fresh session token after its new join');
ok(OV().classList.contains('hidden') || !/Back in/.test(el('noTitle').textContent), 'no "Back in!" for a new player');

// ---- 3. the HUD indicator: bars + ping, colour by quality
enterMatch(); advance(200);
const box = el('netStats');
S.rtt = 40; NQ.level = 0; S.netT = 0; advance(1200);
ok(box.dataset.q === 'good' && el('netPing').textContent === '40', `indicator green at 40 ms (${box.dataset.q}, "${el('netPing').textContent}")`);
S.rtt = 150; NQ.level = 1; S.netT = 0; advance(1200);
ok(box.dataset.q === 'fair' && el('netPing').textContent === '150', `indicator yellow at 150 ms (${box.dataset.q})`);
S.rtt = 320; NQ.level = 2; NQ.jit = 70; NQ.loss = 0.08; S.netT = 0; advance(1200);
ok(box.dataset.q === 'poor' && box.classList.contains('bad') && /jitter 70 ms/.test(el('netDet').textContent) && /loss 8%/.test(el('netDet').textContent), `indicator red at 320 ms with "${el('netDet').textContent}"`);
S.rtt = 0; NQ.level = 0; S.netT = 0; advance(1200);
ok(box.dataset.q === 'none' && el('netPing').textContent === '--', 'no ping yet -> grey "--"');

// ---- 4. loss estimate from the snapshot sequence + a poor-connection toast
{
  NQ.got = NQ.lost = 0; NQ.lastN = -1; NQ.arr.length = 0;
  for (let n = 1; n <= 60; n++) { if (n % 10 === 0) continue; emit('snap', { now: Date.now(), alive: 2, phase: 'LOBBY', pl: [], n }); } // every 10th snapshot never arrives
  ok(NQ.got === 53 && NQ.lost === 5, `sequence gaps are counted as loss (${NQ.got} received, ${NQ.lost} lost)`);
  emit('snap', { now: Date.now(), alive: 2, phase: 'LOBBY', pl: [], n: 500 }); // a jump (tier / phase change) is not loss
  emit('snap', { now: Date.now(), alive: 2, phase: 'LOBBY', pl: [], n: 501, lo: 1 });
  ok(NQ.lost === 5, 'a big jump or a tier change is not counted as loss');
  S.rtt = 100; S.view = 'match'; NQ.badSince = Date.now() - 5000; NQ.warnAt = 0; el('toast').classList.add('hidden');
  await X.untilReal(() => !el('toast').classList.contains('hidden') && /Weak connection/.test(el('toast').textContent), 5000, 'poor-connection toast');
  ok(/Weak connection/.test(el('toast').textContent) && NQ.level === 2, `a warning toast appears when the link stays poor ("${el('toast').textContent}")`);
}

// ---- 5. adaptive interpolation delay on a 10 Hz (reduced tier) stream stays inside 100..250 ms and the remote player never moves backwards
{
  emit('tiles', { now: Date.now(), reset: true, add: [mkTile(0, 0), mkTile(1, 0), mkTile(0, 1), mkTile(-1, 0), mkTile(0, -1)], warn: [], drop: [], gone: [] });
  enterMatch(); advance(200);
  S.net.off = null; S.net.rt = 0; S.net.delay = 100; S.net.stale = 0; S.net.newest = 0; // (the earlier loss test fed snapshots stamped with the real clock)
  const OFF = 7_000_000, rid = 'remote-1'; let minD = 1e9, maxD = 0, backs = 0, lastX = null;
  for (let k = 0; k < 80; k++) {
    const sv = OFF + clock.t, x = 5 + k * 0.6; // 6 m/s in 0.6 m steps every 100 ms
    emit('snap', { t: sv, now: sv, alive: 2, phase: 'PLAYING', n: k, lo: 1, pl: [[rid, x, 0, 3, 0, 0, 1, 0, 100, 0, 1, 0, 0, 0, 'ar']] });
    for (let f = 0; f < 6; f++) {
      advance(100 / 6);
      if (k > 20) { const P = S.players.get(rid); if (P) { const px = P.cur.pos.x; if (lastX !== null && px < lastX - 0.005) backs++; lastX = px; } minD = Math.min(minD, S.net.delay); maxD = Math.max(maxD, S.net.delay); }
    }
  }
  ok(minD >= 99.9 && maxD <= 250.01, `10 Hz stream: the interpolation delay adapts inside 100..250 ms (${minD.toFixed(0)}..${maxD.toFixed(0)} ms)`);
  ok(maxD >= 110, `...and widens for the slower stream (${maxD.toFixed(0)} ms)`);
  ok(backs === 0, `the remote player never moves backwards (${backs} backwards frames)`);
}
X.finish();
