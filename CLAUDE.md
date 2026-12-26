# PilotBrief — project rules for Claude sessions

PilotBrief is a single-file offline PWA (`index.html`, `sw.js`, `manifest.json`) used by airline crews to brief an Atlas Air / Polar Air Cargo OFP. Crews rely on it in flight. Safety first, then correctness, then everything else.

The decision makers are the Exec (domain authority and approver). You never merge your own PR.

## Where things are

- **Current plan:** the latest version of `SPRINT-PROJ-IterativeBuild` in the Exec's Google Drive build folder. **Architecture:** `docs/ADR-005-modular-ofp-platform-v1.0.md` (ADR-004 is superseded except the decisions ADR-005 §6 carries forward). **Master module copies** live in the Exec's Drive folder "00_General Rulesets". Sessions follow only the prompt the Exec pastes.
- `docs/` — read these before changing behaviour: `ADR-005` (architecture: modular OFP platform; the ADR-004 decisions it carries forward are in its §6), `RPT-OFP-LiveDefectDiagnosis` (DEF-A / DEF-B), `SPRINT-OFP-FlightKeysMigration…FieldMap` (FlightKeys field map), and `ADR-001`. History only, do not work from them: `SPRINT-OFP-ImportPlatform` (superseded plan) and `OperatingPractice-IV-1-CodeMap` (line numbers from v1.9.9, before the split into `src/`).
- `src/` — the app source, split into 20 modules by code region: `styles`, `screens`, `weather`, `notam`, `nat`, `state`, `storage`, `pdf`, `ofp-parse`, `render-preflight`, `render-enroute`, `rest`, `render-descent`, `edit`, `airports`, `oei`, `copy`, `import`, `settings`, `sw-register`. Each is an HTML fragment; `build/build.js` concatenates them in that order into `index.html`.
- `build/build.js` — run `node build/build.js` to assemble `src/` into `dist/index.html`. The committed `index.html` is the build output; CI verifies they match.
- `tools/extract` — rebuilds the text and positions from an OFP PDF exactly as the app does. `tools/redact` — replaces crew names / employee numbers with stable fakes.
- `test/` — `check-syntax.js`, `unit/`, `harness/` (loads `index.html` in a Node vm), `golden/` (snapshot compare).
- Fixtures (real OFP packages and golden snapshots) are in the **private** repo `velocemente/pilotbrief-fixtures`. They contain crew names and employee numbers. Never copy fixture text, names or numbers into this repo, a PR, an issue or a comment.

## Rules that never bend

1. **Times are UTC.** OFP and NOTAM times are UTC/Z. Never convert a time-zone suffix. In NOTAMs, `EST` means *estimated end*, not a time zone.
2. **`esc()` on every string rendered into HTML.** Any value that came from an OFP, a NOTAM, a crew entry or storage and reaches `innerHTML` goes through `esc()`.
3. **No UI change without approval.** Crews' screens are fixed. A brief that does not list a visual change means there is none: no new element, text, colour, spacing. Reuse existing components when a brief allows UI.
4. **Do not change behaviour outside the brief's scope.** One session, one concern. If you find something else, report it; do not fix it in the same PR.
5. **Read before you write.** Read and quote the code you are about to change. Do not rely on memory of how it works.
6. **Safety-critical fields** (slot time, DOT exemption alternate, CAT II/III, ETOPS entry/exit, block/min fuel, crew, airport NOTAM/weather/curfew): any change needs a positive *and* a negative test.
7. **No unrequested network activity** from the app's own code (installing, or a required file missing, excepted).
8. **Never investigate** the console messages `Script error.` and `Job rejected for non app-bound domain`; they are expected outside Safari.
9. **Version alignment.** `APP_VERSION` in `index.html`, `CACHE_NAME` in `sw.js` and `version` in `manifest.json` must match. Only release PRs change them.
10. **Never skip, disable or quarantine a test to get green.** Never edit a golden snapshot to make a diff disappear (see below).
11. **Never edit `index.html` directly — it is a generated file.** All changes go into the relevant `src/` module. After editing, run `node build/build.js` and commit both the `src/` change and the rebuilt `index.html` in the same PR.
12. **NOTAM dates:** when a NOTAM's dates cannot be resolved, the NOTAM is shown (D27).
13. **The NOTAM ID is the unique identifier;** NOTAMs with different IDs are never merged (D43).
14. **Modules (ADR-005):** each module is one standalone file in `rules/<module>/`, byte-identical to its master copy in the Exec's Drive and listed in `rules/manifest.json` with its SHA-256. Extraction never changes behaviour. Integration into `index.html` is a separate PR.
15. **The NavBlue OFP parser is locked:** its output may not change (D47).
16. **The rules do not depend on the flight planning software (D88, FK-P):** every OFP parser returns the same core fields of the briefing contract (`ADR-005` §2.4), so the same content gives the rulesets the same result whichever system produced it. FlightKeys is the working standard today: build and test new work on it unless the brief names another format (D118). NavBlue OFPs stay supported (rule 15), and more formats will be added as the app matures. A core field keeps its contract meaning in every format; only an Exec decision changes it.
17. **Never request access to, clone or comment on `velocemente/PilotBrief`;** the production reference is `pilotbrief-fixtures/production-snapshot/`.

## Tests

```bash
npm ci                                   # pdfjs-dist is pinned to exactly 3.11.174
node build/build.js                      # assemble src/ → dist/index.html
node test/check-syntax.js                # node --check of every inline script, sw.js, manifest.json
npm test                                 # unit tests
node --test "test/rules/*.test.js"       # rules module tests; set PB_FIXTURES=<path-to-pilotbrief-fixtures>
node test/golden/run.js compare --fixtures <path-to-pilotbrief-fixtures>
node test/golden/notam.js compare --fixtures <path-to-pilotbrief-fixtures>
node test/golden/app.js compare --fixtures <path-to-pilotbrief-fixtures>
node tools/extract/verify.js <path-to-pilotbrief-fixtures>
```

CI (`.github/workflows/test.yml`) runs all of these on every PR; it reads the fixtures repo with the read-only secret `FIXTURES_TOKEN`. CI fails if the sha256 of `dist/index.html` (built from `src/`) does not match the committed `index.html`.

**Golden snapshots.** `compare` runs `_ofpRulesetParse` on every fixture and fails on any difference, printing `field: old -> new` (old = committed snapshot, new = your `index.html`). Every difference must be intended and explained in the PR's *Evidence* section. If it is intended, regenerate with `node test/golden/run.js update --fixtures <path>`, review the snapshot diff in the fixtures repo, and say in the PR which fixtures changed and why. Snapshots live in the fixtures repo, so a PR that changes them has a companion change there; the reviewer must be told. **The companion fixtures branch must use the SAME name as the app branch**; CI tests against it. Merge the fixtures PR first, then the app PR straight after.

**Extractor.** `tools/extract/extract.js` contains a copy of the `getTextContent` loop from `processPDF()` in `src/pdf.html`. If you change that loop in the app, change the copy and run `verify.js`; the extracted text must stay byte-for-byte equal to the fixtures' `text/`.

**Harness.** `test/harness` loads the main inline script of `index.html` unmodified in a vm with stubbed browser objects and a fixed clock. It exposes `_ofpRulesetParse`, `_splitNotams`, `evalNotams`, `xNW_standalone`. If a function you need is not exposed, add it to the `EXPOSED` list there; do not edit `index.html` for testing.

## Pull requests

- Branch from `main`; one concern per PR; do not push to `main`.
- Use the PR template (`.github/pull_request_template.md`). A PR must contain these four sections, in plain language a non-engineer can follow:
  - **What changes for crews** — 3–5 lines, no code terms. Write "Nothing visible" when true.
  - **Evidence** — test results, fixture names, before/after values, each golden diff explained.
  - **Risk** — what could go wrong and how it was tested.
  - **How to check on iPad** — at most 5 steps on the beta app.
- Never merge your own PR. Never edit files outside the stated scope of the brief.
- An independent session reviews each PR; the authoring session never reviews its own work.
- Do not put crew names, employee numbers or fixture text in a PR.

## Session workflow (author and QA sessions)

- **Skills.** The steps that repeat in every session are in `.claude/skills/`: `scope-session`, `build-session`, `qa-session`, `diagnose-defect`. A brief names the one to follow and holds only what is special to the task. Where they differ, the brief wins. `REVIEW.md` sets what `/code-review` reports.
- **Brief first.** The brief (pasted prompt) sets scope, decisions and output. Decisions the Exec has made are binding; the master register is the latest `PilotBrief-DecisionRegister` file in the Exec's Google Drive; any other copy is for reference only.
- **Scoping before code.** A package with judgement calls starts with a read-only scoping pass: counts on the fixtures, every question for the Exec as an open item (O-n) with the options and their impact. No code until the Exec has answered.
- **Open items.** A question for the Exec is posted as O-n (next free number in the ledger). Continue only with what the brief covers; never guess a safety rule.
- **Resume.** Push after each part and post a STATUS comment on the PR. A new session with the same prompt resumes from the last STATUS.
- **Verdicts.** QA's first line is exactly `Verdict: APPROVE-FOR-EXEC` or `Verdict: CHANGES-REQUESTED` (gates: `Gate: GO` / `Gate: NO-GO`). QA writes its expected answers before reading the module.
- **What blocks.** A QA finding blocks only if the PR newly hides something, gives a wrong result, or is unsafe. Behaviour that is unchanged from main is reported as a known gap, not a blocker. A re-QA checks only what changed since the last verdict.
- **Privacy.** Delete local PDFs, extracted text, name lists and working files with crew data when done. No personal tokens in sessions; never print or commit a token.
- **Blank lines.** The app's PDF reader drops empty lines (`src/pdf.html` ~140). Detect blank lines and layout from positioned items, never from blank lines typed into tests.
- **Cloud sessions** cannot delete branches or force-push. Open PRs with `gh api -X POST repos/<owner>/<repo>/pulls` (GraphQL is blocked).
- **CI says "Write access to repository not granted":** the `FIXTURES_TOKEN` secret has expired or lost Contents: Read-only on `pilotbrief-fixtures`; report it to the Exec, do not work around it.
- No suggested follow-up tasks in reports.

## Style

Match the surrounding code: naming, comment density, idiom. The app is plain browser JavaScript in one file; do not introduce a framework or a new runtime dependency. Test tooling is Node only.
