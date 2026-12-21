import { setup } from './common.mjs';
import { assembleHero } from './heroes.mjs';
const H = await setup();
for (const w of ['kai', 'captain']) {
  const a = assembleHero(H, w, 0, 256);
  for (const k of ['skin', 'cloth', 'eyes']) { const m = a[k]; let bad = 0, first = -1; for (let i = 0; i < m.pos.length; i++) if (!isFinite(m.pos[i])) { bad++; if (first < 0) first = i; } let nb = 0; for (let i = 0; i < m.nor.length; i++) if (!isFinite(m.nor[i])) nb++; let wb = 0; for (let i = 0; i < m.sW.length; i++) if (!isFinite(m.sW[i])) wb++; console.log(w, k, 'badPos', bad, 'first', first, 'badNor', nb, 'badW', wb, 'n', m.pos.length / 3); }
}
