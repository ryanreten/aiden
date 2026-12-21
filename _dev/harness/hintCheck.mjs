// quick static check of the exact assertion used in runAroundTest (so the full 40-minute-on-a-loaded-machine run does not need repeating for one line)
import fs from 'node:fs';
const html = fs.readFileSync('C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/index.html', 'utf8');
const m = new RegExp('<div id="clickToPlay"[^>]*>([\\s\\S]*?)</div>').exec(html), css = new RegExp('#clickToPlay \\{[^}]*\\}').exec(html);
const pass = !!m && /Click to look around/.test(m[1]) && !!css && css[0].includes('pointer-events: none');
console.log(pass ? 'PASS hint' : 'FAIL hint', !!m, !!css);
