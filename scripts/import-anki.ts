import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import { localStudy, type D1 } from "../src/cloud/database.ts";
import { readAnkiPackage } from "./anki-package.ts";
import { rollbackSnapshot, storeSnapshot } from "./store-snapshot.ts";

async function main() {
  const [packagePath, ...decks] = process.argv.slice(2);
  const rollback = packagePath === "--rollback" && decks.length === 0;
  if (!rollback && (!packagePath || !decks.length || decks.some(deck => deck.startsWith("--")))) {
    throw new Error('Usage: npm.cmd run d1:import -- <export.colpkg|export.apkg> "Core 2000" [other deck names] or --rollback');
  }
  const snapshot = rollback ? undefined : await readAnkiPackage(resolve(packagePath), decks);
  const config = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
  const persist = fileURLToPath(new URL("../.wrangler/state/v3", import.meta.url));
  const proxy = await getPlatformProxy<{ DB: D1 }>({
    configPath: config, persist: { path: persist }, remoteBindings: false, envFiles: [],
  });
  try {
    if (!snapshot) {
      await rollbackSnapshot(proxy.env.DB, localStudy);
      console.log("Activated the previous local snapshot.");
    } else {
      const result = await storeSnapshot(proxy.env.DB, localStudy, snapshot);
      console.log(JSON.stringify({ ...result, ...snapshot.metadata }));
    }
  } finally {
    await proxy.dispose();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Anki import failed.");
  process.exitCode = 1;
});
