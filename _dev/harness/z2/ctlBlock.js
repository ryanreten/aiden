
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
      if (Math.abs(phi) > 1.9) { this.back = 1; pt = _cl(phi - Math.sign(phi) * Math.PI, -1.2, 1.2); } else pt = _cl(phi, -1.3, 1.3);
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
