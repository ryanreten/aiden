// Z1 evidence driver: the REAL game (own server + real-GPU headless Chrome), code-built heroes vs the UBC-based GLB heroes side by side in the game's own lighting.
// usage: node gallery.mjs [modelsDir] [shots=kai,captain] [prefix=style6-Z1-compare]    modelsDir default: <project>/public/heroes
// The GLBs are served through CDP Fetch interception (first 404 -> code-built rigs, then the folder -> GLB rigs), so public/heroes is not needed during iteration.
import fs from 'node:fs'; import path from 'node:path'; import { spawn, spawnSync } from 'node:child_process';
import { startChrome, Page, sleep, log } from 'file:///C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/_dev/e2e/lib.mjs';
const ROOT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
const MODELS = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : ROOT + '/public/heroes';
const WHO = (process.argv[3] || 'kai,captain').split(',');
const PREFIX = process.argv[4] || 'style6-Z1-compare';
const SHOTDIR = process.env.Z1_SHOTS || ROOT + '/_dev/reference-shots';
const GFX = process.env.GFX || 'balanced';
const SP = 3746, DP = 9646, LOCK = ROOT + '/_dev/chrome.lock';
const freeMB = () => parseFloat(spawnSync('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024'], { encoding: 'utf8' }).stdout);
async function acquire() {
  const mine = 'Z1 ' + new Date().toISOString().slice(0, 19) + ' hero gallery\n';
  for (let i = 0; i < 100000; i++) {
    let held = false; try { held = (Date.now() - fs.statSync(LOCK).mtimeMs) / 60000 < 15; } catch (e) { held = false; }
    if (held) { if (i % 500 === 0) log('chrome.lock held: ' + fs.readFileSync(LOCK, 'utf8').trim()); await sleep(1000); continue; }
    const mb = freeMB(); if (mb < 800) { if (i % 6 === 0) log('free RAM ' + Math.round(mb) + ' MB < 800, waiting'); await sleep(5000); continue; }
    try { fs.rmSync(LOCK, { force: true }); fs.writeFileSync(LOCK, mine, { flag: 'wx' }); } catch (e) { await sleep(500); continue; }
    return true;
  }
  return false;
}
if (!(await acquire())) { console.log('no lock'); process.exit(3); }
fs.mkdirSync(SHOTDIR, { recursive: true });
const proc = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(SP), BUS_SECONDS: '40', STORM_SPEED: '1', RAND_SEED: '777' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
const chrome = startChrome(DP, ROOT + '/tmp/z1/profile-gallery', ['--window-size=1280,720']);
const cleanup = () => { try { spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) { /**/ } try { chrome.kill(); chrome.removeProfile(); } catch (e) { /**/ } try { if (fs.readFileSync(LOCK, 'utf8').startsWith('Z1')) fs.rmSync(LOCK, { force: true }); } catch (e) { /**/ } };
process.on('exit', cleanup); process.on('SIGINT', () => process.exit(1));
const out = { shots: [], logs: [] };
let p;
try {
  for (let i = 0; i < 240; i++) { try { if ((await fetch(`http://localhost:${SP}/health`, { signal: AbortSignal.timeout(2000) })).ok) break; } catch (e) { await sleep(250); } }
  p = new Page('z1', DP); await p.connect();
  await p.cdp('Fetch.enable', { patterns: [{ urlPattern: '*/heroes/*', requestStage: 'Request' }] });
  let serve = false;
  const ctype = (f) => (f.endsWith('.json') ? 'application/json' : f.endsWith('.glb') ? 'model/gltf-binary' : 'application/octet-stream');
  p.ws.addEventListener('message', async (m) => {
    const d = JSON.parse(m.data); if (d.method !== 'Fetch.requestPaused') return;
    const u = new URL(d.params.request.url), name = path.basename(u.pathname), f = path.join(MODELS, name);
    try {
      if (serve && fs.existsSync(f)) await p.cdp('Fetch.fulfillRequest', { requestId: d.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: ctype(f) }, { name: 'Cache-Control', value: 'no-store' }], body: fs.readFileSync(f).toString('base64') });
      else await p.cdp('Fetch.fulfillRequest', { requestId: d.params.requestId, responseCode: 404, responseHeaders: [{ name: 'Content-Type', value: 'text/plain' }], body: Buffer.from('nf').toString('base64') });
    } catch (e) { /* page gone */ }
  });
  p.ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.method === 'Runtime.consoleAPICalled') { const t = d.params.args.map((a) => a.value ?? a.description).join(' '); if (/heroes\]|error|warn/i.test(d.params.type + t)) out.logs.push(d.params.type + ': ' + t.slice(0, 600)); } });
  await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('abr-bots', '0'); localStorage.setItem('abr-music', '0'); } catch (e) {}` });
  await p.navigate(`http://localhost:${SP}/?gfx=${GFX}`);
  if (!await p.waitFor(`document.getElementById('loading') && document.getElementById('loading').classList.contains('hidden') && window.__abr && __abr.S.view === 'lobby'`, 150000, 400)) throw new Error('lobby never appeared');
  await sleep(2500);
  // wait for the (404) model load to settle
  for (let i = 0; i < 60; i++) { const c = await p.evSafe(`import('/visuals.js').then(V => JSON.stringify(V.heroModelCounts()))`); if (c && JSON.parse(c).loading === 0) break; await sleep(300); }
  const shot = async (name) => { const s = await p.cdp('Page.captureScreenshot', { format: 'png' }, 30000); const f = path.join(SHOTDIR, name + '.png'); fs.writeFileSync(f, Buffer.from(s.result.data, 'base64')); out.shots.push(f); log('shot ' + name); };
  // camera override + per-frame hook (composer passes keep their own cameras)
  await p.ev(`(() => { const A = window.__abr, r0 = A.renderer.render.bind(A.renderer); window.__cam = null; window.__pre = null;
    A.renderer.render = (s, c) => { const o = window.__cam; if (s !== A.scene || c !== A.camera) return r0(s, c); if (o) { c.clearViewOffset(); c.position.set(o.p[0], o.p[1], o.p[2]); c.lookAt(o.l[0], o.l[1], o.l[2]); if (o.fov && c.fov !== o.fov) { c.fov = o.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld(true); }
      if (window.__pre) window.__pre(); r0(s, c); }; })()`);
  // 1) code-built rigs
  const heroes = WHO, variants = [0, 1];
  await p.ev(`(async () => { const V = await import('/visuals.js'), A = window.__abr; window.__V = V; window.__rigs = { builtin: {}, glb: {} };
    for (const h of ${JSON.stringify(heroes)}) for (const v of [0, 1]) { const r = V.makeCharacter(A.S.models, h, '#3fa9f5', { name: 'x', variant: v }); window.__rigs.builtin[h + v] = r; r.root.position.set(0, -50, -9); A.scene.add(r.root); } })()`);
  const tBuilt = await p.ev(`JSON.stringify(Object.entries(__rigs.builtin).map(([k, r]) => [k, r.custom]))`); log('builtin rigs ' + tBuilt);
  // 2) switch the interception on, load the GLB heroes through the game's own loader (timed)
  serve = true;
  const loadInfo = JSON.parse(await p.ev(`(async () => { const V = window.__V, t0 = performance.now(); const c = await V.loadHeroModels(); return JSON.stringify({ ms: Math.round(performance.now() - t0), counts: c, st: ${JSON.stringify(heroes)}.map(h => [h + '0', V.heroModelStatus(h, 0), h + '1', V.heroModelStatus(h, 1)]) }); })()`, 120000));
  log('GLB load ' + JSON.stringify(loadInfo)); out.load = loadInfo;
  await p.ev(`(() => { const V = window.__V, A = window.__abr; for (const h of ${JSON.stringify(heroes)}) for (const v of [0, 1]) { const r = V.makeCharacter(A.S.models, h, '#3fa9f5', { name: 'x', variant: v }); window.__rigs.glb[h + v] = r; r.root.position.set(0, -50, -9); A.scene.add(r.root); } })()`);
  out.glbCustom = JSON.parse(await p.ev(`JSON.stringify(Object.entries(__rigs.glb).map(([k, r]) => [k, r.custom]))`));
  out.ctl = await p.ev(`JSON.stringify(Object.entries(__rigs.glb).map(([k, r]) => [k, !!r.glb.ctl, r.glb.tpl.ual, Object.keys(r.actions || {}).length]))`); log('ctl ' + out.ctl);
  const info = JSON.parse(await p.ev(`JSON.stringify(Object.entries(__rigs.glb).map(([k, r]) => [k, r.glb ? { h: r.glb.tpl.height, tris: r.glb.tpl.tris, clips: r.glb.tpl.clipCount, ref: r.glb.tpl.ref, mapped: r.glb.tpl.mapped } : null]))`)); out.rigInfo = info; log('rig info ' + JSON.stringify(info).slice(0, 700));
  // gallery: place a pair, per-frame animation
  const settle = async () => { for (let i = 0; i < 80; i++) { const f0 = await p.ev('window.__abr.renderer.info.render.frame'); await sleep(450); const f1 = await p.ev('window.__abr.renderer.info.render.frame'); if (f1 - f0 >= 8) return; } };
  const stageInfo = JSON.parse(await p.ev('JSON.stringify(window.__abr.S.stage.map(s => ({ key: s.key, v: s.variant, p: s.rig.root.position.toArray(), y: s.rig.facing ? s.rig.facing.rotation.y : null })))')); out.stage = stageInfo; log('stage ' + JSON.stringify(stageInfo).slice(0, 500));
  const pair = async (h, v, spec, phi, dist, name, labels = ['code-built (current)', 'UBC base + real clothing']) => {
    const pad = stageInfo.find((s) => s.key === h) || stageInfo[0], padYaw = pad.y || 0, base = pad.p;
    const js = `(() => { const A = window.__abr, V = window.__V, sp = ${JSON.stringify(spec)}; const R = window.__rigs, base = ${JSON.stringify(base)}, y = ${padYaw}; const f = [-Math.sin(y), 0, -Math.cos(y)], r = [Math.cos(y), 0, -Math.sin(y)];
      for (const g of [...Object.values(R.builtin), ...Object.values(R.glb)]) { g.root.position.set(0, -50, -9); if (g.tag) g.tag.visible = false; }
      const a = R.builtin['${h}${v}'], b = R.glb['${h}${v}']; a.root.position.set(base[0] + r[0] * 0.95, base[1], base[2] + r[2] * 0.95); b.root.position.set(base[0] - r[0] * 0.95, base[1], base[2] - r[2] * 0.95);
      document.getElementById('lobby').style.display = 'none'; document.getElementById('hud').style.display = 'none';
      let lab = document.getElementById('z1lab'); if (!lab) { lab = document.createElement('div'); lab.id = 'z1lab'; lab.style.cssText = 'position:fixed;left:0;right:0;bottom:10px;font:700 18px system-ui;color:#fff;text-shadow:0 1px 3px #000,0 0 6px #000;display:flex;justify-content:space-around;z-index:99;pointer-events:none'; document.body.appendChild(lab); }
      lab.innerHTML = '<span>' + ${JSON.stringify(labels[0])} + '</span><span>' + ${JSON.stringify(labels[1])} + '</span>';
      const phi = ${phi}, d = ${dist}, cy = y + phi, cf = [-Math.sin(cy), 0, -Math.cos(cy)];
      window.__cam = { p: [base[0] + cf[0] * d, base[1] + 1.45, base[2] + cf[2] * d], l: [base[0], base[1] + 0.98, base[2]], fov: 38 };
      let last = performance.now(), run = 0;
      window.__pre = () => { const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
        for (const st of A.S.stage) st.rig.root.visible = false; const me = A.S.players && A.S.players.get && A.S.players.get(A.S.id); if (me) me.rig.root.visible = false;
        if (sp.speed) { run = (run + sp.speed * dt) % 16; const sgn = [1, -1]; [a, b].forEach((rig, i) => rig.root.position.set(base[0] + r[0] * 0.95 * sgn[i] + f[0] * run, base[1], base[2] + r[2] * 0.95 * sgn[i] + f[2] * run)); window.__cam = { p: [base[0] + f[0] * run + cf[0] * d, base[1] + 1.45, base[2] + f[2] * run + cf[2] * d], l: [base[0] + f[0] * run, base[1] + 0.98, base[2] + f[2] * run], fov: 38 }; }
        for (const rig of [a, b]) { const ap = sp.weapon ? new (rig.root.position.constructor)(rig.root.position.x + f[0] * 30, base[1] + 1.4, rig.root.position.z + f[2] * 30) : null;
          V.animateCharacter(rig, { anim: sp.anim, yaw: y, pitch: 0, aimPoint: ap, alive: true, crown: false, weapon: sp.weapon || null, reloading: false }, dt); } };
    })()`;
    await p.ev(js);
    await settle(); await sleep(spec.wait || 1500); await shot(name);
  };
  for (const h of heroes) {
    await pair(h, 0, { anim: 'idle' }, 0, 4.4, `${PREFIX}-${h}-lobby-front`);
    await pair(h, 0, { anim: 'idle' }, 0.62, 4.4, `${PREFIX}-${h}-34front`);
    await pair(h, 0, { anim: 'run', speed: 6.0, wait: 1500 }, 0.62, 4.6, `${PREFIX}-${h}-run`);
    await pair(h, 0, { anim: 'aim', weapon: 'ar', wait: 1400 }, 0.62, 4.4, `${PREFIX}-${h}-aim`);
    await pair(h, 1, { anim: 'idle' }, 0.3, 4.4, `${PREFIX}-${h}-alt-colourway`, ['code-built (alt colourway)', 'UBC base (alt colourway)']);
  }
  out.console = out.logs.slice(0, 40);
} catch (e) { out.error = String(e && e.stack || e); console.log('ERROR ' + out.error); }
finally { fs.writeFileSync(ROOT + '/tmp/z1/gallery-result.json', JSON.stringify(out, null, 1)); cleanup(); console.log(JSON.stringify({ shots: out.shots.length, load: out.load, glbCustom: out.glbCustom, error: out.error })); process.exit(0); }
