// node --import ./register.mjs heroGlbTest.mjs   (run inside the harness dir)
// Round 5 / agent H: the user's GLB hero models (public/heroes/<key>_<variant>.glb). Stand-ins: COPIES of public/models/Knight.glb and Barbarian.glb in a test folder
// served by this script's own tiny HTTP server (the real public/heroes folder is never touched). Image decoding is stubbed (no GL / image decoder in Node).
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
const mkCanvas = () => { const c = { width: 64, height: 64, getContext() { return new Proxy({}, { get(t, k) { if (k === 'canvas') return c; if (k in t) return t[k]; if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); if (k === 'measureText') return () => ({ width: 10 }); return () => {}; }, set(t, k, v) { t[k] = v; return true; } }); } }; return c; };
globalThis.document = { createElement: () => mkCanvas(), createElementNS: () => mkCanvas() };
globalThis.addEventListener = () => {};
const HERE = path.dirname(new URL(import.meta.url).pathname).replace(/^\/(\w:)/, '$1');
const PUB = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public';
const V = await import('file:///' + PUB + '/visuals.js');
let nOk = 0, nFail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (c) nOk++; else { nFail++; process.exitCode = 1; } };

// ---- test folder: copies of the KayKit models renamed as heroes, a corrupt file, heroes.json
const DIR = path.join(HERE, 'herotest_data'); fs.mkdirSync(DIR, { recursive: true });
fs.copyFileSync(PUB + '/models/Knight.glb', path.join(DIR, 'captain_0.glb'));
fs.copyFileSync(PUB + '/models/Barbarian.glb', path.join(DIR, 'nova_0.glb'));
fs.writeFileSync(path.join(DIR, 'bolt_0.glb'), 'this is not a glb file at all');
const PROPS = 'sword|shield|axe|mug|spellbook|wand|staff|crossbow|knife|throwable';
fs.writeFileSync(path.join(DIR, 'heroes.json'), JSON.stringify({
  captain_0: { hide: PROPS, runSpeed: 5 },
  nova_0: { hide: PROPS, yaw: Math.PI, height: 2.0, clips: { idle: 'Unarmed_Idle', aim: null, back: null }, weaponOffset: [0, 0.01, 0] },
}));
const hits = [];
const srv = http.createServer((req, res) => {
  const f = path.join(DIR, decodeURIComponent(req.url.split('?')[0]).replace(/^\//, ''));
  hits.push(path.basename(f));
  if (!f.startsWith(DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; res.end('nope'); return; }
  const b = fs.readFileSync(f); res.setHeader('content-length', b.length); res.setHeader('content-type', f.endsWith('.json') ? 'application/json' : 'model/gltf-binary'); res.end(b);
});
await new Promise((r) => srv.listen(3821, '127.0.0.1', r));
V.setHeroModelBase('http://127.0.0.1:3821/');

// ---- 0. before loading: everything is the procedural hero
ok(V.heroModelStatus('captain') === 'builtin' && !V.makeCharacter({}, 'captain', '#fff').glb, 'before loading, a hero is the built-in procedural one');

// ---- 1. loader
const warns = [], logs = [], ow = console.warn, ol = console.log;
console.warn = (...a) => { warns.push(a.join(' ')); }; console.log = (...a) => { logs.push(a.join(' ')); };
const heroEv = [], prog = [];
let counts;
try { counts = await V.loadHeroModels((f, l) => prog.push(f), (k, v) => heroEv.push(k + v)); } finally { console.warn = ow; console.log = ol; }
ok(counts.custom === 2 && counts.failed === 1 && counts.missing === 9 && counts.loading === 0, `loader result: ${JSON.stringify(counts)} (2 models, 1 corrupt, 9 missing)`);
ok(V.heroModelStatus('captain') === 'custom' && V.heroModelStatus('nova') === 'custom' && V.heroModelStatus('bolt') === 'builtin' && V.heroModelStatus('chef') === 'builtin', 'status: captain / nova custom, bolt (corrupt) and chef (404) built-in');
ok(V.heroModelStatus('captain', 1) === 'custom' && V.heroModelStatus('chef', 1) === 'builtin', 'status for variant 1 follows the variant fallback');
ok(heroEv.includes('captain0') && heroEv.includes('nova0') && heroEv.length === 2, 'onHero fired once per loaded model: ' + heroEv.join(','));
ok(prog.length > 5 && Math.abs(prog[prog.length - 1] - 1) < 1e-6 && prog.every((f, i) => i === 0 || f >= prog[i - 1] - 1e-9), 'progress callback is monotone and ends at 1');
const heroWarns = warns.filter((w) => /\[heroes\]/.test(w));
ok(heroWarns.length === 1 && /bolt_0/.test(heroWarns[0]), 'exactly ONE warning (the corrupt bolt_0.glb): ' + JSON.stringify(heroWarns[0] || '').slice(0, 110));
ok(!warns.some((w) => /chef|kai|sparkle|captain_1|nova_1|bolt_1/.test(w)), '404s (missing files) are silent');
ok(['captain_0.glb', 'captain_1.glb', 'chef_0.glb', 'sparkle_1.glb', 'heroes.json'].every((n) => hits.includes(n)) && hits.filter((n) => n.endsWith('.glb')).length === 12, 'all 12 candidate files + heroes.json were requested');
const capLog = logs.find((l) => /captain_0\.glb/.test(l)), novaLog = logs.find((l) => /nova_0\.glb/.test(l));
ok(capLog && novaLog && logs.filter((l) => /captain_0\.glb/.test(l)).length === 1, 'one role-mapping log line per model: ' + (capLog || '').slice(0, 150));

// ---- 2. rig: normalisation, bones, roles
const measure = (rig) => {
  rig.root.updateMatrixWorld(true);
  const b = new THREE.Box3(), t = new THREE.Box3();
  rig.wrap.traverse((o) => { if (!o.isMesh) return; for (let p = o; p && p !== rig.root; p = p.parent) if (!p.visible) return; if (o.isSkinnedMesh) { o.computeBoundingBox(); t.copy(o.boundingBox); } else { o.geometry.computeBoundingBox(); t.copy(o.geometry.boundingBox); } b.union(t.applyMatrix4(o.matrixWorld)); });
  return b;
};
const cap = V.makeCharacter({}, 'captain', '#3fa9f5', { name: 'Cap', variant: 0, anim: 'idle' });
const nova = V.makeCharacter({}, 'nova', '#ff4f81', { name: 'Nova', variant: 0, anim: 'idle' });
ok(cap.glb && cap.custom && cap.hero === true && cap.charKey === 'captain' && cap.variant === 0 && cap.heroAnim === null && cap.mixer && cap.actions, 'rig API: glb hero (hero=true, charKey, variant, mixer/actions, no procedural animator)');
for (const k of ['root', 'facing', 'mats', 'weapons', 'hand', 'head', 'headTop', 'tag', 'crown', 'wrap']) if (!cap[k] && cap[k] !== 0) ok(false, 'rig has ' + k);
ok(['root', 'facing', 'mats', 'weapons', 'hand', 'head', 'tag', 'crown'].every((k) => !!cap[k]) && cap.headTop > 0.05 && typeof V.triggerAnim === 'function' && typeof V.getMuzzle === 'function', 'rig exposes root, facing, mats, weapons, hand, head, headTop, tag, crown');
const bc = measure(cap), bn = measure(nova);
const hc = bc.max.y - bc.min.y, hn = bn.max.y - bn.min.y;
ok(Math.abs(hc / 1.9 - 1) < 0.02, `captain height normalised to 1.9 m +-2%: ${hc.toFixed(3)}`);
ok(Math.abs(hn / 2.0 - 1) < 0.02, `nova height override 2.0 m (heroes.json) +-2%: ${hn.toFixed(3)}`);
ok(Math.abs(bc.min.y) < 0.02 && Math.abs(bn.min.y) < 0.02, `feet at y = 0: ${bc.min.y.toFixed(3)} / ${bn.min.y.toFixed(3)}`);
ok(Math.abs((bc.min.x + bc.max.x) / 2) < 0.03 && Math.abs((bc.min.z + bc.max.z) / 2) < 0.03, 'centred on x / z');
ok(cap.glb.tpl.mapped.length >= 8 && nova.glb.tpl.mapped.length >= 8, `>= 8 roles mapped: captain ${cap.glb.tpl.mapped.length} (${cap.glb.tpl.missing.join(',') || 'none'} missing), nova ${nova.glb.tpl.mapped.length} (${nova.glb.tpl.missing.join(',')} missing)`);
ok(cap.hand && cap.hand.isBone && /hand/i.test(cap.hand.name) && cap.head && cap.head.isBone && /head/i.test(cap.head.name) && !!cap.glb.spine, `hand / head / spine bones found by regex: ${cap.hand && cap.hand.name} / ${cap.head && cap.head.name} / ${cap.glb.spine && cap.glb.spine.name}`);
ok(cap.headTop > 0.1 && cap.headTop <= 1 && Math.abs(bc.max.y - (cap.head.getWorldPosition(new THREE.Vector3()).y + cap.headTop)) < 0.02, 'headTop = model top - head bone (rest pose): ' + cap.headTop.toFixed(3));
ok(cap.glb.tpl.direct.run && /run/i.test(cap.glb.tpl.direct.run.name) && cap.glb.tpl.direct.dead && /death/i.test(cap.glb.tpl.direct.dead.name) && /Unarmed_Idle/.test(nova.glb.tpl.direct.idle.name) && !nova.glb.tpl.direct.aim, 'role names: run / dead mapped by name; heroes.json clips override (idle) and role disable (aim: null)');
ok(nova.actions.aim === nova.actions.idle && nova.actions.back._rev === true && nova.actions.back !== nova.actions.run, 'missing aim -> idle action; missing back -> private reversed run action');
ok(Math.abs(nova.glb.holder.rotation.y - Math.PI) < 1e-6, 'yaw override applied');
const drawn = (rig) => { let n = 0; rig.wrap.traverse((o) => { if (!o.isMesh) return; for (let p = o; p && p !== rig.root; p = p.parent) if (!p.visible) return; n++; }); return n; };
ok(drawn(cap) <= 3 && drawn(nova) <= 3, `draw calls per hero <= 3 (skinned parts merged): captain ${drawn(cap)}, nova ${drawn(nova)}`);
ok(cap.glb.tpl.tris < 12000 + 4000 && cap.tag.position.y > bc.max.y + 0.2 && cap.tag.position.y < bc.max.y + 0.9, 'name tag height follows the measured model top: ' + cap.tag.position.y.toFixed(2) + ' vs top ' + bc.max.y.toFixed(2));

// ---- 3. sharing: two rigs of the same hero
const cap2 = V.makeCharacter({}, 'captain', '#ffcc00', { name: 'Cap2', variant: 0 });
const s1 = cap.glb.skins.filter((m) => m.visible), s2 = cap2.glb.skins.filter((m) => m.visible);
ok(s1[0].geometry === s2[0].geometry && s1[0].material.map && s1[0].material.map === s2[0].material.map, 'two rigs of the same hero share geometry and texture');
ok(s1[0].skeleton !== s2[0].skeleton && s1[0].material !== s2[0].material && cap.mixer !== cap2.mixer, 'but each rig has its own skeleton, material and mixer');

// ---- 4. weapon in the hand + aim
const st = (o = {}) => Object.assign({ anim: 'aim', yaw: 0, pitch: 0, alive: true, crown: false, weapon: 'ar', aimPoint: new THREE.Vector3(0, 1.4, -20) }, o);
cap.root.position.set(5, 0, 5);
for (let i = 0; i < 60; i++) V.animateCharacter(cap, st(), 1 / 60);
const hw = new THREE.Vector3(), ww = new THREE.Vector3(), mz = new THREE.Vector3();
cap.hand.getWorldPosition(hw); cap.weapons.ar.getWorldPosition(ww); V.getMuzzle(cap, mz);
ok(cap.weapons.ar.visible && hw.distanceTo(ww) < 0.12, `weapon attached to the hand bone (distance ${hw.distanceTo(ww).toFixed(3)} m)`);
const want = new THREE.Vector3(0, 1.4, -20).sub(hw).normalize(), got = mz.clone().sub(ww).normalize();
ok(got.dot(want) > 0.97, 'weapon aims at the target (dot ' + got.dot(want).toFixed(3) + ')');
{
  const sh = cap.glb.armR.u.getWorldPosition(new THREE.Vector3()), fwd = -(hw.z - sh.z);
  ok(fwd > 0.15 && hw.y - sh.y > -0.3 && hw.y - sh.y < 0.12, `aiming hand is held out in front of the shoulder, at shoulder height (forward ${fwd.toFixed(2)} m, dy ${(hw.y - sh.y).toFixed(2)})`);
  // nova has no aim clip: the arm IK raises the arms when a gun is equipped (and leaves them alone without a gun)
  nova.root.position.set(8, 0, 5);
  for (let i = 0; i < 60; i++) V.animateCharacter(nova, st({ weapon: null, anim: 'idle', yaw: 0 }), 1 / 60);
  const hn0 = new THREE.Vector3(); nova.hand.getWorldPosition(hn0); const f0 = -(hn0.z - nova.root.position.z);
  for (let i = 0; i < 60; i++) V.animateCharacter(nova, st({ yaw: 0 }), 1 / 60);
  const hn1 = new THREE.Vector3(); nova.hand.getWorldPosition(hn1); const f1 = -(hn1.z - nova.root.position.z);
  ok(f1 > f0 + 0.15 && f1 > 0.15, `no aim clip: arm IK holds the gun out front (hand forward ${f0.toFixed(2)} -> ${f1.toFixed(2)} m)`);
  nova.weapons.ar.getWorldPosition(ww);
  ok(hn1.distanceTo(ww) < 0.12, 'weapon still at the hand with the IK pose');
  for (let i = 0; i < 60; i++) V.animateCharacter(nova, st({ weapon: null, anim: 'idle' }), 1 / 60);
  const hn2 = new THREE.Vector3(); nova.hand.getWorldPosition(hn2);
  ok(-(hn2.z - nova.root.position.z) < f0 + 0.08, 'putting the gun away releases the arm again');
}
// recoil / equip offsets move the weapon, not the body
{
  const wp = new THREE.Vector3(), hp0 = new THREE.Vector3(), hp1 = new THREE.Vector3();
  for (let i = 0; i < 30; i++) V.animateCharacter(cap, st(), 1 / 60);
  cap.hand.getWorldPosition(hp0); cap.weapons.ar.getWorldPosition(wp); const d0 = hp0.distanceTo(wp);
  V.triggerAnim(cap, 'shoot'); V.animateCharacter(cap, st({ anim: 'aim' }), 1 / 60);
  cap.hand.getWorldPosition(hp1); const w1 = new THREE.Vector3(); cap.weapons.ar.getWorldPosition(w1);
  ok(cap.recoil > 0.7 && hp1.distanceTo(w1) > d0 + 0.02, `recoil moves the weapon back from the hand (${d0.toFixed(3)} -> ${hp1.distanceTo(w1).toFixed(3)} m)`);
}

// ---- 5. spine pitch follow
{
  const hd = (pitch) => {
    const r = V.makeCharacter({}, 'captain', '#fff', { variant: 0 }); r.root.position.set(0, 0, 0);
    for (let i = 0; i < 80; i++) V.animateCharacter(r, st({ pitch, aimPoint: null }), 1 / 60);
    const p = new THREE.Vector3(); r.head.getWorldPosition(p); const q = r.glb.spine.getWorldQuaternion(new THREE.Quaternion());
    V.disposeCharacter(r); return { fwd: -p.z, q };
  };
  const up = hd(0.8), dn = hd(-0.8), z = hd(0);
  ok(up.q.angleTo(dn.q) > 0.2, `spine follows the aim pitch (${up.q.angleTo(dn.q).toFixed(2)} rad between up and down)`);
  ok(up.fwd < z.fwd - 0.005 && dn.fwd > z.fwd + 0.005, `aiming up leans the chest back, down leans it forward (head forward ${up.fwd.toFixed(3)} < ${z.fwd.toFixed(3)} < ${dn.fwd.toFixed(3)})`);
}

// ---- 6. animation roles from the network anim codes
{
  const r = V.makeCharacter({}, 'captain', '#fff', { variant: 0 }); r.root.position.set(0, 0, 0);
  let allFinite = true, allRoles = true; const seen = [];
  for (const code of V.ANIMS) {
    allRoles = allRoles && !!r.actions[code];
    for (let i = 0; i < 20; i++) V.animateCharacter(r, st({ anim: code, weapon: code === 'aim' ? 'ar' : null, aimPoint: null }), 1 / 60);
    seen.push(r.cur);
    r.root.traverse((o) => { for (const e of o.matrixWorld.elements) if (!Number.isFinite(e)) allFinite = false; });
  }
  ok(allRoles && JSON.stringify(seen) === JSON.stringify(V.ANIMS), 'every network anim code (ANIMS) plays its role: ' + seen.join(','));
  ok(allFinite, 'all bone matrices stay finite through every role');
  for (let i = 0; i < 30; i++) V.animateCharacter(r, st({ anim: 'sky', weapon: null, aimPoint: null }), 1 / 60);
  ok(r.facing.rotation.x > 0.8, 'skydive keeps the whole-body lean (' + r.facing.rotation.x.toFixed(2) + ')');
  for (let i = 0; i < 40; i++) V.animateCharacter(r, st({ anim: 'glide', weapon: null, aimPoint: null }), 1 / 60);
  ok(r.glider && r.glider.visible && r.glider.parent === r.facing && r.glider.position.y > 2.4, 'glider opens on the hero (above the head, follows the facing group)');
  // dead: the clip plays and the tag drops
  for (let i = 0; i < 30; i++) V.animateCharacter(r, st({ anim: 'aim', alive: false, weapon: null, aimPoint: null }), 1 / 60);
  ok(r.cur === 'dead' && r.actions.dead.isRunning !== undefined && r.glb.tpl.direct.dead, 'dead plays the mapped death clip');
  // crown + tag at the head
  const r2 = V.makeCharacter({}, 'captain', '#fff', { name: 'Crown', variant: 0 });
  for (let i = 0; i < 10; i++) V.animateCharacter(r2, st({ anim: 'idle', weapon: null, crown: true, aimPoint: null }), 1 / 60);
  const top = measure(r2).max.y;
  ok(r2.crown.visible && Math.abs(r2.crown.position.y - top) < 0.3 && r2.tag.position.y > top + 0.15, `crown sits at the head top (${r2.crown.position.y.toFixed(2)} vs ${top.toFixed(2)}), tag above it (${r2.tag.position.y.toFixed(2)})`);
  V.disposeCharacter(r2); V.disposeCharacter(r);
}

// ---- 7. run: speed-matched playback and root motion
{
  const r = V.makeCharacter({}, 'captain', '#fff', { variant: 0 }); r.root.position.set(0, 0, 0);
  const clip = r.glb.tpl.table.run.clip, dur = clip.duration;
  const hip = r.glb.tpl.idx.hips >= 0 ? r.glb.body.getObjectByName(r.glb.tpl.scene.getObjectByName ? 'hips' : 'hips') : null;
  const p = new THREE.Vector3(); let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
  for (let i = 0; i < Math.ceil(dur * 60); i++) {
    V.animateCharacter(r, st({ anim: 'run', weapon: null, aimPoint: null }), 1 / 60);
    r.root.updateMatrixWorld(true); hip.getWorldPosition(p);
    minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); minz = Math.min(minz, p.z); maxz = Math.max(maxz, p.z);
  }
  ok(hip && maxx - minx < 0.02 && maxz - minz < 0.02, `hips x / z do not drift over a full run clip (${((maxx - minx) * 100).toFixed(1)} / ${((maxz - minz) * 100).toFixed(1)} cm)`);
  // a clip WITH root motion: stripped
  const T = V.__heroTest, n = 30, vals = new Float32Array(n * 3), times = new Float32Array(n);
  for (let i = 0; i < n; i++) { times[i] = i / 10; vals[i * 3] = i * 0.1; vals[i * 3 + 1] = 1 + 0.05 * Math.sin(i); vals[i * 3 + 2] = i * 0.25; }
  const dc = new THREE.AnimationClip('Run Forward', 3, [new THREE.VectorKeyframeTrack('Hips.position', times, vals), new THREE.VectorKeyframeTrack('Arm.position', times, vals.slice())]);
  const nStripped = T.heroStripRootMotion(dc, new Set(['Hips']));
  const tv = dc.tracks[0].values, av = dc.tracks[1].values;
  let xz = true, yk = true; for (let i = 0; i < n; i++) { if (tv[i * 3] !== tv[0] || tv[i * 3 + 2] !== tv[2]) xz = false; if (Math.abs(tv[i * 3 + 1] - (1 + 0.05 * Math.sin(i))) > 1e-5) yk = false; }
  ok(nStripped === 1 && xz && yk && av[(n - 1) * 3] > 2.5, 'root motion: x / z of the hips track frozen at frame 0, height kept, other bones untouched');
  // speed matching: playback follows the real ground speed
  r.root.position.set(0, 0, 0);
  for (let i = 0; i < 90; i++) { r.root.position.x += 8.5 / 60; V.animateCharacter(r, st({ anim: 'run', weapon: null, aimPoint: null }), 1 / 60); }
  const fast = r.actions.run.getEffectiveTimeScale();
  for (let i = 0; i < 120; i++) { r.root.position.x += 3 / 60; V.animateCharacter(r, st({ anim: 'run', weapon: null, aimPoint: null }), 1 / 60); }
  const slow = r.actions.run.getEffectiveTimeScale();
  ok(r.glb.tpl.runSpeed === 5 && !r.glb.tpl.runAuto && fast > 1.5 && slow < 1 && slow >= 0.5, `run clip speed follows the ground speed with the heroes.json runSpeed 5 (sprint ${fast.toFixed(2)}x, 3 m/s ${slow.toFixed(2)}x)`);
  // measured reference (nova has no runSpeed in heroes.json): the planted-foot speed of the run clip; moving at exactly that speed plays the clip at 1x
  const rn = nova.glb.tpl, ref = rn.ref.run;
  ok(rn.runAuto && ref >= 1 && ref <= 9 && rn.ref.strafeL >= 1 && rn.ref.back >= 1, `nova: run speed measured from the clip's planted foot (${ref.toFixed(2)} m/s, strafe ${rn.ref.strafeL.toFixed(2)}, back ${rn.ref.back.toFixed(2)})`);
  nova.root.position.set(0, 0, 0); nova.glb.lx = null; nova.glb.spd = 0;
  for (let i = 0; i < 120; i++) { nova.root.position.x += ref / 60; V.animateCharacter(nova, st({ anim: 'run', weapon: null, aimPoint: null }), 1 / 60); }
  ok(Math.abs(nova.actions.run.getEffectiveTimeScale() - 1) < 0.08, 'moving at the measured speed plays the run clip at 1x: ' + nova.actions.run.getEffectiveTimeScale().toFixed(3));
  for (let i = 0; i < 30; i++) V.animateCharacter(r, st({ anim: 'back', weapon: null, aimPoint: null }), 1 / 60);
  V.disposeCharacter(r);
  for (let i = 0; i < 40; i++) V.animateCharacter(nova, st({ anim: 'back', weapon: null, aimPoint: null }), 1 / 60);
  ok(nova.actions.back.getEffectiveTimeScale() < 0, 'a model without a back clip plays its run clip in reverse');
}

// ---- 8. fallbacks: 404 / corrupt / variant 1
{
  const chef = V.makeCharacter({}, 'chef', '#fff', { name: 'Chef', variant: 0 }), bolt = V.makeCharacter({}, 'bolt', '#fff', { name: 'Bolt', variant: 1 });
  ok(!chef.glb && !chef.custom && chef.parts && chef.heroAnim && chef.hero, '404 (chef): the procedural hero');
  ok(!bolt.glb && !bolt.custom && bolt.parts && bolt.heroAnim, 'corrupt file (bolt): the procedural hero');
  for (let i = 0; i < 5; i++) { V.animateCharacter(chef, st({ anim: 'run' }), 1 / 60); V.animateCharacter(bolt, st({ anim: 'cheer' }), 1 / 60); }
  ok(true, 'procedural heroes still animate next to the model heroes');
  const c1 = V.makeCharacter({}, 'captain', '#fff', { name: 'Cap', variant: 1 });
  ok(c1.glb && c1.glb.tpl === cap.glb.tpl && c1.variant === 1, 'variant 1 without a _1 file reuses the _0 model');
  V.disposeCharacter(c1); V.disposeCharacter(chef); V.disposeCharacter(bolt);
}

// ---- 9. hit flash
{
  const a = V.makeCharacter({}, 'captain', '#fff', { variant: 0 }), b = V.makeCharacter({}, 'captain', '#fff', { variant: 0 });
  for (const r of [a, b]) V.animateCharacter(r, st({ anim: 'idle', weapon: null, aimPoint: null }), 1 / 60);
  const em = (r) => Math.max(...r.mats.map((m) => m.emissive.r));
  V.triggerAnim(a, 'hit');
  for (const r of [a, b]) V.animateCharacter(r, st({ anim: 'idle', weapon: null, aimPoint: null }), 1 / 60);
  ok(a.mats.length > 0 && em(a) > 0.5 && em(b) === 0, `hit flash lights only the hit rig (${em(a).toFixed(2)} vs ${em(b).toFixed(2)})`);
  for (let i = 0; i < 20; i++) for (const r of [a, b]) V.animateCharacter(r, st({ anim: 'idle', weapon: null, aimPoint: null }), 1 / 60);
  ok(em(a) === 0 && em(b) === 0, 'hit flash restored');
  ok(a.actions.hit && (V.triggerAnim(a, 'hit'), a.oneShot === 'hit'), 'the mapped hit clip is triggered as a one-shot');
  V.disposeCharacter(a); V.disposeCharacter(b);
}

// ---- 10. clip name mapping (Mixamo / Meshy style names)
{
  const T = V.__heroTest, mk = (n) => new THREE.AnimationClip(n, 1, [new THREE.VectorKeyframeTrack('Hips.position', [0, 1], [0, 0, 0, 0, 0, 0])]);
  const names = ['Idle', 'Running', 'Left Strafe Walking', 'Right Strafe Walking', 'Walking Backwards', 'Jump', 'Falling Idle', 'Falling To Landing', 'Firing Rifle', 'Standing React Large From Front', 'Standing Death Forward 01', 'Samba Dancing', 'Standing Melee Attack Horizontal', 'Rifle Idle', 'Skydiving', 'Floating'];
  const d = T.mapHeroClips(names.map(mk));
  const nm = (r) => (d[r] ? d[r].name : null);
  ok(nm('idle') === 'Idle' && nm('run') === 'Running' && nm('strafeL') === 'Left Strafe Walking' && nm('strafeR') === 'Right Strafe Walking' && nm('back') === 'Walking Backwards', 'Mixamo names: idle / run / strafe L R / back');
  ok(nm('jump') === 'Jump' && nm('fall') === 'Falling Idle' && nm('land') === 'Falling To Landing' && nm('shoot') === 'Firing Rifle' && nm('aim') === 'Rifle Idle', 'Mixamo names: jump / fall / land / shoot / aim');
  ok(nm('hit') === 'Standing React Large From Front' && nm('dead') === 'Standing Death Forward 01' && nm('cheer') === 'Samba Dancing' && nm('chop') === 'Standing Melee Attack Horizontal' && nm('sky') === 'Skydiving' && nm('glide') === 'Floating', 'Mixamo names: hit / dead / cheer / chop / sky / glide');
  ok(T.heroClipName('Armature|mixamo.com|Layer0') !== 'layer0' && T.heroClipName('Armature|RunForward') === 'run forward', 'clip names: Blender prefixes stripped, camelCase split');
  const d2 = T.mapHeroClips(['Walking', 'Idle_B'].map(mk));
  ok(d2.run && d2.run.name === 'Walking' && d2.idle && d2.idle.name === 'Idle_B', 'only a walk clip -> run; only Idle_B -> idle');
  const tb = T.heroRoleTable(d2);
  ok(tb.back && tb.back.rev && tb.fall && tb.fall.alias && tb.aim && tb.aim.clip === d2.idle && !tb.hit && !tb.shoot, 'fallback table: back = reversed run, fall / aim -> idle, hit / shoot stay empty (one-shots)');
  const one = T.mapHeroClips([mk('mixamo.com')]);
  ok(one.idle, 'a single unnamed clip becomes the idle');
}

// ---- 11. dispose: per-rig resources freed, shared ones only with the template
{
  const r = V.makeCharacter({}, 'captain', '#fff', { name: 'Gone', variant: 0 });
  V.animateCharacter(r, st(), 1 / 60);
  const matD = new Set(), skD = []; let geoD = 0, texD = 0;
  for (const m of r.mats) m.addEventListener('dispose', () => matD.add(m));
  for (const m of r.glb.skins) { const sk = m.skeleton, o = sk.dispose.bind(sk); sk.dispose = () => { skD.push(sk); o(); }; }
  const skeletons = new Set(r.glb.skins.map((m) => m.skeleton));
  const tpl = r.glb.tpl, geos = [], texs = new Set();
  tpl.scene.traverse((o) => { if (!o.isMesh) return; geos.push(o.geometry); for (const m of (Array.isArray(o.material) ? o.material : [o.material])) for (const k in m) if (m[k] && m[k].isTexture) texs.add(m[k]); });
  for (const g of geos) g.addEventListener('dispose', () => { geoD++; });
  for (const t of texs) t.addEventListener('dispose', () => { texD++; });
  V.disposeCharacter(r);
  ok(matD.size === r.mats.length && r.mats.length > 0, `dispose frees the per-rig materials (${matD.size}/${r.mats.length})`);
  ok(new Set(skD).size === skeletons.size && skeletons.size > 0, `dispose frees the per-rig skeletons / bone textures (${new Set(skD).size}/${skeletons.size})`);
  ok(geoD === 0 && texD === 0 && !r.root.parent, 'the shared geometry and textures are NOT freed by a rig dispose (other rigs use them)');
  ok(r.mixer._nActiveActions === 0, 'mixer actions stopped');
  const other = V.makeCharacter({}, 'captain', '#fff', { variant: 0 }); V.disposeCharacter(other);
  V.disposeHeroModels();
  ok(geoD === geos.length && geoD > 0 && texD === texs.size && texD > 0, `disposeHeroModels frees the template geometries (${geoD}/${geos.length}) and textures (${texD}/${texs.size})`);
  ok(V.heroModelStatus('captain') === 'builtin' && !V.makeCharacter({}, 'captain', '#fff').glb, 'after disposeHeroModels the hero is the built-in one again');
}
srv.close();
console.log(`\n${nOk} passed, ${nFail} failed`);
process.exit(nFail ? 1 : 0);
