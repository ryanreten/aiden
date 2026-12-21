import fs from 'node:fs';
let s = fs.readFileSync('dropTest.mjs', 'utf8');
const a = "const jd = jerk('dive', 60), jg = jerk('glide');";
const b = "const jd = jerk('dive', 60), jg = jerk('glide');\n{ const gi = []; for (let i = 2; i < cams.length; i++) { if (cams[i][3] !== 'glide') continue; const a1 = cams[i - 2], b1 = cams[i - 1], c1 = cams[i]; gi.push([Math.hypot((c1[0] - b1[0]) - (b1[0] - a1[0]), (c1[1] - b1[1]) - (b1[1] - a1[1]), (c1[2] - b1[2]) - (b1[2] - a1[2])), i, c1[1]]); } gi.sort((x, y) => y[0] - x[0]); console.log('INFO worst glide frames (mm, idx, cam y): ' + gi.slice(0, 5).map(g => `${(g[0] * 1000).toFixed(1)}@${g[1]} y${g[2].toFixed(1)}`).join(' | ') + ` | deployFrame ${deployFrame} of ${cams.length}`); }";
if (!s.includes(a)) console.log('MISSING'); else s = s.replace(a, b);
fs.writeFileSync('dropTest.mjs', s);
