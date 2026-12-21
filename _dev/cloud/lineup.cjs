// hero lineup: every hero, front / side / back / face, rendered by the real game renderer. use: node _dev/cloud/shot.cjs --eval _dev/cloud/lineup.cjs --out DIR [--gfx fast]   env: ROLE=idle|run|aim|cheer  V=0|1
module.exports = async (page, shot, wait) => {
  await page.evaluate(async ({ role, v }) => {
    const V = await import('/visuals.js'), THREE = await import('three');
    const q = window.__abrDbg.quality, cam = q.camera, sc = q.scene, R = q.renderer;
    document.querySelectorAll('body > *:not(canvas)').forEach((e) => { if (!e.querySelector('canvas') && e.tagName !== 'SCRIPT') e.style.visibility = 'hidden'; });
    const root = new THREE.Group(); root.position.set(0, 60, 0); sc.add(root);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(40, 0.2, 14), V.toon({ color: 0xf2d9a0 })); floor.position.y = -0.1; root.add(floor);
    const rigs = []; const cols = [0xff5d4d, 0x3fa0ff, 0xffd83a, 0x5fd14a, 0xff8a3a, 0xff4fa3];
    V.CHAR_KEYS.forEach((k, i) => { for (const [row, yaw] of [[0, 0.35], [1, Math.PI + 0.35]]) {
      const rig = V.makeCharacter({}, k, cols[i], { variant: v, name: '', aiden: false }); const g = rig.group || rig.root || rig; g.position.set((i - 2.5) * 1.35, 0, row ? -2.6 : 0); rig.yaw_ = Math.PI + yaw; root.add(g); rigs.push(rig); } });
    root.updateMatrixWorld(true);
    window.__lu = { rigs, root, V, cam, view: null };
    const orig = R.render.bind(R); let last = performance.now();
    R.render = (s, c) => { if (s === sc && window.__lu.view) { const n = performance.now(), dt = Math.min(0.05, (n - last) / 1000); last = n; for (const r of rigs) { try { V.animateCharacter(r, { anim: role, yaw: r.yaw_, pitch: 0, alive: true, weapon: role === 'aim' ? 'ar' : null, speed: role === 'run' ? 6 : 0, vx: 0, vz: 0 }, dt); } catch (e) { if (!window.__e) { window.__e = 1; console.error('anim', e.message); } } }
        const [p, t, f] = window.__lu.view; const op = c.position.clone(), oq = c.quaternion.clone(), of = c.fov; c.position.set(p[0], p[1] + 60, p[2]); c.lookAt(t[0], t[1] + 60, t[2]); c.fov = f; c.updateProjectionMatrix(); c.updateMatrixWorld(true); orig(s, c); c.position.copy(op); c.quaternion.copy(oq); c.fov = of; c.updateProjectionMatrix(); return; } orig(s, c); };
  }, { role: process.env.ROLE || 'idle', v: +(process.env.V || 0) });
  const views = { front: [[0, 1.15, 5.2], [0, 0.92, 0], 42], back: [[0, 1.3, -7.6], [0, 0.92, -2.6], 44], left: [[-2.05, 1.35, 2.3], [-2.05, 1.12, 0], 58], right: [[2.05, 1.35, 2.3], [2.05, 1.12, 0], 58] };
  for (const n of (process.env.VIEWS || 'front,left,right').split(',')) { await page.evaluate((v) => { window.__lu.view = v; }, views[n]); await wait(2500); await shot((process.env.N || '') + n); }
};
