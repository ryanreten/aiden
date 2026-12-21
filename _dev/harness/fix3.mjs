import fs from 'node:fs';
let s=fs.readFileSync('clientTiles.mjs','utf8');
function rep(a,b){ if(s.split(a).length!==2) throw new Error('nu '+a.slice(0,50)); s=s.replace(a,()=>b); }
rep("for (let i = 0; i < 300 && !(me.onGround && me.pos.y > 3.45); i++) bad += await runChk(16, [...steps, roof]);\n  K.Space = false; await run(200);",
    "for (let i = 0; i < 300 && !(me.pos.y > 3.45 && me.pos.x > 10.2); i++) bad += await runChk(16, [...steps, roof]); // body fully over the roof slab and above its top\n  K.Space = false; K.KeyW = false; await run(600);");
rep("  await until(() => { if (me.onGround && me.pos.y > 0.55) { K.Space = false; K.KeyW = false; return true; } return false; }, 3000, 'jump onto 0.6 ledge');\n  await run(100);",
    "  for (let i = 0; i < 200 && !(me.pos.x > 3.3 && me.pos.y > 0.55); i++) await run(16);\n  K.Space = false; K.KeyW = false; await run(600);");
fs.writeFileSync('clientTiles.mjs',s);
