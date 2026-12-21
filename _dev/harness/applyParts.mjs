import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/server.js';
let s = fs.readFileSync(f, 'utf8');
const rep = (a, b) => { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('not unique/missing: ' + a.slice(0, 70)); s = s.replace(a, () => b); };
rep(`function updateReloads(now) {
  for (const p of participants()) {`, `function updateReloads(now) {
  for (const p of _parts) { // (called from the tick after refreshParts)`);
rep(`function updateUses(now) {
  for (const p of participants()) {`, `function updateUses(now) {
  for (const p of _parts) { // (called from the tick after refreshParts)`);
fs.writeFileSync(f, s); console.log('ok');
