import { createHash, randomUUID } from "node:crypto";
import type { D1, Scope } from "../src/cloud/database.ts";
import type { readAnkiPackage } from "./anki-package.ts";

type Snapshot = Awaited<ReturnType<typeof readAnkiPackage>>;

export async function storeSnapshot(db: D1, scope: Scope, { records, metadata }: Snapshot) {
  const keys = [scope.user, scope.source] as const;
  const scoped = (sql: string, ...values: (string | number | null)[]) => db.prepare(sql).bind(...keys, ...values);
  const hash = createHash("sha256");
  records.sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
  hash.update(JSON.stringify(metadata));
  for (const record of records) hash.update(JSON.stringify(record));
  const fingerprint = hash.digest("hex");
  const id = randomUUID();
  await scoped("INSERT OR IGNORE INTO study_sources (user_id, source_id) VALUES (?, ?)").run();
  await scoped("DELETE FROM imports WHERE user_id = ? AND source_id = ? AND published = 0 AND created_at < ?",
    Date.now() - 86_400_000).run();

  const state = await scoped(`
    SELECT s.active_id, s.revision, active.metadata,
      active.fingerprint AS active_hash, previous.fingerprint AS previous_hash
    FROM study_sources s
    LEFT JOIN imports active ON (active.user_id, active.source_id, active.id) = (s.user_id, s.source_id, s.active_id)
    LEFT JOIN imports previous ON (previous.user_id, previous.source_id, previous.id) = (s.user_id, s.source_id, s.previous_id)
    WHERE s.user_id = ? AND s.source_id = ?
  `).first<{ active_id: string | null; revision: number; metadata: string | null; active_hash: string | null; previous_hash: string | null }>();
  if (!state) throw new Error("The D1 study source is unavailable.");
  if (fingerprint === state.active_hash || fingerprint === state.previous_hash) return { status: "already imported", count: records.length };

  if (state.metadata) {
    const previous = JSON.parse(state.metadata) as Snapshot["metadata"];
    if (JSON.stringify(previous.selectedDeckIds) !== JSON.stringify(metadata.selectedDeckIds) ||
        (previous.collectionKind === "collection" && metadata.collectionKind !== "collection")) {
      throw new Error("This import changes the source's deck selection or replaces a full collection with a deck package.");
    }
    if (previous.schedulingEvidence && (!metadata.schedulingEvidence || metadata.reviewCount < previous.reviewCount)) {
      throw new Error("This import supplies less review history than the active snapshot. Keep the active snapshot and check the export.");
    }
  }

  await scoped("INSERT INTO imports (user_id, source_id, id, fingerprint, created_at, metadata) VALUES (?, ?, ?, ?, ?, ?)",
    id, fingerprint, Date.now(), JSON.stringify(metadata)).run();
  try {
    for (let i = 0; i < records.length; i += 40) {
      const part = records.slice(i, i + 40);
      const written = await db.batch(part.map(row => scoped(`
        INSERT INTO snapshot_records (user_id, source_id, import_id, kind, id, parent_id, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING kind, id, parent_id, payload
      `, id, row.kind, row.id, row.parent, row.payload)));
      for (const [index, result] of written.entries()) {
        const [actual] = result.results as { kind: string; id: string; parent_id: string | null; payload: string }[];
        const expected = part[index];
        if (!actual || actual.kind !== expected.kind || actual.id !== expected.id ||
            actual.parent_id !== expected.parent || actual.payload !== expected.payload) {
          throw new Error("D1 import verification failed.");
        }
      }
    }
    const [promotion] = await db.batch([
      scoped(`UPDATE study_sources SET previous_id = active_id, active_id = ?3, revision = revision + 1
        WHERE user_id = ?1 AND source_id = ?2 AND revision = ?4
        AND EXISTS (SELECT 1 FROM imports WHERE (user_id, source_id, id) = (?1, ?2, ?3))`, id, state.revision),
      scoped(`UPDATE imports SET published = 1 WHERE (user_id, source_id, id) = (?1, ?2, ?3)
        AND EXISTS (SELECT 1 FROM study_sources WHERE (user_id, source_id, active_id) = (?1, ?2, ?3))`, id),
      scoped(`DELETE FROM imports WHERE user_id = ?1 AND source_id = ?2 AND published = 1 AND NOT EXISTS (
        SELECT 1 FROM study_sources WHERE user_id = ?1 AND source_id = ?2 AND imports.id IN (active_id, previous_id)
      )`),
    ]);
    if (promotion.meta.changes !== 1) throw new Error("Another operation updated this study source. Retry the import.");
    return { status: "published", count: records.length };
  } finally {
    await scoped("DELETE FROM imports WHERE (user_id, source_id, id) = (?, ?, ?) AND published = 0", id).run();
  }
}

export async function rollbackSnapshot(db: D1, { user, source }: Scope) {
  const result = await db.prepare(`
    UPDATE study_sources SET active_id = previous_id, previous_id = active_id, revision = revision + 1
    WHERE user_id = ? AND source_id = ? AND previous_id IS NOT NULL
  `).bind(user, source).run();
  if (result.meta.changes !== 1) throw new Error("There is no previous successful import to activate.");
}
