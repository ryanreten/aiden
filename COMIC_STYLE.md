# COMIC INK + INK RUSH (contract, 2026-12-21)
The user chose: restyle the WHOLE game as COMIC INK (bold black outlines, halftone dots, flat colours, BAM-style word bursts on hits) and add a 3-MINUTE MINI ROYALE mode (tiny map, no bus, fast loot, building on, quickly closing circle, last one standing). HANDOFF.md section 2 rules apply: original art only (no Epic / Marvel / DC assets, logos, names or lookalikes), never delete project files.

## Look
- Ink `#14101f` (never pure black). Paper `#fff6df`. Yellow `#ffd21f`, red `#ff3b30`, blue `#1e9bff`, teal `#16c7b0`, pink `#ff4fa3`, violet shade `#5a3fd6`.
- Flat colour, two or three light bands, violet shadows, halftone dots only where light turns to shade. Thick ink contour, thinner inner lines.
- UI = printed comic panels: solid flat fills, 3-4 px ink borders, HARD offset ink shadow (no blur), small skew, yellow caption boxes, halftone dot corners (CSS radial-gradient). No glass, no glow, no soft gradients. Must look premium and modern, not childish clip art.
- Type: `Bangers` for big shouts only; the condensed display face already in use for labels; Nunito for body text. Fallbacks must hold when Google Fonts is unreachable.
- Contrast: body text at least 4.5:1. HUD stays minimal in combat; nothing may cover the crosshair area.

## Ownership (edit ONLY your part; exact-string edits; Grep first; `node --check` style syntax check after each batch)
- LEAD: public/visuals.js, public/heroes.js, public/toy.js, public/r3*.js, public/real.js, public/paint.js (shading, outlines, sky, world, effects).
- M (mode): server.js; public/game.js ONLY the mode list / mode memory / mode-dependent flow and texts; _dev/harness/miniTest.mjs (new).
- U (ui): public/index.html; public/inkwords.js (new); public/game.js ONLY the HUD hooks that call inkwords and HUD class names.
- Never commit, never push, never touch git state: the lead does.

## Mode `mini` = "INK RUSH", sub "3-minute mini royale"
Third card in the lobby after Classic BR and Tile Arena. Reuses the classic solid island rules on a much smaller map. No blimp: players appear spread out around the map on the ground after the normal countdown. Start with pistol + pickaxe and 60 of each material. Chests / floor loot dense and fast. The circle starts closing about 25 s in and is shut at 3:00, so a match always ends by about 3:00-3:10. Classic and arena must behave exactly as before.

## Tools (cloud)
- `node _dev/cloud/shot.cjs --out DIR --port N --mode mini` screenshots (software GL; no fps claims). Start your own server: `PORT=N node server.js`. One browser at a time per agent, keep each script to about a minute, stop only processes you started.
- `_dev/cloud/gate.sh WORKDIR [name-regex]` runs the 31 suites on a scratch copy.

## Design rules (why things are the way they are)
1. **One loud effect.** Feedback is ranked: hit = small word, shield break / headshot = bigger word, elimination = the *impact frame* (ink, paper and one spot colour for ~0.1 s, `inkImpact()` in visuals.js). Nothing else may use it. At most once per 1.5 s, off with "reduce motion".
2. **The first 20 seconds are for looting.** Ink Rush: 50 starting shield, a weapon near every spawn, and bots leave people alone at first (`truceMs`: easy 22 s, normal 15 s, hard 7 s) unless that person shoots them.
3. **Dead means next match.** When only bots are left the match ends after 7 s (`wrapMs`); most eliminations wins.
4. **Losing still moves something.** Three party goals are always open (`public/rush.js`, this browser only, no gameplay effect); stars raise a rank.
5. **Heroes read at 30 m:** big head, hands and shoes; slim waist, broad chest; tops lie over trousers; one crisp shade edge (`INK_CEL`), no dots on faces; one inked upper lid and one inked mouth stroke.
6. **Guns kick, then give the aim back.** Recoil is a spring that always returns to where the player aimed; never add a kick that has to be corrected by hand. Ink marks stay solid and vanish; only dust fades.
7. **Every landmark is one silhouette** you can name from across the map, and its ground paint stays softer than a hero.
