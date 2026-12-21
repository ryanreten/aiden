// editClientTest (style6 Z3): the client half of build editing, with the real game.js + visuals.js + r3build.js.
// G on your own wall / floor opens the 3x3 grid (HUD tag + overlay), crosshair -> tile picking, click / drag toggles tiles, presets, confirm / cancel / hold-G, revert when the server never answers,
// geometry variant per mask, collision boxes per mask (door walk-through, window blocks), game.js boxes == server.js boxes for every mask, hit markers + damage numbers.
// Usage: node --import ./register.mjs editClientTest.mjs [port]      (default port 3741; 3754 in the suite)
import fs from 'node:fs';
import * as X from './clientEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, press, release, mouseEvent, ok, note, finish, PROJECT, clock } = X;
const S = A.S, me = S.me, K = S.keys;
const V = await import('file:///' + PROJECT + '/public/visuals.js'); // the same module instance game.js uses
const { sfx } = await import('file:///' + PROJECT + '/public/sfx.js');
const r2 = (v) => Math.round(v * 100) / 100;
const el = (id) => document.getElementById(id);

emit('tiles', { now: Date.now(), reset: true, add: [mkTile(0, 0), mkTile(1, 0), mkTile(0, 1), mkTile(1, 1)], warn: [], drop: [], gone: [] });
enterMatch(); advance(200);
S.locked = true;
const sent = [];
const origEmit = A.socket.emit;
A.socket.emit = (ev, m, ...rest) => { if (ev === 'editBuild' || ev === 'build') { sent.push({ ev, m, t: clock.t }); return A.socket; } return origEmit.call(A.socket, ev, m, ...rest); };
const edits = () => sent.filter(x => x.ev === 'editBuild').map(x => x.m);
const place = (x, y, z, yaw, pitch = -0.1) => { me.pos.set(x, y, z); me.vel.set(0, 0, 0); me.onGround = true; me.sky = null; me.glideT = 0; me.airT = 0; me.yaw = yaw; me.pitch = pitch; };
const clearBuilds = () => { for (const k of [...S.builds.keys()]) emit('unbuild', { key: k }); };
const API = S.editApi;
ok(!!API && typeof API.pick === 'function', 'S.editApi test handle exists');

// camera forward ray (= the crosshair) vs a piece, computed here independently of game.js: which tile (0..8) does it hit?
const fwd = A.camera.position.clone();
function expectTile(rec) {
  const o = A.camera.position, d = A.camera.getWorldDirection(fwd.set(0, 0, 0));
  let u, v, t;
  if (rec.kind === 'wall') {
    if (rec.d === 0) { t = ((rec.gz + 1) * 4 - o.z) / d.z; u = (o.x + d.x * t - rec.gx * 4) / 4 * 3; } else { t = ((rec.gx + 1) * 4 - o.x) / d.x; u = (o.z + d.z * t - rec.gz * 4) / 4 * 3; }
    v = (o.y + d.y * t - rec.base) / 3.2 * 3;
  } else { t = (rec.y - o.y) / d.y; u = (o.x + d.x * t - rec.gx * 4) / 4 * 3; v = (o.z + d.z * t - rec.gz * 4) / 4 * 3; }
  const c = Math.floor(u), r = Math.floor(v);
  return t > 0 && c >= 0 && c < 3 && r >= 0 && r < 3 ? r * 3 + c : -1;
}
// steer the crosshair onto world point T (iterates: the camera follows the player's yaw / pitch with a little smoothing)
function aimAt(T) {
  for (let i = 0; i < 12; i++) {
    advance(70);
    const o = A.camera.position, d = A.camera.getWorldDirection(fwd.set(0, 0, 0));
    const dx = T.x - o.x, dy = T.y - o.y, dz = T.z - o.z, L = Math.hypot(dx, dy, dz);
    const wantYaw = Math.atan2(-dx, -dz), wantPitch = Math.asin(dy / L), haveYaw = Math.atan2(-d.x, -d.z), havePitch = Math.asin(d.y);
    let dyaw = wantYaw - haveYaw; while (dyaw > Math.PI) dyaw -= 2 * Math.PI; while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
    const dp = wantPitch - havePitch;
    if (Math.abs(dyaw) < 0.002 && Math.abs(dp) < 0.002) break;
    me.yaw += dyaw; me.pitch += dp;
  }
  advance(50);
}
const P3 = (x, y, z) => ({ x, y, z });
// world point of tile i on a wall / floor (centre of the tile)
const tilePoint = (rec, i) => {
  const c = i % 3, r = (i / 3) | 0, tw = 4 / 3;
  if (rec.kind === 'wall') { const th = 3.2 / 3, v = rec.base + (r + 0.5) * th, u = (c + 0.5) * tw; return rec.d === 0 ? P3(rec.gx * 4 + u, v, (rec.gz + 1) * 4) : P3((rec.gx + 1) * 4, v, rec.gz * 4 + u); }
  return P3(rec.gx * 4 + (c + 0.5) * tw, rec.y, rec.gz * 4 + (r + 0.5) * tw);
};
const overlayShown = () => { let on = false; A.scene.traverse(o => { if (o.renderOrder === 998 && o.isGroup && o.visible) on = true; }); return on; };
const tagTxt = () => el('editTag').textContent, tagHidden = () => el('editTag').classList.contains('hidden');
const geoOf = (rec) => rec.mesh.geometry;
// do any vertices of geometry g (mesh space, wall 4 x 3) lie strictly inside the cut tile (c, r)?
function vertsInTile(g, c, r) {
  const pos = g.attributes.position, tw = 4 / 3, x0 = -2 + c * tw, x1 = x0 + tw, y0 = -1.5 + r, y1 = y0 + 1, e = 0.02;
  let n = 0; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); if (x > x0 + e && x < x1 - e && y > y0 + e && y < y1 - e) n++; }
  return n;
}
function srvBoxes() { // server.js's own helper functions, evaluated from its source
  const src = fs.readFileSync(PROJECT + '/server.js', 'utf8'), a = src.indexOf('const EDIT_ALL = 511'), e = src.indexOf('function botDefensiveWall');
  const body = src.slice(a, e);
  const GRID = 4, WALL_H = 3.2, r2f = (v) => Math.round(v * 100) / 100;
  const wallBox = (gx, gz, d, base = -0.25) => d === 0 ? [gx * 4, base, (gz + 1) * 4 - 0.125, gx * 4 + 4, r2f(base + WALL_H), (gz + 1) * 4 + 0.125] : [(gx + 1) * 4 - 0.125, base, gz * 4, (gx + 1) * 4 + 0.125, r2f(base + WALL_H), gz * 4 + 4];
  return new Function('GRID', 'WALL_H', 'r2', 'wallBox', body + '\nreturn { validEditMask, maskRects, wallMaskBoxes, floorMaskBoxes };')(GRID, WALL_H, r2f, wallBox);
}

// ============ 1. a wall of mine: aim, G, grid + HUD
const WK = '0,0,0@0';
emit('build', { key: WK, kind: 'wall', hp: 150, by: S.id, y: -0.25, lvl: 0, base: -0.25, edit: 0, mask: 0, mat: 'wood' }); advance(200);
const wall = S.builds.get(WK);
ok(!!wall && wall.mask === 0 && wall.by === S.id, 'my wall is registered with by + mask 0');
place(2, 0, 0.6, Math.PI); advance(100);
aimAt(tilePoint(wall, 4));
ok(expectTile(wall) === 4 && API.pick(wall) === 4, `the crosshair is on the middle tile (expected ${expectTile(wall)}, picked ${API.pick(wall)})`);
ok(el('prompt') && /Press G to edit this wall/.test(el('promptText').textContent), `prompt: "${el('promptText').textContent}"`);
press('KeyG'); release('KeyG'); advance(50);
ok(!!S.edit && S.edit.key === WK && S.edit.cut === 0, 'G opens edit mode on my wall');
ok(overlayShown() && !tagHidden() && /EDIT WALL/.test(tagTxt()) && /G confirm/.test(tagTxt()), `tile grid overlay + HUD tag: "${tagTxt()}"`);
ok(S.buildMode === null && !S.pick, 'edit mode leaves build / pickaxe mode');

// ============ 2. tile picking = the crosshair; every tile reachable and consistent
{
  let allOk = true, seen = new Set();
  for (let i = 0; i < 9; i++) {
    aimAt(tilePoint(wall, i));
    const p = API.pick(wall), e = expectTile(wall);
    seen.add(p);
    if (p !== i || e !== i) { allOk = false; note(`tile ${i}: picked ${p}, expected ${e}`); }
  }
  ok(allOk && seen.size === 9, 'aiming at each of the 9 tile centres picks exactly that tile (row 0 = bottom, col 0 = low x)');
  aimAt(P3(10, 1.5, 4)); // beside the wall
  ok(API.pick(wall) === -1, 'aiming outside the wall picks nothing');
}

// ============ 3. click toggles, drag paints, presets, clear
{
  aimAt(tilePoint(wall, 4));
  mouseEvent('mousedown', { button: 0 }); mouseEvent('mouseup', { button: 0 }); advance(30);
  ok(S.edit.cut === 16, `click on the middle tile cuts it (mask ${S.edit.cut})`);
  ok(geoOf(wall) === V.getBuildGeo('wall', 0, 'wood', 16) && geoOf(wall) !== V.getBuildGeo('wall', 0, 'wood', 0), 'the wall previews the window geometry variant (cached, shared)');
  ok(vertsInTile(geoOf(wall), 1, 1) === 0 && vertsInTile(V.getBuildGeo('wall', 0, 'wood', 0), 1, 1) > 0, 'window geometry: no vertices inside the cut tile (the plain wall has some)');
  aimAt(tilePoint(wall, 4));
  mouseEvent('mousedown', { button: 0 }); mouseEvent('mouseup', { button: 0 }); advance(30);
  ok(S.edit.cut === 0 && geoOf(wall) === V.getBuildGeo('wall', 0, 'wood', 0), 'clicking a cut tile puts it back (mask 0, plain geometry)');
  // drag across the bottom row: mousedown on tile 0, sweep to 1 then 2 while the button is held
  aimAt(tilePoint(wall, 0)); mouseEvent('mousedown', { button: 0 }); S.mouseDown = true; advance(40);
  aimAt(tilePoint(wall, 1)); advance(40); aimAt(tilePoint(wall, 2)); advance(40);
  mouseEvent('mouseup', { button: 0 }); S.mouseDown = false; advance(40);
  ok(S.edit.cut === 7, `dragging over tiles 0, 1, 2 cuts the whole bottom row (mask ${S.edit.cut})`);
  // painting stops when the button is up
  aimAt(tilePoint(wall, 5)); advance(60);
  ok(S.edit.cut === 7, 'moving the crosshair with the button up changes nothing');
  // a drag that starts on a CUT tile erases
  aimAt(tilePoint(wall, 2)); mouseEvent('mousedown', { button: 0 }); S.mouseDown = true; advance(40); aimAt(tilePoint(wall, 1)); advance(40); mouseEvent('mouseup', { button: 0 }); S.mouseDown = false; advance(40);
  ok(S.edit.cut === 1, `a drag that starts on a cut tile erases (mask ${S.edit.cut})`);
  press('Digit1'); release('Digit1'); ok(S.edit.cut === 16, 'key 1 = window (middle tile)');
  press('Digit1'); release('Digit1'); ok(S.edit.cut === 0, 'key 1 again clears it');
  press('Digit2'); release('Digit2'); ok(S.edit.cut === 18, 'key 2 = door (bottom-middle 2 tiles)');
  press('Digit3'); release('Digit3'); ok(S.edit.cut === 23, 'key 3 = arch (bottom row + middle tile above the centre)');
  press('KeyR'); release('KeyR'); ok(S.edit.cut === 0, 'R clears the grid');
  press('Digit2'); release('Digit2'); mouseEvent('mousedown', { button: 2 }); mouseEvent('mouseup', { button: 2 }); ok(S.edit.cut === 0 && !S.adsHeld, 'right-click clears the grid (and does not aim down sights)');
  ok(S.fireQueued !== true && S.buildMode === null, 'clicks in edit mode never fire or build');
}

// ============ 4. cancel: nothing sent, geometry back
{
  press('Digit1'); release('Digit1');
  const n0 = edits().length;
  press('Escape'); release('Escape'); advance(30);
  ok(S.edit === null && edits().length === n0 && geoOf(wall) === V.getBuildGeo('wall', 0, 'wood', 0) && !overlayShown() && tagHidden(), 'Esc cancels: no message, plain geometry back, grid + tag hidden');
  // another build key also cancels
  aimAt(tilePoint(wall, 4)); press('KeyG'); release('KeyG'); advance(30); press('Digit3'); release('Digit3');
  press('KeyQ'); release('KeyQ'); advance(30);
  ok(S.edit === null && S.buildMode === 'wall' && edits().length === n0 && geoOf(wall) === V.getBuildGeo('wall', 0, 'wood', 0), 'Q while editing cancels the edit and enters wall build mode');
  press('KeyQ'); release('KeyQ'); advance(30); // leave build mode
}

// ============ 5. confirm with G: message, preview stays, server echo sets boxes
{
  aimAt(tilePoint(wall, 4)); press('KeyG'); release('KeyG'); advance(30);
  press('Digit2'); release('Digit2'); advance(30);
  const n0 = edits().length;
  press('KeyG'); release('KeyG'); advance(30);
  const m = edits()[n0];
  ok(edits().length === n0 + 1 && m.key === WK && m.mask === 18 && S.edit === null && !overlayShown() && tagHidden(), `second G confirms: editBuild ${JSON.stringify(m)}`);
  ok(geoOf(wall) === V.getBuildGeo('wall', 0, 'wood', 18), 'the door preview stays until the server answers');
  emit('buildEdit', { key: WK, edit: 0, mask: 18, dir: 0, by: S.id }); advance(50);
  ok(wall.mask === 18 && wall.boxes.length === 3, `server echo: mask 18, ${wall.boxes.length} collision boxes (two jambs + lintel)`);
  const lint = wall.boxes.find(b => b[1] > 1); ok(!!lint && r2(lint[1]) === 1.88 && r2(lint[4]) === 2.95, `lintel box y [${lint && lint[1]}, ${lint && lint[4]}]`);
  ok(geoOf(wall) === V.getBuildGeo('wall', 0, 'wood', 18) && S.editPend === null, 'echo keeps the door geometry and clears the pending state');
}

// ============ 6. walking: through the door, not through the window / solid wall
async function walkThrough(label, expectPass) {
  place(2, 0, 1.2, Math.PI, 0); K.KeyW = true; advance(1400); K.KeyW = false; advance(100);
  const passed = me.pos.z > 4.4;
  ok(passed === expectPass, `${label}: walking forward ${expectPass ? 'goes through' : 'is stopped by'} the wall (z ${me.pos.z.toFixed(2)})`);
}
await walkThrough('door (mask 18)', true);
emit('buildEdit', { key: WK, edit: 0, mask: 16, dir: 0, by: 'someone' }); advance(50);
await walkThrough('window (mask 16)', false);
{ // looking through the window hole (the mesh ray misses it) must still find my wall: G opens the grid again, so an edit can be changed
  place(2, 0, 0.6, Math.PI); advance(100); aimAt(tilePoint(wall, 4));
  ok(/Press G to edit this wall/.test(el('promptText').textContent), 'aiming through the cut window tile still offers "Press G to edit"');
  press('KeyG'); release('KeyG'); advance(30);
  ok(!!S.edit && S.edit.key === WK && S.edit.cut === 16, 'G with the crosshair in the window hole re-opens the grid with the current mask (16)');
  press('Escape'); release('Escape'); advance(30);
  ok(S.edit === null, 'closed again');
}
emit('buildEdit', { key: WK, edit: 0, mask: 0, dir: 0, by: 'someone' }); advance(50);
await walkThrough('solid wall (mask 0)', false);
emit('buildEdit', { key: WK, edit: 0, mask: 23, dir: 0, by: 'someone' }); advance(50);
await walkThrough('arch (mask 23)', true);
ok(wall.boxes.length === 3, `arch: ${wall.boxes.length} boxes (two side blocks above the 1 m low openings + the top row)`);
emit('buildEdit', { key: WK, edit: 0, mask: 0, dir: 0, by: 'someone' }); advance(50);

// ============ 7. hold G, click, release = confirm; the server never answers -> revert
{
  place(2, 0, 0.6, Math.PI); advance(100); aimAt(tilePoint(wall, 4));
  const n0 = edits().length;
  press('KeyG'); advance(450); // held past the tap threshold
  press('Digit1'); release('Digit1'); advance(30);
  release('KeyG'); advance(30);
  ok(edits().length === n0 + 1 && edits()[n0].mask === 16 && S.edit === null, 'hold G, pick the window, release G: confirmed');
  ok(geoOf(wall) === V.getBuildGeo('wall', 0, 'wood', 16), 'preview shown while waiting');
  advance(1000);
  ok(geoOf(wall) === V.getBuildGeo('wall', 0, 'wood', 0) && wall.mask === 0 && S.editPend === null, 'no answer from the server within 0.9 s: the piece goes back to what it was');
  // a quick tap (< 380 ms) only opens the grid
  press('KeyG'); advance(100); release('KeyG'); advance(30);
  ok(!!S.edit, 'a quick tap of G keeps the grid open');
  press('KeyG'); release('KeyG'); advance(30);
  ok(S.edit === null && edits().length === n0 + 1, 'confirming an unchanged grid sends nothing');
}

// ============ 8. every tile cut is refused; not my piece; out of reach
{
  aimAt(tilePoint(wall, 4)); press('KeyG'); release('KeyG'); advance(30);
  for (let i = 0; i < 9; i++) { S.edit.paint = 'cut'; API.setCut(S.edit.cut | (1 << i)); }
  const n0 = edits().length;
  press('KeyG'); release('KeyG'); advance(30);
  ok(!!S.edit && S.edit.cut === 511 && edits().length === n0, 'all nine tiles cut: confirm is refused (grid stays open, nothing sent)');
  ok(geoOf(wall).attributes.position.count === 0, 'the all-cut preview is an empty geometry (no crash)');
  press('KeyR'); release('KeyR'); press('Escape'); release('Escape'); advance(30);
  ok(S.edit === null && geoOf(wall) === V.getBuildGeo('wall', 0, 'wood', 0), 'cancelled again');
  // someone else's wall
  const OK2 = '1,0,0@0';
  emit('build', { key: OK2, kind: 'wall', hp: 150, by: 'other-player', y: -0.25, lvl: 0, base: -0.25, edit: 0, mask: 0, mat: 'wood' }); advance(100);
  const other = S.builds.get(OK2);
  place(6, 0, 0.6, Math.PI); advance(100); aimAt(tilePoint(other, 4));
  ok(!/Press G/.test(el('promptText').textContent), `no edit prompt on someone else's wall ("${el('promptText').textContent}")`);
  press('KeyG'); release('KeyG'); advance(30);
  ok(S.edit === null && edits().length === n0, 'G on another player\'s wall does nothing (no grid, no message)');
  // walking away ends the edit
  place(2, 0, 0.6, Math.PI); advance(100); aimAt(tilePoint(wall, 4)); press('KeyG'); release('KeyG'); advance(30);
  ok(!!S.edit, 'grid open again');
  me.pos.set(2, 0, -9); advance(50);
  ok(S.edit === null && !overlayShown(), 'walking out of reach (> 8.5 m) closes the grid');
  // dying ends it
  place(2, 0, 0.6, Math.PI); advance(100); aimAt(tilePoint(wall, 4)); press('KeyG'); release('KeyG'); advance(30);
  me.alive = false; advance(50);
  ok(S.edit === null, 'dying closes the grid');
  me.alive = true; advance(50);
  // the wall is destroyed while editing
  place(2, 0, 0.6, Math.PI); advance(100); aimAt(tilePoint(wall, 4)); press('KeyG'); release('KeyG'); advance(30);
  emit('unbuild', { key: WK }); advance(50);
  ok(S.edit === null && !overlayShown(), 'the piece being destroyed closes the grid');
}

// ============ 9. a floor
{
  clearBuilds(); advance(50);
  const FK = '0,0|floor@0';
  emit('build', { key: FK, kind: 'floor', hp: 100, by: S.id, y: -0.1, lvl: 0, edit: 0, mask: 0, mat: 'wood' }); advance(150);
  const fl = S.builds.get(FK);
  place(2, 0, -1.2, 0, -0.5); advance(100); // stand just south of the floor cell, looking +z and down? yaw 0 faces -z; turn to face +z
  me.yaw = Math.PI; advance(60);
  aimAt(tilePoint(fl, 4));
  ok(API.pick(fl) === 4 && expectTile(fl) === 4, `floor: the crosshair is on the middle tile (picked ${API.pick(fl)})`);
  press('KeyG'); release('KeyG'); advance(30);
  ok(!!S.edit && S.edit.rec === fl && /EDIT FLOOR/.test(tagTxt()), `G opens the floor grid: "${tagTxt()}"`);
  aimAt(tilePoint(fl, 4)); mouseEvent('mousedown', { button: 0 }); mouseEvent('mouseup', { button: 0 }); advance(30);
  ok(S.edit.cut === 16 && geoOf(fl) === V.getBuildGeo('floor', 0, 'wood', 16), 'click cuts the centre tile and previews the floor variant');
  const n0 = edits().length; press('KeyG'); release('KeyG'); advance(30);
  ok(edits().length === n0 + 1 && edits()[n0].mask === 16 && edits()[n0].key === FK, 'confirm sends the floor mask');
  emit('buildEdit', { key: FK, edit: 0, mask: 16, dir: 0, by: S.id }); advance(50);
  ok(fl.boxes.length === 4 && fl.boxes.every(b => !(b[0] < 2 && b[3] > 2 && b[2] < 2 && b[5] > 2)), 'floor: 4 boxes around a hole in the middle (the centre point is not covered)');
  // a level-1 floor (top y 2.9) with the same hole: a player over the hole drops to the ground, over a solid tile stays on the floor
  emit('build', { key: '0,0|floor@1', kind: 'floor', hp: 100, by: S.id, y: 2.9, lvl: 1, edit: 0, mask: 16, mat: 'wood' }); advance(150);
  place(2, 3.5, 2, 0, 0); me.onGround = false; advance(1200);
  ok(me.pos.y < 0.3, `a player over the cut tile falls through the level-1 floor to the ground (y ${me.pos.y.toFixed(2)})`);
  place(0.5, 3.5, 0.5, 0, 0); me.onGround = false; advance(1200);
  ok(me.pos.y > 2.7 && me.pos.y < 3.1, `a player over a solid tile of the same floor stands on it (y ${me.pos.y.toFixed(2)})`);
  emit('unbuild', { key: '0,0|floor@1' }); advance(50);
  // ramp: G sends the key only (a quarter turn is the server's)
  clearBuilds(); advance(50);
  const RK = '0,0|ramp@0';
  emit('build', { key: RK, kind: 'ramp', hp: 150, by: S.id, dir: 0, y: -0.1, lvl: 0, edit: 0, mask: 0, mat: 'wood' }); advance(150);
  place(2, 0, -2.5, Math.PI, -0.3); advance(100); aimAt(P3(2, 0.8, 2.5));
  const n1 = edits().length; press('KeyG'); release('KeyG'); advance(30);
  ok(S.edit === null && edits().length === n1 + 1 && edits()[n1].key === RK && edits()[n1].mask === undefined, `G on a ramp sends { key } only: ${JSON.stringify(edits()[n1])}`);
}

// ============ 10. geometry + collision per mask: client boxes == server boxes for every mask, geometry variants for all kinds
{
  const SV = srvBoxes();
  let bad = 0, n = 0;
  for (let m = 0; m < 511; m++) {
    for (const [gx, gz, d, base] of [[0, 0, 0, -0.25], [2, -3, 1, 2.75]]) { n++; if (JSON.stringify(API.wallMaskBoxes(gx, gz, d, base, m)) !== JSON.stringify(SV.wallMaskBoxes(gx, gz, d, base, m))) bad++; }
    n++; if (JSON.stringify(API.floorMaskBoxes(-1, 4, 2.9, m)) !== JSON.stringify(SV.floorMaskBoxes(-1, 4, 2.9, m))) bad++;
  }
  ok(bad === 0, `game.js wall / floor mask boxes == server.js for all 511 masks (${n} comparisons, ${bad} differ)`);
  ok([0, 1, 510, 511, -1, 1.5, '16', null, NaN].every(v => SV.validEditMask(v) === (Number.isInteger(v) && v >= 0 && v < 511)) && !SV.validEditMask(511) && SV.validEditMask(510), 'server validEditMask: 0..510 integers only');
  // areas: the boxes cover exactly the solid tiles (area in the wall plane)
  let areaBad = 0;
  for (let m = 0; m < 511; m++) {
    const bx = API.wallMaskBoxes(0, 0, 0, 0, m); let area = 0; for (const b of bx) area += (b[3] - b[0]) * (b[4] - b[1]);
    let solid = 0; for (let i = 0; i < 9; i++) if (!((m >> i) & 1)) solid++;
    if (Math.abs(area - solid * (4 / 3) * (3.2 / 3)) > 0.12) areaBad++;
  }
  ok(areaBad === 0, 'wall boxes cover exactly the solid tiles (area check, all masks)');
  // geometry variants: all three materials, a sample of masks, wall + floor; every variant is cached (same object twice) and non-degenerate
  let geoBad = 0, cache = 0;
  for (const mat of ['wood', 'stone', 'metal']) for (const m of [1, 2, 4, 7, 16, 18, 23, 56, 73, 146, 273, 341, 510]) for (const kind of ['wall', 'floor']) {
    const g = V.getBuildGeo(kind, 0, mat, m); if (!g || !g.attributes.position.count || g !== V.getBuildGeo(kind, 0, mat, m)) geoBad++; else cache++;
  }
  ok(geoBad === 0, `tile-mask geometry for 3 materials x 13 masks x wall / floor: all non-empty and cached (${cache} variants)`);
  ok(V.getBuildGeo('wall', 1, 'wood') !== V.getBuildGeo('wall', 0, 'wood', 18) && V.getBuildGeo('wall', 1, 'wood', 0) === V.getBuildGeo('wall', 1, 'wood'), 'the legacy edit presets (1 door / 2 window / 3 low) still resolve to their own geometry when no mask is given');
  const wm = V.makeWall(false, 'stone', 0, 18), wp = V.makeWall(false, 'stone', 0, 0);
  ok(wm.geometry === V.getBuildGeo('wall', 0, 'stone', 18) && wp.geometry === V.getBuildGeo('wall', 0, 'stone', 0), 'makeWall(ghost, mat, edit, mask) picks the mask variant');
}

// ============ 11. a late joiner's list: pieces arrive with mask + owner (addBuild)
{
  clearBuilds(); advance(50);
  emit('build', { key: '3,3,1@0', kind: 'wall', hp: 90, by: 'zed', y: -0.25, lvl: 0, base: -0.25, edit: 0, mask: 18, mat: 'metal' }); advance(100);
  const w = S.builds.get('3,3,1@0');
  ok(!!w && w.mask === 18 && w.by === 'zed' && w.boxes.length === 3 && w.mesh.geometry === V.getBuildGeo('wall', 0, 'metal', 18), 'a piece that arrives already edited shows its mask: 3 boxes, door geometry');
  // d = 1 orientation: mesh +x -> world +z, so column 0 (low z) is where the server puts it
  const m = w.mesh; m.updateMatrixWorld(true);
  const pLo = new m.position.constructor(-2, 0, 0).applyMatrix4(m.matrixWorld), pHi = new m.position.constructor(2, 0, 0).applyMatrix4(m.matrixWorld);
  ok(pHi.z > pLo.z && Math.abs(pHi.x - pLo.x) < 1e-6, `d = 1 wall: mesh +x runs along world +z (${pLo.z.toFixed(2)} -> ${pHi.z.toFixed(2)})`);
}

// ============ 12. hit feedback: markers + damage numbers
{
  const hm = el('hitmarker'), has = (c) => hm.classList.contains(c);
  const shot = (head, extra = {}) => emit('dmg', { to: 'victim1', by: S.id, hp: 60, sh: 0, ha: 20, sa: 0, head, p: [0, 1, -10], src: [0, 1, 0], ...extra });
  shot(false); ok(has('show') && !has('head') && !has('kill'), 'body hit: plain marker');
  shot(true); ok(has('show') && has('head') && !has('kill'), 'headshot: gold ring marker (class head)');
  emit('whit', { key: 'x', hp: 100, amt: 20, by: S.id, p: [0, 1, -3] }); ok(has('show') && has('wall') && !has('head'), 'a hit on a build: small grey marker (class wall)');
  emit('elim', { victim: 'victim1', by: S.id, bname: 'Me', vname: 'V', w: 'ar', p: [0, 1, -10] }); ok(has('kill') && !has('head') && !has('wall'), 'elimination: big marker (class kill)');
  // damage numbers: a second hit on the same victim within the pop merges into one number
  const n0 = S.dmgEls.length;
  shot(false, { to: 'vic2', ha: 20 }); const n1 = S.dmgEls.length;
  shot(false, { to: 'vic2', ha: 15 }); const n2 = S.dmgEls.length;
  ok(n1 === n0 + 1 && n2 === n1 && S.dmgEls[S.dmgEls.length - 1].amt === 35, `two quick hits on one body merge into one number (35): ${n0} -> ${n1} -> ${n2}`);
  shot(false, { to: 'vic3', ha: 10 }); ok(S.dmgEls.length === n2 + 1, 'a different victim gets its own number');
  advance(1300); ok(S.dmgEls.length === 0, 'numbers fade out and are removed (no leak)');
}
// ============ 13. placement feel: instant feedback at the click, no duplicate sound on the echo, ghost snap pop, turbo-build rate
{
  clearBuilds(); advance(50); sent.length = 0;
  const calls = []; const origBI = sfx.buildImpact; sfx.buildImpact = (...a) => { calls.push(a); };
  press('KeyC'); release('KeyC'); // floor mode
  place(-10, 0, 0, -Math.PI / 2, -0.3); advance(100); // facing +x: the ghost is the cell 2.6 m ahead
  const cell0 = S.ghostKey; advance(20);
  ok(S.buildMode === 'floor' && !!cell0, `floor mode, ghost target ${cell0}`);
  const n0 = sent.length, c0 = calls.length;
  mouseEvent('mousedown', { button: 0 }); mouseEvent('mouseup', { button: 0 });
  ok(sent.length === n0 + 1 && calls.length === c0 + 1, 'a click sends the build AND plays the place sound in the same instant (no wait for the server echo)');
  emit('build', { key: sent[n0].m.kind === 'floor' ? `${sent[n0].m.gx},${sent[n0].m.gz}|floor@0` : '', kind: 'floor', hp: 100, by: S.id, y: -0.1, lvl: 0, edit: 0, mask: 0, mat: 'wood' }); advance(30);
  ok(calls.length === c0 + 1, 'the server echo of my own placement does not play the sound a second time');
  emit('build', { key: '5,5|floor@0', kind: 'floor', hp: 100, by: 'someone-else', y: -0.1, lvl: 0, edit: 0, mask: 0, mat: 'wood' }); advance(30);
  // ghost: it snaps to a new cell the same frame and pops in (0.93 -> 1 over 90 ms)
  place(-6, 0, 0, -Math.PI / 2, -0.3); advance(17);
  const gk = S.ghostKey; let sc = 0; A.scene.traverse(o => { if (o.parent === A.scene && o.visible && o.userData.buildKey === undefined && o.material && o.material.color && o.material.color.getHex() === 0x5cc8ff) sc = o.scale.x; });
  ok(gk !== cell0 && sc > 0.9 && sc < 1, `a new target cell: the ghost snaps at once (${gk}) and starts slightly small (scale ${sc.toFixed(3)})`);
  advance(120);
  let sc2 = 0; A.scene.traverse(o => { if (o.parent === A.scene && o.visible && o.userData.buildKey === undefined && o.material && o.material.color && o.material.color.getHex() === 0x5cc8ff) sc2 = o.scale.x; });
  ok(Math.abs(sc2 - 1) < 1e-6, `...and is full size 120 ms later (${sc2})`);
  // turbo-build rate (the per-frame turbo loop needs a rig in S.players, which this harness has no match for, so the contract is checked in the source): the client repeats every
  // N ms while LMB is held; the server's token bucket refills 1 per BUILD_MIN_MS with a burst of 3, so N must be >= BUILD_MIN_MS (never dropped) and small enough to feel instant.
  const gsrc = fs.readFileSync(PROJECT + '/public/game.js', 'utf8'), ssrc = fs.readFileSync(PROJECT + '/server.js', 'utf8');
  const turboMs = Number((gsrc.match(/now - \(S\.lastTurbo \|\| 0\) >= (\d+)/) || [])[1]), bucketMs = Number((ssrc.match(/const BUILD_MIN_MS = (\d+)/) || [])[1]), burst = Number((ssrc.match(/const BUILD_BURST = (\d+)/) || [])[1]);
  ok(turboMs >= bucketMs && turboMs <= 50 && burst >= 3, `turbo-build: the client repeats every ${turboMs} ms, the server bucket refills every ${bucketMs} ms (burst ${burst}), so no placement is ever dropped`);
  sfx.buildImpact = origBI;
  press('KeyC'); release('KeyC'); advance(30);
}
finish();
