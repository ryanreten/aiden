// editTest (style6 Z3): server-side BUILD EDITING (3x3 tile masks on walls / floors; ramps turn).
// owner-only, invalid masks rejected, solids rebuilt (a door can be walked through, a window shot through), broadcast reaches a second client,
// edits survive damage and late joiners, rate limit, reach, reset.   Port 3723.   node editTest.mjs
import { sleep, ok, note, startServer, client, aim, finish } from './lib.mjs';

const P = 3723;
const tIdx = (v) => Math.floor((v + 12) / 24);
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
async function tryBuild(c, msg, ms = 450) { const n0 = c.count('build'); c.send('build', msg); const r = await c.wait('build', ms, b => b.by === c.id, n0); await sleep(110); return r; }
// send an edit and wait for its broadcast (null = none within ms)
async function edit(c, key, mask, ms = 500) { const n0 = c.count('buildEdit'); c.send('editBuild', { key, mask }); const r = await c.wait('buildEdit', ms, e => e.key === key, n0); await sleep(75); return r; }
const blocked = async (x, z, y = 0) => (await (await fetch(`http://localhost:${P}/debug/botblocked?x=${x}&z=${z}&y=${y}`)).json()).blocked;

const SEED0 = Number(process.env.BT_SEED) > 0 ? Number(process.env.BT_SEED) >>> 0 : (Date.now() >>> 0);
note(`arena seed ${SEED0}; replay with BT_SEED=${SEED0}`);
const S = startServer(P, { BUS_SECONDS: '6', BUILD_DEBUG: '1', RAND_SEED: String(SEED0) });
if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
const cs = ['Ann', 'Ben', 'Cy'].map(n => client(P, n));
for (const c of cs) { await c.open; await c.wait('welcome'); c.send('join', { name: c.name, color: '#ff4f81', char: 'captain' }); await sleep(150); }
for (const c of cs) c.send('ready', { ready: true }); await sleep(300);
cs[0].send('start', {});
const pl = await cs[0].wait('phase', 12000, p => p.phase === 'PLAYING'); ok(!!pl, '3 players: countdown -> PLAYING'); await sleep(250);
for (const c of cs) c.send('jump', {});
const js = await Promise.all(cs.map(c => cs[0].wait('jumped', 3000, j => j.id === c.id)));
cs.forEach((c, i) => { c.pos = js[i].p.slice(); });
const [A, B, C] = cs;
const W = A.seen.welcome[0], solids = W.map.solids, tiles = W.map.tiles;
const tileHas = (x, z) => tiles.some(t => t.gx === tIdx(x) && t.gz === tIdx(z));

// a free spot: a 4 m wall cell with a tile under it and no solid within 10 m
let best = null;
for (let gx = -19; gx <= 19; gx++) for (let gz = -19; gz <= 19; gz++) {
  const x0 = gx * 4, z0 = gz * 4;
  if (![[x0 + 2, z0 + 2], [x0 + 2, z0 + 6], [x0 + 2, z0 - 2]].every(([x, z]) => tileHas(x, z))) continue;
  if (solids.some(s => s[4] > 0.3 && s[0] < x0 + 5 && s[3] > x0 - 1 && s[2] < z0 + 10 && s[5] > z0 - 1)) continue; // the wall lane: A south of the wall, C north of it, B beside A
  if (!best || Math.hypot(gx, gz) < Math.hypot(best[0], best[1])) best = [gx, gz];
}
ok(!!best, `free wall cell found at ${best}`);
const [gx0, gz0] = best, x0 = gx0 * 4, wallZ = (gz0 + 1) * 4, cxm = x0 + 2;
// a second free spot for the floor + ramp checks (floor cell (fgx, fgz), ramp cell next to it, the builder 5 m north of them); the dense arena has no fixed free spot, so it is searched
let fbest = null; const z0w = gz0 * 4;
for (let gx = -19; gx <= 19; gx++) for (let gz = -19; gz <= 19; gz++) {
  const fx0 = gx * 4, fz0 = gz * 4;
  if (fx0 < x0 + 7 && fx0 + 13 > x0 - 3 && fz0 < z0w + 12 && fz0 + 8 > z0w - 3) continue; // keep clear of the wall lane (C and B stand there)
  if (![[fx0 + 2, fz0 + 2], [fx0 + 6, fz0 + 2], [fx0 + 2, fz0 + 5], [fx0 + 6, fz0 + 5]].every(([x, z]) => tileHas(x, z))) continue;
  if (solids.some(s => s[4] > 0.3 && s[0] < fx0 + 9 && s[3] > fx0 - 1 && s[2] < fz0 + 7 && s[5] > fz0 - 1)) continue;
  const dd = Math.hypot(gx - gx0, gz - gz0); if (!fbest || dd < fbest[2]) fbest = [gx, gz, dd];
}
ok(!!fbest, `free floor + ramp lane found at ${fbest && fbest.slice(0, 2)}`);
await Promise.all([glide(A, cxm, 0, wallZ - 2.5), glide(B, x0 + 0.6, 0, wallZ - 3.2), glide(C, cxm, 0, wallZ + 2.5)]);
const eye = () => [A.pos[0], A.pos[1] + 1.45, A.pos[2]], chest = () => [C.pos[0], C.pos[1] + 1.0, C.pos[2]];
const hpOf = (c) => (c.seen.dmg || []).filter(d => d.to === C.id).length;
async function shootAtC() { // A fires at C; returns { dmg, whit } seen within 700 ms
  const d0 = A.count('dmg'), w0 = A.count('whit');
  A.send('shoot', { slot: 0, o: eye(), d: aim(eye(), chest()) });
  const dmg = await A.wait('dmg', 700, d => d.to === C.id, d0);
  await sleep(60);
  const whit = (A.seen.whit || []).slice(w0).find(w => w.key === WALL) || null;
  await sleep(300);
  return { dmg, whit };
}

// ================================================================= 1. place, owner-only, validation
const MASK_WINDOW = 16, MASK_DOOR = 18, MASK_ARCH = 23; // tile bit = row * 3 + col, row 0 = bottom: window = centre tile, door = bottom-middle 2 tiles, arch = bottom row + the middle tile above the centre
const w = await tryBuild(A, { kind: 'wall', gx: gx0, gz: gz0, dir: 0, mat: 'wood', lvl: 0 });
const WALL = w && w.key;
ok(!!w && w.mask === 0 && w.by === A.id, `wall built by A with mask 0: ${WALL}`);
ok(await blocked(cxm, wallZ), 'a solid wall blocks a bot at the centre of the wall');
{
  const r = await shootAtC();
  ok(!r.dmg && !!r.whit, 'solid wall: the shot is stopped (whit, no damage to C)');
}

// non-owner
{
  const e0 = B.count('toast');
  const r = await edit(B, WALL, MASK_WINDOW);
  ok(!r, 'B (not the owner) cannot edit A\'s wall: no buildEdit broadcast');
  const t = await B.wait('toast', 400, t2 => /own builds/.test(t2.msg), e0);
  ok(!!t, 'B gets a toast: ' + (t && t.msg));
  ok(await blocked(cxm, wallZ), 'the wall is still solid after the refused edit');
}
// invalid masks (the owner, in reach)
{
  const bad = [-1, 511, 512, 1.5, '16', null, NaN, 1e9, true, [16], { a: 1 }, undefined, 0.2, -0];
  let bleed = 0;
  for (const m of bad) { if (m === 0 && Object.is(m, -0)) continue; const r = await edit(A, WALL, m, 250); if (r) bleed++; }
  ok(bleed === 0, `invalid masks rejected (${bad.length - 1} tried: -1, 511, 512, 1.5, '16', null, NaN, 1e9, true, [16], {}, undefined, 0.2)`);
  ok(await blocked(cxm, wallZ), 'the wall is still solid after the invalid masks');
  const r0 = await edit(A, WALL, 0, 250);
  ok(!r0, 'mask 0 on an unedited piece is a no-op (no broadcast)');
  const rUnk = await edit(A, '9999,9999,0@0', 16, 250);
  ok(!rUnk, 'an unknown key is ignored');
}

// ================================================================= 2. window: broadcast, shoot through, cannot walk through
{
  const n0C = C.count('buildEdit');
  const r = await edit(A, WALL, MASK_WINDOW);
  ok(!!r && r.mask === MASK_WINDOW && r.by === A.id && r.key === WALL, `owner edit window -> buildEdit {mask ${r && r.mask}, by ${r && r.by}}`);
  const rc = await C.wait('buildEdit', 600, e => e.key === WALL && e.mask === MASK_WINDOW, n0C);
  const rb = B.seen.buildEdit && B.seen.buildEdit.find(e => e.key === WALL && e.mask === MASK_WINDOW);
  ok(!!rc && !!rb, 'the broadcast reaches the other clients (B and C)');
  ok(await blocked(cxm, wallZ), 'window: a bot is still blocked at the centre (the window sill is solid)');
  const s = await shootAtC();
  ok(!!s.dmg && !s.whit, 'window: a shot through the middle tile reaches C (damage, no whit on the wall)');
}
// ================================================================= 3. door: walk through, shoot through; jambs still solid
{
  const r = await edit(A, WALL, MASK_DOOR);
  ok(!!r && r.mask === MASK_DOOR, 'edit window -> door (a mask is a full replacement)');
  ok(!(await blocked(cxm, wallZ)), 'door: a bot can walk through the doorway centre');
  ok(await blocked(x0 + 0.5, wallZ), 'door: the left jamb still blocks');
  ok(await blocked(x0 + 3.5, wallZ), 'door: the right jamb still blocks');
  const s = await shootAtC();
  ok(!!s.dmg && !s.whit, 'door: a shot through the doorway reaches C');
}
// ================================================================= 4. arch
{
  const r = await edit(A, WALL, MASK_ARCH);
  ok(!!r && r.mask === MASK_ARCH, 'edit door -> arch');
  ok(!(await blocked(cxm, wallZ)), 'arch: the middle is open');
  ok(await blocked(x0 + 0.5, wallZ), 'arch: the low side tiles are open only 1 m high, so a bot cannot pass at the side');
}
// ================================================================= 5. reset, rate limit, damage keeps the edit, late joiner sees it
{
  const r = await edit(A, WALL, MASK_WINDOW);
  ok(!!r && r.mask === MASK_WINDOW, 'edit arch -> window');
  // rate limit: two valid edits in the same ms -> only the first is applied
  const n0 = A.count('buildEdit');
  A.send('editBuild', { key: WALL, mask: MASK_DOOR }); A.send('editBuild', { key: WALL, mask: MASK_ARCH });
  await sleep(500);
  const got = (A.seen.buildEdit || []).slice(n0).filter(e => e.key === WALL);
  ok(got.length === 1 && got[0].mask === MASK_DOOR, `rate limit: two edits back to back -> one buildEdit (mask ${got.map(g => g.mask)})`);
  await sleep(100);
  // damage: shoot the solid part (a bullet at the lower-left tile of the wall) -> hp drops, the mask stays
  const hp0 = (await (async () => { const wh0 = A.count('whit'); A.send('shoot', { slot: 0, o: eye(), d: aim(eye(), [x0 + 0.7, 0.2, wallZ]) }); const wh = await A.wait('whit', 700, q => q.key === WALL, wh0); return wh && wh.hp; })());
  ok(typeof hp0 === 'number' && hp0 < 150, `a shot at the solid tile damages the wall (hp ${hp0})`);
  await sleep(300);
  // a late joiner's welcome carries mask + hp
  const D = client(P, 'Dee'); await D.open; const wd = await D.wait('welcome', 4000);
  const rec = wd && wd.builds && wd.builds.find(b => b.key === WALL);
  ok(!!rec && rec.mask === MASK_DOOR && rec.hp === hp0, `late joiner's welcome has the edit survive the damage: mask ${rec && rec.mask}, hp ${rec && rec.hp}`);
  D.ws.close();
  // reset: mask 0 restores the solid wall
  const r0 = await edit(A, WALL, 0);
  ok(!!r0 && r0.mask === 0, 'reset (mask 0) is broadcast');
  ok(await blocked(cxm, wallZ), 'after the reset the wall blocks again');
  const s = await shootAtC();
  ok(!s.dmg && !!s.whit, 'after the reset the shot is stopped again');
}

// ================================================================= 6. floor + ramp
{
  // floor in the cell south of the wall (A stands at its edge; B / C elsewhere)
  const fgx = fbest[0], fgz = fbest[1], fcx = fgx * 4 + 2, fcz = fgz * 4 + 2;
  await Promise.all([go(A, fcx, 0, fcz + 2.9), go(B, fgx * 4 + 6.5, 0, fgz * 4 + 5.8)]);
  const f = await tryBuild(A, { kind: 'floor', gx: fgx, gz: fgz, mat: 'wood', lvl: 0 });
  ok(!!f && f.mask === 0, `floor built: ${f && f.key}`);
  const FL = f && f.key;
  const rb = await edit(B, FL, 16, 300);
  ok(!rb, 'B cannot edit A\'s floor');
  const r = await edit(A, FL, 16);
  ok(!!r && r.mask === 16, 'owner cuts the centre tile out of the floor');
  // shoot down through the hole vs onto a solid tile of the floor
  const down = async (tx, tz) => { const w0 = A.count('whit'); A.send('shoot', { slot: 0, o: eye(), d: aim(eye(), [tx, -0.1, tz]) }); const wh = await A.wait('whit', 600, q => q.key === FL, w0); await sleep(300); return wh; };
  ok(!(await down(fcx, fcz)), 'floor: a shot straight down through the cut centre tile does not hit the floor');
  ok(!!(await down(fgx * 4 + 0.6, fgz * 4 + 0.6)), 'floor: a shot down onto a corner tile hits the floor');
  const r2e = await edit(A, FL, 0);
  ok(!!r2e && r2e.mask === 0, 'floor reset');
  // ramp: only the owner turns it (a quarter turn per message)
  const rgx = fgx + 1, rgz = fgz;
  await go(A, rgx * 4 + 2, 0, rgz * 4 + 5);
  const rp = await tryBuild(A, { kind: 'ramp', gx: rgx, gz: rgz, dir: 0, mat: 'wood', lvl: 0 });
  ok(!!rp, `ramp built: ${rp && rp.key}`);
  if (!rp) { note('ramp rejected: ' + S.state.out.split(String.fromCharCode(10)).filter(l => l.includes('[build] rejected')).slice(-3).join(' | ') + ' ; A at ' + A.pos.map(v => v.toFixed(2)) + ' ramp cell ' + rgx + ',' + rgz); finish(); }
  const nB = B.count('buildEdit'); B.send('editBuild', { key: rp.key }); await sleep(300);
  ok(B.count('buildEdit') === nB, 'B cannot turn A\'s ramp');
  const n1 = A.count('buildEdit'); A.send('editBuild', { key: rp.key }); const re = await A.wait('buildEdit', 500, e => e.key === rp.key, n1);
  ok(!!re && re.dir === 1, `owner turns the ramp: dir ${re && re.dir}`);
  const n2 = A.count('buildEdit'); await sleep(80); A.send('editBuild', { key: rp.key, mask: 16 }); await sleep(300);
  ok(A.count('buildEdit') === n2, 'a ramp ignores a mask');
}
// ================================================================= 7. reach
{
  await go(A, cxm, 0, wallZ - 2.5);
  await go(A, cxm, 0, wallZ - 14, 12); // 14 m away
  const r = await edit(A, WALL, MASK_WINDOW, 300);
  ok(!r, 'out of reach (> 7.5 m): the edit is refused');
  await go(A, cxm, 0, wallZ - 3, 12);
  const r2e = await edit(A, WALL, MASK_WINDOW);
  ok(!!r2e && r2e.mask === MASK_WINDOW, 'back in reach: the edit works');
}
ok(A.count('correct') + B.count('correct') + C.count('correct') === 0, 'no correct events during the test');
if (process.env.SHOWREJ) note('server rejections: ' + S.state.out.split(String.fromCharCode(10)).filter(l => l.includes('[build] rejected')).join(' | '));
ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
for (const c of cs) c.ws.close();
await sleep(200); S.stop();
finish();
