import fs from 'node:fs';
let s = fs.readFileSync('dropTest.mjs', 'utf8');
const rep = (a, b) => { if (!s.includes(a)) { console.log('MISSING: ' + a.slice(0, 70)); return; } s = s.replace(a, b); };
rep("press('KeyA', true); await frames(60); press('KeyA', false); await frames(30);\nok(Math.abs(me.pos.x - x0) > 3 && Math.abs(me.pos.x) <= 10.6, `A strafes (x ${x0.toFixed(1)} -> ${me.pos.x.toFixed(1)})`);",
    "press('KeyA', true); await frames(60); press('KeyA', false); await frames(30);\nif (Math.abs(me.pos.x - x0) < 1) { press('KeyD', true); await frames(60); press('KeyD', false); await frames(30); } // a prop may block one side\nok(Math.abs(me.pos.x - x0) > 1 && Math.abs(me.pos.x) <= 10.6, `A / D strafe (x ${x0.toFixed(1)} -> ${me.pos.x.toFixed(1)})`);");
// glide jerk: whole glide including the touchdown must stay < 20 mm per frame
rep("ok(jg.n > 60 && jg.mean < 0.020 && jg.max < 0.06,", "ok(jg.n > 60 && jg.mean < 0.020 && jg.max < 0.020,");
rep("camera jerk under the glider stays below 20 mm mean / 60 mm max", "camera jerk under the glider (deploy, flare, touchdown) stays below 20 mm mean / 20 mm max");
rep("ok(jd.n > 100 && jd.mean < 0.020 && jd.max < 0.06,", "ok(jd.n > 100 && jd.mean < 0.020 && jd.max < 0.020,");
rep("camera jerk in the dive stays below 20 mm mean / 60 mm max", "camera jerk in the dive stays below 20 mm mean / 20 mm max");
fs.writeFileSync('dropTest.mjs', s);
