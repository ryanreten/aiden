import { startServer, client, sleep } from './lib.mjs';
import fs from 'node:fs';
const S2 = startServer(3753, { BUS_SECONDS: '300' });
await S2.ready;
const C = client(3753, 'Cap'); await C.open; await C.wait('welcome');
C.send('join', { name: 'Cap', color: '#ff4f81', char: 'captain' }); await sleep(200);
const out = [];
for (let n = 0; n < 3; n++) {
  const t0 = Date.now();
  C.send('ready', { ready: true }); await sleep(250);
  const c0 = C.count('tiles'); C.send('start', { bots: 0 });
  const t = await C.wait('tiles', 8000, d => d.reset, c0);
  console.log('arena', n, !!t, Date.now() - t0, t && t.add.length);
  if (!t) { console.log(Object.keys(C.seen).map(k => k + ':' + C.seen[k].length).join(' ')); break; }
  out.push(t.add);
  await C.wait('phase', 30000, p => p.phase === 'PLAYING'); await sleep(300);
  const p0 = C.count('phase');
  C.send('endTest', {});
  const e = await C.wait('phase', 8000, p => true, p0); console.log(' after endTest phase', e && e.phase, Date.now() - t0);
  const l = await C.wait('phase', 20000, p => p.phase === 'LOBBY', p0); console.log(' lobby', !!l, Date.now() - t0);
  await sleep(400);
}
fs.writeFileSync('arenas_cap.json', JSON.stringify(out));
S2.stop(); process.exit(0);
