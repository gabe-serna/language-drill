# Roadmap

- [x] **Generation foundation.** Read-only Anki and foundational vocabulary, Sudachi analysis, controlled expansion, isolated generation, translation and quality review, bounded refills, and benchmark diagnostics.
- [x] **1. Interactive study session.** Project-local menu and drill commands, initialization, cancellable exercise preparation, typed answers, and manual navigation.
- [x] **2. Grading and feedback.** Independent AI grading with valid alternative translations, corrective feedback, up to three attempts, give-up, and explanations.
- [x] **2.5. Reference audio.** Local VOICEVOX synthesis, session caching, automatic playback on reveal, and keyboard replay.
- [x] **3. Grammar and difficulty.** Editable inventory and easy/medium/hard structural and grammatical difficulty independent of vocabulary familiarity. Configurable question mix defaults to 50/30/20. Prefer recently reviewed Anki words equally across card maturities. Proposed grammar additions await review before activation.
- [x] **4. Learning assistance.** Grammar-preserving cloze hints, explicit interactive vocabulary confirmation, approved foundational vocabulary updates, and session performance summaries.
- [x] **Local D1 vocabulary source.** Import selected Anki decks with scheduling and review data, retain two successful snapshots, and select D1 or AnkiConnect from Pi.
- [x] **Single-owner cloud pilot.** Bind production D1, record a recovery bookmark, import approved Anki data, and serve authenticated vocabulary reads to Pi.
- [ ] **Shared cloud access.** Add per-user authentication and authorize each operation against its study source before serving multiple users.
- [ ] **5. Persistent learning intelligence (post-MVP).** Study history, vocabulary and grammar proficiency, response times, adaptive difficulty, and targeted drilling.

## App Migration

### Web Application Migration

- [x] ~~Initialize the React frontend and implement the responsive dashboard with placeholder data.~~
- [x] ~~Build the sentence drilling UI with animated card transitions, a responsive breakdown panel, and five development fixtures.~~
- [ ] Implement application functionality, integrate the existing study engine, connect the frontend to the Cloudflare backend and database, and add per-user authentication.
