# Language Drill

Language Drill is an Anki companion for practicing Japanese sentence production. The Windows Pi extension presents English prompts, accepts typed Japanese, and grades each submission using your selected Pi model. The [roadmap](docs/ROADMAP.md) tracks the interactive study experience.

## Setup on Windows

1. Install Pi and configure a model available in Pi. Use Node.js 26 for the test commands below.
2. For the default AnkiConnect study source and full benchmarks, open Anki with AnkiConnect running and a compatible Core 2000 deck. See the [architecture](docs/ARCHITECTURE.md) for the required fields and card eligibility.
3. From the project root in PowerShell, create the local Python environment and launch Pi.

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install SudachiPy==0.6.11 sudachidict_core==20251022
pi.cmd --approve --no-session
```

Use `/model` in Pi to select the model for the run.

## Commands

| Pi command | Purpose |
| --- | --- |
| `/study` | Load vocabulary and open the study menu. |
| `/study drilling [--q N] [--difficulty easy\|medium\|hard] [--recent] [--source anki\|d1\|d1-remote]` | Start directly with N questions (default 10). |
| `/study-benchmark` | Run three exercise-generation trials with Anki and Sudachi. |
| `/study-benchmark translator` | Audit the model's translations of fixed Japanese sentences. |
| `/study-benchmark validator` | Compare the reviewer's decisions against labeled pairs. |

The focused modes can run with Anki closed. Append `--debug` to any mode to inspect full inference inputs and raw model responses in the results editor. Press Escape to close the report. Use `/reload` after changing extension code in an existing Pi session.

## Drill from a local D1 snapshot

From the project root, install the Node dependencies, apply the local migration, and import a scheduling-inclusive Anki export. A selected parent includes its subdecks. Include `Core 2000` or one of its subdecks for drills.

```powershell
npm.cmd ci
npm.cmd run d1:migrate
npm.cmd run d1:import -- "C:\path\collection.colpkg" "Core 2000"
npm.cmd run d1:dev
```

In Pi, run `/study drilling --source d1 --q 2`. Add `--recent` for recency weighting. The Pi model, Sudachi, and optional VOICEVOX setup still apply. `--source anki` selects AnkiConnect explicitly. The menu, benchmarks, and drills without a source flag use AnkiConnect.

Run `npm.cmd run d1:import -- --rollback` to swap the active and previous local snapshots. Keep your original media-inclusive export for a future media migration. Local D1 data lives under `.wrangler/state`.

## Drill from production D1

On Windows, the production launcher reads the deployed Worker origin from `.wrangler/pi-d1-url.txt` and its Windows-user-encrypted access token from `.wrangler/pi-d1-token.dpapi`. These files are local installation state. Launch a new Pi process from the project root.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-RemoteStudy.ps1
```

In Pi, run `/study drilling --source d1-remote --q 2`. This uses the production HTTPS Worker. Anki Desktop and local Wrangler can be closed. Supply `LANGUAGE_DRILL_D1_URL` and `LANGUAGE_DRILL_D1_TOKEN` securely in Pi's process environment for manual setup.

To prepare a refresh, export the collection from AnkiMobile or Anki Desktop with scheduling included. Select `Core 2000` and its subdecks at import time. Inspect the export locally, then run the production command only when you intend to send those selected records to Cloudflare. The operator needs a Wrangler login or D1 edit API token. The Pi access token permits vocabulary reads.

```powershell
npm.cmd run d1:import -- --inspect "C:\path\collection.colpkg" "Core 2000"
npm.cmd run d1:import -- --production "C:\path\collection.colpkg" "Core 2000"
```

Check that inspection reports scheduling evidence and the expected review count before import. A successful import prints `published`. Run `npm.cmd run d1:import -- --production --rollback` to swap the two production snapshots. For schema changes, check the production migration list and record a D1 Time Travel bookmark before running `npx wrangler d1 migrations apply language-drill --env production --remote`.

For grading diagnostics run `/study drilling --q 2 --debug`. On exit the debug editor shows grading and breakdown prompts, raw visible responses, stop reasons, output budgets and errors.

## Difficulty and reviewed vocabulary

Drills mix easy, medium, and hard questions in a 50/30/20 split by default. Use `/study drilling --q 20 --difficulty hard` to practice one tier. Add `--recent` to favor recently reviewed vocabulary while keeping older words in the pool.

Review the proposed grammar entries in [grammar.json](data/grammar.json). Everyday predicates, polite past, polite requests, core particles and modifiers are enabled. Other proposed constructions can be reviewed individually. The file also controls the difficulty split and recency weighting.

Run `/study-benchmark easy`, `medium`, `hard`, or `mixed` in Pi, with optional `--recent` and `--debug`. The bare benchmark runs the original polite-past checks. Check the requested and accepted counts, grammar coverage and rejection reasons, sampled vocabulary use, and representative pairs in the report.

## Tests

From the project root with the Python environment above installed, run the regression suite. It runs directly under Node without launching Pi, connecting to Anki or starting VOICEVOX. It uses synthetic fixtures, mocked providers, and the local Sudachi analyzer. See the [architecture](docs/ARCHITECTURE.md) for standalone entry points and provider contracts.

```powershell
node --test tests/*.test.ts
```

## Manual study checks on Windows

1. In Pi, run `/reload` and then `/study drilling --q 2`. Choose **Enter answer**, compose Japanese with the Windows IME, confirm the conversion, and press Enter to submit.
2. Submit an answer with a deliberate meaning or tense error. Check the verdict and specific feedback. Choose **Edit and submit** and verify the original English prompt and previous draft. Try a valid alternative translation. The completion screen appears after a correct or partially correct grade, three incorrect grades, or **Give up**.
3. In a fresh drill, press Escape during grading. Verify that the draft and remaining attempts are preserved. Retry, then select **Give up** and check the accented reference. Press E twice to show and hide its breakdown. Choose **Continue** to advance or **Exit** to return to Pi. Start another drill to verify cleanup.

## Reference audio on Windows

Start VOICEVOX before the drill. Edit [voicevox.json](data/voicevox.json) before starting a session. Set `enabled` to enable audio, `apiAddress` to the engine URL, `speed` to a positive speaking rate (default 0.8), and `autoPlay` to control playback on reveal. A null `speakerId` selects Kurono Takehiro's normal style by name. Use a numeric style ID to override it.

Run `/reload` and start a drill. Check that the question and retry screens stay silent. After a correct or partially correct answer, give-up, or exhausted attempts, listen for the Japanese reference and press P twice to restart it. Continue or exit mid-sentence and confirm the sound stops. Repeat with automatic playback off to check manual replay, and with VOICEVOX closed to check silent study.

## Learning assistance checks

1. Run `/study-benchmark mixed` and inspect the final distribution of forms and sentence types alongside the actual pairs. Counts are surface estimates and form categories can overlap.
2. In `/study drilling --q 3`, show and hide a hint. Check particles and endings, the attempt count, and IME editing. Submit an alternative to the hinted structure. On reveal check the English beneath the reference and toggle E.
3. With VOICEVOX running, alternate P and L rapidly, then continue during replay. Check normal and slow speed, single playback, and silent navigation with the engine stopped.
4. On an expanded exercise, inspect the reading and gloss after reveal. Use N or S to dismiss it. Choose Y only for a word you want saved. Check the summary and restart to verify persistence. Give up on another question and exit early to check partial-session totals.

## Web dashboard

From the repository root, install dependencies with `npm.cmd ci` and start Vite with `npm.cmd run dev`. Open the local URL printed by Vite (usually `http://localhost:5173`). Edits to the React components and styles under `web/src` appear with hot reloading. The dashboard uses static sample content and runs independently of Pi and Cloudflare. Use `npm.cmd run build` to type-check and build the frontend into `web/dist`.
Open Study or Continue Studying to preview five sentence drills. Submit displays preset feedback for the entered text. Reveal Answer shows the reference, Breakdown explains its phrases, and Continue advances through the examples. Finish opens a summary of all five prompts, their reference answers, and whether each was submitted or revealed. Audio controls are visual placeholders.
