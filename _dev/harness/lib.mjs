// Shared helpers for the server-level tests: raw Socket.IO clients over Node's built-in WebSocket + the shared terrain function.
import { spawn } from 'node:child_process';
export const ROOT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
export let fails = 0, passes = 0;
export const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (c) passes++; else fails++; };
export const note = (m) => console.log('NOTE ' + m);

export function startServer(port, env = {}) {
  const srv = spawn(process.execPath, [process.env.SERVER_FILE || 'server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const state = { err: '', out: '' };
  srv.stderr.on('data', d => { state.err += d; });
  srv.stdout.on('data', d => { state.out += d; });
  const ready = (async () => { for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://localhost:${port}/health`)).ok) return true; } catch (e) { await sleep(250); } } return false; })();
  return { srv, state, ready, stop: () => { try { srv.kill(); } catch (e) { /* gone */ } } };
}

const TERRAIN = { plateaus: [] };
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const raw = (x, z) => 2.9 + 1.5 * Math.sin(x * 0.045 + 0.7) * Math.cos(z * 0.038 - 0.4) + 0.8 * Math.sin(x * 0.11 + z * 0.07 + 1.3) + 0.45 * Math.cos(z * 0.13 - x * 0.05);
export function setPlateaus(p) { TERRAIN.plateaus = p || []; }
export function gy(x, z) { return 0; /* Desert Arena: flat ground on every tile */ let h = raw(x, z); let best = null, bd = 7; for (const p of TERRAIN.plateaus) { const e = Math.hypot(x - p[0], z - p[1]) - p[2]; if (e < bd) { bd = e; best = p; } } if (best) h += (best[3] - h) * (1 - sm(0, 7, bd)); const r = Math.hypot(x, z); const c = sm(66, 80, r); h = h * (1 - c) + 0.35 * c; return h - 1.6 * sm(80, 90, r); }

export function client(port, name) {
  const c = { name, seen: {}, ws: new WebSocket(`ws://localhost:${port}/socket.io/?EIO=4&transport=websocket`) };
  c.send = (e, d) => c.ws.send('42' + JSON.stringify([e, d]));
  c.ws.onmessage = (m) => { const s = String(m.data); if (s === '2') return c.ws.send('3'); if (s.startsWith('0')) return c.ws.send('40');
    if (s.startsWith('42')) { const [e, d] = JSON.parse(s.slice(2)); if (e === 'tiles' && d.reset && c.seen.welcome && c.seen.welcome[0]) { const W = c.seen.welcome[0], agg2 = (key) => d.add.flatMap(t => t[key] || []); W.map.tiles = d.add; W.map.solids = agg2('solids'); W.map.houses = agg2('houses').map(h => ({ ...h, y: 0 })); W.map.rocks = agg2('rocks'); W.map.scrap = agg2('scrap'); W.map.treesObj = agg2('trees'); W.map.chests = agg2('chests'); W.chests = W.map.chests; }
    if (e === 'welcome' && d.map && d.map.tiles) { const agg = (key) => d.map.tiles.flatMap(t => t[key] || []); d.map.solids = agg('solids'); d.map.houses = agg('houses').map(h => ({ ...h, y: 0 })); d.map.rocks = agg('rocks'); d.map.scrap = agg('scrap'); d.map.treesObj = agg('trees'); d.map.chests = agg('chests'); d.chests = d.map.chests; d.map.terrain = { plateaus: [] }; }
      (c.seen[e] = c.seen[e] || []).push(d); if (e === 'welcome') c.id = d.id; if (e === 'inv') c.inv = d; } };
  c.open = new Promise((res, rej) => { c.ws.onopen = res; c.ws.onerror = rej; });
  c.count = (ev) => (c.seen[ev] || []).length;
  c.wait = async (ev, ms = 4000, pred = () => true, from = 0) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const hit = (c.seen[ev] || []).slice(from).find(pred); if (hit) return hit; await sleep(25); } return null; };
  c.fly = async (tx, tz) => { for (let i = 0; i < 600; i++) { const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(0.7, d); const nx = d < 0.05 ? c.pos[0] : c.pos[0] + dx / d * st, nz = d < 0.05 ? c.pos[2] : c.pos[2] + dz / d * st; const g = gy(nx, nz), ny = Math.max(g, c.pos[1] - 0.5); c.pos = [nx, ny, nz]; c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: ny > g + 22 ? 11 : 7, slot: 0 }); await sleep(50); if (d < 0.05 && ny <= g + 0.01) break; } };
  c.walk = async (tx, tz, step = 1.0) => { while (Math.hypot(c.pos[0] - tx, c.pos[2] - tz) > 0.05) { const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(step, d); const nx = c.pos[0] + dx / d * st, nz = c.pos[2] + dz / d * st; c.pos = [nx, gy(nx, nz), nz]; c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50); } };
  return c;
}
export const aim = (from, to) => { const d = to.map((v, k) => v - from[k]); const L = Math.hypot(...d) || 1; return d.map(v => v / L); };
export const finish = (code) => { console.log(fails ? `\n${fails} check(s) FAILED, ${passes} passed` : `\nALL ${passes} CHECKS PASSED`); process.exit(code === undefined ? (fails ? 1 : 0) : code); };
