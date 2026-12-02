// Ember Circuit — hand-in program (Node 22, standard library only).
// The game itself is the static site in game/ (open game/index.html in a
// browser and play; nothing is built and nothing is fetched). This program
// delivers the entry: it copies game/ and screenshots/ into the output
// directory and writes dossier.json there with buildDossier from the
// vendored make.fun library, byte for byte the way the grader rebuilds it.
// Locally, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });

const shotsDir = join(repoRoot, 'screenshots');
const outShotsDir = join(outputDir, 'screenshots');
mkdirSync(outShotsDir, { recursive: true });
if (existsSync(shotsDir)) {
  cpSync(shotsDir, outShotsDir, { recursive: true });
}

// These caps mirror the gate's own limits, so an entry this program writes
// is never one the scorer would refuse for size: dossier text capped at
// 160 KiB, at most 4 screenshots of at most 256 KiB each, game/ at most
// 993 entries / 48 MiB, and no path under game/ longer than 1000 bytes.
try {
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`dossier.json written (${dossier.length} bytes)`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
