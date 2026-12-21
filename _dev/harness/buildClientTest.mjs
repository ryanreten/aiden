// buildClientTest (round 4, clientA4): the client half of the build-levels contract (FIX_PLAN 'Build levels contract').
// Real game.js; the server is emulated through the socket stub: every `build` the client emits is answered with the broadcast the contract
// describes ({key, kind, hp, by, dir, y, lvl, mat}), keys derived independently here.
// Usage: node --import ./register.mjs buildClientTest.mjs [port]
import * as X from './clientEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, press, release, mouseEvent, ok, note, finish, clock } = X;
const S = A.S, me = S.me, K = S.keys, SB = () => S.world.solidBoxes;
const r2 = (v) => Math.round(v * 100) / 100;

emit('tiles', { now: Date.now(), reset: true, add: [mkTile(0, 0), mkTile(1, 0), mkTile(0, 1), mkTile(1, 1)], warn: [], drop: [], gone: [] });
enterMatch(); advance(200);
S.locked = true; // clicks place pieces (the lock only gates mouse input)

// ---- server emulation (contract): derive key / y from lvl, ignore any client y
const sent = [];
const origEmit = A.socket.emit;
A.socket.emit = (ev, m, ...rest) => {
  if (ev !== 'build') return origEmit.call(A.socket, ev, m, ...rest);
  sent.push(m);
  const lvl = m.kind === 'pad' ? 0 : m.lvl | 0, g = (x) => Math.floor(x);
  let key, y;
  if (m.kind === 'wall') { let gx = g(m.gx), gz = g(m.gz), d = m.dir; if (d === 2) { gz -= 1; d = 0; } else if (d === 3) { gx -= 1; d = 1; } key = `${gx},${gz},${d}@${lvl}`; y = r2(3 * lvl - 0.25); }
  else if (m.kind === 'ramp') { key = `${g(m.gx)},${g(m.gz)}|ramp@${lvl}`; y = r2(3 * lvl - 0.1); }
  else if (m.kind === 'floor') { key = `${g(m.gx)},${g(m.gz)}|floor@${lvl}`; y = r2(3 * lvl - 0.1); }
  else { key = `${g(m.gx)},${g(m.gz)}|pad`; y = 0; }
  echo.push({ key, kind: m.kind, hp: 100, by: S.id, dir: m.dir, y, lvl, base: m.kind === 'wall' ? y : undefined, edit: 0, mat: m.mat });
  return A.socket;
};
const echo = [];
const flush = () => { while (echo.length) emit('build', echo.shift()); };
const MODES = { KeyQ: 'wall', KeyV: 'ramp', KeyC: 'floor', KeyF: 'pad' };
const mode = (code) => { if (S.buildMode === MODES[code]) return; press(code); release(code); }; // select (never toggles off)
const click = () => { mouseEvent('mousedown', { button: 0 }); mouseEvent('mouseup', { button: 0 }); flush(); advance(16); };
const place = (x, y, z, yaw, onG = true) => { me.pos.set(x, y, z); me.vel.set(0, 0, 0); me.onGround = onG; me.sky = null; me.glideT = 0; me.airT = 0; me.yaw = yaw; };
const face = (fx, fz) => Math.atan2(-fx, -fz);
const ghostHex = () => { let hex = null; A.scene.traverse(o => { if (o.visible && o.material && o.material.color && o.parent === A.scene && [0xff4a4a, 0x5cc8ff].includes(o.material.color.getHex()) && o.userData.buildKey === undefined) hex = o.material.color.getHex(); }); return hex; };
// toyT3: the placement ghost is now soft mint (fits) / coral (blocked) from the toy palette instead of blue / pink (game.js ghost colour); the names BLUE / RED stay so every check below is unchanged
// realR3: the ghost is now a clear blue (fits) / red (blocked) again (game.js updateGhost); the names BLUE / RED are unchanged
const BLUE = 0x5cc8ff, RED = 0xff4a4a;
const lvlText = () => document.getElementById('buildLvl').textContent;
const tagText = () => document.getElementById('buildTag').textContent;
const clearBuilds = () => { for (const k of [...S.builds.keys()]) emit('unbuild', { key: k }); };
SB().length = 0;

// ============ 1. level 0: floor / ramp / wall on the ground
mode('KeyC'); place(-1, 0, 2, face(1, 0)); advance(50);
ok(S.buildMode === 'floor' && lvlText() === 'Level 0' && ghostHex() === BLUE, `floor mode on the ground: ghost blue, indicator "${lvlText()}"`);
click();
ok(sent.length === 1 && sent[0].kind === 'floor' && sent[0].lvl === 0 && !('y' in sent[0]) && sent[0].mat === 'wood', `floor message carries lvl 0 and no y: ${JSON.stringify(sent[0])}`);
{
  const rec = S.builds.get('0,0|floor@0');
  ok(!!rec && r2(rec.box[1]) === -0.3 && r2(rec.box[4]) === -0.1 && r2(rec.mesh.position.y) === -0.2, `floor@0: box y [${rec && rec.box[1]}, ${rec && rec.box[4]}], mesh y ${rec && rec.mesh.position.y}`);
}
mode('KeyV'); advance(50); click();
{
  const m = sent[sent.length - 1], rec = S.builds.get('0,0|ramp@0');
  ok(m.kind === 'ramp' && m.lvl === 0 && m.dir === 1 && !('y' in m), `ramp message lvl 0, dir +x: ${JSON.stringify(m)}`);
  ok(!!rec && rec.y === -0.1 && r2(rec.mesh.position.y) === -0.1 && S.ramps.has('0,0,0') && S.rampCells.get('0,0').length === 1, 'ramp@0 registered under S.ramps "0,0,0" at y -0.1');
}
mode('KeyQ'); place(2, 0, 2, face(0, -1)); advance(50); click(); advance(150);
{
  const m = sent[sent.length - 1];
  const rec = [...S.builds.values()].find(b => b.kind === 'wall');
  ok(m.kind === 'wall' && m.lvl === 0 && !!rec, `wall message lvl 0: ${JSON.stringify(m)}`);
  ok(rec && rec.key.endsWith('@0') && r2(rec.box[1]) === -0.25 && r2(rec.box[4]) === 2.95, `wall@0 box ${rec && rec.box.map(r2)}: y0 -0.25, top 2.95 (3.2 m)`);
  ok(rec && Math.abs(rec.mesh.scale.y - 3.2 / 3) < 1e-9 && Math.abs(rec.mesh.position.y - (-0.25 + 1.6)) < 1e-9, `wall mesh scaled in y by 3.2/3 (${rec && rec.mesh.scale.y.toFixed(4)}) and centred at y ${rec && rec.mesh.position.y.toFixed(3)}`);
}

// ============ 2. pop-in animation (0.7 -> 1 over 120 ms, no per-frame allocation)
{
  const wall = [...S.builds.values()].find(b => b.kind === 'wall');
  S.popping.length = 0;
  emit('build', { key: '5,5|floor@0', kind: 'floor', hp: 100, mat: 'wood', lvl: 0 });
  const f = S.builds.get('5,5|floor@0'); const arr = S.popping, sc = f.mesh.scale;
  ok(f.mesh.scale.x === 0.7 && S.popping.length === 1, `a live build starts at scale 0.7 (${f.mesh.scale.x})`);
  advance(50); const mid = f.mesh.scale.x;
  ok(mid > 0.7 && mid < 1, `mid-pop scale between 0.7 and 1 (${mid.toFixed(3)})`);
  advance(100);
  ok(f.mesh.scale.x === 1 && f.mesh.scale.y === 1 && S.popping.length === 0 && S.popping === arr && f.mesh.scale === sc, 'after 120 ms the piece is at scale 1, the pop list is empty and no new array / vector was created');
  emit('build', { key: '6,5,0@0', kind: 'wall', hp: 100, mat: 'wood', lvl: 0 });
  const w = S.builds.get('6,5,0@0'); advance(200);
  ok(Math.abs(w.mesh.scale.y - 3.2 / 3) < 1e-9 && w.mesh.scale.x === 1, 'a popped wall ends at its base scale (1, 3.2/3, 1)');
  emit('unbuild', { key: '5,5|floor@0' }); emit('unbuild', { key: '6,5,0@0' });
  emit('build', { key: '7,7|floor@0', kind: 'floor', lvl: 0 }); emit('unbuild', { key: '7,7|floor@0' }); advance(50);
  ok(S.popping.length === 0 && !S.builds.has('7,7|floor@0'), 'removing a piece mid-pop leaves nothing behind');
  const late = S.builds.size; void late; void wall;
}
clearBuilds(); advance(50);

// ============ 3. walk up a ramp onto a floor at level 1, build the floor / wall / next ramp from the right levels
// ramp@0 in cell (0,0) rising +x (x 0..4); the player starts at x -1 and holds W
place(-1, 0, 2, face(1, 0)); S.buildMat = 'wood'; S.inv.mats = 999;
mode('KeyV'); advance(50); click();
ok(S.builds.has('0,0|ramp@0') && S.ramps.has('0,0,0'), 'ramp@0 built in front of the player (+x)');
K.KeyW = true; let guard = 0; while (me.pos.y < 2.35 && guard++ < 400) advance(16.7);
K.KeyW = false; advance(50);
ok(me.onGround && me.pos.y >= 2.3 && me.pos.x < 4.2, `walked up the ramp (x ${me.pos.x.toFixed(2)}, y ${me.pos.y.toFixed(2)})`);
mode('KeyC'); advance(50);
ok(lvlText() === 'Level 1' && ghostHex() === BLUE, `standing at the top of the ramp the floor ghost is blue and says "${lvlText()}"`);
click();
ok(sent[sent.length - 1].kind === 'floor' && sent[sent.length - 1].lvl === 1 && S.builds.has('1,0|floor@1'), `floor placed at level 1 beside the ramp end: ${JSON.stringify(sent[sent.length - 1])}`);
{
  const rec = S.builds.get('1,0|floor@1');
  ok(rec && r2(rec.box[1]) === 2.7 && r2(rec.box[4]) === 2.9, `floor@1 box y [${rec && r2(rec.box[1])}, ${rec && r2(rec.box[4])}]`);
}
K.KeyW = true; advance(450); K.KeyW = false; advance(100);
ok(me.onGround && Math.abs(me.pos.y - 2.9) < 0.02 && me.pos.x > 4.5, `walked off the ramp onto the level-1 floor (x ${me.pos.x.toFixed(2)}, y ${me.pos.y.toFixed(3)})`);

// wall at level 1 in front (+z) of the player standing on the floor
place(5.5, 2.9, 2, face(0, 1)); mode('KeyQ'); advance(50);
ok(lvlText() === 'Level 1' && ghostHex() === BLUE && /Wall/.test(tagText()), `wall ghost on the level-1 floor: blue, "${lvlText()}", tag "${tagText()}"`);
click();
{
  const m = sent[sent.length - 1], rec = S.builds.get('1,0,0@1');
  ok(m.kind === 'wall' && m.lvl === 1 && !('y' in m) && !!rec, `wall at level 1 sent as lvl 1 and built as key 1,0,0@1`);
  ok(rec && r2(rec.box[1]) === 2.75 && r2(rec.box[4]) === 5.95, `wall@1 box y [${rec && r2(rec.box[1])}, ${rec && r2(rec.box[4])}] (2.75 .. 5.95)`);
  // you cannot walk through it
  place(5.5, 2.9, 2.5, face(0, 1)); K.KeyW = true; advance(900); K.KeyW = false;
  ok(me.pos.z < 3.5 && Math.abs(me.pos.y - 2.9) < 0.02, `the level-1 wall stops the player on the floor (z ${me.pos.z.toFixed(2)})`);
  // ... and its top is walkable: drop onto it from above
  place(5.5, 8, 4.0, 0, false); advance(1200);
  ok(me.onGround && Math.abs(me.pos.y - 5.95) < 0.02, `a player dropped over the wall lands on its top at y 5.95 (y ${me.pos.y.toFixed(3)})`);
}

// ramp at level 1 from the floor (chains to level 2), then climb it and build the next ramp from its top
place(5.5, 2.9, 2, face(1, 0)); mode('KeyV'); advance(50); click();
{
  const m = sent[sent.length - 1];
  ok(m.kind === 'ramp' && m.lvl === 1 && S.builds.has('2,0|ramp@1') && S.ramps.has('2,0,1'), `ramp from the level-1 floor: lvl 1, key 2,0|ramp@1 (${JSON.stringify(m)})`);
  const rec = S.builds.get('2,0|ramp@1');
  ok(rec && rec.y === 2.9 && r2(rec.mesh.position.y) === 2.9, 'ramp@1 base y 2.9 (meets the level-1 floor top)');
}
place(5.5, 2.9, 2, face(1, 0)); K.KeyW = true; guard = 0; while (me.pos.y < 5.35 && guard++ < 700) advance(16.7);
K.KeyW = false; advance(50);
ok(me.onGround && me.pos.y >= 5.3 && me.pos.x > 8 && me.pos.x < 12.2, `climbed ramp@1 (x ${me.pos.x.toFixed(2)}, y ${me.pos.y.toFixed(2)})`);
mode('KeyV'); advance(50);
ok(lvlText() === 'Level 2' && ghostHex() === BLUE, `at the top of ramp@1 the next ramp is "${lvlText()}" and blue`);
click();
{
  const m = sent[sent.length - 1];
  ok(m.kind === 'ramp' && m.lvl === 2 && S.builds.has('3,0|ramp@2') && S.ramps.has('3,0,2'), `ramp chained to level 2: ${JSON.stringify(m)}`);
  K.KeyW = true; guard = 0; while (me.pos.y < 8.5 && guard++ < 700) advance(16.7); K.KeyW = false; advance(50);
  ok(me.onGround && me.pos.y >= 8.5, `climbed the chained level-2 ramp (y ${me.pos.y.toFixed(2)}, x ${me.pos.x.toFixed(2)})`);
}
clearBuilds(); advance(50);
ok(S.ramps.size === 0 && S.rampCells.size === 0 && S.builds.size === 0, 'removing every piece empties S.builds, S.ramps and S.rampCells');

// ============ 4. towers: several levels in ONE cell
for (const key of ['3,3|floor@1', '3,3|floor@2', '3,3|floor@3', '4,3|ramp@0', '4,3|ramp@1', '4,3|ramp@2', '3,3,0@1', '3,3,0@2']) {
  const kind = key.includes('floor') ? 'floor' : key.includes('ramp') ? 'ramp' : 'wall';
  emit('build', { key, kind, hp: 100, mat: 'stone', dir: 1 });
}
advance(300);
ok(S.builds.size === 8 && S.ramps.size === 3 && S.rampCells.get('4,3').length === 3 && ['4,3,0', '4,3,1', '4,3,2'].every(k => S.ramps.has(k)), `a ramp tower cell holds 3 ramps (keys ${[...S.ramps.keys()].join(' ')}) and 8 pieces in all`);
{
  const ys = [...S.ramps.values()].map(r => r.y).sort((a, b) => a - b);
  ok(ys.join() === '-0.1,2.9,5.9', `tower ramps sit at y ${ys.join(', ')}`);
  const f3 = S.builds.get('3,3|floor@3');
  ok(r2(f3.box[4]) === 8.9 && r2(S.builds.get('3,3|floor@2').box[4]) === 5.9, 'tower floors: level 2 top 5.9, level 3 top 8.9');
  place(14, 12, 14, 0, false); advance(1200);
  ok(me.onGround && Math.abs(me.pos.y - 8.9) < 0.02, `a player dropped on the 3-level tower lands on the top floor (y ${me.pos.y.toFixed(3)})`);
  // the ground-level ramp is walkable although ramps of level 1 and 2 stack above it in the same cell
  K.KeyW = false; place(14.5, 0, 14, face(1, 0)); K.KeyW = true; advance(500); K.KeyW = false;
  ok(me.pos.y > 0.4 && me.pos.y < 2.0 && me.pos.x > 16.1, `ramp@0 in a stacked cell is climbed from the ground (x ${me.pos.x.toFixed(2)}, y ${me.pos.y.toFixed(2)})`);
}
clearBuilds(); advance(50);

// ============ 5. key parsing: broadcasts that only carry the key (late-join list) and legacy decimals
emit('build', { key: '3,2,1@2', kind: 'wall', hp: 100, mat: 'metal' });
emit('build', { key: '-2,4|ramp@3', kind: 'ramp', dir: 2, mat: 'wood' });
emit('build', { key: '1,1|floor@4', kind: 'floor', mat: 'stone', y: 99 }); // a client y is ignored
emit('build', { key: '2,2|pad', kind: 'pad', mat: 'wood' });
{
  const w = S.builds.get('3,2,1@2'), r = S.builds.get('-2,4|ramp@3'), f = S.builds.get('1,1|floor@4'), p = S.builds.get('2,2|pad');
  ok(w && w.lvl === 2 && r2(w.box[1]) === 5.75 && w.d === 1 && w.mat === 'metal', `key 3,2,1@2 parses to a level-2 wall (y0 ${w && r2(w.box[1])}, d ${w && w.d})`);
  ok(r && r.lvl === 3 && r.y === 8.9 && S.ramps.has('-2,4,3') && r.dir === 2, `key -2,4|ramp@3 parses to level 3 (y ${r && r.y}), S.ramps key -2,4,3`);
  ok(f && f.lvl === 4 && f.y === 11.9 && r2(f.mesh.position.y) === 11.8, `key 1,1|floor@4 -> floor top ${f && f.y} (a message y of 99 is ignored)`);
  ok(p && p.kind === 'pad' && S.pads.length === 1, 'a pad stays a level-0 piece');
}
emit('build', { key: '0,0|floor@2', kind: 'floor', lvl: 2, y: 5.9 }); // duplicate-free re-adds are ignored
emit('build', { key: '0,0|floor@2', kind: 'floor', lvl: 2, y: 5.9 });
ok(S.builds.size === 5, 'a second broadcast of the same key is ignored');
clearBuilds(); advance(50);

// ============ 6. ghost colours: red / blue for the right reasons
SB().length = 0; S.inv.mats = 999; S.buildMat = 'wood';
mode('KeyQ'); place(0, 0, 0, face(0, -1)); advance(50);
ok(ghostHex() === BLUE && tagText().includes('click to place'), 'free, enough wood, tile below: blue');
S.inv.mats = 5; advance(50);
ok(ghostHex() === RED && /not enough/i.test(tagText()), `not enough materials: red ("${tagText()}")`);
S.inv.mats = 999; advance(50);
SB().push([-12, 0, -12, 12, 3, -1, -1]); advance(50);
ok(ghostHex() === RED && /in the way/.test(tagText()), `overlapping a solid: red ("${tagText()}")`);
SB().length = 0; advance(50);
ok(ghostHex() === BLUE, 'solid removed: blue again');
// a low box (kerb, 0.3 m) does not block (server ignores solids whose top is <= 0.35 above the base)
SB().push([-12, 0, -12, 12, 0.08, -1, -1]); advance(50);
ok(ghostHex() === BLUE, 'a 0.08 m kerb under the wall does not block (server rule: solid tops <= base + 0.35 are ignored)');
SB().length = 0;
// occupied
click(); advance(50);
ok(ghostHex() === RED && /already built/.test(tagText()), `the same wall again: red ("${tagText()}")`);
// level 0 off the tile: red; level 1 over the void: blue (bridging)
clearBuilds(); advance(50);
place(-11, 0, 0, face(-1, 0)); advance(50); // wall 1+ m ahead (west) -> x = -12 line, its cell lies on the void side
const offTile = ghostHex(), offText = tagText();
ok(offTile === RED && /arena tile/.test(offText), `level 0 with no tile under the cell: red ("${offText}")`);
emit('build', { key: '-4,0|floor@1', kind: 'floor', lvl: 1, mat: 'wood' }); advance(200);
place(-13, 2.9, 2, face(-1, 0)); advance(100);
ok(ghostHex() === BLUE && lvlText() === 'Level 1', `level 1 over the void: blue, "${lvlText()}" (no tile needed)`);
// spurious blocks: standing in the doorway of your own wall, a wall one cell away is placeable
{
  clearBuilds(); advance(30);
  emit('build', { key: '0,0,0@0', kind: 'wall', hp: 100, mat: 'wood', edit: 1 }); emit('buildEdit', { key: '0,0,0@0', edit: 1, dir: 0 });
  place(2, 0, 4, face(0, -1)); advance(50);
  const inDoor = ghostHex();
  place(2, 0, 4, face(0, 1)); advance(50);
  const behind = ghostHex();
  place(1.4, 0, 4.1, face(1, 0)); advance(50); // standing right next to the wall line, facing along it
  const along = ghostHex();
  ok(inDoor === BLUE && behind === BLUE && along === BLUE, `standing in the doorway of your own wall never blocks a wall one cell away (door ${inDoor === BLUE}, behind ${behind === BLUE}, along ${along === BLUE})`);
}
// a body inside the wall volume blocks (another player), a body next to it does not (remote players come in through real snapshot rows)
{
  clearBuilds(); advance(30);
  const snap = (x, z) => emit('snap', { alive: 2, phase: 'PLAYING', now: Date.now(), pl: [['bot1', x, 0, z, 0, 0, 0, 0, 100, 0, 1, 0, 0, 0, 'ar']] });
  place(0, 0, 0, face(0, -1)); advance(50); const free = ghostHex();
  snap(2, -4); advance(600); const blockedByPlayer = ghostHex();
  snap(2, -6.5); advance(600); const nextTo = ghostHex();
  ok(free === BLUE && blockedByPlayer === RED && nextTo === BLUE, `another player standing in the wall line turns it red (${blockedByPlayer === RED}), one cell away does not (${nextTo === BLUE})`);
  emit('snap', { alive: 1, phase: 'PLAYING', now: Date.now(), pl: [['bot1', 2, 0, -6.5, 0, 0, 0, 0, 100, 0, 0, 0, 0, 0, 'ar']] }); advance(300); // dead: no longer blocks
}
clearBuilds(); advance(30);

// ============ 7. unbuild / buildEdit still work on level pieces
emit('build', { key: '4,4,0@1', kind: 'wall', hp: 100, mat: 'wood' });
emit('buildEdit', { key: '4,4,0@1', edit: 1, dir: 0 });
{
  const w = S.builds.get('4,4,0@1');
  ok(w && w.edit === 1 && w.boxes.length === 3 && r2(w.boxes[2][4]) === 5.95 && r2(w.boxes[2][1]) === 5.0, `doorway edit on a level-1 wall: lintel y [${w && r2(w.boxes[2][1])}, ${w && r2(w.boxes[2][4])}]`);
}
emit('buildEdit', { key: '4,4,0@1', edit: 2, dir: 0 });
ok(S.builds.get('4,4,0@1').boxes.length === 4, 'window edit: 4 boxes');
clearBuilds();
A.socket.emit = origEmit;
S.locked = false; S.buildMode = null; S.inv = null;
finish();
