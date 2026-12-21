p = 'scout.html'
s = open(p, encoding='utf8').read()

def rep(old, new, cnt=1):
    global s
    assert s.count(old) == cnt, (old[:70], s.count(old))
    s = s.replace(old, new)

# 1. play(): one action per clip name, stop the others
rep("""  hero.play = (name, t, loop = true) => {
    const a = hero.mixer.clipAction(hero.retarget(name)); a.reset().play(); a.paused = true; a.time = (t % a.getClip().duration); a.setEffectiveWeight(1); hero.mixer.update(0); return a;
  };""",
"""  hero.play = (name, t, loop = true) => {
    hero.mixer.stopAllAction();
    const clip = hero.clips[name] || (hero.clips[name] = hero.retarget(name));
    const a = hero.mixer.clipAction(clip); a.reset().play(); a.paused = true; a.time = (t % clip.duration); a.setEffectiveWeight(1); hero.mixer.update(0); return a;
  };""")
rep("const hero = { cfg, group, root, body, skel, mixer: new THREE.AnimationMixer(root), actions: {},", "const hero = { cfg, group, root, body, skel, mixer: new THREE.AnimationMixer(root), actions: {}, clips: {},")

# 2. att(): attach in a bind-pose character-space frame (bone local axes are rotated)
rep("""  const att = (n, obj, p, r, s) => { const b = bone(n); if (p) obj.position.set(...p); if (r) obj.rotation.set(...r); if (s) obj.scale.set(...s); b.add(obj); obj.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); return obj; };""",
"""  root.updateMatrixWorld(true);
  const att = (n, obj, p, r, s) => { // p / r / s are in CHARACTER space at the bind pose (x = character left, y = up, z = forward); the wrapper cancels the bone's own rotated axes
    const b = bone(n); const w = new THREE.Group(); const q = new THREE.Quaternion(); b.getWorldQuaternion(q); w.quaternion.copy(q.invert());
    if (p) obj.position.set(...p); if (r) obj.rotation.set(...r); if (s) obj.scale.set(...s); w.add(obj); b.add(w); obj.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); return obj; };""")
# brow colour follows hair
rep("  if (cfg.browColor) brows.material = brows.material.clone(), brows.material.color.set(cfg.browColor);",
    "  { const bc = cfg.browColor || cfg.hairColor; if (bc) { brows.material = brows.material.clone(); brows.material.color.set(bc); } }")

# accessory offsets (character space, head bone origin = base of the skull, crown ~ +0.21)
rep("hat.add(brim, crown); const plume = box(0.02, 0.2, 0.01, 0xf2f2f2); plume.position.set(0.1, 0.16, 0); plume.rotation.z = -0.5; hat.add(plume); att('Head', hat, [0, 0.12, 0.02], [0, 0, 0]);",
    "hat.add(brim, crown); const plume = box(0.02, 0.2, 0.01, 0xf2f2f2); plume.position.set(0.1, 0.16, 0); plume.rotation.z = -0.5; hat.add(plume); att('Head', hat, [0, 0.17, 0.0], [-0.08, 0, 0]);")
rep("att('Head', helm, [0, 0.06, 0.025]);", "att('Head', helm, [0, 0.1, 0.0]);")
rep("att('neck_01', ring, [0, 0.03, 0.03]);", "att('neck_01', ring, [0, 0.0, 0.0]);")
rep("const head = box(0.2, 0.17, 0.2, 0xeef0f6, { metalness: 0.5, roughness: 0.3 }); att('Head', head, [0, 0.07, 0.01]);",
    "const head = box(0.21, 0.2, 0.22, 0xeef0f6, { metalness: 0.5, roughness: 0.3 }); att('Head', head, [0, 0.1, 0.0]);")
rep("const visor = box(0.17, 0.07, 0.02, 0xff2fb0, { emissive: 0xff2fb0 }); att('Head', visor, [0, 0.075, 0.115]);",
    "const visor = box(0.17, 0.07, 0.02, 0xff2fb0, { emissive: 0xff2fb0 }); att('Head', visor, [0, 0.11, 0.115]);")
rep("att('Head', ant, [0, 0.22, 0]); const tip = sph(0.02, 0xff2fb0, { emissive: 0xff2fb0 }); att('Head', tip, [0, 0.285, 0]);",
    "att('Head', ant, [0, 0.27, 0]); const tip = sph(0.02, 0xff2fb0, { emissive: 0xff2fb0 }); att('Head', tip, [0, 0.34, 0]);")
rep("toque.add(band, puff); att('Head', toque, [0, 0.13, 0.0]);", "toque.add(band, puff); att('Head', toque, [0, 0.2, 0.0]);")
rep("cap.add(dome, peak); att('Head', cap, [0, 0.11, 0.0]);", "cap.add(dome, peak); att('Head', cap, [0, 0.17, 0.0]);")
# sparkle hood: only the back / top of a sphere so the face stays visible
rep("const hood = sph(0.16, 0x1f2a7a); hood.scale.set(1, 0.95, 1); att('Head', hood, [0, 0.06, -0.015]);",
    "const hood = new THREE.Mesh(new THREE.SphereGeometry(0.155, 28, 18, Math.PI * 0.62, Math.PI * 1.76, 0, Math.PI * 0.72), new THREE.MeshStandardMaterial({ color: 0x1f2a7a, roughness: 0.7, side: THREE.DoubleSide })); att('Head', hood, [0, 0.1, -0.012]);")
rep("att('Head', horn, [0, 0.27, 0.07], [0.25, 0, 0]);", "att('Head', horn, [0, 0.3, 0.07], [0.25, 0, 0]);")
rep("att('Head', ear, [sx * 0.085, 0.24, -0.02], [0, 0, -sx * 0.25]);", "att('Head', ear, [sx * 0.085, 0.27, -0.02], [0, 0, -sx * 0.25]);")

# 4. ortho camera: top / bottom are relative to the camera
rep("const cx = new THREE.OrthographicCamera(-hw, hw, 0.9 + hh / 2, 0.9 - hh / 2, 0.1, 50);", "const cx = new THREE.OrthographicCamera(-hw, hw, hh / 2, -hh / 2, 0.1, 50);")

# 5. glide: rotate in character space
rep("""      bn('upperarm_r').quaternion.premultiply(q(A * sg)); bn('upperarm_l').quaternion.premultiply(q(-A * sg));
      h.group.position.set((i - 2.5) * 1.3, 0.0, 0); h.group.rotation.y = -0.5; h.group.updateMatrixWorld(true);
      label('arms ' + (A * sg).toFixed(1) + ' rad ' + ax, h.group.position.x);""",
"""      const rotChar = (b, axis, ang) => { h.group.updateMatrixWorld(true); const pq = new THREE.Quaternion(); b.parent.getWorldQuaternion(pq); const R = new THREE.Quaternion().setFromAxisAngle(axis, ang); b.quaternion.premultiply(pq).premultiply(R).premultiply(pq.clone().invert()); };
      const Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0);
      rotChar(bn('upperarm_r'), Z, -A); rotChar(bn('upperarm_l'), Z, A);
      if (i >= 3) { rotChar(bn('upperarm_r'), X, -0.5); rotChar(bn('upperarm_l'), X, -0.5); } // arms a little forward
      h.group.position.set((i - 2.5) * 1.3, 0.0, 0); h.group.rotation.y = -0.5; h.group.updateMatrixWorld(true);
      label('arms up ' + A.toFixed(1) + ' rad' + (i >= 3 ? ' +fwd' : ''), h.group.position.x);""")
rep("const vars = [[2.2, 1], [2.8, 1], [3.2, 1], [2.2, -1], [2.8, -1], [3.2, -1]];", "const vars = [[2.4, 1], [2.8, 1], [3.1, 1], [2.4, 1], [2.8, 1], [3.1, 1]];")

# 7. bench: GPU-inclusive render time (gl.finish), not vsync bound
rep("hs.forEach(h => h.mixer.update(dt)); renderer.info.reset(); renderer.render(scene, cam); if (f === frames - 1)",
    "hs.forEach(h => h.mixer.update(dt)); renderer.info.reset(); const tr = performance.now(); renderer.render(scene, cam); gl.finish(); rms.push(performance.now() - tr); if (f === frames - 1)")
rep("const ts = []; let last = performance.now(); let calls = 0, tris = 0;\n      for (let f = 0; f < frames; f++) {\n        await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); const dt = (now - last) / 1000; last = now; ts.push(now);\n        hs.forEach(h => h.mixer.update(dt)); renderer.info.reset(); const tr",
    "const ts = [], rms = []; let last = performance.now(); let calls = 0, tris = 0;\n      for (let f = 0; f < frames; f++) {\n        await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); const dt = (now - last) / 1000; last = now; ts.push(now);\n        hs.forEach(h => h.mixer.update(dt)); renderer.info.reset(); const tr")
rep("return { instances: N, shadows: renderer.shadowMap.enabled, frames,", "rms.sort((a, b) => a - b); return { renderPlusFinishMsAvg: +(rms.reduce((a, b) => a + b, 0) / rms.length).toFixed(2), renderPlusFinishMsP95: +rms[Math.floor(rms.length * 0.95)].toFixed(2), instances: N, shadows: renderer.shadowMap.enabled, frames,")

# bone-axes report (for the attach frames)
rep("window.__rest = restReport();", """window.__rest = restReport();
{ const root = SU.clone(G.male.scene); root.updateMatrixWorld(true); const out = {}; const q = new THREE.Quaternion(), v = new THREE.Vector3();
  root.traverse(o => { if (o.isBone && ['root', 'pelvis', 'spine_01', 'spine_03', 'neck_01', 'Head', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'hand_l', 'thigh_r', 'foot_r', 'ball_r'].includes(o.name)) {
    o.getWorldQuaternion(q); const ax = (x, y, z) => v.set(x, y, z).applyQuaternion(q).toArray().map(n => Math.round(n * 100) / 100); const p = o.getWorldPosition(new THREE.Vector3()).toArray().map(n => +n.toFixed(3));
    out[o.name] = { pos: p, localX: ax(1, 0, 0), localY: ax(0, 1, 0), localZ: ax(0, 0, 1), boneScale: o.scale.toArray().map(n => +n.toFixed(2)) }; } });
  window.__axes = out; }""")
# chunky proportion option (concept prompt asks for head ~1/6 of height, slightly large hands and feet): bone scales, scale tracks are dropped by retargetClip so they persist
rep("  const skel = body.skeleton;\n  const extra = [];",
"""  const skel = body.skeleton;
  const extra = [];
  { const pr = cfg.prop || (P.get('prop') ? { head: Number(P.get('prop')) || 1.25, hand: 1.35, foot: 1.25 } : null);
    if (pr) { const sb = (n, k) => { const b = skel.bones.find(x => x.name === n); if (b) b.scale.setScalar(k); }; sb('Head', pr.head); sb('hand_l', pr.hand); sb('hand_r', pr.hand); sb('foot_l', pr.foot); sb('foot_r', pr.foot); } }""")
open(p, 'w', encoding='utf8').write(s)
print('patched')
