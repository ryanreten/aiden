import { sleep, startServer, client } from './lib.mjs';
const S = startServer(3986, { BUS_SECONDS: '6', RAND_SEED: '7' });
await S.ready; const c = client(3986, 'P'); await c.open; const W = await c.wait('welcome');
const so = W.map.solids; const roofs = so.filter(s => s[1] > 1.7 && s[4] - s[1] < 1.2); const tall = so.filter(s => s[4] > 2.2 && s[1] < 0.5);
console.log('solids', so.length, 'roof-like (miny>1.7, thin)', roofs.length, 'wall-like tall', tall.length, 'sample roof', JSON.stringify(roofs[0]), 'sample wall', JSON.stringify(tall.slice(0, 3)));
console.log('keys of map', Object.keys(W.map).join(','));
const T = W.map.tiles.find(t => t.kind === 'town'); console.log('town tile', T && T.k, T && T.houses && T.houses.length, T && JSON.stringify(T.houses && T.houses[0]));
c.ws.close(); S.stop(); process.exit(0);
