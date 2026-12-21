// Round 5 (agent S): per-player match stats + party awards in the `end` payload.
// Part A: unit tests of computeAwards (the block between AWARDS-BEGIN / AWARDS-END in server.js is extracted and evaluated here): thresholds, winners,
//         tie-breaking by placement, at most 2 awards per player, fuzz against an independent reference.
// Part B: scripted 3-human match on the real server (BUS_SECONDS=4, STORM_SPEED=6): A lands one headshot, B builds 6 floors, C does the most damage and wins
//         after > 30 s: the stats rows (headshots, builds, dmg, survived, stormDmg) are cross-checked against the event stream, awards go to the right players.
// Part C: solo test mode: builds + storm damage, awards present, no survivor award under 30 s.
// Ports 3890-3893.
import { readFileSync } from 'node:fs';
import { ROOT, sleep, ok, note, startServer, setPlateaus, client, aim, finish } from './lib.mjs';
setPlateaus([]);

// ---------------------------------------------------------------- part A: unit tests
const src = readFileSync(ROOT + '/server.js', 'utf8');
const blk = src.match(/\/\/ AWARDS-BEGIN\r?\n([\s\S]*?)\/\/ AWARDS-END/);
ok(!!blk, 'server.js carries the AWARDS-BEGIN / AWARDS-END block');
const computeAwards = new Function(blk[1] + '\nreturn computeAwards;')();
const row = (id, place, headshots = 0, builds = 0, dmg = 0, survived = 0) => ({ id, name: id.toUpperCase(), place, headshots, builds, dmg, survived });
const by = (aw) => Object.fromEntries(aw.map(a => [a.id, a]));
{
  ok(computeAwards([]).length === 0, 'no rows -> no awards');
  ok(computeAwards([row('a', 1), row('b', 2)]).length === 0, 'all-zero stats -> no awards (every award needs a meaningful value)');
  let aw = by(computeAwards([row('a', 1, 1, 0, 0, 0)]));
  ok(aw.sharpshooter && aw.sharpshooter.playerId === 'a' && aw.sharpshooter.value === 1 && !aw.builder && !aw.damage && !aw.survivor, 'sharpshooter from 1 headshot');
  ok(!by(computeAwards([row('a', 1, 0, 4, 0, 0)])).builder, 'builder needs >= 5 builds (4 -> none)');
  ok(!!by(computeAwards([row('a', 1, 0, 5, 0, 0)])).builder, 'builder with exactly 5 builds');
  ok(!by(computeAwards([row('a', 1, 0, 0, 0, 29.9)])).survivor, 'survivor needs >= 30 s (29.9 -> none)');
  aw = by(computeAwards([row('a', 1, 0, 0, 0, 30)]));
  ok(!!aw.survivor && aw.survivor.value === 30 && /0:30/.test(aw.survivor.label), `survivor with exactly 30 s (value ${aw.survivor && aw.survivor.value}, label '${aw.survivor && aw.survivor.label}')`);
  ok(!!by(computeAwards([row('a', 1, 0, 0, 1, 0)])).damage, 'damage leader from 1 damage');
  // distinct winners
  const rows = [row('a', 3, 4, 0, 40, 20), row('b', 2, 0, 9, 10, 25), row('c', 1, 1, 2, 200, 70)];
  const w = computeAwards(rows); aw = by(w);
  ok(w.map(a => a.id).join() === 'sharpshooter,builder,damage,survivor', `award order is sharpshooter, builder, damage, survivor (${w.map(a => a.id).join()})`);
  ok(aw.sharpshooter.playerId === 'a' && aw.sharpshooter.value === 4 && aw.sharpshooter.name === 'A', 'sharpshooter -> most headshots');
  ok(aw.builder.playerId === 'b' && aw.builder.value === 9, 'builder -> most builds');
  ok(aw.damage.playerId === 'c' && aw.damage.value === 200, 'damage -> most damage');
  ok(aw.survivor.playerId === 'c' && aw.survivor.value === 70 && /^1:10/.test(aw.survivor.label), `survivor -> longest survival (label '${aw.survivor.label}')`);
  ok(w.every(a => a.title && a.label && typeof a.value === 'number' && a.playerId && a.name), 'every award has id, title, playerId, name, numeric value, label');
  ok(Object.keys(w[0]).sort().join() === 'id,label,name,playerId,title,value', `award shape is exactly { id, title, playerId, name, value, label } (${Object.keys(w[0]).sort().join()})`);
  // ties go to the better placed player
  aw = by(computeAwards([row('x', 3, 2, 5, 50, 40), row('y', 1, 2, 5, 50, 40), row('z', 2, 2, 5, 50, 40)]));
  ok(aw.sharpshooter.playerId === 'y', 'headshot tie -> the better placed player (place 1)');
  aw = by(computeAwards([row('x', 2, 0, 7, 0, 0), row('y', 3, 0, 7, 0, 0)]));
  ok(aw.builder.playerId === 'x', 'builds tie -> place 2 beats place 3');
  aw = by(computeAwards([row('x', 5, 0, 0, 80, 0), row('y', 4, 0, 0, 80, 0)]));
  ok(aw.damage.playerId === 'y', 'damage tie -> place 4 beats place 5');
  aw = by(computeAwards([row('x', 2, 0, 0, 0, 55), row('y', 1, 0, 0, 0, 55)]));
  ok(aw.survivor.playerId === 'y', 'survival tie -> the better placed player');
  // a strictly higher value beats a better placement
  aw = by(computeAwards([row('x', 1, 1, 0, 0, 0), row('y', 4, 3, 0, 0, 0)]));
  ok(aw.sharpshooter.playerId === 'y', 'a higher value beats a better placement');
  // cap: at most 2 per player; the rest go to the next best who qualifies
  const dom = [row('w', 1, 9, 12, 500, 90), row('p', 2, 2, 6, 120, 60), row('q', 3, 1, 5, 30, 35)];
  const dw = computeAwards(dom); aw = by(dw);
  ok(dw.length === 4, `a dominating player does not remove awards (${dw.length} awards)`);
  ok(aw.sharpshooter.playerId === 'w' && aw.builder.playerId === 'w', 'the dominating player keeps the first two awards (sharpshooter, builder)');
  ok(aw.damage.playerId === 'p' && aw.survivor.playerId === 'p', 'the rest go to the next best player (p) who qualifies');
  const cnt = {}; dw.forEach(a => { cnt[a.playerId] = (cnt[a.playerId] || 0) + 1; });
  ok(Object.values(cnt).every(n => n <= 2), `<= 2 awards per player (${JSON.stringify(cnt)})`);
  // a lone player cannot take more than 2
  const lone = computeAwards([row('s', 1, 3, 9, 77, 120)]);
  ok(lone.length === 2 && lone.map(a => a.id).join() === 'sharpshooter,builder', `a lone participant gets at most 2 awards (${lone.map(a => a.id).join()})`);
  // the next best must still reach the minimum
  const thin = computeAwards([row('w', 1, 9, 12, 500, 90), row('p', 2, 0, 0, 5, 3)]);
  ok(thin.map(a => a.id + ':' + a.playerId).join() === 'sharpshooter:w,builder:w,damage:p', `the runner-up only gets awards whose minimum it reaches (${thin.map(a => a.id + ':' + a.playerId).join()})`);
  // missing fields behave like 0
  ok(computeAwards([{ id: 'm', name: 'M', place: 1 }]).length === 0, 'rows without the new fields (older payloads) do not crash and award nothing');
  // fuzz against an independent reference
  const KEYS = [['sharpshooter', 'headshots', 1], ['builder', 'builds', 5], ['damage', 'dmg', 1], ['survivor', 'survived', 30]];
  const ref = (rs) => { const n = {}, out = []; for (const [id, k, min] of KEYS) { const c = rs.filter(r => r[k] >= min && (n[r.id] || 0) < 2).sort((a, b) => (b[k] - a[k]) || (a.place - b.place)); if (!c.length) continue; n[c[0].id] = (n[c[0].id] || 0) + 1; out.push(id + ':' + c[0].id); } return out.join(); };
  let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  let bad = 0, capBad = 0, maxA = 0;
  for (let t = 0; t < 2000; t++) {
    const n = 1 + Math.floor(rnd() * 6), places = Array.from({ length: n }, (_, i) => i + 1).sort(() => rnd() - 0.5);
    const rs = places.map((pl, i) => row('r' + i, pl, Math.floor(rnd() * 4), Math.floor(rnd() * 9), Math.floor(rnd() * 4) * 25, Math.floor(rnd() * 5) * 20));
    const got = computeAwards(rs), mine = got.map(a => a.id + ':' + a.playerId).join();
    if (mine !== ref(rs)) bad++;
    const c = {}; got.forEach(a => { c[a.playerId] = (c[a.playerId] || 0) + 1; }); if (Object.values(c).some(v => v > 2) || got.length > 4) capBad++;
    maxA = Math.max(maxA, got.length);
  }
  ok(bad === 0, `fuzz: 2000 random stat tables agree with the reference implementation (${bad} mismatches; most awards in one table: ${maxA})`);
  ok(capBad === 0, `fuzz: never more than 2 awards per player or 4 in total (${capBad} violations)`);
}

// ---------------------------------------------------------------- part B: scripted 3-human match
const isDmg = (e, id) => e.by === id && !e.storm;
{
  const PORT = 3890;
  const S = startServer(PORT, { BUS_SECONDS: '4', STORM_SPEED: '6', ARC_CHANCE: '0' });
  if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
  const mk = async (name) => { const c = client(PORT, name); await c.open; await c.wait('welcome'); c.send('join', { name, color: '#ff4f81', char: 'knight' }); await sleep(150); return c; };
  const A = await mk('Ann'), B = await mk('Ben'), C = await mk('Cy');
  ok(A.seen.welcome[0].hostId === A.id || (A.seen.lobby || []).at(-1).hostId === A.id, 'Ann is the host');
  A.send('ready', { ready: true }); B.send('ready', { ready: true }); C.send('ready', { ready: true }); await sleep(300);
  A.send('start', {});
  const ms = await A.wait('matchStart', 5000);
  ok(!!ms && ms.solo === false && ms.bots.length === 0, 'three humans, no bots, not solo');
  await A.wait('phase', 12000, p => p.phase === 'PLAYING');
  const tPlay = Date.now();
  await sleep(200);
  const people = { A, B, C };
  for (const c of [A, B, C]) c.send('jump', {});
  for (const c of [A, B, C]) { const j = await A.wait('jumped', 3000, j => j.id === c.id); c.pos = j ? j.p.slice() : [0, 85, 0]; }
  const spots = { A: [-4, -3], B: [4, -3], C: [0, 4.5] };
  await Promise.all(['A', 'B', 'C'].map(k => people[k].fly(spots[k][0], spots[k][1]))); await sleep(300);
  note(`landed after ${((Date.now() - tPlay) / 1000).toFixed(1)} s`);
  const eye = (c) => [c.pos[0], c.pos[1] + 1.45, c.pos[2]];

  // B builds 6 floors (they do not block anybody's line of fire)
  const cells = [[1, -1], [2, -1], [1, -2], [2, -2], [0, -2], [3, -1], [3, -2], [1, 0], [2, 0]];
  const builtBy = (id) => (A.seen.build || []).filter(b => b.by === id).length;
  for (const [gx, gz] of cells) {
    if (builtBy(B.id) >= 6) break;
    B.send('build', { kind: 'floor', gx, gz, dir: 0, lvl: 0, mat: 'wood' }); await sleep(120);
  }
  ok(builtBy(B.id) >= 6, `Ben placed ${builtBy(B.id)} floors (server accepted)`);

  // A: exactly one headshot on C (pistol 20 x2)
  const dmg0 = (A.seen.dmg || []).length;
  A.send('slot', { slot: 0 }); await sleep(100);
  const headPt = [C.pos[0], C.pos[1] + 1.65, C.pos[2]];
  A.send('shoot', { slot: 0, o: eye(A), d: aim(eye(A), headPt) });
  const hs = await A.wait('dmg', 2500, d => d.by === A.id && d.to === C.id, dmg0);
  ok(!!hs && hs.head === true && hs.amt >= 38, `Ann's shot at Cy's head is a headshot (dmg event head=${hs && hs.head}, amt ${hs && hs.amt})`);

  // wait until the match is > 31 s old, then C eliminates A and B with body shots
  while (Date.now() - tPlay < 31000) await sleep(200);
  const killer = async (victim) => {
    for (let i = 0; i < 12; i++) {
      if ((A.seen.elim || []).some(e => e.victim === victim.id)) return true;
      const bodyPt = [victim.pos[0], victim.pos[1] + 1.0, victim.pos[2]];
      C.send('shoot', { slot: 0, o: eye(C), d: aim(eye(C), bodyPt) });
      await sleep(330);
    }
    await sleep(300);
    return (A.seen.elim || []).some(e => e.victim === victim.id);
  };
  const kA = await killer(A); const kB = await killer(B);
  ok(kA && kB, `Cy eliminated Ann and Ben (${kA}, ${kB})`);
  const end = await A.wait('end', 6000);
  const tEnd = Date.now();
  ok(!!end, 'match ended');
  if (end) {
    ok(end.winner === C.id, 'Cy won');
    const R = (id) => end.stats.find(r => r.id === id);
    const rA = R(A.id), rB = R(B.id), rC = R(C.id);
    ok(end.stats.length === 3 && rA && rB && rC, 'three stats rows');
    ok(end.stats.every(r => ['headshots', 'builds', 'survived', 'stormDmg', 'dmg', 'kills', 'place'].every(k => typeof r[k] === 'number') && r.id && r.name && r.color && r.char), 'every row keeps the old fields and has numeric headshots / builds / survived / stormDmg');
    ok(rC.place === 1 && rB.place === 2 && rA.place === 3 && rC.kills === 2, `placements C 1, B 2, A 3; Cy kills ${rC.kills}`);
    // stats against the event stream
    const evHead = (id) => (A.seen.dmg || []).filter(d => d.by === id && d.head).length;
    const evBuild = (id) => (A.seen.build || []).filter(b => b.by === id).length;
    const evDmg = (id) => (A.seen.dmg || []).filter(d => isDmg(d, id)).reduce((s, d) => s + d.amt, 0);
    const evStorm = (id) => (A.seen.dmg || []).filter(d => d.to === id && d.storm).reduce((s, d) => s + d.amt, 0);
    ok(rA.headshots === 1 && rB.headshots === 0 && rC.headshots === 0, `headshots A ${rA.headshots} (want 1), B ${rB.headshots}, C ${rC.headshots}`);
    ok([A, B, C].every(c => R(c.id).headshots === evHead(c.id)), 'headshots rows = head=true dmg events per shooter');
    ok(rB.builds >= 6 && rA.builds === 0 && rC.builds === 0, `builds B ${rB.builds} (want >= 6), A ${rA.builds}, C ${rC.builds}`);
    ok([A, B, C].every(c => R(c.id).builds === evBuild(c.id)), 'builds rows = accepted build events per player');
    ok([A, B, C].every(c => R(c.id).dmg === evDmg(c.id)), `dmg rows = dealt damage in the dmg events (A ${rA.dmg}, B ${rB.dmg}, C ${rC.dmg})`);
    ok(rC.dmg > rA.dmg && rC.dmg > rB.dmg && rA.dmg >= 38, 'Cy dealt the most damage; Ann dealt her headshot');
    ok([A, B, C].every(c => R(c.id).stormDmg === evStorm(c.id)), `stormDmg rows = storm dmg events taken (A ${rA.stormDmg}, B ${rB.stormDmg}, C ${rC.stormDmg})`);
    const live = (tEnd - tPlay) / 1000;
    ok(rC.survived >= 30 && Math.abs(rC.survived - live) < 2.5, `winner survived the whole match: ${rC.survived} s (client clock ${live.toFixed(1)} s)`);
    ok(rA.survived < rB.survived && rB.survived <= rC.survived && rA.survived > 25, `survival follows elimination order (A ${rA.survived}, B ${rB.survived}, C ${rC.survived})`);
    // awards
    const aw = Array.isArray(end.awards) ? end.awards : null;
    ok(!!aw, 'end carries an awards array');
    if (aw) {
      note('awards: ' + aw.map(a => `${a.id}=${a.name} (${a.label})`).join(', '));
      const g = by(aw);
      ok(g.sharpshooter && g.sharpshooter.playerId === A.id && g.sharpshooter.value === 1 && g.sharpshooter.name === 'Ann', 'sharpshooter -> Ann (1 headshot)');
      ok(g.builder && g.builder.playerId === B.id && g.builder.value === rB.builds, `builder -> Ben (${g.builder && g.builder.value} pieces)`);
      ok(g.damage && g.damage.playerId === C.id && g.damage.value === rC.dmg, `damage leader -> Cy (${g.damage && g.damage.value})`);
      ok(g.survivor && g.survivor.playerId === C.id && g.survivor.value >= 30, `survivor -> Cy (${g.survivor && g.survivor.label})`);
      ok(aw.length === 4 && aw.length <= 4, `four awards (${aw.length})`);
      const n = {}; aw.forEach(a => { n[a.playerId] = (n[a.playerId] || 0) + 1; });
      ok(Object.values(n).every(v => v <= 2) && n[C.id] === 2, `<= 2 awards per player (${JSON.stringify(n)})`);
      ok(aw.every(a => Object.keys(a).sort().join() === 'id,label,name,playerId,title,value'), 'award objects have exactly the contracted fields');
    }
  }
  ok(!S.state.err, `server stderr empty${S.state.err ? ': ' + S.state.err.slice(0, 300) : ''}`);
  for (const c of [A, B, C]) c.ws.close();
  await sleep(300); S.stop(); await sleep(400);
}

// ---------------------------------------------------------------- part C: solo test mode (builds + storm damage; ends under 30 s)
{
  const PORT = 3891;
  const S = startServer(PORT, { BUS_SECONDS: '4', STORM_SPEED: '6', ARC_CHANCE: '0' });
  if (!(await S.ready)) { ok(false, 'solo server boots'); finish(1); }
  const H = client(PORT, 'Solo'); await H.open; await H.wait('welcome'); H.send('join', { name: 'Solo', color: '#3fa9f5', char: 'knight' }); await sleep(150);
  H.send('ready', { ready: true }); await sleep(250);
  H.send('start', {});
  const ms = await H.wait('matchStart', 5000);
  ok(!!ms && ms.solo === true, 'solo test mode');
  await H.wait('phase', 12000, p => p.phase === 'PLAYING');
  const tPlay = Date.now(); await sleep(200);
  H.send('jump', {}); const j = await H.wait('jumped', 3000, x => x.id === H.id); H.pos = j ? j.p.slice() : [0, 85, 0];
  await H.fly(-4, -3); await sleep(200);
  const cells = [[-1, -2], [-2, -2], [-1, -3], [-2, -3], [-1, -1], [-3, -2], [-3, -3], [-2, -1], [-3, -1], [-1, 0], [-2, 0], [-3, 0], [0, -3]];
  const built = () => (H.seen.build || []).filter(b => b.by === H.id).length;
  for (const [gx, gz] of cells) { if (built() >= 6) break; H.send('build', { kind: 'floor', gx, gz, dir: 0, lvl: 0, mat: 'wood' }); await sleep(120); }
  ok(built() >= 5, `solo player placed ${built()} floors`);
  // walk out over the void edge (outside every storm circle) and soak storm damage
  await H.walk(95, -3, 0.8); await sleep(200);
  while (Date.now() - tPlay < 24000) await sleep(250);
  H.send('endTest', {});
  const end = await H.wait('end', 4000);
  ok(!!end && end.solo === true, 'solo run ended by endTest');
  if (end) {
    const r = end.stats[0], tEnd = Date.now();
    const storm = (H.seen.dmg || []).filter(d => d.to === H.id && d.storm).reduce((s, d) => s + d.amt, 0);
    ok(end.stats.length === 1 && r.id === H.id, 'one stats row');
    ok(r.builds === built() && r.builds >= 5, `solo builds ${r.builds} = events ${built()}`);
    ok(r.stormDmg > 0 && r.stormDmg === storm, `solo stormDmg ${r.stormDmg} > 0 and equals the storm dmg events (${storm})`);
    ok(r.headshots === 0 && r.dmg === 0, 'solo: no headshots, no damage dealt');
    ok(Math.abs(r.survived - (tEnd - tPlay) / 1000) < 2.5 && r.survived < 30, `solo survived ${r.survived} s (client clock ${((tEnd - tPlay) / 1000).toFixed(1)} s)`);
    const aw = Array.isArray(end.awards) ? end.awards : null;
    ok(!!aw, 'solo end carries an awards array');
    if (aw) {
      note('solo awards: ' + JSON.stringify(aw.map(a => a.id)));
      ok(aw.length === 1 && aw[0].id === 'builder' && aw[0].playerId === H.id && aw[0].value === r.builds, 'solo test mode gets the builder award; no survivor award under 30 s, nothing for damage / headshots');
    }
  }
  ok(!S.state.err, `solo server stderr empty${S.state.err ? ': ' + S.state.err.slice(0, 300) : ''}`);
  H.ws.close(); await sleep(300); S.stop();
}
finish();
