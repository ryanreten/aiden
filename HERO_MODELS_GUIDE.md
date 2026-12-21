# How to turn your hero images into 3D heroes (for the game)

Goal: for each hero make a 3D character that looks like your art, with a skeleton and animations, saved as a `.glb` file, and drop it in `public\heroes\`.
The game already knows how to load them (round 5 builds this). If a file is missing, the game keeps using the built-in hero, so you can add them one at a time.

## 1. Which files and what to name them
Put the finished files in `C:\Users\thisi\Downloads\PROjects\aidens-birthday-royale\public\heroes\` (create the folder if it does not exist):
`captain_0.glb  captain_1.glb  nova_0.glb  nova_1.glb  bolt_0.glb  bolt_1.glb  chef_0.glb  chef_1.glb  kai_0.glb  kai_1.glb  sparkle_0.glb  sparkle_1.glb`
- `_0` = the first colour version, `_1` = the second (your `_alt` images). If you only make `_0`, `_1` will reuse it. Start with 1-2 heroes to test the pipeline.
- Which of your images is which: captain_0 = hero_captain.png, captain_1 = hero_captain_alt.png, nova_0/1 = hero_nova / hero_nova_alt, bolt_0/1 = hero_bolt / hero_bolt_alt, chef_0/1 = hero_chef / hero_chef_alt, kai_0 = hero_kai (orange), kai_1 = the mint Kai sheet, sparkle_0 = the white/rainbow unicorn, sparkle_1 = the galaxy unicorn. The numbered sheet with all of them is in `Resources photo\new`.

## 2. The pipeline (any tool; names change, the steps are the same)
1. **Image to 3D.** Use an image-to-3D tool (Meshy, Tripo, Hunyuan3D, Rodin, etc.). Give it ONE clean full-body image, front view, arms slightly away from the body (a T-pose or A-pose is best). Crop one figure out of the turnaround sheet (the front view) onto a plain background. If the tool accepts several views, give front + side + back.
   - Settings: "humanoid", standard / "low-poly" quality, 8,000-12,000 triangles maximum, PBR textures off or baked into ONE texture, 2048 px at most. A figure with the hands apart from the body rigs much better than one with the arms touching the body.
2. **Rig it.** Auto-rig the model as a humanoid skeleton: Mixamo (free, upload the model and click "Auto-Rig") or the rigging feature inside Meshy / Tripo. Place the markers (chin, wrists, elbows, knees, groin) when asked.
3. **Animate it.** Add these animations (Mixamo has all of them as "Animations", Meshy/Tripo have libraries too). Download them WITH the skin once (idle) and "Without skin" for the rest, or use the tool's "export with animations" option:
   - Idle, Run, Strafe left, Strafe right, Walk backwards, Jump, Fall/Falling idle, Land, Shoot (rifle fire), Hit reaction, Death, Dance (any fun one), Melee swing (for the pickaxe).
   - Turn **"In place"** ON for Run/Walk/Strafe animations (so the character does not travel). The game also removes any leftover travel.
   - Optional but nice: "Aim"/"Rifle idle", "Skydive", "Glide" (arms-out hover/float).
4. **Export one .glb per hero** containing the model, its skeleton and ALL the animation clips together. Mixamo gives FBX files: combine them in Blender (free): File > Import each FBX, keep the same armature, then File > Export > glTF 2.0 (.glb) with "Animation" on and "Include > Selected Objects" off. Meshy/Tripo can usually export a GLB with animations directly.
   - Plain GLB only: do NOT use Draco, Meshopt or KTX2 compression. Units in metres, Y up, character facing forward (+Z).
5. **Name and drop** the file in `public\heroes\`. Reload the game with Ctrl+F5. The hero shows in the lobby when it loads.

## 3. If something looks wrong
- Character faces backwards / is the wrong size: create `public\heroes\heroes.json` with `{ "captain_0": { "yaw": 3.14159, "height": 1.9 } }` (yaw is in radians; 3.14159 turns it around). Tell me and I will tune it.
- Character slides or floats: your Run animation was exported with root motion; re-export with "In place" on.
- Missing animation names: the game matches names loosely (run, jog, sprint, idle, jump, fall, death, dance ...). If a role is missing it uses Idle. Tell me which clips your files contain and I will map them.
- Game gets slower: lower the triangle count (aim for 8,000) and the texture to 1024.

## 4. What I do when you send files
Tell me "hero files are ready" and which ones. I check each file (size, triangles, skeleton, clip names), fix any orientation or naming problem, test them in the real game, and report honestly which look right.
