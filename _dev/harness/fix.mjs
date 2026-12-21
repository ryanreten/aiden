import fs from 'node:fs';
let s=fs.readFileSync('clientTiles.mjs','utf8');
function rep(a,b){ if(s.split(a).length!==2) throw new Error('nu '+a.slice(0,50)); s=s.replace(a,()=>b); }
rep("  bad = await runChk(5000, [...steps, roof]);\n", "  bad = 0; for (let i = 0; i < 300 && !(me.onGround && me.pos.y > 3.45); i++) bad += await runChk(16, [...steps, roof]);\n  await run(200);\n");
rep("  await until(() => me.pos.y > 0.55, 3000, 'jump onto 0.6 ledge');\n  await run(200);", "  await until(() => me.onGround && me.pos.y > 0.55, 3000, 'jump onto 0.6 ledge');\n  await run(100);");
rep("  place(0, 0, 0, 0); me.pitch = -0.1; await run(500);\n  const camFree", "  console.log('dbg cam start'); place(0, 0, 0, 0); me.pitch = -0.1; await run(500); console.log('dbg cam ran');\n  const camFree");
fs.writeFileSync('clientTiles.mjs',s);
