// plan 2 additions (imported at the end of arenaVisualsTest.mjs; shares its globals)
import * as THREE from 'three';
export default async function run(V, ok, mk) {
  const W2 = V.buildWorld(new THREE.Scene(), { tiles: [] }, {});
  { const add0 = W2.addTile; W2.addTile = (T) => { const r = add0(T); W2.flushBake(); return r; }; } // r4: in the live game tile content is baked over the next frames; these checks read it right away
  const bbox = (T) => { W2.addTile(T); const t = W2.tiles.get(T.k); const m = t.group.children[3]; m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox.clone(); W2.removeTile(T.k); return b; };
  const near = (a, b, tol = 0.035) => Math.abs(a - b) <= tol;
  // every new prop is drawn inside its exact collision box. Tile (5,5) centre = (120,120), prop at the centre, rot 0, 'start' tile (no scatter/street)
  const contract = { fence: [3.0, 1.2, 0.3], sandbags: [2.2, 0.9, 0.9], barrelstack: [1.4, 1.6, 1.4], bench: [1.6, 0.5, 0.5], windmill: [1.6, 9, 1.6], lamp: [0.3, 4.5, 0.3] };
  for (const [t, [w, h, d]] of Object.entries(contract)) {
    const T = mk(5, 5, 'start', { props: [{ t, x: 120, z: 120, rot: 0, s: 1 }] });
    W2.addTile(T); const g = W2.tiles.get(T.k).group.children[3].geometry, p = g.attributes.position;
    let x0 = 9, x1 = -9, z0 = 9, z1 = -9, y1 = -9;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.25) { x0 = Math.min(x0, p.getX(i)); x1 = Math.max(x1, p.getX(i)); z0 = Math.min(z0, p.getZ(i)); z1 = Math.max(z1, p.getZ(i)); y1 = Math.max(y1, p.getY(i)); }
    W2.removeTile(T.k);
    const tol = 0.04;
    ok(y1 <= h + tol && y1 >= h - 0.25, `${t}: top ${y1.toFixed(2)} ~ ${h}`);
    ok(x1 - x0 <= w + 2 * tol && z1 - z0 <= d + 2 * tol, `${t}: footprint ${(x1 - x0).toFixed(2)} x ${(z1 - z0).toFixed(2)} within ${w} x ${d}`);
  }
  { const T = mk(5, 5, 'start', { props: [{ t: 'fence', x: 120, z: 120, rot: Math.PI / 2, s: 1 }] }); W2.addTile(T); const p = W2.tiles.get(T.k).group.children[3].geometry.attributes.position;
    let zmin = 9, zmax = -9, xmax = -9; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.5) { zmin = Math.min(zmin, p.getZ(i)); zmax = Math.max(zmax, p.getZ(i)); xmax = Math.max(xmax, Math.abs(p.getX(i))); }
    ok(near(zmin, -1.5, 0.06) && near(zmax, 1.5, 0.06) && xmax < 0.25, 'fence rot=PI/2 long axis along z'); W2.removeTile(T.k); }
  { // arch pillars + lintel bounds, stall height, billboard parts
    const T = mk(5, 5, 'start', { props: [{ t: 'arch', x: 120, z: 120, rot: 0, s: 1 }] }); W2.addTile(T); const p = W2.tiles.get(T.k).group.children[3].geometry.attributes.position;
    let x1 = -9, y1 = -9, z1 = -9; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.25) { x1 = Math.max(x1, p.getX(i)); y1 = Math.max(y1, p.getY(i)); z1 = Math.max(z1, p.getZ(i)); }
    ok(near(x1, 3.2, 0.03) && near(y1, 6.2, 0.03) && near(z1, 0.6, 0.03), `arch extents x${x1.toFixed(2)} y${y1.toFixed(2)} z${z1.toFixed(2)} (3.2, 6.2, 0.6)`); W2.removeTile(T.k); }
  { // billboard + windmill + stall in a town tile
    const T = mk(5, 5, 'town', { props: [{ t: 'billboard', x: 120, z: 120, rot: 0.5, s: 1 }, { t: 'windmill', x: 110, z: 120, rot: 0, s: 1 }, { t: 'stall', x: 130, z: 120, rot: 0, s: 1 }] });
    W2.addTile(T); const tl = W2.tiles.get(T.k);
    ok(tl.mills.length === 1, 'windmill has turning blades'); const r0 = tl.mills[0].hub.rotation.z; W2.update(0.5, Date.now()); ok(tl.mills[0].hub.rotation.z !== r0, 'blades turn in update');
    ok(tl.group.children.some(c => c.isGroup && c.children.length === 2 && c.children[0].material.map), 'billboard canvas-text faces');
    const g = tl.group.children[3].geometry; g.computeBoundingBox(); ok(g.boundingBox.max.y >= 8.49 && g.boundingBox.max.y <= 9.05, `tallest prop (windmill 9 / billboard 8.5) ${g.boundingBox.max.y.toFixed(2)}`);
    W2.removeTile(T.k); }
  { // stairs + roof slab + parapets + deck chest at y 3.5, pinata, gold
    const hx = 120, hz = 120, st = { id: 's1', x: hx + 5.5, z: hz - 1, dir: 1, n: 4, w: 1.8, run: 0.9, rise: 0.8, house: 'h1' };
    const solids = [[hx - 4.5, 0, hz - 4, hx + 4.5, 3.2, hz - 3.7, 'h1'], [hx - 4.5, 3.2, hz - 4, hx + 4.5, 3.5, hz + 4, 'h1'], [hx - 4.5, 3.5, hz - 4, hx + 4.5, 4.0, hz - 3.7, 'h1']];
    for (let i = 0; i < 4; i++) solids.push([st.x - 0.9, 0, st.z + i * 0.9 - 0.45, st.x + 0.9, (i + 1) * 0.8, st.z + (i + 1) * 0.9 - 0.45, 'h1']);
    const T = mk(5, 5, 'town', { houses: [{ id: 'h1', x: hx, z: hz, w: 9, d: 8, h: 3.2, doorN: false, color: '#3e78c2', roof: 'deck' }], solids, stairs: [st],
      chests: [{ id: 'cA', x: hx, z: hz, y: 3.5, open: false, variant: 'chest' }, { id: 'cB', x: hx + 8, z: hz + 8, open: false, variant: 'pinata' }, { id: 'cC', x: hx - 8, z: hz + 8, open: false, variant: 'chest', gold: true }] });
    W2.addTile(T);
    ok(Math.abs(W2.chests.get('cA').position.y - 3.5) < 1e-6 && W2.chests.get('cA').userData.wpos.y === 3.5, 'roof chest at y 3.5');
    ok(W2.chests.get('cB').userData.variant === 'pinata' && W2.chests.get('cC').userData.gold === true, 'pinata + gold variants');
    for (const c of W2.chests.values()) c.userData.open = true;
    for (let i = 0; i < 6; i++) V.updateProps(0.2, [...W2.chests.values()], [], null);
    ok(W2.chests.get('cA').userData.lid.rotation.x < -1.0 && W2.chests.get('cB').userData.lid.rotation.x < -1.0, 'chest lid + gift-box lid animate'); // realR3: the 'pinata' variant is now a wrapped present (lid hinge like the chest) instead of a toy donkey with a head bone
    const geo = W2.tiles.get(T.k).group.children[3].geometry; geo.computeBoundingBox();
    ok(near(geo.boundingBox.max.y, 4.0, 0.1), `house roof+parapet top ${geo.boundingBox.max.y.toFixed(2)} ~ 4.0 (server parapet boxes)`);
    W2.removeTile(T.k); ok(W2.solidBoxes.length === 0 && W2.chests.size === 0, 'tile with stairs removed cleanly'); }
  { // market tile: stalls, lamps (string lights), benches, street decal
    const T = mk(6, 5, 'market', { props: [{ t: 'stall', x: 138, z: 117, rot: 0, s: 1 }, { t: 'stall', x: 146, z: 117, rot: 0, s: 1 }, { t: 'stall', x: 138, z: 124, rot: Math.PI, s: 1 }, { t: 'lamp', x: 140, z: 117, rot: 0, s: 1 }, { t: 'lamp', x: 148, z: 117, rot: 0, s: 1 }, { t: 'lamp', x: 148, z: 123, rot: 0, s: 1 }, { t: 'bench', x: 144, z: 125, rot: 0, s: 1 }, { t: 'barrelstack', x: 150, z: 126, rot: 0, s: 1 }, { t: 'sandbags', x: 138, z: 126, rot: 0, s: 1 }] });
    W2.addTile(T); const tl = W2.tiles.get(T.k);
    // R2: the realistic world adds one alpha-cut foliage geometry per tile (sagebrush / grass cards) and a glass geometry for windows: content + glow + decal are still there (3..5)
    ok(tl.geos.length >= 3 && tl.geos.length <= 5, 'market: content + glow (string lights/lanterns) + street decal (+ foliage cards) geometries'); W2.removeTile(T.k); }
  { // legacy payload (no stairs/slab/new fields) still builds
    const T = mk(7, 5, 'town', { houses: [{ id: 'hh', x: 168, z: 120, w: 9, d: 8, h: 3.2, doorN: true, color: '#c9553d', roof: 'deck' }], solids: [[163.5, 0, 116, 172.5, 3.2, 116.3, 'hh']] });
    W2.addTile(T); W2.removeTile(T.k); ok(true, 'legacy house payload builds'); }
  const bus = V.makeBus(); bus.userData.update(0.016); bus.userData.update(0.5);
  const bb = new THREE.Box3().setFromObject(bus); const sz = bb.getSize(new THREE.Vector3());
  ok(sz.z > 11 && sz.z < 16.5, `bus length ${sz.z.toFixed(1)} m`); /* style3W3: the drop vehicle is now the gift-wrapped cake blimp (no balloon above a bus): 13 m tall instead of 20, <= 6,000 tris */ ok(bb.max.y > 11 && bb.max.y < 20 && bb.min.y > -1.2, `blimp height ${bb.min.y.toFixed(1)}..${bb.max.y.toFixed(1)}`); ok(bus.userData.tris > 1000 && bus.userData.tris <= 6000, `blimp tris ${bus.userData.tris}`);
  const cake = V.makeCake({}); ok(cake.userData.balloons && cake.userData.pedestal && Array.isArray(cake.userData.flames) && cake.userData.beam && cake.userData.halo, 'makeCake userData shape');
  const cb = new THREE.Box3().setFromObject(cake.userData.pedestal), cs = cb.getSize(new THREE.Vector3());
  ok(near(cs.x, 1.6, 0.01) && near(cs.y, 1.3, 0.02) && near(cs.z, 1.6, 0.01), `crate ${cs.x.toFixed(2)}x${cs.y.toFixed(2)}x${cs.z.toFixed(2)} = 1.6x1.3x1.6`);
  V.updateProps(0.1, [], [], cake); cake.userData.balloons.visible = false; V.updateProps(0.1, [], [], cake); V.updateProps(1.5, [], [], cake);
  ok(cake.userData.remnant.visible && cake.userData.popT >= 1.2, 'balloon pop -> deflated remnant');
  const c1 = V.makeChest({}, false), c2 = V.makeChest({}, true, 'pinata'); ok(c1.userData.lid && c2.userData.lid && c2.userData.variant === 'pinata', 'makeChest variants');
  // cactus visual stays inside the 0.35*s collision half-size (trunk) and below 2.3*s
  for (const s of [0.9, 1.3]) { const T = mk(5, 5, 'start', { cacti: [{ id: 'k', x: 120, z: 120, s }] }); W2.addTile(T); const p = W2.tiles.get(T.k).group.children[3].geometry.attributes.position;
    let ymax = 0, rmax = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.25) { ymax = Math.max(ymax, p.getY(i)); rmax = Math.max(rmax, Math.hypot(p.getX(i), p.getZ(i))); }
    ok(ymax <= 2.3 * s + 0.02 && rmax <= 0.85 * s, `cactus s=${s}: top ${ymax.toFixed(2)} <= ${(2.3 * s).toFixed(2)}, reach ${rmax.toFixed(2)}`); W2.removeTile(T.k); }
  { // billboard text key: negative seeds / string texts never crash (client-reported bug)
    let okb = true; try { for (const seed of [-987654321, -5, 0, 7, 2147483647]) { const T = mk(5, 5, 'town', { seed, props: [{ t: 'billboard', x: 113, z: 129, rot: 0, s: 1 }, { t: 'billboard', x: 125, z: 111, rot: Math.PI / 2, s: 1, text: 'Grill & Chill' }] }); W2.addTile(T); W2.removeTile(T.k); } } catch (e) { okb = false; console.log(e); }
    ok(okb, 'billboards with negative seeds and string texts build'); }
  { // fountain fits the 3.2 x 3.2 x 0.9 solid
    const T = mk(5, 5, 'start', { props: [{ t: 'fountain', x: 120, z: 120, rot: 0, s: 1 }] }); W2.addTile(T); const p = W2.tiles.get(T.k).group.children[3].geometry.attributes.position;
    let x1 = 0, z1 = 0, y1 = 0; for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i)) < 3 && p.getY(i) > 0.3) { x1 = Math.max(x1, Math.abs(p.getX(i))); z1 = Math.max(z1, Math.abs(p.getZ(i))); y1 = Math.max(y1, p.getY(i)); }
    ok(x1 <= 1.61 && z1 <= 1.61 && y1 <= 0.91 && y1 > 0.8, `fountain within 3.2x3.2x0.9 (half ${x1.toFixed(2)}, ${z1.toFixed(2)}, top ${y1.toFixed(2)})`); W2.removeTile(T.k); }
}
