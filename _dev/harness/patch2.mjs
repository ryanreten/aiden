import fs from 'node:fs';
let s = fs.readFileSync('buildTest.mjs', 'utf8');
const rep = (a, b) => { if (!s.includes(a)) throw new Error('missing ' + a.slice(0, 50)); s = s.replace(a, () => b); };
rep("async function tryBuild(c, msg, ms = 450) { const n0 = c.count('build'); c.send('build', msg); return await c.wait('build', ms, b => b.by === c.id, n0); }",
    "async function tryBuild(c, msg, ms = 450) { const n0 = c.count('build'); c.send('build', msg); const r = await c.wait('build', ms, b => b.by === c.id, n0); await sleep(110); return r; } // 110 ms keeps under the turbo-build token bucket");
rep("const S = startServer(port, { BUS_SECONDS: '6', ...env });", "const S = startServer(port, { BUS_SECONDS: '6', BUILD_DEBUG: '1', ...env });");
rep("const midAir = await tryBuild(A, { kind: 'floor', gx: gx0 + 2, gz: gz0 + 1, mat: 'wood', lvl: 1 });", "const midAir = await tryBuild(A, { kind: 'floor', gx: gx0 + 2, gz: gz0 + 2, mat: 'wood', lvl: 1 });");
rep("ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));\n  for (const c of [A, B, C]) c.ws.close();", "ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));\n  if (process.env.SHOWREJ) note('server rejections:\n' + S.state.out.split('\n').filter(l => l.includes('[build] rejected')).join('\n'));\n  for (const c of [A, B, C]) c.ws.close();");
fs.writeFileSync('buildTest.mjs', s);
