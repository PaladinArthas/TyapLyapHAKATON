const app = document.getElementById("app");
const toast = document.getElementById("toast");
const avatar = document.getElementById("avatar");
const identityKey = "balance-duel-player";
const tabIdentityKey = "balance-duel-player-id";
const statsKey = "balance-duel-stats";

function readIdentity() {
  let name;
  try {
    const saved = JSON.parse(localStorage.getItem(identityKey) || "null");
    if (saved && typeof saved.name === "string") name = saved.name;
  } catch (error) {
    console.warn("Could not read the saved guest profile.", error);
  }
  let id;
  try {
    id = sessionStorage.getItem(tabIdentityKey);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(tabIdentityKey, id);
    }
  } catch (error) {
    console.warn("Could not read the tab guest identity.", error);
    id = crypto.randomUUID();
  }
  const identity = {
    id,
    name: name || `Игрок ${Math.floor(10 + Math.random() * 90)}`,
  };
  writeIdentity(identity);
  return identity;
}

function writeIdentity(value) {
  localStorage.setItem(identityKey, JSON.stringify({ name: value.name }));
  sessionStorage.setItem(tabIdentityKey, value.id);
}

function readStats() {
  try {
    const stats = JSON.parse(localStorage.getItem(statsKey) || "{}");
    return {
      wins: Number(stats.wins) || 0,
      losses: Number(stats.losses) || 0,
      seenGames: Array.isArray(stats.seenGames) ? stats.seenGames : [],
    };
  } catch (error) {
    console.warn("Could not read saved game statistics.", error);
    return { wins: 0, losses: 0, seenGames: [] };
  }
}

const state = {
  identity: readIdentity(),
  stats: readStats(),
  packs: [],
  selectedPackId: "hardcore",
  room: null,
  roomCode:
    new URLSearchParams(location.search).get("room")?.toUpperCase() || "",
  polling: false,
  creatingRoom: false,
};

let toastTimer;
let pollTimer;
document.getElementById("year").textContent = String(new Date().getFullYear());
avatar.textContent = state.identity.name.slice(0, 1).toLocaleUpperCase("ru");

function setConnection(online) {
  const dot = document.querySelector(".connection-dot");
  const label = document.querySelector(".connection-label");
  if (dot) dot.style.background = online ? "" : "#f0444b";
  if (label)
    label.lastChild.textContent = online
      ? " СЕРВЕР НА СВЯЗИ"
      : " ПЕРЕПОДКЛЮЧЕНИЕ";
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3400);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Сервер вернул непонятный ответ. Попробуйте ещё раз.");
  }
  if (!response.ok)
    throw new Error(payload.error || "Не удалось выполнить запрос.");
  return payload;
}

function currentName() {
  const field = document.getElementById("player-name");
  const name = field
    ? field.value.trim().replace(/\s+/g, " ")
    : state.identity.name;
  if (!name || name.length > 20)
    throw new Error("Введите имя от 1 до 20 символов.");
  state.identity.name = name;
  writeIdentity(state.identity);
  avatar.textContent = name.slice(0, 1).toLocaleUpperCase("ru");
  return name;
}

function renderHome() {
  const selected =
    state.packs.find((pack) => pack.id === state.selectedPackId) ||
    state.packs[0];
  if (!selected) {
    app.innerHTML =
      '<div class="loading-state"><span class="loader"></span><span>Загружаем паки...</span></div>';
    return;
  }
  const packCards = state.packs
    .map(
      (pack) => `
    <button class="pack-card${pack.id === selected.id ? " selected" : ""}" type="button" data-action="select-pack" data-pack-id="${escapeHtml(pack.id)}" aria-pressed="${pack.id === selected.id}">
      <span class="pack-check">●</span>
      <span class="pack-label">${escapeHtml(pack.label)}</span>
      <h3>${escapeHtml(pack.title)}</h3>
      <p>${escapeHtml(pack.description)}</p>
      <span class="pack-attributes">${pack.attributes.map((attribute) => `<span class="attribute-chip">${escapeHtml(attribute.name)}</span>`).join("")}</span>
    </button>`,
    )
    .join("");

  app.innerHTML = `
    <section class="hero">
      <span class="eyebrow"><span class="eyebrow-mark">◈</span> ДУЭЛЬ РЕШЕНИЙ</span>
      <h1>Сможешь удержать <span>баланс?</span></h1>
      <p>Жизнь подкидывает ситуации. Выбирай, что делать, и следи за ресурсами. Сыграй с ботом или позови друга.</p>
      <div class="steps">
        <span class="step-chip"><span class="step-number">1</span> Выбери пак</span><span class="step-divider"></span>
        <span class="step-chip"><span class="step-number">2</span> Создай комнату</span><span class="step-divider"></span>
        <span class="step-chip"><span class="step-number">3</span> Играй онлайн</span>
      </div>
    </section>

    <section class="profile-strip">
      <div class="profile-main">
        <span class="profile-icon">♙</span>
        <span class="profile-text"><strong>${escapeHtml(state.identity.name)}</strong><span class="profile-sub">ГОСТЬ · ГОТОВ К ДУЭЛИ</span></span>
      </div>
      <form class="profile-form" data-form="profile">
        <label for="player-name">Как тебя называть?</label>
        <input id="player-name" maxlength="20" value="${escapeHtml(state.identity.name)}" aria-label="Имя игрока" autocomplete="nickname">
        <button class="button button-quiet" type="submit">Сохранить</button>
      </form>
      <div class="profile-stats">
        <div class="profile-stat"><span>Победы</span><strong>${state.stats.wins}</strong></div>
        <div class="profile-stat"><span>Поражения</span><strong>${state.stats.losses}</strong></div>
      </div>
    </section>

    <section class="lobby-grid">
      <div class="panel">
        <div class="panel-heading">
          <div><h2>1. Выбери пак вопросов</h2><p>Пак задаёт ситуации и шкалы обоих игроков.</p></div>
          <span class="count-pill">ДОСТУПНО: ${state.packs.length}</span>
        </div>
        <div class="pack-grid">${packCards}</div>
        <div class="panel-bottom">
          <span class="selected-label">Выбран пак: <strong>${escapeHtml(selected.title)}</strong></span>
          <div class="match-actions">
            <button class="button button-secondary" type="button" data-action="play-bot">Играть с ботом</button>
            <button class="button button-primary" type="button" data-action="create-room">＋ Создать комнату</button>
          </div>
        </div>
      </div>

      <aside class="panel side-panel">
        <span class="side-icon">♜</span>
        <h2>2. Вход по коду друга</h2>
        <p>Друг уже создал комнату? Введи шестизначный код — и сразу начнётся матч.</p>
        <form class="join-form" data-form="join">
          <label for="room-code">Код комнаты</label>
          <input id="room-code" maxlength="6" placeholder="Например, A7K-92P" value="${escapeHtml(state.roomCode)}" autocomplete="off" spellcheck="false">
          <button class="button button-light button-wide" type="submit">Войти в комнату&nbsp; ↗</button>
        </form>
        <div class="divider-or">ИЛИ</div>
        <div class="invite-note"><span class="invite-link">↗ ИГРАЙТЕ ВМЕСТЕ</span><b>Без регистрации и пароля.</b> Просто поделись ссылкой-приглашением с другом.</div>
      </aside>
    </section>
  `;
}

function renderStats(player, attributes, active) {
  return `
    <div class="stat-list">${attributes
      .map((attribute) => {
        const value = Number(player.stats?.[attribute.id] || 0);
        return `<div class="stat-row">
        <div class="stat-label"><span class="stat-name">${escapeHtml(attribute.icon)} &nbsp;${escapeHtml(attribute.name)}</span><span class="stat-value${value <= 10 ? " critical" : ""}">${value}/100</span></div>
        <div class="stat-track"><div class="stat-fill${value <= 10 ? " critical" : ""}" style="width:${Math.max(0, Math.min(100, value))}%"></div></div>
      </div>`;
      })
      .join("")}</div>`;
}

function renderPlayer(player, index, stateRoom, attributes) {
  if (!player) {
    return `<section class="player-card"><div class="empty-opponent"><span class="player-token opponent">P${index + 1}</span><strong>Ждём соперника</strong><span>Отправь другу код комнаты</span></div></section>`;
  }
  const isYou = player.id === stateRoom.you;
  const active = player.id === stateRoom.currentTurnPlayerId;
  const tag = isYou ? "(Вы)" : player.isBot ? "(Компьютер)" : "(Игрок 2)";
  const status =
    stateRoom.phase === "playing"
      ? active
        ? '<span class="player-status turn">ВАШ ХОД</span>'
        : '<span class="player-status">ЖДЁТ ХОДА</span>'
      : `<span class="player-status${player.connected ? " online" : ""}">${player.connected ? "● ОНЛАЙН" : "НЕ В СЕТИ"}</span>`;
  const totals = attributes.reduce(
    (sum, attribute) => sum + Number(player.stats?.[attribute.id] || 0),
    0,
  );
  return `
    <section class="player-card${active ? " active-turn" : ""}">
      <div class="player-heading">
        <span class="player-token${isYou ? "" : " opponent"}">P${index + 1}</span>
        <span style="min-width:0"><span class="player-name">${escapeHtml(player.name)}</span><span class="player-tag">${tag}</span></span>
        ${status}
      </div>
      ${
        stateRoom.phase === "lobby"
          ? `<div class="waiting-state"><span class="waiting-icon">…</span><strong>Игрок подключится перед стартом</strong></div>`
          : renderStats(player, attributes, active)
      }
      <div class="player-footer"><span>${stateRoom.phase === "playing" ? "Баланс" : "Статус сети"}</span><b>${stateRoom.phase === "playing" ? `${totals} / ${attributes.length * 100}` : player.connected ? "ONLINE" : "OFFLINE"}</b></div>
    </section>`;
}

function renderWaitingRoom() {
  return `
    <div class="waiting-state">
      <span class="waiting-icon">↗</span>
      <h2>Комната создана</h2>
      <p>Отправь другу код или ссылку. Матч начнётся автоматически, когда он присоединится.</p>
      <button class="invite-code-big" type="button" data-action="copy-code">${escapeHtml(state.room.code)}</button>
      <span class="waiting-tip">Нажми на код, чтобы скопировать ссылку-приглашение</span>
    </div>`;
}

function renderGameCard(room) {
  if (room.phase === "lobby")
    return `<section class="game-card">${renderWaitingRoom()}</section>`;
  const currentPlayer = room.players.find(
    (player) => player.id === room.currentTurnPlayerId,
  );
  if (!currentPlayer)
    return `<section class="game-card"><div class="waiting-state"><h2>Подключаем игру...</h2></div></section>`;
  const isYourTurn = room.currentTurnPlayerId === room.you;
  const alreadyAnswered = room.answeredPlayerIds.includes(room.you);
  const scenario = room.scenario;
  const choices =
    isYourTurn && !alreadyAnswered
      ? scenario.choices
          .map(
            (choice) => `
    <button class="choice-button" type="button" data-action="choice" data-choice-id="${escapeHtml(choice.id)}">
      <span class="choice-text">${escapeHtml(choice.text)}</span><span class="choice-arrow">›</span>
    </button>`,
          )
          .join("")
      : "";
  const answerStatus = alreadyAnswered
    ? `<div class="answer-state"><span class="answer-icon">✓</span> Ответ принят. Ждём, пока соперник выберет свой вариант.</div>`
    : !isYourTurn
      ? `<div class="answer-state"><span class="answer-icon">◷</span> Ходит ${escapeHtml(currentPlayer.name)}. Как только он ответит, ход перейдёт к тебе.</div>`
      : "";
  const myHistory =
    room.players.find((player) => player.id === room.you)?.history || [];
  const lastAnswer = myHistory.find((entry) => entry.round === room.round + 1);
  return `
    <section class="game-card">
      <div class="turnline">
        <span class="turn-badge">${isYourTurn ? "◉ Твой ход" : `◉ Отвечает: ${escapeHtml(currentPlayer.name)}`}</span>
        <span class="turn-hint">Решение повлияет на твои шкалы</span>
      </div>
      <article class="scenario">
        <div class="scenario-category">СИТУАЦИЯ · ${escapeHtml(scenario.category)}</div>
        <h1>${escapeHtml(scenario.title)}</h1>
        <p class="scenario-note">Решения имеют последствия: рискованный выбор может принести пользу, но и обрушить важную шкалу.</p>
      </article>
      <div class="choices-heading">${isYourTurn ? "Выбери решение:" : "Ждём решение соперника:"}</div>
      <div class="choice-list">${choices}</div>
      ${answerStatus}
      ${lastAnswer ? `<div class="answer-history">Твой выбор в этом раунде: <strong>${escapeHtml(lastAnswer.choiceText)}</strong></div>` : ""}
    </section>`;
}

function recordFinishedGame(room) {
  if (!room.gameId || state.stats.seenGames.includes(room.gameId)) return;
  state.stats.seenGames.push(room.gameId);
  state.stats.seenGames = state.stats.seenGames.slice(-100);
  if (room.winnerId === state.identity.id) state.stats.wins += 1;
  else if (room.winnerId) state.stats.losses += 1;
  localStorage.setItem(statsKey, JSON.stringify(state.stats));
}

function renderResult(room, attributes) {
  recordFinishedGame(room);
  const winner = room.players.find((player) => player.id === room.winnerId);
  const isWinner = room.winnerId === room.you;
  const reason =
    room.endReason === "critical"
      ? "Одна из шкал игрока обнулилась — баланс не выдержал."
      : room.endReason === "left"
        ? "Соперник покинул матч. Победа засчитана тебе."
        : "Все раунды сыграны. Итог определила сумма значений по всем шкалам.";
  const scoreCard = (player) => {
    const won = player.id === room.winnerId;
    return `<div class="result-player ${won ? "winner" : "loser"}">
      <div class="result-player-title"><span>${escapeHtml(player.name)}${player.id === room.you ? " (Ты)" : ""}</span><span class="result-badge">${won ? "ПОБЕДИТЕЛЬ" : "ИГРОК"}</span></div>
      ${attributes.map((attribute) => `<div class="result-score">${escapeHtml(attribute.name)} <b style="float:right;color:${player.stats[attribute.id] <= 10 ? "#ff6269" : "#f1f1f4"}">${player.stats[attribute.id]}/100</b></div>`).join("")}
    </div>`;
  };
  return `
    <section class="result-card">
      <div class="trophy">♜</div>
      <div class="result-kicker">МАТЧ ЗАВЕРШЁН · РАУНД ${Math.min(room.round + 1, room.maxRounds)}</div>
      <h1>${winner ? `Победил: ${escapeHtml(winner.name)}` : "Ничья!"}</h1>
      <p class="result-reason">${reason}</p>
      <div class="result-grid">${room.players.map(scoreCard).join("")}</div>
      <div class="result-actions">
        <button class="button button-primary" type="button" data-action="rematch" ${room.players.length < 2 ? "disabled" : ""}>↻ Реванш</button>
        <button class="button button-secondary" type="button" data-action="home">⌂ В лобби</button>
      </div>
    </section>`;
}

function renderRoom() {
  const room = state.room;
  if (!room) return renderHome();
  const attributes =
    state.packs.find((pack) => pack.id === room.pack.id)?.attributes || [];
  const isSolo = room.players.some((player) => player.isBot);
  const youIndex = Math.max(
    0,
    room.players.findIndex((player) => player.id === room.you),
  );
  const orderedPlayers = [
    room.players[youIndex],
    room.players[youIndex === 0 ? 1 : 0],
  ].filter(Boolean);
  const roundLabel =
    room.phase === "lobby"
      ? "ОЖИДАНИЕ"
      : room.phase === "finished"
        ? "ФИНАЛ"
        : `РАУНД ${room.round + 1} / ${room.maxRounds}`;
  app.innerHTML = `
    <div class="room-banner">
      <div class="room-banner-left"><span class="room-code">КОМНАТА: ${escapeHtml(room.code)}</span><span class="room-pack">${escapeHtml(room.pack.title)}</span></div>
      <div class="room-banner-right"><span class="round-pill">${roundLabel}</span>${isSolo ? "" : '<button class="button button-quiet" type="button" data-action="copy-code">↗ Пригласить</button>'}<button class="button button-quiet" type="button" data-action="home">Выйти</button></div>
    </div>
    ${
      room.phase === "finished"
        ? renderResult(room, attributes)
        : `
      <div class="room-content">
        ${renderPlayer(orderedPlayers[0], youIndex, room, attributes)}
        ${renderGameCard(room)}
        ${renderPlayer(orderedPlayers[1], youIndex === 0 ? 1 : 0, room, attributes)}
      </div>`
    }`;
}

function render() {
  if (state.room) renderRoom();
  else renderHome();
}

function setRoom(room) {
  state.room = room;
  state.roomCode = room.code;
  const url = new URL(location.href);
  url.searchParams.set("room", room.code);
  history.replaceState(null, "", url);
  render();
  startPolling();
}

function clearRoomUrl() {
  const url = new URL(location.href);
  url.searchParams.delete("room");
  history.replaceState(null, "", url);
}

async function startPolling() {
  clearInterval(pollTimer);
  if (!state.roomCode) return;
  const poll = async () => {
    if (state.polling || !state.roomCode) return;
    state.polling = true;
    try {
      const room = await api(
        `/api/rooms/${encodeURIComponent(state.roomCode)}?playerId=${encodeURIComponent(state.identity.id)}`,
      );
      state.room = room;
      setConnection(true);
      render();
    } catch (error) {
      setConnection(false);
      if (state.room) {
        console.warn("Room refresh failed.", error);
      }
    } finally {
      state.polling = false;
    }
  };
  await poll();
  pollTimer = setInterval(poll, 1200);
}

async function createRoom(solo) {
  const name = currentName();
  const room = await api("/api/rooms", {
    method: "POST",
    body: JSON.stringify({
      playerId: state.identity.id,
      name,
      packId: state.selectedPackId,
      solo,
    }),
  });
  setRoom(room);
}

async function joinRoom(code) {
  const name = currentName();
  const room = await api(
    `/api/rooms/${encodeURIComponent(code.toUpperCase())}/join`,
    {
      method: "POST",
      body: JSON.stringify({ playerId: state.identity.id, name }),
    },
  );
  setRoom(room);
}

async function leaveRoom() {
  if (state.roomCode) {
    try {
      await api(`/api/rooms/${encodeURIComponent(state.roomCode)}/leave`, {
        method: "POST",
        body: JSON.stringify({ playerId: state.identity.id }),
      });
    } catch (error) {
      console.warn("Could not leave room cleanly.", error);
    }
  }
  clearInterval(pollTimer);
  state.room = null;
  state.roomCode = "";
  clearRoomUrl();
  render();
}

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-form]");
  if (!form) return;
  event.preventDefault();
  try {
    if (form.dataset.form === "profile") {
      const name = currentName();
      showToast(`Имя сохранено: ${name}`);
      renderHome();
    } else if (form.dataset.form === "join") {
      const code = document
        .getElementById("room-code")
        .value.replace(/[^A-Z0-9]/gi, "")
        .toUpperCase();
      if (code.length !== 6)
        throw new Error("Код комнаты должен состоять из 6 символов.");
      await joinRoom(code);
    }
  } catch (error) {
    showToast(error.message);
  }
});

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  try {
    if (action === "select-pack") {
      state.selectedPackId = button.dataset.packId;
      renderHome();
    } else if (action === "create-room" || action === "play-bot") {
      if (state.creatingRoom) return;
      state.creatingRoom = true;
      button.disabled = true;
      try {
        await createRoom(action === "play-bot");
      } finally {
        state.creatingRoom = false;
      }
    } else if (action === "choice") {
      button.disabled = true;
      const room = await api(
        `/api/rooms/${encodeURIComponent(state.roomCode)}/choice`,
        {
          method: "POST",
          body: JSON.stringify({
            playerId: state.identity.id,
            choiceId: button.dataset.choiceId,
          }),
        },
      );
      state.room = room;
      render();
    } else if (action === "copy-code") {
      const invite = new URL(location.href);
      invite.searchParams.set("room", state.roomCode);
      await navigator.clipboard.writeText(invite.toString());
      showToast("Ссылка-приглашение скопирована.");
    } else if (action === "home") {
      await leaveRoom();
    } else if (action === "rematch") {
      button.disabled = true;
      const room = await api(
        `/api/rooms/${encodeURIComponent(state.roomCode)}/rematch`,
        {
          method: "POST",
          body: JSON.stringify({ playerId: state.identity.id }),
        },
      );
      state.room = room;
      render();
    }
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
});

document.addEventListener("input", (event) => {
  if (event.target.id === "room-code") {
    const start = event.target.selectionStart;
    event.target.value = event.target.value
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 7);
    event.target.setSelectionRange(start, start);
  }
});

async function initialize() {
  try {
    state.packs = await api("/api/packs");
    if (!state.packs.some((pack) => pack.id === state.selectedPackId))
      state.selectedPackId = state.packs[0]?.id;
    render();
    if (state.roomCode) {
      try {
        await joinRoom(state.roomCode.replace(/[^A-Z0-9]/gi, ""));
      } catch (error) {
        state.roomCode = "";
        clearRoomUrl();
        renderHome();
        showToast(error.message);
      }
    }
  } catch (error) {
    app.innerHTML = `<section class="result-card"><h1>Не удалось загрузить игру</h1><p class="result-reason">${escapeHtml(error.message)}</p><button class="button button-primary" type="button" onclick="location.reload()">Попробовать снова</button></section>`;
  }
}

const modal = document.getElementById("myModal");

let landingTimer;

function showLanding() {
  modal.style.opacity = "1";
  modal.style.pointerEvents = "auto";
  modal.style.cursor = "pointer";
}

function hideLanding() {
  modal.style.opacity = "0";
  modal.style.pointerEvents = "none";
  modal.style.cursor = "default";

  clearTimeout(landingTimer);

  landingTimer = setTimeout(showLanding, 15000);
}

window.addEventListener("click", function (event) {
  if (event.target === modal) {
    hideLanding();
  }
});

window.addEventListener("load", function () {
  showLanding();
});

initialize();
