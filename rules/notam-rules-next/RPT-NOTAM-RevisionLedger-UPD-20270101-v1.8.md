# NOTAM revision ledger v1.8

1 Jan 2027 · [P-01 through P-26](../notam-rules/RPT-NOTAM-RevisionLedger-UPD-20261118-v1.6.md)
and [P-27](../notam-rules/RPT-NOTAM-RevisionLedger-UPD-20261228-v1.7.md) retained by reference.

## P-27 · status

v1.15.0 is **integrated**: built into the app by velocemente/relief-pilot#120 and
listed under the manifest key `notam-rules`. Its file and SHA-256 are unchanged by P-28.

## P-28 · BW01 · F-162, F-163, F-166, F-171 · v1.15.0 to v1.16.0

**Candidate** in `rules/notam-rules-next/` (D90, D96). The app remains on v1.15.0 until BW01 PR 2.
Minor revision: one export and two optional result fields, schema 2, the same
`evalNotams` arguments. The manifest records the file digest.
Independent QA and Exec merge are pending.

| Rule | Change and reason |
| --- | --- |
| R1, F-171 | An approach out is a red row marked `followsWeather`; `applyWeather(result, weatherLevel)` makes it yellow when the weather is green. Words per approach kind; CAT II/III N/A and a downgrade are a line of their own. Only the DME of an ILS out: one yellow line at its runway. |
| R2, F-166 | The localizer, glide path or whole ILS out is an ILS outage, not a DME outage. A hyphen before U/S or CLSD reads like a space. A marker, DME or partial coverage is not the whole ILS out. |
| R3, F-162 | Each navaid out, on test, unreliable or not to be used has a named General yellow line. GPS unreliable or jammed has its own General yellow line. |
| R4, F-163 | SID, ODP and missed approach words; the navaid given as the reason has no line; a departure-only NOTAM has no line on an arrival card. |

**Fix round 1 (QA CHANGES-REQUESTED, F-172, F-173).** F-173: every approach in a list of approaches out, in both list
forms, and one approach alone whose name holds a category, has its own red line with the mark, `<approach> RWY nn U/S`;
each half of a pair counts; nothing more is claimed (no ILS U/S, no CAT II/III N/A). This closes the known gap
"ILS CAT II X OR LOC X shown as LOC X". F-172: the name directly before a navaid's type is used first; an ordinary
word after it is never a name. Against the PR head before the fix, one NOTAM-airport result differs on the 56
packages (P44 alternate: the two ILS CAT II approaches go from yellow PROC CHANGE to red lines with the mark).

**Correction to fix round 1 (S5/Bug PM, 1 Jan 2027).** An unlettered pair ("ILS OR LOC RWY nn") is one chart with
one line, and no "ILS RWY nn U/S" is claimed; a lettered pair is two. A name with two categories counts like a name
with one, in both list forms and as a pair alone, never "CAT II/III N/A" or "ILS DOWNGRADED"; an ILS alone with two
categories keeps "… CAT II/III N/A". A navaid ident has at most 3 letters. Against 9ac21d2 the 56 packages show
no difference.

**Fix round 2 (delta QA CHANGES-REQUESTED, F-174 to F-177).** Only the category words inside a listed approach's own
name are ignored; a CAT II/III line for another runway stays, and UNSERVICEABLE and OUT OF SERVICE count like U/S
(F-174). The words before PROCEDURES say what is out: MISSED APPROACH, CIRCLING and CAT II / CAT III lists read as
a missed approach change, PROC CHANGE and CAT II/III N/A; only a list of approaches as such gives U/S (F-175). A
navaid's name: an ident in quotes, slashes or with its frequency or channel, then the ident after the type, then
before it, then none; one list of ordinary words is never an ident (F-176, F-172). An unlettered pair with a category
is one chart also on its own (F-177). Against a924a44 the 56 packages show no difference.

**Correction to fix round 2 (S5/Bug PM, 1 Jan 2027).** A list of approaches runs on over its own layout: item
numbers, letters and dashes do not end it, nor does a period when the next sentence only names approaches with
their runways; it ends at the first sentence that says something of its own. An item number is never a runway.
The same for MISSED APPROACH, CIRCLING and CAT II/III lists. Against 3780189 the 56 packages show no difference.

**Fix round 3 (S5/Bug PM, 2 Jan 2027; F-174, F-175, F-177 to F-181).** No sentence changes the line of another
sentence: R1 to R4 change a sentence's own line; every place that removed a line by runway, label or kind is
brought under this one rule, as each sentence is also read on its own and keeps its own lines. A list with its
items, a chart title with its change and a sentence that starts with its verb or with DUE TO are one sentence. An item number never hides a real runway (F-178); an ILS out stays beside a missed approach list
(F-179); a navaid out beside a list keeps its line (F-181). The runway of a CAT II/III line comes from its own
sentence (F-174); PRECISION, NON-PRECISION and STANDARD (INSTRUMENT) approach lists are approaches (F-175); an
unlettered pair in a list is one line (F-177); an ident with its frequency comes first, and a day or month word
is no ident only beside a date number or before BE (F-180). Against 4df7c5e the 56 packages show no difference.

**Correction to fix round 3 (S5/Bug PM, 2 Jan 2027; F-182).** A NOTAM is departure-only only when every sentence is
about the departure (the SID or takeoff minimums, its climb and route, the navaid, DME, GPS or RNAV equipment it
needs, "all other data as published"; chart and obstacle notes and what says nothing of its own only without a state;
never a sentence with a line of its own that is not the departure's); a navaid out in a SID or takeoff minimums
NOTAM is the departure's (D-TBD-BW-17); one such sentence in any place makes a departure NOTAM, except in an
obstacle NOTAM. Any other sentence keeps the NOTAM on the arrival card with
its own line or the NOTAM text; the departure's own lines stay off it. Of the 6,797 NOTAMs of the 56 packages, each
read alone at the destination with no date, 196 of the 197 stay departure-only; the one that does not is a test
NOTAM shaped like a SID NOTAM (P33), which now shows its NOTAM text at the destination, as v1.15.0 does. On the
cards, against 0a501fa, that NOTAM is the only difference.

On the 56 packages, each airport in its own role, 300 NOTAM-airport results differ
from v1.15.0 with no weather given: R1 16, R2 23, R3 77, R4 184, none left over.
No runway line is lower; 22 General rows go from red to yellow, all navaids (R3).

See [the v1.16.0 specification](SPEC-NOTAM-Ruleset-UPD-20270101-v1.16.0.md) and
`test/rules/notam-bw01.test.js`. The PR holds the aggregate evidence.
