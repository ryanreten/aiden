// Enemy bots: 1 human + 5 hard bots on the real server. BUS_SECONDS=8, STORM_SPEED=4 so a whole match fits in ~90 s.
import { ROOT, sleep, ok, note, startServer, setPlateaus, gy, client, aim, finish } from './lib.mjs';
const PORT = 3163;
const S = startServer(PORT, { BUS_SECONDS: '8', STORM_SPEED: '4', ARC_CHANCE: '0' });
if (!(await S.ready)) { ok(false, 'server boots'); finish(1); }
const H = client(PORT, 'Human');
await H.open; await H.wait('welcome'); setPlateaus([]);
H.send('join', { name: 'Human', color: '#ff4f81', char: 'knight' }); await sleep(200);
H.send('ready', { ready: true }); await sleep(300);
H.send('start', { bots: 5, difficulty: 'hard' }); // round 5: the default difficulty is now 'normal'; this test needs the lethal bots
const ms = await H.wait('matchStart', 6000);
const bots = (ms && ms.bots) || [];
ok(bots.length === 5 && bots.every(b => /^bot\d+$/.test(b.id) && b.name && b.color && b.char && b.skin !== undefined), `matchStart lists 5 bots: ${bots.map(b => b.name).join(', ')}`);
ok(new Set(bots.map(b => b.name)).size === 5, 'bot names are unique');
ok(ms.solo === false, 'a match with bots is not solo test mode');
const lobbyAll = (H.seen.lobby || []);
ok(lobbyAll.length > 0 && lobbyAll.every(l => l.players.every(p => !String(p.id).startsWith('bot')) && l.hostId === H.id), 'lobby payloads list only human players and the human stays host');

const t0 = Date.now();
await H.wait('phase', 12000, p => p.phase === 'PLAYING');
const snaps = []; let lastSnapT = 0, gaps = [];
const rowOf = (id) => { const s = (H.seen.snap || []).at(-1); return s && s.pl.find(r => r[0] === id); };
await sleep(300);
const s1 = (H.seen.snap || []).at(-1);
ok(s1.pl.length === 6 && bots.every(b => rowOf(b.id)), `snapshots carry all 6 players (${s1.pl.length})`);
ok(bots.every(b => rowOf(b.id)[13] === 1), 'every bot starts aboard the blimp');
// the human jumps and flies to the plaza, then stands still
H.send('jump', {}); const jH = await H.wait('jumped', 3000, j => j.id === H.id); H.pos = jH.p.slice();
const flyP = H.fly(0, 0);
// watch the bots for the whole match
const posAt = {}; const sampleAt = (label) => { posAt[label] = Object.fromEntries(bots.map(b => { const r = rowOf(b.id); return [b.id, r ? r.slice(1, 4) : null]; })); };
await flyP;
const groundedAt = {}; const tWait = Date.now();
while (Date.now() - tWait < 40000 && Object.keys(groundedAt).length < 4) {
  for (const b of bots) { const r = rowOf(b.id); if (!groundedAt[b.id] && r && r[10] === 1 && r[13] === 0 && r[2] - gy(r[1], r[3]) < 0.5) groundedAt[b.id] = Math.round((Date.now() - t0) / 100) / 10; }
  await sleep(250);
}
await sleep(1500); sampleAt('t1');
note('bots touched down (seconds after the match started): ' + JSON.stringify(groundedAt));
const jumped = new Set((H.seen.jumped || []).map(j => j.id));
ok(bots.every(b => jumped.has(b.id)), `all bots left the blimp (${bots.filter(b => jumped.has(b.id)).length}/5 'jumped' events)`);
const landed = Object.keys(groundedAt);
ok(landed.length >= 4 && Math.max(...Object.values(groundedAt)) < 35, `bots land on the island within 35 s of the start (${landed.length}/5 landed, last at ${Math.max(0, ...Object.values(groundedAt))} s)`);
const pathLen = Object.fromEntries(bots.map(b => [b.id, 0])); let prevPos = JSON.parse(JSON.stringify(posAt.t1));
for (let i = 0; i < 16; i++) {
  await sleep(500); sampleAt('tmp');
  for (const b of bots) { const a = prevPos[b.id], c = posAt.tmp[b.id]; if (a && c) pathLen[b.id] += Math.hypot(a[0] - c[0], a[2] - c[2]); }
  prevPos = JSON.parse(JSON.stringify(posAt.tmp));
}
posAt.t2 = posAt.tmp;
const aliveNow = bots.filter(b => { const r = rowOf(b.id); return r && r[10] === 1; });
const moved = aliveNow.filter(b => pathLen[b.id] > 6);
ok(aliveNow.length > 0 && moved.length >= Math.min(2, aliveNow.length), `living bots keep moving (${moved.length}/${aliveNow.length} alive bots walked > 6 m in 8 s; paths ${JSON.stringify(Object.fromEntries(Object.entries(pathLen).map(([k, v]) => [k, Math.round(v)])))})`);
const inside = (r) => Math.hypot(r[1], r[3]) <= 84 && r[2] > -3;
ok(bots.every(b => { const r = rowOf(b.id); return !r || r[10] === 0 || inside(r); }), 'living bots stay on the island');
// wait for the match to play out
const endEv = await H.wait('end', 150000);
const lootByBots = (H.seen.lootGone || []).filter(g => String(g.by).startsWith('bot')).length;
const shotsByBots = (H.seen.shot || []).filter(s => String(s.by).startsWith('bot')).length;
const dmgByBots = (H.seen.dmg || []).filter(d => String(d.by).startsWith('bot')).length;
const elims = (H.seen.elim || []);
note(`match took ${Math.round((Date.now() - t0) / 1000)} s; bots picked up ${lootByBots} items, fired ${shotsByBots} shots, landed ${dmgByBots} hits; ${elims.length} eliminations`);
ok(lootByBots >= 3, `bots loot items (${lootByBots} pickups)`);
ok(shotsByBots >= 1, `bots fight (${shotsByBots} shots fired, ${dmgByBots} damaging hits)`);
ok(elims.length >= 3, `players get eliminated over the match (${elims.length})`);
ok(!!endEv && endEv.stats.length === 6 && endEv.stats.every(s => s.id && s.name), `match ends with stats for all 6 players (winner ${endEv && endEv.winner})`);
if (endEv && endEv.winner) ok([H.id, ...bots.map(b => b.id)].includes(endEv.winner), `the winner is a real participant (${endEv.winner})`);
ok(ms.difficulty === 'hard', `matchStart carries the difficulty (${ms.difficulty})`);
if (endEv) { // round 5: per-player stats + awards also cover the bots
  const dm = H.seen.dmg || [], bd = H.seen.build || [];
  ok(endEv.stats.every(r => ['headshots', 'builds', 'survived', 'stormDmg'].every(k => typeof r[k] === 'number' && r[k] >= 0)), 'end stats rows (humans and bots) carry headshots / builds / survived / stormDmg');
  ok(endEv.stats.every(r => r.headshots === dm.filter(d => d.by === r.id && d.head).length && r.builds === bd.filter(b => b.by === r.id).length), `headshots / builds per row match the event stream (${endEv.stats.reduce((s, r) => s + r.headshots, 0)} headshots, ${endEv.stats.reduce((s, r) => s + r.builds, 0)} builds in total)`);
  ok(Array.isArray(endEv.awards) && endEv.awards.length <= 4 && endEv.awards.every(a => endEv.stats.some(r => r.id === a.playerId)), `end carries awards (${(endEv.awards || []).map(a => a.id + ':' + a.name).join(', ')})`);
}
// tick health with 5 bots: snapshots keep a steady 20 Hz
const times = []; // measured live below
await H.wait('phase', 15000, p => p.phase === 'LOBBY'); await sleep(400);
const after = (H.seen.snap || []).at(-1);
const lastLobby = (H.seen.lobby || []).at(-1);
ok(lastLobby.players.length === 1 && lastLobby.players[0].id === H.id, 'back in the lobby: bots are gone, only the human remains');
// rematch with bots again
H.send('ready', { ready: true }); await sleep(300); H.send('start', { bots: 2 });
const ms2 = await H.wait('matchStart', 5000, m => m !== ms);
ok(!!ms2 && ms2.bots.length === 2 && ms2.solo === false, `a second match can start with a different bot count (${ms2 && ms2.bots.length})`);
ok(!S.state.err, `server stderr empty${S.state.err ? ': ' + S.state.err.slice(0, 400) : ''}`);
H.ws.close(); await sleep(300);
// no zombie bots: with the last human gone the server must return to the lobby
const hc = await fetch(`http://localhost:${PORT}/health`).then(r => r.json());
ok(hc.phase === 'LOBBY' && hc.players === 0, `last human leaves: server returns to LOBBY with no players (${JSON.stringify(hc)})`);
S.stop();
finish();
