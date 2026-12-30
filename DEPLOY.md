# Playing online (Blood server)

The game server is now written in Blood (`server/`). One program serves the web files and the
live connection on one port, so there is one link to share.

## Put it online on Render (free, Singapore)

1. Go to <https://dashboard.render.com> and sign up with your GitHub account.
2. Choose **New**, then **Blueprint**, and connect the `aiden` repository.
3. When asked for a branch, pick `blood-rewrite`. Render reads `render.yaml` from it.
4. Apply. The first build takes a few minutes.
5. Open the `https://....onrender.com` link and send it to your brother, sister and cousin.

Good to know:

- On the free plan the server sleeps after about 15 minutes with no visitors. The next visit
  takes up to a minute to wake it, so open the link a little before you all play.
- A new push to `blood-rewrite` redeploys by itself, which ends any match in progress.

## What's new

The host picks a mode in the lobby.

- **Squad:** all of you on one team against bot teams of 4.
- **Duos:** teams of 2. Humans pair up in the order they joined.
- In both, a knocked-down player can be picked up: stand next to them and hold **E** for 4 seconds.
- **Confetti Popper:** a splash weapon. **Grapple Ribbon:** shoot a wall, build or the ground to swing to it.
- Four named places (Candle Town, Balloon Fair, Cake Quarry, Present Depot) have extra loot.

## Run it on your own computer

With [Blood](https://github.com/anomalyco/blood) 0.0.28 installed:

    cd server
    blood test
    blood build --release
    cd ..
    ./server/royale        # then open http://localhost:3000

`PORT` changes the port and `PUBLIC_DIR` the web folder.

## The old Node server

`server.js` is still here, but the browser code on this branch talks to the Blood server only.
To play the old version, use the `worktree-transfer-notes` branch.
