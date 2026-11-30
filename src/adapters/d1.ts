import type { VocabularySource } from "../core/anki-vocabulary.ts";

function source(remote: boolean): VocabularySource {
  return async (signal, reviewHistory = false, includeLearning = reviewHistory) => {
    const token = remote ? process.env.LANGUAGE_DRILL_D1_TOKEN : undefined;
    const endpoint = remote ? process.env.LANGUAGE_DRILL_D1_URL : "http://127.0.0.1:8787";
    if (!endpoint || (remote && (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)))) {
      throw new Error("Launch Pi with the production D1 URL and its private access token.");
    }
    const origin = new URL(endpoint);
    if (remote && (origin.protocol !== "https:" || origin.username || origin.password ||
        origin.pathname !== "/" || origin.search || origin.hash)) {
      throw new Error("The production D1 URL must be an HTTPS origin.");
    }
    const url = new URL("/vocabulary", origin);
    url.searchParams.set("history", reviewHistory ? "1" : "0");
    url.searchParams.set("learning", includeLearning ? "1" : "0");
    const timeout = AbortSignal.timeout(10_000);
    const response = await fetch(url, {
      redirect: "error", headers: token ? { Authorization: "Bearer " + token } : undefined,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    }).catch(error => {
      signal?.throwIfAborted();
      throw new Error(remote ? "The production D1 Worker is unreachable."
        : "The local D1 Worker is unreachable. Start it with npm.cmd run d1:dev.", { cause: error });
    });
    if (response.status === 401 || response.status === 403) {
      throw new Error("D1 vocabulary access was denied. Check the Worker URL and Pi access token.");
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : "The D1 Worker rejected the request.");
    if (!Array.isArray(data?.entries) || !data.entries.length || data.count !== data.entries.length ||
        !data.entries.every(entry => entry && typeof entry.headword === "string" && entry.headword.length > 0 &&
          typeof entry.reading === "string" && typeof entry.meaning === "string" && typeof entry.pos === "string" &&
          typeof entry.mature === "boolean" && (entry.reviewedAt === undefined || Number.isSafeInteger(entry.reviewedAt)) &&
          (entry.exampleJa === undefined || typeof entry.exampleJa === "string"))) {
      throw new Error("The D1 Worker returned invalid vocabulary.");
    }
    return data;
  };
}

export const loadD1Vocabulary = source(false);
export const loadRemoteD1Vocabulary = source(true);
