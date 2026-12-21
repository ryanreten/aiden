import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/_dev/harness/z2/footLab.mjs';
let s = fs.readFileSync(f, 'utf8');
const a = s.indexOf('  // stance: lower foot');
const b = s.indexOf('  sl.sort(');
if (a < 0 || b < 0) throw new Error('nf');
s = s.slice(0, a) + `  // support foot = the lower ankle of each frame, while it is within 0.10 m of the lowest height seen (stance); its world speed = foot slide
  const ys = rec.flatMap((e) => [e.l.y, e.r.y]); const lo = Math.min(...ys);
  const sl = [];
  for (let i = 1; i < rec.length; i++) {
    const a = rec[i - 1], b = rec[i], s0 = a.l.y <= a.r.y ? 'l' : 'r';
    const p0 = a[s0], p1 = b[s0];
    if (p0.y < lo + 0.10 && p1.y < lo + 0.10 && (b.l.y <= b.r.y ? 'l' : 'r') === s0) sl.push(Math.hypot(p1.x - p0.x, p1.z - p0.z) / dt);
  }
` + s.slice(b);
fs.writeFileSync(f, s); console.log('ok');
