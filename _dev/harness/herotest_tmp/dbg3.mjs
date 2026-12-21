import * as THREE from 'three';
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
const mkCanvas = () => { const c = { width: 64, height: 64, getContext() { return new Proxy({}, { get(t, k) { if (k === 'canvas') return c; if (k in t) return t[k]; if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); if (k === 'measureText') return () => ({ width: 10 }); return () => {}; }, set(t, k, v) { t[k] = v; return true; } }); } }; return c; };
globalThis.document = { createElement: () => mkCanvas(), createElementNS: () => mkCanvas() }; globalThis.addEventListener = () => {};
const V = await import('file:///C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/visuals.js');
const DIR = 'C:/Users/thisi/.claude/jobs/9fc45d8a/tmp/harness/herotest_data';
const srv = http.createServer((req, res) => { const f = path.join(DIR, req.url.split('?')[0].slice(1)); if (!fs.existsSync(f)) { res.statusCode = 404; return res.end(); } const b = fs.readFileSync(f); res.setHeader('content-length', b.length); res.end(b); });
await new Promise(r => srv.listen(3823, '127.0.0.1', r)); V.setHeroModelBase('http://127.0.0.1:3823/');
const ol = console.log, ow = console.warn; console.log = () => {}; console.warn = () => {}; await V.loadHeroModels(); console.log = ol; console.warn = ow;
for (const key of ['captain', 'nova']) {
  const r = V.makeCharacter({}, key, '#fff', { variant: 0 }); r.root.position.set(0, 0, 0);
  const feet = []; r.glb.body.traverse(o => { if (o.isBone && /^(footr|footl|toesr|toesl|foot)/i.test(o.name)) feet.push(o); });
  console.log(key, 'feet bones', feet.map(f => f.name).join(','), 'clip dur', r.glb.tpl.table.run.clip.duration);
  const foot = feet.find(f => /footr/i.test(f.name)) || feet[0];
  const p = new THREE.Vector3(), rows = [];
  for (let i = 0; i < 90; i++) { V.animateCharacter(r, { anim: 'run', yaw: 0, pitch: 0, alive: true, weapon: null }, 1 / 60); r.root.updateMatrixWorld(true); foot.getWorldPosition(p); rows.push([p.y, -p.z]); }
  // stance = foot lowest 40%: forward coordinate velocity there (negative = foot moves backwards relative to the body)
  const ys = rows.map(r => r[0]).sort((a, b) => a - b), thr = ys[Math.floor(ys.length * 0.35)];
  const vs = []; for (let i = 1; i < rows.length; i++) if (rows[i][0] <= thr && rows[i - 1][0] <= thr) vs.push((rows[i][1] - rows[i - 1][1]) * 60);
  const m = vs.reduce((a, b) => a + b, 0) / (vs.length || 1);
  console.log(key, 'stance foot speed relative to body (m/s):', m.toFixed(2), 'samples', vs.length, 'foot y range', ys[0].toFixed(3), ys[ys.length - 1].toFixed(3));
}
srv.close(); process.exit(0);
