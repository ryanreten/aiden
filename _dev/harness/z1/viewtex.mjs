import { decodePNG, encodePNG, downscale } from './png.mjs';
import { UBC_TEX, UBC_BASE, ROOT } from './lib.mjs';
import fs from 'node:fs';
const a = decodePNG(UBC_TEX + '/T_Superhero_Male_Ligh.png'); console.log(a.w, a.h);
const b = decodePNG(UBC_BASE + '/T_Superhero_Male_Dark.png'); console.log(b.w, b.h);
fs.mkdirSync(ROOT + '/tmp/z1', { recursive: true });
fs.writeFileSync(ROOT + '/tmp/z1/light512.png', encodePNG(downscale(a, 512, 512), true));
fs.writeFileSync(ROOT + '/tmp/z1/dark512.png', encodePNG(downscale(b, 512, 512), true));
