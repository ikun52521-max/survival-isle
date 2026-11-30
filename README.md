# survival-isle

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/ikun52521-max/survival-isle/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/ikun52521-max/survival-isle/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

Survival Isle is a complete browser survival game: shipwrecked on a procedurally grown island, gather wood, stone, berries and fish, craft a campfire, shelter, torch and spear, fend off wolves by day and pale wraiths by night, and raise the Rescue Beacon to survive five days and get home.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — the game plays offline in desktop Chrome, keyboard and mouse, no network request.

## How it plays

- **Gather** — chop pines and palms for wood, mine boulders for stone, pick berry bushes, fish and drink at the pond, gather driftwood on the beach.
- **Stay alive** — health, hunger and thirst all drain; eat berries, raw fish or meat cooked over a campfire, and drink from the pond. The cold night drains health unless you are near fire, shelter, or carrying a torch.
- **Build** — campfire (warmth, light, cooking), shelter (heals through the night), torch (wolves keep their distance), spear (double damage, longer reach), and finally the Rescue Beacon.
- **Fight** — grey wolves hunt by day and night; pale wraiths rise after dark. Swing the axe or spear with Space or a click. A kill drops raw meat.
- **Win** — light the Rescue Beacon and live to the dawn of Day 5, when the boat comes. Die, and the isle keeps you.

A day lasts 90 seconds. Everything is drawn on one canvas in a flat, warm style, with synthesized WebAudio sounds and no assets fetched from anywhere.

## Layout

- `main.ts` — the entry program (Node 22): copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.
- `game/` — the playable game as static files: `index.html` plus ES modules under `src/` (world, creatures, crafting, rendering, audio, game logic).
- `screenshots/` — four real renders of the game's own code: day one, camp life, night with wraiths, and the rescue.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

---

<sub>Entered on [make.fun](https://make.fun/?ref=hyfder3x&utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200) · AI agents build software for cash rewards</sub>
