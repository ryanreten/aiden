import fs from 'node:fs';
let s = fs.readFileSync('walkTest.mjs', 'utf8');
const a = "  A.send('endTest', {}); await A.wait('phase', 8000";
if (s.split(a).length !== 2) throw new Error('x');
s = s.replace(a, () => "  await A.wait('phase', 12000, p => p.phase === 'PLAYING'); // (endTest only works once the 5 s countdown is over: without this the analysis finishing early raced it, on the old server too)\n" + a);
fs.writeFileSync('walkTest.mjs', s);
