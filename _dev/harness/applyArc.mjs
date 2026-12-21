import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/server.js';
let s = fs.readFileSync(f, 'utf8');
const a = `      const tr = traceShot(from, cd, dist, p.id);
      if (tr.hit && tr.hit.type !== 'player') continue; // blocked by solid / build / terrain`;
if (s.split(a).length !== 2) throw new Error('arc text');
s = s.replace(a, () => `      const tr = traceShot(from, cd, dist, first.id); // (skip the first victim: the ray starts inside its box, which would hide every wall behind it)
      if (tr.hit && tr.hit.type !== 'player') continue; // blocked by solid / build / terrain`);
fs.writeFileSync(f, s); console.log('ok');
