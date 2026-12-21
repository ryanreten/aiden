import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/server.js';
let s = fs.readFileSync(f, 'utf8');
const rep = (a, b) => { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('not unique/missing: ' + a.slice(0, 70)); s = s.replace(a, () => b); };
rep(`  let samples = [], tStart = Date.now(), cpu0 = process.cpuUsage();
  setInterval(() => {`, `  const sect = {}; // per-section time inside the tick (sum / max ms per 10 s window)
  const timed = (nm, fn) => function (...args) { const t0 = process.hrtime.bigint(); const r = fn.apply(this, args); const ms = Number(process.hrtime.bigint() - t0) / 1e6; const q = sect[nm] || (sect[nm] = { sum: 0, max: 0 }); q.sum += ms; if (ms > q.max) q.max = ms; return r; };
  updateBots = timed('bots', updateBots); emitSnap = timed('snap', emitSnap); updateTiles = timed('tiles', updateTiles); updateStorm = timed('storm', updateStorm);
  updateDrop = timed('drop', updateDrop); updateReloads = timed('reloads', updateReloads); updateUses = timed('uses', updateUses);
  let samples = [], tStart = Date.now(), cpu0 = process.cpuUsage();
  setInterval(() => {`);
rep(`    samples = []; tStart = now; cpu0 = process.cpuUsage();`, `    console.log('[tick] sections ms/tick (max): ' + Object.entries(sect).map(([k, v]) => \`\${k} \${(v.sum / n).toFixed(3)} (\${v.max.toFixed(1)})\`).join(', '));
    for (const k of Object.keys(sect)) delete sect[k];
    samples = []; tStart = now; cpu0 = process.cpuUsage();`);
fs.writeFileSync(f, s); console.log('ok');
