import { localStudy, type D1, type Scope } from "./database.ts";
import { eligibleAnkiCard, mapAnkiVocabulary, ratedReviewTime } from "../core/anki-vocabulary.ts";

export async function readDrillVocabulary(db: D1, scope: Scope, reviewHistory: boolean, includeLearning: boolean) {
  const { results } = await db.prepare(`
    SELECT card.payload AS card, note.payload AS note,
      CASE WHEN ?3 THEN (
        SELECT MAX(CAST(review.id AS INTEGER))
        FROM snapshot_records review
        WHERE (review.user_id, review.source_id, review.import_id, review.kind, review.parent_id)
            = (card.user_id, card.source_id, card.import_id, 'review', card.id)
          AND CAST(json_extract(review.payload, '$.ease') AS INTEGER) BETWEEN 1 AND 4
      ) END AS reviewedAt
    FROM study_sources source
    JOIN snapshot_records card ON
      (card.user_id, card.source_id, card.import_id, card.kind) =
      (source.user_id, source.source_id, source.active_id, 'card')
    JOIN snapshot_records note ON
      (note.user_id, note.source_id, note.import_id, note.kind, note.id) =
      (card.user_id, card.source_id, card.import_id, 'note', card.parent_id)
    WHERE (source.user_id, source.source_id) = (?1, ?2)
      AND EXISTS (
        SELECT 1 FROM snapshot_records deck
        WHERE (deck.user_id, deck.source_id, deck.import_id, deck.kind) =
          (card.user_id, card.source_id, card.import_id, 'deck')
          AND deck.id IN (json_extract(card.payload, '$.did'), json_extract(card.payload, '$.odid'))
          AND (json_extract(deck.payload, '$.name') = 'Core 2000' COLLATE NOCASE
            OR json_extract(deck.payload, '$.name') LIKE 'Core 2000::%')
      )
    ORDER BY length(card.id), card.id
  `).bind(scope.user, scope.source, Number(reviewHistory)).all<{ card: string; note: string; reviewedAt: number | null }>();

  const entries = results.flatMap(row => {
    const { type, queue, ivl } = JSON.parse(row.card);
    if (!eligibleAnkiCard(Number(type), Number(queue), includeLearning)) return [];
    return [mapAnkiVocabulary(JSON.parse(row.note).fields, Number(ivl), ratedReviewTime(1, row.reviewedAt ?? 0) || undefined)];
  });
  if (!entries.length) throw new Error("D1 returned no eligible Core 2000 cards. Import a scheduling-inclusive export containing that deck.");
  return { entries, count: entries.length };
}

export default {
  async fetch(request: Request, env: { DB: D1 }) {
    const url = new URL(request.url);
    if (url.hostname !== "127.0.0.1" || request.headers.has("Origin")) return new Response(null, { status: 403 });
    if (url.pathname !== "/vocabulary" || request.method !== "GET") return new Response(null, { status: 404 });
    try {
      const data = await readDrillVocabulary(env.DB, localStudy, url.searchParams.get("history") === "1",
        url.searchParams.get("learning") === "1");
      return Response.json(data, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : "D1 vocabulary is unavailable." }, { status: 422 });
    }
  },
};
