import { mapAnkiVocabulary, ratedReviewTime } from "../core/anki-vocabulary.ts";
import type { AnkiEntry } from "../core/vocabulary.ts";

const query = 'deck:"Core 2000" is:review -is:learn -is:suspended';
type Card = { cardId: number; interval: number; fields: Record<string, {value: string}> };

async function anki<T>(action: string, params: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("http://127.0.0.1:8765", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, version: 6, params }), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
  }).catch(() => { throw new Error("AnkiConnect is unreachable. Open Anki and check the add-on."); });
  if (!response.ok) throw new Error("AnkiConnect HTTP " + response.status);
  const data = await response.json() as { result: T; error: string | null };
  if (data.error !== null) throw new Error("AnkiConnect: " + data.error);
  return data.result;
}

export async function loadAnkiVocabulary(signal?: AbortSignal, reviewHistory = false, includeLearning = reviewHistory) {
  const search = includeLearning ? query.replace("is:review -is:learn", "(is:review OR is:learn)") : query;
  const ids = await anki<number[]>("findCards", { query: search }, signal);
  if (!Array.isArray(ids) || !ids.length || !ids.every(Number.isSafeInteger)) {
    throw new Error("Core 2000 returned no eligible cards or returned invalid card IDs.");
  }
  const reviewed = new Map<number, number>();
  if (reviewHistory) {
    const candidates = ids;
    for (let i = 0; i < candidates.length; i += 200) {
      const cards = candidates.slice(i, i + 200);
      const history = await anki<Record<string, {id: number; ease: number}[]>>("getReviewsOfCards", { cards }, signal);
      for (const card of cards) {
        const latest = (history[String(card)] ?? []).reduce((max, row) =>
          Math.max(max, ratedReviewTime(row.ease, row.id)), 0);
        if (latest) reviewed.set(card, latest);
      }
    }
  }
  const entries: AnkiEntry[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const cards = await anki<Card[]>("cardsInfo", { cards: chunk }, signal);
    if (!Array.isArray(cards) || cards.length !== chunk.length || new Set(cards.map(card => card.cardId)).size !== chunk.length
        || !cards.every(card => chunk.includes(card.cardId))) {
      throw new Error("AnkiConnect returned an incomplete card batch.");
    }
    for (const card of cards) {
      entries.push(mapAnkiVocabulary(Object.fromEntries(Object.entries(card.fields ?? {}).map(([key, field]) => [key, field?.value])), card.interval, reviewed.get(card.cardId)));
    }
  }
  return { entries, count: ids.length };
}
