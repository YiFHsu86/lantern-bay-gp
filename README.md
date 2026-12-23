# Lantern Bay GP

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/YiFHsu86/lantern-bay-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/YiFHsu86/lantern-bay-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

An original offline coastal arcade kart racer built from scratch in pure HTML5 Canvas and procedural Web Audio API — zero network requests, zero external assets, instant play in any modern browser.

## Screenshots

| Title & Attract Mode | Starting Grid Countdown |
| :---: | :---: |
| ![Title Screen](screenshots/01-title.jpg) | ![Countdown Grid](screenshots/02-countdown-grid.jpg) |

| Drift Boost & Item Action | 1st Place Finish Results |
| :---: | :---: |
| ![Drift Action](screenshots/03-drift-action.jpg) | ![Finish Results](screenshots/04-finish-results.jpg) |

## Features

- **8-Kart Coastal Grand Prix**: Race as **KAI** against 7 distinct AI drivers (`HANA`, `REN`, `SORA`, `YUKI`, `TAKU`, `MEI`, `JIN`) from a 2×4 staggered starting grid.
- **Lantern Bay Circuit**: Hand-crafted spline-based coastal track featuring warm glowing paper lanterns, a rotating lighthouse beam, bobbing harbor boats, cherry blossom & coastal pine scenery, kerbs, boost pads, and off-road sand shoulders.
- **3-Tier Drift Mini-Turbo**: Hold Drift while cornering to slide, leave tire marks, and charge sparks through **Blue → Orange → Gold** tiers before releasing for a speed burst.
- **4 Pick-Up Items**:
  - **Lantern Turbo**: High-speed flame burst that ignores off-road slowdown.
  - **Paper Rocket**: Track-following homing projectile that spins out rivals ahead.
  - **Sea Urchin**: Rear hazard drop that spins out pursuing karts.
  - **Jade Shield**: Protective emerald barrier that absorbs hits and bumps nearby karts.
- **Full Race Loop**: 3–2–1–GO countdown (with Boost Start timing bonus), 3-lap checkpoint-verified progression, live `1st–8th` position HUD, speedometer, drift charge gauge, minimap, off-road slowdown, kart & barrier collisions, and full 8-kart finish results.
- **Keyboard & Mouse Controls**: Seamless switching between keyboard and mouse driving, plus clickable HUD buttons.
- **100% Offline & Self-Contained**: Zero network requests, no external fonts/images/audio. All graphics and sound effects are procedurally generated on-device.

## Controls

### Keyboard
- `W` / `↑` — Accelerate
- `S` / `↓` — Brake / Reverse
- `A` / `D` or `←` / `→` — Steer
- `Space` / `Shift` — Hold while turning to **Drift** (release for Mini-Turbo)
- `E` / `X` / `F` / `Enter` — Use held **Item**
- `P` / `Esc` — Pause / Resume
- `M` — Mute / Unmute Audio
- `R` — Quick Restart Race

### Mouse
- **Hold Left Click** on track — Accelerate & steer smoothly relative to screen center
- **Hold Right Click** — Drift while mouse-steering
- **Middle Click** — Use held Item
- **Click HUD Buttons** — Start Race, Drift, Use Item, Pause, Mute, Race Again

## Quick Start

Open `game/index.html` directly in any modern browser (Chrome, Safari, Firefox, Edge), or serve the `game/` directory locally:

```bash
python3 -m http.server 8080 --directory game
```

Then visit `http://localhost:8080`.

## Project Structure

```text
├── game/
│   ├── index.html          # Offline static entry point
│   └── src/
│       ├── utils.js        # Math, Catmull-Rom spline, PRNG, formatting
│       ├── audio.js        # Procedural Web Audio API synth SFX & engine
│       ├── track.js        # Lantern Bay Circuit geometry & pre-rendered map
│       ├── items.js        # Item boxes, rockets, urchins, shield, turbo
│       ├── kart.js         # Kart physics, 3-tier drift boost, off-road, collisions
│       ├── ai.js           # 7 AI racer controllers with lane & item logic
│       ├── renderer.js     # Camera, karts, lanterns, lighthouse, particles
│       ├── hud.js          # HUD, minimap, countdown, title & results screens
│       └── game.js         # Fixed-timestep loop, keyboard/mouse input, state machine
├── screenshots/            # 4 real 1280×720 gameplay screenshots
├── LICENSE                 # MIT License
└── README.md
```

## License

MIT License — see [LICENSE](LICENSE).
