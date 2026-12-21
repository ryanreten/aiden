import fs from 'node:fs';
const root = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/';
let s = fs.readFileSync(root + 'server.js', 'utf8');
const names = ['botThink', 'botFall', 'botGround', 'botPickLanding', 'botFindLoot', 'botAcquire', 'botMove', 'botWaypoint', 'botPickHouse', 'botShoot', 'fireFrom', 'traceShot', 'botLOS', 'applyDamage', 'eliminate', 'removeTile', 'tileLoot', 'emitSnap', 'botSwitch'];
let inj = '\nconst _dbgSlow = (nm, fn) => function (...a) { const t0 = process.hrtime.bigint(); const r = fn.apply(this, a); const ms = Number(process.hrtime.bigint() - t0) / 1e6; if (ms > 4) console.log(`[slow] ${nm} ${ms.toFixed(1)} ms`); return r; };\n';
for (const n of names) inj += `try { ${n} = _dbgSlow('${n}', ${n}); } catch (e) {}\n`;
s = s.replace("server.listen(PORT, HOST, () => {", () => inj + "server.listen(PORT, HOST, () => {");
fs.writeFileSync(root + 'server.dbg.tmp.js', s);
