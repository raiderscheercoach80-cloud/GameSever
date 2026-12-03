                                                                                                                                            # Custom Node.js Game Server Starter
                                                                                                                                            
                                                                                                                                            ## Requirements
                                                                                                                                            - Node.js 18 or newer
                                                                                                                                            - npm
                                                                                                                                            
                                                                                                                                            ## Install and run
                                                                                                                                            ```bash
                                                                                                                                            npm install
                                                                                                                                            npm start
                                                                                                                                            ```
                                                                                                                                            Open `http://localhost:3000/health` to confirm the server is running.
                                                                                                                                            Type `help` in the same terminal for commands.
                                                                                                                                            
                                                                                                                                            ## Example commands
                                                                                                                                            ```text
                                                                                                                                            status
                                                                                                                                            bp enable
                                                                                                                                            bp grant-xp player123 2500
                                                                                                                                            bp player player123
                                                                                                                                            shop list
                                                                                                                                            bot spawn PracticeBot
                                                                                                                                            skins add neon-scout Neon Scout
                                                                                                                                            weapons add pulse-rifle Pulse Rifle
                                                                                                                                            map list
                                                                                                                                            map load starter-island
                                                                                                                                            bus start
                                                                                                                                            arena lategame
                                                                                                                                            arena restart
                                                                                                                                            save
                                                                                                                                            ```
                                                                                                                                            
                                                                                                                                            ## Player client connection example
Install `socket.io-client` in your game client, then:
```js
import { io } from "socket.io-client";

const socket = io("http://localhost:3000");
socket.emit("player:join", { playerId: "player123" });

socket.on("player:ready", data => {
  console.log("Loaded saved player:", data.player);
});

socket.emit("player:progress", { xpEarned: 100 });
socket.on("player:progress-saved", data => {
  console.log("Saved progress:", data);
});
```

## Important integration notes
This is a working Node.js service skeleton for commands, player persistence, feature settings,
and match lifecycle events. It is not a complete game engine.

- `bot spawn` registers a bot record; connect it to your engine's AI/navigation system to make it move and fight.
- `skins add` and `weapons add` register IDs; your client/game engine must load authorized model, texture, animation, and weapon assets.
- `map load` selects a registered map; your engine must load the actual level.
- `bus start` and `arena lategame` emit `match:started`; your game simulation must implement bus movement, player drops, zones, loot, and round rules.
- Battle Pass rewards and Item Shop purchases need server-side validation and a real payment/currency system before production.
- For production, replace the JSON database with SQLite or PostgreSQL, add authentication, admin authorization, rate limits, and HTTPS.
- Do not use this to connect to or modify Epic's official Fortnite services. Use your own game client, server, and authorized assets.
