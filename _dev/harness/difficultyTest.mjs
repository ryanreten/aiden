// Round 5 (agent S): bot difficulty. Part 1: `setup` protocol (host only, clamped, lobby carries bots + difficulty, start accepts difficulty).
// Part 2: measured bot accuracy (bot damaging hits / bot shots) and bot building per difficulty on a 1 human + 4 bot match, fixed 40 s window,
// STORM_SPEED=6, BUS_SECONDS=4, fixed RAND_SEED per run (same arena for every difficulty), each difficulty run twice.
// Ports 3880-3889. QUICK=1 -> one run per difficulty (development only).
import { sleep, ok, note, startServer, setPlateaus, client, finish } from './lib.mjs';
setPlateaus([]);
const lastLobby = (c) => (c.seen.lobby || []).at(-1);
const waitLobby = async (c, pred, ms = 2000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const l = lastLobby(c); if (l && pred(l)) return l; await sleep(25); } return lastLobby(c); };

async function boot(port, env = {}) {
  const S = startServer(port, { BUS_SECONDS: '4', ARC_CHANCE: '0', ...env });
  if (!(await S.ready)) { ok(false, `server on ${port} boots`); finish(1); }
  return S;
}
async function join(port, name) {
  const c = client(port, name); await c.open; await c.wait('welcome'); c.send('join', { name, color: '#ff4f81', char: 'knight' }); await sleep(120); return c;
}

// ---------------------------------------------------------------- part 1: protocol
{
  const S = await boot(3880);
  const H = await join(3880, 'Host'), G = await join(3880, 'Guest');
  await sleep(200);
  const w = H.seen.welcome[0];
  ok(w.lobby && w.lobby.bots === 0 && w.lobby.difficulty === 'normal', `welcome lobby defaults: bots 0, difficulty normal (${JSON.stringify({ b: w.lobby.bots, d: w.lobby.difficulty })})`);
  ok(lastLobby(H).hostId === H.id, 'first player is the host');
  // a guest's setup is ignored
  G.send('setup', { bots: 7, difficulty: 'easy' }); await sleep(300);
  ok(lastLobby(H).bots === 0 && lastLobby(H).difficulty === 'normal', 'setup from a non-host is ignored');
  // host setup is broadcast to everyone (guest reads it too)
  H.send('setup', { bots: 5, difficulty: 'easy' });
  let lh = await waitLobby(H, l => l.bots === 5), lg = await waitLobby(G, l => l.bots === 5);
  ok(lh.bots === 5 && lh.difficulty === 'easy', `host setup bots 5 / easy is in the host's lobby payload`);
  ok(lg.bots === 5 && lg.difficulty === 'easy', `...and in the guest's lobby payload ('Bots: 5 - Easy')`);
  // clamping
  const tryS = async (msg, bots, diff, label) => {
    const n0 = H.count('lobby'); H.send('setup', msg); await waitLobby(H, () => H.count('lobby') > n0, 1500);
    const l = lastLobby(H); ok(l.bots === bots && l.difficulty === diff, `${label}: bots ${l.bots} (want ${bots}), difficulty ${l.difficulty} (want ${diff})`);
  };
  await tryS({ bots: 99 }, 11, 'easy', 'bots 99 clamps to 11, difficulty untouched (missing key keeps it)');
  await tryS({ bots: -4 }, 0, 'easy', 'bots -4 clamps to 0');
  await tryS({ bots: 3.7 }, 3, 'easy', 'bots 3.7 floors to 3');
  await tryS({ bots: 'abc' }, 0, 'easy', "bots 'abc' becomes 0");
  await tryS({ bots: 4, difficulty: 'insane' }, 4, 'normal', "unknown difficulty 'insane' becomes normal");
  await tryS({ difficulty: 'HARD' }, 4, 'hard', "difficulty 'HARD' (any case) is accepted, bots untouched");
  await tryS({ difficulty: 5 }, 4, 'normal', 'numeric difficulty becomes normal');
  await tryS({ difficulty: 'easy' }, 4, 'easy', 'back to easy');
  await tryS({ difficulty: null }, 4, 'normal', 'null difficulty becomes normal');
  const errBefore = S.state.err.length;
  H.send('setup', null); H.send('setup', 'x'); H.send('setup', 42); H.send('setup'); H.send('setup', { bots: {}, difficulty: {} }); await sleep(300);
  ok(S.state.err.length === errBefore, 'garbage setup payloads do not throw');
  await tryS({ bots: 2, difficulty: 'hard' }, 2, 'hard', 'final setup before the start: 2 bots, hard');
  // start accepts difficulty and carries it in matchStart + lobby
  H.send('ready', { ready: true }); G.send('ready', { ready: true }); await sleep(250);
  H.send('start', { bots: 2, difficulty: 'normal' });
  const ms = await H.wait('matchStart', 4000);
  ok(!!ms && ms.difficulty === 'normal' && ms.bots.length === 2, `start { bots: 2, difficulty: 'normal' }: matchStart.difficulty = ${ms && ms.difficulty}, ${ms && ms.bots.length} bots`);
  await sleep(300);
  ok(lastLobby(H).difficulty === 'normal' && lastLobby(H).bots === 2 && lastLobby(H).phase === 'COUNTDOWN', 'lobby payload after the start still carries bots + difficulty');
  // setup is lobby-only
  H.send('setup', { bots: 9, difficulty: 'easy' }); await sleep(300);
  ok(lastLobby(H).bots === 2 && lastLobby(H).difficulty === 'normal', 'setup during the countdown is ignored');
  ok(!S.state.err, `server stderr empty${S.state.err ? ': ' + S.state.err.slice(0, 300) : ''}`);
  // empty server forgets the setup
  H.ws.close(); G.ws.close(); await sleep(500);
  const H2 = await join(3880, 'Again'); await sleep(200);
  const w2 = H2.seen.welcome[0];
  ok(w2.lobby.bots === 0 && w2.lobby.difficulty === 'normal', `an emptied server forgets the old setup (bots ${w2.lobby.bots}, ${w2.lobby.difficulty})`);
  H2.ws.close(); S.stop(); await sleep(300);
}
// backward compatibility of `start`
{
  const S = await boot(3881);
  const H = await join(3881, 'Host'); await sleep(150);
  H.send('ready', { ready: true }); await sleep(200);
  H.send('start', { bots: 3 });
  const ms = await H.wait('matchStart', 4000);
  ok(!!ms && ms.difficulty === 'normal' && ms.bots.length === 3, `old-style start { bots: 3 }: difficulty defaults to normal, 3 bots (${ms && ms.difficulty}, ${ms && ms.bots.length})`);
  H.ws.close(); S.stop(); await sleep(300);
}
{
  const S = await boot(3882);
  const H = await join(3882, 'Host'); await sleep(150);
  H.send('ready', { ready: true }); await sleep(200);
  H.send('start', {});
  const ms = await H.wait('matchStart', 4000);
  ok(!!ms && ms.solo === true && ms.bots.length === 0, `bare start {} without a setup keeps the old meaning: solo test mode, 0 bots (solo ${ms && ms.solo}, ${ms && ms.bots.length} bots)`);
  H.ws.close(); S.stop(); await sleep(300);
}
{
  const S = await boot(3883);
  const H = await join(3883, 'Host'); await sleep(150);
  H.send('setup', { bots: 3, difficulty: 'easy' }); await waitLobby(H, l => l.bots === 3);
  H.send('ready', { ready: true }); await sleep(200);
  H.send('start', { bots: 2 }); // difficulty missing: keeps the last setup value
  const ms = await H.wait('matchStart', 4000);
  ok(!!ms && ms.difficulty === 'easy' && ms.bots.length === 2, `start { bots: 2 } after setup easy keeps easy (${ms && ms.difficulty}, ${ms && ms.bots.length} bots)`);
  H.ws.close(); S.stop(); await sleep(300);
}
{
  const S = await boot(3883);
  const H = await join(3883, 'Host'); await sleep(150);
  H.send('setup', { bots: 3, difficulty: 'easy' }); await waitLobby(H, l => l.bots === 3);
  H.send('ready', { ready: true }); await sleep(200);
  H.send('start', {}); // bots missing after a setup: the setup count is used
  const ms = await H.wait('matchStart', 4000);
  ok(!!ms && ms.difficulty === 'easy' && ms.bots.length === 3 && ms.solo === false, `start {} after setup { bots: 3, easy } uses the setup (${ms && ms.difficulty}, ${ms && ms.bots.length} bots)`);
  H.ws.close(); S.stop(); await sleep(300);
}

// ---------------------------------------------------------------- part 2: measured accuracy per difficulty
const WINDOW_MS = 40000;
function bandStats(log) { // non-shotgun shots with a known target: hit rate at 8-30 m, mean aim error (deg)
  const ok1 = log.filter(s => s.w !== 'sg' && Number.isFinite(s.err));
  const band = ok1.filter(s => s.dist >= 8 && s.dist <= 30);
  return { bandShots: band.length, bandHits: band.filter(s => s.hit).length, nErr: ok1.length, meanErr: ok1.length ? ok1.reduce((a, s) => a + s.err, 0) / ok1.length : NaN };
}
// style5 Y3 (statistical stability): 5 arenas x 6 bots (was 3 x 4) = about 3x the shots per difficulty, and every ordering below is a POOLED one-sided z-test on those samples
// (plus the old practical margins) instead of a bare difference of two small proportions. Per seed the three difficulties run side by side (3 servers, ports 3884+), same arena for all three.
const SEEDS = process.env.QUICK ? [31337] : [31337, 4242, 777, 90210, 5150, 2468];
const DT_BOTS = Number(process.env.DT_BOTS || 8), DT_PAR = Number(process.env.DT_PAR || 2); // DT_PAR arenas run side by side (3 servers each, ports 3884..3889)
async function measure(port, difficulty, seed) {
  const S = await boot(port, { STORM_SPEED: '6', RAND_SEED: String(seed) });
  const H = await join(port, 'Human'); await sleep(150);
  H.send('ready', { ready: true }); await sleep(200);
  H.send('start', { bots: DT_BOTS, difficulty });
  const ms = await H.wait('matchStart', 4000);
  if (!ms || ms.difficulty !== difficulty) ok(false, `${difficulty}: matchStart carries the difficulty`);
  const play = await H.wait('phase', 12000, p => p.phase === 'PLAYING');
  // per-shot log for the bots: the intended target = the living player whose chest is nearest to the shot ray (angle), taken from the latest snapshot;
  // aim error = that angle (deg), distance = shooter -> target, hit = a damaging `dmg` event follows the shot in the same tick
  const log = []; let cur = null;
  H.ws.addEventListener('message', (m) => {
    const s = String(m.data); if (!s.startsWith('42')) return;
    let a; try { a = JSON.parse(s.slice(2)); } catch (e) { return; }
    const [ev, d] = a;
    if (ev === 'shot' && String(d.by).startsWith('bot')) {
      cur = { by: d.by, w: d.w, hit: false, err: NaN, dist: NaN }; log.push(cur);
      const snap = (H.seen.snap || []).at(-1); if (!snap || !d.o || !d.e) return;
      const dir = [d.e[0] - d.o[0], d.e[1] - d.o[1], d.e[2] - d.o[2]], dl = Math.hypot(...dir); if (dl < 0.5) return;
      let best = 1e9;
      for (const r of snap.pl) {
        if (r[0] === d.by || r[10] !== 1 || r[13] !== 0) continue;
        const v = [r[1] - d.o[0], r[2] + 1.0 - d.o[1], r[3] - d.o[2]], L = Math.hypot(...v); if (L < 2) continue;
        const ang = Math.acos(Math.min(1, Math.max(-1, (dir[0] * v[0] + dir[1] * v[1] + dir[2] * v[2]) / (dl * L)))) * 180 / Math.PI;
        if (ang < best) { best = ang; cur.err = ang; cur.dist = L; }
      }
      if (best > 12) { cur.err = NaN; cur.dist = NaN; }
    } else if (ev === 'dmg' && cur && d.by === cur.by && !d.storm) cur.hit = true;
  });
  const t0 = Date.now();
  await sleep(200);
  H.send('jump', {}); const jH = await H.wait('jumped', 3000, j => j.id === H.id);
  if (jH) { H.pos = jH.p.slice(); H.fly(0, 0); }
  let ended = null;
  while (Date.now() - t0 < WINDOW_MS && !ended) { await sleep(250); ended = (H.seen.end || [])[0] || null; }
  const isBot = (id) => String(id).startsWith('bot');
  const shots = (H.seen.shot || []).filter(s => isBot(s.by)).length;
  const hits = (H.seen.dmg || []).filter(d => isBot(d.by) && !d.storm).length;
  const heads = (H.seen.dmg || []).filter(d => isBot(d.by) && d.head).length;
  const builds = (H.seen.build || []).filter(b => isBot(b.by)).length;
  const elims = (H.seen.elim || []).length;
  const botHitsTaken = (H.seen.dmg || []).filter(d => isBot(d.to) && !d.storm).length;
  const r = { difficulty, seed, shots, hits, heads, builds, botHitsTaken, elims, endedEarly: !!ended, secs: Math.round((Date.now() - t0) / 100) / 10, err: S.state.err, log: log.slice() };
  const rs = bandStats(log);
  note(`${difficulty} seed ${seed}: ${shots} bot shots, ${hits} damaging hits (${(shots ? 100 * hits / shots : 0).toFixed(1)} %), ${heads} headshots, ${builds} bot builds, ${elims} elims, window ${r.secs} s${ended ? ' (match ended early)' : ''}; 8-30 m non-shotgun: ${rs.bandHits}/${rs.bandShots} hit, mean aim error ${rs.meanErr.toFixed(2)} deg over ${rs.nErr} shots`);
  H.ws.close(); S.stop(); await sleep(500);
  return r;
}
const res = { easy: [], normal: [], hard: [] };
for (let i0 = 0; i0 < SEEDS.length; i0 += DT_PAR) {
  const grp = SEEDS.slice(i0, i0 + DT_PAR).flatMap((seed, gi) => ['easy', 'normal', 'hard'].map((d, j) => ({ seed, d, port: 3884 + gi * 3 + j })));
  const rr = await Promise.all(grp.map(g => measure(g.port, g.d, g.seed)));
  rr.forEach(r => res[r.difficulty].push(r));
}
// Aggregates over all runs of one difficulty. The contract's accuracy = hits / shots over every bot shot ("overall"); because the distance mix of a 40 s fight is
// chaotic (long sniper / AR shots miss on every difficulty, point-blank shots hit on every difficulty) the strict ordering is asserted on the fighting-range
// accuracy (8-30 m, non-shotgun) and on the measured aim error; the overall number is reported and only its extreme (easy vs hard) is asserted.
const agg = (d) => {
  const a = res[d], logs = a.flatMap(r => r.log), b = bandStats(logs);
  const shots = a.reduce((s, r) => s + r.shots, 0), hits = a.reduce((s, r) => s + r.hits, 0);
  const runAcc = a.map(r => r.shots ? r.hits / r.shots : 0);
  return { runs: a.length, shots, hits, acc: shots ? hits / shots : 0, meanRunAcc: runAcc.reduce((s, v) => s + v, 0) / (runAcc.length || 1),
    builds: a.reduce((s, r) => s + r.builds, 0), botHitsTaken: a.reduce((s, r) => s + r.botHitsTaken, 0),
    bandShots: b.bandShots, bandHits: b.bandHits, bandAcc: b.bandShots ? b.bandHits / b.bandShots : 0, aimErr: b.meanErr, aimN: b.nErr };
};
const E = agg('easy'), N = agg('normal'), Hd = agg('hard');
try { (await import('node:fs')).writeFileSync(new URL('./diffS_logs.json', import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, a]) => [k, a.map(r => ({ seed: r.seed, shots: r.shots, hits: r.hits, builds: r.builds, log: r.log.map(s => [s.w, +s.dist.toFixed(1), +s.err.toFixed(2), s.hit ? 1 : 0]) }))])))); } catch (e) { /* optional debug dump */ }
const pct = (v) => (v * 100).toFixed(1) + ' %';
console.log('ACCURACY ' + JSON.stringify(Object.fromEntries([['easy', E], ['normal', N], ['hard', Hd]].map(([k, v]) => [k, { runs: v.runs, shots: v.shots, hits: v.hits, overall: +v.acc.toFixed(3), meanOfRuns: +v.meanRunAcc.toFixed(3), bandShots: v.bandShots, bandAcc: +v.bandAcc.toFixed(3), aimErrDeg: +v.aimErr.toFixed(2), aimN: v.aimN, builds: v.builds, botHitsTaken: v.botHitsTaken }]))));
for (const [d, v] of [['easy', E], ['normal', N], ['hard', Hd]]) ok(v.bandShots >= 20 && v.aimN >= 40, `${d}: enough samples (${v.bandShots} fighting-range shots, ${v.aimN} shots with a known target, ${v.shots} shots in all, over ${v.runs} runs)`);
// ---- pooled statistics. z-tests are one-sided; Z95 = 1.645 (5 % false-failure for a TRUE effect of exactly zero), Z99 = 2.326. A claim "A < B" passes only when the pooled
// estimate shows it by a PRACTICAL margin (the old thresholds, kept) AND the pooled sample says it is not a fluke (z >= Z99). A claim "A is not above B" fails only when the
// sample shows A above B at z > Z95 (i.e. a real inversion), so a 5-point sampling wobble can no longer fail the run while a real inversion still does.
const Z95 = 1.645, Z99 = 2.326;
const zProp = (h1, n1, h2, n2) => { // z of (p1 - p2), unpooled standard error (conservative against a tiny n)
  const p1 = h1 / n1, p2 = h2 / n2, se = Math.sqrt(p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2 + 1e-9); return (p1 - p2) / se;
};
const wilson = (h, n) => { const z = 1.96, p = h / n, d = 1 + z * z / n, c = p + z * z / (2 * n), r = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - r) / d, (c + r) / d]; };
const ci = (h, n) => { const w = wilson(h, n); return '[' + (w[0] * 100).toFixed(0) + '-' + (w[1] * 100).toFixed(0) + ' %]'; };
const errStats = (d) => { const e = res[d].flatMap(r => r.log).filter(s => s.w !== 'sg' && Number.isFinite(s.err)).map(s => s.err), n = e.length, m = e.reduce((a, v) => a + v, 0) / n; return { n, m, v: e.reduce((a, v) => a + (v - m) * (v - m), 0) / Math.max(1, n - 1) }; };
const eE = errStats('easy'), eN = errStats('normal'), eH = errStats('hard');
const zRatio = (a, b, k) => (a.m - k * b.m) / Math.sqrt(a.v / a.n + k * k * b.v / b.n); // z of (mean a - k * mean b) > 0
// aim error: the BOT_DIFF spread multipliers are 1 / 1.8 / 3 (hard is the lvl-scaled base of 2..3.5 deg, error radius ~ sqrt(rand))
ok(N.aimErr > Hd.aimErr * 1.2 && zRatio(eN, eH, 1.2) >= Z99, `mean aim error normal ${N.aimErr.toFixed(2)} deg > 1.2 x hard ${Hd.aimErr.toFixed(2)} deg (x${(N.aimErr / Hd.aimErr).toFixed(2)}; pooled z ${zRatio(eN, eH, 1.2).toFixed(1)} over ${eN.n} / ${eH.n} shots)`);
ok(E.aimErr > N.aimErr * 1.2 && zRatio(eE, eN, 1.2) >= Z99, `mean aim error easy ${E.aimErr.toFixed(2)} deg > 1.2 x normal ${N.aimErr.toFixed(2)} deg (x${(E.aimErr / N.aimErr).toFixed(2)}; pooled z ${zRatio(eE, eN, 1.2).toFixed(1)} over ${eE.n} / ${eN.n} shots)`);
// accuracy at fighting range (8-30 m, non-shotgun), pooled over every run of a difficulty
const zEN = zProp(N.bandHits, N.bandShots, E.bandHits, E.bandShots), zNH = zProp(Hd.bandHits, Hd.bandShots, N.bandHits, N.bandShots), zEH = zProp(Hd.bandHits, Hd.bandShots, E.bandHits, E.bandShots);
note(`fighting-range accuracy (pooled, 95 % Wilson): easy ${pct(E.bandAcc)} ${ci(E.bandHits, E.bandShots)} (${E.bandHits}/${E.bandShots}), normal ${pct(N.bandAcc)} ${ci(N.bandHits, N.bandShots)} (${N.bandHits}/${N.bandShots}), hard ${pct(Hd.bandAcc)} ${ci(Hd.bandHits, Hd.bandShots)} (${Hd.bandHits}/${Hd.bandShots}); z normal-easy ${zEN.toFixed(1)}, hard-normal ${zNH.toFixed(1)}, hard-easy ${zEH.toFixed(1)}`);
ok(E.bandAcc + 0.10 < N.bandAcc && zEN >= Z99, `fighting-range accuracy easy ${pct(E.bandAcc)} < normal ${pct(N.bandAcc)} (margin >= 10 points AND pooled z ${zEN.toFixed(1)} >= ${Z99}; ${E.bandHits}/${E.bandShots} vs ${N.bandHits}/${N.bandShots})`);
ok(zNH > -Z95, `fighting-range accuracy normal ${pct(N.bandAcc)} is not significantly above hard ${pct(Hd.bandAcc)} (z of hard - normal = ${zNH.toFixed(1)}, fails only below -${Z95}; ${N.bandHits}/${N.bandShots} vs ${Hd.bandHits}/${Hd.bandShots})`);
// strict ordering normal < hard: the pooled POINT ESTIMATES must be ordered (z > 0) at fighting range and over all shots. A significance level is deliberately not demanded: the true gap is only ~8-12 points,
// so even 6 arenas x 8 bots reach z of ~1.6 .. 4.3 from run to run; the SIGNIFICANT normal < hard claim is carried by the aim-error check above (pooled z >= 2.3).
const zNHall = zProp(Hd.hits, Hd.shots, N.hits, N.shots);
ok(Hd.bandAcc > N.bandAcc && Hd.acc > N.acc, `pooled hit rates are ordered normal < hard: fighting range ${pct(N.bandAcc)} < ${pct(Hd.bandAcc)} (z ${zNH.toFixed(1)}), all ranges ${pct(N.acc)} < ${pct(Hd.acc)} (z ${zNHall.toFixed(1)})`);
ok(E.bandAcc + 0.20 < Hd.bandAcc && zEH >= Z99, `fighting-range accuracy easy ${pct(E.bandAcc)} < hard ${pct(Hd.bandAcc)} (margin >= 20 points AND pooled z ${zEH.toFixed(1)} >= ${Z99})`);
ok(E.acc < Hd.acc && zProp(Hd.hits, Hd.shots, E.hits, E.shots) >= Z99, `overall hits/shots easy ${pct(E.acc)} < hard ${pct(Hd.acc)} (pooled z ${zProp(Hd.hits, Hd.shots, E.hits, E.shots).toFixed(1)}; mean of runs ${pct(E.meanRunAcc)} vs ${pct(Hd.meanRunAcc)}; normal ${pct(N.meanRunAcc)}; pooled ${pct(E.acc)} / ${pct(N.acc)} / ${pct(Hd.acc)})`);
note(`overall hits/shots pooled: easy ${pct(E.acc)} (${E.hits}/${E.shots}), normal ${pct(N.acc)} (${N.hits}/${N.shots}), hard ${pct(Hd.acc)} (${Hd.hits}/${Hd.shots}); mean of runs ${pct(E.meanRunAcc)} / ${pct(N.meanRunAcc)} / ${pct(Hd.meanRunAcc)}`);
// building (bots build only as a reaction to being hit: 45 % x diff.build per hit, 6 s cooldown)
note(`bot builds easy ${E.builds}, normal ${N.builds}, hard ${Hd.builds} (hits taken by bots ${E.botHitsTaken} / ${N.botHitsTaken} / ${Hd.botHitsTaken})`);
const zCnt = (a, b) => (a - b) / Math.sqrt(a + b + 1e-9); // z of (a - b) for two Poisson counts
ok(E.builds < N.builds && zCnt(N.builds, E.builds) >= Z95, `bot builds easy ${E.builds} < normal ${N.builds} (Poisson z ${zCnt(N.builds, E.builds).toFixed(1)} >= ${Z95})`);
ok(zCnt(N.builds, Hd.builds) < Z95, `bot builds normal ${N.builds} is not significantly above hard ${Hd.builds} (Poisson z of normal - hard ${zCnt(N.builds, Hd.builds).toFixed(1)} < ${Z95}; per-hit build chance is 22 % vs 45 % but the 6 s cooldown saturates the hard bots, so the counts are close)`);
ok(E.builds < Hd.builds && zCnt(Hd.builds, E.builds) >= Z95, `bot builds easy ${E.builds} < hard ${Hd.builds} (Poisson z ${zCnt(Hd.builds, E.builds).toFixed(1)} >= ${Z95})`);
ok(Object.values(res).flat().every(r => !r.err), 'no server stderr in any measured run');
finish();
