import fs from 'node:fs';
let L=fs.readFileSync('clientTiles.mjs','utf8').split('\n');
const i=L.findIndex(l=>l.startsWith('const until = async'));
let j=i; while(!L[j].includes('return false; };')) j++;
L.splice(i,j-i+1,"const until = async (fn, ms, l) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await run(50); } ok(false, 'timeout ' + l); console.log(errors.slice(0, 4).join(' --- ')); return false; };");
fs.writeFileSync('clientTiles.mjs',L.join('\n'));
