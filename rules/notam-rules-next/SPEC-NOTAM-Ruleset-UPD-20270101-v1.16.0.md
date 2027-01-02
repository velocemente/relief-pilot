# NOTAM ruleset v1.16.0

**Tier 2 · 1 Jan 2027 · P-28 · BW01 PR 1 · Candidate for independent QA**

This revision incorporates [v1.15.0](../notam-rules/SPEC-NOTAM-Ruleset-UPD-20261228-v1.15.0.md)
and changes only the navaid and ILS lines (findings F-162, F-163, F-166, F-171).
The app keeps v1.15.0 until BW01 PR 2. The candidate is the standalone file
`notam-rules-v1.16.0.js` under the manifest key `notam-rules-next` (D90, D96).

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
| R1 (F-171) | An approach out follows the weather, at every role. ILS out, on test, on flight calibration or not to be used: `ILS RWY nn U/S`. Glide slope out: `ILS GS U/S RWY nn (LOC ONLY)`. Localizer out: `LOC U/S RWY nn`. CAT II/III not available and an ILS downgrade keep today's words, always as a line of their own. Any other approach not available, suspended or out: `<approach> RWY nn U/S`. **Fix round 1 (F-173):** every approach in a list of approaches not available, suspended or out, the verb before the list or after a list in brackets, gets its own line with its chart name, `<approach> RWY nn U/S`, also an ILS and a name that holds a category (`ILS CAT II X`, `ILS X CAT II`, `ILS W CAT I`); each half of a lettered pair (`ILS Z OR LOC Z`) is its own line, while an unlettered pair (`ILS OR LOC`, `ILS CAT II AND III OR LOC`) is one chart with one line (correction); a name with two categories (`ILS Z CAT II AND III`, `ILS Z CAT II/III`) counts like a name with one (correction); it replaces that approach's PROC CHANGE line. One such approach alone gives the same one line, and so does a lettered pair alone; never `CAT II/III N/A` or `ILS DOWNGRADED` for it. An ILS alone whose name holds two categories (`ILS Z CAT II AND III RWY nn NOT AVBL`) reports CAT II/III itself, like `ILS RWY nn CAT II/III NOT AVBL`: `… CAT II/III N/A`. Nothing more is claimed: no `ILS RWY nn U/S` and no `CAT II/III N/A` for it. A NOTAM that reports CAT II/III itself not available keeps `… CAT II/III N/A`; a list of missed approaches keeps `… — MISSED APCH CHANGE`; a changed approach, `NA EXCEPT FOR AIRCRAFT EQUIPPED …`, a SID or a STAR in a list gives no approach line. **Fix round 2:** only the category words inside a listed approach's own name are ignored; a CAT II/III line for another runway always stays, and `UNSERVICEABLE` and `OUT OF SERVICE` count like `U/S` for CAT II/III (`ILS RWY nn CAT III UNSERVICEABLE` reads `ILS RWY nn CAT II/III N/A`, alone or beside a listed approach) (F-174). **Fix round 3:** each sentence that reports CAT II/III not available has its line on the runway it names itself, before or after the category (`CAT III UNSERVICEABLE RWY 09` gives `ILS RWY 09 CAT II/III N/A`); only a sentence that names none takes the NOTAM's runway (F-174). The words before `PROCEDURES` say what is out, with the verb before the list or after it: `MISSED APPROACH` gives `<approach> RWY nn — MISSED APCH CHANGE`, yellow; `CIRCLING` gives `PROC CHANGE`, yellow, as v1.15.0; `CAT II` or `CAT III` gives `ILS RWY nn CAT II/III N/A` for each runway, with the mark, and no `ILS RWY nn U/S`; only a list of approaches as such gives `<approach> RWY nn U/S` (F-175); `PRECISION`, `NON-PRECISION`, `STANDARD` or `STANDARD INSTRUMENT` before `APPROACH PROCEDURES` is a list of approaches (fix round 3, F-175). A list runs on over its own layout (correction to fix round 2): item numbers, letters and dashes (`1.`, `1)`, `A.`, `-`) do not end it, and neither does a period or `...` when the next sentence only names approaches with their runways; it ends at the first sentence that says something of its own (`ILS RWY nn CAT II/III NOT AVBL`, `RNP RWY nn AVBL`). The same for MISSED APPROACH, CIRCLING and CAT II/III lists, and for a list in brackets with the verb after it. An item number is never a runway (`RWY 25, 2. VOR RWY 07` gives no runway 02) and never hides a line of a real runway, in any spelling (`RWY 19/01 CLSD`, `RWYS 02 AND 20 CLSD`, `ILS 02 U/S`) (fix round 3, F-178); a number counts as an item number only in sequence (1, 2, 3 …), so `RWY 09, 27.` keeps runway 27. An unlettered pair with a category is one chart also on its own: `ILS CAT II AND III OR LOC RWY nn NOT AVBL` gives one line, and in a list no line for its parts either (fix round 3, F-177): `ILS CAT II AND III OR LOC RWY nn U/S`, with no `LOC … CAT II/III N/A` and no separate LOC line (F-177). These rows are red with `followsWeather`. Only the DME of an ILS out: one line `ILS DME U/S RWY nn`, yellow in any weather, none under General. PROC CHANGE, one minima line (LPV, SA CAT I, circling) and a marker stay yellow. A closed runway or airport, fire services, GPS out or lost at the destination and `NA, GPS NOT FILED` stay red in any weather, with no mark. |
| R2 (F-166) | The localizer, glide path or whole ILS out is an ILS outage, not a DME outage. A hyphen before U/S or CLSD reads like a space, for every NOTAM type: `RWY nn-CLSD` is a red closed runway; `TWY A-CLSD` and `PAPI RWY nn-U/S` keep their lines. A marker, DME or other part of an ILS, or a part of its coverage (below a height, beyond a distance, a sector), is not the whole ILS out. |
| R3 (F-162) | A VOR, DVOR, VOR/DME, DVOR/DME, VORTAC, DVORTAC, DME, TACAN or NDB out: `[name] <type> U/S`; on test, unreliable or not to be used: `[name] <type> DO NOT USE`. General, yellow, every role, any weather. The name is read in every form the packages have; `AZM` is not a name. **Fix round 2 (F-176, F-172; replaces the fix round 1 order):** the name is a. an ident in quotes or slashes, or given with its frequency or channel, read before the list of ordinary words (fix round 3, F-180: `VORTAC SUN 115.0MHZ U/S` gives `SUN`); b. else the ident after the type; c. else the ident before the type; d. else none (`VOR DO NOT USE`). One list of ordinary words is never an ident in b or c: helping verbs (`DO`, `HAS`, `HAD`, `CAN`, `WAS`, `NOW`, `WILL` …), places and equipment (`ENR`, `APT`, `TWR`, `RNG`, `ANT` …), work words (`WIP`, `EST` — an estimated end, never a time zone — `PERM`, `UFN`). A day or month word (`SUN`, `MAY` …) is no ident only when a date number stands beside it or the next word is `BE` (fix round 3, F-180: `SUN VOR/DME U/S` gives `SUN`; `VOR/DME MAY BE U/S` and `VOR U/S SUN 12 MAY` give none). An ident has at most 3 letters (or `I-XXX`): a 4-letter word before or after the type is not one, so `QUUX VOR/DME ZQX U/S` reads `ZQX VOR/DME U/S` (correction). A sector, a radial, a distance or a ground checkpoint is not the navaid out. GPS unreliable, degraded, jammed, interfered with or spoofed: `GPS/GNSS UNRELIABLE`, General, yellow. GPS out or lost: as v1.15.0. `DO NOT USE` on a PAPI, taxiway or runway: as v1.15.0. |
| R4 (F-163) | A SID needing GPS: under SIDs at the departure, `[SID name] DEPARTURE — RNAV WITH GPS REQUIRED`, one line per SID; without GPS filed, red `… — NA, GPS NOT FILED`; lost comm: `… — LOST COMM: RNAV WITH GPS REQUIRED`. ODP: `DEPARTURE PROC RWY nn — RNAV WITH GPS REQUIRED` per runway, or `DEPARTURE PROC — …` under General. Missed approach: `<approach> RWY nn — MISSED APCH CHANGE`; with a climb figure `…, CLIMB nnnFT/NM`, which replaces TKOF MIN, each runway its own figure. The navaid given as the reason gets no line. A departure-only NOTAM (SID, takeoff minimums, ODP) has no line on a destination or alternate card (`departureOnly`). **Correction to fix round 3 (F-182):** a NOTAM is departure-only only when every sentence (a clause after `;` counts as one) is about the departure. That means: the SID or takeoff minimums, its climb and route, the navaid, DME, GPS or RNAV equipment it needs, "all other data as published", or a runway with its takeoff minimums (`RWYS 4L/R, NA-OBST`). Chart and obstacle notes, and what says nothing of its own (a reference, an edition, a part marker, "… unchanged", the airport's name), count only in a sentence that reports no state of anything. A sentence that gives a line of its own that is not the departure's is never the departure's. A navaid out in a SID or takeoff minimums NOTAM is the departure's (D-TBD-BW-17). One SID or takeoff minimums sentence makes the NOTAM a departure NOTAM, in any place, except in an obstacle NOTAM (D67). Any other sentence keeps the NOTAM on the arrival card with that sentence's line, or the NOTAM text when it has none (`SID … NOT AVBL. FUEL NOT AVBL.`). The departure's own lines (`TKOF MIN`, the SID, its GPS requirement) stay off it. A heading of the briefing package printed after the NOTAM's last sentence is no part of it. At the departure, no NOTAM loses its last line. `RNAV 1` is not runway 01. |

## One sentence, its own line (fix round 3)

No sentence changes the line of another sentence. R1 to R4 change a sentence's own line as approved; a line
of one sentence is never deleted, replaced or recoloured because of another. `_bw01Rows` applies the rules to the
whole NOTAM, then reads each sentence on its own: a line the NOTAM gave that the rules removed, replaced or
recoloured although its own sentence keeps it, comes back as that sentence gives it. This covers every place
that removes a line, by runway, by label or by kind (F-178, F-179, F-181). So a runway closure, an ILS out or a
navaid out beside a list of approaches, or a MISSED, CIRCLING or CAT II list, keeps its line; the NOTAM-text line
goes only when every sentence has a line of its own.

A sentence is what ends in a period or `...`, with these together as one: a list with its items (either form);
a chart title and the change that follows it (`ILS OR LOC RWY 09, AMDT 2... MISSED APCH: …`); a sentence
that starts with its verb (`… ON MAINT. DO NOT USE`) or with `DUE TO` and the one before it. Numbered
statements outside a list of approaches are sentences of their own. In a procedure NOTAM (IAP, SID, ODP, STAR),
a navaid out is the reason and has no line (R4, as approved). A navaid line that another sentence only names
(`DME U/S` beside `ZQX DME U/S`) is the same line. A line never comes back lower than the NOTAM first gave it.

## Traps

The subject decides: equipment out `FOR DEPARTURE PROC` keeps its line on every card.
An obstacle or crane NOTAM that mentions a SID or takeoff minimums is unchanged.
A NOTAM about a SID and a STAR, or one that also closes a runway, keeps its line
on the arrival card. A missed approach of `ILS Z CAT II AND III OR LOC Z` is a
missed approach. A real takeoff climb stays `TKOF MIN` at the departure. Runways of
an approach said to be not affected do not get its name. An unreadable date keeps
its flag and is shown (D27, D61), with the R1 mark. Different IDs are never merged (D43).

## Structure

`_classifyRows` runs the v1.15.0 classifier (`_classifyRowsV15`) on the text as R2
reads it (`_bwNormalize`), then `_bw01Rows` (§ 7b) applies R1 to R4 to its rows (`_bw01Pass`), for the
whole NOTAM and for each sentence (`_bwSentences`), and keeps each sentence's own lines. The
departure-only branch is in `evalNotams` (`_bwDepartureParts`, `_bwArrivalRows`). `applyWeather` is § 10b. NavBlue and
FlightKeys take the same path (D88, D118); no parser changes.

## Known gaps

- A sector limitation that v1.15.0 already showed as a navaid out keeps its line, now named.
- A STAR not available has no words of its own; the navaid line stays its only line.
- `I-XXX DME` in an approach NOTAM is read as a reason and gets no line.
- An approach `AVBL` in a NOTAM that also suspends others reads `U/S` (red, as v1.15.0).
- A line a sentence gives on its own that v1.15.0 does not show in the whole NOTAM either is not added (as v1.15.0).
- In a procedure NOTAM (IAP, SID, ODP, STAR), a navaid out in a sentence of its own is read as the reason and has no line.
- A sentence about something else that carries a departure word (`SID`, `CLIMB`, a navaid) and gives no line of its own (only the NOTAM text) is read as the departure's. If every other sentence is the departure's too, the NOTAM is departure-only.
- A SID or takeoff minimums NOTAM that every sentence counts as the departure's, but that names an ILS out, a closed runway or an approach (kept by the checks as before), keeps its departure lines on the arrival card, as 0a501fa.
- `MAY` before a verb other than `BE` (`VOR MAY BECOME U/S`) reads as an ident (F-180 as worded).
- A navaid that `HAS FAILED` or `HAD FAILED` gets no navaid line at the departure (as v1.15.0).
- `… MISSED APPROACH CHANGED, MINIMUM CLIMB GRADIENT nnn FT PER NM` without a colon reads `TKOF MIN` (as v1.15.0).

## Verification

`test/rules/notam-bw01.test.js`, TC-199-140 … TC-199-169 (fix round 1: TC-199-157 … 161; its correction: TC-199-162 … 164; fix round 2: TC-199-165 … 166, one table of every wording of both QA reports and the prompts, with its correction's list layouts and a negative for each way a list ends; fix round 3: TC-199-167, each kind of list with 31 other sentences in both orders, and TC-199-168, the points by name with their negatives; correction: TC-199-169, a SID, a SID with a reason and the takeoff minimums with 37 other sentences in both orders at the destination and an alternate, and real departure wordings that stay departure-only): a positive and a negative test
per rule at ORIG, DEST and an alternate, NavBlue and FlightKeys; R1 with the weather
green, yellow, red, unknown and none; the traps; `applyWeather`; and the 56 packages
in their own roles against v1.15.0 (TC-199-155, fails when the fixtures are missing).

## Integration boundary

BW01 PR 2 builds this module into the app and calls `applyWeather` with each airport's
weather level. Nothing in `src/`, `index.html` or the golden snapshots changes here.
