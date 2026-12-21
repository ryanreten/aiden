import { setup, bodyRing, v3 } from './common.mjs';
const H = await setup(); const { Z } = H; const seg = 24;
const U = v3(1,0,0), FR = v3(0,0,1), UP = v3(0,1,0);
console.log('TORSO y: zc rx rzF rzB');
let zc = -0.01;
for (const y of [0.86,0.92,1.0,1.08,1.16,1.24,1.30,1.36]) {
  const cas = y < 1.02 ? Z.torsoLegs : Z.torso; let c = v3(0,y,zc), br = bodyRing(H, cas, c, U, FR, seg, 0.45, null, 1);
  c = v3(0,y,zc + (br.rad[6]-br.rad[18])/2); br = bodyRing(H, cas, c, U, FR, seg, 0.45, null, 1); zc = c.z;
  console.log(y.toFixed(2), zc.toFixed(3), ((br.rad[0]+br.rad[12])/2).toFixed(3), br.rad[6].toFixed(3), br.rad[18].toFixed(3));
}
console.log('LEG(L) y: avg radius, centre offset x');
for (const y of [0.95,0.85,0.75,0.65,0.55,0.45,0.35,0.25,0.15,0.10]) { const c = v3(0.114,y,-0.036), br = bodyRing(H, Z.legL, c, U, FR, seg, 0.4, null, 1); const a = br.rad.reduce((s,v)=>s+v,0)/seg; console.log(y.toFixed(2), a.toFixed(3), 'x', br.rad[0].toFixed(3), br.rad[12].toFixed(3), 'z', br.rad[6].toFixed(3), br.rad[18].toFixed(3)); }
console.log('ARM(L) x: avg radius up/down front/back');
for (const x of [0.12,0.2,0.3,0.4,0.5,0.6,0.68,0.72]) { const c = v3(x,1.455,-0.068), br = bodyRing(H, Z.armHandL, c, UP, FR, seg, 0.3, null, 1); const a = br.rad.reduce((s,v)=>s+v,0)/seg; console.log(x.toFixed(2), a.toFixed(3), 'up', br.rad[0].toFixed(3), 'dn', br.rad[12].toFixed(3), 'fr', br.rad[6].toFixed(3), 'bk', br.rad[18].toFixed(3)); }
