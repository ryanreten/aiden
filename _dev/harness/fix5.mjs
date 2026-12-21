import fs from 'node:fs';
let s=fs.readFileSync('clientTiles.mjs','utf8');
const a=s.indexOf("console.log(errors.slice(0,4).join('"); const b=s.indexOf("')); return false; };",a);
s=s.slice(0,a)+"console.log(errors.slice(0, 4).join('\n---\n'"+s.slice(b+2);
fs.writeFileSync('clientTiles.mjs',s);
