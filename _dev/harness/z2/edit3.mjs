import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/heroes.js';
let s = fs.readFileSync(f, 'utf8');
const a = s.indexOf("  let sum = 0, cnt = 0;\n  for (const P of pos) {\n    const ys = P.map((e) => e[0])");
const b = s.indexOf("export function installHeroMocap");
if (a < 0 || b < 0) throw new Error('nf');
s = s.slice(0, a) + `  // support foot = the lower ankle of each frame (within 0.15 m of the lowest height) while it moves backward relative to the hips: its mean speed = the ground speed this table covers at x1
  const lo = Math.min(...pos[0].map((e) => e[0]), ...pos[1].map((e) => e[0]));
  let sum = 0, cnt = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, s0 = pos[0][i][0] <= pos[1][i][0] ? 0 : 1;
    if ((pos[0][j][0] <= pos[1][j][0] ? 0 : 1) !== s0) continue;
    const a = pos[s0][i], b = pos[s0][j]; if (a[0] > lo + 0.15 || b[0] > lo + 0.15) continue;
    const vz = (b[1] - a[1]) / dt; if (vz < -0.5) { sum += -vz; cnt++; }
  }
  return cnt ? (sum / cnt) * (DIM[hk] || DIM.captain).s : 0;
}
` + s.slice(b);
fs.writeFileSync(f, s); console.log('edit3 ok');
