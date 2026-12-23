// Lantern Bay GP — make.fun hand-in entrypoint.
// Lantern Bay GP is an original offline coastal arcade kart racer built in pure
// HTML5 Canvas and procedural Web Audio API (zero external assets, zero network calls).
// Players race against 7 AI karts across 3 laps of Lantern Bay Circuit with 3-tier
// drift mini-turbos, 4 pick-up items, off-road slowdown, collisions, and keyboard/mouse controls.

import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const CAPS = {
  text_max_bytes: 163840,
  screenshots: {
    max: 4,
    max_bytes: 262144,
  },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function main(): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });

  cpSync(join(REPO_ROOT, 'game'), join(OUTPUT_DIR, 'game'), {
    recursive: true,
    force: true,
  });
  cpSync(join(REPO_ROOT, 'screenshots'), join(OUTPUT_DIR, 'screenshots'), {
    recursive: true,
    force: true,
  });

  const dossier = buildDossier(OUTPUT_DIR, CAPS);
  writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossier);
}

try {
  main();
} catch (err) {
  if (err instanceof DossierError) {
    console.error(err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
