// Desert Arena plan 2 server test: roofs/parapets/stairs, cacti + new prop boxes, market, adjacency, pinatas, roof chests + loot y,
// build rejection (solid / player), supply drop box, bots. Ports 3510-3512.
import { sleep, ok, note, startServer, client, finish } from './lib.mjs';
const A2 = (a, b, e = 0.025) => Math.abs(a - b) <= e;
const BOXEQ = (b, e) => b.slice(0, 6).every((v, i) => A2(v, e[i]));
const hasBox = (T, ...e) => T.solids.some(b => BOXEQ(b, e));
const area = b => (b[3] - b[0]) * (b[5] - b[2]);
const PD = { fence: [3.0, 0.3, 1.2], sandbags: [2.2, 0.9, 0.9], stall: [3.2, 1.6, 1.1], windmill: [1.6, 1.6, 9], barrelstack: [1.4, 1.4, 1.6], bench: [1.6, 0.5, 0.5], lamp: [0.3, 0.3, 4.5] };
const CONTRACT_PROPS = new Set([...Object.keys(PD), 'billboard', 'arch']);
const stats = { arenas: 0, houses: 0, deck: 0, stairs: 0, cacti: 0, props: {}, market: 0, pinata: 0, chest: 0, roofChests: 0, pairs: 0, tiles: 0 };
const fails = [];
const bad = (m) => { if (fails.length < 25) fails.push(m); };

function checkArena(tiles, tag) {
  stats.arenas++; stats.tiles += tiles.length;
  const kinds = new Map(tiles.map(t => [t.k, t.kind]));
  for (const t of tiles) {
    for (const [dx, dz] of [[1, 0], [0, 1]]) { // adjacent kinds
      const o = kinds.get((t.gx + dx) + ',' + (t.gz + dz));
      if (!o) continue;
      stats.pairs++;
      if (o === t.kind && t.kind !== 'grove' && t.kind !== 'mesa') bad(`${tag} ${t.k} adjacent same kind ${o}`);
    }
    if (t.kind === 'market') { stats.market++; const n = t.props.filter(p => p.t === 'stall').length; if (n < 3 || n > 4) bad(`${tag} market ${t.k} has ${n} stalls`); }
    const cx = t.gx * 24, cz = t.gz * 24;
    const rects = []; // footprints of every object in the tile
    // houses
    for (const h of t.houses) {
      stats.houses++;
      const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2, z0 = h.z - h.d / 2, z1 = h.z + h.d / 2;
      rects.push([x0, z0, x1, z1, 'house ' + h.id]);
      if (!hasBox(t, x0, 3.2, z0, x1, 3.5, z1)) bad(`${tag} house ${h.id} has no roof slab`);
      if (!t.solids.some(b => b[6] === h.id && b[4] === 3.5 && b[1] === 3.2)) bad(`${tag} slab owner ${h.id}`);
      const par = t.solids.filter(b => b[6] === h.id && A2(b[1], 3.5) && A2(b[4], 4.0));
      if (par.length < 4) bad(`${tag} house ${h.id} parapets ${par.length}`);
      const lenZ = (xa, xb) => par.filter(b => b[0] >= xa - 0.01 && b[3] <= xb + 0.01).reduce((a, b) => a + (b[5] - b[2]), 0);
      const lenX = (za, zb) => par.filter(b => b[2] >= za - 0.01 && b[5] <= zb + 0.01).reduce((a, b) => a + (b[3] - b[0]), 0);
      if (!A2(lenX(z0, z0 + 0.3), h.w) || !A2(lenX(z1 - 0.3, z1), h.w)) bad(`${tag} house ${h.id} n/s parapet length`);
      const st = t.stairs.filter(s => s.house === h.id);
      if (h.roof === 'deck') {
        stats.deck++;
        if (st.length !== 1) { bad(`${tag} deck house ${h.id} has ${st.length} stairs`); continue; }
        const s = st[0]; stats.stairs++;
        if (s.n !== 4 || s.w !== 1.8 || s.run !== 0.9 || s.rise !== 0.8) bad(`${tag} stairs params ${JSON.stringify(s)}`);
        if (typeof s.id !== 'string') bad(`${tag} stairs id`);
        const ax = s.dir % 2 === 0 ? 0 : 1; // 0 = ascending along x, 1 = along z
        const sg = s.dir < 2 ? 1 : -1;
        for (let i = 0; i < 4; i++) {
          const a0 = sg > 0 ? (ax === 0 ? s.x : s.z) - 0.45 + i * 0.9 : (ax === 0 ? s.x : s.z) - 0.45 - i * 0.9;
          const e = ax === 0 ? [a0, 0, s.z - 0.9, a0 + 0.9, (i + 1) * 0.8, s.z + 0.9] : [s.x - 0.9, 0, a0, s.x + 0.9, (i + 1) * 0.8, a0 + 0.9];
          if (!t.solids.some(b => b[6] === h.id && BOXEQ(b, e))) bad(`${tag} stair ${s.id} step ${i} box missing ${e}`);
        }
        const top = (ax === 0 ? s.x : s.z) + sg * 3.15;
        const edge = ax === 0 ? (sg > 0 ? x1 : x0) : (sg > 0 ? z1 : z0);
        if (!A2(top, edge) || !A2(3 * 0.8 + 0.8, h.h)) bad(`${tag} stair ${s.id} top not flush with roof edge (${top} vs ${edge})`);
        // along a side wall: the step column touches the house wall
        const touch = ax === 1 ? (A2(s.x + 0.9, x0) || A2(s.x - 0.9, x1)) : (A2(s.z + 0.9, z0) || A2(s.z - 0.9, z1));
        if (!touch) bad(`${tag} stairs ${s.id} not along a house wall`);
        // 1.6 m parapet gap on the stair side
        if (ax === 1) {
          const stairSideX0 = A2(s.x + 0.9, x0);
          const L = stairSideX0 ? lenZ(x0, x0 + 0.3) : lenZ(x1 - 0.3, x1), O = stairSideX0 ? lenZ(x1 - 0.3, x1) : lenZ(x0, x0 + 0.3);
          if (!A2(L, h.d - 0.6 - 1.6) || !A2(O, h.d - 0.6)) bad(`${tag} house ${h.id} parapet gap (${L}, ${O}, d ${h.d})`);
        }
        const steps = t.solids.filter(b => b[6] === h.id && b[1] === 0 && (A2(b[4], 0.8) || A2(b[4], 1.6) || A2(b[4], 2.4) || A2(b[4], 3.2)) && (ax === 1 ? A2(b[3] - b[0], 1.8) && A2(b[5] - b[2], 0.9) : A2(b[3] - b[0], 0.9) && A2(b[5] - b[2], 1.8)));
        if (steps.length !== 4) bad(`${tag} stairs ${s.id} step boxes ${steps.length}`);
        rects.push([Math.min(...steps.map(b => b[0])), Math.min(...steps.map(b => b[2])), Math.max(...steps.map(b => b[3])), Math.max(...steps.map(b => b[5])), 'stairs ' + s.id]);
      } else if (st.length) bad(`${tag} plain house ${h.id} has stairs`);
    }
    // cacti, trees, rocks, scrap, towers, props: each needs a box at its centre
    const atCentre = (x, z) => t.solids.filter(b => b[6] === -1 && A2((b[0] + b[3]) / 2, x, 0.03) && A2((b[2] + b[5]) / 2, z, 0.03)).sort((a, b) => area(b) - area(a))[0];
    const addObj = (o, what) => { const b = atCentre(o.x, o.z); if (!b) { bad(`${tag} ${what} ${o.id || o.t} at ${o.x},${o.z} has no box`); return null; } rects.push([b[0], b[2], b[3], b[5], what + ' ' + (o.id || o.t)]); return b; };
    for (const c of t.cacti) {
      stats.cacti++;
      if (!c.id) bad(`${tag} cactus without id`);
      const b = addObj(c, 'cactus');
      if (b && (!A2(b[3] - b[0], 0.7 * c.s, 0.015) || !A2(b[4], 2.3 * c.s, 0.015) || b[1] !== 0)) bad(`${tag} cactus box ${b} s=${c.s}`);
    }
    for (const o of t.trees) addObj(o, 'tree');
    for (const o of t.rocks) addObj(o, 'rock');
    for (const o of t.scrap) addObj(o, 'scrap');
    for (const o of t.towers) addObj(o, 'tower');
    for (const p of t.props) {
      stats.props[p.t] = (stats.props[p.t] || 0) + 1;
      const q = Math.abs(Math.sin(p.rot)) > 0.7;
      const b = addObj(p, 'prop');
      if (!b) continue;
      if (PD[p.t]) {
        const [w, d, h] = PD[p.t];
        const bw = q ? d : w, bd = q ? w : d;
        if (!A2(b[3] - b[0], bw) || !A2(b[5] - b[2], bd) || !A2(b[4], h) || b[1] !== 0) bad(`${tag} ${p.t} box ${b} expected ${bw}x${bd}x${h}`);
      } else if (p.t === 'billboard') {
        const bw = q ? 0.4 : 6, bd = q ? 6 : 0.4;
        if (!A2(b[3] - b[0], bw) || !A2(b[5] - b[2], bd) || !A2(b[1], 5.5) || !A2(b[4], 8.5)) bad(`${tag} billboard panel ${b}`);
        if (!hasBox(t, p.x - 0.25, 0, p.z - 0.25, p.x + 0.25, 7, p.z + 0.25)) bad(`${tag} billboard post missing`);
      } else if (p.t === 'arch') {
        const bw = q ? 1.2 : 6.4, bd = q ? 6.4 : 1.2;
        if (!A2(b[3] - b[0], bw) || !A2(b[5] - b[2], bd) || !A2(b[1], 5) || !A2(b[4], 6.2)) bad(`${tag} arch lintel ${b}`);
        for (const sg of [-1, 1]) { const ox = q ? 0 : 2.5 * sg, oz = q ? 2.5 * sg : 0; if (!hasBox(t, p.x + ox - 0.6, 0, p.z + oz - 0.6, p.x + ox + 0.6, 5, p.z + oz + 0.6)) bad(`${tag} arch pillar ${sg} missing`); }
      }
    }
    if (t.kind === 'mesa' && !t.props.some(p => p.t === 'arch')) bad(`${tag} mesa ${t.k} has no arch`);
    // footprints: inside the tile and pairwise non-overlapping
    for (const r of rects) if (r[0] < cx - 10.6 || r[2] > cx + 10.6 || r[1] < cz - 10.6 || r[3] > cz + 10.6) bad(`${tag} ${t.k} ${r[4]} outside the 1.5 m margin ${r.slice(0, 4).map(v => v.toFixed(2))}`);
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a[0] < b[2] - 0.03 && a[2] > b[0] + 0.03 && a[1] < b[3] - 0.03 && a[3] > b[1] + 0.03) bad(`${tag} ${t.k} overlap: ${a[4]} vs ${b[4]}`);
    }
    // chests
    for (const c of t.chests) {
      if (c.variant !== 'chest' && c.variant !== 'pinata') bad(`${tag} chest ${c.id} variant ${c.variant}`);
      const inHouse = t.houses.find(h => Math.abs(c.x - h.x) < h.w / 2 && Math.abs(c.z - h.z) < h.d / 2);
      if (c.variant === 'pinata') { stats.pinata++; if (inHouse) bad(`${tag} house chest is a pinata`); } else stats.chest++;
      if (c.y !== undefined) {
        stats.roofChests++;
        if (c.y !== 3.5 || !inHouse || inHouse.roof !== 'deck' || c.variant !== 'chest' || Math.abs(c.x - inHouse.x) > inHouse.w / 2 - 1.5 || Math.abs(c.z - inHouse.z) > inHouse.d / 2 - 1.5) bad(`${tag} roof chest ${c.id} bad ${JSON.stringify(c)}`);
      }
    }
  }
}

// ---------------------------------------------------------------- run 1: many arenas (solo cycles via endTest + rematch)
{
  const port = 3510;
  const S = startServer(port, { BUS_SECONDS: '2', STORM_SPEED: '6', ARC_CHANCE: '0' });
  if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
  const H = client(port, 'Human'); await H.open; const w = await H.wait('welcome');
  H.send('join', { name: 'Human', color: '#ff4f81', char: 'knight' }); await sleep(200);
  H.send('ready', { ready: true }); await sleep(300);
  checkArena(w.map.tiles, 'lobby');
  let seen = 0;
  for (let c = 0; c < 6; c++) {
    const pn = (H.seen.phase || []).length;
    if (c === 0) H.send('start', { bots: 0 }); else H.send('rematch', {});
    const r = await H.wait('tiles', 9000, m => m.reset === true, seen);
    if (!r) { ok(false, 'arena reset event cycle ' + c); break; }
    seen = (H.seen.tiles || []).indexOf(r) + 1;
    checkArena(r.add, 'a' + c);
    await H.wait('phase', 12000, p => p.phase === 'PLAYING', pn);
    await sleep(300);
    H.send('endTest', {});
    await H.wait('end', 5000, () => true, c);
  }
  note(`arenas ${stats.arenas}, tiles ${stats.tiles}, houses ${stats.houses}, deck ${stats.deck}, stairs ${stats.stairs}, cacti ${stats.cacti}, market ${stats.market}, pinata ${stats.pinata}/chest ${stats.chest}, roofChests ${stats.roofChests}, adjacent pairs ${stats.pairs}`);
  note('props: ' + JSON.stringify(stats.props));
  ok(fails.length === 0, 'static checks: ' + (fails.length ? fails.join(' | ') : 'none failed'));
  ok(stats.arenas >= 6, `checked ${stats.arenas} arenas`);
  ok(stats.houses > 20 && stats.deck >= 5 && stats.stairs === stats.deck, `every house has slab + parapets; deck houses have stairs (${stats.houses} houses, ${stats.deck} deck)`);
  ok(stats.cacti >= 30, `cacti have ids and boxes (${stats.cacti})`);
  ok(['fence', 'sandbags', 'stall', 'billboard', 'windmill', 'barrelstack', 'bench', 'lamp', 'arch'].every(k => stats.props[k] > 0), 'every new prop type occurs with the contract box');
  ok(stats.market >= 1, `market tiles occur (${stats.market})`);
  ok(stats.pairs > 100, `adjacent-kind rule checked on ${stats.pairs} neighbour pairs`);
  ok(stats.pinata >= 1 && stats.chest >= 1, `chest variants appear (pinata ${stats.pinata}, chest ${stats.chest})`);
  ok(stats.roofChests >= 1, `roof-deck chests with y 3.5 (${stats.roofChests})`);
  ok(S.state.err === '', 'run 1: server stderr empty ' + S.state.err.slice(0, 200));
  S.stop(); H.ws.close(); await sleep(500);
}

// ---------------------------------------------------------------- run 2: two humans: roof chest loot y, build rejection, supply drop box
{
  const port = 3511;
  const S = startServer(port, { BUS_SECONDS: '3', STORM_SPEED: '2', ARC_CHANCE: '0' });
  if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
  const mk = async (name, col) => { const c = client(port, name); await c.open; await c.wait('welcome'); c.send('join', { name, color: col, char: 'knight' }); await sleep(150); c.send('ready', { ready: true }); return c; };
  const A = await mk('Alice', '#ff4f81'), B = await mk('Bob', '#3fa9f5'); await sleep(300);
  const walk = async (c, tx, tz, y = 0) => {
    for (let i = 0; i < 500; i++) {
      const dx = tx - c.pos[0], dz = tz - c.pos[2], d = Math.hypot(dx, dz), st = Math.min(0.7, d);
      c.pos = [c.pos[0] + (d < 0.01 ? 0 : dx / d * st), Math.max(y, c.pos[1] - 3), c.pos[2] + (d < 0.01 ? 0 : dz / d * st)];
      c.send('move', { p: c.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50);
      if (d < 0.01 && c.pos[1] <= y) break;
    }
  };
  A.send('start', { bots: 0 });
  const rs = await A.wait('tiles', 9000, m => m.reset === true);
  const tiles = rs.add;
  await A.wait('phase', 12000, p => p.phase === 'PLAYING');
  A.send('jump', {}); B.send('jump', {});
  const ja = await A.wait('jumped', 3000, x => x.id === A.id), jb = await B.wait('jumped', 3000, x => x.id === B.id);
  A.pos = ja.p.slice(); B.pos = jb.p.slice();
  // ---- roof chest
  const roof = tiles.flatMap(t => t.chests.filter(c => c.y !== undefined).map(c => ({ c, t }))).sort((a, b) => Math.hypot(a.c.x, a.c.z) - Math.hypot(b.c.x, b.c.z))[0];
  ok(!!roof, 'arena has a roof-deck chest');
  if (roof) {
    const { c, t } = roof;
    await walk(A, c.x + 1.0, c.z, 0);
    const n0 = A.count('chest');
    A.send('interact', { id: c.id }); await sleep(500);
    ok(A.count('chest') === n0, 'roof chest cannot be opened from the ground below it');
    for (let i = 0; i < 12; i++) { A.pos = [A.pos[0], Math.min(3.5, A.pos[1] + 0.4), A.pos[2]]; A.send('move', { p: A.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50); }
    const l0 = A.count('lootAdd');
    A.send('interact', { id: c.id });
    const co = await A.wait('chest', 2000, x => x.id === c.id);
    ok(!!co, 'roof chest opens from the roof (y 3.5)');
    await sleep(600);
    const loot = (A.seen.lootAdd || []).slice(l0).filter(it => Math.hypot(it.x - c.x, it.z - c.z) < 4);
    const h = t.houses.find(h => Math.abs(c.x - h.x) < h.w / 2 && Math.abs(c.z - h.z) < h.d / 2);
    ok(loot.length >= 1 && loot.every(it => Math.abs(it.y - 3.65) < 0.02), `roof chest loot spawns at y 3.65 (${loot.map(i => i.y)})`);
    ok(loot.every(it => Math.abs(it.x - h.x) < h.w / 2 - 0.5 && Math.abs(it.z - h.z) < h.d / 2 - 0.5), 'roof loot lies on the roof slab');
    if (loot[0]) {
      // walk across the roof to the item first (pickup range is 2.6 m; loot scatters up to ~4 m from the chest)
      for (let i = 0; i < 30 && Math.hypot(A.pos[0] - loot[0].x, A.pos[2] - loot[0].z) > 0.6; i++) { const dx = loot[0].x - A.pos[0], dz = loot[0].z - A.pos[2], d = Math.hypot(dx, dz), st = Math.min(0.4, d); A.pos = [A.pos[0] + dx / d * st, 3.5, A.pos[2] + dz / d * st]; A.send('move', { p: A.pos, yaw: 0, pitch: 0, anim: 1, slot: 0 }); await sleep(50); }
      const g0 = A.count('lootGone'); A.send('pickup', { id: loot[0].id }); await sleep(400); ok(A.count('lootGone') > g0, 'roof loot can be picked up from the roof'); }
  }
  // ---- build rejection
  const aT = tiles.find(t => t.k === '0,0' && false) || tiles.filter(t => t.kind === 'yard' || t.kind === 'plaza' || t.kind === 'market').sort((a, b) => Math.hypot(a.gx, a.gz) - Math.hypot(b.gx, b.gz))[0];
  const wallBox = (gx, gz, d) => d === 0 ? [gx * 4, -0.25, (gz + 1) * 4 - 0.125, gx * 4 + 4, 2.75, (gz + 1) * 4 + 0.125] : [(gx + 1) * 4 - 0.125, -0.25, gz * 4, (gx + 1) * 4 + 0.125, 2.75, gz * 4 + 4];
  const ov = (a, b) => a[0] < b[3] - 0.02 && a[3] > b[0] + 0.02 && a[1] < b[4] - 0.02 && a[4] > b[1] + 0.02 && a[2] < b[5] - 0.02 && a[5] > b[2] + 0.02;
  const cands = [];
  const cx = aT.gx * 24, cz = aT.gz * 24;
  for (let gx = Math.floor((cx - 10) / 4); gx <= Math.floor((cx + 10) / 4); gx++) for (let gz = Math.floor((cz - 10) / 4); gz <= Math.floor((cz + 10) / 4); gz++) for (const d of [0, 1]) {
    const bx = wallBox(gx, gz, d);
    const hit = aT.solids.some(s => s[4] > bx[1] + 0.35 && ov(bx, s));
    cands.push({ gx, gz, d, bx, hit, mid: [(bx[0] + bx[3]) / 2, (bx[2] + bx[5]) / 2] });
  }
  const badC = cands.find(c => c.hit), freeC = cands.find(c => !c.hit && Math.hypot(c.mid[0] - cx, c.mid[1] - cz) < 8);
  ok(!!badC && !!freeC, `build candidates: overlapping ${badC && badC.gx + ',' + badC.gz + ',' + badC.d} / free ${freeC && freeC.gx + ',' + freeC.gz + ',' + freeC.d}`);
  if (badC && freeC) {
    await walk(B, cx + 11, cz + 11, 0); // out of the way
    await walk(A, badC.mid[0] + 4.5, badC.mid[1], 0);
    let nb = A.count('build');
    A.send('build', { kind: 'wall', gx: badC.gx, gz: badC.gz, dir: badC.d, mat: 'wood' }); await sleep(500);
    ok(A.count('build') === nb, 'wall overlapping a solid is rejected');
    await walk(A, freeC.mid[0] + 4.5, freeC.mid[1], 0);
    await walk(B, freeC.mid[0], freeC.mid[1], 0); // B stands inside the wall cell
    nb = A.count('build');
    A.send('build', { kind: 'wall', gx: freeC.gx, gz: freeC.gz, dir: freeC.d, mat: 'wood' }); await sleep(500);
    ok(A.count('build') === nb, 'wall overlapping another player is rejected');
    await walk(B, cx + 11, cz + 11, 0);
    A.send('build', { kind: 'wall', gx: freeC.gx, gz: freeC.gz, dir: freeC.d, mat: 'wood' });
    ok(!!(await A.wait('build', 1500, () => true, nb)), 'same wall accepted once the player left');
    // a pad / floor overlapping a solid: floor at y 0 is only the thin base, so use a ramp on the bad cell
    nb = A.count('build');
    A.send('build', { kind: 'ramp', gx: Math.floor(((badC.bx[0] + badC.bx[3]) / 2) / 4), gz: Math.floor(((badC.bx[2] + badC.bx[5]) / 2) / 4), dir: 0, mat: 'wood' }); await sleep(400);
    ok(A.count('build') === nb, 'ramp over a solid is rejected');
  }
  // ---- supply drop box
  const dEv = await A.wait('drop', 90000, d => d.state === 'landed');
  ok(!!dEv, 'supply drop landed');
  if (dEv) {
    const bx = dEv.box;
    ok(bx && A2(bx[3] - bx[0], 1.6) && A2(bx[5] - bx[2], 1.6) && A2(bx[4] - bx[1], 1.3) && A2((bx[0] + bx[3]) / 2, dEv.x) && A2((bx[2] + bx[5]) / 2, dEv.z), 'landed drop is a 1.6x1.3x1.6 box centred on the drop ' + JSON.stringify(bx));
    const L1 = client(port, 'Late1'); await L1.open; const w1 = await L1.wait('welcome');
    ok(w1.map.tiles.some(t => t.solids.some(s => s[6] === 'drop' && BOXEQ(s, bx))), 'late client tile payload contains the drop box');
    L1.ws.close();
    await walk(A, dEv.x + 1.5, dEv.z, 0);
    A.send('interact', { id: 'drop', hold: 'start' }); await sleep(2100);
    A.send('interact', { id: 'drop', hold: 'end' });
    ok(!!(await A.wait('drop', 2000, d => d.state === 'claimed')), 'drop claimed');
    const L2 = client(port, 'Late2'); await L2.open; const w2 = await L2.wait('welcome');
    ok(!w2.map.tiles.some(t => t.solids.some(s => s[6] === 'drop')), 'drop box removed once taken');
    L2.ws.close();
  }
  ok(S.state.err === '', 'run 2: server stderr empty ' + S.state.err.slice(0, 300));
  S.stop(); A.ws.close(); B.ws.close(); await sleep(500);
}

// ---------------------------------------------------------------- run 3: 1 human + 3 bots finish a match
{
  const port = 3512;
  const S = startServer(port, { BUS_SECONDS: '4', STORM_SPEED: '6', ARC_CHANCE: '0' });
  if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
  const H = client(port, 'Human'); await H.open; await H.wait('welcome');
  H.send('join', { name: 'Human', color: '#ff4f81', char: 'knight' }); await sleep(200);
  H.send('ready', { ready: true }); await sleep(300);
  H.send('start', { bots: 3 });
  await H.wait('matchStart', 6000);
  await H.wait('phase', 8000, p => p.phase === 'PLAYING');
  H.send('jump', {}); const j = await H.wait('jumped', 3000, x => x.id === H.id); H.pos = j.p.slice();
  const t0 = Date.now(); let end = null;
  while (Date.now() - t0 < 150000 && !end) { H.send('move', { p: H.pos, yaw: 0, pitch: 0, anim: 0, slot: 0 }); end = (H.seen.end || [])[0]; await sleep(100); }
  ok(!!end, 'bot match finished with an end event');
  const all = (H.seen.tiles || []).flatMap(m => m.add || []);
  const pre = stats.pairs, preFails = fails.length;
  // adjacency over every tile ever generated in this match (initial + moving-phase tiles)
  const kinds = new Map(all.map(t => [t.k, t.kind])); let pairs = 0, clash = 0;
  for (const t of kinds.keys()) { const [gx, gz] = t.split(',').map(Number); for (const [dx, dz] of [[1, 0], [0, 1]]) { const o = kinds.get((gx + dx) + ',' + (gz + dz)); if (!o) continue; pairs++; const k = kinds.get(t); if (o === k && k !== 'grove' && k !== 'mesa') clash++; } }
  ok(clash === 0 && pairs > 20, `adjacent-kind rule holds across moving-phase tiles too (${pairs} pairs, ${kinds.size} tiles)`);
  ok(S.state.err === '', 'bot run: server stderr empty ' + S.state.err.slice(0, 300));
  S.stop(); H.ws.close();
}
finish();
