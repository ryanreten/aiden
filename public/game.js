// Aiden's Birthday Royale - client: boot, sockets, input, movement, camera, aiming, HUD.
import * as THREE from 'three';
import { io } from './net.js';
import * as V from './visuals.js';
import { HEROES } from './heroes.js';
import { LIGHT, CAMFADE } from './toy.js';
import { actx, sfx, setSfxVolume } from './sfx.js';
import { makeLandmark, makeDownedMarker, makeRibbon } from './party.js';
// Playable roster = the six original heroes (each has 2 colour variants)
const HERO_KEYS = HEROES.map(h => h.key);
const HERO_NAME = Object.fromEntries(HEROES.map(h => [h.key, h.name]));
const heroDef = (k) => HEROES.find(h => h.key === k) || HEROES[0];

const $ = (id) => document.getElementById(id);
const COLORS = ['#ff4f81', '#3fa9f5', '#52d273', '#ffb627', '#a66cff', '#ff7a3d', '#2ed3c6', '#f5f5f5'];
const RARITY = V.RARITY || [{ name: 'Plain', color: '#ece8f6' }, { name: 'Fancy', color: '#4fe3b0' }, { name: 'Sparkly', color: '#4db4ff' },
  { name: 'Wild', color: '#ff4fb4' }, { name: 'Birthday Gold', color: '#ffc21f' }]; // style2V3: own tier names (were Common / Uncommon / Rare / Epic / Legendary)
const rarOf = (r) => RARITY[Math.max(0, Math.min(RARITY.length - 1, r | 0))];
const WEAPON_INFO = {
  pistol: { name: 'Starter Pistol', rate: 4,    mag: 12, pellets: 1, spread: 0.012, auto: false, tracer: 0xfff3a0, range: 120 },
  smg:    { name: 'Rapid SMG',  rate: 11,      mag: 30, pellets: 1, spread: 0.02,  auto: true,  tracer: 0xfff3a0, range: 70 },
  sniper: { name: 'Long Shot',  rate: 0.9,     mag: 5,  pellets: 1, spread: 0,     auto: false, tracer: 0xffffff, range: 300 },
  ar:   { name: 'Assault Rifle', rate: 6,       mag: 30, pellets: 1, spread: 0.012, auto: true,  tracer: 0xfff3a0, range: 150 },
  sg:   { name: 'Shotgun',       rate: 1 / 1.1, mag: 5,  pellets: 8, spread: 0.065, auto: false, tracer: 0xffb36b, range: 45 },
  gold: { name: 'Gold Blaster',  rate: 3,       mag: 12, pellets: 1, spread: 0,     auto: true,  tracer: 0xffd84a, range: 200 },
  popper: { name: 'Confetti Popper', rate: 1 / 1.1, mag: 3, pellets: 1, spread: 0.008, auto: false, tracer: 0xff8fc0, range: 60 },
  ribbon: { name: 'Grapple Ribbon',  rate: 1 / 0.8, mag: 3, pellets: 1, spread: 0,     auto: false, tracer: 0xff5aa8, range: 30 },
  arc:  { name: 'Arc Blaster',   rate: 9,       mag: 40, pellets: 1, spread: 0.006, auto: true,  tracer: 0x7df9ff, range: 32 },
};
const MOVE = { walk: 6.0, sprint: 8.5, glide: 10, gravity: 22, jump: 8, padV: 20, glideTime: 3, glideFall: -2.6,
  skyFall: -14, skySpeed: 9, gliderFall: -5, gliderSpeed: 14, deployAt: 35, vAccel: 25, flareH: 8, flareFall: -1.5, airR: 135 };
// Glider: SPACE toggles it (open / close) while you are above MOVE.deployAt; at or below that height it opens by itself and stays open.
const MAT_INFO = {
  wood:  { name: 'wood',  css: '#c98a4b', spark: 0xc98a4b },
  stone: { name: 'stone', css: '#a9b8cc', spark: 0xa9b8cc },
  metal: { name: 'metal', css: '#7fa6d6', spark: 0x9fc4ee },
};
const MAT_ORDER = ['wood', 'stone', 'metal'];
// harvestable targets: half-width per scale, height per scale (same rules as the server). Instances live in S.harvest (by id).
const HARV = {
  tree:  { hw: 0.4, top: 4,   mat: 'wood',  amt: 10, mid: 1.1 },
  rock:  { hw: 1.0, top: 1.3, mat: 'stone', amt: 10, mid: 0.7 },
  scrap: { hw: 0.9, top: 1.0, mat: 'metal', amt: 8,  mid: 0.5 },
};
const SWING_MS = 450;
const AIR_ANIMS = new Set(['jump', 'fall', 'glide', 'sky']);
const PR = 0.4, PH = 1.8, GRID = 4;
const TILE = 24, RISE_MS = 2500, VOID_Y = -25, ARENA_CLAMP = 138;
const CAM = { dist: 3.6, height: 1.6, shoulder: 0.85, sens: 0.0022 };

// ------------------------------------------------------------------ shared ground rule (tiles)
// KEEP IDENTICAL to groundY() in server.js: flat y = 0 on an existing tile that is walkable (risen, not yet dropped), else void (-999).
// Tile (gx, gz) is centred on (gx * 24, gz * 24) and covers +-12 m. Times are server clock ms; S.srvOff = serverNow - Date.now().
function srvNow() { return Date.now() + S.srvOff; }
function tileAt(x, z) { return S.tiles.get(Math.floor((x + TILE / 2) / TILE) + ',' + Math.floor((z + TILE / 2) / TILE)) || null; }
function groundY(x, z, now = srvNow()) {
  const t = tileAt(x, z);
  if (!t) return -999;
  if (t.dropAt && now >= t.dropAt) return -999;
  if (now < t.appearAt + RISE_MS) return -999;
  return 0;
}
// First distance along a ray that crosses the flat ground plane above an existing tile, or -1.
function rayGround(o, d, maxT) {
  if (d[1] >= -1e-6 || o[1] < 0) return -1;
  const t = -o[1] / d[1];
  if (t > maxT) return -1;
  return groundY(o[0] + d[0] * t, o[2] + d[2] * t) > -900 ? t : -1;
}

// ------------------------------------------------------------------ state
const S = {
  id: null, hostId: null, map: null, phase: 'LOBBY', solo: false, lobby: null,
  models: null, world: null, welcome: null, joined: false, view: 'loading',
  me: { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: -0.1, onGround: true, glideT: 0, anim: 'aim',
        alive: false, hp: 100, sh: 0, crown: false, inMatch: false, sky: null, aboard: false },
  bus: null, busMesh: null, buildMat: 'wood', dipT: 0, spaceBlock: false, nums: [], lastBusKey: '',
  inv: null, slot: 0, buildMode: null, edit: null, editPend: null, pick: false, lastSwing: 0, chopUntil: 0, weak: null, weakRing: null,
  tiles: new Map(),        // "gx,gz" -> {k,gx,gz,state,appearAt,warnAt,dropAt,T}
  srvOff: 0,               // serverNow - Date.now()
  harvest: new Map(),      // id -> {id,kind,x,z,s,tk} harvestable trees / rocks / scrap on live tiles
  chestPos: new Map(),     // id -> {x,y,z,tk} (y = 3.5 on roof decks, else 0)
  voidT: 0, warnedKey: '', lastTileUpd: 0,
  ramps: new Map(),        // "gx,gz,lvl" -> ramp record (one ramp per cell and level: towers)
  rampCells: new Map(),    // "gx,gz" -> [ramp records of that cell] (fast lookup for groundAt)
  popping: [],             // freshly built pieces playing the pop-in scale animation
  players: new Map(),      // id -> {id,name,color,char,rig,buf,hp,sh,alive,crown,slot,cur:{...},hitbox}
  chests: new Map(),       // id -> mesh
  builds: new Map(),       // key -> {kind, mesh, box}
  pads: [], drop: null, storm: null, stormEndsLocal: 0, alive: 0,
  spectating: null, keys: {}, mouseDown: false, locked: false,
  lastShot: [0, 0, 0, 0], lastMoveSent: 0, holdE: null, t0Local: 0, endInfo: null, endAt: 0,
  profile: loadProfile(), stage: [], aimPoint: new THREE.Vector3(), countdownBeep: -1,
  lastHudKey: '', lastMinimap: 0, hurtT: 0, hitMarkT: 0, fpsT: 0, fpsN: 0, recoilPitch: 0,
  loot: new Map(),         // id -> {item, mesh}
  botInfo: new Map(),      // id -> {id,name,color,char,skin}
  elims: 0, adsHeld: false, adsK: 0, bots: loadBots(), lastHudSlots: '',
  using: null,             // { kind:'heal'|'shield', start, ms } while a consumable is being used (server 'useStart')
  emote: null,             // { until } while dancing (key B)
  dmgDirs: [],             // active damage-direction arcs { el, x, z, until }
  stormPhase: -1, hbT: 1, lastCons: '', lastArrowDist: -1,
  dmgEls: [], bars: {}, shake: 0, shakeT: 0, sprintK: 0, sprintDust: 0, sprinting: false,
  mode: loadMode(), matchMode: 'arena', equipUntil: 0, bloomKick: 0, lastFireAt: 0, stillT: 0, curSpread: 0.012, fsa: false,
  reloadTrack: null, editTarget: null,
  myTeam: 0, revive: null, revives: new Map(), grapple: null, ribbons: new Map(), visited: new Set(), landmarks: new Map(), downK: 0,
};

function loadMode() {
  try { const m = localStorage.getItem('abr-mode'); if (['arena', 'classic', 'duos', 'squad'].includes(m)) return m; } catch (e) { /* storage unavailable */ }
  return 'classic';
}

function loadBots() {
  let v = 5;
  try { const s = localStorage.getItem('abr-bots'); if (s !== null && [0, 3, 5, 8, 11].includes(Number(s))) v = Number(s); } catch (e) { v = 5; }
  return v;
}

// ---- r5 settings: mouse sensitivity (x0.4 .. x2.5 of the base CAM.sens = 0.0022) and SFX volume (0 .. 1 of the 0.32 master gain); both persisted
// (abr-sens, abr-sfx) and applied on load. Bot difficulty (abr-diff) is the host's lobby choice.
const SENS_BASE = 0.0022;
const SETTINGS = { sens: 1, sfx: 1 };
function readSetting(key, lo, hi, def) {
  try { const s = localStorage.getItem(key); if (s !== null && s !== '') { const v = Number(s); if (Number.isFinite(v)) return Math.max(lo, Math.min(hi, v)); } } catch (e) { /* storage unavailable */ }
  return def;
}
function saveSetting(key, v) { try { localStorage.setItem(key, String(v)); } catch (e) { /* storage unavailable */ } }
function applySens(v) { SETTINGS.sens = Math.max(0.4, Math.min(2.5, Number.isFinite(v) ? v : 1)); CAM.sens = SENS_BASE * SETTINGS.sens; }
function applySfx(v) { SETTINGS.sfx = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1)); setSfxVolume(SETTINGS.sfx); }
applySens(readSetting('abr-sens', 0.4, 2.5, 1));
applySfx(readSetting('abr-sfx', 0, 1, 1));
const fmtSens = (v) => (Math.round(v * 100) / 100).toFixed(2).replace(/(\.\d)0$/, '$1') + 'x';
function syncSettingsUi() {
  if (!$('sensRange')) return;
  $('sensRange').value = String(SETTINGS.sens); $('sensVal').textContent = fmtSens(SETTINGS.sens);
  $('sfxRange').value = String(Math.round(SETTINGS.sfx * 100)); $('sfxVal').textContent = Math.round(SETTINGS.sfx * 100) + '%';
}
function wireSettings() {
  const sr = $('sensRange'), fr = $('sfxRange');
  if (!sr || !fr) return;
  sr.addEventListener('input', () => { applySens(parseFloat(sr.value)); saveSetting('abr-sens', SETTINGS.sens); $('sensVal').textContent = fmtSens(SETTINGS.sens); });
  fr.addEventListener('input', () => { applySfx(parseFloat(fr.value) / 100); saveSetting('abr-sfx', SETTINGS.sfx); $('sfxVal').textContent = Math.round(SETTINGS.sfx * 100) + '%'; });
  fr.addEventListener('change', () => { actx(); sfx.pickup(); }); // let go of the slider: one sample sound at the new volume
  $('sensReset').addEventListener('click', () => { applySens(1); saveSetting('abr-sens', 1); syncSettingsUi(); });
  $('sfxReset').addEventListener('click', () => { applySfx(1); saveSetting('abr-sfx', 1); syncSettingsUi(); actx(); sfx.pickup(); });
  syncSettingsUi();
}
wireSettings();
// host's bot skill choice (the server keeps the truth in the lobby payload: `difficulty`)
const DIFFS = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']];
const DIFF_LABEL = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
S.diff = (() => { try { const d = localStorage.getItem('abr-diff'); if (DIFF_LABEL[d]) return d; } catch (e) { /* storage unavailable */ } return 'normal'; })();
S.setupKey = ''; S.lastWheel = 0; S.spUpd = 0;

function loadProfile() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem('abr-profile') || 'null'); } catch (e) { p = null; }
  return {
    name: (p && typeof p.name === 'string') ? p.name.slice(0, 12) : '',
    color: (p && COLORS.includes(p.color)) ? p.color : COLORS[Math.floor(Math.random() * COLORS.length)],
    char: (p && HERO_KEYS.includes(p.char)) ? p.char : HERO_KEYS[Math.floor(Math.random() * HERO_KEYS.length)],
    skin: 'none', // outfits were for the old models; heroes use colour variants instead
    variant: (p && p.variant === 1) ? 1 : 0,
  };
}
function saveProfile() { try { localStorage.setItem('abr-profile', JSON.stringify(S.profile)); } catch (e) { /* storage unavailable */ } }

// ------------------------------------------------------------------ renderer / boot
const canvas = $('game');
const R = V.initRenderer(canvas);
const { renderer, scene, camera } = R;
// Graphics quality toggle (Esc menu), remembered per laptop
let savedGfx = null;
try { savedGfx = localStorage.getItem('abr-gfx'); } catch (e) { savedGfx = null; }
// gfxC: three tiers (Ultra-Fast / Balanced / High). ?gfx=fast|balanced|high in the URL overrides the saved choice (escape hatch for a weak laptop).
let urlGfx = null;
try { urlGfx = new URLSearchParams(location.search).get('gfx'); } catch (e) { urlGfx = null; }
const GFX_ORDER = ['auto', 'fast', 'balanced', 'high'], GFX_NAMES = { auto: 'Auto', fast: 'Ultra-Fast', balanced: 'Balanced', high: 'High' }; // Auto = adaptive governor in visuals.js (V.perf), default
{
  const want = GFX_ORDER.includes(urlGfx) ? urlGfx : savedGfx;
  if (V.setQuality) V.setQuality(GFX_ORDER.includes(want) ? want : 'auto');
  if (GFX_ORDER.includes(urlGfx)) { try { localStorage.setItem('abr-gfx', urlGfx); } catch (e) { /* storage unavailable */ } }
}
const gfxPick = () => (V.getQuality ? V.getQuality() : 'auto');
function updateGfxBtn() { $('gfxBtn').textContent = 'Graphics: ' + (GFX_NAMES[gfxPick()] || 'Auto'); }
$('gfxBtn').onclick = () => {
  const next = GFX_ORDER[(Math.max(0, GFX_ORDER.indexOf(gfxPick())) + 1) % GFX_ORDER.length]; // Auto -> Ultra-Fast -> Balanced -> High -> Auto
  const mode = (V.setQuality && V.setQuality(next)) || next;
  try { localStorage.setItem('abr-gfx', mode); } catch (e) { /* storage unavailable */ }
  updateGfxBtn();
};
updateGfxBtn();
const timer = new THREE.Timer();
timer.connect(document);
const raycaster = new THREE.Raycaster();
const CENTER = new THREE.Vector2(0, 0);
const hitboxGroup = new THREE.Group();
scene.add(hitboxGroup);
const hitboxGeo = new THREE.BoxGeometry(0.9, 1.85, 0.9);
const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
const stormMesh = V.makeStorm();
stormMesh.visible = false;
scene.add(stormMesh);
const ghost = { wall: V.makeWall(true), pad: V.makePad(true), ramp: V.makeRamp(true), floor: V.makeFloor(true) };
ghost.wall.visible = ghost.pad.visible = ghost.ramp.visible = ghost.floor.visible = false;
scene.add(ghost.wall, ghost.pad, ghost.ramp, ghost.floor);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();

// WebSocket first (lowest latency; no sticky-session problems on a free host). If it cannot connect within 4 s (blocked WebSocket, odd proxy)
// the same socket switches to long-polling (+ upgrade): all handlers stay attached because the socket object is the same.
// style6 N1: the session token (issued by the server after the first join) lives in sessionStorage, so an F5 or a dropped connection comes back as the SAME player (same hero, position, health, inventory)
// within the server's grace period. `v: 1` = this client speaks the resume protocol (the server then holds a dropped player instead of removing them at once).
const SESS_KEY = 'abr-session';
function netToken() { try { return (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SESS_KEY)) || ''; } catch (e) { return ''; } }
function netSetToken(t) { try { if (typeof sessionStorage !== 'undefined') { if (t) sessionStorage.setItem(SESS_KEY, t); else sessionStorage.removeItem(SESS_KEY); } } catch (e) { /* storage unavailable: the game still works, it just cannot resume */ } }
const socket = io({ transports: ['websocket'], reconnectionDelay: 400, reconnectionDelayMax: 2500, auth: (cb) => { const t = netToken(); cb(t ? { v: 1, token: t } : { v: 1 }); } });
function netFallback() {
  if (socket.connected || !socket.io || !socket.io.opts) return false;
  socket.io.opts.transports = ['polling', 'websocket'];
  try { socket.disconnect(); socket.connect(); } catch (e) { /* the manager retries on its own */ }
  if (S.view === 'loading') { const l = $('loadLabel'); if (l) l.textContent = 'Slow connection: trying the fallback…'; }
  return true;
}
setTimeout(netFallback, 4000);
S.netFallback = netFallback; // test handle

$('loadLabel').textContent = 'Connecting to the party…';
// name tags / damage numbers are drawn on canvases, so wait (briefly) for the display font
const fontsReady = (document.fonts && document.fonts.load)
  ? Promise.race([document.fonts.load('64px "Lilita One"').catch(() => {}), new Promise(r => setTimeout(r, 2500))])
  : Promise.resolve();
Promise.all([V.loadModels((f, label) => {
  $('loadBar').style.width = (f * 100).toFixed(1) + '%';
  $('loadLabel').textContent = `${label} ${Math.round(f * 100)}%`;
}), fontsReady, V.loadAnimPack ? V.loadAnimPack() : null]).then(([models]) => { S.models = models; }, (e) => { // style6 Z2: the animation pack (~0.5 MB) loads in parallel behind the loading screen; a failure is silent (procedural animation)
  console.error('Model loading crashed, using procedural fallbacks', e);
  S.models = { chars: {} };
}).then(() => { tryEnterGame(); startHeroModels(); setTimeout(renderHeroArt, 0); });

// heroH5: the user's hero models (public/heroes/<key>_<variant>.glb) load lazily AFTER the loading screen; a missing file is normal (the built-in hero stays), a rig is rebuilt as soon as its model arrives
function startHeroModels() {
  if (!V.loadHeroModels) return;
  V.loadHeroModels((f) => { S.heroLoad = f; heroModelLine(); }, heroModelReady).then(() => { S.heroLoad = 1; heroModelLine(); }, (e) => console.warn('[heroes] loading failed, using the built-in heroes', e && e.message));
}
function heroModelReady(key) {
  try {
    renderHeroArt(key); // the hero card follows a custom model
    for (const st of S.stage) if (st.key === key) st.variant = -1; // updateLobbyStage rebuilds a stage rig whose variant differs from the wanted one
    if (S.lobby) updateLobbyStage();
    for (const P of S.players.values()) { // a model that arrives mid-match: rebuild that hero's live rigs in place
      if (P.char !== key || !P.rig || P.rig.custom) continue;
      const old = P.rig, pos = old.root.position.clone(), vis = old.root.visible, info = playerInfo(P.id);
      V.disposeCharacter(old);
      P.rig = V.makeCharacter(S.models, P.char, info.color, { name: info.name, isLocal: P.id === S.id, variant: info.variant === 1 ? 1 : 0 });
      P.rig.root.position.copy(pos); P.rig.root.visible = vis; scene.add(P.rig.root);
    }
  } catch (e) { console.warn('[heroes] rebuild failed', e && e.message); }
  heroModelLine();
}
// tiny status line on the hero card: Custom model / Built-in / Loading
function heroModelLine() {
  const e = $('heroModel'); if (!e || !V.heroModelStatus) return;
  const me = S.lobby && S.lobby.players.find(p => p.id === S.id), hk = me ? me.char : S.profile.char, st = V.heroModelStatus(hk, S.profile.variant || 0);
  const txt = st === 'custom' ? 'Custom model' : ''; // toy heroes are built in: only a user-supplied GLB gets a label
  if (e.textContent !== txt) e.textContent = txt;
  e.classList.toggle('custom', st === 'custom');
}

function tryEnterGame() {
  if (!S.models || !S.welcome || S.world) return;
  const w = S.welcome;
  // the world is built from the CURRENT tile set (tiles events may have arrived before the models finished loading)
  const mapNow = Object.assign({}, S.map, { tiles: [...S.tiles.values()].map(t => Object.assign({}, t.T, { appearAt: t.appearAt, warnAt: t.warnAt, dropAt: t.dropAt })) });
  S.world = V.buildWorld(scene, mapNow, S.models, groundY);
  for (const t of S.tiles.values()) registerTileContent(t);
  if (S.phase !== 'LOBBY') setLoot(w.loot);
  (w.builds || []).forEach(addBuild);
  if (w.drop) onDrop(w.drop);
  buildLobbyStage();
  const enter = () => {
    try { for (const k of ['pistol', 'ar', 'sg', 'smg', 'sniper', 'gold', 'arc', 'popper', 'ribbon']) V.weaponIcon(k); } catch (e) { /* icons are optional */ } // toyT3: render the hotbar icons once, under the loading screen
    $('loading').classList.add('hidden');
    ensureBusMesh(); // style6 N1: a player who reloaded the page while riding the blimp
    musicUi(); if (MUSIC.on) musicLoad(); // the theme is fetched only now, after the loading screen
    sendProfile(true);
    if (S.phase === 'LOBBY') showLobby();
    else enterMatchView(false);
  };
  // r5b: the world's shader programs are linked in parallel first (V.buildWorld -> world.ready): keep the loading screen up until the warm frame is drawn, never longer than 8 s
  if (S.world && S.world.ready && S.world.ready.then) { let go = false; const once = () => { if (!go) { go = true; enter(); } }; S.world.ready.then(once, once); setTimeout(once, 8000); } else enter();
}

// Audio synth lives in ./sfx.js (imported above)

// ------------------------------------------------------------------ theme music (Web Audio, gapless loop)
// /audio/theme.mp3 is ONE seamless 115.2 s loop: fetched lazily after the loading screen, decoded once, played by an AudioBufferSourceNode with
// loop = true (sample-accurate, no gap) through its own GainNode (default 0.5). Starts on the first user gesture, plays in the lobby and on the end
// screen, fades out over 1.5 s when the countdown starts and back in when the lobby returns. localStorage 'abr-music' = '0' turns it off.
const MUSIC = { on: true, vol: 0.5, zone: false, level: 0, fadeS: 0, buf: null, bytes: null, fetching: false, decoding: false, src: null, gain: null, ctx: null, tries: 0, gesture: false };
try { MUSIC.on = localStorage.getItem('abr-music') !== '0'; } catch (e) { MUSIC.on = true; }
S.music = MUSIC; // test / QA handle (window.__abr.S.music)
function musicTarget() { return MUSIC.on && MUSIC.zone ? MUSIC.vol : 0; }
function musicApply(fadeS) {
  MUSIC.level = musicTarget(); MUSIC.fadeS = fadeS;
  const g = MUSIC.gain, c = MUSIC.ctx;
  if (!g || !c) return;
  try {
    const t = c.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(MUSIC.level, t + Math.max(0.02, fadeS));
  } catch (e) { g.gain.value = MUSIC.level; }
}
function musicLoad() {
  if (MUSIC.buf || MUSIC.bytes || MUSIC.fetching || MUSIC.tries > 2) return;
  MUSIC.fetching = true; MUSIC.tries++;
  try {
    fetch('/audio/theme.mp3?v=1').then((r) => { if (!r.ok) throw new Error('theme ' + r.status); return r.arrayBuffer(); })
      .then((bytes) => { MUSIC.bytes = bytes; MUSIC.fetching = false; musicStart(); })
      .catch(() => { MUSIC.fetching = false; });
  } catch (e) { MUSIC.fetching = false; }
}
function musicStart() {
  if (MUSIC.src || MUSIC.decoding || !MUSIC.gesture || !MUSIC.on || (!MUSIC.bytes && !MUSIC.buf)) return;
  const c = actx(); // null when there is no Web Audio: the game stays silent, nothing else changes
  if (!c) return;
  MUSIC.ctx = c;
  if (!MUSIC.buf) {
    MUSIC.decoding = true;
    const bytes = MUSIC.bytes; MUSIC.bytes = null;
    const done = (buf) => { MUSIC.decoding = false; MUSIC.buf = buf; musicStart(); };
    const fail = () => { MUSIC.decoding = false; };
    try { const p = c.decodeAudioData(bytes, done, fail); if (p && p.catch) p.catch(fail); } catch (e) { fail(); }
    return;
  }
  const src = c.createBufferSource(), g = c.createGain();
  src.buffer = MUSIC.buf; src.loop = true;
  g.gain.value = 0;
  src.connect(g); g.connect(c.destination);
  MUSIC.src = src; MUSIC.gain = g;
  src.start(0);
  musicApply(1.2);
}
function musicGesture() { MUSIC.gesture = true; if (MUSIC.on) { musicLoad(); musicStart(); } }
['pointerdown', 'keydown', 'touchstart'].forEach((t) => document.addEventListener(t, musicGesture, true));
function musicUi() {
  $('musicBtn').classList.toggle('off', !MUSIC.on);
  $('musicBtn').title = MUSIC.on ? 'Music: on (click to mute)' : 'Music: off (click to play)';
  $('musicBtn2').textContent = 'Music: ' + (MUSIC.on ? 'On' : 'Off');
}
function musicToggle() {
  MUSIC.on = !MUSIC.on;
  try { localStorage.setItem('abr-music', MUSIC.on ? '1' : '0'); } catch (e) { /* storage unavailable */ }
  musicUi();
  MUSIC.gesture = true;
  if (MUSIC.on) { musicLoad(); musicStart(); }
  musicApply(MUSIC.on ? 0.6 : 0.4);
}
$('musicBtn').onclick = musicToggle;
$('musicBtn2').onclick = musicToggle;
if ($('dbgBtn')) $('dbgBtn').onclick = () => setDebug(!S.dbg); // style2V3: pause-menu switch for the fps / ping read-outs
// the music plays in the lobby and on the end screen only (checked a few times a second; also called right at the state changes)
function musicTick() {
  const z = S.view === 'lobby' || (!!S.endInfo && !$('endScreen').classList.contains('hidden'));
  if (z !== MUSIC.zone) { MUSIC.zone = z; musicApply(z ? 1.2 : 1.5); }
}
setInterval(musicTick, 250);

// ------------------------------------------------------------------ UI helpers
function showToast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.remove('hidden'); t.style.opacity = '1';
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.classList.add('hidden'), 300); }, 2200);
}
// style2V3: ONE centre message at a time. Banners go through a small priority queue: a higher priority interrupts (4 = you died / fell, 3 = urgent gloom / legendary,
// 2 = everything else, 1 = minor), an equal or lower one waits its turn (stale ones are dropped after 9 s). updateCentre() (below) also keeps the Party Blimp / glider card
// and the "Click to look around" hint out of the way while a banner is up, so the bus is never covered by three stacked messages.
const BQ = { cur: null, q: [] };
function bannerPaint(it) {
  const b = $('banner');
  b.className = ''; void b.offsetWidth; // restart the pop animation
  if (it.cls) b.className = it.cls;
  b.textContent = it.text;
  if (it.sub) { const s = document.createElement('small'); s.textContent = it.sub; b.appendChild(s); }
  b.style.opacity = '1';
  BQ.cur = it;
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(bannerDone, it.ms > 0 ? it.ms : 2500);
}
function bannerDone() {
  BQ.cur = null;
  const now = Date.now();
  BQ.q = BQ.q.filter((x) => now - x.at < 9000);
  let bi = -1;
  for (let i = 0; i < BQ.q.length; i++) if (bi < 0 || BQ.q[i].pri > BQ.q[bi].pri) bi = i;
  if (bi >= 0) { const nx = BQ.q.splice(bi, 1)[0]; bannerPaint(nx); } else $('banner').style.opacity = '0';
}
function showBanner(text, sub = '', ms = 2500, cls = '', pri = 2) {
  const it = { text, sub, ms, cls, pri, at: Date.now() };
  const cur = BQ.cur;
  if (cur && cur.text !== text) {
    if (pri > cur.pri) { if (cur.pri >= 2) BQ.q.unshift({ ...cur, at: Date.now() }); } // interrupted: an important one comes back afterwards
    else { BQ.q = BQ.q.filter((x) => x.text !== text); BQ.q.push(it); if (BQ.q.length > 3) BQ.q.shift(); return; }
  }
  bannerPaint(it);
}
// one centre slot: banner > Party Blimp / glider card > "Click to look around" hint. body[data-cc] tells the CSS which one owns the centre.
function updateCentre() {
  const b = $('banner');
  const cc = BQ.cur && b && b.style.opacity === '1' ? 'banner' : ($('busPrompt') && !$('busPrompt').classList.contains('hidden') ? 'bus' : '');
  if (document.body.dataset.cc !== cc) document.body.dataset.cc = cc;
  const ab = S.me && S.me.aboard && S.bus ? '1' : ''; // style4 X3: riding the Party Blimp (CSS lifts the centre banner so it never covers the bow)
  if (document.body.dataset.ab !== ab) document.body.dataset.ab = ab;
}
// style2V3: debug read-outs (fps / ping / tier) are hidden by default; F3 or the pause-menu switch shows them, ?debug in the URL starts with them on. Ping shows by itself (small) only when it is bad.
function setDebug(on, save = true) {
  S.dbg = !!on;
  document.body.classList.toggle('dbgOn', S.dbg);
  const bt = $('dbgBtn'); if (bt) bt.textContent = 'Debug info: ' + (S.dbg ? 'On' : 'Off');
  if (save) { try { localStorage.setItem('abr-debug', S.dbg ? '1' : '0'); } catch (e) { /* storage unavailable */ } }
}
{ let on = false; try { on = localStorage.getItem('abr-debug') === '1' || /[?&]debug\b/.test(location.search || ''); } catch (e) { on = false; } setDebug(on, false); }
function addFeed(parts, mine) {
  const d = document.createElement('div');
  if (mine) d.className = 'mine';
  for (const part of parts) {
    if (part && part.glyph) { d.appendChild(weaponGlyph(part.glyph)); continue; }
    if (part && part.dist) { const fd = document.createElement('span'); fd.className = 'fd'; fd.textContent = part.dist; d.appendChild(fd); continue; } // styleS3: distance chip
    const [txt, color] = part;
    const s = document.createElement('span');
    s.textContent = txt;
    if (color) { s.style.color = color; s.style.fontWeight = '900'; }
    d.appendChild(s);
  }
  $('killfeed').prepend(d);
  setTimeout(() => d.remove(), 5400);
  while ($('killfeed').children.length > 5) $('killfeed').lastChild.remove();
}
// tiny inline SVG weapon glyphs for the kill feed (24x12 viewBox, drawn in currentColor)
const GLYPHS = {
  popper: '<path d="M2 8l3-5 11 1 6-3v10l-6-3-8 0-1 4H4z"/>',
  ribbon: '<circle cx="8" cy="5" r="4"/><path d="M11 4h9l2-2v3l-2 3v-3h-9z"/><path d="M5 8h4l-1 4H5z"/>',
  pistol: '<path d="M3 3h13v3h-6l-1 5H6l1-5H3z"/><rect x="16" y="3.5" width="3" height="1.6"/>',
  smg: '<path d="M2 3h15v3h-5v1h-2v5H8V7H6l-1 4H3l1-4H2z"/><rect x="17" y="4" width="5" height="1.6"/>',
  ar: '<path d="M1 4h5l2-1h9v2h2v-1h4v2h-4v1h-6v1h-2v3H9V8H6l-1 3H3l1-3H1z"/>',
  sniper: '<path d="M1 6h15l2-2h2v2h3v1.6h-3v1h-4L14 10H9l-1 2H6l1-2H3z"/><rect x="7" y="2.5" width="6" height="1.8" rx=".9"/>',
  sg: '<path d="M1 5h16l1.5-1.5H22v6h-3.5L17 8H9l-1 3H5.5L6 8H1z"/>',
  gold: '<path d="M3 3h13v3h-6l-1 5H6l1-5H3z"/><rect x="16" y="3.5" width="3" height="1.6"/><circle cx="21" cy="4.3" r="1.6"/>',
  arc: '<path d="M2 4h6l2-1h6v3h-4l-1 5H8l1-5H5v1H2z"/><path d="M17 3l-2 3h3l-2 4 5-5h-3l2-2z"/>',
  pick: '<path d="M11 2L3 4.5l1.4 1.4L11 4zM11 2c5 0 8 2 9 5l-1.6.8C17.6 5.6 15 4.3 11 4z"/><rect x="10.4" y="3" width="1.6" height="8.5"/>',
  storm: '<path d="M13 1L6 7h4l-2 5 8-7h-4z"/>',
  void: '<path d="M12 11L6 3h12z"/><rect x="11" y="1" width="2" height="2"/>',
};
function weaponGlyph(key) {
  const wrap = document.createElement('span');
  wrap.className = 'wg';
  wrap.innerHTML = `<svg viewBox="0 0 24 12" aria-hidden="true" fill="currentColor">${GLYPHS[key] || GLYPHS.ar}</svg>`;
  return wrap;
}
// ---- hero art (toy rework): the lobby cards, the big portrait, the player rows and the podium show RENDERS of the real 3D toy heroes (one offscreen render per hero / style at load); no pre-made images
const HERO_ART = new Map();
let HERO_ART_FAILED = false, heroKit = null;
const BLANK_PNG = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const heroArtKey = (charKey, variant) => `${HERO_KEYS.includes(charKey) ? charKey : 'captain'}_${variant === 1 ? 1 : 0}`;
const heroArtSrc = (charKey, variant) => HERO_ART.get(heroArtKey(charKey, variant)) || BLANK_PNG;
const gunArtSrc = (key) => V.weaponIcon(key); // toyT3: hotbar icons are rendered from the 3D toy weapons (no image files); "" until the renderer exists
// <img> with the hero render; it fills in as soon as the renders exist (applyHeroArt); if rendering is impossible onFail is called (coloured initials)
function heroImg(charKey, variant, cls, onFail) {
  const img = document.createElement('img');
  img.alt = HERO_NAME[charKey] || '';
  if (cls) img.className = cls;
  img.classList.add('full');
  const hk = heroArtKey(charKey, variant).split('_');
  img.dataset.hk = hk[0]; img.dataset.hv = hk[1];
  img._fail = onFail || null;
  img.src = heroArtSrc(charKey, variant);
  if (HERO_ART_FAILED && onFail) setTimeout(() => onFail(img), 0);
  return img;
}
function applyHeroArt() {
  for (const im of document.querySelectorAll('img[data-hk]')) {
    const s = HERO_ART.get(im.dataset.hk + '_' + im.dataset.hv);
    if (s) { if (im.src !== s) im.src = s; } else if (HERO_ART_FAILED && im._fail) im._fail(im);
  }
  S.heroShown = null; if (S.lobby) renderLobby(); // the big portrait picks its render up
}
function heroArtKit() {
  if (heroKit) return heroKit;
  const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 480;
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  r.setPixelRatio(1); r.setSize(320, 480, false); r.setClearColor(0x000000, 0);
  r.toneMapping = THREE.NeutralToneMapping;
  const sc = new THREE.Scene();
  // realR1: the realistic light recipe (warm sun, blue sky fill, warm ground bounce; same numbers as real.js RLIGHT) + a cool rim so the card reads against the dark lobby panels
  sc.add(new THREE.HemisphereLight(0x9cc8ff, 0xc99a6a, 1.15));
  const key = new THREE.DirectionalLight(0xfff0d6, 2.6); key.position.set(-2.5, 4, 5); sc.add(key);
  const rim = new THREE.DirectionalLight(0xbfe0ff, 1.5); rim.position.set(3, 2.5, -4); sc.add(rim);
  heroKit = { canvas, r, scene: sc, cam: new THREE.PerspectiveCamera(24, 320 / 480, 0.1, 50), hp: new THREE.Vector3() };
  return heroKit;
}
function heroArtFrame(kit, rig) { // camera distance so that the whole hero (feet to hat) fits with a small margin
  rig.root.updateMatrixWorld(true);
  rig.head.getWorldPosition(kit.hp);
  const h = Math.max(1.4, kit.hp.y + (rig.headTop || 0.7)), d = (h * 1.12) / (2 * Math.tan(THREE.MathUtils.degToRad(12)));
  kit.cam.position.set(0, h * 0.5 + 0.05, d); kit.cam.lookAt(0, h * 0.5, 0);
}
function heroArtRender(kit, key, variant) {
  const rig = V.makeCharacter(S.models, key, '#ffffff', { variant, anim: 'idle' });
  kit.scene.add(rig.root);
  const st = { anim: 'idle', yaw: Math.PI - 0.42, pitch: 0, alive: true };
  for (let i = 0; i < 3; i++) V.animateCharacter(rig, st, 1 / 30);
  heroArtFrame(kit, rig);
  kit.r.render(kit.scene, kit.cam);
  const url = kit.canvas.toDataURL('image/png');
  V.disposeCharacter(rig);
  return url;
}
// renders all 12 (or just one hero) once; called after the models are ready
function renderHeroArt(onlyKey) {
  try {
    const kit = heroArtKit();
    for (const k of HERO_KEYS) { if (onlyKey && k !== onlyKey) continue; for (const v of [0, 1]) HERO_ART.set(k + '_' + v, heroArtRender(kit, k, v)); }
  } catch (e) { console.warn('[heroes] hero art render failed', e && e.message); if (!HERO_ART.size) HERO_ART_FAILED = true; }
  applyHeroArt();
}
// slowly turning live preview of the selected hero over the big portrait (a 2D canvas fed by the offscreen renderer, ~25 fps, only while the lobby is on screen)
const heroLive = { cv: null, ctx: null, rig: null, key: '', want: null, on: false, t: 0, last: 0 };
function heroLiveSet(hk, hv) {
  if (HERO_ART_FAILED) return;
  heroLive.want = [hk, hv];
  if (!heroLive.on) { heroLive.on = true; requestAnimationFrame(heroLiveTick); }
}
function heroLiveTick(now) {
  requestAnimationFrame(heroLiveTick);
  if (S.view !== 'lobby') { // out of the lobby (loading / match): free the preview rig and its offscreen GL context (it is re-created on the way back)
    if (heroLive.rig) { V.disposeCharacter(heroLive.rig); heroLive.rig = null; heroLive.key = ''; }
    if (heroKit && S.view !== 'loading') { try { heroKit.r.dispose(); heroKit.r.forceContextLoss(); } catch (e) { /* gone */ } heroKit = null; }
    return;
  }
  const stage = $('heroStage'), big = $('heroBig');
  if (!stage || !big || document.hidden || !stage.offsetParent || !S.models || !heroLive.want || now - heroLive.last < 38) return;
  const dt = Math.min(0.1, (now - heroLive.last) / 1000); heroLive.last = now;
  let kit; try { kit = heroArtKit(); } catch (e) { HERO_ART_FAILED = true; return; }
  if (!heroLive.cv) {
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 480; cv.id = 'heroLive';
    cv.style.cssText = 'position:absolute;left:50%;top:0;height:100%;width:auto;aspect-ratio:2/3;transform:translateX(-50%);pointer-events:none;filter:drop-shadow(0 8px 10px rgba(2,15,80,.35))';
    stage.appendChild(cv); heroLive.cv = cv; heroLive.ctx = cv.getContext('2d');
  }
  const [hk, hv] = heroLive.want, key = hk + '|' + hv + '|' + S.profile.color;
  if (!heroLive.rig || heroLive.key !== key) {
    if (heroLive.rig) V.disposeCharacter(heroLive.rig);
    heroLive.rig = V.makeCharacter(S.models, hk, S.profile.color || '#ffffff', { variant: hv, anim: 'idle' }); kit.scene.add(heroLive.rig.root);
    heroLive.key = key; heroLive.t = 0;
  }
  heroLive.t += dt;
  V.animateCharacter(heroLive.rig, { anim: 'idle', yaw: Math.PI - 0.3 + Math.sin(heroLive.t * 0.55) * 0.75, pitch: 0, alive: true }, dt);
  heroArtFrame(kit, heroLive.rig);
  kit.r.render(kit.scene, kit.cam);
  heroLive.ctx.clearRect(0, 0, 320, 480); heroLive.ctx.drawImage(kit.canvas, 0, 0);
  if (big.style.visibility !== 'hidden') big.style.visibility = 'hidden';
}
function heroInitials(charKey) {
  const w = String(HERO_NAME[charKey] || charKey || '?').split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[1][0] : String(w[0] || '?').slice(0, 2)).toUpperCase();
}
// lead (toy UI): a player's colour used as TEXT on the cream cards must stay readable; light colours are mixed toward the ink colour
function inkOn(color) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(color || ''));
  if (!m) return '#3b3458';
  const r = parseInt(m[1].slice(0, 2), 16), g = parseInt(m[1].slice(2, 4), 16), b = parseInt(m[1].slice(4, 6), 16);
  const lum = r * 0.299 + g * 0.587 + b * 0.114;
  if (lum <= 150) return '#' + m[1];
  const k = Math.min(0.75, (lum - 150) / 140 + 0.35), mix = (v, t) => Math.round(v * (1 - k) + t * k);
  return 'rgb(' + mix(r, 0x3b) + ',' + mix(g, 0x34) + ',' + mix(b, 0x58) + ')';
}
// style8 V3: a player's colour as TEXT on a dark navy card (end rows, award tiles): mixed toward white until it is light enough (dark gold on navy was unreadable)
function inkLight(color) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(color || ''));
  if (!m) return '#ffffff';
  const r = parseInt(m[1].slice(0, 2), 16), g = parseInt(m[1].slice(2, 4), 16), b = parseInt(m[1].slice(4, 6), 16);
  const lum = r * 0.299 + g * 0.587 + b * 0.114, k = lum >= 200 ? 0.1 : Math.min(0.8, 0.45 + (200 - lum) / 220), mix = (v) => Math.round(v * (1 - k) + 255 * k);
  return 'rgb(' + mix(r) + ',' + mix(g) + ',' + mix(b) + ')';
}
function portrait(charKey, color, small, variant = 0) {
  const e = document.createElement('span');
  e.className = 'pt' + (small ? ' sm' : '');
  const c = String(color || '#ffffff');
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  const lum = m ? (parseInt(m[1].slice(0, 2), 16) * 0.299 + parseInt(m[1].slice(2, 4), 16) * 0.587 + parseInt(m[1].slice(4, 6), 16) * 0.114) : 200;
  e.style.background = c;
  e.style.color = lum > 150 ? '#1d1033' : '#ffffff';
  e.title = HERO_NAME[charKey] || '';
  if (HERO_KEYS.includes(charKey)) e.appendChild(heroImg(charKey, variant, '', (img) => { img.remove(); e.textContent = heroInitials(charKey); }));
  else e.textContent = heroInitials(charKey);
  return e;
}
// style6 Z3: white X ticks on a body hit, a gold ring + bigger gold X on a headshot, a big coral X on an elimination, a small grey tick on a build (all restart cleanly when hits come fast)
function hitMarker(kill, head, wall) {
  const h = $('hitmarker');
  h.classList.remove('show', 'kill', 'head', 'wall', 'pred'); void h.offsetWidth;
  h.classList.add('show'); if (kill) h.classList.add('kill'); else if (head) h.classList.add('head'); else if (wall) h.classList.add('wall');
}
function predictedHitMarker() {
  const h = $('hitmarker');
  h.classList.remove('show', 'kill', 'head', 'wall', 'pred'); void h.offsetWidth;
  h.classList.add('show', 'pred');
}
// ---- animated damage numbers: DOM labels pinned to a world point, pop in, rise and fade
const dmgLayer = $('dmgNums');
const _np = new THREE.Vector3();
function dmgNum(pos, amt, kind, vid) {
  if (!dmgLayer) return;
  const M = S.dmgMerge; // a second hit on the same body while its number is still popping adds into it (one clean, bigger number instead of a pile)
  if (vid && M && M.vid === vid && M.kind === kind && M.rec.t < 0.4 && M.rec.life > M.rec.t) {
    const r = M.rec; r.amt += amt; r.sp.textContent = String(Math.round(r.amt)); r.t = Math.min(r.t, 0.12); r.y = pos.y;
    r.el.classList.remove('bump'); void r.el.offsetWidth; r.el.classList.add('bump');
    return;
  }
  if (S.dmgEls.length > 26) return;
  const el = document.createElement('div');
  const crit = kind === 'head';
  el.className = 'dn ' + (crit ? 'crit' : kind === 'shield' ? 'sh' : kind === 'wall' ? 'wall' : 'hp');
  const sp = document.createElement('span');
  sp.textContent = String(Math.round(amt));
  el.appendChild(sp);
  dmgLayer.appendChild(el);
  const rec = { el, sp, amt, x: pos.x + (Math.random() - 0.5) * 0.4, y: pos.y, z: pos.z + (Math.random() - 0.5) * 0.4, t: 0, dx: (Math.random() - 0.5) * 30, life: crit ? 1.15 : 0.95 };
  S.dmgEls.push(rec);
  S.dmgMerge = vid ? { vid, kind, rec } : null;
}
function updateDmgNums(dt) {
  for (let i = S.dmgEls.length - 1; i >= 0; i--) {
    const n = S.dmgEls[i];
    n.t += dt;
    if (n.t >= n.life) { n.el.remove(); S.dmgEls.splice(i, 1); continue; }
    _np.set(n.x, n.y, n.z).project(camera);
    if (_np.z > 1) { n.el.style.opacity = '0'; continue; }
    const k = n.t / n.life;
    const rise = 66 * (1 - Math.pow(1 - Math.min(1, k * 1.3), 3)); // quick lift that settles, then it hangs while it fades
    const x = (_np.x * 0.5 + 0.5) * innerWidth + n.dx * k, y = (-_np.y * 0.5 + 0.5) * innerHeight - rise;
    n.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    n.el.style.opacity = k > 0.55 ? String(Math.max(0, ((1 - k) / 0.45) ** 1.4)) : '1';
  }
}
// ---- smooth health / shield bars: the fill follows the value quickly, a pale chip trail drains slowly behind it
function animBar(id, v, dt, max = 100) {
  const el = $(id);
  const tgt = Math.max(0, Math.min(100, v / max * 100));
  const st = S.bars[id] || (S.bars[id] = { fill: tgt, chip: tgt, hold: 0 });
  if (tgt >= st.fill) { st.fill += (tgt - st.fill) * Math.min(1, dt * 10); if (tgt - st.fill < 0.1) st.fill = tgt; if (st.fill > st.chip) st.chip = st.fill; }
  else {
    st.fill += (tgt - st.fill) * Math.min(1, dt * 14);
    if (st.chip - st.fill > 0.3 && st.hold <= 0) st.hold = 0.4;
  }
  if (st.hold > 0) st.hold -= dt;
  else if (st.chip > st.fill) st.chip = Math.max(st.fill, st.chip - 28 * dt);
  if (Math.abs(st.fill - tgt) < 0.05) st.fill = tgt;
  el.querySelector('i').style.width = st.fill.toFixed(2) + '%';
  const u = el.querySelector('u'); if (u) u.style.width = st.chip.toFixed(2) + '%';
  const b = el.querySelector('b'); const r = String(Math.round(v)); if (b.textContent !== r) b.textContent = r;
}
function playerInfo(id) {
  const lp = S.lobby && S.lobby.players.find(p => p.id === id);
  return lp || S.botInfo.get(id) || { id, name: '???', color: '#ffffff', char: 'captain', variant: 0, wins: 0 };
}
function playerColor(id) { return playerInfo(id).color; }

// ------------------------------------------------------------------ lobby UI
const swatches = $('swatches');
COLORS.forEach(c => {
  const b = document.createElement('b');
  b.style.background = c; b.dataset.color = c;
  b.onclick = () => { S.profile.color = c; saveProfile(); sendProfile(); renderLobby(); faceCamera(); };
  swatches.appendChild(b);
});
const charsEl = $('chars');
HERO_KEYS.forEach(k => {
  const d = document.createElement('div');
  d.className = 'c'; d.dataset.char = k;
  d.title = heroDef(k).blurb || '';
  d.appendChild(heroImg(k, 0, 'charThumb', (im) => im.remove()));
  const lb = document.createElement('span'); lb.className = 'lb'; lb.textContent = HERO_NAME[k].split(' ')[0]; d.appendChild(lb);
  const sm = document.createElement('small'); d.appendChild(sm);
  d.onclick = () => {
    if (d.classList.contains('taken')) return;
    S.profile.char = k; saveProfile(); sendProfile(); renderLobby(); faceCamera();
  };
  charsEl.appendChild(d);
});
const skinsEl = $('skins');
[0, 1].forEach(v => { // colour variant of the chosen hero (labels follow the hero in renderLobby)
  const d = document.createElement('div');
  d.className = 'c'; d.dataset.variant = String(v);
  d.onclick = () => { S.profile.variant = v; saveProfile(); sendProfile(); renderLobby(); faceCamera(); };
  skinsEl.appendChild(d);
});
const modeEl = $('modeSel');
if (modeEl) {
  [
    { id: 'classic', label: 'Classic BR', sub: 'Solid island & the Gloom' },
    { id: 'arena', label: 'Tile Arena', sub: 'Collapsing floor' },
    { id: 'duos', label: 'Duos', sub: 'Teams of 2, revive your mate' },
    { id: 'squad', label: 'Squad', sub: 'Family vs bot teams of 4' },
  ].forEach(md => {
    const d = document.createElement('div');
    d.className = 'c'; d.dataset.mode = md.id;
    d.textContent = md.label;
    const sm = document.createElement('small'); sm.textContent = md.sub; d.appendChild(sm);
    d.onclick = () => {
      S.mode = md.id;
      try { localStorage.setItem('abr-mode', md.id); } catch (e) { /* storage unavailable */ }
      renderLobby();
    };
    modeEl.appendChild(d);
  });
}
$('nameInput').value = S.profile.name;
$('nameInput').addEventListener('input', () => {
  S.profile.name = $('nameInput').value.slice(0, 12);
  saveProfile();
  clearTimeout(sendProfile._t);
  sendProfile._t = setTimeout(() => sendProfile(), 300);
});
$('readyBtn').onclick = () => {
  actx();
  const me = S.lobby && S.lobby.players.find(p => p.id === S.id);
  if (!me) return;
  if (!S.profile.name.trim()) { showToast('Type your name first!'); $('nameInput').focus(); return; }
  socket.emit('ready', { ready: !me.ready });
};
$('startBtn').onclick = () => { actx(); socket.emit('start', { bots: S.bots, mode: S.mode, difficulty: S.diff }); };
// host only: the bot count + skill go to the server with `setup` (every change; the lobby payload then carries bots + difficulty for everybody)
function sendSetup() {
  if (!S.lobby || !S.id || S.lobby.hostId !== S.id) return;
  S.setupKey = S.bots + '|' + S.diff;
  socket.emit('setup', { bots: S.bots, difficulty: S.diff });
}
// the lobby payload says who the host is: a new host pushes its saved choice once; everybody else just displays the server's values
function syncSetupFromLobby(m) {
  if (!m || !S.id || m.hostId !== S.id) { S.setupKey = ''; return; }
  const key = S.bots + '|' + S.diff;
  if (S.setupKey !== key && (m.bots !== S.bots || m.difficulty !== S.diff)) sendSetup(); else S.setupKey = key;
}
const botsEl = $('botsSel');
[0, 3, 5, 8, 11].forEach(n => {
  const d = document.createElement('div');
  d.className = 'c'; d.dataset.bots = String(n);
  d.textContent = String(n);
  d.onclick = () => {
    S.bots = n;
    try { localStorage.setItem('abr-bots', String(n)); } catch (e) { /* storage unavailable */ }
    botsEl.classList.add('hidden'); // the bots drawer closes after a pick
    sendSetup();
    renderLobby();
  };
  botsEl.appendChild(d);
});
const diffEl = $('diffSel');
DIFFS.forEach(([key, label]) => {
  const d = document.createElement('div');
  d.className = 'c'; d.dataset.diff = key;
  d.textContent = label;
  d.tabIndex = 0; d.setAttribute('role', 'radio'); // keyboard reachable like a real control (focus ring in the CSS)
  d.onclick = () => {
    if (!S.lobby || S.lobby.hostId !== S.id) return; // host only
    S.diff = key;
    try { localStorage.setItem('abr-diff', key); } catch (e) { /* storage unavailable */ }
    sendSetup();
    renderLobby();
  };
  d.addEventListener('keydown', (e) => { if (e.code === 'Enter' || e.code === 'Space') { if (e.preventDefault) e.preventDefault(); d.onclick(); } });
  diffEl.appendChild(d);
});
// small drawers: bots (game-mode box), colour + style (opens from the hero card), controls help
$('botsBtn').onclick = () => { actx(); botsEl.classList.toggle('hidden'); };
$('styleBtn').onclick = () => { actx(); $('drawer').classList.toggle('hidden'); faceCamera(); };
$('drawerClose').onclick = () => $('drawer').classList.add('hidden');
$('ctrlBtn').onclick = () => $('ctrlPanel').classList.toggle('hidden');

function sendProfile(force) {
  if (!S.world && !force) return;
  socket.emit('join', { name: S.profile.name || 'Guest', color: S.profile.color, char: S.profile.char, skin: 'none', variant: S.profile.variant || 0 });
  S.joined = true;
}

function renderLobby() {
  const L = S.lobby;
  if (!L) return;
  const me = L.players.find(p => p.id === S.id);
  const active = L.players.filter(p => !p.spectator);
  $('pcount').textContent = active.length;
  const list = $('playerList');
  list.textContent = '';
  for (const p of L.players) {
    const row = document.createElement('div'); row.className = 'pl' + (p.id === S.id ? ' me' : '');
    const dot = portrait(p.char, p.color, false, p.variant || 0);
    const nm = document.createElement('span'); nm.className = 'nm';
    const vName = HERO_NAME[p.char] ? heroDef(p.char).variants[p.variant === 1 ? 1 : 0].name : '';
    nm.textContent = p.name; // my row is highlighted (gold outline), so no "(you)" suffix eating the narrow name column
    const nmSub = document.createElement('small'); nmSub.textContent = `${HERO_NAME[p.char] || ''}${vName ? ' · ' + vName : ''}${p.wins ? ` · ${p.wins} win${p.wins > 1 ? 's' : ''}` : ''}`;
    nm.appendChild(nmSub);
    row.append(dot, nm);
    const tag = (txt, cls) => { const t = document.createElement('span'); t.className = 'tag ' + (cls || ''); t.textContent = txt; row.appendChild(t); };
    if (p.id === L.hostId) tag('HOST', 'host');
    if (p.spectator) tag('WATCHING');
    else tag(p.ready ? 'READY' : '…', p.ready ? 'rdy' : '');
    list.appendChild(row);
  }
  for (let i = L.players.length; i < 4; i++) { const e = document.createElement('div'); e.className = 'pl empty'; e.textContent = '+'; list.appendChild(e); } // realR3: empty party slots
  { const w = me ? me.wins | 0 : 0, nm = $('lvName'); if (nm) { nm.textContent = (me && me.name) || S.profile.name || 'Player'; $('lvNum').textContent = String(1 + w); $('lvXp').style.width = (w % 5) * 20 + '%'; $('lvTxt').textContent = w ? `${w} win${w > 1 ? 's' : ''} · ${5 - (w % 5)} to next level` : 'Win a match to level up'; } } // realR3: level card (level = 1 + wins)
  for (const b of swatches.children) b.classList.toggle('on', b.dataset.color === S.profile.color);
  const myHero = heroDef(me ? me.char : S.profile.char);
  for (const c of skinsEl.children) {
    const v = Number(c.dataset.variant);
    c.textContent = myHero.variants[v].name;
    c.classList.toggle('on', v === (S.profile.variant || 0));
  }
  const taken = new Set(active.filter(p => p.id !== S.id).map(p => p.char));
  for (const c of charsEl.children) {
    const k = c.dataset.char;
    c.classList.toggle('on', me ? me.char === k : S.profile.char === k);
    c.classList.toggle('taken', taken.has(k));
    c.querySelector('small').textContent = taken.has(k) ? 'taken' : (me && me.char === k ? 'you' : '');
    const im = c.querySelector('img.charThumb');
    if (im && (me ? me.char === k : S.profile.char === k)) {
      const s = heroArtSrc(k, S.profile.variant || 0);
      im.dataset.hv = String(S.profile.variant || 0); // the selected hero's card shows the chosen style
      if (!im.src || im.src !== s) { im.classList.remove('legacy'); im.classList.add('full'); im.src = s; }
    }
  }
  if (me && me.char !== S.profile.char && !me.spectator) { S.profile.char = me.char; saveProfile(); }
  // big hero showcase (the selected hero, shown large) + locker drawer labels
  {
    const hk = me ? me.char : S.profile.char, hv = S.profile.variant || 0, key = hk + '|' + hv;
    if (S.heroShown !== key) {
      S.heroShown = key;
      const big = $('heroBig');
      big.classList.remove('hidden');
      big.onerror = () => big.classList.add('hidden');
      big.src = heroArtSrc(hk, hv);
      if (HERO_ART_FAILED) big.classList.add('hidden'); else heroLiveSet(hk, hv); // the big portrait: a slowly turning live render of the 3D hero (the still render underneath is the fallback)
      big.alt = HERO_NAME[hk] || '';
      // restart the slide-in animation
      big.style.animation = 'none'; void big.offsetWidth; big.style.animation = '';
      $('heroName').textContent = HERO_NAME[hk] || '';
      $('heroVar').textContent = `${myHero.variants[hv].name} style`;
      heroModelLine();
    }
  }
  $('readyBtn').textContent = me && me.ready ? 'Not ready' : 'Ready!';
  $('readyBtn').disabled = !me || me.spectator;
  $('readyBtn').classList.toggle('blue', !(me && me.ready));
  $('readyBtn').classList.toggle('ghost', !!(me && me.ready));
  const isHost = S.id === L.hostId;
  const allReady = active.length > 0 && active.every(p => p.ready);
  $('startBtn').classList.toggle('hidden', !isHost);
  $('startBtn').disabled = !allReady;
  $('startBtn').textContent = active.length === 1 && S.bots === 0 ? 'Solo test' : 'Play';
  if ($('modeWrap')) $('modeWrap').classList.toggle('hidden', !isHost);
  if (modeEl) for (const c of modeEl.children) c.classList.toggle('on', c.dataset.mode === S.mode);
  $('botsWrap').classList.toggle('hidden', !isHost);
  $('modeBox').classList.toggle('hidden', !isHost);
  $('botsBtn').textContent = S.bots === 0 ? 'None' : String(S.bots);
  for (const c of botsEl.children) c.classList.toggle('on', Number(c.dataset.bots) === S.bots);
  for (const c of diffEl.children) c.classList.toggle('on', c.dataset.diff === S.diff);
  { // everybody who is not the host reads the server's choice: 'Bots: 5 - Normal' (hidden while the payload has no bots field)
    const info = $('botsInfo'), showInfo = !isHost && L.bots != null;
    info.classList.toggle('hidden', !showInfo);
    if (showInfo) {
      const txt = `Bots: ${Number(L.bots) === 0 ? 'None' : L.bots} - ${DIFF_LABEL[L.difficulty] || 'Normal'}`;
      if (info.textContent !== txt) info.textContent = txt;
    }
  }
  let hint = '', waiting = false;
  const notReady = active.filter(p => !p.ready).length;
  const waitTxt = `Waiting for ${notReady} player${notReady === 1 ? '' : 's'}`;
  if (me && me.spectator) hint = 'The party is full (4 players). You can watch!';
  else if (me && !me.ready) hint = notReady > 1 ? `Press READY · ${notReady} players still to ready up` : 'Press READY when you are set!';
  else if (isHost) { hint = allReady ? (active.length === 1 && S.bots === 0 ? 'Solo test: explore, loot and try the Gloom alone' : S.bots > 0 ? `Everyone is ready: PLAY with ${S.bots} bots` : 'Everyone is ready: press PLAY!') : `${waitTxt}…`; waiting = !allReady; }
  else { hint = allReady ? 'Waiting for the host to press PLAY…' : `${waitTxt}…`; waiting = true; }
  $('lobbyHint').textContent = hint;
  $('lobbyHint').classList.toggle('wait', waiting);
  S.lobbyN = active.length;
  updateLobbyStage();
}

// 3D lobby stage: the four characters stand on their launch pads in the arena plaza (start tile, flat y = 0)
// six heroes in an arc around the fountain (the fountain is a 3.2 m solid box at the plaza centre)
const STAGE_SPOTS = [[-5.2, 2.6], [-3.4, 3.6], [-1.15, 4.1], [1.15, 4.1], [3.4, 3.6], [5.2, 2.6]];
function stageRig(k, variant, i, tag, isLocal) {
  const rig = V.makeCharacter(S.models, k, '#ffffff', { name: tag || HERO_NAME[k], anim: 'idle', variant, isLocal: !!isLocal });
  rig.root.position.set(STAGE_SPOTS[i][0], 0, STAGE_SPOTS[i][1]);
  scene.add(rig.root);
  return rig;
}
function buildLobbyStage() {
  HERO_KEYS.forEach((k, i) => S.stage.push({ key: k, i, variant: 0, tagKey: HERO_NAME[k], rig: stageRig(k, 0, i) }));
}
function updateLobbyStage() {
  if (!S.lobby) return;
  for (const st of S.stage) {
    const owner = S.lobby.players.find(p => !p.spectator && p.char === st.key);
    // show the variant the owner picked (or mine, if this is my hero and the server has not echoed it yet)
    const want = owner ? (owner.id === S.id ? (S.profile.variant || 0) : (owner.variant === 1 ? 1 : 0)) : 0;
    // the name tag over a hero is the player's name (hidden over my own hero); an unowned hero keeps its hero name
    const tagKey = owner ? (owner.id === S.id ? '\u0001me' : owner.name) : HERO_NAME[st.key];
    if (want !== st.variant || tagKey !== st.tagKey) {
      const vis = st.rig.root.visible, p0 = st.rig.root.position.clone();
      V.disposeCharacter(st.rig);
      st.rig = stageRig(st.key, want, st.i, owner && owner.id !== S.id ? owner.name : '', !!owner && owner.id === S.id);
      st.rig.root.visible = vis; st.variant = want; st.tagKey = tagKey;
      if (S.view === 'lobby' && S.roam && S.roam.on) st.rig.root.position.copy(p0);
    }
    const col = owner ? owner.color : '#ffffff';
    for (const m of st.rig.mats) if (m.userData.rimColor) m.userData.rimColor.value.set(col);
    st.owner = owner ? owner.id : null;
  }
}
function setStageVisible(v) { for (const st of S.stage) st.rig.root.visible = v; }

// ------------------------------------------------------------------ pre-game roam (lobby phase)
// While the lobby is open the local hero runs around the start-tile plaza with the REAL match physics: stepLocal() / updateCamera() are only CALLED
// from here (the match flags they test are set for the duration of the call, nothing in them is duplicated). The position goes out as `lpos` at 10 Hz;
// the other players come back as `lobbyPos` [[id,x,z,yaw,anim],...]. The six stage rigs double as the roaming heroes (a hero belongs to one player at most).
// A remote hero with no fresh lobbyPos data (older server) simply stays on its stage spot, idle, as before. Roaming stops with the countdown (view = 'match').
const ROAM = { on: false, keys: {}, drag: false, sentAt: 0, remote: new Map(), spawned: false, face: 0, edge: 10.5, emoteUntil: 0, idleT: 0, zoom: 0, turnUntil: 0 };
// style3W1: the faces must be SEEN. Idle in the lobby = the hero turns to a 3/4 front view toward the lens and the camera eases in; a click on a hero card / style / colour turns him
// straight to the lens for ~2 s; walking (WASD / Space) or dragging the camera returns to the normal behaviour (he faces the way he walks).
function faceCamera() { ROAM.turnUntil = performance.now() + 2000; ROAM.idleT = Math.max(ROAM.idleT, 0.6); }
S.roam = ROAM;
function roamActive() { return S.view === 'lobby' && !!S.world && S.stage.length > 0 && !!S.lobby; }
function roamSpawn() {
  const L = S.lobby, i = L ? Math.max(0, L.players.findIndex(p => p.id === S.id)) : 0, me = S.me;
  me.pos.set((i - 1.5) * 2.2, 0, 6.2); me.vel.set(0, 0, 0); me.yaw = 0; me.pitch = -0.22; me.onGround = true; me.sky = null; me.aboard = false; me.glideT = 0;
  ROAM.face = Math.PI + 0.62; ROAM.spawned = true; ROAM.keys = {}; ROAM.idleT = 1; ROAM.zoom = 0; ROAM.turnUntil = 0; // style3W1: spawns in the 3/4 front view (was: back to the camera)
  camState.py = null; camState.px = null; camState.dist = CAM.dist; camState.sm = false;
}
const roamTyping = () => { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); };
document.addEventListener('keydown', (e) => {
  if (S.view !== 'lobby' || !ROAM.on || roamTyping() || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.code;
  if (!k || !(k.startsWith('Key') || k.startsWith('Arrow') || k === 'Space' || k.startsWith('Shift'))) return;
  const a = document.activeElement;
  if (a && a.tagName === 'BUTTON' && (k === 'Space' || k.startsWith('Arrow'))) a.blur(); // a focused button must not eat Space (that would toggle READY)
  if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault();
  ROAM.keys[k] = true;
  if (k === 'KeyB' && !e.repeat) { S.emote = { until: performance.now() + 3200 }; } // dance in the plaza
});
document.addEventListener('keyup', (e) => { if (e.code) ROAM.keys[e.code] = false; });
window.addEventListener('blur', () => { ROAM.keys = {}; ROAM.drag = false; });
// drag on the 3D view (anywhere outside the panels) to orbit the camera around the hero
canvas.addEventListener('mousedown', (e) => { if (S.view === 'lobby' && ROAM.on) ROAM.drag = true; });
document.addEventListener('mouseup', () => { ROAM.drag = false; });
document.addEventListener('mousemove', (e) => {
  if (!ROAM.drag || S.view !== 'lobby') return;
  S.me.yaw -= (e.movementX || 0) * CAM.sens * 1.3;
  S.me.pitch = THREE.MathUtils.clamp(S.me.pitch - (e.movementY || 0) * CAM.sens * 1.3, -0.9, 0.5);
});
socket.on('lobbyPos', (list) => {
  if (!Array.isArray(list)) return;
  const now = performance.now();
  for (const r of list) {
    if (!Array.isArray(r) || r[0] === S.id) continue;
    const x = Number(r[1]), z = Number(r[2]), yaw = Number(r[3]);
    if (!isFinite(x) || !isFinite(z)) continue;
    let R = ROAM.remote.get(r[0]);
    if (!R) { R = { x, z, yaw: isFinite(yaw) ? yaw : 0, vx: 0, vz: 0, tx: x, tz: z, tyaw: 0, anim: 'idle', at: now }; ROAM.remote.set(r[0], R); }
    R.tx = x; R.tz = z; R.tyaw = isFinite(yaw) ? yaw : R.tyaw; R.at = now;
    R.anim = typeof r[4] === 'number' ? (V.ANIMS[r[4]] || 'idle') : (V.ANIMS.includes(r[4]) ? r[4] : 'idle');
  }
});
// one lobby frame: physics + camera for the local hero, then every stage rig is placed / animated
function roamFrame(dt, now) {
  const me = S.me;
  if (!ROAM.spawned) roamSpawn();
  const sv = { inMatch: me.inMatch, alive: me.alive, phase: S.phase, keys: S.keys, dist: CAM.dist, sh: CAM.shoulder, h: CAM.height };
  me.inMatch = true; me.alive = true; S.phase = 'PLAYING'; S.keys = ROAM.keys;
  { // style3W1: idle clock + camera push-in (the lens eases from 3.7 m to 2.35 m once the hero has stood still for a moment, so the face is big enough to read)
    const kk = ROAM.keys, held = !!(kk.KeyW || kk.KeyA || kk.KeyS || kk.KeyD || kk.ArrowUp || kk.ArrowDown || kk.ArrowLeft || kk.ArrowRight || kk.Space);
    if (held || ROAM.drag || Math.hypot(me.vel.x, me.vel.z) > 0.6 || !me.onGround) ROAM.idleT = 0; else ROAM.idleT += dt;
    ROAM.zoom += ((ROAM.idleT > 0.8 ? 1 : 0) - ROAM.zoom) * Math.min(1, dt * 2.2);
  }
  { const zs = ROAM.zoom * ROAM.zoom * (3 - 2 * ROAM.zoom); ROAM.lensD = 3.7 - 1.35 * zs; CAM.dist = ROAM.lensD; CAM.shoulder = 0.45; CAM.height = 1.5 - 0.14 * zs; } // style3W1: 3.7 m -> 2.35 m, the pivot sinks 14 cm so the feet stay in frame; style2V3: closer, the in-world hero is the only hero shown (the big portrait is gone) and the stage is lit around it
  try {
    if (S.emote && (now > S.emote.until || !me.onGround)) S.emote = null;
    let rem = Math.min(dt, 0.25);
    while (rem > 1e-6) { const h = Math.min(rem, 1 / 30); stepLocal(h); rem -= h; }
    const E = ROAM.edge;
    me.pos.x = THREE.MathUtils.clamp(me.pos.x, -E, E); me.pos.z = THREE.MathUtils.clamp(me.pos.z, -E, E);
    if (me.pos.y < -3) roamSpawn();
    updateCamera(dt);
  } finally {
    me.inMatch = sv.inMatch; me.alive = sv.alive; S.phase = sv.phase; S.keys = sv.keys; CAM.dist = sv.dist; CAM.shoulder = sv.sh; CAM.height = sv.h;
  }
  const sp = Math.hypot(me.vel.x, me.vel.z);
  if (sp > 0.6) ROAM.face = lerpAngle(ROAM.face, Math.atan2(-me.vel.x, -me.vel.z), Math.min(1, dt * 12));
  else if (!ROAM.drag && me.onGround && ROAM.idleT > 0.45) { // style3W1: standing still: turn to the lens (3/4 view; straight at it for ~2 s after a card / style click)
    const turned = now < ROAM.turnUntil, look = me.yaw + Math.PI + Math.atan2(0.45, ROAM.lensD || 3.7); // yaw of "looking straight into the lens" (the lens sits 0.45 m to the side of the pivot)
    ROAM.face = lerpAngle(ROAM.face, look + (turned ? 0.06 : 0.5), Math.min(1, dt * (turned ? 10 : 4.5)));
  }
  const anim = S.emote ? 'cheer' : !me.onGround ? (me.vel.y > 0 ? 'jump' : 'fall') : sp > 0.6 ? 'run' : 'idle';
  ROAM.anim = anim;
  // lpos at 10 Hz
  if (now - ROAM.sentAt >= 100 && socket.connected) {
    ROAM.sentAt = now - ROAM.sentAt < 200 ? ROAM.sentAt + 100 : now; // accumulate so 60 fps frames average exactly 10 Hz (not every 7th frame = 8.6 Hz)
    socket.volatile.emit('lpos', { x: round2(me.pos.x), z: round2(me.pos.z), yaw: round2(ROAM.face), anim: Math.max(0, V.ANIMS.indexOf(anim)) });
  }
  const L = S.lobby;
  for (const st of S.stage) {
    const owner = L.players.find(p => !p.spectator && p.char === st.key);
    if (!owner) { st.rig.root.visible = false; continue; }
    st.rig.root.visible = true;
    let a = 'idle', yaw = Math.PI + Math.sin(lobbyCam.t + st.rig.t) * 0.05;
    if (owner.id === S.id) { st.rig.root.position.copy(me.pos); a = anim; yaw = ROAM.face; }
    else {
      const R = ROAM.remote.get(owner.id);
      if (R && now - R.at < 3000) {
        const sx = smoothDamp(R.x, R.tx, R.vx, 0.12, dt); R.x = sx.x; R.vx = sx.v;
        const sz = smoothDamp(R.z, R.tz, R.vz, 0.12, dt); R.z = sz.x; R.vz = sz.v;
        R.yaw = lerpAngle(R.yaw, R.tyaw, Math.min(1, dt * 12));
        st.rig.root.position.set(R.x, 0, R.z); a = R.anim; yaw = R.yaw;
      } else st.rig.root.position.set(STAGE_SPOTS[st.i][0], 0, STAGE_SPOTS[st.i][1]); // no live data: stand on the stage spot
    }
    if (a === 'idle' && owner.ready) a = 'cheer'; // ready players cheer while standing still
    V.animateCharacter(st.rig, { anim: a, yaw, pitch: 0, alive: true, crown: false, weapon: null }, dt);
  }
}

function showLobby() {
  S.view = 'lobby';
  clearMatchObjects();
  S.me.inMatch = false; S.me.alive = false; S.me.crown = false; S.inv = null; S.spectating = null;
  setStageVisible(true);
  if (S.world && S.world.setLobbyStage) S.world.setLobbyStage(true); // R2: the lobby stage dressing (backdrop, cyan pedestals, spotlights)
  $('lobby').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('countdown').classList.add('hidden');
  $('endScreen').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('clickToPlay').classList.add('hidden');
  $('drawer').classList.add('hidden'); $('botsSel').classList.add('hidden');
  ROAM.spawned = false; ROAM.keys = {}; ROAM.remote.clear(); S.emote = null; S.heroShown = '';
  if (document.pointerLockElement) document.exitPointerLock();
  renderLobby();
  musicTick();
}

// ------------------------------------------------------------------ match objects
function ensurePlayer(id) {
  let P = S.players.get(id);
  if (P) return P;
  const info = playerInfo(id);
  const rig = V.makeCharacter(S.models, info.char, info.color, { name: info.name, isLocal: id === S.id, variant: info.variant === 1 ? 1 : 0 });
  scene.add(rig.root);
  const hitbox = new THREE.Mesh(hitboxGeo, hitboxMat);
  hitbox.userData.playerId = id;
  if (id !== S.id) hitboxGroup.add(hitbox);
  P = {
    id, name: info.name, color: info.color, char: info.char, rig, hitbox, buf: [],
    hp: 100, sh: 0, alive: true, crown: false, slot: 0,
    cur: { pos: new THREE.Vector3(), yaw: 0, pitch: 0, anim: 'aim' },
  };
  S.players.set(id, P);
  return P;
}
function removePlayer(id) {
  const P = S.players.get(id);
  if (!P) return;
  V.disposeCharacter(P.rig);
  P.hitbox.removeFromParent();
  S.players.delete(id);
}
// camera shake (r5 g2): amplitude in metres, capped at 0.06 (was 0.15: at 3.6 m that read as a violently shaking screen); callers pass the old
// 0.03..0.15 scale, it is scaled down here. Never while aiming down sights. The shake itself is a smooth ~7 / ~10 Hz wobble that fades in over ~30 ms (see updateCamera).
function addShake(a) { if (S.adsK > 0.05) return; S.shake = Math.min(0.06, Math.max(S.shake, a * 0.45)); }
// Critically damped smoothing that stays stable at any frame rate (Game Programming Gems 4 'smooth damp' form).
// Moves x toward target with velocity v; smoothTime ~ time to settle. Returns {x, v}.
const _sd = { x: 0, v: 0 };
function smoothDamp(x, target, v, smoothTime, dt) {
  const omega = 2 / Math.max(1e-4, smoothTime), k = omega * dt;
  const e = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
  const change = x - target, temp = (v + omega * change) * dt;
  _sd.v = (v - omega * temp) * e;
  _sd.x = target + (change + temp) * e;
  return _sd;
}
function clearMatchObjects() {
  for (const n of S.dmgEls) n.el.remove();
  S.dmgEls.length = 0; S.bars = {}; S.shake = 0; S.sprinting = false;
  for (const id of [...S.players.keys()]) removePlayer(id);
  for (const key of [...S.builds.keys()]) removeBuild(key);
  clearLoot();
  S.elims = 0; S.adsHeld = false; S.adsK = 0; S.scoped = false; resetStreak();
  S.using = null; S.emote = null; S.stormPhase = -1; S.hbT = 1; S.lastArrowDist = -1;
  for (const d of S.dmgDirs) d.el.remove();
  S.dmgDirs.length = 0;
  $('useBar').classList.add('hidden'); $('stormArrow').classList.add('hidden'); $('heartbeat').style.opacity = '0';
  $('scope').classList.add('hidden');
  if (camera.fov !== 70) { camera.fov = 70; camera.updateProjectionMatrix(); }
  S.fovBase = 70; S.skyK = 0; S.skyKV = 0; S.popK = 0; S.popT = 0; S.popV = 0; S.bank = 0; S.bankV = 0; S.skyPrev = null; // drop-in feel state starts clean every match / lobby
  if (S.windLevel) { S.windLevel = 0; sfx.wind(0); }
  drawWind(0, 0);
  if (S.drop && S.drop.mesh) S.drop.mesh.removeFromParent();
  S.drop = null;
  S.storm = null;
  stormMesh.visible = false;
  S.buildMode = null; cancelEdit(); S.editPend = null;
  S.holdE = null;
  S.pick = false; S.weak = null; S.me.sky = null;
  if (S.weakRing) S.weakRing.visible = false;
  clearBus();
  toggleBigMap(false, true); // styleS3: the full-screen map never survives a match change
}
// ------------------------------------------------------------------ ground loot
const LOOT_NAMES = { popper: 'Confetti Popper', ribbon: 'Grapple Ribbon', pistol: 'Starter Pistol', ar: 'Assault Rifle', sg: 'Shotgun', smg: 'Rapid SMG', sniper: 'Long Shot', gold: 'Gold Blaster', arc: 'Arc Blaster' };
const weaponName = (k) => (WEAPON_INFO[k] && WEAPON_INFO[k].name) || LOOT_NAMES[k] || 'Weapon';
function lootLabel(it) {
  if (it.k === 'weapon') return `${rarOf(it.rar).name} ${weaponName(it.w)}`;
  if (it.k === 'ammo') return `${weaponName(it.w)} ammo`;
  return it.k === 'heal' ? 'patch pack' : 'fizz can'; // style2V3: own names (were medkit / shield potion)
}
function addLoot(it) {
  if (!it || S.loot.has(it.id)) return;
  let mesh = null;
  if (V.makeLoot) {
    try { mesh = V.makeLoot(it); } catch (e) { mesh = null; }
  }
  const rec = { item: it, mesh, fly: null, base: null };
  if (mesh) {
    mesh.position.set(it.x, it.y, it.z); mesh.visible = false; scene.add(mesh);
    // dropped / spilled items fly in from their source along a parabola; the beam + ring only show after landing
    if (Array.isArray(it.src) && it.src.length >= 3) {
      rec.fly = { t: 0, sx: it.src[0], sy: it.src[1], sz: it.src[2] };
      rec.base = mesh.children.filter(c => c.renderOrder === 3 || c.renderOrder === 4);
      for (const c of rec.base) c.visible = false;
      mesh.position.set(rec.fly.sx, rec.fly.sy, rec.fly.sz);
    }
  }
  S.loot.set(it.id, rec);
}
const LOOT_FLY = 0.6;
function lootColor(it) {
  if (it.k === 'weapon') return rarOf(it.rar).color;
  return it.k === 'ammo' ? '#ffffff' : it.k === 'heal' ? '#ff7fb8' : '#5fd0ff';
}
function stepLootFlight(L, dt) {
  const f = L.fly, it = L.item, m = L.mesh;
  f.t += dt;
  const k = Math.min(1, f.t / LOOT_FLY);
  m.position.set(f.sx + (it.x - f.sx) * k, f.sy + (it.y - f.sy) * k + 4.8 * k * (1 - k), f.sz + (it.z - f.sz) * k); // peak +1.2 m
  m.rotation.y += dt * 16;
  m.scale.setScalar(0.7 + 0.3 * k);
  if (k < 1) return;
  L.fly = null;
  m.position.set(it.x, it.y, it.z); m.rotation.y = 0; m.scale.setScalar(1);
  if (L.base) for (const c of L.base) c.visible = true;
  const d = Math.hypot(it.x - S.me.pos.x, it.z - S.me.pos.z);
  if (d < 60 && V.fx.ring) V.fx.ring(m.position, lootColor(it));
  if (d < 40) sfx.pop();
}
function removeLoot(id) {
  const L = S.loot.get(id);
  if (!L) return null;
  if (L.mesh) { L.mesh.removeFromParent(); if (V.disposeLoot) { try { V.disposeLoot(L.mesh); } catch (e) { /* ignore */ } } }
  S.loot.delete(id);
  return L;
}
function clearLoot() { for (const id of [...S.loot.keys()]) removeLoot(id); }
function setLoot(list) { clearLoot(); if (Array.isArray(list)) list.forEach(addLoot); }
// style5 Y2: a loot item (group + ring / disc / beams / halo / item parts, ~12 nodes) that is out of sight stops recomputing its matrices every frame (three.js walks and updates hidden nodes too)
function lootAuto(o, on) { o.matrixAutoUpdate = on; for (let i = 0; i < o.children.length; i++) lootAuto(o.children[i], on); }
function updateLoot(dt) {
  const px = S.me.pos.x, pz = S.me.pos.z;
  for (const L of S.loot.values()) {
    if (!L.mesh) continue;
    if (L.fly) stepLootFlight(L, dt);
    const near = Math.abs(L.item.x - px) < 70 && Math.abs(L.item.z - pz) < 70 && Math.hypot(L.item.x - px, L.item.z - pz) < 70;
    L.mesh.visible = near;
    if (near !== L.auto) { L.auto = near; lootAuto(L.mesh, near); }
    { // style7 W3: only loot within 18 m casts into the (Balanced / High) shadow map: ~130 items x ~850 triangles were redrawn in every shadow refresh, and a far item's 8 cm shadow is invisible
      const sh = near && Math.abs(L.item.x - px) < 18 && Math.abs(L.item.z - pz) < 18;
      if (sh !== L.shd) { L.shd = sh; L.mesh.traverse((o) => { if (!o.isMesh) return; if (o.userData.cs0 === undefined) o.userData.cs0 = o.castShadow ? 1 : 0; o.castShadow = sh && o.userData.cs0 === 1; }); }
    }
    if (near && L.mesh.userData.update) L.mesh.userData.update(dt);
  }
}
// nearest item within 2.4 m (3D distance: loot on a roof deck is not grabbable from below)
function nearestLoot() {
  let best = null, bd = 2.4;
  for (const L of S.loot.values()) {
    const it = L.item;
    const d = Math.hypot(S.me.pos.x - it.x, S.me.pos.y - (it.y || 0), S.me.pos.z - it.z);
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}
function clearBus() {
  S.bus = null;
  if (S.busMesh) { S.busMesh.removeFromParent(); S.busMesh = null; }
  S.me.aboard = false;
  S.spaceBlock = false;
  $('busPrompt').classList.add('hidden');
}
// Party Blimp position at local time `now` (clamped to the route); returns a shared vector.
const _busV = new THREE.Vector3();
function busPos(now, unclamped) {
  const b = S.bus;
  if (!b) return null;
  let t = (now - b.t0Local) / b.dur;
  t = unclamped ? Math.max(0, t) : THREE.MathUtils.clamp(t, 0, 1);
  return _busV.set(b.sx + (b.ex - b.sx) * t, b.y, b.sz + (b.ez - b.sz) * t);
}
function doJump(p) {
  const me = S.me;
  if (!me.aboard) return;
  const bp = busPos(performance.now());
  me.aboard = false;
  if (p) me.pos.set(p[0], p[1], p[2]);
  else if (bp) me.pos.set(bp.x, bp.y - 1, bp.z);
  me.vel.set(0, 0, 0);
  me.sky = 'dive'; me.onGround = false; me.airT = 0; me.glideT = 0;
  S.spaceBlock = !!S.keys.Space; // a held Space must not open the glider straight away
  camState.py = (bp ? bp.y : me.pos.y) + 6; camState.vy = 0; camState.sm = true;
  sfx.glider();
}
// ------------------------------------------------------------------ drop-in feel: dive FOV, wind lines, glider pop, bank, bus / glider prompts
// Everything smoothed here uses smoothDamp (critically damped, stable at any frame rate); never an explicit spring.
Object.assign(S, { skyK: 0, skyKV: 0, popK: 0, popT: 0, popV: 0, bank: 0, bankV: 0, skyPrev: null, fovBase: 70, windLevel: 0 });
// style3 W2: dive speed lines = a few SOFT TAPERED streaks near the screen edges (were 40 hairline scratches spread over the whole frame): 20 streaks, each a thin-to-wide wedge with a
// gradient that fades towards the centre, soft low alpha, drawn on the 320 x 180 overlay (the 4x upscale makes them feathery). Fixed pools, no allocation per frame.
const WINDFX = { n: 20, a: new Float32Array(20), r: new Float32Array(20), ph: new Float32Array(20), spd: new Float32Array(20), w: new Float32Array(20), vis: false, ctx: null };
const windSpawn = (i) => { WINDFX.a[i] = Math.random() * 6.2832; WINDFX.r[i] = 0.6 + Math.random() * 0.22; WINDFX.w[i] = 0.75 + Math.random() * 0.6; };
for (let i = 0; i < WINDFX.n; i++) { windSpawn(i); WINDFX.ph[i] = Math.random(); WINDFX.spd[i] = 0.55 + Math.random() * 0.8; }
// wind speed lines: ONE canvas overlay; k = 0..1 strength (fades in with the dive speed, gone when it drops)
function drawWind(dt, k) {
  const cv = $('windFx');
  if (k < 0.03) { if (WINDFX.vis) { WINDFX.vis = false; cv.style.opacity = '0'; if (WINDFX.ctx) WINDFX.ctx.clearRect(0, 0, cv.width, cv.height); } return; }
  if (!WINDFX.ctx) WINDFX.ctx = cv.getContext('2d');
  const g = WINDFX.ctx; if (!g) return;
  if (!WINDFX.vis) { WINDFX.vis = true; cv.style.opacity = '1'; }
  const W = cv.width, H = cv.height, cx = W / 2, cy = H * 0.47, rx = W * 0.5, ry = H * 0.53, sp = 0.5 + k * 1.5, kk = Math.min(1, 0.15 + k * 1.5);
  g.clearRect(0, 0, W, H);
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < WINDFX.n; i++) {
    let p = WINDFX.ph[i] + dt * WINDFX.spd[i] * sp;
    if (p >= 1) { p -= 1; windSpawn(i); }
    WINDFX.ph[i] = p;
    const env = ss(0.0, 0.2, p) * (1 - ss(0.72, 1.0, p)); // fades in, then out before it leaves the frame
    if (env < 0.02) continue;
    const r0 = WINDFX.r[i], rH = r0 + (1.12 - r0) * p * p, len = (0.12 + 0.2 * k) * (0.5 + p), rT = Math.max(r0 * 0.9, rH - len);
    const c = Math.cos(WINDFX.a[i]), s = Math.sin(WINDFX.a[i]);
    const hx = cx + c * rH * rx, hy = cy + s * rH * ry, tx = cx + c * rT * rx, ty = cy + s * rT * ry;
    const dx = hx - tx, dy = hy - ty, dl = Math.hypot(dx, dy) || 1, nx = -dy / dl, ny = dx / dl, w = (0.5 + 1.0 * k) * WINDFX.w[i];
    for (let layer = 0; layer < 2; layer++) { // wide faint wedge under a narrow brighter core = soft edges
      const ww = layer === 0 ? w * 1.6 : w * 0.6, al = (layer === 0 ? 0.25 : 0.5) * kk * env;
      const gr = g.createLinearGradient(tx, ty, hx, hy);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.45, 'rgba(255,255,255,' + (al * 0.6).toFixed(3) + ')'); gr.addColorStop(0.78, 'rgba(255,255,255,' + al.toFixed(3) + ')'); gr.addColorStop(1, 'rgba(255,255,255,' + (al * 0.1).toFixed(3) + ')');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(hx + nx * ww, hy + ny * ww); g.lineTo(hx - nx * ww, hy - ny * ww); g.closePath(); g.fill();
    }
  }
}
// glider open / close feedback: FOV bump, whoosh, big word. open = true when the canopy opens
function deployPop(open) {
  S.popT = open ? 1 : 0.5; // the pop target; S.popK follows it with smoothDamp (no single-frame FOV jump)
  sfx.whoosh(open ? 1 : 0.7, open);
  const el = $('deployPop');
  el.textContent = open ? 'Glider!' : 'Glider closed';
  el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
}
// once per match frame, before the camera: detects dive / glide changes, eases the sky FOV / bank values, drives the wind lines + wind sound
function updateSkyFeel(dt) {
  const me = S.me;
  const sky = S.phase === 'PLAYING' && me.alive && me.inMatch && !me.aboard ? me.sky : null;
  if (sky !== S.skyPrev) {
    if (S.skyPrev === 'dive' && sky === 'glide') deployPop(true);
    else if (S.skyPrev === 'glide' && sky === 'dive') deployPop(false);
    else if (!S.skyPrev && sky === 'dive') { S.popT = Math.max(S.popT, 0.45); sfx.whoosh(0.8, false); } // leaving the bus
    else if (S.skyPrev && !sky && me.onGround) S.skyLand = true; // touched down from the sky: flare + dust + dip, but no camera shake
    S.skyPrev = sky;
  }
  const speedK = sky === 'dive' ? Math.max(0, Math.min(1, (-me.vel.y - 3) / 11)) : sky === 'glide' ? 0.22 : 0;
  const r = smoothDamp(S.skyK, speedK, S.skyKV, 0.45, dt); S.skyK = r.x; S.skyKV = r.v;
  S.popT = Math.max(0, S.popT - dt * 2.2);
  const pp = smoothDamp(S.popK, S.popT, S.popV, 0.1, dt); S.popK = Math.max(0, pp.x); S.popV = pp.v;
  const k = S.keys, str = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
  const b = smoothDamp(S.bank, sky ? str * (sky === 'glide' ? 0.5 : 0.38) : 0, S.bankV, 0.28, dt); S.bank = b.x; S.bankV = b.v;
  drawWind(dt, S.skyK);
  const wl = me.inMatch && me.alive && me.aboard && S.phase === 'PLAYING' ? 0.1 : S.skyK * 0.9;
  if (Math.abs(wl - S.windLevel) > 0.01) { S.windLevel = wl; sfx.wind(wl); }
}
// the one prompt box (bus / dive / glider): key cap + big label + small line + a bar; built once, only text / width change afterwards
const BP = { main: null, kc: null, sub: null, bar: null, w: -1 };
function setBusPrompt(keyCap, main, sub, frac) {
  const el = $('busPrompt');
  if (!BP.main || BP.main.parentNode !== el.children[0]) {
    el.textContent = '';
    const row = document.createElement('div'); row.className = 'bpMain';
    BP.kc = document.createElement('span'); BP.kc.className = 'bpKey';
    BP.main = document.createElement('span');
    row.append(BP.kc, BP.main);
    BP.sub = document.createElement('div'); BP.sub.className = 'bpSub';
    const bar = document.createElement('div'); bar.className = 'bpBar';
    BP.bar = document.createElement('i'); bar.appendChild(BP.bar);
    el.append(row, BP.sub, bar);
    BP.w = -1;
  }
  if (BP.kc.textContent !== keyCap) BP.kc.textContent = keyCap;
  if (BP.main.textContent !== main) BP.main.textContent = main;
  if (BP.sub.textContent !== sub) BP.sub.textContent = sub;
  const w = Math.round(Math.max(0, Math.min(1, frac)) * 100);
  if (w !== BP.w) { BP.w = w; BP.bar.style.width = w + '%'; }
}
for (const gi of document.querySelectorAll('#hotbar img.gun')) gi.onerror = () => { gi.dataset.k = ''; gi.classList.add('hidden'); if (gi.parentNode) gi.parentNode.classList.remove('hasImg'); };
// floating "+10" numbers coloured by material (visuals' dmgNumber has no material colours)
const _numCache = new Map();
function matNumber(p, text, css) {
  const key = text + css;
  let tex = _numCache.get(key);
  if (!tex) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    g.font = '52px "Lilita One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = 'rgba(29,16,51,.9)'; g.strokeText(text, 64, 34);
    g.fillStyle = css; g.fillText(text, 64, 34);
    tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    _numCache.set(key, tex);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  s.renderOrder = 20;
  s.position.set(p.x + (Math.random() - 0.5) * 0.6, p.y, p.z + (Math.random() - 0.5) * 0.6);
  s.scale.set(0.9, 0.45, 1);
  scene.add(s);
  S.nums.push({ s, life: 0.9 });
}
function updateNums(dt) {
  for (let i = S.nums.length - 1; i >= 0; i--) {
    const n = S.nums[i];
    n.life -= dt;
    n.s.position.y += 1.6 * dt;
    n.s.material.opacity = Math.max(0, Math.min(1, n.life / 0.4));
    if (n.life <= 0) { n.s.removeFromParent(); n.s.material.dispose(); S.nums.splice(i, 1); }
  }
}
function applyChestState(list) {
  if (!Array.isArray(list)) return;
  for (const c of list) { const m = S.chests.get(c.id); if (m) V.setChestOpen(m, c.open); }
}

// ------------------------------------------------------------------ tiles (floating arena)
const chestOwn = new Set(); // chest meshes created here (not by visuals' world.chests)
function addChest(c, tk) {
  if (!c || c.id == null || S.chests.has(c.id)) return;
  S.chestPos.set(c.id, { x: c.x, y: c.y || 0, z: c.z, tk });
  let m = S.world && S.world.chests && S.world.chests.get ? S.world.chests.get(c.id) : null;
  if (!m) {
    m = V.makeChest(S.models, false);
    m.position.set(c.x, c.y || 0, c.z);
    m.rotation.y = Math.atan2(-c.x, -c.z);
    scene.add(m);
    chestOwn.add(c.id);
  }
  if (c.open) V.setChestOpen(m, true);
  S.chests.set(c.id, m);
}
// harvestables + chests of a tile (requires the world; called after the world exists)
function registerTileContent(t) {
  const T = t.T || {};
  for (const [list, kind] of [[T.trees, 'tree'], [T.rocks, 'rock'], [T.scrap, 'scrap']]) {
    if (Array.isArray(list)) for (const o of list) S.harvest.set(o.id, { id: o.id, kind, x: o.x, z: o.z, s: o.s || 1, tk: t.k });
  }
  if (Array.isArray(T.chests)) for (const c of T.chests) addChest(c, t.k);
}
const pendingSched = new Map();
function addTile(T) {
  if (!T || !T.k) return;
  if (S.tiles.has(T.k)) removeTile(T.k);
  const t = { k: T.k, gx: T.gx, gz: T.gz, state: 'rising', appearAt: T.appearAt || 0, warnAt: T.warnAt || 0, dropAt: T.dropAt || 0, T };
  const p = pendingSched.get(T.k);
  if (p) { if (p.warnAt) t.warnAt = p.warnAt; if (p.dropAt) t.dropAt = p.dropAt; pendingSched.delete(T.k); }
  S.tiles.set(T.k, t);
  if (T.place && !S.landmarks.has(T.place)) { // one landmark per named place, on the first of its tiles
    const mesh = makeLandmark(T.place);
    if (mesh) { mesh.position.set(T.gx * TILE, 0, T.gz * TILE); scene.add(mesh); S.landmarks.set(T.place, { mesh, k: T.k }); }
  }
  if (S.world) {
    if (S.world.addTile) S.world.addTile(T);
    registerTileContent(t);
    if (S.world.setTileSchedule && (t.warnAt || t.dropAt)) S.world.setTileSchedule(t.k, t.warnAt, t.dropAt);
  }
}
function removeTile(k) {
  const t = S.tiles.get(k);
  if (!t) return;
  for (const [id, h] of S.harvest) if (h.tk === k) S.harvest.delete(id);
  for (const [id, c] of S.chestPos) {
    if (c.tk !== k) continue;
    S.chestPos.delete(id);
    const m = S.chests.get(id);
    if (m && chestOwn.has(id)) m.removeFromParent();
    chestOwn.delete(id);
    S.chests.delete(id);
  }
  S.tiles.delete(k);
  for (const [name, L] of S.landmarks) if (L.k === k) { L.mesh.removeFromParent(); S.landmarks.delete(name); }
  if (S.weak && S.weak.id && !S.harvest.has(S.weak.id)) S.weak = null;
  if (S.world && S.world.removeTile) S.world.removeTile(k);
}
function scheduleTile(k, warnAt, dropAt) {
  const t = S.tiles.get(k);
  if (!t) { const p = pendingSched.get(k) || {}; if (warnAt) p.warnAt = warnAt; if (dropAt) p.dropAt = dropAt; pendingSched.set(k, p); return; }
  if (warnAt) t.warnAt = warnAt;
  if (dropAt) t.dropAt = dropAt;
  if (t.dropAt && !t.warnAt) t.warnAt = t.dropAt - 4000;
  if (S.world && S.world.setTileSchedule) S.world.setTileSchedule(k, t.warnAt, t.dropAt);
}
function resetTiles() {
  if (S.world && S.world.clearTiles) S.world.clearTiles(); // r5: the world drops everything in one go first (bulk), so the per-tile loop below does not re-filter the solids arrays 55 times
  for (const k of [...S.tiles.keys()]) removeTile(k);
  S.tiles.clear(); S.harvest.clear(); pendingSched.clear();
  for (const id of [...chestOwn]) { const m = S.chests.get(id); if (m) m.removeFromParent(); S.chests.delete(id); }
  chestOwn.clear(); S.chestPos.clear();
  if (S.world && S.world.clearTiles) S.world.clearTiles();
  for (const key of [...S.builds.keys()]) removeBuild(key);
  S.weak = null;
}
function applyTiles(m) {
  if (!m) return;
  if (typeof m.now === 'number') S.srvOff = m.now - Date.now();
  if (m.reset) resetTiles();
  for (const T of m.add || []) addTile(T);
  for (const w of m.warn || []) scheduleTile(w.k, w.at, 0);
  for (const d of m.drop || []) scheduleTile(d.k, 0, d.at);
  for (const k of m.gone || []) removeTile(k);
}
// dust ring while a tile is about to collapse, falling debris when it drops, a small camera jolt when it is close
function tileFx(t, now) {
  const cx = t.gx * TILE, cz = t.gz * TILE;
  const d = Math.hypot(cx - camera.position.x, cz - camera.position.z);
  if (t.state === 'warn') {
    if (d < 110 && now - (t.fxW || 0) > 1600) { t.fxW = now; if (V.fx && V.fx.tileWarn) V.fx.tileWarn(new THREE.Vector3(cx, 0, cz), TILE); }
  } else if (!t.fxD) {
    t.fxD = true;
    if (d < 170 && V.fx && V.fx.tileFall) V.fx.tileFall(new THREE.Vector3(cx, 0, cz), TILE);
    if (d < 45) addShake(0.03 + 0.08 * (1 - d / 45));
  }
}
// per-frame bookkeeping: tile states (for the minimap) + the collapsing-tile warning under your feet
function updateTiles(now) {
  const n = srvNow();
  for (const [k, t] of S.tiles) {
    if (t.dropAt && n >= t.dropAt + 3000) { removeTile(k); continue; }
    t.state = t.dropAt && n >= t.dropAt ? 'drop' : (t.warnAt && n >= t.warnAt) ? 'warn' : n < t.appearAt + RISE_MS ? 'rising' : 'solid';
    if (t.state === 'warn' || t.state === 'drop') tileFx(t, now);
  }
  for (const L of S.landmarks.values()) { // the landmark goes down with its tile
    const t = S.tiles.get(L.k), f = t && t.dropAt ? Math.max(0, n - t.dropAt) / 1000 : 0;
    L.mesh.position.y = -9 * f * f;
  }
  const me = S.me;
  if (me.inMatch && me.alive && S.phase === 'PLAYING' && !me.aboard && !me.sky && me.pos.y > -1) {
    const t = tileAt(me.pos.x, me.pos.z);
    const place = t && t.T && t.T.place;
    if (place && me.onGround && !S.visited.has(place)) { S.visited.add(place); showBanner(place, 'You found a party spot', 2600); sfx.chime(); }
    if (t && t.state === 'warn' && now - (S.lastWarn || 0) > 2200) {
      S.lastWarn = now;
      showToast('This tile is collapsing! Move!');
      sfx.beep();
    }
  }
}

// Build levels (FIX_PLAN contract, KEEP IDENTICAL to server.js): LEVEL = 3 m, level L = 0..8. Floor top / ramp base y = 3L - 0.1, wall y0 = 3L - 0.25, wall box 3.2 m tall.
// Keys: wall `gx,gz,d@L`, ramp `gx,gz|ramp@L`, floor `gx,gz|floor@L`, pad `gx,gz|pad` (level 0). A cell may hold a ramp / floor / wall at several levels (towers).
const LEVEL_H = 3, MAX_LVL = 8, WALL_H = 3.2, BUILD_REACH = 7, POP_MS = 120;
const lvlFloorY = (l) => Math.round((LEVEL_H * l - 0.1) * 100) / 100;
const lvlWallY = (l) => Math.round((LEVEL_H * l - 0.25) * 100) / 100;
function parseBuildKey(key) {
  if (key.endsWith('|pad')) { const [gx, gz] = key.replace('|pad', '').split(',').map(Number); return { kind: 'pad', gx, gz, lvl: 0 }; }
  const at = key.indexOf('@');
  const v = at >= 0 ? Number(key.slice(at + 1)) : 0; // @lvl (a legacy decimal height is converted to its level)
  const lvl = !Number.isFinite(v) ? 0 : Math.max(0, Math.min(MAX_LVL, Number.isInteger(v) ? v : Math.round((v + 0.25) / LEVEL_H)));
  const head = at >= 0 ? key.slice(0, at) : key;
  const ri = head.indexOf('|ramp');
  if (ri >= 0) { const [gx, gz] = head.slice(0, ri).split(',').map(Number); return { kind: 'ramp', gx, gz, lvl }; }
  const fi = head.indexOf('|floor');
  if (fi >= 0) { const [gx, gz] = head.slice(0, fi).split(',').map(Number); return { kind: 'floor', gx, gz, lvl }; }
  const [gx, gz, d] = head.split(',').map(Number);
  return { kind: 'wall', gx, gz, d, lvl };
}
function canonicalWall(gx, gz, dir) {
  if (dir === 2) return { gx, gz: gz - 1, d: 0 };
  if (dir === 3) return { gx: gx - 1, gz, d: 1 };
  return { gx, gz, d: dir };
}
// Wall sits at `base` (= lvlWallY(level)) and is WALL_H (3.2 m) tall. KEEP IDENTICAL to wallBox/wallEditBoxes in server.js.
const WALL_BASE = -0.25;
function wallBox(gx, gz, d, base = WALL_BASE) {
  if (d === 0) {
    const z = (gz + 1) * GRID, xa = gx * GRID, xb = xa + GRID;
    return [xa, base, z - 0.125, xb, round2(base + WALL_H), z + 0.125];
  }
  const x = (gx + 1) * GRID, za = gz * GRID, zb = za + GRID;
  return [x - 0.125, base, za, x + 0.125, round2(base + WALL_H), zb];
}
function wallEditBoxes(gx, gz, d, base = WALL_BASE, edit = 0) {
  const e = edit | 0;
  if (e === 0) return [wallBox(gx, gz, d, base)];
  if (e === 3) { const w = wallBox(gx, gz, d, base); w[4] = round2(base + 1.25); return [w]; }
  const c0 = d === 0 ? gx * GRID : gz * GRID;
  const p = d === 0 ? (gz + 1) * GRID : (gx + 1) * GRID;
  const span = (a, b, y0, y1) => d === 0 ? [a, y0, p - 0.125, b, y1, p + 0.125] : [p - 0.125, y0, a, p + 0.125, y1, b];
  const top = round2(base + WALL_H);
  if (e === 1) return [span(c0, c0 + 1.2, base, top), span(c0 + 2.8, c0 + 4, base, top), span(c0 + 1.2, c0 + 2.8, round2(base + 2.25), top)];
  return [span(c0, c0 + 4, base, round2(base + 1.05)), span(c0, c0 + 1.2, round2(base + 1.05), round2(base + 2.15)), span(c0 + 2.8, c0 + 4, round2(base + 1.05), round2(base + 2.15)), span(c0, c0 + 4, round2(base + 2.15), top)];
}
function floorEditBoxes(gx, gz, y, edit = 0) {
  const x0 = gx * GRID, z0 = gz * GRID;
  return [(edit | 0) === 1 ? [x0, y - 0.2, z0, x0 + GRID, y, z0 + 2] : [x0, y - 0.2, z0, x0 + GRID, y, z0 + GRID]];
}
// style6 Z3 build editing: every wall / floor is a 3x3 grid of tiles; bit (row * 3 + col) of `mask` set = that tile is CUT OUT (0 = solid piece, 511 is never valid).
// Wall: col runs along the wall (low x / low z first), row 0 is the bottom. Floor: col = x, row = z. KEEP IDENTICAL to maskRects / wallMaskBoxes / floorMaskBoxes in server.js (and maskRects in r3build.js).
const EDIT_ALL = 511, TILE_EDGE = [0, GRID / 3, GRID * 2 / 3, GRID];
const EDIT_PRESETS = { window: 16, door: 18, arch: 23 }; // window = the middle tile, door = the two bottom-middle tiles, arch = the whole bottom row + the middle tile above the centre
function maskRects(mask) { // solid tiles merged into rectangles [c0, c1, r0, r1] (exclusive ends)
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
    const lo = round2(c0 + TILE_EDGE[a]), hi = round2(c0 + TILE_EDGE[b]), y0 = round2(base + WALL_H * r0 / 3), y1 = round2(base + WALL_H * r1 / 3);
    return d === 0 ? [lo, y0, p - 0.125, hi, y1, p + 0.125] : [p - 0.125, y0, lo, p + 0.125, y1, hi];
  });
}
function floorMaskBoxes(gx, gz, y, mask) {
  const x0 = gx * GRID, z0 = gz * GRID;
  if (!mask) return [[x0, round2(y - 0.2), z0, x0 + GRID, y, z0 + GRID]];
  return maskRects(mask).map(([a, b, r0, r1]) => [round2(x0 + TILE_EDGE[a]), round2(y - 0.2), round2(z0 + TILE_EDGE[r0]), round2(x0 + TILE_EDGE[b]), y, round2(z0 + TILE_EDGE[r1])]);
}
// builds may only stand where a tile exists under the target cell centre
function cellOnTile(gx, gz) { return groundY(gx * GRID + GRID / 2, gz * GRID + GRID / 2) > -900; }
function addBuild(b) {
  if (!b || typeof b.key !== 'string' || S.builds.has(b.key)) return;
  const k = parseBuildKey(b.key);
  const bmat = MAT_INFO[b.mat] ? b.mat : 'wood';
  const edit = b.edit | 0, mask = (b.mask | 0) > 0 && (b.mask | 0) < EDIT_ALL ? b.mask | 0 : 0, by = typeof b.by === 'string' ? b.by : null; // style6 Z3: tile mask + owner
  // every height comes from the LEVEL (a `y` / `base` in the message is ignored, exactly like the server)
  const lvl = Number.isInteger(b.lvl) ? Math.max(0, Math.min(MAX_LVL, b.lvl)) : k.lvl;
  if (k.kind === 'wall') {
    const base = lvlWallY(lvl);
    const full = wallBox(k.gx, k.gz, k.d, base);
    const boxes = mask ? wallMaskBoxes(k.gx, k.gz, k.d, base, mask) : wallEditBoxes(k.gx, k.gz, k.d, base, edit);
    const mesh = V.makeWall(false, bmat, edit, mask);
    mesh.scale.y = WALL_H / 3; // the wall mesh is 3 m tall, the box is 3.2 m
    mesh.position.set((full[0] + full[3]) / 2, (full[1] + full[4]) / 2, (full[2] + full[5]) / 2);
    if (k.d === 1) mesh.rotation.y = -Math.PI / 2; // -90 deg: the mesh's +x (tile column 0 -> 2) then runs along +z like the server's boxes (the plain wall is symmetric, so it looks the same)
    mesh.userData.buildKey = b.key;
    scene.add(mesh);
    S.builds.set(b.key, { kind: 'wall', key: b.key, mesh, box: boxes[0], boxes, gx: k.gx, gz: k.gz, d: k.d, base, lvl, edit, mask, by, mat: bmat, sx: 1, sy: WALL_H / 3, sz: 1 });
  } else if (k.kind === 'ramp') {
    const dir = Number(b.dir) || 0;
    const y = lvlFloorY(lvl);
    const mesh = V.makeRamp(false, bmat);
    mesh.position.set(k.gx * GRID + GRID / 2, y, k.gz * GRID + GRID / 2);
    mesh.rotation.y = RAMP_YAW[dir];
    mesh.userData.buildKey = b.key;
    scene.add(mesh);
    const rec = { kind: 'ramp', mesh, box: null, boxes: null, gx: k.gx, gz: k.gz, dir, y, lvl, key: b.key, by, mat: bmat, sx: 1, sy: 1, sz: 1 };
    S.builds.set(b.key, rec);
    S.ramps.set(`${k.gx},${k.gz},${lvl}`, rec);
    const colKey = `${k.gx},${k.gz}`;
    const arr = S.rampCells.get(colKey) || [];
    arr.push(rec);
    S.rampCells.set(colKey, arr);
  } else if (k.kind === 'floor') {
    const y = lvlFloorY(lvl);
    const boxes = mask ? floorMaskBoxes(k.gx, k.gz, y, mask) : floorEditBoxes(k.gx, k.gz, y, edit);
    const mesh = V.makeFloor(false, bmat, edit, mask);
    mesh.position.set(k.gx * GRID + GRID / 2, y - 0.1, k.gz * GRID + GRID / 2);
    mesh.userData.buildKey = b.key;
    scene.add(mesh);
    S.builds.set(b.key, { kind: 'floor', key: b.key, mesh, box: boxes[0], boxes, gx: k.gx, gz: k.gz, y, lvl, edit, mask, by, mat: bmat, sx: 1, sy: 1, sz: 1 });
  } else {
    const mesh = V.makePad(false);
    const px = k.gx * GRID + GRID / 2, pz = k.gz * GRID + GRID / 2;
    mesh.position.set(px, 0, pz);
    mesh.userData.buildKey = b.key;
    scene.add(mesh);
    S.pads.push(mesh);
    S.builds.set(b.key, { kind: 'pad', key: b.key, mesh, box: null, boxes: null, lvl: 0, sx: 1, sy: 1, sz: 1 });
  }
}
// pop-in: a freshly placed piece scales 0.7 -> 1 over POP_MS (ease-out); the list holds the pieces that are still growing, nothing is allocated per frame
function startPop(rec) {
  if (!rec || !rec.mesh) return;
  rec.popT = performance.now();
  rec.mesh.scale.set(rec.sx * 0.7, rec.sy * 0.7, rec.sz * 0.7);
  if (!S.popping.includes(rec)) S.popping.push(rec);
}
function updateBuildPop(now) {
  const a = S.popping;
  for (let i = a.length - 1; i >= 0; i--) {
    const r = a[i], t = (now - r.popT) / POP_MS;
    if (t >= 1 || !r.mesh.parent) { if (r.mesh.parent) r.mesh.scale.set(r.sx, r.sy, r.sz); a[i] = a[a.length - 1]; a.pop(); continue; }
    const s = 0.7 + 0.3 * (1 - (1 - t) * (1 - t));
    r.mesh.scale.set(r.sx * s, r.sy * s, r.sz * s);
  }
}
function removeBuild(key) {
  const b = S.builds.get(key);
  if (!b) return;
  b.mesh.removeFromParent();
  if (b.kind === 'pad') S.pads = S.pads.filter(p => p !== b.mesh);
  if (b.kind === 'ramp') {
    S.ramps.delete(`${b.gx},${b.gz},${b.lvl}`);
    const ck = `${b.gx},${b.gz}`;
    const arr = S.rampCells.get(ck);
    if (arr) { const rest = arr.filter(x => x.key !== key); if (rest.length) S.rampCells.set(ck, rest); else S.rampCells.delete(ck); }
  }
  S.builds.delete(key);
}

// Ramps rise 3 m across one cell toward dir (0 +z, 1 +x, 2 -z, 3 -x). KEEP IDENTICAL to rampCoef/rampBaseY in server.js.
const RAMP_YAW = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
function rampCoef(gx, gz, dir) {
  const x0 = gx * GRID, z0 = gz * GRID, x1 = x0 + GRID, z1 = z0 + GRID;
  if (dir === 0) return [0, 1 / GRID, -z0 / GRID];
  if (dir === 1) return [1 / GRID, 0, -x0 / GRID];
  if (dir === 2) return [0, -1 / GRID, z1 / GRID];
  return [-1 / GRID, 0, x1 / GRID];
}
function rampBaseY() { return -0.1; } // flat tile ground (y = 0) minus the same 0.1 m sink as before
// Walkable ground under (x, z) for feet at feetY: the tile, or the highest ramp surface the feet are on/near.
function groundAt(x, z, feetY) {
  let g = groundY(x, z);
  const arr = S.rampCells.size ? S.rampCells.get(`${Math.floor(x / GRID)},${Math.floor(z / GRID)}`) : null;
  if (arr) {
    for (let i = 0; i < arr.length; i++) { // ramps of every level in this cell (a tower may stack several)
      const r = arr[i];
      const x0 = r.gx * GRID, z0 = r.gz * GRID;
      const t = r.dir === 0 ? (z - z0) / GRID : r.dir === 1 ? (x - x0) / GRID : r.dir === 2 ? (z0 + GRID - z) / GRID : (x0 + GRID - x) / GRID; // == rampCoef
      const h = r.y + 3 * Math.min(1, Math.max(0, t));
      if (h > g && feetY >= h - 0.7) g = h;
    }
  }
  return g;
}

function collisionBoxes() {
  const out = S.world && S.world.solidBoxes ? S.world.solidBoxes.slice() : [];
  for (const b of S.builds.values()) {
    const bs = b.boxes || (b.box ? [b.box] : null);
    if (bs) for (const bx of bs) out.push(bx);
  }
  return out;
}
// Nearest hit along a ray: houses/trees/walls (+ player hitboxes) via three.js, the flat tile ground via a plane test.
function castWorld(origin, dir, near, far, includePlayers) {
  raycaster.set(origin, dir);
  raycaster.near = near; raycaster.far = far;
  const hits = raycaster.intersectObjects(rayTargets(includePlayers, origin, dir, far), false);
  raycaster.near = 0;
  let best = hits.length ? { distance: hits[0].distance, point: hits[0].point.clone(), object: hits[0].object } : null;
  const limit = (best ? best.distance : far) - near;
  if (limit > 0) {
    const o = [origin.x + dir.x * near, origin.y + dir.y * near, origin.z + dir.z * near];
    const tg = rayGround(o, [dir.x, dir.y, dir.z], limit);
    if (tg >= 0) {
      const dist = near + tg;
      best = { distance: dist, point: origin.clone().addScaledVector(dir, dist), object: 'terrain' };
    }
  }
  return best;
}

// style5 Y2: slab test of a ray against a solid box (the colliders are exactly these boxes): colliders the ray cannot reach are not handed to the (much slower) Raycaster
function rayHitsBox(o, d, far, b) {
  let t0 = 0, t1 = far, u, v, w;
  if (Math.abs(d.x) < 1e-12) { if (o.x < b[0] - 1e-3 || o.x > b[3] + 1e-3) return false; }
  else { u = (b[0] - 1e-3 - o.x) / d.x; v = (b[3] + 1e-3 - o.x) / d.x; if (u > v) { w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return false; }
  if (Math.abs(d.y) < 1e-12) { if (o.y < b[1] - 1e-3 || o.y > b[4] + 1e-3) return false; }
  else { u = (b[1] - 1e-3 - o.y) / d.y; v = (b[4] + 1e-3 - o.y) / d.y; if (u > v) { w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return false; }
  if (Math.abs(d.z) < 1e-12) { if (o.z < b[2] - 1e-3 || o.z > b[5] + 1e-3) return false; }
  else { u = (b[2] - 1e-3 - o.z) / d.z; v = (b[5] + 1e-3 - o.z) / d.z; if (u > v) { w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return false; }
  return true;
}
function rayTargets(includePlayers, ro, rd, far) {
  const cs = S.world && S.world.colliders ? S.world.colliders : [];
  let t;
  if (ro && rd) { t = []; for (let i = 0; i < cs.length; i++) { const c = cs[i], b = c.userData && c.userData.sb; if (!b || rayHitsBox(ro, rd, far, b)) t.push(c); } } else t = cs.slice();
  for (const b of S.builds.values()) if (b.kind === 'wall' || b.kind === 'ramp' || b.kind === 'floor') t.push(b.mesh);
  if (includePlayers) for (const h of hitboxGroup.children) if (h.visible) t.push(h);
  return t;
}

// ---- bullet impacts: classify what a shot ended on (ground / solid prop / player) and hand it to the visuals' impact effect
const _iUp = new THREE.Vector3(0, 1, 0), _iN = new THREE.Vector3(), _iD = new THREE.Vector3();
function impactKind(obj) { // realR3: surface by what was hit (builds know their material; props / houses fall back to plaster dust)
  if (obj === 'terrain') return 'ground';
  if (obj && obj.parent === hitboxGroup) return 'player';
  const bk = obj && obj.userData && obj.userData.buildKey; const b = bk !== undefined ? S.builds.get(bk) : null;
  return b && MAT_INFO[b.mat] ? b.mat : 'solid';
}
function fxImpact(point, dir, obj, sparkColor, sparkN) {
  const kind = impactKind(obj);
  if (V.fx && V.fx.impact) V.fx.impact(point.clone(), (kind === 'ground' ? _iN.copy(_iUp) : _iN.copy(dir).negate()).clone(), kind);
  else V.fx.sparks(point, sparkColor, sparkN);
}
function remoteImpact(o, e, wk) {
  if (wk === 'arc' || wk === 'popper' || wk === 'ribbon') return;
  if (e.distanceToSquared(camera.position) > 90 * 90) return;
  _iD.copy(e).sub(o);
  const dist = _iD.length();
  if (dist < 0.5) return;
  _iD.divideScalar(dist);
  if (!(V.fx && V.fx.impact)) { V.fx.sparks(e, 0xffe08a, 4); return; }
  const hit = castWorld(o, _iD, 0, dist + 0.8, true);
  if (hit && Math.abs(hit.distance - dist) < 1.5) fxImpact(e.clone(), _iD, hit.object);
  else if (Math.abs(e.y) < 0.25 && groundY(e.x, e.z) > -900) fxImpact(e.clone(), _iD, 'terrain');
}

// ------------------------------------------------------------------ socket events
// ---- style6 N1: connection state (reconnect overlay), link quality (ping / jitter / snapshot loss), resume
// Flow: the socket drops -> overlay "Reconnecting..." (socket.io retries with backoff 0.4..2.5 s; a tab that wakes up or a browser that comes back online retries at once) -> the new connection presents the
// session token -> the server answers `welcome.resume`: ok = same player (position, health, inventory), "Back in!"; not ok = "away too long" and a fresh start (the match view becomes a spectator view).
// A watchdog closes a socket that has been silent for 7 s (the browser would take minutes to notice a dead wifi; socket.io's own ping timeout is 45 s).
const NQ = { down: false, downAt: 0, attempts: 0, rx: Date.now(), replaced: false, inUseTries: 0, poke: 0, wd: Date.now(), arr: [], lastArr: 0, lastN: -1, lastLo: 0, got: 0, lost: 0, rj: [], jit: 0, loss: 0, level: 0,
  badSince: 0, warnAt: 0, grace: 30000, lobbyGrace: 20000, okT: 0 };
S.nq = NQ; // test / QA handle
function netOv(title, sub, cls, btn) {
  const el = $('netOverlay'); if (!el) return;
  $('noTitle').textContent = title; $('noSub').textContent = sub || '';
  el.classList.toggle('ok', cls === 'ok');
  const b = $('noBtn'); if (b) b.classList.toggle('hidden', !btn);
  el.classList.remove('hidden');
}
function netOvHide() { const el = $('netOverlay'); if (el) el.classList.add('hidden'); }
function netOvTick() { // while down: how long, how many tries, how long the server keeps our place
  const el = Math.round((Date.now() - NQ.downAt) / 1000), grace = Math.round((S.view === 'lobby' ? NQ.lobbyGrace : NQ.grace) / 1000), left = grace - el;
  if (NQ.replaced) return;
  if (left > 0) netOv('Reconnecting…', `Your hero waits for you (${left} s left)` + (NQ.attempts > 1 ? ` · try ${NQ.attempts}` : ''), '', false);
  else netOv('Still trying…', 'The party may have moved on without you. Keep waiting or reload.', '', true);
}
function netDown(reason) {
  if (!NQ.down) { NQ.down = true; NQ.downAt = Date.now(); NQ.attempts = 0; }
  S.rtt = 0; NQ.lastN = -1; NQ.lastArr = 0;
  netOvTick();
  if (reason === 'io server disconnect' && !NQ.replaced) setTimeout(() => { try { socket.connect(); } catch (e) { /* the manager retries */ } }, 300); // the server hung up (stale sweep): socket.io does not retry by itself then
}
function netPoke() { // retry NOW (tab woke up / browser is online again) instead of waiting out the backoff
  if (socket.connected || !S.welcome || NQ.replaced || Date.now() - NQ.poke < 800) return;
  NQ.poke = Date.now();
  try { socket.connect(); } catch (e) { /* the manager retries */ }
}
socket.on('connect', () => { NQ.rx = Date.now(); if (!S.welcome) $('loadLabel').textContent = 'Connected! Loading party supplies…'; });
socket.on('connect_error', () => { if (S.view === 'loading') $('loadLabel').textContent = 'Cannot reach the server. Retrying…'; if (NQ.down) netOvTick(); });
socket.on('disconnect', (reason) => {
  if (reason === 'io client disconnect' || !S.welcome) return; // our own disconnect() (fallback / retry) or still loading: nothing to show
  netDown(reason);
});
if (socket.io && socket.io.on) {
  socket.io.on('reconnect_attempt', (n) => { NQ.attempts = n; if (NQ.down) netOvTick(); });
  socket.io.on('reconnect_failed', () => { if (NQ.down) netOvTick(); });
}
if (socket.onAny) socket.onAny(() => { NQ.rx = Date.now(); });
socket.on('session', (m) => { // the server issued / confirmed our token (after the first join)
  if (m && typeof m.token === 'string') netSetToken(m.token);
  if (m && m.grace > 0) NQ.grace = m.grace;
  if (m && m.lobbyGrace > 0) NQ.lobbyGrace = m.lobbyGrace;
});
socket.on('replaced', () => { // another tab / window took our session over
  NQ.replaced = true; netSetToken('');
  netOv('Open in another window', 'This party was taken over by another tab of this browser. Close this one, or reload to join as a new player.', '', true);
});
socket.on('presence', (m) => {
  if (!m || m.id === S.id) return;
  const nm = (playerInfo(m.id) || {}).name || 'A player';
  showToast(m.away ? `${nm} lost connection… waiting for them` : `${nm} is back!`);
});
$('noBtn').onclick = () => { try { location.reload(); } catch (e) { /* no page */ } };
setInterval(() => {
  const now = Date.now(), gap = now - NQ.wd; NQ.wd = now;
  if (NQ.down) { netOvTick(); return; }
  if (gap > 2500) { NQ.rx = now; return; } // this page itself was frozen (heavy frame / sleep): that is not a network stall
  if (!socket.connected || !S.welcome || document.hidden) return;
  if (now - NQ.rx > 7000) { try { socket.io.engine.close(); } catch (e) { /* already closing */ } } // dead link: force the reconnect path now
}, 1000);
if (document.addEventListener) document.addEventListener('visibilitychange', () => { if (!document.hidden) { NQ.rx = Date.now(); netPoke(); } });
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('online', netPoke);

// link quality: snapshot gaps -> loss, snapshot arrival spread + ack-time spread -> jitter, ping from the 2 s ack
function netQSnap(m) {
  const t = Date.now();
  if (NQ.lastArr) { const d = t - NQ.lastArr; if (d < 3000) { NQ.arr.push(d); if (NQ.arr.length > 60) NQ.arr.shift(); } }
  NQ.lastArr = t;
  if (typeof m.n === 'number') {
    const lo = m.lo ? 1 : 0;
    if (NQ.lastN >= 0 && lo === NQ.lastLo) { const g = m.n - NQ.lastN; if (g >= 1 && g <= 6) { NQ.got++; NQ.lost += g - 1; } } // anything else = a tier / phase change, not loss
    NQ.lastN = m.n; NQ.lastLo = lo;
    if (NQ.got + NQ.lost > 240) { NQ.got = Math.round(NQ.got / 2); NQ.lost = Math.round(NQ.lost / 2); }
  }
}
function netEval() { // every ping ack (2 s): refresh jitter / loss / level and report to the server (adaptive snapshots)
  let sj = 0;
  if (NQ.arr.length >= 8) { const mean = NQ.arr.reduce((a, b) => a + b, 0) / NQ.arr.length; sj = Math.sqrt(NQ.arr.reduce((a, b) => a + (b - mean) * (b - mean), 0) / NQ.arr.length); }
  let rj = 0;
  if (NQ.rj.length >= 3) { for (let i = 1; i < NQ.rj.length; i++) rj += Math.abs(NQ.rj[i] - NQ.rj[i - 1]); rj /= NQ.rj.length - 1; }
  NQ.jit = Math.round(Math.max(sj, rj));
  NQ.loss = NQ.got + NQ.lost >= 20 ? NQ.lost / (NQ.got + NQ.lost) : 0;
  const ms = S.rtt || 0;
  NQ.level = !ms ? 0 : (ms >= 220 || NQ.jit >= 90 || NQ.loss >= 0.06) ? 2 : (ms >= 120 || NQ.jit >= 45 || NQ.loss >= 0.02) ? 1 : 0;
  const now = Date.now();
  if (NQ.level === 2) {
    if (!NQ.badSince) NQ.badSince = now;
    else if (now - NQ.badSince > 4000 && now - NQ.warnAt > 60000 && S.view === 'match') { NQ.warnAt = now; showToast(`Weak connection (ping ${Math.round(ms)} ms). The game is adapting to keep you smooth.`); }
  } else NQ.badSince = 0;
  socket.volatile.emit('netq', { rtt: Math.round(ms), jit: NQ.jit, loss: Math.round(NQ.loss * 1000) / 1000 });
}
function netHudTick(now) { // the HUD indicator (top left): signal bars + ping, green / yellow / red; jitter and loss on hover / debug / when poor
  if (now - (S.netT || 0) <= 500) return;
  S.netT = now;
  const np = $('netPing'), box = $('netStats');
  if (!np || !box) return;
  const ms = Math.round(S.rtt || 0), q = !ms ? 'none' : ['good', 'fair', 'poor'][NQ.level];
  np.textContent = ms ? String(ms) : '--';
  if (box.dataset.q !== q) box.dataset.q = q;
  box.classList.toggle('bad', q === 'poor');
  const d = $('netDet'); if (d) d.textContent = ms ? `jitter ${NQ.jit} ms · loss ${Math.round(NQ.loss * 100)}%` : '';
}

// Round-trip time: measured every 2 s with an acknowledged ping and reported to the server, which uses it to
// rewind enemy positions when it checks this player's shots (lag compensation for friends far away).
S.rtt = 0;
setInterval(() => {
  if (!socket.connected) return;
  const t0 = performance.now();
  socket.emit('pingc', () => {
    NQ.rx = Date.now();
    const ms = performance.now() - t0;
    S.rtt = S.rtt ? S.rtt * 0.6 + ms * 0.4 : ms;
    NQ.rj.push(ms); if (NQ.rj.length > 10) NQ.rj.shift();
    socket.volatile.emit('rtt', { ms: Math.round(S.rtt + 2 * Math.max(0, S.net.delay - INTERP_MS)) }); // the server rewinds by rtt/2 + 100 ms: add what we show on top of 100 ms
    netEval();
  });
}, 2000);

// the welcome the server sends at every (re)connection. `resume` is present when we presented a token: ok = we are the same player again.
function ensureBusMesh() { if (S.bus && !S.busMesh && S.world && V.makeBus) { try { S.busMesh = V.makeBus(); if (S.busMesh) scene.add(S.busMesh); } catch (e) { S.busMesh = null; } } }
function applyResume(m) { // state of the resumed player (safe before the world exists: it only sets fields)
  const rs = m.resume, y = rs.you || {}, me = S.me;
  if (typeof rs.now === 'number') S.srvOff = rs.now - Date.now();
  if (rs.grace > 0) NQ.grace = rs.grace;
  S.phase = m.phase; S.solo = m.solo; S.matchMode = m.mode || 'arena'; S.hostId = m.hostId;
  S.botInfo.clear(); if (Array.isArray(m.bots)) for (const b of m.bots) S.botInfo.set(b.id, b);
  me.inMatch = !!y.inMatch; me.alive = !!(y.alive && y.inMatch); me.hp = Number.isFinite(y.hp) ? y.hp : 100; me.sh = Number.isFinite(y.sh) ? y.sh : 0; me.crown = !!y.crown;
  S.corr = null; S.spectating = null; S.using = null; S.holdE = null; S.buildMode = null;
  if (me.inMatch) {
    if (Array.isArray(y.p) && y.p.every(Number.isFinite)) me.pos.set(y.p[0], y.p[1], y.p[2]);
    me.vel.set(0, 0, 0); me.yaw = Number.isFinite(y.yaw) ? y.yaw : 0; me.pitch = Number.isFinite(y.pitch) ? y.pitch : 0;
    me.onGround = false; me.glideT = 0; me.sky = null; me.aboard = false; me.airT = 0;
    S.slot = Number.isFinite(y.slot) ? y.slot : 0;
    if (rs.bus && y.aboard && me.alive) {
      S.bus = { sx: rs.bus.sx, sz: rs.bus.sz, ex: rs.bus.ex, ez: rs.bus.ez, y: rs.bus.y, dur: rs.bus.dur, t0Local: performance.now() - ((rs.now || 0) - (rs.busT0 || 0)) };
      me.aboard = true; camState.py = null; ensureBusMesh();
    } else if (me.alive && me.pos.y > 15) { me.sky = 'dive'; camState.py = me.pos.y + 6; camState.vy = 0; camState.sm = true; }
  }
  if (m.phase === 'COUNTDOWN' && rs.t0 && typeof rs.now === 'number') {
    S.t0Local = performance.now() + (rs.t0 - rs.now); S.countdownBeep = -1;
    if (S.world) { try { buildCountdown({ spawns: rs.spawns || {}, bots: m.bots, solo: m.solo }); } catch (e) { /* the overlay is cosmetic */ } }
  }
  if (m.phase === 'ENDED' && rs.end && S.world) { for (const f of socket.listeners('end')) { try { f(rs.end); } catch (e) { /* cosmetic */ } } }
}
function netLostSession(rs) { // reconnected, but not as the same player (grace period over / server restarted / session unknown)
  netSetToken('');
  const wasIn = S.me.inMatch;
  S.me.inMatch = false; S.me.alive = false; S.me.aboard = false; S.buildMode = null; S.using = null; S.holdE = null; S.me.sky = null;
  if (S.view === 'match' && wasIn) showBanner('You were away too long', 'The party went on without you. You are watching now.', 4500, '', 4);
  else showToast(rs && rs.reason === 'expired' ? 'You were away too long: joined as a new player' : 'Reconnected as a new player');
}
function netBack(resumed) {
  const was = NQ.down;
  NQ.down = false; NQ.attempts = 0; NQ.inUseTries = 0; NQ.rx = Date.now(); NQ.lastN = -1; NQ.lastArr = 0; NQ.got = NQ.lost = 0; NQ.arr.length = 0;
  S.net.rt = 0; // the interpolation clock restarts from the first new snapshot
  if (!was) { netOvHide(); if (resumed) showToast('Back in your game!'); return; } // (first load of a page that resumed after F5 / a reopened tab)
  if (resumed) { netOv('Back in!', 'Welcome back, the game goes on.', 'ok', false); setTimeout(() => { if (!NQ.down) netOvHide(); }, 1300); try { sfx.chime(); } catch (e) { /* no audio */ } }
  else netOvHide();
}
socket.on('welcome', (m) => {
  const rs = m.resume || null;
  if (rs && !rs.ok && rs.reason === 'in-use' && NQ.inUseTries < 4) { // our old socket is still "alive" on the server for a moment (network switch): ask again in 3.5 s, keeping the token
    NQ.inUseTries++;
    if (!NQ.down && S.welcome) { NQ.down = true; NQ.downAt = Date.now(); }
    netOv('Reconnecting…', 'Waiting for your old connection to close…', '', false);
    setTimeout(() => { try { socket.disconnect(); socket.connect(); } catch (e) { /* the manager retries */ } }, 3500);
    return;
  }
  NQ.inUseTries = 0;
  if (typeof m.now === 'number') S.srvOff = m.now - Date.now();
  if (S.welcome && S.welcome.map.seed !== m.map.seed) { location.reload(); return; } // server restarted
  const resumed = !!(rs && rs.ok);
  if (rs && !rs.ok) netSetToken(''); // unknown / expired / in-use for good: that session is not ours any more
  if (S.welcome) { // reconnect: the tile set / builds may have changed while we were away
    const oldId = S.id;
    S.id = m.id; S.hostId = m.hostId; S.phase = m.phase; S.solo = m.solo; S.matchMode = m.mode || 'arena'; if (m.lobby) S.lobby = m.lobby;
    resetTiles();
    for (const T of (m.map && m.map.tiles) || []) addTile(T);
    (m.builds || []).forEach(addBuild);
    if (Array.isArray(m.bots)) for (const b of m.bots) S.botInfo.set(b.id, b);
    if (S.phase !== 'LOBBY') setLoot(m.loot);
    if (m.drop && !(S.drop && S.drop.mesh)) onDrop(m.drop); else if (!m.drop && S.drop) { if (S.drop.mesh) S.drop.mesh.removeFromParent(); S.drop = null; }
    if (oldId !== m.id) removePlayer(oldId);
    for (const id of [...S.players.keys()]) if (id !== S.id && !S.botInfo.has(id) && !(S.lobby && S.lobby.players.some(p => p.id === id))) removePlayer(id); // players that left while we were away
    if (resumed) {
      applyResume(m);
      if (S.phase === 'LOBBY' && S.view !== 'lobby') { clearBus(); S.endInfo = null; if (S.world) showLobby(); } else if (S.phase !== 'LOBBY' && S.view !== 'match') enterMatchView(false);
      else if (S.view === 'lobby') renderLobby();
    } else {
      netLostSession(rs);
      if (S.phase === 'LOBBY' && S.view !== 'lobby') { clearBus(); S.endInfo = null; if (S.world) showLobby(); } else if (S.phase !== 'LOBBY') enterMatchView(false);
      sendProfile(true);
    }
    netBack(resumed);
    return;
  }
  S.welcome = m;
  S.id = m.id; S.hostId = m.hostId; S.map = m.map; S.phase = m.phase; S.solo = m.solo; S.matchMode = m.mode || 'arena'; S.lobby = m.lobby;
  if (Array.isArray(m.bots)) for (const b of m.bots) S.botInfo.set(b.id, b); // (bots that are already in a running match: names / heroes)
  if (resumed) applyResume(m); // F5 / a reopened tab: the held player comes back (the match view is entered by tryEnterGame)
  for (const T of (m.map && m.map.tiles) || []) addTile(T);
  netBack(resumed);
  tryEnterGame();
});

socket.on('tiles', applyTiles);

socket.on('lobby', (m) => {
  S.lobby = m; S.hostId = m.hostId;
  syncSetupFromLobby(m);
  for (const P of S.players.values()) {
    const info = m.players.find(p => p.id === P.id);
    if (info) { P.name = info.name; P.color = info.color; }
  }
  if (S.view === 'lobby') renderLobby();
  if (S.endInfo) renderEnd();
  updatePauseMenu();
});

socket.on('toast', (m) => showToast(m.msg));

socket.on('matchStart', (m) => {
  S.phase = 'COUNTDOWN';
  S.solo = m.solo;
  S.matchMode = m.mode || 'arena';
  S.t0Local = performance.now() + (m.t0 - m.now);
  S.countdownBeep = -1;
  clearMatchObjects();
  clearParty();
  S.botInfo.clear();
  if (Array.isArray(m.bots)) for (const b of m.bots) S.botInfo.set(b.id, b);
  setLoot(m.loot);
  applyChestState(m.chests);
  S.endInfo = null;
  for (const id of Object.keys(m.spawns)) ensurePlayer(id);
  const mine = m.spawns[S.id];
  S.me.inMatch = !!mine;
  if (mine) {
    S.me.pos.set(mine[0], 0, mine[1]);
    S.me.vel.set(0, 0, 0);
    S.me.yaw = Math.atan2(mine[0], mine[1]);
    S.me.pitch = -0.1;
    S.me.alive = true; S.me.hp = 100; S.me.sh = 0; S.me.crown = false; S.me.glideT = 0;
    S.slot = 0;
  } else S.me.alive = false;
  S.spectating = null;
  enterMatchView(true);
  buildCountdown(m); // the 'Match starting' overlay replaces the old banner
  musicTick();       // the theme fades out (1.5 s) as the countdown starts
  podiumPrebuild();  // style4 X2: the local hero's end-screen art is rendered now (countdown / bus), not at the end of the match
});

socket.on('phase', (m) => {
  S.phase = m.phase;
  if (m.phase === 'PLAYING') {
    sfx.go();
    if (m.bus) {
      S.bus = { sx: m.bus.sx, sz: m.bus.sz, ex: m.bus.ex, ez: m.bus.ez, y: m.bus.y, dur: m.bus.dur,
        t0Local: performance.now() - ((m.now || 0) - (m.busT0 || 0)) };
      if (S.busMesh) S.busMesh.removeFromParent();
      S.busMesh = V.makeBus ? V.makeBus() : null;
      if (S.busMesh) scene.add(S.busMesh);
      if (S.me.inMatch && S.me.alive) {
        const me = S.me, bp = busPos(performance.now());
        me.aboard = true;
        me.pos.set(bp.x, bp.y - 1, bp.z);
        me.vel.set(0, 0, 0); me.onGround = false; me.sky = null; me.glideT = 0;
        me.yaw = Math.atan2(-(S.bus.ex - S.bus.sx), -(S.bus.ez - S.bus.sz)) + BUS_CAM_YAW; me.pitch = BUS_CAM_PITCH; // style4 X3: the ride starts with the camera ~40 degrees off the tail line, so the Party Blimp reads as an airship (long gift-wrapped hull + cake gondola), not a round balloon seen from behind; the mouse still orbits freely
        camState.py = null;
      }
    }
    showBanner('All aboard the Party Blimp!', 'Look around with the mouse, jump when you are ready', 2300); // style4 X3: 2.3 s (was 3.2), and body[data-ab] lifts banners above the blimp
    if (!S.locked && S.view === 'match') $('clickToPlay').classList.remove('hidden');
  } else if (m.phase === 'LOBBY') {
    clearBus();
    S.endInfo = null;
    if (S.world) showLobby();
  }
});

socket.on('snap', (m) => {
  netQSnap(m); // style6 N1: loss / jitter bookkeeping (the `n` sequence number and the arrival spacing)
  if (!S.world) return;
  const now = performance.now();
  S.alive = m.alive;
  if (typeof m.now === 'number') { // server clock offset (smoothed; tiles events set it directly)
    const off = m.now - Date.now();
    S.srvOff = S.srvOffSeen ? S.srvOff + (off - S.srvOff) * 0.2 : off;
    S.srvOffSeen = true;
  }
  if (m.phase && m.phase !== S.phase && m.phase !== 'LOBBY') S.phase = m.phase;
  if (m.storm) {
    S.storm = m.storm; S.stormEndsLocal = m.storm.tl >= 0 ? now + m.storm.tl * 1000 : 0;
    if (m.storm.phase !== S.stormPhase) {
      S.stormPhase = m.storm.phase;
      if (S.view === 'match' && m.phase === 'PLAYING') stormPhaseBanner(m.storm); // styleS3: a banner + cue at every phase change (forming / shrinking in / shrinking / final)
    }
  }
  if (S.view !== 'match' && (m.phase === 'PLAYING' || m.phase === 'COUNTDOWN')) enterMatchView(false);
  if (S.view !== 'match') return; // stale snapshot after returning to the lobby
  const st = netSample(m, now); // server time of this snapshot; also feeds the interpolation clock (jitter-proof remote players)
  for (const row of m.pl) {
    const [id, x, y, z, yaw, pitch, anim, slot, hp, sh, alive, crown, pick, aboard, wk, downed, team] = row;
    const P = ensurePlayer(id);
    P.hp = hp; P.sh = sh; P.crown = !!crown; P.slot = slot; P.pick = !!pick;
    P.wk = (typeof wk === 'string' && wk) ? wk : 'ar';
    P.downed = !!downed && !!alive; P.team = team | 0;
    if (id === S.id) { S.myTeam = P.team; setSelfDowned(P.downed); }
    const wasAlive = P.alive;
    P.alive = !!alive;
    if (id === S.id) {
      S.me.hp = hp; S.me.sh = sh; S.me.crown = !!crown;
      if (!alive && S.me.alive) onLocalDeath(null);
      S.me.alive = !!alive;
      // server says we are no longer aboard (ejected, 'jumped' lost): leave the blimp
      if (S.me.aboard && aboard === 0 && S.bus && now - S.bus.t0Local > 1000) doJump([x, y, z]);
      continue;
    }
    if (wasAlive && !P.alive) P.rig.deadT = 0;
    const lastRow = P.buf.length ? P.buf[P.buf.length - 1] : null;
    if (lastRow && st <= lastRow.t) continue; // duplicate / out-of-order snapshot: never go back in time
    if (lastRow && st - lastRow.t > 250) P.buf.push({ t: st - 60, x: lastRow.x, y: lastRow.y, z: lastRow.z, yaw: lastRow.yaw, pitch: lastRow.pitch, anim: lastRow.anim, slot: lastRow.slot, ab: lastRow.ab }); // long silence (unchanged rows are not sent): hold, THEN move
    P.buf.push({ t: st, x, y, z, yaw, pitch, anim, slot, ab: aboard ? 1 : 0 });
    if (P.buf.length > 40) P.buf.shift();
  }
});

socket.on('inv', (m) => {
  predictInv(m);
  S.inv = m;
  if (!m.rar) m.rar = [0, 0, 0, 0];
  if (m.heal == null) m.heal = 0;
  if (m.shield == null) m.shield = 0;
  if (!m.slots[S.slot]) { const f = m.slots.findIndex(Boolean); S.slot = f >= 0 ? f : 0; }
  if (m.reloading >= 0 && m.reloadMs > 0) {
    if (!S.reloadTrack || S.reloadTrack.slot !== m.reloading) S.reloadTrack = { slot: m.reloading, end: performance.now() + m.reloadMs, dur: m.reloadMs };
    else S.reloadTrack.end = performance.now() + m.reloadMs;
  } else S.reloadTrack = null;
});
// Ammo and reload respond at the click, not a round trip later. Magazine sizes are WEAPON_INFO's, reload times (s) mirror server.js WEAPONS.
const RELOAD_S = { popper: 2.4, ribbon: 3, pistol: 1.3, ar: 1.5, sg: 2.0, gold: 1.4, arc: 2.4, smg: 1.7, sniper: 2.6 };
const PEND = []; // shots the server's inventory cannot have counted yet
function predictInv(m) {
  const now = performance.now(), cut = now - (S.rtt || 0) * 0.85;
  while (PEND.length && (PEND[0].t < cut || now - PEND[0].t > 1000)) PEND.shift();
  for (let i = 0; i < 4; i++) {
    let n = 0;
    for (const s of PEND) if (s.slot === i && m.slots[i] === s.wk) n++;
    if (n && S.inv && S.inv.slots[i] === m.slots[i]) m.mag[i] = Math.max(S.inv.mag[i], m.mag[i] - n); // never below what we counted ourselves
  }
  const P = S.predReload;
  if (!P) return;
  const wk = m.slots[P.slot];
  if (m.reloading < 0 && now < P.until && S.slot === P.slot && wk === P.wk && m.mag[P.slot] < WEAPON_INFO[wk].mag) { m.reloading = P.slot; m.reloadMs = Math.max(1, P.end - now); }
  else S.predReload = null;
}
function predictReload() {
  const slot = S.slot, wk = S.inv && S.inv.slots[slot];
  if (!wk || !WEAPON_INFO[wk] || S.inv.reloading >= 0 || S.pick || S.phase !== 'PLAYING' || !S.me.alive || S.me.aboard) return;
  if (S.inv.mag[slot] >= WEAPON_INFO[wk].mag || !(S.inv.ammo[wk] > 0)) return;
  const now = performance.now(), dur = RELOAD_S[wk] * 1000, end = now + dur + (S.rtt || 0);
  S.inv.reloading = slot;
  S.reloadTrack = { slot, end, dur };
  S.predReload = { slot, wk, end, until: now + (S.rtt || 0) * 1.5 + 500 };
  sfx.reload();
}
function cancelPredReload() {
  const P = S.predReload;
  if (!P) return;
  S.predReload = null;
  if (S.inv && S.inv.reloading === P.slot) { S.inv.reloading = -1; S.reloadTrack = null; }
}
socket.on('autoAmmo', () => { sfx.autoPickup(); });

// consumables (medkit / shield potion): server drives the timer, the client shows the bar and slows down
socket.on('useStart', (m) => {
  if (!m || (m.kind !== 'heal' && m.kind !== 'shield')) return;
  S.using = { kind: m.kind, start: performance.now(), ms: Math.max(500, Number(m.ms) || (m.kind === 'heal' ? 5000 : 4000)) };
  S.emote = null;
  sfx.use();
});
socket.on('useDone', (m) => {
  S.using = null;
  sfx.useDone();
  const heal = m && m.kind === 'heal';
  showToast(heal ? 'Patch Pack used: +50 health' : 'Fizz Can used: +50 shield');
  V.fx.confetti(_a.copy(S.me.pos).add(_b.set(0, 1.1, 0)), 22);
});
socket.on('useCancel', (m) => { if (!S.using || !m || !m.kind || S.using.kind === m.kind) S.using = null; });

socket.on('lootAdd', (it) => addLoot(it));
socket.on('lootGone', (m) => {
  const L = removeLoot(m.id);
  if (!L) return;
  const p = _a.set(L.item.x, L.item.y + 0.6, L.item.z);
  V.fx.confetti(p, m.by === S.id ? 24 : 10);
  if (m.by === S.id) {
    if (L.item.k === 'weapon' && L.item.rar >= 3) sfx.rare(); else sfx.pickup();
  }
});

socket.on('jumped', (m) => {
  if (m.id === S.id) { doJump(m.p); return; }
  if (m.p) V.fx.confetti(_a.fromArray(m.p), 30);
});

// The server's soft correction is blended in over ~150 ms (position only, the player keeps running), a far teleport snaps. No camera snap either way: the camera follows me.pos.
socket.on('correct', (m) => {
  if (!m || !Array.isArray(m.p) || !m.p.every(Number.isFinite)) return;
  // The server answers a position we sent about one round trip ago: the error is measured against THAT point, not against where we have run to since
  // (at 150 ms ping and sprint speed the old way pulled the player back ~1.3 m for a 2 cm disagreement).
  const me = S.me, past = sentAt(performance.now() - (S.rtt || 0));
  let dx = m.p[0] - (past ? past.x : me.pos.x), dy = m.p[1] - (past ? past.y : me.pos.y), dz = m.p[2] - (past ? past.z : me.pos.z);
  if (past) for (const h of SENT) { h.x += dx; h.y += dy; h.z += dz; } // a following correction must not count this one again
  if (!me.alive || me.aboard || Math.hypot(dx, dy, dz) > 6) { me.pos.set(m.p[0], m.p[1], m.p[2]); me.vel.set(0, 0, 0); S.corr = null; SENT.length = 0; return; }
  if (past && S.corr) { const c = S.corr, left = 1 - c.u * c.u * (3 - 2 * c.u); dx += c.x * left; dy += c.y * left; dz += c.z * left; } // keep what was still to be applied
  S.corr = { x: dx, y: dy, z: dz, u: 0, ms: Math.min(480, CORRECT_MS + 120 * Math.hypot(dx, dy, dz) * 1.0) }; // bigger corrections take longer (peak speed stays ~7 m/s)
});
// r5 g2: the correction is applied along a smoothstep (zero speed at both ends); the old constant-rate blend started and stopped with a velocity step that the camera followed as a kick
const CORRECT_MS = 180;
function applyCorrection(me, dt) {
  const c = S.corr;
  if (!c) return;
  const u1 = Math.min(1, c.u + dt * 1000 / c.ms);
  const f = u1 * u1 * (3 - 2 * u1) - c.u * c.u * (3 - 2 * c.u);
  me.pos.x += c.x * f; me.pos.y += c.y * f; me.pos.z += c.z * f;
  c.u = u1;
  if (u1 >= 1) S.corr = null;
}

socket.on('shot', (m) => {
  if (m.by === S.id) { // already drawn locally from our muzzle; only add the chain segment
    if (m.w === 'arc' && m.ch && m.ch.length) {
      const e0 = new THREE.Vector3().fromArray(m.e), c0 = new THREE.Vector3().fromArray(m.ch[0]);
      V.fx.lightning([e0, c0]);
      V.fx.zapSparks(c0);
    }
    return;
  }
  const P = S.players.get(m.by);
  const W = WEAPON_INFO[m.w] || WEAPON_INFO.ar;
  const o = _a.fromArray(m.o);
  if (P) {
    const mz = V.getMuzzle(P.rig, _b);
    if (mz.distanceTo(o) < 3) o.copy(mz);
    V.triggerAnim(P.rig, 'shoot');
  }
  const ends = m.es || [m.e];
  { // muzzle flash for remote shooters (only worth drawing near the camera)
    const md = _d.set(ends[0][0] - o.x, ends[0][1] - o.y, ends[0][2] - o.z);
    if (md.lengthSq() > 1e-4 && o.distanceToSquared(camera.position) < 120 * 120 && V.fx && V.fx.muzzle) V.fx.muzzle(o.clone(), md.clone().normalize(), m.w);
  }
  if (m.w === 'arc') {
    const pts = [o.clone(), new THREE.Vector3().fromArray(m.e)];
    if (m.ch) for (const c of m.ch) pts.push(new THREE.Vector3().fromArray(c));
    V.fx.lightning(pts);
    if (m.ch && m.ch.length) V.fx.zapSparks(pts[2]);
    if (Math.random() < 0.33) V.fx.zapSparks(pts[1]);
  } else if (m.w === 'ribbon') {
    addRibbon(m.by, new THREE.Vector3().fromArray(m.e), performance.now() + Math.min(2000, o.distanceTo(_c.fromArray(m.e)) / 18 * 1000 + 250));
  } else for (const e of ends) {
    const ev = _c.fromArray(e);
    V.fx.tracer(o, ev, W.tracer, m.w === 'popper' ? 0.11 : 0.035);
    remoteImpact(o, ev, m.w);
  }
  const dist = o.distanceTo(camera.position);
  const vol = Math.max(0.05, 1 - dist / 90);
  (sfx[m.w] || sfx.ar)(vol);
});

socket.on('dmg', (m) => {
  const P = S.players.get(m.to);
  const prevSh = P ? P.sh : 0;
  if (P) { P.hp = m.hp; P.sh = m.sh; if (!m.storm) V.triggerAnim(P.rig, 'hit'); }
  if (m.to === S.id) {
    const lost = Math.max(0, S.me.hp + S.me.sh - m.hp - m.sh);
    S.me.hp = m.hp; S.me.sh = m.sh;
    S.hurtT = 0.35;
    if (!m.storm) addShake(Math.min(0.12, 0.035 + lost / 450));
    if (m.storm) sfx.storm(); else sfx.hurt();
    if (!m.storm && m.by && m.by !== S.id && Array.isArray(m.src)) addDmgDir(m.src);
  }
  if (m.by === S.id && m.to !== S.id) {
    const p = _a.fromArray(m.p);
    const head = !!m.head;
    const cracked = prevSh > 0 && m.sh <= 0;
    if (m.sa > 0) dmgNum(p, m.sa, head && !(m.ha > 0) ? 'head' : 'shield', m.to);
    if (m.ha > 0) dmgNum(_b.copy(p).add(_c.set(0, 0.35, 0)), m.ha, head ? 'head' : 'hp', m.to);
    hitMarker(false, head);
    if (cracked) { sfx.shieldBreak(); if (V.fx && V.fx.ring) V.fx.ring(p.clone().setY(Math.max(0.2, p.y - 0.8)), 0x5fd0ff); }
    else if (head) sfx.head(); else sfx.hit();
  }
});

socket.on('whit', (m) => {
  if (m.by === S.id) { dmgNum(_a.fromArray(m.p), m.amt, 'wall', m.key); hitMarker(false, false, true); }
  V.fx.sparks(_a.fromArray(m.p), 0xc98a4b, 6);
  wallHitSound(m);
});

socket.on('elim', (m) => {
  trackElim(m); // killstreak / first blood banner (updates S.ks first: the chime below escalates with the streak)
  const vc = playerColor(m.victim);
  const mineFeed = m.by === S.id || m.victim === S.id;
  const edist = elimDist(m); // styleS3: shooter -> victim distance in metres (-1 = unknown / no shooter)
  if (m.by) addFeed([[m.bname, playerColor(m.by)], { glyph: GLYPHS[m.w] ? m.w : 'ar' }, ['popped', '#ffc6e6'], [m.vname, vc], ...(edist >= 0 ? [{ dist: edist + ' m' }] : [])], mineFeed); // style2V3: own verb (was <killer> [gun] <victim>)
  else addFeed([[m.vname, vc], { glyph: m.w === 'void' ? 'void' : 'storm' }, [m.w === 'left' ? 'left the party' : m.w === 'void' ? 'fell into the void' : 'got swallowed by the Gloom']], mineFeed);
  const p = _a.fromArray(m.p).add(_b.set(0, 1.2, 0));
  if (V.fx && V.fx.elimBurst) V.fx.elimBurst(p.clone(), vc); else V.fx.confetti(p);
  if (p.distanceToSquared(camera.position) < 14 * 14) addShake(0.05);
  const P = S.players.get(m.victim);
  if (P) P.alive = false;
  if (m.by === S.id && m.victim !== S.id) {
    S.elims++;
    hitMarker(true);
    sfx.killChime(S.ks.n);
    showElimToast(m, edist); // styleS3: "Eliminated <name>" card with distance + weapon (replaces the big banner)
  }
  if (m.victim === S.id) onLocalDeath(m);
  else if (S.spectating === m.victim) S.spectating = m.by && m.by !== S.id ? m.by : nextSpectate(0);
});

socket.on('build', (m) => {
  addBuild(m);
  const b = S.builds.get(m.key);
  if (b) startPop(b); // live placements pop in (0.7 -> 1 over 120 ms); builds from the welcome list appear at once
  const predicted = m.by === S.id && S.predPlace && S.predPlace.key === m.key && performance.now() - S.predPlace.at < 700; // my own placement already played its sound at the click
  if (b && !predicted) { const d = b.mesh.position.distanceTo(camera.position); if (d < 40) sfx.buildImpact(b.mat, Math.max(0.3, 1 - d / 55)); } // by material: wood knock / stone thud / metal clank
});
socket.on('buildEdit', (m) => {
  const b = S.builds.get(m.key);
  if (!b) return;
  const hasMask = typeof m.mask === 'number'; // style6 Z3: { key, mask } = tile edit; a legacy { key, edit } preset (1 door / 2 window / 3 low wall / half floor) still draws
  if (b.kind === 'wall' || b.kind === 'floor') {
    b.edit = hasMask ? 0 : m.edit | 0;
    b.mask = hasMask && m.mask > 0 && m.mask < EDIT_ALL ? m.mask | 0 : 0;
    b.boxes = b.kind === 'wall'
      ? (b.mask ? wallMaskBoxes(b.gx, b.gz, b.d, b.base, b.mask) : wallEditBoxes(b.gx, b.gz, b.d, b.base, b.edit))
      : (b.mask ? floorMaskBoxes(b.gx, b.gz, b.y, b.mask) : floorEditBoxes(b.gx, b.gz, b.y, b.edit));
    b.box = b.boxes[0];
    if (V.getBuildGeo) b.mesh.geometry = V.getBuildGeo(b.kind, b.edit, b.mat, b.mask); // realR3: 3rd arg = material (per-material detail); style6 Z3: 4th = tile mask
    if (S.editPend && S.editPend.rec === b) S.editPend = null;
    if (S.edit && S.edit.rec === b) { S.edit.orig = b.mask; if (m.by !== S.id) S.edit.cut = b.mask; }
  } else if (b.kind === 'ramp') {
    b.dir = m.dir | 0;
    b.mesh.rotation.y = RAMP_YAW[b.dir];
  }
  if (b.mesh.position.distanceTo(camera.position) < 40) { sfx.edit(); V.fx.sparks(b.mesh.position, 0x7fdcff, 8); }
});
socket.on('unbuild', (m) => {
  const b = S.builds.get(m.key);
  if (b) {
    V.fx.sparks(b.mesh.position, 0xc98a4b, 20);
    const d = b.mesh.position.distanceTo(camera.position);
    if (d < 45) sfx.breakImpact(b.mat, Math.max(0.25, 1 - d / 55)); // splinter / crumble / clang by material
  }
  removeBuild(m.key);
});

socket.on('chest', (m) => {
  const c = S.chests.get(m.id);
  if (c) { V.setChestOpen(c, true); V.fx.confetti(_a.copy(c.userData.wpos || c.position).add(_b.set(0, 1, 0)), 40); }
  if (m.by === S.id) { sfx.chime(); showToast(m.shield ? '+50 wood, ammo and +50 shield!' : '+50 wood and ammo!'); }
  if (m.arc) {
    if (m.by === S.id) {
      showBanner('BIRTHDAY GOLD!', 'You found the Arc Blaster. Check your hotbar.', 3500, '', 3); // style2V3: top tier is Birthday Gold now (was LEGENDARY!)
      sfx.fanfare();
      if (c) V.fx.confetti(_a.copy(c.userData.wpos || c.position).add(_b.set(0, 1, 0)), 120);
    } else {
      const pi = playerInfo(m.by);
      addFeed([[pi.name, pi.color], [' found a Birthday Gold Arc Blaster!']]);
    }
  }
});

socket.on('drop', onDrop);
function onDrop(m) {
  if (!S.world) return;
  const now = performance.now();
  if (!S.drop || !S.drop.mesh) {
    S.drop = { mesh: V.makeCake(S.models) };
    scene.add(S.drop.mesh);
  }
  Object.assign(S.drop, { state: m.state, x: m.x, z: m.z });
  if (m.state === 'incoming') {
    S.drop.landAt = now + (m.fall || 0) * 1000;
    showBanner('Supply drop incoming!', 'Hold E at the crate for full health, shield, the Crown and the Gold Blaster', 4000);
    sfx.chime();
  } else if (m.state === 'landed') {
    S.drop.landAt = now;
    V.fx.confetti(_a.set(m.x, 1.5, m.z), 120);
  } else if (m.state === 'claimed') {
    V.fx.confetti(_a.set(m.x, 1.5, m.z), 200);
    S.drop.mesh.removeFromParent();
    S.drop.mesh = null;
    showBanner(`${m.name} claimed the supply drop!`, 'They wear the Birthday Crown now', 3000);
    if (m.by === S.id) sfx.fanfare(); else sfx.chime();
    if (S.holdE) S.holdE = null;
  }
}

socket.on('end', (m) => {
  S.phase = 'ENDED';
  S.endInfo = m;
  S.endAt = performance.now() + (m.in || 10) * 1000;
  S.buildMode = null;
  S.using = null; S.emote = null;
  clearBus();
  const winner = m.winner ? S.players.get(m.winner) : null;
  if (winner) { winner.crown = true; V.fx.confetti(_a.copy(winner.cur.pos).add(_b.set(0, 2, 0)), 260); }
  clearParty(true);
  if (m.winner === S.id || (m.team && m.team === S.myTeam)) { sfx.victory(); if (m.winner === S.id) S.me.crown = true; } else if (S.me.inMatch) sfx.sting(); // full fanfare for the winner, a short sting for everybody else
  setTimeout(() => {
    if (!S.endInfo) return;
    if (document.pointerLockElement) document.exitPointerLock();
    $('pause').classList.add('hidden');
    $('clickToPlay').classList.add('hidden');
    $('endScreen').classList.remove('hidden');
    $('rematchBtn').disabled = false;
    $('rematchBtn').textContent = 'Instant rematch';
    renderEnd();
    musicTick(); // the theme comes back on the end screen
  }, 1600);
});
socket.on('rematchVotes', (m) => {
  if (!S.endInfo) return;
  const mine = m.votes.includes(S.id);
  $('rematchBtn').textContent = mine ? `Waiting… (${m.votes.length}/${m.need})` : `Instant rematch (${m.votes.length}/${m.need})`;
  $('rematchBtn').disabled = mine;
});
$('rematchBtn').onclick = () => { actx(); socket.emit('rematch', {}); };
socket.on('left', (m) => { removePlayer(m.id); if (S.spectating === m.id) S.spectating = nextSpectate(0); });

// style3W1: END-SCREEN PODIUM ART. The three podium heroes get their own, much bigger renders (front-on: winner 400 x 620, 2nd / 3rd 300 x 470) from ONE throw-away renderer per end screen
// (the lobby art kit is freed by then). Winner = the 'cheer' pose held at the frame with one fist up, 2nd / 3rd = their relaxed idle turned a little toward the winner. Cached per hero / style /
// colour / pose (renderEnd runs again on every lobby update). Returns { url, top } (top = % of the image height where the hat / hair ends: the crown sits there) or null (the caller falls back
// to the small lobby art).
const PODIUM_ART = new Map();
let podKit = null;
function podiumKitFree() { if (!podKit) return; try { podKit.r.dispose(); podKit.r.forceContextLoss(); } catch (e) { /* gone */ } podKit = null; }
// style4 X2: the end-screen art kit is built EARLY and kept (no throw-away WebGL context + shader compile at the moment the card appears, which cost ~100 ms): podiumPrebuild() runs from matchStart,
// renders the LOCAL hero's three podium images during the countdown / bus ride (nobody is on the ground yet) and warms the shaders; the other heroes are rendered on demand with the live kit.
// The kit is freed 20 s after its last use once no match is running.
let podFree = 0;
function podiumKitHold() {
  clearTimeout(podFree);
  podFree = setTimeout(function chk() { if (S.phase === 'COUNTDOWN' || S.phase === 'PLAYING') { podFree = setTimeout(chk, 15000); return; } podiumKitFree(); }, 20000);
  if (podFree && podFree.unref) podFree.unref();
}
function podiumPrebuild() {
  if (HERO_ART_FAILED || !S.models || typeof document === 'undefined') return;
  const jobs = [[true, 0.04, 500], [false, 0.36, 1100], [false, -0.36, 1700]];
  for (const [win, turn, at] of jobs) {
    const t = setTimeout(() => {
      if (!(S.phase === 'COUNTDOWN' || (S.phase === 'PLAYING' && S.me.aboard))) return; // never on the ground
      try { const pi = playerInfo(S.id); if (pi && pi.id === S.id) podiumArt(pi.char, pi.variant || 0, win, turn, pi.color); } catch (e) { /* the end screen renders it on demand */ }
    }, at);
    if (t && t.unref) t.unref();
  }
}
function podiumArt(charKey, variant, win, turn, color) {
  if (!HERO_KEYS.includes(charKey) || HERO_ART_FAILED) return null;
  const col = /^#[0-9a-f]{6}$/i.test(String(color || '')) ? color : '#ffffff', ck = [charKey, variant === 1 ? 1 : 0, win ? 'w' : 'o', Math.round(turn * 100), col].join('|');
  const hit = PODIUM_ART.get(ck); if (hit) return hit;
  let rig = null, out = null;
  try {
    const W = win ? 400 : 300, H = win ? 620 : 470;
    if (!podKit) {
      const canvas = document.createElement('canvas'), r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      r.setPixelRatio(1); r.setClearColor(0x000000, 0); r.toneMapping = THREE.NeutralToneMapping;
      const sc = new THREE.Scene();
      sc.add(new THREE.HemisphereLight(0xa8d0ff, 0xd9a672, 1.25));
      const key = new THREE.DirectionalLight(0xfff0d6, 2.7); key.position.set(-2.2, 3.6, 5); sc.add(key);
      const rim = new THREE.DirectionalLight(0xffd9a8, 1.2); rim.position.set(3.2, 2.5, -3.5); sc.add(rim);
      podKit = { canvas, r, scene: sc, cam: new THREE.PerspectiveCamera(24, 1, 0.1, 50), hp: new THREE.Vector3() };
    }
    const k = podKit;
    k.canvas.width = W; k.canvas.height = H; k.r.setSize(W, H, false); k.cam.aspect = W / H; k.cam.updateProjectionMatrix();
    rig = V.makeCharacter(S.models, charKey, col, { variant, anim: win ? 'cheer' : 'idle' });
    k.scene.add(rig.root);
    rig.t = 0; // the cheer pose peaks (left fist up, knees straight) at t = 0.5 s
    const st = { anim: win ? 'cheer' : 'idle', yaw: Math.PI + turn, pitch: 0, alive: true, crown: false, weapon: null };
    for (let i = 0; i < (win ? 15 : 40); i++) V.animateCharacter(rig, st, 1 / 30);
    if (rig.blob) rig.blob.visible = false; if (rig.contact) rig.contact.visible = false; // style5 Y3: the Ultra-Fast blob shadow (offset along the sun) stuck out left of the podium step as a dark sliver
    rig.root.updateMatrixWorld(true);
    rig.head.getWorldPosition(k.hp);
    const top = k.hp.y + (rig.headTop || 0.7), h = Math.max(win ? 2.45 : 2.15, top + (win ? 0.34 : 0.06)) * 1.05, /* a common frame height: the heroes keep their real relative sizes (only a tall toque / raised arm widens it) */ d = h / (2 * Math.tan(THREE.MathUtils.degToRad(12)));
    k.cam.position.set(0, h * 0.5, d); k.cam.lookAt(0, h * 0.5, 0); k.cam.updateMatrixWorld(true);
    const tp = new THREE.Vector3(k.hp.x, top, k.hp.z).project(k.cam);
    k.r.render(k.scene, k.cam);
    out = { url: k.canvas.toDataURL('image/png'), top: Math.max(0, Math.min(60, (1 - (tp.y * 0.5 + 0.5)) * 100)) };
    podiumKitHold();
  } catch (e) { console.warn('[podium] art render failed', e && e.message); out = null; }
  finally { if (rig) { try { V.disposeCharacter(rig); } catch (e) { /* gone */ } } }
  if (out) { if (PODIUM_ART.size > 30) PODIUM_ART.delete(PODIUM_ART.keys().next().value); PODIUM_ART.set(ck, out); }
  return out;
}

function renderEnd() {
  const m = S.endInfo;
  if (!m) return;
  const winner = m.stats.find(s => s.id === m.winner);
  { // style2V3: own winner treatment (replaces the slanted "#1 ... ROYALE!" ribbon): a gold crown over a bunting-edged plaque, "Birthday Champion", candle flames + confetti burst
    const et = $('endTitle'), mine = !!winner && winner.id === S.id;
    et.dataset.win = mine ? '1' : '0';
    et.textContent = '';
    if (winner) { const cr = document.createElement('i'); cr.className = 'crown'; et.appendChild(cr); }
    const tt = document.createElement('span'); tt.className = 'ttl';
    const teamNames = m.team && Array.isArray(m.names) && m.names.length ? m.names.join(' + ') : '';
    if (teamNames) et.dataset.win = m.team === S.myTeam ? '1' : '0';
    tt.textContent = teamNames ? 'Team victory!' : winner ? (mine ? 'Birthday Champion!' : `${winner.name} takes the crown!`) : (m.solo ? 'Test complete' : 'No winner');
    et.appendChild(tt);
  }
  $('endReason').textContent = m.team && Array.isArray(m.names) && m.names.length ? m.names.join(' + ') : m.reason || (winner ? 'Wearing the Birthday Crown' : '');
  const pod = $('podium');
  pod.textContent = '';
  const order = [m.stats[1], m.stats[0], m.stats[2]];
  const heights = [100, 140, 82]; // style3W1: a bigger podium (the winner's step is the tallest); the CSS sets the final heights on short windows
  const arts = order.map((s, i) => { if (!s) return null; const pi0 = playerInfo(s.id); return podiumArt(s.char || pi0.char, pi0.variant || 0, i === 1, i === 0 ? 0.36 : i === 2 ? -0.36 : 0.04, s.color); });
  order.forEach((s, i) => {
    if (!s) return;
    const st = document.createElement('div');
    st.className = 'step';
    st.style.height = heights[i] + 'px';
    st.style.background = s.color;
    st.style.color = '#1d1033';
    const pl = document.createElement('div'); pl.className = 'pl'; pl.textContent = s.place === 99 ? '-' : String(s.place);
    const who = document.createElement('div'); who.className = 'who'; who.textContent = s.name;
    const pInfo = playerInfo(s.id);
    st.append(pl, who);
    // the hero stands on its step: full-body art, bigger (and bouncing) for the winner
    const col = document.createElement('div'); col.className = 'podCol' + (i === 1 ? ' first' : '');
    const ck = s.char || pInfo.char, art = arts[i], fig = document.createElement('div'); fig.className = 'podFig';
    // style2V3 crown over the winner; style3W1: pinned to the top of the winner's hat / hair when the own render exists (else it stands above the small lobby art, as before)
    const cr = i === 1 ? document.createElement('i') : null;
    if (cr) { cr.className = 'podCrown' + (art ? ' on' : ''); if (art) cr.style.top = `calc(${art.top.toFixed(1)}% - 46px)`; }
    if (cr && !art) fig.appendChild(cr);
    if (art) { const im = document.createElement('img'); im.className = 'podHero'; im.alt = HERO_NAME[ck] || ''; im.src = art.url; fig.appendChild(im); } // style3W1: own front-on podium render
    else fig.appendChild(HERO_KEYS.includes(ck) ? heroImg(ck, pInfo.variant || 0, 'podHero', (im) => im.remove()) : portrait(ck, s.color, false, 0));
    if (cr && art) fig.appendChild(cr);
    col.append(fig, st);
    pod.appendChild(col);
  });
  $('endScreen').classList.toggle('few', m.stats.length <= 2); // style8 V3: bigger rows + tiles when the card would otherwise be mostly empty
  renderAwards(m.awards); // party awards above the stats table (nothing when the server sent none)
  const tb = $('stats').querySelector('tbody');
  tb.textContent = '';
  for (const s of m.stats) {
    const tr = document.createElement('tr');
    const info = playerInfo(s.id);
    [s.place === 99 ? '-' : s.place, s.name, s.kills, s.dmg, info.wins || 0].forEach((v, i) => {
      const td = document.createElement('td'); td.textContent = String(v);
      if (i === 1) { td.textContent = ''; td.className = 'who'; td.append(portrait(s.char || info.char, s.color, true, info.variant || 0)); const nm = document.createElement('span'); nm.textContent = s.name; nm.style.color = inkLight(s.color); td.appendChild(nm); }
      tr.appendChild(td);
    });
    if (s.id === S.id) tr.className = 'me';
    tb.appendChild(tr);
  }
  // CSS confetti rain on the victory screen (a bigger shower when you won) + one burst from the podium on entry (style2V3)
  const cf = $('confetti');
  cf.textContent = '';
  if (winner) for (let i = 0; i < 44; i++) {
    const b = document.createElement('i'); b.className = 'burst';
    const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 260;
    const sv = (k, v) => { if (b.style.setProperty) b.style.setProperty(k, v); else b.style[k] = v; }; // the Node fake DOM has a plain style object
    sv('--dx', Math.round(Math.cos(a) * d * 1.3) + 'px'); sv('--dy', Math.round(Math.sin(a) * d - 120) + 'px'); sv('--rot', Math.round(Math.random() * 720 - 360) + 'deg');
    b.style.background = ['#ffd23f', '#ff4f81', '#18d6c0', '#b062ff', '#ffffff', '#ff9a1f'][i % 6];
    b.style.width = (6 + Math.random() * 6).toFixed(1) + 'px'; b.style.height = (8 + Math.random() * 8).toFixed(1) + 'px';
    if (i % 3 === 0) b.style.borderRadius = '50%';
    cf.appendChild(b);
  }
  if (winner) {
    const n = winner.id === S.id ? 90 : 46, cols = ['#ffd23f', '#ff4f81', '#5fd0ff', '#7dff9f', '#ffffff', '#b062ff', '#ff9a1f'];
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i');
      c.style.left = (Math.random() * 100).toFixed(1) + '%';
      c.style.background = cols[i % cols.length];
      c.style.width = (6 + Math.random() * 7).toFixed(1) + 'px';
      c.style.height = (9 + Math.random() * 9).toFixed(1) + 'px';
      c.style.animationDuration = (3.2 + Math.random() * 3).toFixed(2) + 's, ' + (0.9 + Math.random() * 1.2).toFixed(2) + 's';
      c.style.animationDelay = (-Math.random() * 6).toFixed(2) + 's, ' + (-Math.random()).toFixed(2) + 's';
      if (i % 3 === 0) c.style.borderRadius = '50%';
      cf.appendChild(c);
    }
  }
}

// ------------------------------------------------------------------ match view
function enterMatchView(fresh) {
  S.view = 'match';
  setStageVisible(false);
  if (S.world && S.world.setLobbyStage) S.world.setLobbyStage(false);
  $('lobby').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('endScreen').classList.add('hidden');
  if (!S.locked && S.phase !== 'COUNTDOWN') $('clickToPlay').classList.remove('hidden'); // during the countdown the 'Match starting' overlay owns the screen
  if (!S.me.inMatch && !fresh) S.me.alive = false;
  ROAM.keys = {}; ROAM.drag = false; // pre-game roaming ends with the countdown
  updatePauseMenu();
}

// ---- countdown overlay: 'Match starting', big 5..1, who is in, and the arena map (the bus route too when the server sends it in matchStart)
const cdState = { n: -1, mapAt: 0 };
function buildCountdown(m) {
  const box = $('cdParty'); box.textContent = '';
  const ids = Object.keys(m.spawns || {});
  for (const id of ids) {
    const info = playerInfo(id);
    const chip = document.createElement('div'); chip.className = 'cdChip';
    const nm = document.createElement('span'); nm.textContent = info.name;
    chip.append(portrait(info.char, info.color, false, info.variant || 0), nm);
    box.appendChild(chip);
  }
  const nb = Array.isArray(m.bots) ? m.bots.length : 0;
  if (nb) { const more = document.createElement('div'); more.className = 'cdMore'; more.textContent = `+${nb} bot${nb > 1 ? 's' : ''}`; box.appendChild(more); }
  $('cdSub').textContent = m.solo ? 'Solo test mode: explore, loot, build. Esc, then End test.' : 'Outlast every party guest to claim the cake and the crown!';
  S.cdBus = m.bus && typeof m.bus.sx === 'number' ? { sx: m.bus.sx, sz: m.bus.sz, ex: m.bus.ex, ez: m.bus.ez, x: m.bus.sx, z: m.bus.sz } : null;
  $('cdCap').textContent = S.cdBus ? 'Party Blimp route' : 'The arena';
  cdState.n = -1; cdState.mapAt = 0;
}
function updateCountdown(now) {
  const on = S.view === 'match' && S.phase === 'COUNTDOWN' && !S.endInfo;
  const el = $('countdown');
  if (el.classList.contains('hidden') === on) el.classList.toggle('hidden', !on);
  if (!on) return;
  const n = Math.max(1, Math.ceil((S.t0Local - now) / 1000));
  if (n !== cdState.n) {
    cdState.n = n;
    const c = $('cdNum'); c.textContent = String(n);
    c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
  }
  if (now - cdState.mapAt > 400 && S.map) {
    cdState.mapAt = now;
    const mTiles = [];
    for (const tl of S.tiles.values()) if (tl.state !== 'drop') mTiles.push({ gx: tl.gx, gz: tl.gz, state: tl.state });
    V.drawMinimap($('cdMap').getContext('2d'), S.map, { tiles: mTiles, me: { x: S.me.pos.x, z: S.me.pos.z, yaw: S.me.yaw, color: S.profile.color }, storm: null, drop: null, bus: S.cdBus, chests: [], loot: [] });
  }
}
setInterval(() => updateCountdown(performance.now()), 100);

function onLocalDeath(m) {
  if (!S.me.alive && !m) return;
  S.me.alive = false;
  S.buildMode = null;
  S.holdE = null;
  S.using = null; S.emote = null;
  if (m) {
    if (m.w === 'void' && !m.by) showBanner('FELL INTO THE VOID', Number.isFinite(Number(m.left)) && m.left !== null ? `#${Number(m.left) + 1}` : '', 3500, '', 4);
    else {
      const killer = m.by ? m.bname : (m.w === 'storm' ? 'the Gloom' : m.w === 'void' ? 'the void' : 'the party');
      const kd = elimDist(m); // styleS3: how far the shooter was
      showBanner('Popped!', `by ${killer}${kd >= 0 ? ` · ${kd} m` : ''}${Number.isFinite(Number(m.left)) && m.left !== null ? ` · #${Number(m.left) + 1}` : ''}`, 3500, '', 4); // style2V3: own voice (was "Eliminated!")
    }
    S.spectating = m.by && m.by !== S.id ? m.by : nextSpectate(0);
  }
}
function aliveOthers() { return [...S.players.values()].filter(p => p.id !== S.id && p.alive).sort((a, b) => isMate(b) - isMate(a)).map(p => p.id); }
function nextSpectate(step) {
  const ids = aliveOthers();
  if (!ids.length) return null;
  const i = ids.indexOf(S.spectating);
  return ids[(i + step + ids.length) % ids.length] || ids[0];
}

// ------------------------------------------------------------------ input
canvas.addEventListener('click', () => requestLock());
$('clickToPlay').addEventListener('click', () => requestLock());
$('resumeBtn').onclick = () => requestLock();
$('pause').addEventListener('click', (e) => { if (e.target === $('pause')) requestLock(); }); // a click on the backdrop also resumes
$('endTestBtn').onclick = () => { socket.emit('endTest', {}); $('pause').classList.add('hidden'); };
// Movement never needs the pointer lock: WASD / Shift / Space work whether or not the mouse is captured (Chrome refuses a re-lock for
// about a second after Esc, and some players never click). The lock only adds mouse-look; unlocked, the right mouse button drags the view.
function lockFailed() {
  if (S.view !== 'match' || S.endInfo || S.locked) return;
  showToast('The browser needs a moment before it re-captures the mouse: click again, or hold the right mouse button to look around.');
}
function requestLock() {
  actx();
  if (S.view !== 'match' || S.endInfo) return;
  try {
    const r = canvas.requestPointerLock();
    if (r && r.catch) r.catch(() => lockFailed());
  } catch (e) { lockFailed(); }
}
document.addEventListener('pointerlockerror', () => lockFailed());
document.addEventListener('pointerlockchange', () => {
  S.locked = document.pointerLockElement === canvas;
  S.mouseDown = false; S.adsHeld = false; S.rmbLook = false; // held movement keys are kept: the player keeps running while the mouse is released
  if (S.locked) { $('clickToPlay').classList.add('hidden'); $('pause').classList.add('hidden'); try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) { /* ignore */ } }
  else if (S.view === 'match' && !S.endInfo) {
    if (S.bigMap) { toggleBigMap(false, true); $('clickToPlay').classList.remove('hidden'); } // styleS3: Esc with the full-screen map open closes the map only (the browser freed the mouse)
    else { $('pause').classList.remove('hidden'); $('clickToPlay').classList.add('hidden'); updatePauseMenu(); cancelHold(); }
  }
});
function updatePauseMenu() {
  $('endTestBtn').classList.toggle('hidden', !(S.solo && S.id === S.hostId && S.phase === 'PLAYING'));
}
document.addEventListener('mousemove', (e) => {
  if (S.bigMap) return; // styleS3: the full-screen map is open: the view stays put
  if (!S.locked) { // not captured: look only while the right button is held and dragged (movementX/Y work without the lock)
    if (!S.rmbLook) return;
    if (e.buttons !== undefined && !(e.buttons & 2)) { S.rmbLook = false; return; }
  }
  const sens = CAM.sens * (S.adsK > 0 ? Math.max(0.35, camera.fov / 70) : 1); // slower look while zoomed
  S.me.yaw -= e.movementX * sens;
  S.me.pitch = THREE.MathUtils.clamp(S.me.pitch - e.movementY * sens, -1.2, 1.05);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => { if (S.locked || S.view === 'match') e.preventDefault(); });
document.addEventListener('mousedown', (e) => {
  if (S.locked && e.button === 2) { if (S.edit) { setEditCut(0); return; } S.adsHeld = true; return; } // style6 Z3: right-click in edit mode clears the grid
  if (!S.locked && e.button === 2 && S.view === 'match' && e.target === canvas) { S.rmbLook = true; return; }
  if (!S.locked || e.button !== 0 || S.bigMap) return;
  S.mouseDown = true;
  if (!S.me.alive) { spectateStep(1); return; }
  if (S.me.aboard) return;
  if (S.edit) { editPress(); return; } // style6 Z3: clicks edit tiles, they never shoot or build
  if (S.buildMode) { placeBuild(); return; }
  if (S.pick) { S.swingQueued = true; return; }
  S.fireQueued = true;
});
document.addEventListener('mouseup', (e) => { if (e.button === 0) S.mouseDown = false; else if (e.button === 2) { S.adsHeld = false; S.rmbLook = false; } });
window.addEventListener('blur', () => { S.keys = {}; S.mouseDown = false; S.adsHeld = false; S.rmbLook = false; cancelHold(); });
document.addEventListener('keydown', (e) => {
  // keys work with or without the pointer lock (see requestLock); only text fields in the lobby keep their typing
  const tg = e.target, k = e.code;
  if (!k) return;
  if (k === 'F3') { e.preventDefault(); setDebug(!S.dbg); return; } // style2V3: debug read-outs on / off
  if (tg && tg.tagName && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT')) {
    if (S.view !== 'match') return;
    try { tg.blur(); } catch (er) { /* ignore */ }
  }
  const inMatch = S.view === 'match';
  if (inMatch && (k === 'Space' || k.startsWith('Arrow'))) e.preventDefault();
  if (S.keys[k]) return;
  S.keys[k] = true;
  if (!inMatch) return;
  if (k === 'KeyM') { toggleBigMap(); return; } // styleS3: full-screen map (works on the bus, in the air, on the ground and while spectating)
  if (k === 'Escape' && S.bigMap) { toggleBigMap(false); return; }
  if (S.bigMap) return; // hotkeys are inert while the map is open (movement keys still steer)
  if (!S.me.alive && S.phase === 'PLAYING') { // spectating: Right / Space = next player, Left = previous (left click also goes to the next)
    if (k === 'ArrowRight' || k === 'Space') spectateStep(1); else if (k === 'ArrowLeft') spectateStep(-1);
    return;
  }
  if (!S.me.alive || S.phase !== 'PLAYING') return;
  if (S.me.aboard) {
    if (k === 'Space') { socket.emit('jump', {}); doJump(); }
    return;
  }
  if (S.edit && editKey(k)) return; // style6 Z3: edit mode owns G / Esc / 1-3 / R
  if (S.emote && (k === 'KeyW' || k === 'KeyA' || k === 'KeyS' || k === 'KeyD' || k === 'Space' || k.startsWith('Arrow'))) endEmote();
  if (k === 'KeyZ') {
    S.buildMat = MAT_ORDER[(MAT_ORDER.indexOf(S.buildMat) + 1) % MAT_ORDER.length];
    showToast('Building with ' + S.buildMat.toUpperCase());
  } else if (k === 'Digit5') useItem('heal');
  else if (k === 'Digit6') useItem('shield');
  else if (k === 'KeyB') startEmote();
  else if (k === 'Digit1' || k === 'Digit2' || k === 'Digit3' || k === 'Digit4') selectSlot(Number(k.slice(-1)) - 1);
  else if (k === 'KeyX') { S.pick = true; S.buildMode = null; }
  else if (k === 'KeyQ') { S.buildMode = S.buildMode === 'wall' ? null : 'wall'; S.pick = false; }
  else if (k === 'KeyV') { S.buildMode = S.buildMode === 'ramp' ? null : 'ramp'; S.pick = false; }
  else if (k === 'KeyF') { S.buildMode = S.buildMode === 'pad' ? null : 'pad'; S.pick = false; }
  else if (k === 'KeyC') { S.buildMode = S.buildMode === 'floor' ? null : 'floor'; S.pick = false; }
  else if (k === 'KeyG') editBuildAtCrosshair();
  else if (k === 'KeyR') { cancelUse(); endEmote(); predictReload(); socket.emit('reload', {}); }
  else if (k === 'KeyE') startInteract();
});
const DOWN_BLOCKED = new Set(['Space', 'KeyE', 'KeyR', 'KeyQ', 'KeyV', 'KeyF', 'KeyC', 'KeyG', 'KeyX', 'KeyB', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']);

// ------------------------------------------------------------------ consumables, emote, damage arcs, storm warning
function cancelUse() {
  if (!S.using) return;
  socket.emit('cancelUse', {});
  S.using = null;
}
function useItem(kind) {
  const me = S.me;
  if (!S.inv || !me.alive || me.downed || me.aboard || S.phase !== 'PLAYING') return;
  const name = kind === 'heal' ? 'Patch Pack' : 'Fizz Can';
  if (S.using) {
    const same = S.using.kind === kind;
    cancelUse();
    if (same) { showToast(`${name} cancelled`); return; }
  }
  const n = kind === 'heal' ? (S.inv.heal | 0) : (S.inv.shield | 0);
  if (n <= 0) { showToast(kind === 'heal' ? 'No patch packs. Pick them up from the ground!' : 'No fizz cans. Pick them up from the ground!'); sfx.empty(); return; }
  if (kind === 'heal' ? me.hp >= 100 : me.sh >= 100) { showToast(kind === 'heal' ? 'Health is already full' : 'Shield is already full'); return; }
  endEmote();
  socket.emit('use', { kind });
}
function startEmote() {
  const me = S.me, k = S.keys;
  if (S.emote) { endEmote(); return; }
  if (!me.alive || me.aboard || me.sky || !me.onGround || S.phase !== 'PLAYING' || S.using) return;
  if (k.KeyW || k.KeyA || k.KeyS || k.KeyD || k.ArrowUp || k.ArrowDown || k.ArrowLeft || k.ArrowRight || k.Space) return;
  S.emote = { until: performance.now() + 4000 };
  S.buildMode = null;
  V.fx.confetti(_a.set(me.pos.x, me.pos.y + 1.3, me.pos.z), 28);
  sfx.pop();
}
function endEmote() { S.emote = null; }

// red arc around the crosshair pointing toward whoever shot you (angle is re-evaluated every frame so it follows your turning)
function addDmgDir(src) {
  const el = document.createElement('i');
  $('dmgDir').appendChild(el);
  S.dmgDirs.push({ el, x: Number(src[0]) || 0, z: Number(src[2]) || 0, until: performance.now() + 1200 });
  while (S.dmgDirs.length > 4) S.dmgDirs.shift().el.remove();
  updateDmgDirs(performance.now());
}
function updateDmgDirs(now) {
  if (!S.dmgDirs.length) return;
  const yaw = S.me.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  for (let i = S.dmgDirs.length - 1; i >= 0; i--) {
    const d = S.dmgDirs[i], left = d.until - now;
    if (left <= 0) { d.el.remove(); S.dmgDirs.splice(i, 1); continue; }
    const dx = d.x - S.me.pos.x, dz = d.z - S.me.pos.z;
    d.el.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz).toFixed(3)}rad)`;
    d.el.style.opacity = String(Math.min(1, left / 450));
  }
}
function stormWarn(title = 'The Gloom is closing in!', sub = 'Get inside the glowing circle') {
  showBanner(title, sub, 3500, 'storm', 3);
  const p = $('stormPulse');
  p.classList.remove('go'); void p.offsetWidth; p.classList.add('go');
  sfx.horn();
}
document.addEventListener('keyup', (e) => {
  S.keys[e.code] = false;
  if (e.code === 'Space') { S.spaceBlock = false; if (S.view === 'match' && e.preventDefault) e.preventDefault(); } // no stray click on a focused menu button
  if (e.code === 'KeyE') releaseHold();
  if (e.code === 'KeyG' && S.edit && performance.now() - S.edit.gDownAt > 380) confirmEdit(); // hold G, click the tiles, let go = confirm (a quick tap just opens the grid)
});

function selectSlot(i) {
  const wasOut = !!S.buildMode || S.pick;
  S.buildMode = null;
  if (!S.inv || !S.inv.slots[i]) { showToast('Empty slot'); return; }
  cancelUse(); endEmote();
  S.pick = false;
  const changed = S.slot !== i;
  if (changed || wasOut) {
    if (changed) cancelPredReload();
    S.slot = i;
    S.equipUntil = performance.now() + 160;
    sfx.equip();
    if (changed) socket.emit('slot', { slot: i });
  }
}

// landing feel: landing clip + dust; the Titan Knight lands with a confetti ground-pound
function onLanded(rig, pos, charKey, hard) {
  V.triggerAnim(rig, 'land');
  if (V.fx && V.fx.dust) V.fx.dust(new THREE.Vector3(pos.x, pos.y + 0.05, pos.z), hard ? 1 : 0.5);
  const near = pos.distanceTo(camera.position) < 30;
  if (charKey === 'knight' && hard) { V.fx.confetti(new THREE.Vector3(pos.x, pos.y + 0.3, pos.z), 70); if (near) sfx.pound(); }
  else if (hard && near) sfx.thud();
}

// ------------------------------------------------------------------ pickaxe harvesting
// Swing at the nearest tree / rock / scrap pile in front of you: +10 wood / +10 stone / +8 metal; aim at the glowing blue weak point for double.
// Same reach / height rules as the server (the server adds a little slack on top).
function nearestHarvest() {
  const me = S.me;
  if (!S.harvest.size) return null;
  const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  let best = null, bd = Infinity;
  for (const o of S.harvest.values()) {
    const H = HARV[o.kind];
    const dx = o.x - me.pos.x, dz = o.z - me.pos.z, d = Math.hypot(dx, dz);
    if (d > H.hw * o.s + 2.6 || d < 1e-3) continue;
    if (me.pos.y < -2.5 || me.pos.y > H.top * o.s + 1) continue; // tile ground is flat y = 0
    if ((dx * fx + dz * fz) / d < 0.25) continue; // must be roughly in front
    if (d < bd) { bd = d; best = { kind: o.kind, id: o.id, d, t: o }; }
  }
  return best;
}
function buildAtCrosshair(maxDist = 6.5, includePad = false) {
  if (!S.builds.size) return null;
  raycaster.setFromCamera(CENTER, camera);
  const chest = _a.copy(S.me.pos); chest.y += 1.2;
  const near = Math.max(0, chest.sub(raycaster.ray.origin).dot(raycaster.ray.direction));
  raycaster.near = near;
  raycaster.far = near + maxDist;
  const meshes = [];
  for (const b of S.builds.values()) if (b.mesh && (includePad || b.kind !== 'pad')) meshes.push(b.mesh);
  if (!meshes.length) { raycaster.near = 0; return null; }
  const hits = raycaster.intersectObjects(meshes, true);
  raycaster.near = 0;
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.buildKey && o.parent) o = o.parent;
    const key = o && o.userData.buildKey;
    const rec = key ? S.builds.get(key) : null;
    if (!rec) continue;
    if (Math.hypot(rec.mesh.position.x - S.me.pos.x, rec.mesh.position.z - S.me.pos.z) > 7.5 || Math.abs(rec.mesh.position.y - S.me.pos.y) > 6) continue;
    return { key, rec, point: h.point };
  }
  return null;
}
// ------------------------------------------------------------------ build editing (style6 Z3)
// G while looking at one of YOUR walls / floors opens a 3x3 tile grid over it: click (or hold and drag) the crosshair over tiles to cut them out / put them back; 1 / 2 / 3 = window / door / arch,
// R / Backspace / right-click clears; G (or releasing a held G) confirms -> 'editBuild' { key, mask }; Esc or another build key cancels. A ramp just turns a quarter (G, no grid).
const EDIT = { group: null, tiles: [], frames: [], mats: null, fmats: null, pop: null, popG: null, popT: [], frameGeo: new Map() };
// which tile of the piece the crosshair (screen centre) is on: 0..8 (row * 3 + col) or -1. The ray meets the piece's plane analytically (the piece itself may have holes).
function editPickTile(rec) {
  if (!rec) return -1;
  raycaster.setFromCamera(CENTER, camera);
  const o = raycaster.ray.origin, d = raycaster.ray.direction;
  let u, v, den, t;
  if (rec.kind === 'wall') {
    if (rec.d === 0) { den = d.z; if (Math.abs(den) < 1e-5) return -1; t = ((rec.gz + 1) * GRID - o.z) / den; u = (o.x + d.x * t - rec.gx * GRID) / GRID * 3; }
    else { den = d.x; if (Math.abs(den) < 1e-5) return -1; t = ((rec.gx + 1) * GRID - o.x) / den; u = (o.z + d.z * t - rec.gz * GRID) / GRID * 3; }
    v = (o.y + d.y * t - rec.base) / WALL_H * 3;
  } else if (rec.kind === 'floor') {
    den = d.y; if (Math.abs(den) < 1e-5) return -1; t = (rec.y - o.y) / den;
    u = (o.x + d.x * t - rec.gx * GRID) / GRID * 3; v = (o.z + d.z * t - rec.gz * GRID) / GRID * 3;
  } else return -1;
  if (!(t >= 0 && t <= 18)) return -1;
  const c = Math.floor(u), r = Math.floor(v);
  return c < 0 || c > 2 || r < 0 || r > 2 ? -1 : r * 3 + c;
}
// a rectangle OUTLINE (outer w x h, border t, in plane units): 8 triangles; cached per size (a wall tile and a floor tile differ)
function editFrameGeo(w, h, t = 0.07) {
  const key = w.toFixed(3) + 'x' + h.toFixed(3) + 'x' + t.toFixed(3), hit = EDIT.frameGeo.get(key); if (hit) return hit;
  const x0 = w / 2, y0 = h / 2, x1 = x0 - t, y1 = y0 - t;
  const P = [-x0, -y0, 0, x0, -y0, 0, x0, y0, 0, -x0, y0, 0, -x1, -y1, 0, x1, -y1, 0, x1, y1, 0, -x1, y1, 0];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  EDIT.frameGeo.set(key, g); return g;
}
function ensureEditOverlay() {
  if (EDIT.group) return;
  const mk = (color, op) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  // style7 W3 (review #10): every tile has a bright 2-3 px outline (gold = keep, white = under the crosshair, cyan = cut) and the cut tiles are filled with a clear, pulsing cyan; the kept tiles are nearly clear so the wall behind reads
  EDIT.mats = { idle: mk(0xfff6c8, 0.07), cut: mk(0x23d8ff, 0.62), hover: mk(0xffffff, 0.30), hoverCut: mk(0x9af0ff, 0.78) };
  EDIT.fmats = { idle: mk(0xffd24a, 0.95), cut: mk(0xffffff, 1), hover: mk(0xffffff, 1) };
  const g = new THREE.Group(), geo = new THREE.PlaneGeometry(1, 1);
  g.visible = false; g.renderOrder = 998;
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(geo, EDIT.mats.idle); m.renderOrder = 998; m.frustumCulled = false; g.add(m); EDIT.tiles.push(m);
    const fr = new THREE.Mesh(editFrameGeo(1, 1), EDIT.fmats.idle); fr.renderOrder = 999; fr.frustumCulled = false; g.add(fr); EDIT.frames.push(fr);
  }
  scene.add(g); EDIT.group = g;
  // the confirm pop: a second set of 9 fills + frames that bursts out of the confirmed cut tiles and fades (updateEdit)
  const pg = new THREE.Group(); pg.visible = false; pg.renderOrder = 1000;
  for (let i = 0; i < 9; i++) {
    const fm = new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
    const m = new THREE.Mesh(geo, fm); m.renderOrder = 1000; m.frustumCulled = false; pg.add(m);
    const fr = new THREE.Mesh(editFrameGeo(1, 1), fm.clone()); fr.material.color.set(0xffffff); fr.renderOrder = 1001; fr.frustumCulled = false; pg.add(fr);
    EDIT.popT.push({ m, fr });
  }
  scene.add(pg); EDIT.popG = pg;
}
// the grid sits 0.2 m in front of the piece on the player's side (walls) / 0.16 m above it (floors); tile i is at col i % 3, row floor(i / 3)
function layoutEditOverlay(rec) {
  const g = EDIT.group, tw = GRID / 3, th = rec.kind === 'wall' ? WALL_H / 3 : tw;
  if (rec.kind === 'wall') {
    const wx = rec.d === 0 ? (rec.gx + 0.5) * GRID : (rec.gx + 1) * GRID, wz = rec.d === 0 ? (rec.gz + 1) * GRID : (rec.gz + 0.5) * GRID;
    const side = rec.d === 0 ? (S.me.pos.z < wz ? -1 : 1) : (S.me.pos.x < wx ? -1 : 1);
    g.position.set(wx + (rec.d === 1 ? side * 0.2 : 0), rec.base + WALL_H / 2, wz + (rec.d === 0 ? side * 0.2 : 0));
    g.rotation.set(0, rec.d === 1 ? -Math.PI / 2 : 0, 0);
  } else {
    g.position.set((rec.gx + 0.5) * GRID, rec.y + 0.16, (rec.gz + 0.5) * GRID);
    g.rotation.set(-Math.PI / 2, 0, 0);
  }
  for (let i = 0; i < 9; i++) {
    const c = i % 3, r = (i / 3) | 0, m = EDIT.tiles[i];
    m.position.set((c - 1) * tw, rec.kind === 'wall' ? (r - 1) * th : -(r - 1) * th, 0);
    m.scale.set(tw - 0.1, th - 0.1, 1);
    const fr = EDIT.frames[i]; fr.position.copy(m.position); fr.position.z = 0.002; fr.geometry = editFrameGeo(tw - 0.06, th - 0.06, 0.07);
  }
}
function applyEditPreview(rec, mask) { if (rec && rec.mesh && V.getBuildGeo) rec.mesh.geometry = V.getBuildGeo(rec.kind, rec.edit | 0, rec.mat, mask); }
function enterEdit(rec) {
  S.buildMode = null; S.pick = false; S.mouseDown = false;
  S.edit = { rec, key: rec.key, orig: rec.mask | 0, cut: rec.mask | 0, hover: -1, paint: null, gDownAt: performance.now() };
  ensureEditOverlay(); layoutEditOverlay(rec); EDIT.group.visible = true;
  sfx.edit();
}
function closeEdit() { S.edit = null; if (EDIT.group) EDIT.group.visible = false; const t = $('editTag'); if (t) t.classList.add('hidden'); }
function cancelEdit() { const E = S.edit; if (!E) return; if (E.cut !== E.orig) applyEditPreview(E.rec, E.orig); closeEdit(); }
function setEditCut(mask) {
  const E = S.edit; if (!E || mask === E.cut) return;
  E.cut = mask; applyEditPreview(E.rec, mask); sfx.tile();
}
function confirmEdit() {
  const E = S.edit; if (!E) return;
  if (E.cut === EDIT_ALL) { showToast('Leave at least one tile (use the pickaxe to remove the piece)'); sfx.empty(); return; }
  if (E.cut !== E.orig) {
    socket.emit('editBuild', { key: E.key, mask: E.cut });
    S.editPend = { rec: E.rec, mask: E.cut, until: performance.now() + 900 }; // the preview stays until the server's buildEdit arrives; if it never does the piece goes back to what it was
    sfx.edit();
    if (V.fx && V.fx.sparks) V.fx.sparks(E.rec.mesh.position, 0x7fdcff, 6);
    startEditPop(E.rec, E.cut, E.orig);
  }
  closeEdit();
}
// style7 W3: confirm effect. The cut tiles flash white-cyan, grow and fade over 0.45 s with a sparkle burst from each tile; the frames of the new holes ring out. (the tiles that were already cut do not fire again)
function startEditPop(rec, mask, orig) {
  if (!EDIT.popG || !EDIT.group) return;
  const pg = EDIT.popG, g = EDIT.group;
  pg.position.copy(g.position); pg.rotation.copy(g.rotation); pg.updateMatrixWorld(true);
  const wp = new THREE.Vector3();
  for (let i = 0; i < 9; i++) {
    const T = EDIT.popT[i], src = EDIT.tiles[i], on = ((mask >> i) & 1) !== ((orig >> i) & 1);
    T.m.visible = T.fr.visible = on;
    if (!on) continue;
    T.m.position.copy(src.position); T.fr.position.copy(src.position); T.fr.position.z = 0.004; T.m.scale.copy(src.scale); T.fr.scale.set(1, 1, 1); T.fr.geometry = EDIT.frames[i].geometry;
    T.m.material.opacity = 0.85; T.fr.material.opacity = 1;
    if (V.fx && V.fx.sparks) { src.getWorldPosition(wp); V.fx.sparks(wp, ((mask >> i) & 1) ? 0x7fe9ff : 0xffe08a, 5); }
  }
  pg.visible = true; EDIT.pop = { t0: performance.now(), dur: 450 };
  if (V.fx && V.fx.ring) V.fx.ring(rec.mesh.position, 0x7fe9ff);
}
function updateEditPop(now) {
  const P = EDIT.pop; if (!P) return;
  const k = (now - P.t0) / P.dur;
  if (k >= 1) { EDIT.pop = null; EDIT.popG.visible = false; return; }
  const e = 1 - (1 - k) * (1 - k), sc = 1 + 0.55 * e;
  for (let i = 0; i < 9; i++) {
    const T = EDIT.popT[i]; if (!T.m.visible) continue;
    const src = EDIT.tiles[i];
    T.m.scale.set(src.scale.x * sc, src.scale.y * sc, 1); T.fr.scale.set(sc, sc, 1);
    T.m.material.opacity = 0.85 * (1 - k) * (1 - k); T.fr.material.opacity = 1 - k;
  }
}
function editPaint(i) { const E = S.edit; if (!E || i < 0) return; const bit = 1 << i; setEditCut(E.paint === 'cut' ? E.cut | bit : E.cut & ~bit); }
function editPress() { // left click in edit mode: the tile under the crosshair flips, and dragging keeps painting the same way
  const E = S.edit; if (!E) return;
  E.hover = editPickTile(E.rec);
  if (E.hover < 0) return;
  E.paint = (E.cut >> E.hover) & 1 ? 'keep' : 'cut';
  editPaint(E.hover);
}
// keys while editing; true = consumed
function editKey(k) {
  const E = S.edit; if (!E) return false;
  if (k === 'KeyG') { confirmEdit(); return true; }
  if (k === 'Escape') { cancelEdit(); return true; }
  if (k === 'Digit1' || k === 'Digit2' || k === 'Digit3') { const p = EDIT_PRESETS[k === 'Digit1' ? 'window' : k === 'Digit2' ? 'door' : 'arch']; setEditCut(E.cut === p ? 0 : p); return true; }
  if (k === 'KeyR' || k === 'Backspace') { setEditCut(0); return true; }
  if (k === 'Digit4' || k === 'Digit5' || k === 'Digit6' || k === 'KeyQ' || k === 'KeyV' || k === 'KeyC' || k === 'KeyF' || k === 'KeyX' || k === 'KeyB') cancelEdit(); // another tool: drop the edit, the key then does its normal job
  return false;
}
// the piece G would edit: the first build the crosshair ray touches, else (looking through a window / door hole, which the mesh ray misses) one of MY walls / floors whose plane the crosshair is on
function editableAtCrosshair() {
  const hit = buildAtCrosshair(6.5, false);
  if (hit) return hit.rec;
  let best = null, bd = 7.5;
  for (const r of S.builds.values()) {
    if ((r.kind !== 'wall' && r.kind !== 'floor') || (r.by && r.by !== S.id)) continue;
    const pm = r.mesh.position, d = Math.hypot(pm.x - S.me.pos.x, pm.z - S.me.pos.z);
    if (d >= bd || Math.abs(pm.y - S.me.pos.y) > 6.5) continue;
    if (editPickTile(r) >= 0) { best = r; bd = d; }
  }
  return best;
}
function editBuildAtCrosshair() { // the G key
  if (S.edit) { confirmEdit(); return; }
  if (!S.me.alive || S.me.downed || S.me.aboard || S.me.sky || S.phase !== 'PLAYING') return;
  const rec = editableAtCrosshair();
  if (!rec) { showToast('Aim at your own wall or floor to edit it'); return; }
  if (rec.by && rec.by !== S.id) { showToast('You can only edit your own builds'); sfx.empty(); return; }
  cancelUse(); endEmote();
  if (rec.kind === 'ramp') { socket.emit('editBuild', { key: rec.key }); return; }
  enterEdit(rec);
}
function updateEdit(now) { // every frame in a match
  updateEditPop(now);
  const P = S.editPend;
  if (P && now > P.until) { S.editPend = null; if (S.builds.get(P.rec.key) === P.rec && (P.rec.mask | 0) !== P.mask) applyEditPreview(P.rec, P.rec.mask | 0); }
  const E = S.edit;
  if (!E) return;
  const me = S.me, rec = E.rec, pm = rec.mesh.position;
  if (!me.alive || me.aboard || me.sky || S.phase !== 'PLAYING' || S.builds.get(E.key) !== rec || !S.locked || Math.hypot(pm.x - me.pos.x, pm.z - me.pos.z) > 8.5 || Math.abs(pm.y - me.pos.y) > 6.5) { cancelEdit(); return; }
  E.hover = editPickTile(rec);
  if (E.paint) { if (S.mouseDown) { if (E.hover >= 0) editPaint(E.hover); } else E.paint = null; }
  layoutEditOverlay(rec);
  const M = EDIT.mats;
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.008), FM = EDIT.fmats;
  M.cut.opacity = 0.5 + 0.2 * pulse; M.hoverCut.opacity = 0.7 + 0.15 * pulse; M.hover.opacity = 0.26 + 0.1 * pulse; FM.idle.opacity = 0.8 + 0.2 * pulse;
  for (let i = 0; i < 9; i++) {
    const cut = (E.cut >> i) & 1;
    EDIT.tiles[i].material = i === E.hover ? (cut ? M.hoverCut : M.hover) : cut ? M.cut : M.idle;
    EDIT.frames[i].material = i === E.hover ? FM.hover : cut ? FM.cut : FM.idle;
  }
  const tag = $('editTag');
  tag.classList.remove('hidden');
  const txt = 'EDIT ' + (rec.kind === 'wall' ? 'WALL' : 'FLOOR') + ' · click / drag tiles · 1 window · 2 door · 3 arch · R clear · G confirm · Esc cancel';
  if (tag.textContent !== txt) tag.textContent = txt;
}
S.editApi = { pick: editPickTile, setCut: setEditCut, confirm: confirmEdit, cancel: cancelEdit, press: editPress, maskRects, wallMaskBoxes, floorMaskBoxes, PRESETS: EDIT_PRESETS }; // test / QA handle
function trySwing(now, myRig) {
  const want = S.swingQueued || S.mouseDown;
  S.swingQueued = false;
  if (!want || !S.pick || !S.me.alive || S.me.downed || S.phase !== 'PLAYING' || S.me.sky || S.me.aboard) return;
  if (now - S.lastSwing < SWING_MS) return;
  S.lastSwing = now;
  S.chopUntil = now + 400;
  endEmote();
  V.triggerAnim(myRig, 'chop');
  sfx.swing();
  const bh = buildAtCrosshair(4.5, true);
  const best = nearestHarvest();
  if (bh && (!best || bh.point.distanceTo(S.me.pos) <= best.d + 0.6)) {
    cancelUse();
    socket.emit('harvest', { kind: 'build', id: bh.key, a: [round2(bh.point.x), round2(bh.point.y), round2(bh.point.z)] });
    return;
  }
  if (!best) return;
  cancelUse();
  socket.emit('harvest', { kind: best.kind, id: best.id, a: [round2(S.aimPoint.x), round2(S.aimPoint.y), round2(S.aimPoint.z)] });
}
socket.on('harvest', (m) => {
  const id = m.id != null ? m.id : m.i;
  const t = S.harvest.get(id);
  const kind = HARV[m.kind] ? m.kind : (t ? t.kind : 'tree');
  const H = HARV[kind];
  if (!t && !Array.isArray(m.weak)) return;
  const hit = S.weak && S.weak.kind === kind && S.weak.id === id ? new THREE.Vector3().fromArray(S.weak.pos)
    : t ? new THREE.Vector3(t.x, H.mid * (kind === 'tree' ? 1 : t.s), t.z) : new THREE.Vector3().fromArray(m.weak);
  const mi = MAT_INFO[m.mat] || MAT_INFO[H.mat];
  V.fx.sparks(hit, mi.spark, m.crit ? 22 : 12);
  if (V.fx && V.fx.chips) V.fx.chips(hit.clone(), MAT_INFO[m.mat] ? m.mat : H.mat);
  matNumber(_b.copy(hit).add(_c.set(0, 0.4, 0)), '+' + m.amt, mi.css);
  if (m.crit) { sfx.crit(); hitMarker(false); } else sfx.chop();
  if (!S.weakRing) { S.weakRing = V.makeWeakRing(); scene.add(S.weakRing); }
  S.weak = { kind, id, pos: m.weak, until: performance.now() + 8000 };
  S.weakRing.position.fromArray(m.weak);
  S.weakRing.visible = true;
});
function updateWeakRing(now) {
  if (!S.weakRing) return;
  const show = S.weak && now < S.weak.until && S.pick && S.me.alive && S.phase === 'PLAYING';
  S.weakRing.visible = !!show;
  if (show) { const s = 0.5 + Math.sin(now / 120) * 0.06; S.weakRing.scale.set(s, s, 1); }
}

// ------------------------------------------------------------------ interaction
function nearestChest() {
  let best = null, bd = 2.4;
  for (const [id, c] of S.chestPos) {
    const m = S.chests.get(id);
    if (!m || m.userData.open) continue;
    const d = Math.hypot(S.me.pos.x - c.x, S.me.pos.y - (c.y || 0), S.me.pos.z - c.z); // 3D: a roof-deck chest is not reachable from the street
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}
function nearDrop() {
  const d = S.drop;
  return d && d.state === 'landed' && Math.hypot(S.me.pos.x - d.x, S.me.pos.y - (d.y || 0), S.me.pos.z - d.z) <= 2.3;
}
function startInteract() {
  // priority: revive a teammate > cake hold > chest > ground loot
  const mate = nearDownedMate();
  if (mate) { S.revive = { id: mate.id }; socket.emit('interact', { id: 'rv:' + mate.id, hold: 'start' }); return; }
  if (nearDrop()) { S.holdE = { start: performance.now() }; socket.emit('interact', { id: 'drop', hold: 'start' }); return; }
  const c = nearestChest();
  if (c) { socket.emit('interact', { id: c }); return; }
  const it = nearestLoot();
  const now = performance.now();
  if (it && now - (S.lastPickup || 0) > 150) { S.lastPickup = now; socket.emit('pickup', { id: it.id }); }
}
function releaseHold() {
  endRevive();
  if (!S.holdE) return;
  socket.emit('interact', { id: 'drop', hold: 'end' });
  S.holdE = null;
}
function cancelHold() { if (S.holdE) { socket.emit('interact', { id: 'drop', hold: 'end' }); S.holdE = null; } }

// ------------------------------------------------------------------ building
// The level you build at = the highest level whose server rule holds ("feet y >= 3 * level - 0.8"): ground 0, a floor top / the end of a ramp = that level.
function buildLevel() { return Math.max(0, Math.min(MAX_LVL, Math.floor((S.me.pos.y + 0.8) / LEVEL_H))); }
function buildTarget() {
  const fx = -Math.sin(S.me.yaw), fz = -Math.cos(S.me.yaw);
  const p = S.me.pos;
  if (S.buildMode === 'pad') {
    const gx = Math.floor((p.x + fx * 3) / GRID), gz = Math.floor((p.z + fz * 3) / GRID);
    return { kind: 'pad', gx, gz, dir: 0, lvl: 0, y: 0, key: `${gx},${gz}|pad` };
  }
  const lvl = buildLevel();
  if (S.buildMode === 'ramp' || S.buildMode === 'floor') {
    // the cell in front (2.6 m ahead), at YOUR level: a floor next to the one you stand on, a ramp that continues from the end of the ramp you stand on.
    // A ramp rises away from you. If a floor is already in that cell the ghost steps one more cell ahead, so repeated clicks extend a platform.
    let gx = Math.floor((p.x + fx * 2.6) / GRID), gz = Math.floor((p.z + fz * 2.6) / GRID);
    const dir = Math.abs(fz) >= Math.abs(fx) ? (fz > 0 ? 0 : 2) : (fx > 0 ? 1 : 3);
    const kind = S.buildMode;
    if (kind === 'floor' && S.builds.has(`${gx},${gz}|floor@${lvl}`)) { gx += dir === 1 ? 1 : dir === 3 ? -1 : 0; gz += dir === 0 ? 1 : dir === 2 ? -1 : 0; }
    return { kind, gx, gz, dir: kind === 'ramp' ? dir : 0, lvl, y: lvlFloorY(lvl), key: `${gx},${gz}|${kind}@${lvl}` };
  }
  const tx = p.x + fx * 2, tz = p.z + fz * 2;
  let gx, gz, dir;
  if (Math.abs(fz) >= Math.abs(fx)) {
    gx = Math.floor(tx / GRID);
    if (fz > 0) { const k = Math.ceil((p.z + 1) / GRID); gz = k - 1; dir = 0; }
    else { const k = Math.floor((p.z - 1) / GRID); gz = k; dir = 2; }
  } else {
    gz = Math.floor(tz / GRID);
    if (fx > 0) { const k = Math.ceil((p.x + 1) / GRID); gx = k - 1; dir = 1; }
    else { const k = Math.floor((p.x - 1) / GRID); gx = k; dir = 3; }
  }
  const c = canonicalWall(gx, gz, dir);
  const base = lvlWallY(lvl);
  return { kind: 'wall', gx, gz, dir, c, lvl, base, y: base, key: `${c.gx},${c.gz},${c.d}@${lvl}` };
}
const BUILD_COST = { wall: 10, ramp: 10, pad: 20, floor: 10 };
const BUILD_NAME = { wall: 'Wall', ramp: 'Ramp', pad: 'Launch Pad', floor: 'Floor' };
function matPool(mat) {
  if (!S.inv) return 0;
  return mat === 'stone' ? (S.inv.stone || 0) : mat === 'metal' ? (S.inv.metal || 0) : (S.inv.mats || 0);
}
// the volume the server tests for overlaps (bb in server.js makePiece); one scratch array, nothing allocated per call
const _bb = [0, 0, 0, 0, 0, 0];
function buildVolume(t) {
  const b = _bb, x0 = t.gx * GRID, z0 = t.gz * GRID;
  if (t.kind === 'wall') { const w = wallBox(t.c.gx, t.c.gz, t.c.d, t.base); b[0] = w[0]; b[1] = w[1]; b[2] = w[2]; b[3] = w[3]; b[4] = w[4]; b[5] = w[5]; return b; }
  b[0] = x0; b[2] = z0; b[3] = x0 + GRID; b[5] = z0 + GRID;
  if (t.kind === 'ramp') { b[1] = t.y; b[4] = round2(t.y + LEVEL_H); }
  else if (t.kind === 'floor') { b[1] = round2(t.y - 0.2); b[4] = t.y; }
  else { b[1] = 0; b[4] = 0.3; } // launch pad
  return b;
}
// Would this build overlap a solid prop/house box or a body? Same rule as server.js buildBlocked (the ghost turns red, the server would refuse):
// static solids whose top is more than 0.35 m above the piece's base; other players always, your own body only for walls (0.4 m radius).
// Nothing else blocks: standing beside / in the doorway of your own build never prevents a wall one cell away.
function buildBlocked(t) {
  const bb = buildVolume(t), e = 0.02;
  const solids = solidsFor(bb[0] - e, bb[2] - e, bb[3] + e, bb[5] + e);
  if (solids) {
    for (let i = 0; i < solids.length; i++) {
      const a = solids[i];
      if (a[4] <= bb[1] + 0.35) continue;
      if (a[0] < bb[3] - e && a[3] > bb[0] + e && a[1] < bb[4] - e && a[4] > bb[1] + e && a[2] < bb[5] - e && a[5] > bb[2] + e) return true;
    }
  }
  const hit = (q, h) => q.x - h < bb[3] - e && q.x + h > bb[0] + e && q.y < bb[4] - e && q.y + 1.85 > bb[1] + e && q.z - h < bb[5] - e && q.z + h > bb[2] + e;
  if (t.kind === 'wall' && S.me.alive && S.me.inMatch && hit(S.me.pos, PR)) return true;
  for (const P of S.players.values()) if (P.id !== S.id && P.alive && P.cur && P.rig && P.rig.root.visible && hit(P.cur.pos, 0.45)) return true;
  return false;
}
const RAMP_DX = [0, 1, 0, -1], RAMP_DZ = [1, 0, -1, 0]; // ramp dir 0 +z, 1 +x, 2 -z, 3 -x
function hasFloorOrRamp(gx, gz, lvl) { return S.builds.has(`${gx},${gz}|floor@${lvl}`) || S.builds.has(`${gx},${gz}|ramp@${lvl}`); }
// is there a piece directly below (level - 1) that carries this one? (mirror of buildSupported in server.js)
function buildSupported(t) {
  const below = t.lvl - 1, B = S.builds;
  if (t.kind === 'wall') {
    const c = t.c;
    return B.has(`${c.gx},${c.gz},${c.d}@${below}`) || hasFloorOrRamp(c.gx, c.gz, below) || hasFloorOrRamp(c.d === 0 ? c.gx : c.gx + 1, c.d === 0 ? c.gz + 1 : c.gz, below);
  }
  const gx = t.gx, gz = t.gz;
  if (hasFloorOrRamp(gx, gz, below)) return true;
  if (B.has(`${gx},${gz},0@${below}`) || B.has(`${gx},${gz - 1},0@${below}`) || B.has(`${gx},${gz},1@${below}`) || B.has(`${gx - 1},${gz},1@${below}`)) return true;
  for (let k = 0; k < 4; k++) { const r = B.get(`${gx - RAMP_DX[k]},${gz - RAMP_DZ[k]}|ramp@${below}`); if (r && r.dir === k) return true; }
  return false;
}
// Why the server would refuse this placement (null = it would be built), in the server's order (buildAllowed): materials, reach, level support, tile (level 0 only), occupied, overlap.
function buildReason(t) {
  const me = S.me.pos;
  if (!S.inv || matPool(S.buildMat) < BUILD_COST[t.kind]) return 'mats';
  let cx, cz;
  if (t.kind === 'wall') { cx = t.c.d === 0 ? t.c.gx * GRID + GRID / 2 : (t.c.gx + 1) * GRID; cz = t.c.d === 0 ? (t.c.gz + 1) * GRID : t.c.gz * GRID + GRID / 2; }
  else { cx = t.gx * GRID + GRID / 2; cz = t.gz * GRID + GRID / 2; }
  if (Math.hypot(cx - me.x, cz - me.z) > BUILD_REACH || Math.abs((t.kind === 'pad' ? 0 : t.y) - me.y) > 6) return 'reach';
  if (t.lvl > 0 && me.y < LEVEL_H * t.lvl - 0.8 && !buildSupported(t)) return 'unsupported';
  const cell = t.kind === 'wall' ? t.c : t;
  if (t.lvl === 0 && !cellOnTile(cell.gx, cell.gz)) return 'tile'; // higher pieces may bridge the void
  if (S.builds.has(t.key) || S.builds.size >= 400) return 'occupied';
  if (buildBlocked(t)) return 'overlap';
  return null;
}
const REASON_TEXT = { reach: 'too far away', unsupported: 'stand higher first', tile: 'needs an arena tile', occupied: 'already built', overlap: 'something is in the way' };
function placeBuild() {
  if (S.me.aboard || S.me.downed) return;
  const t = buildTarget();
  const why = buildReason(t);
  if (why === null) {
    cancelUse(); endEmote();
    socket.emit('build', { kind: t.kind, gx: t.gx, gz: t.gz, dir: t.dir, mat: S.buildMat, lvl: t.lvl });
    // style6 Z3: the thud + a small dust puff happen at the click (where the ghost is), not when the server's echo comes back; the echo then skips its own sound
    S.predPlace = { key: t.key, at: performance.now() };
    sfx.buildImpact(S.buildMat, 0.85);
    const gp = ghost[t.kind] && ghost[t.kind].position;
    if (gp && V.fx && V.fx.dust) V.fx.dust(_a.set(gp.x, t.kind === 'wall' ? t.base : t.kind === 'pad' ? 0 : t.y, gp.z), 0.2);
    return;
  }
  if (why === 'occupied') return;
  const now = performance.now();
  if (why === 'mats') {
    if (!S.lastWoodToast || now - S.lastWoodToast > 1000) {
      S.lastWoodToast = now;
      showToast(`Not enough ${S.buildMat}! Swing the party mallet (X) at ${S.buildMat === 'stone' ? 'rocks' : S.buildMat === 'metal' ? 'scrap piles' : 'trees'} or open chests.`); sfx.empty();
    }
    return;
  }
  if (!S.lastTileToast || now - S.lastTileToast > 1200) {
    S.lastTileToast = now;
    showToast(why === 'tile' ? 'You can only build on arena tiles' : why === 'overlap' ? 'Something is in the way' : why === 'reach' ? 'Too far away to build there' : 'Stand higher to build there');
    sfx.empty();
  }
}
function updateGhost() {
  updateBuildPop(performance.now());
  ghost.wall.visible = ghost.pad.visible = ghost.ramp.visible = ghost.floor.visible = false;
  $('buildTag').classList.toggle('hidden', !S.buildMode);
  if (!S.buildMode || !S.me.alive || S.phase !== 'PLAYING' || S.me.aboard) { $('buildTag').classList.add('hidden'); $('buildLvl').classList.add('hidden'); return; }
  const t = buildTarget();
  const cost = BUILD_COST[t.kind];
  const why = buildReason(t);
  const ok = why === null;
  const nowG = performance.now(); // style6 Z3: the ghost snaps to its new cell at once and pops in (0.93 -> 1 over 90 ms) so every snap is felt
  if (S.ghostKey !== t.key) { S.ghostKey = t.key; S.ghostAt = nowG; }
  const gs = 0.93 + 0.07 * Math.min(1, (nowG - S.ghostAt) / 90);
  const mname = S.buildMat[0].toUpperCase() + S.buildMat.slice(1);
  $('buildTag').textContent = `${t.kind === 'pad' ? '' : mname + ' '}${BUILD_NAME[t.kind]} · ${cost} ${S.buildMat} · ` + (ok ? 'click to place' : why === 'mats' ? `not enough ${S.buildMat}` : REASON_TEXT[why]);
  $('buildLvl').textContent = t.kind === 'pad' ? 'Ground level' : `Level ${t.lvl}`;
  $('buildLvl').classList.remove('hidden');
  const col = ok ? 0x5cc8ff : 0xff4a4a; // realR3: clear blue = fits, red = blocked
  if (t.kind === 'ramp') {
    ghost.ramp.position.set(t.gx * GRID + GRID / 2, t.y, t.gz * GRID + GRID / 2);
    ghost.ramp.rotation.y = RAMP_YAW[t.dir];
    ghost.ramp.scale.setScalar(gs);
    ghost.ramp.material.color.set(col);
    ghost.ramp.visible = true;
  } else if (t.kind === 'floor') {
    ghost.floor.position.set(t.gx * GRID + GRID / 2, t.y - 0.1, t.gz * GRID + GRID / 2);
    ghost.floor.scale.setScalar(gs);
    ghost.floor.material.color.set(col);
    ghost.floor.visible = true;
  } else if (t.kind === 'wall') {
    const box = wallBox(t.c.gx, t.c.gz, t.c.d, t.base);
    ghost.wall.scale.set(gs, WALL_H / 3 * gs, gs);
    ghost.wall.position.set((box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2);
    ghost.wall.rotation.y = t.c.d === 1 ? Math.PI / 2 : 0;
    ghost.wall.material.color.set(col);
    ghost.wall.visible = true;
  } else {
    const gpx = t.gx * GRID + GRID / 2, gpz = t.gz * GRID + GRID / 2;
    ghost.pad.position.set(gpx, 0.02, gpz);
    ghost.pad.scale.setScalar(gs);
    ghost.pad.userData.disc.material.forEach(m => m.color.set(col));
    ghost.pad.visible = true;
  }
}

// ------------------------------------------------------------------ aim down sights
// ADS needs a gun in hand: alive, in the match, not aboard / skydiving, not building, no pickaxe.
function isAds() {
  const me = S.me;
  if (me.downed || !S.adsHeld || !me.alive || !me.inMatch || me.aboard || me.sky || S.phase !== 'PLAYING' || S.buildMode || S.pick || !S.inv) return false;
  return !!S.inv.slots[S.slot];
}
function adsWeapon() { return S.inv && S.inv.slots ? S.inv.slots[S.slot] : null; }

// ------------------------------------------------------------------ local movement
function stepLocal(dt) {
  const me = S.me;
  if (!me.inMatch || !me.alive || S.phase !== 'PLAYING') { me.vel.set(0, 0, 0); me.anim = me.alive ? 'aim' : 'dead'; S.stillT = 0; S.bloomKick = 0; S.corr = null; return; }
  if (me.aboard && !S.bus) { me.aboard = false; me.onGround = false; me.airT = 0; } // 'aboard' with no bus (lost phase message, reconnect): never freeze the player
  if (me.aboard) { // riding the blimp: no physics, just follow it
    const bp = busPos(performance.now());
    if (bp) me.pos.set(bp.x, bp.y - 1, bp.z);
    me.vel.set(0, 0, 0); me.anim = 'aim';
    return;
  }
  applyCorrection(me, dt);
  const k = S.keys;
  if (!k.Space) S.spaceBlock = false;
  const fwd = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
  const str = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
  const sy = Math.sin(me.yaw), cy = Math.cos(me.yaw);
  const gliding = me.glideT > 0 && !me.onGround && me.vel.y <= 0;
  const down = !!me.downed;
  const adsMul = !gliding && !me.sky && isAds() ? 0.65 : 1;
  const useMul = S.using && !me.sky ? 0.5 : 1; // medkit / shield potion in progress: half speed, no sprint
  if (S.emote && (performance.now() > S.emote.until || !me.onGround || me.sky || fwd !== 0 || str !== 0 || k.Space)) S.emote = null;
  const speed = down ? DOWN_SPEED : (gliding ? MOVE.glide : (k.ShiftLeft || k.ShiftRight) && fwd > 0 && !S.using ? MOVE.sprint : MOVE.walk) * adsMul * useMul;
  // forward = (-sin, -cos), right = (cos, -sin)
  let wx = -sy * fwd + cy * str, wz = -cy * fwd - sy * str;
  const wl = Math.hypot(wx, wz);
  if (wl > 0) { wx = wx / wl * speed; wz = wz / wl * speed; }
  if (me.sky) {
    // drop-in: steerable skydive, then the glider (Space, or automatically 40 m above the ground).
    // Velocities EASE toward their targets; near the ground the glider flares (slow, gentle touchdown).
    const h = me.pos.y - Math.max(0, groundAt(me.pos.x, me.pos.z, me.pos.y)); // over the void: height above y = 0 so the glider still deploys and flares
    const flare = me.sky === 'glide' && h < MOVE.flareH;
    const tgt = (me.sky === 'dive' ? MOVE.skySpeed : MOVE.gliderSpeed) * (flare ? 0.5 : 1);
    let sx = 0, sz = 0;
    if (wl > 0) { sx = wx / speed * tgt; sz = wz / speed * tgt; }
    else if (me.sky === 'glide') { sx = -sy * tgt * 0.5; sz = -cy * tgt * 0.5; }
    const a = Math.min(1, dt * 2.5);
    me.vel.x += (sx - me.vel.x) * a; me.vel.z += (sz - me.vel.z) * a;
    const vyT = me.sky === 'dive' ? MOVE.skyFall : (flare ? MOVE.flareFall : MOVE.gliderFall);
    const maxDv = MOVE.vAccel * dt;
    me.vel.y += Math.max(-maxDv, Math.min(maxDv, vyT - me.vel.y));
    me.skyH = h;
    const tap = k.Space && !S.spaceBlock; // one toggle per press: holding SPACE never flips it back and forth
    if (me.sky === 'dive' && (tap || h <= MOVE.deployAt)) { me.sky = 'glide'; sfx.glider(); if (tap) S.spaceBlock = true; }
    else if (me.sky === 'glide' && tap && h > MOVE.deployAt + 2) { me.sky = 'dive'; S.spaceBlock = true; } // close the glider: dive again
  } else {
    if (me.onGround) { me.vel.x = wx; me.vel.z = wz; }
    else {
      const a = Math.min(1, dt * (gliding ? 5 : 3));
      me.vel.x += (wx - me.vel.x) * a; me.vel.z += (wz - me.vel.z) * a;
    }
    if (k.Space && me.onGround && !down) { me.vel.y = MOVE.jump; me.onGround = false; }
    me.vel.y -= MOVE.gravity * dt;
    if (gliding && me.vel.y < MOVE.glideFall) me.vel.y = MOVE.glideFall;
    if (me.glideT > 0 && !me.onGround && me.vel.y <= 0) me.glideT -= dt;
  }

  if (S.grapple) stepGrapple(me, dt);

  // sub-stepped, swept collision: no sub-step moves more than 0.3 m on any axis (fall/glide/dive up to ~80 m/s, sprint into thin walls)
  const boxes = nearBoxes(me, dt);
  const nSub = Math.min(48, Math.max(1, Math.ceil(Math.max(Math.abs(me.vel.x), Math.abs(me.vel.z), Math.abs(me.vel.y)) * dt / 0.3)));
  const hSub = dt / nSub;
  for (let i = 0; i < nSub; i++) physSub(me, hSub, boxes);
  if (me.pos.y > 139) { me.pos.y = 139; if (me.vel.y > 0) me.vel.y = 0; }

  // sprint state (FOV kick + footstep dust)
  { // r5 g2: sprint ends only after the conditions failed for 0.15 s (a corner slip / step-down / one-frame ground flip used to flick the FOV kick off and on again)
    const sprintKeys = (k.ShiftLeft || k.ShiftRight) && fwd > 0 && !S.using && !me.sky && !gliding && !down;
    if (sprintKeys && me.onGround && Math.hypot(me.vel.x, me.vel.z) > MOVE.walk * 1.1) { S.sprinting = true; S.sprintGrace = 0.15; }
    else { S.sprintGrace = sprintKeys ? Math.max(0, (S.sprintGrace || 0) - dt) : 0; if (S.sprintGrace <= 0) S.sprinting = false; }
  }
  if (S.sprinting) {
    S.sprintDust -= dt;
    if (S.sprintDust <= 0) { S.sprintDust = 0.26; if (V.fx && V.fx.dust) V.fx.dust(new THREE.Vector3(me.pos.x, me.pos.y + 0.05, me.pos.z), 0.25); }
  } else S.sprintDust = 0;
  if (me.onGround) { me.glideT = 0; me.sky = null; }
  if (!me.onGround) me.airT = (me.airT || 0) + dt;
  else { if ((me.airT || 0) > 0.35) S.landed = { hard: me.airT > 1.2 }; me.airT = 0; }

  // launch pads
  if (me.onGround) {
    for (const pad of S.pads) {
      if (Math.hypot(me.pos.x - pad.position.x, me.pos.z - pad.position.z) < 1.3 && me.pos.y < pad.position.y + 0.6) {
        me.vel.y = MOVE.padV; me.onGround = false; me.glideT = MOVE.glideTime;
        V.bouncePad(pad); sfx.boing();
        break;
      }
    }
  }
  const movingNow = wl > 0 || !me.onGround || !!me.sky;
  S.stillT = movingNow ? 0 : Math.min(2, (S.stillT || 0) + dt);
  S.bloomKick = (S.bloomKick || 0) * Math.exp(-dt * 7);
  if (S.bloomKick < 1e-4) S.bloomKick = 0;
  // animation state
  if (me.sky) me.anim = me.sky === 'dive' ? 'sky' : 'glide';
  else if (!me.onGround) me.anim = (me.glideT > 0 && me.vel.y <= 0) ? 'glide' : me.vel.y > 0 ? 'jump' : 'fall';
  else if (wl > 0) me.anim = fwd < 0 ? 'back' : fwd === 0 ? (str < 0 ? 'strafeL' : 'strafeR') : (S.sprinting ? 'sprint' : 'run'); // style6 Z2: 'sprint' while Shift-sprinting (network anim index 13)
  else me.anim = 'aim';
  if (S.emote) me.anim = 'cheer';
}

// ---- solid-box physics (boxes are [x0,y0,z0,x1,y1,z1,owner]); the body is the box 2*PR x PH x 2*PR with feet at pos.y
const STEP_H = 0.45, CORNER_SLIP = 0.2; // auto-step ledges up to 0.45 m; slip past box corners that are clipped by up to 0.2 m
// boxes that can touch the body during this step (one pass, no allocation of the full list)
function nearBoxes(me, dt) {
  const p = me.pos, mx = Math.abs(me.vel.x) * dt + 1.5, mz = Math.abs(me.vel.z) * dt + 1.5, my = Math.abs(me.vel.y) * dt + 1.5;
  const x0 = p.x - PR - mx, x1 = p.x + PR + mx, z0 = p.z - PR - mz, z1 = p.z + PR + mz, y0 = p.y - my, y1 = p.y + PH + my;
  const out = [];
  const src = solidsFor(x0, z0, x1, z1) || [];
  for (let i = 0; i < src.length; i++) {
    const b = src[i];
    if (b[3] > x0 && b[0] < x1 && b[5] > z0 && b[2] < z1 && b[4] > y0 && b[1] < y1) out.push(b);
  }
  for (const bd of S.builds.values()) {
    if (bd.boxes) {
      for (let i = 0; i < bd.boxes.length; i++) {
        const b = bd.boxes[i];
        if (b[3] > x0 && b[0] < x1 && b[5] > z0 && b[2] < z1 && b[4] > y0 && b[1] < y1) out.push(b);
      }
    } else if (bd.box) {
      const b = bd.box;
      if (b[3] > x0 && b[0] < x1 && b[5] > z0 && b[2] < z1 && b[4] > y0 && b[1] < y1) out.push(b);
    }
  }
  return out;
}
function bodyOverlaps(p, b) {
  return !(p.x + PR <= b[0] || p.x - PR >= b[3] || p.z + PR <= b[2] || p.z - PR >= b[5] || p.y + PH <= b[1] || p.y >= b[4]);
}
// highest box top under the feet within maxDrop below them (or -Infinity)
function boxFloor(p, boxes, maxDrop) {
  let best = -Infinity;
  for (const b of boxes) {
    if (p.x + PR <= b[0] || p.x - PR >= b[3] || p.z + PR <= b[2] || p.z - PR >= b[5]) continue;
    if (b[4] <= p.y + 0.001 && b[4] >= p.y - maxDrop && b[4] > best) best = b[4];
  }
  return best;
}
// safety net: never end a sub-step inside a box. Push out along the smallest axis; up when the body is mostly above the top.
function depenetrate(me, boxes) {
  const p = me.pos;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const b of boxes) {
      if (!bodyOverlaps(p, b)) continue;
      const up = b[4] - p.y, down = p.y + PH - b[1];
      const xl = p.x + PR - b[0], xr = b[3] - (p.x - PR), zl = p.z + PR - b[2], zr = b[5] - (p.z - PR);
      const mh = Math.min(xl, xr, zl, zr);
      if (up <= PH * 0.5 || up <= Math.min(mh, down)) { p.y = b[4]; if (me.vel.y < 0) me.vel.y = 0; me.onGround = true; }
      else if (down < mh) { p.y = b[1] - PH - 0.001; if (me.vel.y > 0) me.vel.y = 0; }
      else if (mh === xl) p.x = b[0] - PR - 0.001;
      else if (mh === xr) p.x = b[3] + PR + 0.001;
      else if (mh === zl) p.z = b[2] - PR - 0.001;
      else p.z = b[5] + PR + 0.001;
      moved = true;
    }
    if (!moved) break;
  }
}
// one physics sub-step (h <= ~0.3 m of travel per axis)
function physSub(me, h, boxes) {
  const p = me.pos;
  const wasGround = me.onGround;
  const yStart = p.y; me._snap = 0; // r5 g2: vertical snaps (ledge auto-step, step-down stick, ramp following) are reported to the camera through me.stepDy
  moveAxis(me, 'x', me.vel.x * h, boxes);
  moveAxis(me, 'z', me.vel.z * h, boxes);
  // SAME rule as the server ('move'): stay within 140 m (horizontally) of the circle centre; 138 here keeps a margin.
  const zc = S.storm || { x: 0, z: 0 };
  const zdx = p.x - zc.x, zdz = p.z - zc.z, zr = Math.hypot(zdx, zdz);
  if (zr > ARENA_CLAMP) { p.x = zc.x + zdx * ARENA_CLAMP / zr; p.z = zc.z + zdz * ARENA_CLAMP / zr; }
  me.onGround = false;
  moveAxis(me, 'y', me.vel.y * h, boxes);
  if (!me.onGround && wasGround && me.vel.y <= 0) { // walk off a low ledge / step down: stick to the box top below
    const f = boxFloor(p, boxes, STEP_H);
    if (f > -Infinity) { p.y = f; me.vel.y = 0; me.onGround = true; }
  }
  const gy = groundAt(p.x, p.z, p.y); // the tile (flat y = 0), a ramp you are on, or the void (-999)
  // (a body that already dropped >2.5 m below the tile edge does not get pulled back up onto it)
  if (p.y <= gy && p.y > gy - 2.5) { p.y = gy; me.vel.y = 0; me.onGround = true; }
  else if (wasGround && !me.onGround && me.vel.y <= 0 && p.y - gy < 0.6) {
    p.y = gy; me.vel.y = 0; me.onGround = true; // stick to the ground (ramp step-down)
  }
  depenetrate(me, boxes);
  me.stepDy += wasGround && me.onGround ? p.y - yStart : me._snap; // walking: every height change of the body is terrain following (smoothed by the camera); in the air only the auto-steps are
}
// swept axis move: crossing a box face in this move always stops at the face, however far the move; ledges <= STEP_H are stepped onto
function moveAxis(me, axis, delta, boxes) {
  if (delta === 0) return;
  const p = me.pos;
  const o = p[axis];
  p[axis] = o + delta;
  const canStep = me.onGround || me.vel.y > 0;
  for (const b of boxes) {
    if (axis === 'y') {
      if (p.x + PR <= b[0] || p.x - PR >= b[3] || p.z + PR <= b[2] || p.z - PR >= b[5]) continue;
      if (delta < 0) { if (o >= b[4] - 0.02 && p.y < b[4]) { p.y = b[4]; me.vel.y = 0; me.onGround = true; } }
      else if (o + PH <= b[1] + 0.02 && p.y + PH > b[1]) { p.y = b[1] - PH - 0.001; me.vel.y = 0; }
      continue;
    }
    if (p.y >= b[4] || p.y + PH <= b[1]) continue;
    const lo = axis === 'x' ? 0 : 2, hi = lo + 3, ol = axis === 'x' ? 2 : 0;
    const q = axis === 'x' ? p.z : p.x;
    if (q + PR <= b[ol] || q - PR >= b[ol + 3]) continue;
    let hit = false;
    if (delta > 0) hit = o + PR <= b[lo] + 0.001 && p[axis] + PR > b[lo];
    else hit = o - PR >= b[hi] - 0.001 && p[axis] - PR < b[hi];
    if (!hit) continue;
    const rise = b[4] - p.y;
    if (canStep && rise > 0 && rise <= STEP_H) { // auto-step the ledge if there is room on top
      const y0 = p.y;
      p.y = b[4];
      let free = true;
      for (const c of boxes) if (bodyOverlaps(p, c)) { free = false; break; }
      if (free) { me._snap = (me._snap || 0) + (b[4] - y0); continue; } // (the camera eases this step, see physSub / updateCamera)
      p.y = y0;
    }
    { // corner slip: the body only clips this box's corner by a few cm sideways -> nudge it clear and keep going instead of stopping dead (no snagging on corners)
      const la = axis === 'x' ? 'z' : 'x', l0 = p[la];
      const ovLo = l0 + PR - b[ol], ovHi = b[ol + 3] - (l0 - PR);
      let nudge = 0;
      if (ovLo > 0 && ovLo <= CORNER_SLIP && ovLo <= ovHi) nudge = -(ovLo + 0.002);
      else if (ovHi > 0 && ovHi <= CORNER_SLIP) nudge = ovHi + 0.002;
      // only when this axis is a main direction of travel and the nudge does not fight the sideways velocity (two faces of one corner must not push the body back and forth)
      const va = Math.abs(me.vel[axis]), vl = me.vel[la];
      if (nudge !== 0 && !(va >= 0.5 * Math.abs(vl) && (nudge * vl >= 0 || Math.abs(vl) <= 0.25 * va))) nudge = 0;
      if (nudge !== 0) {
        p[la] = l0 + nudge; // the nudged body must fit at the END of this move (so a seam between two abutting boxes is never "slipped" into the next box)
        let free = true;
        for (const c of boxes) if (bodyOverlaps(p, c)) { free = false; break; }
        if (free) continue;
        p[la] = l0;
      }
    }
    p[axis] = delta > 0 ? b[lo] - PR - 0.001 : b[hi] + PR + 0.001;
    me.vel[axis] = 0;
  }
}


const SENT = []; // the positions of the last ~2 s, for reconciling the server's corrections
function sentAt(t) {
  let best = null;
  for (const h of SENT) if (performance.now() - h.t < 2500 && (!best || Math.abs(h.t - t) < Math.abs(best.t - t))) best = h;
  return S.rtt ? best : null;
}
function sendMove(now) {
  if (!S.me.inMatch || !S.me.alive || S.me.aboard || S.phase !== 'PLAYING') { SENT.length = 0; return; }
  if (now - S.lastMoveSent < 50) return;
  S.lastMoveSent = now;
  const p = S.me.pos;
  SENT.push({ t: now, x: p.x, y: p.y, z: p.z });
  if (SENT.length > 40) SENT.shift();
  socket.volatile.emit('move', {
    p: [round2(p.x), round2(p.y), round2(p.z)], yaw: round2(S.me.yaw), pitch: round2(S.me.pitch),
    anim: Math.max(0, V.ANIMS.indexOf(S.me.anim)), slot: S.slot, pick: S.pick ? 1 : 0,
  });
}
const round2 = (v) => Math.round(v * 100) / 100;

// ------------------------------------------------------------------ remote interpolation
// Remote players are drawn from a buffer of server-stamped snapshots, a little in the past, so that network jitter never shows.
// The render clock `rt` is in SERVER time: it advances at real speed, is nudged (max 12 %) toward "now minus the delay" and never runs backwards.
// `off` = local ms minus server ms of the FASTEST delivery in the last 5-10 s (a two-bucket windowed minimum, so a route / clock change is learned within seconds).
// The delay is an adaptive jitter buffer: snapshot spacing + the 95th percentile of how late the last ~5 s of snapshots arrived (compared with the fastest one) + a small margin, 100..250 ms.
// A single spike therefore does not push everyone 250 ms into the past for seconds; a buffer that does run dry is bridged by at most EXTRAP_MS of dead reckoning (see updateRemotes).
// The lag compensation on the server assumes 100 ms, so the extra delay is added to the reported rtt.
const INTERP_MS = 100, INTERP_MAX = 250, EXTRAP_MS = 100, LATE_N = 100;
S.net = { off: null, offA: 0, offB: 0, offT: 0, newest: 0, stale: 0, delay: INTERP_MS, rt: 0, last: 0, gap: 50, late: [], lateI: 0 };
function netSample(m, now) {
  const st = typeof m.now === 'number' ? m.now : (typeof m.t === 'number' ? m.t : Date.now());
  const n = S.net, a = now - st;
  if (n.off === null) { n.offA = n.offB = a; n.offT = now; n.rt = 0; n.last = now; n.late.length = 0; n.lateI = 0; n.gap = 50; n.stale = 0; }
  else if (now - n.offT > 5000) { n.offB = n.offA; n.offA = a; n.offT = now; }
  else if (a < n.offA) n.offA = a;
  n.off = Math.min(n.offA, n.offB);
  if (st > n.newest) {
    const g = st - n.newest;
    if (n.newest && g < 300) n.gap += (g - n.gap) * 0.1; // 50 ms normally, 100 ms in the reduced tier
    n.newest = st;
  }
  n.late[n.lateI] = Math.min(400, Math.max(0, a - n.off)); n.lateI = (n.lateI + 1) % LATE_N;
  const sorted = n.late.slice().sort((x, y) => x - y);
  n.stale = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  return st;
}
function netRenderTime(now, dt) {
  const n = S.net;
  if (n.off === null) return -1;
  const target = Math.min(INTERP_MAX, Math.max(INTERP_MS, n.gap + n.stale + 15));
  n.delay += Math.max(-dt * 30, Math.min(dt * 100, target - n.delay)); // widen at most 100 ms/s (below what rt can follow), narrow slowly
  const want = now - n.off - n.delay;
  if (!n.rt || Math.abs(want - n.rt) > 600) n.rt = want; // first frame / long stall
  else {
    const el = Math.max(0, now - n.last);
    n.rt += el + Math.max(-0.12 * el, Math.min(0.12 * el, want - (n.rt + el)));
  }
  if (n.rt > n.newest + EXTRAP_MS) n.rt = n.newest + EXTRAP_MS; // a starved buffer: dead-reckon briefly, then freeze
  n.last = now;
  return n.rt;
}
// Visual error smoothing: when the path a player is drawn on changes under us (a dead-reckoned guess turns out wrong, late data lands), the difference is kept
// as an offset and bled away in ~0.2 s instead of popping. A real teleport (> 6 m) still snaps.
function smoothRemote(P, x, y, z, ex, dt) {
  let E = P.err;
  if (!E) E = P.err = { x: 0, y: 0, z: 0, px: x, py: y, pz: z, ex: false };
  const jx = x - E.px, jy = y - E.py, jz = z - E.pz, j = Math.hypot(jx, jy, jz);
  if (j > 6) E.x = E.y = E.z = 0;
  else if ((E.ex && !ex && j > 0.05) || j > 30 * dt + 0.6) { E.x -= jx; E.y -= jy; E.z -= jz; }
  E.px = x; E.py = y; E.pz = z; E.ex = ex;
  const k = Math.exp(-dt * 12);
  E.x *= k; E.y *= k; E.z *= k;
  P.cur.pos.set(x + E.x, y + E.y, z + E.z);
}
function lerpAngle(a, b, t) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
function updateRemotes(now, dt) {
  const rt = netRenderTime(now, dt);
  for (const P of S.players.values()) {
    if (P.id === S.id) continue;
    const b = P.buf;
    if (!b.length) { P.rig.root.visible = false; P.hitbox.visible = false; continue; }
    let a = b[0], c = null;
    for (let i = b.length - 1; i >= 0; i--) { if (b[i].t <= rt) { a = b[i]; c = b[i + 1] || null; break; } }
    const cur = P.cur;
    if (c) {
      const k = THREE.MathUtils.clamp((rt - a.t) / Math.max(1, c.t - a.t), 0, 1);
      smoothRemote(P, a.x + (c.x - a.x) * k, a.y + (c.y - a.y) * k, a.z + (c.z - a.z) * k, false, dt);
      cur.yaw = lerpAngle(a.yaw, c.yaw, k);
      cur.pitch = a.pitch + (c.pitch - a.pitch) * k;
    } else {
      // newest sample is older than the render time: carry the horizontal velocity on for at most EXTRAP_MS (never for the dead, the blimp or a teleport)
      let ex = 0, ez = 0, ey = 0, guess = false;
      const p = b.length > 1 && b[b.length - 1] === a ? b[b.length - 2] : null;
      const ahead = Math.min(EXTRAP_MS, rt - a.t);
      if (p && P.alive && !a.ab && ahead > 0) {
        const span = a.t - p.t;
        if (span > 1 && span < 250 && Math.hypot(a.x - p.x, a.z - p.z) / span < 0.025) {
          ex = (a.x - p.x) / span * ahead; ez = (a.z - p.z) / span * ahead; guess = ex !== 0 || ez !== 0;
          const an = V.ANIMS[a.anim];
          if (an === 'sky' || an === 'glide') ey = (a.y - p.y) / span * ahead;
        }
      }
      smoothRemote(P, a.x + ex, a.y + ey, a.z + ez, guess, dt);
      cur.yaw = a.yaw; cur.pitch = a.pitch;
    }
    cur.anim = V.ANIMS[a.anim] || 'aim';
    if (P.downed) cur.anim = c && Math.hypot(c.x - a.x, c.z - a.z) > 0.02 ? 'run' : 'idle';
    if (cur.anim === 'chop' && P.rig.swing <= 0) P.rig.swing = 1; // show remote pickaxe swings too
    if (AIR_ANIMS.has(cur.anim)) P.airT = (P.airT || 0) + dt;
    else { if ((P.airT || 0) > 0.35) onLanded(P.rig, cur.pos, P.char, P.airT > 1.2); P.airT = 0; }
    while (b.length > 2 && b[1].t < rt) b.shift();
    if (a.ab) { P.rig.root.visible = false; P.hitbox.visible = false; P.airT = 0; continue; } // riding the blimp
    P.rig.root.visible = true;
    P.rig.root.position.copy(cur.pos);
    P.hitbox.visible = P.alive;
    P.hitbox.scale.y = P.downed ? 0.5 : 1;
    P.hitbox.position.set(cur.pos.x, cur.pos.y + (P.downed ? 0.46 : 0.925), cur.pos.z);
    if (isMate(P)) P.hitbox.visible = false; // shots and aim pass through teammates (the server ignores friendly fire)
    const anim = S.phase === 'ENDED' && S.endInfo && S.endInfo.winner === P.id ? 'cheer' : cur.anim;
    V.animateCharacter(P.rig, {
      anim, yaw: cur.yaw, pitch: cur.pitch, alive: P.alive, crown: P.crown,
      weapon: anim === 'cheer' || P.downed ? null : (P.pick ? 'pick' : (P.wk || 'ar')), // dancing / cheering players put the weapon away
    }, dt);
    poseDowned(P.rig, P.downed);
  }
}

// ------------------------------------------------------------------ camera + aiming
function cameraTarget() {
  if (S.me.inMatch && S.me.alive) return { pos: S.me.pos, yaw: S.me.yaw, pitch: S.me.pitch, self: true };
  if (S.phase === 'ENDED' && S.endInfo && S.endInfo.winner) {
    const W = S.players.get(S.endInfo.winner);
    if (W) return { pos: W.id === S.id ? S.me.pos : W.cur.pos, yaw: S.me.yaw, pitch: S.me.pitch, self: true, orbit: true };
  }
  if (!S.spectating || !S.players.get(S.spectating) || !S.players.get(S.spectating).alive) S.spectating = nextSpectate(0);
  const P = S.spectating ? S.players.get(S.spectating) : null;
  if (P) return { pos: P.cur.pos, yaw: P.cur.yaw, pitch: P.cur.pitch, spect: P };
  return { pos: S.me.pos, yaw: S.me.yaw, pitch: S.me.pitch, self: true };
}

// camera vs solid boxes: first entry fraction (0..1) of segment A->B into any box inflated by pad (1 = free, 0 = A already inside)
// r5 g2: allocation-free (the old version built a closure + 4 arrays per box per call, three calls a frame)
function segBox1(b, ax, ay, az, dx, dy, dz, pad, best) {
  let t0 = 0, t1 = best, lo = b[0] - pad, hi = b[3] + pad, u, v, w;
  if (Math.abs(dx) < 1e-9) { if (ax < lo || ax > hi) return best; }
  else { u = (lo - ax) / dx; v = (hi - ax) / dx; if (u > v) { w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return best; }
  lo = b[1] - pad; hi = b[4] + pad;
  if (Math.abs(dy) < 1e-9) { if (ay < lo || ay > hi) return best; }
  else { u = (lo - ay) / dy; v = (hi - ay) / dy; if (u > v) { w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return best; }
  lo = b[2] - pad; hi = b[5] + pad;
  if (Math.abs(dz) < 1e-9) { if (az < lo || az > hi) return best; }
  else { u = (lo - az) / dz; v = (hi - az) / dz; if (u > v) { w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return best; }
  return t0 < best ? t0 : best;
}
// style5 Y2: the world has ~1200 solid boxes but every physics / camera query only touches the few around the player: a cached 80 x 80 m window (same box order) answers them; it is rebuilt when a query
// leaves it or the box list changed (tile added / dropped). Anything bigger than 40 m falls back to the full list.
const NSW = { src: null, len: -1, ver: -1, f: null, m: null, l: null, ok: false, cx: 0, cz: 0, list: [] }, NSW_H = 40;
function solidsFor(x0, z0, x1, z1) {
  const w = S.world, src = w && w.solidBoxes ? w.solidBoxes : null;
  if (!src) return null;
  const nL = src.length, bF = src[0], bM = src[nL >> 1], bL = src[nL - 1]; // (the key also covers lists that are cleared and refilled in place, as the collision tests do)
  if (NSW.src !== src || NSW.len !== nL || NSW.ver !== w.solidVer || NSW.f !== bF || NSW.m !== bM || NSW.l !== bL) { NSW.src = src; NSW.len = nL; NSW.ver = w.solidVer; NSW.f = bF; NSW.m = bM; NSW.l = bL; NSW.ok = false; }
  if (!NSW.ok || x0 < NSW.cx - NSW_H || x1 > NSW.cx + NSW_H || z0 < NSW.cz - NSW_H || z1 > NSW.cz + NSW_H) {
    if (x1 - x0 > 40 || z1 - z0 > 40) return src;
    NSW.cx = (x0 + x1) / 2; NSW.cz = (z0 + z1) / 2; NSW.ok = true; NSW.list.length = 0;
    const lo = NSW.cx - NSW_H, hi = NSW.cx + NSW_H, lz = NSW.cz - NSW_H, hz = NSW.cz + NSW_H;
    for (let i = 0; i < src.length; i++) { const b = src[i]; if (b[3] >= lo && b[0] <= hi && b[5] >= lz && b[2] <= hz) NSW.list.push(b); }
  }
  return NSW.list;
}
function segBoxHit(ax, ay, az, bx, by, bz, pad) {
  let best = 1;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const mnx = Math.min(ax, bx) - pad, mxx = Math.max(ax, bx) + pad, mny = Math.min(ay, by) - pad, mxy = Math.max(ay, by) + pad, mnz = Math.min(az, bz) - pad, mxz = Math.max(az, bz) + pad;
  const src = solidsFor(mnx, mnz, mxx, mxz);
  if (src) for (let i = 0; i < src.length; i++) {
    const b = src[i];
    if (b[3] < mnx || b[0] > mxx || b[4] < mny || b[1] > mxy || b[5] < mnz || b[2] > mxz) continue;
    best = segBox1(b, ax, ay, az, dx, dy, dz, pad, best);
  }
  for (const bd of S.builds.values()) {
    const bs = bd.boxes || (bd.box ? [bd.box] : null);
    if (!bs) continue;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (b[3] < mnx || b[0] > mxx || b[4] < mny || b[1] > mxy || b[5] < mnz || b[2] > mxz) continue;
      best = segBox1(b, ax, ay, az, dx, dy, dz, pad, best);
    }
  }
  return best;
}
function pointInSolid(x, y, z, pad) {
  const src = solidsFor(x - pad, z - pad, x + pad, z + pad);
  if (src) for (let i = 0; i < src.length; i++) { const b = src[i]; if (x > b[0] - pad && x < b[3] + pad && y > b[1] - pad && y < b[4] + pad && z > b[2] - pad && z < b[5] + pad) return true; }
  for (const bd of S.builds.values()) {
    const bs = bd.boxes || (bd.box ? [bd.box] : null);
    if (!bs) continue;
    for (let i = 0; i < bs.length; i++) { const b = bs[i]; if (x > b[0] - pad && x < b[3] + pad && y > b[1] - pad && y < b[4] + pad && z > b[2] - pad && z < b[5] + pad) return true; }
  }
  return false;
}
// the pieces of the camera ray that are NOT plain boxes: the flat tile ground and player-built ramps (a ramp has no box). The unit-box collider meshes duplicate
// solidBoxes one to one, so the old raycast over every collider mesh each frame (plus a slice() of the collider list) found nothing segBoxHit did not.
const _camRamps = [], _camRay = new THREE.Raycaster(), _camHits = [];
function camRayExtras(o, d, maxT) { // distance along d (unit) from o to the first ground-plane / ramp hit, or maxT
  let best = maxT;
  if (d.y < -1e-6 && o.y > 0) {
    const t = -o.y / d.y;
    if (t < best && groundY(o.x + d.x * t, o.z + d.z * t) > -900) best = t;
  }
  if (S.ramps.size) {
    _camRamps.length = 0;
    for (const r of S.ramps.values()) if (r.mesh) _camRamps.push(r.mesh);
    _camRay.set(o, d); _camRay.near = 0; _camRay.far = best;
    _camHits.length = 0;
    _camRay.intersectObjects(_camRamps, false, _camHits);
    if (_camHits.length && _camHits[0].distance < best) best = _camHits[0].distance;
  }
  return best;
}
// r5 g2 additions: dv/blockT (lens distance smoothing + hold), so/sov (shoulder offset), stepOff/stepV (ledge / ramp snaps of the body are eased, not followed 1:1), shk/shP1/shP2 (shake), inT (lens-in-solid timer)
const camState = { yaw: 0, pitch: 0, dist: CAM.dist, py: null, vy: 0, sm: false, px: null, pz: null, vx: 0, vz: 0, dv: 0, blockT: 0, so: null, sov: 0, stepOff: 0, stepV: 0, shk: 0, shP1: 0, shP2: 0, inT: 0 };
S.me.stepDy = 0; // vertical snaps of the body (auto-step, step-down stick, ramp following) accumulated by physSub, consumed by updateCamera
const _camEul = new THREE.Euler(), _camBack = new THREE.Vector3(), _cfChest = new THREE.Vector3();
// style5 Y3: tell the foliage / prop shaders where the hero's chest is in VIEW space (toy.js addCamFade): everything between the lens and the hero dithers out, and so does the hero when the lens is very close
function setCamFade(pos, on) {
  const v = CAMFADE.occ.value, W = S.world;
  if (!on || !pos) { v.w = 0; if (W && W.camFadeGate) W.camFadeGate(camera.position, 0, 0, 0, false); return; }
  if (W && W.camFadeGate) W.camFadeGate(camera.position, pos.x, pos.y + 1.15, pos.z, true); // perf-bisect: the tile content only draws with the fading program near trees (see visuals.js world.camFadeGate)
  _cfChest.set(pos.x, pos.y + 1.15, pos.z).applyMatrix4(camera.matrixWorldInverse);
  v.set(_cfChest.x, _cfChest.y, _cfChest.z, 1);
}
const _sunTarget = new THREE.Vector3();
// aboard: orbit the blimp with mouse look (~24 m out, aimed ~6 m above the gondola)
const BUS_CAM_YAW = 0.7, BUS_CAM_PITCH = -0.07; // style4 X3: start pose of the ride camera (40 degrees to the side, almost level)
const BUS_CAM_DIST = 18; // style5 Y3: was 24 m (the airship was 12 % of the frame on a pale sky): 18 m fills about 60 % of the frame height
function updateBusCamera() {
  const bp = busPos(performance.now());
  if (!bp) return false;
  const yaw = S.me.yaw, pitch = S.me.pitch;
  camState.yaw = yaw; camState.pitch = pitch;
  const dir = _a.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const tgt = _c.set(bp.x, bp.y + 6, bp.z);
  camera.position.copy(tgt).addScaledVector(dir, -BUS_CAM_DIST);
  const fb = segBoxHit(tgt.x, tgt.y, tgt.z, camera.position.x, camera.position.y, camera.position.z, 0.25);
  if (fb < 1) camera.position.copy(tgt).addScaledVector(dir, -BUS_CAM_DIST * Math.max(0, fb - 0.01));
  camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  camera.updateMatrixWorld();
  setCamFade(null, false); // aboard: the blimp is 24 m away, nothing to see through
  R.followSun(_sunTarget.set(bp.x, 0, bp.z));
  return true;
}
function updateCamera(dt) {
  if (S.me.aboard && S.me.alive && S.bus && updateBusCamera()) return;
  const t = cameraTarget();
  if (t.orbit) { S.me.yaw += dt * 0.25; t.yaw = S.me.yaw; t.pitch = -0.25; }
  if (t.spect) {
    camState.yaw = lerpAngle(camState.yaw, t.yaw, Math.min(1, dt * 10));
    camState.pitch += (t.pitch - camState.pitch) * Math.min(1, dt * 10);
  } else { camState.yaw = t.yaw + (S.recoilYaw || 0); camState.pitch = t.pitch + S.recoilPitch; }
  {
    const fade = Math.exp(-dt * 10), snap = 1 - Math.exp(-dt * 35);
    S.recoilT = (S.recoilT || 0) * fade; S.recoilYawT = (S.recoilYawT || 0) * fade;
    S.recoilPitch += (S.recoilT - S.recoilPitch) * snap;
    S.recoilYaw = (S.recoilYaw || 0) + (S.recoilYawT - (S.recoilYaw || 0)) * snap;
    S.punch = (S.punch || 0) * Math.exp(-dt * 14); if (S.punch < 0.01) S.punch = 0;
  }
  const yaw = camState.yaw, pitch = camState.pitch;
  const dir = _a.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const right = _b.set(Math.cos(yaw), 0, -Math.sin(yaw));
  S.downK += ((t.self && S.me.downed ? 1 : 0) - S.downK) * Math.min(1, dt * 6);
  const pivot = _c.copy(t.pos); pivot.y += CAM.height - S.downK * 0.75 - (t.self && !t.orbit ? S.skyK * 0.6 : 0); // clientB4: the pivot sinks a little with dive speed so the diver stays in frame
  if (t.self && !t.orbit) {
    // smoothed (critically damped) vertical follow during sky states and until it has settled after landing
    const tgtY = pivot.y;
    if (camState.py == null || Math.abs(camState.py - tgtY) > 40) { camState.py = tgtY; camState.vy = 0; camState.stepOff = 0; camState.stepV = 0; S.me.stepDy = 0; camState.so = null; }
    if (S.me.sky) camState.sm = true;
    const err = camState.py - tgtY;
    if (camState.sm) {
      // dive: ~1.2 m of lag at 14 m/s instead of ~2 m (clientB4). The smooth time itself eases between the states: switching it in one frame
      // (glide -> landed) changed the damping while the pivot was still sinking and kicked the camera by ~30 mm / frame^2.
      const wantST = S.me.sky === 'dive' ? 2 / 12 : S.me.sky ? 2 / 7 : 2 / 16;
      camState.stm = camState.stm == null ? wantST : camState.stm + (wantST - camState.stm) * Math.min(1, dt * 7);
      const r = smoothDamp(camState.py, tgtY, camState.vy, camState.stm, dt);
      camState.py = r.x; camState.vy = r.v;
      if (!S.me.sky && Math.abs(err) < 0.004 && Math.abs(camState.vy) < 0.05) camState.sm = false; // (was 0.02 / 0.2: a 20 mm step when the smoothing switched off)
    } else { camState.py = tgtY; camState.vy = 0; }
    pivot.y = camState.py;
    {
      // r5 g2: the body snaps up / down onto ledges (<= 0.45 m auto-step), steps down onto a box top and follows ramps; the camera keeps its old height and eases over ~0.07 s
      // (the offset is in metres of camera height relative to the body, so a jump or a fall is still followed 1:1)
      const sd = S.me.stepDy; S.me.stepDy = 0;
      camState.stepOff -= sd;
      const so = smoothDamp(camState.stepOff, 0, camState.stepV, 0.07, dt); camState.stepOff = so.x; camState.stepV = so.v;
      if (Math.abs(camState.stepOff) < 1e-5 && Math.abs(camState.stepV) < 1e-4) { camState.stepOff = 0; camState.stepV = 0; }
      pivot.y += camState.stepOff;
    }
    // horizontal critically damped follow (stiff, lag capped at 0.45 m); dropped if the lagging pivot would sit inside a solid
    {
      const rx = pivot.x, rz = pivot.z;
      if (camState.px == null || Math.hypot(camState.px - rx, camState.pz - rz) > 6) { camState.px = rx; camState.pz = rz; camState.vx = 0; camState.vz = 0; }
      // frame-rate independent critically damped smoothing (the old explicit spring went unstable below ~45 fps and shook the camera)
      // the smooth time eases between the sky (soft) and the ground (stiff) value, so the camera does not lurch when the hero plants his feet
      const wantH = S.me.sky ? 2 / 14 : 2 / 40; // ground: 0.05 s (sprint lag 8.5 x 0.05 = 0.43 m stays under the 0.45 m cap, so the cap never clips the smoothing at full speed)
      camState.sth = camState.sth == null ? wantH : camState.sth + (wantH - camState.sth) * Math.min(1, dt * 7);
      const st = camState.sth;
      const ax = smoothDamp(camState.px, rx, camState.vx, st, dt); camState.px = ax.x; camState.vx = ax.v;
      const az = smoothDamp(camState.pz, rz, camState.vz, st, dt); camState.pz = az.x; camState.vz = az.v;
      const lx = camState.px - rx, lz = camState.pz - rz, ll = Math.hypot(lx, lz);
      if (ll > 0.45) { camState.px = rx + lx / ll * 0.45; camState.pz = rz + lz / ll * 0.45; }
      if (pointInSolid(camState.px, pivot.y, camState.pz, 0.15)) { // the lagging pivot is inside a wall: close the lag by half per frame (was: snap to the body, a 0.4 m jump when running past a corner)
        camState.px = rx + (camState.px - rx) * 0.5; camState.pz = rz + (camState.pz - rz) * 0.5; camState.vx *= 0.5; camState.vz *= 0.5;
        if (Math.hypot(camState.px - rx, camState.pz - rz) < 0.02) { camState.px = rx; camState.pz = rz; camState.vx = 0; camState.vz = 0; }
      }
      pivot.x = camState.px; pivot.z = camState.pz;
    }
    if (S.dipT > 0) { S.dipT = Math.max(0, S.dipT - dt); const dk = Math.sin(Math.PI * (1 - S.dipT / 0.25)); pivot.y -= 0.15 * dk * dk; } // sin^2: zero slope at both ends (plain sin started with a 1.9 m/s velocity step = a visible camera kick)
  } else { camState.py = null; camState.px = null; }
  // ADS pulls the camera in and over the shoulder (ease factor adsK is 0 whenever ADS is not allowed)
  const adsK = t.self && !t.orbit ? S.adsK : 0;
  const camDist = CAM.dist + (2.4 - CAM.dist) * adsK + (t.self && !t.orbit ? S.skyK * 1.4 : 0); // the camera drops back a little with dive speed
  // the shoulder offset must not poke into a wall beside the player
  const sOff = CAM.shoulder + (0.6 - CAM.shoulder) * adsK;
  // r5 g2: EVERYTHING the collision decides is eased (the old code snapped the lens in by up to 3.6 m in ONE frame whenever a wall edge, a trunk or a pole crossed the view ray,
  // and let it out slowly again, so an edge that flickers on and off made a sawtooth). Shoulder offset and lens distance shrink in ~0.05 s, grow back slowly, and a block that just
  // ended is held for 0.3 s (hysteresis). A lens that is still inside a solid after 0.12 s is pulled back to the first face (safety net, never reached by a normal transit).
  const fs0 = segBoxHit(pivot.x, pivot.y, pivot.z, pivot.x + right.x * sOff, pivot.y, pivot.z + right.z * sOff, 0.2);
  const wantSo = fs0 < 1 ? sOff * Math.max(0, fs0 - 0.02) : sOff;
  if (camState.so == null) { camState.so = wantSo; camState.sov = 0; }
  else {
    const s0 = camState.so, r = smoothDamp(s0, wantSo, camState.sov, wantSo < s0 ? 0.05 : 0.22, dt);
    let ns = r.x, nv = r.v;
    if (ns > s0) { // growing back toward the shoulder (e.g. the body just walked past the end of a wall the lens is still running along): only while that does not push the view ray into something it did not hit before
      const f0 = segBoxHit(pivot.x + right.x * s0, pivot.y, pivot.z + right.z * s0, pivot.x + right.x * s0 - dir.x * camDist, pivot.y - dir.y * camDist, pivot.z + right.z * s0 - dir.z * camDist, 0.15);
      const f1 = segBoxHit(pivot.x + right.x * ns, pivot.y, pivot.z + right.z * ns, pivot.x + right.x * ns - dir.x * camDist, pivot.y - dir.y * camDist, pivot.z + right.z * ns - dir.z * camDist, 0.15);
      if (f1 < f0 - 0.01) { ns = s0; nv = 0; }
    }
    camState.so = ns; camState.sov = nv;
  }
  {
    const fs1 = segBoxHit(pivot.x, pivot.y, pivot.z, pivot.x + right.x * sOff, pivot.y, pivot.z + right.z * sOff, 0.06); // hard limit: the shoulder point itself must stay outside the wall
    const hardSo = fs1 < 1 ? sOff * Math.max(0, fs1 - 0.02) : sOff;
    if (camState.so > hardSo) { camState.so = hardSo; camState.sov = 0; }
  }
  const shoulder = _d.copy(pivot).addScaledVector(right, camState.so);
  // wanted lens distance: the flat ground / player ramps (camRayExtras) and every solid box (walls, roofs, props, stairs, builds) stop 0.25 m short
  let wantD = camDist;
  _camBack.copy(dir).negate();
  { const dg = camRayExtras(shoulder, _camBack, camDist + 0.3); if (dg < camDist + 0.3) wantD = Math.max(0.6, dg - 0.3); }
  let fbk = segBoxHit(shoulder.x, shoulder.y, shoulder.z, shoulder.x - dir.x * wantD, shoulder.y - dir.y * wantD, shoulder.z - dir.z * wantD, 0.25);
  // walking along a wall: the (already pressed-in) shoulder sits inside the 0.25 m margin of that wall, so the ray "starts inside" and used to pull the lens ALL the way in to the body.
  // Retry with thinner margins; only a box the ray really runs into pulls the lens in.
  if (fbk === 0) fbk = segBoxHit(shoulder.x, shoulder.y, shoulder.z, shoulder.x - dir.x * wantD, shoulder.y - dir.y * wantD, shoulder.z - dir.z * wantD, 0.1);
  if (fbk === 0) fbk = segBoxHit(shoulder.x, shoulder.y, shoulder.z, shoulder.x - dir.x * wantD, shoulder.y - dir.y * wantD, shoulder.z - dir.z * wantD, 0.03);
  if (fbk < 1) wantD = Math.max(0, wantD * fbk - 0.02);
  if (wantD < camDist - 0.01) camState.blockT = 0.3; else camState.blockT = Math.max(0, camState.blockT - dt);
  if (wantD < camState.dist) { // pull in: critically damped (0.08 s) with a speed cap of 16 m/s (a view ray that sweeps across a wall edge must not whip the lens; 3.6 m take ~0.25 s, the old code did it in one frame)
    const r = smoothDamp(camState.dist, wantD, camState.dv, 0.08, dt);
    const lo = camState.dist - 16 * dt;
    if (r.x < lo) { camState.dist = Math.max(wantD, lo); camState.dv = -16; } else { camState.dist = Math.max(wantD, r.x); camState.dv = r.v; }
  }
  else if (camState.blockT > 0) camState.dv = 0; // an obstacle was in the way a moment ago: stay pulled in
  else { const r = smoothDamp(camState.dist, wantD, camState.dv, 0.2, dt); camState.dist = r.x; camState.dv = r.v; }
  camera.position.copy(shoulder).addScaledVector(dir, -camState.dist);
  // safety net: a lens that STAYS inside a box (e.g. the pivot itself is close to a face) is pulled back to the first face, then walked toward the pivot
  if (pointInSolid(camera.position.x, camera.position.y, camera.position.z, 0.05)) {
    camState.inT += dt;
    if (camState.inT > 0.12) {
      const fh = segBoxHit(shoulder.x, shoulder.y, shoulder.z, camera.position.x, camera.position.y, camera.position.z, 0.05);
      if (fh < 1) { camState.dist = Math.max(0, camState.dist * fh - 0.02); camState.dv = 0; camera.position.copy(shoulder).addScaledVector(dir, -camState.dist); }
      for (let i = 0; i < 6 && pointInSolid(camera.position.x, camera.position.y, camera.position.z, 0.05); i++) camera.position.lerp(pivot, 0.5);
    }
  } else camState.inT = 0;
  // keep the lens above the tile floor, but never drag it back up when you are falling past the arena edge
  if (camera.position.y > -1 && groundY(camera.position.x, camera.position.z) > -900 && camera.position.y < 0.3) camera.position.y = 0.3;
  // shake (r5 g2): a smooth ~7 / ~10 Hz wobble in the lens plane that fades in over ~30 ms (was sin(frame * 1.7), ~16-22 Hz at 60 fps = aliased buzz with up to 0.15 m amplitude); none while ADS.
  // The amplitude follows S.shake (set by addShake, decays with exp(-9 t)); the phase runs on real time, so the look is the same at any frame rate.
  {
    const shaking = S.shake > 0.0015 && adsK < 0.02 && !t.orbit;
    camState.shk += ((shaking ? S.shake : 0) - camState.shk) * Math.min(1, dt * 35);
    if (camState.shk < 0.0002 && !shaking) camState.shk = 0;
    if (camState.shk > 0) {
      camState.shP1 += dt * 46; camState.shP2 += dt * 61;
      camera.position.addScaledVector(right, Math.sin(camState.shP1) * camState.shk).y += Math.sin(camState.shP2 + 1.7) * camState.shk;
    }
    if (S.shake > 0) S.shake = adsK >= 0.02 ? 0 : S.shake * Math.exp(-dt * 9);
  }
  camera.quaternion.setFromEuler(_camEul.set(pitch, yaw, 0, 'YXZ'));
  camera.updateMatrixWorld();
  setCamFade(t.pos, !S.me.sky || !t.self); // (while diving / gliding there is nothing between the lens and the hero)
  // keep the shadow box on the ground under the player (matters while skydiving 55 m up)
  R.followSun(_sunTarget.set(t.pos.x, 0, t.pos.z)); // tiles are flat at y = 0
}

// Ray from the exact screen centre (crosshair) into the world. Starts past the player so
// nothing between camera and character can steal the shot.
function computeAim() {
  raycaster.setFromCamera(CENTER, camera);
  const origin = raycaster.ray.origin.clone(), dir = raycaster.ray.direction.clone();
  const chest = _a.copy(S.me.pos); chest.y += 1.2;
  const near = Math.max(0, chest.sub(origin).dot(dir));
  const hit = castWorld(origin, dir, near, 250, true);
  if (hit) S.aimPoint.copy(hit.point);
  else S.aimPoint.copy(origin).addScaledVector(dir, 250);
  return S.aimPoint;
}

// ------------------------------------------------------------------ firing
const _spreadQ = new THREE.Quaternion();
function spreadDir(base, amount, out) {
  if (amount <= 0) return out.copy(base);
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * amount;
  const perp1 = _c.set(0, 1, 0).cross(base);
  if (perp1.lengthSq() < 1e-6) perp1.set(1, 0, 0);
  perp1.normalize();
  const perp2 = _d.copy(base).cross(perp1).normalize();
  return out.copy(base).addScaledVector(perp1, Math.cos(a) * r).addScaledVector(perp2, Math.sin(a) * r).normalize();
}

function traceLocal(origin, dir, range) {
  const hit = castWorld(origin, dir, 0, range, true);
  if (hit) return { point: hit.point, hit: hit.object };
  return { point: origin.clone().addScaledVector(dir, range), hit: null };
}

function computeSpread(now) {
  const wk = S.inv && S.inv.slots ? S.inv.slots[S.slot] : null;
  const W = wk ? WEAPON_INFO[wk] : null;
  if (!W || S.pick || S.buildMode || !S.me.alive || S.me.aboard || S.me.sky) { S.curSpread = 0.012; S.fsa = false; return 0.012; }
  const ads = isAds();
  const moving = (S.keys.KeyW || S.keys.KeyS || S.keys.KeyA || S.keys.KeyD || S.keys.ArrowUp || S.keys.ArrowDown || S.keys.ArrowLeft || S.keys.ArrowRight || !S.me.onGround);
  const fsa = !!(ads && !moving && S.stillT >= 0.32 && now - S.lastFireAt >= 360 && wk !== 'sg');
  let sp = W.spread * (ads ? 0.35 : 1);
  if (fsa || wk === 'ribbon') sp = 0;
  else {
    if (moving && wk !== 'sniper') sp += W.spread * 0.45 + 0.005;
    sp += Math.min(0.045, (S.bloomKick || 0) * (ads ? 0.55 : 1));
  }
  S.curSpread = sp;
  S.fsa = fsa;
  return sp;
}
function tryFire(now, myRig) {
  if (!S.me.alive || S.me.downed || S.me.aboard || S.phase !== 'PLAYING' || S.buildMode || S.pick || !S.inv) return;
  const wk = S.inv.slots[S.slot];
  if (!wk) return;
  const W = WEAPON_INFO[wk];
  const wantFire = S.fireQueued || (W.auto && S.mouseDown);
  S.fireQueued = false;
  if (!wantFire) return;
  if (now < S.equipUntil) return;
  if (now - S.lastShot[S.slot] < 1000 / W.rate) return;
  if (S.inv.reloading >= 0) return;
  if (S.inv.mag[S.slot] <= 0) {
    S.lastShot[S.slot] = now;
    sfx.empty();
    if (S.inv.ammo[wk] > 0) { predictReload(); socket.emit('reload', {}); } else showToast('Out of ammo! Find a chest.');
    return;
  }
  let anchor = null;
  if (wk === 'ribbon') { // only spend a charge when there is something to hook on to (not a player, not thin air)
    const d = S.aimPoint.clone().sub(V.getMuzzle(myRig, new THREE.Vector3())).normalize();
    const res = traceLocal(V.getMuzzle(myRig, new THREE.Vector3()), d, W.range);
    if (res.hit && res.hit.parent !== hitboxGroup) anchor = res.point.clone();
    if (!anchor || S.me.sky) { S.lastShot[S.slot] = now; sfx.empty(); showToast('Nothing in reach to grab (30 m)'); return; }
  }
  S.lastShot[S.slot] = now;
  cancelUse(); endEmote();
  S.inv.mag[S.slot]--;
  PEND.push({ t: now, slot: S.slot, wk });
  // muzzle -> crosshair target
  const muzzle = V.getMuzzle(myRig, new THREE.Vector3());
  const base = S.aimPoint.clone().sub(muzzle);
  if (base.lengthSq() < 1e-4) base.set(-Math.sin(S.me.yaw), 0, -Math.cos(S.me.yaw));
  base.normalize();
  const dirs = [];
  const spread = computeSpread(now);
  for (let i = 0; i < W.pellets; i++) dirs.push(spreadDir(base, spread, new THREE.Vector3()));
  S.lastFireAt = now;
  S.bloomKick = Math.min(0.05, (S.bloomKick || 0) + (wk === 'smg' ? 0.006 : wk === 'sg' ? 0.016 : wk === 'arc' ? 0.003 : wk === 'sniper' || wk === 'popper' ? 0.012 : 0.009));
  computeSpread(now);
  let onTarget = false;
  for (const d of dirs) {
    const res = traceLocal(muzzle, d, W.range);
    if (res.hit && res.hit.parent === hitboxGroup) onTarget = true;
    if (wk === 'arc') {
      V.fx.lightning([muzzle.clone(), res.point.clone()]);
      if (Math.random() < 0.34) V.fx.zapSparks(res.point.clone());
    } else if (wk !== 'ribbon') V.fx.tracer(muzzle, res.point, W.tracer, wk === 'gold' ? 0.05 : wk === 'popper' ? 0.11 : 0.035);
    if (res.hit && wk !== 'arc' && wk !== 'popper' && wk !== 'ribbon') fxImpact(res.point, d, res.hit, wk === 'gold' ? 0xffd84a : 0xffe08a, W.pellets > 1 ? 3 : 8);
  }
  if (V.fx && V.fx.muzzle) V.fx.muzzle(muzzle.clone(), base.clone(), wk);
  const r = (v) => [round2(v.x), round2(v.y), round2(v.z)];
  const msg = { slot: S.slot, o: r(muzzle), d: dirs.length === 1 ? dirs[0].toArray().map(x => Math.round(x * 10000) / 10000) : base.toArray() };
  if (W.pellets > 1) msg.ds = dirs.map(v => v.toArray().map(x => Math.round(x * 10000) / 10000));
  socket.emit('shoot', msg);
  V.triggerAnim(myRig, 'shoot');
  (sfx[wk] || sfx.ar)(1);
  if (anchor) startGrapple(anchor, now);
  if (onTarget && wk !== 'ribbon') predictedHitMarker(); // instant feedback; the server's `dmg` (with the number and the sound) confirms it
  kickCamera(wk);
  if (S.inv.mag[S.slot] <= 0) predictReload(); // the server reloads an emptied magazine by itself
}
// camera recoil: [climb, sideways wander, FOV punch in degrees, shake]. The kick lands over ~2 frames and recovers back to where you were aiming.
const KICK = { popper: [0.045, 0.01, 2.0, 0.07], ribbon: [0.008, 0.002, 0.3, 0], pistol: [0.011, 0.004, 0.5, 0], ar: [0.009, 0.005, 0.45, 0], smg: [0.006, 0.006, 0.3, 0], sg: [0.042, 0.01, 1.8, 0.07], gold: [0.022, 0.006, 0.9, 0.03], sniper: [0.06, 0.008, 2.4, 0.08], arc: [0.003, 0.003, 0.2, 0] };
function kickCamera(wk) {
  const k = KICK[wk] || KICK.ar, m = isAds() ? 0.6 : 1;
  S.recoilT = Math.min(0.09, (S.recoilT || 0) + k[0] * m);
  S.recoilYawT = (S.recoilYawT || 0) * 0.5 + (Math.random() - 0.5) * 2 * k[1] * m;
  S.punch = Math.min(3, (S.punch || 0) + k[2] * m);
  if (k[3]) addShake(k[3]);
}

// ------------------------------------------------------------------ storm / drop visuals
function updateWorldState(now) {
  const st = S.storm;
  if (st && S.phase !== 'LOBBY' && st.r > 0.5) {
    stormMesh.visible = true;
    stormMesh.position.set(st.x, 28, st.z);
    stormMesh.scale.set(st.r, 1, st.r);
    const u = stormMesh.material && stormMesh.material.uniforms;
    if (u && u.t) u.t.value = now / 1000;
    if (stormMesh.userData && typeof stormMesh.userData.update === 'function') stormMesh.userData.update(now / 1000, st);
  } else stormMesh.visible = false;
  const d = S.drop;
  if (d && d.mesh) {
    const k = d.state === 'incoming' ? THREE.MathUtils.clamp((d.landAt - now) / 15000, 0, 1) : 0;
    d.mesh.position.set(d.x, k * 60, d.z);
    d.mesh.userData.balloons.visible = d.state === 'incoming';
    d.mesh.rotation.y += 0.004;
  }
}

// ------------------------------------------------------------------ HUD
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function setBar(id, v, max = 100) {
  const el = $(id);
  el.querySelector('i').style.width = Math.max(0, Math.min(100, v / max * 100)) + '%';
  el.querySelector('b').textContent = Math.round(v);
}
function updateHud(now, dt) {
  const me = S.me;
  const showVitals = me.inMatch && me.alive;
  $('vitals').style.visibility = showVitals ? 'visible' : 'hidden';
  $('hotbar').style.visibility = showVitals ? 'visible' : 'hidden';
  $('ammo').style.visibility = showVitals ? 'visible' : 'hidden';
  computeSpread(now);
  const ch = $('crosshair');
  ch.style.visibility = showVitals && !S.buildMode && !me.aboard && !S.scoped ? 'visible' : 'hidden';
  ch.classList.toggle('ads', S.adsK > 0.3);
  ch.classList.toggle('fsa', !!(S.fsa && showVitals && !S.pick));
  // (the crosshair size is the smoothed bloom value: updateR5 -> updateBloom writes it to the --ch CSS variable)
  if (S.lastElims !== S.elims) { S.lastElims = S.elims; $('elims').textContent = String(S.elims); } // realR3: icon + number
  netHudTick(now); // style6 N1: connection indicator (bars + ping + colour), top left
  animBar('hpBar', me.hp, dt); animBar('shBar', me.sh, dt);
  // consumable progress bar (follows the server's useStart duration; a stale use that never completed is dropped)
  if (S.using && now - S.using.start > S.using.ms + 1500) S.using = null;
  const showUse = !!S.using && showVitals && S.phase === 'PLAYING';
  $('useBar').classList.toggle('hidden', !showUse);
  if (showUse) {
    const heal = S.using.kind === 'heal';
    const lab = heal ? 'Using Patch Pack...' : 'Using Fizz Can...';
    if ($('useLabel').textContent !== lab) $('useLabel').textContent = lab;
    $('useBar').classList.toggle('shield', !heal);
    $('useFill').style.width = Math.min(100, (now - S.using.start) / S.using.ms * 100).toFixed(1) + '%';
    if (now - (S.useFxT || 0) > 110 && V.fx) { S.useFxT = now; (heal ? V.fx.heal : V.fx.shield).call(V.fx, _a.set(me.pos.x, me.pos.y, me.pos.z)); } // realR3: green / blue particles while using
  }
  updateDmgDirs(now);
  // blimp prompt
  const onBus = me.aboard && me.alive && S.bus && S.phase === 'PLAYING';
  const inSky = !onBus && me.alive && me.sky && S.phase === 'PLAYING';
  $('busPrompt').classList.toggle('hidden', !onBus && !inSky);
  if (inSky) { // glider controls while dropping in: key cap, what it does, height, and a height bar
    const hh = Math.max(0, Math.round(me.skyH || 0)), auto = hh <= MOVE.deployAt + 2;
    if (me.sky === 'dive') setBusPrompt('SPACE', 'Open glider', `${hh} m up · it opens by itself at ${MOVE.deployAt} m`, hh / 150);
    else if (!auto) setBusPrompt('SPACE', 'Close glider', `${hh} m up · closing it dives faster`, hh / 150);
    else if (hh < MOVE.flareH) setBusPrompt('', 'Flare!', 'Touching down softly', hh / 150);
    else setBusPrompt('', 'Glider open', `${hh} m to the ground · steer with WASD`, hh / 150);
  }
  if (onBus) {
    const left = Math.max(0, S.bus.dur - (now - S.bus.t0Local)), secs = Math.ceil(left / 1000);
    setBusPrompt('SPACE', 'Jump!', `The Party Blimp leaves the arena in ${secs} s · ${S.locked ? 'look around with the mouse' : 'click to look around'}`, left / S.bus.dur);
  }
  updateCentre(); // style2V3: one centre message at a time
  if (S.inv) {
    $('matWood').textContent = S.inv.mats; $('matStone').textContent = S.inv.stone || 0; $('matMetal').textContent = S.inv.metal || 0;
    $('matWood').classList.toggle('sel', S.buildMat === 'wood');
    $('matStone').classList.toggle('sel', S.buildMat === 'stone');
    $('matMetal').classList.toggle('sel', S.buildMat === 'metal');
    const nHeal = S.inv.heal | 0, nShield = S.inv.shield | 0;
    if (S.lastCons !== `${nHeal},${nShield}`) {
      S.lastCons = `${nHeal},${nShield}`;
      $('consHeal').querySelector('b').textContent = nHeal; $('consHeal').classList.toggle('zero', nHeal === 0);
      $('consShield').querySelector('b').textContent = nShield; $('consShield').classList.toggle('zero', nShield === 0);
    }
    $('consHeal').classList.toggle('using', !!S.using && S.using.kind === 'heal');
    $('consShield').classList.toggle('using', !!S.using && S.using.kind === 'shield');
    const wk = S.inv.slots[S.slot];
    const slotKey = `${S.inv.slots.join(',')}|${(S.inv.rar || []).join(',')}|${S.inv.mag.join(',')}`;
    const slotsChanged = slotKey !== S.lastHudSlots;
    S.lastHudSlots = slotKey;
    for (const el of document.querySelectorAll('#hotbar .slot')) {
      if (el.dataset.slot !== undefined) {
        const i = Number(el.dataset.slot);
        el.classList.toggle('on', !S.buildMode && !S.pick && i === S.slot);
        el.classList.toggle('empty', !S.inv.slots[i]);
        if (slotsChanged) {
          const w = S.inv.slots[i];
          el.querySelector('.n').textContent = w ? weaponName(w) : 'Empty';
          el.querySelector('.mag').textContent = w ? String(S.inv.mag[i]) : '';
          if (w) el.style.setProperty('--rc', rarOf(S.inv.rar ? S.inv.rar[i] : 0).color); else el.style.removeProperty('--rc');
          const gi = el.querySelector('img.gun'); // weapon art in the slot (the name stays as a caption; a missing image just stays hidden)
          if (gi) {
            if (w) { if (gi.dataset.k !== w) { gi.dataset.k = w; const u = gunArtSrc(w); if (u) { gi.src = u; gi.classList.remove('hidden'); } else gi.classList.add('hidden'); } el.classList.toggle('hasImg', !gi.classList.contains('hidden')); }
            else { gi.dataset.k = ''; gi.classList.add('hidden'); el.classList.remove('hasImg'); }
          }
        }
      } else if (el.dataset.pick !== undefined) el.classList.toggle('on', S.pick && !S.buildMode);
      else el.classList.toggle('on', S.buildMode === el.dataset.build);
    }
    if (S.pick) {
      // doubled only at the target that owns the weak point (the server checks the same target)
      const nh = nearestHarvest();
      const H = nh ? HARV[nh.kind] : HARV.tree;
      const atWeak = !!nh && !!S.weak && performance.now() < S.weak.until && S.weak.kind === nh.kind && S.weak.id === nh.id;
      $('wName').textContent = 'Party Mallet'; // style2V3: original harvesting tool (was the pickaxe)
      $('wName').style.color = '';
      $('magNum').textContent = '+' + (H.amt * (atWeak ? 2 : 1));
      $('resNum').textContent = H.mat;
    } else if (wk) {
      $('wName').textContent = weaponName(wk);
      $('wName').style.color = rarOf(S.inv.rar ? S.inv.rar[S.slot] : 0).color;
      $('magNum').textContent = S.inv.mag[S.slot];
      $('resNum').textContent = '/ ' + S.inv.ammo[wk];
    }
    $('reloadTag').textContent = S.pick ? 'Aim at the blue ring for +20' : S.inv.reloading >= 0 ? 'Reloading…' : (wk && S.inv.mag[S.slot] === 0 ? (S.inv.ammo[wk] > 0 ? 'Press R to reload' : 'No ammo') : '');
    const showReload = !S.pick && S.inv.reloading >= 0 && !!S.reloadTrack;
    $('reloadBar').classList.toggle('hidden', !showReload);
    if (showReload) {
      const rp = Math.max(0, Math.min(1, 1 - (S.reloadTrack.end - now) / Math.max(1, S.reloadTrack.dur)));
      $('reloadBar').querySelector('i').style.width = (rp * 100).toFixed(1) + '%';
    }
  }
  // storm info
  const st = S.storm;
  if (S.phase === 'COUNTDOWN') {
    const left = (S.t0Local - now) / 1000;
    $('stormInfo').textContent = `Starting in ${Math.max(0, Math.ceil(left))}`;
    $('stormInfo').classList.remove('urgent');
    const n = Math.ceil(left);
    if (n !== S.countdownBeep && n > 0 && n <= 5) { S.countdownBeep = n; sfx.beep(); } // the big number is drawn by the #countdown overlay
  } else if (st) {
    const left = S.stormEndsLocal ? (S.stormEndsLocal - now) / 1000 : -1;
    const el = $('stormInfo');
    // phases: 0 Grace / 2,4,6 Holding (the arena starts moving when the timer ends), 1,3,5 Arena moving, 7 Final circle, 8 Finished
    const ph = st.phase, waiting = ph === 0 || ph === 2 || ph === 4 || ph === 6;
    const label = stormLabel(st); // styleS3: same wording as the phase banners (Storm forms in / Storm shrinks in / Storm shrinking / Final circle)
    const timeTxt = S.stormEndsLocal ? ` ${fmtTime(Math.max(0, left))}` : '';
    const key = label + '|' + timeTxt;
    el.classList.toggle('urgent', S.phase === 'PLAYING' && left > 0 && left < 10);
    if (key !== S.lastStormKey) {
      S.lastStormKey = key;
      el.textContent = '';
      const b = document.createElement('b'); b.textContent = label;
      el.append(b, document.createTextNode(timeTxt));
    }
  } else { $('stormInfo').textContent = S.phase === 'ENDED' ? 'Match over' : ''; $('stormInfo').classList.remove('urgent'); $('reloadBar').classList.add('hidden'); }
  // style3W3: ONE storm chip. The green "Stay in the glow" chip stacked under the timer is gone (the element stays, hidden); outside the circle the timer chip itself turns red and
  // carries the hint (class `out`; the second line comes from CSS so the chip text the tests read is unchanged).
  const hint = $('zoneHint');
  if (hint.textContent !== '') hint.textContent = '';
  hint.classList.add('hidden');
  // falling into the void: red-blue vignette that deepens with the fall
  const falling = me.inMatch && me.alive && S.phase === 'PLAYING' && !me.aboard && !me.onGround && !me.sky && me.pos.y < -4 && S.voidT >= 0;
  const vf = $('voidFall');
  if (falling) {
    if (S.voidT === 0) { showBanner('FELL INTO THE VOID', '', 3000, '', 4); S.voidT = 1e-4; }
    S.voidT += dt;
    vf.style.opacity = String(Math.min(1, 0.25 + (-me.pos.y - 4) / 21));
  } else { S.voidT = 0; vf.style.opacity = '0'; }
  $('aliveInfo').textContent = `${S.alive}${S.solo ? ' · test' : ''}`; // realR3: icon + number
  // storm tint when outside
  let outside = false;
  if (st && me.alive && me.inMatch) outside = Math.hypot(me.pos.x - st.x, me.pos.z - st.z) > st.r;
  $('stormTint').style.opacity = outside ? '1' : '0';
  $('stormInfo').classList.toggle('out', outside && S.phase === 'PLAYING' && !me.aboard);
  // compass arrow toward the NEXT safe circle centre while outside the current one (relative to where the camera looks)
  const arrow = $('stormArrow');
  const showArrow = outside && st && st.nx != null && S.phase === 'PLAYING';
  arrow.classList.toggle('hidden', !showArrow);
  if (showArrow) {
    const yaw = me.yaw, dx = st.nx - me.pos.x, dz = st.nz - me.pos.z;
    const ang = Math.atan2(dx * Math.cos(yaw) + dz * -Math.sin(yaw), dx * -Math.sin(yaw) + dz * -Math.cos(yaw));
    $('stormArrowSvg').style.transform = `rotate(${ang.toFixed(3)}rad)`;
    const dist = Math.round(Math.hypot(dx, dz));
    if (dist !== S.lastArrowDist) { S.lastArrowDist = dist; $('stormArrowDist').textContent = `${dist} m`; }
  }
  if (S.predReload && now > S.predReload.until) cancelPredReload(); // the server never started it
  updateGunHud(now);
  S.hurtT = Math.max(0, S.hurtT - dt);
  $('vignette').style.opacity = S.hurtT > 0 ? '1' : '0';
  // low health (< 30): heartbeat vignette + soft thump at ~1.2 Hz
  const HB = 1 / 1.2;
  const lowHp = me.alive && me.inMatch && S.phase === 'PLAYING' && me.hp < 30;
  if (lowHp) {
    S.hbT += dt;
    if (S.hbT >= HB) { S.hbT %= HB; sfx.thump(); }
    const ph = S.hbT / HB;
    const beat = Math.exp(-Math.pow(ph / 0.12, 2)) + 0.55 * Math.exp(-Math.pow((ph - 0.28) / 0.1, 2));
    $('heartbeat').style.opacity = (0.1 + (0.4 + 0.3 * (1 - me.hp / 30)) * Math.min(1, beat)).toFixed(3);
  } else {
    S.hbT = HB;
    $('heartbeat').style.opacity = '0';
  }
  // interact prompt
  let prompt = '';
  let promptColor = '';
  let ring = false;
  let lootIt = null; // styleS3: the ground item under the pickup card
  if (me.alive && S.phase === 'PLAYING' && !me.aboard) {
    if (S.holdE) {
      const k = (now - S.holdE.start) / 2050;
      ring = true;
      $('ringArc').setAttribute('stroke-dashoffset', String(94.25 * (1 - Math.min(1, k))));
      prompt = 'Opening the supply drop…';
      if (!nearDrop()) cancelHold();
      else if (k >= 1) releaseHold();
    } else if (nearDownedMate()) prompt = `Hold E to revive ${nearDownedMate().name}`;
    else if (nearDrop()) prompt = 'Hold E to open the supply drop';
    else if (nearestChest()) prompt = 'Press E to open the chest';
    else {
      const it = nearestLoot();
      if (it) {
        prompt = `Press E to pick up ${lootLabel(it)}`; lootIt = it;
        if (it.k === 'weapon') promptColor = rarOf(it.rar).color;
      } else if (!me.sky) {
        const er = editableAtCrosshair();
        if (er) {
          const bk = er.kind;
          if (er.by && er.by !== S.id) prompt = ''; // style6 Z3: only your own pieces can be edited
          else prompt = S.edit ? '' : bk === 'ramp' ? 'Press G to turn the ramp' : `Press G to edit this ${bk} (cut a window, door or arch)`;
        }
      }
    }
  }
  if (S.revive || me.downed) { prompt = ''; lootIt = null; ring = false; }
  $('prompt').classList.toggle('hidden', !prompt);
  $('ring').classList.toggle('hidden', !ring);
  $('promptText').textContent = prompt;
  $('promptText').style.color = promptColor;
  pickupCard(lootIt);
  // (the spectator panel -- name, health + shield bars, weapon -- is updateSpectateHud, called from updateR5 at 10 Hz)
  // minimap @10 Hz
  if (now - S.lastMinimap > 100 && S.map) {
    S.lastMinimap = now;
    const t = cameraTarget();
    let busState = null;
    if (S.bus && now - S.bus.t0Local < S.bus.dur) {
      const bq = busPos(now);
      busState = { sx: S.bus.sx, sz: S.bus.sz, ex: S.bus.ex, ez: S.bus.ez, x: bq.x, z: bq.z };
    }
    // closed chests + landed loot within 45 m of the viewer (rarity colours / fixed colours for ammo, medkit, shield potion)
    const mChests = [], mLoot = [];
    for (const [cid, c] of S.chestPos) { const cm = S.chests.get(cid); if (cm && !cm.userData.open) mChests.push({ x: c.x, z: c.z }); }
    for (const L of S.loot.values()) {
      if (L.fly) continue;
      const it = L.item;
      if (Math.abs(it.x - t.pos.x) <= 45 && Math.abs(it.z - t.pos.z) <= 45 && Math.hypot(it.x - t.pos.x, it.z - t.pos.z) <= 45) mLoot.push({ x: it.x, z: it.z, color: lootColor(it) });
    }
    const mTiles = [];
    for (const tl of S.tiles.values()) if (tl.state !== 'drop') mTiles.push({ gx: tl.gx, gz: tl.gz, state: tl.state });
    const mPlaces = placeLabels(), mMates = mateDots();
    V.drawMinimap($('minimap').getContext('2d'), S.map, { places: mPlaces, mates: mMates,
      tiles: mTiles,
      me: { x: t.pos.x, z: t.pos.z, yaw: t.spect ? t.yaw : S.me.yaw, color: t.spect ? t.spect.color : S.profile.color },
      storm: st, drop: S.drop,
      bus: busState,
      chests: mChests, loot: mLoot,
    });
  }
}

// ------------------------------------------------------------------ r5: wheel weapon cycling, spectator panel, compass, killstreak callouts, crosshair bloom, footsteps, party awards
const cssVar = (el, k, v) => { if (el.style.setProperty) el.style.setProperty(k, v); else el.style[k] = v; };

// ---- mouse wheel: cycle the occupied weapon slots (0..3) and then the pickaxe, skipping empty slots; wheel down = next, up = previous
function wheelOrder() {
  const out = [];
  if (S.inv && S.inv.slots) for (let i = 0; i < 4; i++) if (S.inv.slots[i]) out.push(i);
  out.push('pick');
  return out;
}
function onWheel(e) {
  if (S.view !== 'match' || S.phase !== 'PLAYING' || !S.me.alive || S.me.aboard || !S.locked || !S.inv || S.bigMap) return; // not ours: the browser keeps the event
  const dy = e.deltaY;
  if (!(Math.abs(dy) >= 1)) return;
  if (e.preventDefault) e.preventDefault(); // the game consumes this turn of the wheel
  const now = performance.now();
  if (now - S.lastWheel < 60) return; // one step per 60 ms (a free-spinning wheel or a trackpad sends bursts)
  S.lastWheel = now;
  const order = wheelOrder(), n = order.length, cur = S.pick ? 'pick' : S.slot;
  let i = order.indexOf(cur);
  if (i < 0) i = dy > 0 ? -1 : 0; // the held slot is not in the list (building from an emptied slot): start at the first / last entry
  const to = order[(((i + (dy > 0 ? 1 : -1)) % n) + n) % n];
  if (to === cur && !S.buildMode) return; // nothing else to switch to
  if (to === 'pick') { cancelUse(); endEmote(); S.buildMode = null; S.pick = true; S.equipUntil = now + 160; sfx.equip(); }
  else selectSlot(to);
}
window.addEventListener('wheel', onWheel, { passive: false });

// ---- spectator panel + switching (Left / Right / Space / click)
function spectateStep(step) {
  const ids = aliveOthers();
  if (!ids.length) { S.spectating = null; return; }
  const i = ids.indexOf(S.spectating);
  S.spectating = i < 0 ? ids[step < 0 ? ids.length - 1 : 0] : ids[(i + step + ids.length) % ids.length];
  S.spUpd = 0; // refresh the panel on the next frame
}
function updateSpectateHud(now) {
  const box = $('spectate');
  const P = !S.me.alive && S.phase === 'PLAYING' && S.spectating ? S.players.get(S.spectating) : null;
  if (!P) { if (!box.classList.contains('hidden')) box.classList.add('hidden'); S.spKey = ''; return; }
  if (box.classList.contains('hidden')) { box.classList.remove('hidden'); S.spUpd = 0; }
  if (now - S.spUpd < 100) return; // 10 Hz
  S.spUpd = now;
  const hp = Math.max(0, Math.min(100, Math.round(P.hp || 0))), sh = Math.max(0, Math.min(100, Math.round(P.sh || 0)));
  const wn = P.pick ? 'Party Mallet' : weaponName(P.wk || 'ar');
  const key = `${P.id}|${P.name}|${P.color}|${hp}|${sh}|${wn}`;
  if (key === S.spKey) return; // only touch the DOM when something changed
  S.spKey = key;
  const nm = $('spName'); nm.textContent = String(P.name); nm.style.color = P.color || '';
  $('spHp').querySelector('i').style.width = hp + '%'; $('spHp').querySelector('b').textContent = String(hp);
  $('spSh').querySelector('i').style.width = sh + '%'; $('spSh').querySelector('b').textContent = String(sh);
  $('spWpn').textContent = wn;
}

// ---- compass tape: bearing 0 = N = -z, 90 = E = +x (the game's forward is (-sin yaw, -cos yaw), so bearing = -yaw). 3 x 360 deg at 2 px per degree,
// slid with ONE translate3d (the tape sits at left:50%, so nothing is measured); updated at 20 Hz.
const CMP = { PX: 2, last: 0, deg: -1, txt: '', half: 120, names: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], z: { on: false, x: NaN, edge: false, txt: '' }, d: { on: false, x: NaN, edge: false, txt: '' } };
S.cmp = CMP;
const cmpHalfPx = () => Math.max(40, Math.min(340, innerWidth * 0.44) / 2 - 22);
(function buildCompass() {
  const tape = $('cmpTape');
  if (!tape) return;
  for (let c = 0; c < 3; c++) for (let k = 0; k < 8; k++) {
    const s = document.createElement('span');
    s.textContent = CMP.names[k];
    s.style.left = ((c * 360 + k * 45) * CMP.PX) + 'px';
    s.className = (k % 2 === 0 ? 'c' : '') + (k === 0 ? ' n' : '');
    tape.appendChild(s);
  }
  CMP.half = cmpHalfPx();
  window.addEventListener('resize', () => { CMP.half = cmpHalfPx(); });
})();
function cmpMarker(st, el, show, rel, txt) {
  if (!show) { if (st.on) { st.on = false; el.classList.add('hidden'); } return; }
  if (!st.on) { st.on = true; st.x = NaN; st.txt = ''; el.classList.remove('hidden'); }
  const raw = rel * CMP.PX, px = Math.max(-CMP.half, Math.min(CMP.half, raw)), edge = Math.abs(raw) > CMP.half;
  if (!(Math.abs(px - st.x) <= 0.3)) { st.x = px; el.style.transform = `translate3d(${px.toFixed(1)}px,0,0)`; }
  if (edge !== st.edge) { st.edge = edge; el.classList.toggle('edge', edge); }
  if (txt !== st.txt) { st.txt = txt; el.querySelector('em').textContent = txt; }
}
function updateCompass(now) {
  const box = $('compass');
  const show = S.view === 'match' && S.phase === 'PLAYING';
  if (box.classList.contains('hidden') === show) box.classList.toggle('hidden', !show);
  if (!show || now - CMP.last < 50) return;
  CMP.last = now;
  let yaw = S.me.yaw, px = S.me.pos.x, pz = S.me.pos.z;
  if (!S.me.alive && S.spectating) { const P = S.players.get(S.spectating); if (P) { yaw = P.cur.yaw; px = P.cur.pos.x; pz = P.cur.pos.z; } }
  let deg = (-yaw * 180 / Math.PI) % 360;
  if (deg < 0) deg += 360;
  if (!(Math.abs(deg - CMP.deg) < 0.1)) {
    CMP.deg = deg;
    $('cmpTape').style.transform = `translate3d(${(-(360 + deg) * CMP.PX).toFixed(1)}px,0,0)`;
    const idx = Math.round(deg / 45) % 8, txt = `${CMP.names[idx]} ${Math.round(deg) % 360}`;
    if (txt !== CMP.txt) { CMP.txt = txt; $('cmpDeg').textContent = txt; }
  }
  const rel = (x, z) => ((Math.atan2(x - px, -(z - pz)) * 180 / Math.PI - deg + 540) % 360 + 360) % 360 - 180; // -180..180, + = to the right
  const st = S.storm, zShow = !!st && st.r > 0.5 && Number.isFinite(st.x) && Number.isFinite(st.z);
  cmpMarker(CMP.z, $('cmpZone'), zShow, zShow ? rel(st.x, st.z) : 0, zShow ? Math.round(Math.hypot(st.x - px, st.z - pz) / 5) * 5 + 'm' : '');
  const dr = S.drop, dShow = !!dr && (dr.state === 'incoming' || dr.state === 'landed') && Number.isFinite(dr.x) && Number.isFinite(dr.z);
  cmpMarker(CMP.d, $('cmpDrop'), dShow, dShow ? rel(dr.x, dr.z) : 0, dShow ? Math.round(Math.hypot(dr.x - px, dr.z - pz) / 5) * 5 + 'm' : '');
}

// ---- elimination callouts, derived from the `elim` events: FIRST BLOOD (the first player kill of the match, for anyone), then DOUBLE / TRIPLE ELIM / UNSTOPPABLE
// for the local player's consecutive eliminations (streak resets after 12 s without a kill and on death). The banner replaces itself, never stacks.
const KS = { n: 0, last: 0, first: false, until: 0, flip: 0, title: '', sub: '' };
S.ks = KS;
function resetStreak() {
  KS.n = 0; KS.last = 0; KS.first = false; KS.until = 0; KS.title = ''; KS.sub = '';
  const el = $('streak');
  if (el) el.className = '';
}
function elimWeaponName(w) {
  if (WEAPON_INFO[w]) return WEAPON_INFO[w].name;
  return w === 'pick' ? 'Party Mallet' : w === 'void' ? 'The void' : w === 'storm' ? 'The Gloom' : LOOT_NAMES[w] || 'Weapon';
}
function showStreak(title, sub, cls) {
  const el = $('streak');
  if (!el) return;
  KS.flip ^= 1;
  // swapping between two identical animations restarts the pop without a forced reflow
  el.className = 'show ' + (KS.flip ? 'a' : 'b') + (cls ? ' ' + cls : '');
  el.querySelector('b').textContent = title;
  el.querySelector('small').textContent = sub;
  KS.title = title; KS.sub = sub; KS.until = performance.now() + 2200;
}
function trackElim(m) {
  if (!m || !m.victim) return;
  const now = performance.now();
  if (m.victim === S.id) { KS.n = 0; KS.last = 0; } // dying ends the streak
  if (!m.by || m.by === m.victim) return; // storm / void / left: no credit and no first blood
  const mine = m.by === S.id;
  if (mine) { KS.n = KS.n > 0 && now - KS.last <= 12000 ? KS.n + 1 : 1; KS.last = now; }
  const first = !KS.first;
  KS.first = true;
  let title = '', cls = '';
  if (first) { title = 'FIRST BLOOD'; cls = mine ? 'fb mine' : 'fb other'; }
  else if (mine && KS.n >= 2) { title = KS.n === 2 ? 'DOUBLE ELIM' : KS.n === 3 ? 'TRIPLE ELIM' : 'UNSTOPPABLE'; cls = 'k' + Math.min(4, KS.n); }
  if (!title) return;
  const K = mine ? null : S.players.get(m.by);
  const kp = mine ? S.me.pos : (K && K.buf.length ? K.cur.pos : null); // killer position (a remote killer that never sent a snapshot has none)
  const parts = [];
  if (!mine && m.bname) parts.push(m.bname);
  parts.push(elimWeaponName(m.w));
  if (kp && Array.isArray(m.p)) parts.push(Math.round(Math.hypot(kp.x - m.p[0], kp.y - m.p[1], kp.z - m.p[2])) + ' m');
  showStreak(title, parts.join(' · '), cls);
}
function updateStreakBanner(now) {
  if (KS.until && now > KS.until) { KS.until = 0; $('streak').className = ''; }
}

// ---- dynamic crosshair bloom: target size from the weapon spread (already includes walking, jumping and the fire kick) + sprint + airborne, tighter in ADS;
// exponential approach (frame-rate independent: opens fast, relaxes slower) written to --ch only when it moved by more than 0.5 px
const CH = { v: 16, shown: -99 };
S.ch = CH;
function bloomTarget() {
  if (S.pick) return 18;
  const ads = S.adsK;
  let t = 12 + Math.min(1, S.curSpread / 0.075) * 26; // spread: 0.012 idle ~16 px, walking ~20 px, shotgun / full kick ~38 px
  if (S.sprinting) t += 7 * (1 - ads);
  if (!S.me.onGround && !S.me.sky) t += 8;
  t += 6 * Math.max(0, 1 - (performance.now() - S.lastFireAt) / 180); // every shot kicks it open for ~0.18 s (steady fire stays open)
  return t * (1 - 0.42 * ads);
}
function updateBloom(dt) {
  const tgt = bloomTarget();
  CH.tgt = tgt;
  CH.v += (tgt - CH.v) * (1 - Math.exp(-(tgt > CH.v ? 22 : 9) * dt));
  if (Math.abs(CH.v - CH.shown) > 0.5) { CH.shown = CH.v; cssVar($('crosshair'), '--ch', CH.v.toFixed(1) + 'px'); }
}

// ---- footsteps: cadence follows horizontal speed (2.6 steps/s at the 6 m/s walk, ~3.7 sprinting); the local player plus remote players within 12 m
const STEP = { acc: 0.5, per: 2.6 / 6 };
function updateFootsteps(dt) {
  if (S.phase !== 'PLAYING') return;
  const me = S.me;
  if (me.alive && me.inMatch && !me.aboard && !me.sky && me.onGround) { // never airborne, in the glider or on the bus
    const sp = Math.hypot(me.vel.x, me.vel.z);
    if (sp > 0.8) {
      STEP.acc += sp * STEP.per * dt;
      if (STEP.acc >= 1) { STEP.acc %= 1; sfx.step(!!S.sprinting, 1); }
    } else STEP.acc = 0.5;
  } else STEP.acc = 0.5;
  let n = 0;
  for (const P of S.players.values()) {
    if (P.id === S.id) continue;
    const c = P.cur.pos, ox = P.fsX, oz = P.fsZ;
    P.fsX = c.x; P.fsZ = c.z;
    if (ox === undefined || !P.alive || !P.rig.root.visible || dt <= 0) continue;
    const dx = c.x - camera.position.x, dy = c.y - camera.position.y, dz = c.z - camera.position.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const sp = Math.hypot(c.x - ox, c.z - oz) / dt;
    if (d > 12 || sp < 0.8 || sp > 12 || AIR_ANIMS.has(P.cur.anim)) { P.fsAcc = 0.5; continue; }
    P.fsAcc = (P.fsAcc === undefined ? 0.5 : P.fsAcc) + sp * STEP.per * dt;
    if (P.fsAcc >= 1) { P.fsAcc %= 1; if (n++ < 3) { const k = 1 - d / 12; sfx.step(sp > 7.2, 0.15 + 0.6 * k * k); } }
  }
}

// ---- wall hits: a chip of the wall's own material (throttled; only within earshot)
const WH = { t: 0 };
function wallHitSound(m) {
  const now = performance.now();
  if (now - WH.t < 80 || !m || !Array.isArray(m.p)) return;
  const d = Math.hypot(m.p[0] - camera.position.x, m.p[1] - camera.position.y, m.p[2] - camera.position.z);
  if (!(d < 45)) return;
  WH.t = now;
  const b = S.builds.get(m.key);
  sfx.breakImpact(b && b.mat ? b.mat : 'wood', 0.3 * Math.max(0.25, 1 - d / 45));
}

// ---- party awards on the end screen (server `awards`: [{ id, title, playerId, name, value, label }], 3-4 of them, possibly none)
const AWARD_ICON = {
  sharpshooter: '<circle cx="12" cy="12" r="6.5" fill="none" class="ln"/><circle cx="12" cy="12" r="1.6" stroke="none"/><path class="ln" d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  builder: '<rect x="2" y="3.5" width="9.2" height="4.4" rx="1" stroke="none"/><rect x="12.8" y="3.5" width="9.2" height="4.4" rx="1" stroke="none"/><rect x="2" y="9.8" width="4.6" height="4.4" rx="1" stroke="none"/><rect x="8.2" y="9.8" width="7.6" height="4.4" rx="1" stroke="none"/><rect x="17.4" y="9.8" width="4.6" height="4.4" rx="1" stroke="none"/><rect x="2" y="16.1" width="9.2" height="4.4" rx="1" stroke="none"/><rect x="12.8" y="16.1" width="9.2" height="4.4" rx="1" stroke="none"/>',
  damage: '<path stroke="none" d="M12 1.5l2.6 6.4 6.9.7-5.2 4.6 1.6 6.8L12 16.4 6.1 20l1.6-6.8L2.5 8.6l6.9-.7z"/>',
  survivor: '<path stroke="none" d="M12 2l8 3v6c0 5-3.4 9-8 11-4.6-2-8-6-8-11V5z"/><path class="cut" d="M8 12.2l3 3 5-6"/>',
};
const AWARD_COLOR = { sharpshooter: '#e8334a', builder: '#ff9a1f', damage: '#c43fd8', survivor: '#35b86a' };
const AWARD_TITLE = { sharpshooter: 'Sharpshooter', builder: 'Master Builder', damage: 'Damage Leader', survivor: 'Survivor' };
function renderAwards(list) {
  const box = $('awards');
  if (!box) return;
  box.textContent = '';
  const arr = Array.isArray(list) ? list.filter(a => a && typeof a === 'object').slice(0, 4) : [];
  box.classList.toggle('hidden', !arr.length);
  $('endScreen').classList.toggle('hasAwards', arr.length > 0);
  arr.forEach((a, i) => {
    const info = playerInfo(a.playerId);
    const d = document.createElement('div');
    d.className = 'award' + (a.playerId === S.id ? ' me' : '');
    d.dataset.award = String(a.id || '');
    cssVar(d, '--i', String(i));
    cssVar(d, '--ac', AWARD_COLOR[a.id] || '#ffb627');
    const ico = document.createElement('span');
    ico.className = 'ico';
    ico.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${AWARD_ICON[a.id] || AWARD_ICON.damage}</svg>`; // static markup from the table above
    const at = document.createElement('div'); at.className = 'at'; at.textContent = String(a.title || AWARD_TITLE[a.id] || 'Award');
    const an = document.createElement('div'); an.className = 'an';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = String(a.name || info.name || '?'); nm.style.color = info.color ? inkLight(info.color) : '';
    an.append(portrait(info.char, info.color, true, info.variant || 0), nm);
    const av = document.createElement('div'); av.className = 'av'; av.textContent = a.label != null && a.label !== '' ? String(a.label) : (a.value != null ? String(a.value) : '');
    d.append(ico, at, an, av);
    box.appendChild(d);
  });
  renderMine(!arr.length); // style5 Y3: no party awards (solo test, short match): the middle of the card shows YOUR numbers + a play-again hint in its own element (#endMine; the #awards strip stays empty + hidden)
}
// style5 Y3: personal stat tiles (the same tile look as the awards, reusing their icons) + a rematch hint; the server's stats row carries kills, dmg, builds, headshots, survived (s)
const END_TIPS = ['Tip: a wall (Q) in front of you blocks a sniper.', 'Tip: headshots hit harder than body shots.', 'Tip: the Gloom shrinks, so stay inside the circle.', 'Tip: ramps (V) and floors (C) win the high ground.'];
function renderMine(want) {
  const box = $('endMine');
  if (!box) return;
  const m = S.endInfo, me = m && m.stats ? m.stats.find(s => s.id === S.id) : null;
  if (!want || !me) { box.textContent = ''; box.dataset.mine = ''; box.classList.add('hidden'); return; }
  box.textContent = '';
  const sec = Math.max(0, Math.round(Number(me.survived) || 0)), tiles = [
    ['survivor', 'Time alive', Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')],
    ['damage', 'Damage dealt', String(Math.round(Number(me.dmg) || 0))],
    ['sharpshooter', 'Eliminations', String(Number(me.kills) || 0)],
    ['builder', 'Pieces built', String(Number(me.builds) || 0)],
  ];
  const mineKey = tiles.map(t => t[2]).join('|'), again = box.dataset.mine === mineKey; box.dataset.mine = mineKey; // renderEnd re-runs on every lobby update: identical numbers re-render without the pop-in animation (no flicker)
  tiles.forEach(([id, label, val], i) => {
    const d = document.createElement('div');
    d.className = 'award stat me';
    if (again) d.style.animation = 'none';
    d.dataset.stat = id;
    cssVar(d, '--i', String(i));
    cssVar(d, '--ac', AWARD_COLOR[id] || '#ffb627');
    const ico = document.createElement('span'); ico.className = 'ico';
    ico.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${AWARD_ICON[id] || AWARD_ICON.damage}</svg>`; // static markup from the award table
    const sv = document.createElement('div'); sv.className = 'sv'; sv.textContent = val;
    const at = document.createElement('div'); at.className = 'at'; at.textContent = label;
    d.append(ico, sv, at);
    box.appendChild(d);
  });
  const hint = document.createElement('div'); hint.className = 'endHint';
  const b = document.createElement('b'); b.textContent = 'Ready for another go? Hit Instant rematch.';
  const tp = document.createElement('span'); tp.textContent = END_TIPS[((Number(me.kills) || 0) + (Number(me.builds) || 0) + sec) % END_TIPS.length];
  hint.append(b, tp);
  box.appendChild(hint);
  box.classList.remove('hidden');
  $('endScreen').classList.add('hasAwards');
}

function updateR5(now, dt) {
  updateBloom(dt);
  updateCompass(now);
  updateStreakBanner(now);
  updateSpectateHud(now);
  updateFootsteps(dt);
}

// ------------------------------------------------------------------ styleS3: full-screen map (M), storm phase banners, pickup rarity card, elimination toast (all original presentation)
S.bigMap = false;
const MAPV = { last: 0, from: '', wasLocked: false };
const MAP_RANGE = 132; // metres from the centre to each map edge = 11 x 11 tile cells of 24 m (the bus route runs within +-105 m)
const KIND_NAME = { start: 'Party Stage', town: 'Adobe Town', plaza: 'Fountain Plaza', mesa: 'Red Mesa', grove: 'Palm Grove', yard: 'Ranch Yard', canyon: 'Canyon Pass', market: 'Bazaar' };
const KIND_COL = { start: '#86d8ee', town: '#e8c996', plaza: '#eddfb4', mesa: '#c98660', grove: '#a8cc82', yard: '#dbba86', canyon: '#bf7c58', market: '#edc276' };
const MAP_FONT = '700 12px Oswald, "Arial Narrow", Arial, sans-serif';
const _frs = new THREE.Frustum(), _fpm = new THREE.Matrix4();

// chip label for the current storm phase (the phase banners use the same words)
function stormLabel(st) {
  const ph = st.phase;
  if (ph === 0) return 'Gloom gathers in'; // style2V3: own voice for the violet wall ("the Gloom"; was Storm forms in / shrinks in / shrinking / Final circle / closed)
  if (ph === 2 || ph === 4 || ph === 6) return 'Gloom closes in';
  if (ph === 7) return 'Last dance';
  if (ph >= 8) return 'Gloom has passed';
  return 'Gloom closing';
}
// banner + sound cue at every storm phase change (phases: 0 grace, 1/3/5 shrinking, 2/4/6 holding, 7 final circle, 8 done)
function stormPhaseBanner(st) {
  const ph = st.phase, tl = st.tl >= 0 ? st.tl : 0;
  if (ph === 0) { showBanner('The Gloom is gathering', tl > 0 ? 'The safe zone shrinks in ' + fmtTime(tl) : 'Get ready to move', 3600, 'storm'); sfx.chime(); }
  else if (ph === 2 || ph === 4 || ph === 6) { showBanner('Gloom closes in ' + fmtTime(tl), 'Your next safe spot is on the map: press M', 3400, 'storm'); sfx.beep(); }
  else if (ph === 7) stormWarn('Last dance!', 'Only one guest wins the Birthday Crown');
  else if (ph === 1 || ph === 3 || ph === 5) stormWarn('The Gloom is closing in!', S.matchMode === 'classic' ? 'Get inside the glowing circle' : 'Tiles outside the circle will crumble');
}

// ---- elimination feedback: shooter -> victim distance (metres, -1 when unknown) and the "Eliminated <name>" card for the shooter
function elimDist(m) {
  if (!m || !m.by || m.by === m.victim || !Array.isArray(m.p)) return -1;
  let kp = null;
  if (m.by === S.id) kp = S.me.pos;
  else { const K = S.players.get(m.by); if (K && K.buf && K.buf.length) kp = K.cur.pos; }
  return kp ? Math.round(Math.hypot(kp.x - m.p[0], kp.y - m.p[1], kp.z - m.p[2])) : -1;
}
const ET = { flip: 0 };
function showElimToast(m, dist) {
  const el = $('elimToast');
  if (!el) return;
  $('etName').textContent = String(m.vname || 'Player');
  $('etDist').textContent = dist >= 0 ? dist + ' m' : '';
  let ic = '';
  try { ic = (WEAPON_INFO[m.w] || m.w === 'pick') ? gunArtSrc(m.w) : ''; } catch (e) { ic = ''; }
  const im = $('etIcon');
  if (ic) { im.src = ic; im.classList.remove('hidden'); } else im.classList.add('hidden');
  { const lf = Number(m.left); $('etLeft').textContent = Number.isFinite(lf) && m.left !== null && m.left !== '' ? `${elimWeaponName(m.w)} · ${lf} left` : elimWeaponName(m.w); } // style7 W3: no 'undefined left' when an event has no count
  ET.flip ^= 1; // two identical animations swapped: restarts the pop without a forced reflow
  el.className = 'show ' + (ET.flip ? 'a' : 'b');
}

// ---- pickup prompt as a rarity card (weapon name + rarity stripe + stats + "E" action + swap / upgrade hints); rebuilt only when the item or the inventory changes
const WPN_DMG = { popper: 60, ribbon: 0, pistol: 20, ar: 18, sg: 11, gold: 45, arc: 16, smg: 11, sniper: 82 }; // KEEP IDENTICAL to WEAPONS[].dmg in server.js (x rarity below)
const RAR_DMG = [1, 1.08, 1.16, 1.25, 1.35];                                             // = RARITY_DMG in server.js
const PC = { key: '' };
function pickupCard(it) {
  const prm = $('prompt'), card = $('pcard');
  if (!it) { if (PC.key) { PC.key = ''; card.classList.add('hidden'); prm.classList.remove('pk'); } return; }
  const inv = S.inv;
  const key = it.id + '|' + (inv ? inv.slots.join() + '|' + inv.rar.join() + '|' + S.slot + '|' + (inv.heal | 0) + '|' + (inv.shield | 0) : '');
  if (key === PC.key) return;
  PC.key = key;
  const rar = it.rar | 0;
  let name = '', tag = '', color = '#b6bcc4', icon = '', act = 'Pick up', hint = '';
  const st = [];
  if (it.k === 'weapon') {
    const R = rarOf(rar), W = WEAPON_INFO[it.w] || {};
    const dmg = Math.round((WPN_DMG[it.w] || 0) * (RAR_DMG[rar] || 1)), pel = W.pellets > 1 ? W.pellets : 1;
    name = weaponName(it.w); tag = R.name; color = R.color;
    try { icon = gunArtSrc(it.w); } catch (e) { icon = ''; }
    st.push(it.w === 'ribbon' ? ['Pull', '30 m'] : it.w === 'popper' ? ['Blast', '3.5 m'] : ['Dmg', pel > 1 ? `${pel}x${dmg}` : String(dmg)], ['Rate', (Number.isInteger(W.rate) ? String(W.rate) : (W.rate || 0).toFixed(1)) + '/s'], ['Mag', String(W.mag || '')]);
    if (inv && inv.slots) {
      const held = inv.slots.indexOf(it.w);
      if (held >= 0) {
        const hr = inv.rar[held] | 0;
        if (rar > hr) { act = 'Upgrade'; hint = `${rarOf(hr).name} to ${R.name}`; } else { act = 'Take ammo'; hint = rar === hr ? 'You carry this one' : 'You carry a better one'; }
      } else if (inv.slots.indexOf(null) < 0) { act = 'Swap'; hint = `Replaces ${weaponName(inv.slots[S.slot])}`; }
    }
  } else if (it.k === 'ammo') {
    name = `${weaponName(it.w)} ammo`; tag = 'Ammo'; color = '#ffd25a';
    st.push(['Rounds', '+' + (it.amt || '')], ['Have', String(inv && inv.ammo ? inv.ammo[it.w] | 0 : 0)]);
  } else {
    const heal = it.k === 'heal', n = inv ? (heal ? inv.heal : inv.shield) | 0 : 0;
    name = heal ? 'Patch Pack' : 'Fizz Can'; tag = 'Snack'; color = heal ? '#ff7fb8' : '#5fd0ff';
    st.push([heal ? 'Heals' : 'Shield', '+50'], ['Time', heal ? '5 s' : '4 s'], ['Have', `${n}/5`]);
    if (n >= 5) hint = 'Stack full';
  }
  cssVar(card, '--rc', color);
  $('pName').textContent = name; $('pRar').textContent = tag; $('pAct').textContent = act;
  for (let i = 1; i <= 3; i++) {
    const s = st[i - 1];
    $('pS' + i).classList.toggle('hidden', !s);
    if (s) { $('pL' + i).textContent = s[0]; $('pV' + i).textContent = s[1]; }
  }
  $('pHint').textContent = hint; $('pHint').classList.toggle('hidden', !hint);
  const im = $('pIcon');
  if (icon) { im.src = icon; im.classList.remove('hidden'); } else im.classList.add('hidden');
  card.classList.remove('hidden'); prm.classList.add('pk');
}

// ---- full-screen map: open with M (or the pause menu), close with M / Esc / Close / a click outside the map
function toggleBigMap(force, quiet) {
  const want = force === undefined ? !S.bigMap : !!force;
  if (!want) {
    if (!S.bigMap) return;
    S.bigMap = false;
    $('bigMap').classList.add('hidden');
    const from = MAPV.from; MAPV.from = '';
    if (quiet || S.view !== 'match' || S.endInfo) return;
    if (from === 'pause') { $('pause').classList.remove('hidden'); updatePauseMenu(); } // opened from the pause menu: back to it
    return; // opened with M: the mouse stayed captured, nothing to restore
  }
  if (S.bigMap || S.view !== 'match' || S.endInfo || S.phase !== 'PLAYING') return;
  S.bigMap = true;
  MAPV.from = !$('pause').classList.contains('hidden') ? 'pause' : '';
  $('pause').classList.add('hidden'); $('clickToPlay').classList.add('hidden');
  $('bigMap').classList.remove('hidden');
  MAPV.last = performance.now(); // (the pointer lock is kept so M closes the map seamlessly; look / fire / hotkeys are gated by S.bigMap; Esc frees the mouse and closes the map)
  drawBigMap(MAPV.last);
}
$('bmClose').onclick = () => toggleBigMap(false);
$('mapBtn').onclick = () => toggleBigMap(true);
$('bigMap').addEventListener('click', (e) => { if (e.target === $('bigMap')) toggleBigMap(false); });
function updateS3(now) {
  if (!S.bigMap) return;
  if (S.view !== 'match' || S.endInfo || S.phase !== 'PLAYING') { toggleBigMap(false, true); return; }
  if (now - MAPV.last >= 110) { MAPV.last = now; drawBigMap(now); }
}
function mapHalo(ctx, txt, x, y, fill, size, align) {
  ctx.font = size ? `700 ${size}px Oswald, "Arial Narrow", Arial, sans-serif` : MAP_FONT;
  ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(8, 24, 64, .78)'; ctx.strokeText(txt, x, y);
  ctx.fillStyle = fill; ctx.fillText(txt, x, y);
}
// small place-name tag: dark brown on the pale tile with a light halo (quiet, so houses and the zone rings stay readable)
function mapTag(ctx, txt, x, y) {
  ctx.font = '700 9px Oswald, "Arial Narrow", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(255, 246, 226, .72)'; ctx.strokeText(txt, x, y);
  ctx.fillStyle = 'rgba(74, 42, 14, .82)'; ctx.fillText(txt, x, y);
}
// the arena as a hand-painted chart: sea, 24 m tile cells (A-K / 1-11), tiles by kind with houses / trees / rocks, safe zone + next zone + storm, bus route + bus, supply drop, you + facing
function drawBigMap(now) {
  const cv = $('bigMapCv');
  if (!cv || !cv.getContext) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const W = cv.width, H = cv.height, k = W / (2 * MAP_RANGE), ts = TILE * k;
  const X = (x) => W / 2 + x * k, Y = (z) => H / 2 + z * k;
  const st = S.storm, t = cameraTarget();
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  // sea
  const sea = ctx.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, '#1a56b4'); sea.addColorStop(1, '#2878d6');
  ctx.fillStyle = sea; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 2;
  for (let y = 18; y < H; y += 34) { ctx.beginPath(); for (let x = 0; x <= W; x += 24) ctx.lineTo(x, y + Math.sin(x * 0.045 + y) * 3); ctx.stroke(); }
  // tile cells
  const tiles = S.tiles;
  for (const tl of tiles.values()) {
    if (tl.state === 'drop') continue;
    const kind = (tl.T && tl.T.kind) || 'town';
    const x0 = X(tl.gx * TILE - TILE / 2), y0 = Y(tl.gz * TILE - TILE / 2);
    ctx.globalAlpha = tl.state === 'rising' ? 0.55 : 1;
    ctx.fillStyle = 'rgba(70, 40, 10, .45)'; ctx.fillRect(x0 + 1, y0 + 3, ts, ts); // thickness shadow
    ctx.fillStyle = tl.state === 'warn' ? ((now % 500 < 250) ? '#ff8a7a' : '#ffd45c') : (KIND_COL[kind] || '#e2c391');
    ctx.fillRect(x0, y0, ts - 1, ts - 1);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(110, 70, 36, .55)'; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y0 + 0.5, ts - 2, ts - 2);
    const T = tl.T;
    if (T) {
      ctx.fillStyle = 'rgba(78, 126, 52, .85)';
      if (T.trees) for (const o of T.trees) { ctx.beginPath(); ctx.arc(X(o.x), Y(o.z), 2.4, 0, 6.2832); ctx.fill(); }
      ctx.fillStyle = 'rgba(112, 104, 98, .8)';
      if (T.rocks) for (const o of T.rocks) { ctx.beginPath(); ctx.arc(X(o.x), Y(o.z), 2.2 * Math.min(1.6, o.s || 1), 0, 6.2832); ctx.fill(); }
      if (T.houses) for (const h of T.houses) {
        const hw = h.w * k, hd = h.d * k;
        ctx.fillStyle = 'rgba(60, 36, 12, .35)'; ctx.fillRect(X(h.x) - hw / 2 + 1.5, Y(h.z) - hd / 2 + 2, hw, hd);
        ctx.fillStyle = typeof h.color === 'string' ? h.color : '#f1ead9'; ctx.fillRect(X(h.x) - hw / 2, Y(h.z) - hd / 2, hw, hd);
        ctx.strokeStyle = 'rgba(70, 40, 16, .8)'; ctx.lineWidth = 1.2; ctx.strokeRect(X(h.x) - hw / 2, Y(h.z) - hd / 2, hw, hd);
      }
    }
  }
  // cell grid + A..K / 1..11 labels
  ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1;
  for (let i = -5; i <= 6; i++) {
    const p = X(i * TILE - TILE / 2), q = Y(i * TILE - TILE / 2);
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, H); ctx.moveTo(0, q); ctx.lineTo(W, q); ctx.stroke();
  }
  for (let i = -5; i <= 5; i++) {
    mapHalo(ctx, 'ABCDEFGHIJK'[i + 5], X(i * TILE), 11, 'rgba(255,255,255,.9)', 13);
    mapHalo(ctx, String(i + 6), 11, Y(i * TILE), 'rgba(255,255,255,.9)', 13);
  }
  for (const tl of tiles.values()) {
    if (tl.state === 'drop') continue;
    const kind = (tl.T && tl.T.kind) || '';
    if (KIND_NAME[kind] && !(tl.T && tl.T.place)) mapTag(ctx, KIND_NAME[kind].toUpperCase(), X(tl.gx * TILE), Y(tl.gz * TILE) - ts * 0.38);
  }
  for (const pl of placeLabels()) mapHalo(ctx, pl.name.toUpperCase(), X(pl.x), Y(pl.z), '#ffe48f', 15);
  for (const q of mateDots()) {
    ctx.fillStyle = q.downed ? '#ff5a5f' : '#2bd66a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(X(q.x), Y(q.z), 7, 0, 6.2832); ctx.fill(); ctx.stroke();
    mapHalo(ctx, q.name.toUpperCase().slice(0, 12), X(q.x), Y(q.z) - 14, '#b8ffd0', 11);
  }
  // storm: violet outside the safe zone (faint hatching), bright ring; the next zone = dashed white circle + the path to it
  if (st && Number.isFinite(st.x) && Number.isFinite(st.z)) {
    const cx = X(st.x), cy = Y(st.z), cr = Math.max(0, st.r) * k;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(cx, cy, cr, 0, 6.2832, true); ctx.clip('evenodd');
    ctx.fillStyle = 'rgba(128, 48, 240, .36)'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(222, 190, 255, .13)'; ctx.lineWidth = 3;
    for (let i = -H; i < W; i += 22) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke(); }
    ctx.restore();
    if (st.nr !== undefined && (st.nr < st.r - 0.5 || Math.hypot(st.nx - st.x, st.nz - st.z) > 0.5)) {
      const nx = X(st.nx), ny = Y(st.nz), nr = Math.max(0.5, st.nr * k);
      ctx.fillStyle = 'rgba(255,255,255,.13)'; ctx.beginPath(); ctx.arc(nx, ny, nr, 0, 6.2832); ctx.fill();
      ctx.setLineDash([9, 6]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(nx, ny, nr, 0, 6.2832); ctx.stroke();
      if (Math.hypot(nx - cx, ny - cy) > 14) { ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(nx, ny); ctx.stroke(); }
      ctx.setLineDash([]);
      mapHalo(ctx, 'NEXT SAFE ZONE', nx, Math.max(16, ny - nr - 12), '#ffffff', 12);
    }
    ctx.strokeStyle = '#f3e6ff'; ctx.lineWidth = 4; ctx.shadowColor = '#b05cff'; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(cx, cy, cr, 0, 6.2832); ctx.stroke(); ctx.shadowBlur = 0;
  }
  // supply drop
  const dr = S.drop;
  if (dr && dr.state !== 'claimed' && Number.isFinite(dr.x) && Number.isFinite(dr.z)) {
    ctx.fillStyle = '#5fb4ff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.rect(X(dr.x) - 8, Y(dr.z) - 8, 16, 16); ctx.fill(); ctx.stroke();
    mapHalo(ctx, 'SUPPLY DROP', X(dr.x), Y(dr.z) - 19, '#bfe4ff', 11);
  }
  // Party Blimp route + the bus (only while it is flying)
  const bus = S.bus, busOn = !!bus && now - bus.t0Local < bus.dur;
  if (busOn) {
    const bq = busPos(now), hd = Math.atan2(bus.ez - bus.sz, bus.ex - bus.sx), pb = Math.max(0, Math.min(1, (now - bus.t0Local) / bus.dur));
    const sx = X(bus.sx), sy = Y(bus.sz), ex = X(bus.ex), ey = Y(bus.ez), bx = X(bq.x), by = Y(bq.z);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(bx, by); ctx.stroke();           // flown
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();          // glow
    ctx.setLineDash([13, 8]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
    const nCh = Math.max(2, Math.floor(Math.hypot(ex - sx, ey - sy) / 54));
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    for (let i = 1; i < nCh; i++) {
      const p = i / nCh;
      if (p <= pb + 0.04) continue;
      ctx.save(); ctx.translate(sx + (ex - sx) * p, sy + (ey - sy) * p); ctx.rotate(hd);
      ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-6, -8); ctx.lineTo(-2, 0); ctx.lineTo(-6, 8); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    // route label, turned along the line
    ctx.save(); ctx.translate(sx + (ex - sx) * 0.8, sy + (ey - sy) * 0.8); ctx.rotate(Math.cos(hd) < 0 ? hd + Math.PI : hd);
    mapHalo(ctx, 'PARTY BLIMP ROUTE', 0, -24, '#ffffff', 12); ctx.restore();
    // the bus: top-down body, pulsing ring
    ctx.save(); ctx.translate(bx, by); ctx.rotate(hd);
    ctx.strokeStyle = 'rgba(255, 216, 90, .85)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, 25 + Math.sin(now / 240) * 3, 0, 6.2832); ctx.stroke();
    // style3W3: the Party Blimp seen from above: a pink gift envelope with gold ribbons, polka dots and teal tail fins (nose = +x, the travel direction)
    ctx.fillStyle = 'rgba(8, 24, 64, .45)'; ctx.beginPath(); ctx.ellipse(2, 3, 23, 10.5, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#1fa89a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-27, -11); ctx.lineTo(-22, 0); ctx.lineTo(-27, 11); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff7fb8'; ctx.beginPath(); ctx.ellipse(0, 0, 22, 10, 0, 0, 6.2832); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f6bb2e'; ctx.fillRect(-19, -1.4, 38, 2.8); ctx.fillRect(7, -9, 3.2, 18); ctx.fillRect(-9, -9.2, 3.2, 18.4);
    ctx.fillStyle = '#fff3dc'; for (const d of [[-1, -5], [-1, 5], [14, -3], [14, 3], [-15, -4], [-15, 4]]) { ctx.beginPath(); ctx.arc(d[0], d[1], 1.7, 0, 6.2832); ctx.fill(); }
    ctx.restore();
    mapHalo(ctx, S.me.aboard && t.self ? 'YOU · PARTY BLIMP' : 'PARTY BLIMP', bx, by - 36, '#ffd45c', 12);
  }
  // players you can see (in the camera view, within 90 m, not riding the bus)
  camera.updateMatrixWorld();
  _fpm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _frs.setFromProjectionMatrix(_fpm);
  for (const P of S.players.values()) {
    if (P.id === S.id || t.spect === P || !P.alive || !P.buf || !P.buf.length || P.buf[P.buf.length - 1].ab) continue;
    const pp = P.cur.pos;
    if (Math.hypot(pp.x - t.pos.x, pp.z - t.pos.z) > 90) continue;
    _a.set(pp.x, pp.y + 1, pp.z);
    if (!_frs.containsPoint(_a)) continue;
    ctx.fillStyle = P.color || '#ff5d4d'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(X(pp.x), Y(pp.z), 6.5, 0, 6.2832); ctx.fill(); ctx.stroke();
    mapHalo(ctx, String(P.name || '').toUpperCase().slice(0, 12), X(pp.x), Y(pp.z) - 14, '#ffffff', 10);
  }
  // you: facing cone + arrow
  if (Number.isFinite(t.pos.x) && Number.isFinite(t.pos.z)) {
    const mx = X(t.pos.x), my = Y(t.pos.z), ang = Math.atan2(-Math.cos(t.yaw), -Math.sin(t.yaw));
    ctx.save(); ctx.translate(mx, my); ctx.rotate(ang);
    const cone = ctx.createRadialGradient(0, 0, 4, 0, 0, 62);
    cone.addColorStop(0, 'rgba(255, 224, 90, .6)'); cone.addColorStop(1, 'rgba(255, 224, 90, 0)');
    ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 62, -0.62, 0.62); ctx.closePath(); ctx.fill();
    ctx.fillStyle = (t.spect ? t.spect.color : S.profile.color) || '#ffd83a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-11, 10); ctx.lineTo(-5, 0); ctx.lineTo(-11, -10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    if (!(busOn && S.me.aboard && t.self)) mapHalo(ctx, t.spect ? String(t.spect.name || '').toUpperCase().slice(0, 12) : 'YOU', mx, my - 24, '#ffd83a', 12);
  }
  // north + 50 m scale
  mapHalo(ctx, 'N', W - 20, 34, '#ffffff', 16);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(W - 20, 12); ctx.lineTo(W - 26, 24); ctx.lineTo(W - 14, 24); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(16, H - 16); ctx.lineTo(16 + 50 * k, H - 16); ctx.moveTo(16, H - 22); ctx.lineTo(16, H - 10); ctx.moveTo(16 + 50 * k, H - 22); ctx.lineTo(16 + 50 * k, H - 10); ctx.stroke();
  mapHalo(ctx, '50 M', 16 + 25 * k, H - 28, '#ffffff', 11);
  ctx.restore();
  // side panel: timer (same numbers as the top-right chip), a line about the phase, the bus legend row only while the bus flies
  const left = S.stormEndsLocal ? (S.stormEndsLocal - now) / 1000 : -1;
  const setT = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  setT('bmPhase', st ? stormLabel(st) : 'Gloom');
  setT('bmTime', st && S.stormEndsLocal ? fmtTime(Math.max(0, left)) : '--');
  $('bmTime').classList.toggle('urgent', !!st && left > 0 && left < 10);
  setT('bmSub', busOn ? 'Bus in flight: jump any time' : st ? `Zone ${Math.round(st.r)} m · ${st.dps} dmg/s` : '');
  $('bmLgBus').classList.toggle('hidden', !busOn);
}
function mapRR(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }


// ---- reload ring around the crosshair + "low ammo / press R" under it (the eyes are on the crosshair in a fight, not on the hotbar)
const GH = { ring: -1, hint: '' };
function updateGunHud(now) {
  const inv = S.inv, wk = inv && inv.slots[S.slot], W = wk && WEAPON_INFO[wk];
  const on = !!W && !S.pick && !S.buildMode && S.phase === 'PLAYING' && S.me.alive && S.me.inMatch && !S.me.aboard && !S.me.sky;
  const rl = on && inv.reloading === S.slot && S.reloadTrack;
  const p = rl ? Math.max(0, Math.min(1, 1 - (S.reloadTrack.end - now) / Math.max(1, S.reloadTrack.dur))) : -1;
  const deg = p < 0 ? -1 : Math.round(p * 360);
  if (deg !== GH.ring) { const el = $('reloadRing'); el.classList.toggle('hidden', deg < 0); if (deg >= 0) cssVar(el, '--p', deg + 'deg'); GH.ring = deg; }
  let hint = '';
  if (on && !rl) {
    const mag = inv.mag[S.slot], res = inv.ammo[wk];
    if (mag <= 0 && !(res > 0)) hint = 'NO AMMO';
    else if (mag <= Math.ceil(W.mag * 0.25) && res > 0) hint = mag <= 0 ? 'PRESS R' : 'LOW AMMO · R';
  }
  if (hint !== GH.hint) { const el = $('ammoHint'); el.textContent = hint; el.classList.toggle('hidden', !hint); GH.hint = hint; }
}

// ------------------------------------------------------------------ team play: downed players, revives
const DOWN_SPEED = 2, REVIVE_REACH = 2.5;
const isMate = (P) => !!(S.myTeam && P && P.id !== S.id && P.team === S.myTeam);
function setSelfDowned(on) {
  const me = S.me;
  if (!!me.downed === on) return;
  me.downed = on;
  if (on) {
    cancelUse(); cancelPredReload(); endEmote(); releaseHold();
    S.buildMode = null; S.pick = false; S.grapple = null; S.fireQueued = false; S.swingQueued = false;
  }
}
function nearDownedMate() {
  const me = S.me;
  if (!me.alive || me.downed || me.aboard || S.phase !== 'PLAYING') return null;
  let best = null, bd = REVIVE_REACH;
  for (const P of S.players.values()) {
    if (!P.downed || !P.alive || !isMate(P)) continue;
    const d = P.cur.pos.distanceTo(me.pos);
    if (d <= bd) { bd = d; best = P; }
  }
  return best;
}
function endRevive() {
  const r = S.revive;
  if (!r) return;
  S.revive = null;
  socket.emit('interact', { id: 'rv:' + r.id, hold: 'end' });
}
const nameOf = (id) => (id === S.id ? 'You' : playerInfo(id).name);
socket.on('downed', (m) => {
  const P = S.players.get(m.id);
  if (P) P.downed = true;
  if (m.id === S.id) { setSelfDowned(true); sfx.hurt(); }
  if (m.by && m.by !== m.id) addFeed([[nameOf(m.by), playerColor(m.by)], { glyph: GLYPHS[m.w] ? m.w : 'ar' }, ['downed', '#ffd45c'], [nameOf(m.id), playerColor(m.id)]], m.by === S.id || m.id === S.id);
  else addFeed([[nameOf(m.id), playerColor(m.id)], ['went down', '#ffd45c']], m.id === S.id);
});
socket.on('revived', (m) => {
  S.revives.delete(m.id);
  const P = S.players.get(m.id);
  if (P) { P.downed = false; P.hp = m.hp; V.fx.confetti(_a.copy(m.id === S.id ? S.me.pos : P.cur.pos).add(_b.set(0, 1.2, 0)), 30); }
  if (S.revive && S.revive.id === m.id) S.revive = null;
  if (m.id === S.id) { setSelfDowned(false); S.me.hp = m.hp; showToast('You are back on your feet!'); sfx.useDone(); }
  else if (m.by === S.id) { showToast(`You revived ${nameOf(m.id)}`); sfx.useDone(); }
});
socket.on('reviveStart', (m) => { S.revives.set(m.id, { by: m.by, start: performance.now(), ms: Math.max(500, Number(m.ms) || 5000) }); });
socket.on('reviveStop', (m) => { S.revives.delete(m.id); });

// ------------------------------------------------------------------ Grapple Ribbon
function addRibbon(id, end, until) {
  let r = S.ribbons.get(id);
  if (!r) { r = { mesh: makeRibbon() }; scene.add(r.mesh); S.ribbons.set(id, r); }
  r.end = end; r.until = until;
}
function dropRibbon(id) {
  const r = S.ribbons.get(id);
  if (!r) return;
  r.mesh.removeFromParent(); r.mesh.userData.dispose(); S.ribbons.delete(id);
}
function startGrapple(anchor, now) {
  S.grapple = { p: anchor, t: now, space: !!S.keys.Space };
  S.me.onGround = false;
  addRibbon(S.id, anchor, now + 2000);
}
function stepGrapple(me, dt) {
  const g = S.grapple, dx = g.p.x - me.pos.x, dy = g.p.y - (me.pos.y + 1.2), dz = g.p.z - me.pos.z, d = Math.hypot(dx, dy, dz);
  const age = performance.now() - g.t, jump = S.keys.Space && !g.space;
  g.space = !!S.keys.Space;
  if (jump || age > 2000 || d < 1.4 || me.sky || me.downed) {
    S.grapple = null; dropRibbon(S.id);
    me.vel.y = Math.max(me.vel.y, jump ? 7 : d < 2.5 ? 9 : 3); // a last hop so ledges work
    return;
  }
  const v = Math.min(18, 8 + age * 0.05) / d;
  me.vel.set(dx * v, dy * v + (dy > -0.5 ? 1.5 : 0), dz * v);
  me.onGround = false;
}

// ------------------------------------------------------------------ confetti blast
socket.on('boom', (m) => {
  if (!m || !Array.isArray(m.p) || !m.p.every(Number.isFinite)) return;
  const p = new THREE.Vector3().fromArray(m.p), r = Number(m.r) || 3.5, d = p.distanceTo(camera.position);
  V.fx.confetti(p, 110);
  for (let i = 0; i < 5; i++) V.fx.confetti(_a.set(p.x + Math.cos(i * 1.256) * r * 0.55, p.y + 0.3, p.z + Math.sin(i * 1.256) * r * 0.55), 14);
  if (V.fx.ring) { V.fx.ring(p, 0xff5aa8); V.fx.ring(_a.set(p.x, p.y + 0.4, p.z), 0xffd45c); }
  if (V.fx.pop) V.fx.pop(p, 0xffffff);
  if (d < 90) sfx.pound();
  if (d < 14) addShake(0.12 * (1 - d / 14));
});

// ------------------------------------------------------------------ pose, markers, HUD
function poseDowned(rig, on) {
  if (on) { rig.facing.rotation.x = 1.4; rig.facing.position.y = 0.32; rig.facing.position.z = -0.8 * Math.cos(rig.facing.rotation.y); rig.facing.position.x = -0.8 * Math.sin(rig.facing.rotation.y); rig.proned = true; }
  else if (rig.proned) { rig.proned = false; rig.facing.rotation.x = 0; rig.facing.position.set(0, 0, 0); }
}
function placeLabels() {
  const by = new Map();
  for (const t of S.tiles.values()) {
    const name = t.T && t.T.place;
    if (!name || t.state === 'drop') continue;
    const a = by.get(name) || { name, x: 0, z: 0, n: 0 };
    a.x += t.gx * TILE; a.z += t.gz * TILE; a.n++; by.set(name, a);
  }
  return [...by.values()].map((a) => ({ name: a.name, x: a.x / a.n, z: a.z / a.n }));
}
function mateDots() {
  const out = [];
  for (const P of S.players.values()) if (isMate(P) && P.alive) out.push({ x: P.cur.pos.x, z: P.cur.pos.z, downed: P.downed, name: P.name });
  return out;
}
function clearParty(keepRoster) {
  S.revive = null; S.revives.clear(); S.grapple = null; S.visited.clear();
  S.me.downed = false; S.downK = 0;
  for (const id of [...S.ribbons.keys()]) dropRibbon(id);
  for (const P of S.players.values()) {
    P.downed = false;
    if (P.marker) { P.marker.removeFromParent(); P.marker.userData.dispose(); P.marker = null; }
    if (!keepRoster) { P.team = 0; V.setTeamTag(P.rig, P.name, false); poseDowned(P.rig, false); }
  }
  if (!keepRoster) S.myTeam = 0;
  $('downPanel').classList.add('hidden'); $('reviveRing').classList.add('hidden');
}
function updateParty(now) {
  if (S.revive) {
    const P = S.players.get(S.revive.id), near = nearDownedMate();
    if (!P || !P.downed || !near || S.me.pos.distanceTo(P.cur.pos) > REVIVE_REACH) endRevive();
  }
  for (const P of S.players.values()) {
    V.setTeamTag(P.rig, P.name, isMate(P));
    const show = P.downed && P.alive && P.id !== S.id;
    if (show) {
      if (!P.marker) { P.marker = makeDownedMarker(); scene.add(P.marker); }
      P.marker.userData.set(P.hp, isMate(P));
      P.marker.position.set(P.cur.pos.x, P.cur.pos.y + 1.7, P.cur.pos.z);
    } else if (P.marker) { P.marker.removeFromParent(); P.marker.userData.dispose(); P.marker = null; }
  }
  for (const [id, r] of S.ribbons) {
    const P = S.players.get(id);
    if (now > r.until || !P || !P.alive) { dropRibbon(id); continue; }
    const from = id === S.id ? S.me.pos : P.cur.pos;
    r.mesh.userData.set(_a.set(from.x, from.y + 1.2, from.z), r.end, now / 1000);
  }
  const me = S.me, down = !!(me.downed && me.alive && me.inMatch);
  $('downPanel').classList.toggle('hidden', !down);
  if (down) $('downBar').style.width = Math.max(0, Math.min(100, me.hp)) + '%';
  // the revive ring: mine if I am the one down or the one helping
  let ring = null, label = '';
  for (const [id, r] of S.revives) {
    const down = id === S.id ? S.me.downed && S.me.alive : S.players.get(id)?.downed && S.players.get(id)?.alive;
    if (now - r.start > r.ms + 1000 || (now - r.start > 600 && !down)) { S.revives.delete(id); continue; }
    if (!S.me.alive) continue;
    if (id === S.id) { ring = r; label = `${nameOf(r.by)} is reviving you`; }
    else if (r.by === S.id) { ring = r; label = `Reviving ${nameOf(id)}`; }
  }
  $('reviveRing').classList.toggle('hidden', !ring);
  if (ring) {
    cssVar($('reviveRing'), '--p', Math.round(Math.min(1, (now - ring.start) / ring.ms) * 360) + 'deg');
    if ($('reviveText').textContent !== label) $('reviveText').textContent = label;
  }
}

// ------------------------------------------------------------------ main loop
const lobbyCam = { t: 0 };
function frame(ts) {
  requestAnimationFrame(frame);
  timer.update(ts);
  const rawDt = timer.getDelta();
  // Auto quality governor (visuals.js V.perf): frame time in ms once per frame + context flags (1 countdown, 2 not in a match = lobby, 4 firing / swinging / building / taking damage right now)
  if (V.perf && V.perf.tick) V.perf.tick(rawDt * 1000, (S.phase === 'COUNTDOWN' ? 1 : 0) | (S.view !== 'match' ? 2 : 0) | (S.hurtT > 0 || S.mouseDown || S.fireQueued || S.swingQueued || S.hitMarkT > 0 ? 4 : 0));
  const dt = Math.min(rawDt, 0.05);
  const now = performance.now();
  if (S.tiles.size) updateTiles(now);
  if (S.world && S.world.update) S.world.update(dt, srvNow());

  if (S.view === 'match') {
    if (lobbyCam.offKey) { lobbyCam.offKey = null; camera.clearViewOffset(); } // the lobby's off-centre view must not leak into the match
    // fixed substeps keep movement speed correct on slow laptops (low fps)
    let rem = Math.min(rawDt, 0.25);
    while (rem > 1e-6) { const h = Math.min(rem, 1 / 30); stepLocal(h); rem -= h; }
    // blimp mesh follows the route (keeps flying on past the end, then disappears)
    if (S.bus && S.busMesh) {
      const bq = busPos(now, true), el = (now - S.bus.t0Local) / S.bus.dur;
      S.busMesh.visible = el < 1.7;
      S.busMesh.position.copy(bq);
      S.busMesh.rotation.y = Math.atan2(S.bus.ex - S.bus.sx, S.bus.ez - S.bus.sz);
      if (S.busMesh.userData.update) S.busMesh.userData.update(dt);
    }
    updateRemotes(now, dt);
    updateSkyFeel(dt); // dive FOV / wind / glider pop / bank values for this frame (before the camera reads them)
    updateCamera(dt);
    if (S.world && S.world.fadeTrees) S.world.fadeTrees(camera.position.x, camera.position.z); // no foliage wall in front of the lens
    {
      // ADS: ease the held-ADS state, then pick the FOV target. The dive kick only exists in the sky states
      // (where ADS is never allowed, so adsK is decaying to 0); everywhere else the ADS zoom decides.
      const adsOn = isAds();
      S.adsK += ((adsOn ? 1 : 0) - S.adsK) * Math.min(1, dt * 10);
      if (S.adsK < 0.002) S.adsK = 0;
      if (adsOn) S.adsFov = adsWeapon() === 'sniper' ? 26 : 52;
      const adsTarget = 70 + ((S.adsFov || 52) - 70) * S.adsK;
      // sprint FOV kick; the dive widens the view with speed (S.skyK 0..1, damped in updateSkyFeel); the glider pop (S.popK) is added on top
      const tf = adsTarget + (S.sprinting ? 5 : 0) * (1 - S.adsK) + S.skyK * 20;
      const rate = S.adsK > 0 || adsOn ? 9 : S.skyK > 0.02 ? 12 : 5;
      if (Math.abs(S.fovBase - tf) > 0.02) S.fovBase += (tf - S.fovBase) * Math.min(1, dt * rate);
      const fovNow = S.fovBase + S.popK * 9 + (S.punch || 0);
      if (Math.abs(camera.fov - fovNow) > 0.02) { camera.fov = fovNow; camera.updateProjectionMatrix(); }
      const scoped = adsOn && adsWeapon() === 'sniper' && S.adsK > 0.85;
      if (scoped !== S.scoped) { S.scoped = scoped; $('scope').classList.toggle('hidden', !scoped); }
    }
    updateNums(dt);
    updateDmgNums(dt);
    updateLoot(dt);
    const myP = S.players.get(S.id);
    if (myP) {
      const aim = S.me.alive && !S.me.aboard ? computeAim() : null;
      myP.rig.root.position.copy(S.me.pos);
      myP.cur.pos.copy(S.me.pos);
      myP.rig.root.visible = S.me.inMatch && !S.me.aboard && !S.scoped;
      const winnerCheer = S.phase === 'ENDED' && S.endInfo && S.endInfo.winner === S.id;
      const wk = S.pick ? 'pick' : (S.inv && S.inv.slots[S.slot] ? S.inv.slots[S.slot] : 'ar');
      // remote players see the chop animation code while you swing
      if (now < S.chopUntil && S.me.anim === 'aim') S.me.anim = 'chop';
      if (S.predPlace && S.predPlace !== myP._lastPP) { myP._lastPP = S.predPlace; V.triggerAnim(myP.rig, 'build'); } // style6 Z2: build slap on every placement
      V.animateCharacter(myP.rig, {
        anim: winnerCheer ? 'cheer' : S.me.anim, yaw: S.me.yaw, pitch: S.me.pitch, aimPoint: aim,
        alive: S.me.alive, crown: S.me.crown, weapon: S.emote || winnerCheer || S.me.downed ? null : wk,
        reloading: !!(S.inv && S.inv.reloading >= 0 && S.inv.reloading === S.slot),
        reloadDur: S.reloadTrack ? S.reloadTrack.dur / 1000 : undefined, // the gun's dip and magazine bobs follow this weapon's real reload time
      }, dt);
      poseDowned(myP.rig, S.me.downed && S.me.alive);
      myP.rig.facing.rotation.z = S.bank; // banking lean follows the steering while diving / gliding (the glider banks with the hero)
      // turbo-build: hold LMB in build mode to place repeatedly (max one per 45 ms; the server's bucket allows one per 30 ms with a burst of 3)
      if (S.buildMode && S.mouseDown && S.me.alive && !S.me.aboard && S.phase === 'PLAYING' && S.locked && now - (S.lastTurbo || 0) >= 45) {
        S.lastTurbo = now;
        placeBuild();
      }
      tryFire(now, myP.rig);
      trySwing(now, myP.rig);
      if (S.landed) { onLanded(myP.rig, S.me.pos, myP.char, S.landed.hard); S.dipT = 0.25; if (!S.skyLand && S.landed.hard) addShake(0.13); S.skyLand = false; S.landed = null; } // (r5 g2: an ordinary jump landing only dips the camera; it used to shake it too)
    }
    updateParty(now);
    updateWeakRing(now);
    updateGhost();
    updateEdit(now);
    sendMove(now);
    updateWorldState(now);
    updateR5(now, dt); // r5: crosshair bloom, compass, killstreak expiry, spectator panel, footsteps
    updateHud(now, dt);
    updateS3(now); // styleS3: full-screen map refresh
    if (S.endInfo && !$('endScreen').classList.contains('hidden')) {
      $('endCount').textContent = `Back to the lobby in ${Math.max(0, Math.ceil((S.endAt - now) / 1000))}s`;
      for (const P of S.players.values()) if (P.rig) P.rig.root.visible = false; // style5 Y3: no ghost hero (a dead / falling / winning one) behind the translucent end card: the podium has its own renders
    }
  } else if (S.view === 'lobby') {
    lobbyCam.t += dt;
    ROAM.on = roamActive();
    if ($('lbRoam').classList.contains('hidden') === ROAM.on) $('lbRoam').classList.toggle('hidden', !ROAM.on);
    // keep the 3D view centred in the free area between the party panel (left) and the hero card (right)
    const lbL = Math.min(268, Math.max(212, innerWidth * 0.21)), lbR = Math.min(310, Math.max(232, innerWidth * 0.24));
    const offW = innerWidth > 760 ? Math.round(ROAM.on ? (lbL - lbR) / 2 : Math.min(472, innerWidth * 0.5) / 2) : 0;
    const offKey = innerWidth + 'x' + innerHeight + ':' + offW;
    if (lobbyCam.offKey !== offKey) {
      lobbyCam.offKey = offKey;
      if (offW) camera.setViewOffset(innerWidth, innerHeight, -offW, 0, innerWidth, innerHeight); else camera.clearViewOffset();
    }
    if (ROAM.on) { roamFrame(dt, now); S.landed = null; }
    else {
    setCamFade(null, false); // perf-bisect / review #3: no stale camera fade (or fading tile program) left over from the last match in the orbiting lobby camera
    const a = Math.sin(lobbyCam.t * 0.25) * 0.35;
    const plazaY = 0;
    camera.position.set(Math.sin(a) * 9, plazaY + 2.4, 1.5 + Math.cos(a) * 9);
    camera.lookAt(0, plazaY + 1.1, 1.5);
    R.followSun(_a.set(0, plazaY, 0));
    const myChar = S.lobby && (S.lobby.players.find(p => p.id === S.id) || {}).char;
    for (const st of S.stage) {
      const ready = st.owner && S.lobby.players.find(p => p.id === st.owner && p.ready);
      V.animateCharacter(st.rig, {
        anim: ready ? 'cheer' : 'idle', yaw: Math.PI + Math.sin(lobbyCam.t + st.rig.t) * 0.05, pitch: 0,
        alive: true, crown: false, weapon: st.key === myChar ? 'ar' : null,
      }, dt);
    }
    }
  } else {
    if (lobbyCam.offKey) { lobbyCam.offKey = null; camera.clearViewOffset(); }
    lobbyCam.t += dt;
    setCamFade(null, false); // perf-bisect / review #3 (same as the lobby orbit)
    camera.position.set(Math.sin(lobbyCam.t * 0.1) * 60, 30, Math.cos(lobbyCam.t * 0.1) * 60);
    camera.lookAt(0, 0, 0);
  }

  V.updateProps(dt, [...S.chests.values()], S.pads, S.drop && S.drop.mesh);
  V.fx.update(dt);
  renderer.render(scene, camera);

  S.fpsN++;
  if (now - S.fpsT > 1000) { $('fps').textContent = `${S.fpsN} fps` + (S.rtt ? ` · ${Math.round(S.rtt)} ms` : '') + (V.perf && V.perf.label ? ` · ${V.perf.label}` : ''); S.fpsN = 0; S.fpsT = now; }
}
requestAnimationFrame(frame);

// small debug handle for testing in the console
window.__abr = { S, scene, camera, socket, renderer };
