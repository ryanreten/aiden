// Arc Blaster + chain lightning, floors and turbo-build rate limit against the real server (3 raw socket.io clients).
// Run with the project's node: node arcTest.mjs   (spawns server.js on 3160 with ARC_CHANCE=1)
import { spawn } from 'node:child_process';
const PORT = 3160;
const ROOT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), ARC_CHANCE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let serr = ''; srv.stderr.on('data', d => { serr += d; });
for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://localhost:${PORT}/health`)).ok) break; } catch (e) { await sleep(250); } }

const TERRAIN = { plateaus: [] };
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const raw = (x, z) => 2.9 + 1.5 * Math.sin(x * 0.045 + 0.7) * Math.cos(z * 0.038 - 0.4) + 0.8 * Math.sin(x * 0.11 + z * 0.07 + 1.3) + 0.45 * Math.cos(z * 0.13 - x * 0.05);
function gy(x, z) { let h = raw(x, z); let best = null, bd = 7; for (const p of TERRAIN.plateaus) { const e = Math.hypot(x - p[0], z - p[1]) - p[2]; if (e < bd) { bd = e; best = p; } } if (best) h += (best[3] - h) * (1 - sm(0, 7, bd)); const r = Math.hypot(x, z); const c = sm(66, 80, r); h = h * (1 - c) + 0.35 * c; return h - 1.6 * sm(80, 90, r); }

function client(name, char) {
  const c = { name, seen: {}, ws: new WebSocket(`ws://localhost:${PORT}/socket.io/?EIO=4&transport=websocket`) };
  c.send = (e, d) => c.ws.send('42' + JSON.stringify([e, d]));
  c.ws.onmessage = (m) => { const s = String(m.data); if (s === '2') return c.ws.send('3'); if (s.startsWith('0')) return c.ws.send('40');
    if (s.startsWith('42')) { const [e, d] = JSON.parse(s.slice(2)); (c.seen[e] = c.seen[e] || []).push(d); if (e === 'welcome') c.id = d.id; if (e === 'inv') c.inv = d; } };
  c.open = new Promise((res, rej) => { c.ws.onopen = res; c.ws.onerror = rej; });
  c.wait = async (ev, ms = 4000, pred = () => true, from = 0) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const hit = (c.seen[ev] || []).slice(from).find(pred); if (hit) return hit; await sleep(25); } return null; };
  c.count = (ev) => (c.seen[ev] || []).length;
  c.fly = async (tx, tz) => { for (let i = 0; i < 500; i++) { const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(0.7, d); const nx = d < 0.05 ? c.pos[0] : c.pos[0] + dx / d * st, nz = d < 0.05 ? c.pos[2] : c.pos[2] + dz / d * st; const g = gy(nx, nz), ny = Math.max(g, c.pos[1] - 0.5); c.pos = [nx, ny, nz]; c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: ny > g + 22 ? 11 : 7, slot: 0 }); await sleep(50); if (d < 0.05 && ny <= g + 0.01) break; } };
  c.moveTo = async (tx, tz, step = 1.2) => { while (Math.hypot(c.pos[0] - tx, c.pos[2] - tz) > 0.05) { const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(step, d); const nx = c.pos[0] + dx / d * st, nz = c.pos[2] + dz / d * st; c.pos = [nx, gy(nx, nz), nz]; c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50); } };
  return c;
}
const A = client('Ann', 'knight'), B = client('Ben', 'knight'), C = client('Cy', 'knight');
await A.open; await A.wait('welcome'); TERRAIN.plateaus = []; const chests = A.seen.welcome[0].map.chests;
A.send('join', { name: 'Ann', color: '#ff4f81', char: 'knight' }); await sleep(150);
await B.open; await B.wait('welcome'); B.send('join', { name: 'Ben', color: '#3fa9f5', char: 'knight' }); await sleep(150);
await C.open; await C.wait('welcome'); C.send('join', { name: 'Cy', color: '#52d273', char: 'knight' }); await sleep(250);
for (const c of [A, B, C]) c.send('ready', { ready: true }); await sleep(300);
A.send('start', {}); ok(!!(await A.wait('phase', 10000, p => p.phase === 'PLAYING')), '3 players: countdown -> PLAYING');
await sleep(250);
const row = (c) => (A.seen.snap || []).at(-1).pl.find(r => r[0] === c.id);
for (const c of [A, B, C]) c.send('jump', {}); // everyone starts aboard the Party Blimp: jump, then glide to the plaza
const jumps = await Promise.all([A, B, C].map(c => A.wait('jumped', 3000, j => j.id === c.id)));
[A, B, C].forEach((c, i) => { c.pos = jumps[i].p.slice(); });
await Promise.all([A.fly(-8, 0), B.fly(0, 0), C.fly(3.5, 0)]);
ok(A.inv.slots.length === 4 && A.inv.slots[3] === null && A.inv.mag.length === 4 && A.inv.ammo.arc === 0, `inventory has 4 slots, empty Arc slot: ${JSON.stringify(A.inv.slots)}`);

// --- legendary chest (ARC_CHANCE=1): A opens the nearest chest
const near = A.seen.welcome[0].map.chests.slice().sort((p, q) => Math.hypot(p.x - A.pos[0], p.z - A.pos[2]) - Math.hypot(q.x - A.pos[0], q.z - A.pos[2]))[0];
await A.moveTo(near.x + 1.2, near.z, 1.2); await sleep(150);
A.send('interact', { id: near.id });
const ch = await A.wait('chest', 3000, c => c.id === near.id); await sleep(200);
const ai = A.inv.slots.indexOf('arc');
ok(!!ch && ch.arc === true && ai === 1 && A.inv.mag[ai] === 40 && A.inv.ammo.arc === 40 && A.inv.rar[ai] === 4, `chest gave the legendary Arc Blaster into the first empty slot (1, after the pistol): slot${ai} mag=${A.inv.mag[ai]} reserve=${A.inv.ammo.arc} rarity=${A.inv.rar[ai]}`);

// --- arena on the flat plaza: A west, B centre, C 3.5 m east of B
await Promise.all([A.moveTo(-8, 0), B.moveTo(0, 0), C.moveTo(3.5, 0)]); await sleep(300);
A.send('slot', { slot: ai }); await sleep(150);
const chest = (c) => [c.pos[0], c.pos[1] + 1.0, c.pos[2]];
const aimAt = (from, to) => { const d = to.map((v, k) => v - from[k]); const L = Math.hypot(...d); return d.map(v => v / L); };
const eye = () => [A.pos[0], A.pos[1] + 1.4, A.pos[2]];
const hpBefore = {}; for (const c of [B, C]) hpBefore[c.id] = row(c)[8] + row(c)[9];
const d0 = A.count('dmg'), s0 = A.count('shot');
A.send('shoot', { slot: ai, o: eye(), d: aimAt(eye(), chest(B)) });
const shot = await A.wait('shot', 2500, s => s.by === A.id && s.w === 'arc', s0);
ok(!!shot && Array.isArray(shot.ch) && shot.ch.length === 1, `arc shot relayed with a chain point: ch=${shot && JSON.stringify(shot.ch)}`);
await sleep(300);
const dB = A.seen.dmg.slice(d0).find(d => d.to === B.id), dC = A.seen.dmg.slice(d0).find(d => d.to === C.id);
ok(dB && dB.amt === 22 && dB.by === A.id, `first target takes 22 (16 x legendary 1.35): ${dB && dB.amt}`);
ok(dC && dC.amt === 13 && dC.by === A.id, `chain target (3.5 m away) takes 13 (60% of 22): ${dC && dC.amt}`);
await sleep(400);
// --- no chain when the second player is far away
await C.moveTo(24, 0); await sleep(300);
const s1 = A.count('shot');
A.send('shoot', { slot: ai, o: eye(), d: aimAt(eye(), chest(B)) });
const shot2 = await A.wait('shot', 2500, s => s.by === A.id && s.w === 'arc', s1);
ok(!!shot2 && Array.isArray(shot2.ch) && shot2.ch.length === 0, `no chain when the next player is 24 m away: ch=${shot2 && JSON.stringify(shot2.ch)}`);
// --- fire rate: 9 rps ceiling (10 instant shots must not all land)
await sleep(600); const s2 = A.count('shot');
for (let i = 0; i < 10; i++) A.send('shoot', { slot: ai, o: eye(), d: aimAt(eye(), chest(B)) });
await sleep(500);
const burst = A.count('shot') - s2;
ok(burst >= 1 && burst <= 3, `instant 10-shot burst is rate-limited by the server (${burst} accepted)`);
// --- floors + turbo
await sleep(300);
const gx = Math.floor(A.pos[0] / 4), gz = Math.floor(A.pos[2] / 4), y0 = Math.round(gy(gx * 4 + 2, gz * 4 + 2) * 100) / 100;
const b0 = A.count('build'); const mats0 = A.inv.mats;
A.send('build', { kind: 'floor', gx, gz, y: y0 });
const fl = await A.wait('build', 2500, b => b.kind === 'floor', b0); await sleep(150);
ok(!!fl && fl.hp === 100 && /\|floor@/.test(fl.key) && typeof fl.y === 'number' && A.inv.mats === mats0 - 10, `floor built: key ${fl && fl.key}, y ${fl && fl.y}, 100 HP, wood ${mats0} -> ${A.inv.mats}`);
// shoot the floor BEFORE building walls around the shooter (they would block the shot)
const wh0 = A.count('whit');
await sleep(150);
A.send('shoot', { slot: 0, o: eye(), d: aimAt(eye(), [gx * 4 + 2, fl.y, gz * 4 + 2]) }); // from A's eye onto the slab's top surface
const wh = await A.wait('whit', 2500, w => w.key === (fl && fl.key), wh0);
ok(!!wh && wh.hp === 80, `bullets damage floors: ${wh ? 'hp ' + wh.hp : 'no hit'}`);
await sleep(1200); // let the token bucket refill completely
const t0 = A.count('build');
const burstCells = [[gx, gz, 0], [gx - 1, gz - 1, 0], [gx - 1, gz - 1, 1], [gx - 2, gz, 0], [gx - 1, gz + 1, 0], [gx, gz + 1, 0]]; for (const [bx, bz, bd] of burstCells) A.send('build', { kind: 'wall', gx: bx, gz: bz, dir: bd }); // 6 different pieces in range in the same instant
await sleep(400);
ok(A.count('build') - t0 >= 3 && A.count('build') - t0 <= 4, `turbo limit: 6 builds in the same instant -> ${A.count('build') - t0} accepted (burst of 3, then refill)`);
await sleep(100);
const t1 = A.count('build');
const turboCells = [[gx - 1, gz, 0], [gx - 1, gz, 1], [gx, gz - 1, 0], [gx, gz - 1, 1], [gx, gz, 1]]; // 5 different pieces, all within 7 m
for (const [wx, wz, wd] of turboCells) { A.send('build', { kind: 'wall', gx: wx, gz: wz, dir: wd }); await sleep(60); }
await sleep(400);
ok(A.count('build') - t1 === 5, `turbo building: 5 builds at one per 60 ms all accepted (${A.count('build') - t1})`);
ok(!serr, `server stderr empty${serr ? ': ' + serr.slice(0, 200) : ''}`);
for (const c of [A, B, C]) c.ws.close();
await sleep(200); srv.kill();
console.log(fails ? `\n${fails} check(s) FAILED` : '\nALL ARC/FLOOR/TURBO CHECKS PASSED');
process.exit(fails ? 1 : 0);
