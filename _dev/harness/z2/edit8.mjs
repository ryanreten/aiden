import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/heroes.js';
let s = fs.readFileSync(f, 'utf8');
function rep(a, b) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('anchor not unique/found: ' + a.slice(0, 70)); s = s.replace(a, () => b); }
rep("    if (f.on) { f.x -= vcx * dt; f.z -= vcz * dt; }", "    if (f.on || f.w > 0.01) { f.x -= vcx * dt; f.z -= vcz * dt; } // the pinned ground point stays put while the body moves over it (also while fading out)");
rep("if (!f.on && running && stance && back < -0.25 * vl) { f.on = true; f.x = A[0]; f.z = A[2]; }", "if (!f.on && running && stance && back < -0.25 * vl) { f.on = true; f.x = A[0]; f.z = A[2]; f.w = Math.max(f.w, 0.5); }");
rep("    f.w += ((f.on ? 1 : 0) - f.w) * (1 - Math.exp(-35 * dt));", "    f.w += ((f.on ? 1 : 0) - f.w) * (1 - Math.exp(-(f.on ? 60 : 14) * dt)); // snaps on at touch-down, lets go over ~70 ms while the foot lifts");
fs.writeFileSync(f, s); console.log('edit8 ok');
