// ---- style6 Z2: FOOT LOCK. While a foot carries the weight (it is the lower one and sweeping backward relative to the body) its ankle is pinned to a point on the ground that stays put while the
// body moves over it: the leg channels are corrected (planar two-bone IK in the hips frame for fore-aft, thigh abduction for sideways), faded in / out in ~40 ms. Only the DIFFERENCE between the
// locked and the free ankle is applied, so an unlocked pose is reproduced exactly. Works on the procedural run as well as the mocap tables (TUNE.lock = 0 switches it off).
let _fA = null, _fR = null, _fq = null;
const _fv = [0, 0, 0], _fip = [0, 0];
function ankleAt(p, leg, ft, o) {
  if (!_fA) { _fA = new T.Matrix4(); _fR = new T.Matrix4(); _fq = new T.Quaternion(); }
  p.hips.updateMatrix(); leg.th.updateMatrix(); leg.kn.updateMatrix(); ft.updateMatrix();
  _fA.copy(p.hips.matrix).multiply(leg.th.matrix).multiply(leg.kn.matrix).multiply(ft.matrix);
  o[0] = _fA.elements[12]; o[1] = _fA.elements[13]; o[2] = _fA.elements[14];
}
function legPlane(y, z, o) { // thigh pitch a and knee flexion k that put the ankle at (y, z) in the leg plane (hips frame, thigh origin = 0): a = at - alpha, k = pi - beta
  const l1 = K.th, l2 = K.sh, D = cl(Math.hypot(y, z), 0.25, (l1 + l2) * 0.999);
  o[0] = Math.atan2(-z, -y) - Math.acos(cl((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1));
  o[1] = PI - Math.acos(cl((l1 * l1 + l2 * l2 - D * D) / (2 * l1 * l2), -1, 1));
}
const _fc = new Float32Array(NCH), _fAk = [[0, 0, 0], [0, 0, 0]], _fa0 = [0, 0], _fa1 = [0, 0];
function footLock(a, p, ex, cur, dt, vx, vz, yaw, sc) {
  const wl = a.fl || (a.fl = [{ on: false, x: 0, z: 0, w: 0, px: 0, pz: 0, ok: false }, { on: false, x: 0, z: 0, w: 0, px: 0, pz: 0, ok: false }]);
  const running = TUNE.lock && ex && ex.ankleL && a.hasPos && a.gw > 0.9 && a.sp > 1.0 && (a.w[B_RUN] + a.w[B_BACK]) > 0.5;
  if (!running && !wl[0].on && !wl[1].on && wl[0].w < 0.01 && wl[1].w < 0.01) { wl[0].ok = wl[1].ok = false; return cur; }
  _fc.set(cur); applyChannels(p, _fc, a.gw, a.wL, a.wR, ex); // the free pose -> bones
  const th = yaw + PI, c = cos(th), sn = sin(th), vcx = (c * vx - sn * vz) / sc, vcz = (sn * vx + c * vz) / sc, vl = Math.hypot(vcx, vcz) || 1;
  const legs = [p.legL, p.legR], fts = [ex.ankleL, ex.ankleR], ch = [[LTX, LTZ, LK], [RTX, RTZ, RK]];
  for (let i = 0; i < 2; i++) ankleAt(p, legs[i], fts[i], _fAk[i]);
  const eh = _fe || (_fe = new T.Euler()), qh = _fq;
  eh.set(_fc[HRX], _fc[HRY], _fc[HRZ]); qh.setFromEuler(eh).invert(); // hips frame
  for (let i = 0; i < 2; i++) {
    const A = _fAk[i], O = _fAk[1 - i], f = wl[i], hI = A[1] - K.foot, hO = O[1] - K.foot;
    const stance = hI <= hO + 0.012 && hI < 0.12;
    if (f.on) { f.x -= vcx * dt; f.z -= vcz * dt; }
    if (f.ok) { // backward relative to the body?
      const dxr = (A[0] - f.px) / dt, dzr = (A[2] - f.pz) / dt, back = (dxr * vcx + dzr * vcz) / vl;
      if (!f.on && running && stance && back < -0.25 * vl) { f.on = true; f.x = A[0]; f.z = A[2]; }
    }
    f.px = A[0]; f.pz = A[2]; f.ok = true;
    if (f.on && (!running || A[1] > O[1] + 0.03 || hI > 0.14 || Math.hypot(f.x - A[0], f.z - A[2]) > 0.34)) f.on = false;
    f.w += ((f.on ? 1 : 0) - f.w) * (1 - Math.exp(-35 * dt));
    if (f.w < 0.01) continue;
    // correction in the hips frame
    _v.set(f.x - A[0], 0, f.z - A[2]).applyQuaternion(qh); const dxh = _v.x, dyh = _v.y, dzh = _v.z;
    _v.set(A[0] - _fc[HX], A[1] - p.hips.position.y, A[2] - _fc[HZ]).applyQuaternion(qh); // ankle relative to the hips, in the hips frame
    const ox = (i ? -1 : 1) * (p.legL.th.position.x ? Math.abs(p.legL.th.position.x) : 0.1);
    const yh = _v.y, zh = _v.z, Dh = Math.hypot(yh, zh);
    legPlane(yh, zh, _fa0); legPlane(yh + dyh, zh + dzh, _fa1);
    const g = f.w, k = ch[i];
    cur = _fc === cur ? cur : cur; // (keep the free channels in `cur`; the corrected row is _fc)
    _fc[k[0]] += cl(_fa1[0] - _fa0[0], -0.7, 0.7) * g; _fc[k[2]] += cl(_fa1[1] - _fa0[1], -0.9, 0.9) * g; _fc[k[1]] += cl(dxh / Math.max(Dh, 0.3), -0.35, 0.35) * g;
  }
  return _fc;
}
let _fe = null;
