const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes, randomUUID } = require("node:crypto");

const PORT = Number(process.env.PORT) || 3000;
const STATIC_FILES = new Set(["index.html", "styles.css", "client.js", "img/land.jpg"]);
const rooms = new Map();
const ROOM_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_ROUNDS = 5;

const packs = [
  {
    id: "campus",
    label: "Хит · 5 ситуаций",
    title: "Студактив: путь до председателя",
    description: "Мероприятия, дедлайны, ректорат и вечный недосып активиста.",
    attributes: [
      { id: "energy", name: "Энергия", icon: "⚡" },
      { id: "authority", name: "Авторитет", icon: "♛" },
      { id: "fund", name: "Бюджет фонда", icon: "▤" },
      { id: "study", name: "Учёба", icon: "▧" },
    ],
    scenarios: [
      {
        category: "Организация фестиваля",
        title: "За 2 часа до посвящения первокурсников заболел диджей, а колонки не привезли. Ваши действия?",
        choices: [
          { id: "rent", text: "Взять аппаратуру в срочную аренду за свой счёт и встать за пульт самому", effect: { energy: -18, authority: 14, fund: -16, study: -4 } },
          { id: "acoustic", text: "Переформатировать вечер в акустический квартирник под гитару", effect: { energy: 4, authority: -3, fund: 8, study: 2 } },
          { id: "postpone", text: "Перенести мероприятие и спокойно подготовиться к завтрашнему коллоквиуму", effect: { energy: 10, authority: -15, fund: 3, study: 12 } },
        ],
      },
      {
        category: "Сложный дедлайн",
        title: "До сдачи курсовой сутки, а половина команды ещё не прислала свои части. Что будете делать?",
        choices: [
          { id: "allnighter", text: "Собрать всех на ночной спринт и закрыть пробелы вместе", effect: { energy: -16, authority: 10, fund: 0, study: 12 } },
          { id: "delegate", text: "Распределить задачи заново и попросить преподавателя о короткой отсрочке", effect: { energy: 5, authority: -4, fund: 0, study: 8 } },
          { id: "solo", text: "Переделать всё самостоятельно, чтобы не подвести команду", effect: { energy: -22, authority: 4, fund: 0, study: 2 } },
        ],
      },
      {
        category: "Бюджет мероприятия",
        title: "Спонсор отменил перевод за день до события. Уже оплачены только самые важные расходы.",
        choices: [
          { id: "fundraiser", text: "Срочно запустить сбор среди выпускников и локальных компаний", effect: { energy: -10, authority: 10, fund: 18, study: -5 } },
          { id: "simplify", text: "Сократить программу и провести тёплое камерное событие", effect: { energy: 5, authority: -2, fund: 10, study: 4 } },
        ],
      },
      {
        category: "Командная работа",
        title: "Два организатора поссорились и отказываются работать вместе. До открытия регистрации три дня.",
        choices: [
          { id: "mediate", text: "Устроить спокойный разговор и договориться о разделении зон ответственности", effect: { energy: -6, authority: 9, fund: 0, study: 3 } },
          { id: "choose", text: "Поддержать самого надёжного и быстро назначить замену второму", effect: { energy: 2, authority: -8, fund: 0, study: 0 } },
        ],
      },
      {
        category: "Сессия",
        title: "На этой неделе экзамен и главное заседание студсовета. Они совпали по времени.",
        choices: [
          { id: "exam", text: "Попросить команду провести заседание без вас и сосредоточиться на экзамене", effect: { energy: 8, authority: -5, fund: 0, study: 16 } },
          { id: "meeting", text: "Провести заседание, а экзамен подготовить по конспектам в дороге", effect: { energy: -12, authority: 10, fund: 0, study: -10 } },
        ],
      },
    ],
  },
  {
    id: "hardcore",
    label: "Хардкор · 5 ситуаций",
    title: "Выживание в общаге",
    description: "Комната, соседи, тараканы и стипендия за 3 дня до конца месяца.",
    attributes: [
      { id: "vitality", name: "Сытость", icon: "♨" },
      { id: "cash", name: "Карманные деньги", icon: "▤" },
      { id: "room", name: "Отношения с блоком", icon: "♣" },
      { id: "loyalty", name: "Лояльность команды", icon: "⚿" },
    ],
    scenarios: [
      {
        category: "Бытовая драма",
        title: "В 2 ночи соседи жарят картошку, а утром в 8:00 обход коменданта.",
        choices: [
          { id: "join", text: "Присоединиться к пиру и съесть половину сковородки", effect: { vitality: 16, cash: -6, room: 12, loyalty: 0 } },
          { id: "report", text: "Потребовать всё убрать и проверить коридор прямо сейчас", effect: { vitality: -5, cash: 0, room: -18, loyalty: 0 } },
          { id: "sleep", text: "Надеть беруши и попытаться выспаться перед обходом", effect: { vitality: 10, cash: 0, room: -3, loyalty: 0 } },
        ],
      },
      {
        category: "Последние деньги",
        title: "До стипендии три дня. В холодильнике — одинокая сосиска и половина лимона.",
        choices: [
          { id: "cook", text: "Сварить общий суп из остатков и разделить со всеми", effect: { vitality: 12, cash: 5, room: 12, loyalty: 0 } },
          { id: "order", text: "Заказать большую пиццу на последние деньги", effect: { vitality: 18, cash: -18, room: 5, loyalty: 0 } },
          { id: "ask", text: "Написать домой и попросить перевести на продукты", effect: { vitality: 8, cash: 4, room: 0, loyalty: 0 } },
        ],
      },
      {
        category: "Общий проект",
        title: "Команда просит закончить макет к утру. Вы уже вторую ночь спите по четыре часа.",
        choices: [
          { id: "push", text: "Собраться и допилить макет всей командой сегодня", effect: { vitality: -16, cash: 0, room: 0, loyalty: 16 } },
          { id: "boundary", text: "Объяснить ситуацию и предложить сдать качественную версию завтра", effect: { vitality: 8, cash: 0, room: 0, loyalty: -4 } },
        ],
      },
      {
        category: "Комендантский час",
        title: "Вы задержались в городе, а до закрытия общежития осталось десять минут.",
        choices: [
          { id: "run", text: "Поймать такси и успеть к закрытию", effect: { vitality: -5, cash: -14, room: 7, loyalty: 0 } },
          { id: "friend", text: "Позвонить соседу, чтобы он встретил и объяснил ситуацию", effect: { vitality: 3, cash: 0, room: 6, loyalty: 0 } },
        ],
      },
      {
        category: "Большая уборка",
        title: "В блоке объявили генеральную уборку, но ваши соседи уверены, что за них всё сделаете вы.",
        choices: [
          { id: "share", text: "Составить короткий график, чтобы каждый убрал свою часть", effect: { vitality: -3, cash: 0, room: 10, loyalty: 3 } },
          { id: "clean", text: "Убраться самому и забыть об этом конфликте", effect: { vitality: -12, cash: 0, room: 4, loyalty: 0 } },
        ],
      },
    ],
  },
  {
    id: "startup",
    label: "IT · 5 ситуаций",
    title: "IT-стартап и дедлайны",
    description: "Продакшен упал в пятницу вечером, инвестор просит AI, а тимлид ушёл в отпуск.",
    attributes: [
      { id: "sales", name: "Стабильность прода", icon: "▤" },
      { id: "focus", name: "Менталка", icon: "◉" },
      { id: "investment", name: "Инвестиции", icon: "↗" },
      { id: "speed", name: "Скорость релиза", icon: "</>" },
    ],
    scenarios: [
      {
        category: "Релиз в пятницу",
        title: "Заказчик просит прикрутить нейросеть за 4 часа до демо-дня.",
        choices: [
          { id: "hack", text: "Захардкодить костыль поверх API без тестов", effect: { sales: -14, focus: -12, investment: 8, speed: 15 } },
          { id: "delay", text: "Аргументированно отложить фичу на следующий спринт", effect: { sales: 6, focus: 10, investment: -8, speed: -5 } },
          { id: "mock", text: "Показать безопасный прототип на тестовых данных и обозначить ограничения", effect: { sales: 6, focus: 6, investment: 8, speed: 4 } },
        ],
      },
      {
        category: "Продакшен",
        title: "Мониторинг показывает рост ошибок. Через час начинается презентация для нового клиента.",
        choices: [
          { id: "rollback", text: "Откатить релиз, уведомить клиента и восстановить стабильную версию", effect: { sales: 14, focus: -3, investment: 0, speed: -6 } },
          { id: "patch", text: "Выкатить срочный фикс прямо в прод без дополнительной проверки", effect: { sales: -12, focus: -9, investment: 3, speed: 12 } },
          { id: "mitigate", text: "Включить ограниченный режим и собрать команду на диагностику", effect: { sales: 8, focus: -5, investment: 2, speed: 3 } },
        ],
      },
      {
        category: "Инвестор просит AI",
        title: "Инвестор хочет добавить AI к следующему демо, но команда не проверяла качество данных.",
        choices: [
          { id: "promise", text: "Пообещать AI-функцию к демо и разобраться по ходу", effect: { sales: 0, focus: -10, investment: 16, speed: 12 } },
          { id: "scope", text: "Предложить ограниченный прототип с проверяемыми данными и чёткими метриками", effect: { sales: 4, focus: 5, investment: 10, speed: 1 } },
          { id: "decline", text: "Отказаться, пока нет надёжного датасета и критериев качества", effect: { sales: 7, focus: 8, investment: -8, speed: -6 } },
        ],
      },
      {
        category: "Команда",
        title: "Тимлид ушёл в отпуск, а важное техническое решение никто не хочет брать на себя.",
        choices: [
          { id: "document", text: "Зафиксировать варианты, риски и быстро выбрать обратимое решение", effect: { sales: 6, focus: 5, investment: 0, speed: 7 } },
          { id: "wait", text: "Заморозить изменения до возвращения тимлида", effect: { sales: 8, focus: 7, investment: -4, speed: -12 } },
        ],
      },
      {
        category: "Технический долг",
        title: "Новая фича почти готова, но нестабильный модуль ломает соседние сценарии.",
        choices: [
          { id: "refactor", text: "Выделить спринт на исправление модуля и добавить регрессионные тесты", effect: { sales: 12, focus: 7, investment: -4, speed: -8 } },
          { id: "ship", text: "Выпустить фичу с известными ограничениями и планом отката", effect: { sales: -6, focus: -4, investment: 4, speed: 13 } },
        ],
      },
    ],
  },
];

const packById = new Map(packs.map((pack) => [pack.id, pack]));

function jsonResponse(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(value));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 16_384) {
        reject(Object.assign(new Error("Запрос слишком большой."), { status: 413 }));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Некорректный JSON."), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function validPlayerId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(value);
}

function validPlayerName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  return name.length >= 1 && name.length <= 20 ? name : null;
}

function getRoom(code) {
  const room = rooms.get(String(code || "").toUpperCase());
  if (!room) throw Object.assign(new Error("Комната не найдена. Проверьте код или создайте новую."), { status: 404 });
  room.updatedAt = Date.now();
  return room;
}

function newCode() {
  let code;
  do {
    const bytes = randomBytes(6);
    code = Array.from(bytes, (byte) => ROOM_CODE_CHARS[byte % ROOM_CODE_CHARS.length]).join("");
  } while (rooms.has(code));
  return code;
}

function publicState(room, playerId) {
  return {
    code: room.code,
    pack: { id: room.pack.id, title: room.pack.title, description: room.pack.description },
    phase: room.phase,
    round: room.round,
    maxRounds: MAX_ROUNDS,
    scenario: room.phase === "playing" ? room.pack.scenarios[room.round] : null,
    currentTurnPlayerId: room.currentTurnPlayerId,
    answeredPlayerIds: [...room.answeredPlayerIds],
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      isBot: Boolean(player.isBot),
      stats: { ...player.stats },
      connected: player.isBot || Date.now() - player.lastSeen < 8_000,
      history: player.history.slice(-MAX_ROUNDS).map((entry) => ({ ...entry })),
    })),
    you: playerId,
    winnerId: room.winnerId,
    endReason: room.endReason,
    gameId: room.gameId,
  };
}

function resetMatch(room) {
  room.phase = "playing";
  room.round = 0;
  room.currentTurnPlayerId = room.players[0].id;
  room.answeredPlayerIds = [];
  room.winnerId = null;
  room.endReason = null;
  room.gameId = randomUUID();
  for (const player of room.players) {
    player.stats = Object.fromEntries(room.pack.attributes.map((attribute) => [attribute.id, 65]));
    player.history = [];
  }
}

function finishMatch(room, winnerId, reason) {
  room.phase = "finished";
  room.winnerId = winnerId;
  room.endReason = reason;
  room.currentTurnPlayerId = null;
}

function handleChoice(room, playerId, choiceId) {
  if (room.phase !== "playing") throw Object.assign(new Error("Матч сейчас не идёт."), { status: 409 });
  if (room.currentTurnPlayerId !== playerId) throw Object.assign(new Error("Сейчас ход соперника."), { status: 409 });
  const scenario = room.pack.scenarios[room.round];
  const choice = scenario.choices.find((item) => item.id === choiceId);
  if (!choice) throw Object.assign(new Error("Такого варианта ответа нет."), { status: 400 });
  const player = room.players.find((item) => item.id === playerId);
  if (room.answeredPlayerIds.includes(playerId)) throw Object.assign(new Error("Вы уже ответили в этом раунде."), { status: 409 });

  for (const attribute of room.pack.attributes) {
    const previous = player.stats[attribute.id];
    player.stats[attribute.id] = Math.max(0, Math.min(100, previous + (choice.effect[attribute.id] || 0)));
  }
  player.history.push({ round: room.round + 1, choiceId: choice.id, choiceText: choice.text });
  room.answeredPlayerIds.push(playerId);

  if (room.pack.attributes.some((attribute) => player.stats[attribute.id] === 0)) {
    finishMatch(room, room.players.find((item) => item.id !== playerId)?.id || null, "critical");
    return;
  }

  const opponent = room.players.find((item) => item.id !== playerId);
  if (room.answeredPlayerIds.length === room.players.length) {
    if (room.round + 1 >= MAX_ROUNDS) {
      const score = (item) => Object.values(item.stats).reduce((total, value) => total + value, 0);
      const ownScore = score(room.players[0]);
      const opponentScore = score(room.players[1]);
      finishMatch(room, ownScore === opponentScore ? null : ownScore > opponentScore ? room.players[0].id : room.players[1].id, "rounds");
      return;
    }
    room.round += 1;
    room.answeredPlayerIds = [];
    room.currentTurnPlayerId = room.round % 2 === 0 ? room.players[0].id : room.players[1].id;
  } else {
    room.currentTurnPlayerId = opponent.id;
  }
}

function playBotTurns(room) {
  const bot = room.players.find((player) => player.isBot);
  if (!bot) return;
  while (room.currentTurnPlayerId === bot.id) {
    const { choices } = room.pack.scenarios[room.round];
    const choice = choices[Math.floor(Math.random() * choices.length)];
    handleChoice(room, bot.id, choice.id);
  }
}

function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\/+/, "");
  if (!STATIC_FILES.has(requested)) {
    res.writeHead(404);
    return res.end("Not found");
  }
  const filePath = path.join(__dirname, requested);
  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const extension = path.extname(filePath);
    const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };
    res.writeHead(200, { "Content-Type": types[extension] || "application/octet-stream", "X-Content-Type-Options": "nosniff" });
    res.end(content);
  });
}

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;
  for (const [code, room] of rooms) {
    if (Date.now() - room.updatedAt > 2 * 60 * 60 * 1000) rooms.delete(code);
  }

  if (req.method === "GET" && pathname === "/api/packs") {
    return jsonResponse(res, 200, packs.map(({ id, label, title, description, attributes }) => ({ id, label, title, description, attributes })));
  }

  if (req.method === "POST" && pathname === "/api/rooms") {
    const body = await readJson(req);
    if (!validPlayerId(body.playerId)) throw Object.assign(new Error("Не удалось определить игрока. Обновите страницу."), { status: 400 });
    const name = validPlayerName(body.name);
    if (!name) throw Object.assign(new Error("Имя должно содержать от 1 до 20 символов."), { status: 400 });
    const pack = packById.get(body.packId);
    if (!pack) throw Object.assign(new Error("Выберите доступный пак."), { status: 400 });

    const code = newCode();
    const room = {
      code,
      pack,
      phase: "lobby",
      round: 0,
      currentTurnPlayerId: null,
      answeredPlayerIds: [],
      winnerId: null,
      endReason: null,
      gameId: randomUUID(),
      players: [{ id: body.playerId, name, stats: {}, history: [], lastSeen: Date.now() }],
      updatedAt: Date.now(),
    };
    if (body.solo === true) {
      room.players.push({ id: randomUUID(), name: "Бот", isBot: true });
      resetMatch(room);
    }
    rooms.set(code, room);
    return jsonResponse(res, 201, publicState(room, body.playerId));
  }

  const roomRoute = pathname.match(/^\/api\/rooms\/([A-Z0-9]+)(?:\/(join|choice|rematch|leave))?$/i);
  if (roomRoute) {
    const code = roomRoute[1].toUpperCase();
    const action = roomRoute[2] || "state";
    const room = getRoom(code);

    if (req.method === "GET" && action === "state") {
      const playerId = url.searchParams.get("playerId");
      if (!validPlayerId(playerId)) throw Object.assign(new Error("Не указан игрок."), { status: 400 });
      const player = room.players.find((item) => !item.isBot && item.id === playerId);
      if (!player) throw Object.assign(new Error("Вы не состоите в этой комнате. Войдите по коду."), { status: 403 });
      player.lastSeen = Date.now();
      return jsonResponse(res, 200, publicState(room, playerId));
    }

    if (req.method === "POST" && action === "join") {
      const body = await readJson(req);
      if (!validPlayerId(body.playerId)) throw Object.assign(new Error("Не удалось определить игрока. Обновите страницу."), { status: 400 });
      const name = validPlayerName(body.name);
      if (!name) throw Object.assign(new Error("Имя должно содержать от 1 до 20 символов."), { status: 400 });
      const existing = room.players.find((item) => !item.isBot && item.id === body.playerId);
      if (existing) {
        existing.name = name;
        existing.lastSeen = Date.now();
      } else {
        if (room.phase !== "lobby" || room.players.length >= 2) throw Object.assign(new Error("В этой комнате уже идёт матч."), { status: 409 });
        const player = {
          id: body.playerId,
          name,
          stats: Object.fromEntries(room.pack.attributes.map((attribute) => [attribute.id, 65])),
          history: [],
          lastSeen: Date.now(),
        };
        room.players.push(player);
        resetMatch(room);
      }
      return jsonResponse(res, 200, publicState(room, body.playerId));
    }

    if (req.method === "POST" && action === "choice") {
      const body = await readJson(req);
      if (!validPlayerId(body.playerId)) throw Object.assign(new Error("Не указан игрок."), { status: 400 });
      const player = room.players.find((item) => !item.isBot && item.id === body.playerId);
      if (!player) throw Object.assign(new Error("Вы не состоите в этой комнате."), { status: 403 });
      player.lastSeen = Date.now();
      handleChoice(room, body.playerId, body.choiceId);
      playBotTurns(room);
      return jsonResponse(res, 200, publicState(room, body.playerId));
    }

    if (req.method === "POST" && action === "rematch") {
      const body = await readJson(req);
      if (!room.players.some((item) => !item.isBot && item.id === body.playerId)) throw Object.assign(new Error("Вы не состоите в этой комнате."), { status: 403 });
      if (room.players.length !== 2) throw Object.assign(new Error("Для реванша нужны оба игрока."), { status: 409 });
      if (room.phase !== "finished") throw Object.assign(new Error("Реванш доступен после завершения матча."), { status: 409 });
      resetMatch(room);
      return jsonResponse(res, 200, publicState(room, body.playerId));
    }

    if (req.method === "POST" && action === "leave") {
      const body = await readJson(req);
      const player = room.players.find((item) => !item.isBot && item.id === body.playerId);
      if (!player) throw Object.assign(new Error("Вы уже не в этой комнате."), { status: 404 });
      if (room.players.some((item) => item.isBot)) {
        rooms.delete(code);
      } else if (room.phase === "playing") {
        finishMatch(room, room.players.find((item) => item.id !== body.playerId)?.id || null, "left");
      } else if (room.phase === "lobby") {
        room.players = room.players.filter((item) => item.id !== body.playerId);
        if (room.players.length === 0) rooms.delete(code);
      }
      return jsonResponse(res, 200, { ok: true });
    }
  }

  if (req.method === "GET") return serveStatic(req, res, pathname);
  return jsonResponse(res, 404, { error: "Маршрут не найден." });
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    if (res.headersSent || res.destroyed) return;
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status === 500) console.error(error);
    jsonResponse(res, status, { error: status === 500 ? "Внутренняя ошибка сервера." : error.message });
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Balance Duel is listening on port ${PORT}`);
});
