// Ground loot, rarities, pickups, headshots, consumables, chest spill, elimination drops (2 humans, real default loadout).
import { ROOT, sleep, ok, note, startServer, setPlateaus, gy, client, aim, finish } from './lib.mjs';
const PORT = 3162;
const S = startServer(PORT, { BUS_SECONDS: '6', ARC_CHANCE: '0' });
if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
const A = client(PORT, 'Ann'), B = client(PORT, 'Ben'), Cc = client(PORT, 'Cy');
await A.open; await A.wait('welcome'); const welcome = A.seen.welcome[0]; setPlateaus([]);
ok(Array.isArray(welcome.loot) && welcome.loot.length === 0, 'welcome carries an (empty) loot list in the lobby');
A.send('join', { name: 'Ann', color: '#ff4f81', char: 'knight' }); await sleep(150);
await B.open; await B.wait('welcome'); B.send('join', { name: 'Ben', color: '#3fa9f5', char: 'barbarian' }); await sleep(250);
await Cc.open; await Cc.wait('welcome'); Cc.send('join', { name: 'Cy', color: '#52d273', char: 'mage' }); await sleep(250);
A.send('ready', { ready: true }); B.send('ready', { ready: true }); Cc.send('ready', { ready: true }); await sleep(300);
A.send('start', {});
const ms = await A.wait('matchStart', 5000);
const loot0 = ms.loot || [];
ok(loot0.length >= 60 && loot0.length <= 260, `matchStart carries ${loot0.length} loot items`);
const kinds = new Set(loot0.map(i => i.k)); const weaponsHere = loot0.filter(i => i.k === 'weapon');
ok(['weapon', 'ammo', 'heal', 'shield'].every(k => kinds.has(k)), `all four loot kinds spawn (${[...kinds].join(', ')})`);
const WK = ['pistol', 'ar', 'sg', 'smg', 'sniper', 'gold', 'arc'];
ok(loot0.every(i => i.id && Number.isFinite(i.x) && Number.isFinite(i.z) && Math.abs(i.y - gy(i.x, i.z)) < 0.4 && Math.hypot(i.x, i.z) < 100 && i.rar >= 0 && i.rar <= 4 && (i.k !== 'weapon' || WK.includes(i.w))), 'every item is well-formed, on the island and on the ground');
const rarCounts = [0, 0, 0, 0, 0]; weaponsHere.forEach(i => rarCounts[i.rar]++);
note(`weapon rarities (common..legendary): ${rarCounts.join('/')}; weapon types: ${[...new Set(weaponsHere.map(i => i.w))].join(',')}`);
const solids = welcome.map.solids; const inside = (i) => solids.some(s => i.x > s[0] - 0.01 && i.x < s[3] + 0.01 && i.z > s[2] - 0.01 && i.z < s[5] + 0.01 && i.y > s[1] - 0.01 && i.y < s[4] + 0.01); // 3D: roof slabs sit above floor loot
ok(!loot0.some(inside), 'no item spawns inside a wall or trunk');

await A.wait('phase', 9000, p => p.phase === 'PLAYING'); await sleep(200);
const inv0 = A.inv;
ok(JSON.stringify(inv0.slots) === JSON.stringify(['pistol', null, null, null]) && inv0.mag[0] === 12 && inv0.ammo.pistol === 36 && inv0.rar.every(r => r === 0), `start loadout is pickaxe + pistol: ${JSON.stringify(inv0.slots)} mag ${inv0.mag[0]} ammo ${inv0.ammo.pistol}`);
// jump and fly to the plaza
A.send('jump', {}); B.send('jump', {}); Cc.send('jump', {});
const jA = await A.wait('jumped', 3000, j => j.id === A.id), jB = await A.wait('jumped', 3000, j => j.id === B.id), jC = await A.wait('jumped', 3000, j => j.id === Cc.id);
A.pos = jA.p.slice(); B.pos = jB.p.slice(); Cc.pos = jC.p.slice();
await Promise.all([A.fly(-6, 0), B.fly(0, 0), Cc.fly(8, 4)]); await sleep(300);

// ---- pickup rules: too far is refused, in range works
const items = new Map(loot0.map(i => [i.id, i]));
const gone = (c, id) => (c.seen.lootGone || []).some(g => g.id === id);
const nearest = (pred) => [...items.values()].filter(i => !gone(A, i.id) && pred(i)).sort((p, q) => Math.hypot(p.x - A.pos[0], p.z - A.pos[2]) - Math.hypot(q.x - A.pos[0], q.z - A.pos[2]))[0];
const farItem = [...items.values()].sort((p, q) => Math.hypot(q.x - A.pos[0], q.z - A.pos[2]) - Math.hypot(p.x - A.pos[0], p.z - A.pos[2]))[0];
A.send('pickup', { id: farItem.id }); await sleep(300);
ok(!gone(A, farItem.id), 'picking up an item that is far away is refused');
const w1 = nearest(i => i.k === 'weapon' && ['ar', 'smg', 'sniper'].includes(i.w)) || nearest(i => i.k === 'weapon');
await A.walk(w1.x, w1.z); await sleep(200);
const g0 = A.count('lootGone');
A.send('pickup', { id: w1.id });
const lg = await A.wait('lootGone', 2500, g => g.id === w1.id, g0); await sleep(250);
const slotIdx = A.inv.slots.indexOf(w1.w);
ok(!!lg && lg.by === A.id && slotIdx === 1 && A.inv.rar[slotIdx] === w1.rar && A.inv.mag[slotIdx] > 0, `weapon pickup (${w1.w}, rarity ${w1.rar}) fills the first empty slot ${slotIdx} with its rarity and a full mag`);
ok(gone(B, w1.id), 'the other player is told the item is gone');
const dupe = A.count('lootGone'); A.send('pickup', { id: w1.id }); await sleep(250);
ok(A.count('lootGone') === dupe, 'an item cannot be picked up twice');

// ---- rarity damage multiplier + headshots (A shoots B with the new weapon / pistol)
await B.walk(0, 0); await A.walk(-6, 0); await sleep(300);
const eye = () => [A.pos[0], A.pos[1] + 1.4, A.pos[2]];
const cBody = () => [Cc.pos[0], Cc.pos[1] + 1.0, Cc.pos[2]];
const bBody = () => [B.pos[0], B.pos[1] + 1.0, B.pos[2]], bHead = () => [B.pos[0], B.pos[1] + 1.65, B.pos[2]];
A.send('slot', { slot: 0 }); await sleep(200);
const d0 = A.count('dmg');
A.send('shoot', { slot: 0, o: eye(), d: aim(eye(), bBody()) });
const dBody = await A.wait('dmg', 2500, d => d.to === B.id, d0);
ok(!!dBody && dBody.amt === 20 && dBody.head === false && Array.isArray(dBody.src) && dBody.src.length === 3, `pistol body shot: ${dBody && dBody.amt} dmg, head=${dBody && dBody.head}, src ${dBody && JSON.stringify(dBody.src)}`);
await sleep(400);
const d1 = A.count('dmg');
A.send('shoot', { slot: 0, o: eye(), d: aim(eye(), bHead()) });
const dHead = await A.wait('dmg', 2500, d => d.to === B.id, d1);
ok(!!dHead && dHead.head === true && dHead.amt === 40, `pistol headshot doubles damage: ${dHead && dHead.amt}, head=${dHead && dHead.head}`);
if (['ar', 'smg', 'sniper'].includes(w1.w)) {
  const base = { ar: 18, smg: 11, sniper: 82 }[w1.w], mult = [1, 1.08, 1.16, 1.25, 1.35][w1.rar];
  await sleep(1200); // let B heal up is not needed; just pace the fire-rate gate
  A.send('slot', { slot: slotIdx }); await sleep(600);
  const d2 = A.count('dmg');
  A.send('shoot', { slot: slotIdx, o: eye(), d: aim(eye(), cBody()) }); // C is untouched, so the full damage shows
  const dr = await A.wait('dmg', 2500, d => d.to === Cc.id, d2);
  const want = Math.round(base * mult);
  ok(!!dr && dr.amt === want, `${w1.w} at rarity ${w1.rar} deals ${dr && dr.amt} (expected ${want} = ${base} x ${mult})`);
  A.send('slot', { slot: 0 }); await sleep(200);
} else note(`picked weapon ${w1.w} is not hitscan-single, rarity multiplier check skipped`);

// ---- consumables: pick up a medkit, refuse to use at full health, use when hurt
const med = nearest(i => i.k === 'heal');
if (med) {
  await B.walk(med.x, med.z); await sleep(200);
  const g1 = B.count('lootGone'); B.send('pickup', { id: med.id });
  await B.wait('lootGone', 2500, g => g.id === med.id, g1); await sleep(250);
  ok(B.inv.heal === 1, `medkit goes into the stack (heal=${B.inv.heal})`);
  await B.walk(0, 0); await sleep(300);
  const hpNow = (A.seen.snap || []).at(-1).pl.find(r => r[0] === B.id)[8];
  note(`B hp before using: ${hpNow}`);
  if (hpNow >= 100) { B.send('use', { kind: 'heal' }); await sleep(300); ok(B.count('useStart') === 0, 'cannot use a medkit at full health'); }
  // B is hurt from the shots above (100 - 20 - 40 = 40)
  const u0 = B.count('useStart'); B.send('use', { kind: 'heal' });
  const us = await B.wait('useStart', 2000, () => true, u0);
  ok(!!us && us.kind === 'heal' && us.ms === 5000, `medkit use starts (${us && us.ms} ms)`);
  const t0 = Date.now(); const ud = await B.wait('useDone', 7500); const dt = Date.now() - t0;
  await sleep(300);
  const hpAfter = (A.seen.snap || []).at(-1).pl.find(r => r[0] === B.id)[8];
  ok(!!ud && dt >= 4500 && dt <= 6500 && B.inv.heal === 0 && hpAfter >= Math.min(100, hpNow + 50), `medkit finishes after ${dt} ms: hp ${hpNow} -> ${hpAfter}, stack ${B.inv.heal}`);
} else note('no medkit item in this match: consumable test skipped');

// ---- chest spill: items fly out with a src point
// ground chests only: roof-deck chests (y 3.5) need climbing
const chests = welcome.map.chests.filter(c => !c.y); const ch = chests.slice().sort((p, q) => Math.hypot(p.x - A.pos[0], p.z - A.pos[2]) - Math.hypot(q.x - A.pos[0], q.z - A.pos[2]))[0];
await A.walk(ch.x + 1.2, ch.z); await sleep(300);
const la0 = A.count('lootAdd'); const ammoBefore = A.inv.ammo.pistol; A.send('interact', { id: ch.id });
await A.wait('chest', 2500, c => c.id === ch.id); await sleep(500);
const spill = (A.seen.lootAdd || []).slice(la0);
ok(spill.length === 2 && spill.every(i => Array.isArray(i.src) && i.src.length === 3 && Math.hypot(i.x - ch.x, i.z - ch.z) < 4), `chest spills 2 items that fly out from the chest (src present): ${spill.map(i => i.k + (i.w ? ':' + i.w : '')).join(', ')}`);
ok(A.inv.ammo.pistol > ammoBefore, `chest gives ammo for the guns you hold (pistol ${ammoBefore} -> ${A.inv.ammo.pistol})`);

// ---- elimination drops: kill B with headshots; B's gear drops with a src
await B.walk(0, 0); await A.walk(-6, 0); await sleep(300);
const la1 = A.count('lootAdd'); const bInv = B.inv; const bHadPistol = bInv.slots.includes('pistol');
A.send('slot', { slot: 0 }); await sleep(300);
let elim = null;
for (let i = 0; i < 14 && !elim; i++) {
  A.send('shoot', { slot: 0, o: eye(), d: aim(eye(), bHead()) });
  await sleep(330);
  elim = (A.seen.elim || []).find(e => e.victim === B.id);
}
ok(!!elim && elim.by === A.id, `B is eliminated by A (${elim && elim.w})`);
await sleep(500);
const drops = (A.seen.lootAdd || []).slice(la1);
ok(drops.length >= 1 && drops.every(i => Array.isArray(i.src)) && (!bHadPistol || drops.some(i => i.k === 'weapon' && i.w === 'pistol')), `eliminated player drops their gear (${drops.map(i => i.k + (i.w ? ':' + i.w : '')).join(', ')})`);
ok(!S.state.err, `server stderr empty${S.state.err ? ': ' + S.state.err.slice(0, 300) : ''}`);
for (const c of [A, B, Cc]) c.ws.close();
await sleep(200); S.stop();
finish();
