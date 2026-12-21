import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/visuals.js';
let s = fs.readFileSync(f, 'utf8');
function rep(a, b) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('anchor not unique/found: ' + a.slice(0, 70)); s = s.replace(a, () => b); }

rep("import { HEROES, buildHeroBody, animateHero } from './heroes.js';",
  "import { HEROES, buildHeroBody, animateHero, installHeroMocap, heroMocapInfo, TUNE as HERO_TUNE } from './heroes.js';\nimport { initAnim as initHeroAnim, fetchAnimPack } from './heroAnim.js'; // style6 Z2: the UAL clip pack (mocap for the code-built heroes + the UBC heroes)");

rep("export const ANIMS = ['aim', 'run', 'strafeL', 'strafeR', 'back', 'jump', 'fall', 'glide', 'dead', 'cheer', 'idle', 'sky', 'chop'];",
  "export const ANIMS = ['aim', 'run', 'strafeL', 'strafeR', 'back', 'jump', 'fall', 'glide', 'dead', 'cheer', 'idle', 'sky', 'chop', 'sprint']; // style6 Z2: 'sprint' appended (network index 13; the server clamps anim to 0..15)");

rep("// ---- loading: public/heroes/<key>_<variant>.glb (12 candidates",
`// ---- style6 Z2: the animation pack (public/anim/ual-pack.bin, ~0.5 MB, CC0 Quaternius UAL 1 + 2, 24 clips). Loaded once behind the loading screen; the code-built heroes get their mocap tables baked from it
// (heroes.js installHeroMocap, ~0.1 s for all six), the UBC heroes bind its clips by bone name (heroAnim.js ubcClip). A missing / broken pack is silent: everything stays procedural.
let ANIM_PACK = null, ANIM_PACK_P = null;
export function getAnimPack() { return ANIM_PACK; }
export function loadAnimPack(url = '/anim/ual-pack.bin') {
  if (ANIM_PACK_P) return ANIM_PACK_P;
  ANIM_PACK_P = (async () => {
    try {
      initHeroAnim(THREE);
      const pack = await fetchAnimPack(url + '?v=1');
      installHeroMocap(THREE, pack);
      ANIM_PACK = pack;
      return pack;
    } catch (e) { console.warn('[anim] animation pack not available; procedural animation stays (' + String(e && e.message || e).slice(0, 100) + ')'); return null; }
  })();
  return ANIM_PACK_P;
}
export { HERO_TUNE, heroMocapInfo };

// ---- loading: public/heroes/<key>_<variant>.glb (12 candidates`);

rep("  if (!rig.actions || !rig.actions[role]) return;\n  rig.oneShot = role;",
  "  if (!rig.actions && rig.heroAnim && (role === 'land' || role === 'hit' || role === 'shoot')) { rig.oneShot = role; rig.oneShotT = role === 'land' ? 0.4 : role === 'hit' ? 0.3 : 0.2; return; } // style6 Z2: the code-built heroes have land / hit / shoot poses in animateHero too\n  if (!rig.actions || !rig.actions[role]) return;\n  rig.oneShot = role;");
fs.writeFileSync(f, s); console.log('edit4 ok');
