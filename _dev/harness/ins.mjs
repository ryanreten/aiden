import fs from 'node:fs';
let s=fs.readFileSync('clientTiles.mjs','utf8');
const blk=fs.readFileSync('phys_block.txt','utf8');
const marker="ok(me.onGround && Math.abs(me.pos.y) < 0.01, 'falling onto a tile lands on it');\n";
if(s.split(marker).length!==2) throw new Error('marker');
s=s.replace(marker,()=>marker+blk);
fs.writeFileSync('clientTiles.mjs',s);
