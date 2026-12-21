import fs from 'node:fs';
let L = fs.readFileSync('buildTest.mjs', 'utf8').split('\n');
const i = L.findIndex(l => l.includes("if (process.env.SHOWREJ)"));
L.splice(i, 4, "  if (process.env.SHOWREJ) note('server rejections:\n' + S.state.out.split('\n').filter(l => l.includes('[build] rejected')).join('\n'));");
fs.writeFileSync('buildTest.mjs', L.join('\n'));
