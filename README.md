# Lantern Bay GP

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/YiFHsu86/lantern-bay-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/YiFHsu86/lantern-bay-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

An original sunset-harbour kart racer for the browser, built for make.fun's
"Make the best kart racer game" bounty. Eight karts, three laps, one
lantern-lit bay circuit — you start 8th on the grid and charge through
the field.

![grid](screenshots/1-grid.jpg)

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no dependencies, no network requests: `game/index.html`
plus the ES modules in `game/src/` are the whole game. Every sprite
(karts, lanterns, palms, grandstands) and every sound (engine, chimes,
fanfare) is generated in code.

## Controls

| Input | Action |
| --- | --- |
| ← → / A D | steer (mouse move also steers) |
| ↑ / W | accelerate |
| ↓ / S | brake |
| SHIFT + steer | drift — hold to charge, release for a boost |
| SPACE / click | use item |
| P / M / R | pause / mute / restart |

## The race

- **Star orbs** grant an item, weighted by position: **Turbo Pepper**
  (boost), **Bubble Shield** (blocks ink), **Ink Splat** (slows the kart
  ahead — and rivals will ink you back).
- **Boost pads** on the racing line, **drift boosts** out of corners,
  off-road slowdown in the sand, bump physics in the pack.
- HUD: position, lap + best lap, race clock, minimap with live dots,
  item slot, speedometer, countdown lights and a full results board.
- Seven AI rivals (Mio, Pico, Sable, Juno, Orca, Fable, Nixie) with
  distinct pace, racing lines, item use and gentle rubber-banding.
  A clean run wins in about 50 seconds.

## Layout

- `game/index.html` — page shell
- `game/src/track.js` — circuit definition (segments, curves, hills, orbs, pads)
- `game/src/sprites.js` — all artwork, pre-rendered in code
- `game/src/audio.js` — synthesised WebAudio sound
- `game/src/main.js` — race simulation, pseudo-3D renderer, HUD, input,
  plus `?shot=grid|race|drift|finish&seed=1` screenshot scenes (staged by
  an autopilot driving the real rules) and a `?test=1` headless self-test
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — four real renders of the game (first is the cover)

## Verify

```sh
node serve.ts --port 8791 &
# open http://localhost:8791/?test=1  (title becomes TEST PASS)
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed — see `LICENSE`.
