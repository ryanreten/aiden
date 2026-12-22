'use strict';
// Aiden's Birthday Royale - authoritative game server.
// Owns: map data, match state machine, combat, loot, builds, storm, supply drop, scores.
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const island = require('./island.js'); // birthday landmarks on the solid island

const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

const app = express();
const server = http.createServer(app);
// Free-tier friendly transport: no per-message deflate (CPU), slow pings (a sleeping / throttled 0.1 CPU host still answers), small inbound messages only.
const io = new Server(server, { pingInterval: 20000, pingTimeout: 25000, maxHttpBufferSize: 1e5, perMessageDeflate: false });

// Models are big and rarely change: cache for a day. HTML/JS keep default caching.
app.use('/models', express.static(path.join(__dirname, 'public', 'models'), { maxAge: '1d' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => res.json({ ok: true, phase: match.phase, players: lobbyPlayers().length }));

// ---------------------------------------------------------------- constants
const TICK_HZ = 20;
const MAX_PLAYERS = 4;
const CHARS = ['captain', 'nova', 'bolt', 'chef', 'kai', 'sparkle']; // original heroes (public/heroes.js); each has 2 colour variants
const cleanVariant = (v) => (Number(v) === 1 ? 1 : 0);
const SKIN_IDS = ['none', 'banana-buddy', 'night-reaper', 'iron-guardian', 'party-hero']; // original outfits (cosmetic)
const COLORS = ['#ff4f81', '#3fa9f5', '#52d273', '#ffb627', '#a66cff', '#ff7a3d', '#2ed3c6', '#f5f5f5'];
const GRID = 4;
const WALL_HP = 150;
const WALL_COST = 10;
const PAD_COST = 20;
const MAX_HORIZ_SPEED = 15;   // glider is 14 m/s; sprint is 8.5
const BUS_Y = 85;             // Party Blimp flight altitude (absolute)
const BUS_MS = (Number(process.env.BUS_SECONDS) > 0 ? Number(process.env.BUS_SECONDS) : 26) * 1000; // BUS_SECONDS is a test knob
const MATS = ['wood', 'stone', 'metal'];
const BUILD_HP = { // per material
  wall:  { wood: 150, stone: 250, metal: 350 },
  ramp:  { wood: 150, stone: 250, metal: 350 },
  floor: { wood: 100, stone: 180, metal: 260 },
};
const RAMP_COST = 10;
const RAMP_HP = 150;
const HARVEST_MS = 400;       // pickaxe swing rate limit
const MAX_UP_SPEED = 22;      // launch pad gives +20 m/s
const MV_RATE = MAX_HORIZ_SPEED * 1.25, MV_CAP = MV_RATE * 0.8;   // horizontal move budget: refill m/s, burst cap (0.8 s worth)
const UP_RATE = MAX_UP_SPEED * 1.25, UP_CAP = UP_RATE * 0.8;      // same for climbing
const MV_SLACK = 2.5;         // a `correct` is only sent once the client is this far (m) ahead of what the budget allowed
const MV_CORRECT_MS = 750;    // ...and at most once per this many ms per player
const TILE = 24;              // arena tile edge (m); tile (gx,gz) is centred on (gx*24, gz*24)
const TILE_NEED = 14;         // a tile is needed by circle (C,R) iff hypot(tile - C) < R + 14
const TILE_RISE_MS = 2500;    // new tiles rise for 2.5 s before they are walkable
const TILE_WARN_MS = 4000;    // warn lead time before a tile drops
const TILE_GRACE_MS = 800;    // server keeps a tile solid this long past dropAt (clock skew)
const VOID_Y = -25;           // below this a participant is eliminated with weapon 'void'
const MAX_FROM_CENTRE = 140;  // move limit: horizontally within 140 m of the circle centre
const PLAYER_HALF = 0.45;
const PLAYER_H = 1.85;
const EYE = 1.45;
// style6 N1: sessions / reconnect. A client that speaks the resume protocol (handshake auth `{ v: 1, token }`) is held as `away` when its socket drops (wifi blip, tab sleep, F5)
// for GRACE_MS (LOBBY_GRACE_MS in the lobby), then removed exactly like the old immediate disconnect. Raw clients without auth (tests, old pages) keep the old immediate removal.
const envMs = (k, d) => (Number(process.env[k]) > 0 ? Number(process.env[k]) : d);
const GRACE_MS = envMs('RECONNECT_GRACE_MS', 30000);            // match: how long a dropped player stays (frozen, invulnerable) before they are eliminated + removed (test knob)
const LOBBY_GRACE_MS = envMs('RECONNECT_LOBBY_GRACE_MS', Math.min(GRACE_MS, 20000)); // lobby: shorter (a closed tab should not linger in the party list)
const IN_USE_MS = envMs('RECONNECT_INUSE_MS', 3000);            // a token whose live socket spoke within this long cannot be taken over (a second tab / a thief); a silent one can (zombie socket)
const STALE_MS = envMs('RECONNECT_STALE_MS', 20000);            // a resumable client silent this long is treated as dropped (socket.io itself would need up to 45 s to notice)
const NETQ_HOLD_MS = envMs('NETQ_HOLD_MS', 6000);               // adaptive snapshots: a client stays in the reduced-rate tier at least this long after its last bad report
const crypto = require('crypto');
const sessions = new Map(); // token -> player (humans that joined with the resume protocol)

const WEAPONS = {
  pistol: { dmg: 20, rate: 4,   mag: 12, reload: 1.3, range: 120, pellets: 1, reserve: 36 }, // Starter Pistol (everyone spawns with one)
  ar:   { dmg: 18, rate: 6,       mag: 30, reload: 1.5, range: 150, pellets: 1, reserve: 30 },
  sg:   { dmg: 11, rate: 1 / 1.1, mag: 5,  reload: 2.0, range: 45,  pellets: 8, falloff: 8, reserve: 5 },
  gold: { dmg: 45, rate: 3,       mag: 12, reload: 1.4, range: 200, pellets: 1, reserve: 24 },
  arc:  { dmg: 16, rate: 9,       mag: 40, reload: 2.4, range: 32,  pellets: 1, reserve: 80 }, // legendary chain-lightning
  smg:    { dmg: 11, rate: 11,  mag: 30, reload: 1.7, range: 70,  pellets: 1, reserve: 60 },
  sniper: { dmg: 82, rate: 0.9, mag: 5,  reload: 2.6, range: 300, pellets: 1, reserve: 10 },
};
const AMMO_KEYS = ['pistol', 'ar', 'sg', 'smg', 'sniper', 'gold', 'arc'];
const RARITY_DMG = [1, 1.08, 1.16, 1.25, 1.35];
const RARITY_W = [50, 28, 14, 6, 2];
const WEAPON_W = { pistol: 12, ar: 30, sg: 25, smg: 25, sniper: 12, arc: 8 };
const KIND_W = { weapon: 42, ammo: 26, heal: 16, shield: 16 };
const AMMO_AMT = { pistol: 12, ar: 30, smg: 30, sg: 6, sniper: 5 };
const AMMO_LOOT_KEYS = ['pistol', 'ar', 'sg', 'smg', 'sniper'];
const ARC_CHAIN_R = 7;
const ARC_CHAIN_MULT = 0.6;
const ARC_CHEST_CHANCE = process.env.ARC_CHANCE !== undefined && Number.isFinite(Number(process.env.ARC_CHANCE))
  ? Math.min(1, Math.max(0, Number(process.env.ARC_CHANCE))) : 0.12; // ARC_CHANCE is a test knob; the real game uses 12%
const FLOOR_COST = 10;
const FLOOR_HP = 100;
const BUILD_MIN_MS = 30;      // turbo building: sustained max ~33 builds/s per player (token bucket refill)
const BUILD_BURST = 3;        // ...with a burst of 3, so bunched Wi-Fi packets don't leave gaps in a turbo-built line
const LVL_H = 3;              // build level height (m); level L is an integer 0..MAX_LVL
const MAX_LVL = 8;
const WALL_H = 3.2;           // wall box height
const BUILD_CAP = 400;        // most builds alive at once
const BUILD_REACH = 7;        // horizontal reach (m) from the player to the piece centre
const LOBBY_HALF = 11;        // lobby roam limit: the start tile (24 m) +/- 11 m
let lobbyDirty = false, lobbyTickN = 0, lobbyLastAt = 0; // lobby roam relay state (see lobbyRelay)
const HEAD_Y = 1.45;          // a player hit at or above feet + HEAD_Y is a headshot
const HEAD_MULT = { sniper: 2.5, sg: 1.5, arc: 1, default: 2 };
const STACK_CAP = 5;          // carried medkits / shield potions (each)
const USE_MS = { heal: 5000, shield: 4000 };
const USE_GAIN = 50;

// Optional test knob: STORM_SPEED=10 runs the storm timeline + cake fall 10x faster. Default 1 = real game.
const STORM_SPEED = Math.max(1, Number(process.env.STORM_SPEED) || 1);
const DROP_FALL_S = 15 / STORM_SPEED;
const STORM_PHASES = [
  { name: 'Grace',        dur: 45,  dps: 0 },
  { name: 'Arena moving', dur: 40,  dps: 1, move: true },
  { name: 'Holding',      dur: 25,  dps: 1 },
  { name: 'Arena moving', dur: 35,  dps: 3, move: true },
  { name: 'Holding',      dur: 20,  dps: 3 },
  { name: 'Arena moving', dur: 35,  dps: 5, move: true },
  { name: 'Holding',      dur: 15,  dps: 5 },
  { name: 'Final circle', dur: 40,  dps: 8, move: true },
  { name: 'Finished',     dur: Infinity, dps: 8 },
].map(p => ({ ...p, dur: p.dur / STORM_SPEED }));
const STORM_RADII = [72, 54, 38, 22, 7];  // circle 0..4
const STORM_OFFS = [0, 40, 30, 20, 10];   // max centre distance from the previous circle
const LAST_PHASE = STORM_PHASES.length - 1;

// ---- INK RUSH (mode `mini`): the classic solid island rules on a much smaller map, no blimp, a 3 minute circle.
// Same 9-phase layout as STORM_PHASES (the client and the supply drop rely on the indices). Closing starts at 25 s, the circle is shut at 180 s.
// (MINI-PHASES-BEGIN/END is read by miniTest.mjs, keep it a plain array literal.)
const MINI_PHASES = (
// MINI-PHASES-BEGIN
[
  { name: 'Grace',        dur: 25, dps: 0 },
  { name: 'Arena moving', dur: 30, dps: 2, move: true },
  { name: 'Holding',      dur: 18, dps: 2 },
  { name: 'Arena moving', dur: 28, dps: 4, move: true },
  { name: 'Holding',      dur: 14, dps: 4 },
  { name: 'Arena moving', dur: 25, dps: 7, move: true },
  { name: 'Holding',      dur: 10, dps: 7 },
  { name: 'Final circle', dur: 30, dps: 12, move: true },
  { name: 'Finished',     dur: Infinity, dps: 30 },
]
// MINI-PHASES-END
).map(p => ({ ...p, dur: p.dur / STORM_SPEED }));

// One config per game mode. solid = tiles never crumble; bus = start on the Party Blimp; tileMargin = extra ring of tiles around circle 0.
// botEdge(r) = how close to the circle edge a bot runs for safety; botSight = how far a bot notices an enemy; peaceMs = bots only loot at the start unless shot.
// truceMs = how long bots leave PEOPLE alone while they find a weapon (a person who shoots a bot ends it for that bot); shield = starting shield; wrapMs = once only bots are left the match ends after this long.
const CLASSIC_ZONE = { phases: STORM_PHASES, radii: STORM_RADII, offs: STORM_OFFS, botEdge: () => 8, botSight: 60, peaceMs: 0, bus: true };
const MODE_CFG = {
  classic: { ...CLASSIC_ZONE, solid: true, tileMargin: 14 },
  arena:   { ...CLASSIC_ZONE, solid: false, tileMargin: 0 },
  mini:    { phases: MINI_PHASES, radii: [40, 28, 18, 9, 0], offs: [0, 8, 6, 4, 2], botEdge: (r) => (r < 6 ? -99 : Math.min(4, r * 0.25)), botSight: 32, peaceMs: 6000,
             truceMs: { easy: 22000, normal: 15000, hard: 7000 }, shield: 50, wrapMs: 7000,
             bus: false, solid: true, tileMargin: 0, mats: 60, spawnR: 35 },
};

// ---------------------------------------------------------------- helpers
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SEED = Number(process.env.RAND_SEED) > 0 ? (Number(process.env.RAND_SEED) >>> 0) : (Date.now() >>> 0); // RAND_SEED is a test knob (fixed arena + bot RNG); default = time based
const rand = mulberry32(SEED);
const r2 = v => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const vec3 = (a) => Array.isArray(a) && a.length === 3 && a.every(x => typeof x === 'number' && Number.isFinite(x)) ? a : null;

// Ray vs AABB [x0,y0,z0,x1,y1,z1]. Returns entry distance or -1.
function rayAABB(o, d, b, maxT) {
  let tmin = 0, tmax = maxT;
  for (let i = 0; i < 3; i++) {
    const di = Math.abs(d[i]) < 1e-9 ? 1e-9 : d[i];
    let t1 = (b[i] - o[i]) / di, t2 = (b[i + 3] - o[i]) / di;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmax < tmin) return -1;
  }
  return tmin;
}

// ---------------------------------------------------------------- arena (flat tiles over the void)
// Ground rule, KEEP IDENTICAL to groundY() in public/game.js: y = 0 on an existing tile before its dropAt, void (-999) elsewhere.
// The server keeps a tile solid until dropAt + 800 ms and treats a rising tile as walkable only once risen.
const TAU = Math.PI * 2;
const KINDS = ['town', 'plaza', 'mesa', 'grove', 'yard', 'canyon', 'market'];
const KIND_WT = { town: 36, plaza: 8, mesa: 13, grove: 15, yard: 12, canyon: 10, market: 10 };
const REPEAT_OK = new Set(['grove', 'mesa']); // adjacent tiles may repeat these kinds only
// Contract props: half sizes [hw, hd, height] at rot 0 (long axis = x); swapped for rot = PI/2. (billboard: hw/hd = the 6 x 0.4 panel, post is 0.5 x 0.5 h 7; arch: footprint of lintel)
const PROP_DIMS = {
  fence: [1.5, 0.15, 1.2], sandbags: [1.1, 0.45, 0.9], stall: [1.6, 0.8, 1.1], billboard: [3, 0.2, 8.5], windmill: [0.8, 0.8, 9],
  barrelstack: [0.7, 0.7, 1.6], bench: [0.8, 0.25, 0.5], lamp: [0.15, 0.15, 4.5], arch: [3.2, 0.6, 6.2],
};
const DROP_HALF = [0.8, 1.3, 0.8]; // landed supply drop box: 1.6 x 1.3 x 1.6, centred on the drop in x/z, y 0..1.3
const HOUSE_COLORS = ['#f1ead9', '#c9553d', '#3e78c2', '#e3b64a', '#8c9f5b'];
const TOWER_COLORS = ['#3e78c2', '#8c9f5b', '#c9553d', '#f1ead9', '#8a8f98', '#e3b64a'];
const SPAWN_RING = [];
for (let k = 0; k < 12; k++) SPAWN_RING.push([r2(Math.cos(k * TAU / 12) * 5), r2(Math.sin(k * TAU / 12) * 5)]);

const tileIdx = v => Math.floor((v + TILE / 2) / TILE);
const tileKeyAt = (x, z) => tileIdx(x) + ',' + tileIdx(z);
const tileKeyOf = (gx, gz) => gx + ',' + gz;
function tileRecAt(x, z) { return match.tiles.get(tileIdx(x) + ',' + tileIdx(z)); }
function recSolid(rec, now) {
  const T = rec.T;
  if (now < T.appearAt + TILE_RISE_MS) return false;
  return !T.dropAt || now < T.dropAt + TILE_GRACE_MS;
}
function groundY(x, z, now = Date.now()) {
  const r = tileRecAt(x, z);
  return r && recSolid(r, now) ? 0 : -999;
}

function hash3(seed, a, b) {
  let h = (seed ^ Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
function pickKind(rnd) {
  let r = rnd() * 100;
  for (const k of KINDS) { r -= KIND_WT[k]; if (r < 0) return k; }
  return 'town';
}
const NEIGH4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function kindClash(gx, gz, kind) { // an edge-adjacent tile already has this (non grove/mesa) kind
  if (REPEAT_OK.has(kind)) return false;
  for (const [dx, dz] of NEIGH4) if (match.kinds.get(tileKeyOf(gx + dx, gz + dz)) === kind) return true;
  return false;
}
function chooseKind(gx, gz, rnd) { // weighted pick that avoids adjacent repeats
  for (let i = 0; i < 20; i++) { const k = pickKind(rnd); if (!kindClash(gx, gz, k)) return k; }
  const ok = KINDS.filter(k => !kindClash(gx, gz, k));
  return ok.length ? ok[Math.floor(rnd() * ok.length)] : 'grove';
}
function kindFor(gx, gz) {
  const k = tileKeyOf(gx, gz);
  let kind = match.kinds.get(k);
  if (!kind) { kind = (gx === 0 && gz === 0) ? 'start' : chooseKind(gx, gz, mulberry32(hash3(match.seed, gx * 7 + 3, gz * 13 + 5))); match.kinds.set(k, kind); }
  return kind;
}

// Deterministic tile content from hash(seed, gx, gz). World coordinates; everything stays 1.5 m inside the tile edge.
function genTile(gx, gz, kind, seed, appearAt) {
  const tseed = hash3(seed, gx, gz);
  const rnd = mulberry32(tseed);
  const cx = gx * TILE, cz = gz * TILE, E = 10.5;
  const T = {
    k: tileKeyOf(gx, gz), gx, gz, kind, seed: tseed, appearAt, dropAt: 0, warnAt: 0,
    houses: [], solids: [], trees: [], rocks: [], scrap: [], cacti: [], props: [], towers: [], chests: [], stairs: [],
  };
  let n = 0;
  const nid = () => `t${gx}_${gz}_${n++}`;
  const fps = [];
  const clear = (x0, z0, x1, z1, m) => { for (const f of fps) if (x0 - m < f[2] && x1 + m > f[0] && z0 - m < f[3] && z1 + m > f[1]) return false; return true; };
  const reserve = (x0, z0, x1, z1) => fps.push([x0, z0, x1, z1]);
  const spot = (hw, hd, m) => {
    for (let i = 0; i < 80; i++) {
      const x = cx + (rnd() * 2 - 1) * (E - hw), z = cz + (rnd() * 2 - 1) * (E - hd);
      if (clear(x - hw, z - hd, x + hw, z + hd, m)) { reserve(x - hw, z - hd, x + hw, z + hd); return [x, z]; }
    }
    return null;
  };
  const rawBox = (x0, y0, z0, x1, y1, z1, o = -1) => T.solids.push([r2(x0), r2(y0), r2(z0), r2(x1), r2(y1), r2(z1), o]);
  const box = (x, z, hw, hd, h, o = -1) => rawBox(x - hw, 0, z - hd, x + hw, h, z + hd, o);
  const addChest = () => { const c = spot(0.6, 0.6, 1.2); if (c) T.chests.push({ id: nid(), x: r2(c[0]), z: r2(c[1]), open: false, variant: rnd() < 0.3 ? 'pinata' : 'chest' }); };
  const addTrees = (cnt) => { for (let i = 0; i < cnt; i++) { const s = 0.85 + rnd() * 0.4, c = spot(0.5 * s, 0.5 * s, 1.3); if (!c) continue; T.trees.push({ id: nid(), x: r2(c[0]), z: r2(c[1]), s: r2(s) }); box(c[0], c[1], 0.4 * s, 0.4 * s, 4 * s); } };
  const addRocks = (cnt, sMin, sRange) => { for (let i = 0; i < cnt; i++) { const s = sMin + rnd() * sRange, c = spot(s, s, 0.8); if (!c) continue; T.rocks.push({ id: nid(), x: r2(c[0]), z: r2(c[1]), s: r2(s) }); box(c[0], c[1], s, s, 1.3 * s); } };
  const addScrap = (cnt) => { for (let i = 0; i < cnt; i++) { const s = 0.9 + rnd() * 0.4, c = spot(0.9 * s, 0.9 * s, 0.8); if (!c) continue; T.scrap.push({ id: nid(), x: r2(c[0]), z: r2(c[1]), s: r2(s) }); box(c[0], c[1], 0.9 * s, 0.9 * s, 1.0 * s); } };
  // cacti collide: box half-size 0.35*s, height 2.3*s
  const addCacti = (cnt) => { for (let i = 0; i < cnt; i++) { const s = r2(0.8 + rnd() * 0.6), c = spot(0.5, 0.5, 0.6); if (!c) continue; const x = r2(c[0]), z = r2(c[1]); T.cacti.push({ id: nid(), x, z, s }); box(x, z, 0.35 * s, 0.35 * s, 2.3 * s); } };
  const addProp = (t, hw, hd, h, m, rot = 0, s = 1) => { const c = spot(hw, hd, m); if (!c) return null; T.props.push({ t, x: r2(c[0]), z: r2(c[1]), rot, s }); box(c[0], c[1], hw, hd, h); return c; };
  // contract props (PROP_DIMS = half sizes at rot 0, long axis = x); rot is 0 or PI/2 so the AABB swaps exactly
  const propBoxes = (t, x, z, q) => {
    const d = PROP_DIMS[t], hw = q ? d[1] : d[0], hd = q ? d[0] : d[1];
    if (t === 'billboard') { box(x, z, 0.25, 0.25, 7); rawBox(x - hw, 5.5, z - hd, x + hw, 8.5, z + hd); }
    else if (t === 'arch') {
      const pa = q ? [0, 2.5] : [2.5, 0];
      for (const sg of [-1, 1]) rawBox(x + sg * pa[0] - 0.6, 0, z + sg * pa[1] - 0.6, x + sg * pa[0] + 0.6, 5, z + sg * pa[1] + 0.6);
      rawBox(x - hw, 5, z - hd, x + hw, 6.2, z + hd);
    } else box(x, z, hw, hd, d[2]);
  };
  const addProp2 = (t, rot, m = 0.8, at = null) => {
    const d = PROP_DIMS[t], q = Math.abs(Math.sin(rot)) > 0.7, hw = q ? d[1] : d[0], hd = q ? d[0] : d[1];
    let c = at;
    if (c) reserve(c[0] - hw, c[1] - hd, c[0] + hw, c[1] + hd); else c = spot(hw, hd, m);
    if (!c) return null;
    const x = r2(c[0]), z = r2(c[1]);
    T.props.push({ t, x, z, rot, s: 1 });
    propBoxes(t, x, z, q);
    return [x, z];
  };
  const rotQ = () => (rnd() < 0.5 ? 0 : Math.PI / 2);

  if (kind === 'start') {
    T.props.push({ t: 'fountain', x: cx, z: cz, rot: 0, s: 1 });
    box(cx, cz, 1.6, 1.6, 0.9);
    reserve(cx - 2, cz - 2, cx + 2, cz + 2);
    // ring of 8 sandbag / fence pieces with gaps (lobby pads stand inside the ring)
    const R = 7.0, qs = [Math.PI / 2, 0, 0, Math.PI / 2, Math.PI / 2, 0, 0, Math.PI / 2]; // k = 0..7 at k*45 deg, even k first
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      addProp2((k + (rnd() < 0.5 ? 0 : 1)) % 2 === 0 ? 'sandbags' : 'fence', qs[k], 0, [cx + Math.cos(a) * R, cz + Math.sin(a) * R]);
    }
  } else if (kind === 'town') {
    const slots = [[-1, -1], [1, -1], [-1, 1], [1, 1]]; // [side of the street (x), row (z)]
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = slots[i]; slots[i] = slots[j]; slots[j] = t; }
    const nH = 2 + (rnd() < 0.5 ? 1 : 0);
    const stairRects = [];
    for (let i = 0; i < nH; i++) {
      const w = 7 + Math.floor(rnd() * 2), d = 7 + Math.floor(rnd() * 2), h = 3.2, t = 0.3;
      const sx = slots[i][0], sz = slots[i][1];
      const hx = cx + sx * (E - w / 2), hz = cz + sz * 6.5, doorN = sz < 0, id = nid();
      const x0 = hx - w / 2, x1 = hx + w / 2, z0 = hz - d / 2, z1 = hz + d / 2;
      const add = (a, b, c, e, f, g) => T.solids.push([r2(a), r2(b), r2(c), r2(e), r2(f), r2(g), id]);
      for (const side of [0, 1]) { // front/back walls (along x); the door faces the tile centre
        const za = side === 0 ? z0 : z1 - t, zb = side === 0 ? z0 + t : z1;
        if ((side === 1) === doorN) { add(x0, 0, za, hx - 0.8, h, zb); add(hx + 0.8, 0, za, x1, h, zb); add(hx - 0.8, 2.3, za, hx + 0.8, h, zb); }
        else add(x0, 0, za, x1, h, zb);
      }
      for (const side of [0, 1]) { // side walls with a window hole each
        const xa = side === 0 ? x0 : x1 - t, xb = side === 0 ? x0 + t : x1;
        add(xa, 0, z0 + t, xb, h, hz - 0.7); add(xa, 0, hz + 0.7, xb, h, z1 - t);
        add(xa, 0, hz - 0.7, xb, 1.0, hz + 0.7); add(xa, 2.0, hz - 0.7, xb, h, hz + 0.7);
      }
      // solid roof slab over the full footprint (nothing falls / jumps through it)
      add(x0, h, z0, x1, h + 0.3, z1);
      let roof = rnd() < 0.5 ? 'deck' : 'plain';
      // staircase on the street-facing side wall, ascending away from the door, top flush with the roof edge
      let st = null;
      if (roof === 'deck') {
        const dirZ = sz < 0 ? 3 : 1, lowX = sx < 0 ? x1 + 0.9 : x0 - 0.9;
        const lowZ = dirZ === 3 ? z0 + 3.15 : z1 - 3.15;
        const rect = [lowX - 0.9, dirZ === 3 ? z0 : z1 - 3.6, lowX + 0.9, dirZ === 3 ? z0 + 3.6 : z1];
        if (stairRects.some(r => rect[0] - 2 < r[2] && rect[2] + 2 > r[0] && rect[1] < r[3] && rect[3] > r[1])) roof = 'plain';
        else { stairRects.push(rect); st = { id: nid(), x: r2(lowX), z: r2(lowZ), dir: dirZ, n: 4, w: 1.8, run: 0.9, rise: 0.8, house: id, rect }; }
      }
      // parapets 0.5 m tall on the roof edge; deck houses get a 1.6 m gap at the stair end of the stair-side wall
      const ph0 = h + 0.3, ph1 = h + 0.8;
      add(x0, ph0, z0, x1, ph1, z0 + t); add(x0, ph0, z1 - t, x1, ph1, z1);   // north / south (full length)
      const wallPar = (xa, xb, gapSide) => { // west / east pieces between the north & south ones
        const za = z0 + t, zb = z1 - t;
        if (!gapSide) { add(xa, ph0, za, xb, ph1, zb); return; }
        if (st.dir === 3) add(xa, ph0, za + 1.6, xb, ph1, zb); else add(xa, ph0, za, xb, ph1, zb - 1.6);
      };
      wallPar(x0, x0 + t, !!st && sx > 0); // stairs sit at x0 - 0.9 for right-hand houses
      wallPar(x1 - t, x1, !!st && sx < 0);
      T.houses.push({ id, x: r2(hx), z: r2(hz), w, d, h, doorN, color: HOUSE_COLORS[Math.floor(rnd() * HOUSE_COLORS.length)], roof });
      reserve(x0 - 0.5, doorN ? z0 - 0.5 : z0 - 2.0, x1 + 0.5, doorN ? z1 + 2.0 : z1 + 0.5);
      if (st) {
        const rect = st.rect; delete st.rect;
        reserve(rect[0], rect[1], rect[2], rect[3]);
        T.stairs.push(st);
        for (let k = 0; k < 4; k++) { // step k: run axis [k*0.9, (k+1)*0.9] from the lowest step, full column up to (k+1)*0.8
          const zlo = st.dir === 1 ? st.z - 0.45 + k * 0.9 : st.z - 0.45 - k * 0.9;
          rawBox(st.x - 0.9, 0, zlo, st.x + 0.9, (k + 1) * 0.8, zlo + 0.9, id);
        }
        if (rnd() < 0.4) T.chests.push({ id: nid(), x: r2(hx + (rnd() * 2 - 1) * (w / 2 - 2.0)), z: r2(hz + (rnd() * 2 - 1) * (d / 2 - 2.0)), open: false, variant: 'chest', y: 3.5 });
      }
      if (i === 0) T.chests.push({ id: nid(), x: r2(hx + 2.4), z: r2(hz + (doorN ? -1.5 : 1.5)), open: false, variant: 'chest' });
    }
    // fences between the houses, a lamp, sometimes a billboard / bench / windmill
    for (let i = 0; i < 1 + (rnd() < 0.5 ? 1 : 0); i++) addProp2('fence', rotQ(), 0.8);
    addProp2('lamp', 0, 0.8);
    if (rnd() < 0.25) addProp2('billboard', rotQ(), 0.8);
    if (rnd() < 0.5) addProp2('bench', rotQ(), 0.8);
    if (rnd() < 0.15) addProp2('windmill', 0, 1.0);
    addScrap(1 + Math.floor(rnd() * 2));
    addProp('crate', 0.6, 0.6, 1.2, 0.8);
    addCacti(2 + Math.floor(rnd() * 3));
    addTrees(rnd() < 0.5 ? 1 : 0);
  } else if (kind === 'plaza') {
    addProp('bell', 0.8, 0.8, 5, 1.2);
    if (rnd() < 0.6) addProp('tower', 1.7, 1.7, 8, 1.5);
    addProp('well', 0.9, 0.9, 1.0, 1.2);
    for (let i = 0; i < 2 + Math.floor(rnd() * 2); i++) addProp2('bench', rotQ(), 0.8);
    for (let i = 0; i < 1 + Math.floor(rnd() * 2); i++) addProp2('fence', rotQ(), 0.8);
    addProp2('lamp', 0, 0.8);
    for (let i = 0; i < 2 + Math.floor(rnd() * 2); i++) addProp('crate', 0.6, 0.6, 1.2, 0.8, rnd() * Math.PI);
    addChest();
    addScrap(1);
    addCacti(2);
  } else if (kind === 'market') {
    // two rows of stalls with a street between (rot 0 = counter faces +z, PI = faces -z)
    const slots = [[-5.5, -4.2], [5.5, -4.2], [-5.5, 4.2], [5.5, 4.2]];
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = slots[i]; slots[i] = slots[j]; slots[j] = t; }
    const nS = 3 + (rnd() < 0.5 ? 1 : 0);
    for (let i = 0; i < nS; i++) addProp2('stall', slots[i][1] < 0 ? 0 : Math.PI, 0, [cx + slots[i][0], cz + slots[i][1]]);
    for (let i = 0; i < 2; i++) addProp2('lamp', 0, 0.8);
    for (let i = 0; i < 2 + Math.floor(rnd() * 2); i++) addProp2('bench', rotQ(), 0.8);
    for (let i = 0; i < 3 + Math.floor(rnd() * 3); i++) addProp('crate', 0.6, 0.6, 1.2, 0.8, rnd() * Math.PI);
    addProp2('barrelstack', 0, 0.8);
    if (rnd() < 0.4) addProp2('billboard', 0, 0.8);
    addChest();
    if (rnd() < 0.5) addChest();
    addCacti(1);
  } else if (kind === 'mesa') {
    addProp2('arch', rotQ(), 1.0);
    addRocks(1 + Math.floor(rnd() * 2), 2.1, 0.5);
    addRocks(3 + Math.floor(rnd() * 2), 0.9, 0.6);
    addCacti(3 + Math.floor(rnd() * 3));
    addTrees(rnd() < 0.5 ? 1 : 0);
  } else if (kind === 'grove') {
    addTrees(5 + Math.floor(rnd() * 3));
    addCacti(2 + Math.floor(rnd() * 3));
    addRocks(1 + Math.floor(rnd() * 2), 0.9, 0.5);
    if (rnd() < 0.4) addProp2('windmill', 0, 1.0);
    addChest();
  } else if (kind === 'yard') {
    for (let i = 0; i < 1 + Math.floor(rnd() * 2); i++) { const r = rnd() < 0.5 ? 0 : Math.PI / 2; addProp('truck', r ? 1.2 : 2.7, r ? 2.7 : 1.2, 2.6, 1.2, r); }
    for (let i = 0; i < 1 + Math.floor(rnd() * 2); i++) { const r = rnd() < 0.5 ? 0 : Math.PI / 2; addProp('container', r ? 1.3 : 3.0, r ? 3.0 : 1.3, 2.6, 1.2, r); }
    for (let i = 0; i < 2 + Math.floor(rnd() * 2); i++) addProp2('sandbags', rotQ(), 0.8);
    for (let i = 0; i < 2 + Math.floor(rnd() * 2); i++) addProp2('barrelstack', 0, 0.8);
    if (rnd() < 0.6) addProp2('windmill', 0, 1.0);
    addScrap(2 + Math.floor(rnd() * 3));
    addChest();
    addCacti(1);
  } else { // canyon: two tall striped towers along one tile edge
    const edge = Math.floor(rnd() * 4), w = 9, d = 8;
    const horiz = edge < 2; // towers along the +-z edges (they line up along x)
    const sgn = edge % 2 === 0 ? 1 : -1;
    const c1 = TOWER_COLORS[Math.floor(rnd() * TOWER_COLORS.length)];
    let c2 = TOWER_COLORS[Math.floor(rnd() * TOWER_COLORS.length)];
    if (c2 === c1) c2 = TOWER_COLORS[(TOWER_COLORS.indexOf(c1) + 1) % TOWER_COLORS.length];
    for (const off of [-5.4, 5.4]) {
      const tw = horiz ? w : d, td = horiz ? d : w;
      const x = horiz ? cx + off : cx + sgn * (E - d / 2), z = horiz ? cz + sgn * (E - d / 2) : cz + off;
      const h = r2(22 + rnd() * 12);
      T.towers.push({ x: r2(x), z: r2(z), w: tw, d: td, h, rot: 0, c1, c2 });
      box(x, z, tw / 2, td / 2, h);
      reserve(x - tw / 2, z - td / 2, x + tw / 2, z + td / 2);
    }
    addChest();
    addRocks(1, 0.9, 0.5);
    addCacti(3 + Math.floor(rnd() * 3));
    addScrap(1);
  }
  return T;
}

// Cached array of the live tile records (hitscan broad phase); rebuilt lazily after any add / remove / new arena.
let tilesVer = 0, tileArrVer = -1, tileArr = [];
function tileList() {
  if (tileArrVer !== tilesVer) { tileArr = [...match.tiles.values()]; tileArrVer = tilesVer; }
  return tileArr;
}
function addTile(T, state) {
  const rec = { T, state, lootDone: state !== 'rising' };
  tilesVer++;
  match.tiles.set(T.k, rec);
  for (const b of T.solids) match.solids.push(b);
  for (const c of T.chests) match.chests.push(c);
  for (const h of T.houses) match.houses.push(h);
  for (const t of T.trees) match.harv.set(t.id, { kind: 'tree', x: t.x, z: t.z, s: t.s });
  for (const t of T.rocks) match.harv.set(t.id, { kind: 'rock', x: t.x, z: t.z, s: t.s });
  for (const t of T.scrap) match.harv.set(t.id, { kind: 'scrap', x: t.x, z: t.z, s: t.s });
  return rec;
}

// Tile crumbled: its solids, chests, houses, harvestables, loot and builds go with it.
function removeTile(rec) {
  const T = rec.T, k = T.k;
  tilesVer++;
  match.tiles.delete(k);
  match.dead.add(k);
  const sol = new Set(T.solids);
  match.solids = match.solids.filter(b => !sol.has(b));
  const ch = new Set(T.chests);
  match.chests = match.chests.filter(c => !ch.has(c));
  const hs = new Set(T.houses);
  match.houses = match.houses.filter(h => !hs.has(h));
  for (const l of [T.trees, T.rocks, T.scrap]) for (const o of l) match.harv.delete(o.id);
  for (const it of [...match.loot.values()]) {
    if (tileKeyAt(it.x, it.z) === k) { match.loot.delete(it.id); io.emit('lootGone', { id: it.id, by: null }); }
  }
  for (const b of [...match.builds.values()]) {
    if (b.tk === k) { match.builds.delete(b.key); io.emit('unbuild', { key: b.key }); }
  }
}

function tilePayloads() { return [...match.tiles.values()].map(r => r.T); }
function emitTilesReset() {
  io.emit('tiles', { now: Date.now(), reset: true, add: tilePayloads(), warn: [], drop: [], gone: [] });
}

// A fresh arena: tiles needed by circle 0 (about 40), all solid.
function newArena() {
  match.seed = Math.floor(rand() * 4294967296) >>> 0;
  tilesVer++;
  match.tiles = new Map(); match.solids = []; match.chests = []; match.houses = [];
  match.harv = new Map(); match.dead = new Set(); match.kinds = new Map();
  const rk = mulberry32(hash3(match.seed, 77, 99));
  const cfg = MODE_CFG[match.mode];
  const R = cfg.radii[0] + TILE_NEED + cfg.tileMargin;
  const list = [];
  for (let gx = -5; gx <= 5; gx++) for (let gz = -5; gz <= 5; gz++) {
    const d = Math.hypot(gx * TILE, gz * TILE);
    if (d < R) list.push({ gx, gz, d, ring: Math.max(Math.abs(gx), Math.abs(gz)) === 1 });
  }
  // kinds: start in the centre; first ring guarantees 2 towns (not adjacent) + 1 plaza; the rest weighted, never the same kind next to itself (except grove/mesa)
  const byKey = new Map(list.map(t => [tileKeyOf(t.gx, t.gz), t]));
  const setK = (t, kd) => { t.kind = kd; match.kinds.set(tileKeyOf(t.gx, t.gz), kd); };
  const ringT = list.filter(t => t.ring);
  setK(byKey.get('0,0'), 'start');
  if (match.mode === 'mini') { miniKinds(list, rk, setK); addIsland(list, setK); miniChests(); return; }
  const pickRing = (kd) => { const c = ringT.filter(t => !t.kind && !kindClash(t.gx, t.gz, kd)); const t = c[Math.floor(rk() * c.length)]; if (t) setK(t, kd); };
  pickRing('town'); pickRing('town'); pickRing('plaza');
  for (const t of list) if (!t.kind) setK(t, chooseKind(t.gx, t.gz, rk));
  const outer = list.filter(t => !t.ring && t.kind !== 'start').sort((a, b) => b.d - a.d);
  for (const kd of KINDS) { // every kind appears at least once (only swaps a tile where that creates no adjacent repeat)
    if (list.some(t => t.kind === kd)) continue;
    const t = outer.find(o => o.kind !== 'town' && !kindClash(o.gx, o.gz, kd) && list.filter(q => q.kind === o.kind).length > 1) || outer.find(o => !kindClash(o.gx, o.gz, kd));
    if (t) setK(t, kd);
  }
  if (cfg.solid) addIsland(list, setK); else for (const t of list) { addTile(genTile(t.gx, t.gz, t.kind, match.seed, 0), 'solid'); }
}

// the solid island (classic, INK RUSH): a few tiles become birthday landmarks (island.js), the rest are generated as before
function addIsland(list, setK) {
  const lms = island.pickLandmarks(list, match.seed, match.mode);
  for (const t of list) {
    const type = lms.get(t);
    if (type) setK(t, 'party');
    addTile(type ? island.landmarkTile(t.gx, t.gz, type, hash3(match.seed, t.gx, t.gz), 0) : genTile(t.gx, t.gz, t.kind, match.seed, 0), 'solid');
  }
}

// ---- INK RUSH island: mostly lively tiles (town / market / yard / plaza), at most 3 quiet ones, and a chest on every tile. Own RNGs only.
function miniKinds(list, rk, setK) {
  const rest = list.filter(t => !t.kind);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rk() * (i + 1)); const t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
  const quiet = ['grove', 'mesa', 'canyon'], lively = ['town', 'market', 'town', 'yard', 'town', 'plaza'];
  rest.forEach((t, i) => {
    if (i < quiet.length) { setK(t, quiet[i]); return; }
    let kd = lively[i % lively.length];
    for (let k = 1; k < lively.length && kindClash(t.gx, t.gz, kd); k++) kd = lively[(i + k) % lively.length];
    setK(t, kd);
  });
}
// a free ground spot on tile T (clear of solids and houses), or null
function tileSpot(T, rnd, m) {
  for (let i = 0; i < 80; i++) {
    const x = T.gx * TILE + (rnd() * 2 - 1) * 10, z = T.gz * TILE + (rnd() * 2 - 1) * 10;
    if (!blockedXZ(x, z, m) && !underRoof(x, z)) return [x, z];
  }
  return null;
}
function miniChests() {
  for (const rec of match.tiles.values()) {
    const T = rec.T;
    if (T.chests.some(c => !c.y)) continue; // a ground-level chest is there already
    const s = tileSpot(T, mulberry32((T.seed ^ 0x6d696e69) >>> 0), 0.9);
    if (!s) continue;
    const c = { id: `t${T.gx}_${T.gz}_m`, x: r2(s[0]), z: r2(s[1]), open: false, variant: 'chest' };
    T.chests.push(c); match.chests.push(c);
  }
}
// n well spread ground spawns inside circle 0: farthest point sampling over free spots
function miniSpawns(n) {
  const R = MODE_CFG.mini.spawnR, cand = [];
  for (let i = 0; i < 4000 && cand.length < 600; i++) {
    const a = rand() * TAU, d = Math.sqrt(rand()) * R, x = r2(Math.cos(a) * d), z = r2(Math.sin(a) * d);
    if (!blockedXZ(x, z, 1.0) && !underRoof(x, z) && botFloor(x, z, Date.now())) cand.push({ x, z, d: Infinity });
  }
  const out = [];
  let pick = cand[Math.floor(rand() * cand.length)];
  while (out.length < n && pick) {
    out.push([pick.x, pick.z]);
    let best = null;
    for (const c of cand) { c.d = Math.min(c.d, Math.hypot(c.x - pick.x, c.z - pick.z)); if (!best || c.d > best.d) best = c; }
    pick = best;
  }
  return out;
}
// extra INK RUSH loot: a weapon a few metres from every spawn, and at least 3 floor items (1 of them a weapon) on every tile
function miniLoot(spots) {
  const weapon = (x, z) => insertLoot(rollLootItem(x, z, 0, 'weapon'));
  for (const s of spots) { const q = lootPointNear(s[0], s[1], 3, 7); if (q) weapon(q[0], q[1]); }
  for (const rec of match.tiles.values()) {
    const T = rec.T, on = lootList().filter(it => tileKeyAt(it.x, it.z) === T.k);
    let has = on.some(it => it.k === 'weapon');
    for (let n = on.length; n < 3 || !has; n++) {
      const q = tileSpot(T, rand, 0.8);
      if (!q) break;
      if (!has) { weapon(q[0], q[1]); has = true; } else insertLoot(rollLootItem(q[0], q[1]));
    }
  }
}

// Solid tile under (x,z) that is not about to drop within `lead` ms
function safeSpot(x, z, now, lead) {
  const r = tileRecAt(x, z);
  return !!r && recSolid(r, now) && (!r.T.dropAt || r.T.dropAt - now > lead);
}
// bot footing: all 4 corners of a 0.9 m square are on walkable tiles that will not drop for another 0.6 s
function botFloor(x, z, now) {
  const o = 0.45;
  return safeSpot(x - o, z - o, now, 600) && safeSpot(x + o, z - o, now, 600) && safeSpot(x - o, z + o, now, 600) && safeSpot(x + o, z + o, now, 600);
}

// loot for a tile (house interiors + a few ground items)
function tileLoot(T, emit) {
  const put = (x, z) => { const it = rollLootItem(x, z); if (emit) spawnLoot(it); else insertLoot(it); };
  for (const h of T.houses) {
    const n = 1 + (rand() < 0.6 ? 1 : 0);
    for (let j = 0; j < n; j++) {
      for (let t = 0; t < 30; t++) {
        const x = h.x + (rand() * 2 - 1) * (h.w / 2 - 1.0), z = h.z + (rand() * 2 - 1) * (h.d / 2 - 1.0);
        if (blockedXZ(x, z, 0.5)) continue;
        put(x, z); break;
      }
    }
  }
  if (T.lm && T.lm.prize) { // the reward for climbing: a rare or better weapon next to the top chest
    const [x, y, z] = T.lm.prize, it = rollLootItem(x, z, 2, 'weapon'); // bias 2: rare or better
    it.y = r2(y + 0.15);
    if (emit) spawnLoot(it); else insertLoot(it);
  }
  const cx = T.gx * TILE, cz = T.gz * TILE;
  const n = T.kind === 'start' ? 2 : 1 + (rand() < 0.5 ? 1 : 0);
  for (let j = 0; j < n; j++) {
    for (let t = 0; t < 40; t++) {
      const x = cx + (rand() * 2 - 1) * 10, z = cz + (rand() * 2 - 1) * 10;
      if (blockedXZ(x, z, 2.0) || T.houses.some(h => Math.abs(x - h.x) < h.w / 2 + 1.2 && Math.abs(z - h.z) < h.d / 2 + 1.2)) continue;
      put(x, z); break;
    }
  }
}

// tile scheduler (PLAYING and ENDED ticks)
function updateTiles(now) {
  for (const rec of match.tiles.values()) {
    const T = rec.T;
    if (rec.state === 'rising' && now >= T.appearAt + TILE_RISE_MS) {
      rec.state = 'solid';
      if (!rec.lootDone) { rec.lootDone = true; tileLoot(T, true); }
    }
    if (T.dropAt) {
      if (now >= T.dropAt + TILE_GRACE_MS) { removeTile(rec); continue; }
      if (rec.state !== 'rising' && now >= T.warnAt) rec.state = 'warn';
    }
  }
}

// A moving phase begins: create every tile the target circle needs, and schedule drops of tiles the circle stops needing.
function beginMoveTiles(st, now) {
  const tx = st.nx, tz = st.nz, R = st.nr + TILE_NEED;
  const g0x = tileIdx(tx - R) - 1, g1x = tileIdx(tx + R) + 1, g0z = tileIdx(tz - R) - 1, g1z = tileIdx(tz + R) + 1;
  const need = [];
  for (let gx = g0x; gx <= g1x; gx++) for (let gz = g0z; gz <= g1z; gz++) {
    const k = tileKeyOf(gx, gz), d = Math.hypot(gx * TILE - tx, gz * TILE - tz);
    if (d < R && !match.tiles.has(k) && !match.dead.has(k)) need.push({ gx, gz, d });
  }
  need.sort((a, b) => a.d - b.d);
  const existing = [...match.tiles.values()];
  const add = [];
  need.forEach((nd, i) => {
    const T = genTile(nd.gx, nd.gz, kindFor(nd.gx, nd.gz), match.seed, now + Math.min(400 * i, 9000));
    addTile(T, 'rising');
    add.push(T);
  });
  const warn = [], drop = [];
  if (!MODE_CFG[match.mode].solid) {
    const dur = Math.max(1, st.end - st.start);
    for (const rec of existing) {
      const T = rec.T;
      if (T.dropAt && T.warnAt <= now) { warn.push({ k: T.k, at: T.warnAt }); drop.push({ k: T.k, at: T.dropAt }); continue; } // already collapsing
      let dropAt = 0;
      for (let i = 1; i <= 50; i++) {
        const f = i / 50;
        const cxk = st.fx + (tx - st.fx) * f, czk = st.fz + (tz - st.fz) * f, rk = st.fr + (st.nr - st.fr) * f;
        if (Math.hypot(T.gx * TILE - cxk, T.gz * TILE - czk) >= rk + TILE_NEED) { dropAt = st.start + f * dur; break; }
      }
      if (dropAt) {
        T.dropAt = Math.round(Math.max(dropAt, now + TILE_WARN_MS + 500));
        T.warnAt = T.dropAt - TILE_WARN_MS;
        warn.push({ k: T.k, at: T.warnAt }); drop.push({ k: T.k, at: T.dropAt });
      } else { T.dropAt = 0; T.warnAt = 0; }
    }
  }
  if (add.length || drop.length) io.emit('tiles', { now, add, warn, drop, gone: [] });
}

// ---------------------------------------------------------------- state
const players = new Map(); // socket.id -> player
let hostId = null;
const match = {
  phase: 'LOBBY', mode: 'arena', solo: false, t0: 0, phaseEndsAt: 0,
  builds: new Map(),  // key -> {key, kind, hp, box?, x, z, dir}
  tiles: new Map(),   // key "gx,gz" -> {T, state: rising|solid|warn, lootDone}
  seed: 0, kinds: new Map(), dead: new Set(),
  solids: [], chests: [], houses: [], harv: new Map(), // flat views over the live tiles' content
  drop: null,         // {state, x, z, landAt, by, holder, holdStart}
  storm: null,
  bus: null,          // {sx, sz, ex, ez, y, dur, t0}
  rematchVotes: new Set(),
  placeCounter: 0,
  loot: new Map(),    // id -> {id, k, w, rar, x, y, z, amt}
  lootCounter: 0,
  botCount: 0,        // bots requested by the host (re-used by rematches)
  botsSet: false,     // the host sent a `setup` (a bare `start` without `bots` then uses botCount instead of 0)
  difficulty: 'normal', // bot difficulty: 'easy' | 'normal' | 'hard' (set by `setup` / `start`, re-used by rematches)
  playAt: 0,          // when the PLAYING phase began (survival time base)
};

newArena(); // the lobby arena (a fresh one is generated at every match reset)

// `players` holds humans (socket ids) AND bots (isBot, ids 'bot1'..). lobbyPlayers() = humans only.
function allPlayers() { return [...players.values()]; }
function lobbyPlayers() { return allPlayers().filter(p => !p.isBot); }
function activePlayers() { return lobbyPlayers().filter(p => !p.spectator); }
function participants() { return allPlayers().filter(p => p.inMatch); }
function aliveParticipants() { return participants().filter(p => p.alive); }

function freshInventory() { // everyone starts with the pickaxe (client side) + one Starter Pistol
  return {
    slots: ['pistol', null, null, null],
    ammo: { pistol: WEAPONS.pistol.reserve, ar: 0, sg: 0, smg: 0, sniper: 0, gold: 0, arc: 0 },
    mag: [WEAPONS.pistol.mag, 0, 0, 0],
    rar: [0, 0, 0, 0],
    mats: 100,
    stone: 0,
    metal: 0,
    heal: 0,
    shield: 0,
  };
}

function emptyInventory() {
  return {
    slots: [null, null, null, null],
    ammo: { pistol: 0, ar: 0, sg: 0, smg: 0, sniper: 0, gold: 0, arc: 0 },
    mag: [0, 0, 0, 0],
    rar: [0, 0, 0, 0],
    mats: 0, stone: 0, metal: 0, heal: 0, shield: 0,
  };
}

// emit to one player; a no-op for socket-less players (bots)
function sockOf(p) { return p.sock !== undefined ? p.sock : io.sockets.sockets.get(p.id); } // style6 N1: a resumed player keeps its first id but talks through a newer socket (p.sock; null while away)
function emitTo(p, ev, data) {
  const s = sockOf(p);
  if (s) s.emit(ev, data);
}

function sendInv(p) {
  const s = sockOf(p);
  if (!s) return;
  s.emit('inv', {
    heal: p.inv.heal || 0, shield: p.inv.shield || 0,
    slots: p.inv.slots, ammo: p.inv.ammo, mats: p.inv.mats, stone: p.inv.stone, metal: p.inv.metal, mag: p.inv.mag, rar: p.inv.rar,
    reloading: p.reload ? p.reload.slot : -1,
    reloadMs: p.reload ? Math.max(0, p.reload.until - Date.now()) : 0,
  });
}

function lobbyPayload() {
  return {
    players: lobbyPlayers().map(p => ({
      id: p.id, name: p.name, color: p.color, char: p.char, skin: p.skin || 'none', variant: p.variant || 0, ready: p.ready,
      wins: p.wins, kills: p.totalKills, spectator: p.spectator, away: p.away ? true : undefined, // away = dropped and inside the reconnect grace period
    })),
    hostId, phase: match.phase,
    bots: match.botCount, difficulty: match.difficulty,
  };
}
function broadcastLobby() { io.emit('lobby', lobbyPayload()); }

function promoteSpectators() {
  if (match.phase !== 'LOBBY') return;
  for (const p of lobbyPlayers()) {
    if (p.spectator && activePlayers().length < MAX_PLAYERS) {
      p.spectator = false;
      p.char = pickChar(p.char, p.id);
    }
  }
}

function pickChar(wanted, selfId) {
  const taken = new Set(activePlayers().filter(p => p.id !== selfId).map(p => p.char));
  if (CHARS.includes(wanted) && !taken.has(wanted)) return wanted;
  return CHARS.find(c => !taken.has(c)) || CHARS[0];
}

function cleanName(n) {
  const s = String(n || '').replace(/[^\p{L}\p{N} _\-!.']/gu, '').trim().slice(0, 12);
  return s || 'Guest';
}

function buildsList() {
  return [...match.builds.values()].map(b => ({ key: b.key, kind: b.kind, hp: b.hp, dir: b.dir, y: b.y, lvl: b.lvl | 0, base: b.base, edit: b.edit || 0, mask: b.mask | 0, mat: b.mat, by: b.by }));
}

// ---------------------------------------------------------------- party blimp
function busPos(now) {
  const b = match.bus;
  if (!b) return null;
  const t = clamp((now - b.t0) / b.dur, 0, 1);
  return [b.sx + (b.ex - b.sx) * t, b.y, b.sz + (b.ez - b.sz) * t];
}
function ejectFromBus(p, now) {
  const bp = busPos(now) || p.p;
  p.aboard = false; p.ejectAt = now; // ejectAt: landing-grace upper bound (botAcquire)
  p.p = [r2(bp[0]), r2(bp[1] - 1), r2(bp[2])];
  p.lastMoveAt = now; p.mvAt = 0;
  io.emit('jumped', { id: p.id, p: p.p.slice() });
}

// ---------------------------------------------------------------- storm
// Pick the next circle: within maxOff of the previous centre, and every tile it needs must exist (and not be collapsing) or be creatable.
function circleOk(x, z, r) {
  const R = r + TILE_NEED;
  for (let gx = tileIdx(x - R) - 1; gx <= tileIdx(x + R) + 1; gx++) for (let gz = tileIdx(z - R) - 1; gz <= tileIdx(z + R) + 1; gz++) {
    if (Math.hypot(gx * TILE - x, gz * TILE - z) >= R) continue;
    const k = tileKeyOf(gx, gz), rec = match.tiles.get(k);
    if (rec ? rec.T.dropAt : match.dead.has(k)) return false;
  }
  return true;
}
function planNextCircle(cx, cz, nr, maxOff) {
  for (let i = 0; i < 40; i++) {
    const a = rand() * Math.PI * 2, d = (0.4 + 0.6 * rand()) * maxOff;
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (Math.hypot(x, z) <= 85 && circleOk(x, z, nr)) return { x: r2(x), z: r2(z) };
  }
  return { x: cx, z: cz };
}

function newStorm(now) {
  const { radii, offs, phases } = MODE_CFG[match.mode];
  const n = planNextCircle(0, 0, radii[1], offs[1]);
  return {
    x: 0, z: 0, r: radii[0], nx: n.x, nz: n.z, nr: radii[1],
    fx: 0, fz: 0, fr: radii[0], idx: 0, start: now, end: now + phases[0].dur * 1000, step: 0,
  };
}

function enterStormPhase(st, idx, now) {
  const { radii, offs, phases } = MODE_CFG[match.mode];
  const ph = phases[idx];
  st.idx = idx; st.start = now; st.end = now + ph.dur * 1000;
  if (ph.move) {
    st.fx = st.x; st.fz = st.z; st.fr = st.r;
    beginMoveTiles(st, now);
  } else if (idx < LAST_PHASE) {
    // a hold phase: lock the circle and plan the next one
    st.step++;
    const nr = radii[st.step + 1];
    const n = planNextCircle(st.x, st.z, nr, offs[st.step + 1]);
    st.nx = n.x; st.nz = n.z; st.nr = nr;
  }
  if (idx === 2) spawnDrop(now); // end of the first move -> supply drop
  if (idx === LAST_PHASE) onStormFinished();
}

function updateStorm(now) {
  const st = match.storm;
  if (!st) return;
  const ph = MODE_CFG[match.mode].phases[st.idx];
  if (ph.move) {
    const k = clamp((now - st.start) / (st.end - st.start), 0, 1);
    st.x = st.fx + (st.nx - st.fx) * k;
    st.z = st.fz + (st.nz - st.fz) * k;
    st.r = st.fr + (st.nr - st.fr) * k;
  }
  if (now >= st.end && st.idx < LAST_PHASE) {
    if (ph.move) { st.x = st.nx; st.z = st.nz; st.r = st.nr; }
    enterStormPhase(st, st.idx + 1, now);
  }
}

function stormPayload(now) {
  const st = match.storm;
  if (!st) return null;
  const ph = MODE_CFG[match.mode].phases[st.idx];
  return {
    x: r2(st.x), z: r2(st.z), r: r2(st.r), nx: st.nx, nz: st.nz, nr: st.nr,
    phase: st.idx, name: ph.name, endsAt: Number.isFinite(st.end) ? st.end : 0,
    tl: Number.isFinite(st.end) ? Math.max(0, Math.round((st.end - now) / 100) / 10) : -1, dps: ph.dps,
  };
}

function onStormFinished() {
  if (match.phase !== 'PLAYING') return;
  if (match.solo) {
    const alive = aliveParticipants();
    endMatch(alive[0] ? alive[0].id : null, 'The storm finished!');
  }
}

// ---------------------------------------------------------------- supply drop
function spawnDrop(now) {
  const st = match.storm;
  let x = st.x, z = st.z, found = false;
  for (let i = 0; i < 60 && !found; i++) { // a free spot on a stable tile inside the CURRENT circle
    const a = rand() * TAU, d = Math.sqrt(rand()) * st.r * 0.6;
    x = st.x + Math.cos(a) * d; z = st.z + Math.sin(a) * d;
    found = safeSpot(x, z, now, 60000) && !blockedXZ(x, z, 1.5);
  }
  if (!found) { const rc = tileRecAt(st.x, st.z); if (rc) { x = rc.T.gx * TILE; z = rc.T.gz * TILE; } }
  x = r2(x); z = r2(z);
  clearDropBox();
  match.drop = { state: 'incoming', x, z, landAt: now + DROP_FALL_S * 1000, by: null, holder: null, holdStart: 0 };
  io.emit('drop', { state: 'incoming', x, z, fall: DROP_FALL_S });
}

function clearDropBox() { // landed supply drop is a solid box until it is taken / the match ends
  const d = match.drop;
  if (!d || !d.box) return;
  const b = d.box;
  d.box = null;
  match.solids = match.solids.filter(q => q !== b);
  for (const rec of match.tiles.values()) { const i = rec.T.solids.indexOf(b); if (i >= 0) rec.T.solids.splice(i, 1); }
}

function updateDrop(now) {
  const d = match.drop;
  if (d && d.state === 'incoming' && now >= d.landAt) {
    d.state = 'landed';
    d.box = [r2(d.x - DROP_HALF[0]), 0, r2(d.z - DROP_HALF[2]), r2(d.x + DROP_HALF[0]), DROP_HALF[1], r2(d.z + DROP_HALF[2]), 'drop'];
    match.solids.push(d.box);
    const rec = tileRecAt(d.x, d.z);
    if (rec) rec.T.solids.push(d.box); // bots (and late joiners' tile payloads) see it
    io.emit('drop', { state: 'landed', x: d.x, z: d.z, box: d.box });
  }
}

// ---------------------------------------------------------------- match flow
function resetForMatch() {
  clearDropBox();
  match.builds.clear();
  newArena();
  match.drop = null;
  match.storm = null;
  match.bus = null;
  match.rematchVotes.clear();
  match.loot.clear();
  match.lootCounter = 0;
  removeBots();
  for (const q of players.values()) { q.aboard = false; q.using = null; q.lp = null; q.snSent = null; if (q.hist) q.hist.length = 0; } // q.lp: lobby roam position
  lobbyDirty = true;
}

function startCountdown() {
  const humans = activePlayers().filter(q => !q.away); // style6 N1: a player inside the reconnect grace period is not dealt into a new match
  if (humans.length === 0) return;
  resetForMatch(); // also deletes the previous match's bots
  const nBots = clamp(Math.floor(num(match.botCount, 0)) || 0, 0, 12 - humans.length);
  match.phase = 'COUNTDOWN';
  match.solo = humans.length === 1 && nBots === 0; // solo test mode only without bots
  const now = Date.now();
  match.t0 = now + 5000;
  match.phaseEndsAt = match.t0;
  const offset = Math.floor(rand() * SPAWN_RING.length);
  const spawns = {};
  lobbyPlayers().forEach(p => { p.inMatch = false; p.alive = false; });
  humans.forEach((p, i) => {
    const s = SPAWN_RING[(offset + i * 3) % SPAWN_RING.length];
    p.inMatch = true; p.alive = true; p.hp = 100; p.sh = 0; p.crown = false;
    p.p = [s[0], 0, s[1]]; p.yaw = Math.atan2(s[0], s[1]); p.pitch = 0; p.anim = 0; p.slot = 0;
    p.lastMoveAt = now; p.inv = freshInventory(); p.reload = null; p.lastShot = [0, 0, 0, 0];
    p.kills = 0; p.dmgDealt = 0; p.place = 0; p.ready = false; p.pick = false; p.weak = null; p.aboard = false; p.landAt = 0; p.ejectAt = 0;
    p.headshots = 0; p.builds = 0; p.stormDmg = 0; p.diedAt = 0; // party-award stats
    p.hist = [];
    spawns[p.id] = s;
  });
  createBots(nBots, now);
  spawnMatchLoot();
  if (!MODE_CFG[match.mode].bus) groundStart(spawns);
  emitTilesReset();
  io.emit('matchStart', {
    t0: match.t0, now, solo: match.solo, mode: match.mode, difficulty: match.difficulty, spawns,
    chests: match.chests.map(c => ({ id: c.id, open: c.open, y: c.y || 0, variant: c.variant || 'chest' })),
    loot: lootList(),
    bots: botInfoList(),
  });
  humans.forEach(sendInv);
  broadcastLobby();
}

// Modes without the blimp: everybody (humans and bots) stands on a spread-out ground spawn from the countdown on, facing the centre, with the mode's loadout.
function groundStart(spawns) {
  const cfg = MODE_CFG[match.mode], parts = participants(), spots = miniSpawns(parts.length);
  parts.forEach((p, i) => {
    const s = spots[i] || SPAWN_RING[i % SPAWN_RING.length];
    p.p = [s[0], 0, s[1]]; p.yaw = Math.atan2(s[0], s[1]);
    p.inv.mats = p.inv.stone = p.inv.metal = cfg.mats; p.sh = cfg.shield;
    if (!p.isBot) spawns[p.id] = [s[0], s[1]];
  });
  miniLoot(spots);
}
function beginOnGround(now) {
  match.storm = newStorm(now);
  match.bus = null;
  for (const p of aliveParticipants()) {
    p.aboard = false; p.lastMoveAt = now; p.mvAt = 0; p.weak = null;
    p.landAt = now; p.ejectAt = now; // landing grace of Easy / Normal bots counts from the start
    if (p.isBot) { p.ai.state = 'GROUND'; p.ai.nextThink = now + rand() * 200; p.ai.stuckAt = now + 1000; p.ai.sx = p.p[0]; p.ai.sz = p.p[2]; }
  }
  botLastAt = now;
  io.emit('phase', { phase: 'PLAYING', solo: match.solo, now });
  checkEnd();
}

function beginPlaying() {
  match.phase = 'PLAYING';
  const now = Date.now();
  match.playAt = now; // survival time base (the blimp ride counts)
  if (!MODE_CFG[match.mode].bus) return beginOnGround(now);
  match.storm = newStorm(now + BUS_MS); // storm timeline starts when the blimp finishes
  // Party Blimp: random line passing within 20 m of the island centre
  const ang = rand() * Math.PI * 2, dx = Math.cos(ang), dz = Math.sin(ang);
  const off = (rand() * 2 - 1) * 20, px = -dz, pz = dx; // passes within 20 m of the arena centre
  match.bus = {
    sx: r2(-dx * 105 + px * off), sz: r2(-dz * 105 + pz * off),
    ex: r2(dx * 105 + px * off), ez: r2(dz * 105 + pz * off),
    y: BUS_Y, dur: BUS_MS, t0: now,
  };
  const bp = busPos(now);
  for (const p of aliveParticipants()) {
    p.aboard = true; p.p = [r2(bp[0]), r2(bp[1]), r2(bp[2])]; p.lastMoveAt = now; p.weak = null;
    if (p.isBot) { p.ai.state = 'BUS'; p.ai.jumpAt = now + BUS_MS * (0.25 + rand() * 0.45); } // bots jump at 25..70% of the flight
  }
  botLastAt = now;
  const b = match.bus;
  io.emit('phase', {
    phase: 'PLAYING', solo: match.solo,
    bus: { sx: b.sx, sz: b.sz, ex: b.ex, ez: b.ez, y: b.y, dur: b.dur }, busT0: b.t0, now,
  });
  checkEnd(); // everyone else may have left during the countdown
}

// ---- Party awards (computed from the end-screen stats rows; AWARDS-BEGIN/END is extracted and unit-tested by awardsTest.mjs, keep it self-contained).
// Each award goes to the row with the highest value (ties: the better placed player) that reaches its minimum; a player gets at most 2 awards
// (the award then goes to the next best player who reaches the minimum). Order of assignment = order of this list = order of the result.
// AWARDS-BEGIN
const AWARD_DEFS = [
  { id: 'sharpshooter', title: 'Sharpshooter', key: 'headshots', min: 1, fmt: (v) => v + (v === 1 ? ' headshot' : ' headshots') },
  { id: 'builder', title: 'Master Builder', key: 'builds', min: 5, fmt: (v) => v + ' pieces built' },
  { id: 'damage', title: 'Damage Leader', key: 'dmg', min: 1, fmt: (v) => v + ' damage' },
  { id: 'survivor', title: 'Survivor', key: 'survived', min: 30, fmt: (v) => Math.floor(v / 60) + ':' + String(Math.floor(v % 60)).padStart(2, '0') + ' alive' },
];
function computeAwards(rows) {
  const out = [], got = new Map();
  for (const def of AWARD_DEFS) {
    let best = null;
    for (const r of rows) {
      const v = Number(r[def.key]) || 0;
      if (v < def.min || (got.get(r.id) || 0) >= 2) continue;
      const bv = best ? (Number(best[def.key]) || 0) : -1;
      if (!best || v > bv || (v === bv && (r.place || 99) < (best.place || 99))) best = r;
    }
    if (!best) continue;
    got.set(best.id, (got.get(best.id) || 0) + 1);
    const value = def.key === 'survived' ? Math.round(Number(best.survived) || 0) : (Number(best[def.key]) || 0);
    out.push({ id: def.id, title: def.title, playerId: best.id, name: best.name, value, label: def.fmt(value) });
  }
  return out;
}
// AWARDS-END

function endMatch(winnerId, reason) {
  if (match.phase !== 'PLAYING') return;
  match.phase = 'ENDED';
  clearDropBox();
  const now = Date.now();
  match.phaseEndsAt = now + 10000;
  const parts = participants();
  parts.forEach(q => cancelUse(q));
  const winner = winnerId ? players.get(winnerId) : null;
  if (winner) { winner.place = 1; winner.wins++; winner.crown = true; }
  // anyone still alive without a place (solo end / tie) gets ranked after the winner
  let next = winner ? 2 : 1;
  parts.filter(p => !p.place && p !== winner).forEach(p => { p.place = next++; });
  const stats = parts.map(p => ({
    id: p.id, name: p.name, color: p.color, char: p.char, kills: p.kills, dmg: Math.round(p.dmgDealt), place: p.place || 99,
    headshots: p.headshots || 0, builds: p.builds || 0,
    survived: Math.max(0, Math.round(((p.alive ? now : (p.diedAt || now)) - (match.playAt || now)) / 100) / 10), // seconds alive since PLAYING began (to elimination or match end)
    stormDmg: Math.round(p.stormDmg || 0),
  })).sort((a, b) => a.place - b.place);
  match.endMsg = { winner: winnerId, reason: reason || '', stats, awards: computeAwards(stats), next: 'lobby', in: 10, solo: match.solo }; // (kept for a player who reconnects during the end screen)
  io.emit('end', match.endMsg);
  broadcastLobby();
}

function backToLobby() {
  match.phase = 'LOBBY';
  resetForMatch();
  lobbyPlayers().forEach(p => { p.inMatch = false; p.alive = false; p.ready = false; p.crown = false; });
  promoteSpectators();
  emitTilesReset();
  io.emit('phase', { phase: 'LOBBY' });
  broadcastLobby();
}

function checkEnd() {
  if (match.phase !== 'PLAYING') return;
  const alive = aliveParticipants();
  if (match.solo) {
    if (alive.length === 0) endMatch(null, 'Test run over');
  } else if (alive.length <= 1) {
    endMatch(alive[0] ? alive[0].id : null, alive[0] ? '' : 'Nobody survived!');
  }
}

function eliminate(victim, byId, w) {
  if (!victim.alive) return;
  if (w === 'void' && !byId && victim.lastHitBy && Date.now() - (victim.lastHitAt || 0) < 6000) byId = victim.lastHitBy;
  victim.alive = false;
  victim.hp = 0;
  victim.diedAt = Date.now(); // survival time
  victim.reload = null;
  cancelUse(victim);
  const left = aliveParticipants().length;
  victim.place = left + 1;
  const killer = byId ? players.get(byId) : null;
  if (killer && killer !== victim) { killer.kills++; killer.totalKills++; }
  if (match.drop && match.drop.holder === victim.id) { match.drop.holder = null; match.drop.holdStart = 0; }
  io.emit('elim', {
    victim: victim.id, by: killer ? killer.id : null, w: w || 'storm', left,
    vname: victim.name, bname: killer ? killer.name : '',
    p: [r2(victim.p[0]), r2(victim.p[1]), r2(victim.p[2])],
  });
  if (match.phase === 'PLAYING') dropInventory(victim); // elimination drops (never after the match ended)
  victim.inv = emptyInventory();
  checkEnd();
  if (!victim.isBot) wrapUp();
}
// INK RUSH: nobody has to watch bots finish a match. When the last person is out, the bots get a few seconds, then the one with the most eliminations (then health) wins.
function wrapUp() {
  const { wrapMs } = MODE_CFG[match.mode], at = match.playAt;
  if (!wrapMs || match.solo || match.phase !== 'PLAYING' || aliveParticipants().some(p => !p.isBot)) return;
  setTimeout(() => {
    if (match.phase !== 'PLAYING' || match.playAt !== at) return; // over already, or another match
    const left = aliveParticipants();
    if (left.some(p => !p.isBot)) return;
    left.sort((a, b) => b.kills - a.kills || (b.hp + b.sh) - (a.hp + a.sh));
    left.forEach((p, i) => { p.place = i + 1; });
    endMatch(left[0] ? left[0].id : null, 'Only bots were left: most eliminations wins');
  }, wrapMs);
}

// random drop point within 0.9 m of the victim on an existing tile (null over the void: the items are lost)
function dropLootPos(victim) {
  const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * 0.9;
  let x = victim.p[0] + Math.cos(a) * rr, z = victim.p[2] + Math.sin(a) * rr;
  if (!tileRecAt(x, z)) { x = victim.p[0]; z = victim.p[2]; }
  if (!tileRecAt(x, z)) return null;
  const ty = 0.15, py = victim.p[1] + 0.15;
  if (victim.p[1] > 1 && blockedXZ(x, z, 0.1, victim.p[1])) { x = victim.p[0]; z = victim.p[2]; } // on a roof: keep the item on the slab
  return { x, z, y: (py > ty && py - ty < 6) ? py : ty };
}

// Elimination drops (contract D): every weapon slot, one ammo item, up to 2 medkits and 2 shield potions.
function dropInventory(victim) {
  const inv = victim.inv;
  if (!inv || victim.aboard) return;
  const src = [r2(victim.p[0]), r2(victim.p[1] + 1.0), r2(victim.p[2])];
  const drop = (k, opts) => {
    const d = dropLootPos(victim);
    if (!d) return;
    spawnLoot(lootItemAt(k, d.x, d.z, Object.assign({ y: d.y }, opts)), src);
  };
  for (let i = 0; i < 4; i++) {
    if (inv.slots[i]) drop('weapon', { w: inv.slots[i], rar: (inv.rar && inv.rar[i]) || 0 });
  }
  let bestK = null, bestN = 0;
  for (const k of AMMO_LOOT_KEYS) {
    if ((inv.ammo[k] || 0) > bestN) { bestN = inv.ammo[k]; bestK = k; }
  }
  if (bestK) drop('ammo', { w: bestK, amt: Math.min(bestN, AMMO_AMT[bestK]) });
  for (let n = Math.min(2, inv.heal || 0); n > 0; n--) drop('heal', {});
  for (let n = Math.min(2, inv.shield || 0); n > 0; n--) drop('shield', {});
}

function applyDamage(victim, amt, byId, w, storm, head) {
  if (!victim.alive || victim.away || amt <= 0 || match.phase !== 'PLAYING') return; // style6 N1: a player inside the reconnect grace period cannot be hurt (nor by the Gloom)
  if (byId && !storm && !victim.isBot) { const b0 = players.get(byId); if (b0 && b0.isBot && b0.ai && b0.ai.diff && b0.ai.diff.dmg < 1) amt = Math.max(1, Math.round(amt * b0.ai.diff.dmg)); } // BOT_DIFF.dmg
  let sa = 0;
  if (!storm) { sa = Math.min(victim.sh, amt); victim.sh -= sa; }
  const ha = Math.min(victim.hp, amt - sa);
  victim.hp -= ha;
  if (storm) victim.stormDmg = (victim.stormDmg || 0) + ha; // party-award stat: damage taken from the storm
  const by = byId ? players.get(byId) : null;
  if (by && by !== victim) {
    by.dmgDealt += sa + ha;
    if (head) by.headshots = (by.headshots || 0) + 1; // party-award stat: one per victim per volley (lag-compensated hits go through the same path)
    victim.lastHitBy = by.id; victim.lastHitAt = Date.now(); victim.lhx = by.p[0]; victim.lhz = by.p[2]; // bots turn toward their attacker
    if (victim.isBot && victim.ai && victim.inv && victim.inv.mats >= WALL_COST && victim.p[1] >= -0.2 && (!victim.ai.defWallAt || victim.lastHitAt - victim.ai.defWallAt > 6000) && rand() < 0.45 * victim.ai.diff.build) { // diff.build: 1 on 'hard' (BOT_DIFF)
      victim.ai.defWallAt = victim.lastHitAt;
      botDefensiveWall(victim, by);
    }
  }
  const dmgEv = {
    to: victim.id, by: byId || null, amt: Math.round(sa + ha), sa: Math.round(sa), ha: Math.round(ha),
    hp: Math.round(victim.hp), sh: Math.round(victim.sh), storm: !!storm,
    p: [r2(victim.p[0]), r2(victim.p[1] + 2.0), r2(victim.p[2])],
    head: !!head,
  };
  if (by) dmgEv.src = [r2(by.p[0]), r2(by.p[1]), r2(by.p[2])]; // shooter position (storm damage has no src)
  io.emit('dmg', dmgEv);
  if (victim.hp <= 0) eliminate(victim, byId, w);
}

// ---------------------------------------------------------------- builds
function canonicalWall(gx, gz, dir) {
  if (dir === 2) return { gx, gz: gz - 1, d: 0 };
  if (dir === 3) return { gx: gx - 1, gz, d: 1 };
  return { gx, gz, d: dir };
}
// Ramp: walkable incline over one 4 m cell, rising 3 m toward dir (0 +z, 1 +x, 2 -z, 3 -x).
// Surface height = y + t * 3, t = 0..1 across the cell (KEEP IDENTICAL to rampCoef/rampBaseY in public/game.js).
function rampCoef(gx, gz, dir) {
  const x0 = gx * GRID, z0 = gz * GRID, x1 = x0 + GRID, z1 = z0 + GRID;
  if (dir === 0) return [0, 1 / GRID, -z0 / GRID];
  if (dir === 1) return [1 / GRID, 0, -x0 / GRID];
  if (dir === 2) return [0, -1 / GRID, z1 / GRID];
  return [-1 / GRID, 0, x1 / GRID];
}
// Levels (3 m each): floor top / ramp base y = 3L - 0.1, wall base y0 = 3L - 0.25 (box height WALL_H). KEEP IDENTICAL in public/game.js.
const lvlY = (lvl) => r2(LVL_H * lvl - 0.1);
const wallY0 = (lvl) => r2(LVL_H * lvl - 0.25);
// Ray vs the ramp's inclined plane, limited to its cell. Returns distance or -1.
function rayRamp(o, d, w, maxT) {
  const [a, b, c] = rampCoef(w.gx, w.gz, w.dir);
  const den = d[1] - 3 * (a * d[0] + b * d[2]);
  if (Math.abs(den) < 1e-6) return -1;
  const s = (w.y + 3 * (a * o[0] + b * o[2] + c) - o[1]) / den;
  if (s < 0 || s > maxT) return -1;
  const x = o[0] + d[0] * s, z = o[2] + d[2] * s;
  const x0 = w.gx * GRID, z0 = w.gz * GRID;
  return (x >= x0 && x <= x0 + GRID && z >= z0 && z <= z0 + GRID) ? s : -1;
}

// Wall sits at `base` (= wallY0(level)) and is WALL_H tall. KEEP IDENTICAL to wallBox/wallEditBoxes in public/game.js.
function wallBox(gx, gz, d, base = -0.25) {
  if (d === 0) {
    const z = (gz + 1) * GRID, xa = gx * GRID, xb = xa + GRID;
    return [xa, base, z - 0.125, xb, r2(base + WALL_H), z + 0.125];
  }
  const x = (gx + 1) * GRID, za = gz * GRID, zb = za + GRID;
  return [x - 0.125, base, za, x + 0.125, r2(base + WALL_H), zb];
}
function wallEditBoxes(gx, gz, d, base = -0.25, edit = 0) {
  const e = edit | 0;
  if (e === 0) return [wallBox(gx, gz, d, base)];
  if (e === 3) { // low wall (1.25 m)
    const w = wallBox(gx, gz, d, base);
    w[4] = r2(base + 1.25);
    return [w];
  }
  const c0 = d === 0 ? gx * GRID : gz * GRID;
  const p = d === 0 ? (gz + 1) * GRID : (gx + 1) * GRID;
  const top = r2(base + WALL_H);
  const span = (a, b, y0, y1) => d === 0 ? [a, y0, p - 0.125, b, y1, p + 0.125] : [p - 0.125, y0, a, p + 0.125, y1, b];
  if (e === 1) { // doorway (1.6 m wide, 2.25 m high)
    return [span(c0, c0 + 1.2, base, top), span(c0 + 2.8, c0 + 4, base, top), span(c0 + 1.2, c0 + 2.8, r2(base + 2.25), top)];
  }
  // e === 2: window
  return [
    span(c0, c0 + 4, base, r2(base + 1.05)),
    span(c0, c0 + 1.2, r2(base + 1.05), r2(base + 2.15)),
    span(c0 + 2.8, c0 + 4, r2(base + 1.05), r2(base + 2.15)),
    span(c0, c0 + 4, r2(base + 2.15), top),
  ];
}
// Geometry of one build piece (no validation). Stored fields: key, kind, gx, gz, d (wall) / dir (ramp), lvl, y (wall base y0 / floor top / ramp base),
// base (walls), box(es) for hitscan + collision, bb = overlap volume; cx/cz = piece centre (reach test), tx/tz = point whose tile carries the piece.
function makePiece(kind, gx, gz, dir, lvl) {
  const x0 = gx * GRID, z0 = gz * GRID, cx = x0 + GRID / 2, cz = z0 + GRID / 2;
  if (kind === 'wall') {
    const c = canonicalWall(gx, gz, dir), base = wallY0(lvl), box = wallBox(c.gx, c.gz, c.d, base);
    return { key: `${c.gx},${c.gz},${c.d}@${lvl}`, kind, gx: c.gx, gz: c.gz, d: c.d, lvl, y: base, base, edit: 0, mask: 0, box, boxes: [box], bb: box,
      cx: (box[0] + box[3]) / 2, cz: (box[2] + box[5]) / 2, tx: c.gx * GRID + GRID / 2, tz: c.gz * GRID + GRID / 2 };
  }
  const y = lvlY(lvl);
  if (kind === 'ramp') return { key: `${gx},${gz}|ramp@${lvl}`, kind, gx, gz, dir, lvl, y, box: null, bb: [x0, y, z0, x0 + GRID, r2(y + LVL_H), z0 + GRID], cx, cz, tx: cx, tz: cz };
  if (kind === 'floor') {
    const fb = [x0, r2(y - 0.2), z0, x0 + GRID, y, z0 + GRID];
    return { key: `${gx},${gz}|floor@${lvl}`, kind, gx, gz, lvl, y, edit: 0, mask: 0, box: fb, boxes: [fb], bb: fb, cx, cz, tx: cx, tz: cz };
  }
  return { key: `${gx},${gz}|pad`, kind: 'pad', gx, gz, lvl: 0, y: 0, box: null, bb: [x0, 0, z0, x0 + GRID, 0.3, z0 + GRID], cx, cz, tx: cx, tz: cz };
}
const RAMP_DX = [0, 1, 0, -1], RAMP_DZ = [1, 0, -1, 0]; // ramp dir 0 +z, 1 +x, 2 -z, 3 -x
function hasFloorOrRamp(gx, gz, lvl) { return match.builds.has(`${gx},${gz}|floor@${lvl}`) || match.builds.has(`${gx},${gz}|ramp@${lvl}`); }
// Is there a piece directly below (level - 1) that carries this one?
function buildSupported(pc) {
  const below = pc.lvl - 1, B = match.builds;
  if (pc.kind === 'wall') { // same edge one level down, or a floor / ramp under either cell the edge separates
    return B.has(`${pc.gx},${pc.gz},${pc.d}@${below}`) || hasFloorOrRamp(pc.gx, pc.gz, below)
      || hasFloorOrRamp(pc.d === 0 ? pc.gx : pc.gx + 1, pc.d === 0 ? pc.gz + 1 : pc.gz, below);
  }
  const gx = pc.gx, gz = pc.gz;
  if (hasFloorOrRamp(gx, gz, below)) return true; // same cell
  if (B.has(`${gx},${gz},0@${below}`) || B.has(`${gx},${gz - 1},0@${below}`) || B.has(`${gx},${gz},1@${below}`) || B.has(`${gx - 1},${gz},1@${below}`)) return true; // a wall below on any edge
  for (let k = 0; k < 4; k++) { // the top end of a ramp one level down that points into this cell
    const r = B.get(`${gx - RAMP_DX[k]},${gz - RAMP_DZ[k]}|ramp@${below}`);
    if (r && r.dir === k) return true;
  }
  return false;
}
// Reach, support, tile, overlap and cap checks for piece pc placed by p; sets pc.tk. Returns true when the piece may be built.
const BUILD_DEBUG = !!process.env.BUILD_DEBUG; // test knob: log why a build was rejected
function buildAllowed(pc, p, now) {
  const fy = p.p[1], no = (why) => { if (BUILD_DEBUG) console.log('[build] rejected', pc.key, why); return false; };
  if (Math.hypot(pc.cx - p.p[0], pc.cz - p.p[2]) > BUILD_REACH || Math.abs(pc.y - fy) > 6) return no('reach');
  if (pc.lvl > 0 && fy < LVL_H * pc.lvl - 0.8 && !buildSupported(pc)) return no('unsupported'); // you stand at that level, or something is below it
  const trec = tileRecAt(pc.tx, pc.tz);
  if (pc.lvl === 0 && (!trec || !recSolid(trec, now))) return no('no tile'); // ground pieces need a solid tile; higher ones may bridge the void
  if (match.builds.has(pc.key) || match.builds.size >= BUILD_CAP) return no('occupied / cap');
  if (buildBlocked(pc.bb, p.id, pc.kind === 'wall')) return no('overlap'); // no building inside a solid or another player
  pc.tk = trec ? trec.T.k : null; // tile that carries the piece (pieces with a tk go when it drops); null = over the void, persists
  return true;
}
if (BUILD_DEBUG) app.get('/debug/botblocked', (req, res) => res.json({ blocked: botBlocked(Number(req.query.x), Number(req.query.z), Number(req.query.y) || 0) })); // test knob (editTest): would a bot at (x, y, z) be blocked by a solid / build
function floorEditBoxes(gx, gz, y, edit = 0) {
  const x0 = gx * GRID, z0 = gz * GRID;
  return [(edit | 0) === 1 ? [x0, y - 0.2, z0, x0 + GRID, y, z0 + 2] : [x0, y - 0.2, z0, x0 + GRID, y, z0 + GRID]];
}
// ---- build editing (style6 Z3). Every wall / floor is a 3x3 grid of tiles; bit (row * 3 + col) of `mask` set = that tile is CUT OUT (0 = solid piece).
// Wall: col runs along the wall (low x / low z first), row 0 is the bottom. Floor: col = x, row = z (low first). KEEP IDENTICAL to maskRects / wallMaskBoxes / floorMaskBoxes in public/game.js.
// The collision / hitscan boxes are rebuilt from the mask, so a cut-out tile can be walked or shot through. All nine tiles cut (511) is refused: pickaxe the piece instead.
const EDIT_ALL = 511, EDIT_MIN_MS = 60, TILE_EDGE = [0, GRID / 3, GRID * 2 / 3, GRID];
const validEditMask = (m) => Number.isInteger(m) && m >= 0 && m < EDIT_ALL;
function maskRects(mask) { // solid tiles merged into rectangles [c0, c1, r0, r1] (exclusive ends): horizontal runs, then equal runs of consecutive rows stack
  const out = [];
  for (let r = 0; r < 3; r++) {
    let c = 0;
    while (c < 3) {
      if ((mask >> (r * 3 + c)) & 1) { c++; continue; }
      let e = c;
      while (e < 3 && !((mask >> (r * 3 + e)) & 1)) e++;
      const up = out.find(q => q[0] === c && q[1] === e && q[3] === r);
      if (up) up[3] = r + 1; else out.push([c, e, r, r + 1]);
      c = e;
    }
  }
  return out;
}
function wallMaskBoxes(gx, gz, d, base, mask) {
  if (!mask) return [wallBox(gx, gz, d, base)];
  const c0 = d === 0 ? gx * GRID : gz * GRID, p = d === 0 ? (gz + 1) * GRID : (gx + 1) * GRID;
  return maskRects(mask).map(([a, b, r0, r1]) => {
    const lo = r2(c0 + TILE_EDGE[a]), hi = r2(c0 + TILE_EDGE[b]), y0 = r2(base + WALL_H * r0 / 3), y1 = r2(base + WALL_H * r1 / 3);
    return d === 0 ? [lo, y0, p - 0.125, hi, y1, p + 0.125] : [p - 0.125, y0, lo, p + 0.125, y1, hi];
  });
}
function floorMaskBoxes(gx, gz, y, mask) {
  const x0 = gx * GRID, z0 = gz * GRID;
  if (!mask) return [[x0, r2(y - 0.2), z0, x0 + GRID, y, z0 + GRID]];
  return maskRects(mask).map(([a, b, r0, r1]) => [r2(x0 + TILE_EDGE[a]), r2(y - 0.2), r2(z0 + TILE_EDGE[r0]), r2(x0 + TILE_EDGE[b]), y, r2(z0 + TILE_EDGE[r1])]);
}
function botDefensiveWall(bot, attacker) {
  const dx = attacker.p[0] - bot.p[0], dz = attacker.p[2] - bot.p[2];
  const dir = Math.abs(dz) >= Math.abs(dx) ? (dz > 0 ? 0 : 2) : (dx > 0 ? 1 : 3);
  const gx = Math.floor((bot.p[0] + (Math.abs(dz) < Math.abs(dx) ? Math.sign(dx) * 1.8 : 0)) / GRID);
  const gz = Math.floor((bot.p[2] + (Math.abs(dz) >= Math.abs(dx) ? Math.sign(dz) * 1.8 : 0)) / GRID);
  const pc = makePiece('wall', gx, gz, dir, 0);
  if (!buildAllowed(pc, bot, Date.now())) return;
  bot.inv.mats -= WALL_COST;
  bot.builds = (bot.builds || 0) + 1; // party-award stat
  pc.hp = BUILD_HP.wall.wood; pc.mat = 'wood'; pc.by = bot.id;
  match.builds.set(pc.key, pc);
  io.emit('build', { key: pc.key, kind: 'wall', hp: pc.hp, by: bot.id, y: pc.y, lvl: 0, base: pc.base, edit: 0, mask: 0, mat: 'wood' });
}

// ---------------------------------------------------------------- hitscan
// Lag compensation: victim position at server time tMs, interpolated from the 20 Hz history (clamped to oldest/newest; current pos if empty).
const _hp = [0, 0, 0];
function histPos(victim, tMs) {
  const h = victim.hist;
  if (!h || h.length === 0) return victim.p;
  const n = h.length;
  if (tMs <= h[0].t) { _hp[0] = h[0].x; _hp[1] = h[0].y; _hp[2] = h[0].z; return _hp; }
  const l = h[n - 1];
  if (tMs >= l.t) { _hp[0] = l.x; _hp[1] = l.y; _hp[2] = l.z; return _hp; }
  let i = n - 1;
  while (i > 0 && h[i - 1].t > tMs) i--; // h[i-1].t <= tMs < h[i].t
  const a = h[i - 1], b = h[i], k = (tMs - a.t) / Math.max(1, b.t - a.t);
  _hp[0] = a.x + (b.x - a.x) * k; _hp[1] = a.y + (b.y - a.y) * k; _hp[2] = a.z + (b.z - a.z) * k;
  return _hp;
}

const _solidHit = { type: 'solid' };
// Does the ray (limited to maxT) cross the x/z rectangle? (2D slab test; y ignored)
function rayHitsRect(o, d, x0, z0, x1, z1, maxT) {
  let tmin = 0, tmax = maxT;
  const dx = d[0], dz = d[2];
  if (Math.abs(dx) < 1e-9) { if (o[0] < x0 || o[0] > x1) return false; } else {
    let a = (x0 - o[0]) / dx, b = (x1 - o[0]) / dx;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > tmin) tmin = a; if (b < tmax) tmax = b;
    if (tmax < tmin) return false;
  }
  if (Math.abs(dz) < 1e-9) { if (o[2] < z0 || o[2] > z1) return false; } else {
    let a = (z0 - o[2]) / dz, b = (z1 - o[2]) / dz;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > tmin) tmin = a; if (b < tmax) tmax = b;
    if (tmax < tmin) return false;
  }
  return true;
}
// rewindMs > 0 rewinds only the PLAYER hit boxes (walls / solids / builds / terrain stay current).
function traceShot(o, d, range, shooterId, rewindMs = 0) {
  let best = range, hit = null;
  // solids: only tiles whose (3 m inflated) footprint the ray crosses; every solid belongs to a tile's T.solids (the landed supply drop is pushed there too)
  const tl = tileList();
  for (let i = 0, n = tl.length; i < n; i++) {
    const T = tl[i].T, cx = T.gx * TILE, cz = T.gz * TILE, H = TILE / 2 + 3;
    if (!rayHitsRect(o, d, cx - H, cz - H, cx + H, cz + H, best)) continue;
    const S = T.solids;
    for (let j = 0, m = S.length; j < m; j++) {
      const t = rayAABB(o, d, S[j], best);
      if (t >= 0 && t < best) { best = t; hit = _solidHit; }
    }
  }
  for (const w of match.builds.values()) {
    if (w.kind === 'ramp') {
      const t = rayRamp(o, d, w, best);
      if (t >= 0 && t < best) { best = t; hit = { type: 'wall', wall: w }; }
      continue;
    }
    const bs = w.boxes || (w.box ? [w.box] : null);
    if (!bs) continue;
    for (const bx of bs) {
      const t = rayAABB(o, d, bx, best);
      if (t >= 0 && t < best) { best = t; hit = { type: 'wall', wall: w }; }
    }
  }
  const tRew = rewindMs > 0 ? Date.now() - Math.min(rewindMs, 350) : 0;
  for (const p of players.values()) { // (humans + bots; no array allocation, bots call this a lot)
    if (!p.inMatch || !p.alive || p.aboard || p.away || p.id === shooterId) continue; // (p.away: a ghost for bullets while it reconnects)
    const pp = tRew ? histPos(p, tRew) : p.p;
    const box = [pp[0] - PLAYER_HALF, pp[1], pp[2] - PLAYER_HALF, pp[0] + PLAYER_HALF, pp[1] + PLAYER_H, pp[2] + PLAYER_HALF];
    const t = rayAABB(o, d, box, best);
    if (t >= 0 && t < best) { best = t; hit = { type: 'player', player: p, y: pp[1] }; }
  }
  const e = [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best];
  return { t: best, e, hit };
}

// ---------------------------------------------------------------- loot
function pickWeighted(table) { // table: { key: weight }
  const keys = Object.keys(table);
  let tot = 0;
  for (const k of keys) tot += table[k];
  let r = rand() * tot;
  for (const k of keys) { r -= table[k]; if (r < 0) return k; }
  return keys[keys.length - 1];
}
function rollRarity(bias = 0) {
  let r = rand() * RARITY_W.reduce((a, b) => a + b, 0), i = 0;
  for (; i < RARITY_W.length - 1; i++) { r -= RARITY_W[i]; if (r < 0) break; }
  return Math.min(4, i + bias);
}
function rollWeaponKey(rar) {
  const w = pickWeighted(WEAPON_W);
  return (w === 'arc' && rar < 3) ? 'ar' : w;
}
// true if (x,z) lies within `m` metres (horizontally) of any solid box
// y = standing level (0 on the ground, 3.5 on a roof): only boxes in the body band [y+0.2, y+1.8] block; above ground the point must be supported by a box top at y.
function blockedXZ(x, z, m, y = 0) {
  const rec = tileRecAt(x, z);
  if (!rec) return true;
  const lo = y + 0.2, hi = y + 1.8;
  let sup = y < 1;
  for (const b of rec.T.solids) {
    if (b[4] > lo && b[1] < hi && x > b[0] - m && x < b[3] + m && z > b[2] - m && z < b[5] + m) return true;
    if (!sup && Math.abs(b[4] - y) < 0.06 && x > b[0] && x < b[3] && z > b[2] && z < b[5]) sup = true;
  }
  return !sup;
}
// is (x,z) under a house roof slab (bots never land there)
function underRoof(x, z) {
  const rec = tileRecAt(x, z);
  if (!rec) return false;
  for (const h of rec.T.houses) if (Math.abs(x - h.x) < h.w / 2 + 0.3 && Math.abs(z - h.z) < h.d / 2 + 0.3) return true;
  return false;
}
// does a build box overlap a solid or a player? (resting on top of a solid, tops <= base + 0.35, is fine)
function buildBlocked(bb, selfId, incSelf) {
  const e = 0.02;
  for (const a of match.solids) {
    if (a[4] <= bb[1] + 0.35) continue;
    if (a[0] < bb[3] - e && a[3] > bb[0] + e && a[1] < bb[4] - e && a[4] > bb[1] + e && a[2] < bb[5] - e && a[5] > bb[2] + e) return true;
  }
  for (const q of players.values()) {
    if (!q.inMatch || !q.alive || q.aboard || (q.id === selfId && !incSelf)) continue;
    const x = q.p[0], y = q.p[1], z = q.p[2], h = q.id === selfId ? 0.4 : PLAYER_HALF; // own body = the client's 0.4 m radius
    if (x - h < bb[3] - e && x + h > bb[0] + e && y < bb[4] - e && y + PLAYER_H > bb[1] + e && z - h < bb[5] - e && z + h > bb[2] + e) return true;
  }
  return false;
}
function lootItemAt(k, x, z, opts = {}) {
  const it = { id: '', k, rar: opts.rar || 0, x: r2(x), y: r2(opts.y !== undefined ? opts.y : 0.15), z: r2(z), amt: 0 };
  if (k === 'weapon') it.w = opts.w;
  else if (k === 'ammo') { it.w = opts.w; it.amt = opts.amt !== undefined ? opts.amt : AMMO_AMT[opts.w]; }
  else if (k === 'heal') it.amt = 30;
  else if (k === 'shield') it.amt = 35;
  return it;
}
function rollLootItem(x, z, biasRar = 0, kind = null) {
  const k = kind || pickWeighted(KIND_W);
  if (k === 'weapon') {
    const rar = rollRarity(biasRar);
    return lootItemAt('weapon', x, z, { w: rollWeaponKey(rar), rar });
  }
  if (k === 'ammo') {
    const w = pickWeighted({ pistol: WEAPON_W.pistol, ar: WEAPON_W.ar, sg: WEAPON_W.sg, smg: WEAPON_W.smg, sniper: WEAPON_W.sniper });
    return lootItemAt('ammo', x, z, { w });
  }
  return lootItemAt(k, x, z);
}
function insertLoot(item) { // no event
  item.id = 'L' + (++match.lootCounter);
  match.loot.set(item.id, item);
  return item;
}
// src (arg or item.src) = [x,y,z] the item flies in from; it only travels in the 'lootAdd' event, never in stored items / welcome / matchStart lists.
function spawnLoot(item, src) {
  const s = vec3(src) || vec3(item.src);
  delete item.src;
  insertLoot(item);
  io.emit('lootAdd', s ? Object.assign({}, item, { src: s.map(r2) }) : item);
  return item;
}
function lootList() { return [...match.loot.values()]; }
// a random valid point near (cx,cz), r in [rMin,rMax]; null if none found in 30 tries
function lootPointNear(cx, cz, rMin, rMax, y = 0) {
  for (let i = 0; i < 30; i++) {
    const a = rand() * Math.PI * 2, rr = rMin + rand() * (rMax - rMin);
    const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    if (!blockedXZ(x, z, 0.5, y)) return [x, z];
  }
  return null;
}
function spawnMatchLoot() {
  match.loot.clear();
  match.lootCounter = 0;
  for (const rec of match.tiles.values()) tileLoot(rec.T, false);
}

// Gives player p weapon w at rarity rar (see contract: upgrade / first empty slot / replace selected slot).
function placeWeapon(p, w, rar) {
  const W = WEAPONS[w];
  if (!W) return;
  rar = clamp(Math.floor(rar || 0), 0, 4);
  const inv = p.inv, half = Math.floor(W.reserve / 2);
  let i = inv.slots.indexOf(w);
  if (i >= 0) {
    if (rar > inv.rar[i]) { inv.rar[i] = rar; inv.mag[i] = W.mag; }
  } else {
    i = inv.slots.indexOf(null);
    if (i < 0) { // all slots full: replace the selected slot, dropping the old weapon at the player's feet
      i = p.slot;
      const old = inv.slots[i];
      if (old) {
        const y = Math.max(0.15, p.p[1] + 0.15);
        spawnLoot(lootItemAt('weapon', p.p[0], p.p[2], { w: old, rar: inv.rar[i] || 0, y }), [r2(p.p[0]), r2(p.p[1] + 1.0), r2(p.p[2])]);
      }
      if (p.reload && p.reload.slot === i) p.reload = null;
    }
    inv.slots[i] = w; inv.mag[i] = W.mag; inv.rar[i] = rar;
  }
  inv.ammo[w] = Math.min(999, (inv.ammo[w] || 0) + half);
}

// Picks up a loot item (caller has validated range). Returns true if taken.
function pickupItem(p, item) {
  if (!item || !match.loot.has(item.id)) return false;
  if (item.k === 'heal' && (p.inv.heal || 0) >= STACK_CAP) { emitTo(p, 'toast', { msg: 'Patch Pack stack full' }); return false; }
  if (item.k === 'shield' && (p.inv.shield || 0) >= STACK_CAP) { emitTo(p, 'toast', { msg: 'Fizz Can stack full' }); return false; }
  match.loot.delete(item.id);
  if (item.k === 'weapon') placeWeapon(p, item.w, item.rar);
  else if (item.k === 'ammo') p.inv.ammo[item.w] = Math.min(999, (p.inv.ammo[item.w] || 0) + item.amt);
  else if (item.k === 'heal') p.inv.heal = Math.min(STACK_CAP, (p.inv.heal || 0) + 1);
  else if (item.k === 'shield') p.inv.shield = Math.min(STACK_CAP, (p.inv.shield || 0) + 1);
  io.emit('lootGone', { id: item.id, by: p.id });
  sendInv(p);
  return true;
}

// Opens a chest (caller has validated range / aboard). Returns true if opened.
function openChest(p, c) {
  if (!c || c.open) return false;
  c.open = true;
  for (const wk of p.inv.slots) { // ammo for every weapon type currently held: one full magazine each
    if (wk && WEAPONS[wk]) p.inv.ammo[wk] = Math.min(999, (p.inv.ammo[wk] || 0) + WEAPONS[wk].mag);
  }
  p.inv.mats += 50;
  const shield = rand() < 0.5;
  if (shield) p.sh = Math.min(100, p.sh + 50);
  const arc = rand() < ARC_CHEST_CHANCE;
  if (arc) placeWeapon(p, 'arc', 4);
  io.emit('chest', { id: c.id, by: p.id, shield, arc });
  // spill: one weapon (rarity biased up a tier) and one consumable next to the chest
  const cy = c.y || 0; // roof-deck chests sit at y 3.5 and their loot lands on the roof
  const chestTop = [r2(c.x), r2(cy + 0.9), r2(c.z)]; // items pop out of the chest top
  const pt1 = lootPointNear(c.x, c.z, 1.2, 2.2, cy);
  if (pt1) { const it = rollLootItem(pt1[0], pt1[1], 1, 'weapon'); if (cy) it.y = r2(cy + 0.15); spawnLoot(it, chestTop); }
  const pt2 = lootPointNear(c.x, c.z, 1.2, 2.2, cy);
  if (pt2) { const it = rollLootItem(pt2[0], pt2[1], 0, pickWeighted({ ammo: KIND_W.ammo, heal: KIND_W.heal, shield: KIND_W.shield })); if (cy) it.y = r2(cy + 0.15); spawnLoot(it, chestTop); }
  sendInv(p);
  return true;
}

// Fires p's weapon in `slot` (gating, hitscan, damage, arc chain, events). Returns true if a shot was fired.
// o = ray origin (array|any; falls back to the eye), d = direction, ds = optional pellet directions.
function fireFrom(p, slot, o, d, ds) {
  slot = clamp(Math.floor(num(slot, p.slot)), 0, 3);
  const wk = p.inv.slots[slot];
  if (!wk) return false;
  const W = WEAPONS[wk];
  const now = Date.now();
  if (p.reload) return false;
  // fire-rate gate with one shot of jitter allowance (packets often arrive bunched on Wi-Fi);
  // the long-run rate can never exceed W.rate
  const iv = 1000 / W.rate;
  const readyAt = p.lastShot[slot];
  if (now < readyAt - iv) return false;
  if (p.inv.mag[slot] <= 0) { p.slot = slot; startReload(p); return false; } // reload the weapon that clicked empty, not whatever slot was last synced
  o = vec3(o); d = vec3(d);
  if (!d) return false;
  const eye = [p.p[0], p.p[1] + EYE, p.p[2]];
  if (!o || Math.hypot(o[0] - eye[0], o[1] - eye[1], o[2] - eye[2]) > 2.5) o = eye;
  const dl = Math.hypot(d[0], d[1], d[2]);
  if (dl < 1e-6) return false;
  d = d.map(v => v / dl);
  p.inv.mag[slot]--;
  if (p.using) cancelUse(p); // shooting interrupts a medkit / shield potion
  p.lastShot[slot] = Math.max(readyAt, now) + iv; // = time the next shot is due
  p.slot = slot;
  const baseDmg = Math.round(W.dmg * RARITY_DMG[(p.inv.rar && p.inv.rar[slot]) || 0]);

  let dirs = [d];
  if (W.pellets > 1) {
    const src = Array.isArray(ds) ? ds.slice(0, W.pellets) : [];
    dirs = src.map(vec3).filter(Boolean).map(v => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return v.map(x => x / l);
    }).filter(v => v[0] * d[0] + v[1] * d[1] + v[2] * d[2] > 0.97);
    while (dirs.length < W.pellets) dirs.push(d);
  }
  // lag compensation: humans with a reported RTT shoot against where targets were rtt/2 + 100 ms ago (max 350)
  const rewindMs = (!p.isBot && p.rtt > 0) ? clamp(p.rtt / 2 + 100, 0, 350) : 0;
  const perVictim = new Map();
  const headVictims = new Set(); // victims that took at least one headshot this volley
  const ends = [];
  for (const dir of dirs) {
    const res = traceShot(o, dir, W.range, p.id, rewindMs);
    ends.push(res.e.map(r2));
    if (!res.hit) continue;
    let dmg = baseDmg;
    if (W.falloff && res.t > W.falloff) dmg *= clamp(1 - (res.t - W.falloff) / 30, 0.3, 1);
    if (res.hit.type === 'player') {
      const vp = res.hit.player;
      if (o[1] + dir[1] * res.t >= res.hit.y + HEAD_Y) { // headshot (relative to where the victim was when rewound)
        dmg *= HEAD_MULT[wk] !== undefined ? HEAD_MULT[wk] : HEAD_MULT.default;
        headVictims.add(vp);
      }
      perVictim.set(vp, (perVictim.get(vp) || 0) + dmg);
    } else if (res.hit.type === 'wall') {
      const wl = res.hit.wall;
      wl.hp -= dmg;
      if (wl.hp <= 0) {
        match.builds.delete(wl.key);
        io.emit('unbuild', { key: wl.key });
      } else io.emit('whit', { key: wl.key, hp: Math.round(wl.hp), amt: Math.round(dmg), by: p.id, p: res.e.map(r2) });
    }
  }
  // Arc Blaster: one chain jump from the first victim to the nearest other alive player within range, line of sight required
  let chainTarget = null, chainAmt = 0;
  if (wk === 'arc' && perVictim.size) {
    const first = perVictim.keys().next().value;
    const from = [first.p[0], first.p[1] + 1.0, first.p[2]];
    let bestD = ARC_CHAIN_R + 1e-6;
    for (const q of aliveParticipants()) {
      if (q === first || q.id === p.id || q.away) continue;
      const to = [q.p[0], q.p[1] + 1.0, q.p[2]];
      const dist = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
      if (dist >= bestD) continue;
      const cd = dist < 1e-6 ? [0, 1, 0] : [(to[0] - from[0]) / dist, (to[1] - from[1]) / dist, (to[2] - from[2]) / dist];
      const tr = traceShot(from, cd, dist, first.id); // (skip the first victim: the ray starts inside its box, which would hide every wall behind it)
      if (tr.hit && tr.hit.type !== 'player') continue; // blocked by solid / build / terrain
      bestD = dist; chainTarget = q;
    }
    if (chainTarget) chainAmt = Math.round(baseDmg * ARC_CHAIN_MULT);
  }
  const shotEv = { by: p.id, w: wk, o: o.map(r2), e: ends[0], es: ends.length > 1 ? ends : undefined };
  if (wk === 'arc') shotEv.ch = chainTarget ? [[r2(chainTarget.p[0]), r2(chainTarget.p[1] + 1.0), r2(chainTarget.p[2])]] : [];
  io.emit('shot', shotEv);
  for (const [victim, amt] of perVictim) applyDamage(victim, Math.round(amt), p.id, wk, false, headVictims.has(victim));
  if (chainTarget) applyDamage(chainTarget, chainAmt, p.id, wk, false, false);
  if (p.inv.mag[slot] <= 0 && p.inv.ammo[wk] > 0) startReload(p);
  else sendInv(p);
  return true;
}

// ---------------------------------------------------------------- consumables (medkit / shield potion)
// Bots call these directly. kind = 'heal' | 'shield'. startUse returns true if a use began; cancelUse true if one was cancelled.
function startUse(p, kind) {
  if (kind !== 'heal' && kind !== 'shield') return false;
  if (!p.inMatch || !p.alive || match.phase !== 'PLAYING' || p.aboard) return false;
  if (p.using) {
    if (p.using.kind === kind) return false; // already using this one (client cancels with 'cancelUse')
    cancelUse(p); // using the other kind switches over
  }
  if ((p.inv[kind] || 0) <= 0) return false;
  if (kind === 'heal' ? p.hp >= 100 : p.sh >= 100) return false;
  const ms = USE_MS[kind];
  p.using = { kind, until: Date.now() + ms };
  emitTo(p, 'useStart', { kind, ms });
  return true;
}

function cancelUse(p) {
  if (!p.using) return false;
  const kind = p.using.kind;
  p.using = null;
  emitTo(p, 'useCancel', { kind });
  return true;
}

function updateUses(now) {
  for (const p of _parts) { // (called from the tick after refreshParts)
    const u = p.using;
    if (!u || now < u.until) continue;
    if (!p.alive || p.aboard) { cancelUse(p); continue; }
    p.using = null;
    if ((p.inv[u.kind] || 0) > 0) {
      p.inv[u.kind]--;
      if (u.kind === 'heal') p.hp = Math.min(100, p.hp + USE_GAIN);
      else p.sh = Math.min(100, p.sh + USE_GAIN);
    }
    emitTo(p, 'useDone', { kind: u.kind });
    sendInv(p);
  }
}

// ---------------------------------------------------------------- bots
// Server-controlled players (isBot, ids 'bot1'..., no socket). They live in `players`, so snapshots, damage, storm, eliminations and
// end stats treat them like humans. updateBots() runs from the PLAYING tick:
//   BUS (aboard until jumpAt) -> FALL (dive, then glide, to a landing target) -> GROUND (think every 150-250 ms, act every tick).
// GROUND think order: storm > heal > fight > loot > visit houses. Difficulty is HARD but fair: no wall-hacks (they only know what they
// can see plus a 2.5 s memory and whoever just shot them), normal weapon stats and fire rates, turning speed is limited.
const BOT_NAMES = ['Pixel', 'Waffles', 'Turbo', 'Nova', 'Biscuit', 'Zippy', 'Mochi', 'Blaze', 'Pepper', 'Gizmo', 'Sprout', 'Comet'];
const BOT_SKILL = clamp(Number(process.env.BOT_SKILL) || 1, 0.5, 1.5);                         // test knob: multiplies every bot's lvl
const BOT_PREF = { pistol: 14, ar: 18, smg: 12, sg: 6, sniper: 60, gold: 20, arc: 14 };       // preferred fight distance (m)
const BOT_FIRE_R = { pistol: 55, ar: 80, smg: 50, sg: 22, sniper: 120, gold: 90, arc: 28 };   // farthest distance a bot opens fire
const BOT_WVAL = { pistol: 80, ar: 108, smg: 121, sg: 85, sniper: 90, gold: 135, arc: 130 };  // rough damage-per-second value of a weapon
const BOT_WALK = 5.5, BOT_SPRINT = 7.5;
// Bot difficulty (host's lobby choice; tune here). 'hard' = every multiplier 1 / 0 = the original behaviour, bit for bit (BOT_SKILL still applies on top).
//   spread   x aim error (degrees) in botShoot          react   x first-shot reaction time after first seeing an enemy (botAcquire)
//   build    x chance that a hit bot throws up a defensive wall (applyDamage; the 6 s cooldown stays)
//   switchMul x weapon-switch cooldown (botThink)         retarget  ms a bot sticks to its current visible enemy before it may pick a nearer one (0 = never sticks)
//   grace    ms after a HUMAN lands during which bots do not pick that human as a target (unless the human shot that bot first)   (user request 2026-12-06: easier bots)
//   dmg      x damage of bot shots against HUMANS (bots vs bots unchanged)
const BOT_DIFF = {
  hard:   { spread: 1,   react: 1,   build: 1,    switchMul: 1,   retarget: 0,    grace: 0,    dmg: 1 },
  normal: { spread: 1.8, react: 1.6, build: 0.5,  switchMul: 1.6, retarget: 1200, grace: 4000, dmg: 0.8 },
  easy:   { spread: 3,   react: 2.6, build: 0.1,  switchMul: 2.4, retarget: 2500, grace: 8000, dmg: 0.55 },
};
const cleanDifficulty = (v) => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(BOT_DIFF, v.toLowerCase())) ? v.toLowerCase() : 'normal'; // unknown -> 'normal'
let botLastAt = 0;
const _wp = [0, 0]; // scratch waypoint (no allocation per tick)

function removeBots() {
  for (const [id, q] of players) if (q.isBot) players.delete(id);
}

function botInfoList() {
  const out = [];
  for (const q of players.values()) if (q.isBot) out.push({ id: q.id, name: q.name, color: q.color, char: q.char, skin: q.skin, variant: q.variant || 0 });
  return out;
}

function newBotAI(lvl, diff) {
  return {
    lvl, diff: diff || BOT_DIFF.hard, retargetAt: 0, state: 'BUS', jumpAt: 0, tx: 0, tz: 0, lastRun: 0, phase: rand() < 0.5 ? 0 : 1, // tx,tz = landing target; lastRun/phase: far-bot throttle
    nextThink: 0, mode: 0,                                  // mode 0 idle, 1 goto goal, 2 fight
    gx: 0, gz: 0, hasGoal: false, sprint: false, goalKind: 0, goalHouse: '', // goalKind 1 loot, 2 house, 3 storm
    visited: new Set(),                                     // ids of houses already visited
    enemy: null, fight: false, los: false, seenAt: 0, ex: 0, ey: 0, ez: 0, reactAt: 0,
    strafe: rand() < 0.5 ? 1 : -1, strafeUntil: 0,
    burstLeft: 4 + Math.floor(rand() * 5), pauseUntil: 0, aeA: rand() * TAU, aeM: Math.sqrt(rand()), switchAt: 0,
    act: 0, actId: '', badId: '', badUntil: 0,              // act 1 = pick up loot item, 2 = open chest
    stuckAt: 0, sx: 0, sz: 0, stuckN: 0, moveTicks: 0, detourUntil: 0, detourSign: 1,
  };
}

function createBots(n, now) {
  if (n <= 0) return;
  const names = BOT_NAMES.slice();
  for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = names[i]; names[i] = names[j]; names[j] = t; }
  const off = Math.floor(rand() * SPAWN_RING.length);
  for (let i = 0; i < n; i++) {
    const s = SPAWN_RING[(off + i * 3 + 1) % SPAWN_RING.length];
    const x = s[0], z = s[1];
    const id = 'bot' + (i + 1);
    players.set(id, {
      id, isBot: true, name: names[i], color: COLORS[Math.floor(rand() * COLORS.length)],
      char: CHARS[Math.floor(rand() * CHARS.length)], skin: 'none', variant: rand() < 0.5 ? 0 : 1,
      ready: false, wins: 0, totalKills: 0, spectator: false, joined: true,
      inMatch: true, alive: true, hp: 100, sh: 0, crown: false,
      p: [r2(x), 0, r2(z)], yaw: Math.atan2(s[0], s[1]), pitch: 0, anim: 0, slot: 0, lastMoveAt: now,
      inv: freshInventory(), reload: null, lastShot: [0, 0, 0, 0], kills: 0, dmgDealt: 0, place: 0, using: null,
      headshots: 0, builds: 0, stormDmg: 0, diedAt: 0,
      pick: false, weak: null, aboard: false, rtt: 0, hist: [],
      ai: newBotAI((1 + rand() * 0.35) * BOT_SKILL, BOT_DIFF[match.difficulty] || BOT_DIFF.normal), // lvl 1.0..1.35 (times the BOT_SKILL test knob); BOT_DIFF scales spread / reaction / building
    });
  }
}

function angDiff(a, b) { // a - b wrapped to [-PI, PI]
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

// Collision like the client: radius 0.4, height 1.8, step height 0.5, against the solids of the tile under (x,z) and builds that have a box.
function botBlocked(x, z, y) {
  const r = 0.4, lo = y + 0.45, hi = y + 1.8;
  const rec = tileRecAt(x, z);
  if (rec) {
    const S = rec.T.solids;
    for (let i = 0, n = S.length; i < n; i++) {
      const b = S[i];
      if (x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r && b[4] > lo && b[1] < hi) return true;
    }
  }
  for (const w of match.builds.values()) {
    const bs = w.boxes || (w.box ? [w.box] : (w.kind === 'ramp' ? [w.bb] : null)); // a ramp blocks a bot like its whole 4x4x3 cell
    if (!bs) continue;
    for (const b of bs) {
      if (x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r && b[4] > lo && b[1] < hi) return true;
    }
  }
  return false;
}

// Axis-separated move; ground is y = 0 and a bot never steps where there is no tile (the void is a wall). A bot already inside something may walk out.
function botMove(p, dx, dz) {
  const pos = p.p, y = pos[1], now = Date.now();
  let x = pos[0], z = pos[2];
  const inside = botBlocked(x, z, y);
  const nx = x + dx;
  if ((inside || !botBlocked(nx, z, y)) && botFloor(nx, z, now)) x = nx;
  const nz = z + dz;
  if ((inside || !botBlocked(x, nz, y)) && botFloor(x, nz, now)) z = nz;
  pos[0] = x; pos[2] = z; pos[1] = 0;
}

function botUnstick(p) {
  const x0 = p.p[0], z0 = p.p[2], now = Date.now();
  for (let r = 1; r <= 4; r++) {
    for (let k = 0; k < 8; k++) {
      const a = k * TAU / 8 + r;
      const x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
      if (botFloor(x, z, now) && !botBlocked(x, z, 0)) { p.p[0] = x; p.p[2] = z; p.p[1] = 0; return; }
    }
  }
}

// Houses have one door in the wall facing the island centre. Route through it when the goal and the bot are on different sides of the walls.
function botWaypoint(px, pz, gx, gz) {
  _wp[0] = gx; _wp[1] = gz;
  for (const rec of match.tiles.values()) { // walk around a landmark that is in the way
    const d = rec.T.lm && island.detour(rec.T.lm.foot, px, pz, gx, gz);
    if (d) { _wp[0] = d[0]; _wp[1] = d[1]; return _wp; }
  }
  const hs = match.houses;
  for (let i = 0; i < hs.length; i++) {
    const h = hs[i];
    const hw = h.w / 2 + 0.3, hd = h.d / 2 + 0.3;
    const gIn = Math.abs(gx - h.x) < hw && Math.abs(gz - h.z) < hd;
    const pIn = Math.abs(px - h.x) < hw && Math.abs(pz - h.z) < hd;
    if (gIn === pIn) continue;
    const out = h.doorN ? 1 : -1;       // z direction from the house centre to its door wall
    const dz = h.z + out * h.d / 2;         // z of the door wall
    const aligned = Math.abs(px - h.x) < 0.5;
    _wp[0] = h.x;
    if (!pIn) { // outside, goal inside
      const rel = (pz - dz) * out;          // > 0: on the outer side of the door wall
      _wp[1] = (aligned && rel > -0.1 && rel < 5) ? dz - out * 2.0 : dz + out * 2.2;
    } else {    // inside, goal outside
      _wp[1] = aligned ? dz + out * 2.2 : dz - out * 2.0;
    }
    return _wp;
  }
  return _wp;
}

// glide targets keep 2.5 m of solid tile around them (a descent path along a tile edge must not dip over the void)
function landMargin(x, z, now) {
  const o = 2.5;
  return safeSpot(x - o, z - o, now, 12000) && safeSpot(x + o, z - o, now, 12000) && safeSpot(x - o, z + o, now, 12000) && safeSpot(x + o, z + o, now, 12000);
}
function botPickLanding(ai) {
  const now = Date.now();
  const hs = match.houses.filter(h => safeSpot(h.x, h.z, now, 12000));
  const tl = [...match.tiles.values()].filter(r => recSolid(r, now) && (!r.T.dropAt || r.T.dropAt - now > 12000));
  const house = hs.length > 0 && rand() < 0.7; // 70% a random house (+-4 m), 30% a random spot on a random tile
  let x = 0, z = 0;
  for (let t = 0; t < 10; t++) {
    if (house) { const h = hs[Math.floor(rand() * hs.length)]; x = h.x + (rand() * 2 - 1) * 4; z = h.z + (rand() * 2 - 1) * 4; }
    else if (tl.length) { const T = tl[Math.floor(rand() * tl.length)].T; x = T.gx * TILE + (rand() * 2 - 1) * 9; z = T.gz * TILE + (rand() * 2 - 1) * 9; }
    if (botFloor(x, z, now) && !blockedXZ(x, z, 0.7) && !underRoof(x, z) && landMargin(x, z, now)) break;
  }
  ai.tx = x; ai.tz = z;
}

// Descent with the player's limits: 9 m/s sideways while > 40 m up (anim 11), then glider 14 m/s (anim 7); vertical -14 / -5 / flare -1.5.
function botFall(p, ai, now, dt) {
  const pos = p.p;
  const hAbove = pos[1];
  if (!botFloor(ai.tx, ai.tz, now)) botPickLanding(ai); // the target tile is gone or collapsing
  let hs, vs;
  if (hAbove > 40) { hs = 9; vs = -14; p.anim = 11; }
  else { hs = 14; vs = hAbove < 8 ? -1.5 : -5; p.anim = 7; }
  const dx = ai.tx - pos[0], dz = ai.tz - pos[2];
  const dist = Math.hypot(dx, dz);
  if (dist > 1.5) {
    const step = Math.min(hs * dt, dist);
    pos[0] += dx / dist * step; pos[2] += dz / dist * step;
    p.yaw = Math.atan2(-dx, -dz);
  }
  const rad = Math.hypot(pos[0], pos[2]);
  if (rad > 135) { pos[0] *= 135 / rad; pos[2] *= 135 / rad; }
  const over = groundY(pos[0], pos[2], now) > -100;
  if (!over && pos[1] <= 1.5 && dist > 1.5) vs = 0; // hold glide altitude over outer void until reaching the target tile
  pos[1] += vs * dt;
  if (!over && pos[1] < 1.5 && dist > 1.5) pos[1] = 1.5;
  p.pitch = 0; p.pick = false; p.lastMoveAt = now;
  if (over && pos[1] <= 0) { // landed
    pos[1] = 0;
    ai.state = 'GROUND'; p.anim = 0;
    ai.nextThink = now + rand() * 200; ai.stuckAt = now + 1000; ai.sx = pos[0]; ai.sz = pos[2];
    if (botBlocked(pos[0], pos[2], 0) || !botFloor(pos[0], pos[2], now)) botUnstick(p);
  }
}

// Does p have a clear line to q's chest? (solids, builds and terrain block; other players do not)
function botLOS(p, q) {
  const ox = p.p[0], oy = p.p[1] + EYE, oz = p.p[2];
  const dx = q.p[0] - ox, dy = q.p[1] + 1.1 - oy, dz = q.p[2] - oz;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.6) return true;
  const res = traceShot([ox, oy, oz], [dx / dist, dy / dist, dz / dist], dist - 0.3, p.id);
  return !res.hit || res.hit.type === 'player';
}

// Nearest 2 candidates within 60 m (110 m for whoever just shot us) get a line-of-sight check; first visible becomes the enemy.
function botAcquire(p, ai, now) {
  const px = p.p[0], pz = p.p[2];
  const e = ai.enemy;
  if (e && (!e.alive || e.aboard || e.away || !e.inMatch || !players.has(e.id))) { ai.enemy = null; ai.los = false; }
  const hitRecent = now - (p.lastHitAt || 0) < 4000;
  let c1 = null, c2 = null, d1 = 1e12, d2 = 1e12;
  for (const q of players.values()) {
    if (q === p || !q.inMatch || !q.alive || q.aboard || q.away) continue; // (q.away: bots leave a reconnecting player alone)
    const dx = q.p[0] - px, dz = q.p[2] - pz, dd = dx * dx + dz * dz;
    if (q.p[1] > 12 && Math.abs(q.p[1] - p.p[1]) > 8 && dd > 22 * 22) continue; // don't beam skydivers high in the air
    if (ai.diff.grace && !q.isBot && !(hitRecent && q.id === p.lastHitBy)) { // landing grace (Easy / Normal); landed at the latest 20 s after leaving the bus
      const la = Math.min(q.landAt || Infinity, q.ejectAt ? q.ejectAt + 20000 : Infinity);
      if (!(la < Infinity) || now - la < ai.diff.grace) continue;
    }
    const lim = (hitRecent && q.id === p.lastHitBy) ? 110 : MODE_CFG[match.mode].botSight;
    if (dd > lim * lim) continue;
    if (dd < d1) { c2 = c1; d2 = d1; c1 = q; d1 = dd; } else if (dd < d2) { c2 = q; d2 = dd; }
  }
  let vis = null;
  if (c1 && botLOS(p, c1)) vis = c1;
  else if (c2 && botLOS(p, c2)) vis = c2;
  // Easy / Normal (diff.retarget > 0): stay on the current enemy for a while while it is still visible, instead of flipping to whoever is nearest. Hard (0): skipped entirely.
  if (ai.diff.retarget > 0 && ai.enemy && ai.enemy !== vis && now < ai.retargetAt && botLOS(p, ai.enemy)) vis = ai.enemy;
  if (vis) {
    if (!ai.enemy) ai.reactAt = now + 200 / ai.lvl * ai.diff.react; // first-shot reaction time 0.2 / lvl s (x diff.react)
    if (ai.diff.retarget > 0 && ai.enemy !== vis) ai.retargetAt = now + ai.diff.retarget;
    ai.enemy = vis; ai.seenAt = now; ai.los = true;
    ai.ex = vis.p[0]; ai.ey = vis.p[1]; ai.ez = vis.p[2];
  } else {
    ai.los = false;
    if (ai.enemy && now - ai.seenAt > 2500) ai.enemy = null; // remembered for 2.5 s after losing sight
  }
}

// Best usable weapon slot for a fight at `dist`: shotgun < 10 m, sniper > 45 m, else the strongest gun. -1 if every gun is empty.
function botBestSlot(p, dist) {
  const inv = p.inv;
  let best = -1, bs = -1;
  for (let i = 0; i < 4; i++) {
    const wk = inv.slots[i];
    if (!wk) continue;
    if (inv.mag[i] <= 0 && (inv.ammo[wk] || 0) <= 0) continue;
    let s = BOT_WVAL[wk] * RARITY_DMG[inv.rar[i] || 0];
    if (wk === 'sg') s *= dist < 10 ? 3 : (dist < 20 ? 0.8 : 0.25);
    else if (wk === 'sniper') s *= dist > 45 ? 3 : 0.5;
    if (inv.mag[i] <= 0) s *= 0.5; // would have to reload first
    if (s > bs) { bs = s; best = i; }
  }
  return best;
}

function botSwitch(p, i) {
  if (i === p.slot) return;
  if (p.reload) p.reload = null;
  cancelUse(p);
  p.slot = i;
}

function botWeakSlot(inv) { // index of the least valuable held weapon (-1 if none)
  let wi = -1, wv = 1e9;
  for (let i = 0; i < 4; i++) {
    const wk = inv.slots[i];
    if (!wk) continue;
    const v = BOT_WVAL[wk] * RARITY_DMG[inv.rar[i] || 0];
    if (v < wv) { wv = v; wi = i; }
  }
  return wi;
}

// Pick the most useful nearby item / closed chest and make it the current act (+ goal unless onWay).
function botFindLoot(p, ai, now, maxD, chestD, onWay) {
  const inv = p.inv, px = p.p[0], pz = p.p[2], py = p.p[1];
  const free = inv.slots.indexOf(null) >= 0;
  const wi = botWeakSlot(inv);
  const wv = wi >= 0 ? BOT_WVAL[inv.slots[wi]] * RARITY_DMG[inv.rar[wi] || 0] : 0;
  const bad = now < ai.badUntil ? ai.badId : '';
  let bestEff = 1e9, bestId = '', bestKind = 0, bx = 0, bz = 0;
  for (const it of match.loot.values()) {
    if (it.id === bad) continue;
    const dx = it.x - px, dz = it.z - pz;
    if (dx > maxD || dx < -maxD || dz > maxD || dz < -maxD) continue;
    const d = Math.hypot(dx, dz);
    if (d > maxD || Math.abs(it.y - py) > 3) continue;
    let eff = d;
    if (it.k === 'weapon') {
      const si = inv.slots.indexOf(it.w);
      if (si >= 0) { if (it.rar <= (inv.rar[si] || 0)) continue; eff *= 0.7; }                  // raises a rarity
      else if (free) eff *= 0.6;                                                                 // adds a type
      else if (BOT_WVAL[it.w] * RARITY_DMG[it.rar] < wv * 1.15) continue;                        // not better than the weakest gun
    } else if (it.k === 'ammo') {
      if (inv.slots.indexOf(it.w) < 0 || (inv.ammo[it.w] || 0) >= WEAPONS[it.w].mag * 3) continue;
      if ((inv.ammo[it.w] || 0) < WEAPONS[it.w].mag) eff *= 0.6;                                 // running dry
    } else if (it.k === 'heal') { if ((inv.heal || 0) >= 3) continue; }
    else if (it.k === 'shield') { if ((inv.shield || 0) >= 3) continue; }
    if (eff < bestEff) { bestEff = eff; bestId = it.id; bestKind = 1; bx = it.x; bz = it.z; }
  }
  if (chestD > 0) {
    for (let i = 0; i < match.chests.length; i++) {
      const c = match.chests[i];
      if (c.open || c.id === bad || Math.abs((c.y || 0) - py) > 2) continue; // bots do not climb: roof chests are for players
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d > chestD) continue;
      const eff = d * 0.85;
      if (eff < bestEff) { bestEff = eff; bestId = c.id; bestKind = 2; bx = c.x; bz = c.z; }
    }
  }
  if (!bestKind) return false;
  ai.act = bestKind; ai.actId = bestId;
  if (!onWay) {
    ai.gx = bx; ai.gz = bz; ai.hasGoal = true; ai.goalKind = 1; ai.goalHouse = ''; ai.mode = 1;
    ai.sprint = Math.hypot(bx - px, bz - pz) > 25;
  }
  return true;
}

function botPickHouse(p, ai) { // wander target: one of the 3 nearest houses not visited yet (the bot loots first, then explores)
  const hs = match.houses, px = p.p[0], pz = p.p[2], now = Date.now();
  const cand = [];
  for (const h of hs) if (!ai.visited.has(h.id) && safeSpot(h.x, h.z, now, 8000)) cand.push({ h, d: Math.hypot(h.x - px, h.z - pz) });
  if (!cand.length) {
    ai.visited.clear();
    const st = match.storm; // nothing left to explore: wander near the circle centre
    const a = rand() * TAU, rr = Math.sqrt(rand()) * Math.max(3, (st ? st.r : 20) * 0.4);
    ai.gx = (st ? st.x : 0) + Math.cos(a) * rr; ai.gz = (st ? st.z : 0) + Math.sin(a) * rr;
    ai.hasGoal = true; ai.goalKind = 2; ai.goalHouse = ''; ai.mode = 1;
    ai.sprint = Math.hypot(ai.gx - px, ai.gz - pz) > 25;
    return;
  }
  cand.sort((u, v) => u.d - v.d);
  const r = rand();
  const pick = cand[(r < 0.55 || cand.length < 2) ? 0 : ((r < 0.85 || cand.length < 3) ? 1 : 2)].h;
  ai.gx = pick.x; ai.gz = pick.z; ai.hasGoal = true; ai.goalKind = 2; ai.goalHouse = pick.id; ai.mode = 1;
  ai.sprint = Math.hypot(ai.gx - px, ai.gz - pz) > 25;
}

function botChest(id) {
  for (let i = 0; i < match.chests.length; i++) if (match.chests[i].id === id) return match.chests[i];
  return null;
}

// Think (every 150-250 ms): decide mode / goal / weapon. Movement, aiming and shooting happen every tick in botGround().
function botThink(p, ai, now) {
  ai.nextThink = now + 150 + rand() * 100;
  const inv = p.inv, px = p.p[0], pz = p.p[2];
  for (const h of match.houses) if (Math.abs(px - h.x) < 5 && Math.abs(pz - h.z) < 5) ai.visited.add(h.id);
  if (ai.hasGoal && ai.goalKind === 2 && ai.goalHouse && !match.houses.some(h => h.id === ai.goalHouse)) ai.hasGoal = false; // its tile crumbled
  const cfg = MODE_CFG[match.mode];
  botAcquire(p, ai, now);
  if (cfg.peaceMs && now - match.playAt < cfg.peaceMs && now - (p.lastHitAt || 0) >= 4000) ai.enemy = null; // grab a weapon first
  if (cfg.truceMs && ai.enemy && !ai.enemy.isBot && now - match.playAt < cfg.truceMs[match.difficulty] / STORM_SPEED && p.lastHitBy !== ai.enemy.id) ai.enemy = null;
  const st = match.storm;
  let dC = 0, stormRun = false;
  if (st) { dC = Math.hypot(px - st.x, pz - st.z); stormRun = dC > st.r - cfg.botEdge(st.r); }
  const myRec = tileRecAt(px, pz);
  const crumble = !!(myRec && myRec.T.dropAt && myRec.T.dropAt - now < TILE_WARN_MS + 2000); // standing on a tile that is about to fall
  if (crumble) stormRun = true;
  const ed = ai.enemy ? Math.hypot(ai.ex - px, ai.ez - pz) : 1e9;

  // a medkit / shield is being used: stand still unless an enemy is close or the storm is on us
  if (p.using) {
    if ((ai.enemy && ai.los && ed < 25) || (stormRun && dC > st.r)) cancelUse(p);
    else { ai.mode = 0; ai.hasGoal = false; ai.fight = false; return; }
  }
  // (2) HEAL: hp < 65 or shield < 45 with no enemy within 25 m
  if (!stormRun && !(ai.enemy && ed < 25)) {
    if (p.hp < 65 && (inv.heal || 0) > 0 && startUse(p, 'heal')) { ai.mode = 0; ai.hasGoal = false; ai.fight = false; ai.act = 0; return; }
    if (p.sh < 45 && (inv.shield || 0) > 0 && startUse(p, 'shield')) { ai.mode = 0; ai.hasGoal = false; ai.fight = false; ai.act = 0; return; }
  }
  // weapon choice + reload
  const gs = botBestSlot(p, ai.enemy ? ed : 20);
  ai.fight = !!ai.enemy && gs >= 0;
  if (gs >= 0 && gs !== p.slot) {
    const cur = inv.slots[p.slot];
    const curOk = !!cur && (inv.mag[p.slot] > 0 || (inv.ammo[cur] || 0) > 0);
    if (!curOk || now >= ai.switchAt) { botSwitch(p, gs); ai.switchAt = now + 1500 * ai.diff.switchMul; }
  }
  const sk = inv.slots[p.slot];
  if (sk && !p.reload && (inv.ammo[sk] || 0) > 0 && (inv.mag[p.slot] <= 0 || (!ai.enemy && inv.mag[p.slot] < WEAPONS[sk].mag * 0.4))) startReload(p);

  // (1) STORM: outside the circle or within 8 m of its edge -> run to the NEXT circle centre, ignoring loot unless it is on the way
  if (stormRun) {
    ai.act = 0;
    ai.mode = 1; ai.hasGoal = true;
    if (crumble && dC <= st.r) { ai.gx = st.x; ai.gz = st.z; } else { ai.gx = st.nx; ai.gz = st.nz; } ai.sprint = true; ai.goalKind = 3; ai.goalHouse = '';
    botFindLoot(p, ai, now, 2.2, 0, true);
    return;
  }
  // (3)+(4) FIGHT
  if (ai.fight) { ai.mode = 2; ai.hasGoal = false; ai.act = 0; return; }
  // (5) LOOT (priority over wandering), then visit houses
  if (ai.act) {
    const ok = ai.act === 1 ? match.loot.has(ai.actId) : (() => { const c = botChest(ai.actId); return !!c && !c.open; })();
    if (!ok) ai.act = 0;
  }
  if (!ai.act) botFindLoot(p, ai, now, 45, 40, false);
  if (ai.act) { ai.mode = 1; if (!ai.hasGoal) ai.act = 0; return; }
  if (!(ai.hasGoal && ai.goalKind === 2)) botPickHouse(p, ai);
  ai.sprint = ai.hasGoal && Math.hypot(ai.gx - px, ai.gz - pz) > 25;
  ai.mode = ai.hasGoal ? 1 : 0;
}

function botShoot(p, ai, now, tx, ty, tz) {
  const slot = p.slot, wk = p.inv.slots[slot];
  if (!wk || p.reload) return;
  if (p.inv.mag[slot] <= 0) { if ((p.inv.ammo[wk] || 0) > 0) startReload(p); else ai.nextThink = now; return; }
  if (now < p.lastShot[slot]) return; // never faster than the weapon's rate
  const ox = p.p[0], oy = p.p[1] + EYE, oz = p.p[2];
  const dx = tx - ox, dy = ty - oy, dz = tz - oz;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.5 || dist > Math.min(BOT_FIRE_R[wk] || 60, WEAPONS[wk].range - 1)) return;
  // aim error: <= 2 deg under 15 m growing to 3.5 deg at 50 m, divided by skill; re-rolled after every shot
  const deg = (dist < 15 ? 2 : Math.min(3.5, 2 + 1.5 * (dist - 15) / 35)) / ai.lvl * ai.diff.spread; // x diff.spread (1 on hard)
  const e = deg * Math.PI / 180 * ai.aeM;
  const yaw = Math.atan2(-dx, -dz) + Math.cos(ai.aeA) * e;
  const pit = Math.atan2(dy, Math.hypot(dx, dz)) + Math.sin(ai.aeA) * e;
  const cp = Math.cos(pit);
  const d = [-Math.sin(yaw) * cp, Math.sin(pit), -Math.cos(yaw) * cp];
  let ds;
  if (wk === 'sg') { // pellet spread (the server falls back to one ray otherwise)
    ds = [];
    for (let i = 0; i < WEAPONS.sg.pellets; i++) {
      const a = rand() * TAU, rr = 0.045 * Math.sqrt(rand());
      const y2 = yaw + Math.cos(a) * rr, p2 = pit + Math.sin(a) * rr, c2 = Math.cos(p2);
      ds.push([-Math.sin(y2) * c2, Math.sin(p2), -Math.cos(y2) * c2]);
    }
  }
  if (!fireFrom(p, slot, [ox, oy, oz], d, ds)) return;
  ai.aeA = rand() * TAU; ai.aeM = Math.sqrt(rand());
  if ((wk === 'ar' || wk === 'smg') && --ai.burstLeft <= 0) { // bursts of 4-8 shots, then a 0.3-0.8 s pause
    ai.burstLeft = 4 + Math.floor(rand() * 5);
    ai.pauseUntil = now + 300 + rand() * 500;
  }
}

function botDoAct(p, ai, now) {
  if (ai.act === 1) {
    const it = match.loot.get(ai.actId);
    if (!it) { ai.act = 0; ai.hasGoal = false; ai.nextThink = now; return; }
    if (Math.hypot(p.p[0] - it.x, p.p[2] - it.z) > 2.0 || Math.abs(p.p[1] - it.y) > 3) return;
    if (it.k === 'weapon' && p.inv.slots.indexOf(it.w) < 0 && p.inv.slots.indexOf(null) < 0) { // full: swap out the weakest gun
      const wi = botWeakSlot(p.inv);
      if (wi >= 0) botSwitch(p, wi);
    }
    if (!pickupItem(p, it)) { ai.badId = ai.actId; ai.badUntil = now + 8000; }
    ai.act = 0; ai.hasGoal = false; ai.nextThink = now; ai.switchAt = 0;
  } else if (ai.act === 2) {
    const c = botChest(ai.actId);
    if (!c || c.open) { ai.act = 0; ai.hasGoal = false; ai.nextThink = now; return; }
    if (Math.hypot(p.p[0] - c.x, p.p[2] - c.z) > 2.0) return;
    openChest(p, c);
    ai.act = 0; ai.hasGoal = false; ai.nextThink = now;
  }
}

function botGround(p, ai, now, dt) {
  if (now >= ai.nextThink) botThink(p, ai, now);
  const pos = p.p, px = pos[0], pz = pos[2];
  const en = ai.enemy;
  let tx = 0, ty = 0, tz = 0;
  if (en) {
    if (ai.los) { ai.ex = en.p[0]; ai.ey = en.p[1]; ai.ez = en.p[2]; } // visible: track it; otherwise use the last seen spot
    tx = ai.ex; ty = ai.ey + 1.1; tz = ai.ez;
  }
  const fight = ai.fight && !!en;

  // ---- movement intent
  let mx = 0, mz = 0, spd = 0;
  if (p.using) { /* standing still while healing */ }
  else if (ai.mode === 2 && fight) {
    const dx = tx - px, dz = tz - pz, d = Math.hypot(dx, dz) || 1;
    const rx = dx / d, rz = dz / d;
    if (ai.los) {
      const pref = BOT_PREF[p.inv.slots[p.slot]] || 15;
      const rad = d > pref * 1.2 ? 1 : (d < pref * 0.6 ? -1 : 0); // approach / back off / hold the preferred distance
      if (now >= ai.strafeUntil) { ai.strafe = rand() < 0.5 ? 1 : -1; ai.strafeUntil = now + 800 + rand() * 800; }
      const sw = rad ? 0.6 : 1;
      mx = rx * rad - rz * ai.strafe * sw;
      mz = rz * rad + rx * ai.strafe * sw;
      spd = BOT_WALK;
    } else if (d > 2) { mx = rx; mz = rz; spd = BOT_WALK; } // lost sight: go to where it was last seen
  } else if (ai.mode === 1 && ai.hasGoal) {
    const gd = Math.hypot(ai.gx - px, ai.gz - pz);
    const arrive = ai.goalKind === 2 ? 2.5 : (ai.goalKind === 3 ? 1.5 : 0.5);
    if (gd < arrive) {
      if (ai.goalKind === 2 && ai.goalHouse) ai.visited.add(ai.goalHouse);
      ai.hasGoal = false; ai.mode = 0; ai.nextThink = now;
    } else {
      const wp = botWaypoint(px, pz, ai.gx, ai.gz);
      const dx = wp[0] - px, dz = wp[1] - pz, dl = Math.hypot(dx, dz);
      if (dl > 0.05) { mx = dx / dl; mz = dz / dl; spd = ai.sprint ? BOT_SPRINT : BOT_WALK; }
    }
  }
  if (spd > 0) {
    if (now < ai.detourUntil) { // unstuck: veer off sideways for a moment
      const a = ai.detourSign * 1.3, c = Math.cos(a), s = Math.sin(a), nx = mx * c - mz * s;
      mz = mx * s + mz * c; mx = nx;
    }
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) spd = 0;
    else { mx /= ml; mz /= ml; ai.moveTicks++; botMove(p, mx * spd * dt, mz * spd * dt); }
  }
  // ---- stuck check once a second: tried to move but went < 0.3 m
  if (now >= ai.stuckAt) {
    const moved = Math.hypot(pos[0] - ai.sx, pos[2] - ai.sz);
    if (ai.moveTicks > 12 && moved < 0.3) {
      ai.stuckN++;
      ai.strafe = -ai.strafe;
      if (botBlocked(pos[0], pos[2], 0) || !botFloor(pos[0], pos[2], now)) botUnstick(p);
      if (ai.stuckN >= 2) { // twice in a row: give up on this target / goal
        if (ai.act) { ai.badId = ai.actId; ai.badUntil = now + 10000; ai.act = 0; }
        if (ai.goalKind === 2 && ai.goalHouse) ai.visited.add(ai.goalHouse);
        ai.hasGoal = false; ai.nextThink = now; ai.stuckN = 0;
      } else { ai.detourUntil = now + 900; ai.detourSign = rand() < 0.5 ? 1 : -1; }
    } else if (moved > 1.5) ai.stuckN = 0;
    ai.sx = pos[0]; ai.sz = pos[2]; ai.moveTicks = 0; ai.stuckAt = now + 1000;
  }
  // ---- facing: the enemy, else whoever just shot us (1.5 s), else the way we walk
  let wy = NaN;
  if (fight) wy = Math.atan2(-(tx - pos[0]), -(tz - pos[2]));
  else if (!en && now - (p.lastHitAt || 0) < 1500 && p.lhx !== undefined) wy = Math.atan2(-(p.lhx - pos[0]), -(p.lhz - pos[2]));
  else if (spd > 0) wy = Math.atan2(-mx, -mz);
  let ydiff = 9;
  if (wy === wy) {
    ydiff = angDiff(wy, p.yaw);
    const maxT = (fight ? 8 : 12) * ai.lvl * dt; // limited turn speed: no instant snaps
    if (Math.abs(ydiff) <= maxT) { p.yaw = wy; ydiff = 0; }
    else { const sg = ydiff > 0 ? 1 : -1; p.yaw += sg * maxT; ydiff -= sg * maxT; }
    if (p.yaw > Math.PI) p.yaw -= TAU; else if (p.yaw < -Math.PI) p.yaw += TAU;
  }
  if (fight && ai.los) p.pitch = clamp(Math.atan2(ty - (pos[1] + EYE), Math.hypot(tx - pos[0], tz - pos[2])), -1.2, 1.05);
  else p.pitch *= Math.max(0, 1 - 6 * dt);
  // ---- animation index (V.ANIMS): 0 aim, 1 run, 2 strafeL, 3 strafeR, 4 back
  if (spd > 0) {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const f = mx * fx + mz * fz, rt = -mx * fz + mz * fx;
    p.anim = Math.abs(rt) > Math.abs(f) ? (rt > 0 ? 3 : 2) : (f >= 0 ? 1 : 4);
  } else p.anim = 0;
  p.pick = false; p.lastMoveAt = now;
  // ---- act (pick up / open chest) and shoot
  if (ai.act) botDoAct(p, ai, now);
  if (fight && ai.los && !p.using && now >= ai.reactAt && now >= ai.pauseUntil && Math.abs(ydiff) < 0.12) botShoot(p, ai, now, tx, ty, tz);
}

const BOT_NEAR = 60;         // a bot within this many metres of a human runs at the full tick rate; farther bots at half (10 Hz)
const _hum = [];
let botTickN = 0;
function updateBots(now) {
  botLastAt = now;
  botTickN++;
  _hum.length = 0;
  for (const q of players.values()) if (!q.isBot && q.inMatch) _hum.push(q);
  for (const p of players.values()) {
    if (!p.isBot || !p.inMatch || !p.alive) continue;
    const ai = p.ai;
    if (ai.state === 'BUS') {
      if (p.aboard && now >= ai.jumpAt) { cancelUse(p); ejectFromBus(p, now); }
      if (p.aboard) { p.anim = 0; continue; } // the tick loop carries aboard players with the blimp
      ai.state = 'FALL'; botPickLanding(ai); // also reached when the blimp finished and the tick ejected everyone
    }
    let near = now - (p.lastHitAt || 0) < 4000;
    for (let i = 0; i < _hum.length && !near; i++) { const h = _hum[i]; const dx = h.p[0] - p.p[0], dz = h.p[2] - p.p[2]; near = dx * dx + dz * dz < BOT_NEAR * BOT_NEAR; }
    if (!near && ((botTickN + ai.phase) & 1)) continue; // far from every human: think and move every other tick
    const dt = ai.lastRun ? clamp((now - ai.lastRun) / 1000, 0.01, 0.15) : 0.05;
    ai.lastRun = now;
    if (ai.state === 'FALL') botFall(p, ai, now, dt);
    else botGround(p, ai, now, dt);
  }
}

// ---------------------------------------------------------------- sockets
process.on('uncaughtException', (e) => { console.error('[server] uncaught exception (kept running):', e && e.stack || e); });
process.on('unhandledRejection', (e) => { console.error('[server] unhandled rejection (kept running):', e && e.stack || e); });

// ---------------------------------------------------------------- style6 N1: sessions, away / resume, host hand-over, adaptive snapshots
// Protocol (all additive; a client that sends no handshake auth behaves exactly as before):
//   handshake auth { v: 1, token? }  -> this client can be resumed; `token` asks to take over a held player.
//   server -> client `session { token, grace, lobbyGrace }` after a first `join` (the token is a 144-bit secret that stays the same for the whole session; it dies when the player is removed).
//   welcome gains `resume`: { ok:true, token, grace, now, you:{...}, bus?, t0?, end? } | { ok:false, reason:'unknown'|'expired'|'in-use' } (only when a token was presented).
//   presence { id, away, ms } to everybody when a player drops / comes back; `replaced` to a socket that was taken over.
//   client -> server `netq { rtt, jit, loss }` every ~2 s: a poor link is moved to the reduced snapshot tier (room 'lo').
function newToken() { return crypto.randomBytes(18).toString('base64url'); }
function issueToken(p) {
  if (p.token) sessions.delete(p.token);
  p.token = newToken();
  sessions.set(p.token, p);
  return p.token;
}
const graceNow = () => (match.phase === 'LOBBY' ? LOBBY_GRACE_MS : GRACE_MS);
function pickHost(exclude) { // the next host: a connected active player, else a connected spectator, else anybody (never a bot)
  const hs = lobbyPlayers().filter(q => q !== exclude);
  const best = hs.find(q => !q.away && !q.spectator) || hs.find(q => !q.away) || hs[0];
  return best ? best.id : null;
}
// a resumable player's socket dropped: freeze + protect them for the grace period (the tick sweeps them out afterwards)
function markAway(p, now) {
  if (p.away || players.get(p.id) !== p) return;
  p.sock = null; p.away = true; p.awayAt = now; p.awayUntil = now + graceNow(); p.lo = false;
  p.anim = 0; p.pick = false; p.lp = null; lobbyDirty = true;
  cancelUse(p); // (emitTo is a no-op without a socket)
  if (match.drop && match.drop.holder === p.id) { match.drop.holder = null; match.drop.holdStart = 0; }
  if (hostId === p.id) { const h = pickHost(p); const hq = h ? players.get(h) : null; if (hq && !hq.away) hostId = h; } // host hand-over: someone connected takes over at once (the returning host does not take it back)
  io.emit('presence', { id: p.id, away: true, ms: p.awayUntil - now });
  broadcastLobby();
}
// the old disconnect behaviour (also the end of the grace period): eliminate, forget, hand the host role on, tidy an empty server
const goneTokens = new Set(); // tokens of removed players (bounded): a late comeback is told 'expired' instead of 'unknown'
function dropPlayer(p) {
  if (players.get(p.id) !== p) return;
  if (p.token) { sessions.delete(p.token); goneTokens.add(p.token); if (goneTokens.size > 200) goneTokens.delete(goneTokens.values().next().value); p.token = ''; }
  if (p.inMatch && p.alive && match.phase === 'PLAYING') eliminate(p, null, 'left');
  players.delete(p.id);
  p.sock = null;
  const humansLeft = lobbyPlayers(); // bots never count as people
  if (hostId === p.id) hostId = pickHost(null);
  if (humansLeft.length === 0) {
    sessions.clear();
    match.phase = 'LOBBY';
    resetForMatch(); // deletes the bots too (no zombie bots)
    match.botCount = 0; match.botsSet = false; match.difficulty = 'normal'; // an empty server forgets the last party's lobby setup
  } else {
    promoteSpectators();
    if (match.phase === 'PLAYING') checkEnd();
    // the last human of the match left: send everyone back to the lobby, bots are deleted there
    if ((match.phase === 'COUNTDOWN' || match.phase === 'PLAYING') && !participants().some(q => !q.isBot)) backToLobby();
  }
  p.lp = null; lobbyDirty = true;
  io.emit('left', { id: p.id });
  broadcastLobby();
}
// a new socket presents a token: take the held player over (or say why not). The caller continues with the returned player.
function tryResume(socket, token) {
  const old = sessions.get(token);
  if (!old) return { ok: false, reason: goneTokens.has(token) ? 'expired' : 'unknown' }; // expired = the grace period ran out (the match went on without them)
  if (!old.joined || players.get(old.id) !== old) { sessions.delete(token); return { ok: false, reason: 'expired' }; }
  const now = Date.now();
  if (old.sock && old.sock !== socket && now - old.seenAt < IN_USE_MS) return { ok: false, reason: 'in-use' }; // the owner is talking right now: a second tab / a thief cannot evict them
  const prev = old.sock, wasAway = old.away;
  old.sock = socket; old.away = false; old.awayAt = 0; old.awayUntil = 0; old.seenAt = now; old.canResume = true; old.lo = false; old.qBadAt = 0; // (the new socket starts in the full-rate tier)
  if (prev && prev !== socket) { try { prev.emit('replaced', {}); prev.disconnect(true); } catch (e) { /* gone already */ } }
  return { ok: true, p: old, wasAway };
}
// end of the grace period / dead sockets (called every tick)
const _due = [];
function sweepSessions(now) {
  _due.length = 0;
  for (const q of players.values()) {
    if (q.isBot) continue;
    if (q.away) { if (now >= q.awayUntil) _due.push(q); }
    else if (q.canResume && q.sock && now - q.seenAt > STALE_MS) _due.push(q);
  }
  for (const q of _due) {
    if (q.away) dropPlayer(q);
    else { const s = q.sock; markAway(q, now); try { if (s) s.disconnect(true); } catch (e) { /* gone */ } }
  }
}
// adaptive snapshots: a client reporting a poor link (netq) joins room 'lo' and gets every 2nd snapshot; it leaves after NETQ_HOLD_MS without a bad report
function setSnapTier(p, lo) {
  if (!p.sock || !!p.lo === lo) return;
  p.lo = lo;
  if (lo) p.sock.join('lo'); else p.sock.leave('lo');
}

io.on('connection', (socket) => {
  // One bad packet must never take the whole party down: every handler runs inside try/catch,
  // and a missing / non-object payload (null, string, number) becomes {} (an ack callback is passed through).
  const rawOn = socket.on.bind(socket);
  socket.on = (ev, fn) => rawOn(ev, (...args) => {
    try {
      if (p.sock !== socket && ev !== 'disconnect' && ev !== 'disconnecting' && ev !== 'error') return; // style6 N1: a socket that was replaced by a resume (or dropped) is deaf
      if (ev !== 'disconnect' && ev !== 'disconnecting' && ev !== 'error') {
        p.seenAt = Date.now(); // liveness (in-use test for a resume, stale-socket sweep)
        const a0 = args[0];
        if (typeof a0 !== 'function' && (a0 === null || typeof a0 !== 'object' || Array.isArray(a0))) args[0] = {};
      }
      return fn(...args);
    } catch (e) {
      console.error(`[server] handler '${ev}' threw (ignored):`, e && e.message);
    }
  });
  let p = { // (`let`: a resume swaps in the held player; every handler below reads the current `p`)
    id: socket.id, name: 'Guest', color: COLORS[lobbyPlayers().length % COLORS.length], char: 'captain', variant: 0,
    ready: false, wins: 0, totalKills: 0, spectator: false, joined: false,
    inMatch: false, alive: false, hp: 100, sh: 0, crown: false,
    p: [0, 0, 0], yaw: 0, pitch: 0, anim: 0, slot: 0, lastMoveAt: 0,
    inv: freshInventory(), reload: null, lastShot: [0, 0, 0, 0], kills: 0, dmgDealt: 0, place: 0, using: null,
    headshots: 0, builds: 0, stormDmg: 0, diedAt: 0,
    rtt: 0, hist: [],
    sock: socket, token: '', away: false, awayAt: 0, awayUntil: 0, canResume: false, seenAt: Date.now(), lo: false, qBadAt: 0, // style6 N1 session fields
  };

  socket.on('pingc', (cb) => { if (typeof cb === 'function') cb(); });
  socket.on('rtt', (m) => { p.rtt = clamp(Math.round(num(m && m.ms, 0)), 0, 400); });
  // style6 N1 adaptive snapshots: the client reports its measured link quality; a poor one (high RTT / jitter / snapshot loss) gets every 2nd snapshot, a good one the full rate again after NETQ_HOLD_MS
  socket.on('netq', (m) => {
    if (!p.joined || !p.canResume) return;
    const rtt = clamp(num(m.rtt, 0), 0, 5000), jit = clamp(num(m.jit, 0), 0, 5000), loss = clamp(num(m.loss, 0), 0, 1);
    const now = Date.now();
    p.q = { rtt: Math.round(rtt), jit: Math.round(jit), loss: Math.round(loss * 1000) / 1000, at: now };
    if (rtt >= 250 || jit >= 90 || loss >= 0.08) { p.qBadAt = now; setSnapTier(p, true); }
    else if (p.lo && rtt < 170 && jit < 55 && loss < 0.03 && now - p.qBadAt >= NETQ_HOLD_MS) setSnapTier(p, false);
  });

  // style6 N1 resume: the handshake may carry { v: 1, token }; a valid token hands this socket the held player (same id / position / hp / inventory)
  const auth = (socket.handshake && socket.handshake.auth && typeof socket.handshake.auth === 'object') ? socket.handshake.auth : {};
  p.canResume = Number(auth.v) >= 1;
  let resume = null, wasAway = false; // resume = welcome.resume (only when the client presented a token)
  if (p.canResume && typeof auth.token === 'string' && auth.token) {
    const rr = tryResume(socket, auth.token.slice(0, 64));
    if (rr.ok) { p = rr.p; wasAway = rr.wasAway; resume = { ok: true }; } else resume = { ok: false, reason: rr.reason };
  }
  if (resume && resume.ok) {
    const nowR = Date.now();
    Object.assign(resume, {
      token: p.token, grace: graceNow(), now: nowR,
      you: { inMatch: !!p.inMatch, alive: !!p.alive, aboard: !!p.aboard, p: p.p.map(r2), yaw: r2(p.yaw), pitch: r2(p.pitch), hp: Math.round(p.hp), sh: Math.round(p.sh), slot: p.slot, crown: !!p.crown, spectator: !!p.spectator, ready: !!p.ready, wasAway },
    });
    if (match.bus && match.phase === 'PLAYING') { const b = match.bus; resume.bus = { sx: b.sx, sz: b.sz, ex: b.ex, ez: b.ez, y: b.y, dur: b.dur }; resume.busT0 = b.t0; }
    if (match.phase === 'COUNTDOWN') { resume.t0 = match.t0; resume.spawns = {}; for (const q of participants()) if (!q.isBot) resume.spawns[q.id] = [q.p[0], q.p[2]]; }
    if (match.phase === 'ENDED' && match.endMsg) resume.end = Object.assign({}, match.endMsg, { in: Math.max(1, Math.round((match.phaseEndsAt - nowR) / 1000)) });
  }

  socket.emit('welcome', {
    id: p.id, hostId, phase: match.phase, solo: match.solo, mode: match.mode, resume: resume || undefined,
    map: { size: 300, tile: TILE, seed: match.seed, landmarks: [], spawns: [], tiles: tilePayloads(), terrain: null },
    builds: buildsList(),
    loot: lootList(),
    bots: match.phase === 'LOBBY' ? [] : botInfoList(),
    drop: match.drop ? { state: match.drop.state, x: match.drop.x, z: match.drop.z, fall: Math.max(0, (match.drop.landAt - Date.now()) / 1000) } : null,
    lobby: lobbyPayload(),
  });
  if (resume && resume.ok) { // the welcome above carried the full state; now the inventory + the news for everybody else
    sendInv(p);
    io.emit('presence', { id: p.id, away: false });
    lobbyDirty = true;
    broadcastLobby();
  }

  socket.on('join', (m = {}) => {
    const first = !p.joined;
    if (!first && match.phase !== 'LOBBY') return;
    p.name = cleanName(m.name);
    if (typeof m.color === 'string' && /^#[0-9a-f]{6}$/i.test(m.color)) p.color = m.color;
    if (typeof m.skin === 'string' && SKIN_IDS.includes(m.skin)) p.skin = m.skin;
    if (m.variant !== undefined) p.variant = cleanVariant(m.variant);
    if (first) {
      p.joined = true;
      players.set(p.id, p);
      p.spectator = activePlayers().filter(x => x.id !== p.id).length >= MAX_PLAYERS;
      { const h = hostId ? players.get(hostId) : null; if (!h || h.away) hostId = p.id; } // (a host who is away with nobody else connected hands over to the newcomer)
      if (p.canResume) socket.emit('session', { token: issueToken(p), grace: GRACE_MS, lobbyGrace: LOBBY_GRACE_MS });
    }
    if (!p.spectator) p.char = pickChar(String(m.char || '').toLowerCase(), p.id);
    broadcastLobby();
  });

  socket.on('ready', (m = {}) => {
    if (!p.joined || match.phase !== 'LOBBY' || p.spectator) return;
    p.ready = !!m.ready;
    broadcastLobby();
  });

  // Host-only lobby setup: { bots: 0..11, difficulty: 'easy'|'normal'|'hard' } any time in the LOBBY. Stored in `match` and broadcast in every `lobby` payload.
  socket.on('setup', (m) => {
    if (p.id !== hostId || match.phase !== 'LOBBY') return;
    if (m && m.bots !== undefined) match.botCount = clamp(Math.floor(num(m.bots, 0)) || 0, 0, 11);
    if (m && m.difficulty !== undefined) match.difficulty = cleanDifficulty(m.difficulty);
    match.botsSet = true;
    broadcastLobby();
  });

  socket.on('start', (m) => {
    if (p.id !== hostId || match.phase !== 'LOBBY') return;
    const act = activePlayers().filter(x => !x.away); // (a player inside the reconnect grace period does not hold the start up)
    if (act.length === 0 || !act.every(x => x.ready)) {
      socket.emit('toast', { msg: 'Everyone needs to be ready first!' });
      return;
    }
    // only the host's value counts: bots = clamp(floor(n), 0, 12 - humans); startCountdown re-uses match.botCount on rematch.
    // A bare `start` (no `bots`) keeps the old meaning (0 bots) unless the host sent a `setup` first; `difficulty` missing = keep the last value, unknown = 'normal'.
    const wantBots = (m && typeof m.bots === 'number') ? m.bots : (match.botsSet ? match.botCount : 0);
    match.botCount = clamp(Math.floor(num(wantBots, 0)) || 0, 0, 12 - act.length);
    if (m && m.difficulty !== undefined) match.difficulty = cleanDifficulty(m.difficulty);
    match.mode = (m && typeof m.mode === 'string' && Object.prototype.hasOwnProperty.call(MODE_CFG, m.mode)) ? m.mode : 'arena';
    startCountdown();
  });

  socket.on('move', (m = {}) => {
    if (!p.inMatch || !p.alive || match.phase !== 'PLAYING') return;
    const np = vec3(m.p);
    if (!np) return;
    const now = Date.now();
    if (p.aboard) { // position is server-driven while aboard; still take look direction / slot
      p.lastMoveAt = now; p.mvAt = 0; // (a fresh movement budget when the player jumps)
      p.yaw = num(m.yaw, p.yaw);
      p.pitch = clamp(num(m.pitch, p.pitch), -1.5, 1.5);
      p.anim = 0;
      p.pick = false;
      const sa = clamp(Math.floor(num(m.slot, p.slot)), 0, 3);
      if (p.inv.slots[sa]) p.slot = sa;
      return;
    }
    p.lastMoveAt = now;
    // Movement BUDGET (tolerates jitter and bunching: a late packet carries several ticks of walking). The budget refills at MV_RATE per REAL second (capped at
    // 0.8 s worth) and each packet consumes the real distance it covers; going over it clamps the move to what the budget allows (a soft correction), and a
    // `correct` is only sent when the client has run more than MV_SLACK ahead of the server, at most once per MV_CORRECT_MS. Vertical: same idea (only upwards counts).
    if (!p.mvAt) { p.mvB = MV_CAP; p.mvU = UP_CAP; p.mvAt = now; }
    const rdt = Math.min(1, Math.max(0, (now - p.mvAt) / 1000));
    p.mvAt = now;
    p.mvB = Math.min(MV_CAP, p.mvB + MV_RATE * rdt);
    p.mvU = Math.min(UP_CAP, p.mvU + UP_RATE * rdt);
    const mx = np[0] - p.p[0], mz = np[2] - p.p[2], dh = Math.hypot(mx, mz), up = np[1] - p.p[1];
    if (!p.landAt && Math.abs(up) < 0.01 && np[1] < 40) p.landAt = now; // first packet without vertical motion after the bus = landed (a glide always descends): bot landing grace
    let ax = np[0], ay = np[1], az = np[2], over = 0;
    if (dh > p.mvB) { const k = dh > 1e-9 ? p.mvB / dh : 0; ax = p.p[0] + mx * k; az = p.p[2] + mz * k; over = dh - p.mvB; p.mvB = 0; } else p.mvB -= dh;
    if (up > p.mvU) { ay = p.p[1] + p.mvU; over = Math.max(over, up - p.mvU); p.mvU = 0; } else if (up > 0) p.mvU -= up;
    const st0 = match.storm, rad = Math.hypot(ax - (st0 ? st0.x : 0), az - (st0 ? st0.z : 0));
    if (rad <= MAX_FROM_CENTRE && np[1] < 140) { p.p[0] = ax; p.p[1] = ay; p.p[2] = az; } // no lower bound: there is no floor in the void
    else over = Math.max(over, 99);
    if (over > MV_SLACK && now - (p.corrAt || 0) >= MV_CORRECT_MS) { p.corrAt = now; socket.emit('correct', { p: [p.p[0], p.p[1], p.p[2]] }); }
    p.yaw = num(m.yaw, p.yaw);
    p.pitch = clamp(num(m.pitch, p.pitch), -1.5, 1.5);
    p.anim = clamp(Math.floor(num(m.anim, 0)), 0, 15);
    p.pick = !!m.pick;
    const s = clamp(Math.floor(num(m.slot, p.slot)), 0, 3);
    if (p.inv.slots[s]) {
      if (s !== p.slot && p.reload) { p.reload = null; sendInv(p); }
      if (s !== p.slot && p.using) cancelUse(p);
      p.slot = s;
    }
  });

  // Pre-game roaming on the start tile: the client sends lpos {x,z,yaw,anim} at ~10 Hz, the tick relays them as `lobbyPos` (LOBBY phase only).
  socket.on('lpos', (m = {}) => {
    if (match.phase !== 'LOBBY' || !p.joined || p.spectator) return;
    const x = m.x, z = m.z;
    if (typeof x !== 'number' || typeof z !== 'number' || !Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 500 || Math.abs(z) > 500) return;
    const now = Date.now();
    if (now - (p.lposAt || 0) < 40) return; // flood guard: at most ~25 per second per player
    p.lposAt = now;
    p.lp = { x: clamp(x, -LOBBY_HALF, LOBBY_HALF), z: clamp(z, -LOBBY_HALF, LOBBY_HALF), yaw: clamp(num(m.yaw, 0), -100, 100), anim: clamp(Math.floor(num(m.anim, 0)), 0, 15) };
    lobbyDirty = true;
  });

  socket.on('jump', () => {
    if (!p.inMatch || !p.alive || match.phase !== 'PLAYING' || !p.aboard) return;
    cancelUse(p);
    ejectFromBus(p, Date.now());
  });

  socket.on('slot', (m = {}) => {
    if (p.aboard) return;
    const s =clamp(Math.floor(num(m.slot, 0)), 0, 3);
    if (!p.inv.slots[s]) return;
    if (s !== p.slot && p.reload) p.reload = null;
    if (s !== p.slot) cancelUse(p); // changing weapon interrupts a medkit / shield potion
    p.slot = s;
    sendInv(p);
  });

  socket.on('reload', () => {
    if (!p.inMatch || !p.alive || match.phase !== 'PLAYING' || p.aboard) return;
    startReload(p); // startReload cancels an active use when a reload really starts
  });

  socket.on('use', (m = {}) => {
    startUse(p, m && m.kind);
  });

  socket.on('cancelUse', () => {
    cancelUse(p);
  });

  socket.on('shoot', (m = {}) => {
    if (!p.inMatch || !p.alive || match.phase !== 'PLAYING' || p.aboard) return;
    fireFrom(p, m.slot, m.o, m.d, m.ds);
  });

  socket.on('build', (m = {}) => {
    if (!p.inMatch || !p.alive || match.phase !== 'PLAYING' || p.aboard) return;
    const mat = MATS.includes(m.mat) ? m.mat : 'wood';
    const poolKey = mat === 'wood' ? 'mats' : mat;
    const kind = m.kind === 'pad' ? 'pad' : m.kind === 'ramp' ? 'ramp' : m.kind === 'floor' ? 'floor' : 'wall';
    const gx = Math.floor(num(m.gx, NaN)), gz = Math.floor(num(m.gz, NaN));
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) return;
    const nowB = Date.now();
    // turbo-build token bucket: refill 1 token per BUILD_MIN_MS up to BUILD_BURST; an empty bucket drops silently
    p.buildTokens = Math.min(BUILD_BURST, (p.buildTokens === undefined ? BUILD_BURST : p.buildTokens) + (nowB - (p.lastBuildAt || nowB)) / BUILD_MIN_MS);
    p.lastBuildAt = nowB;
    if (p.buildTokens < 1) return;
    p.buildTokens -= 1;
    const cost = kind === 'wall' ? WALL_COST : kind === 'ramp' ? RAMP_COST : kind === 'floor' ? FLOOR_COST : PAD_COST;
    if (p.inv[poolKey] < cost) { socket.emit('toast', { msg: `Not enough ${mat}!` }); return; }
    // the level comes from the client's `lvl` (a legacy `y` is ignored); the server derives every height from it
    const lvl = kind === 'pad' ? 0 : clamp(Math.floor(num(m.lvl, 0)), 0, MAX_LVL);
    const b = makePiece(kind, gx, gz, clamp(Math.floor(num(m.dir, 0)), 0, 3), lvl);
    if (!buildAllowed(b, p, nowB)) return; // rejection is silent, like the other build guards
    p.inv[poolKey] -= cost;
    p.builds = (p.builds || 0) + 1; // party-award stat (every accepted piece)
    cancelUse(p); // building interrupts a medkit / shield potion
    b.hp = kind === 'pad' ? 1 : BUILD_HP[kind][mat]; b.mat = mat; b.by = p.id;
    match.builds.set(b.key, b);
    io.emit('build', { key: b.key, kind, hp: b.hp, by: p.id, dir: b.dir, y: b.y, lvl: b.lvl, base: b.base, edit: b.edit || 0, mask: 0, mat });
    sendInv(p);
  });

  // style6 Z3 build editing: { key, mask } cuts the tiles whose bits are set out of YOUR OWN wall / floor (a mask is a full replacement, so editing again or sending 0 resets it);
  // { key } alone turns your own ramp a quarter. Rejected silently (with a toast for somebody else's piece): not in the match / dead / aboard, rate limit, unknown or pad key,
  // not the owner, out of reach, a mask that is not an integer in 0..510. The collision / hitscan boxes are rebuilt, then buildEdit goes to everyone (hp is untouched).
  socket.on('editBuild', (m = {}) => {
    if (!p.inMatch || !p.alive || match.phase !== 'PLAYING' || p.aboard) return;
    const nowE = Date.now();
    if (nowE - (p.lastEditAt || 0) < EDIT_MIN_MS) return;
    const b = match.builds.get(String(m.key || ''));
    if (!b || b.kind === 'pad') return;
    if (b.by !== p.id) { socket.emit('toast', { msg: 'You can only edit your own builds' }); return; }
    let cx, cy, cz;
    if (b.kind === 'wall') { const bx = wallBox(b.gx, b.gz, b.d, b.base); cx = (bx[0] + bx[3]) / 2; cy = bx[1] + 1.5; cz = (bx[2] + bx[5]) / 2; }
    else { cx = b.gx * GRID + GRID / 2; cy = b.y || 0; cz = b.gz * GRID + GRID / 2; }
    if (Math.hypot(cx - p.p[0], cz - p.p[2]) > 7.5 || Math.abs(cy - p.p[1]) > 6) return;
    if (b.kind === 'ramp') {
      if (m.mask !== undefined) return;
      b.dir = ((b.dir || 0) + 1) % 4;
    } else {
      if (!validEditMask(m.mask)) return;
      if (m.mask === (b.mask | 0)) return;
      b.mask = m.mask;
      b.edit = 0;
      b.boxes = b.kind === 'wall' ? wallMaskBoxes(b.gx, b.gz, b.d, b.base, b.mask) : floorMaskBoxes(b.gx, b.gz, b.y, b.mask);
      b.box = b.boxes[0];
    }
    p.lastEditAt = nowE;
    cancelUse(p);
    io.emit('buildEdit', { key: b.key, edit: 0, mask: b.mask | 0, dir: b.dir || 0, by: p.id });
  });

  // Pickaxe: +10 wood per swing at a tree; hitting the glowing weak point the server placed gives +20. Also breaks builds.
  socket.on('harvest', (m = {}) => {
    if (!p.inMatch || !p.alive || match.phase !== 'PLAYING' || p.aboard) return;
    const now = Date.now();
    if (now - (p.lastHarvest || 0) < HARVEST_MS) return;
    let kind = m.kind;
    if (kind === 'build') {
      const b = match.builds.get(String(m.id || ''));
      if (!b) return;
      let cx, cy, cz;
      if (b.kind === 'wall') { const bx = wallBox(b.gx, b.gz, b.d, b.base); cx = (bx[0] + bx[3]) / 2; cy = bx[1] + 1.5; cz = (bx[2] + bx[5]) / 2; }
      else if (b.kind === 'pad') { const [gx, gz] = b.key.replace('|pad', '').split(',').map(Number); cx = gx * GRID + GRID / 2; cy = 0.15; cz = gz * GRID + GRID / 2; }
      else { cx = b.gx * GRID + GRID / 2; cy = (b.y || 0) + (b.kind === 'ramp' ? 1.5 : 0); cz = b.gz * GRID + GRID / 2; }
      if (Math.hypot(cx - p.p[0], cz - p.p[2]) > 5.5 || Math.abs(cy - p.p[1]) > 5) return;
      p.lastHarvest = now;
      cancelUse(p);
      const dmg = m.crit ? 75 : 50;
      b.hp -= dmg;
      const pt = vec3(m.a) || [r2(cx), r2(cy), r2(cz)];
      if (b.hp <= 0) {
        match.builds.delete(b.key);
        io.emit('unbuild', { key: b.key });
      } else {
        io.emit('whit', { key: b.key, hp: Math.round(b.hp), amt: dmg, by: p.id, p: pt.map(r2) });
      }
      return;
    }
    if (kind !== 'tree' && kind !== 'rock' && kind !== 'scrap') kind = 'tree';
    const hid = String(m.id !== undefined ? m.id : (m.i !== undefined ? m.i : ''));
    const tgt = match.harv.get(hid);
    if (!tgt) return;
    kind = tgt.kind;
    const sc = tgt.s;
    const hwK = kind === 'tree' ? 0.4 : kind === 'rock' ? 1.0 : 0.9;
    const topK = kind === 'tree' ? 4 : kind === 'rock' ? 1.3 : 1.0;
    const mat = kind === 'tree' ? 'wood' : kind === 'rock' ? 'stone' : 'metal';
    const base10 = kind === 'scrap' ? 8 : 10;
    const reach = hwK * sc + 2.6;
    if (Math.hypot(p.p[0] - tgt.x, p.p[2] - tgt.z) > reach + 0.5) return;
    if (p.p[1] < -2.5 || p.p[1] > topK * sc + 1) return; // no harvesting from far above
    p.lastHarvest = now;
    cancelUse(p); // harvesting interrupts a medkit / shield potion
    const a = vec3(m.a);
    const crit = !!(a && p.weak && p.weak.kind === kind && p.weak.id === hid && Math.hypot(a[0] - p.weak.pos[0], a[1] - p.weak.pos[1], a[2] - p.weak.pos[2]) <= 0.6);
    const amt = crit ? base10 * 2 : base10;
    const poolKey = mat === 'wood' ? 'mats' : mat;
    p.inv[poolKey] = Math.min(999, p.inv[poolKey] + amt);
    // next weak point: on the surface facing the player
    const toP = Math.atan2(p.p[2] - tgt.z, p.p[0] - tgt.x) + (rand() - 0.5) * 2.0;
    const rad = hwK * sc + 0.05;
    const yLo = kind === 'tree' ? 0.7 : 0.2 * sc, yHi = kind === 'tree' ? 0.9 : Math.max(0.2, (topK - 0.4) * sc);
    p.weak = { kind, id: hid, pos: [r2(tgt.x + Math.cos(toP) * rad), r2(yLo + rand() * yHi), r2(tgt.z + Math.sin(toP) * rad)] };
    socket.emit('harvest', { kind, id: hid, mat, amt, crit, weak: p.weak.pos });
    sendInv(p);
  });

  socket.on('interact', (m = {}) => {
    if (!p.inMatch || !p.alive || match.phase !== 'PLAYING' || p.aboard) return;
    const now = Date.now();
    if (m.id === 'drop') {
      const d = match.drop;
      if (!d || d.state !== 'landed') return;
      const near = Math.hypot(p.p[0] - d.x, p.p[2] - d.z) <= 2.5;
      if (m.hold === 'start') {
        if (near && (!d.holder || d.holder === p.id)) { d.holder = p.id; d.holdStart = now; }
      } else if (m.hold === 'end') {
        if (d.holder === p.id && near && now - d.holdStart >= 1900) {
          d.state = 'claimed'; d.by = p.id; d.holder = null; clearDropBox();
          p.hp = 100; p.sh = 100; p.crown = true;
          placeWeapon(p, 'gold', 4);
          io.emit('drop', { state: 'claimed', x: d.x, z: d.z, by: p.id, name: p.name });
          sendInv(p);
        } else if (d.holder === p.id) { d.holder = null; d.holdStart = 0; }
      }
      return;
    }
    const c = match.chests.find(ch => ch.id === m.id);
    if (!c || c.open) return;
    if (Math.hypot(p.p[0] - c.x, p.p[2] - c.z) > 2.5 || Math.abs(p.p[1] - (c.y || 0)) > 3) return;
    openChest(p, c);
  });

  socket.on('pickup', (m = {}) => {
    if (!p.inMatch || !p.alive || match.phase !== 'PLAYING' || p.aboard) return;
    const it = match.loot.get(String(m.id));
    if (!it) return;
    if (Math.hypot(p.p[0] - it.x, p.p[2] - it.z) > 2.6 || Math.abs(p.p[1] - it.y) > 3) return;
    pickupItem(p, it);
  });

  socket.on('rematch', () => {
    if (match.phase !== 'ENDED' || !p.joined) return;
    match.rematchVotes.add(p.id);
    const humans = activePlayers().filter(h => !h.away);
    const all = humans.every(h => match.rematchVotes.has(h.id));
    io.emit('rematchVotes', { votes: [...match.rematchVotes], need: humans.length });
    if (all || p.id === hostId) startCountdown();
  });

  socket.on('endTest', () => {
    if (p.id !== hostId || match.phase !== 'PLAYING' || !match.solo) return;
    endMatch(null, 'Test ended by host');
  });

  // style6 N1: a resumable client whose socket dropped (transport close, ping timeout, tab sleep) is held as `away` for the grace period and can come back with its token;
  // a deliberate leave (`client namespace disconnect`) and clients without the resume protocol are removed at once, exactly as before.
  socket.on('disconnect', (reason) => {
    if (p.sock !== socket) return; // this socket was already replaced by a resume (or marked away by the stale sweep)
    if (players.get(p.id) !== p) return; // never joined
    if (p.canResume && reason !== 'client namespace disconnect' && p.token) markAway(p, Date.now());
    else dropPlayer(p);
  });
});

function startReload(p) {
  const wk = p.inv.slots[p.slot];
  if (!wk || p.reload) return;
  const W = WEAPONS[wk];
  if (p.inv.mag[p.slot] >= W.mag || p.inv.ammo[wk] <= 0) return;
  cancelUse(p); // reloading interrupts a medkit / shield potion
  p.reload = { slot: p.slot, until: Date.now() + W.reload * 1000 };
  sendInv(p);
}

function updateReloads(now) {
  for (const p of _parts) { // (called from the tick after refreshParts)
    if (!p.reload || now < p.reload.until) continue;
    const s = p.reload.slot, wk = p.inv.slots[s];
    p.reload = null;
    if (!wk) continue;
    const need = WEAPONS[wk].mag - p.inv.mag[s];
    const take = Math.min(need, p.inv.ammo[wk]);
    p.inv.mag[s] += take;
    p.inv.ammo[wk] -= take;
    sendInv(p);
  }
}

// ---------------------------------------------------------------- lobby roaming relay (10 Hz, LOBBY phase only)
function lobbyRelay(now) {
  if ((lobbyTickN++ & 1) || (!lobbyDirty && now - lobbyLastAt < 1000)) return; // every other tick = 10 Hz; idle lobbies re-send once a second for late joiners
  const rows = [];
  for (const q of players.values()) if (q.lp && q.joined && !q.isBot && !q.spectator) rows.push([q.id, r2(q.lp.x), r2(q.lp.z), r2(q.lp.yaw), q.lp.anim]);
  lobbyDirty = false; lobbyLastAt = now;
  if (rows.length) io.emit('lobbyPos', rows);
}

// ---------------------------------------------------------------- tick
let lastStormDmg = 0;
function tick() {
  const now = Date.now();
  sweepSessions(now); // style6 N1: end of a reconnect grace period / dead sockets
  if (match.phase === 'LOBBY') lobbyRelay(now);
  if (match.phase === 'COUNTDOWN' && now >= match.t0) beginPlaying();
  if (match.phase === 'ENDED' && now >= match.phaseEndsAt) backToLobby();
  const parts = refreshParts(); // this tick's participants (one shared array, no per-loop allocations)
  if (match.phase === 'PLAYING') {
    if (match.bus) {
      const over = now - match.bus.t0 >= match.bus.dur;
      const bp = busPos(now);
      for (const p of parts) {
        if (!p.alive || !p.aboard) continue;
        if (over) ejectFromBus(p, now);
        else { const q = p.p; q[0] = r2(bp[0]); q[1] = r2(bp[1]); q[2] = r2(bp[2]); }
      }
    }
    updateStorm(now);
    updateTiles(now);
    updateDrop(now);
    updateReloads(now);
    updateUses(now);
    updateBots(now);
    if (match.loot.size) { // auto-pickup ground ammo when grounded humans walk over it
      for (const p of parts) {
        if (!p.alive || p.isBot || p.aboard || p.away || p.p[1] < -1) continue;
        for (const it of match.loot.values()) { // (deleting the picked item while iterating a Map is safe)
          if (it.k !== 'ammo') continue;
          if (Math.hypot(it.x - p.p[0], it.z - p.p[2]) <= 1.6 && Math.abs(it.y - p.p[1]) <= 1.5) {
            if (pickupItem(p, it)) emitTo(p, 'autoAmmo', { w: it.w, amt: it.amt });
          }
        }
      }
    }
    if (match.drop && match.drop.holder) {
      const h = players.get(match.drop.holder);
      if (!h || !h.alive || Math.hypot(h.p[0] - match.drop.x, h.p[2] - match.drop.z) > 2.5) {
        match.drop.holder = null; match.drop.holdStart = 0;
      }
    }
    for (const p of parts) { // void: fell through where a tile was (or hovering below the arena plane)
      if (!p.alive) continue;
      if (p.aboard) { p.voidSince = 0; continue; }
      if (p.p[1] < VOID_Y) { eliminate(p, null, 'void'); continue; }
      if (p.p[1] < -1) { if (!p.voidSince) p.voidSince = now; else if (now - p.voidSince > 6000) eliminate(p, null, 'void'); } else p.voidSince = 0;
    }
    if (now - lastStormDmg >= 1000) {
      lastStormDmg = now;
      const st = match.storm, dps = MODE_CFG[match.mode].phases[st.idx].dps;
      if (dps > 0) {
        for (const p of parts) {
          if (p.alive && Math.hypot(p.p[0] - st.x, p.p[2] - st.z) > st.r) applyDamage(p, dps, null, 'storm', true);
        }
      }
    }
  }
  if (match.phase === 'ENDED') updateTiles(now);
  if (match.phase === 'PLAYING') { // position history for lag-compensated hit tests (last ~1.2 s)
    for (const p of parts) {
      const h = p.hist || (p.hist = []);
      const o = h.length >= 26 ? h.shift() : {}; // recycle the oldest sample (1.2 s at 20 Hz = 24-25 entries)
      o.t = now; o.x = p.p[0]; o.y = p.p[1]; o.z = p.p[2];
      h.push(o);
      while (h.length > 1 && h[0].t < now - 1200) h.shift();
    }
  }
  if (match.phase === 'COUNTDOWN' || match.phase === 'PLAYING' || match.phase === 'ENDED') emitSnap(now, parts);
}

// ---------------------------------------------------------------- snapshots
// One volatile 'snap' per tick. Row layout (UNCHANGED): [id,x,y,z,yaw,pitch,anim,slot,hp,sh,alive,crown,pick,aboard,wk].
// Efficiency: a DEAD player's row identical to the one last sent is left out (living players are always in every snapshot, the old tests and the client rely on
// that), everybody is re-sent once a second and on a phase change (lost volatile packets, late joiners); the zone object rides only every 3rd snapshot (and when
// its phase index changes). Rows are reused arrays (socket.io encodes synchronously inside emit), numbers are rounded to 2 decimals.
const _parts = [];
function refreshParts() { _parts.length = 0; for (const p of players.values()) if (p.inMatch) _parts.push(p); return _parts; }
let snapN = 0, snapPhase = '', snapStormIdx = -1, snapLoN = 0;
const _snapRows = [], _snapRowsLo = [];
// style6 N1: `n` = consecutive snapshot number per tier (the client measures loss from gaps); a client in room 'lo' (poor link, see `netq`) gets every 2nd snapshot with ALL rows
// (+ the zone every time, `lo: 1`) instead of the full-rate message; with nobody in 'lo' this is the old single broadcast.
function emitSnap(now, parts) {
  const full = snapN % 20 === 0 || match.phase !== snapPhase;
  snapN++; snapPhase = match.phase;
  let loN = 0; for (const q of players.values()) if (q.lo && q.sock) loN++;
  const sendLo = loN > 0 && (snapN & 1) === 0;
  const rows = _snapRows; rows.length = 0;
  const rowsLo = sendLo ? _snapRowsLo : null; if (rowsLo) rowsLo.length = 0;
  let alive = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.alive) alive++;
    let r = p.snRow;
    if (!r) { r = p.snRow = new Array(15).fill(0); p.snSent = null; }
    r[0] = p.id; r[1] = r2(p.p[0]); r[2] = r2(p.p[1]); r[3] = r2(p.p[2]); r[4] = r2(p.yaw); r[5] = r2(p.pitch);
    r[6] = p.anim; r[7] = p.slot; r[8] = Math.round(p.hp); r[9] = Math.round(p.sh); r[10] = p.alive ? 1 : 0; r[11] = p.crown ? 1 : 0; r[12] = p.pick ? 1 : 0; r[13] = p.aboard ? 1 : 0;
    r[14] = (p.inv && p.inv.slots[p.slot]) || '';
    if (rowsLo) rowsLo.push(r);
    const sent = p.snSent;
    if (!full && sent && !p.alive) {
      let same = true;
      for (let k = 0; k < 15; k++) if (sent[k] !== r[k]) { same = false; break; }
      if (same) continue;
    }
    if (!sent) p.snSent = r.slice(); else for (let k = 0; k < 15; k++) sent[k] = r[k];
    rows.push(r);
  }
  const playing = match.phase === 'PLAYING' && match.storm;
  const sendStorm = playing && (full || snapN % 3 === 0 || match.storm.idx !== snapStormIdx);
  if (playing) snapStormIdx = match.storm.idx;
  const msg = { t: now, pl: rows, now, alive, phase: match.phase, n: snapN };
  if (sendStorm) msg.storm = stormPayload(now); // (absent = unchanged; the client keeps the last zone)
  if (match.phase === 'COUNTDOWN') msg.t0 = match.t0; // only the countdown needs the start time (matchStart carries it too)
  if (!loN) { io.volatile.emit('snap', msg); return; }
  io.except('lo').volatile.emit('snap', msg);
  if (sendLo) {
    const lo = { t: now, pl: rowsLo, now, alive, phase: match.phase, n: ++snapLoN, lo: 1 };
    if (playing) lo.storm = stormPayload(now);
    if (match.phase === 'COUNTDOWN') lo.t0 = match.t0;
    io.to('lo').volatile.emit('snap', lo);
  }
}

// TICK_PROFILE=1 (off by default): log the server's per-tick work time, CPU use and snapshot size every 10 s.
// Test/measurement knob only: each tick's work is timed with hrtime (the snapshot byte count is measured by the raw test clients).
if (process.env.TICK_PROFILE) {
  for (const nm of ['newArena', 'beginMoveTiles']) { // one-off heavy calls: log how long they block the event loop
    const fn = { newArena, beginMoveTiles }[nm];
    const wrapped = function (...args) { const t0 = process.hrtime.bigint(); const r = fn.apply(this, args); console.log(`[tick] ${nm} blocked the loop for ${(Number(process.hrtime.bigint() - t0) / 1e6).toFixed(1)} ms`); return r; };
    if (nm === 'newArena') newArena = wrapped; else beginMoveTiles = wrapped;
  }
  const sect = {}; // per-section time inside the tick (sum / max ms per 10 s window)
  const timed = (nm, fn) => function (...args) { const t0 = process.hrtime.bigint(); const r = fn.apply(this, args); const ms = Number(process.hrtime.bigint() - t0) / 1e6; const q = sect[nm] || (sect[nm] = { sum: 0, max: 0 }); q.sum += ms; if (ms > q.max) q.max = ms; return r; };
  updateBots = timed('bots', updateBots); emitSnap = timed('snap', emitSnap); updateTiles = timed('tiles', updateTiles); updateStorm = timed('storm', updateStorm);
  updateDrop = timed('drop', updateDrop); updateReloads = timed('reloads', updateReloads); updateUses = timed('uses', updateUses);
  let samples = [], tStart = Date.now(), cpu0 = process.cpuUsage();
  setInterval(() => {
    const t0 = process.hrtime.bigint();
    tick();
    samples.push(Number(process.hrtime.bigint() - t0) / 1e6);
    const now = Date.now();
    if (now - tStart < 10000) return;
    samples.sort((a, b) => a - b);
    const n = samples.length, q = (f) => samples[Math.min(n - 1, Math.floor(n * f))];
    const c = process.cpuUsage(cpu0), wall = (now - tStart) * 1000;
    console.log(`[tick] ${((now - tStart) / 1000).toFixed(1)}s n=${n} work_ms p50=${q(0.5).toFixed(3)} p95=${q(0.95).toFixed(3)} max=${samples[n - 1].toFixed(3)} cpu=${((c.user + c.system) / wall * 100).toFixed(1)}% phase=${match.phase} players=${players.size}`);
    console.log('[tick] sections ms/tick (max): ' + Object.entries(sect).map(([k, v]) => `${k} ${(v.sum / n).toFixed(3)} (${v.max.toFixed(1)})`).join(', '));
    for (const k of Object.keys(sect)) delete sect[k];
    samples = []; tStart = now; cpu0 = process.cpuUsage();
  }, 1000 / TICK_HZ);
} else {
  setInterval(tick, 1000 / TICK_HZ);
}

// Render (and Docker / systemd) stop a service with SIGTERM: say goodbye to the sockets, close the listener and exit 0 (hard exit after 4 s at the latest).
let shuttingDown = false;
function shutdown(sig) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] ${sig} received: closing`);
  const t = setTimeout(() => process.exit(0), 4000);
  if (t.unref) t.unref();
  try { io.close(() => process.exit(0)); } catch (e) { process.exit(0); } // io.close() also closes the http server
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

server.listen(PORT, HOST, () => {
  console.log(`Aiden's Birthday Royale running on http://${HOST}:${PORT}  (open http://localhost:${PORT})`);
  console.log(`Arena seed ${match.seed}: ${match.tiles.size} tiles, ${match.solids.length} solids, ${match.chests.length} chests`);
  if (STORM_SPEED !== 1) console.log(`TEST MODE: storm timeline running ${STORM_SPEED}x faster`);
});
