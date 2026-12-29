# NOTAM ruleset v1.15.0

**Tier 2 · 28 Dec 2026 · P-27 · Candidate for independent QA**

This revision incorporates [v1.14.0](../notam-rules/SPEC-NOTAM-Ruleset-UPD-20261118-v1.14.0.md).
The following replaces the first-match and single-row provisions in §§3, 4 and 8.
The existing module stays in the app. The candidate is the standalone file
`notam-rules-v1.15.0.js` under the manifest key `notam-rules-next`.

## Contract

`evalNotams(notams, role, etaMin, acftProfile, flightDateISO, depMin, getWingspan, gpsFiled)`
keeps schema 2 and accepts one optional final argument. The caller supplies a boolean
from filed ICAO field 10a, or an unknown value. Only literal false means G was
readably absent. The added rules read no OFP, app state, equipment defect or clock.
The inherited date reader and its fallback for an omitted flight date are unchanged.

The existing filters and D43 key run once per source notice. Each real entry of
`issues` has one `notamKey` and an array of `rows`. Its summary uses the first red action,
otherwise the first action. A row carries the same key and complete `notamRaw` as
its parent. A row has its own slot, level, label, escaped text and optional runway.
Unreadable dates retain their flag. The green placeholder is unchanged.

Use `issues` for the total. Use `rwyGroups.get(key).count` for the distinct count in
one group. Use the group's `items` for display. Never sum group counts to obtain a
total. Several groups may share a key. The row opens its own full original text.
Distinct IDs stay distinct even when labels and bodies match. Group worst uses
its own rows. Airport worst includes every action.

## Decisions and acceptance

| Point | Behaviour | Verification in test/rules/notam-f158.test.js |
| --- | --- | --- |
| 1 | Read runway lists, reciprocal ends and procedure titles in one pass. Expand the governing action across its subjects. Keep separate named procedures even for one end. | P1 multiple procedures, minima, lighting and mixed actions |
| 2 | A new subject ends the previous climb scope. Keep the source order of alternatives and successive rates. A note alone reads `TKOF MIN RWY nn — OBSTACLE NOTE`. Never borrow a figure. | P2 rates and X-Q1 |
| 3 | A reported outage also gets a General row for each affected VOR, VORTAC, VOR/DME, DME, TACAN or NDB. Use `[IDENT] <type> U/S`. Omit a missing identifier. Isolate the aid outage from the approach action. | P3 six aid families, multiple aids and unrelated outages |
| 4 | Count by D43 key. Preserve the source text and number on each row. | P4 duplicates, two IDs and shared runway |
| 5 | Exclude locations, taxiway boundaries and missed-approach references from the affected runways. | P5 location negatives |
| 6 | Named closed ends and all-runway closures are red. With an exception use `RWY nn CLSD — EXC, CHECK NOTAM` or `ALL RWYS CLSD — EXC, CHECK NOTAM`. The full exception remains in the original notice. | P6 short and full wording, pairs and X-Q2 |
| 7 | Closed taxiways are yellow in Taxiways for every role. Preserve separate runway closures, snow and braking severity. | P7 endpoints, braking and alternate roles |
| 8 | For the suitable RNAV with GPS exception, filed G and unknown both give yellow `[APCH] RWY nn — RNAV WITH GPS REQUIRED`. Absent G gives red `[APCH] RWY nn — NA, GPS NOT FILED`. A separate approach outage still applies. | P8 true, false, omitted, null, unrelated and mixed conditions |
| 9 | Retain the prior visibility filters and the unclassified fallback. Keep previously shown notices even if the subject is uncertain. | P9 unreadable dates and fallback, plus the PR comparison |

## Review corrections

**X-F2** applies to the original classifier, expanded rows and obstacle fallback.
A runway reference needs a local approach amendment, restriction, outage or
operational change. Coordinated titles may share one directive. A location,
physical description, unchanged procedure or departure gradient alone gives
no approach line. Keep independently supported actions on the same notice.

**X-F3** requires an explicit all-taxiways closure for `TWY ALL CLSD`. Read
the named subjects before segment boundaries and in following lists.
Conjunctions separate identifiers. A taxiway can bound a closed apron or
stand without itself closing. If the list cannot be read, retain the prior
label where available. Keep previously grouped sources in General with
their source excerpt if the old label would assert an unsupported action.

**X-F4** uses invented examples for the regression tests. The module comments
and candidate documents omit real airport and notice identifiers.

## Integration boundary

The compatibility classifier returns the summary. The evaluator expands rows.
Both app callers, tap targets, alert identity, copy, comparison and subgroup counts
remain for the app PR. Same-slot ordering is unchanged (X-F1). A yellow item may
precede a red one. The highest severity still determines status. No snapshot update.
