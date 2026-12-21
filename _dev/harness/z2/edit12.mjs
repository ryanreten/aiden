import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/heroes.js';
let s = fs.readFileSync(f, 'utf8');
const a = "a.gw > 0.9 && a.sp > 1.0 && (a.w[B_RUN] + a.w[B_BACK]) > 0.5;";
if (s.indexOf(a) < 0 || s.indexOf(a, s.indexOf(a) + 1) >= 0) throw new Error('anchor');
s = s.replace(a, () => "a.gw > 0.9 && a.sp > 1.0 && (a.w[B_RUN] + a.w[B_BACK]) > 0.5 && abs(a.s) < 0.4; // not while strafing: the legs run along a warped direction there and a pinned foot would be dragged off its point");
fs.writeFileSync(f, s); console.log('ok');
