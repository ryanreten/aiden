// Build levels contract (FIX_PLAN round 4): level keys / heights / support / reach / tk / bridges over the void / unbuild on tile drop / hitscan at a level.
// Ports 3720 (levels, 3 raw clients) and 3721 (STORM_SPEED=3 tile drop test).   node buildTest.mjs
import { sleep, ok, note, startServer, client, aim, finish } from './lib.mjs';

const P1 = 3720, P2 = 3721;
const ov = (a, b) => a[0] < b[3] - 0.02 && a[3] > b[0] + 0.02 && a[1] < b[4] - 0.02 && a[4] > b[1] + 0.02 && a[2] < b[5] - 0.02 && a[5] > b[2] + 0.02;
const tIdx = (v) => Math.floor((v + 12) / 24);

// move a raw client to (x,y,z): <= speed m/s horizontally, <= 1 m vertically per 50 ms packet
async function go(c, x, y, z, spd = 11) {
  for (let i = 0; i < 1500; i++) {
    const dx = x - c.pos[0], dz = z - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(spd * 0.05, d);
    const dy = Math.max(-1, Math.min(1, y - c.pos[1]));
    if (d < 0.01 && Math.abs(dy) < 0.01) break;
    c.pos = [d < 0.01 ? c.pos[0] : c.pos[0] + dx / d * st, c.pos[1] + dy, d < 0.01 ? c.pos[2] : c.pos[2] + dz / d * st];
    c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50);
  }
  for (let k = 0; k < 3; k++) { c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 0, slot: 0 }); await sleep(50); }
}
// glide to (x,y,z) like the real game: <= 14 m/s horizontally, down <= 0.5 m per packet
async function glide(c, x, y, z) {
  for (let i = 0; i < 1500; i++) {
    const dx = x - c.pos[0], dz = z - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(0.7, d);
    const ny = Math.max(y, c.pos[1] - 0.5);
    if (d < 0.05 && ny <= y + 0.001) break;
    c.pos = [d < 0.05 ? c.pos[0] : c.pos[0] + dx / d * st, ny, d < 0.05 ? c.pos[2] : c.pos[2] + dz / d * st];
    c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 7, slot: 0 }); await sleep(50);
  }
  for (let k = 0; k < 3; k++) { c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 0, slot: 0 }); await sleep(50); }
}
async function tryBuild(c, msg, ms = 450) { const n0 = c.count('build'); c.send('build', msg); const r = await c.wait('build', ms, b => b.by === c.id, n0); await sleep(110); return r; } // 110 ms keeps under the turbo-build token bucket

const SEED0 = Number(process.env.BT_SEED) > 0 ? Number(process.env.BT_SEED) >>> 0 : (Date.now() >>> 0); // style4 X3: the arena seed of this run (BT_SEED=<n> replays it); the second server gets SEED0 + 1
note(`arena seeds: ${SEED0} (levels), ${SEED0 + 1} (tile drop); replay with BT_SEED=${SEED0}`);
async function lobbyStart(port, names, env) {
  const S = startServer(port, { BUS_SECONDS: '6', BUILD_DEBUG: '1', RAND_SEED: String(SEED0 + (port - P1)), ...env });
  if (!(await S.ready)) { ok(false, 'server boots on ' + port); finish(1); }
  const cs = names.map(n => client(port, n));
  for (const c of cs) { await c.open; await c.wait('welcome'); c.send('join', { name: c.name, color: '#ff4f81', char: 'captain' }); await sleep(150); }
  for (const c of cs) c.send('ready', { ready: true }); await sleep(300);
  cs[0].send('start', {});
  const pl = await cs[0].wait('phase', 12000, p => p.phase === 'PLAYING'); ok(!!pl, `${names.length} players: countdown -> PLAYING on ${port}`); await sleep(250);
  for (const c of cs) c.send('jump', {});
  const js = await Promise.all(cs.map(c => cs[0].wait('jumped', 3000, j => j.id === c.id)));
  cs.forEach((c, i) => { c.pos = js[i].p.slice(); });
  return { S, cs };
}

// ================================================================= 1. levels
{
  const { S, cs: [A, B, C] } = await lobbyStart(P1, ['Ann', 'Ben', 'Cy']);
  const W = A.seen.welcome[0], solids = W.map.solids, tiles = W.map.tiles;
  const tileHas = (x, z) => tiles.some(t => t.gx === tIdx(x) && t.gz === tIdx(z));
  // find a spot where every piece of the layout is free of solids (same overlap rule as the server) and has a tile under it
  const srvFree = (bb) => !solids.some(a => a[4] > bb[1] + 0.35 && ov(a, bb));
  const fl = (gx, gz, L) => [gx * 4, 3 * L - 0.3, gz * 4, gx * 4 + 4, 3 * L - 0.1, gz * 4 + 4];
  const rm = (gx, gz, L) => [gx * 4, 3 * L - 0.1, gz * 4, gx * 4 + 4, 3 * L + 2.9, gz * 4 + 4];
  const wl = (gx, gz, d, L) => d === 0 ? [gx * 4, 3 * L - 0.25, (gz + 1) * 4 - 0.125, gx * 4 + 4, 3 * L + 2.95, (gz + 1) * 4 + 0.125] : [(gx + 1) * 4 - 0.125, 3 * L - 0.25, gz * 4, (gx + 1) * 4 + 0.125, 3 * L + 2.95, gz * 4 + 4];
  const layoutFree = (g, z) => [0, 1, 2, 3].every(L => srvFree(fl(g, z, L))) && srvFree(rm(g + 1, z, 0)) && srvFree(wl(g + 2, z, 0, 0)) && srvFree(wl(g + 2, z, 0, 1))
    && srvFree(fl(g + 1, z + 1, 1)) && srvFree(fl(g + 2, z + 1, 1)) && srvFree(fl(g + 2, z + 2, 2)) && srvFree(wl(g + 1, z + 2, 1, 0))
    && [[g, z], [g + 1, z], [g + 2, z], [g + 1, z + 2]].every(([a, b]) => tileHas(a * 4 + 2, b * 4 + 2));
  let best = null;
  for (let gx = -14; gx <= 14; gx++) for (let gz = -14; gz <= 14; gz++) if (layoutFree(gx, gz) && (!best || Math.hypot(gx, gz) < Math.hypot(best[0], best[1]))) best = [gx, gz];
  ok(!!best, `free build layout found at cell ${best}`);
  const [gx0, gz0] = best, bx = gx0 * 4, bz = gz0 * 4;
  // fly the three players near the block (A inside its middle cell)
  await Promise.all([glide(A, bx + 6, 0, bz + 6), glide(B, bx + 1, 0, bz + 14), glide(C, bx + 11, 0, bz + 6)]);
  const aY = (y) => go(A, bx + 6, y, bz + 6);
  const cell = (i, j) => [gx0 + i, gz0 + j];

  // ---- ground pieces (A, feet 0); a legacy client `y` is ignored
  const m0 = A.inv.mats;
  const f0 = await tryBuild(A, { kind: 'floor', gx: gx0, gz: gz0, mat: 'wood', lvl: 0, y: 9 });
  ok(!!f0 && f0.key === `${gx0},${gz0}|floor@0` && f0.lvl === 0 && Math.abs(f0.y + 0.1) < 1e-9 && f0.hp === 100, `ground floor: key ${f0 && f0.key}, y ${f0 && f0.y} (legacy y 9 ignored), lvl ${f0 && f0.lvl}`);
  const rp = await tryBuild(A, { kind: 'ramp', gx: gx0 + 1, gz: gz0, dir: 0, mat: 'wood', lvl: 0 });
  ok(!!rp && rp.key === `${gx0 + 1},${gz0}|ramp@0` && rp.lvl === 0 && Math.abs(rp.y + 0.1) < 1e-9 && rp.dir === 0 && rp.hp === 150, `ground ramp: key ${rp && rp.key}, y ${rp && rp.y}`);
  const w0 = await tryBuild(A, { kind: 'wall', gx: gx0 + 2, gz: gz0, dir: 0, mat: 'wood', lvl: 0 });
  ok(!!w0 && w0.key === `${gx0 + 2},${gz0},0@0` && w0.lvl === 0 && Math.abs(w0.y + 0.25) < 1e-9 && w0.hp === 150, `ground wall: key ${w0 && w0.key}, y ${w0 && w0.y}`);
  const dupe = await tryBuild(A, { kind: 'floor', gx: gx0, gz: gz0, mat: 'wood', lvl: 0 });
  ok(!dupe, 'the same key twice is rejected');

  // ---- support at level 1
  const midAir = await tryBuild(A, { kind: 'floor', gx: gx0 + 2, gz: gz0 + 2, mat: 'wood', lvl: 1 });
  ok(!midAir, 'level-1 floor in an empty cell with feet on the ground (nothing below) is rejected');
  const f1 = await tryBuild(A, { kind: 'floor', gx: gx0, gz: gz0, mat: 'wood', lvl: 1 });
  ok(!!f1 && f1.key === `${gx0},${gz0}|floor@1` && f1.lvl === 1 && Math.abs(f1.y - 2.9) < 1e-9, `second floor in the SAME cell at level 1 (piece below): key ${f1 && f1.key}, y ${f1 && f1.y}`);
  const wOn = await tryBuild(A, { kind: 'wall', gx: gx0 + 2, gz: gz0, dir: 0, mat: 'wood', lvl: 1 });
  ok(!!wOn && wOn.key === `${gx0 + 2},${gz0},0@1` && Math.abs(wOn.y - 2.75) < 1e-9, `level-1 wall on the same edge as a level-0 wall: key ${wOn && wOn.key}, y ${wOn && wOn.y}`);
  const re = await tryBuild(A, { kind: 'floor', gx: gx0 + 1, gz: gz0 + 1, mat: 'wood', lvl: 1 });
  ok(!!re && re.key === `${gx0 + 1},${gz0 + 1}|floor@1`, `level-1 floor beyond the top of a ramp (ramp end below) accepted: ${re && re.key}`);
  const far = await tryBuild(A, { kind: 'floor', gx: gx0 + 4, gz: gz0 + 1, mat: 'wood', lvl: 0 });
  ok(!far, 'reach: a floor 10+ m from the builder is rejected');
  // tower: level 2 over level 1 over level 0
  const f2 = await tryBuild(A, { kind: 'floor', gx: gx0, gz: gz0, mat: 'wood', lvl: 2 });
  ok(!!f2 && f2.key === `${gx0},${gz0}|floor@2` && Math.abs(f2.y - 5.9) < 1e-9, `tower: level-2 floor on level 1: ${f2 && f2.key}, y ${f2 && f2.y}`);
  const f3far = await tryBuild(A, { kind: 'floor', gx: gx0, gz: gz0, mat: 'wood', lvl: 3 });
  ok(!f3far, 'reach: |piece y - feet y| > 6 (level 3 from the ground) is rejected even with a piece below');

  // ---- overlap with a player (B inside the wall's footprint), then accepted once B steps away
  const wx = bx + 8, wz0 = gz0 + 2; // wall on the x = bx+8 line, cell row gz0+2: z span bz+8 .. bz+12
  await go(B, wx, 0, bz + 10);
  const wOver = await tryBuild(C, { kind: 'wall', gx: gx0 + 1, gz: wz0, dir: 1, mat: 'wood', lvl: 0 });
  ok(!wOver, 'wall overlapping another player is rejected');
  await go(B, bx + 2, 0, bz + 14);
  const wFree = await tryBuild(C, { kind: 'wall', gx: gx0 + 1, gz: wz0, dir: 1, mat: 'wood', lvl: 0 });
  ok(!!wFree && wFree.key === `${gx0 + 1},${wz0},1@0`, 'same wall accepted once the player stepped away');

  // ---- overlap with a solid (B walks to a house wall and tries a wall through it)
  const sol = solids.filter(s => s[4] - s[1] > 1.5 && s[3] - s[0] > 1.5 && s[0] > -30 && s[3] < 30 && s[2] > -30 && s[5] < 30 && tileHas((s[0] + s[3]) / 2, (s[2] + s[5]) / 2))
    .sort((p, q) => Math.hypot((p[0] + p[3]) / 2, (p[2] + p[5]) / 2) - Math.hypot((q[0] + q[3]) / 2, (q[2] + q[5]) / 2))[0];
  if (sol) {
    const mx = (sol[0] + sol[3]) / 2, mz = (sol[2] + sol[5]) / 2, sgx = Math.floor(mx / 4), sgz = Math.floor(mz / 4);
    await go(B, mx + 4.5, 0, mz, 12);
    const m1 = B.inv.mats; let bad = 0, tried = 0;
    for (let d = 0; d < 2; d++) for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const gx = sgx + di, gz = sgz + dj, c = d === 0 ? { gx, gz, d: 0 } : { gx, gz, d: 1 };
      const box = d === 0 ? [gx * 4, -0.25, (gz + 1) * 4 - 0.125, gx * 4 + 4, 2.95, (gz + 1) * 4 + 0.125] : [(gx + 1) * 4 - 0.125, -0.25, gz * 4, (gx + 1) * 4 + 0.125, 2.95, gz * 4 + 4];
      if (!solids.some(s => s[4] > 0.1 && ov(s, box))) continue;
      if (Math.hypot((box[0] + box[3]) / 2 - B.pos[0], (box[2] + box[5]) / 2 - B.pos[2]) > 6.5) continue;
      if (tried >= 4) break; tried++; // lead: was `tried++; if (tried > 4) break;` -> counted a 5th try that never ran (4/5 false failure)
      const r = await tryBuild(B, { kind: 'wall', gx: c.gx, gz: c.gz, dir: c.d, mat: 'wood', lvl: 0 }, 300); if (!r) bad++;
    }
    ok(tried > 0 && bad === tried && B.inv.mats === m1, `walls overlapping a solid are all rejected (${bad}/${tried}) and cost nothing`);
  } else note('no solid found for the overlap check');
  await go(B, bx + 2, 0, bz + 14, 12);

  // ---- climbing: feet at level 1 supports a floor with nothing below it
  await aY(2.9);
  const ma = await tryBuild(A, { kind: 'floor', gx: gx0 + 2, gz: gz0 + 1, mat: 'wood', lvl: 1 });
  ok(!!ma && ma.key === `${gx0 + 2},${gz0 + 1}|floor@1`, `standing at level 1 (feet 2.9) supports a floor with nothing below: ${ma && ma.key}`);
  const tooHigh = await tryBuild(A, { kind: 'floor', gx: gx0 + 2, gz: gz0 + 2, mat: 'wood', lvl: 2 });
  ok(!tooHigh, 'level-2 floor with feet at level 1 and nothing below is rejected');
  // bullets damage a floor at its level: shoot down onto the level-1 floor top
  A.send('slot', { slot: 0 }); await sleep(150);
  const wh0 = A.count('whit'), eyeA = [A.pos[0], A.pos[1] + 1.45, A.pos[2]];
  A.send('shoot', { slot: 0, o: eyeA, d: aim(eyeA, [bx + 10, 2.85, bz + 6]) });
  const wh = await A.wait('whit', 2000, w => w.key === `${gx0 + 2},${gz0 + 1}|floor@1`, wh0);
  ok(!!wh && wh.hp === 80, `a bullet hits the level-1 floor (hp ${wh && wh.hp})`);
  await aY(5.9);
  const f3 = await tryBuild(A, { kind: 'floor', gx: gx0, gz: gz0, mat: 'wood', lvl: 3 });
  ok(!!f3 && f3.key === `${gx0},${gz0}|floor@3` && Math.abs(f3.y - 8.9) < 1e-9, `tower of 4 floors: level 3 at feet 5.9: ${f3 && f3.key}, y ${f3 && f3.y}`);
  const n2 = await tryBuild(A, { kind: 'floor', gx: gx0 + 2, gz: gz0 + 2, mat: 'wood', lvl: 2 });
  ok(!!n2 && n2.key === `${gx0 + 2},${gz0 + 2}|floor@2` && n2.lvl === 2, `feet at level 2 supports a level-2 floor with nothing below: ${n2 && n2.key}`);
  ok(A.inv.mats === m0 - 100, `materials charged 10 per piece: ${m0} -> ${A.inv.mats} (10 pieces)`);
  const ll = A.seen.build.filter(b => b.by === A.id);
  ok(ll.every(b => typeof b.lvl === 'number' && typeof b.y === 'number' && typeof b.key === 'string' && b.mat === 'wood'), 'every build event carries key, kind, hp, by, y, lvl, mat');

  // ---- a bullet stops on a level-2 wall (B builds it, A shoots C through it); a level-1 wall does not stop a shot passing above it
  // style4 X3: every 4 m cell within 84 m of the arena centre (and >= 16 m from the build block), nearest to the centre first (deterministic order), needing no solid taller than 3 m within 12 m.
  // The old 12-angle ring search found nothing in ~14 % of random arenas (probe over 58 seeds: 8 misses; this scan: 0 misses). Only if no cell has a 12 m clear margin does the margin drop to 10 and then 8 m
  // (the shot lane is 5 m long and 2.4 m wide); the assertion below stays: no spot at all = FAIL.
  let spot = null, spotMargin = 0;
  const airCells = [];
  for (let ax = -84; ax <= 84; ax += 4) for (let az = -84; az <= 84; az += 4) if (Math.hypot(ax, az) <= 84 && Math.hypot(ax - bx, az - bz) >= 16) airCells.push([ax, az]);
  airCells.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]) || p[0] - q[0] || p[1] - q[1]);
  for (const mg of [12, 10, 8]) {
    for (const [x, z] of airCells) if (!solids.some(s => s[4] > 3 && s[0] < x + mg && s[3] > x - mg && s[2] < z + mg && s[5] > z - mg)) { spot = [x, z]; spotMargin = mg; break; }
    if (spot) break;
  }
  ok(!!spot, `clear air spot for the shot test at ${spot} (clear margin ${spotMargin} m)`);
  const sx = spot[0], sz = spot[1]; // wall cell (sgx, sgz) on the x = sx edge line (d = 1): A at sx-2.5, B/C at sx+2.5
  const sgx = Math.round(sx / 4) - 1, sgz = Math.round(sz / 4) - 1; // wall box x in (sgx+1)*4 +-0.125 = sx, z in sgz*4 .. +4 = sz-4..sz
  const wxl = (sgx + 1) * 4, wzc = sgz * 4 + 2;
  await Promise.all([go(A, wxl - 2.5, 5.9, wzc, 12), go(B, wxl + 2.5, 5.9, wzc + 1.2, 12), go(C, wxl + 2.5, 5.9, wzc - 1.2, 12)]);
  const eye = () => [A.pos[0], A.pos[1] + 1.45, A.pos[2]], chest = () => [C.pos[0], C.pos[1] + 1.0, C.pos[2]];
  await sleep(300);
  let d0 = A.count('dmg'); A.send('shoot', { slot: 0, o: eye(), d: aim(eye(), chest()) });
  const dm0 = await A.wait('dmg', 2000, d => d.to === C.id, d0);
  ok(!!dm0, 'control: with nothing in between the shot hits the target at level 2');
  await sleep(500);
  const wl1 = await tryBuild(B, { kind: 'wall', gx: sgx, gz: sgz, dir: 1, mat: 'wood', lvl: 1 });
  ok(!!wl1 && wl1.key === `${sgx},${sgz},1@1`, `level-1 wall built by a player standing at level 2 (feet >= 2.2): ${wl1 && wl1.key}`);
  await sleep(400); d0 = A.count('dmg'); let w0c = A.count('whit');
  A.send('shoot', { slot: 0, o: eye(), d: aim(eye(), chest()) });
  const dm1 = await A.wait('dmg', 2000, d => d.to === C.id, d0);
  ok(!!dm1 && A.count('whit') === w0c, 'a level-1 wall (top y 5.95) does not stop a shot travelling at y ~ 7');
  await sleep(500);
  const wl2 = await tryBuild(B, { kind: 'wall', gx: sgx, gz: sgz, dir: 1, mat: 'wood', lvl: 2 });
  ok(!!wl2 && wl2.key === `${sgx},${sgz},1@2` && Math.abs(wl2.y - 5.75) < 1e-9, `level-2 wall: ${wl2 && wl2.key}, y ${wl2 && wl2.y}`);
  await sleep(400); d0 = A.count('dmg'); w0c = A.count('whit');
  A.send('shoot', { slot: 0, o: eye(), d: aim(eye(), chest()) });
  const wh2 = await A.wait('whit', 2000, w => w.key === (wl2 && wl2.key), w0c);
  await sleep(300);
  ok(!!wh2 && wh2.hp === 130 && A.count('dmg') === d0, `a bullet stops on the level-2 wall (wall hp ${wh2 && wh2.hp}, no damage to the target behind it)`);

  ok(A.count('correct') + B.count('correct') + C.count('correct') === 0, `no 'correct' events during the whole levels test (${A.count('correct') + B.count('correct') + C.count('correct')})`);
  ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
  if (process.env.SHOWREJ) note('server rejections: ' + S.state.out.split(String.fromCharCode(10)).filter(l => l.includes('[build] rejected')).join(' | '));
  for (const c of [A, B, C]) c.ws.close();
  await sleep(200); S.stop();
}

// ================================================================= 2. void bridge persists, pieces on a dropping tile are removed
{
  const { S, cs: [H] } = await lobbyStart(P2, ['Hal'], { STORM_SPEED: '3' });
  const W = H.seen.welcome[0], tiles = W.map.tiles;
  const tileHas = (x, z) => tiles.some(t => t.gx === tIdx(x) && t.gz === tIdx(z));
  // bridge cell: no tile under it, east of the arena
  let bgx = 20; while (tileHas(bgx * 4 + 2, 2)) bgx++;
  const bcx = bgx * 4 + 2;
  note(`bridge cell ${bgx},0 (centre x ${bcx}) has no tile`);
  await glide(H, bcx - 3, 3, 2);
  const bk1 = await tryBuild(H, { kind: 'floor', gx: bgx, gz: 0, mat: 'wood', lvl: 1 });
  ok(!!bk1 && bk1.key === `${bgx},0|floor@1`, `bridge: level-1 floor over the void accepted (no tile needed): ${bk1 && bk1.key}`);
  const bk2 = await tryBuild(H, { kind: 'floor', gx: bgx, gz: 0, mat: 'wood', lvl: 2 });
  ok(!!bk2 && bk2.key === `${bgx},0|floor@2`, `bridge: level-2 floor on it accepted: ${bk2 && bk2.key}`);
  const bk0 = await tryBuild(H, { kind: 'floor', gx: bgx, gz: 0, mat: 'wood', lvl: 0 });
  ok(!bk0, 'level-0 floor over the void is rejected (needs a tile)');
  const bk3 = await tryBuild(H, { kind: 'wall', gx: bgx, gz: 0, dir: 0, mat: 'wood', lvl: 1 });
  ok(!!bk3 && bk3.key === `${bgx},0,0@1`, `bridge: level-1 wall over the void accepted: ${bk3 && bk3.key}`);
  const bridgeKeys = [bk1, bk2, bk3].filter(Boolean).map(b => b.key);
  // wait for the first moving phase, pick a dropping tile with enough lead time, build on it
  const ev = await H.wait('tiles', 60000, m => !m.reset && m.drop && m.drop.length > 0);
  ok(!!ev, 'moving phase announced tiles that drop');
  const off = ev.now - Date.now();
  const cands = ev.drop.map(d => ({ d, T: tiles.find(t => t.k === d.k) })).filter(x => x.T && x.d.at - (Date.now() + off) - Math.hypot(x.T.gx * 24 - H.pos[0], x.T.gz * 24 - H.pos[2]) / 12 * 1000 >= 3500) // enough time to fly there and build
    .sort((a, b) => Math.hypot(a.T.gx * 24 - H.pos[0], a.T.gz * 24 - H.pos[2]) - Math.hypot(b.T.gx * 24 - H.pos[0], b.T.gz * 24 - H.pos[2]));
  const pick = cands[0] || ev.drop.map(d => ({ d, T: tiles.find(t => t.k === d.k) })).filter(x => x.T).sort((a, b) => b.d.at - a.d.at)[0];
  ok(!!pick, `dropping tile chosen: ${pick && pick.d.k}, drops in ${pick && ((pick.d.at - ev.now) / 1000).toFixed(1)} s`);
  // style4 X3: the cell scan below covers all 36 cells of a tile with the SAME overlap rule as before, but a tile can be packed (probe: 75 of 2146 random tiles had no free cell at all, and the test then failed
  // with 'free cell on the dropping tile: null'). So: try the chosen tile first, then the other dropping tiles (enough lead time first, then the latest drops). The free-cell rule and the 3 pieces built on it are unchanged.
  const freeCellOn = (Tt) => {
    const tcx = Tt.gx * 24, tcz = Tt.gz * 24; let found = null;
    for (let dx = -10; dx <= 10 && !found; dx += 4) for (let dz = -10; dz <= 10; dz += 4) {
      const gx = Math.floor((tcx + dx) / 4), gz = Math.floor((tcz + dz) / 4);
      const free = !Tt.solids.some(s => s[4] > 0.25 && ov(s, [gx * 4 - 0.3, -0.5, gz * 4 - 0.3, gx * 4 + 4.3, 3.6, gz * 4 + 4.3]));
      if (free && tIdx(gx * 4 + 2) === Tt.gx && tIdx(gz * 4 + 2) === Tt.gz && (!found || Math.hypot(gx * 4 + 2 - H.pos[0], gz * 4 + 2 - H.pos[2]) < Math.hypot(found[0] * 4 + 2 - H.pos[0], found[1] * 4 + 2 - H.pos[2]))) found = [gx, gz];
    }
    return found;
  };
  const allDrops = ev.drop.map(d => ({ d, T: tiles.find(t => t.k === d.k) })).filter(x => x.T);
  const dropOrder = [pick, ...cands.filter(x => x !== pick), ...allDrops.filter(x => x !== pick && !cands.some(c => c.d.k === x.d.k)).sort((a, b) => b.d.at - a.d.at)];
  let pk = null, cellD = null;
  for (const cd of dropOrder) { const c = freeCellOn(cd.T); if (c) { pk = cd; cellD = c; break; } }
  if (pk && pk !== pick) note(`tile ${pick.d.k} has no free cell: using the dropping tile ${pk.d.k} instead (drops in ${((pk.d.at - ev.now) / 1000).toFixed(1)} s)`);
  const T = (pk || pick).T;
  ok(!!cellD, `free cell on the dropping tile: ${cellD}`);
  await glide(H, cellD[0] * 4 + 2 - 3, 0, cellD[1] * 4 + 2);
  const dk0 = await tryBuild(H, { kind: 'floor', gx: cellD[0], gz: cellD[1], mat: 'wood', lvl: 0 });
  const dk1 = await tryBuild(H, { kind: 'floor', gx: cellD[0], gz: cellD[1], mat: 'wood', lvl: 1 });
  const dk2 = await tryBuild(H, { kind: 'wall', gx: cellD[0], gz: cellD[1], dir: 0, mat: 'wood', lvl: 0 });
  const dropKeys = [dk0, dk1, dk2].filter(Boolean).map(b => b.key);
  ok(dropKeys.length === 3, `3 pieces built on the dropping tile (ground floor, level-1 floor over the tile, ground wall): ${dropKeys.join(' ')}`);
  const left = (pk || pick).d.at - (Date.now() + off);
  note(`tile drops in ${(left / 1000).toFixed(1)} s`);
  // keep the player alive (hovering at y 0 over a collapsing tile is fine for 6 s: below -1 only counts)
  const until = Date.now() + Math.max(0, left) + 3500;
  while (Date.now() < until) { H.send('move', { p: H.pos, yaw: 0, pitch: 0, anim: 0, slot: 0 }); await sleep(50); }
  const unb = (H.seen.unbuild || []).map(u => u.key);
  ok(dropKeys.every(k => unb.includes(k)), `all pieces on the dropped tile were removed with 'unbuild' (${dropKeys.filter(k => unb.includes(k)).length}/3)`);
  ok(bridgeKeys.length === 3 && bridgeKeys.every(k => !unb.includes(k)), 'bridge pieces over the void were NOT removed (tk null)');
  const L = client(P2, 'Late'); await L.open; const lw = await L.wait('welcome');
  const lk = (lw.builds || []).map(b => b.key);
  ok(bridgeKeys.every(k => lk.includes(k)) && dropKeys.every(k => !lk.includes(k)), `late joiner's welcome.builds has the 3 bridge pieces and none of the removed ones (${lk.length} builds)`);
  const lb = (lw.builds || []).find(b => b.key === `${bgx},0|floor@2`);
  ok(!!lb && lb.lvl === 2 && Math.abs(lb.y - 5.9) < 1e-9, `welcome.builds carries lvl / y: ${JSON.stringify(lb)}`);
  ok(H.count('correct') === 0, `no 'correct' events (${H.count('correct')})`);
  ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
  L.ws.close(); H.ws.close(); await sleep(200); S.stop();
}
finish();
