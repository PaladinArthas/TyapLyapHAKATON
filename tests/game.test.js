const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { after, before, test } = require("node:test");
const { randomUUID } = require("node:crypto");
const { createContext, runInContext } = require("node:vm");

const port = 31_000 + Math.floor(Math.random() * 15_000);
const baseUrl = `http://127.0.0.1:${port}`;
let server;

async function request(path, body) {
  const response = await fetch(`${baseUrl}${path}`, body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  return { status: response.status, payload };
}

before(async () => {
  server = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore",
  });
  const readyBy = Date.now() + 8_000;
  while (Date.now() < readyBy) {
    if (server.exitCode !== null) throw new Error(`Game server exited with ${server.exitCode}.`);
    try {
      const response = await fetch(`${baseUrl}/api/packs`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Game server did not start in time.");
});

after(async () => {
  if (!server || server.exitCode !== null) return;
  server.kill();
  await new Promise((resolve) => {
    const timeout = setTimeout(resolve, 1_000);
    server.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });
  });
});

test("validates guest input and rejects a move out of turn", async () => {
  const invalid = await request("/api/rooms", { playerId: "short", name: "Player", packId: "hardcore" });
  assert.equal(invalid.status, 400);

  const p1 = randomUUID();
  const p2 = randomUUID();
  const created = await request("/api/rooms", { playerId: p1, name: "Player 1", packId: "hardcore" });
  assert.equal(created.status, 201);
  const joined = await request(`/api/rooms/${created.payload.code}/join`, { playerId: p2, name: "Player 2" });
  assert.equal(joined.payload.phase, "playing");

  const wrongTurn = await request(`/api/rooms/${created.payload.code}/choice`, { playerId: p2, choiceId: "join" });
  assert.equal(wrongTurn.status, 409);

  const response = await request(`/api/rooms/${created.payload.code}/choice`, { playerId: p1, choiceId: "join" });
  assert.equal(response.payload.currentTurnPlayerId, p2);
  assert.equal(response.payload.players.find((player) => player.id === p1).stats.vitality, 81);
});

test("plays every pack through ten rounds and allows a rematch", async () => {
  const packs = await fetch(`${baseUrl}/api/packs`).then((response) => response.json());
  const client = await fetch(`${baseUrl}/client.js`).then((response) => response.text());
  assert.equal(packs.length, 3);

  for (const pack of packs) {
    const p1 = randomUUID();
    const p2 = randomUUID();
    const created = await request("/api/rooms", { playerId: p1, name: "Игрок 1", packId: pack.id });
    const joined = await request(`/api/rooms/${created.payload.code}/join`, { playerId: p2, name: "Игрок 2" });
    let game = joined.payload;
    assert.equal(game.maxRounds, 10);
    assert.match(pack.label, /10 ситуаций/);

    const categories = new Set();
    for (let round = 0; round < game.maxRounds; round += 1) {
      assert.equal(game.phase, "playing");
      assert.equal(game.round, round);
      categories.add(game.scenario.category);
      for (let turn = 0; turn < 2; turn += 1) {
        const playerId = game.currentTurnPlayerId;
        const { stats } = game.players.find((player) => player.id === playerId);
        const lowestStatAfter = (choice) => Math.min(...Object.entries(stats).map(
          ([id, value]) => value + (choice.effect[id] || 0),
        ));
        const choice = game.scenario.choices.reduce((best, option) => lowestStatAfter(option) > lowestStatAfter(best) ? option : best);
        game = (await request(`/api/rooms/${created.payload.code}/choice`, {
          playerId,
          choiceId: choice.id,
        })).payload;
      }
    }

    assert.equal(game.phase, "finished", `${pack.id} should end after the last round`);
    assert.equal(game.endReason, "rounds");
    assert.equal(categories.size, 10);
    assert.ok(game.players.every((player) => player.history.length === 10));
    assert.ok(game.winnerId === null || [p1, p2].includes(game.winnerId));
    const app = {};
    const storage = { getItem: () => null, setItem() {} };
    const browser = createContext({
      document: { getElementById: (id) => id === "app" ? app : {}, addEventListener() {} },
      window: { addEventListener() {} },
      localStorage: storage,
      sessionStorage: storage,
      crypto: { randomUUID: () => game.you },
      URLSearchParams,
      location: { search: "" },
      fetch: (path, options) => fetch(`${baseUrl}${path}`, options),
      game,
    });
    await runInContext(client, browser);
    runInContext("state.room = game; render();", browser);
    assert.match(app.innerHTML, /МАТЧ ЗАВЕРШЁН/);
    assert.match(app.innerHTML, /data-action="rematch"/);
    for (const attribute of pack.attributes) {
      assert.ok(app.innerHTML.includes(attribute.name));
    }
    const rematch = await request(`/api/rooms/${created.payload.code}/rematch`, { playerId: p1 });
    assert.equal(rematch.payload.phase, "playing");
    assert.equal(rematch.payload.round, 0);
    const earlyRematch = await request(`/api/rooms/${created.payload.code}/rematch`, { playerId: p1 });
    assert.equal(earlyRematch.status, 409);
  }
});

test("serves the game interface from the same origin", async () => {
  const response = await fetch(`${baseUrl}/`);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Balance Duel/);

  for (const file of ["styles.css", "client.js"]) {
    const asset = await fetch(`${baseUrl}/${file}`);
    assert.equal(asset.status, 200);
  }

  assert.equal((await fetch(`${baseUrl}/server.js`)).status, 404);
});

test("starts a solo match, plays bot turns, and allows a rematch", async () => {
  const playerId = randomUUID();
  const app = {};
  const storage = { getItem: () => null, setItem() {} };
  const listeners = {};
  const browser = createContext({
    window: { addEventListener() {} },
    document: {
      getElementById: (id) => ({ app, avatar: {}, year: {}, "player-name": { value: "Игрок" } })[id],
      addEventListener: (type, handler) => { listeners[type] = handler; },
      querySelector: () => null,
    },
    localStorage: storage,
    sessionStorage: storage,
    crypto: { randomUUID: () => playerId },
    URL,
    URLSearchParams,
    location: { search: "", href: baseUrl },
    history: { replaceState() {} },
    clearInterval() {},
    setInterval() {},
    fetch: (path, options) => fetch(`${baseUrl}${path}`, options),
  });
  const client = await fetch(`${baseUrl}/client.js`).then((response) => response.text());
  await runInContext(client, browser);
  assert.match(app.innerHTML, /data-action="play-bot"/);
  const click = (dataset) => listeners.click({ target: { closest: () => ({ dataset }) } });
  await Promise.all([click({ action: "play-bot" }), click({ action: "create-room" })]);

  let game = runInContext("state.room", browser);
  const roomPath = `/api/rooms/${game.code}`;
  const bot = game.players.find((player) => player.isBot);
  assert.ok(bot);
  assert.equal(game.phase, "playing");
  assert.equal(game.currentTurnPlayerId, playerId);
  assert.doesNotMatch(app.innerHTML, /data-action="copy-code"/);
  assert.equal((await request(`${roomPath}/join`, { playerId: randomUUID(), name: "Гость" })).status, 409);
  assert.equal((await request(`${roomPath}/join`, { playerId, name: "Игрок" })).payload.gameId, game.gameId);
  assert.equal((await request(`${roomPath}/choice`, { playerId: bot.id, choiceId: game.scenario.choices[0].id })).status, 403);

  for (let turn = 0; turn < game.maxRounds && game.phase === "playing"; turn += 1) {
    assert.equal(game.currentTurnPlayerId, playerId);
    await click({ action: "choice", choiceId: game.scenario.choices[0].id });
    game = runInContext("state.room", browser);
    if (turn === 0) {
      assert.ok(game.players.find((player) => player.isBot).history.some((move) => move.round === 1));
    }
  }
  assert.equal(game.phase, "finished");
  assert.match(app.innerHTML, /МАТЧ ЗАВЕРШЁН/);
  await click({ action: "rematch" });
  game = runInContext("state.room", browser);
  assert.equal(game.phase, "playing");
  assert.equal(game.currentTurnPlayerId, playerId);
  assert.equal(game.players.find((player) => player.isBot).history.length, 0);
  await click({ action: "home" });
  assert.match(app.innerHTML, /data-action="play-bot"/);
  assert.equal((await request(`${roomPath}?playerId=${playerId}`)).status, 404);
});
