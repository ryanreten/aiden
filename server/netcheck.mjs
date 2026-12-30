// Abuses a built server (./royale) over real sockets. Run: blood build --release && node netcheck.mjs
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
const PORT = 3333, here = new URL('.', import.meta.url).pathname, root = here + '../public';
const srv = spawn(here + 'royale', { env: { PORT: String(PORT), PUBLIC_DIR: root } });
let exited = null; srv.on('exit', (c, s) => { exited = c ?? s; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const check = (name, ok, extra = '') => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const raw = (chunks, wait = 300) => new Promise((res) => {
  const s = net.connect(PORT, '127.0.0.1'); let buf = [], closed = false;
  s.on('data', (d) => buf.push(d)); s.on('error', () => {}); s.on('close', () => { closed = true; });
  s.on('connect', async () => { for (const c of chunks) { s.write(c); await sleep(20); } await sleep(wait); s.destroy(); res({ text: Buffer.concat(buf).toString('latin1'), closed }); });
});
const alive = async () => (await raw(['GET /health HTTP/1.1\r\nHost: x\r\n\r\n'])).text.includes('"ok":true');
const upgrade = 'GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ' + crypto.randomBytes(16).toString('base64') + '\r\nSec-WebSocket-Version: 13\r\n\r\n';
function frame(payload, { op = 1, mask = true, fin = true, len } = {}) {
  const p = Buffer.from(payload), n = len ?? p.length;
  const h = n < 126 ? [n] : n < 65536 ? [126, n >> 8, n & 255] : [127, 0, 0, 0, 0, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const key = crypto.randomBytes(4), body = Buffer.from(p);
  if (mask) { h[0] |= 128; for (let i = 0; i < body.length; i++) body[i] ^= key[i & 3]; }
  return Buffer.concat([Buffer.from([(fin ? 128 : 0) | op, ...h]), ...(mask ? [key] : []), body]);
}
const ws = () => new Promise((res) => {
  const w = new WebSocket(`ws://127.0.0.1:${PORT}/ws`), got = [];
  w.onmessage = (e) => got.push(JSON.parse(e.data)); w.onopen = () => res({ w, got, send: (a) => w.send(JSON.stringify(a)), find: (ev) => got.find((m) => m[0] === ev) });
});

await sleep(500);
check('health', await alive());
for (const [name, req] of [['dot-dot', '/../server/main.blood'], ['encoded dot-dot', '/%2e%2e/server/main.blood'], ['deep dot-dot', '/models/../../HANDOFF.md'], ['absolute', '//etc/passwd'], ['backslash', '/..\\..\\etc\\passwd'], ['directory', '/models'], ['missing', '/nope.js']]) {
  const r = await raw([`GET ${req} HTTP/1.1\r\nHost: x\r\n\r\n`]);
  check('refuses ' + name, /^HTTP\/1\.1 4/.test(r.text) && !/root:|pub fn|HANDOFF/.test(r.text), r.text.split('\r\n')[0]);
}
check('request split into pieces', (await raw(['GET /hea', 'lth HTTP/1.1\r\nHo', 'st: x\r\n\r', '\n'])).text.includes('"ok":true'));
check('two requests in one packet', ((await raw(['GET /health HTTP/1.1\r\nHost: x\r\n\r\nGET /health HTTP/1.1\r\nHost: x\r\n\r\n'])).text.match(/"ok":true/g) || []).length === 2);
for (const [name, bytes] of [['garbage', crypto.randomBytes(3000)], ['huge header', 'GET / HTTP/1.1\r\nA: ' + 'a'.repeat(40000)], ['POST body', 'POST / HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n\r\nhello'], ['bad upgrade', 'GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n']]) { await raw([bytes]); check('survives ' + name, await alive()); }
for (const [name, f] of [['unmasked frame', frame('["$hb",null]', { mask: false })], ['fragment', frame('["x"', { fin: false })], ['oversized length', frame('', { len: 100000000 })], ['bad opcode', frame('x', { op: 3 })], ['non-UTF-8 text', frame(Buffer.from([0xff, 0xfe, 0xc0]))], ['random bytes', crypto.randomBytes(2000)], ['deeply nested JSON', frame('['.repeat(60000))], ['huge name', frame(JSON.stringify(['join', { name: 'é'.repeat(20000) }]))]]) {
  await raw([upgrade, f]); check('survives ' + name, exited === null && await alive());
}
{ const r = await raw([upgrade, frame('', { op: 8 })]); check('close frame is answered and socket closed', r.closed && r.text.includes('101 Switching')); }
{ const f = frame(JSON.stringify(['$hello', { v: 1 }])); const r = await raw([upgrade, f.subarray(0, 1), f.subarray(1, 5), f.subarray(5)]); check('frame split into pieces', r.text.includes('"welcome"')); }
{ const r = await raw([Buffer.concat([Buffer.from(upgrade), frame('["$hello",{"v":1}]'), frame('["pingc",null,5]')])]); check('upgrade and frames in one packet', r.text.includes('"welcome"') && r.text.includes('["$ack",5]')); }

// reconnect with a token after the line drops
const a = await ws(); a.send(['$hello', { v: 1 }]); a.send(['join', { name: 'Aiden' }]); await sleep(400);
const b = await ws(); b.send(['$hello', { v: 1 }]); b.send(['join', { name: 'Sis' }]); await sleep(400);
const token = b.find('session')?.[1].token; check('token issued', typeof token === 'string' && token.length === 36);
b.w.close(); await sleep(500); check('others see them away', a.got.some((m) => m[0] === 'presence' && m[1].away === true));
const c = await ws(); c.send(['$hello', { v: 1, token }]); await sleep(500);
check('comes back as the same player', c.find('welcome')?.[1].resume?.ok === true);
a.send(['$bye', null]); a.w.close(); c.send(['$bye', null]); c.w.close(); await sleep(300);

// connection flood, then recovery
const flood = []; for (let i = 0; i < 400; i++) { const s = net.connect(PORT, '127.0.0.1'); s.on('error', () => {}); flood.push(s); }
await sleep(1500); flood.forEach((s) => s.destroy()); await sleep(800); check('recovers after 400 idle connections', await alive());
// a client that never reads must not stall anyone
const slow = net.connect(PORT, '127.0.0.1'); slow.on('error', () => {}); await sleep(100);
slow.pause(); for (let i = 0; i < 300; i++) slow.write('GET /game.js HTTP/1.1\r\nHost: x\r\n\r\n'); await sleep(1500);
let t = Date.now(); check('a non-reading client does not block others', await alive(), (Date.now() - t) + ' ms');
const fs = await import('node:fs'); const rss = fs.readFileSync(`/proc/${srv.pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)?.[1];
check("memory stays small", +rss < 40000, rss + ' kB'); slow.destroy();
check('server still running', exited === null, String(exited));
console.log(fails ? fails + ' FAILED' : 'all passed'); srv.kill(); process.exit(fails ? 1 : 0);
