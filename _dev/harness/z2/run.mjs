// usage: node run.mjs jobs.json      (jobs: [{ out:'heroscout-x', q:'?scene=lineup', w:1600, h:700, evals:[ 'expr' ] }])
// Own static server on 3990 (scout dir + /a/* mapped to the downloaded packs), own Chrome on 9690 (real GPU, own profile),
// honours _dev\chrome.lock (wait if < 15 min old, never overwrite), RAM check, cleans up its own processes.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const SCOUT = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, ''));
const DEV = path.resolve(SCOUT, '..', '..');
const AH = path.join(DEV, 'assets-heroes');
const SHOTS = path.join(DEV, 'reference-shots');
const LOCK = path.join(DEV, 'chrome.lock');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 3991, DBG = 9691;
const PROFILE = path.join(process.env.TEMP || 'C:\\Windows\\Temp', 'z2-profile-9691');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const PUBD = path.resolve(SCOUT, '..', '..', '..', 'public');
const MAP = { '/pub/': PUBD, '/z2heroes/': path.join(SCOUT, 'ubcdata'), '/': SCOUT };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let file = null;
  for (const pre of Object.keys(MAP).sort((a, b) => b.length - a.length)) { if (u.startsWith(pre)) { file = path.join(MAP[pre], u.slice(pre.length)); break; } }
  if (file && !fs.existsSync(file) && !u.startsWith('/pub/')) { const alt = path.join(PUBD, u); if (fs.existsSync(alt)) file = alt; }
  if (!file || file.includes('..') || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

function freeMB() { const r = spawnSync('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024'], { encoding: 'utf8' }); return parseFloat(r.stdout); }
async function acquire() {
  const mine = 'Z2 ' + new Date().toISOString().slice(11, 19) + ' animation strips\n';
  for (let i = 0; i < 400000; i++) {
    let held = false, stale = false;
    try { const st = fs.statSync(LOCK); const age = (Date.now() - st.mtimeMs) / 60000; held = age < 15; stale = !held; if (stale) console.log('stale lock (' + age.toFixed(1) + ' min old): ' + fs.readFileSync(LOCK, 'utf8').trim()); } catch (e) { held = false; }
    if (held) { if (i % 3000 === 0) console.log('chrome.lock held: ' + fs.readFileSync(LOCK, 'utf8').trim() + ' ... waiting'); await sleep(20); continue; }
    const mb0 = freeMB(); if (mb0 < 800) { if (i % 6 === 0) console.log('free RAM ' + Math.round(mb0) + ' MB < 800, waiting (lock untouched)'); await sleep(5000); continue; }
    try { if (stale) fs.rmSync(LOCK, { force: true }); fs.writeFileSync(LOCK, mine, { flag: 'wx' }); } catch (e) { await sleep(250); continue; } // 'wx' fails if another agent created it first: never overwrite
    const mb = freeMB();
    if (mb < 800) { console.log('free RAM ' + Math.round(mb) + ' MB < 800, released the lock, waiting'); try { fs.rmSync(LOCK, { force: true }); } catch (e) { /**/ } await sleep(5000); continue; }
    return true;
  }
  return false;
}
const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
if (!(await acquire())) { console.log('could not get the lock'); process.exit(3); }
let chrome = null;
const cleanup = () => {
  try { if (chrome) spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) { /**/ }
  try { spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*z2-profile-9691*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { stdio: 'ignore' }); } catch (e) { /**/ }
  try { if (fs.readFileSync(LOCK, 'utf8').startsWith('Z2 ')) fs.rmSync(LOCK, { force: true }); } catch (e) { /**/ }
  try { server.close(); } catch (e) { /**/ }
};
process.on('exit', cleanup); process.on('SIGINT', () => process.exit(1));
await new Promise(r => server.listen(PORT, '127.0.0.1', r));
fs.mkdirSync(PROFILE, { recursive: true });
chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${PROFILE}`, '--window-size=1280,720', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--no-first-run', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore', windowsHide: true });
let target = null;
for (let i = 0; i < 120 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json()).find(t => t.type === 'page'); } catch (e) { /* starting */ } }
if (!target) { console.log('no chrome target'); process.exit(4); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let idc = 0; const pend = new Map(); const logs = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'Runtime.consoleAPICalled') logs.push(d.params.type + ': ' + d.params.args.map(a => a.value ?? a.description).join(' ')); else if (d.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)); };
const cdp = (method, params = {}, to = 60000) => new Promise((res, rej) => { const i = ++idc; const t = setTimeout(() => rej(new Error('timeout ' + method)), to); pend.set(i, (d) => { clearTimeout(t); res(d); }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr, to = 120000) => { const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, to); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result.result.value; };
await cdp('Runtime.enable'); await cdp('Page.enable');
const report = {};
try {
  for (const j of jobs) {
    const w = j.w || 1280, h = j.h || 720;
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    logs.length = 0;
    const t0 = Date.now();
    await cdp('Page.navigate', { url: `http://127.0.0.1:${PORT}/strip.html${j.q}` });
    let ok = false;
    for (let i = 0; i < 400; i++) { await sleep(500); try { if (await ev('window.__done === true', 5000)) { ok = true; break; } } catch (e) { /* loading */ } }
    const info = JSON.parse(await ev('JSON.stringify({err: window.__err || null, log: window.__log || null, shots: Object.keys(window.__strips || {})})'));
    report[j.out] = { ok, wallMs: Date.now() - t0, ...info, logs: logs.slice(0, 10) };
    for (const sh of info.shots) { const d = await ev('(window.__strips[' + JSON.stringify(sh) + "] && typeof window.__strips[" + JSON.stringify(sh) + "] === 'string') ? window.__strips[" + JSON.stringify(sh) + '] : null', 60000); if (d) fs.writeFileSync(path.join(SHOTS, j.out + '-' + sh + '.png'), Buffer.from(d.split(',')[1], 'base64')); }
    console.log(j.out, JSON.stringify(report[j.out]).slice(0, 700));
  }
} finally {
  fs.writeFileSync(path.join(SCOUT, 'out.json'), JSON.stringify(report, null, 1));
  try { ws.close(); } catch (e) { /**/ }
  cleanup();
}
