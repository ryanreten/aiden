import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/_dev/harness/z2/footLab.mjs';
let s = fs.readFileSync(f, 'utf8');
s = s.replace("if (i > 90) rec.push({ l: vl.clone(), r: vr.clone() });", "if (i > 90) rec.push({ l: vl.clone(), r: vr.clone(), rx: rig.root.position.x, rz: rig.root.position.z });");
const a = s.indexOf('  // support foot');
const b = s.indexOf('  sl.sort(');
s = s.slice(0, a) + `  // support foot = the lower ankle of the frame, within 0.15 m of the lowest height seen, moving BACKWARD relative to the body (it is carrying the weight); its world speed = foot slide
  const ys = rec.flatMap((e) => [e.l.y, e.r.y]); const lo = Math.min(...ys);
  const sl = [], dx = vx / speed, dz = vz / speed;
  for (let i = 1; i < rec.length; i++) {
    const a = rec[i - 1], b = rec[i], s0 = a.l.y <= a.r.y ? 'l' : 'r';
    if ((b.l.y <= b.r.y ? 'l' : 'r') !== s0) continue;
    const p0 = a[s0], p1 = b[s0]; if (!(p0.y < lo + 0.15 && p1.y < lo + 0.15)) continue;
    const rvx = ((p1.x - b.rx) - (p0.x - a.rx)) / dt, rvz = ((p1.z - b.rz) - (p0.z - a.rz)) / dt;
    if (rvx * dx + rvz * dz > -0.3 * speed) continue;
    sl.push(Math.hypot(p1.x - p0.x, p1.z - p0.z) / dt);
  }
` + s.slice(b);
fs.writeFileSync(f, s); console.log('ok');
