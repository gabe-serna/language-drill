import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import { localStudy, type D1 } from "../src/cloud/database.ts";
import { readAnkiPackage } from "./anki-package.ts";
import { productionDatabase } from "./production-d1.ts";
import { rollbackSnapshot, storeSnapshot } from "./store-snapshot.ts";

async function main() {
  const args = process.argv.slice(2);
  const production = args[0] === "--production";
  const inspect = args[0] === "--inspect";
  const [packagePath, ...decks] = production || inspect ? args.slice(1) : args;
  const rollback = packagePath === "--rollback" && decks.length === 0;
  if ((!rollback && (!packagePath || !decks.length || decks.some(deck => deck.startsWith("--")))) || (inspect && rollback)) {
    throw new Error('Usage: npm.cmd run d1:import -- [--inspect|--production] <export.colpkg|export.apkg> "Core 2000" [other deck names] or [--production] --rollback');
  }
  const snapshot = rollback ? undefined : await readAnkiPackage(resolve(packagePath), decks);
  if (inspect && snapshot) {
    console.log(JSON.stringify({ ...snapshot.metadata, count: snapshot.records.length }));
    return;
  }
  const config = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
  const persist = fileURLToPath(new URL("../.wrangler/state/v3", import.meta.url));
  const proxy = production ? undefined : await getPlatformProxy<{ DB: D1 }>({
    configPath: config, persist: { path: persist }, remoteBindings: false, envFiles: [],
  });
  try {
    const db = proxy?.env.DB ?? await productionDatabase(config);
    if (!snapshot) {
      await rollbackSnapshot(db, localStudy);
      console.log(production ? "Activated the previous production snapshot." : "Activated the previous local snapshot.");
    } else {
      const result = await storeSnapshot(db, localStudy, snapshot);
      console.log(JSON.stringify({ destination: production ? "production" : "local", ...result, ...snapshot.metadata }));
    }
  } finally {
    await proxy?.dispose();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Anki import failed.");
  process.exitCode = 1;
});
