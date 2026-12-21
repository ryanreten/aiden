import { sleep, startServer, client } from './lib.mjs';
const S = startServer(3722, { BUS_SECONDS: '6' }); await S.ready;
const A = client(3722, 'A'); await A.open; await A.wait('welcome'); A.send('join', { name: 'A', char: 'captain', color: '#ff4f81' }); await sleep(200); A.send('ready', { ready: true }); await sleep(200); A.send('start', {}); await A.wait('phase', 12000, p => p.phase === 'PLAYING');
const W = A.seen.welcome[0];
console.log('tiles', W.map.tiles.length, 'solids', W.map.solids.length, W.map.tiles.slice(0,4).map(t => [t.gx, t.gz, t.kind, t.solids.length]));
console.log(W.map.tiles.map(t => t.k + ':' + t.kind).join(' '));
S.stop(); process.exit(0);
