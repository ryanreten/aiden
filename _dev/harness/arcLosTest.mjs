// Arc Blaster chain lightning must not jump through a wall (task 7: the chain's line-of-sight ray now skips the first victim).   Port 3734.
import { sleep, ok, note, startServer, client, aim, finish } from './lib.mjs';
const PORT = 3734;
const ov = (a, b) => a[0] < b[3] - 0.02 && a[3] > b[0] + 0.02 && a[1] < b[4] - 0.02 && a[4] > b[1] + 0.02 && a[2] < b[5] - 0.02 && a[5] > b[2] + 0.02;
const S = startServer(PORT, { BUS_SECONDS: '6', ARC_CHANCE: '1' });
if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
const A = client(PORT, 'Ann'), B = client(PORT, 'Ben'), C = client(PORT, 'Cy');
for (const c of [A, B, C]) { await c.open; await c.wait('welcome'); c.send('join', { name: c.name, color: '#ff4f81', char: 'captain' }); await sleep(150); }
for (const c of [A, B, C]) c.send('ready', { ready: true }); await sleep(300);
A.send('start', {});
ok(!!(await A.wait('phase', 12000, p => p.phase === 'PLAYING')), 'PLAYING'); await sleep(250);
for (const c of [A, B, C]) c.send('jump', {});
const js = await Promise.all([A, B, C].map(c => A.wait('jumped', 3000, j => j.id === c.id)));
[A, B, C].forEach((c, i) => { c.pos = js[i].p.slice(); });
const W = A.seen.welcome[0], solids = W.map.solids, tiles = W.map.tiles;
const tileHas = (x, z) => tiles.some(t => t.gx === Math.floor((x + 12) / 24) && t.gz === Math.floor((z + 12) / 24));

// a free strip for the shot: A at wx-6.5, B at wx-2, wall on the line x = wx, C at wx+2 (all at z = zc)
let spot = null;
for (let gx = -8; gx <= 8 && !spot; gx++) for (let gz = -8; gz <= 8; gz++) {
  const wx = (gx + 1) * 4, zc = gz * 4 + 2, box = [wx - 8, -0.5, gz * 4 - 0.6, wx + 3, 3.6, gz * 4 + 4.6];
  if (!solids.some(s => s[4] > 0.25 && ov(s, box)) && [-6.5, -2, 2].every(dx => tileHas(wx + dx, zc)) && tileHas(wx, zc)) { spot = { gx, gz, wx, zc }; break; }
}
ok(!!spot, `free strip found: ${JSON.stringify(spot)}`);
// the nearest ground chest to A: get the legendary Arc Blaster (ARC_CHANCE=1)
const chests = W.map.chests.filter(c => !c.y).sort((p, q) => Math.hypot(p.x - A.pos[0], p.z - A.pos[2]) - Math.hypot(q.x - A.pos[0], q.z - A.pos[2]));
const chest = chests[0];
await Promise.all([A.fly(chest.x + 1.2, chest.z), B.fly(spot.wx - 2, spot.zc), C.fly(spot.wx + 2, spot.zc)]); await sleep(250);
A.send('interact', { id: chest.id });
const ch = await A.wait('chest', 3000, c => c.id === chest.id); await sleep(250);
const ai = A.inv.slots.indexOf('arc');
ok(!!ch && ch.arc === true && ai >= 1, `chest gave the Arc Blaster (slot ${ai})`);
await A.walk(spot.wx - 6.5, spot.zc, 0.4); await sleep(300);
A.send('slot', { slot: ai }); await sleep(200);
const eye = () => [A.pos[0], A.pos[1] + 1.45, A.pos[2]], body = (c) => [c.pos[0], c.pos[1] + 1.0, c.pos[2]];
const hpOf = (c) => { const r = (A.seen.snap.at(-1).pl.find(q => q[0] === c.id)); return r[8] + r[9]; };

// ---- control: nothing in between -> the chain jumps from B to C (4 m apart)
let d0 = A.count('dmg'), s0 = A.count('shot');
A.send('shoot', { slot: ai, o: eye(), d: aim(eye(), body(B)) });
const sh1 = await A.wait('shot', 2000, s => s.by === A.id && s.w === 'arc', s0);
const dB1 = await A.wait('dmg', 1500, d => d.to === B.id, d0), dC1 = await A.wait('dmg', 1500, d => d.to === C.id, d0);
ok(!!sh1 && sh1.ch.length === 1 && !!dB1 && !!dC1, `no wall: the arc hits B (${dB1 && dB1.amt}) and chains to C (${dC1 && dC1.amt}), ch=${sh1 && JSON.stringify(sh1.ch)}`);
ok(dB1 && dC1 && dC1.amt === Math.round(dB1.amt * 0.6), `chain damage is 60% of the direct hit (${dC1 && dC1.amt} vs ${dB1 && dB1.amt})`);

// ---- a wall on the line between B and C: no chain
await sleep(300);
const b0 = A.count('build');
A.send('build', { kind: 'wall', gx: spot.gx, gz: spot.gz, dir: 1, mat: 'wood', lvl: 0 });
const wb = await A.wait('build', 2000, b => b.by === A.id, b0);
ok(!!wb && wb.key === `${spot.gx},${spot.gz},1@0`, `wall built between B and C: ${wb && wb.key}`);
await sleep(300);
d0 = A.count('dmg'); s0 = A.count('shot');
const hpC = hpOf(C);
A.send('shoot', { slot: ai, o: eye(), d: aim(eye(), body(B)) });
const sh2 = await A.wait('shot', 2000, s => s.by === A.id && s.w === 'arc', s0);
const dB2 = await A.wait('dmg', 1500, d => d.to === B.id, d0); await sleep(400);
const dC2 = (A.seen.dmg || []).slice(d0).find(d => d.to === C.id);
ok(!!sh2 && !!dB2, `with the wall the arc still hits B (${dB2 && dB2.amt})`);
ok(!!sh2 && sh2.ch.length === 0 && !dC2 && hpOf(C) === hpC, `the chain does not pass through the wall: ch=${sh2 && JSON.stringify(sh2.ch)}, damage to C ${dC2 ? dC2.amt : 'none'}`);
ok(!S.state.err, 'server stderr empty' + (S.state.err ? ': ' + S.state.err.slice(0, 300) : ''));
for (const c of [A, B, C]) c.ws.close();
await sleep(200); S.stop();
finish();
