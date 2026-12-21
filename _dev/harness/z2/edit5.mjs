import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/visuals.js';
let s = fs.readFileSync(f, 'utf8');
function rep(a, b) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('anchor not unique/found: ' + a.slice(0, 70)); s = s.replace(a, () => b); }
rep("  let role = state.alive === false ? 'dead' : (state.anim || 'aim');\n  if (role === 'idle' && state.weapon) role = 'aim';",
    "  let role = state.alive === false ? 'dead' : (state.anim || 'aim');\n  if (role === 'sprint' && !rig.heroAnim && !(rig.actions && rig.actions.sprint)) role = 'run'; // style6 Z2: rigs without a sprint clip run\n  if (role === 'idle' && state.weapon) role = 'aim';");
rep("const s = Math.sin(t * Math.PI * 2.1) * Math.exp(-t * 3.0), k = 0.17 * rig.squashPow;", "const s = Math.sin(t * Math.PI * 2.1) * Math.exp(-t * 3.0), k = (rig._ha && rig._ha.mc ? 0.07 : 0.17) * rig.squashPow; // style6 Z2: the mocap legs already carry the landing, so the squash is subtle there");
fs.writeFileSync(f, s); console.log('edit5 ok');
