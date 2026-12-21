import fs from 'node:fs';
import { ROOT } from './lib.mjs';
import { setup } from './common.mjs';
import { buildHero, heroCfg } from './build.mjs';
// usage: node runbuild.mjs <outDir> <kai:0,kai:1,captain:0,...>
const out = process.argv[2] || ROOT + '/tmp/z1/out', list = (process.argv[3] || 'kai:0,kai:1').split(',').map((s) => s.split(':')); fs.mkdirSync(out, { recursive: true });
import { DEFS } from './heroes.mjs';
const BODY_SCALE = { kai: DEFS.kai.bodyScale, captain: DEFS.captain.bodyScale };
const H = await setup(); let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(out + '/heroes.json', 'utf8')); } catch (e) { /**/ }
for (const [which, v] of list) {
  const t0 = Date.now(); const r = await buildHero(which, +v, `${out}/${which}_${v}.glb`, H);
  cfg[`${which}_${v}`] = heroCfg(r.bboxH, BODY_SCALE[which] || 1); cfg[`${which}_${v}`].runSpeed = +(6.23 * (cfg[`${which}_${v}`].height / r.bboxH)).toFixed(2);
  console.log(which, v, JSON.stringify(r), Date.now() - t0, 'ms');
}
fs.writeFileSync(out + '/heroes.json', JSON.stringify(cfg, null, 1));
