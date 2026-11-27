const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { after, before, test } = require("node:test");
const { randomUUID } = require("node:crypto");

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

test("plays every pack through five rounds and allows a rematch", async () => {
  const packs = await fetch(`${baseUrl}/api/packs`).then((response) => response.json());
  assert.equal(packs.length, 3);

  for (const pack of packs) {
    const p1 = randomUUID();
    const p2 = randomUUID();
    const created = await request("/api/rooms", { playerId: p1, name: "Игрок 1", packId: pack.id });
    const joined = await request(`/api/rooms/${created.payload.code}/join`, { playerId: p2, name: "Игрок 2" });
    let game = joined.payload;

    for (let round = 0; round < game.maxRounds && game.phase === "playing"; round += 1) {
      for (let turn = 0; turn < 2 && game.phase === "playing"; turn += 1) {
        const playerId = game.currentTurnPlayerId;
        game = (await request(`/api/rooms/${created.payload.code}/choice`, {
          playerId,
          choiceId: game.scenario.choices[0].id,
        })).payload;
      }
    }

    assert.equal(game.phase, "finished", `${pack.id} should end after the last round`);
    assert.ok(game.winnerId === null || [p1, p2].includes(game.winnerId));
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
