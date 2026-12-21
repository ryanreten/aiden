import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/heroes.js';
let s = fs.readFileSync(f, 'utf8');
function rep(a, b) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('anchor not unique/found: ' + a.slice(0, 60)); s = s.replace(a, () => b); }

// 1. import
rep("export const HEROES = [\n  { key: 'captain'", "import { initAnim, makeFK, bakeCodeClip, gaitPhaseFrame } from './heroAnim.js'; // style6 Z2: mocap retarget (tables are baked from the UAL clip pack by installHeroMocap)\n\nexport const HEROES = [\n  { key: 'captain'");

// 2. bases
rep("const B_IDLE = 0, B_RUN = 1, B_JUMP = 2, B_FALL = 3, B_SKY = 4, B_GLIDE = 5, B_LAND = 6, B_CHEER = 7, B_DEAD = 8, NB = 9;",
  "const B_IDLE = 0, B_RUN = 1, B_JUMP = 2, B_FALL = 3, B_SKY = 4, B_GLIDE = 5, B_LAND = 6, B_CHEER = 7, B_DEAD = 8, B_BACK = 9, NB = 10; // B_BACK (style6 Z2): the procedural run, kept for back-pedalling while the mocap run drives forward / strafing");

// 3. POSES + TUNE + mocap block
const BLOCK = fs.readFileSync(new URL('./mocapBlock.js', import.meta.url), 'utf8');
rep("const POSES = [poseIdle, poseRun, poseJump, poseFall, poseSky, poseGlide, poseLand, poseCheer, poseDead];\nexport const TUNE = { omF: 0.85, omMax: 17 }; // r5 g2: cadence factor / cap of the speed-driven step phase (the QA lab sweeps these; see animateHero)", BLOCK.trimEnd());

// 4. state fields
rep("ph: 0, om: 12, sp: 6, jumpT: 0, ikG: 0, wristL: 0, wristR: 0 };", "ph: 0, om: 12, sp: 6, jumpT: 0, ikG: 0, wristL: 0, wristR: 0, mc: null, gph: 0, psi: 0, rt: 0, rprev: '', th: 0, om2: 0, lean: 0 };");
fs.writeFileSync(f, s); console.log('edit1 ok');
