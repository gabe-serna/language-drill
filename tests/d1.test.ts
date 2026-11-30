import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";
import { readAnkiPackage } from "../scripts/anki-package.ts";
import { rollbackSnapshot, storeSnapshot } from "../scripts/store-snapshot.ts";
import { loadAnkiVocabulary } from "../src/adapters/anki.ts";
import { loadD1Vocabulary, loadRemoteD1Vocabulary } from "../src/adapters/d1.ts";
import { localStudy, type D1 } from "../src/cloud/database.ts";
import worker, { readDrillVocabulary } from "../src/cloud/worker.ts";

import { fields, mainValues, reviewId, syntheticPackage } from "./anki-fixture.ts";

test("production Worker denies missing credentials and keeps its vocabulary endpoint read-only", async () => {
  const token = "A".repeat(43);
  let reads = 0;
  const env = {
    VOCABULARY_ACCESS: "private", PI_D1_TOKEN: token,
    DB: { prepare() { reads++; throw new Error("test database reached"); } },
  } as unknown as Parameters<typeof worker.fetch>[1];
  const url = "https://language-drill.example/vocabulary";
  const headers = { Authorization: "Bearer " + token };
  assert.equal((await worker.fetch(new Request(url), env)).status, 401);
  assert.equal((await worker.fetch(new Request(url, { headers }), { ...env, PI_D1_TOKEN: undefined })).status, 401);
  assert.equal((await worker.fetch(new Request(url, { headers: { Authorization: "Bearer " + "B".repeat(43) } }), env)).status, 401);
  assert.equal((await worker.fetch(new Request("http://127.0.0.1/vocabulary", { headers }), env)).status, 401);
  assert.equal((await worker.fetch(new Request(url, { headers, method: "POST" }), env)).status, 404);
  assert.equal(reads, 0);
  assert.equal((await worker.fetch(new Request(url, { headers }), env)).status, 422);
  assert.equal(reads, 1);
});

test("Anki package import, isolated snapshot retention, and Worker vocabulary parity", async t => {
  const dir = await mkdtemp(join(process.cwd(), "anki-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const proxy = await getPlatformProxy<{ DB: D1 }>({ persist: false, remoteBindings: false, envFiles: [] });
  t.after(() => proxy.dispose());
  const db = proxy.env.DB;
  const sql = await readFile(new URL("../migrations/0001_anki_snapshots.sql", import.meta.url), "utf8");
  await db.batch(sql.split(";").filter(part => part.trim()).map(part => db.prepare(part)));
  for (const version of [1, 2, 3] as const) {
    const path = await syntheticPackage(dir, version);
    const original = await readFile(path);
    const parsed = await readAnkiPackage(path, ["Core 2000::Sub"]);
    assert.deepEqual(await readFile(path), original);
    assert.deepEqual(parsed.records.filter(record => record.kind === "deck").map(row => row.id).sort(), ["1", "2", "3"]);
    assert.deepEqual(parsed.records.filter(record => record.kind === "card").map(row => row.id), ["1", "2", "3"]);
    assert.equal(parsed.records.filter(record => record.kind === "review").length, 2);
    assert.equal(parsed.records.find(record => record.kind === "preset")?.id, "7");
    const card = JSON.parse(parsed.records.find(record => record.kind === "card")!.payload);
    assert.equal(card.odue, "110");
    assert.deepEqual(JSON.parse(card.data), { s: 12.25, d: 4.5 });
    const scope = version === 3 ? localStudy : { ...localStudy, user: "owner-" + version };
    assert.equal((await storeSnapshot(db, scope, parsed)).status, "published");
    assert.equal((await storeSnapshot(db, scope, parsed)).status, "already imported");

    if (version !== 3) continue;
    t.mock.method(globalThis, "fetch", async (input, options) => {
      const url = new URL(String(input));
      if (url.port === "8787") return worker.fetch(new Request(url), { DB: db, VOCABULARY_ACCESS: "loopback" });
      if (url.hostname === "language-drill.example") {
        assert.equal(options.redirect, "error");
        return worker.fetch(new Request(url, options), { DB: db, VOCABULARY_ACCESS: "private", PI_D1_TOKEN: "A".repeat(43) });
      }
      assert.equal(url.port, "8765");
      const { action, params } = JSON.parse(options.body);
      const result = action === "findCards" ? (params.query.includes(" OR ") ? [1, 2] : [1])
        : action === "getReviewsOfCards" ? { 1: [{ id: reviewId, ease: 3 }, { id: reviewId + 1, ease: 0 }] }
        : params.cards.map(id => ({ cardId: id, interval: id === 1 ? 21 : 5, fields: Object.fromEntries(fields.map(
          (name, i) => [name, { value: (id === 1 ? mainValues : ["犬", "いぬ", "dog", "noun", "[sound:dog.mp3]"])[i] }])) }));
      return Response.json({ result, error: null });
    });
    for (const recent of [false, true]) {
      const imported = await loadD1Vocabulary(undefined, recent);
      const live = await loadAnkiVocabulary(undefined, recent);
      assert.deepEqual(JSON.parse(JSON.stringify(live)), imported);
      if (recent) assert.equal(imported.entries[0].reviewedAt, reviewId);
    }
    const previousUrl = process.env.LANGUAGE_DRILL_D1_URL;
    const previousToken = process.env.LANGUAGE_DRILL_D1_TOKEN;
    try {
      process.env.LANGUAGE_DRILL_D1_URL = "https://language-drill.example";
      process.env.LANGUAGE_DRILL_D1_TOKEN = "A".repeat(43);
      assert.deepEqual(await loadRemoteD1Vocabulary(undefined, true), await loadD1Vocabulary(undefined, true));
    } finally {
      if (previousUrl === undefined) delete process.env.LANGUAGE_DRILL_D1_URL;
      else process.env.LANGUAGE_DRILL_D1_URL = previousUrl;
      if (previousToken === undefined) delete process.env.LANGUAGE_DRILL_D1_TOKEN;
      else process.env.LANGUAGE_DRILL_D1_TOKEN = previousToken;
    }

    const withoutHistory = { ...parsed, metadata: { ...parsed.metadata, reviewCount: 0 } };
    await assert.rejects(storeSnapshot(db, scope, withoutHistory), /less review history/);
    const updateMeaning = (meaning: string) => ({
      ...parsed,
      records: parsed.records.map(row => {
        if (row.kind !== "note" || row.id !== "11") return row;
        const note = JSON.parse(row.payload);
        note.fields["Vocabulary-English"] = meaning;
        return { ...row, payload: JSON.stringify(note) };
      }),
    });
    await storeSnapshot(db, scope, updateMeaning("feline"));
    await storeSnapshot(db, scope, updateMeaning("domestic cat"));
    const count = await db.prepare("SELECT count(*) AS n FROM imports WHERE user_id = ?").bind(scope.user).first<{ n: number }>();
    assert.equal(count?.n, 2);
    await rollbackSnapshot(db, scope);
    assert.equal((await loadD1Vocabulary()).entries[0].meaning, "feline");
    assert.equal((await readDrillVocabulary(db, { ...scope, user: "owner-1" }, false, false)).entries[0].meaning, "cat");
    await assert.rejects(readDrillVocabulary(db, { ...scope, user: "missing" }, false, false), /no eligible/);
  }
});

