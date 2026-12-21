// X3 probe (style round 4): how often does buildTest's random-arena setup find its spots? Starts a server per RAND_SEED, reads welcome.map, and evaluates
//  (a) the OLD 'clear air spot for the shot test' search (rings r 14..80 step 6, 12 angles, margin 12),
//  (b) the NEW search (grid scan, nearest first, margin 12),
//  (c) per tile: is there a free cell (old rule) -> fraction of tiles without one.
// usage: node _x3_buildprobe.mjs [fromSeed] [toSeed]
import { sleep, startServer, client } from './lib.mjs';
const PORT = 3985, from = Number(process.argv[2] || 1), to = Number(process.argv[3] || 30);
const ov = (a, b) => a[0] < b[3] - 0.02 && a[3] > b[0] + 0.02 && a[1] < b[4] - 0.02 && a[4] > b[1] + 0.02 && a[2] < b[5] - 0.02 && a[5] > b[2] + 0.02;
const tIdx = (v) => Math.floor((v + 12) / 24);
let layoutFail = 0, oldFail = 0, newFail = 0, tilesNoCell = 0, tilesAll = 0, anyTileNoCell = 0;
for (let seed = from; seed <= to; seed++) {
  const S = startServer(PORT, { BUS_SECONDS: '6', BUILD_DEBUG: '1', RAND_SEED: String(seed) });
  if (!(await S.ready)) { console.log('seed', seed, 'server not ready'); S.stop(); continue; }
  const c = client(PORT, 'Probe'); await c.open; const W = await c.wait('welcome');
  const solids = W.map.solids, tiles = W.map.tiles;
  const bx = 0, bz = 0; // the block position only matters for the 16 m exclusion; the real one is near the centre
  let oldSpot = null;
  for (let r = 14; r <= 80 && !oldSpot; r += 6) for (let a = 0; a < 12 && !oldSpot; a++) {
    const x = Math.round(Math.cos(a * 0.52) * r / 4) * 4, z = Math.round(Math.sin(a * 0.52) * r / 4) * 4;
    if (Math.hypot(x - bx, z - bz) < 16) continue;
    if (!solids.some(s => s[4] > 3 && s[0] < x + 12 && s[3] > x - 12 && s[2] < z + 12 && s[5] > z - 12)) oldSpot = [x, z];
  }
  let newSpot = null; const cand = [];
  for (let x = -100; x <= 100; x += 4) for (let z = -100; z <= 100; z += 4) if (Math.hypot(x - bx, z - bz) >= 16) cand.push([x, z]);
  cand.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
  for (const [x, z] of cand) if (!solids.some(s => s[4] > 3 && s[0] < x + 12 && s[3] > x - 12 && s[2] < z + 12 && s[5] > z - 12)) { newSpot = [x, z]; break; }
  // the build-layout search of buildTest section 1 (unchanged there): nearest free 3x3-ish block with tiles under it
  const tileHas = (x, z) => tiles.some(t => t.gx === tIdx(x) && t.gz === tIdx(z));
  const srvFree = (bb) => !solids.some(a => a[4] > bb[1] + 0.35 && ov(a, bb));
  const fl = (gx, gz, L) => [gx * 4, 3 * L - 0.3, gz * 4, gx * 4 + 4, 3 * L - 0.1, gz * 4 + 4];
  const rm = (gx, gz, L) => [gx * 4, 3 * L - 0.1, gz * 4, gx * 4 + 4, 3 * L + 2.9, gz * 4 + 4];
  const wl = (gx, gz, d, L) => d === 0 ? [gx * 4, 3 * L - 0.25, (gz + 1) * 4 - 0.125, gx * 4 + 4, 3 * L + 2.95, (gz + 1) * 4 + 0.125] : [(gx + 1) * 4 - 0.125, 3 * L - 0.25, gz * 4, (gx + 1) * 4 + 0.125, 3 * L + 2.95, gz * 4 + 4];
  const layoutFree = (g, z) => [0, 1, 2, 3].every(L => srvFree(fl(g, z, L))) && srvFree(rm(g + 1, z, 0)) && srvFree(wl(g + 2, z, 0, 0)) && srvFree(wl(g + 2, z, 0, 1))
    && srvFree(fl(g + 1, z + 1, 1)) && srvFree(fl(g + 2, z + 1, 1)) && srvFree(fl(g + 2, z + 2, 2)) && srvFree(wl(g + 1, z + 2, 1, 0))
    && [[g, z], [g + 1, z], [g + 2, z], [g + 1, z + 2]].every(([a, b]) => tileHas(a * 4 + 2, b * 4 + 2));
  let best = null;
  for (let gx = -14; gx <= 14; gx++) for (let gz = -14; gz <= 14; gz++) if (layoutFree(gx, gz) && (!best || Math.hypot(gx, gz) < Math.hypot(best[0], best[1]))) best = [gx, gz];
  if (!best) layoutFail++;
  let noCell = 0;
  for (const T of tiles) {
    const tcx = T.gx * 24, tcz = T.gz * 24; let cell = null;
    for (let dx = -10; dx <= 10 && !cell; dx += 4) for (let dz = -10; dz <= 10; dz += 4) {
      const gx = Math.floor((tcx + dx) / 4), gz = Math.floor((tcz + dz) / 4);
      const free = !T.solids.some(s => s[4] > 0.25 && ov(s, [gx * 4 - 0.3, -0.5, gz * 4 - 0.3, gx * 4 + 4.3, 3.6, gz * 4 + 4.3]));
      if (free && tIdx(gx * 4 + 2) === T.gx && tIdx(gz * 4 + 2) === T.gz) { cell = [gx, gz]; break; }
    }
    tilesAll++; if (!cell) { noCell++; tilesNoCell++; }
  }
  if (!oldSpot) oldFail++; if (!newSpot) newFail++; if (noCell) anyTileNoCell++;
  console.log(`seed ${seed}: layout ${best}, tiles ${tiles.length}, solids ${solids.length}, oldSpot ${oldSpot}, newSpot ${newSpot} (r ${newSpot ? Math.hypot(...newSpot).toFixed(0) : '-'}), tiles without a free cell ${noCell}`);
  c.ws.close(); await sleep(150); S.stop(); await sleep(300);
}
console.log(`SUMMARY seeds ${from}-${to}: layout search failed ${layoutFail}, old spot search failed ${oldFail}, new failed ${newFail}; tiles without a free cell ${tilesNoCell}/${tilesAll}; arenas with >= 1 such tile ${anyTileNoCell}`);
process.exit(0);
