# AI image prompt pack v2 (for the user: Nano Banana / Skybox AI)
The game already uses free CC0 textures from ambientCG. Your AI versions can REPLACE them: save each result with the EXACT file name below into
`aidens-birthday-royale\public\textures\` (keep a copy of the old file first, e.g. rename it to `old_<name>`). JPG, square, 512 x 512 for textures.
Rules for every prompt: never write "Fortnite" or any game name; no text, no logos, no people; it must tile seamlessly; even lighting (no strong shadows baked in).

## Textures (seamless, top-down, even light)
1. `Ground093C_color_512.jpg` - "Seamless tileable texture of fine warm desert sand with gentle wind ripples and a few tiny pebbles, top-down view, even soft daylight, stylised realistic game texture, painterly but detailed, warm tan colour, 512x512"
2. `Ground109_color_512.jpg` - "Seamless tileable texture of compacted dry desert dirt with small cracks and scattered gravel, top-down, even light, stylised realistic game texture, warm brown-tan"
3. `Rock061_color_512.jpg` - "Seamless tileable texture of red sandstone rock face with horizontal strata layers and small chips, front view, even light, stylised realistic game texture, warm red-orange"
4. `Plaster003_color_512.jpg` - "Seamless tileable texture of sun-bleached adobe plaster wall, slightly uneven, small cracks, faint brush marks, front view, even light, stylised realistic game texture, cream colour"
5. `Planks037A_color_512.jpg` - "Seamless tileable texture of weathered wooden planks, vertical boards with visible grain and nail heads, front view, even light, stylised realistic game texture, warm brown"
6. `RoofingTiles013A_color_512.jpg` - "Seamless tileable texture of terracotta clay roof tiles in rows, front view, even light, stylised realistic game texture, warm red-orange"
7. `MetalPlates013_color_512.jpg` - "Seamless tileable texture of painted steel plates with rivets and light scratches, front view, even light, stylised realistic game texture, blue-grey"
8. `Bricks084_color_512.jpg` - "Seamless tileable texture of old sand-coloured bricks with mortar, front view, even light, stylised realistic game texture"

## Sky (Skybox AI by Blockade Labs, or Nano Banana as a wide panorama)
9. `sky_panorama.jpg` (2048 x 1024, equirectangular) - "Equirectangular 360 panorama of a bright deep-blue desert sky with painterly streaky white clouds, warm sun low on one side, faint distant mesas on the horizon, stylised realistic game art, no ground objects, no text". Put it in `public\textures\`; the game will pick it up if present (the world agent adds the loader).

## Effect sprites (PNG with transparent background, 256 x 256)
10. `fx_smoke.png` - "Single soft puff of grey-white smoke on a transparent background, stylised realistic game VFX sprite, centred, soft edges"
11. `fx_dust.png` - "Single puff of warm tan desert dust on a transparent background, game VFX sprite, centred, soft edges"
12. `fx_spark.png` - "Small bright yellow-orange spark burst on a transparent background, game VFX sprite, centred"
13. `fx_muzzle.png` - "Bright yellow-white gun muzzle flash star shape seen from the side, transparent background, game VFX sprite"

After you add files, tell the assistant "textures are in" and it will check them (size, tiling seams, colour against the palette) before using them.
