// Direct (no proxy) check of the emit order at match start / return to lobby, over several matches.
import { sleep, ok, startServer, finish } from './lib.mjs';
const PORT = 3733;
const S = startServer(PORT, { BUS_SECONDS: '3', STORM_SPEED: '8' });
if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
const log = [];
const ws = new WebSocket(`ws://localhost:${PORT}/socket.io/?EIO=4&transport=websocket`);
ws.onmessage = (m) => { const s = String(m.data); if (s === '2') return ws.send('3'); if (s.startsWith('0')) return ws.send('40');
  if (s.startsWith('42["')) { const e = s.slice(4, s.indexOf('"', 4)); if (e === 'tiles') { const d = JSON.parse(s.slice(2))[1]; log.push(d.reset ? 'tiles:reset' : 'tiles:upd'); } else if (['matchStart', 'phase', 'end'].includes(e)) { const d = JSON.parse(s.slice(2))[1]; log.push(e === 'phase' ? 'phase:' + d.phase : e); } } };
await new Promise(r => { ws.onopen = r; });
const send = (e, d) => ws.send('42' + JSON.stringify([e, d]));
await sleep(500); send('join', { name: 'Ord', color: '#ff4f81', char: 'captain' }); await sleep(300);
for (let n = 0; n < 3; n++) {
  const from = log.length;
  send('ready', { ready: true }); await sleep(300); send('start', { bots: 2 });
  for (let i = 0; i < 400 && !log.slice(from).includes('end'); i++) await sleep(250);
  for (let i = 0; i < 80 && !log.slice(from).includes('phase:LOBBY'); i++) await sleep(250);
  const seq = log.slice(from);
  const iR = seq.indexOf('tiles:reset'), iM = seq.indexOf('matchStart'), iE = seq.indexOf('end');
  ok(iR >= 0 && iR < iM, `match ${n + 1}: tiles reset (${iR}) comes before matchStart (${iM}); sequence ${seq.filter(x => !x.startsWith('tiles:upd')).join(' > ')}`);
  ok(iE > iM && seq.lastIndexOf('tiles:reset') > iE, `match ${n + 1}: end (${iE}) is followed by a fresh tiles reset for the lobby`);
  await sleep(1500);
}
ws.close(); S.stop(); finish();
