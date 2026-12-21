// Node-only server + asset verification (no browser). Run from this folder:
//   node verify.mjs
// Boots server.js on PORT 3123 with STORM_SPEED=12, checks HTTP assets, then drives two real socket.io
// clients (raw Engine.IO v4 / Socket.IO v5 protocol over Node's built-in WebSocket, so no extra npm package).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3123;
const BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let failures = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };

// KEEP IDENTICAL to getTerrainY() in server.js / public/game.js (test clients must send ground-level positions)
const TERRAIN = { plateaus: [] };
function smooth01(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function rawHills(x, z) {
  return 2.9 + 1.5 * Math.sin(x * 0.045 + 0.7) * Math.cos(z * 0.038 - 0.4)
    + 0.8 * Math.sin(x * 0.11 + z * 0.07 + 1.3) + 0.45 * Math.cos(z * 0.13 - x * 0.05);
}
function getTerrainY(x, z) {
  let h = rawHills(x, z);
  let best = null, bd = 7;
  for (const p of TERRAIN.plateaus) {
    const e = Math.hypot(x - p[0], z - p[1]) - p[2];
    if (e < bd) { bd = e; best = p; }
  }
  if (best) h += (best[3] - h) * (1 - smooth01(0, 7, bd));
  const r = Math.hypot(x, z);
  const coast = smooth01(66, 80, r);
  h = h * (1 - coast) + 0.35 * coast;
  return h - 1.6 * smooth01(80, 90, r);
}

// ------------------------------------------------------------------ server
const server = spawn(process.execPath, ['server.js'], {
  cwd: ROOT, env: { ...process.env, PORT: String(PORT), STORM_SPEED: '12' }, stdio: ['ignore', 'pipe', 'pipe'],
});
let serverErr = '';
server.stderr.on('data', d => { serverErr += d; });
const stopServer = () => { try { server.kill(); } catch (e) { /* already gone */ } };
process.on('exit', stopServer);
let up = false;
for (let i = 0; i < 80 && !up; i++) { try { up = (await fetch(`${BASE}/health`)).ok; } catch (e) { await sleep(250); } }
ok(up, `server boots on port ${PORT}`);
if (!up) { stopServer(); process.exit(1); }

// ------------------------------------------------------------------ HTTP assets
const assets = ['/', '/game.js', '/visuals.js', '/socket.io/socket.io.esm.min.js',
  ...fs.readdirSync(path.join(ROOT, 'public', 'models')).filter(f => f.endsWith('.glb')).map(f => `/models/${f}`)];
let assetFails = [];
for (const a of assets) { const r = await fetch(BASE + a); await r.arrayBuffer(); if (r.status !== 200) assetFails.push(`${a} ${r.status}`); }
ok(assetFails.length === 0, `HTTP 200 on ${assets.length} assets (page, JS modules, socket.io client, every .glb) ${assetFails.join(' ')}`);
const glb = await fetch(`${BASE}/models/Knight.glb`);
ok(/max-age=86400/.test(glb.headers.get('cache-control') || ''), `models cached for a day (${glb.headers.get('cache-control')})`);

// ------------------------------------------------------------------ socket.io clients
function client(name, char) {
  const c = { name, seen: {}, ws: new WebSocket(`ws://localhost:${PORT}/socket.io/?EIO=4&transport=websocket`) };
  c.send = (ev, data) => c.ws.send('42' + JSON.stringify([ev, data]));
  c.ws.onmessage = (m) => {
    const s = String(m.data);
    if (s === '2') return c.ws.send('3');            // ping -> pong
    if (s.startsWith('0')) return c.ws.send('40');   // engine open -> socket connect
    if (s.startsWith('42')) {
      const [ev, data] = JSON.parse(s.slice(2));
      (c.seen[ev] = c.seen[ev] || []).push(data);
      if (ev === 'welcome') c.id = data.id;
      if (ev === 'inv') c.inv = data;
    }
  };
  c.open = new Promise((res, rej) => { c.ws.onopen = res; c.ws.onerror = rej; });
  c.wait = async (ev, ms = 6000, pred = () => true) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const hit = (c.seen[ev] || []).find(pred); if (hit) return hit; await sleep(25); }
    return null;
  };
  c.pos = null;
  c.moveTo = async (tx, tz, stepLen = 0.45) => {
    while (Math.hypot(c.pos[0] - tx, c.pos[2] - tz) > 0.05) {
      const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(stepLen, d);
      const nx = c.pos[0] + dx / d * st, nz = c.pos[2] + dz / d * st;
      c.pos = [nx, getTerrainY(nx, nz), nz];
      c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 });
      await sleep(50);
    }
  };
  return c;
}

const A = client('Aiden', 'knight');
await A.open; await A.wait('welcome');
const welcome = A.seen.welcome[0];
TERRAIN.plateaus = welcome.map.terrain.plateaus;
ok(welcome.map.solids.every(s => s.length === 7) && welcome.map.trees.length === 85 && welcome.map.chests.length >= 18 && welcome.map.houses.length === 16 && Array.isArray(welcome.loot),
  `welcome map: ${welcome.map.solids.length} solids (7-element tuples), ${welcome.map.trees.length} trees, ${welcome.map.chests.length} chests, ${TERRAIN.plateaus.length} plateaus`);
const houseOnPlateau = welcome.map.houses.every((h, i) => Math.abs(getTerrainY(h.x + 3, h.z + 3) - h.y) < 0.02);
ok(houseOnPlateau, 'every house sits on a flat terrain plateau');
A.send('join', { name: 'Aiden', color: '#ff4f81', char: 'knight', skin: 'party-hero' });
await sleep(200);
const B = client('Bob', 'knight');
await B.open; await B.wait('welcome');
B.send('join', { name: 'Bob', color: '#3fa9f5', char: 'knight' });
const lob = await A.wait('lobby', 4000, l => l.players.length === 2);
ok(!!lob && lob.players[0].char !== lob.players[1].char, `2 players joined with unique characters: ${lob && lob.players.map(p => p.char).join(' + ')}`);
ok(lob && lob.hostId === A.id, 'first joiner is host');
ok(lob && lob.players.find(p => p.id === A.id).skin === 'party-hero' && lob.players.find(p => p.id === B.id).skin === 'none', 'outfit choice is relayed to everyone (Party Hero / Classic)');
A.send('ready', { ready: true }); B.send('ready', { ready: true });
await A.wait('lobby', 3000, l => l.players.length === 2 && l.players.every(p => p.ready));
A.send('start', {});
const ms = await A.wait('matchStart', 4000);
ok(!!ms && !ms.solo, 'host start -> countdown (2 players, not solo)');
const playing = await A.wait('phase', 9000, p => p.phase === 'PLAYING');
ok(!!playing, 'countdown -> PLAYING');
await sleep(200);
const snapRow = (c) => (A.seen.snap || []).at(-1).pl.find(r => r[0] === c.id);
// ---- Party Blimp: everyone starts aboard, then jumps
ok(playing.bus && playing.bus.y === 85 && playing.bus.dur >= 1000 && typeof playing.busT0 === 'number' && typeof playing.now === 'number',
  `Party Blimp announced: ${JSON.stringify(playing.bus)}`);
ok(snapRow(A)[13] === 1 && snapRow(B)[13] === 1 && Math.abs(snapRow(A)[2] - 85) < 0.6,
  `everyone starts aboard the blimp at y=${snapRow(A)[2]} (aboard flags ${snapRow(A)[13]}/${snapRow(B)[13]})`);
B.send('move', { p: [0, 10, 0], yaw: 0, pitch: 0, anim: 0, slot: 0 });
await sleep(300);
ok(Math.hypot(snapRow(B)[1], snapRow(B)[3]) > 40 && !(B.seen.correct || []).length, 'position in move packets is ignored while aboard (still on the blimp)');
const shotsAboard = (A.seen.shot || []).length;
A.send('shoot', { slot: 0, o: snapRow(A).slice(1, 4), d: [0, -1, 0] });
await sleep(300);
ok((A.seen.shot || []).length === shotsAboard, 'shooting is ignored while aboard');
A.send('jump', {}); B.send('jump', {});
const jA = await A.wait('jumped', 2500, j => j.id === A.id), jB = await A.wait('jumped', 2500, j => j.id === B.id);
ok(jA && jB && jA.p[1] > 83 && jA.p[1] < 85.5, `jump leaves the blimp (A at ${jA && jA.p.join(', ')})`);
await sleep(250);
ok(snapRow(A)[13] === 0 && snapRow(B)[13] === 0, 'jump clears the aboard flag for both players');
A.pos = jA.p.slice(); B.pos = jB.p.slice();
// dive then glide from outside the beach onto the plaza, at the real speed limits, must never snap back
const fly = async (c, tx, tz) => {
  for (let i = 0; i < 400; i++) {
    const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(0.7, d);
    const nx = d < 0.05 ? c.pos[0] : c.pos[0] + dx / d * st, nz = d < 0.05 ? c.pos[2] : c.pos[2] + dz / d * st;
    const ground = getTerrainY(nx, nz), ny = Math.max(ground, c.pos[1] - 0.5);
    c.pos = [nx, ny, nz];
    c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: ny > ground + 22 ? 11 : 7, slot: 0 });
    await sleep(50);
    if (d < 0.05 && ny <= ground + 0.01) break;
  }
};
await Promise.all([fly(A, -8, 0), fly(B, 0, 0)]);
await sleep(200);
ok(!(A.seen.correct || []).length && !(B.seen.correct || []).length, 'dive + glide from the blimp over open water onto the island never snaps back');
ok(Math.hypot(snapRow(A)[1] + 8, snapRow(A)[3]) < 1.5 && Math.abs(snapRow(A)[2] - getTerrainY(-8, 0)) < 0.3, `server agrees both players landed on the plaza (A at ${snapRow(A).slice(1, 4).join(', ')})`);

// move: B walks to 6 m in front of A
const target = [A.pos[0] + 6, A.pos[2]];
await B.moveTo(target[0], target[1]);
await A.moveTo(A.pos[0] + 0.01, A.pos[2]);
await sleep(300);
const bRow = snapRow(B);
ok(Math.hypot(bRow[1] - target[0], bRow[3] - target[1]) < 0.6 && !(B.seen.correct || []).length, `server accepted legal movement over the hills (B at y=${bRow[2]})`);
// speed hack is corrected
A.send('move', { p: [A.pos[0] + 40, A.pos[1], A.pos[2]], yaw: 0, pitch: 0, anim: 0, slot: 0 });
ok(!!(await A.wait('correct', 2000)), 'teleport is snapped back');

// shoot: A hits B
const o = [A.pos[0], A.pos[1] + 1.4, A.pos[2]], t = [B.pos[0], B.pos[1] + 1.0, B.pos[2]];
const dv = t.map((v, k) => v - o[k]); const L = Math.hypot(...dv);
A.send('shoot', { slot: 0, o, d: dv.map(v => v / L) });
const dmg = await A.wait('dmg', 2000, d => d.to === B.id && d.by === A.id);
ok(!!dmg && dmg.amt === 20 && dmg.sa + dmg.ha === 20, `Pistol hit lands: ${dmg ? `${dmg.amt} dmg, B hp ${dmg.hp}` : 'no dmg event'}`);
// shooting into the ground hits the terrain, not y=0
A.send('shoot', { slot: 0, o, d: [0.3, -0.95, 0] });
const gshot = await A.wait('shot', 2000, s => s.by === A.id && Math.abs(s.e[1] - getTerrainY(s.e[0], s.e[2])) < 0.08);
ok(!!gshot, `shots stop at the terrain surface (${gshot ? gshot.e.join(', ') : 'none'})`);

// builds
const gx = Math.floor(A.pos[0] / 4), gz = Math.floor(A.pos[2] / 4);
A.send('build', { kind: 'wall', gx, gz, dir: 0 });
const wall = await A.wait('build', 2000, b => b.kind === 'wall');
ok(!!wall && wall.hp === 150, `wall built (${wall && wall.key})`);
await sleep(80); // turbo-build limit: the server drops builds closer than 40 ms together
A.send('build', { kind: 'pad', gx, gz: gz - 1, dir: 0 });
const pad = await A.wait('build', 2000, b => b.kind === 'pad');
ok(!!pad, `launch pad built (${pad && pad.key})`);
// ramp: build, hit with a bullet, destroy
const rgx = gx + 1, rgz = gz;
await sleep(80);
A.send('build', { kind: 'ramp', gx: rgx, gz: rgz, dir: 1 });
const rb = await A.wait('build', 2000, b => b.kind === 'ramp');
ok(!!rb && rb.dir === 1 && typeof rb.y === 'number' && rb.hp === 150 && rb.y <= A.pos[1] + 0.6,
  `ramp built: ${rb ? `${rb.key}, rises toward +x, base y ${rb.y}, 150 HP` : 'none'}`);
if (rb) {
  await sleep(150); // let the AR fire-rate gate recover
  const aim = [rgx * 4 + 2, rb.y + 1.5, rgz * 4 + 2]; // middle of the incline (t = 0.5)
  const eye = [A.pos[0], A.pos[1] + 1.4, A.pos[2]];
  const rd = aim.map((v, k) => v - eye[k]); const rl = Math.hypot(...rd);
  A.send('shoot', { slot: 0, o: eye, d: rd.map(v => v / rl) });
  const rh = await A.wait('whit', 2000, w => w.key === rb.key);
  ok(!!rh && rh.hp === 130, `bullet hits the ramp's incline: ${rh ? `hp ${rh.hp}` : 'no hit'}`);
  let gone = null;
  for (let i = 0; i < 18 && !gone; i++) {
    await sleep(290);
    A.send('shoot', { slot: 0, o: eye, d: rd.map(v => v / rl) });
    gone = await A.wait('unbuild', 150, u => u.key === rb.key);
  }
  if (!gone) gone = await A.wait('unbuild', 1500, u => u.key === rb.key);
  ok(!!gone, 'sustained fire destroys the ramp');
}

// pickaxe: B walks next to the nearest tree and harvests
const trees = welcome.map.trees;
let ti = 0;
trees.forEach((t, i) => { if (Math.hypot(t[0] - B.pos[0], t[1] - B.pos[2]) < Math.hypot(trees[ti][0] - B.pos[0], trees[ti][1] - B.pos[2])) ti = i; });
const tr = trees[ti];
const away = Math.atan2(B.pos[2] - tr[1], B.pos[0] - tr[0]);
await B.moveTo(tr[0] + Math.cos(away) * (0.4 * tr[2] + 1.2), tr[1] + Math.sin(away) * (0.4 * tr[2] + 1.2), 0.45);
B.send('move', { p: B.pos, yaw: 0, pitch: 0, anim: 0, slot: 0, pick: 1 });
await sleep(250);
ok(snapRow(B)[12] === 1, 'holding the pickaxe is visible to other players (snapshot flag)');
const mats0 = B.inv.mats;
B.send('harvest', { tree: ti });
const h1 = await B.wait('harvest', 2000);
B.send('harvest', { tree: ti, a: h1 ? h1.weak : null }); // too soon: rate-limited
await sleep(200);
const tooSoon = (B.seen.harvest || []).length;
await sleep(300);
B.send('harvest', { tree: ti, a: h1 ? h1.weak : null });
const h2 = await B.wait('harvest', 2000, h => h !== h1);
await sleep(150);
ok(!!h1 && h1.amt === 10 && Array.isArray(h1.weak), `pickaxe swing at a tree: +${h1 && h1.amt} wood, weak point placed at ${h1 && h1.weak.join(', ')}`);
ok(tooSoon === 1, 'instant second swing is rate-limited');
ok(!!h2 && h2.amt === 20 && h2.crit && B.inv.mats === mats0 + 30, `hitting the weak point gives +20 (wood ${mats0} -> ${B.inv.mats})`);

// chest: B walks to the nearest closed chest and opens it
const chest = welcome.map.chests.slice().sort((a, b) => Math.hypot(a.x - B.pos[0], a.z - B.pos[2]) - Math.hypot(b.x - B.pos[0], b.z - B.pos[2]))[0];
await B.moveTo(chest.x + 1.2, chest.z, 0.6);
await sleep(150);
const matsBefore = B.inv.mats;
B.send('interact', { id: chest.id });
const opened = await B.wait('chest', 2000, c => c.id === chest.id);
await sleep(200);
ok(!!opened && B.inv.mats === matsBefore + 50, `chest ${chest.id} opened: wood ${matsBefore} -> ${B.inv.mats}`);

// clean disconnect: B leaves -> A gets 'left', and with 1 player alive the match ends
B.ws.close();
const left = await A.wait('left', 3000, m => m.id === B.id);
const ended = await A.wait('end', 3000);
ok(!!left && !!ended && ended.winner === A.id, `clean disconnect: left event + match ends with A as winner`);
A.ws.close();
await sleep(300);
ok(!serverErr, `server stderr empty${serverErr ? ': ' + serverErr.slice(0, 300) : ''}`);
stopServer();
console.log(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
