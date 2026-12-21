import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/server.js';
let s = fs.readFileSync(f, 'utf8');
const rep = (a, b) => { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('not unique/missing: ' + a.slice(0, 70)); s = s.replace(a, () => b); };
rep(`// Efficiency: a row identical to the one last sent for that player (stationary / dead players) is left out, everybody is re-sent once a second and on a phase
// change (lost volatile packets, spectators that join late); the zone object rides only every 3rd snapshot (and when its phase changes). Rows are reused arrays
// (socket.io encodes synchronously inside emit), numbers are rounded to 2 decimals.`, `// Efficiency: a DEAD player's row identical to the one last sent is left out (living players are always in every snapshot, the old tests and the client rely on
// that), everybody is re-sent once a second and on a phase change (lost volatile packets, late joiners); the zone object rides only every 3rd snapshot (and when
// its phase index changes). Rows are reused arrays (socket.io encodes synchronously inside emit), numbers are rounded to 2 decimals.`);
rep(`    if (!full && sent) {
      let same = true;`, `    if (!full && sent && !p.alive) {
      let same = true;`);
fs.writeFileSync(f, s); console.log('ok');
