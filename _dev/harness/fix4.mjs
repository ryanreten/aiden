import fs from 'node:fs';
let s=fs.readFileSync('clientTiles.mjs','utf8');
function rep(a,b){ if(s.split(a).length!==2) throw new Error('nu '+a.slice(0,50)); s=s.replace(a,()=>b); }
rep("  place(0, 0, 0, 0);\n}\n", `  place(0, 0, 0, 0);

  // 11. build ghost turns red when the cell overlaps a solid box, blue when free
  const ghostHex = () => { let hex = null; A.scene.traverse(o => { if (o.visible && o.material && o.material.color && o.parent && A.scene.children.includes(o) && [0xff4f81, 0x3fa9f5].includes(o.material.color.getHex())) hex = o.material.color.getHex(); }); return hex; };
  A.S.inv = { mats: 500, stone: 0, metal: 0, slots: [null, null, null, null], ammo: {} };
  A.S.buildMode = 'wall'; place(0, 0, 0, 0); A.S.buildMat = 'wood';
  await run(200);
  const freeHex = ghostHex();
  const blocker = [-12, 0, -12, 12, 3, -1, -1]; SB.push(blocker); await run(200);
  const blockedHex = ghostHex();
  clearBoxes(); await run(200);
  const freeAgain = ghostHex();
  ok(freeHex === 0x3fa9f5 && blockedHex === 0xff4f81 && freeAgain === 0x3fa9f5, \`build ghost: free blue (\${freeHex && freeHex.toString(16)}), over a solid red (\${blockedHex && blockedHex.toString(16)}), free blue again (\${freeAgain && freeAgain.toString(16)})\`);
  A.S.buildMode = null; A.S.inv = null;
}
`);
fs.writeFileSync('clientTiles.mjs',s);
