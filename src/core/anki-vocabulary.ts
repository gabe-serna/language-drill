import type { AnkiEntry } from "./vocabulary.ts";

export type VocabularySource = (
  signal?: AbortSignal, reviewHistory?: boolean, includeLearning?: boolean,
) => Promise<{ entries: AnkiEntry[]; count: number }>;

export function eligibleAnkiCard(type: number, queue: number, includeLearning: boolean) {
  return queue !== -1 && (type === 2 || (includeLearning && (type === 1 || type === 3)));
}

export function ratedReviewTime(rating: number, id: number) {
  return rating >= 1 && rating <= 4 && Number.isSafeInteger(id) && id > 0 ? id : 0;
}

export function mapAnkiVocabulary(fields: Record<string, string>, interval: number, reviewedAt?: number): AnkiEntry {
  const rawWord = fields?.["Vocabulary-Kanji"];
  const word = typeof rawWord === "string" ? rawWord.normalize("NFC").trim() : "";
  const pos = fields?.["Vocabulary-Pos"];
  if (!word || /[<>\n\r]|\[sound:/.test(word) || typeof pos !== "string" || !Number.isFinite(interval)) {
    throw new Error("A Core 2000 card has a field outside the verified benchmark format.");
  }
  const reading = cleanField(fields["Vocabulary-Kana"]);
  const meaning = cleanField(fields["Vocabulary-English"]);
  const example = cleanField(fields.Expression);
  return { headword: word, reading, meaning, pos, mature: interval >= 21, reviewedAt,
    exampleJa: example && example.length <= 100 ? example : undefined };
}

// The verified Core 2000 Expression field contains short example sentences with inline emphasis.
function cleanField(raw = "") {
  const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return raw.replace(/<(script|style|rt|rp)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/\[sound:[^\]]+\]/gi, "").replace(/<\/?(?:br|div|p)\b[^>]*>/gi, " ").replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (original, entity: string) => {
      const key = entity.toLowerCase();
      if (key[0] !== "#") return entities[key];
      const code = key[1] === "x" ? Number.parseInt(key.slice(2), 16) : Number(key.slice(1));
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : original;
    }).replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").normalize("NFC").trim();
}


