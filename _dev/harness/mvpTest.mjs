// MVP features verification against real server.js on port 3552:
// Test A: Classic BR mode (mode: 'classic', > 37 tiles, plaza landing, no warn/drop tiles across moving phase)
// Test B: Multi-level elevated builds + stacked ramps (floor@2.9, |ramp@2.9, wall@2.75)
// Test C: editBuild + real doorway raycast pass-through + side pillar block + floor/ramp edits
// Test D: Pickaxe breaks build (harvest kind: 'build' >= 460ms apart -> whit 50 dmg -> unbuild)
// Test E: Ground autoAmmo (hold gun + walk over ground ammo without emitting pickup -> autoAmmo + inv increase)
import { sleep, ok, note, startServer, client, finish } from './lib.mjs';

const PORT = 3552;
const S = startServer(PORT, { BUS_SECONDS: '3', STORM_SPEED: '4', ARC_CHANCE: '0' });

let p1 = null, p2 = null;

async function moveTo(c, tx, ty, tz, stepH = 0.65, stepUp = 0.65, stepDown = 1.8) {
  for (let i = 0; i < 600; i++) {
    const dx = tx - c.pos[0], dy = ty - c.pos[1], dz = tz - c.pos[2];
    const dh = Math.hypot(dx, dz);
    if (dh < 0.02 && Math.abs(dy) < 0.02) break;
    const hStep = dh < 0.02 ? 0 : Math.min(stepH, dh);
    const nx = dh < 0.02 ? tx : c.pos[0] + (dx / dh) * hStep;
    const nz = dh < 0.02 ? tz : c.pos[2] + (dz / dh) * hStep;
    let ny = ty;
    if (dy > 0) ny = c.pos[1] + Math.min(stepUp, dy);
    else if (dy < 0) ny = c.pos[1] - Math.min(stepDown, -dy);
    c.pos = [nx, ny, nz];
    c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: ny > 0.2 ? 7 : 1, slot: 0 });
    await sleep(55);
  }
}

try {
  if (!(await S.ready)) {
    ok(false, 'server boots on ' + PORT);
    finish(1);
  }

  p1 = client(PORT, 'HostP1');
  p2 = client(PORT, 'GuestP2');
  await p1.open;
  const wInit1 = await p1.wait('welcome', 4000);
  p1.send('join', { name: 'HostP1', color: '#ff4f81', char: 'captain' });
  await sleep(150);

  await p2.open;
  await p2.wait('welcome', 4000);
  p2.send('join', { name: 'GuestP2', color: '#3fa9f5', char: 'nova' });
  await sleep(200);

  ok(wInit1 && typeof wInit1.mode === 'string', `initial lobby welcome includes mode (${wInit1 && wInit1.mode})`);

  p1.send('ready', { ready: true });
  p2.send('ready', { ready: true });
  await sleep(250);

  // ==================== TEST A: Classic BR mode ====================
  const tCount0 = p1.count('tiles');
  p1.send('start', { bots: 0, mode: 'classic' });
  const ms = await p1.wait('matchStart', 6000);
  const trs = await p1.wait('tiles', 4000, m => m.reset === true, tCount0);

  const lateA = client(PORT, 'ClassicObs');
  await lateA.open;
  const wClassic = await lateA.wait('welcome', 4000);
  lateA.ws.close();

  ok(!!ms && ms.mode === 'classic', `matchStart includes mode: 'classic' (${ms && ms.mode})`);
  ok(!!wClassic && wClassic.mode === 'classic', `welcome during classic match includes mode: 'classic' (${wClassic && wClassic.mode})`);
  ok(!!trs && trs.add.length > 37 && wClassic.map.tiles.length > 37, `classic tile count expanded (> 37): reset=${trs && trs.add.length}, welcome=${wClassic && wClassic.map.tiles.length}`);

  await p1.wait('phase', 9000, p => p.phase === 'PLAYING');
  p1.send('jump', {});
  p2.send('jump', {});
  const j1 = await p1.wait('jumped', 3000, j => j.id === p1.id);
  const j2 = await p2.wait('jumped', 3000, j => j.id === p2.id);
  p1.pos = j1.p.slice();
  p2.pos = j2.p.slice();

  // Land on plaza (0, 0) and position p2 at (2, 0, 5.5)
  await Promise.all([moveTo(p1, 0, 0, 0), moveTo(p2, 2, 0, 5.5)]);
  ok(Math.hypot(p1.pos[0], p1.pos[2]) < 0.1 && Math.abs(p1.pos[1]) < 0.05 && p1.count('correct') === 0, `p1 landed cleanly on plaza (0, 0) with 0 corrections`);

  // ==================== TEST B: Elevated builds + stacked ramps ====================
  await moveTo(p1, 10, 2.9, 10);
  ok(p1.count('correct') === 0 && Math.abs(p1.pos[1] - 2.9) < 0.05, `p1 moved cleanly to (10, 2.9, 10) without server corrections (${p1.count('correct')})`);

  const b0 = p1.count('build');
  p1.send('build', { kind: 'floor', gx: 2, gz: 2, mat: 'wood', y: 2.9 });
  const bFloor = await p1.wait('build', 2500, b => b.kind === 'floor', b0);
  await sleep(90);

  const b1 = p1.count('build');
  p1.send('build', { kind: 'ramp', gx: 2, gz: 2, dir: 0, mat: 'wood', y: 2.9 });
  const bRamp = await p1.wait('build', 2500, b => b.kind === 'ramp', b1);
  await sleep(90);

  const b2 = p1.count('build');
  p1.send('build', { kind: 'wall', gx: 2, gz: 2, dir: 0, mat: 'wood', y: 2.75 });
  const bWallElev = await p1.wait('build', 2500, b => b.kind === 'wall', b2);

  ok(!!bFloor && bFloor.key === '2,2|floor@2.9' && bFloor.y === 2.9, `elevated floor built: key=${bFloor && bFloor.key}, y=${bFloor && bFloor.y}`);
  ok(!!bRamp && bRamp.key === '2,2|ramp@2.9' && bRamp.y === 2.9, `stacked ramp built: key=${bRamp && bRamp.key}, y=${bRamp && bRamp.y}`);
  ok(!!bWallElev && bWallElev.key.includes('@2.75') && bWallElev.base === 2.75, `elevated wall built: key=${bWallElev && bWallElev.key}, base=${bWallElev && bWallElev.base}`);

  // ==================== TEST C: editBuild + real doorway raycast pass-through ====================
  await moveTo(p1, 2, 0, 2.0);
  const b3 = p1.count('build');
  p1.send('build', { kind: 'wall', gx: 0, gz: 0, dir: 0, mat: 'wood' });
  const bWall = await p1.wait('build', 2500, b => b.key === '0,0,0', b3);
  ok(!!bWall && bWall.key === '0,0,0' && bWall.hp === 150, `solid ground wall placed: key=${bWall && bWall.key}, hp=${bWall && bWall.hp}`);
  const wallKey = bWall.key;

  await sleep(200);
  p1.send('slot', { slot: 0 });
  await sleep(100);

  // Shoot at center (x=2, y=1.1, z=4) vs p2 at (2, 0, 5.5) -> blocked by solid wall
  const wh0 = p1.count('whit'), dm0 = p1.count('dmg');
  p1.send('shoot', { slot: 0, o: [2, 1.1, 2.0], d: [0, 0, 1] });
  const whSolid = await p1.wait('whit', 2500, w => w.key === wallKey, wh0);
  await sleep(200);
  const p2SnapSolid = (p1.seen.snap || []).at(-1).pl.find(r => r[0] === p2.id);
  ok(!!whSolid && whSolid.hp === 130 && p1.count('dmg') === dm0 && p2SnapSolid[8] === 100, `solid wall blocks center shot (whit hp=${whSolid && whSolid.hp}, p2 hp=${p2SnapSolid && p2SnapSolid[8]})`);

  // Edit wall -> doorway (edit: 1)
  const be0 = p1.count('buildEdit');
  p1.send('editBuild', { key: wallKey });
  const beWall = await p1.wait('buildEdit', 2500, e => e.key === wallKey, be0);
  ok(!!beWall && beWall.edit === 1, `editBuild wall -> doorway (edit=${beWall && beWall.edit})`);

  // Shoot through doorway (2, 1.1) -> hits p2 at (2, 0, 5.5)
  await sleep(350);
  const wh1 = p1.count('whit'), dm1 = p1.count('dmg');
  p1.send('shoot', { slot: 0, o: [2, 1.1, 2.0], d: [0, 0, 1] });
  const dDoor = await p1.wait('dmg', 2500, d => d.to === p2.id, dm1);
  await sleep(150);
  ok(!!dDoor && dDoor.amt === 20 && dDoor.hp === 80 && p1.count('whit') === wh1, `shot passes through doorway and hits p2 (amt=${dDoor && dDoor.amt}, hp=${dDoor && dDoor.hp})`);

  // Move to x=0.5 side pillar, shoot (0.5, 1.1) vs p2 at (0.5, 0, 5.5) -> blocked by side pillar
  await Promise.all([moveTo(p1, 0.5, 0, 2.0), moveTo(p2, 0.5, 0, 5.5)]);
  await sleep(350);
  const wh2 = p1.count('whit'), dm2 = p1.count('dmg');
  p1.send('shoot', { slot: 0, o: [0.5, 1.1, 2.0], d: [0, 0, 1] });
  const whPillar = await p1.wait('whit', 2500, w => w.key === wallKey, wh2);
  await sleep(200);
  const p2SnapPillar = (p1.seen.snap || []).at(-1).pl.find(r => r[0] === p2.id);
  ok(!!whPillar && whPillar.hp === 110 && p1.count('dmg') === dm2 && p2SnapPillar[8] === 80, `side pillar blocks shot (whit hp=${whPillar && whPillar.hp}, p2 hp=${p2SnapPillar && p2SnapPillar[8]})`);

  // Edit floor (edit: 1) and ramp (dir increments)
  await moveTo(p1, 8, 0, 8);
  const be1 = p1.count('buildEdit');
  p1.send('editBuild', { key: bFloor.key });
  const beFloor = await p1.wait('buildEdit', 2500, e => e.key === bFloor.key, be1);
  ok(!!beFloor && beFloor.edit === 1, `editBuild floor -> edit=${beFloor && beFloor.edit}`);

  const be2 = p1.count('buildEdit');
  p1.send('editBuild', { key: bRamp.key });
  const beRamp = await p1.wait('buildEdit', 2500, e => e.key === bRamp.key, be2);
  ok(!!beRamp && beRamp.dir === 1, `editBuild ramp -> dir incremented (${beRamp && beRamp.dir})`);

  // ==================== TEST D: Pickaxe breaks build ====================
  await moveTo(p1, 2, 0, 2.5);
  const wh3 = p1.count('whit');
  p1.send('harvest', { kind: 'build', id: wallKey, a: [2, 1.5, 4] });
  const hHit1 = await p1.wait('whit', 2500, w => w.key === wallKey, wh3);
  await sleep(480);

  const wh4 = p1.count('whit');
  p1.send('harvest', { kind: 'build', id: wallKey, a: [2, 1.5, 4] });
  const hHit2 = await p1.wait('whit', 2500, w => w.key === wallKey, wh4);
  await sleep(480);

  const ub0 = p1.count('unbuild');
  p1.send('harvest', { kind: 'build', id: wallKey, a: [2, 1.5, 4] });
  const ubWall = await p1.wait('unbuild', 2500, u => u.key === wallKey, ub0);

  ok(!!hHit1 && hHit1.amt === 50 && hHit1.hp === 60 && !!hHit2 && hHit2.amt === 50 && hHit2.hp === 10, `pickaxe harvest deals 50 dmg per swing (${hHit1 && hHit1.amt}/${hHit1 && hHit1.hp}, ${hHit2 && hHit2.amt}/${hHit2 && hHit2.hp})`);
  ok(!!ubWall && ubWall.key === wallKey, `final pickaxe swing emits unbuild and removes wall (${ubWall && ubWall.key})`);

  // ==================== TEST E: Ground autoAmmo ====================
  const allLoot = new Map();
  for (const it of (ms.loot || [])) allLoot.set(it.id, it);
  for (const it of (p1.seen.lootAdd || [])) allLoot.set(it.id, it);
  const isGone = (id) => (p1.seen.lootGone || []).some(g => g.id === id);

  // Pick up a ground weapon (within current safe radius) so p1 holds a looted gun
  const stNow = (p1.seen.snap || []).at(-1).storm;
  const gGun = [...allLoot.values()]
    .filter(i => i.k === 'weapon' && Math.abs(i.y) < 1 && !isGone(i.id) && Math.hypot(i.x - stNow.x, i.z - stNow.z) < stNow.r - 12)
    .sort((a, b) => Math.hypot(a.x - p1.pos[0], a.z - p1.pos[2]) - Math.hypot(b.x - p1.pos[0], b.z - p1.pos[2]))[0];

  if (gGun) {
    await moveTo(p1, gGun.x, 0, gGun.z);
    await sleep(100);
    const lg0 = p1.count('lootGone');
    p1.send('pickup', { id: gGun.id });
    const pickedGun = await p1.wait('lootGone', 2500, g => g.id === gGun.id, lg0);
    ok(!!pickedGun, `picked up ground gun (${gGun.w}) before autoAmmo test`);
  } else {
    note('no ground weapon found inside safe zone; using starter pistol');
    ok(p1.inv.slots[0] === 'pistol', 'p1 holds starter pistol');
  }

  for (const it of (p1.seen.lootAdd || [])) allLoot.set(it.id, it);
  const targetAmmo = [...allLoot.values()]
    .filter(i => i.k === 'ammo' && Math.abs(i.y) < 1 && !isGone(i.id) && Math.hypot(i.x - p1.pos[0], i.z - p1.pos[2]) > 2.0 && Math.hypot(i.x - stNow.x, i.z - stNow.z) < stNow.r - 12)
    .sort((a, b) => Math.hypot(a.x - p1.pos[0], a.z - p1.pos[2]) - Math.hypot(b.x - p1.pos[0], b.z - p1.pos[2]))[0];

  ok(!!targetAmmo, `found uncollected ground ammo item (${targetAmmo && targetAmmo.w} +${targetAmmo && targetAmmo.amt})`);
  if (targetAmmo) {
    // Intercept p1.send to prove NO 'pickup' event is emitted during the autoAmmo walk
    let pickupEmitted = 0;
    const origSend = p1.send;
    p1.send = (ev, d) => { if (ev === 'pickup') pickupEmitted++; return origSend(ev, d); };

    const ammoBefore = p1.inv.ammo[targetAmmo.w] || 0;
    const aa0 = p1.count('autoAmmo');
    const lg1 = p1.count('lootGone');
    await moveTo(p1, targetAmmo.x, 0, targetAmmo.z);
    const aa = await p1.wait('autoAmmo', 2500, a => a.w === targetAmmo.w, aa0);
    const lgAmmo = await p1.wait('lootGone', 2500, g => g.id === targetAmmo.id, lg1);
    await sleep(150);
    p1.send = origSend;

    const gained = (p1.seen.autoAmmo || []).slice(aa0).filter(a => a.w === targetAmmo.w).reduce((s, a) => s + a.amt, 0);
    const ammoAfter = p1.inv.ammo[targetAmmo.w] || 0;
    ok(pickupEmitted === 0, `no pickup event emitted while walking over ground ammo (${pickupEmitted})`);
    ok(!!aa && aa.w === targetAmmo.w && aa.amt === targetAmmo.amt && !!lgAmmo, `autoAmmo event fired (${aa && aa.w} +${aa && aa.amt})`);
    ok(gained >= targetAmmo.amt && ammoAfter === ammoBefore + gained, `inventory ammo increased automatically (${targetAmmo.w}: ${ammoBefore} -> ${ammoAfter}, autoAmmo +${gained})`);
  }

  // ==================== TEST A cont: verify no warn/drop across moving phase ====================
  await moveTo(p1, 0, 0, 2.0);
  const enteredMove = await p1.wait('snap', 20000, s => s.storm && s.storm.phase >= 1);
  ok(!!enteredMove, `entered storm phase >= 1 (${enteredMove && enteredMove.storm.phase}: ${enteredMove && enteredMove.storm.name})`);
  await sleep(2500);

  const tilesEvs = p1.seen.tiles || [];
  const warnDropEvs = tilesEvs.filter(m => (m.warn && m.warn.length > 0) || (m.drop && m.drop.length > 0));
  const lateMov = client(PORT, 'ClassicMovingObs');
  await lateMov.open;
  const wMov = await lateMov.wait('welcome', 4000);
  lateMov.ws.close();

  const badTiles = (wMov.map.tiles || []).filter(t => t.warnAt > 0 || t.dropAt > 0);
  ok(warnDropEvs.length === 0 && badTiles.length === 0, `Classic BR never emits warn/drop tiles (events=${warnDropEvs.length}, badTiles=${badTiles.length})`);
  ok(p1.count('correct') === 0 && p2.count('correct') === 0, `0 server movement corrections across entire test (p1=${p1.count('correct')}, p2=${p2.count('correct')})`);
  ok(!S.state.err, `server stderr empty${S.state.err ? ': ' + S.state.err.slice(0, 300) : ''}`);
} finally {
  try { if (p1 && p1.ws) p1.ws.close(); } catch (e) { /* ignore */ }
  try { if (p2 && p2.ws) p2.ws.close(); } catch (e) { /* ignore */ }
  S.stop();
  await sleep(150);
}

finish();
