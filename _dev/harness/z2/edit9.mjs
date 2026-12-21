import fs from 'node:fs';
const P = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/';
// heroAnim.js: append the controller
{
  let a = fs.readFileSync(P + 'heroAnim.js', 'utf8');
  if (!a.includes('class UbcCtl')) { a = a.trimEnd() + '\n' + fs.readFileSync(new URL('./ctlBlock.js', import.meta.url), 'utf8'); fs.writeFileSync(P + 'heroAnim.js', a); console.log('ctl appended'); }
}
const f = P + 'visuals.js';
let s = fs.readFileSync(f, 'utf8');
function rep(a, b) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('anchor not unique/found: ' + a.slice(0, 80)); s = s.replace(a, () => b); }

// E1 imports
rep("import { initAnim as initHeroAnim, fetchAnimPack } from './heroAnim.js';", "import { initAnim as initHeroAnim, fetchAnimPack, makeFK, gaitPhaseFrame, isUbcSkeleton, ubcNat, UbcCtl } from './heroAnim.js';");

// E2 template: UBC detection + shoulder height + pelvis bone length
rep("  holder.remove(scene);\n  // clips\n", "  const boneNames = new Set(); let shY = 0, pelLen = 0; // style6 Z2: the UBC (Quaternius Universal Base Characters) skeleton is animated by the layered controller (heroAnim.js UbcCtl) from the shared clip pack\n  for (const o of nodes) { if (o.isBone) boneNames.add(o.name); if (o.name === 'upperarm_l') shY = o.getWorldPosition(_v1).y; if (o.name === 'pelvis') pelLen = o.position.length(); }\n  const ual = isUbcSkeleton(boneNames) && cfg.ual !== false;\n  holder.remove(scene);\n  // clips\n");
rep("    spineAnimated, ref, runSpeed: runRef, runAuto: !cfgRun && !!spd('run'), wofs: wo, armIK: cfg.armIK !== false, hasAim: !!direct.aim, broken: false };",
  "    spineAnimated, ref, runSpeed: runRef, runAuto: !cfgRun && !!spd('run'), wofs: wo, armIK: cfg.armIK !== false, hasAim: !!direct.aim, broken: false, ual, pelLen, gripY: ual ? pos[1] + scale * shY + 0.5 : 0 };");

// E3 controller creation in buildGlbHeroBody
rep("  const at = (i) => (i >= 0 ? nodes[i] : null);\n  let head = at(tpl.idx.head);",
  "  let ctl = null, cb = null;\n  if (tpl.ual && ANIM_PACK) { try { ctl = makeUbcCtl(tpl, mixer); const fb = (n) => body.getObjectByName(n); cb = { pelvis: fb('pelvis'), sp: [fb('spine_01'), fb('spine_02'), fb('spine_03'), fb('neck_01')] }; } catch (e) { ctl = null; console.warn('[anim] ' + tpl.name + ': the animation controller could not be built (' + (e && e.message) + '); using the embedded clips'); } }\n  const at = (i) => (i >= 0 ? nodes[i] : null);\n  let head = at(tpl.idx.head);");
rep("    glb: { tpl, body, holder, skins, spine, spineQ: spine ? spine.quaternion.clone() : null, armR: arm(hand), armL: arm(at(tpl.idx.handL)), lx: null, lz: null, spd: 0, aimK: 0, ikK: 0, dT: 0 } };",
  "    glb: { tpl, body, holder, skins, spine, spineQ: spine ? spine.quaternion.clone() : null, armR: arm(hand), armL: arm(at(tpl.idx.handL)), lx: null, lz: null, spd: 0, aimK: 0, ikK: 0, dT: 0, ctl, cb, glK: 0 } };");

// helper block before heroGlbSpeed
rep("// ---- per-frame hero hooks (called from animateCharacter around mixer.update)",
`// ---- style6 Z2: the layered controller of a UBC hero (shared clip pack): natural gait speeds are measured once per template from the planted ball bone of the mannequin
let _UFK = null;
function makeUbcCtl(tpl, mixer) {
  const pack = ANIM_PACK; if (!_UFK || _UFK.pack !== pack) _UFK = { pack, fk: makeFK(pack) };
  const fk = _UFK.fk;
  if (!tpl.ualInfo) {
    const pi = pack.idx.get('pelvis'), mp = Math.hypot(pack.bindP[pi * 3], pack.bindP[pi * 3 + 1], pack.bindP[pi * 3 + 2]), nat = {}, phase = {};
    for (const [g, c] of [['walk', 'Walk_Loop'], ['jog', 'Jog_Fwd_Loop'], ['sprint', 'Sprint_Loop']]) { const cl = pack.clips.get(c); nat[g] = Math.max(0.3, ubcNat(pack, fk, cl) * tpl.scale); phase[g] = (((gaitPhaseFrame(pack, fk, cl) % cl.n) + cl.n) % cl.n) / cl.n; }
    tpl.ualInfo = { posScale: tpl.pelLen > 0 ? tpl.pelLen / mp : 1, nat, phase };
  }
  return new UbcCtl(pack, mixer, tpl.ualInfo);
}
const _CTL_ROLES = new Set(['jump', 'fall', 'glide', 'sky', 'land', 'cheer', 'dead']);
function heroCtlStep(rig, state, role, dt) {
  const g = rig.glb, p = rig.root.position, c = g.ctl;
  let vx = 0, vz = 0, has = false;
  if (g.lx === null) { g.lx = p.x; g.lz = p.z; }
  if (dt > 0) { vx = (p.x - g.lx) / dt; vz = (p.z - g.lz) / dt; has = true; g.spd += (Math.min(14, Math.hypot(vx, vz)) - g.spd) * Math.min(1, dt * 8); }
  g.lx = p.x; g.lz = p.z;
  const yaw = state.yaw || 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw), d = Math.hypot(vx, vz) || 1;
  const cr = _CTL_ROLES.has(role) ? role : 'ground';
  const aim = state.alive !== false && cr === 'ground' && !!state.weapon && role !== 'chop';
  c.update(dt, { role: cr, speed: g.spd, fwd: (vx * fx + vz * fz) / d, left: (vx * fz - vz * fx) / d, aim, pitch: state.pitch || 0, hasPos: has && g.spd > 0.4, th: Math.atan2(vx, vz) });
  rig.wrap.rotation.z = c.lean;
}
const _yq = new THREE.Quaternion(), _yaxis = new THREE.Vector3(0, 1, 0);
function heroYawBone(b, ang) { // rotate a bone about the world up axis and keep its local quaternion consistent
  if (!b || !b.parent) return;
  b.getWorldQuaternion(_q2); _q2.premultiply(_yq.setFromAxisAngle(_yaxis, ang)); b.quaternion.copy(b.parent.getWorldQuaternion(_q3).invert()).multiply(_q2); b.updateMatrixWorld(true);
}

// ---- per-frame hero hooks (called from animateCharacter around mixer.update)`);

// E4 animateCharacter
rep("  if (rig.actions) {\n    play(rig, role, role === 'dead' ? 0.1 : 0.25);\n    if (rig.glb) heroGlbSpeed(rig, role, dt);\n    rig.mixer.update(dt);\n    if (rig.glb) heroGlbAfter(rig, state, role, dt); // spine pitch, arm IK for guns, procedural fall-over\n  } else",
  "  if (rig.glb && rig.glb.ctl) { // style6 Z2: UBC hero = layered controller (no crossFade actions: the controller owns every weight)\n    heroCtlStep(rig, state, role, dt);\n    rig.mixer.update(dt);\n    heroGlbAfter(rig, state, role, dt);\n  } else if (rig.actions) {\n    play(rig, role, role === 'dead' ? 0.1 : 0.25);\n    if (rig.glb) heroGlbSpeed(rig, role, dt);\n    rig.mixer.update(dt);\n    if (rig.glb) heroGlbAfter(rig, state, role, dt); // spine pitch, arm IK for guns, procedural fall-over\n  } else");
rep("k = (rig._ha && rig._ha.mc ? 0.07 : 0.17) * rig.squashPow;", "k = ((rig._ha && rig._ha.mc) || (rig.glb && rig.glb.ctl) ? 0.07 : 0.17) * rig.squashPow;");
rep("if (rig.glb) rig.glider.position.y = rig.glb.tpl.height + 0.7;", "if (rig.glb) rig.glider.position.y = rig.glb.tpl.gripY || rig.glb.tpl.height + 0.7;");

// E5 heroGlbAfter
rep("  const pitching = g.spine && g.aimK > 0.01, ik = g.ikK > 0.01;", "  const ctl = g.ctl, pitching = g.spine && g.aimK > 0.01 && !ctl, ik = g.ikK > 0.01 && !(ctl && ctl.ov.build);\n  if (ctl && Math.abs(ctl.psi) > 0.01) { rig.root.updateMatrixWorld(true); heroYawBone(g.cb.pelvis, ctl.psi); g.cb.sp.forEach((b, i) => heroYawBone(b, -ctl.psi * [0.35, 0.3, 0.25, 0.1][i])); } // orientation warp: legs along the movement, chest on the aim line");
rep("  const proc = role === 'dead' && !g.tpl.direct.dead;", "  if (ctl) { // glide hold: both hands on the glider bar (mocap legs + torso, the arms are solved onto the grips)\n    g.glK += ((role === 'glide' && rig.glider && rig.glider.visible && g.armR && g.armL ? 1 : 0) - g.glK) * Math.min(1, dt * 9);\n    if (g.glK > 0.01) {\n      rig.root.updateMatrixWorld(true); rig.glider.updateMatrixWorld(true);\n      _ikLat.set(1, 0, 0).applyQuaternion(rig.facing.getWorldQuaternion(_q2));\n      rig.glider.localToWorld(_ikT.set(-0.25, 0, 0)); _ikPole.set(0, -0.8, 0).addScaledVector(_ikLat, 0.6); heroArmIK(g.armR, _ikT, _ikPole, g.glK); // hero right = model -X\n      rig.glider.localToWorld(_ikT.set(0.25, 0, 0)); _ikPole.set(0, -0.8, 0).addScaledVector(_ikLat, -0.6); heroArmIK(g.armL, _ikT, _ikPole, g.glK);\n    }\n  }\n  const proc = role === 'dead' && !g.tpl.direct.dead && !ctl;");

// E6 triggerAnim
rep("  if (!rig.actions && rig.heroAnim && (role === 'land' || role === 'hit' || role === 'shoot'))", "  if (rig.glb && rig.glb.ctl) { // style6 Z2: UBC hero overlays\n    const c = rig.glb.ctl;\n    if (role === 'land') { rig.oneShot = 'land'; rig.oneShotT = 0.42; } else if (role === 'hit') c.fire('hit', 0.45, 0.85); else if (role === 'shoot') c.fire('shoot', 0.22, 0.75); else if (role === 'chop') c.fire('chop', 0.55, 1); else if (role === 'build') c.fire('build', 0.5, 0.9); else if (role === 'reload') c.fire('reload', 1.6, 0.6);\n    return;\n  }\n  if (!rig.actions && rig.heroAnim && (role === 'land' || role === 'hit' || role === 'shoot'))");
fs.writeFileSync(f, s); console.log('edit9 ok');
