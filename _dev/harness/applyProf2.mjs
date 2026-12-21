import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/server.js';
let s = fs.readFileSync(f, 'utf8');
const a = `if (process.env.TICK_PROFILE) {
  let samples = [], tStart = Date.now(), cpu0 = process.cpuUsage();`;
if (s.split(a).length !== 2) throw new Error('x');
s = s.replace(a, () => `if (process.env.TICK_PROFILE) {
  for (const nm of ['newArena', 'beginMoveTiles']) { // one-off heavy calls: log how long they block the event loop
    const fn = { newArena, beginMoveTiles }[nm];
    const wrapped = function (...args) { const t0 = process.hrtime.bigint(); const r = fn.apply(this, args); console.log(\`[tick] \${nm} blocked the loop for \${(Number(process.hrtime.bigint() - t0) / 1e6).toFixed(1)} ms\`); return r; };
    if (nm === 'newArena') newArena = wrapped; else beginMoveTiles = wrapped;
  }
  let samples = [], tStart = Date.now(), cpu0 = process.cpuUsage();`);
fs.writeFileSync(f, s); console.log('ok');
