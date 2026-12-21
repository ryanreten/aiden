// style6 Z2 (round 6): ANIMATION PACK + RETARGET. One compact clip pack (public/anim/ual-pack.bin, 24 clips of the CC0 Quaternius Universal Animation Library 1 + 2, 65-bone rig, 30 fps)
// feeds BOTH hero tracks:
//   A) the Universal-Base-Characters heroes (same skeleton): `ubcClips` makes THREE.AnimationClips (full / lower-body / upper-body variants, bone filtered) for the layered controller in visuals.js;
//   B) the code-built heroes (heroes.js, 15 bones, no clavicles / fingers, Euler channels): `bakeCodeHero` retargets every clip ONCE per hero into the channel table that animateHero already
//      understands (world-space rotation deltas for hips / torso / head / legs, an IK solve (heroes.js armIK) for the arms from the mocap hand + elbow positions).
// THREE is injected (initAnim) like in heroes.js, so this file has no imports.
let T = null;
export function initAnim(THREE) { T = THREE; }

// ------------------------------------------------------------------ the pack
// 'UALP' | u32 jsonLen | json | int16 quaternions (n x nb x 4) per clip | float32 pelvis translation (n x 3) per clip
export function decodePack(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x504c4155) throw new Error('not an animation pack'); // 'UALP' little endian
  const jl = dv.getUint32(4, true);
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl)));
  const qBase = 8 + jl, pBase = qBase + j.qBytes, nb = j.bones.length, clips = new Map();
  for (const c of j.clips) {
    clips.set(c.name, { name: c.name, n: c.n, loop: !!c.loop, dur: c.dur, fps: j.fps, q: new Int16Array(buf, qBase + c.qOff, c.n * nb * 4), p: c.pOff >= 0 ? new Float32Array(buf, pBase + c.pOff, c.n * 3) : null });
  }
  const bindQ = new Float32Array(nb * 4), bindP = new Float32Array(nb * 3), idx = new Map();
  for (let b = 0; b < nb; b++) { idx.set(j.bones[b], b); bindQ.set(j.bindQ[b], b * 4); bindP.set(j.bindP[b], b * 3); }
  return { fps: j.fps, bones: j.bones, parent: j.parent, nb, clips, bindQ, bindP, idx };
}
export async function fetchAnimPack(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('animation pack ' + r.status);
  return decodePack(await r.arrayBuffer());
}

// ------------------------------------------------------------------ forward kinematics of the mannequin skeleton
export function makeFK(pack) {
  const nb = pack.nb, par = pack.parent, I = (n) => (n);
  const L = [], W = [], P = [];
  for (let b = 0; b < nb; b++) { L.push(new T.Quaternion()); W.push(new T.Quaternion()); P.push(new T.Vector3()); }
  const bW = [], bP = [], _v = new T.Vector3();
  // bind world pose
  for (let b = 0; b < nb; b++) {
    L[b].fromArray(pack.bindQ, b * 4); _v.fromArray(pack.bindP, b * 3);
    if (par[b] < 0) { W[b].copy(L[b]); P[b].copy(_v); } else { W[b].copy(W[par[b]]).multiply(L[b]); P[b].copy(_v).applyQuaternion(W[par[b]]).add(P[par[b]]); }
  }
  for (let b = 0; b < nb; b++) { bW.push(W[b].clone()); bP.push(P[b].clone()); }
  const pel = pack.idx.get('pelvis'), _a = new T.Quaternion(), _b = new T.Quaternion();
  const fk = {
    nb, par, bindW: bW, bindP: bP, W, P, L, pel,
    // sample clip at a (fractional) frame; loop clips wrap, others clamp. Fills L (local), W (world quaternions), P (world positions)
    sample(clip, fr) {
      const n = clip.n; let f0, f1, k;
      if (clip.loop) { fr = ((fr % n) + n) % n; f0 = Math.floor(fr); f1 = (f0 + 1) % n; k = fr - f0; } else { fr = Math.max(0, Math.min(n - 1, fr)); f0 = Math.min(n - 1, Math.floor(fr)); f1 = Math.min(n - 1, f0 + 1); k = fr - f0; }
      const q = clip.q;
      for (let b = 0; b < nb; b++) {
        const o0 = (f0 * nb + b) * 4, o1 = (f1 * nb + b) * 4;
        _a.set(q[o0], q[o0 + 1], q[o0 + 2], q[o0 + 3]); _b.set(q[o1], q[o1 + 1], q[o1 + 2], q[o1 + 3]);
        L[b].set(_a.x + (_b.x - _a.x) * k, _a.y + (_b.y - _a.y) * k, _a.z + (_b.z - _a.z) * k, _a.w + (_b.w - _a.w) * k).normalize(); // nlerp (frames are 33 ms apart)
      }
      for (let b = 0; b < nb; b++) {
        if (par[b] < 0) { W[b].copy(L[b]); P[b].fromArray(pack.bindP, b * 3); continue; }
        W[b].copy(W[par[b]]).multiply(L[b]);
        if (b === pel && clip.p) { const o0 = f0 * 3, o1 = f1 * 3, p = clip.p; _v.set(p[o0] + (p[o1] - p[o0]) * k, p[o0 + 1] + (p[o1 + 1] - p[o0 + 1]) * k, p[o0 + 2] + (p[o1 + 2] - p[o0 + 2]) * k); } else _v.fromArray(pack.bindP, b * 3);
        P[b].copy(_v).applyQuaternion(W[par[b]]).add(P[par[b]]);
      }
    },
  };
  return fk;
}

// ------------------------------------------------------------------ track B: retarget onto the code-built skeleton
// cfg = { K, D, ch: {HDY, HX, HZ, HRX.., NCH}, armIK, REST (Float32Array) }. Output per clip: Float32Array(n x NCH) of channel angles (exactly what poseRun() etc. write into POSE).
const _q1 = () => new T.Quaternion();
export function bakeCodeClip(pack, fk, clip, cfg) {
  const { K, D, ch, armIK, NCH } = cfg, n = clip.n, out = new Float32Array(n * NCH), nb = pack.nb, id = (s) => pack.idx.get(s);
  const iH = id('pelvis'), iT = id('spine_03'), iHd = id('Head');
  const iU = [id('upperarm_l'), id('upperarm_r')], iF = [id('lowerarm_l'), id('lowerarm_r')], iHa = [id('hand_l'), id('hand_r')], iTh = [id('thigh_l'), id('thigh_r')], iCa = [id('calf_l'), id('calf_r')];
  // limb length ratios (code skeleton internal units / mannequin)
  const bp = fk.bindP, len = (a, b) => bp[a].distanceTo(bp[b]);
  const rArm = (K.a1 + K.a2) / (len(iU[0], iF[0]) + len(iF[0], iHa[0]));
  const rHip = K.hip / bp[iH].y; // hips height ratio (translation of the pelvis)
  const dW = (b) => fk.W[b].clone().multiply(fk.bindW[b].clone().invert()); // world delta of a bone from its bind pose (world frame): the code skeleton's rest world rotation is the identity
  const eu = new T.Euler(), qa = _q1(), qb = _q1(), qc = _q1(), tmp = new T.Vector3(), tmp2 = new T.Vector3(), IKO = [0, 0, 0, 0], inv = _q1();
  const mean = new T.Vector3(); // pelvis lateral / fore-aft mean over the clip (the in-place walk cycles drift a little)
  const pel = [];
  for (let f = 0; f < n; f++) { fk.sample(clip, f); pel.push(fk.P[iH].clone()); mean.add(fk.P[iH]); }
  mean.multiplyScalar(1 / n);
  const prev = new Float32Array(NCH); let hasPrev = false;
  for (let f = 0; f < n; f++) {
    fk.sample(clip, f);
    const o = f * NCH, c = out.subarray(o, o + NCH);
    c.set(cfg.REST);
    // hips (world delta = local rotation: the hips bone hangs on the wrap)
    const Wh = dW(iH); eu.setFromQuaternion(Wh, 'XYZ'); c[ch.HRX] = eu.x; c[ch.HRY] = eu.y; c[ch.HRZ] = eu.z;
    c[ch.HX] = (pel[f].x - mean.x) * rHip; c[ch.HZ] = (pel[f].z - mean.z) * rHip; c[ch.HDY] = (pel[f].y - bp[iH].y) * rHip; // vertical: only used by the airborne poses (animateHero derives the height from the legs on the ground)
    // torso (relative to the hips)
    const Wt = dW(iT); qa.copy(Wh).invert().multiply(Wt); eu.setFromQuaternion(qa, 'XYZ'); c[ch.TRX] = eu.x; c[ch.TRY] = eu.y; c[ch.TRZ] = eu.z;
    // head (relative to the torso)
    const Wd = dW(iHd); qa.copy(Wt).invert().multiply(Wd); eu.setFromQuaternion(qa, 'XYZ'); c[ch.NRX] = eu.x; c[ch.NRY] = eu.y; c[ch.NRZ] = eu.z;
    // legs
    for (let s = 0; s < 2; s++) {
      const Wth = dW(iTh[s]), Wca = dW(iCa[s]);
      qa.copy(Wh).invert().multiply(Wth); eu.setFromQuaternion(qa, 'XYZ');
      const tx = s ? ch.RTX : ch.LTX, ty = s ? ch.RTY : ch.LTY, tz = s ? ch.RTZ : ch.LTZ, kn = s ? ch.RK : ch.LK;
      c[tx] = eu.x; c[ty] = eu.y; c[tz] = eu.z;
      qb.copy(Wth).invert().multiply(Wca); c[kn] = Math.max(0, 2 * Math.atan2(qb.x, qb.w)); // knee hinge about x (flexion = shin back)
    }
    // arms: IK from the mocap hand position + elbow (pole) in the torso frame
    inv.copy(Wt).invert();
    for (let s = 0; s < 2; s++) {
      const sd = s ? -1 : 1, sx = sd * (cfg.shX || D.shX), sy = K.shY;
      tmp.copy(fk.P[iHa[s]]).sub(fk.P[iU[s]]).applyQuaternion(inv).multiplyScalar(rArm);
      tmp2.copy(fk.P[iF[s]]).sub(fk.P[iU[s]]).applyQuaternion(inv);
      armIK(sx, sy, 0, sx + tmp.x, sy + tmp.y, tmp.z, tmp2.x, tmp2.y, tmp2.z, IKO);
      const bx = s ? ch.RSX : ch.LSX, by = s ? ch.RSY : ch.LSY, bz = s ? ch.RSZ : ch.LSZ, be = s ? ch.RE : ch.LE;
      c[bx] = IKO[0]; c[by] = IKO[1]; c[bz] = IKO[2]; c[be] = IKO[3];
    }
    // unwrap against the previous frame (the arm IK angle b = atan2 flips by 2 pi when the arm points up)
    if (hasPrev) for (let i = 0; i < NCH; i++) { let d = c[i] - prev[i]; if (d > Math.PI) c[i] -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); else if (d < -Math.PI) c[i] -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); }
    prev.set(c); hasPrev = true;
  }
  return out;
}

// phase of a locomotion cycle: the frame where the LEFT foot is farthest forward of the pelvis (all gaits share this phase 0, so a walk <-> jog <-> sprint blend does not cross the feet)
export function gaitPhaseFrame(pack, fk, clip) {
  const iL = pack.idx.get('foot_l'), iR = pack.idx.get('foot_r'), iH = pack.idx.get('pelvis'), n = clip.n;
  let best = -1e9, bf = 0; const z = [];
  for (let f = 0; f < n; f++) { fk.sample(clip, f); const v = fk.P[iL].z - fk.P[iR].z; z.push(v); if (v > best) { best = v; bf = f; } }
  // parabolic refine
  const a = z[(bf - 1 + n) % n], b = z[bf], c = z[(bf + 1) % n], den = a - 2 * b + c;
  return bf + (Math.abs(den) > 1e-9 ? 0.5 * (a - c) / den : 0);
}

// ------------------------------------------------------------------ track A: AnimationClips for the Universal Base Characters skeleton (bind by bone name)
export const UBC_LOWER = /^(pelvis|thigh_[lr]|calf_[lr]|foot_[lr]|ball_[lr]|root)$/;
export const UBC_UPPER = /^(spine_0[123]|neck_01|Head|clavicle_[lr]|upperarm_[lr]|lowerarm_[lr]|hand_[lr]|(index|middle|ring|pinky|thumb)_0[123]_[lr])$/;
export const UBC_SPINE = /^(spine_0[123]|neck_01|Head)$/;
// filter: RegExp on the bone name (null = all); posScale: pelvis translation scale (hero pelvis height / mannequin pelvis height), 0 = no translation track; loopEnd: append the first frame at the end of loop clips
export function ubcClip(pack, name, filter, opts) {
  const c = pack.clips.get(name); if (!c) return null;
  opts = opts || {};
  const nb = pack.nb, fps = c.fps, n = c.n, loop = c.loop, tracks = [], nk = loop ? n + 1 : n;
  const t0 = opts.from || 0, tN = opts.to === undefined ? n - 1 : Math.min(n - 1, opts.to);
  const f0 = Math.floor(t0), f1 = loop ? n : Math.max(f0 + 1, Math.ceil(tN)), cnt = f1 - f0 + 1;
  const times = new Float32Array(cnt); for (let i = 0; i < cnt; i++) times[i] = i / fps;
  for (let b = 0; b < nb; b++) {
    const bn = pack.bones[b]; if (filter && !filter.test(bn)) continue;
    const v = new Float32Array(cnt * 4);
    for (let i = 0; i < cnt; i++) { const f = loop ? (f0 + i) % n : Math.min(n - 1, f0 + i), o = (f * nb + b) * 4; for (let k = 0; k < 4; k++) v[i * 4 + k] = c.q[o + k] / 32767; }
    // renormalise (int16 rounding)
    for (let i = 0; i < cnt; i++) { const l = Math.hypot(v[i * 4], v[i * 4 + 1], v[i * 4 + 2], v[i * 4 + 3]) || 1; for (let k = 0; k < 4; k++) v[i * 4 + k] /= l; }
    tracks.push(new T.QuaternionKeyframeTrack(bn + '.quaternion', times, v));
  }
  if (c.p && opts.posScale > 0 && (!filter || filter.test('pelvis'))) {
    const v = new Float32Array(cnt * 3), s = opts.posScale, bp = pack.bindP, ph = pack.idx.get('pelvis');
    for (let i = 0; i < cnt; i++) { const f = loop ? (f0 + i) % n : Math.min(n - 1, f0 + i); for (let k = 0; k < 3; k++) v[i * 3 + k] = c.p[f * 3 + k] * s; }
    tracks.push(new T.VectorKeyframeTrack('pelvis.position', times, v));
  }
  return new T.AnimationClip(opts.name || name, cnt > 1 ? times[cnt - 1] : 1 / fps, tracks);
}

// ------------------------------------------------------------------ track A: the layered controller for the Universal-Base-Characters heroes
const _cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const _ss = (a, b, x) => { const t = _cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function isUbcSkeleton(names) { for (const n of ['pelvis', 'spine_01', 'spine_03', 'neck_01', 'Head', 'upperarm_l', 'lowerarm_r', 'hand_l', 'thigh_r', 'calf_l', 'foot_r', 'ball_l']) if (!names.has(n)) return false; return true; }
// ground speed of a gait clip on the mannequin (planted ball bone, mannequin units = metres): mean backward speed of the lower ball while it is within 5 cm of the lowest height
export function ubcNat(pack, fk, clip) {
  const iL = pack.idx.get('ball_l'), iR = pack.idx.get('ball_r'), n = clip.n, dt = 1 / clip.fps, pos = [[], []];
  for (let f = 0; f < n; f++) { fk.sample(clip, f); pos[0].push([fk.P[iL].y, fk.P[iL].z]); pos[1].push([fk.P[iR].y, fk.P[iR].z]); }
  const lo = Math.min(...pos[0].map((e) => e[0]), ...pos[1].map((e) => e[0]));
  let sum = 0, cnt = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, s0 = pos[0][i][0] <= pos[1][i][0] ? 0 : 1; if ((pos[0][j][0] <= pos[1][j][0] ? 0 : 1) !== s0) continue;
    const a = pos[s0][i], b = pos[s0][j]; if (a[0] > lo + 0.05 || b[0] > lo + 0.05) continue;
    const vz = (b[1] - a[1]) / dt; if (vz < -0.5) { sum += -vz; cnt++; }
  }
  return cnt ? sum / cnt : 0;
}
// o = { posScale (hero pelvis height / mannequin), nat:{walk,jog,sprint} (m/s, mannequin units), phase:{walk,jog,sprint} (0..1) }
export class UbcCtl {
  constructor(pack, mixer, o) {
    this.pack = pack; this.o = o; this.act = {}; this.w = {}; this.tg = {}; this.dur = {}; this.ov = {};
    const ps = o.posScale > 0 ? o.posScale : 0;
    const add = (key, clipName, filter, opts) => {
      const clip = ubcClip(pack, clipName, filter, Object.assign({ name: key, posScale: ps }, opts || {})); if (!clip) return;
      const a = mixer.clipAction(clip); a.setLoop(T.LoopRepeat, Infinity); a.setEffectiveTimeScale(0); a.setEffectiveWeight(0); a.play();
      this.act[key] = a; this.w[key] = 0; this.tg[key] = 0; this.dur[key] = clip.duration;
    };
    for (const [g, c] of [['walk', 'Walk_Loop'], ['jog', 'Jog_Fwd_Loop'], ['sprint', 'Sprint_Loop'], ['idle', 'Idle_Loop']]) { add('L_' + g, c, UBC_LOWER); add('U_' + g, c, UBC_UPPER); }
    add('A_n', 'Pistol_Aim_Neutral', UBC_UPPER); add('A_u', 'Pistol_Aim_Up', UBC_UPPER); add('A_d', 'Pistol_Aim_Down', UBC_UPPER);
    add('F_jump', 'Jump_Start'); add('F_fall', 'Jump_Loop'); add('F_land', 'Jump_Land'); add('F_cheer', 'Dance_Loop'); add('F_dead', 'Death01');
    add('O_hit', 'Hit_Chest', UBC_UPPER); add('O_shoot', 'Pistol_Shoot', UBC_SPINE); add('O_reload', 'Pistol_Reload', UBC_SPINE); add('O_build', 'Interact', UBC_UPPER); add('O_chop', 'Sword_Attack', UBC_UPPER);
    this.role = ''; this.rt = 0; this.gph = 0; this.idleT = 0; this.aimK = 0; this.psi = 0; this.lean = 0; this.th = 0; this.thv = false; this.om2 = 0; this.back = 0; this.m = 0;
    this.gwt = [0, 0, 0];
  }
  fire(name, dur, peak) { this.ov[name] = { t: 0, dur, peak }; }
  gait(v, out) { out[0] = 1 - _ss(1.9, 3.5, v); out[2] = _ss(6.9, 8.0, v); out[1] = Math.max(0, 1 - out[0] - out[2]); }
  // s = { role, speed (m/s, smoothed), fwd, left (movement direction components along the facing, unit), aim (bool), pitch, hasPos, th (heading) }
  update(dt, s) {
    const o = this.o, W = this.w, T_ = this.tg, A = this.act, role = s.role;
    if (role !== this.role) { this.role = role; this.rt = 0; } else this.rt += dt;
    // full-body states (jump / fall / land / dance / death) fade over ~0.15 s and take the ground layers down with them
    T_.F_jump = role === 'jump' ? 1 : 0; T_.F_fall = role === 'fall' || role === 'glide' || role === 'sky' ? 1 : 0; T_.F_land = role === 'land' ? 1 : 0; T_.F_cheer = role === 'cheer' ? 1 : 0; T_.F_dead = role === 'dead' ? 1 : 0;
    const kf = 1 - Math.exp(-dt / (role === 'dead' ? 0.035 : 0.065)); let sumF = 0;
    for (const k of ['F_jump', 'F_fall', 'F_land', 'F_cheer', 'F_dead']) { if (!A[k]) continue; W[k] += (T_[k] - W[k]) * kf; sumF += W[k]; }
    const gs = Math.max(0, 1 - Math.min(1, sumF));
    // ground: lower body = idle / walk / jog / sprint by speed; upper body = the same, or the aim pose layer (bone-filtered clips, so the two layers never fight)
    const v = s.speed, m = _ss(0.35, 1.4, v); this.m = m; const gw = this.gwt; this.gait(Math.max(v, 0.9), gw);
    const ks = 1 - Math.exp(-dt / 0.06);
    const tl = { walk: gw[0] * m, jog: gw[1] * m, sprint: gw[2] * m, idle: 1 - m };
    for (const g in tl) if (A['L_' + g]) W['L_' + g] += (tl[g] - W['L_' + g]) * ks;
    this.aimK += ((s.aim ? 1 : 0) - this.aimK) * (1 - Math.exp(-dt / 0.09));
    const ak = this.aimK, p = _cl((s.pitch || 0) / 0.9, -1, 1), pu = Math.max(0, p), pd = Math.max(0, -p);
    for (const g in tl) { const l = W['L_' + g]; if (A['L_' + g]) A['L_' + g].setEffectiveWeight(l * gs); if (A['U_' + g]) A['U_' + g].setEffectiveWeight(l * (1 - ak) * gs); }
    A.A_n.setEffectiveWeight(ak * (1 - Math.abs(p)) * gs); A.A_u.setEffectiveWeight(ak * pu * gs); A.A_d.setEffectiveWeight(ak * pd * gs);
    for (const k of ['A_n', 'A_u', 'A_d']) A[k].time = 0.07;
    // gait phase: cycles per second = speed / (natural ground speed x clip period); the three gaits share one phase (left foot forward = 0), so a blend never crosses the feet
    const nat = o.nat, ph = o.phase;
    if (m > 0.05) {
      const ve = Math.max(v, 0.9), rate = gw[0] * ve / (nat.walk * this.dur.L_walk) + gw[1] * ve / (nat.jog * this.dur.L_jog) + gw[2] * ve / (nat.sprint * this.dur.L_sprint);
      this.gph = (((this.gph + (this.back ? -1 : 1) * rate * dt * Math.min(1, m * 2)) % 1) + 1) % 1;
    }
    for (const g of ['walk', 'jog', 'sprint']) { const t = ((this.gph + ph[g]) % 1) * this.dur['L_' + g]; A['L_' + g].time = t; A['U_' + g].time = t; }
    this.idleT += dt; A.L_idle.time = A.U_idle.time = this.idleT % this.dur.L_idle;
    // full-body clip times (jump starts when the feet have left the ground; land skips the airborne first frames)
    for (const k of ['F_jump', 'F_fall', 'F_land', 'F_cheer', 'F_dead']) if (A[k]) A[k].setEffectiveWeight(W[k]);
    A.F_jump.time = Math.min(this.dur.F_jump - 0.01, (6 + Math.min(this.rt * 27, 16)) / 30);
    A.F_fall.time = this.rt % this.dur.F_fall; A.F_land.time = Math.min(this.dur.F_land - 0.01, (2 + Math.min(this.rt * 30, 36)) / 30);
    A.F_cheer.time = this.rt % this.dur.F_cheer; A.F_dead.time = Math.min(this.dur.F_dead - 0.01, this.rt);
    // one-shot overlays on the upper body (hit flinch, shot kick, reload dip, build slap, pickaxe swing)
    for (const k of ['hit', 'shoot', 'reload', 'build', 'chop']) {
      const a = A['O_' + k], e = this.ov[k]; if (!a) continue;
      if (!e) { a.setEffectiveWeight(0); continue; }
      e.t += dt; const u = e.t / e.dur;
      if (u >= 1) { delete this.ov[k]; a.setEffectiveWeight(0); continue; }
      a.setEffectiveWeight(e.peak * Math.pow(Math.sin(Math.PI * u), 0.8) * gs);
      const cd = this.dur['O_' + k]; a.time = k === 'build' ? 0.2 + u * Math.min(1.0, cd - 0.25) : Math.min(cd - 0.01, u * cd * (k === 'chop' ? 0.85 : 1));
    }
    // orientation warp (strafe / diagonal / back-pedal: the legs turn to the real movement direction, the chest keeps facing the aim line) and turn lean
    let pt = 0; this.back = 0;
    if (m > 0.3 && s.hasPos) {
      const phi = Math.atan2(s.left, s.fwd);
      if (Math.abs(phi) > 1.9) { this.back = 1; pt = _cl(phi - Math.sign(phi) * Math.PI, -0.9, 0.9); } else pt = _cl(phi, -0.95, 0.95); // <= 54 degrees: more twists the skinned waist
    }
    const ground = !(role === 'jump' || role === 'fall' || role === 'glide' || role === 'sky' || role === 'cheer' || role === 'dead');
    this.psi += (pt * Math.min(1, m * 2) * (ground ? 1 : 0) - this.psi) * (1 - Math.exp(-dt / 0.08));
    if (s.hasPos && v > 1.5 && s.th !== undefined) {
      if (this.thv) { let d = s.th - this.th; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); this.om2 += (d / Math.max(dt, 1e-3) - this.om2) * (1 - Math.exp(-8 * dt)); }
      this.th = s.th; this.thv = true;
    } else { this.thv = false; this.om2 *= Math.exp(-8 * dt); }
    this.lean += (-_cl(0.011 * Math.min(v, 9) * this.om2, -0.1, 0.1) * Math.min(1, m * 1.5) * gs - this.lean) * (1 - Math.exp(-6 * dt));
  }
}
