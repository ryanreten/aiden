import fs from 'node:fs';
const P = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/';
function patch(file, pairs) {
  let s = fs.readFileSync(P + file, 'utf8');
  for (const [a, b] of pairs) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error(file + ' anchor not unique/found: ' + a.slice(0, 80)); s = s.replace(a, () => b); }
  fs.writeFileSync(P + file, s);
}
patch('heroAnim.js', [
  ["if (Math.abs(phi) > 1.9) { this.back = 1; pt = _cl(phi - Math.sign(phi) * Math.PI, -1.2, 1.2); } else pt = _cl(phi, -1.3, 1.3);", "if (Math.abs(phi) > 1.9) { this.back = 1; pt = _cl(phi - Math.sign(phi) * Math.PI, -0.9, 0.9); } else pt = _cl(phi, -0.95, 0.95); // <= 54 degrees: more twists the skinned waist"],
]);
patch('heroes.js', [
  ["const pt = cl(Math.atan2(a.s, max(a.f, 0.02)), -1.35, 1.35) * min(1, wRun * 2);", "const pt = cl(Math.atan2(a.s, max(a.f, 0.02)), -1.0, 1.0) * min(1, wRun * 2);"],
  ["    TGT[TRY] += -0.1 * aw; TGT[NRY] += 0.1 * aw;\n  }", "    TGT[TRY] += -0.1 * aw; TGT[NRY] += 0.1 * aw;\n    if (a.mc) { const d = 0.6 * aw * max(0, TGT[TRX]), dh = 0.4 * aw * max(0, TGT[HRX]); TGT[TRX] -= d; TGT[HRX] -= dh; TGT[NRX] += d * 0.8; } // style6 Z2: the mocap run leans forward ~25 degrees: while aiming the chest stands up so the weapon is not pushed into the face\n  }"],
]);
console.log('edit11 ok');
