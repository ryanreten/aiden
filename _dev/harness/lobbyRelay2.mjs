import { startServer, client, sleep } from './lib.mjs';
const port = Number(process.argv[2] || 3816);
const s = startServer(port); await s.ready;
const a = client(port, 'a'), b = client(port, 'b'); await a.open; await b.open; await sleep(500);
a.send('join', { name: 'A', color: '#ff4f81', char: 'nova', variant: 0 }); b.send('join', { name: 'B', color: '#3fa9f5', char: 'bolt', variant: 1 }); await sleep(400);
for (let i = 0; i < 6; i++) { a.send('lpos', { x: 1 + i * 0.1, z: 2, yaw: 0.5, anim: 1 }); b.send('lpos', { x: -3, z: 4, yaw: 1.5, anim: 0 }); await sleep(100); }
await sleep(300);
const rows = (b.seen.lobbyPos || []).slice(-1)[0];
console.log('lobbyPos events at b:', (b.seen.lobbyPos || []).length, 'last:', JSON.stringify(rows));
s.stop(); process.exit(0);
