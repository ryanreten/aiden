import fs from 'node:fs';
import { pathToFileURL } from 'node:url'; import path from 'node:path'; const { mapHeroClips, HERO_ROLES } = await import(pathToFileURL(path.join(process.env.TEMP, 'herorules_extract.mjs')).href);
function names(f) { const b = fs.readFileSync(f); const jl = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + jl).toString()).animations.map(a => a.name); }
const base = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/_dev/assets-heroes/';
const u1 = names(base + 'quaternius-ual-standard/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb');
const u2 = names(base + 'quaternius-ual2-standard/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb');
for (const [label, list] of [['UAL1 only', u1], ['UAL1+UAL2', [...u1, ...u2]]]) {
  const clips = list.map(n => ({ name: n, clone() { return this; } }));
  const m = mapHeroClips(clips, {});
  console.log('== ' + label + ' (stock fuzzy mapper, no heroes.json overrides)');
  for (const r of HERO_ROLES) console.log('  ' + r.padEnd(8) + (m[r] ? m[r].name : '-'));
}
