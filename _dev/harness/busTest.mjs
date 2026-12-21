// Blimp auto-eject, materials (stone/metal), rocks + scrap harvesting, per-material wall HP, against the real server.
// Spawns server.js on 3161 with BUS_SECONDS=6.
import { spawn } from 'node:child_process';
const PORT = 3161;
const ROOT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), BUS_SECONDS: '6', ARC_CHANCE: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
let serr = ''; srv.stderr.on('data', d => { serr += d; });
for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://localhost:${PORT}/health`)).ok) break; } catch (e) { await sleep(250); } }

const TERRAIN = { plateaus: [] };
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const raw = (x, z) => 2.9 + 1.5 * Math.sin(x * 0.045 + 0.7) * Math.cos(z * 0.038 - 0.4) + 0.8 * Math.sin(x * 0.11 + z * 0.07 + 1.3) + 0.45 * Math.cos(z * 0.13 - x * 0.05);
function gy(x, z) { let h = raw(x, z); let best = null, bd = 7; for (const p of TERRAIN.plateaus) { const e = Math.hypot(x - p[0], z - p[1]) - p[2]; if (e < bd) { bd = e; best = p; } } if (best) h += (best[3] - h) * (1 - sm(0, 7, bd)); const r = Math.hypot(x, z); const c = sm(66, 80, r); h = h * (1 - c) + 0.35 * c; return h - 1.6 * sm(80, 90, r); }

function client(name) {
  const c = { name, seen: {}, ws: new WebSocket(`ws://localhost:${PORT}/socket.io/?EIO=4&transport=websocket`) };
  c.send = (e, d) => c.ws.send('42' + JSON.stringify([e, d]));
  c.ws.onmessage = (m) => { const s = String(m.data); if (s === '2') return c.ws.send('3'); if (s.startsWith('0')) return c.ws.send('40');
    if (s.startsWith('42')) { const [e, d] = JSON.parse(s.slice(2)); (c.seen[e] = c.seen[e] || []).push(d); if (e === 'welcome') c.id = d.id; if (e === 'inv') c.inv = d; } };
  c.open = new Promise((res, rej) => { c.ws.onopen = res; c.ws.onerror = rej; });
  c.count = (ev) => (c.seen[ev] || []).length;
  c.wait = async (ev, ms = 4000, pred = () => true, from = 0) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const hit = (c.seen[ev] || []).slice(from).find(pred); if (hit) return hit; await sleep(25); } return null; };
  c.fly = async (tx, tz) => { for (let i = 0; i < 500; i++) { const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(0.7, d); const nx = d < 0.05 ? c.pos[0] : c.pos[0] + dx / d * st, nz = d < 0.05 ? c.pos[2] : c.pos[2] + dz / d * st; const g = gy(nx, nz), ny = Math.max(g, c.pos[1] - 0.5); c.pos = [nx, ny, nz]; c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: ny > g + 22 ? 11 : 7, slot: 0 }); await sleep(50); if (d < 0.05 && ny <= g + 0.01) break; } };
  c.walk = async (tx, tz, step = 1.2) => { while (Math.hypot(c.pos[0] - tx, c.pos[2] - tz) > 0.05) { const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(step, d); const nx = c.pos[0] + dx / d * st, nz = c.pos[2] + dz / d * st; c.pos = [nx, gy(nx, nz), nz]; c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50); } };
  return c;
}
const A = client('Ann'), B = client('Ben');
await A.open; await A.wait('welcome'); const map = A.seen.welcome[0].map; TERRAIN.plateaus = [];
A.send('join', { name: 'Ann', color: '#ff4f81', char: 'knight' }); await sleep(150);
await B.open; await B.wait('welcome'); B.send('join', { name: 'Ben', color: '#3fa9f5', char: 'barbarian' }); await sleep(250);
A.send('ready', { ready: true }); B.send('ready', { ready: true }); await sleep(300);
A.send('start', {});
const ph = await A.wait('phase', 10000, p => p.phase === 'PLAYING'); const tPh = Date.now();
ok(!!ph && ph.bus && ph.bus.dur === 6000 && ph.bus.y === 85, `blimp phase payload with BUS_SECONDS=6: ${JSON.stringify(ph && ph.bus)}`);
ok(map.rocks.length >= 12 && map.rocks.length <= 24 && map.scrap.length >= 6 && map.scrap.length <= 14, `map has ${map.rocks.length} boulders and ${map.scrap.length} scrap piles; solids ${map.solids.length}`);
ok(map.solids.every(s => s.length === 7), 'all solids still 7-element tuples');
const startInv = A.inv;
ok(startInv.mats === 100 && startInv.stone === 0 && startInv.metal === 0, `start inventory: wood ${startInv.mats}, stone ${startInv.stone}, metal ${startInv.metal}`);
await sleep(300);
A.send('jump', {});
const jA = await A.wait('jumped', 2500, j => j.id === A.id); A.pos = jA.p.slice();
// B stays aboard and must be ejected automatically when the blimp finishes
const jB = await A.wait('jumped', 12000, j => j.id === B.id); const dtAuto = Date.now() - tPh;
ok(!!jB && dtAuto >= 4000 && dtAuto <= 9500, `blimp auto-ejects players still aboard when it finishes (${dtAuto} ms after takeoff)`);

// ---- boulder: fly next to the nearest one, harvest stone
const near = (arr) => arr.map((t, i) => [t, i]).sort((p, q) => Math.hypot(p[0][0] - A.pos[0], p[0][1] - A.pos[2]) - Math.hypot(q[0][0] - A.pos[0], q[0][1] - A.pos[2]))[0];
const [rock, ri] = near(map.rocks);
const approach = (t, off) => { const d = Math.hypot(t[0], t[1]) || 1; return [t[0] - t[0] / d * off, t[1] - t[1] / d * off]; };
let ap = approach(rock, 2.0);
await A.fly(ap[0], ap[1]); await sleep(200);
const k0 = A.count('harvest');
A.send('harvest', { kind: 'rock', i: ri, a: [rock[0], gy(rock[0], rock[1]) + 1, rock[1]] });
const h1 = await A.wait('harvest', 2500, h => h.kind === 'rock', k0); await sleep(250);
ok(!!h1 && h1.mat === 'stone' && h1.amt === 10 && h1.i === ri && Array.isArray(h1.weak) && A.inv.stone === 10, `boulder swing: ${h1 ? `+${h1.amt} ${h1.mat}` : 'no reply'}, stone now ${A.inv.stone}`);
const k1 = A.count('harvest');
A.send('harvest', { kind: 'rock', i: ri, a: h1 ? h1.weak : null }); await sleep(150);
ok(A.count('harvest') === k1, 'instant second swing is rate-limited');
await sleep(450);
A.send('harvest', { kind: 'rock', i: ri, a: h1.weak });
const h2 = await A.wait('harvest', 2500, h => h.kind === 'rock', k1); await sleep(250);
ok(!!h2 && h2.crit === true && h2.amt === 20 && A.inv.stone === 30, `weak point on a boulder: +${h2 && h2.amt} stone (stone ${A.inv.stone})`);
// too far away is refused
const far = map.rocks.map((t, i) => [t, i]).sort((p, q) => Math.hypot(q[0][0] - A.pos[0], q[0][1] - A.pos[2]) - Math.hypot(p[0][0] - A.pos[0], p[0][1] - A.pos[2]))[0];
const k2 = A.count('harvest'); await sleep(450);
A.send('harvest', { kind: 'rock', i: far[1], a: [0, 0, 0] }); await sleep(250);
ok(A.count('harvest') === k2, 'harvesting a boulder that is far away is refused');

// ---- metal: not enough first, then harvest scrap
await sleep(100);
let gx = Math.floor(A.pos[0] / 4), gz = Math.floor(A.pos[2] / 4);
const t0 = A.count('toast');
A.send('build', { kind: 'wall', gx, gz, dir: 0, mat: 'metal' });
const toast = await A.wait('toast', 2000, t => /metal/i.test(t.msg), t0);
ok(!!toast, `building with metal you do not have: toast "${toast && toast.msg}"`);
const [scrap, si] = near(map.scrap);
ap = approach(scrap, 2.0);
await A.walk(ap[0], ap[1], 1.2); await sleep(250);
const k3 = A.count('harvest');
A.send('harvest', { kind: 'scrap', i: si, a: [scrap[0], gy(scrap[0], scrap[1]) + 0.6, scrap[1]] });
const s1 = await A.wait('harvest', 2500, h => h.kind === 'scrap', k3); await sleep(250);
ok(!!s1 && s1.mat === 'metal' && s1.amt === 8 && A.inv.metal === 8, `scrap swing: ${s1 ? `+${s1.amt} ${s1.mat}` : 'no reply'}, metal now ${A.inv.metal}`);
await sleep(450);
const k4 = A.count('harvest');
A.send('harvest', { kind: 'scrap', i: si, a: s1.weak });
const s2 = await A.wait('harvest', 2500, h => h.kind === 'scrap', k4); await sleep(250);
ok(!!s2 && s2.crit === true && s2.amt === 16 && A.inv.metal === 24, `weak point on scrap: +${s2 && s2.amt} metal (metal ${A.inv.metal})`);
// legacy tree message still works
const [tree, ti] = near(map.trees);
const tp = approach(tree, 0.4 * tree[2] + 1.2);
await A.walk(tp[0], tp[1], 1.2); await sleep(450);
const k5 = A.count('harvest'); const wood0 = A.inv.mats;
A.send('harvest', { tree: ti });
const tr1 = await A.wait('harvest', 2500, () => true, k5); await sleep(250);
ok(!!tr1 && tr1.mat === 'wood' && tr1.amt === 10 && A.inv.mats === wood0 + 10, `legacy tree message still works: +${tr1 && tr1.amt} ${tr1 && tr1.mat}`);

// ---- stone and metal walls: cost from the right pool and HP by material
await sleep(300);
const eyeAt = () => [A.pos[0], A.pos[1] + 1.4, A.pos[2]];
const aimAt = (from, to) => { const d = to.map((v, k) => v - from[k]); const L = Math.hypot(...d); return d.map(v => v / L); };
gx = Math.floor(A.pos[0] / 4); gz = Math.floor(A.pos[2] / 4);
const stone0 = A.inv.stone, metal0 = A.inv.metal, wood1 = A.inv.mats;
const b0 = A.count('build');
A.send('build', { kind: 'wall', gx, gz, dir: 0, mat: 'stone' });
const bs = await A.wait('build', 2500, b => b.kind === 'wall', b0); await sleep(250);
ok(!!bs && bs.mat === 'stone' && bs.hp === 250 && A.inv.stone === stone0 - 10 && A.inv.mats === wood1, `stone wall: ${bs && bs.mat} ${bs && bs.hp} HP, stone ${stone0} -> ${A.inv.stone}, wood untouched ${A.inv.mats}`);
await sleep(120);
const b1 = A.count('build');
A.send('build', { kind: 'wall', gx: gx - 1, gz, dir: 0, mat: 'metal' });
const bm = await A.wait('build', 2500, b => b.kind === 'wall', b1); await sleep(250);
ok(!!bm && bm.mat === 'metal' && bm.hp === 350 && A.inv.metal === metal0 - 10, `metal wall: ${bm && bm.mat} ${bm && bm.hp} HP, metal ${metal0} -> ${A.inv.metal}`);
await sleep(120);
const b2 = A.count('build');
A.send('build', { kind: 'wall', gx: gx + 1, gz, dir: 0 });
const bw = await A.wait('build', 2500, b => b.kind === 'wall', b2);
ok(!!bw && bw.mat === 'wood' && bw.hp === 150, `default material is wood: ${bw && bw.mat} ${bw && bw.hp} HP`);
// bullets damage the stone wall by 18
await sleep(300);
const wh0 = A.count('whit');
A.send('slot', { slot: 0 }); await sleep(100);
const wallBoxCentre = [gx * 4 + 2, A.pos[1] + 1.2, (gz + 1) * 4];
A.send('shoot', { slot: 0, o: eyeAt(), d: aimAt(eyeAt(), wallBoxCentre) });
const wh = await A.wait('whit', 2500, w => bs && w.key === bs.key, wh0);
ok(!!wh && wh.hp === 230, `bullet hits the stone wall: ${wh ? 'hp ' + wh.hp : 'no hit'}`);
ok(!serr, `server stderr empty${serr ? ': ' + serr.slice(0, 200) : ''}`);
for (const c of [A, B]) c.ws.close();
await sleep(200); srv.kill();
console.log(fails ? `\n${fails} check(s) FAILED` : '\nALL BLIMP/MATERIAL/HARVEST CHECKS PASSED');
process.exit(fails ? 1 : 0);
