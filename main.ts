// TRINE DUEL — entry program for the make.fun "best card game" bounty.
//
// The game itself is the static site under game/ (open game/index.html in a
// desktop browser; it plays fully offline, no network requests). This program
// hands the entry in: it copies game/ and screenshots/ from beside this file
// into the output directory (/output in the grader, or MAKEFUN_OUTPUT_DIR
// when run locally) and writes dossier.json there using buildDossier from
// the vendored make.fun library, unchanged from the kit.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The copy is deterministic: files are copied byte for byte, nothing is
// timestamped or randomised, so two runs produce identical output trees.

import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps mirror the scorer's limits for a game entry: at most 4 screenshots of
// at most 256 KiB each, a bounded game/ tree, and a bounded dossier text.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function hashTree(dir: string): Map<string, string> {
  const hashes = new Map<string, string>();
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        hashes.set(relative(dir, path), createHash('sha256').update(readFileSync(path)).digest('hex'));
      }
    }
  };
  if (existsSync(dir)) walk(dir);
  return hashes;
}

// The dossier must describe the game in this repository, not whatever a
// half-finished copy left behind: verify every copied file hashes the same
// as its source, and refuse to hand in a tree that differs.
function verifyCopy(name: string): void {
  const source = hashTree(join(root, name));
  const copied = hashTree(join(outDir, name));
  for (const [path, hash] of source) {
    if (copied.get(path) !== hash) {
      throw new Error(`copied ${name}/${path} does not match its source byte for byte`);
    }
  }
}

function handIn(): void {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(root, 'game'), join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  if (existsSync(join(root, 'screenshots'))) {
    cpSync(join(root, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  }
  verifyCopy('game');
  verifyCopy('screenshots');
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
}

try {
  handIn();
  console.log(`trine-duel: game/, screenshots/ and dossier.json written to ${outDir}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`trine-duel: dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
