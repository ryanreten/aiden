import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/server.js';
let s = fs.readFileSync(f, 'utf8');
const rep = (a, b) => { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('not unique/missing: ' + a.slice(0, 70)); s = s.replace(a, () => b); };
rep(`  if (match.phase === 'ENDED' && now >= match.phaseEndsAt) backToLobby();
  if (match.phase === 'PLAYING') {
    if (match.bus) {
      const over = now - match.bus.t0 >= match.bus.dur;
      const bp = busPos(now);
      for (const p of aliveParticipants()) {
        if (!p.aboard) continue;
        if (over) ejectFromBus(p, now);
        else p.p = [r2(bp[0]), r2(bp[1]), r2(bp[2])];
      }
    }`, `  if (match.phase === 'ENDED' && now >= match.phaseEndsAt) backToLobby();
  const parts = refreshParts(); // this tick's participants (one shared array, no per-loop allocations)
  if (match.phase === 'PLAYING') {
    if (match.bus) {
      const over = now - match.bus.t0 >= match.bus.dur;
      const bp = busPos(now);
      for (const p of parts) {
        if (!p.alive || !p.aboard) continue;
        if (over) ejectFromBus(p, now);
        else { const q = p.p; q[0] = r2(bp[0]); q[1] = r2(bp[1]); q[2] = r2(bp[2]); }
      }
    }`);
rep(`      for (const p of aliveParticipants()) {
        if (p.isBot || p.aboard || p.p[1] < -1) continue;
        for (const it of [...match.loot.values()]) {`, `      for (const p of parts) {
        if (!p.alive || p.isBot || p.aboard || p.p[1] < -1) continue;
        for (const it of match.loot.values()) { // (deleting the picked item while iterating a Map is safe)`);
rep(`    for (const p of aliveParticipants()) { // void: fell through where a tile was (or hovering below the arena plane)
      if (p.aboard) { p.voidSince = 0; continue; }`, `    for (const p of parts) { // void: fell through where a tile was (or hovering below the arena plane)
      if (!p.alive) continue;
      if (p.aboard) { p.voidSince = 0; continue; }`);
rep(`        for (const p of aliveParticipants()) {
          if (Math.hypot(p.p[0] - st.x, p.p[2] - st.z) > st.r) applyDamage(p, dps, null, 'storm', true);`, `        for (const p of parts) {
          if (p.alive && Math.hypot(p.p[0] - st.x, p.p[2] - st.z) > st.r) applyDamage(p, dps, null, 'storm', true);`);
rep(`    for (const p of participants()) {
      const h = p.hist || (p.hist = []);
      h.push({ t: now, x: p.p[0], y: p.p[1], z: p.p[2] });
      while (h.length > 1 && h[0].t < now - 1200) h.shift();
    }
  }
  if (match.phase === 'COUNTDOWN' || match.phase === 'PLAYING' || match.phase === 'ENDED') {
    io.volatile.emit('snap', {
      t: now,
      pl: participants().map(p => [p.id, r2(p.p[0]), r2(p.p[1]), r2(p.p[2]), r2(p.yaw), r2(p.pitch),
        p.anim, p.slot, Math.round(p.hp), Math.round(p.sh), p.alive ? 1 : 0, p.crown ? 1 : 0, p.pick ? 1 : 0, p.aboard ? 1 : 0,
        (p.inv && p.inv.slots[p.slot]) || '']),
      storm: match.phase === 'PLAYING' ? stormPayload(now) : null,
      now,
      alive: aliveParticipants().length,
      phase: match.phase,
      t0: match.t0,
    });
  }
}`, `    for (const p of parts) {
      const h = p.hist || (p.hist = []);
      const o = h.length >= 26 ? h.shift() : {}; // recycle the oldest sample (1.2 s at 20 Hz = 24-25 entries)
      o.t = now; o.x = p.p[0]; o.y = p.p[1]; o.z = p.p[2];
      h.push(o);
      while (h.length > 1 && h[0].t < now - 1200) h.shift();
    }
  }
  if (match.phase === 'COUNTDOWN' || match.phase === 'PLAYING' || match.phase === 'ENDED') emitSnap(now, parts);
}

// ---------------------------------------------------------------- snapshots
// One volatile 'snap' per tick. Row layout (UNCHANGED): [id,x,y,z,yaw,pitch,anim,slot,hp,sh,alive,crown,pick,aboard,wk].
// Efficiency: a row identical to the one last sent for that player (stationary / dead players) is left out, everybody is re-sent once a second and on a phase
// change (lost volatile packets, spectators that join late); the zone object rides only every 3rd snapshot (and when its phase changes). Rows are reused arrays
// (socket.io encodes synchronously inside emit), numbers are rounded to 2 decimals.
const _parts = [];
function refreshParts() { _parts.length = 0; for (const p of players.values()) if (p.inMatch) _parts.push(p); return _parts; }
let snapN = 0, snapPhase = '', snapStormIdx = -1;
const _snapRows = [];
function emitSnap(now, parts) {
  const full = snapN % 20 === 0 || match.phase !== snapPhase;
  snapN++; snapPhase = match.phase;
  const rows = _snapRows; rows.length = 0;
  let alive = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.alive) alive++;
    let r = p.snRow;
    if (!r) { r = p.snRow = new Array(15).fill(0); p.snSent = null; }
    r[0] = p.id; r[1] = r2(p.p[0]); r[2] = r2(p.p[1]); r[3] = r2(p.p[2]); r[4] = r2(p.yaw); r[5] = r2(p.pitch);
    r[6] = p.anim; r[7] = p.slot; r[8] = Math.round(p.hp); r[9] = Math.round(p.sh); r[10] = p.alive ? 1 : 0; r[11] = p.crown ? 1 : 0; r[12] = p.pick ? 1 : 0; r[13] = p.aboard ? 1 : 0;
    r[14] = (p.inv && p.inv.slots[p.slot]) || '';
    const sent = p.snSent;
    if (!full && sent) {
      let same = true;
      for (let k = 0; k < 15; k++) if (sent[k] !== r[k]) { same = false; break; }
      if (same) continue;
    }
    if (!sent) p.snSent = r.slice(); else for (let k = 0; k < 15; k++) sent[k] = r[k];
    rows.push(r);
  }
  const playing = match.phase === 'PLAYING' && match.storm;
  const sendStorm = playing && (full || snapN % 3 === 0 || match.storm.idx !== snapStormIdx);
  if (playing) snapStormIdx = match.storm.idx;
  io.volatile.emit('snap', { t: now, pl: rows, storm: sendStorm ? stormPayload(now) : null, now, alive, phase: match.phase, t0: match.t0 });
}`);
rep(`  for (const q of players.values()) { q.aboard = false; q.using = null; q.lp = null; if (q.hist) q.hist.length = 0; }`, `  for (const q of players.values()) { q.aboard = false; q.using = null; q.lp = null; q.snSent = null; if (q.hist) q.hist.length = 0; }`);
fs.writeFileSync(f, s);
console.log('applied');
