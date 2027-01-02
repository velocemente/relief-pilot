# NOTAM ruleset v1.16.0

**Tier 2 · 2 Jan 2027 · P-28 · BW01 PR 1 (built again: read once, then label) · Candidate for independent QA**

This revision incorporates [v1.15.0](../notam-rules/SPEC-NOTAM-Ruleset-UPD-20261228-v1.15.0.md)
and changes only the navaid and ILS lines (findings F-162, F-163, F-166, F-171).
The app keeps v1.15.0 until BW01 PR 2. The candidate is the standalone file
`notam-rules-v1.16.0.js` under the manifest key `notam-rules-next` (D90, D96).
It replaces the layer of the earlier candidate (velocemente/relief-pilot PR 126, not merged): the rules and
their words are the same; the reader is new (design RPT-NOTAM-BW01Design of 2 Jan 2027, with the nine
corrections of the rebuild prompt, which win where they differ).

## Contract

`evalNotams(notams, role, etaMin, acftProfile, flightDateISO, depMin, getWingspan, gpsFiled)`
keeps its arguments, schema 2 and its result shape. The weather stays outside the input.
Two optional fields are added, each present only when true:

| Field | Where | Meaning |
| --- | --- | --- |
| `followsWeather` | a row, and an issue whose summary is that row | The row is an R1 row: red here, yellow once `applyWeather` is given a green weather level. |
| `departureOnly` | an issue on an arrival card | The NOTAM is only about a departure (R4). It stays in `issues` with `rows: []`, level green, in no group and no list, so it gives the card no line and no colour. |

One export is added, after `evalNotams`:

`applyWeather(result, weatherLevel)` — `weatherLevel` is the airport's weather level.
With `'green'` it returns a new result in which every marked red row is yellow (its
text colour too), and each issue's level and summary, each group's `worst` and the
airport's `worst` are worked out again as `evalNotams` works them out. With any other
value (`'yellow'`, `'red'`, `'unknown'`, none) it returns the result itself. It never
changes its input. An app that does not call it shows the R1 rows red.

## Rules

| Rule | Behaviour |
| --- | --- |
| R1 (F-171) | An approach out follows the weather, at every role. ILS out, on test, on flight calibration or not to be used: `ILS RWY nn U/S`. Glide slope out: `ILS GS U/S RWY nn (LOC ONLY)`. Localizer out: `LOC U/S RWY nn`. CAT II/III not available and an ILS downgrade keep today's words, always as a line of their own. Any other approach not available, suspended or out: `<approach> RWY nn U/S`. **Fix round 1 (F-173):** every approach in a list of approaches not available, suspended or out, the verb before the list or after a list in brackets, gets its own line with its chart name, `<approach> RWY nn U/S`, also an ILS and a name that holds a category (`ILS CAT II X`, `ILS X CAT II`, `ILS W CAT I`); each half of a lettered pair (`ILS Z OR LOC Z`) is its own line, while an unlettered pair (`ILS OR LOC`, `ILS CAT II AND III OR LOC`) is one chart with one line (correction); a name with two categories (`ILS Z CAT II AND III`, `ILS Z CAT II/III`) counts like a name with one (correction); it replaces that approach's PROC CHANGE line. One such approach alone gives the same one line, and so does a lettered pair alone; never `CAT II/III N/A` or `ILS DOWNGRADED` for it. An ILS alone whose name holds two categories (`ILS Z CAT II AND III RWY nn NOT AVBL`) reports CAT II/III itself, like `ILS RWY nn CAT II/III NOT AVBL`: `… CAT II/III N/A`. Nothing more is claimed: no `ILS RWY nn U/S` and no `CAT II/III N/A` for it. A NOTAM that reports CAT II/III itself not available keeps `… CAT II/III N/A`; a list of missed approaches keeps `… — MISSED APCH CHANGE`; a changed approach, `NA EXCEPT FOR AIRCRAFT EQUIPPED …`, a SID or a STAR in a list gives no approach line. **Fix round 2:** only the category words inside a listed approach's own name are ignored; a CAT II/III line for another runway always stays, and `UNSERVICEABLE` and `OUT OF SERVICE` count like `U/S` for CAT II/III (`ILS RWY nn CAT III UNSERVICEABLE` reads `ILS RWY nn CAT II/III N/A`, alone or beside a listed approach) (F-174). **Fix round 3:** each sentence that reports CAT II/III not available has its line on the runway it names itself, before or after the category (`CAT III UNSERVICEABLE RWY 09` gives `ILS RWY 09 CAT II/III N/A`); only a sentence that names none takes the NOTAM's runway (F-174). The words before `PROCEDURES` say what is out, with the verb before the list or after it: `MISSED APPROACH` gives `<approach> RWY nn — MISSED APCH CHANGE`, yellow; `CIRCLING` gives the lines v1.15.0 gives the list (`PROC CHANGE`, yellow); `CAT II` or `CAT III` gives `ILS RWY nn CAT II/III N/A` for each runway, with the mark, and no `ILS RWY nn U/S`; only a list of approaches as such gives `<approach> RWY nn U/S` (F-175); `PRECISION`, `NON-PRECISION`, `STANDARD` or `STANDARD INSTRUMENT` before `APPROACH PROCEDURES` is a list of approaches (fix round 3, F-175). A list runs on over its own layout (correction to fix round 2): item numbers, letters and dashes (`1.`, `1)`, `A.`, `-`) do not end it, and neither does a period or `...` when the next sentence only names approaches with their runways; it ends at the first sentence that says something of its own (`ILS RWY nn CAT II/III NOT AVBL`, `RNP RWY nn AVBL`). The same for MISSED APPROACH, CIRCLING and CAT II/III lists, and for a list in brackets with the verb after it. An item number is never a runway (`RWY 25, 2. VOR RWY 07` gives no runway 02) and never hides a line of a real runway, in any spelling (`RWY 19/01 CLSD`, `RWYS 02 AND 20 CLSD`, `ILS 02 U/S`) (fix round 3, F-178); a number counts as an item number only in sequence (1, 2, 3 …), so `RWY 09, 27.` keeps runway 27. An unlettered pair with a category is one chart also on its own: `ILS CAT II AND III OR LOC RWY nn NOT AVBL` gives one line, and in a list no line for its parts either (fix round 3, F-177): `ILS CAT II AND III OR LOC RWY nn U/S`, with no `LOC … CAT II/III N/A` and no separate LOC line (F-177). These rows are red with `followsWeather`. Only the DME of an ILS out: one line `ILS DME U/S RWY nn`, yellow in any weather, none under General. PROC CHANGE, one minima line (LPV, SA CAT I, circling) and a marker stay yellow. A closed runway or airport, fire services, GPS out or lost at the destination and `NA, GPS NOT FILED` stay red in any weather, with no mark. |
| R2 (F-166) | The localizer, glide path or whole ILS out is an ILS outage, not a DME outage. A hyphen before U/S or CLSD reads like a space, for every NOTAM type: `RWY nn-CLSD` is a red closed runway; `TWY A-CLSD` and `PAPI RWY nn-U/S` keep their lines. A marker, DME or other part of an ILS, or a part of its coverage (below a height, beyond a distance, a sector), is not the whole ILS out. |
| R3 (F-162) | A VOR, DVOR, VOR/DME, DVOR/DME, VORTAC, DVORTAC, DME, TACAN or NDB out: `[name] <type> U/S`; on test, unreliable or not to be used: `[name] <type> DO NOT USE`. General, yellow, every role, any weather. The name is read in every form the packages have; `AZM` is not a name. **Fix round 2 (F-176, F-172; replaces the fix round 1 order):** the name is a. an ident in quotes or slashes, or given with its frequency or channel, read before the list of ordinary words (fix round 3, F-180: `VORTAC SUN 115.0MHZ U/S` gives `SUN`); b. else the ident after the type; c. else the ident before the type; d. else none (`VOR DO NOT USE`). One list of ordinary words is never an ident in b or c: helping verbs (`DO`, `HAS`, `HAD`, `CAN`, `WAS`, `NOW`, `WILL` …), places and equipment (`ENR`, `APT`, `TWR`, `RNG`, `ANT` …), work words (`WIP`, `EST` — an estimated end, never a time zone — `PERM`, `UFN`). A day or month word (`SUN`, `MAY` …) is no ident only when a date number stands beside it or the next word is `BE` (fix round 3, F-180: `SUN VOR/DME U/S` gives `SUN`; `VOR/DME MAY BE U/S` and `VOR U/S SUN 12 MAY` give none). An ident has at most 3 letters (or `I-XXX`): a 4-letter word before or after the type is not one, so `QUUX VOR/DME ZQX U/S` reads `ZQX VOR/DME U/S` (correction). A sector, a radial, a distance or a ground checkpoint is not the navaid out. GPS unreliable, degraded, jammed, interfered with or spoofed: `GPS/GNSS UNRELIABLE`, General, yellow. GPS out or lost: as v1.15.0. `DO NOT USE` on a PAPI, taxiway or runway: as v1.15.0. |
| R4 (F-163) | A SID needing GPS: under SIDs at the departure, `[SID name] DEPARTURE — RNAV WITH GPS REQUIRED`, one line per SID; without GPS filed, red `… — NA, GPS NOT FILED`; lost comm: `… — LOST COMM: RNAV WITH GPS REQUIRED`. ODP: `DEPARTURE PROC RWY nn — RNAV WITH GPS REQUIRED` per runway, or `DEPARTURE PROC — …` under General. Missed approach: `<approach> RWY nn — MISSED APCH CHANGE`; with a climb figure `…, CLIMB nnnFT/NM`, which replaces TKOF MIN, each runway its own figure. The navaid given as the reason gets no line. A departure-only NOTAM (SID, takeoff minimums, ODP) has no line on a destination or alternate card (`departureOnly`). **Rebuild (design § 6, correction 4, D-TBD-BW-26 narrowed):** a NOTAM is hidden on an arrival card only when the reader read a departure fact in it (a SID, the takeoff minimums, the obstacle departure procedure, with its state) and no other statement gives a line of its own; the departure's own lines (`TKOF MIN`, the SID, its GPS requirement) stay off the arrival card. A second fact after `AND` with its own subject and state shows on the arrival card; a SID and a second fact without a line of its own stays departure-only. The word `SID` with no departure read keeps the NOTAM text on every card, as v1.15.0 (P33). A navaid given as the reason of a departure fact has no line. At the departure, no NOTAM loses its last line. `RNAV 1` is not runway 01. |


## Read once, then label (§ 7b)

`_bwRead` reads a NOTAM in one pass, in the same way at the departure, the destination and every alternate, in
both formats (D88, D118):

1. R2 reading (`_bwNormalize`): a hyphen before `U/S` or `CLSD` reads like a space; `RNAV 1` is not runway 01.
2. The NOTAM's own text without its header lines (`_bwBody`).
3. Its statements (`_bwStatements`, design § 2): a sentence; a clause with a subject and a state of its own; a
   list with its items, the verb before or after them; numbered items with their heading; a chart title with its
   change (a title with no state joins the statement after it); a sentence that starts with its verb joins the one
   before; a reason and a condition belong to their statement. A separate sentence with no state that says something
   of its own (a prohibition, restriction, requirement or permission: `NO`, `NOT`, `ONLY`, `PPR` …, or the words of
   an arrival: `STAR`, `ARRIVAL`, `LANDING`, `FINAL`, `APPROACH`) joins the statement
   beside it only when it is about that statement (F-193): beside a departure, about the departure (departure words, or with no arrival words its climb,
   route or track, obstacles from the departure end, the equipment it needs, a chart reference or note, `ALL OTHER
   DATA REMAINS`); beside any other, naming a BW01 subject, a chart, a navaid's signal or only a runway. Any other
   such sentence stays in the rest, before or after the departure. A sentence that says nothing of its own (a
   place, a level band, a heading) stays with the statement beside it. Inside one sentence nothing changes
   (D-TBD-BW-26).
4. The facts of each statement (`_bwFacts`): what R1 to R4 label, with subject, runway and state. The state after
   `A AND B` is the state of both (design § 3: `ILS AND ALS RWY 27 U/S` gives the ILS out and the lights out).
5. Not sure (`_bwNotSure`, design § 4): the whole NOTAM keeps the v1.15.0 lines. On the 56 packages no NOTAM is not sure.
6. The rest (`_bwRest`): the statements without a fact, read as they are by the v1.15.0 rules; their lines, the
   NOTAM-text line included, stay beside the BW01 lines (Q1).
7. Another subject in a statement with a fact (correction 6): when v1.15.0 gives a line of another kind for the
   statement without the BW01 words, and that line names more than the runway, only the BW01 words are taken;
   else the whole statement (`ILS RWY 27 AND RVR U/S` gives the ILS out and no closed runway).
8. A closed runway or airport (correction 8): exactly the lines v1.15.0 gives for the statement read whole; none
   lost, none made from the text that is left.
9. The lines of the facts (`_bwLines`) and the merge: one line per subject, runway and state; the stronger colour
   wins. A line covers another only inside one statement (correction 2): a missed approach, GPS required or an
   approach out covers `PROC CHANGE` of its chart and runway given by its own chart title; between two statements
   there is one line only when subject, runway and state are the same.
10. The card (`_bwCardRows`, design § 6): a departure fact has no line on an arrival card; a NOTAM with nothing
    else is kept without a line (`departureOnly`).

A condition gives no line (correction 5). A NOTAM without a fact has the v1.15.0 lines of its text, in the words of
R1 to R4 (`_bwToday`). The word lists stand in one block at the head of § 7b, so that wordings can be added there.

## Traps

The subject decides: equipment out `FOR DEPARTURE PROC` keeps its line on every card.
An obstacle or crane NOTAM that mentions a SID or takeoff minimums is unchanged.
A NOTAM about a SID and a STAR, or one that also closes a runway, keeps its line
on the arrival card. A missed approach of `ILS Z CAT II AND III OR LOC Z` is a
missed approach. A real takeoff climb stays `TKOF MIN` at the departure. Runways of
an approach said to be not affected do not get its name. An unreadable date keeps
its flag and is shown (D27, D61), with the R1 mark. Different IDs are never merged (D43).
`TWY A-CLSD` and `PAPI RWY nn-U/S` keep their lines; `RWY nn-CLSD` is a closed runway, red.

## Known gaps

- A wording the 56 packages do not have is listed here, not read by a rule of its own (lean).
- A condition outside a chart NOTAM (`CIRCLING NOT AUTHORIZED WHEN PAPI RWY nn U/S` with no chart named) keeps the line v1.15.0 gives its subject.
- A SID chart title with an amendment followed only by a chart note shows the NOTAM text on the arrival card (as v1.15.0); so does a runway with its takeoff minimums (`RWYS 4L/R, NA-OBST`) or a transition of the SID (`QZUVE TRANSITION NA`) in a statement of its own beside a departure fact.
- A comma clause with advice (`…, RNAV EQUIPPED ACFT USE CAUTION`) beside a BW01 line keeps the NOTAM-text line (Q1).
- `RWY 09 AND ILS RWY 27 CLSD`: the ILS keeps the line v1.15.0 gives it (`ILS RWY 27 PROC CHANGE`); `CLSD` is not an R1 state.
- A STAR not available has no words of its own; the navaid line stays its only line.
- `MAY` before a verb other than `BE` (`VOR MAY BECOME U/S`) reads as an ident (F-180 as worded).
- `… MISSED APPROACH CHANGED, MINIMUM CLIMB GRADIENT nnn FT PER NM` without a colon reads `TKOF MIN` (as v1.15.0).
- With three facts, one of two facts of another kind can have no line where v1.15.0 shows it (`ILS RWY 27 U/S. AD CLSD AND RWY 27 PAPI U/S.`); v1.15.0 on those two alone loses it too (design § 9, conflict 2).
- An arrival clause inside the sentence of a departure (`SID … NOT AVBL, NO LANDINGS 2300-0500`) is read with the departure and hidden on the arrival card; inside one sentence nothing changes (D-TBD-BW-26).

## Verification

`test/rules/notam-bw01.test.js`, TC-199-140 … TC-199-168 taken over from PR 126 (TC-199-155 replaced: every line gone
or lower than v1.15.0 on the 56 packages is named by a rule; TC-199-165 widened with F-183, F-184, F-185, the shared
words of design § 3 and the corrections; TC-199-167 and 169 replaced by TC-199-190), TC-199-191 … 195 (corrections
8, 2 and 6, 4, 1, 3 and 5; F-193); `test/rules/notam-bw01-pairs-1.test.js` … `-4.test.js`, TC-199-190, the two-facts
test: every ordered pair of 56 statements, joined by a period, a comma and `AND`, and 4 arrival sentences without a
state word as separate sentences beside each statement in both orders and beside each other (F-193), at the
departure, the destination and an alternate, in both formats, GPS filed and not filed (3,080 pairs and 460 arrival
pairs, 116,400 results), expected the lines of each statement alone put together, and two readers broken on purpose
(only the first fact gives a line; a sentence with no state joins whatever it is about) that turn it red. A positive and a negative test per
rule at ORIG, DEST and an alternate, NavBlue and FlightKeys; R1 with the weather green, yellow, red, unknown and none.

## Integration boundary

BW01 PR 2 builds this module into the app and calls `applyWeather` with each airport's
weather level. Nothing in `src/`, `index.html` or the golden snapshots changes here.
