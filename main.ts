// Flipfall Isles' hand-in (Node 22, standard library only). The game is game/: plain static files,
// ES modules and a vendored three.js build, no build step and no network request, so a desktop
// browser opens game/index.html and plays it offline. This program copies game/ and screenshots/ to
// the output directory beside a dossier.json written with the kit's buildDossier, so the judge reads
// the screenshots and the source the entry ships.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Outside the grader MAKEFUN_OUTPUT_DIR stands in for /output. Serve the game to play it with
// `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const shots = join(here, 'screenshots');

// The cover the judge sees first is the first screenshot by name: refuse to hand in without one.
const images = existsSync(shots)
  ? readdirSync(shots).filter((name) => /\.(png|jpe?g)$/i.test(name) && !name.startsWith('.'))
  : [];
if (images.length < 3) {
  console.error(`screenshots/: ${images.length} image(s), need at least 3, the first by name the cover`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shots, join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): text_max_bytes shapes the dossier's bytes; the rest
// refuse an entry the scorer would refuse: more than 4 screenshots or one over 256 KiB, more than
// 993 files or 48 MiB of game files in all, or a path under game/ over 1000 bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
