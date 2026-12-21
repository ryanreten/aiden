// Walkability analysis on real server-generated arenas: flood-fill where a 0.8 m wide, 1.8 m tall body can stand/walk (ground level, no climbing).
import { sleep, ok, note, startServer, client, finish } from './lib.mjs';
const PORT = 3712;
const S = startServer(PORT, { BUS_SECONDS: '300' });
if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
const A = client(PORT, 'Walker');
await A.open; await A.wait('welcome');
A.send('join', { name: 'Walker', color: '#ff4f81', char: 'captain' }); await sleep(200);
const R = 0.4, CELL = 0.5, PH = 1.8, STEP = 0.45;
const arenas = Number(process.argv[2] || 5);
const worst = [];
for (let n = 0; n < arenas; n++) {
  A.send('ready', { ready: true }); await sleep(250);
  const c0 = A.count('tiles'), ph1 = A.count('phase'); A.send('start', { bots: 0 });
  const t = await A.wait('tiles', 6000, d => d.reset, c0);
  if (!t) { ok(false, 'arena ' + n + ' tiles event'); break; }
  const tiles = t.add;
  const tileKeys = new Set(tiles.map(x => x.k));
  const solids = tiles.flatMap(x => x.solids || []);
  const onTile = (x, z) => tileKeys.has(Math.floor((x + 12) / 24) + ',' + Math.floor((z + 12) / 24));
  // blockers for a body standing on the ground: boxes overlapping y in [STEP, PH] (anything lower is stepped over, anything higher is overhead)
  const blockers = solids.filter(b => b[4] > STEP && b[1] < PH);
  const minX = Math.min(...tiles.map(x => x.gx * 24 - 12)), maxX = Math.max(...tiles.map(x => x.gx * 24 + 12));
  const minZ = Math.min(...tiles.map(x => x.gz * 24 - 12)), maxZ = Math.max(...tiles.map(x => x.gz * 24 + 12));
  const W = Math.ceil((maxX - minX) / CELL), H = Math.ceil((maxZ - minZ) / CELL);
  const free = new Uint8Array(W * H);
  // grid-bucket the blockers for speed
  const bucket = new Map(); const bk = (i, j) => i * 100003 + j;
  for (const b of blockers) for (let i = Math.floor((b[0] - R - minX) / 4); i <= Math.floor((b[3] + R - minX) / 4); i++) for (let j = Math.floor((b[2] - R - minZ) / 4); j <= Math.floor((b[5] + R - minZ) / 4); j++) { const k = bk(i, j); (bucket.get(k) || bucket.set(k, []).get(k)).push(b); }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = minX + (i + 0.5) * CELL, z = minZ + (j + 0.5) * CELL;
    if (!onTile(x, z) || !onTile(x - R, z) || !onTile(x + R, z) || !onTile(x, z - R) || !onTile(x, z + R)) continue; // the body must stay over tile ground
    const bl = bucket.get(bk(Math.floor((x - minX) / 4), Math.floor((z - minZ) / 4))) || [];
    let hit = false;
    for (const b of bl) if (x > b[0] - R && x < b[3] + R && z > b[2] - R && z < b[5] + R) { hit = true; break; }
    if (!hit) free[j * W + i] = 1;
  }
  // flood fill from the free cell nearest the start tile centre; label every region
  const lab = new Int32Array(W * H); let nl = 0; const sizes = [0];
  const cx = Math.floor((0 - minX) / CELL), cz = Math.floor((0 - minZ) / CELL);
  const flood = (si) => { nl++; let q = [si], size = 0; lab[si] = nl; while (q.length) { const c = q.pop(); size++; const i = c % W, j = (c - i) / W; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue; const nc = nj * W + ni; if (free[nc] && !lab[nc]) { lab[nc] = nl; q.push(nc); } } } sizes[nl] = size; };
  // start from the nearest free cell to the origin
  let best = -1, bd = 1e9; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (free[j * W + i]) { const d = Math.hypot(i - cx, j - cz); if (d < bd) { bd = d; best = j * W + i; } }
  flood(best);
  for (let c = 0; c < W * H; c++) if (free[c] && !lab[c]) flood(c);
  const totalFree = free.reduce((a, b) => a + b, 0);
  const main = sizes[1];
  // chests / harvestables reachability (ground chests only): is there a main-region cell within 1.8 m of the chest?
  const near = (x, z, r) => { for (let dj = -Math.ceil(r / CELL); dj <= Math.ceil(r / CELL); dj++) for (let di = -Math.ceil(r / CELL); di <= Math.ceil(r / CELL); di++) { const i = Math.floor((x - minX) / CELL) + di, j = Math.floor((z - minZ) / CELL) + dj; if (i < 0 || j < 0 || i >= W || j >= H) continue; if (lab[j * W + i] === 1 && Math.hypot(minX + (i + .5) * CELL - x, minZ + (j + .5) * CELL - z) <= r) return true; } return false; };
  const chests = tiles.flatMap(x => x.chests || []).filter(c => !c.y);
  const lockedChests = chests.filter(c => !near(c.x, c.z, 1.8));
  const sealed = []; // other regions bigger than 6 m^2 (24 cells): areas the player can never walk into
  for (let l = 2; l <= nl; l++) if (sizes[l] >= 24) { let sx = 0, sz = 0, cnt = 0; for (let c = 0; c < W * H; c++) if (lab[c] === l) { sx += c % W; sz += Math.floor(c / W); cnt++; } sealed.push({ area: Math.round(sizes[l] * CELL * CELL), at: [Math.round(minX + sx / cnt * CELL), Math.round(minZ + sz / cnt * CELL)] }); }
  const pct = main / totalFree * 100;
  note(`arena ${n}: ${tiles.length} tiles, ${solids.length} solids, free ${Math.round(totalFree * CELL * CELL)} m2, main region ${pct.toFixed(1)}%, sealed pockets >6 m2: ${sealed.length}${sealed.length ? ' ' + JSON.stringify(sealed.slice(0, 5)) : ''}, ground chests ${chests.length} unreachable ${lockedChests.length}`);
  // narrow passages: free cells that are articulation-like are hard to count; instead measure how much of the arena is within 2 m of any blocker (clutter)
  worst.push({ pct, sealed: sealed.length, locked: lockedChests.length });
  await A.wait('phase', 12000, p => p.phase === 'PLAYING', ph1); // (endTest only works once the 5 s countdown is over: without this the analysis finishing early raced it, on the old server too)
  const ph0 = A.count('phase'); A.send('endTest', {}); // (wait only for NEW phase events: the old ones made the second wait return at once)
  await A.wait('phase', 20000, p => p.phase === 'LOBBY', ph0); await sleep(400);
}
ok(worst.length > 0 && worst.every(w => w.pct >= 97), `at least 97% of walkable ground is connected in every arena (${worst.map(w => w.pct.toFixed(1)).join(', ')} %)`);
ok(worst.every(w => w.sealed === 0), `no sealed pockets bigger than 6 m2 (${worst.map(w => w.sealed).join(', ')})`);
ok(worst.every(w => w.locked === 0), `every ground chest can be reached on foot (${worst.map(w => w.locked).join(', ')} unreachable)`);
S.stop(); finish();
