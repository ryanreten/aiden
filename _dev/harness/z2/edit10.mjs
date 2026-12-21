import fs from 'node:fs';
let s = fs.readFileSync('strip.html', 'utf8');
function rep(a, b) { const i = s.indexOf(a); if (i < 0) throw new Error('nf ' + a.slice(0, 50)); s = s.replace(a, () => b); }
rep("const KEY = q.get('hero') || 'captain'", "const UBC = q.get('ubc') === '1', KEY = q.get('hero') || 'captain'");
rep("  if (MOC) {", "  if (UBC) { V.setHeroModelBase('/z2heroes/'); await V.loadAnimPack('/pub/anim/ual-pack.bin'); await V.loadHeroModels(); log('ubc status', V.heroModelStatus(KEY, 0)); }\n  else if (MOC) {");
rep("  const rig = V.makeCharacter(null, KEY, '#ffffff', { variant: VAR, anim: 'idle' }); scene.add(rig.root);", "  const rig = V.makeCharacter(null, KEY, '#ffffff', { variant: VAR, anim: 'idle' }); scene.add(rig.root); log('rig glb', !!rig.glb, 'ctl', !!(rig.glb && rig.glb.ctl));");
rep("  for (const sh of SHOTS) {", `  for (let i = 0; i < 45; i++) { place(0, 0, 0); V.animateCharacter(rig, { anim: 'idle', yaw: 0, pitch: 0, alive: true, weapon: null }, 1 / 60); renderer.render(scene, camera); await frame(); } // warm-up: shader compile + first frames
  window.__nums = {};
  const slideTest = (name, role, speed, dF, dL, weapon) => { // planted-foot world speed (ball bones for the UBC hero): lower foot, near the floor, moving backward relative to the body
    px = pz = 0; py = 0; const nrm = Math.hypot(dF, dL) || 1, vx = -(dL / nrm) * speed, vz = -(dF / nrm) * speed; const rec = [];
    const bl = rig.glb ? rig.glb.body.getObjectByName('ball_l') : null, br = rig.glb ? rig.glb.body.getObjectByName('ball_r') : null, vl = new THREE.Vector3(), vr = new THREE.Vector3();
    for (let i = 0; i < 400; i++) { step(role, vx * Math.min(1, i / 20), vz * Math.min(1, i / 20), { weapon }); if (i > 120) { rig.root.updateMatrixWorld(true); (bl || rig.extras.ankleL).getWorldPosition(vl); (br || rig.extras.ankleR).getWorldPosition(vr); rec.push({ l: vl.clone(), r: vr.clone(), rx: px, rz: pz }); } }
    const lo = Math.min(...rec.flatMap((e) => [e.l.y, e.r.y])), sl = [], dx = vx / speed, dz = vz / speed, band = bl ? 0.07 : 0.15;
    for (let i = 1; i < rec.length; i++) { const a = rec[i - 1], b = rec[i], s0 = a.l.y <= a.r.y ? 'l' : 'r'; if ((b.l.y <= b.r.y ? 'l' : 'r') !== s0) continue; const p0 = a[s0], p1 = b[s0]; if (!(p0.y < lo + band && p1.y < lo + band)) continue; const rvx = ((p1.x - b.rx) - (p0.x - a.rx)) / dt, rvz = ((p1.z - b.rz) - (p0.z - a.rz)) / dt; if (rvx * dx + rvz * dz > -0.3 * speed) continue; sl.push(Math.hypot(p1.x - p0.x, p1.z - p0.z) / dt); }
    sl.sort((a, b) => a - b); const mean = sl.reduce((a, b) => a + b, 0) / (sl.length || 1);
    window.__nums[name] = { n: sl.length, mean: +mean.toFixed(2), med: +(sl[Math.floor(sl.length / 2)] || 0).toFixed(2), p95: +(sl[Math.floor(sl.length * 0.95)] || 0).toFixed(2), ratio: +(mean / speed).toFixed(2) };
  };
  for (const sh of SHOTS) {
    if (sh === 'slide') { slideTest('walk3.9', 'run', 3.9, 1, 0, wk); slideTest('run6', 'run', 6, 1, 0, wk); slideTest('sprint8.5', 'sprint', 8.5, 1, 0, wk); slideTest('strafeL6', 'strafeL', 6, 0, 1, wk); slideTest('back6', 'back', 6, -1, 0, wk); continue; }`);
rep("  window.__done = true;", "  window.__done = true; window.__log.push('nums ' + JSON.stringify(window.__nums));");
rep("    else if (sh === 'cheer')", "    else if (sh === 'build') { px = pz = 0; warm('aim', 0, 0, 0.5, { weapon: 'ar' }); V.triggerAnim(rig, 'build'); await capture(strip, 8, 5, 'aim', 0, 0, (i) => `build t=${(i * 5 / 60).toFixed(2)}`, { weapon: null }); }\n    else if (sh === 'cheer')");
fs.writeFileSync('strip.html', s); console.log('ok');
