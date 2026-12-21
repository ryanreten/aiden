import fs from 'node:fs';
const f = process.argv[2];
const j = JSON.parse(fs.readFileSync(f, 'utf8'));
const m4 = (t, q, s) => { const [x, y, z, w] = q; const [sx, sy, sz] = s;
  return [ (1-2*(y*y+z*z))*sx, (2*(x*y+z*w))*sx, (2*(x*z-y*w))*sx, 0, (2*(x*y-z*w))*sy, (1-2*(x*x+z*z))*sy, (2*(y*z+x*w))*sy, 0, (2*(x*z+y*w))*sz, (2*(y*z-x*w))*sz, (1-2*(x*x+y*y))*sz, 0, t[0], t[1], t[2], 1 ]; };
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c*4+r] += a[k*4+r] * b[c*4+k]; return o; };
const world = {};
function walk(i, pm) { const n = j.nodes[i]; const lm = n.matrix || m4(n.translation || [0,0,0], n.rotation || [0,0,0,1], n.scale || [1,1,1]); const wm = mul(pm, lm); world[n.name] = [wm[12], wm[13], wm[14]]; (n.children || []).forEach(c => walk(c, wm)); }
const I = [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
j.scenes[0].nodes.forEach(i => walk(i, I));
let ymin = 1e9, ymax = -1e9;
for (const n of j.nodes) if (n.mesh !== undefined && /Super/i.test(n.name)) { const a = j.accessors[j.meshes[n.mesh].primitives[0].attributes.POSITION]; ymin = Math.min(ymin, a.min[1]); ymax = Math.max(ymax, a.max[1]); console.log('body POSITION min', a.min.map(v=>+v.toFixed(3)), 'max', a.max.map(v=>+v.toFixed(3))); }
const g = (n) => world[n];
console.log('height (mesh bbox, bind pose?)', (ymax - ymin).toFixed(3), 'head bone y', g('Head')[1].toFixed(3), 'neck y', g('neck_01')[1].toFixed(3), 'pelvis y', g('pelvis')[1].toFixed(3), 'foot y', g('foot_l')[1].toFixed(3), 'hand_r', g('hand_r').map(v => +v.toFixed(3)), 'upperarm_r', g('upperarm_r').map(v => +v.toFixed(3)));
const H = ymax - ymin, headTop = ymax, headBase = g('neck_01')[1];
console.log('head approx height (neck_01 -> top)', (headTop - headBase).toFixed(3), '=> heads tall (neck to top as head, rough):', (H / ((headTop - g('neck_01')[1]) + 0.04)).toFixed(2), '; shoulder width (upperarm_l - upperarm_r)', Math.abs(g('upperarm_l')[0] - g('upperarm_r')[0]).toFixed(3), '; leg length hip->foot', (g('thigh_l')[1] - g('foot_l')[1]).toFixed(3));
console.log('pose is', Math.abs(g('hand_r')[0]) > 0.6 ? 'T-pose-like (arms out)' : 'A/relaxed pose', '; handR-x', g('hand_r')[0].toFixed(3));
