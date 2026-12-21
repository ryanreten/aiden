import fs from 'node:fs';
const P = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/';
let s = fs.readFileSync(P + 'visuals.js', 'utf8');
function rep(a, b) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('anchor: ' + a.slice(0, 80)); s = s.replace(a, () => b); }
rep("'dead', 'cheer', 'chop', 'sky'];\nconst HERO_ONE_SHOT", "'dead', 'cheer', 'chop', 'sky', 'sprint'];\nconst HERO_ONE_SHOT");
rep("fall: ['sky', 'idle'], sky: ['fall'],", "fall: ['sky', 'idle'], sky: ['fall'], sprint: ['run', 'idle'],");
rep("for (const r of ['aim', 'run', 'strafeL', 'strafeR', 'fall', 'sky', 'glide', 'jump', 'cheer', 'dead']) {", "for (const r of ['aim', 'run', 'strafeL', 'strafeR', 'fall', 'sky', 'glide', 'jump', 'cheer', 'dead', 'sprint']) {");
rep("  if (role !== 'run' && role !== 'strafeL' && role !== 'strafeR' && role !== 'back') return;\n  const a = rig.actions[role]; if (!a) return;", "  if (role !== 'run' && role !== 'sprint' && role !== 'strafeL' && role !== 'strafeR' && role !== 'back') return;\n  const a = rig.actions[role]; if (!a) return;");
rep("a.setEffectiveTimeScale((a._rev ? -1 : 1) * (g.spd > 0.4 ? Math.min(2, Math.max(0.5, g.spd / (g.tpl.ref[role] || g.tpl.runSpeed))) : 1));", "a.setEffectiveTimeScale((a._rev ? -1 : 1) * (g.spd > 0.4 ? Math.min(2, Math.max(0.5, g.spd / (g.tpl.ref[role] || g.tpl.runSpeed))) : 1)); // (style6 Z2: 'sprint' = the run clip at sprint speed)");
// build one-shot for code-built heroes
rep("(role === 'land' || role === 'hit' || role === 'shoot')) { rig.oneShot = role; rig.oneShotT = role === 'land' ? 0.4 : role === 'hit' ? 0.3 : 0.2; return; }", "(role === 'land' || role === 'hit' || role === 'shoot' || role === 'build')) { rig.oneShot = role; rig.oneShotT = role === 'land' ? 0.4 : role === 'hit' || role === 'build' ? 0.3 : 0.2; return; }");
fs.writeFileSync(P + 'visuals.js', s);
s = fs.readFileSync(P + 'heroes.js', 'utf8');
rep("  if (role === 'hit' && edge) a.hitT = 1;", "  if (role === 'hit' && edge) a.hitT = 1;\n  if (role === 'build' && edge) a.buildT = 1; // style6 Z2: build slap (chest dips, arms reach forward when no weapon IK is holding them)");
rep("  if (a.shootT > 0) { const s = a.shootT;", "  if (a.buildT > 0) { const b = Math.sin(Math.PI * (1 - a.buildT)); a.buildT = max(0, a.buildT - dt / 0.3); TGT[TRX] += 0.16 * b; TGT[NRX] += 0.08 * b; TGT[RSX] -= 0.9 * b; TGT[LSX] -= 0.6 * b; TGT[RE] -= 0.4 * b; }\n  if (a.shootT > 0) { const s = a.shootT;");
fs.writeFileSync(P + 'heroes.js', s);
s = fs.readFileSync(P + 'game.js', 'utf8');
rep("      V.animateCharacter(myP.rig, {\n        anim: winnerCheer ? 'cheer' : S.me.anim,", "      if (S.predPlace && S.predPlace !== myP._lastPP) { myP._lastPP = S.predPlace; V.triggerAnim(myP.rig, 'build'); } // style6 Z2: build slap on every placement\n      V.animateCharacter(myP.rig, {\n        anim: winnerCheer ? 'cheer' : S.me.anim,");
fs.writeFileSync(P + 'game.js', s);
console.log('edit14 ok');
