import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/heroes.js';
let s = fs.readFileSync(f, 'utf8');
function rep(a, b) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('anchor not unique/found: ' + a.slice(0, 70)); s = s.replace(a, () => b); }

// (a) sprint role
rep("    case 'run': base = B_RUN; tf = 1; break;\n    case 'strafeL'", "    case 'run': case 'sprint': base = B_RUN; tf = 1; break; // style6 Z2: 'sprint' = run at sprint speed (the gait follows the measured speed)\n    case 'strafeL'");

// (b) mocap selection + role clock + back base
rep("  // weights\n  const k = 1 - Math.exp(-(base === B_LAND || role === 'hit' ? 18 : 12) * dt);",
"  // style6 Z2: mocap tables for this hero (null = the procedural poses), the role clock (jump / land poses play from the role's start), back-pedalling keeps the procedural run\n  a.mc = TUNE.mocap ? (MOC.get(rig.extras && rig.extras.key) || null) : null;\n  if (role !== a.rprev) { a.rt = 0; a.rprev = role; } else a.rt += dt;\n  if (a.mc && base === B_RUN && tf < -0.25) base = B_BACK;\n  // weights\n  const k = 1 - Math.exp(-(base === B_LAND || role === 'hit' ? 18 : 12) * dt);");

// (c) phase + warp + turn lean
rep("    if (a.w[B_RUN] > 0.02) a.ph += a.om * dt * min(1, a.w[B_RUN] * 2);\n  }",
"    const wRun = a.w[B_RUN], wBack = a.w[B_BACK];\n    if (wRun + wBack > 0.02) a.ph += a.om * dt * min(1, (wRun + wBack) * 2);\n    if (a.mc) { // style6 Z2: the mocap cycle runs at (speed / the gait's natural ground speed); the legs are turned to the real movement direction (orientation warp)\n      const m = a.mc, v = max(a.sp, 0.9); gaitW(v, _gw);\n      const rate = _gw[0] * v / (m.walk.nat * m.walk.period) + _gw[1] * v / (m.jog.nat * m.jog.period) + _gw[2] * v / (m.sprint.nat * m.sprint.period); // cycles per second\n      a.gph = (a.gph + rate * dt * min(1, wRun * 2)) % 1;\n      const pt = cl(Math.atan2(a.s, max(a.f, 0.02)), -1.35, 1.35) * min(1, wRun * 2);\n      a.psi += (pt - a.psi) * (1 - Math.exp(-10 * dt));\n    } else a.psi = 0;\n    // turn lean (both tracks): into the turn, proportional to speed x heading change rate, at most ~6 degrees\n    if (a.hasPos && speed > 1.5) {\n      const th = Math.atan2(vx, vz);\n      if (a.thv) { let d = th - a.th; d -= 2 * PI * Math.round(d / (2 * PI)); a.om2 += (d / Math.max(dt, 1e-3) - a.om2) * (1 - Math.exp(-8 * dt)); }\n      a.th = th; a.thv = true;\n    } else { a.thv = false; a.om2 *= Math.exp(-8 * dt); }\n    a.lean += (-cl(0.011 * Math.min(a.sp, 9) * a.om2, -0.1, 0.1) - a.lean) * (1 - Math.exp(-6 * dt));\n  }");

// (d) running amount
rep("a.spd += (w[B_RUN] * min(1, max(abs(a.f), abs(a.s))) - a.spd) * k;", "a.spd += ((w[B_RUN] + w[B_BACK]) * min(1, max(abs(a.f), abs(a.s))) - a.spd) * k;");

// lean applied to the targets right after the weighted pose blend (before the aim overlay)
rep("  const w = a.w;\n  a.air = w[B_JUMP]", "  if (a.lean) { const ln = a.lean * min(1, a.spd * 1.5); TGT[TRZ] += ln * 0.65; TGT[HRZ] += ln * 0.35; }\n  const w = a.w;\n  a.air = w[B_JUMP]");

// (e) apply block -> applyChannels
const OLD = "  const rl = K.th * cos(cur[LTX]) * cos(cur[LTZ]) + K.sh * cos(cur[LTX] + cur[LK]) * cos(cur[LTZ]) + K.foot;\n  const rr = K.th * cos(cur[RTX]) * cos(cur[RTZ]) + K.sh * cos(cur[RTX] + cur[RK]) * cos(cur[RTZ]) + K.foot;\n  const hy = K.hip + (max(rl, rr) - K.hip) * a.gw + cur[HDY];\n  p.hips.position.set(cur[HX], hy, cur[HZ]); p.hips.rotation.set(cur[HRX], cur[HRY], cur[HRZ]);\n  p.torso.rotation.set(cur[TRX], cur[TRY], cur[TRZ]); p.head.rotation.set(cur[NRX], cur[NRY], cur[NRZ]);\n  p.armL.sh.rotation.set(cur[LSX], cur[LSY], cur[LSZ]); p.armL.el.rotation.x = cur[LE]; p.armL.hand.rotation.y = a.wL;\n  p.armR.sh.rotation.set(cur[RSX], cur[RSY], cur[RSZ]); p.armR.el.rotation.x = cur[RE]; p.armR.hand.rotation.y = a.wR;\n  p.legL.th.rotation.set(cur[LTX], cur[LTY], cur[LTZ]); p.legL.kn.rotation.x = cur[LK];\n  p.legR.th.rotation.set(cur[RTX], cur[RTY], cur[RTZ]); p.legR.kn.rotation.x = cur[RK];\n  if (ex) {\n    const flat = 0.3 + 0.6 * a.gw;\n    if (ex.ankleL) ex.ankleL.rotation.x = -(cur[LTX] + cur[LK]) * flat;\n    if (ex.ankleR) ex.ankleR.rotation.x = -(cur[RTX] + cur[RK]) * flat;\n    const sy = ex.sway;";
rep(OLD, "  applyChannels(p, cur, a.gw, a.wL, a.wR, ex); // style6 Z2: the bone writes moved into applyChannels (shared with the mocap speed measurement)\n  if (ex) {\n    const sy = ex.sway;");
fs.writeFileSync(f, s); console.log('edit2 ok');
