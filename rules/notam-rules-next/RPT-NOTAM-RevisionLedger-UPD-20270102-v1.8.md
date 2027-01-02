# NOTAM revision ledger v1.8

2 Jan 2027 · [P-01 through P-26](../notam-rules/RPT-NOTAM-RevisionLedger-UPD-20261118-v1.6.md)
and [P-27](../notam-rules/RPT-NOTAM-RevisionLedger-UPD-20261228-v1.7.md) retained by reference.

## P-27 · status

v1.15.0 is **integrated**: built into the app by velocemente/relief-pilot#120 and
listed under the manifest key `notam-rules`. Its file and SHA-256 are unchanged by P-28.

## P-28 · BW01 · F-162, F-163, F-166, F-171 · v1.15.0 to v1.16.0

**Candidate** in `rules/notam-rules-next/` (D90, D96). The app remains on v1.15.0 until BW01 PR 2.
Minor revision: one export (`applyWeather`) and two optional result fields (`followsWeather`, `departureOnly`),
schema 2, the same `evalNotams` arguments. The manifest records the file digest.
Independent QA and Exec merge are pending.

Built again (BW01 PR 1 rebuild, 2 Jan 2027): the NOTAM is read once, then labelled (design RPT-NOTAM-BW01Design of
2 Jan 2027, approved by Master Planning with nine corrections). The earlier candidate (velocemente/relief-pilot PR 126)
is not merged; its rules, words, word lists and tests are taken over, its layer is not.

| Rule | Change and reason |
| --- | --- |
| R1, F-171 | An approach out is a red row marked `followsWeather`; `applyWeather(result, weatherLevel)` makes it yellow when the weather is green. Words per approach kind; CAT II/III N/A and a downgrade are a line of their own. Only the DME of an ILS out: one yellow line at its runway. Each approach of a list of approaches not available has its own line (D-TBD-BW-24). |
| R2, F-166 | The localizer, glide path or whole ILS out is an ILS outage, not a DME outage. A hyphen before U/S or CLSD reads like a space. |
| R3, F-162 | Each navaid out, on test, unreliable or not to be used has a named General yellow line. GPS unreliable or jammed has its own General yellow line. |
| R4, F-163 | SID, ODP and missed approach words; the navaid given as the reason has no line; a NOTAM is hidden on an arrival card only when a departure fact was read in it and nothing else gives a line (D-TBD-BW-26 narrowed). |
| Reader | Statements, then facts, then lines; a statement's lines do not depend on the other statements of its NOTAM; a line covers another only inside one statement; a closed runway or airport is what v1.15.0 reads in the statement whole. |
| Reader, F-193 | A separate sentence with no state joins a departure only when it is about the departure; any other sentence that says something of its own stays in the rest, in both orders. Inside one sentence nothing changes (D-TBD-BW-26). |

Two-facts test (TC-199-190): 3,080 ordered pairs of 56 statements and 460 pairs with arrival sentences (F-193),
116,400 results, no failure, no pair not sure; a reader broken on purpose gives 30,440 failures, a reader that joins
as before F-193 gives 2,240 on the arrival pairs.

On the 56 packages, each NOTAM in its own role, alternates included, against PR 126 at 34d3da1: 4 NOTAM results
differ, each a SID NOTAM now hidden on an arrival card because the reader read only a departure fact in it (design
§ 6, correction 4). Against v1.15.0: 488 lines gone and 6 lower (R3: navaid red to yellow), each named by a rule of
R1 to R4 with the line that takes its place; none without a rule. No NOTAM is not sure. F-193 changes no line and
no departure-only NOTAM on the 56 packages.

See [the v1.16.0 specification](SPEC-NOTAM-Ruleset-UPD-20270102-v1.16.0.md),
`test/rules/notam-bw01.test.js` and `test/rules/notam-bw01-pairs-*.test.js`.
