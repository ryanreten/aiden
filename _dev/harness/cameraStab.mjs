// cameraStab (round 5, G2): deterministic camera-steadiness tests on the fake clock (no GPU, no frame-time noise). Pins the camera fixes:
//  - collision pull-in is eased (no one-frame 1-3 m snaps when a wall edge / pole / trunk crosses the view ray), has hysteresis (an edge that flickers on / off does not make a sawtooth)
//  - ledge auto-steps, step-downs and ramps are eased in the camera height (no 0.45 m snap)
//  - the shake is small and smooth, a server correction is blended without a kick
// Usage: node --import ./register.mjs cameraStab.mjs [port]      A/B against an older copy: GAME_JS=C:/.../public/game_g2old.js node --import ./register.mjs cameraStab.mjs [port]
import * as X from './clientEnv.mjs';
const { A, advance, emit, mkTile, enterMatch, ok, note, finish, FRAME_MS, stepFrame, mouseEvent } = X;
const S = A.S, me = S.me, cam = A.camera, K = S.keys;
const OLD = !!process.env.GAME_JS;
const SOL = [];
// fixture: stairs (rise 0.8 like the server), a platform, three ledges, a colonnade, a thin wall, a roof slab
for (let k = 0; k < 4; k++) SOL.push([-6.9, 0, -10 + k * 0.9, -5.1, (k + 1) * 0.8, -10 + (k + 1) * 0.9, 'st']);
SOL.push([-8, 0, -6.4, -4, 3.2, -2, 'plat']);
SOL.push([4, 0, -10, 6, 0.3, -8, 'l30'], [4, 0, -6, 6, 0.45, -4, 'l45'], [4, 0, -2, 6, 0.2, 0, 'l20']);
for (let z = -10; z <= 10; z += 2.4) SOL.push([9.6, 0, z, 10.1, 3, z + 0.5, 'pil']);
SOL.push([-0.15, 0, 1, 0.15, 3, 11, 'wall']);
SOL.push([0.5, 3, 2, 3.5, 3.3, 11, 'roof']);
const plaza = [-2, -1, 0, 1, 2].flatMap(gx => [-2, -1, 0, 1, 2].map(gz => mkTile(gx, gz, gx === 0 && gz === 0 ? { solids: SOL } : {})));
emit('tiles', { now: Date.now() + S.srvOff, reset: true, add: plaza, warn: [], drop: [], gone: [] });
enterMatch(); S.locked = true; me.yaw = 0; me.pitch = -0.12; me.pos.set(0, 0, 40); advance(500);
const SB = A.S.world.solidBoxes;

const put = (x, z, yaw, pitch = -0.12, y = 0) => { me.pos.set(x, y, z); me.vel.set(0, 0, 0); me.yaw = yaw; me.pitch = pitch; me.onGround = true; K.KeyW = K.KeyA = K.KeyS = K.KeyD = K.ShiftLeft = K.Space = false; };
const jumpHook = () => { if (me.onGround && !jumpHook.d) { jumpHook.d = true; K.Space = true; } else if (!me.onGround) { K.Space = false; jumpHook.d = false; } };
// run `ms` of 60 fps frames (or a dt pattern), record camera + player each frame
function rec(ms, hook, dts) {
  const rows = []; let t = 0, i = 0;
  while (t < ms) { const dt = dts ? dts[i % dts.length] : FRAME_MS; if (hook) hook(i, t); stepFrame(dt); t += dt; i++; const c = cam.position; rows.push([c.x, c.y, c.z, me.pos.x, me.pos.y, me.pos.z, me.yaw, me.onGround ? 1 : 0, S.shake, dt, cam.fov]); }
  return rows;
}
// metrics: the offset camera - player in the player's yaw frame (right, up, forward); per-frame change normalised to a 60 fps frame
function met(rows) {
  const loc = rows.map(r => { const yaw = r[6], ox = r[0] - r[3], oy = r[1] - r[4], oz = r[2] - r[5], c = Math.cos(yaw), s = Math.sin(yaw); return [ox * c - oz * s, oy, -(ox * -s + oz * -c)]; });
  let mo = 0, mcy = 0, mpy = 0, mxs = 0, shk = 0; let rev = 0, prev = null;
  for (let i = 1; i < rows.length; i++) {
    const k = 16.667 / rows[i][9];
    const d = [loc[i][0] - loc[i - 1][0], loc[i][1] - loc[i - 1][1], loc[i][2] - loc[i - 1][2]];
    mo = Math.max(mo, Math.hypot(d[0], d[1], d[2]) * k);
    mcy = Math.max(mcy, Math.abs(rows[i][1] - rows[i - 1][1]) * k); mpy = Math.max(mpy, Math.abs(rows[i][4] - rows[i - 1][4]) * k);
    mxs = Math.max(mxs, Math.hypot(rows[i][0] - rows[i - 1][0], rows[i][1] - rows[i - 1][1], rows[i][2] - rows[i - 1][2]) * k);
    shk = Math.max(shk, rows[i][8]);
    if (prev) for (let a = 0; a < 3; a++) if (Math.abs(prev[a]) > 0.0015 && Math.abs(d[a]) > 0.0015 && prev[a] * d[a] < 0) rev++;
    prev = d;
  }
  const f = (v) => +(v * 1000).toFixed(1);
  return { off_mm: f(mo), camDY_mm: f(mcy), playerDY_mm: f(mpy), camStep_mm: f(mxs), rev, shake_mm: f(shk), dur: rows.length };
}
const out = {};
const ROWS = {};
function sc(name, setup, ms, hook, dts, pre = 0) { setup(); advance(900); if (pre) { let t = 0, j = 0; while (t < pre) { if (hook) hook(-1 - j, -t); stepFrame(FRAME_MS); t += FRAME_MS; j++; } } const rows = rec(ms, hook, dts); ROWS[name] = rows; const m = met(rows); out[name] = m; console.log(`${OLD ? 'OLD' : 'NEW'} ${name.padEnd(22)} offset step ${m.off_mm} mm/frame, cam dy ${m.camDY_mm}, player dy ${m.playerDY_mm}, cam step ${m.camStep_mm}, reversals ${m.rev}, shake ${m.shake_mm} mm`); K.KeyW = K.KeyA = K.KeyS = K.KeyD = K.ShiftLeft = K.Space = false; return m; }
const IRR = [16, 17, 14, 22, 12, 33, 16, 17, 16, 25, 13, 16]; // irregular frame times (avg ~18 ms)

// ---- flat ground (no regression)
sc('flat walk', () => put(30, 50, 0), 3000, () => { K.KeyW = true; }, undefined, 600);
const wf = out['flat walk'];
sc('flat sprint', () => put(30, 50, 0), 2500, () => { K.KeyW = true; K.ShiftLeft = true; }, undefined, 700);
sc('flat walk (irregular dt)', () => put(30, 50, 0), 3000, () => { K.KeyW = true; }, IRR, 600);

// ---- ledges: auto-step up (0.3 / 0.45) and step down
const l = sc('ledges', () => put(5, -17, Math.PI), 3200, () => { K.KeyW = true; }, undefined, 500);
// ---- stairs: 0.8 m steps are jumped; the camera follows the jumps and must not add snaps
const st = sc('stairs (jumping)', () => put(-6, -13, Math.PI, -0.15), 4000, (i) => { K.KeyW = true; jumpHook(); });
// ---- walking along obstacles
const col = sc('colonnade walk', () => put(8.7, -11, Math.PI), 3000, () => { K.KeyW = true; }, undefined, 500);
const colr = sc('colonnade sprint', () => put(8.7, -11, Math.PI), 2200, () => { K.KeyW = true; K.ShiftLeft = true; }, undefined, 500);
const wallR = sc('wall on the shoulder side', () => put(0.9, -4, Math.PI), 2400, () => { K.KeyW = true; }, undefined, 500);
const wallL = sc('wall on the far side', () => put(-0.9, -4, Math.PI), 2400, () => { K.KeyW = true; }, undefined, 500);
const under = sc('under the roof slab', () => put(2.0, -4, Math.PI), 3000, () => { K.KeyW = true; }, undefined, 500);
// ---- turning with the mouse beside a wall / pillar: the view ray sweeps across box edges
const turnW = sc('turn beside the wall', () => put(1.5, 6, 0), 3000, (i) => { mouseEvent('mousemove', { movementX: (Math.floor(i / 70) % 2 ? -1 : 1) * 12, movementY: 0 }); });
const turnP = sc('turn beside a pillar', () => put(9.0, 0.3, 0), 3000, (i) => { mouseEvent('mousemove', { movementX: (Math.floor(i / 90) % 2 ? -1 : 1) * 7, movementY: 0 }); });
const turnPi = sc('turn + walk (irregular)', () => put(9.0, -14, Math.PI), 3500, (i) => { K.KeyW = true; mouseEvent('mousemove', { movementX: (Math.floor(i / 60) % 2 ? -1 : 1) * 6, movementY: 0 }); }, IRR, 500);

// ---- hysteresis: a thin box that appears / disappears in the view ray every other frame (an edge at the limit) must not make the lens distance saw-tooth
{
  put(20, 30, 0, -0.05); advance(1200);
  const pole = [20.7, 0, 33.2, 21.0, 3, 33.5, 'flick']; // 3.4 m behind the pivot, narrower than the 0.5 m pad: the view ray hits it whenever it is present
  const dist = [];
  for (let i = 0; i < 160; i++) {
    if (i % 2 === 0) SB.push(pole); else { const j = SB.indexOf(pole); if (j >= 0) SB.splice(j, 1); }
    stepFrame(FRAME_MS);
    const c = cam.position, r = [Math.cos(me.yaw), 0, -Math.sin(me.yaw)];
    dist.push(Math.hypot(c.x - (me.pos.x + r[0] * 0.85), c.y - (me.pos.y + 1.6), c.z - (me.pos.z + r[2] * 0.85)));
  }
  { const j = SB.indexOf(pole); if (j >= 0) SB.splice(j, 1); }
  const tail = dist.slice(40); const dd = [];
  for (let i = 1; i < tail.length; i++) dd.push(Math.abs(tail[i] - tail[i - 1]));
  const maxd = Math.max(...dd) * 1000, rng = (Math.max(...tail) - Math.min(...tail)) * 1000;
  let rv = 0, pd = 0; for (let i = 1; i < tail.length; i++) { const d = tail[i] - tail[i - 1]; if (Math.abs(d) > 0.0003 && Math.abs(pd) > 0.0003 && d * pd < 0) rv++; if (Math.abs(d) > 0.0003) pd = d; }
  console.log(`${OLD ? 'OLD' : 'NEW'} flicker: lens distance ${dist[0].toFixed(2)} -> ${tail[tail.length - 1].toFixed(2)} m; steady-state frame change max ${maxd.toFixed(1)} mm, range ${rng.toFixed(1)} mm, direction reversals ${rv} in ${tail.length} frames`);
  out.flicker = { maxd, rng, rv };
  advance(1500);
}

// ---- ramp (player build): the camera follows the slope without a kick
{
  const rampKey = (gx, gz) => `${gx},${gz}|ramp`;
  emit('build', { key: rampKey(-15, -3), mat: 'wood', dir: 0, lvl: 0 });
  sc('ramp (placed ramps)', () => put(-58, -15, Math.PI, -0.12), 1300, () => { K.KeyW = true; });
}

// ---- damage shake (6 hits / s) and a server correction
const dmg = sc('damage while standing', () => put(30, 30, 0), 3500, (i) => { if (i % 10 === 5) emit('dmg', { to: S.id, by: null, hp: 90, sh: 0, storm: false }); });
const dmgw = sc('damage while walking', () => put(30, 50, 0), 3500, (i) => { K.KeyW = true; if (i % 10 === 5) emit('dmg', { to: S.id, by: null, hp: 90, sh: 0, storm: false }); }, undefined, 600);
const corr = sc('0.7 m correction while walking', () => put(30, 50, 0), 2500, (i) => { K.KeyW = true; if (i === 60) emit('correct', { p: [me.pos.x + 0.6, me.pos.y, me.pos.z + 0.4] }); }, undefined, 600);
const corrBig = sc('2.4 m correction', () => put(30, 30, 0), 2000, (i) => { if (i === 30) emit('correct', { p: [me.pos.x + 2.0, me.pos.y, me.pos.z - 1.3] }); });
// jump landing: dip but no shake
const jl = sc('jump + landing', () => put(30, 50, 0), 2500, (i) => { if (i === 30) K.Space = true; if (i === 33) K.Space = false; });
if (process.env.DBG) { const rows = ROWS[process.env.DBG]; const w = []; for (let i = 1; i < rows.length; i++) { const a = rows[i - 1], b = rows[i], k = 16.667 / b[9]; w.push([Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * k, i]); } w.sort((a, b) => b[0] - a[0]); for (const [m, i] of w.slice(0, 4)) { console.log('DBG frame', i, 'step', (m * 1000).toFixed(0), 'mm'); for (let j = i - 2; j <= i + 1; j++) { const r = rows[j]; console.log('  ', j, 'dt', r[9].toFixed(1), 'cam', r[0].toFixed(2), r[1].toFixed(2), r[2].toFixed(2), 'p', r[3].toFixed(2), r[4].toFixed(2), r[5].toFixed(2), 'yaw', r[6].toFixed(2)); } } }

// ---- assertions (limits chosen from the OLD numbers: see ARENA_NOTES 'g2r5'). In OLD mode only the numbers are printed.
if (!OLD) {
  ok(wf.off_mm < 3 && out['flat sprint'].off_mm < 3, `flat walk / sprint (after the start): the camera offset is constant, < 3 mm per frame (${wf.off_mm} / ${out['flat sprint'].off_mm})`);
  ok(out['flat walk (irregular dt)'].off_mm < 15, `flat walk with irregular frame times (12-33 ms): offset change < 15 mm per 60 Hz frame (${out['flat walk (irregular dt)'].off_mm})`);
  ok(l.camDY_mm < 110, `ledge auto-steps (0.3 / 0.45 m) and step-downs: the camera height changes < 110 mm per frame (${l.camDY_mm}; the body itself snaps ${l.playerDY_mm})`);
  ok(st.camDY_mm < 260, `stairs climbed by jumping: the camera height changes < 260 mm per frame (${st.camDY_mm}; the body itself moves ${st.playerDY_mm})`);
  ok(col.off_mm < 150 && colr.off_mm < 150, `colonnade: the lens never snaps (offset change ${col.off_mm} / ${colr.off_mm} mm per frame, limit 150)`);
  ok(wallR.off_mm < 330 && wallL.off_mm < 60, `walking along a thin wall: no shoulder / lens snap (${wallR.off_mm} / ${wallL.off_mm} mm per frame)`);
  ok(under.off_mm < 150, `walking under a roof slab: no snap (${under.off_mm})`);
  ok(turnW.off_mm < 330 && turnP.off_mm < 330 && turnPi.off_mm < 330, `turning with the mouse beside a wall / pillar: the lens is eased, no snap (${turnW.off_mm} / ${turnP.off_mm} / ${turnPi.off_mm} mm per frame, limit 330; the old code snapped 1-3.6 m)`);
  ok(out.flicker.rv <= 2 && out.flicker.maxd < 20, `hysteresis: an edge flickering on / off every frame gives no saw-tooth in the lens distance (${out.flicker.rv} direction reversals, max frame change ${out.flicker.maxd.toFixed(1)} mm)`);
  ok(out['ramp (placed ramps)'].camDY_mm < 150, `walking up a built ramp: smooth camera height (${out['ramp (placed ramps)'].camDY_mm} mm per frame)`);
  ok(dmg.off_mm < 40 && dmgw.off_mm < 60 && dmg.shake_mm <= 60, `damage shake is small and smooth: ${dmg.off_mm} / ${dmgw.off_mm} mm per frame, peak amplitude ${dmg.shake_mm} mm`);
  ok(corr.off_mm < 50, `a 0.7 m server correction while walking: no kick (${corr.off_mm} mm per frame)`);
  ok(corrBig.off_mm < 80, `a 2.4 m server correction: eased (${corrBig.off_mm} mm per frame)`);
  ok(jl.shake_mm === 0, `an ordinary jump landing does not shake the camera (shake ${jl.shake_mm} mm)`);
}
finish();
