import fs from 'node:fs';
let s = fs.readFileSync('walkTest.mjs', 'utf8');
const a = "  A.send('endTest', {}); await A.wait('phase', 8000, p => p.phase === 'LOBBY' || p.phase === 'ENDED'); await sleep(300);\n  await A.wait('phase', 15000, p => p.phase === 'LOBBY'); await sleep(400);";
if (s.split(a).length !== 2) throw new Error('x');
s = s.replace(a, () => "  const ph0 = A.count('phase'); A.send('endTest', {}); // (wait only for NEW phase events: the old ones made the second wait return at once)\n  await A.wait('phase', 20000, p => p.phase === 'LOBBY', ph0); await sleep(400);");
fs.writeFileSync('walkTest.mjs', s);
