import fs from 'node:fs';
let s = fs.readFileSync('../scout/run.mjs', 'utf8');
s = s.replace("const PORT = 3990, DBG = 9690;", "const PORT = 3991, DBG = 9691;");
s = s.replace("heroscout-profile-9690", "z2-profile-9691").replace("heroscout-profile-9690", "z2-profile-9691");
s = s.replace(/const MAP = \{[\s\S]*?\n\};/, "const PUBD = path.resolve(SCOUT, '..', '..', '..', 'public');\nconst MAP = { '/pub/': PUBD, '/': SCOUT };");
s = s.replace("for (const pre of Object.keys(MAP).sort((a, b) => b.length - a.length)) { if (u.startsWith(pre)) { file = path.join(MAP[pre], u.slice(pre.length)); break; } }",
  "for (const pre of Object.keys(MAP).sort((a, b) => b.length - a.length)) { if (u.startsWith(pre)) { file = path.join(MAP[pre], u.slice(pre.length)); break; } }\n  if (file && !fs.existsSync(file) && !u.startsWith('/pub/')) { const alt = path.join(PUBD, u); if (fs.existsSync(alt)) file = alt; }");
s = s.replace("'HEROSCOUT ' + new Date().toISOString().slice(0, 19) + ' hero scout renders\n'", "'Z2 ' + new Date().toISOString().slice(11, 19) + ' animation strips\n'");
s = s.replace("startsWith('HEROSCOUT')", "startsWith('Z2 ')");
s = s.replace("/scout.html${j.q}", "/strip.html${j.q}");
// replace the per-job body
const a = s.indexOf("    let ok = false;"), b = s.indexOf("  }\n} finally {");
s = s.slice(0, a) + `    let ok = false;
    for (let i = 0; i < 400; i++) { await sleep(500); try { if (await ev('window.__done === true', 5000)) { ok = true; break; } } catch (e) { /* loading */ } }
    const info = JSON.parse(await ev('JSON.stringify({err: window.__err || null, log: window.__log || null, shots: Object.keys(window.__strips || {})})'));
    report[j.out] = { ok, wallMs: Date.now() - t0, ...info, logs: logs.slice(0, 10) };
    for (const sh of info.shots) { const d = await ev('(window.__strips[' + JSON.stringify(sh) + "] && typeof window.__strips[" + JSON.stringify(sh) + "] === 'string') ? window.__strips[" + JSON.stringify(sh) + '] : null', 60000); if (d) fs.writeFileSync(path.join(SHOTS, j.out + '-' + sh + '.png'), Buffer.from(d.split(',')[1], 'base64')); }
    console.log(j.out, JSON.stringify(report[j.out]).slice(0, 700));
` + s.slice(b);
s = s.replace("fs.writeFileSync(path.join(SCOUT, 'out.json'), JSON.stringify(report, null, 1));", "fs.writeFileSync(path.join(SCOUT, 'out.json'), JSON.stringify(report, null, 1));");
fs.writeFileSync('run.mjs', s); console.log('run.mjs written');
