import fs from 'node:fs';
let s = fs.readFileSync('strip.html', 'utf8');
const a = "const UBC = q.get('ubc') === '1', KEY";
if (!s.includes(a)) throw new Error('nf1');
s = s.replace(a, "const UBCM = q.get('ubc'), UBC = UBCM === '1' || UBCM === '2', KEY");
const b = "V.setHeroModelBase('/z2heroes/');";
if (!s.includes(b)) throw new Error('nf2');
s = s.replace(b, "V.setHeroModelBase(UBCM === '2' ? '/pub/heroes/' : '/z2heroes/');");
fs.writeFileSync('strip.html', s); console.log('ok');
