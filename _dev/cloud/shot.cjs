// Cloud / Linux screenshots with software GL (no fps claims). Three.js is served from tmp/three because the CDN is not reachable in the sandbox.
// usage: node _dev/cloud/shot.cjs --out DIR [--port 3000] [--gfx fast|balanced|high] [--mode classic|arena|mini] [--w 1280 --h 720] [--q "ink=0"] [--steps lobby,bus,land,run] [--eval file.js]
// A script given with --eval gets (page, shot, wait) and replaces the built-in steps:  module.exports = async (page, shot, wait) => { ... }
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const A = {}; process.argv.slice(2).forEach((a, i, v) => { if (a.startsWith('--')) A[a.slice(2)] = v[i + 1]; });
// full three.js copy (post-processing files included): mkdir -p tmp && cd tmp && npm pack three@0.187.0 && tar xzf three-0.187.0.tgz && mv package three
const T = [path.join(__dirname, '..', '..', 'tmp', 'three'), path.join(__dirname, '..', 'harness', 'three')].find((d) => fs.existsSync(d)), OUT = path.resolve(A.out || '.'), W = +(A.w || 1280), H = +(A.h || 720);
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: W, height: H } });
  await p.route('https://cdn.jsdelivr.net/npm/three@0.187.0/**', (r) => { const f = path.join(T, new URL(r.request().url()).pathname.replace('/npm/three@0.187.0/', '')); if (!fs.existsSync(f)) { console.log('MISSING', f); return r.abort(); } r.fulfill({ body: fs.readFileSync(f), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }); });
  p.on('pageerror', (e) => console.log('PAGEERR', e.message)); p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/404|ERR_/.test(t)) console.log('ERR', t.slice(0, 1500)); if (m.type() === 'warning' && /shader|gfx/i.test(t)) console.log('WARN', t.slice(0, 400)); });
  const t0 = Date.now(), wait = (ms) => p.waitForTimeout(ms);
  const shot = async (n) => { await p.screenshot({ path: path.join(OUT, n + '.png'), timeout: 60000 }).catch((e) => console.log(n, e.message.slice(0, 90))); console.log('shot', n, ((Date.now() - t0) / 1000).toFixed(0) + 's'); };
  if (A.mode) await p.addInitScript((m) => localStorage.setItem('abr-mode', m), A.mode);
  await p.goto(`http://localhost:${A.port || 3000}/?gfx=${A.gfx || 'fast'}${A.q ? '&' + A.q : ''}`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('#readyBtn')?.offsetParent, null, { timeout: 60000 }); await wait(2500);
  if (A.eval) await require(path.resolve(A.eval))(p, shot, wait);
  else {
    const S = (A.steps || 'lobby,bus,land,run').split(',');
    if (S.includes('lobby')) await shot('lobby');
    if (S.length > 1 || S[0] !== 'lobby') {
      await p.locator('#nameInput').fill('Tester'); await wait(400);
      await p.evaluate(() => document.querySelector('#readyBtn').click()); await wait(700); await p.evaluate(() => { document.activeElement.blur(); document.querySelector('#startBtn').click(); });
      await wait(12000); if (S.includes('bus')) await shot('bus');
      await p.keyboard.press('Space'); await wait(12000); if (S.includes('land')) await shot('land');
      await p.keyboard.press('Space'); await p.keyboard.down('KeyW'); await wait(10000); if (S.includes('run')) await shot('run');
    }
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
