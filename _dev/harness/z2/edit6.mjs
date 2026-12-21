import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/game.js';
let s = fs.readFileSync(f, 'utf8');
function rep(a, b) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('anchor not unique/found: ' + a.slice(0, 70)); s = s.replace(a, () => b); }
rep("}), fontsReady]).then(([models]) => { S.models = models; }, (e) => {", "}), fontsReady, V.loadAnimPack ? V.loadAnimPack() : null]).then(([models]) => { S.models = models; }, (e) => { // style6 Z2: the animation pack (~0.5 MB) loads in parallel behind the loading screen; a failure is silent (procedural animation)");
rep("else if (wl > 0) me.anim = fwd < 0 ? 'back' : fwd === 0 ? (str < 0 ? 'strafeL' : 'strafeR') : 'run';", "else if (wl > 0) me.anim = fwd < 0 ? 'back' : fwd === 0 ? (str < 0 ? 'strafeL' : 'strafeR') : (S.sprinting ? 'sprint' : 'run'); // style6 Z2: 'sprint' while Shift-sprinting (network anim index 13)");
fs.writeFileSync(f, s); console.log('edit6 ok');
