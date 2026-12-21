# Image pack for Aiden's Birthday Royale (prompts for Nano Banana / Gemini image / any image tool)

Drop every finished image into `C:\Users\thisi\Downloads\PROjects\Resources photo\new\` using the file names below, then tell me "images are ready".
All art must be ORIGINAL (no Fortnite/Epic characters, logos, names or skins; no real people; no brands). Your own photos are fine only if they contain no people.

## 0. Master style prompt (paste at the start of EVERY image chat, keep the same chat for consistency)
"Art direction for a bright, colourful, stylised 3D party battle-royale game set in a floating desert arena. Chunky cartoon proportions, smooth rounded shapes,
saturated but harmonious colours (warm tan sand, cyan sky, coral, sunny yellow, teal, purple accents), soft painterly lighting from the upper left, gentle rim light,
clean readable silhouettes, subtle hand-painted texture, no photorealism, no text unless I ask, no logos, no watermarks, no real brands. Original designs only.
Plain flat background of pure #FF00FF magenta unless I say otherwise (so I can cut it out). Output PNG, square 2048x2048 unless I say otherwise."

## 1. Hero turnaround sheets (6 images) -> hero_captain.png, hero_nova.png, hero_bolt.png, hero_chef.png, hero_kai.png, hero_sparkle.png
Use: model reference (front / side / back in one image) and face/outfit colours. Ask for 3 views side by side, same scale, neutral standing pose, arms slightly away from the body, full body, feet visible.
- Captain Confetti: "Character turnaround sheet (front, side, back), cheerful party pirate captain, tricorn hat with a feather and a gold star, red long coat with gold buttons and a pink sash, boots, curly brown beard, eyepatch with a star, chunky stylised proportions, head about 1/4 of body height."
- Nova: "Character turnaround sheet, friendly astronaut, chunky white suit with orange panels, glossy bubble helmet with the face visible, small jetpack with two nozzles, chest control box with three tiny lights."
- Bolt: "Character turnaround sheet, friendly robot, boxy head with a glowing LED smiley face screen, antenna with a pink ball, rounded torso with a dial, segmented arms, chunky feet, copper colour."
- Chef Sizzle: "Character turnaround sheet, cheerful chef, tall puffy white chef hat, double-breasted white jacket, blue apron, red neckerchief, oven mitt on one hand, spatula on the back, curly moustache."
- Kickflip Kai: "Character turnaround sheet, teen skater, oversized orange hoodie, backwards purple cap, headphones, cargo shorts, high white socks, chunky sneakers, skateboard strapped to the back."
- Sparkle: "Character turnaround sheet, kid in a unicorn-hoodie, hood with a small horn and ears, rainbow mane down the back, star-pattern leggings, sparkly sneakers."
Also ask for the second colour version of each (a different palette) as a second image: hero_<name>_alt.png.

## 2. Seamless textures (8 images, 1024x1024, must tile) -> tex_sand.png, tex_plaster.png, tex_planks.png, tex_rock.png, tex_roof.png, tex_metal.png, tex_cactus.png, tex_dirt.png
Prompt pattern: "Seamless tileable texture, top-down, flat even lighting, no perspective, no shadows, stylised hand-painted, <SUBJECT>. Perfectly tileable on all four edges. Background: none, fill the whole image."
Subjects: warm tan desert sand with soft wind ripples | cream adobe plaster wall with subtle cracks and chips | weathered wooden planks, horizontal | red-orange stratified sandstone rock | wooden roof deck boards with nails | rusty blue shipping-container ribbed metal | green cactus skin with tiny spines | packed dirt road with pebbles.

## 3. Sky (2 images) -> sky_dome.png (4096x2048 equirectangular), sky_cloudsea.png (2048x2048 top-down)
- "Equirectangular 360 panorama, 2:1, bright sunny cyan sky, deep blue at the top fading to pale near the horizon, big soft stylised cumulus clouds, warm sun glow on the left, no ground, no horizon objects."
- "Top-down view of a soft stylised sea of white-and-pale-blue clouds, seamless, bright daylight, gentle shading."

## 4. Props and vehicles (concept sheets, 3 views each) -> prop_bus.png, prop_dropcrate.png, prop_chest.png, prop_pinata.png, prop_windmill.png
Use my current original designs: Party Bus = chunky retro bus, sunny-yellow top and coral bottom, roof deck with railing, bunting and speakers, hung under a candy-striped balloon, "PARTY BUS" lettering, normal wheels in arches.
PARTY DROP crate = pink painted planks, teal frame, gold bolts, confetti stencil, star emblem, "PARTY DROP" lettering, under a striped balloon. Chest = chunky wooden treasure chest, domed lid, dark riveted straps, padlock plate. Piñata = purple/pink/teal paper-fringe party donkey with a cargo box on its back.
Prompt pattern: "Concept sheet with front, side and top views, <DESCRIPTION>, clean orthographic-style, plain magenta background."

## 5. Weapons (7 images, side view) -> gun_pistol.png, gun_ar.png, gun_shotgun.png, gun_smg.png, gun_sniper.png, gun_gold.png, gun_arc.png
Prompt pattern: "Side view of a chunky stylised toy-like <WEAPON> for a party battle game, bright colours, rounded shapes, no real-gun branding, no text, plain magenta background, 2048x1024."
Weapons: starter pistol | assault rifle | pump shotgun | SMG | sniper rifle with scope | golden blaster | electric Arc Blaster (cyan lightning coils, legendary).

## 6. HUD and menus (images with plain magenta or transparent background)
- logo.png (2048x1024): "Game logo 'AIDEN'S BIRTHDAY ROYALE', chunky 3D bubble letters, yellow and white with pink outline, small party hat on the A, confetti, bright blue background removed (magenta)."
- lobby_bg.png (3840x2160): "Wide bright sunny desert arena plaza seen from a low angle, soft blur, empty centre for characters, floating arena in a cyan sky, no characters, no text."
- icons_loot.png (2048x2048): "4x4 grid of game item icons on a flat magenta background, each centred in its cell: medkit, shield potion jug, small shield jar, ammo box, wood planks, stone brick, metal scrap, pistol, rifle, shotgun, SMG, sniper, golden blaster, arc blaster, supply crate, chest."
- rarity_frames.png (2048x512): "Five rounded square item frames side by side, grey, green, blue, purple, gold, glowing edges, empty centres on magenta."
- minimap_frame.png (1024x1024): "Round minimap frame, chunky blue metal ring with small gold studs, empty centre on magenta."
- victory.png / eliminated.png (2048x1024): "Celebration banner with confetti burst, empty space for text" / "Dramatic 'ELIMINATED' banner shape with a red X, empty space for text" (no actual text).

## 7. Effects sprite sheets (RGBA look on magenta) -> fx_sheet.png (2048x2048, 4x4 cells)
"4x4 sprite sheet on flat magenta: soft smoke puff, sand dust puff, muzzle flash star, yellow spark, white impact ring, orange fireball, cyan electric arc, confetti pieces (mixed colours), glow dot, water-drop splash, light beam gradient, heal sparkle, shield bubble ripple, debris chunk, speed-line streak, star burst."

## How I will use them (so you know what to expect)
- Textures, sky, UI, icons, effects: loaded straight into the game (I convert and optimise them).
- Hero / bus / crate / weapon sheets: modelling references and colour guides for the procedural models.
- If you also run an IMAGE-TO-3D tool (Meshy, Tripo, Hunyuan3D, etc.) on the turnaround images, export GLB with at most 3,000 triangles per hero and one 1024x1024 texture; humanoids can be auto-rigged with Mixamo. I can load GLBs, but moving them with the game's animations needs a rigged skeleton, so send me the GLBs and I will tell you honestly whether they fit before using them.
