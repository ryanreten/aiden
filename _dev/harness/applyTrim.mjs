import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/server.js';
let s = fs.readFileSync(f, 'utf8');
const a = `  io.volatile.emit('snap', { t: now, pl: rows, storm: sendStorm ? stormPayload(now) : null, now, alive, phase: match.phase, t0: match.t0 });`;
if (s.split(a).length !== 2) throw new Error('x');
s = s.replace(a, () => `  const msg = { t: now, pl: rows, now, alive, phase: match.phase };
  if (sendStorm) msg.storm = stormPayload(now); // (absent = unchanged; the client keeps the last zone)
  if (match.phase === 'COUNTDOWN') msg.t0 = match.t0; // only the countdown needs the start time (matchStart carries it too)
  io.volatile.emit('snap', msg);`);
fs.writeFileSync(f, s); console.log('ok');
