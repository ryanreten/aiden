// ================================================================== style6 Z2: mocap on the code-built skeleton
// installHeroMocap(THREE, pack) bakes the UAL clips (heroAnim.js: world-space rotation deltas for hips / torso / head / legs, IK from the mocap hand + elbow for the arms) into one channel table
// per hero, ONCE (behind the loading screen). animateHero then samples the tables in place of poseRun / poseJump / poseFall / poseLand: everything else (idle personas, aim IK, glide IK, hit / shoot /
// jump overlays, sway, blink, fall-over) is unchanged, and every hero keeps its procedural poses as the fallback while no pack is installed (TUNE.mocap = 0 switches the tables off).
const MOC = new Map(); // hero key -> { walk, jog, sprint, jump, fall, land }
const MC_CLIPS = { walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop', jump: 'Jump_Start', fall: 'Jump_Loop', land: 'Jump_Land' };
const CHI = { HDY, HX, HZ, HRX, HRY, HRZ, TRX, TRY, TRZ, NRX, NRY, NRZ, LSX, LSY, LSZ, LE, RSX, RSY, RSZ, RE, LTX, LTY, LTZ, LK, RTX, RTY, RTZ, RK };
// write a channel row onto the bones (the one place the pose is applied; animateHero and the speed measurement share it)
function applyChannels(p, cur, gw, wl, wr, ex) {
  const rl = K.th * cos(cur[LTX]) * cos(cur[LTZ]) + K.sh * cos(cur[LTX] + cur[LK]) * cos(cur[LTZ]) + K.foot;
  const rr = K.th * cos(cur[RTX]) * cos(cur[RTZ]) + K.sh * cos(cur[RTX] + cur[RK]) * cos(cur[RTZ]) + K.foot;
  const hy = K.hip + (max(rl, rr) - K.hip) * gw + cur[HDY];
  p.hips.position.set(cur[HX], hy, cur[HZ]); p.hips.rotation.set(cur[HRX], cur[HRY], cur[HRZ]);
  p.torso.rotation.set(cur[TRX], cur[TRY], cur[TRZ]); p.head.rotation.set(cur[NRX], cur[NRY], cur[NRZ]);
  p.armL.sh.rotation.set(cur[LSX], cur[LSY], cur[LSZ]); p.armL.el.rotation.x = cur[LE]; p.armL.hand.rotation.y = wl;
  p.armR.sh.rotation.set(cur[RSX], cur[RSY], cur[RSZ]); p.armR.el.rotation.x = cur[RE]; p.armR.hand.rotation.y = wr;
  p.legL.th.rotation.set(cur[LTX], cur[LTY], cur[LTZ]); p.legL.kn.rotation.x = cur[LK];
  p.legR.th.rotation.set(cur[RTX], cur[RTY], cur[RTZ]); p.legR.kn.rotation.x = cur[RK];
  if (ex) {
    const flat = 0.3 + 0.6 * gw;
    if (ex.ankleL) ex.ankleL.rotation.x = -(cur[LTX] + cur[LK]) * flat;
    if (ex.ankleR) ex.ankleR.rotation.x = -(cur[RTX] + cur[RK]) * flat;
  }
}
// natural ground speed (m/s, world) of a gait table = how fast the planted ankle moves back: playing the table at (real speed / this) keeps the feet on the floor
function measureNat(hk, tbl) {
  const S = makeSkeleton(T, 0xffffff, hk, true), n = tbl.n, dt = tbl.period / n;
  const p = { hips: S.hips, torso: S.torso, head: S.head, armL: { sh: S.arm.L.sh, el: S.arm.L.el, hand: S.arm.L.hand }, armR: { sh: S.arm.R.sh, el: S.arm.R.el, hand: S.arm.R.hand }, legL: { th: S.leg.L.th, kn: S.leg.L.kn }, legR: { th: S.leg.R.th, kn: S.leg.R.kn } };
  const ex = { ankleL: S.leg.L.ft, ankleR: S.leg.R.ft }, pos = [[], []], v = new T.Vector3();
  for (let f = 0; f < n; f++) {
    applyChannels(p, tbl.ch.subarray(f * NCH, (f + 1) * NCH), 1, 0, 0, ex); S.wrap.updateMatrixWorld(true);
    S.leg.L.ft.getWorldPosition(v); pos[0].push([v.y, v.z]); S.leg.R.ft.getWorldPosition(v); pos[1].push([v.y, v.z]);
  }
  let sum = 0, cnt = 0;
  for (const P of pos) {
    const ys = P.map((e) => e[0]), lo = Math.min(...ys), hi = Math.max(...ys), thr = lo + 0.3 * (hi - lo);
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; if (a[0] <= thr && b[0] <= thr) { sum += Math.abs(b[1] - a[1]) / dt; cnt++; } }
  }
  return cnt ? (sum / cnt) * (DIM[hk] || DIM.captain).s : 0;
}
export function installHeroMocap(THREE, pack) {
  init(THREE); initAnim(THREE);
  const fk = makeFK(pack);
  for (const h of HEROES) {
    const D = DIM[h.key], cfg = { K, D, ch: CHI, armIK, NCH, REST, shX: D.shX }, m = {};
    for (const role of Object.keys(MC_CLIPS)) {
      const clip = pack.clips.get(MC_CLIPS[role]); if (!clip) continue;
      const tbl = { n: clip.n, loop: clip.loop, period: clip.n / clip.fps, fps: clip.fps, ch: bakeCodeClip(pack, fk, clip, cfg), phase: 0, nat: 0 };
      if (role === 'walk' || role === 'jog' || role === 'sprint') { tbl.phase = ((gaitPhaseFrame(pack, fk, clip) % clip.n) + clip.n) % clip.n / clip.n; tbl.nat = measureNat(h.key, tbl); }
      m[role] = tbl;
    }
    if (m.walk && m.jog && m.sprint && m.jump && m.fall && m.land) MOC.set(h.key, m);
  }
  return MOC.size;
}
export function heroMocapInfo(key) { const m = MOC.get(key); return m ? { walk: m.walk.nat, jog: m.jog.nat, sprint: m.sprint.nat } : null; }
// add w x (table at frame fr) onto POSE (loop tables wrap, others clamp)
function mcAdd(tbl, fr, w) {
  const n = tbl.n; let f0, f1, k;
  if (tbl.loop) { fr = ((fr % n) + n) % n; f0 = Math.floor(fr); f1 = (f0 + 1) % n; k = fr - f0; } else { fr = fr < 0 ? 0 : fr > n - 1 ? n - 1 : fr; f0 = Math.floor(fr); f1 = f0 + 1 < n ? f0 + 1 : f0; k = fr - f0; }
  const c = tbl.ch, o0 = f0 * NCH, o1 = f1 * NCH;
  for (let i = 0; i < NCH; i++) POSE[i] += w * (c[o0 + i] + (c[o1 + i] - c[o0 + i]) * k);
}
// gait weights from the measured ground speed: walk below ~2.5 m/s (ADS / medkit pace), jog up to ~7, sprint above
function gaitW(v, out) { out[0] = 1 - sstep(1.9, 3.5, v); out[2] = sstep(6.9, 8.0, v); out[1] = max(0, 1 - out[0] - out[2]); }
const _gw = [0, 0, 0];
function mcRun(t, a) {
  const m = a.mc, P = POSE; P.fill(0);
  gaitW(max(a.sp, 0.9), _gw);
  if (_gw[0] > 0.002) mcAdd(m.walk, (a.gph + m.walk.phase) * m.walk.n, _gw[0]);
  if (_gw[1] > 0.002) mcAdd(m.jog, (a.gph + m.jog.phase) * m.jog.n, _gw[1]);
  if (_gw[2] > 0.002) mcAdd(m.sprint, (a.gph + m.sprint.phase) * m.sprint.n, _gw[2]);
  P[HDY] = 0; // grounded: animateHero derives the hips height from the legs
  // orientation warp: the legs run along the real movement direction (psi), the chest stays on the aim line
  P[HRY] += a.psi; P[TRY] -= a.psi * 0.9; P[NRY] -= a.psi * 0.1;
}
function mcJump(t, a) { POSE.fill(0); mcAdd(a.mc.jump, 6 + min(a.rt, 0.45) * 30 * 0.9, 1); POSE[HX] = POSE[HZ] = 0; POSE[HRY] += a.psi * 0.5; POSE[TRY] -= a.psi * 0.45; }
function mcFall(t, a) { POSE.fill(0); mcAdd(a.mc.fall, (a.rt / a.mc.fall.period) * a.mc.fall.n, 1); POSE[HX] = POSE[HZ] = 0; }
function mcLand(t, a) { POSE.fill(0); mcAdd(a.mc.land, 2 + min(a.rt, 0.5) * 30, 1); POSE[HDY] = 0; POSE[HX] = POSE[HZ] = 0; }
const wrapRun = (t, a) => (a.mc ? mcRun(t, a) : poseRun(t, a));
const POSES = [poseIdle, wrapRun, (t, a) => (a.mc ? mcJump(t, a) : poseJump(t)), (t, a) => (a.mc ? mcFall(t, a) : poseFall(t)), poseSky, poseGlide, (t, a) => (a.mc ? mcLand(t, a) : poseLand()), poseCheer, poseDead, poseRun];
export const TUNE = { omF: 0.85, omMax: 17, mocap: 1 }; // r5 g2: cadence factor / cap of the speed-driven step phase (the QA lab sweeps these; see animateHero); style6 Z2: mocap 0 = procedural poses only
