import { sleep, startServer, client } from './lib.mjs';
const PORT = 3470;
const S = startServer(PORT, { BUS_SECONDS: '6', ARC_CHANCE: '0' });
await S.ready;
const A = client(PORT, 'Ann');
await A.open; await A.wait('welcome'); const w = A.seen.welcome[0];
A.send('join', { name: 'Ann', color: '#ff4f81', char: 'knight' }); await sleep(200);
A.send('ready', { ready: true }); await sleep(200); A.send('start', {});
const ms = await A.wait('matchStart', 6000);
// the matchStart tiles reset carries the arena for this match
const reset = (A.seen.tiles || []).find(t => t.reset);
const tiles = reset ? reset.add : w.map.tiles;
const solids = tiles.flatMap(t => t.solids || []);
const loot = ms.loot || [];
console.log('loot', loot.length, 'tiles', tiles.length, 'solids', solids.length);
const bad = loot.filter(i => solids.some(s => i.x > s[0] - 0.01 && i.x < s[3] + 0.01 && i.z > s[2] - 0.01 && i.z < s[5] + 0.01));
console.log('inside-footprint items:', bad.length);
for (const i of bad.slice(0, 6)) { const s = solids.find(s => i.x > s[0] - 0.01 && i.x < s[3] + 0.01 && i.z > s[2] - 0.01 && i.z < s[5] + 0.01); console.log(JSON.stringify(i), 'solid', JSON.stringify(s)); }
console.log('max radius', Math.max(...loot.map(i => Math.hypot(i.x, i.z))).toFixed(1), 'y range', Math.min(...loot.map(i => i.y)), Math.max(...loot.map(i => i.y)));
const lg = (A.seen.lootAdd || []).length; console.log('lootAdd events so far', lg);
S.stop(); process.exit(0);
