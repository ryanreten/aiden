import fs from 'node:fs';
let s=fs.readFileSync('clientTiles.mjs','utf8');
function rep(a,b){ if(s.split(a).length!==2) throw new Error('nu '+a.slice(0,50)); s=s.replace(a,()=>b); }
rep("  const K = A.S.keys, SB = A.S.world.solidBoxes;", "  const K = A.S.keys, SB = A.S.world.solidBoxes, camera = A.camera;");
rep("console.log('dbg cam start'); ", ""); rep(" console.log('dbg cam ran');", "");
rep("  await run(200);\n  ok(me.pos.y > 3.45 && me.pos.x > 9.6", "  K.Space = false; await run(200);\n  ok(me.pos.y > 3.45 && me.pos.x > 9.6");
rep("  await until(() => me.onGround && me.pos.y > 0.55, 3000, 'jump onto 0.6 ledge');\n  await run(100);", "  await until(() => { if (me.onGround && me.pos.y > 0.55) { K.Space = false; K.KeyW = false; return true; } return false; }, 3000, 'jump onto 0.6 ledge');\n  await run(100);");
// make a crash fail fast instead of hanging
rep("process.on('uncaughtException', e => errors.push('uncaught: ' + (e && e.stack || e)));", "process.on('uncaughtException', e => { errors.push('uncaught: ' + (e && e.stack || e)); console.log('FAIL uncaught ' + (e && e.stack || e)); process.exitCode = 1; setTimeout(() => process.exit(1), 100); });");
fs.writeFileSync('clientTiles.mjs',s);
