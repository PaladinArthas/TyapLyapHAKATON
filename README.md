# Balance Duel

Balance Duel is a two-player, turn-based decision game. Choose a theme pack, create a room, and invite a friend with a six-character code or link. Each player answers the same scenarios in turn; choices affect their own resource bars. A player loses when any bar reaches zero, or the player with the stronger total balance wins after five rounds.

## Run locally

Requires Node.js 18 or newer. The app has no third-party runtime dependencies.

```powershell
node server.js
```

Open `http://localhost:3000` in two different browser profiles or devices. Create a room in one, then join with its code in the other. To test two guests on one computer, open a private/incognito window so each browser has its own guest identity.

The application also supports `npm start` in environments with a working npm installation.

Run the automated multiplayer and game-flow checks with:

```powershell
node --test
```

## Publish online

Deploy this repository as a single Node.js web service on a host that supports long-running Node processes (for example, Render or Railway). Set the start command to `node server.js`; the service reads the port from `PORT`. The frontend and game API are served from the same origin, so no client-side API URL configuration is required. Use HTTPS in production.

## Current prototype boundaries

- Guest names and win/loss counters are kept in the player's browser; there is no password, account, or cross-device profile.
- Rooms and matches live in server memory and are cleared when the service restarts. Deploy a single server instance; multiple instances need shared storage and a coordination layer.
- Clients poll for room updates, so the game works on ordinary Node hosting without WebSocket configuration. The browser checks for updates about once per second.
