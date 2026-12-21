async function run() {
  if (SCENE === 'lineup') {
    ground();
    const hs = ORDER.map((k, i) => { const h = makeHero(DESIGNS[k]); h.group.position.x = (i - 2.5) * 0.98; h.group.rotation.y = -0.2 + (i - 2.5) * 0.05; h.play('Idle_Loop', 0.15 + i * 0.37); return h; });
    cam.fov = 22; cam.position.set(0, 1.2, 6.3); cam.lookAt(0, 1.0, 0);
    window.__h = Object.fromEntries(hs.map(h => [h.cfg.base, heroHeight(h)]));
  } else if (SCENE === 'lineup3q') {
    ground();
    const keys = (P.get('k') || 'captain,astronaut,sparkle').split(',');
    keys.forEach((k, i) => { const h = makeHero(DESIGNS[k]); h.group.position.x = (i - (keys.length - 1) / 2) * 1.0; h.group.rotation.y = -0.55; h.play(P.get('clip') || 'Idle_Loop', 0.3); });
    cam.fov = 20; cam.position.set(0, 1.45, 5.4); cam.lookAt(0, 1.1, 0);
  } else if (SCENE === 'faces') {
    ground();
    const Z1 = [0x2fa37a, 0x2fa37a, 0x2fa37a, 0x23283a, 0x23283a, 0xf4f4f4, 0x2fa37a], Z2 = [0xe8e8f0, 0xe8e8f0, 0xe8e8f0, 0x6a3aa8, 0x6a3aa8, 0xf4f4f4, 0xe8e8f0];
    const cfgs = [
      { base: 'male', hair: 'hPart', hairColor: 0x3a2314, zones: Z1, skin: 0xf0c8a0 },
      { base: 'female', hair: 'hLong', hairColor: 0xc8602e, zones: Z2, skin: 0xf0c8a8 },
      { base: 'male', hair: 'hBuzz', beard: true, hairColor: 0x2a1a12, zones: Z1, skin: 0xd8a070 },
      { base: 'female', hair: 'hBuns', hairColor: 0x7a3a1a, zones: Z2, skin: 0xd8a888 },
      { base: 'female', hair: 'hBuzzF', hairColor: 0x2a1a12, zones: Z2, skin: 0xb88060 },
    ];
    cfgs.forEach((c, i) => { const h = makeHero(c); h.group.position.x = (i - 2) * 0.52; h.group.rotation.y = -0.4; h.play('Idle_Loop', 0.5); });
    cam.fov = 17; cam.position.set(0, 1.62, 3.0); cam.lookAt(0, 1.5, 0);
  } else if (SCENE === 'run') {
    const clip = P.get('clip') || 'Jog_Fwd_Loop', N = 8;
    scene.background = new THREE.Color(0xdfe9f5);
    ground(0xcdb48c, 40);
    const dur = CLIPS[clip].duration, key = P.get('k') || 'captain';
    for (let i = 0; i < N; i++) { const h = makeHero(DESIGNS[key]); h.group.position.z = (i - (N - 1) / 2) * 0.66; h.play(clip, (i / N) * dur); }
    const hw = N * 0.66 / 2 + 0.45, hh = hw * H / W;
    const cx = new THREE.OrthographicCamera(-hw, hw, 0.9 + hh / 2, 0.9 - hh / 2, 0.1, 50);
    cx.position.set(-8, 0.9, 0); cx.lookAt(0, 0.9, 0);
    window.__cam = cx; hud(clip + ': 8 frames over one cycle (' + dur.toFixed(2) + ' s), side view, in-place clip');
  } else if (SCENE === 'poses') {
    ground();
    const list = (P.get('list') || '').split(',');
    list.forEach((n, i) => {
      const [name, tt] = n.split('@'); const h = makeHero(DESIGNS[ORDER[i % 6]]);
      h.group.position.set((i - (list.length - 1) / 2) * 1.3, 0, 0); h.group.rotation.y = -0.55;
      const dur = CLIPS[name].duration; h.play(name, (tt !== undefined ? Number(tt) : 0.4) * dur * 0.999);
      label(name + (tt ? ' @' + tt : ''), h.group.position.x);
    });
    const gw = list.length * 1.3; cam.fov = 24; cam.position.set(0, 1.2, Math.max(6, gw * 0.95)); cam.lookAt(0, 0.95, 0);
  } else if (SCENE === 'layer') {
    ground();
    const hs = [makeHero(DESIGNS.captain), makeHero(DESIGNS.skater), makeHero(DESIGNS.sparkle), makeHero(DESIGNS.astronaut)];
    const mk = (h, lower, ph, upper, ut) => {
      const lo = lowerOnly(retargetClip(CLIPS[lower], h.root)); const a = h.mixer.clipAction(lo); a.reset().play(); a.paused = true; a.time = ph * CLIPS[lower].duration; a.setEffectiveWeight(1);
      const up = upperOnly(retargetClip(CLIPS[upper], h.root)); const b = h.mixer.clipAction(up); b.reset().play(); b.paused = true; b.time = ut * CLIPS[upper].duration; b.setEffectiveWeight(1); h.mixer.update(0);
    };
    mk(hs[0], 'Jog_Fwd_Loop', 0.2, 'Pistol_Aim_Neutral', 0.5); mk(hs[1], 'Sprint_Loop', 0.15, 'Pistol_Aim_Up', 0.5); mk(hs[2], 'Walk_Loop', 0.3, 'Pistol_Idle_Loop', 0.3); mk(hs[3], 'Jog_Fwd_Loop', 0.55, 'Pistol_Aim_Down', 0.5);
    const names = ['Jog + Aim_Neutral', 'Sprint + Aim_Up', 'Walk + Pistol_Idle', 'Jog + Aim_Down'];
    hs.forEach((h, i) => { h.group.position.x = (i - 1.5) * 1.3; h.group.rotation.y = -0.6; label(names[i], h.group.position.x); });
    cam.fov = 24; cam.position.set(0, 1.2, 6.2); cam.lookAt(0, 0.95, 0);
  } else if (SCENE === 'glide') {
    ground();
    const vars = [[2.2, 1], [2.8, 1], [3.2, 1], [2.2, -1], [2.8, -1], [3.2, -1]];
    const ax = (P.get('ax') || 'z');
    vars.forEach(([A, sg], i) => {
      const h = makeHero(DESIGNS[ORDER[i]]); h.play('Jump_Loop', 0.5);
      const bn = (n) => h.skel.bones.find(x => x.name === n);
      const q = (ang) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(ax === 'x' ? 1 : 0, ax === 'y' ? 1 : 0, ax === 'z' ? 1 : 0), ang);
      bn('upperarm_r').quaternion.premultiply(q(A * sg)); bn('upperarm_l').quaternion.premultiply(q(-A * sg));
      h.group.position.set((i - 2.5) * 1.3, 0.0, 0); h.group.rotation.y = -0.5; h.group.updateMatrixWorld(true);
      label('arms ' + (A * sg).toFixed(1) + ' rad ' + ax, h.group.position.x);
    });
    cam.fov = 24; cam.position.set(0, 1.2, 8); cam.lookAt(0, 1.0, 0);
  } else if (SCENE === 'bench') {
    ground();
    const N = Number(P.get('n') || 10); const hs = [];
    const tb = performance.now();
    for (let i = 0; i < N; i++) { const h = makeHero(DESIGNS[ORDER[i % 6]]); h.group.position.set((i % 5 - 2) * 1.2, 0, -Math.floor(i / 5) * 1.6); h.group.rotation.y = -0.3; h.mixer.clipAction(h.retarget(i % 2 ? 'Jog_Fwd_Loop' : 'Sprint_Loop')).play(); hs.push(h); }
    window.__buildMs = Math.round(performance.now() - tb);
    cam.fov = 40; cam.position.set(0, 2.2, 8.0); cam.lookAt(0, 0.9, -0.8);
    window.__bench = async (frames = 240) => {
      const ts = []; let last = performance.now(); let calls = 0, tris = 0;
      for (let f = 0; f < frames; f++) {
        await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); const dt = (now - last) / 1000; last = now; ts.push(now);
        hs.forEach(h => h.mixer.update(dt)); renderer.info.reset(); renderer.render(scene, cam); if (f === frames - 1) { calls = renderer.info.render.calls; tris = renderer.info.render.triangles; }
      }
      const d = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b); const avg = d.reduce((a, b) => a + b, 0) / d.length;
      return { instances: N, shadows: renderer.shadowMap.enabled, frames, avgMs: +avg.toFixed(2), p95Ms: +d[Math.floor(d.length * 0.95)].toFixed(2), maxMs: +d[d.length - 1].toFixed(2), fps: +(1000 / avg).toFixed(1), calls, tris, geos: renderer.info.memory.geometries, textures: renderer.info.memory.textures, buildMs: window.__buildMs };
    };
  } else if (SCENE === 'measure') {
    const h = makeHero(DESIGNS.captain); const res = {};
    const bones = ['foot_l', 'foot_r', 'ball_l', 'ball_r'].map(n => h.skel.bones.find(b => b.name === n));
    const v = new THREE.Vector3();
    for (const name of ['Walk_Loop', 'Walk_Formal_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Fwd_Loop', 'Swim_Fwd_Loop', 'Zombie_Walk_Fwd_Loop', 'Walk_Carry_Loop']) {
      if (!CLIPS[name]) continue;
      const dur = CLIPS[name].duration, N = 120; const S = [];
      for (let i = 0; i <= N; i++) { h.play(name, (i / N) * dur * 0.9999); h.group.updateMatrixWorld(true); const row = bones.map(b => { b.getWorldPosition(v); return { y: v.y, z: v.z }; }); S.push(row); }
      const ymin = [0, 1, 2, 3].map(k => Math.min(...S.map(r => r[k].y)));
      const dt = dur * 0.9999 / N; const sp = [];
      for (const k of [2, 3]) for (let i = 0; i < N; i++) { const a = S[i][k], b = S[i + 1][k]; if (a.y < ymin[k] + 0.03 && b.y < ymin[k] + 0.03) sp.push(-(b.z - a.z) / dt); }
      sp.sort((a, b) => a - b);
      const q = (p) => sp.length ? +sp[Math.min(sp.length - 1, Math.floor(sp.length * p))].toFixed(2) : null;
      const zr = Math.max(...S.map(r => r[2].z)) - Math.min(...S.map(r => r[2].z));
      res[name] = { dur: +dur.toFixed(3), plantedSamples: sp.length, groundSpeedMedian: q(0.5), p25: q(0.25), p75: q(0.75), ballZrange: +zr.toFixed(2), stepsPerSec: +(2 / dur).toFixed(2), ankleMinY: +ymin[0].toFixed(3) };
    }
    window.__measure = res; cam.position.set(0, 1, 5); cam.lookAt(0, 1, 0);
  }
  window.__cam = window.__cam || cam;
  await ready();
  renderer.render(scene, window.__cam);
  window.__done = true;
}
function label(text, x) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 48; const k = c.getContext('2d'); k.fillStyle = '#fff'; k.shadowColor = '#000'; k.shadowBlur = 4; k.font = 'bold 24px monospace'; k.textAlign = 'center'; k.fillText(text, 160, 32);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true })); sp.scale.set(1.3, 0.2, 1); sp.position.set(x, 0.02, 0.5); scene.add(sp);
}
