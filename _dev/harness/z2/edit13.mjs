import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/heroes.js';
let s = fs.readFileSync(f, 'utf8');
const a = "const pt = cl(Math.atan2(a.s, max(a.f, 0.02)), -1.0, 1.0) * min(1, wRun * 2);";
if (s.indexOf(a) < 0) throw new Error('anchor');
s = s.replace(a, () => "const pt = cl(Math.atan2(a.s, max(a.f, 0.02)), -1.3, 1.3) * min(1, wRun * 2);");
fs.writeFileSync(f, s); console.log('ok');
