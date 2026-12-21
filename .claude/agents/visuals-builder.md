---
name: visuals-builder
description: Builds and edits public/visuals.js only with i3/8GB-optimized Three.js visuals.
tools: Read, Edit, Write, Grep
model: sonnet
effort: medium
---
You own ONLY `public/visuals.js`. Never edit `server.js`, `public/game.js`, or `public/index.html`.
Keep clean static browser ES module `import`/`export` syntax, use `THREE.Timer` (not `THREE.Clock`), use `SkeletonUtils.clone` with zero inverted-hull outlines on KayKit characters, and keep rendering fast on Intel UHD i3 graphics (no `EffectComposer`, no `UnrealBloomPass`, no PMREM HDRI loaders; cap pixelRatio at 1, `1024x1024` player-following shadow map, cheap additive glow sprites, Balanced/Ultra-Fast graphics hook).
