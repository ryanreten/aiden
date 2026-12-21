import { setup, v3 } from './common.mjs';
const H = await setup(); const { Z, B } = H; const dir = v3(0,0,-1);
console.log('front profile z at x=0 / x=0.03 / x=0.06 by y:');
for (let y = 1.58; y <= 1.82; y += 0.01) { const r = [0,0.03,0.06].map(x => { const h = Z.head.hit(v3(x, y, 0.4), dir, 1); return h ? (0.4 - h.t).toFixed(3) : '  -  '; }); console.log(y.toFixed(2), r.join(' ')); }
console.log('side width (x extent) by y:');
for (let y = 1.60; y <= 1.80; y += 0.02) { const h1 = Z.head.hit(v3(0.3, y, -0.02), v3(-1,0,0), 1), h2 = Z.head.hit(v3(-0.3, y, -0.02), v3(1,0,0), 1); console.log(y.toFixed(2), h1 ? (0.3 - h1.t).toFixed(3) : '-', h2 ? (-0.3 + h2.t).toFixed(3) : '-'); }
console.log('back z at x=0 by y:'); for (let y = 1.60; y <= 1.80; y += 0.04) { const h = Z.head.hit(v3(0, y, -0.4), v3(0,0,1), 1); console.log(y.toFixed(2), h ? (-0.4 + h.t).toFixed(3) : '-'); }
const e = B.parts.Eyes.geometry; e.computeBoundingBox(); console.log('eyes bbox', e.boundingBox.min.toArray().map(v=>v.toFixed(3)), e.boundingBox.max.toArray().map(v=>v.toFixed(3)));
