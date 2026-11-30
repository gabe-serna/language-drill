import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { D1, D1Statement } from "../src/cloud/database.ts";

type Query = { sql: string; params: (string | number | null)[] };
type Result = { success: boolean; results: unknown[]; meta: { changes: number } };

export async function productionDatabase(configPath: string): Promise<D1> {
  const configuration = JSON.parse(await readFile(configPath, "utf8"));
  const production = configuration.env?.production;
  const id = production?.d1_databases?.find(binding => binding.binding === "DB" &&
    binding.database_name === "language-drill")?.database_id;
  const account = production?.account_id;
  if (!/^[a-f0-9-]{36}$/.test(id ?? "") || !/^[a-f0-9]{32}$/.test(account ?? "")) {
    throw new Error("Missing production DB binding in wrangler.jsonc.");
  }
  const cli = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
  let token: string;
  try {
    const { stdout } = await promisify(execFile)(process.execPath,
      [cli, "auth", "token", "--json", "--config", configPath, "--env", "production"], { timeout: 20_000 });
    const auth = JSON.parse(stdout);
    if (!["oauth", "api_token"].includes(auth.type) || typeof auth.token !== "string" || !auth.token) throw new Error();
    token = auth.token;
  } catch {
    throw new Error("Production import requires Wrangler OAuth login or a Cloudflare D1 edit API token.");
  }

  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${id}/query`;
  const queries = new WeakMap<D1Statement, Query>();
  async function execute(batch: Query[]): Promise<Result[]> {
    const response = await fetch(url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(30_000),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ batch }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.success || !Array.isArray(body.result) || body.result.length !== batch.length ||
        body.result.some(result => !result.success || !Array.isArray(result.results))) {
      const code = body?.errors?.[0]?.code;
      throw new Error(`Cloudflare D1 query failed (HTTP ${response.status}${Number.isInteger(code) ? ", code " + code : ""}).`);
    }
    return body.result;
  }
  function statement(sql: string, params: Query["params"] = []): D1Statement {
    const query = { sql, params };
    const run = async () => (await execute([query]))[0];
    const prepared: D1Statement = {
      bind: (...values) => statement(sql, values),
      run,
      async first<T>() { return ((await run()).results[0] as T | undefined) ?? null; },
      async all<T>() { return { results: (await run()).results as T[] }; },
    };
    queries.set(prepared, query);
    return prepared;
  }
  return {
    prepare: statement,
    batch: statements => execute(statements.map(item => {
      const query = queries.get(item);
      if (!query) throw new Error("Unexpected production D1 statement.");
      return query;
    })),
  };
}
