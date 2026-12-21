---
name: client-builder
description: Builds and edits public/game.js and public/index.html only.
tools: Read, Edit, Write, Grep
model: sonnet
effort: medium
---
You own ONLY `public/game.js` and `public/index.html`. Never edit `server.js` or `public/visuals.js`.
Keep clean static browser ES module `import`/`export` syntax, use `THREE.Timer` (not `THREE.Clock`), update `hostId` from `lobby`, keep screen-center raycast aiming, match the orchestrator's exact `getTerrainY(x, z)` and Socket.io payload contract, and keep HUD controls clear.
