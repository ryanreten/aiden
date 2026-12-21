import fs from 'node:fs';
let s = fs.readFileSync('walkTest.mjs', 'utf8');
const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('x ' + a.slice(0, 40)); s = s.replace(a, () => b); };
rep("  const c0 = A.count('tiles'); A.send('start', { bots: 0 });", "  const c0 = A.count('tiles'), ph1 = A.count('phase'); A.send('start', { bots: 0 });");
rep("await A.wait('phase', 12000, p => p.phase === 'PLAYING');", "await A.wait('phase', 12000, p => p.phase === 'PLAYING', ph1);");
fs.writeFileSync('walkTest.mjs', s);
