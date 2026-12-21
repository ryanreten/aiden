import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/server.js';
let s = fs.readFileSync(f, 'utf8');
const rep = (a, b) => { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('not unique/missing: ' + a.slice(0, 70)); s = s.replace(a, () => b); };

// tile list cache + version bumps
rep(`function addTile(T, state) {
  const rec = { T, state, lootDone: state !== 'rising' };
  match.tiles.set(T.k, rec);`, `// Cached array of the live tile records (hitscan broad phase); rebuilt lazily after any add / remove / new arena.
let tilesVer = 0, tileArrVer = -1, tileArr = [];
function tileList() {
  if (tileArrVer !== tilesVer) { tileArr = [...match.tiles.values()]; tileArrVer = tilesVer; }
  return tileArr;
}
function addTile(T, state) {
  const rec = { T, state, lootDone: state !== 'rising' };
  tilesVer++;
  match.tiles.set(T.k, rec);`);
rep(`  const T = rec.T, k = T.k;
  match.tiles.delete(k);`, `  const T = rec.T, k = T.k;
  tilesVer++;
  match.tiles.delete(k);`);
rep(`  match.tiles = new Map(); match.solids = []; match.chests = []; match.houses = [];
  match.harv = new Map();`, `  tilesVer++;
  match.tiles = new Map(); match.solids = []; match.chests = []; match.houses = [];
  match.harv = new Map();`);

// traceShot: tile broad phase instead of a loop over every solid in the arena
rep(`  let best = range, hit = null;
  for (const b of match.solids) {
    const t = rayAABB(o, d, b, best);
    if (t >= 0 && t < best) { best = t; hit = { type: 'solid' }; }
  }`, `  let best = range, hit = null;
  // solids: only tiles whose (3 m inflated) footprint the ray crosses; every solid belongs to a tile's T.solids (the landed supply drop is pushed there too)
  const tl = tileList();
  for (let i = 0, n = tl.length; i < n; i++) {
    const T = tl[i].T, cx = T.gx * TILE, cz = T.gz * TILE, H = TILE / 2 + 3;
    if (!rayHitsRect(o, d, cx - H, cz - H, cx + H, cz + H, best)) continue;
    const S = T.solids;
    for (let j = 0, m = S.length; j < m; j++) {
      const t = rayAABB(o, d, S[j], best);
      if (t >= 0 && t < best) { best = t; hit = _solidHit; }
    }
  }`);
rep(`// rewindMs > 0 rewinds only the PLAYER hit boxes`, `const _solidHit = { type: 'solid' };
// Does the ray (limited to maxT) cross the x/z rectangle? (2D slab test; y ignored)
function rayHitsRect(o, d, x0, z0, x1, z1, maxT) {
  let tmin = 0, tmax = maxT;
  const dx = d[0], dz = d[2];
  if (Math.abs(dx) < 1e-9) { if (o[0] < x0 || o[0] > x1) return false; } else {
    let a = (x0 - o[0]) / dx, b = (x1 - o[0]) / dx;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > tmin) tmin = a; if (b < tmax) tmax = b;
    if (tmax < tmin) return false;
  }
  if (Math.abs(dz) < 1e-9) { if (o[2] < z0 || o[2] > z1) return false; } else {
    let a = (z0 - o[2]) / dz, b = (z1 - o[2]) / dz;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > tmin) tmin = a; if (b < tmax) tmax = b;
    if (tmax < tmin) return false;
  }
  return true;
}
// rewindMs > 0 rewinds only the PLAYER hit boxes`);

// bots: far bots (no human within 60 m, not recently hit) run their AI every other tick (10 Hz) with the real elapsed dt
rep(`function updateBots(now) {
  const dt = clamp((now - botLastAt) / 1000, 0.01, 0.1);
  botLastAt = now;
  for (const p of players.values()) {
    if (!p.isBot || !p.inMatch || !p.alive) continue;
    const ai = p.ai;
    if (ai.state === 'BUS') {
      if (p.aboard && now >= ai.jumpAt) { cancelUse(p); ejectFromBus(p, now); }
      if (p.aboard) { p.anim = 0; continue; } // the tick loop carries aboard players with the blimp
      ai.state = 'FALL'; botPickLanding(ai); // also reached when the blimp finished and the tick ejected everyone
    }
    if (ai.state === 'FALL') botFall(p, ai, now, dt);
    else botGround(p, ai, now, dt);
  }
}`, `const BOT_NEAR = 60;         // a bot within this many metres of a human runs at the full tick rate; farther bots at half (10 Hz)
const _hum = [];
let botTickN = 0;
function updateBots(now) {
  botLastAt = now;
  botTickN++;
  _hum.length = 0;
  for (const q of players.values()) if (!q.isBot && q.inMatch) _hum.push(q);
  for (const p of players.values()) {
    if (!p.isBot || !p.inMatch || !p.alive) continue;
    const ai = p.ai;
    if (ai.state === 'BUS') {
      if (p.aboard && now >= ai.jumpAt) { cancelUse(p); ejectFromBus(p, now); }
      if (p.aboard) { p.anim = 0; continue; } // the tick loop carries aboard players with the blimp
      ai.state = 'FALL'; botPickLanding(ai); // also reached when the blimp finished and the tick ejected everyone
    }
    let near = now - (p.lastHitAt || 0) < 4000;
    for (let i = 0; i < _hum.length && !near; i++) { const h = _hum[i]; const dx = h.p[0] - p.p[0], dz = h.p[2] - p.p[2]; near = dx * dx + dz * dz < BOT_NEAR * BOT_NEAR; }
    if (!near && ((botTickN + ai.phase) & 1)) continue; // far from every human: think and move every other tick
    const dt = ai.lastRun ? clamp((now - ai.lastRun) / 1000, 0.01, 0.15) : 0.05;
    ai.lastRun = now;
    if (ai.state === 'FALL') botFall(p, ai, now, dt);
    else botGround(p, ai, now, dt);
  }
}`);
rep(`    lvl, state: 'BUS', jumpAt: 0, tx: 0, tz: 0,           // tx,tz = landing target`, `    lvl, state: 'BUS', jumpAt: 0, tx: 0, tz: 0, lastRun: 0, phase: rand() < 0.5 ? 0 : 1, // tx,tz = landing target; lastRun/phase: far-bot throttle`);
fs.writeFileSync(f, s);
console.log('applied');
