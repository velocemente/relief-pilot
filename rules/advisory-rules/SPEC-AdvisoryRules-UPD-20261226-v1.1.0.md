# SPEC-AdvisoryRules

**Version:** v1.1.0 (adds `evaluateAlerts()` and the alert table; not built into the app until its integration PR, D90) | **Status:** UPD | **Date:** 2026-12-26 (item 5 PR 2, OFP Alerts rework, module PR; Exec E-27 and the Exec's alert table v1.1; base v1.0.0)
**Owner:** Engineering | **Approver:** Exec
**Tier:** 2 — Platform Architecture
**Module file:** `rules/advisory-rules-next/advisory-rules-v1.1.0.js` (manifest key `advisory-rules-next`, SHA-256 in `rules/manifest.json`; declared not built in in `test/lib/not-built-in.js`, D90, D96). The built-in v1.0.0 stays in `rules/advisory-rules/` with its SPEC until the integration PR (item 5 PR 3)
**Architecture:** ADR-005 §2.1, §2.2 (a shared rules engine, D88); input: the OFP contract 2.7 (`docs/ADR-005-AppendixB-Addendum8-NEW-20261226-v1.0.md`); the result of `evaluateAdvisories()`: `docs/ADR-005-AppendixB-Addendum6-NEW-20261122-v1.0.md`
**Source of the alerts:** the Exec's table `RPT-OFP-5AlertsReworkFinalTable-UPD-20261226-v1.1` (build folder); §7.2 is its copy in the repo
**Ledger:** `rules/advisory-rules/RPT-AdvisoryRules-RevisionLedger-UPD-20261226-v1.1.md` (one ledger for the module; A-02 is this version)
**Supersedes:** SPEC v1.0.0 (kept while v1.0.0 is built in). v1.1.0 adds §7 and changes §1, §2 and §8 … §10; §3 … §6 are v1.0.0's text, unchanged

---

## 1. What this module is

The shared interpretation of what an OFP prints about **volcanic ash** and **RAIM**, and, since v1.1.0, **the OFP Alerts list**: what is an alert, its group, its order and its text (D88: the format parsers only extract and normalise; the same content gives the same result whatever the format). It has two independent entry points, both called with the format parser's result:

- `evaluateAdvisories(ofp)` (v1.0.0, §3 … §6). It decides: whether the crew gets an OFP Alerts WARN for volcanic ash (D116, O-169, O-170, O-177, O-178); whether a RAIM remark needs crew attention (D115, O-171); which FIR NOTAMs and hazards carry volcanic content (O-180); and whether the OFP Remarks group opens for these reasons (O-179). It shows nothing: the display is the integration PR (O-179, O-180: the display opens the groups; O-171: the RAIM note in the Preflight NOTES section below DDG). It does **not** decide the 1.10.0 open conditions of the OFP Remarks group (Dispatch contact short form, security message: the display keeps them, O-181) or the Dispatch contact (D131, stays in ofp-flightkeys, O-173 addition).
- `evaluateAlerts(ofp, options)` (v1.1.0, §7). It returns the finished list. The app only draws it (item 5 PR 3).

Module standard: one standalone file, dual context (Node `module.exports`; browser global `AdvisoryRules`), no window, DOM, storage, clock, app state or network (TC-199-091); `validateSchema()`; the input is never changed (TC-199-104).

## 2. API

| Export | Meaning |
| :--- | :--- |
| `evaluateAdvisories(ofp)` | → `{ volcanicAsh, raim, volcanicFir, openOfpRemarks, findings }` (§3 … §6); `null` when `ofp` is not an object. Unchanged from v1.0.0, its findings included |
| `evaluateAlerts(ofp, options?)` | v1.1.0 → `{ alerts, otherRemarks }` (§7); `null` when `ofp` is not an object |
| `ALERT_TABLE` | v1.1.0: the Exec's table as frozen data, `{ row, keys, group, order, lines }` per row, in display order, then the rows that are not shown (`group` and `order` `null`, `lines` `[]`) (§7.2) |
| `DISPATCH_CONTACT_TEXT` | v1.1.0: the text of the Dispatch contact row in OFP Remarks, by category: `REQUIRED` `CONTACT DISPATCH`, `SUGGESTION` `CONTACT DISPATCH WITH ANY QUESTIONS` (Q113, Q116) |
| `remarkPolarity(text)`, `namesVolcano(text, volcano)`, `isRaimPassed(text)`, `vaTerms(text)`, `vaSigmetCount(text)` | as v1.0.0 (§3 … §5) |
| `VA_TERMS`, `VA_NEGATIVE_FORMS`, `RAIM_PASSED_FORMS`, `VA_WARN`, `FINDING_CODES` | as v1.0.0: the closed lists, and the texts and codes of `evaluateAdvisories()` |
| `RULESET_TYPE` `'advisory-rules'`, `RULESET_VERSION` `'1.1.0'`, `SCHEMA_VERSION` 1, `RULESET_SOURCE`, `validateSchema()` | identity; `validateSchema()` also checks every text of the table (§7.7) |

## 3. Volcanic ash (O-169, O-170, O-177, O-178; D116)

### 3.1 The VA term list (closed; O-177, O-180)

One list, used for the OFP remarks, the FIR NOTAMs and the hazards. Whole words; line breaks and runs of spaces read as one space.

| Term | Rule |
| :--- | :--- |
| `VA` | capitals only (`va` in mixed-case text is not the term) |
| `VOLCANO`, `VOLCANOES` | any case |
| `VOLCANIC` | any case |
| `ASH` | any case (so `NO ASH CLOUD IS PRODUCED` carries it) |
| `ASHTAM` | any case |
| `ERUPTION`, `ERUPTIONS` | any case |
| `VAAC` | any case |

Not terms (negatives, TC-181-005): `AVAIL`, `NOVA`, `EVAC`, `CASH`, `WASH`, `VAAC2`, lower-case `va`. A term may be added later (safe); none is taken out to quiet an item.

### 3.2 VA remarks and the negative list (O-177)

A **VA remark** is an `ofpRemarks[]` record of **any category** that carries a VA term — RAIM records, the dispatcher line, the boilerplate and the CDC attestation included (QA F-02, fix round 1: the O-171 RAIM hide is for RAIM output only and never hides volcanic ash content; a VA line taken as the continuation of an outage remark, or a VA remark that names RAIM, is read). Every line of the record counts, so a VA line joined to a neighbouring paragraph (D63a) is still found.

The **closed negative list** — the form seen in the corpus (L14):

| Negative form |
| :--- |
| `NO VA ACTIVITY AFFECTING FLIGHT` |

A VA remark is **NEGATIVE** when, after every negative form in it is taken out (whole words, line breaks as spaces, a full stop after it allowed), **no VA term is left**; otherwise it is **POSITIVE**. So `NO VA ACTIVITY AFFECTING FLIGHT` printed alone, wrapped over two lines or joined to a PCF line is negative; any other wording — `NO VA ACTIVITY AFFECTING THIS FLIGHT` included — is positive (safe side: a form not on the list raises the WARN; adding a form later is safe, adding unseen forms could hide).

### 3.3 Advisory and link (O-169)

An **advisory** is the Volcanic Ash Advisories page with an actual advisory listed: `volcanicAsh.state` `'ADVISORY'` (ofp-flightkeys v1.1.0). `NONE`, `UNREADABLE` and a missing page (`null`) are no advisory. An advisory is **linked** to a **positive** VA remark that **names its volcano** (`advisories[].volcano`): whole words, any case, line breaks read as spaces (`GREAT` / `SITKIN` over a line break is linked). A remark naming another volcano is not linked. An UNREADABLE page links nothing.

### 3.4 Results and WARNs (D116, O-170, O-177, O-178)

| Case | Result |
| :--- | :--- |
| Advisory with a linked positive remark | **WARN** `VA-ADVISORY-REMARK`: `VOLCANIC ASH ADVISORY FOR THIS FLIGHT – SEE OFP REMARKS AND THE VA PAGE ON THE OFP TAB` (D116; `noted` true) |
| Advisory with no linked remark (real case L02) | **nothing** (O-170, Exec-decided hide) |
| Positive VA remark not linked to an advisory — no page, NONE page, UNREADABLE page, an advisory of another volcano | **WARN** `VA-REMARK-ROUTING`: `VOLCANIC ASH ROUTING IN OFP REMARKS – CHECK ROUTE` (O-177; `routing` true) |
| UNREADABLE page, no positive remark | nothing (as O-170) |
| Only negative remarks (with or without an advisory) | nothing |

Each WARN at most once per flight, ADVISORY first; both can appear (one linked and one unlinked positive remark). The texts are exact (O-178, D79: capitals, en dash U+2013, no full stop), carry no internal reference (D103) and no version (D99); `validateSchema()` refuses a text that breaks the style (TC-181-003, 004). Finding shape: `{ level: 'WARN', field: 'volcanicAsh', code, message }`, appended by the app to OFP Alerts at integration.

`volcanicAsh` result: `{ state, page, advisories[] { index, volcano, vaac, number, remarks[] (linked remark indexes) }, remarks[] { index, text, page, line, polarity, terms, advisories[] }, noted, routing }`.

## 4. RAIM (O-171, D115)

The **RAIM remarks** are the `ofpRemarks[]` records of category `raim` (ofp-flightkeys v1.1.0, O-172: a remark whose first line names RAIM and that matches no other category; continuation lines kept) **and** the remarks of another category flagged `raim: true` (QA F-01: a CAT II/III, security, PCF, extra fuel, route … remark naming RAIM keeps its own category and field; the engine counts it as a RAIM remark too). The **closed PASSED list** (the two forms seen in both corpora):

| PASSED form (the whole record, trimmed) |
| :--- |
| `RAIM VALIDATION PASSED` |
| `RAIM VALIDATION FOR ETOPS ALTN <ICAO> PASSED` |

- **Any PASSED form printed → no RAIM output for the flight** (`attention` `[]`), even if another RAIM remark is printed too (O-171, Exec-decided hide). It suppresses **only** the RAIM attention output: it never removes or hides a remark, a field, a display or the volcanic ash result (§3) (QA F-01, F-02).
- **No PASSED form + any other RAIM remark** (an outage, a `no outages` wording, `FAILED`, unreadable, an unknown form) → one **attention record per remark**, `{ text (as printed, every line), page, line }` (D115: crew attention).
- **Never an OFP Alerts line** for RAIM (O-171): the display shows the record in the Preflight NOTES section below DDG.
- The ETOPS-alternate form is not linked to the alternate (O-176 c). RAIM inside NOTAM text never reaches the remarks (O-172).

`raim` result: `{ passed, records[] { index, text, page, line, passed }, attention[] }`.

## 5. Volcanic FIR items (O-180)

A FIR NOTAM item (`firNotams[].items[]`, ASHTAM included, a Company item listed with the FIR too) or a hazard block (`hazards[]`) whose text carries a term of §3.1 is **flagged** — "no ash cloud" items too (O-180: L06). No WARN: the display opens their existing groups by default (display PR). Result `volcanicFir`: `{ notams[] { fir, name, block, item, id, origin, terms }, hazards[] { fir, name, index, vaSigmets, terms }, notamFirs[], hazardFirs[] }` (the FIR codes, unique, in printed order). `vaSigmets`: the SIGMET products of the block (`<id> SIGMET <n> VALID …` up to the next product — SIGMET, AIRMET `<id> WA <ddhhmm>`, TWC) that carry a VA term (information; the flag is the block).

## 6. The OFP Remarks group flag (O-179)

`openOfpRemarks` = a **positive** VA remark is present **or** a RAIM **attention** record is present. The display opens the OFP Remarks group by default when this flag or one of the 1.10.0 conditions holds (O-181).

## 7. The OFP Alerts list (v1.1.0)

### 7.1 Input and result

`evaluateAlerts(ofp, options)`:

- `ofp`: the parser's result (contract 2.7). It reads `findings` (`level`, `code`, `about`, `message`), `volcanicAsh`, `ofpRemarks`, `dispatchContact`, `airportData[…].remarks`, `origIcao`, `destIcao`, `altData`, `natMessages`, `natTrack`, `filedNatTracks` and `routeFirs`. A missing fact reads as empty, a missing `about` as `{}`.
- `options.findings`: the NAT findings of the track messages the parser did not choose, as the app holds them. They are read like `ofp.findings`, with one exception: they never decide row 7 (§7.5), which is about the chosen message.

| Result | Content |
| :--- | :--- |
| `alerts` | the finished list in display order: `{ code, group, order, lines, about }` |
| · `code` | the key of the finding, or this module's key for a row that comes from a rule; `null` for a WARN with no key |
| · `group`, `order` | `ACTION` or `CHECK`; the order in the group. `CHECK` 999: a finding shown in its own words (§7.3) |
| · `lines` | one or two texts: line 1, and the action when the table has one |
| · `about` | as the parser gives it, or the values the rule used; `{}` when the text needs none. Two lists are compared by `code` and `about` |
| `otherRemarks` | the indexes in `ofpRemarks` of the records row 65 is about |

The lines hold values printed in the OFP. The display must escape them (`CLAUDE.md` rule 2).

### 7.2 The table

The copy of the Exec's table v1.1. The test compares it with `ALERT_TABLE`, text by text (TC-199-093). "Rule 6" marks a safety-critical field. A value printed between `<` and `>` is filled from `about`, in the order of the last column.

| Row | Code | Group | Order | Subject | Line 1 | Line 2 (action) | Values, in the order of the text |
| ---: | :--- | :--- | ---: | :--- | :--- | :--- | :--- |
| 1 | `TKOF-ALTERNATE-MISSING` | ACTION | 1 | Take-off alternate required (rule 6) | `TO ALT REQUIRED PER COMPANY REMARKS` | — | — |
| 54 | `DISPATCH-CONTACT-REQUIRED` | ACTION | 2 | Contact Dispatch required | `REVIEW OFP REMARKS` | `CONTACT DISPATCH` | — |
| 4 | `VA-ADVISORY-REMARK` | ACTION | 3 | Volcanic ash, advisory and OFP remark | `VOLCANIC ASH ADVISORY FOR THIS FLIGHT` | `SEE OFP REMARKS AND THE VA PAGE ON THE OFP TAB` | — |
| 55 | `VA-ADVISORY-NO-REMARK` | ACTION | 4 | Volcanic ash advisory with no OFP remark | `VOLCANIC ASH ADVISORY FOR THIS FLIGHT` | `SEE THE VA PAGE ON THE OFP TAB` | — |
| 5 | `VA-REMARK-ROUTING` | ACTION | 5 | Volcanic ash, OFP remark only | `VOLCANIC ASH ROUTING IN OFP REMARKS` | `CHECK ROUTE` | — |
| 56 | `ROUTE-INSTRUCTION` | ACTION | 6 | Route instruction in a remark | `ROUTE INSTRUCTION IN OFP REMARKS` | `SEE OFP REMARKS` | — |
| 6 | `NAT-FILED-DIFFERS` | ACTION | 7 | Filed NAT track differs inside the OFP | `FILED NAT TRACK DIFFERS: OFP ROUTE <x>, FLIGHT PLAN <y>` | — | `ofp`, `fpl` |
| 7 | `NAT-FILED-NOT-IN-MESSAGE` | ACTION | 8 | Filed NAT track not in the track message | `FILED NAT <x> NOT IN TRACK MESSAGE TMI <TMI> (<EAST or WEST>)` | — | `filed`, `tmi`, `direction` |
| 57 | `NAT-FILED-NO-MESSAGE` | ACTION | 9 | Filed on a NAT track, no track message | `FILED NAT <x>, NO TRACK MESSAGE IN PACKAGE` | — | `filed` |
| 58 | `NAT-FILED-NOT-SHOWN` | ACTION | 10 | Filed on a NAT track, NAT card not shown | `FILED NAT <x>, TRACKS NOT SHOWN ON ENROUTE CARD` | `VERIFY IN OFP` | `filed` |
| 59 | `NAT-NO-MESSAGE` | ACTION | 11 | NAT random route, no track message at all | `NO NAT TRACK MESSAGE IN PACKAGE` | `CONTACT DISPATCH` | — |
| 60 | `STATION-RESTRICTION` | ACTION | 12 | Station restriction that needs action | `STATION RESTRICTION AT <airport>` | `SEE COMPANY REMARKS` | `airport` |
| 8 | `OFP-PAGES-UNREAD` | CHECK | 1 | OFP pages missing or not readable (rule 6) | `OFP PAGES MISSING OR NOT READ` | `READ THE OFP ON THE OFP TAB` | — |
| 10 | `REVISION-UNCERTAIN` | CHECK | 2 | Release number not certain | `REVISION NUMBER NOT CERTAIN` | — | — |
| 11 | `FLIGHT-NUMBER-UNCERTAIN` | CHECK | 3 | Flight number not certain | `FLIGHT NUMBER/CALLSIGN NOT CERTAIN` | — | — |
| 12 | `FPL-UNREAD` | CHECK | 4 | Flight plan block not read | `ICAO FLIGHT PLAN NOT READ` | `VERIFY AIRCRAFT TYPE AND DATE` | — |
| 13 | `AIRCRAFT-TYPE-UNKNOWN` | CHECK | 5 | Aircraft type not read or not known | `AIRCRAFT TYPE NOT KNOWN` | `CHECK WHICH STATION RESTRICTIONS APPLY` | — |
| 14 | `WEIGHT-UNIT-ASSUMED` | CHECK | 6 | Weight unit assumed (rule 6) | `WEIGHT UNIT NOT READ, KG ASSUMED` | `CHECK THE OFP` | — |
| 15 | `FLIGHT-DATE-DIFFERS` | CHECK | 7 | Two flight dates differ | `FLIGHT DATE DIFFERS: OFP HEADER AND FLIGHT PLAN` | `CHECK THE DATE` | — |
| 43 | `FLIGHT-DATE-UNREAD` | CHECK | 8 | No flight date | `VERIFY OPERATING DATE` | — | — |
| 16 | `PAGE-ONE-ITEM-UNREAD` | CHECK | 9 | Departure, destination or OUT/IN time not read | `<DEPARTURE, DESTINATION, ALTERNATE, OUT or IN> NOT READ` | `CHECK OFP PAGE 1` | `item` |
| 16b | `PAGE-ONE-ITEM-UNREAD` | CHECK | 9 | Alternate time not read | `ALTERNATE TIME FOR <airport> NOT READ` | `CHECK OFP PAGE 1` | `airport` |
| 17 | `FUEL-ROW-UNREAD` | CHECK | 10 | Fuel row not read (rule 6) | `<FUEL ROW> FUEL NOT READ` | `CHECK OFP PAGE 1` | `row` |
| 18 | `WEIGHT-ROW-UNREAD` | CHECK | 11 | Weight row not read | `<WEIGHT ROW> NOT READ` | `CHECK OFP PAGE 1` | `row` |
| 19 | `REMARKS-UNREAD` | CHECK | 12 | OFP Remarks not read (rule 6) | `OFP REMARKS NOT FULLY READ` | `READ THE REMARKS ON THE OFP TAB` | — |
| 61 | `SLOT-UNREAD` | CHECK | 13 | Slot or wheels-up time not read | `SLOT OR WHEELS UP TIME IN OFP REMARKS NOT READ` | `VERIFY OFP` | — |
| 20 | `CAT-REMARK-UNREAD` | CHECK | 14 | CAT II/III line not read (rule 6) | `CAT II/III REMARK FOR <airport> NOT READ` | `READ THE REMARKS ON THE OFP TAB` | `airport` |
| 62 | `EXEMPTION-UNREAD` | CHECK | 15 | DOT exemption not read | `DOT EXEMPTION IN OFP REMARKS NOT READ` | `VERIFY OFP` | — |
| 21 | `ETOPS-ENTRY-UNCERTAIN` | CHECK | 16 | ETOPS entry not certain (rule 6) | `ETOPS ENTRY NOT CERTAIN` | `CHECK OFP PAGE 1 AND THE NAV LOG` | — |
| 22 | `ETOPS-EXIT-OR-RULE-UNREAD` | CHECK | 17 | ETOPS exit or rule time not read (rule 6) | `ETOPS <EXIT or RULE TIME> NOT READ` | `CHECK THE OFP` | `item` |
| 23 | `ETP-TIME-UNREAD` | CHECK | 18 | ETP time not read | `<ETP> TIME NOT READ` | `CHECK THE NAV LOG` | `etp` |
| 24 | `ETOPS-ALTERNATE-WINDOW-UNREAD` | CHECK | 19 | ETOPS alternate weather window not read (rule 6) | `WEATHER WINDOW FOR ETOPS ALTERNATE <airport> NOT READ` | `CHECK THE OFP` | `airport` |
| 25 | `POR-UNCERTAIN` | CHECK | 20 | POR not certain | `POR NOT CERTAIN` | `CHECK OFP PAGE 1 AND THE NAV LOG` | — |
| 26 | `NAV-LOG-UNREAD` | CHECK | 21 | Nav log or top of climb not read | `NAV LOG NOT FULLY READ` | `CHECK ENROUTE AND REST TIMES` | — |
| 27 | `BRIEFING-UNREAD` | CHECK | 22 | Airport NOTAMs and weather not read (rule 6) | `NOTAMS OR WEATHER NOT READ` | `READ THE BRIEFING ON THE OFP TAB` | — |
| 28 | `BRIEFING-PAGES-UNREAD` | CHECK | 23 | Briefing pages not read (rule 6) | `BRIEFING PAGES NOT READ (PDF PAGE <n>)` | — | `page` |
| 45 | `PAGE-MARGIN-LINE` | CHECK | 24 | Extra line in a page margin | `REVIEW PDF P<n>` | — | `page` |
| 29 | `AIRPORT-WEATHER-MISSING` | CHECK | 25 | No weather or no briefing for an airport (rule 6) | `NO WEATHER FOR <airport> IN THE BRIEFING` | `CHECK WITH DISPATCH` | `airport` |
| 63 | `AIRPORT-NOTAMS-MISSING` | CHECK | 26 | No NOTAM block for an airport of the flight | `NO NOTAMS FOR <airport>` | `REVIEW OFP` | `airport` |
| 46 | `AIRPORT-BLOCK-TWICE` | CHECK | 27 | Two briefing blocks for one airport | `<airport> LISTED TWICE IN OFP` | — | `airport` |
| 30 | `NOTAMS-NOT-CUT` | CHECK | 28 | Airport or Company NOTAMs not cut cleanly (rule 6) | `NOTAMS FOR <airport> NOT READ` | `REFER TO OFP` | `airport` |
| 30b | `NOTAMS-NOT-CUT` | CHECK | 28 | FIR NOTAMs not cut cleanly (rule 6) | `NOTAMS FOR FIR <code> NOT READ` | `REFER TO OFP` | `fir` |
| 30c | `NOTAMS-NOT-CUT` | CHECK | 28 | Company NOTAMs not cut cleanly (rule 6) | `COMPANY NOTAMS NOT READ` | `REFER TO OFP` | — |
| 47 | `FIR-NOTAMS-KEPT-TWICE` | CHECK | 29 | FIR NOTAMs kept twice | `<n> FIR NOTAM(S) PRINTED UNDER MORE THAN ONE FIR BLOCK, BUT NO FIR OF THE OFP WAS READ` | — | `count` |
| 31 | `WEATHER-LINES-UNPLACED` | CHECK | 30 | Weather lines not placed (rule 6) | `WEATHER FOR <airport> NOT FULLY READ` | `REFER TO OFP` | `airport` |
| 32 | `EWINS-MORE-THAN-ONE` | CHECK | 31 | More than one E-WINS forecast (rule 6) | `MORE THAN ONE E-WINS FORECAST FOR <airport>` | `CHECK WHICH APPLIES` | `airport` |
| 33 | `CURFEW-UNCERTAIN` | CHECK | 32 | Curfew not certain (rule 6) | `CURFEW AT <airport> NOT CERTAIN, ALL WINDOWS SHOWN` | — | `airport` |
| 34 | `CURFEW-UNREAD` | CHECK | 33 | Curfew item with no window (rule 6) | `CURFEW AT <airport> NOT READ` | `READ THE COMPANY NOTAM ON THE OFP TAB` | `airport` |
| 64 | `VA-PAGE-UNREAD` | CHECK | 34 | Volcanic ash page not readable | `VOLCANIC ASH PAGE NOT READ` | `READ THE VA PAGE ON THE OFP TAB` | — |
| 35 | `NAT-MESSAGE-UNREAD` `NAT-NO-TRACKS` `NAT-TRACK-UNREADABLE` `NAT-WAYPOINT-UNREAD` `NAT-TRACK-DUPLICATE` `NAT-MULTI-MESSAGE` | CHECK | 35 | NAT track message not fully read | `NAT TRACK MESSAGE NOT FULLY READ` | `USE THE MESSAGE ON THE OFP TAB` | — |
| 36 | `NAT-VALIDITY-UNREADABLE` | CHECK | 36 | NAT validity line not read | `REVIEW NAT MESSAGE IN OFP` | — | — |
| 48 | `NAT-OTHER-DIRECTION-ONLY` | CHECK | 37 | NAT message for the other direction only | `ONLY THE <EAST or WEST> NAT TRACK MESSAGE (TMI <TMI>); NONE FOR THIS <EAST or WEST>BOUND FLIGHT` | — | `printed`, `tmi`, `flight` |
| 49 | `NAT-MESSAGE-TWICE` | CHECK | 38 | Same NAT message printed twice | `NAT MESSAGE TMI <TMI> PRINTED <n> TIMES WITH THE SAME DIRECTION AND VALIDITY` | — | `tmi`, `count` |
| 37 | `MEL-LIST-UNREAD` | CHECK | 39 | MEL/CDL items not fully read | `MEL/CDL ITEMS NOT FULLY READ` | `REVIEW OFP` | — |
| 50 | `MEL-NOTE-LAYOUT` | CHECK | 40 | Exact MEL note layout | `VERIFY <MEL item>` | — | `item` |
| 38 | `PERMIT-LIST-UNREAD` | CHECK | 41 | Permit list not fully read | `PERMIT LIST NOT FULLY READ` | `VERIFY ON THE OFP` | — |
| 39 | `CREW-LIST-UNREAD` | CHECK | 42 | Crew list not fully read (rule 6) | `VERIFY OPERATING CREW COUNT` | — | — |
| 40 | `LANDING-EXPIRY-UNREAD` | CHECK | 43 | Take-off/landing expiry not read (rule 6) | `VERIFY CREW TAKEOFF AND LANDING EXPIRY` | — | — |
| 41 | `PERFORMANCE-REPORT-INCOMPLETE` | CHECK | 44 | Take-off and landing report incomplete | `TAKEOFF AND LANDING REPORT INCOMPLETE` | `VERIFY ON OFP` | — |
| 65 | `OTHER-REMARK` | CHECK | 45 | Remark the app does not recognise | `OTHER REMARK IN THE OFP` | `SEE OFP REMARKS` | — |
| 2 | `EXEMPTION-ALTERNATE-NOT-STATED` | Not shown | — | DOT exemption without "alternate required" (rule 6) | — | — | — |
| 3 | `PERMIT-MISSING` | Not shown | — | Permit missing | — | — | — |
| 9 | `OFP-COPIES-DIFFER` | Not shown | — | Two copies of the release differ (rule 6) | — | — | — |
| 42 | `WAKE-UNREAD` | Not shown | — | Wake category not read | — | — | — |
| 44 | `SPECIAL-QUALIFICATION-DIFFERS` | Not shown | — | Special qualification mark | — | — | — |
| 51 | `NAT-RANDOM-ROUTE` | Not shown | — | No filed NAT track letter | — | — | — |
| 52 | `NAT-REMARKS-DIRECTION` | Not shown | — | NAT remarks under the flight direction | — | — | — |
| 53 | `NAT-FILED-IGNORED` | Not shown | — | Filed letter ignored | — | — | — |

60 rows are shown, 8 are not. The keys are the 49 of `ofp-flightkeys` v1.3.0, the 10 of `nat-rules` v1.2.0 and 11 of this module for the rows that come from a rule. A key a later parser adds without a row fails the test; until then the alert is shown in its own words.

Rows that share a key: row 16b when `about.item` is `ALTERNATE TIME`, else 16. Row 30 when `about` names an `airport`, 30b when it names a `fir`, 30c (Company NOTAMs) when it names neither. A route that names no letter reads `NONE` in row 6. A TMI or direction that is not read prints as `?`, as the parser gives it.

### 7.3 Nothing is lost (E-27, condition 3)

Shown last under `CHECK`, in the words of the finding, as given:
- a WARN with no key, or with a key the table does not have;
- a finding the table lists, when `about` lacks a value its text needs.

An INFO is shown only when the table lists its key (row 36). A key marked "Not shown" gives nothing.

### 7.4 Order and repeats

By group, `ACTION` first, then the table's order. The same row for several airports: departure, destination, the alternates as `altData` lists them, then the rest as given. Two alerts with the same lines are one: the first stays.

### 7.5 Volcanic ash and NAT

**Volcanic ash.** A remark counts when `remarkPolarity()` reads it as POSITIVE (§3.2), in any category. At most one `ACTION` line.

| Page (`volcanicAsh.state`) | With a remark | Without |
| :--- | :--- | :--- |
| `ADVISORY` | row 4, also when the remark names another volcano or none | row 55 |
| `NONE`, or no page | row 5 | nothing |
| `UNREADABLE` | rows 5 and 64 | row 64 |

This differs from `evaluateAdvisories()` (§3.4), which stays as it is until the app reads the new list.

**NAT.** From the facts of the contract, never from a message text. The filed letter is the first letter of the flight plan, else of the OFP route.

| Flight | Condition | Row |
| :--- | :--- | :--- |
| Different letters in the two routes, or two in one | always, whatever else applies | 6 |
| Filed on a track | no track message | 57 |
| | messages, but `natTrack` is null | 58 |
| | only the other direction's message, or the letter is not in the chosen message | 7 |
| No letter filed | `routeFirs` holds any one of `KZWY`, `LPPO`, `CZQX`, `EGGX`, `BIRD` (Q109), and no track message | 59 |
| | only the other direction's message | 48 |
| Any | a part, a track, a waypoint, the TMI or the direction is not read | 35 |

- A letter in only one of the two routes is one letter: no row 6.
- A filed flight never gets row 48 or 59.
- **Row 7 is left out** when no track, or not every track, of the chosen message was read (`NAT-NO-TRACKS`, `NAT-TRACK-UNREADABLE` in `ofp.findings`): "not in the message" would be a guess, and row 35 says it.
- **Row 35 stands for row 48** when a printed direction is not read.
- **Track pages that give no message at all** (`NAT-MESSAGE-UNREAD`, `natMessages` empty): row 35 only. "No track message in package" (rows 57, 59) would be wrong.
- A WARN with the key of row 6, 7 or 48 is passed over only when the facts have decided that row. If the facts are not in the result, the finding is listed as any other (§7.3).

### 7.6 The pointing lines

| Row | Condition |
| ---: | :--- |
| 54 | `dispatchContact.category` is `REQUIRED`. `SUGGESTION` gives nothing |
| 56 | an `ofpRemarks` record of category `route` with MUST, AVOID, DO NOT or SHALL (whole words, any case, also over a line break) that is not a POSITIVE ash remark. One line per flight |
| 60 | a remark in `airportData[…].remarks` of the departure or the destination with REQUIRED, MUST, NOT PERMITTED or NOT APPROVED (whole words, any case). "Not required" does not count. One line per airport. The parser has already left out the lines for other fleets |
| 65 | an `ofpRemarks` record of category `other`. One line per flight; `otherRemarks` names every such record |

### 7.7 The style check

`validateSchema()` refuses: a text that is not in capitals outside its placeholders, ends with a full stop, or carries an internal reference or a version; a row that is not frozen, repeats a row number, is out of the display order, has no key, or has no text or more than two; a row that is not shown but has a text.

### 7.8 On the 26 FlightKeys packages (with `ofp-flightkeys` v1.3.0, TC-199-103)

12 lines on 8 packages, none on the other 18.

| Package | Rows |
| :--- | :--- |
| L02 | 55 |
| L03 | 5 |
| L06 | 60 (departure) |
| L08 | 48 |
| L21 | 1, 60 (departure), 60 (destination) |
| L22 | 60 (departure), 48 |
| L23 | 56, 33 |
| T3 | 65 |

**NavBlue:** no alert on the 30 stored results (TC-199-102). Its parser gives no finding and none of the facts these rules read, so no rule asks for the format (rule 16).

## 8. Tests

`evaluateAdvisories()`: TC-181 (`test/rules/advisory-rules.test.js`, on v1.0.0), and TC-199-104: v1.1.0 gives the same on the 26. `evaluateAlerts()`: `test/rules/advisory-rules-v110.test.js`. Every made-up input is marked SYNTHETIC.

| ID | What |
| :--- | :--- |
| TC-199-091, 092 | identity, v1.0.0 untouched, not built in, static purity; `validateSchema()` with its negatives |
| TC-199-093 | the module's table = the table of §7.2; every key of the parser and the NAT rules has a row; a later key fails |
| TC-199-094 | every row: its finding gives its exact lines, group and order; every "Not shown" key gives nothing |
| TC-199-095, 096 | nothing is lost; order and repeats |
| TC-199-097 | volcanic ash, each cell of §7.5 |
| TC-199-098, 099, 100 | NAT filed, NAT not filed, NAT not readable, each with its negative |
| TC-199-101 | Dispatch, route instruction, station restriction, other remark |
| TC-199-102 | NavBlue; missing facts; not an object |
| TC-199-103, 104 | the 26; `evaluateAdvisories()` = v1.0.0; the input unchanged |
| TC-199-105 | made-up track messages through the real parser and NAT rules |
| TC-199-106 | fixtures missing → the fixture tests fail |

## 9. Known limitations / open items

| Item | Note |
| :--- | :--- |
| Integration | **Not built in (D90, D96).** PR 3 builds it in with `ofp-flightkeys` v1.3.0 and draws the list |
| Not seen in a package | 52 of the 60 shown rows appear in no package; they rest on made-up input |
| An incomplete track message | When a part of the chosen message is missing and every printed track was read, rows 7 and 35 both show |
| The other direction's message prints the filed letter | Row 7 shows by rule, though its text says the letter is not in that message |
| Station restriction | Only the remark's own text is read, not its heading |
| RAIM outages, negative list, NavBlue | as in v1.0.0: outages are synthetic only (D115); one negative form, an unseen one raises the line (safe side); NavBlue remarks are not read (D118) |

## 10. Version history

| Version | Date | Status | Changes |
| :--- | :--- | :--- | :--- |
| **1.1.0** | 2026-12-26 | UPD (not built in, D90, D96) | Item 5 PR 2 (E-27): `evaluateAlerts()`, `ALERT_TABLE`, `DISPATCH_CONTACT_TEXT`; `validateSchema()` checks the table. `evaluateAdvisories()` and every other v1.0.0 result unchanged |
| 1.0.0 | 2026-11-22 | built in | Step 5f module PR B: volcanic ash, RAIM, volcanic FIR flags, the OFP Remarks flag |
