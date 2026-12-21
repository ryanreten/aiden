# TRANSFER: continuing Aiden's Birthday Royale in Claude Code on the web

This repo is the SOURCE ONLY, moved from a Windows laptop. The earlier conversation cannot be copied across; the project's own notes replace it.

## First message to paste into the web session
"Read TRANSFER.md, then HANDOFF.md (section 0b progress log, newest first), then STYLE_ROUND8.md and the newest _dev/REVIEW_*.md. Obey the rules in HANDOFF.md section 2. Run `npm install`, then `node server.js`, and confirm the game boots before changing anything. Then continue round 8: the open item is the Ultra-Fast GPU regression from V1 (wall decals/props); prove any fix with interleaved A/B runs against the round-7 build."

## What is here
- `server.js`, `public/` (client: game.js, visuals.js, heroes.js, toy.js, ...), `package.json`: the playable game (Node 20+, express + socket.io + Three.js).
- `HANDOFF.md`, `STYLE_ROUND*.md`, `*_PLAN.md`, `ARENA_NOTES.md`, `CREDITS-assets.md`: state, plans, rules, asset credits.
- `_dev/harness/`: about 27 Node test suites (`node tilesTest.mjs` etc.). `_dev/*.ps1`: Windows PowerShell gate/package scripts (they will not run on Linux as-is).

## What was left out on purpose (about 46 GB on the laptop)
`.checkpoints/` (old builds), `dist/` (zips), `_dev/e2e/` (browser-test outputs), `_dev/packtmp`, `_dev/reference-shots` (screenshots), `_dev/assets-heroes` (CC0 source packs: Quaternius UBC/UAL, re-downloadable; the shipped files are in `public/`), `Photos/`, test logs.

## Things that change in the cloud
- Paths in the notes are Windows (`C:\Users\thisi\...`) and some harness files hard-code them: use repo-relative paths and grep for `jobs\\9fc45d8a` and `C:\\Users`.
- Real-browser FPS numbers (Ultra-Fast / Balanced) are only valid on the laptop's real GPU. A cloud sandbox has no GPU: use it for code, logic suites and review, not for fps claims.
- The memory/CHROME LOCK rules and the hourly AUTO-CONTINUE cron in HANDOFF.md were laptop-specific and do not carry over.
- Rules still apply: original designs only (CC0 bases with credits, never Fortnite/Epic assets or names), no secrets in the repo, no deploys without the owner's say-so.
