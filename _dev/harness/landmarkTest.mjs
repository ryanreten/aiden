// Island landmarks (island.js + public/landmarks.js): number per mode, determinism, spread, solids, climbing with the REAL client movement code,
// top loot, nothing buried inside, arena untouched, drawn shape vs collision boxes, triangle budget, bots walking round. Ports 3045-3049.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT, sleep, ok, note, startServer, client, finish } from './lib.mjs';
const require = createRequire(import.meta.url);
const island = require(`${ROOT}/island.js`);
const THREE = await import('three'); // (resolved by register.mjs)
const { bakeLandmark } = await import(pathToFileURL(`${ROOT}/public/landmarks.js`).href);
const servers = []; process.on('exit', () => servers.forEach(x => x.stop()));

async function arena(port, mode, seed = '7', bots = 5) { // start a server + a host + a match; returns the match's tiles
  const S = startServer(port, { RAND_SEED: seed }); servers.push(S);
  if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
  const H = client(port, 'Host'); await H.open; await H.wait('welcome'); H.send('join', { name: 'Host', color: '#ff4f81', char: 'knight' }); await sleep(200);
  H.send('ready', { ready: true }); await sleep(150);
  H.send('start', { bots, mode, difficulty: 'easy' });
  const ms = await H.wait('matchStart', 8000);
  await sleep(500);
  return { S, H, ms, tiles: (H.seen.tiles || []).filter(t => t.reset).at(-1).add };
}
const M = await arena(3045, 'mini', '7', 11), C = await arena(3046, 'classic'), R = await arena(3047, 'arena'), M2 = await arena(3048, 'mini', '7', 11);
const lmT = (tiles) => tiles.filter(t => t.lm);
const mini = lmT(M.tiles), classic = lmT(C.tiles);
ok(mini.length === 3, `INK RUSH has 3 landmarks (${mini.map(t => t.lm.t)})`);
ok(classic.length === 4, `classic has 4 landmarks (${classic.map(t => t.lm.t)})`);
ok([mini, classic].every(l => new Set(l.map(t => t.lm.t)).size === l.length && ['cake', 'presents'].every(k => l.some(t => t.lm.t === k))), 'all different, and both climbable ones in each mode');
const gap = (l) => Math.min(...l.flatMap((a, i) => l.slice(0, i).map(b => Math.hypot(a.lm.x - b.lm.x, a.lm.z - b.lm.z))));
ok(gap(mini) >= 48 - 0.1 && gap(classic) >= 48 - 0.1, `spread apart (closest pair ${gap(mini).toFixed(0)} m / ${gap(classic).toFixed(0)} m)`);
ok(mini.every(t => Math.abs(t.lm.x) <= 60 && Math.abs(t.lm.z) <= 60), 'INK RUSH landmarks are within +-60 m');
{ // many maps: the first version silently dropped a landmark on some of them
  const kinds = ['town', 'plaza', 'mesa', 'grove', 'yard', 'canyon', 'market'], quiet = ['grove', 'mesa', 'canyon', 'town', 'market', 'town', 'yard', 'town', 'plaza'];
  for (const [mode, tiles, want] of [['mini', M.tiles, 3], ['classic', C.tiles, 4]]) {
    let short = 0, near = 0, slow = 0; const N = 1500;
    for (let n = 0; n < N; n++) {
      let q = (n * 2654435761) >>> 0; const r = () => ((q = (Math.imul(q ^ (q >>> 15), 2246822519) + 0x6D2B79F5) >>> 0) / 4294967296);
      const list = tiles.map(t => ({ gx: t.gx, gz: t.gz, d: Math.hypot(t.gx, t.gz) * 24, kind: !t.gx && !t.gz ? 'start' : '' })), rest = list.filter(t => !t.kind).sort(() => r() - 0.5);
      rest.forEach((t, i) => { t.kind = mode === 'mini' ? quiet[i % quiet.length] : i < 7 ? kinds[i] : kinds[Math.floor(r() * 7)]; });
      const t0 = performance.now(), got = [...island.pickLandmarks(list, q, mode).keys()]; slow = Math.max(slow, performance.now() - t0);
      if (got.length !== want) short++; if (got.some((a, i) => got.slice(0, i).some(b => Math.hypot(a.gx - b.gx, a.gz - b.gz) < 1.99))) near++;
    }
    ok(short === 0 && near === 0, `${mode}: ${N} maps, all with ${want} landmarks at least 48 m apart (${short} short, ${near} too close, slowest pick ${slow.toFixed(0)} ms)`);
  }
}
const sig = (l) => JSON.stringify(l.map(t => [t.k, t.lm, t.solids, t.chests]));
ok(sig(lmT(M2.tiles)) === sig(mini), 'same seed, same landmarks, boxes and chests');
const solidsOf = (t) => t.solids.filter(b => b[6] === 'lm');
const all = [...mini, ...classic];
const tops = all.map(t => Math.max(...solidsOf(t).map(b => b[4])));
ok(all.every(t => solidsOf(t).length >= 8 && t.kind === 'party'), `every landmark tile has collision boxes (${all.map(t => solidsOf(t).length).join(', ')})`);
ok(tops.every(h => h >= 10 && h <= 15), `landmarks are 10-15 m tall (${tops.map(h => h.toFixed(1)).join(', ')})`);
ok(R.tiles.every(t => !t.lm && t.kind !== 'party' && !t.solids.some(b => b[6] === 'lm')), 'arena mode has no landmarks');

// ---- the real client movement code (game.js: nearBoxes ... moveAxis), driven with W + Space
const game = fs.readFileSync(`${ROOT}/public/game.js`, 'utf8');
const phys = game.slice(game.indexOf('const STEP_H ='), game.indexOf('function sendMove('));
const MOVE = { jump: Number(/jump: ([\d.]+)/.exec(game)[1]), gravity: Number(/gravity: ([\d.]+)/.exec(game)[1]), walk: Number(/walk: ([\d.]+)/.exec(game)[1]) };
function walker(solids) {
  const S = { builds: new Map(), storm: null };
  const { nearBoxes, physSub } = new Function('S', 'PR', 'PH', 'ARENA_CLAMP', 'solidsFor', 'groundAt', `${phys}; return { nearBoxes, physSub };`)(S, 0.4, 1.8, 138, () => solids, () => 0);
  const me = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, onGround: true, stepDy: 0 };
  return {
    me,
    go(tx, tz, jump, secs = 4) { // walk towards (tx, tz); jump = hop whenever on the ground and blocked or asked to
      let best = 1e9, still = 0;
      for (let i = 0; i < secs * 60; i++) {
        const dt = 1 / 60, dx = tx - me.pos.x, dz = tz - me.pos.z, d = Math.hypot(dx, dz);
        if (d < 0.25 && me.onGround) return true;
        const v = Math.min(MOVE.walk, d / dt); me.vel.x = d > 1e-3 ? dx / d * v : 0; me.vel.z = d > 1e-3 ? dz / d * v : 0;
        if (d < best - 0.02) { best = d; still = 0; } else still++;
        if (jump && me.onGround && still > 2) { me.vel.y = MOVE.jump; me.onGround = false; still = 0; }
        me.vel.y -= MOVE.gravity * dt;
        physSub(me, dt, nearBoxes(me, dt));
      }
      return false;
    },
  };
}
const front = (t, x, z) => { const q = t.lm.q, a = q === 0 ? [x, z] : q === 1 ? [-z, x] : q === 2 ? [-x, -z] : [z, -x]; return [t.lm.x + a[0], t.lm.z + a[1]]; };
const near3 = (p, c, y, r) => Math.hypot(p.x - c.x, p.z - c.z) <= r && Math.abs(p.y - y) <= 0.3;
for (const [mode, list] of [['mini', mini], ['classic', classic]]) {
  const cake = list.find(t => t.lm.t === 'cake'), gifts = list.find(t => t.lm.t === 'presents');
  { // cake: walk up the wafer stairs (no jumping), then over to the chest
    const w = walker(cake.solids), a = front(cake, 10.6, 0); w.me.pos.x = a[0]; w.me.pos.z = a[1];
    const top = front(cake, 3.6, 0), up = w.go(top[0], top[1], false), y = w.me.pos.y, ch = cake.chests.find(c => c.y);
    const to = w.go(ch.x, ch.z, false);
    ok(up && Math.abs(y - 3.2) < 0.05, `${mode}: the cake stairs walk up to the first tier without jumping (y ${y.toFixed(2)})`);
    ok(to && near3(w.me.pos, ch, ch.y, 2.5), `${mode}: the chest on the cake is reached`);
    const pr = cake.lm.prize, loot = (mode === 'mini' ? M : C).ms.loot.find(l => l.k === 'weapon' && l.rar >= 2 && Math.hypot(l.x - pr[0], l.z - pr[2]) < 0.1 && Math.abs(l.y - pr[1]) < 0.4);
    const via = front(cake, 3.6, 0); w.go(via[0], via[1], false); // round the second tier: back past the stair head
    ok(!!loot && w.go(pr[0], pr[2], false) && near3(w.me.pos, loot, pr[1], 2.6), `${mode}: a rare weapon lies on the cake tier and can be walked to (${loot && loot.w} ${loot && loot.rar})`);
  }
  { // presents: two small gifts, two jumps, onto the big box
    const w = walker(gifts.solids), a = front(gifts, 8.5, 2.6); w.me.pos.x = a[0]; w.me.pos.z = a[1];
    const p = [front(gifts, 5.05, 2.6), front(gifts, 5.05, 0.6), front(gifts, 2.6, 0.6)];
    const ys = p.map(q => { w.go(q[0], q[1], true); return w.me.pos.y; });
    const ch = gifts.chests.find(c => c.y), to = w.go(ch.x, ch.z, false);
    ok(Math.abs(ys[0] - 1.1) < 0.05 && Math.abs(ys[1] - 2.2) < 0.05 && Math.abs(ys[2] - 3.3) < 0.05, `${mode}: present steps climb by jumping (${ys.map(v => v.toFixed(2)).join(' > ')})`);
    ok(to && near3(w.me.pos, ch, ch.y, 2.5), `${mode}: the chest on the presents is reached`);
  }
}
// ---- nothing buried
const inBox = (x, y, z, b, m) => x > b[0] - m && x < b[3] + m && z > b[2] - m && z < b[5] + m && y > b[1] - 0.01 && y < b[4] - 0.01;
for (const [mode, A] of [['mini', M], ['classic', C]]) {
  const sol = A.tiles.flatMap(solidsOf);
  const bad = A.tiles.flatMap(t => t.chests).filter(c => sol.some(b => inBox(c.x, (c.y || 0) + 0.3, c.z, b, 0.35))).length;
  const loot = A.ms.loot.filter(l => sol.some(b => inBox(l.x, l.y, l.z, b, 0))).length;
  ok(bad === 0 && loot === 0, `${mode}: no chest or loot inside a landmark (${bad} / ${loot})`);
}
{ // spawns (INK RUSH: players stand on the map during the countdown; INK RUSH lists every bot)
  const sn = M.H.seen.snap.at(-1), sol = M.tiles.flatMap(solidsOf);
  const inside = sn.pl.filter(r => sol.some(b => b[1] < 1.8 && inBox(r[1], 0.5, r[3], b, 0.4))).length;
  ok(sn.pl.length === 12 && inside === 0, `no spawn inside a landmark (${sn.pl.length} players, ${inside} inside)`);
}
{ // late joiner / reconnect: the welcome payload carries the same landmarks
  const L = client(3045, 'Late'); await L.open; const w = await L.wait('welcome', 4000);
  ok(!!w && sig(lmT(w.map.tiles)) === sig(mini), 'a late client gets the same landmarks');
}

// ---- drawn shape vs boxes, triangle budget (bakeLandmark with a recording Bake)
const tpl = (g) => { const n = g.index ? g.toNonIndexed() : g; return n.attributes.position.array; };
const TPL = { box: tpl(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), cyl: tpl(new THREE.CylinderGeometry(1, 1, 1, 10, 1).translate(0, 0.5, 0)), cone: tpl(new THREE.ConeGeometry(1, 1, 6, 1).translate(0, 0.5, 0)),
  sph: tpl(new THREE.SphereGeometry(1, 8, 6)), sphH: tpl(new THREE.SphereGeometry(1, 12, 8)), sphT: tpl(new THREE.SphereGeometry(1, 6, 4)) };
function recorder() {
  const pts = [], v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4();
  const B = {
    tris: 0, pts, frame() {}, mid: 0,
    l(t, x, y, z, sx, sy, sz, col, ry = 0, rx = 0, rz = 0) { e.set(rx, ry, rz, 'YXZ'); m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e), new THREE.Vector3(sx, sy, sz)); for (let i = 0; i < t.length; i += 3) { v.set(t[i], t[i + 1], t[i + 2]).applyMatrix4(m); pts.push([v.x, v.y, v.z]); } this.tris += t.length / 9; },
    rl(x, y, z, sx, sy, sz) { this.l(TPL.box, x, y, z, sx, sy, sz); this.tris += 150; }, // (a rounded box is about 170 triangles)
    rev(prof, seg, x, y, z) { for (const p of prof) for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2; pts.push([x + p[0] * Math.cos(a), y + p[1], z + p[0] * Math.sin(a)]); } this.tris += (prof.length - 1) * seg * 2; },
  };
  return B;
}
const far = [], tris = [];
for (const type of island.TYPES) {
  const T = island.landmarkTile(0, 0, type, 12345, 0), B = recorder();
  bakeLandmark(B, null, T.lm, 0, 0, { TPL, MID: { flat: 0 } });
  const sol = T.solids.filter(b => b[6] === 'lm');
  const dist = (p) => Math.min(...sol.map(b => Math.hypot(Math.max(b[0] - p[0], 0, p[0] - b[3]), Math.max(b[1] - p[1], 0, p[1] - b[4]), Math.max(b[2] - p[2], 0, p[2] - b[5]))));
  const top = Math.max(...sol.map(b => b[4]));
  // flames and the cherry stem stand above the last box and are decoration only
  const d = B.pts.filter(p => p[1] > 0.3 && !(type === 'cake' && p[1] > 10.8 && dist(p) > 0.2) && p[1] <= top + 0.2).map(dist).sort((a, b) => a - b);
  far.push([type, d[Math.floor(d.length * 0.99)], d[d.length - 1]]);
  tris.push([type, B.tris]);
}
ok(far.every(f => f[1] <= 0.22 && f[2] <= 0.5), `drawn surfaces hug the collision boxes (99% / max, m: ${far.map(f => `${f[0]} ${f[1].toFixed(2)}/${f[2].toFixed(2)}`).join(', ')})`);
ok(tris.every(t => t[1] <= 3000), `at most 3000 triangles each (${tris.map(t => t.join(' ')).join(', ')})`);

// ---- bots: from all sides, a walk straight across a landmark gets to the other side with the routing used by botWaypoint
let failed = 0, runs = 0;
for (const t of all) {
  const sol = solidsOf(t), blocked = (x, z) => sol.some(b => x > b[0] - 0.4 && x < b[3] + 0.4 && z > b[2] - 0.4 && z < b[5] + 0.4 && b[4] > 0.45 && b[1] < 1.8);
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, goal = [t.lm.x - Math.cos(a) * 11, t.lm.z - Math.sin(a) * 11];
    let x = t.lm.x + Math.cos(a) * 11, z = t.lm.z + Math.sin(a) * 11;
    if (blocked(x, z) || blocked(...goal)) continue;
    runs++;
    for (let i = 0; i < 1200 && Math.hypot(goal[0] - x, goal[1] - z) > 0.5; i++) {
      const w = island.detour(t.lm.foot, x, z, goal[0], goal[1]) || goal, L = Math.hypot(w[0] - x, w[1] - z) || 1, dx = (w[0] - x) / L * 0.15, dz = (w[1] - z) / L * 0.15;
      if (!blocked(x + dx, z)) x += dx;
      if (!blocked(x, z + dz)) z += dz;
    }
    if (Math.hypot(goal[0] - x, goal[1] - z) > 0.5) { failed++; if (process.env.LM_DEBUG) note(`stuck ${t.lm.t} q${t.lm.q} k${k} at ${(x - t.lm.x).toFixed(1)},${(z - t.lm.z).toFixed(1)} foot ${t.lm.foot.map((v, i) => (v - (i % 2 ? t.lm.z : t.lm.x)).toFixed(1))} goal ${(goal[0] - t.lm.x).toFixed(1)},${(goal[1] - t.lm.z).toFixed(1)}`); }
  }
}
ok(runs >= 60 && failed === 0, `bots get past every landmark (${runs} crossings, ${failed} stuck)`);
M.S.stop(); C.S.stop(); R.S.stop(); M2.S.stop(); finish();
