# NOTAM revision ledger v1.7

28 Dec 2026 · [P-01 through P-26](../notam-rules/RPT-NOTAM-RevisionLedger-UPD-20261118-v1.6.md) retained by reference.

## P-27 · F-158 · v1.14.0 to v1.15.0

**Candidate** in `rules/notam-rules-next/`. The app remains on v1.14.0.
Minor revision for an optional input and additive result fields, schema 2.
The manifest records the file digest. Independent QA and Exec merge are pending.

| Rule | Change and reason |
| --- | --- |
| F-158, runway actions | Replace first-match runway extraction with shared subject and list parsing. Include all named approaches, raised minima, lighting and other affected ends. Exclude location-only mentions. |
| X-Q1, takeoff | Bind climb rates to the local runway clause and distinguish an obstacle note. The first number in the notice may belong to another runway. |
| F-158, navaids | Give each of the six approved outage types a General row, including full wording. Separate the cause from the procedure it affects. |
| D43, grouping | Link rows to one counted original by key. Different numbers stay separate. Preserve raw text, escaping and the date flag. |
| F-87, Q80, X-Q2 | All-runway and multiple-end closures are red. Flag exceptions inline so crews know to open the original text. |
| F-154 | Classify the closed surface before its boundaries. A taxiway closure alone must not make the airport red. Keep poor braking and snow rules. |
| F-159 | Read the optional filed GPS flag to explain the exception. Missing information stays yellow and only explicit absence produces the red reason. |
| X-F6, X-F7 | Match MEA as a whole word to prevent false minima warnings. X-F7 remains an accepted gap. A named ILS reported available can still show a yellow procedure-change line. |

The first review found unsupported approach and taxiway labels in both
expanded and inherited classifications. X-F2 now checks each procedure's
action. X-F3 separates closed subjects from boundaries and requires explicit
scope for all taxiways. Unsupported labels yield to the source excerpt when
needed to preserve grouping. X-F4 removes identifying examples from candidate
comments. The prior release remains unchanged.

The second review found lost approach lines and incomplete compound closures.
X-F5 replaces the per-title wording check with shared directive handling.
X-F2 distinguishes bare runway evidence from named approach scope and limits
a category exception to that category. X-F3 resumes subject parsing after
each boundary. The PR compares individual lines against v1.14.0 and both
reviewed candidates. The same-slot order remains unchanged.

See [the v1.15.0 specification](SPEC-NOTAM-Ruleset-UPD-20261228-v1.15.0.md) and
`test/rules/notam-f158.test.js`. The PR holds aggregate evidence. X-F1 remains open.
