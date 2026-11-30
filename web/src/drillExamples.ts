import type { Grade, Question } from "../../src/core/grading";

export interface DrillExample {
  question: Question;
  hint: string;
  grade: Pick<Grade, "verdict" | "feedback">;
  breakdown: { phrase: string; meaning: string; explanation?: (string | { grammar: string })[] }[];
}

// Submit previews the supplied feedback. Input is never evaluated.
export const examples: DrillExample[] = [
  {
    question: { english: "I plan to travel alone this month.", referenceJa: "今月は一人で旅行する予定です。" },
    hint: "End with a construction that expresses a plan.",
    grade: { verdict: "correct", feedback: "The translation is accurate and natural." },
    breakdown: [
      { phrase: "今月は", meaning: "This month", explanation: [{ grammar: "は" }, " establishes the time as the topic."] },
      { phrase: "一人で", meaning: "Alone / by oneself", explanation: [{ grammar: "で" }, " indicates the manner in which the action is performed."] },
      { phrase: "旅行する", meaning: "To travel" },
      { phrase: "〜する予定です", meaning: "To plan to do something", explanation: ["A dictionary-form verb followed by ", { grammar: "予定です" }, " expresses an intended future action."] }
    ]
  },
  {
    question: { english: "I bought a book yesterday.", referenceJa: "昨日本を買いました。" },
    hint: "Use the polite past tense for the purchase.",
    grade: { verdict: "correct", feedback: "The past tense fits the time of the purchase." },
    breakdown: [{ phrase: "昨日", meaning: "Yesterday" }, { phrase: "本を", meaning: "A book", explanation: [{ grammar: "を" }, " marks the object of the purchase."] }, { phrase: "買いました", meaning: "Bought" }]
  },
  {
    question: { english: "My sister is reading in the library.", referenceJa: "姉は図書館で本を読んでいます。" },
    hint: "Show that the reading is happening now.",
    grade: { verdict: "correct", feedback: "The ongoing action comes through clearly." },
    breakdown: [{ phrase: "姉は", meaning: "My older sister" }, { phrase: "図書館で", meaning: "In the library" }, { phrase: "本を読んでいます", meaning: "Is reading a book", explanation: ["The ", { grammar: "ている" }, " form describes an ongoing action here."] }]
  },
  {
    question: { english: "Shall we walk to the station together?", referenceJa: "一緒に駅まで歩きましょうか。" },
    hint: "Use a polite invitation.",
    grade: { verdict: "correct", feedback: "The invitation sounds natural." },
    breakdown: [{ phrase: "一緒に", meaning: "Together" }, { phrase: "駅まで", meaning: "As far as the station" }, { phrase: "歩きましょうか", meaning: "Shall we walk?", explanation: [{ grammar: "ましょうか" }, " invites the listener to join the action."] }]
  },
  {
    question: { english: "Please open the window before class.", referenceJa: "授業の前に窓を開けてください。" },
    hint: "Start with the time and finish with the request.",
    grade: { verdict: "correct", feedback: "The timing and request are clear." },
    breakdown: [{ phrase: "授業の前に", meaning: "Before class" }, { phrase: "窓を", meaning: "The window" }, { phrase: "開けてください", meaning: "Please open", explanation: ["The ", { grammar: "て" }, " form followed by ", { grammar: "ください" }, " makes a polite request."] }]
  }
];
