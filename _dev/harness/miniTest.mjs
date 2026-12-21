// INK RUSH (mode `mini`): server-level checks. Server A at speed 1 (setup / spawns / loot / timeline / resume / classic unchanged),
// server B with STORM_SPEED=5 (a whole match: 1 idle human + 5 bots ends with a winner before the circle's limit).
import fs from 'node:fs';
import { ROOT, sleep, ok, note, startServer, client, finish } from './lib.mjs';
const PORT = 3970;
const servers = []; process.on('exit', () => servers.forEach(x => x.stop())); // never leave a server on the port, even after a crash

// a client with a resumable handshake (auth { v: 1, token })
function rclient(port, name, token) {
  const c = client(port, name), h = c.ws.onmessage;
  c.ws.onmessage = (m) => (String(m.data).startsWith('0') ? c.ws.send('40' + JSON.stringify(token ? { v: 1, token } : { v: 1 })) : h(m));
  return c;
}
async function enter(c, name) { await c.open; await c.wait('welcome'); c.send('join', { name, color: '#ff4f81', char: 'knight' }); await sleep(150); }
const row = (c, id) => { const s = (c.seen.snap || []).at(-1); return s && s.pl.find(r => r[0] === id); };
const inBox = (x, z, b, m) => x > b[0] - m && x < b[3] + m && z > b[2] - m && z < b[5] + m && b[4] > 0.2 && b[1] < 1.8;

// ---- the phase table, as written (speed 1)
const src = fs.readFileSync(`${ROOT}/${process.env.SERVER_FILE || 'server.js'}`, 'utf8');
const PH = eval((src.split('// MINI-PHASES-BEGIN')[1] || '[]').split('// MINI-PHASES-END')[0]);
const closing = PH.length ? PH[0].dur : 0, shut = PH.filter(p => Number.isFinite(p.dur)).reduce((a, p) => a + p.dur, 0);
ok(PH.length === 9 && closing === 25 && !!PH[1].move, `the circle starts closing ${closing} s after the start`);
ok(shut === 180, `the circle is fully shut at ${shut} s`);
ok(PH.length === 9 && 200 / PH[8].dps <= 8, `after that the storm removes 200 hp in ${Math.ceil(200 / (PH[8] || {}).dps)} s (match over by about 3:10)`);

const A = startServer(PORT, { RAND_SEED: '7', RECONNECT_GRACE_MS: '3000', RECONNECT_LOBBY_GRACE_MS: '1000' });
servers.push(A);
if (!(await A.ready)) { ok(false, 'server boots'); finish(1); }
const H = rclient(PORT, 'Host'); await enter(H, 'Host');
const G = client(PORT, 'Guest'); await enter(G, 'Guest');
const token = ((await H.wait('session')) || {}).token;
H.send('ready', { ready: true }); G.send('ready', { ready: true }); await sleep(250);
G.send('start', { bots: 10, mode: 'mini' }); await sleep(500);
ok(!H.count('matchStart'), 'only the host can start INK RUSH');
H.send('start', { bots: 10, mode: 'mini', difficulty: 'easy' });
const ms = await H.wait('matchStart', 6000);
const msG = await G.wait('matchStart', 3000);
ok(!!ms && ms.mode === 'mini' && !!msG && msG.mode === 'mini', "mode 'mini' is accepted and broadcast to everybody");
await sleep(500);
const ids = [H.id, G.id, ...ms.bots.map(b => b.id)];
const tiles = (H.seen.tiles || []).filter(t => t.reset).at(-1).add;
const solids = tiles.flatMap(t => t.solids), houses = tiles.flatMap(t => t.houses);
const pos = ids.map(id => row(H, id));
ok(pos.length === 12 && pos.every(Boolean), `12 participants are on the map during the countdown (${pos.filter(Boolean).length})`);
let minD = 1e9;
for (let i = 0; i < pos.length; i++) for (let j = 0; j < i; j++) minD = Math.min(minD, Math.hypot(pos[i][1] - pos[j][1], pos[i][3] - pos[j][3]));
ok(minD >= 10, `spawns are spread out (closest pair ${minD.toFixed(1)} m)`);
ok(pos.every(r => r[2] === 0 && r[13] === 0 && Math.hypot(r[1], r[3]) <= 40), 'everybody starts on the ground inside the first circle, nobody aboard a bus');
ok(pos.every(r => !solids.some(b => inBox(r[1], r[3], b, 0.45)) && !houses.some(h => Math.abs(r[1] - h.x) < h.w / 2 && Math.abs(r[3] - h.z) < h.d / 2) && tiles.some(t => t.gx === Math.floor((r[1] + 12) / 24) && t.gz === Math.floor((r[3] + 12) / 24))), 'no spawn is inside a solid, a house or the void');
ok(pos.every(r => Math.abs(Math.atan2(Math.sin(r[4] - Math.atan2(r[1], r[3])), Math.cos(r[4] - Math.atan2(r[1], r[3])))) < 0.05), 'everybody faces the centre');
ok(!!H.inv && H.inv.slots[0] === 'pistol' && H.inv.mats === 60 && H.inv.stone === 60 && H.inv.metal === 60, `loadout: pistol + 60 / 60 / 60 (${H.inv && [H.inv.mats, H.inv.stone, H.inv.metal]})`);
// loot density
const key = (x, z) => Math.floor((x + 12) / 24) + ',' + Math.floor((z + 12) / 24);
const noChest = tiles.filter(t => !t.chests.some(c => !c.y));
ok(tiles.length >= 20 && tiles.length <= 25 && noChest.length === 0, `${tiles.length} tiles, every one with a chest (${noChest.length} without)`);
const perTile = tiles.map(t => ms.loot.filter(l => key(l.x, l.z) === t.k));
ok(perTile.every(l => l.length >= 3 && l.some(i => i.k === 'weapon')), `every tile has floor loot with a weapon (min ${Math.min(...perTile.map(l => l.length))} items, ${ms.loot.length} in all)`);
ok(pos.every(r => ms.loot.some(l => l.k === 'weapon' && Math.hypot(l.x - r[1], l.z - r[3]) <= 8)), 'a floor weapon lies within 8 m of every spawn');
const quiet = tiles.filter(t => ['grove', 'mesa', 'canyon'].includes(t.kind)).length;
ok(quiet <= 3, `lively tile kinds (${quiet} quiet tiles)`);
// PLAYING: no bus, storm radius and clock, movement accepted at once
const ph = await H.wait('phase', 9000, p => p.phase === 'PLAYING');
ok(!!ph && !ph.bus, 'PLAYING carries no bus');
const sn = await H.wait('snap', 3000, s => s.phase === 'PLAYING' && s.storm);
ok(!!sn && sn.storm.r === 40, `first circle radius ${sn && sn.storm.r} m`);
ok(!!sn && sn.storm.phase === 0 && sn.storm.tl > 23.5 && sn.storm.tl <= 25, `closing starts in ${sn && sn.storm.tl} s`);
const r0 = row(H, H.id), L = Math.hypot(r0[1], r0[3]) || 1;
H.pos = [r0[1], 0, r0[3]];
await H.walk(r0[1] * (1 - 3 / L), r0[3] * (1 - 3 / L), 0.3); await sleep(250);
const r1 = row(H, H.id);
ok(Math.hypot(r1[1] - r0[1], r1[3] - r0[3]) > 2.5 && !H.count('correct'), 'the server accepts walking from the ground start');
// late reconnect
H.ws.close(); await sleep(600);
const H2 = rclient(PORT, 'Host', token); await H2.open;
const w = await H2.wait('welcome', 4000);
ok(!!w && w.mode === 'mini' && !!w.resume && w.resume.ok && !w.resume.bus && w.resume.you.alive && !w.resume.you.aboard && w.resume.you.p[1] === 0, 'a reconnect resumes on the ground, no bus');
for (const c of [H2, G]) c.ws.close();
// classic is unchanged, and an unknown mode falls back to the arena (the server resets once everybody has gone)
await sleep(4500); // grace period of the resumable player
const C = client(PORT, 'Classic'); await enter(C, 'Classic');
const wc = C.seen.welcome[0];
ok(wc.phase === 'LOBBY', 'the server is back in the lobby (' + wc.phase + ')');
C.send('ready', { ready: true }); await sleep(250);
C.send('start', { bots: 1, mode: 'classic' });
const msC = await C.wait('matchStart', 25000);
const phC = await C.wait('phase', 9000, p => p.phase === 'PLAYING');
const snC = await C.wait('snap', 3000, s => s.phase === 'PLAYING' && s.storm);
ok(!!msC && msC.mode === 'classic' && !!phC && !!phC.bus, 'classic still starts on the bus');
ok(!!snC && snC.storm.r === 72 && snC.storm.tl > 60 && !!row(C, C.id) && row(C, C.id)[13] === 1, `classic keeps its radius (${snC && snC.storm.r} m), grace and aboard start`);
ok(!!C.inv && C.inv.mats === 100 && C.inv.stone === 0, 'classic keeps its loadout');
ok(A.state.err === '', 'server A logged no errors ' + A.state.err.slice(0, 200));
C.ws.close(); A.stop();

// ---- a whole match
const SPEED = 5;
const B = startServer(PORT, { RAND_SEED: '11', STORM_SPEED: String(SPEED) });
servers.push(B);
if (!(await B.ready)) { ok(false, 'server B boots'); finish(1); }
const I = client(PORT, 'Idle'); await enter(I, 'Idle');
I.send('ready', { ready: true }); await sleep(250);
I.send('start', { mode: 'bogus', bots: 0 });
const mu = await I.wait('matchStart', 6000);
ok(!!mu && mu.mode === 'arena', "an unknown mode falls back to 'arena'");
I.ws.close(); await sleep(500);
const J = client(PORT, 'Idle'); await enter(J, 'Idle');
J.send('ready', { ready: true }); await sleep(250);
J.send('start', { mode: 'mini', bots: 5, difficulty: 'normal' });
await J.wait('phase', 9000, p => p.phase === 'PLAYING');
const t0 = Date.now();
const end = await J.wait('end', (shut / SPEED + 15) * 1000);
const secs = (Date.now() - t0) / 1000;
ok(!!end && !!end.winner, `the match ends with a winner (${end && end.winner})`);
ok(!!end && secs <= shut / SPEED + 10, `it ends in time: ${secs.toFixed(1)} s at ${SPEED}x (circle shut at ${shut / SPEED} s)`);
const bot = (id) => String(id).startsWith('bot');
const picks = (J.seen.lootGone || []).filter(g => bot(g.by)).length, shots = (J.seen.shot || []).filter(s => bot(s.by)).length;
ok(picks >= 3 && shots >= 1, `bots loot and fight (${picks} pickups, ${shots} shots)`);
ok(B.state.err === '', 'server B logged no errors ' + B.state.err.slice(0, 200));
{ // fairness: bots leave people alone while they find a weapon, and nobody watches bots finish the match
  const src = (await import('node:fs')).readFileSync(new URL('../../server.js', import.meta.url), 'utf8'), wrap = Number(/wrapMs: (\d+)/.exec(src)[1]), truce = Number(/truceMs: \{ easy: \d+, normal: (\d+)/.exec(src)[1]) / SPEED;
  const mine = (J.seen.elim || []).findIndex(e => e.victim === J.id), me = end && end.stats.find(s => s.id === J.id);
  ok(!!me && me.survived * 1000 >= truce, `an idle person outlives the bot truce (${me && me.survived} s >= ${truce / 1000} s)`);
  ok(mine < 0 || !me || secs - me.survived <= wrap / 1000 + 1.5, `the match ends within ${wrap / 1000} s of the last person going out (${me && (secs - me.survived).toFixed(1)} s)`);
}
J.ws.close(); B.stop();
finish();
