import fs from 'node:fs';
const f = process.argv[2]; const b = fs.readFileSync(f); const jl = b.readUInt32LE(12); const j = JSON.parse(b.subarray(20, 20 + jl).toString());
const bytes = { rotation: 0, translation: 0, scale: 0, times: 0 }; const seen = new Set();
const sz = (i) => { const a = j.accessors[i]; return a.count * { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type] * 4; };
let keep = 0;
for (const an of j.animations) for (const ch of an.channels) { const s = an.samplers[ch.sampler]; const nn = j.nodes[ch.target.node].name; bytes[ch.target.path] += sz(s.output); if (!seen.has(s.input)) { seen.add(s.input); bytes.times += sz(s.input); }
  if (ch.target.path === 'rotation' || (ch.target.path === 'translation' && nn === 'pelvis')) keep += sz(s.output) + sz(s.input); }
const MB = (n) => (n / 1048576).toFixed(2) + ' MB';
console.log(Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, MB(v)])), 'total anim', MB(Object.values(bytes).reduce((a, c) => a + c, 0)), '| after dropping scale + non-pelvis translation:', MB(keep), '(raw float32, times counted per sampler input)');
