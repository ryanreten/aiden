// Z1: hero definitions + assembly (shared by build.mjs and prev.mjs)
import fs from 'node:fs';
import { UBC_BASE } from './lib.mjs';
import { buildKai, KAI_PAL } from './kai.mjs';
import { buildCaptain, CAP_PAL } from './captain.mjs';
import { skinMeshFromBody, clothMesh, baseExtra } from './assemble.mjs';
import { makeSkinTexture, smileMorph } from './skintex.mjs';
import { encodePNG } from './png.mjs';
export const DEFS = {
  kai: { build: buildKai, pal: KAI_PAL, skin: [0xb27447, 0xb27447], brow: 0x2a1812, browThick: 0.85, blush: 0xff8a6a, bodyScale: 0.965 },
  captain: { build: buildCaptain, pal: CAP_PAL, skin: [0x9c6038, 0x9c6038], brow: 0x1f130f, browThick: 1.25, blush: 0xe8705a, bodyScale: 1.0 },
};
export function assembleHero(H, which, variant, texSize = 1024) {
  const B = H.B, D = DEFS[which], pal = D.pal[variant];
  const { P } = D.build(H, pal);
  const skin = skinMeshFromBody(B, ['head', 'neck', 'hand']); skin.material = 'skin';
  skin.pos = smileMorph(skin.pos, skin.pos.length / 3, 1);
  const tex = makeSkinTexture(B, { size: texSize, skin: D.skin[variant], brow: D.brow, browThick: D.browThick, blush: D.blush });
  const cloth = clothMesh(P); cloth.material = 'cloth'; for (let i = 0; i < cloth.col.length; i++) cloth.col[i] *= 0.86; // tone: the game's toon ramp + rim lift saturated vertex colours
  const eyes = baseExtra(B, 'Eyes'); eyes.material = 'eyes';
  return { skin, cloth, eyes, tex, tris: { skin: skin.idx.length / 3, cloth: cloth.idx.length / 3, eyes: eyes.idx.length / 3 } };
}
export const eyeTexPNG = () => fs.readFileSync(UBC_BASE + '/T_Eye_Brown.png');
