// featuresTest (round 5, client agent C): the client half of FEATURES_R5.md (controls, settings, spectator HUD, bot skill toggle, awards, compass,
// killstreak banner, crosshair bloom, audio). Real game.js + visuals.js + sfx.js in Node with DOM stubs and a recording fake Web Audio; the server
// messages that the server agent builds in parallel (setup / lobby bots+difficulty / end awards) are injected through the socket stub.
// Usage: node --import ./register.mjs featuresTest.mjs [port]
import * as X from './featEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, press, release, mouseEvent, ok, note, finish, clock, el, wl, dl, store, audio, PROJECT } = X;
const S = A.S, me = S.me, CMP = S.cmp, CH = S.ch, KS = S.ks;
A.renderer.render = () => {}; // the logic under test never needs pixels: skipping the software render makes a frame ~100x cheaper in Node
const sfxMod = await import('file:///' + PROJECT + '/public/sfx.js');
const { sfx, setSfxVolume, actx } = sfxMod;
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const fireWheel = (dy, extra = {}) => { let pd = 0; (wl.wheel || []).forEach(f => f({ deltaY: dy, preventDefault() { pd++; }, ...extra })); return pd; };

// outgoing socket messages are recorded; start / setup / ready are swallowed so the real server never starts a match from this test
const sent = [];
const origEmit = A.socket.emit;
A.socket.emit = (ev, m, ...rest) => { sent.push([ev, m]); if (ev === 'start' || ev === 'setup' || ev === 'ready') return A.socket; return origEmit.call(A.socket, ev, m, ...rest); };
const sentOf = (ev) => sent.filter(s => s[0] === ev).map(s => s[1]);

// ======================================================================== 1. settings: sliders, persistence, apply on load
console.log('--- settings');
actx(); // create the (fake) AudioContext + master gain now
const master = audio.masters[0];
ok(!!wl.wheel && wl.wheel.length >= 1, 'a wheel listener is registered on window');
ok(el('sensRange').value === '1.7' && el('sensVal').textContent === '1.7x', `sensitivity slider restored from storage on load (${el('sensRange').value} / ${el('sensVal').textContent})`);
ok(el('sfxRange').value === '50' && el('sfxVal').textContent === '50%', `SFX slider restored from storage on load (${el('sfxRange').value} / ${el('sfxVal').textContent})`);
ok(near(master.gain.value, 0.16, 1e-9), `master gain applied on load = 0.32 * 0.5 (${master.gain.value})`);
const look = (px) => { S.locked = true; S.adsK = 0; me.yaw = 0; (dl.mousemove || []).forEach(f => f({ movementX: px, movementY: 0, buttons: 0 })); const y = me.yaw; S.locked = false; return -y; };
ok(near(look(100), 100 * 0.0022 * 1.7, 1e-9), `mouse look uses CAM.sens * 1.7 on load (${look(100)})`);
const setRange = (id, v) => { const r = el(id); r.value = String(v); (r._l.input || []).forEach(f => f({})); };
setRange('sensRange', 0.5);
ok(store.get('abr-sens') === '0.5' && el('sensVal').textContent === '0.5x' && near(look(100), 100 * 0.0022 * 0.5, 1e-9), 'sensitivity 0.5x: persisted, label, look speed');
setRange('sensRange', 5);
ok(near(look(100), 100 * 0.0022 * 2.5, 1e-9) && store.get('abr-sens') === '2.5', 'sensitivity above 2.5 is clamped to 2.5x');
setRange('sensRange', 0.1);
ok(near(look(100), 100 * 0.0022 * 0.4, 1e-9) && store.get('abr-sens') === '0.4', 'sensitivity below 0.4 is clamped to 0.4x');
setRange('sfxRange', 25);
ok(near(master.gain.value, 0.08, 1e-9) && store.get('abr-sfx') === '0.25' && el('sfxVal').textContent === '25%', `SFX 25%: master = 0.32 * 0.25, persisted, label (${master.gain.value})`);
setRange('sfxRange', 0);
ok(master.gain.value === 0 && el('sfxVal').textContent === '0%', 'SFX 0% = silent');
setRange('sfxRange', 100);
ok(near(master.gain.value, 0.32, 1e-9), 'SFX 100% = the 0.32 baseline');
el('sensReset').click ? el('sensReset')._l.click.forEach(f => f({})) : 0;
el('sfxReset')._l.click.forEach(f => f({}));
ok(el('sensRange').value === '1' && el('sensVal').textContent === '1.0x' && near(look(100), 0.22, 1e-9) && store.get('abr-sens') === '1', 'sensitivity Reset -> 1.0x');
ok(el('sfxRange').value === '100' && el('sfxVal').textContent === '100%' && near(master.gain.value, 0.32, 1e-9) && store.get('abr-sfx') === '1', 'SFX Reset -> 100%');
for (const [lv, want] of [[0.5, 0.16], [2, 0.32], [-1, 0], [NaN, 0.32], [0.75, 0.24]]) { setSfxVolume(lv); ok(near(master.gain.value, want, 1e-9), `setSfxVolume(${lv}) -> master ${want}`); }
setSfxVolume(1);

// ======================================================================== 2. lobby: bot skill toggle (host only), non-host line
console.log('--- lobby difficulty');
const lobbyBase = JSON.parse(JSON.stringify(S.lobby));
const asHost = (extra = {}) => ({ ...lobbyBase, hostId: S.id, ...extra });
const asGuest = (extra = {}) => ({ ...lobbyBase, hostId: 'someone-else', ...extra });
const bare = (L) => { const c = { ...L }; delete c.bots; delete c.difficulty; return c; };
const chips = () => el('diffSel').children;
ok(chips().length === 3 && chips().map(c => c.dataset.diff).join() === 'easy,normal,hard', 'three skill chips: easy, normal, hard');
emit('lobby', asGuest({ bots: 5, difficulty: 'normal' })); // (a guest payload resets the host's 'already sent' memory)
sent.length = 0;
emit('lobby', asHost({ bots: 5, difficulty: 'normal' }));
ok(chips().find(c => c.dataset.diff === 'hard').classList.contains('on'), 'saved choice (hard) is highlighted for the host');
let su = sentOf('setup');
ok(su.length === 1 && su[0].bots === 5 && su[0].difficulty === 'hard', `host pushes its saved choice once when the lobby differs: ${JSON.stringify(su)}`);
emit('lobby', asHost({ bots: 5, difficulty: 'hard' }));
emit('lobby', asHost({ bots: 5, difficulty: 'hard' }));
ok(sentOf('setup').length === 1, 'no setup loop when the lobby already matches');
chips().find(c => c.dataset.diff === 'easy').onclick();
su = sentOf('setup');
ok(su.length === 2 && su[1].difficulty === 'easy' && su[1].bots === 5 && store.get('abr-diff') === 'easy', 'clicking Easy sends setup {bots, difficulty} and saves it');
ok(chips().find(c => c.dataset.diff === 'easy').classList.contains('on') && !chips().find(c => c.dataset.diff === 'hard').classList.contains('on'), 'chip highlight follows the choice');
el('botsSel').children.find(c => c.dataset.bots === '8').onclick();
su = sentOf('setup');
ok(su.length === 3 && su[2].bots === 8 && su[2].difficulty === 'easy', 'changing the bot count also sends setup with the difficulty');
el('startBtn').onclick();
const st = sentOf('start');
ok(st.length === 1 && st[0].bots === 8 && st[0].difficulty === 'easy' && typeof st[0].mode === 'string', `start carries bots, mode and difficulty: ${JSON.stringify(st[0])}`);
ok(el('botsWrap').classList.contains('hidden') === false && el('modeBox').classList.contains('hidden') === false && el('botsInfo').classList.contains('hidden'), 'host sees the controls, not the read-only line');
// non-host: no controls, no setup, a read-only 'Bots: N - Difficulty' line from the lobby payload
sent.length = 0;
emit('lobby', asGuest({ bots: 7, difficulty: 'hard' }));
chips().find(c => c.dataset.diff === 'normal').onclick();
el('botsSel').children.find(c => c.dataset.bots === '3').onclick();
ok(sentOf('setup').length === 0, 'a non-host never sends setup (chip click ignored, count click ignored)');
ok(el('modeBox').classList.contains('hidden') && !el('botsInfo').classList.contains('hidden') && el('botsInfo').textContent === 'Bots: 7 - Hard', `non-host line: "${el('botsInfo').textContent}"`);
emit('lobby', asGuest({ bots: 3, difficulty: 'easy' }));
ok(el('botsInfo').textContent === 'Bots: 3 - Easy', 'line follows the lobby payload (Bots: 3 - Easy)');
emit('lobby', asGuest({ bots: 0, difficulty: 'weird' }));
ok(el('botsInfo').textContent === 'Bots: None - Normal', `0 bots / unknown difficulty -> "${el('botsInfo').textContent}"`);
emit('lobby', bare(asGuest()));
ok(el('botsInfo').classList.contains('hidden'), 'lobby payload without bots/difficulty (older server): the line stays hidden, nothing throws');
emit('lobby', asHost({ bots: 8, difficulty: 'easy' }));
ok(!el('botsInfo').classList.contains('hidden') === false, 'host again: line hidden');

// ======================================================================== 3. match: world + inventory
const tiles = []; for (let gx = -1; gx <= 1; gx++) for (let gz = -3; gz <= 1; gz++) tiles.push(mkTile(gx, gz));
emit('tiles', { now: Date.now(), reset: true, add: tiles, warn: [], drop: [], gone: [] });
enterMatch(); advance(300);
S.locked = true;
emit('snap', { alive: 4, phase: 'PLAYING', now: clock.t, pl: [[S.id, 0, 0, 0, 0, 0, 0, 0, 100, 0, 1, 0, 0, 0, 'ar']] }); // creates my own player entry (rig): firing / animation need it
advance(100);
const setInv = (slots, extra = {}) => { S.inv = { mats: 999, stone: 999, metal: 999, slots, rar: [0, 0, 0, 0], mag: slots.map(s => s ? 10 : 0), ammo: { ar: 90, sg: 20, pistol: 50, sniper: 10, smg: 99 }, heal: 0, shield: 0, reloading: -1, ...extra }; };

// ---- wheel
console.log('--- wheel');
setInv(['ar', null, 'sg', 'pistol']); S.slot = 0; S.pick = false; S.buildMode = null; clock.t += 500;
sent.length = 0;
const step = (dy) => { clock.t += 100; return fireWheel(dy); };
const pos = () => (S.pick ? 'pick' : S.slot);
const seq = []; for (let i = 0; i < 5; i++) { step(100); seq.push(pos()); }
ok(seq.join() === '2,3,pick,0,2', `wheel down cycles occupied slots then the pickaxe, skipping the empty slot: ${seq.join()}`);
const seqUp = []; for (let i = 0; i < 4; i++) { step(-100); seqUp.push(pos()); }
ok(seqUp.join() === '0,pick,3,2', `wheel up goes the other way: ${seqUp.join()}`);
ok(sentOf('slot').length >= 3 && sentOf('slot').every(m => [0, 2, 3].includes(m.slot)), `slot changes are sent to the server (${sentOf('slot').map(m => m.slot).join()})`);
S.slot = 0; S.pick = false; clock.t += 500; fireWheel(100); clock.t += 20; fireWheel(100);
ok(S.slot === 2, `throttled to one step per 60 ms (two turns 20 ms apart -> one step, slot ${S.slot})`);
S.slot = 0; S.pick = false; S.buildMode = 'wall'; clock.t += 500; fireWheel(100);
ok(S.buildMode === null && S.slot === 2, 'wheel from build mode leaves it and equips the next weapon');
S.slot = 0; S.pick = false; S.buildMode = null; setInv([null, null, null, null]); clock.t += 500; fireWheel(100);
ok(S.pick === true, 'no weapons at all: the wheel goes to the pickaxe (the only entry)');
S.pick = true; clock.t += 500; fireWheel(100);
ok(S.pick === true, 'pickaxe is the only entry: the wheel does not toggle it away');
setInv(['ar', null, 'sg', 'pistol']); S.pick = false; S.slot = 0;
advance(100);
ok(el('wName').textContent === 'Assault Rifle', `HUD weapon name follows the selection (${el('wName').textContent})`);
clock.t += 500; fireWheel(100); fireWheel(100); advance(100);
S.slot = 0; clock.t += 500; fireWheel(-100); advance(100);
ok(S.pick === true && el('wName').textContent === 'Party Mallet', `HUD shows Party Mallet (style2V3: the harvesting tool was renamed from Pickaxe) after wheel up from slot 0 (${el('wName').textContent})`);
// ignored states: not consumed (no preventDefault), no change
const guard = (label, setup, undo) => {
  S.pick = false; S.slot = 0; S.buildMode = null; clock.t += 500;
  setup(); const pd = fireWheel(100); const unchanged = S.slot === 0 && !S.pick; undo();
  ok(pd === 0 && unchanged, `wheel ignored (${label}): not consumed, selection unchanged`);
};
guard('dead', () => { me.alive = false; }, () => { me.alive = true; });
guard('aboard the bus', () => { me.aboard = true; }, () => { me.aboard = false; });
guard('pointer not locked', () => { S.locked = false; }, () => { S.locked = true; });
guard('not PLAYING', () => { S.phase = 'COUNTDOWN'; }, () => { S.phase = 'PLAYING'; });
S.pick = false; S.slot = 0; clock.t += 500;
ok(fireWheel(100) === 1 && S.slot === 2, 'wheel consumed (preventDefault) when the game uses it');
ok(fireWheel(0) === 0, 'a zero-delta wheel event is ignored');
S.slot = 0; S.pick = false; clock.t += 500;

// ---- spectator
console.log('--- spectator');
for (const [id, nm, col, ch] of [['bot1', 'Zed', '#ff4f81', 'nova'], ['bot2', 'Pip', '#3fa9f5', 'bolt'], ['bot3', 'Moe', '#52d273', 'chef']]) A.S.botInfo.set(id, { id, name: nm, color: col, char: ch, variant: 0 });
const snapRows = (hp1 = 80, sh1 = 40, a3 = 1) => [['bot1', 5, 0, -5, 0, 0, 0, 0, hp1, sh1, 1, 0, 0, 0, 'sg'], ['bot2', 8, 0, -5, 0, 0, 0, 0, 55, 0, 1, 0, 0, 0, 'ar'], ['bot3', 11, 0, -5, 0, 0, 0, 0, 100, 100, a3, 0, 1, 0, 'sniper']];
emit('snap', { alive: 4, phase: 'PLAYING', now: clock.t, pl: snapRows() });
advance(200);
me.alive = false; S.spectating = 'bot1'; advance(300);
const spBox = el('spectate');
ok(!spBox.classList.contains('hidden'), 'spectator panel visible while dead and watching');
ok(el('spName').textContent === 'Zed' && el('spName').style.color === '#ff4f81', `shows the watched player's name in their colour (${el('spName').textContent})`);
ok(el('spHp').querySelector('i').style.width === '80%' && el('spHp').querySelector('b').textContent === '80', 'health bar = 80');
ok(el('spSh').querySelector('i').style.width === '40%' && el('spSh').querySelector('b').textContent === '40', 'shield bar = 40');
ok(el('spWpn').textContent === 'Shotgun', `equipped weapon name (${el('spWpn').textContent})`);
// 10 Hz throttle: a health change shows up within ~100 ms, not on the very next frame
emit('snap', { alive: 4, phase: 'PLAYING', now: clock.t + 1, pl: snapRows(33, 0) });
advance(16);
const early = el('spHp').querySelector('b').textContent;
advance(150);
ok(el('spHp').querySelector('b').textContent === '33' && el('spSh').querySelector('i').style.width === '0%', `panel refreshes at ~10 Hz (after one frame: ${early}, after 150 ms: ${el('spHp').querySelector('b').textContent})`);
const specKey = (code) => { press(code); release(code); advance(150); };
specKey('ArrowRight'); ok(S.spectating === 'bot2' && el('spName').textContent === 'Pip' && el('spWpn').textContent === 'Assault Rifle', `ArrowRight -> next player (${S.spectating}, ${el('spWpn').textContent})`);
specKey('Space'); ok(S.spectating === 'bot3' && el('spWpn').textContent === 'Party Mallet', `Space -> next player, pickaxe shown (${S.spectating}, ${el('spWpn').textContent})`);
specKey('ArrowRight'); ok(S.spectating === 'bot1', 'next wraps around');
specKey('ArrowLeft'); ok(S.spectating === 'bot3', 'ArrowLeft -> previous (wraps)');
specKey('ArrowLeft'); ok(S.spectating === 'bot2', 'ArrowLeft again');
mouseEvent('mousedown', { button: 0 }); mouseEvent('mouseup', { button: 0 }); advance(150);
ok(S.spectating === 'bot3', 'left click still goes to the next player');
emit('snap', { alive: 3, phase: 'PLAYING', now: clock.t + 2, pl: snapRows(80, 40, 0) }); advance(100); // bot3 is dead now
specKey('ArrowRight'); ok(S.spectating === 'bot1', `dead players are skipped (${S.spectating})`);
specKey('ArrowLeft'); ok(S.spectating === 'bot2', 'dead players skipped going back too');
me.alive = true; advance(150);
ok(spBox.classList.contains('hidden'), 'panel hidden again when alive');
const slotBefore = S.slot;
press('ArrowRight'); release('ArrowRight');
ok(S.spectating === 'bot2' && S.slot === slotBefore, 'arrow keys do nothing to spectating while alive');

// ---- compass
console.log('--- compass');
S.storm = { x: 0, z: -100, r: 60, nx: 0, nz: -100, nr: 30, tl: 30, phase: 1, name: 'x' };
S.drop = { state: 'landed', x: 50, z: 0, mesh: null };
const yaws = [[0, 'N', 0], [-Math.PI / 4, 'NE', 45], [-Math.PI / 2, 'E', 90], [-3 * Math.PI / 4, 'SE', 135], [Math.PI, 'S', 180], [3 * Math.PI / 4, 'SW', 225], [Math.PI / 2, 'W', 270], [Math.PI / 4, 'NW', 315]];
for (const [yaw, name, deg] of yaws) {
  me.yaw = yaw; advance(100);
  const want = `translate3d(${(-(360 + deg) * 2).toFixed(1)}px,0,0)`;
  ok(el('cmpDeg').textContent === `${name} ${deg}` && el('cmpTape').style.transform === want, `yaw ${yaw.toFixed(2)} -> ${el('cmpDeg').textContent} (tape ${el('cmpTape').style.transform})`);
}
ok(!el('compass').classList.contains('hidden'), 'compass visible while PLAYING');
ok(el('cmpTape').children.length === 24 && el('cmpTape').children.slice(0, 8).map(c => c.textContent).join() === 'N,NE,E,SE,S,SW,W,NW', 'tape has N NE E SE S SW W NW three times');
// markers: forward (-z) at yaw 0 = north; the zone centre is at z = -100 (north), the drop at x = +50 (east)
me.yaw = 0; me.pos.set(0, 0, 0); advance(150);
ok(!el('cmpZone').classList.contains('hidden') && el('cmpZone').style.transform === 'translate3d(0.0px,0,0)' && el('cmpZone').querySelector('em').textContent === '100m', `zone marker dead ahead at yaw 0 (${el('cmpZone').style.transform}, ${el('cmpZone').querySelector('em').textContent})`);
ok(el('cmpDrop').classList.contains('edge') && /^translate3d\(1[0-9][0-9]\.\dpx/.test(el('cmpDrop').style.transform) && el('cmpDrop').querySelector('em').textContent === '50m', `drop marker pinned to the right edge (east) (${el('cmpDrop').style.transform})`);
me.yaw = -Math.PI / 2; advance(150);
ok(el('cmpDrop').style.transform === 'translate3d(0.0px,0,0)' && !el('cmpDrop').classList.contains('edge') && el('cmpZone').classList.contains('edge') && /^translate3d\(-1/.test(el('cmpZone').style.transform), `facing east: drop ahead, zone pinned left (${el('cmpDrop').style.transform} / ${el('cmpZone').style.transform})`);
me.yaw = -Math.atan2(50, 100); advance(150); // halfway-ish: bearing to the drop is 0 when facing it, here a small angle for both
const zRel = parseFloat(/translate3d\((-?[\d.]+)px/.exec(el('cmpZone').style.transform)[1]), dRel = parseFloat(/translate3d\((-?[\d.]+)px/.exec(el('cmpDrop').style.transform)[1]);
ok(Math.abs(zRel) < 70 && dRel > 0 && Math.abs(zRel) > 0, `markers slide with the heading (zone ${zRel}px, drop ${dRel}px)`);
S.drop = { state: 'claimed', x: 50, z: 0, mesh: null }; advance(100);
ok(el('cmpDrop').classList.contains('hidden'), 'a claimed supply drop has no marker');
S.storm = null; advance(100);
ok(el('cmpZone').classList.contains('hidden'), 'no storm -> no zone marker');
S.storm = { x: 0, z: -100, r: 60, nx: 0, nz: -100, nr: 30, tl: 30, phase: 1, name: 'x' };
// 20 Hz throttle: a changed yaw is not applied on the very next frame, but within 50 ms
me.yaw = 0; advance(100);
let tapeWrites = 0, lastT = el('cmpTape').style.transform; for (let i = 0; i < 24; i++) { me.yaw = -0.05 * (i + 1); advance(16); if (el('cmpTape').style.transform !== lastT) { tapeWrites++; lastT = el('cmpTape').style.transform; } }
ok(tapeWrites >= 4 && tapeWrites <= 9, `compass tape is written at <= 20 Hz (${tapeWrites} writes in 24 frames = 400 ms)`);
me.yaw = Math.PI / 2; advance(120); ok(el('cmpDeg').textContent === 'W 270', 'and it settles on the final heading');
S.phase = 'COUNTDOWN'; advance(100); ok(el('compass').classList.contains('hidden'), 'compass hidden outside PLAYING'); S.phase = 'PLAYING'; advance(100);
me.yaw = 0;

// ---- killstreak banner
console.log('--- killstreak');
const chimes = []; const origChime = sfx.killChime; sfx.killChime = (n) => { chimes.push(n); return origChime(n); };
const elim = (by, extra = {}) => emit('elim', { victim: 'v' + Math.random().toString(36).slice(2, 6), by, w: 'ar', left: 5, vname: 'Vic', bname: by === S.id ? 'Me' : 'Bot ' + by, p: [30, 0, 40], ...extra });
const stk = () => ({ title: el('streak').querySelector('b').textContent, sub: el('streak').querySelector('small').textContent, cls: el('streak').className });
me.pos.set(0, 0, 0); clock.t += 20000; KS.n = 0; KS.first = false; KS.until = 0; el('streak').className = '';
elim(S.id);
let k = stk();
ok(k.title === 'FIRST BLOOD' && /fb mine/.test(k.cls) && /show/.test(k.cls) && /Assault Rifle/.test(k.sub) && /50 m/.test(k.sub), `first elimination of the match: ${JSON.stringify(k)}`);
clock.t += 3000; elim(S.id, { w: 'sg' }); k = stk();
ok(k.title === 'DOUBLE ELIM' && /Shotgun/.test(k.sub) && /50 m/.test(k.sub) && /k2/.test(k.cls), `second in a row: ${JSON.stringify(k)}`);
const clsA = k.cls; clock.t += 3000; elim(S.id, { w: 'sniper', p: [0, 0, -120] }); k = stk();
ok(k.title === 'TRIPLE ELIM' && /Long Shot/.test(k.sub) && /120 m/.test(k.sub) && /k3/.test(k.cls) && k.cls !== clsA, `third: ${JSON.stringify(k)}`);
clock.t += 3000; elim(S.id, { w: 'gold' }); k = stk();
ok(k.title === 'UNSTOPPABLE' && /Gold Blaster/.test(k.sub) && /k4/.test(k.cls), `fourth: ${JSON.stringify(k)}`);
clock.t += 3000; elim(S.id); k = stk();
ok(k.title === 'UNSTOPPABLE' && KS.n === 5, 'fifth and later stay UNSTOPPABLE');
ok(chimes.join() === '1,2,3,4,5', `kill chime escalates with the streak: ${chimes.join()}`);
ok(el('streak').className.split(' ').filter(c => c === 'a' || c === 'b').length === 1, 'the banner never stacks: a single element, one animation class');
advance(2500);
ok(el('streak').className === '' && KS.until === 0, 'banner is gone after 2.2 s');
elim('botX', { bname: 'Bot X' }); k = stk();
ok(el('streak').className === '' && KS.n === 5, 'someone else\'s later kill shows nothing and leaves my streak alone');
emit('elim', { victim: S.id, by: 'botX', w: 'ar', left: 3, vname: 'Me', bname: 'Bot X', p: [0, 0, 0] });
ok(KS.n === 0, 'dying resets the streak');
me.alive = true; me.hp = 100;
clock.t += 1000; elim(S.id); ok(KS.n === 1 && el('streak').className === '', 'first elimination after a death: streak 1, no banner (not first blood any more)');
clock.t += 5000; elim(S.id); k = stk(); ok(k.title === 'DOUBLE ELIM', 'five seconds later: DOUBLE ELIM');
clock.t += 13000; el('streak').className = ''; elim(S.id); ok(KS.n === 1 && el('streak').className === '', 'more than 12 s without a kill: the streak starts again');
// first blood for someone else
KS.first = false; KS.n = 0; KS.until = 0; el('streak').className = '';
emit('elim', { victim: 'v9', by: 'bot2', w: 'smg', left: 8, vname: 'Nine', bname: 'Pip', p: [5, 0, -5] }); k = stk();
ok(k.title === 'FIRST BLOOD' && /fb other/.test(k.cls) && /Pip/.test(k.sub) && /Rapid SMG/.test(k.sub) && KS.n === 0, `first blood by another player: ${JSON.stringify(k)}`);
advance(2500); emit('elim', { victim: 'v10', by: 'bot2', w: 'smg', left: 7, vname: 'Ten', bname: 'Pip', p: [5, 0, -5] });
ok(el('streak').className === '', 'only the first elimination of the whole match is announced for other players');
// storm / void kills: no credit
KS.first = false; el('streak').className = '';
emit('elim', { victim: 'v11', by: null, w: 'storm', left: 6, vname: 'Eleven', bname: '', p: [0, 0, 0] });
ok(el('streak').className === '' && KS.first === false, 'a storm elimination is not first blood');
sfx.killChime = origChime;

// ---- crosshair bloom
console.log('--- crosshair bloom');
const chEl = el('crosshair');
let writes = 0; chEl.style = new Proxy(chEl.style, { set(t, kk, v) { if (kk === '--ch') writes++; t[kk] = v; return true; } });
me.pos.set(0, 0, 0); me.vel.set(0, 0, 0); me.onGround = true; me.sky = null; me.aboard = false; me.alive = true; S.phase = 'PLAYING'; S.locked = true; S.adsHeld = false; S.mouseDown = false; S.bloomKick = 0; S.pick = false; S.buildMode = null;
setInv(['ar', 'sg', null, null]); S.slot = 0; S.adsK = 0;
advance(1500);
const idle = CH.v;
ok(idle > 14 && idle < 19, `idle bloom ~16 px (${idle.toFixed(2)})`);
writes = 0; advance(1000);
ok(writes === 0, `steady state writes nothing to the DOM (${writes} --ch writes in 1 s)`);
ok(Math.abs(parseFloat(chEl.style['--ch']) - CH.v) <= 0.55, `--ch tracks the smoothed value (${chEl.style['--ch']} vs ${CH.v.toFixed(2)})`);
// smooth expansion while moving
press('KeyW'); const samples = []; for (let i = 0; i < 40; i++) { advance(16); samples.push(CH.v); }
const mono = samples.every((v, i) => i === 0 || v >= samples[i - 1] - 1e-9), maxStep = Math.max(...samples.map((v, i) => i ? v - samples[i - 1] : v - idle));
ok(mono && samples[samples.length - 1] > idle + 2.5, `walking opens the crosshair (${idle.toFixed(1)} -> ${samples[samples.length - 1].toFixed(1)}), monotonic`);
ok(maxStep < 3.5 && samples[0] < samples[samples.length - 1] - 0.4, `...smoothly: largest per-frame step ${maxStep.toFixed(2)} px, first frame ${samples[0].toFixed(2)}`);
const walkV = CH.v;
// sprint
press('ShiftLeft'); advance(900);
ok(S.sprinting === true && CH.v > walkV + 4, `sprinting opens it further (${walkV.toFixed(1)} -> ${CH.v.toFixed(1)})`);
const sprintV = CH.v;
release('ShiftLeft'); release('KeyW'); advance(100);
const afterRelease = CH.v;
advance(1500);
ok(afterRelease > CH.v + 1 && Math.abs(CH.v - idle) < 1.2, `it relaxes back smoothly when you stop (${sprintV.toFixed(1)} -> ${afterRelease.toFixed(1)} -> ${CH.v.toFixed(1)})`);
// jump
me.pos.set(0, 0, 0); advance(100); const rest = CH.v;
press('Space'); advance(130); release('Space');
ok(me.onGround === false && CH.v > rest + 4, `jumping opens it (${rest.toFixed(1)} -> ${CH.v.toFixed(1)})`);
advance(1500);
// firing
me.pos.set(0, 0, 0); me.onGround = true; advance(200); const calm = CH.v;
mouseEvent('mousedown', { button: 0 }); let peak = 0; for (let i = 0; i < 40; i++) { advance(16); peak = Math.max(peak, CH.v); }
mouseEvent('mouseup', { button: 0 });
ok(peak > calm + 4 && S.inv.mag[0] < 10, `firing opens it (${calm.toFixed(1)} -> peak ${peak.toFixed(1)}, mag ${S.inv.mag[0]})`);
advance(1500);
ok(Math.abs(CH.v - calm) < 1.2, `...and it settles after the burst (${CH.v.toFixed(1)})`);
// ADS
mouseEvent('mousedown', { button: 2 }); advance(900);
ok(S.adsK > 0.9 && CH.v < calm - 4, `aiming down sights tightens it (${calm.toFixed(1)} -> ${CH.v.toFixed(1)}, adsK ${S.adsK.toFixed(2)})`);
const adsIdle = CH.v;
press('KeyW'); advance(600);
ok(CH.v < calm, `moving while aiming stays tighter than hip idle (${CH.v.toFixed(1)} < ${calm.toFixed(1)}), not wider than ADS idle by much (${adsIdle.toFixed(1)})`);
release('KeyW'); mouseEvent('mouseup', { button: 2 }); advance(1200);
ok(Math.abs(CH.v - calm) < 1.5, `releasing ADS returns to the hip value (${CH.v.toFixed(1)})`);
setInv(['sg', null, null, null]); S.slot = 0; advance(1000);
ok(CH.v > calm + 3, `a shotgun has a wider hip crosshair than the rifle (${CH.v.toFixed(1)} vs ${calm.toFixed(1)})`);
setInv(['ar', 'sg', null, null]); advance(800);

// ---- footsteps
console.log('--- footsteps');
const steps = []; const origStep = sfx.step; sfx.step = (sprint, v) => { steps.push([!!sprint, v]); return origStep(sprint, v); };
me.pos.set(0, 0, 0); me.vel.set(0, 0, 0); me.onGround = true; me.yaw = 0; advance(500); steps.length = 0;
advance(1000); ok(steps.length === 0, 'standing still: no footsteps');
press('KeyW'); advance(2000); const walkSteps = steps.length; const walkSprint = steps.some(s => s[0]);
ok(walkSteps >= 4 && walkSteps <= 7 && !walkSprint, `walking: ~2.6 steps/s -> ${walkSteps} steps in 2 s, none flagged sprint`);
steps.length = 0; me.pos.set(0, 0, 0);
press('ShiftLeft'); advance(2000); const sprintSteps = steps.length;
ok(sprintSteps >= 6 && sprintSteps <= 9 && sprintSteps > walkSteps && steps.some(s => s[0]), `sprinting: faster cadence (${sprintSteps} steps in 2 s) flagged sprint`);
release('ShiftLeft'); release('KeyW'); advance(300);
steps.length = 0; me.pos.set(0, 40, 0); me.onGround = false; me.vel.set(0, 0, 0); press('KeyW'); advance(500); release('KeyW');
ok(steps.length === 0, 'airborne: no footsteps');
me.pos.set(0, 0, 0); me.onGround = true; me.vel.set(0, 0, 0); advance(200);
steps.length = 0; S.bus = { sx: -50, sz: 0, ex: 50, ez: 0, y: 70, dur: 60000, t0Local: performance.now() }; me.aboard = true; press('KeyW'); advance(500); release('KeyW'); me.aboard = false; S.bus = null;
ok(steps.length === 0, 'on the bus: no footsteps');
steps.length = 0; me.sky = 'glide'; me.pos.set(0, 30, 0); advance(300); me.sky = null; me.pos.set(0, 0, 0); me.onGround = true; me.vel.set(0, 0, 0);
ok(steps.length === 0, 'in the glider: no footsteps');
// a remote player walking within 12 m is heard, a far one is not
const feed = (id, x0, z0, ms) => { const t0 = clock.t; advance(ms, () => { const xx = x0 + 6 * ((clock.t - t0) / 1000); emit('snap', { alive: 4, phase: 'PLAYING', now: clock.t, pl: [[id, xx, 0, z0, 0, 0, 1, 0, 100, 0, 1, 0, 0, 0, 'ar']] }); }); };
me.alive = true; steps.length = 0;
feed('bot1', 2, -4, 2500);
const nearSteps = steps.filter(s => s[1] < 1 && s[1] > 0).length;
ok(nearSteps >= 3, `remote player running 4-8 m away is heard (${nearSteps} steps, volumes ${steps.slice(0, 3).map(s => (s[1] || 0).toFixed(2)).join('/')})`);
steps.length = 0; S.players.get('bot1').buf.length = 0;
feed('bot2', 60, -60, 1500);
ok(steps.length === 0, 'a remote player 80 m away is silent');
sfx.step = origStep;

// ---- wall / build material sounds + end sounds through the real event handlers
console.log('--- event sounds');
const calls = []; const wrap = (name) => { const o = sfx[name]; sfx[name] = (...a) => { calls.push([name, ...a]); return o(...a); }; return () => { sfx[name] = o; }; };
const unwrap = ['buildImpact', 'breakImpact', 'victory', 'sting'].map(wrap);
me.pos.set(0, 0, 0); advance(100);
emit('build', { key: '0,-1,0@0', kind: 'wall', hp: 100, by: S.id, y: 0, lvl: 0, edit: 0, mat: 'stone' });
emit('build', { key: '0,-2,0@0', kind: 'wall', hp: 100, by: S.id, y: 0, lvl: 0, edit: 0, mat: 'metal' });
emit('build', { key: '1,-1|floor@0', kind: 'floor', hp: 100, by: S.id, y: 0, lvl: 0, edit: 0, mat: 'wood' });
ok(calls.filter(c => c[0] === 'buildImpact').map(c => c[1]).join() === 'stone,metal,wood', `build sounds follow the material: ${calls.filter(c => c[0] === 'buildImpact').map(c => c[1]).join()}`);
calls.length = 0; clock.t += 200;
emit('whit', { key: '0,-1,0@0', hp: 50, amt: 10, by: S.id, p: [0.5, 1, -3.9] });
ok(calls.length === 1 && calls[0][0] === 'breakImpact' && calls[0][1] === 'stone' && calls[0][2] < 0.35, `a wall hit chips in the wall's material at low volume (${JSON.stringify(calls[0])})`);
emit('whit', { key: '0,-1,0@0', hp: 40, amt: 10, by: S.id, p: [0.5, 1, -3.9] });
ok(calls.length === 1, 'wall-hit sounds are throttled');
calls.length = 0;
emit('unbuild', { key: '0,-2,0@0' });
emit('unbuild', { key: '1,-1|floor@0' });
ok(calls.map(c => c[1]).join() === 'metal,wood', `break sounds follow the material: ${calls.map(c => c[1]).join()}`);
calls.length = 0; emit('unbuild', { key: '0,-1,0@0' });
ok(calls.length === 1 && calls[0][1] === 'stone', 'stone break');
unwrap.forEach(u => u());

// ======================================================================== 4. audio functions against the fake AudioContext
console.log('--- sfx functions');
const names = ['buildImpact', 'breakImpact', 'step', 'killChime', 'victory', 'sting'];
ok(names.every(n => typeof sfx[n] === 'function') && typeof setSfxVolume === 'function', 'sfx.buildImpact / breakImpact / step / killChime / victory / sting + setSfxVolume exist');
const probe = (fn) => { const o0 = audio.oscs.length, b0 = audio.bursts.length, n0 = audio.nodes; fn(); const oscs = audio.oscs.slice(o0), bursts = audio.bursts.slice(b0); return { oscs, bursts, nodes: audio.nodes - n0, sig: JSON.stringify(oscs.map(o => [o.type, Math.round(o.frequency.ev[0] ? o.frequency.ev[0][1] : 0)]).concat(bursts.map(b => ['n', b.dur]))) }; };
let threw = 0;
const P = {};
for (const mat of ['wood', 'stone', 'metal']) for (const f of ['buildImpact', 'breakImpact']) { try { P[f + mat] = probe(() => sfx[f](mat, 0.8)); } catch (e) { threw++; console.log(e.stack); } }
for (const f of ['buildImpact', 'breakImpact']) { try { probe(() => sfx[f]('plastic')); probe(() => sfx[f]()); } catch (e) { threw++; console.log(e.stack); } }
for (const sp of [false, true]) { try { P['step' + sp] = probe(() => sfx.step(sp)); } catch (e) { threw++; console.log(e.stack); } }
for (let n = 0; n <= 9; n++) { try { P['chime' + n] = probe(() => sfx.killChime(n)); } catch (e) { threw++; console.log(e.stack); } }
try { P.victory = probe(() => sfx.victory()); P.sting = probe(() => sfx.sting()); } catch (e) { threw++; console.log(e.stack); }
ok(threw === 0, 'none of the new sounds throws with a fake AudioContext');
const distinct = (f) => new Set(['wood', 'stone', 'metal'].map(m => P[f + m].sig)).size === 3;
ok(distinct('buildImpact') && distinct('breakImpact'), 'wood / stone / metal sound different (build and break)');
ok(['buildImpact', 'breakImpact'].every(f => ['wood', 'stone', 'metal'].every(m => P[f + m].nodes <= 12)), `every impact is a handful of nodes (max ${Math.max(...['buildImpact', 'breakImpact'].flatMap(f => ['wood', 'stone', 'metal'].map(m => P[f + m].nodes)))})`);
ok(P.stepfalse.nodes <= 6 && P.steptrue.nodes <= 6 && P.stepfalse.sig !== P.steptrue.sig, 'footstep: <= 6 nodes, sprint differs from walk');
const firstF = (n) => P['chime' + n].oscs[0].frequency.ev[0][1];
ok([1, 2, 3, 4, 5, 6].every((n, i, a) => i === 0 || firstF(n) > firstF(a[i - 1])), `kill chime pitch escalates with the streak (${[1, 2, 3, 4, 5, 6].map(n => Math.round(firstF(n))).join(' < ')})`);
ok(P.chime1.oscs.length < P.chime3.oscs.length && P.chime3.oscs.length >= 5, `longer arpeggio for bigger streaks (${P.chime1.oscs.length} -> ${P.chime3.oscs.length} notes)`);
ok(firstF(0) === firstF(1) && firstF(9) === firstF(8), 'streak is clamped to 1..8');
const span = (p) => Math.max(...p.oscs.map(o => o.t0)) - Math.min(...p.oscs.map(o => o.t0));
ok(P.victory.nodes > P.sting.nodes * 2 && span(P.victory) > 0.8 && span(P.victory) > span(P.sting) * 3, `victory is a fuller fanfare than the sting (${P.victory.nodes} vs ${P.sting.nodes} nodes, ${span(P.victory).toFixed(2)} s vs ${span(P.sting).toFixed(2)} s)`);
ok(P.victory.nodes <= 40, `victory stays cheap (${P.victory.nodes} nodes, one shot)`);
// nodes disconnect themselves; noise comes from ONE shared buffer
{
  const p = probe(() => sfx.breakImpact('stone'));
  p.oscs.forEach(o => o.onended && o.onended()); p.bursts.forEach(b => b.onended && b.onended());
  ok(p.oscs.length > 0 && p.bursts.length > 0 && p.oscs.every(o => typeof o.onended === 'function' && o.disc > 0) && p.bursts.every(b => typeof b.onended === 'function' && b.disc > 0), 'oscillators and noise sources disconnect themselves when they end');
  const b0 = audio.buffers; for (let i = 0; i < 12; i++) { sfx.step(i % 2 === 0); sfx.buildImpact('stone'); sfx.breakImpact('wood'); }
  ok(audio.buffers === b0, 'no AudioBuffer is allocated per sound (shared noise buffer): ' + (audio.buffers - b0) + ' new buffers for 36 sounds');
}

// ======================================================================== 5. end of match: fanfare / sting, awards
console.log('--- end screen');
const endCalls = []; const ov = sfx.victory, os = sfx.sting; sfx.victory = (...a) => { endCalls.push('victory'); return ov(...a); }; sfx.sting = (...a) => { endCalls.push('sting'); return os(...a); };
const rows = [
  { id: S.id, name: 'Me', color: '#ff4f81', char: 'captain', place: 1, kills: 3, dmg: 300, headshots: 7, builds: 2, survived: 300, stormDmg: 0 },
  { id: 'bot1', name: 'Zed', color: '#3fa9f5', char: 'nova', place: 2, kills: 1, dmg: 120, headshots: 0, builds: 23, survived: 250, stormDmg: 10 },
  { id: 'bot2', name: 'Pip', color: '#52d273', char: 'bolt', place: 3, kills: 1, dmg: 812, headshots: 1, builds: 0, survived: 200, stormDmg: 40 },
  { id: 'bot3', name: 'Moe', color: '#ffb627', char: 'chef', place: 4, kills: 0, dmg: 5, headshots: 0, builds: 1, survived: 301, stormDmg: 0 },
];
const awards = [
  { id: 'sharpshooter', title: 'Sharpshooter', playerId: S.id, name: 'Me', value: 7, label: '7 headshots' },
  { id: 'builder', title: 'Master Builder', playerId: 'bot1', name: 'Zed', value: 23, label: '23 builds' },
  { id: 'damage', title: 'Damage Leader', playerId: 'bot2', name: 'Pip', value: 812, label: '812 damage' },
  { id: 'survivor', title: 'Survivor', playerId: 'bot3', name: 'Moe', value: 301, label: '5:01 survived' },
];
const endWith = (winner, extra) => { emit('end', { winner, reason: 'test', stats: rows, in: 10, solo: false, ...extra }); emit('lobby', JSON.parse(JSON.stringify(S.lobby))); };
me.alive = true; me.inMatch = true;
endWith(S.id, { awards });
ok(endCalls.join() === 'victory', 'local win -> victory fanfare: ' + endCalls.join());
const aw = el('awards');
ok(!aw.classList.contains('hidden') && aw.children.length === 4, 'four award badges rendered');
ok(aw.children.map(c => c.dataset.award).join() === 'sharpshooter,builder,damage,survivor', 'badge order / ids: ' + aw.children.map(c => c.dataset.award).join());
const txt = (c, cls) => c.children.find(x => x.className === cls);
ok(aw.children.map(c => txt(c, 'at').textContent).join() === 'Sharpshooter,Master Builder,Damage Leader,Survivor', 'titles');
ok(aw.children.map(c => txt(c, 'an').children.find(x => x.className === 'nm').textContent).join() === 'Me,Zed,Pip,Moe', 'player names');
ok(aw.children.map(c => txt(c, 'av').textContent).join() === '7 headshots,23 builds,812 damage,5:01 survived', 'value labels');
const isMe = (c) => /\bme\b/.test(c.className);
ok(aw.children.filter(isMe).length === 1 && isMe(aw.children[0]), 'my own award is highlighted');
ok(aw.children.every(c => c.children.length === 4 && txt(c, 'ico')), 'each badge has an icon, title, name and value');
const html = (await import('node:fs')).readFileSync(PROJECT + '/public/index.html', 'utf8');
ok(html.indexOf('id="podium"') < html.indexOf('id="awards"') && html.indexOf('id="awards"') < html.indexOf('id="stats"'), '#awards sits above #stats (below the podium)');
endCalls.length = 0; endWith('bot1', { awards: awards.slice(0, 2) });
ok(endCalls.join() === 'sting' && aw.children.length === 2, 'someone else wins -> short sting; two awards render fine');
endWith('bot1', { awards: awards.concat(awards) });
ok(aw.children.length === 4, 'at most four badges');
endWith('bot1', {});
ok(aw.children.length === 0 && aw.classList.contains('hidden'), 'no awards in the payload (older server): the strip is hidden');
let threw2 = 0; try { endWith('bot1', { awards: 'junk' }); endWith('bot1', { awards: [null, 5, 'x', { id: 'zzz' }, { id: 'builder', playerId: 'ghost' }] }); } catch (e) { threw2++; console.log(e.stack); }
ok(threw2 === 0 && aw.children.length === 2 && aw.children.every(c => txt(c, 'at').textContent), 'junk / partial award entries never throw (fallback titles)');
sfx.victory = ov; sfx.sting = os;

// ======================================================================== 6. static markup checks
console.log('--- markup');
const pauseHtml = html.slice(html.indexOf('id="pause"'), html.indexOf('id="endScreen"'));
ok(/id="sensRange"[^>]*min="0.4"[^>]*max="2.5"/.test(pauseHtml) && /id="sfxRange"[^>]*min="0"[^>]*max="100"/.test(pauseHtml), 'two range sliders in #pause: sensitivity 0.4..2.5, SFX 0..100');
ok(html.indexOf('id="botsWrap"') < html.indexOf('id="diffWrap"') && html.indexOf('id="diffWrap"') < html.indexOf('id="lobbyHint"'), 'bot skill toggle sits right under the bots row');
const hudHtml = html.slice(html.indexOf('id="hud"'), html.indexOf('id="countdown"'));
ok(['compass', 'streak', 'spectate', 'crosshair', 'cmpTape', 'cmpDeg', 'spName', 'spHp', 'spSh', 'spWpn'].every(id => hudHtml.includes('id="' + id + '"')), 'compass, streak banner and spectator panel are inside #hud');
ok(/#crosshair \{ width: var\(--ch/.test(html), 'the crosshair size is driven by the --ch CSS variable');

finish();
