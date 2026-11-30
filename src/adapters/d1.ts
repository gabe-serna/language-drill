import type { VocabularySource } from "../core/anki-vocabulary.ts";

export const loadD1Vocabulary: VocabularySource = async (signal, reviewHistory = false, includeLearning = reviewHistory) => {
  const url = new URL("http://127.0.0.1:8787/vocabulary");
  url.searchParams.set("history", reviewHistory ? "1" : "0");
  url.searchParams.set("learning", includeLearning ? "1" : "0");
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout }).catch(error => {
    signal?.throwIfAborted();
    throw new Error("The local D1 Worker is unreachable. Start it with npm.cmd run d1:dev.", { cause: error });
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : "The local D1 Worker rejected the request.");
  if (!Array.isArray(data?.entries) || !data.entries.length || data.count !== data.entries.length ||
      !data.entries.every(entry => entry && typeof entry.headword === "string" && entry.headword.length > 0 &&
        typeof entry.reading === "string" && typeof entry.meaning === "string" && typeof entry.pos === "string" &&
        typeof entry.mature === "boolean" && (entry.reviewedAt === undefined || Number.isSafeInteger(entry.reviewedAt)) &&
        (entry.exampleJa === undefined || typeof entry.exampleJa === "string"))) {
    throw new Error("The local D1 Worker returned invalid vocabulary.");
  }
  return data;
};
