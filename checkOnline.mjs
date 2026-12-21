// Aiden's Birthday Royale: "is my connection good enough?" checker.
// Usage (the .bat does this for you):  runtime\node.exe checkOnline.mjs https://your-game-address
// It only talks to the game address you give it (health page + one game connection). It changes nothing and sends no personal data.
const raw = (process.argv[2] || '').trim().replace(/\/+$/, '');
if (!/^https?:\/\//i.test(raw)) { console.log('\nGive the game address, for example:\n  checkOnline.mjs https://aidens-birthday-royale.onrender.com\n'); process.exit(2); }
const http = raw, wsUrl = raw.replace(/^http/i, 'ws') + '/socket.io/?EIO=4&transport=websocket';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
let bad = 0;
const line = (ok, msg) => { console.log((ok ? '  OK    ' : '  PROBLEM ') + msg); if (!ok) bad++; };
console.log(`\nChecking ${http}\n`);

// 1. health page (this also wakes a sleeping free Render server: the first call can take up to a minute)
let t0 = Date.now(), health = null, tries = 0;
while (tries < 8 && !health) {
  tries++;
  try { const r = await fetch(http + '/health', { signal: AbortSignal.timeout(30000) }); if (r.ok) health = await r.json(); else await sleep(4000); }
  catch (e) { await sleep(4000); }
}
const wake = Date.now() - t0;
line(!!health, health ? `Server answered (${health.phase}, ${health.players} player(s) connected) after ${(wake / 1000).toFixed(1)} s${wake > 8000 ? ' (it was asleep and just woke up: normal for the free plan, the first load is slow)' : ''}` : 'The server did not answer. Check the address (copy it exactly, with https://) and that the service says Live on Render.');
if (!health) { console.log('\nResult: cannot connect.\n'); process.exit(1); }

// 2. page + files the game needs
for (const p of ['/', '/game.js', '/audio/theme.mp3']) {
  const s = Date.now();
  try { const r = await fetch(http + p, { signal: AbortSignal.timeout(60000) }); const b = await r.arrayBuffer(); line(r.ok, `${p} loaded: ${(b.byteLength / 1024).toFixed(0)} KB in ${((Date.now() - s) / 1000).toFixed(1)} s`); }
  catch (e) { line(false, `${p} failed: ${e.message}`); }
}

// 3. game connection + round-trip time
const ws = new WebSocket(wsUrl);
let id = 0; const acks = new Map(); let connected = false, welcome = false;
ws.onmessage = (m) => { const s = String(m.data); if (s === '2') return ws.send('3'); if (s.startsWith('0')) return ws.send('40'); if (s.startsWith('40')) connected = true;
  if (s.startsWith('42["welcome"')) welcome = true;
  const a = /^43(\d+)/.exec(s); if (a && acks.has(+a[1])) { acks.get(+a[1])(performance.now()); acks.delete(+a[1]); } };
const tc = performance.now();
await new Promise((res) => { ws.onopen = res; ws.onerror = () => res(); setTimeout(res, 15000); });
const connectMs = performance.now() - tc;
for (let i = 0; i < 100 && !welcome; i++) await sleep(100);
line(connected && welcome, connected && welcome ? `Game connection works (WebSocket opened in ${connectMs.toFixed(0)} ms)` : 'Could not open the game connection. A school/work network or a VPN may block WebSockets: try another network or turn the VPN off.');
const rtts = [];
if (connected) for (let i = 0; i < 25; i++) {
  const n = ++id, s = performance.now();
  const r = await new Promise((res) => { acks.set(n, res); ws.send('42' + n + JSON.stringify(['pingc'])); setTimeout(() => res(null), 3000); });
  if (r) rtts.push(r - s); await sleep(120);
}
ws.close();
if (rtts.length) {
  const med = median(rtts), max = Math.max(...rtts), min = Math.min(...rtts), jit = max - min;
  console.log(`\n  Round-trip time (ping): median ${med.toFixed(0)} ms, best ${min.toFixed(0)} ms, worst ${max.toFixed(0)} ms (${rtts.length}/25 replies)`);
  const verdict = med < 80 ? 'GREAT: feels almost like playing locally.' : med < 150 ? 'GOOD: very playable.' : med < 250 ? 'OK: playable; shooting needs a little leading. A server closer to the players would help.' : 'HIGH: hard to aim. Use a server region closer to you, or host from a computer near the players.';
  console.log(`  ${verdict}`);
  if (jit > 120) console.log(`  Note: the connection is uneven (worst ${max.toFixed(0)} ms vs best ${min.toFixed(0)} ms). Wi-Fi or a busy network can cause this: try a cable or move closer to the router.`);
  line(rtts.length >= 20, `${rtts.length}/25 test messages came back${rtts.length >= 20 ? '' : ' (some were lost: unstable connection)'}`);
}
console.log(bad ? `\nResult: ${bad} problem(s) found. Send a photo of this window to the person hosting.\n` : '\nResult: everything looks fine. Open the address in Chrome or Edge and play.\n');
process.exit(bad ? 1 : 0);
