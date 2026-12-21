import fs from 'node:fs';
let s = fs.readFileSync('dropTest.mjs', 'utf8');
const rep = (a, b) => { if (!s.includes(a)) { console.log('MISSING: ' + a.slice(0, 70)); return; } s = s.replace(a, b); };
rep("cams.push([cam.position.x, cam.position.y, cam.position.z, tag]); fovs.push(cam.fov);", "cams.push([cam.position.x, cam.position.y, cam.position.z, tag, me.pos.y, me.vel.y, S.dipT, me.onGround ? 1 : 0, me.sky, S.shake]); fovs.push(cam.fov);");
rep("gi.slice(0, 5).map(g => `${(g[0] * 1000).toFixed(1)}@${g[1]} y${g[2].toFixed(1)}`).join(' | ')", "gi.slice(0, 5).map(g => `${(g[0] * 1000).toFixed(1)}@${g[1]} y${g[2].toFixed(1)} ctx[${[-2, -1, 0, 1].map(d => { const c = cams[g[1] + d]; return c ? `py${c[4].toFixed(2)} vy${c[5].toFixed(2)} dip${c[6].toFixed(2)} g${c[7]} ${c[8]} sh${(c[9] || 0).toFixed(3)}` : '-'; }).join(' / ')}]`).join(' | ')");
fs.writeFileSync('dropTest.mjs', s);
