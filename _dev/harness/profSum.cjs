const fs = require('fs'); const p = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const self = new Map(); const byId = new Map(p.nodes.map(n => [n.id, n]));
const dt = p.timeDeltas; let tot = 0;
p.samples.forEach((id, i) => { const n = byId.get(id), d = (dt[i] || 0) / 1000; tot += d; const cf = n.callFrame; const k = cf.functionName + ' ' + cf.url.split('/').pop() + ':' + cf.lineNumber; self.set(k, (self.get(k) || 0) + d); });
console.log('total sampled ms', tot.toFixed(0));
[...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, +process.argv[3] || 30).forEach(([k, v]) => console.log(v.toFixed(1).padStart(9), 'ms', k));
