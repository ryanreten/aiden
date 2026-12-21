// Desert Arena server test: tiles, moving circle, void, harvest/chest by id, bots, lobby reset. Ports 3500-3501.
import { sleep, ok, note, startServer, client, finish } from './lib.mjs';
const hasKeys = (T) => ['k', 'gx', 'gz', 'kind', 'seed', 'appearAt', 'dropAt', 'warnAt', 'houses', 'solids', 'trees', 'rocks', 'scrap', 'cacti', 'props', 'towers', 'chests'].every(f => f in T);
const tileOf = (x, z) => `${Math.floor((x + 12) / 24)},${Math.floor((z + 12) / 24)}`;
async function setup(port, env) {
  const S = startServer(port, env);
  if (!(await S.ready)) { ok(false, 'server boots on ' + port); finish(1); }
  const H = client(port, 'Human');
  await H.open; const w = await H.wait('welcome');
  H.send('join', { name: 'Human', color: '#ff4f81', char: 'knight' }); await sleep(200);
  H.send('ready', { ready: true }); await sleep(300);
  return { S, H, w };
}
const fwalk = async (c, tx, tz, y = 0) => { // walk at <= 14 m/s, y fixed
  for (let i = 0; i < 400; i++) {
    const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(0.7, d);
    c.pos = [c.pos[0] + (d < 0.01 ? 0 : dx / d * st), Math.max(y, c.pos[1] - 3), c.pos[2] + (d < 0.01 ? 0 : dz / d * st)];
    c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50);
    if (d < 0.01 && c.pos[1] <= y) break;
  }
};

// ------------------------------------------------------------ run 1: solo human, tiles + void + harvest/chest + builds
{
  const { S, H, w } = await setup(3500, { BUS_SECONDS: '4', STORM_SPEED: '2', ARC_CHANCE: '0' });
  const map = w.map; let tiles = map.tiles;
  ok(map.size === 300 && map.tile === 24 && Array.isArray(map.landmarks) && Array.isArray(map.spawns), 'welcome.map contract fields (terrain:null is overwritten by the lib.mjs shim)');
  ok(tiles.length >= 25 && tiles.every(hasKeys), `welcome has ${tiles.length} tiles with the contract shape`);
  const ring = tiles.filter(t => Math.max(Math.abs(t.gx), Math.abs(t.gz)) === 1);
  ok(ring.filter(t => t.kind === 'town').length >= 2 && ring.some(t => t.kind === 'plaza'), 'first ring has >= 2 town + 1 plaza');
  ok(tiles.some(t => t.gx === 0 && t.gz === 0 && t.kind === 'start'), 'centre tile is "start"');
  const kinds = new Set(tiles.map(t => t.kind));
  ok(['town', 'plaza', 'mesa', 'grove', 'yard', 'canyon', 'market', 'start'].every(k => kinds.has(k)), 'every kind appears: ' + [...kinds].join(','));
  const keys = new Set(tiles.map(t => t.k));
  ok(tiles.every(t => t.dropAt === 0 && t.appearAt === 0) && keys.has('0,0') && !keys.has('9,9'), 'groundY rule data: initial tiles solid, void elsewhere');
  const ids = [...tiles.flatMap(t => [...t.trees, ...t.rocks, ...t.scrap, ...t.chests].map(o => o.id))];
  ok(new Set(ids).size === ids.length && ids.every(i => /^t-?\d+_-?\d+_\d+$/.test(i)), `content ids unique (${ids.length})`);
  const inside = tiles.every(t => [...t.trees, ...t.rocks, ...t.scrap, ...t.chests].every(o => Math.abs(o.x - t.gx * 24) <= 11 && Math.abs(o.z - t.gz * 24) <= 11));
  ok(inside, 'content stays inside its tile');
  const town = tiles.find(t => t.kind === 'town');
  ok(town.houses.length >= 2 && town.houses.every(h => h.id && h.w && h.d && h.h && 'doorN' in h && h.color && h.roof) && town.solids.length >= 16 && town.solids.every(b => b.length === 7), 'town has houses + 7-field solids');

  H.send('start', { bots: 0 });
  await H.wait('matchStart', 6000);
  const trs = await H.wait('tiles', 3000, m => m.reset === true);
  ok(trs && trs.add.length >= 25 && typeof trs.now === 'number', 'tiles reset event at match start');
  tiles = trs.add; // the match arena replaces the lobby arena
  await H.wait('phase', 8000, p => p.phase === 'PLAYING');
  const bus = (H.seen.phase.find(p => p.phase === 'PLAYING') || {}).bus;
  H.send('jump', {}); const j = await H.wait('jumped', 3000, x => x.id === H.id); H.pos = j.p.slice();
  // glide to the nearest tree of the grove tile (or any tree), harvest by id
  const tree = tiles.filter(t => Math.max(Math.abs(t.gx), Math.abs(t.gz)) <= 1).flatMap(t => t.trees)[0] || tiles.flatMap(t => t.trees)[0];
  await fwalk(H, tree.x + 1.6, tree.z, 0);
  H.send('harvest', { kind: 'tree', id: tree.id });
  const hv = await H.wait('harvest', 2000, x => x.id === tree.id);
  note('harvest replies ' + JSON.stringify(H.seen.harvest)); ok(hv && hv.mat === 'wood' && hv.amt >= 10, 'harvest by id works (tree)');
  const gch = t => t.chests.filter(c => c.y === undefined);
  const chestT = tiles.filter(t => gch(t).length && Math.max(Math.abs(t.gx), Math.abs(t.gz)) <= 1)[0] || tiles.find(t => gch(t).length);
  const ch = gch(chestT)[0];
  await fwalk(H, ch.x + 1, ch.z, 0);
  H.send('interact', { id: ch.id });
  const co = await H.wait('chest', 2000, x => x.id === ch.id);
  ok(!!co, 'chest by id opens'); note('pos ' + H.pos + ' tree ' + JSON.stringify(tree) + ' chest ' + JSON.stringify(ch) + ' corrects ' + H.count('correct'));
  // pick a tile that will drop (wait for the first moving phase announcement)
  const ev = await H.wait('tiles', 40000, m => !m.reset && m.drop && m.drop.length > 0);
  ok(!!ev, 'moving phase sends tiles event with warn + drop');
  if (ev) {
    ok(ev.warn.length === ev.drop.length && ev.warn.every((w2, i) => ev.drop[i].at - w2.at === 4000 && w2.k === ev.drop[i].k), 'warn = drop - 4000 ms');
    const off = ev.now - Date.now();
    ok(ev.add.every(t => t.appearAt >= ev.now && t.appearAt <= ev.now + 9000 && t.dropAt === 0) && true, `new tiles ahead: ${ev.add.length} with staggered appearAt`);
    await sleep(300); const st = H.seen.snap.map(x => x.storm).find(z => z && z.phase === 1);
    note('zone ' + JSON.stringify(st) + ' phases ' + [...new Set(H.seen.snap.map(x => x.storm && x.storm.phase))] + ' ev.add ' + ev.add.length + ' ev.drop ' + ev.drop.length); ok(st && st.phase === 1 && st.name === 'Arena moving' && st.nr === 54 && Math.hypot(st.nx, st.nz) <= 40.01, 'zone: moving phase, target R54 within 40 m');
    ok(!ev.drop.some(d => d.k === '0,0'), 'centre tile never drops');
    // choose the dropping tile nearest to us that has a chest-free flat spot, stand there, build, and fall
    const tgt = ev.drop.map(d => ({ d, T: tiles.find(t => t.k === d.k) || ev.add.find(t => t.k === d.k) })).filter(x => x.T)
      .sort((a, b) => Math.hypot(a.T.gx * 24 - H.pos[0], a.T.gz * 24 - H.pos[2]) - Math.hypot(b.T.gx * 24 - H.pos[0], b.T.gz * 24 - H.pos[2]))[0];
    const cx = tgt.T.gx * 24, cz = tgt.T.gz * 24;
    await fwalk(H, cx + 9, cz + 9, 0); // far corner: no solids matter, server does not collide
    const gx = Math.floor((cx + 9) / 4), gz = Math.floor((cz + 9) / 4);
    H.send('build', { kind: 'floor', gx, gz, mat: 'wood', y: 0 });
    const b1 = await H.wait('build', 1500);
    ok(!!b1, 'build on an existing tile accepted');
    H.send('build', { kind: 'floor', gx: 5000, gz: 5000, mat: 'wood', y: 0 });
    await sleep(300);
    ok(H.count('build') === 1, 'build over the void rejected');
    const nBefore = H.count('lootGone');
    // stand until the tile drops, then fall (client-side physics stand-in)
    let fell = false;
    for (let i = 0; i < 700 && !H.seen.elim; i++) {
      const srvNow = Date.now() + off;
      if (srvNow >= tgt.d.at) fell = true;
      if (fell) H.pos = [H.pos[0], H.pos[1] - 1, H.pos[2]];
      H.send('move', { p: H.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50);
    }
    const el = (H.seen.elim || []).find(e => e.victim === H.id);
    ok(el && el.w === 'void', `player on a dropping tile fell and was eliminated with weapon ${el && el.w}`);
    ok(H.count('unbuild') >= 1, 'build on the dropped tile was removed (unbuild)');
    note('lootGone events during run: ' + H.count('lootGone') + ' (before: ' + nBefore + ')');
    // a fresh client sees the tile set shrunk: dropped tile gone
    const C = client(3500, 'Late'); await C.open; const w2 = await C.wait('welcome');
    ok(!w2.map.tiles.some(t => t.k === tgt.T.k), 'dropped tile is gone from a new welcome');
    ok(!w2.map.tiles.some(t => t.dropAt && Date.now() > t.dropAt + 900), 'no expired tile lingers');
    ok(w2.map.tiles.some(t => t.k === '0,0'), 'centre tile still present');
    ok(w2.map.tiles.every(t => w2.map.tiles.length < 100), 'tile count sane (' + w2.map.tiles.length + ')');
    C.ws.close();
  }
  ok(S.state.err === '', 'solo run: server stderr empty ' + S.state.err.slice(0, 200));
  S.stop(); H.ws.close(); await sleep(500);
}

// ------------------------------------------------------------ run 2: 1 human + 3 bots, whole match, lobby reset
{
  const { S, H, w } = await setup(3501, { BUS_SECONDS: '4', STORM_SPEED: '6', ARC_CHANCE: '0' });
  const seed0 = new Set(w.map.tiles.map(t => t.seed));
  H.send('start', { bots: 3 });
  const ms = await H.wait('matchStart', 6000);
  ok(ms && ms.bots.length === 3, 'matchStart lists 3 bots');
  await H.wait('phase', 8000, p => p.phase === 'PLAYING');
  H.send('jump', {}); const j = await H.wait('jumped', 3000, x => x.id === H.id); H.pos = j.p.slice();
  await fwalk(H, 40, 40, 0); // idle on the east side (will eventually be outside the circle)
  let minY = 0, badAlive = 0;
  const t0 = Date.now(); let end = null;
  while (Date.now() - t0 < 150000 && !end) {
    H.send('move', { p: H.pos, yaw: 0, pitch: 0, anim: 0, slot: 0 });
    const s = H.seen.snap && H.seen.snap.at(-1);
    if (s) for (const r of s.pl) if (r[0].startsWith('bot') && r[10] === 1 && r[13] === 0 && r[2] < -3) badAlive++;
    end = (H.seen.end || [])[0]; await sleep(100);
  }
  ok(!!end, 'match finished with an end event');
  const voidBots = (H.seen.elim || []).filter(e => e.w === 'void' && e.victim.startsWith('bot')).length;
  ok(badAlive === 0 && voidBots === 0, `bots never left the tiles (below-plane samples ${badAlive}, bot void elims ${voidBots})`);
  const tev = (H.seen.tiles || []);
  const mv = tev.filter(m => !m.reset && ((m.add && m.add.length) || (m.drop && m.drop.length)));
  ok(mv.length >= 1, 'moving phases sent tiles events (add or drop; phase 1 may need no new tiles when C1 stays near the centre): ' + mv.length + ', adds ' + mv.filter(m => m.add && m.add.length).length);
  ok((H.seen.snap || []).some(s => typeof s.now === 'number' && s.storm && 'x' in s.storm), 'snapshots carry now + zone');
  note('elims: ' + JSON.stringify((H.seen.elim || []).map(e => e.w)));
  ok(!!(await H.wait('phase', 20000, p => p.phase === 'LOBBY')), 'returned to lobby');
  const resets = tev.filter(m => m.reset);
  await sleep(300);
  const lastReset = (H.seen.tiles || []).filter(m => m.reset).at(-1);
  ok((H.seen.tiles || []).filter(m => m.reset).length >= 2 && lastReset.add.length >= 25 && lastReset.add.every(t => t.dropAt === 0), 'lobby return sent tiles reset with a full fresh arena');
  ok(lastReset.add.every(t => !seed0.has(t.seed)), 'arena is fresh (new seed)');
  const hz = await (await fetch('http://localhost:3501/health')).json();
  ok(hz.ok === true, 'health endpoint ok');
  ok(S.state.err === '', 'bot run: server stderr empty ' + S.state.err.slice(0, 300));
  const zomb = [...(H.seen.lobby || []).at(-1).players].every(p => !p.id.startsWith('bot'));
  ok(zomb, 'no bots in the lobby');
  S.stop(); H.ws.close();
}
finish();
