// clientNetTest (round 4, clientA4): the network half of the client.
// 1. remote players are rendered from a server-stamped interpolation buffer: under 80 ms of delivery jitter (+ 60 ms base latency, 2 % dropped snapshots)
//    the rendered position never jumps backwards, never jerks, and stays within 0.3 m of the true position at the render time.
// 2. the server's soft `correct` is blended over ~150 ms (no snap, camera follows smoothly); a far teleport still snaps.
// 3. transports: websocket first, polling fallback switch.
// Fake clock: performance.now is driven by the test, snapshots are delivered through the real 'snap' listener.
// Usage: node --import ./register.mjs clientNetTest.mjs [port]
import * as X from './clientEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, press, release, ok, note, finish, clock, FRAME_MS } = X;
const S = A.S, me = S.me;

emit('tiles', { now: Date.now(), reset: true, add: [mkTile(0, 0), mkTile(1, 0), mkTile(0, 1), mkTile(-1, 0), mkTile(0, -1)], warn: [], drop: [], gone: [] });
enterMatch(); advance(200);

// ------------------------------------------------------------------ 1. jittery snapshots
const R = 15, SPEED = 6, SERVER_OFFSET = 5_000_000; // server clock = local fake clock + SERVER_OFFSET (continuous across the runs, like a real server)
let SERVER_BASE = 0;        // circle of radius 15 m run at 6 m/s (turns, so lag shows as a wrong radius or angle)
const pathAt = (ms) => { const th = (SPEED * ms / 1000) / R; return [R * Math.cos(th), R * Math.sin(th), th]; };
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function simulate(label, jitterMs, seed, seconds = 14, drop = 0.02) {
  const rnd = mulberry(seed), t0 = clock.t, BASE = 60; SERVER_BASE = SERVER_OFFSET + t0; // server stamp of 'sent' = SERVER_BASE + sent
  // pre-compute the delivery schedule: send every 50 ms (+-4 ms tick jitter), arrive after BASE + jitter, in order (TCP), 2 % never sent
  const pkts = []; let lastArr = 0;
  for (let k = 0; k * 50 < seconds * 1000; k++) {
    const sent = k * 50 + (rnd() - 0.5) * 8;
    if (rnd() < drop && k > 20) continue;
    lastArr = Math.max(lastArr + 0.01, sent + BASE + rnd() * jitterMs);
    pkts.push({ sent, arr: lastArr });
  }
  // a fresh remote player for every run
  const id = 'r_' + label; let next = 0;
  const rows = []; let prev = null, maxStep = 0, maxBack = 0, maxErr = 0, maxLag = 0, minLag = 1e9, stall = 0, frames = 0, maxRadial = 0;
  const startFrame = Math.round(2500 / FRAME_MS); // warm-up: the delay settles during the first seconds
  const total = Math.round(seconds * 1000 / FRAME_MS);
  for (let f = 0; f < total; f++) {
    advance(FRAME_MS, () => {
      const el = clock.t - t0;
      while (next < pkts.length && pkts[next].arr <= el) {
        const p = pkts[next++], [x, z] = pathAt(p.sent);
        emit('snap', { t: SERVER_BASE + p.sent, now: SERVER_BASE + p.sent, alive: 2, phase: 'PLAYING', pl: [[id, +x.toFixed(2), 0, +z.toFixed(2), 0, 0, 1, 0, 100, 0, 1, 0, 0, 0, 'ar']] });
      }
    });
    const P = S.players.get(id);
    if (!P || !S.net || S.net.off === null || f < startFrame) { prev = null; continue; }
    const cur = P.cur.pos, th = Math.atan2(cur.z, cur.x);
    // ideal = the true position at the server time the game decided to show (S.net.rt): measures the interpolation, not the deliberate delay
    const [ix, iz, ith] = pathAt(S.net.rt - SERVER_BASE);
    const err = Math.hypot(cur.x - ix, cur.z - iz);
    maxErr = Math.max(maxErr, err); maxRadial = Math.max(maxRadial, Math.abs(Math.hypot(cur.x, cur.z) - R));
    const lag = (clock.t - t0) - (S.net.rt - SERVER_BASE) - 0; // local ms since start minus the server time shown = latency + deliberate delay (+ the base offset of the fake clocks)
    void lag;
    if (prev) {
      const step = Math.hypot(cur.x - prev.x, cur.z - prev.z), dth = ((th - prev.th + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      maxStep = Math.max(maxStep, step);
      if (dth < 0) maxBack = Math.max(maxBack, -dth * R);
      if (step < 0.02) stall++;
    }
    frames++; prev = { x: cur.x, z: cur.z, th };
    maxLag = Math.max(maxLag, S.net.delay); minLag = Math.min(minLag, S.net.delay);
    void ith;
  }
  return { maxStep, maxBack, maxErr, maxRadial, maxLag, minLag, stallPct: 100 * stall / Math.max(1, frames), id };
}

// reference: the OLD client (rows stamped with the arrival time, render at arrival-time minus 100 ms, hold when starved), same delivery schedule
function oldClient(jitterMs, seed, seconds = 14, drop = 0.02) {
  const rnd = mulberry(seed), BASE = 60, pkts = []; let lastArr = 0;
  for (let k = 0; k * 50 < seconds * 1000; k++) { const sent = k * 50 + (rnd() - 0.5) * 8; if (rnd() < drop && k > 20) continue; lastArr = Math.max(lastArr + 0.01, sent + BASE + rnd() * jitterMs); pkts.push({ sent, arr: lastArr }); }
  const buf = []; let next = 0, prev = null, maxStep = 0, back = 0, stall = 0, n = 0;
  for (let el = 0; el < seconds * 1000; el += FRAME_MS) {
    while (next < pkts.length && pkts[next].arr <= el) { const [x, z] = pathAt(pkts[next].sent); buf.push({ t: pkts[next].arr, x, z }); next++; }
    const rt = el - 100; let a = buf[0], c = null;
    for (let i = buf.length - 1; i >= 0; i--) if (buf[i].t <= rt) { a = buf[i]; c = buf[i + 1] || null; break; }
    if (!a) continue;
    let x = a.x, z = a.z; if (c) { const k = Math.max(0, Math.min(1, (rt - a.t) / Math.max(1, c.t - a.t))); x = a.x + (c.x - a.x) * k; z = a.z + (c.z - a.z) * k; }
    if (el > 2500) { if (prev) { const st = Math.hypot(x - prev.x, z - prev.z); maxStep = Math.max(maxStep, st); if (st < 0.02) stall++; const dth = ((Math.atan2(z, x) - Math.atan2(prev.z, prev.x) + Math.PI * 3) % (Math.PI * 2)) - Math.PI; if (dth < 0) back = Math.max(back, -dth * R); n++; } prev = { x, z }; }
  }
  return { maxStep, stallPct: 100 * stall / Math.max(1, n), back };
}

for (const [label, jit, seed] of [['j80a', 80, 11], ['j80b', 80, 12], ['j80c', 80, 13]]) {
  const r = simulate(label, jit, seed), old = oldClient(jit, seed);
  note(`${label}: new  maxStep ${r.maxStep.toFixed(3)} m/frame, stalls ${r.stallPct.toFixed(1)} %, back ${r.maxBack.toFixed(4)} m, err ${r.maxErr.toFixed(3)} m, delay ${r.minLag.toFixed(0)}..${r.maxLag.toFixed(0)} ms | old maxStep ${old.maxStep.toFixed(3)}, stalls ${old.stallPct.toFixed(1)} %`);
  ok(r.maxBack < 0.005, `${label}: the rendered remote player never moves backwards (worst backwards step ${r.maxBack.toFixed(4)} m)`);
  ok(r.maxErr <= 0.3, `${label}: stays within 0.3 m of the true position at the shown time under ${jit} ms jitter (worst ${r.maxErr.toFixed(3)} m)`);
  ok(r.maxRadial <= 0.3, `${label}: stays on the path (radial deviation ${r.maxRadial.toFixed(3)} m <= 0.3)`);
  ok(r.maxStep <= 0.2, `${label}: no jerks: largest per-frame step ${r.maxStep.toFixed(3)} m (steady = ${(SPEED * FRAME_MS / 1000).toFixed(3)} m)`);
  ok(r.maxLag <= 220 && r.minLag >= 99.9, `${label}: deliberate delay stays in 100..220 ms (${r.minLag.toFixed(0)}..${r.maxLag.toFixed(0)} ms)`);
  ok(r.stallPct < 3, `${label}: remote player almost never freezes (${r.stallPct.toFixed(1)} % of frames; the old client froze ${old.stallPct.toFixed(1)} %)`);
}
{ // a calm network keeps the minimum delay, and the delay comes back down after a jittery spell
  const r = simulate('calm', 4, 21, 20);
  ok(r.maxBack < 0.005 && r.maxErr <= 0.1 && r.minLag >= 99.9 && S.net.delay < 112, `calm network: error ${r.maxErr.toFixed(3)} m, delay settles at ${S.net.delay.toFixed(0)} ms (after the 80 ms runs)`);
}
{ // duplicate / out-of-order snapshots are ignored, long silences hold then move
  const id = 'r_dup'; const t = 9_000_000;
  const row = (x) => [[id, x, 0, 0, 0, 0, 1, 0, 100, 0, 1, 0, 0, 0, 'ar']];
  emit('snap', { now: t, alive: 2, phase: 'PLAYING', pl: row(0) });
  emit('snap', { now: t + 50, alive: 2, phase: 'PLAYING', pl: row(1) });
  emit('snap', { now: t + 40, alive: 2, phase: 'PLAYING', pl: row(5) });   // late, older than the previous one
  emit('snap', { now: t + 50, alive: 2, phase: 'PLAYING', pl: row(7) });   // duplicate time
  const P = S.players.get(id);
  ok(P.buf.length === 2 && P.buf[1].x === 1, `out-of-order / duplicate rows are dropped (buffer ${P.buf.map(b => b.x).join(',')})`);
  emit('snap', { now: t + 2050, alive: 2, phase: 'PLAYING', pl: row(10) });  // 2 s later: an unchanged player that starts moving again
  ok(P.buf.length === 4 && P.buf[2].x === 1 && P.buf[2].t === t + 2050 - 60 && P.buf[3].x === 10, 'after a long silence the player holds its old position, then moves (no slow glide across the gap)');
}

// ------------------------------------------------------------------ 2. soft correction
{
  const K = S.keys, cam = A.camera;
  S.players.clear && void 0;
  const place = (x, z) => { me.pos.set(x, 0, z); me.vel.set(0, 0, 0); me.onGround = true; me.sky = null; me.yaw = 0; me.airT = 0; S.corr = null; };
  place(0, 0); advance(300);
  const camSteps = []; let camPrev = cam.position.clone();
  emit('correct', { p: [1.5, 0, 0] });
  const xs = []; const x0 = me.pos.x;
  for (let i = 0; i < 14; i++) { advance(FRAME_MS); xs.push(me.pos.x - x0); camSteps.push(cam.position.distanceTo(camPrev)); camPrev = cam.position.clone(); }
  const steps = xs.map((v, i) => v - (xs[i - 1] || 0));
  note('correct blend per frame: ' + xs.map(v => v.toFixed(2)).join(' '));
  ok(xs[0] > 0 && xs[0] < 0.1, `the first frame moves only a sliver (smoothstep ease-in: ${xs[0].toFixed(3)} of 1.5 m), no snap`);
  ok(Math.max(...steps) < 0.3 && xs.every((v, i) => i === 0 || v >= xs[i - 1] - 1e-9), `smooth monotone blend, largest step ${Math.max(...steps).toFixed(3)} m`);
  ok(xs[xs.length - 1] > 0.3 && xs[xs.length - 1] < 1.5 && !!S.corr, `still easing after ~230 ms (x ${xs[xs.length - 1].toFixed(3)}, 1.5 m takes 180 + 120*1.5 = 360 ms)`);
  advance(FRAME_MS * 14);
  ok(Math.abs(me.pos.x - 1.5) < 0.02 && !S.corr, `done after ~360 ms (x ${me.pos.x.toFixed(3)})`);
  ok(Math.max(...camSteps) < 0.35, `the camera glides with it (largest per-frame camera step ${Math.max(...camSteps).toFixed(3)} m)`);
  // while running
  place(0, 0); me.yaw = 0; advance(100); K.KeyW = true; advance(300);
  const zr = me.pos.z; emit('correct', { p: [me.pos.x + 0.8, me.pos.y, me.pos.z + 0.8] }); advance(FRAME_MS * 3);
  ok(me.pos.z < zr + 0.8 && me.pos.x > 0.02, 'a correction while running blends in and does not stop the player');
  advance(300); K.KeyW = false;
  ok(Math.abs(me.pos.x - 0.8) < 0.05 && me.pos.z < zr - 1, `... and the player keeps running (x ${me.pos.x.toFixed(2)}, z ${me.pos.z.toFixed(2)})`);
  // far teleport: snap at once
  place(0, 0); advance(100); emit('correct', { p: [20, 0, 0] }); advance(FRAME_MS);
  ok(Math.abs(me.pos.x - 20) < 0.5, `a 20 m correction snaps (x ${me.pos.x.toFixed(2)})`);
  // garbage
  emit('correct', {}); emit('correct', { p: [NaN, 0, 0] }); emit('correct', null);
  ok(Number.isFinite(me.pos.x), 'malformed corrections are ignored');
  place(0, 0);
}

// ------------------------------------------------------------------ 3. transports
ok(Array.isArray(A.socket.io.opts.transports) && A.socket.io.opts.transports.length === 1 && A.socket.io.opts.transports[0] === 'websocket', `io() starts with the websocket transport only (${JSON.stringify(A.socket.io.opts.transports)})`);
ok(A.socket.connected && S.netFallback() === false && A.socket.io.opts.transports[0] === 'websocket', 'the 4 s fallback does nothing while the socket is connected');
{
  // ping / rtt path is still there
  const h = [];
  const o = A.socket.emit; A.socket.emit = (ev, ...r) => { h.push(ev); return o.call(A.socket, ev, ...r); };
  await new Promise(r => setTimeout(r, 2300));
  A.socket.emit = o;
  ok(h.includes('pingc') && Number.isFinite(S.rtt), `the rtt ping runs every 2 s (events ${h.join(',')}, rtt ${S.rtt.toFixed(1)} ms)`);
}
{
  const connectedBefore = A.socket.connected;
  A.socket.disconnect(); // simulate "could not connect": the fallback must switch the SAME socket to polling-first
  const switched = S.netFallback();
  ok(connectedBefore && switched === true && JSON.stringify(A.socket.io.opts.transports) === '["polling","websocket"]', `not connected after 4 s -> transports become ${JSON.stringify(A.socket.io.opts.transports)}`);
}

// ------------------------------------------------------------------ 4. graphics tier hooks (Esc menu: Auto -> Ultra-Fast -> Balanced -> High -> Auto)
{
  const btn = X.el('gfxBtn'), D = globalThis.__abrDbg, store = globalThis.localStorage;
  const seq = [btn.textContent];
  const saved = [];
  for (let i = 0; i < 4; i++) { btn.onclick(); seq.push(btn.textContent); saved.push(store.getItem('abr-gfx')); }
  ok(seq.join(' | ') === 'Graphics: Auto | Graphics: Ultra-Fast | Graphics: Balanced | Graphics: High | Graphics: Auto' || seq.slice(1).join(' | ') === 'Graphics: Ultra-Fast | Graphics: Balanced | Graphics: High | Graphics: Auto', `the graphics button cycles Auto -> Ultra-Fast -> Balanced -> High -> Auto (${seq.join(' | ')})`);
  ok(saved.join() === 'fast,balanced,high,auto', `the pick is saved in abr-gfx (${saved.join()})`);
  // the governor tick runs once per frame and the fps text shows the effective level
  if (D && D.perf) {
    let ticks = 0; const orig = D.perf.tick; D.perf.tick = (ms) => { ticks++; return orig.call(D.perf, ms); };
    advance(FRAME_MS * 30);
    D.perf.tick = orig;
    ok(ticks === 30, `V.perf.tick(dtMs) is called once per frame (30 frames -> ${ticks} ticks)`);
    clock.t += 1500; advance(FRAME_MS); // let the 1 s fps text refresh fire
    ok(/fps/.test(X.el('fps').textContent) && (!('label' in D.perf) || X.el('fps').textContent.includes(D.perf.label)), `fps text shows the effective level: "${X.el('fps').textContent}"`);
  } else note('visuals QA hook (__abrDbg) not available: tick / label checks skipped');
}
finish();
