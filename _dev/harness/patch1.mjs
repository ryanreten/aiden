import fs from 'node:fs';
let s = fs.readFileSync('buildTest.mjs', 'utf8');
const a = s.indexOf('  // a 3x3 block of free ground cells');
const b = s.indexOf('  const [gx0, gz0] = best');
const repl = `  // find a spot where every piece of the layout is free of solids (same overlap rule as the server) and has a tile under it
  const srvFree = (bb) => !solids.some(a => a[4] > bb[1] + 0.35 && ov(a, bb));
  const fl = (gx, gz, L) => [gx * 4, 3 * L - 0.3, gz * 4, gx * 4 + 4, 3 * L - 0.1, gz * 4 + 4];
  const rm = (gx, gz, L) => [gx * 4, 3 * L - 0.1, gz * 4, gx * 4 + 4, 3 * L + 2.9, gz * 4 + 4];
  const wl = (gx, gz, d, L) => d === 0 ? [gx * 4, 3 * L - 0.25, (gz + 1) * 4 - 0.125, gx * 4 + 4, 3 * L + 2.95, (gz + 1) * 4 + 0.125] : [(gx + 1) * 4 - 0.125, 3 * L - 0.25, gz * 4, (gx + 1) * 4 + 0.125, 3 * L + 2.95, gz * 4 + 4];
  const layoutFree = (g, z) => [0, 1, 2, 3].every(L => srvFree(fl(g, z, L))) && srvFree(rm(g + 1, z, 0)) && srvFree(wl(g + 2, z, 0, 0)) && srvFree(wl(g + 2, z, 0, 1))
    && srvFree(fl(g + 1, z + 1, 1)) && srvFree(fl(g + 2, z + 1, 1)) && srvFree(fl(g + 2, z + 2, 2)) && srvFree(wl(g + 1, z + 2, 1, 0))
    && [[g, z], [g + 1, z], [g + 2, z], [g + 1, z + 2]].every(([a, b]) => tileHas(a * 4 + 2, b * 4 + 2));
  let best = null;
  for (let gx = -14; gx <= 14; gx++) for (let gz = -14; gz <= 14; gz++) if (layoutFree(gx, gz) && (!best || Math.hypot(gx, gz) < Math.hypot(best[0], best[1]))) best = [gx, gz];
  ok(!!best, \`free build layout found at cell \${best}\`);
`;
s = s.slice(0, a) + repl + s.slice(b);
fs.writeFileSync('buildTest.mjs', s);
