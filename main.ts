// BotArena entry program (Node 22, standard library only).
// Copies game/ and screenshots/ from this repository to the output directory
// and writes dossier.json with buildDossier from the vendored makefun-game.ts.
// Deterministic: running it twice writes byte-identical output.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.argv[2] ?? (existsSync("/output") ? "/output" : join(repoDir, "output"));

// Gate caps for this competition: dossier text, screenshots, and the game tree.
const caps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1_000,
};

mkdirSync(outputDir, { recursive: true });
for (const name of ["game", "screenshots"]) {
  const target = join(outputDir, name);
  rmSync(target, { recursive: true, force: true });
  cpSync(join(repoDir, name), target, { recursive: true });
}
const dossier = buildDossier(outputDir, caps);
writeFileSync(join(outputDir, "dossier.json"), dossier);
console.log(`BotArena: wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${outputDir}`);
