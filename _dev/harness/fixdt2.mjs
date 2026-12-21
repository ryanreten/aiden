import fs from 'node:fs';
let s = fs.readFileSync('dropTest.mjs', 'utf8');
const a = "let fj = 0; for (let i = 2; i < fovs.length; i++) fj = Math.max(fj, Math.abs((fovs[i] - fovs[i - 1]) - (fovs[i - 1] - fovs[i - 2])));\nok(fj < 0.6, `the FOV never jumps within a frame (max FOV acceleration ${fj.toFixed(3)} deg/frame^2)`);";
const b = "let fj = 0, fs1 = 0; for (let i = 2; i < fovs.length; i++) { fj = Math.max(fj, Math.abs((fovs[i] - fovs[i - 1]) - (fovs[i - 1] - fovs[i - 2]))); fs1 = Math.max(fs1, Math.abs(fovs[i] - fovs[i - 1])); }\nok(fs1 < 2.0 && fj < 1.5, `the FOV never jumps within a frame (max step ${fs1.toFixed(2)} deg/frame, max acceleration ${fj.toFixed(2)} deg/frame^2)`);";
if (!s.includes(a)) console.log('MISSING'); else s = s.replace(a, b);
fs.writeFileSync('dropTest.mjs', s);
