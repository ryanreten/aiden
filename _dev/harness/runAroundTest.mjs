// runAroundTest (round 4, clientA4): "I cannot run around the map".
// 1. real arenas from the real server (raw client -> `tiles` reset event), real game.js physics, an autopilot (A* over the arena's
//    solids, string-pulled, sloppy human steering + sprint + jumps) visits 30 random waypoints: >= 90 % reached and never stuck > 1.5 s.
// 2. WASD / Shift / Space / emote / build modes / aboard edge cases all work while the pointer is NOT locked; right-drag looks.
// 3. wall-sliding / corner / seam / doorway physics scenarios (no snagging).
// Usage: node --import ./register.mjs runAroundTest.mjs [port]   (uses port and port+10)
import { startServer, client, sleep as lsleep } from './lib.mjs';
import * as X from './clientEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, press, release, mouseEvent, keyEvent, ok, note, finish, dl, el, clock } = X;
const PORT = X.PORT;
const me = A.S.me;
const R = 0.4, PH = 1.8, STEP = 0.45;

// ------------------------------------------------------------------ 0. real arenas from a second server
// one fresh server per arena (a new random map each time); the `tiles` reset event arrives as soon as the host starts, so there is no need to play the match
async function captureArenas(count) {
  const out = [];
  for (let n = 0; n < count; n++) {
    const S2 = startServer(PORT + 10 + n, { BUS_SECONDS: '300' });
    if (!(await S2.ready)) { S2.stop(); break; }
    const C = client(PORT + 10 + n, 'Cap' + n);
    await C.open; await C.wait('welcome');
    C.send('join', { name: 'Cap', color: '#ff4f81', char: 'captain' }); await lsleep(200);
    C.send('ready', { ready: true }); await lsleep(250);
    C.send('start', { bots: 0 });
    const t = await C.wait('tiles', 10000, d => d.reset, 0);
    try { C.ws.close(); } catch (e) { /* closed */ }
    S2.stop();
    if (!t) break;
    out.push(JSON.parse(JSON.stringify(t.add)));
  }
  return out;
}
import fs from 'node:fs';
const CACHE = process.env.ARENAS_CACHE;
let arenas;
if (CACHE && fs.existsSync(CACHE)) arenas = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
else { arenas = await captureArenas(3); if (CACHE && arenas.length) fs.writeFileSync(CACHE, JSON.stringify(arenas)); }
if (process.env.NO_RENDER) A.renderer.render = () => {};
ok(arenas.length === 3 && arenas.every(a => a.length >= 5), `captured ${arenas.length} real arenas (${arenas.map(a => a.length + ' tiles').join(', ')})`);

// ------------------------------------------------------------------ navigation grid over an arena
const CELL = 0.5, RI = 0.45;
function makeNav(tiles) {
  const keys = new Set(tiles.map(t => t.k));
  const onTile = (x, z) => keys.has(Math.floor((x + 12) / 24) + ',' + Math.floor((z + 12) / 24));
  const solids = tiles.flatMap(t => t.solids || []).filter(b => b[4] > STEP + 0.001 && b[1] < PH);
  const minX = Math.min(...tiles.map(t => t.gx * 24 - 12)), maxX = Math.max(...tiles.map(t => t.gx * 24 + 12));
  const minZ = Math.min(...tiles.map(t => t.gz * 24 - 12)), maxZ = Math.max(...tiles.map(t => t.gz * 24 + 12));
  const W = Math.ceil((maxX - minX) / CELL), H = Math.ceil((maxZ - minZ) / CELL);
  const bucket = new Map(); const bk = (i, j) => i * 100003 + j;
  for (const b of solids) for (let i = Math.floor((b[0] - RI - minX) / 4); i <= Math.floor((b[3] + RI - minX) / 4); i++) for (let j = Math.floor((b[2] - RI - minZ) / 4); j <= Math.floor((b[5] + RI - minZ) / 4); j++) { const k = bk(i, j); (bucket.get(k) || bucket.set(k, []).get(k)).push(b); }
  const free = new Uint8Array(W * H);
  const freeAt = (x, z) => {
    if (!onTile(x, z) || !onTile(x - RI, z) || !onTile(x + RI, z) || !onTile(x, z - RI) || !onTile(x, z + RI)) return false;
    for (const b of bucket.get(bk(Math.floor((x - minX) / 4), Math.floor((z - minZ) / 4))) || []) if (x > b[0] - RI && x < b[3] + RI && z > b[2] - RI && z < b[5] + RI) return false;
    return true;
  };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) free[j * W + i] = freeAt(minX + (i + 0.5) * CELL, minZ + (j + 0.5) * CELL) ? 1 : 0;
  const cx = (c) => minX + ((c % W) + 0.5) * CELL, cz = (c) => minZ + (Math.floor(c / W) + 0.5) * CELL;
  const cell = (x, z) => { const i = Math.floor((x - minX) / CELL), j = Math.floor((z - minZ) / CELL); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
  // flood from the free cell nearest the origin
  const lab = new Int32Array(W * H);
  let best = -1, bd = 1e9;
  for (let c = 0; c < W * H; c++) if (free[c]) { const d = Math.hypot(cx(c), cz(c)); if (d < bd) { bd = d; best = c; } }
  const q = [best]; lab[best] = 1; const main = [];
  while (q.length) { const c = q.pop(); main.push(c); const i = c % W, j = (c - i) / W; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue; const nc = nj * W + ni; if (free[nc] && !lab[nc]) { lab[nc] = 1; q.push(nc); } } }
  // line of sight between two world points over free cells (sampled every 0.2 m)
  const los = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 0.2)); for (let s = 0; s <= n; s++) { const c = cell(ax + (bx - ax) * s / n, az + (bz - az) * s / n); if (c < 0 || !free[c]) return false; } return true; };
  function astar(sx, sz, gx, gz) {
    const s = cell(sx, sz), g = cell(gx, gz);
    if (s < 0 || g < 0 || !free[g]) return null;
    const N = W * H, gs = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap = []; const push = (f, c) => { heap.push([f, c]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const gi = g % W, gj = (g - gi) / W;
    const hf = (c) => { const i = c % W, j = (c - i) / W, dx = Math.abs(i - gi), dz = Math.abs(j - gj); return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz); };
    gs[s] = 0; push(hf(s), s);
    while (heap.length) {
      const [, c] = pop(); if (closed[c]) continue; closed[c] = 1;
      if (c === g) break;
      const i = c % W, j = (c - i) / W;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const nc = nj * W + ni; if (!free[nc] || closed[nc]) continue;
        if (di && dj && (!free[j * W + ni] || !free[nj * W + i])) continue; // no corner cutting
        const ng = gs[c] + (di && dj ? Math.SQRT2 : 1);
        if (ng < gs[nc]) { gs[nc] = ng; from[nc] = c; push(ng + hf(nc), nc); }
      }
    }
    if (!closed[g]) return null;
    const out = []; for (let c = g; c !== -1; c = from[c]) out.push([cx(c), cz(c)]);
    return out.reverse();
  }
  return { W, H, free, main, cell, cx, cz, los, astar, minX, minZ, solids, onTile };
}

// ------------------------------------------------------------------ 1. the autopilot
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const K = A.S.keys;
const slowSeen = new Set();
const stats = { wp: 0, reached: 0, stuckMax: 0, stuckEvents: [], arenas: [] };
function placeAt(x, z, yaw = 0) { me.pos.set(x, 0, z); me.vel.set(0, 0, 0); me.onGround = true; me.sky = null; me.glideT = 0; me.airT = 0; me.yaw = yaw; }

async function driveArena(tiles, nWaypoints, label) {
  emit('tiles', { now: Date.now(), reset: true, add: tiles.map(t => ({ ...t, appearAt: 0, dropAt: 0, warnAt: 0 })), warn: [], drop: [], gone: [] });
  enterMatch();
  advance(200);
  const nav = makeNav(tiles);
  const start = nav.main.reduce((b, c) => Math.hypot(nav.cx(c), nav.cz(c)) < Math.hypot(nav.cx(b), nav.cz(b)) ? c : b, nav.main[0]);
  placeAt(nav.cx(start), nav.cz(start));
  advance(100);
  let reached = 0, stuckMax = 0;
  for (let w = 0; w < nWaypoints; w++) {
    // pick a reachable waypoint at least 10 m away
    let tgt = null;
    for (let tries = 0; tries < 200 && !tgt; tries++) { const c = nav.main[Math.floor(rnd() * nav.main.length)]; if (Math.hypot(nav.cx(c) - me.pos.x, nav.cz(c) - me.pos.z) >= 10) tgt = c; }
    const gxw = nav.cx(tgt), gzw = nav.cz(tgt);
    const path = nav.astar(me.pos.x, me.pos.z, gxw, gzw);
    stats.wp++;
    if (!path) { note(`${label} wp ${w}: no path`); continue; }
    let plen = 0; for (let i = 1; i < path.length; i++) plen += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    const sprint = w % 3 === 1;
    const limitMs = (plen / (sprint ? 8.5 : 6) * 2.2 + 8) * 1000;
    let ptr = 0, t = 0, noiseUntil = 0, noise = 0, anchor = [me.pos.x, me.pos.z], anchorT = 0, done = false, wpStuck = 0;
    K.KeyW = true; K.ShiftLeft = sprint; K.Space = false;
    while (t < limitMs && !done) {
      advance(1000 / 60);
      t += 1000 / 60;
      const px = me.pos.x, pz = me.pos.z;
      if (process.env.DEBUG_NAV && Math.round(t) % 2000 < 17) console.log(`  t=${(t / 1000).toFixed(1)} pos ${px.toFixed(1)},${pz.toFixed(1)} y ${me.pos.y.toFixed(2)} ptr ${ptr}/${path.length} yaw ${me.yaw.toFixed(2)} keys W=${K.KeyW}`);
      if (Math.hypot(px - gxw, pz - gzw) < 1.0) { done = true; break; }
      { // keep ptr on the path point nearest the player (within a window ahead), then skip points that are already reached
        let bi = ptr, bd = Math.hypot(path[ptr][0] - px, path[ptr][1] - pz);
        for (let j = ptr + 1; j <= Math.min(path.length - 1, ptr + 14); j++) { const d = Math.hypot(path[j][0] - px, path[j][1] - pz); if (d < bd) { bd = d; bi = j; } }
        ptr = bi;
        while (ptr < path.length - 1 && Math.hypot(path[ptr][0] - px, path[ptr][1] - pz) < 0.7) ptr++;
      }
      // string pull: aim at the furthest path point (within 6 steps) that is in line of sight
      let aim = ptr;
      for (let j = Math.min(path.length - 1, ptr + 10); j > ptr; j--) if (nav.los(px, pz, path[j][0], path[j][1])) { aim = j; break; }
      if (t > noiseUntil) { noise = (rnd() - 0.5) * 0.3; noiseUntil = t + 250; } // sloppy human steering: +-8 degrees, re-rolled at 4 Hz
      const hx = path[aim][0] - px, hz = path[aim][1] - pz;
      me.yaw = Math.atan2(-hx, -hz) + noise;
      K.Space = rnd() < 0.004; // the odd hop
      // stuck detector: less than 0.3 m of movement while W is held
      if (Math.hypot(px - anchor[0], pz - anchor[1]) >= 0.3) { anchor = [px, pz]; anchorT = t; }
      else if (t - anchorT > wpStuck) { wpStuck = t - anchorT; if (wpStuck > 700 && !slowSeen.has(Math.round(px) + ',' + Math.round(pz))) { slowSeen.add(Math.round(px) + ',' + Math.round(pz)); const bx = A.S.world.solidBoxes.filter(b => px > b[0] - 1.2 && px < b[3] + 1.2 && pz > b[2] - 1.2 && pz < b[5] + 1.2).map(b => b.map(v => typeof v === 'number' ? +v.toFixed(2) : v)); note(`SLOW ${label} wp ${w}: ${(wpStuck / 1000).toFixed(2)} s <0.3 m at ${px.toFixed(2)},${pz.toFixed(2)} y ${me.pos.y.toFixed(2)} yaw ${me.yaw.toFixed(2)} aim ${path[aim].map(v => v.toFixed(2))} boxes ${JSON.stringify(bx.slice(0, 3))}`); } }
      if (t - anchorT > 1500) {
        const near = nav.solids.filter(b => px > b[0] - 1.2 && px < b[3] + 1.2 && pz > b[2] - 1.2 && pz < b[5] + 1.2).map(b => b.map(v => typeof v === 'number' ? +v.toFixed(2) : v));
        const wnear = A.S.world.solidBoxes.filter(b => px > b[0] - 1.2 && px < b[3] + 1.2 && pz > b[2] - 1.2 && pz < b[5] + 1.2).map(b => b.map(v => typeof v === 'number' ? +v.toFixed(2) : v));
        if (process.env.DEBUG_NAV) console.log('  STUCKDBG vel', me.vel.x.toFixed(2), me.vel.z.toFixed(2), 'onGround', me.onGround, 'phase', A.S.phase, 'inMatch', me.inMatch, 'alive', me.alive, 'sky', me.sky, 'aboard', me.aboard, 'using', !!A.S.using, 'keys', JSON.stringify(A.S.keys), 'aim', path[aim], 'ptr', path[ptr], 'boxes<4m', A.S.world.solidBoxes.filter(b => px > b[0] - 4 && px < b[3] + 4 && pz > b[2] - 4 && pz < b[5] + 4).length);
        stats.stuckEvents.push({ label, wp: w, at: [+px.toFixed(2), +pz.toFixed(2)], y: +me.pos.y.toFixed(2), yaw: +me.yaw.toFixed(2), near: near.slice(0, 4), worldNear: wnear.slice(0, 6), tile: A.S.tiles.get(Math.floor((px + 12) / 24) + ',' + Math.floor((pz + 12) / 24)) ? 'tile' : 'NO TILE' });
        placeAt(path[Math.min(path.length - 1, ptr + 1)][0], path[Math.min(path.length - 1, ptr + 1)][1], me.yaw); // unstick so the run can continue
        anchor = [me.pos.x, me.pos.z]; anchorT = t;
      }
    }
    K.KeyW = K.ShiftLeft = K.Space = false;
    stuckMax = Math.max(stuckMax, wpStuck);
    if (done) reached++;
    else note(`${label} wp ${w}: NOT reached (${Math.hypot(me.pos.x - gxw, me.pos.z - gzw).toFixed(1)} m short, path ${plen.toFixed(0)} m, pos ${me.pos.x.toFixed(1)},${me.pos.z.toFixed(1)} y ${me.pos.y.toFixed(2)})`);
    advance(60);
    if (!me.onGround || me.pos.y > 0.01) { // a hop in the air at the end of a leg: let it land
      advance(500);
    }
    // ended up off the ground plane (stepped onto a low box): fine, the next path starts from here
  }
  stats.reached += reached; stats.stuckMax = Math.max(stats.stuckMax, stuckMax);
  stats.arenas.push(`${label}: ${reached}/${nWaypoints}, longest no-progress ${(stuckMax / 1000).toFixed(2)} s`);
  return reached;
}
const NW = Number(process.env.WP || 10), NA = Number(process.env.NA || arenas.length);
for (let i = 0; i < Math.min(NA, arenas.length); i++) await driveArena(arenas[i], NW, 'arena' + i);
note(stats.arenas.join(' | '));
for (const s of stats.stuckEvents.slice(0, 6)) note('STUCK ' + JSON.stringify(s));
ok(stats.wp >= 30 && stats.reached / stats.wp >= 0.9, `autopilot reaches >= 90 % of ${stats.wp} random waypoints over 3 real arenas (${stats.reached}/${stats.wp})`);
ok(stats.stuckEvents.length === 0 && stats.stuckMax <= 1500, `never stuck > 1.5 s (events ${stats.stuckEvents.length}, longest no-progress ${(stats.stuckMax / 1000).toFixed(2)} s)`);

// ------------------------------------------------------------------ 2. movement without the pointer lock
{
  emit('tiles', { now: Date.now(), reset: true, add: [mkTile(0, 0), mkTile(1, 0), mkTile(0, 1)], warn: [], drop: [], gone: [] });
  enterMatch(); advance(200);
  const go = (code, ms) => { press(code); advance(ms); release(code); };
  const sbox = A.S.world.solidBoxes; sbox.length = 0;
  ok(A.S.locked === false, 'pointer is NOT locked for these checks');
  placeAt(0, 0, 0); // yaw 0: forward = -z
  go('KeyW', 500); ok(me.pos.z < -2.5, `W moves forward without the lock (z ${me.pos.z.toFixed(2)})`);
  placeAt(0, 0, 0); go('KeyS', 500); ok(me.pos.z > 2, `S moves back (z ${me.pos.z.toFixed(2)})`);
  placeAt(0, 0, 0); go('KeyD', 500); ok(me.pos.x > 2.5, `D strafes right (x ${me.pos.x.toFixed(2)})`);
  placeAt(0, 0, 0); go('KeyA', 500); ok(me.pos.x < -2.5, `A strafes left (x ${me.pos.x.toFixed(2)})`);
  placeAt(0, 0, 0); press('ShiftLeft'); press('KeyW'); advance(500); release('KeyW'); release('ShiftLeft');
  ok(me.pos.z < -3.8, `Shift sprints without the lock (z ${me.pos.z.toFixed(2)})`);
  placeAt(0, 0, 0); press('Space'); advance(250); const hy = me.pos.y; release('Space'); ok(hy > 0.5, `Space jumps without the lock (y ${hy.toFixed(2)})`); advance(1500);
  placeAt(0, 0, 0); press('ArrowUp'); advance(400); release('ArrowUp'); ok(me.pos.z < -2, 'Arrow keys move too');
  // holding W across a lock change (Esc) keeps running
  placeAt(0, 0, 0); press('KeyW'); advance(200); const z1 = me.pos.z; document.pointerLockElement = null; (dl.pointerlockchange || []).forEach(f => f({})); advance(300);
  ok(me.pos.z < z1 - 1.2 && A.S.keys.KeyW, `a held W survives a pointer-lock change (z ${z1.toFixed(2)} -> ${me.pos.z.toFixed(2)})`); release('KeyW');
  // typing in a (stale) focused text input must not block the match controls
  placeAt(0, 0, 0); press('KeyW', { target: { tagName: 'INPUT', blur() { this.blurred = true; } } }); advance(300); release('KeyW');
  ok(me.pos.z < -1.2, 'a focused lobby text field does not swallow movement in a match');
  // emote: starting needs no keys, any movement key ends it and moves
  placeAt(0, 0, 0); advance(100); press('KeyB'); ok(!!A.S.emote, 'B starts an emote'); advance(200);
  press('KeyW'); advance(300); release('KeyW'); ok(!A.S.emote && me.pos.z < -1.2, `W ends the emote and moves (z ${me.pos.z.toFixed(2)})`);
  // build / pickaxe modes never eat movement
  for (const code of ['KeyQ', 'KeyV', 'KeyC', 'KeyF', 'KeyX']) {
    placeAt(0, 0, 0); press(code); release(code); advance(100); press('KeyW'); advance(300); release('KeyW');
    ok(me.pos.z < -1.2 && me.onGround, `moving after ${code} (${code === 'KeyX' ? 'pickaxe' : 'build mode ' + A.S.buildMode}) works (z ${me.pos.z.toFixed(2)})`);
  }
  A.S.buildMode = null; A.S.pick = false;
  // aboard with no bus (stuck-aboard edge case) must not freeze the player
  placeAt(0, 0, 0); me.aboard = true; A.S.bus = null; press('KeyW'); advance(500); release('KeyW');
  ok(!me.aboard && me.pos.z < -1.2, `aboard with no bus is released (aboard ${me.aboard}, z ${me.pos.z.toFixed(2)})`);
  // right-mouse drag looks around while unlocked, nothing else does
  const canvas = el('game');
  const yaw0 = me.yaw;
  mouseEvent('mousemove', { movementX: 40, movementY: 0, buttons: 0 }); ok(me.yaw === yaw0, 'unlocked mouse movement alone does not turn the camera');
  mouseEvent('mousedown', { button: 2, target: canvas, buttons: 2 }); mouseEvent('mousemove', { movementX: 100, movementY: 20, buttons: 2 });
  ok(Math.abs(me.yaw - yaw0) > 0.15, `right-drag turns the camera while unlocked (dyaw ${(me.yaw - yaw0).toFixed(3)})`);
  mouseEvent('mouseup', { button: 2, target: canvas, buttons: 0 }); const yaw1 = me.yaw; mouseEvent('mousemove', { movementX: 100, movementY: 0, buttons: 0 });
  ok(me.yaw === yaw1, 'releasing the right button stops the look');
  { const html = fs.readFileSync('C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/index.html', 'utf8');
    const m = new RegExp('<div id="clickToPlay"[^>]*>([\\s\\S]*?)</div>').exec(html), css = new RegExp('#clickToPlay \\{[^}]*\\}').exec(html);
    ok(!!m && /Click to look around/.test(m[1]) && !!css && css[0].includes('pointer-events: none'), 'the unlocked hint reads "Click to look around" and never blocks input (pointer-events: none, not a full-screen overlay)'); }
}

// ------------------------------------------------------------------ 3. wall sliding, corners, seams, doorways
{
  emit('tiles', { now: Date.now(), reset: true, add: [mkTile(0, 0), mkTile(1, 0), mkTile(0, 1), mkTile(1, 1), mkTile(-1, 0), mkTile(-1, -1), mkTile(0, -1), mkTile(1, -1)], warn: [], drop: [], gone: [] });
  enterMatch(); advance(200);
  const SB = A.S.world.solidBoxes; const clear = () => { SB.length = 0; };
  const face = (fx, fz) => { me.yaw = Math.atan2(-fx, -fz); }; // forward = (-sin yaw, -cos yaw)
  const run = (ms, sprint) => { K.KeyW = true; K.ShiftLeft = !!sprint; advance(ms); K.KeyW = K.ShiftLeft = false; };
  // a. slide along a 50 m wall (east face at x = 5): run north (-z) with `deg` degrees of lean into the wall
  clear(); SB.push([5, 0, -45, 5.3, 3, 10, -1]);
  for (const deg of [3, 8, 20, 45, 70]) {
    placeAt(4.5, 5, 0); const r = deg * Math.PI / 180; face(Math.sin(r), -Math.cos(r));
    const z0 = me.pos.z; run(1000); const along = z0 - me.pos.z; const expect = 6 * Math.cos(r);
    ok(me.pos.x < 4.62 && along > expect * 0.9, `slides along a wall leaning ${deg} deg into it: ${along.toFixed(2)} m in 1 s (expect ${expect.toFixed(2)}), x ${me.pos.x.toFixed(2)}`);
  }
  // b. the same wall made of 6 abutting boxes (seams every 4 m), sprinting
  clear(); for (let i = 0; i < 6; i++) SB.push([5, 0, -24 + i * 4, 5.25, 3.2, -20 + i * 4, i + 1]);
  placeAt(4.55, 0, 0); const r8 = 8 * Math.PI / 180; face(Math.sin(r8), -Math.cos(r8)); const zs = me.pos.z; run(2500, true);
  const alongB = zs - me.pos.z; ok(alongB > 8.5 * Math.cos(r8) * 2.5 * 0.95, `sprinting along a wall with 5 seams never stalls (${alongB.toFixed(1)} m in 2.5 s, free run ${(8.5 * Math.cos(r8) * 2.5).toFixed(1)} m)`);
  // c. inside corner: run into it diagonally, then walk straight back out at once
  clear(); SB.push([5, 0, -10, 5.3, 3, 4, -1], [-10, 0, -10.3, 5.3, 3, -10, -1]);
  placeAt(3, -8, 0); face(1, -1); run(1500);
  const inCorner = me.pos.x > 4.5 && me.pos.z < -9.5;
  face(-1, 1); const ox = me.pos.x; run(500);
  ok(inCorner && ox - me.pos.x > 2.0, `an inside corner does not trap the player: wedged ${inCorner} (${me.pos.x.toFixed(2)}, ${me.pos.z.toFixed(2)}), walks out ${(ox - me.pos.x).toFixed(2)} m in 0.5 s`);
  // d. outside corner: brushing along a wall (leaning into it) and then past its end
  clear(); SB.push([5, 0, -20, 5.3, 3, 0, -1]);
  placeAt(4.55, -15, 0); face(0.1, 1); run(3500);
  ok(me.pos.z > 1.5, `walks on past the end of a wall it was brushing along (z ${me.pos.z.toFixed(2)})`);
  // d2. running at the end of a 1 m pillar head-on with only 0.05 m of overlap: slips past the corner, no dead stop
  clear(); SB.push([5, 0, -20, 6, 3, 0, -1]);
  placeAt(4.65, 6, 0); face(0, -1); run(2000);
  ok(me.pos.z < -4, `a 0.05 m corner clip slips past instead of sticking (x ${me.pos.x.toFixed(2)}, z ${me.pos.z.toFixed(2)})`);
  // d3. 0.18 m clip on the other side + a diagonal approach
  clear(); SB.push([-6, 0, -20, -5, 3, 0, -1]);
  placeAt(-4.78, 6, 0); face(0, -1); run(2000);
  ok(me.pos.z < -4, `a 0.18 m corner clip on the left side slips past too (x ${me.pos.x.toFixed(2)}, z ${me.pos.z.toFixed(2)})`);
  // d4. a 0.5 m overlap is a real wall: it must still stop the player
  clear(); SB.push([5, 0, -20, 6, 3, 0, -1]);
  placeAt(4.9, 6, 0); face(0, -1); run(1200);
  ok(me.pos.z > 0.3, `a 0.5 m overlap still blocks (z ${me.pos.z.toFixed(2)})`);
  // e. doorway: 1.6 m gap in a 0.3 m wall, entered at an angle
  clear(); SB.push([-12, 0, -0.15, -0.8, 3, 0.15, -1], [0.8, 0, -0.15, 12, 3, 0.15, -1]);
  placeAt(-2.2, 6, 0); face(2.0, -6); run(2200);
  ok(me.pos.z < -1.5, `walks through a 1.6 m doorway entered at an angle (z ${me.pos.z.toFixed(2)}, x ${me.pos.x.toFixed(2)})`);
  // f. a 0.85 m gap between two boxes (the body is 0.8 m wide), aligned
  clear(); SB.push([-6, 0, -0.5, -0.425, 3, 0.5, -1], [0.425, 0, -0.5, 6, 3, 0.5, -1]);
  placeAt(0, 4, 0); face(0, -1); run(1200);
  ok(me.pos.z < -1.5, `squeezes through a 0.85 m gap (z ${me.pos.z.toFixed(2)})`);
  // g. strafing away from a wall leaves it at once
  clear(); SB.push([5, 0, -40, 5.3, 3, 40, -1]);
  placeAt(4.55, 0, 0); face(0, -1); K.KeyD = true; advance(300); K.KeyD = false; const xw = me.pos.x; K.KeyA = true; advance(300); K.KeyA = false;
  ok(xw < 4.62 && me.pos.x < 4.55 - 1.2, `strafing away from a wall leaves it at once (x ${xw.toFixed(2)} -> ${me.pos.x.toFixed(2)})`);
  // h. stacked 0.3 / 0.45 m kerbs are stepped without jumping
  clear(); SB.push([2, 0, -6, 12, 0.3, 6, -1], [3, 0, -6, 4, 0.45, 6, -1]);
  placeAt(0, 0, 0); face(1, 0); run(1300);
  ok(me.pos.x > 6 && me.onGround, `walks over stacked 0.3 / 0.45 m kerbs (x ${me.pos.x.toFixed(2)}, y ${me.pos.y.toFixed(2)})`);
  // i. stairs: 4 steps of 0.8 m (0.9 m runs), W + Space held, roof slab on top: reaches the roof
  clear(); const st = []; for (let i = 0; i < 4; i++) st.push([6 + 0.9 * i, 0, -0.9, 6 + 0.9 * (i + 1), 0.8 * (i + 1), 0.9, 'st']);
  SB.push(...st, [9.6, 3.1, -4, 14, 3.4, 4, 'roof']);
  placeAt(3, 0, 0); face(1, 0); K.KeyW = true; K.Space = true; let maxY = 0, xAtMax = 0; advance(2400, () => { if (me.pos.y > maxY) { maxY = me.pos.y; xAtMax = me.pos.x; } }); K.KeyW = K.Space = false; advance(300);
  ok(maxY > 3.3 && xAtMax > 9.6, `holding W + Space climbs the 0.8 m staircase onto the roof (top y ${maxY.toFixed(2)} at x ${xAtMax.toFixed(2)})`);
  // j. landing next to a wall and holding W against it never wedges the player into the floor/wall
  clear(); SB.push([5, 0, -40, 5.3, 6, 40, -1]);
  placeAt(4.55, 0, 0); me.pos.y = 5; me.onGround = false; face(1, 0); K.KeyW = true; advance(1500); K.KeyW = false;
  ok(me.onGround && Math.abs(me.pos.y) < 0.01 && me.pos.x < 4.62, `falling against a wall lands cleanly on the ground (y ${me.pos.y.toFixed(3)}, x ${me.pos.x.toFixed(2)})`);
  // k. jumping straight up while pressed into a corner of two boxes
  clear(); SB.push([5, 0, -10, 5.3, 6, 4, -1], [-10, 0, -10.3, 5.3, 6, -10, -1]);
  placeAt(4.55, -9.55, 0); face(1, -1); K.KeyW = true; K.Space = true; advance(1200); K.KeyW = K.Space = false; advance(600);
  ok(me.onGround && me.pos.x <= 4.6001 && me.pos.z >= -9.6001 && me.pos.x > 4.4, `jumping in a corner keeps the body in the corner pocket (${me.pos.x.toFixed(3)}, ${me.pos.z.toFixed(3)})`);
  clear();
}
finish();
