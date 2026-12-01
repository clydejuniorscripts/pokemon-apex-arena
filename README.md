# Pokemon Apex Arena - project files (game client)

Made by **Clyde Junior** (@clydejuniorscripts). Play it free: https://clydejuniorscripts.itch.io/pokemon-apex-arena

Follow me on X: [@clydejuniordev](https://x.com/clydejuniordev)

Real-time 6v6 Pokemon trainer battles in the browser. Aim, dodge and knock out. Over 1,250 Pokemon from Gen 1 to 9, Mega Evolution, and the Johto Journey story mode.

## Watch the trailer

[![Pokemon Apex Arena trailer (click to watch on YouTube)](docs/media/trailer.jpg)](https://www.youtube.com/watch?v=jDiTnib-mow)

*Click the picture to watch the trailer on YouTube.*

## Screenshots

<p>
<img src="docs/media/battle-1.jpg" width="49%" alt="Lapras vs Pidgeot">
<img src="docs/media/battle-2.jpg" width="49%" alt="Electrode vs Tangrowth, Earthquake">
<img src="docs/media/battle-3.jpg" width="49%" alt="Espeon knocks out Weezing">
<img src="docs/media/battle-4.jpg" width="49%" alt="Aerodactyl vs Lapras on the water arena">
</p>

This is the game client: all the battle code, the AI trainers, the HUD, the menus and the data. Free to learn from and build on for non-commercial fan projects. Please credit Clyde Junior (see LICENSE.txt).

**What's not included:**
- The online server (online battles, accounts, leaderboards). The game runs without it; those menus just won't connect. If you want online play, build your own server.
- The fan art and music. There are over 10,000 sprite files plus official soundtrack rips, so they can't ship in a zip. Set them up with the steps below.

## Set it up

You need:
- Node.js 22 or newer: https://nodejs.org
- Git: https://git-scm.com
- Python 3 with Pillow (`pip install pillow`), used to cut the overworld sheets: https://www.python.org

### 1. Install

```
npm install
```

### 2. Pokemon sprites (PMD Sprite Collab)

Download the SpriteCollab repository (it's big, a few GB):

```
git clone --depth 1 https://github.com/PMDCollab/SpriteCollab.git
```

Then build the sprites into `public/sprites`:

```
node tools/build-sprites.mjs path/to/SpriteCollab public/sprites
```

Licence: CC BY-NC 4.0. The tool writes the per-artist credits to `public/sprites/CREDITS.txt`. Keep them.

### 3. Trainer sprites, sounds, music and UI icons

Download these packs from Eevee Expo (free account needed) and unzip each one into `vendor/` at these exact paths:

| Pack | Link | Unzip to |
|---|---|---|
| ULTIMATE Gen 4 Overworlds Pack (PurpleZaffre) | https://eeveeexpo.com/resources/609/ | `vendor/gen4-overworlds/x/` |
| Gen 5 Characters in Gen 4 OW style (DiegoWT) | https://eeveeexpo.com/resources/370/ | `vendor/gen5-overworlds/x/` |
| Gen 4 Sound Effects (Deo) | https://eeveeexpo.com/resources/220/ | `vendor/gen4-sfx/x/` |
| Ultimate Trainer Battle Music | https://eeveeexpo.com/resources/822/ | save the zip as `vendor/battle-music/pack.zip` and unzip it to `vendor/battle-music/x/` |
| Emerald UI Pack (Voltseon, ENLS) | https://eeveeexpo.com/resources/965/ | `vendor/emerald-ui/` |

Then run:

```
node tools/build-assets.mjs
```

It copies only the pieces the game uses into `public/`. Folder names in a pack can change between versions. If the tool says a file is missing, check the path it prints against the pack.

### 4. Run it

```
npm run dev
```

Open the link it prints (usually http://localhost:5173).

`npm run build` builds the finished game into `dist/`.

## What's where

- `src/sim/battle.ts` - the real-time battle engine. It runs without any drawing: HP, movement, moves with wind-up and cooldowns, type matchups, status, weather, Mega Evolution, the AI trainers.
- `src/sim/arena.ts` - the arena layout
- `src/render/` - drawing the arena, Pokemon, projectiles and effects
- `src/game/` - the game loop, HUD and sound
- `src/data/` - Pokemon and move data (from @pkmn/dex), trainers, teams and the Johto Journey story
- `src/ui/` - all the menus
- `src/net/` - the online client (needs a server, not included)
- `tools/` - the asset build tools above

## Credits

Everything the game uses from fan artists is listed in `CREDITS.md`. Keep those credits if you share anything you make.

Pokemon is (c) Nintendo / Creatures / Game Freak / The Pokemon Company. This is an unofficial, non-commercial fan project.

More from Clyde Junior: https://clydejuniorscripts.itch.io · Discord: https://discord.gg/B3UUkz6PFE
