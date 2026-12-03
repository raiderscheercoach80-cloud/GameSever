const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");
const readline = require("readline");

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "database.json");

fs.mkdirSync(DATA_DIR, { recursive: true });

const defaultDb = {
  settings: {
    battlePassEnabled: true,
    shopEnabled: true,
    botsEnabled: true,
    skinsEnabled: true,
    weaponsEnabled: true,
    mapEnabled: true,
    battleBusEnabled: true,
    arenaEnabled: true,
    activeSeason: 1,
    activeMode: "battle-royale",
    activeMap: "starter-island"
  },
  players: {},
  shop: [
    { id: "starter-outfit", name: "Starter Outfit", price: 0, type: "skin" },
    { id: "starter-pickaxe", name: "Starter Pickaxe", price: 0, type: "cosmetic" }
  ],
  skins: [{ id: "default", name: "Default", asset: null }],
  weapons: [{ id: "starter-rifle", name: "Starter Rifle", asset: null }],
  maps: [{ id: "starter-island", name: "Starter Island", asset: null }],
  bots: [],
  match: { status: "waiting", round: 0, startedAt: null }
};

function loadDb() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(defaultDb, null, 2));
    return structuredClone(defaultDb);
  }
  try {
    const saved = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    return { ...structuredClone(defaultDb), ...saved };
  } catch (err) {
    console.error("Database file is invalid:", err.message);
    process.exit(1);
  }
}

let db = loadDb();
let saveTimer = null;
function saveDb() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const temp = DB_FILE + ".tmp";
    fs.writeFileSync(temp, JSON.stringify(db, null, 2));
    fs.renameSync(temp, DB_FILE);
  }, 100);
}

const app = express();
app.use(express.json({ limit: "1mb" }));
app.get("/health", (_req, res) => res.json({
  ok: true,
  service: "custom-node-game-server",
  playersOnline: io.engine.clientsCount,
  match: db.match.status
}));
app.get("/api/config", (_req, res) => res.json({
  settings: db.settings,
  shop: db.settings.shopEnabled ? db.shop : [],
  maps: db.maps.map(({ id, name }) => ({ id, name }))
}));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CLIENT_ORIGIN || "*" } });

function getPlayer(id) {
  if (!db.players[id]) {
    db.players[id] = {
      id, xp: 0, tier: 1, ownedCosmetics: ["starter-outfit", "starter-pickaxe"],
      equippedSkin: "default", wins: 0, lastSeen: new Date().toISOString()
    };
  }
  return db.players[id];
}

io.on("connection", socket => {
  socket.on("player:join", payload => {
    const id = String(payload?.playerId || socket.id).slice(0, 80);
    socket.data.playerId = id;
    const player = getPlayer(id);
    player.lastSeen = new Date().toISOString();
    saveDb();
    socket.emit("player:ready", {
      player,
      settings: db.settings,
      shop: db.settings.shopEnabled ? db.shop : []
    });
    console.log(`[JOIN] ${id}`);
  });

  socket.on("player:progress", payload => {
    const id = socket.data.playerId;
    if (!id || !payload || !Number.isFinite(payload.xpEarned)) return;
    const amount = Math.max(0, Math.min(10000, Math.floor(payload.xpEarned)));
    const player = getPlayer(id);
    player.xp += amount;
    player.tier = Math.max(1, Math.floor(player.xp / 1000) + 1);
    saveDb();
    socket.emit("player:progress-saved", { xp: player.xp, tier: player.tier });
  });

  socket.on("disconnect", () => {
    const id = socket.data.playerId;
    if (id && db.players[id]) {
      db.players[id].lastSeen = new Date().toISOString();
      saveDb();
      console.log(`[LEAVE] Saved player ${id}; server remains online.`);
    }
  });
});

function reply(message) { console.log(message); }
function parseCommand(line) {
  const parts = line.trim().split(/\s+/);
  const root = (parts.shift() || "").toLowerCase();
  const sub = (parts.shift() || "").toLowerCase();
  return { root, sub, args: parts };
}

function runCommand(line) {
  const { root, sub, args } = parseCommand(line);
  const enabled = (key, value) => { db.settings[key] = value; saveDb(); reply(`${key}: ${value ? "enabled" : "disabled"}`); };
  const list = (name, rows) => reply(`${name}: ${rows.map(x => `${x.id} (${x.name})`).join(", ") || "(none)"}`);

  if (!root) return;
  if (root === "help") {
    reply(`Commands:
  status
  bp enable|disable|season start|save|player <id>|grant-xp <id> <amount>
  shop enable|disable|reload|list|rotate
  bot enable|disable|spawn <name>|list|clear
  skins enable|disable|add <id> <name>|list
  weapons enable|disable|add <id> <name>|list
  map enable|disable|load <map-id>|list
  bus enable|disable|start
  arena enable|disable|start|lategame|restart
  player <id>
  save
  help`);
    return;
  }
  if (root === "status") {
    reply(JSON.stringify({ online: io.engine.clientsCount, settings: db.settings, match: db.match }, null, 2));
    return;
  }
  if (root === "save") { saveDb(); reply("Save queued."); return; }

  if (root === "bp") {
    if (sub === "enable") return enabled("battlePassEnabled", true);
    if (sub === "disable") return enabled("battlePassEnabled", false);
    if (sub === "season" && args[0] === "start") {
      db.settings.activeSeason += 1; saveDb();
      reply(`Started season ${db.settings.activeSeason}. Existing player progress was preserved.`);
      return;
    }
    if (sub === "save") { saveDb(); reply("Battle Pass/player data save queued."); return; }
    if (sub === "player") {
      const p = db.players[args[0]];
      return reply(p ? JSON.stringify(p, null, 2) : "Player not found.");
    }
    if (sub === "grant-xp") {
      const id = args[0], amount = Number(args[1]);
      if (!id || !Number.isInteger(amount) || amount < 0 || amount > 1000000) return reply("Usage: bp grant-xp <playerId> <amount>");
      const p = getPlayer(id); p.xp += amount; p.tier = Math.floor(p.xp / 1000) + 1; saveDb();
      return reply(`Granted ${amount} XP to ${id}. XP=${p.xp}, tier=${p.tier}`);
    }
    return reply("Unknown bp command. Type help.");
  }

  if (root === "shop") {
    if (sub === "enable") return enabled("shopEnabled", true);
    if (sub === "disable") return enabled("shopEnabled", false);
    if (sub === "reload" || sub === "rotate") { saveDb(); return reply("Shop data reloaded. Add rotation logic in your game client/service."); }
    if (sub === "list") return list("Shop", db.shop);
    return reply("Unknown shop command. Type help.");
  }

  if (root === "bot") {
    if (sub === "enable") return enabled("botsEnabled", true);
    if (sub === "disable") return enabled("botsEnabled", false);
    if (sub === "spawn") {
      if (!db.settings.botsEnabled) return reply("Bots are disabled.");
      const name = args.join(" ") || `Bot-${db.bots.length + 1}`;
      const bot = { id: `bot-${Date.now()}`, name, skinId: "default", createdAt: new Date().toISOString() };
      db.bots.push(bot); saveDb(); return reply(`Registered bot ${bot.name} with default skin. Connect this to your game AI adapter to spawn it in-world.`);
    }
    if (sub === "list") return list("Bots", db.bots);
    if (sub === "clear") { db.bots = []; saveDb(); return reply("Bot registry cleared."); }
    return reply("Unknown bot command. Type help.");
  }

  if (root === "skins" || root === "weapons") {
    const key = root === "skins" ? "skinsEnabled" : "weaponsEnabled";
    const rows = root === "skins" ? db.skins : db.weapons;
    if (sub === "enable") return enabled(key, true);
    if (sub === "disable") return enabled(key, false);
    if (sub === "list") return list(root, rows);
    if (sub === "add") {
      const id = args.shift(), name = args.join(" ");
      if (!id || !name) return reply(`Usage: ${root} add <id> <name>`);
      if (rows.some(x => x.id === id)) return reply("That ID already exists.");
      rows.push({ id, name, asset: null }); saveDb();
      return reply(`Registered ${root.slice(0, -1)} ${id}. Add an authorized asset reference in data/database.json and connect your client asset loader.`);
    }
    return reply(`Unknown ${root} command. Type help.`);
  }

  if (root === "map") {
    if (sub === "enable") return enabled("mapEnabled", true);
    if (sub === "disable") return enabled("mapEnabled", false);
    if (sub === "list") return list("Maps", db.maps);
    if (sub === "load") {
      const id = args[0];
      if (!db.settings.mapEnabled) return reply("Map loading is disabled.");
      if (!db.maps.some(m => m.id === id)) return reply("Map ID not registered. Register it in data/database.json first.");
      db.settings.activeMap = id; saveDb();
      return reply(`Selected map ${id}. Your game engine must load its actual map asset.`);
    }
    return reply("Unknown map command. Type help.");
  }

  if (root === "bus") {
    if (sub === "enable") return enabled("battleBusEnabled", true);
    if (sub === "disable") return enabled("battleBusEnabled", false);
    if (sub === "start") {
      if (!db.settings.battleBusEnabled) return reply("Battle Bus flow is disabled.");
      if (db.match.status !== "waiting") return reply("A match is already running.");
      db.match = { status: "in-progress", round: 1, startedAt: new Date().toISOString() };
      saveDb(); io.emit("match:started", { mode: db.settings.activeMode, map: db.settings.activeMap });
      return reply("Match flow started. Connect this event to your bus path and player drop logic.");
    }
    return reply("Unknown bus command. Type help.");
  }

  if (root === "arena") {
    if (sub === "enable") return enabled("arenaEnabled", true);
    if (sub === "disable") return enabled("arenaEnabled", false);
    if (sub === "start" || sub === "lategame") {
      if (!db.settings.arenaEnabled) return reply("Arena is disabled.");
      db.settings.activeMode = sub === "lategame" ? "late-game-arena" : "arena";
      db.match = { status: "in-progress", round: db.match.round + 1, startedAt: new Date().toISOString() };
      saveDb(); io.emit("match:started", { mode: db.settings.activeMode, map: db.settings.activeMap });
      return reply(`Started ${db.settings.activeMode}. Connect this event to your arena rules/spawn system.`);
    }
    if (sub === "restart") {
      db.match = { status: "waiting", round: db.match.round, startedAt: null };
      saveDb(); io.emit("match:ended", { reason: "admin-restart" });
      return reply("Match reset to waiting. The Node server process was not restarted.");
    }
    return reply("Unknown arena command. Type help.");
  }

  if (root === "player") {
    const p = db.players[args[0]];
    return reply(p ? JSON.stringify(p, null, 2) : "Player not found.");
  }
  reply(`Unknown command "${root}". Type help.`);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.on("line", line => {
  try { runCommand(line); } catch (err) { console.error("Command error:", err.message); }
});

server.listen(PORT, () => {
  console.log(`Custom game server listening on http://localhost:${PORT}`);
  console.log("Type help for server console commands.");
});
