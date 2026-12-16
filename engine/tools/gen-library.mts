// Embed the library manifest (engine/library.kotoba) in the CLI as engine/src/kusanagi/cli/library.kotoba.
//   node engine/tools/gen-library.mts           write it
//   node engine/tools/gen-library.mts --check   exit 1 when the generated file is stale
import { readFileSync, writeFileSync } from "node:fs";
import { GENERATED_PATH, generatedLibrary, libraryText, repoRoot } from "./library.mts";

const want = generatedLibrary(libraryText());
if (process.argv.includes("--check")) {
  const have = readFileSync(repoRoot + GENERATED_PATH, "utf8");
  if (have !== want) {
    console.error(`${GENERATED_PATH} is stale: run node engine/tools/gen-library.mts`);
    process.exit(1);
  }
  console.log(`${GENERATED_PATH} is current`);
} else {
  writeFileSync(repoRoot + GENERATED_PATH, want);
  console.log(`wrote ${GENERATED_PATH}`);
}
