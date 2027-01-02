/**
 * notam-rules.js — NOTAM Interpretation Ruleset  (v1.16.0)
 * ─────────────────────────────────────────────────────────────────
 * Standalone module (ADR-005 §2.1–2.3): NOTAM splitting, header and date
 * reading, schedules, evaluation (evalNotams) and grouping, exactly as the
 * PilotBrief app runs them on main at the time of extraction. The GNSS NOTAM
 * ruleset (evalGNSS) is a separate module and is not part of this file.
 *
 * Changelog v1.16.0 (ledger P-28; BW01: F-162, F-163, F-166, F-171)
 *   The NOTAM is read once, then labelled (§ 7b, _bwRead), in the same way
 *   at the departure, the destination and every alternate: its statements,
 *   the facts of each, and the rest read by the v1.15.0 rules.
 *   R1 an approach out of service is a red row marked followsWeather; the new
 *      export applyWeather(result, weatherLevel) makes the marked rows yellow
 *      when the weather is green. CAT II/III N/A and an ILS downgrade are a
 *      line of their own. Only the DME of an ILS out: "ILS DME U/S RWY nn",
 *      yellow, none in General.
 *   R2 the localizer, glide path or whole ILS out is an ILS outage; a hyphen
 *      before U/S or CLSD reads like a space.
 *   R3 a navaid out, on test, unreliable or not to be used: General, yellow,
 *      with its name. GPS unreliable or jammed: General, yellow.
 *   R4 SID and obstacle departure words with GPS, missed approach words; the
 *      navaid given as the reason of a fact has no line; a NOTAM whose every
 *      fact is a departure's has no line on an arrival card
 *      (issues[].departureOnly).
 *   A statement's lines do not depend on the other statements of its NOTAM.
 *   evalNotams() keeps its arguments and its result shape.
 *
 * Changelog v1.15.0 (ledger P-27)
 *   One issue per D43 key with linked display rows per affected runway,
 *   approach and navaid. Optional gpsFiled follows getWingspan.
 *   Runway and taxiway closures use the subject of the closure.
 *
 * Changelog v1.14.0 (vs v1.13.0; ledger P-26):
 *   CHANGED — the obstacle rule (§ 8a; Exec decision D67, 18 Nov; replaces E1):
 *     an obstacle NOTAM — its text says OBST, OBSTACLE or CRANE (as before), or
 *     a FlightKeys item printed under the OBSTACLE type heading — is shown only
 *     if its text states an effect on the heights or gradients of a runway,
 *     approach, SID or STAR (OBSTACLE_RULE.effect: minima, not authorised,
 *     glide path / VGSI angle, obstacle clearance, climb gradient, take-off
 *     minimums / ODP, procedure altitudes). An obstacle NOTAM that also changes
 *     anything else (OBSTACLE_RULE.other: runway, taxiway, apron or stand
 *     availability, declared distances, thresholds, navaids, lighting, a
 *     procedure's availability, low-visibility operations) is shown by its own
 *     content exactly as before. One the patterns cannot clearly decide
 *     (OBSTACLE_RULE.undecided: a surface penetrated or named, a height near a
 *     runway or a procedure) is shown. Everything else said about an obstacle
 *     is hidden. E1 (shown when the text named any runway, approach, SID or
 *     STAR keyword) is gone. NavBlue and FlightKeys alike.
 *   CHANGED — D67a (Exec answers of 18 Nov): show an obstacle NOTAM only when a
 *     procedure (runway, approach, SID, STAR, departure, missed approach, circling)
 *     is affected. A height near a runway or a procedure with no effect stated is
 *     hidden (O-22, O-24; reasons HEIGHT_NEAR_RUNWAY / HEIGHT_NEAR_PROCEDURE), as are
 *     obstacle-light outages and men / equipment near a runway with no height (O-23).
 *     A procedure stated "affected" and a close-in obstacle are a procedure affected
 *     (effect PROCEDURE_AFFECTED, CLOSE_IN_OBSTACLE). Undecided, shown: a surface
 *     penetrated or named, the runway strip, and (O-26) the approach side stated not
 *     affected with a height near a runway and the take-off side unstated
 *     (TAKEOFF_SIDE_UNSTATED). The four extra other-content cases (apron / stand,
 *     area closed to aircraft, a procedure introduced or amended, low-visibility
 *     operations) are given a card group with a row when the classifier gives them
 *     none (§ 8b, O-25).
 *   CHANGED — D67b (Exec answers of 18 Nov) and the independent QA findings:
 *     the obstacle rule reads only the NOTAM's own text (_ownNotamText: a NavBlue
 *     piece of the whole OFP text ends at the weather or an FAA domestic NOTAM; F-3);
 *     a table's column title is no procedure affected, its values decide (F-4);
 *     "… NO CHANGE" is a stated non-effect, and a surface notice that states one is
 *     hidden (O-31 / F-7); an area closed from the ground to a height is other
 *     content, GENERAL (AREA_CLOSED, F-2); en-route NOTAMs (airway MEA / MOCA set by
 *     an obstacle) are deferred and decided exactly as v1.13.0 (F-5). A NOTAM shown
 *     now that v1.13.0's obstacle filter hid (C), or an undecided one (U), with no
 *     card row goes to GENERAL on the destination / alternate card (O-29 / F-1).
 *   NEW — FlightKeys type headings (§ 2c; grammar §A.6): the 17 printed type
 *     heading lines are headings, never part of an item's text. _splitNotams()
 *     cuts each one out as its own piece; evalNotams() reads a heading piece (or a
 *     heading line inside a piece) as the category of the items after it
 *     (issues[].fkCategory) and never as item content, so a heading left at the
 *     end of an item hides nothing (FlightKeys parser v0.3.0 open item O-12).
 *     NavBlue text has no headings: unchanged path.
 *   UNCHANGED — every other rule: window, schedules, D27, D31, D43, D61, the
 *     aircraft filter, classification, display text, grouping. The edits to
 *     v1.13.0 code are marked "v1.14.0".
 *
 * Changelog v1.13.0 (vs v1.12.0; ledger P-25):
 *   NEW — the FlightKeys NOTAM item header (§ 2b; RPT-OFP-FlightKeys-
 *     BriefingGrammar §A.5, §A.7): "[locations] [ID]  YYYY-Mon-DD HH:MM -
 *     YYYY-Mon-DD HH:MM | UFN | UFN(EST …)", the CREATED: / FL: row, the
 *     wrapped location cell, the SCHEDULE: cell (with its wrapped lines) and
 *     SUBJECT:. _splitNotams() cuts at each item header; xNW_standalone() and
 *     _windowEndEstimated() read the header first when there is one; evalNotams()
 *     reads the D) cell for schedules and the D) and body lines for the content
 *     rules, and keys duplicates by location(s) + ID (D43). The same rules as for
 *     NavBlue (FK-P): the window on its actual UTC date (ETA ± 60), T6, D27, D31,
 *     D43; UFN = PERM, UFN(EST) = an EST end. A date that cannot be read → that
 *     NOTAM has no window and is shown; no date is guessed.
 *   UNCHANGED — NavBlue: a text with no FlightKeys header takes exactly the
 *     v1.12.0 path (golden, V0 NOTAM-at-ETA and app-path snapshots unchanged).
 *     The edits to v1.12.0 code are marked "v1.13.0".
 *   D54 — the item text is read as delivered, line by line; nothing is joined
 *     into it or reflowed, and issues[].notamRaw is the item text unchanged.
 *   QA F1 — a FlightKeys row 1 whose location/ID cell reads but whose date cell
 *     cannot ("PERM", an en dash, a numeric month, no colon, a trailing EST …) is
 *     still an item header when its CREATED: row follows: that NOTAM stands alone
 *     (D43, T6) and is never joined to the NOTAM above it.
 *   D61 (Exec, 16 Nov) — a NOTAM whose own date range is impossible or unreadable
 *     (T6 path: a NOTAM header and no window) is ALWAYS shown: no schedule check
 *     (day-range or DLY) is made for it, and its item carries dateUnreadable: true
 *     and the flag "DATE NOT READABLE – CHECK NOTAM" at the start of its text and
 *     rowLabel (escaped). NavBlue and FlightKeys alike; the window rule, content
 *     filters (obstacle, aircraft) and D43 are unchanged.
 *
 * Changelog v1.12.0 (vs v1.11.2; ledger P-24):
 *   REMOVED — this module no longer holds aircraft data: AIRCRAFT_DATA,
 *     getWingspan() and buildAcftProfile() are gone, and buildAcftProfile is no
 *     longer exported. There is ONE copy, in the aircraft-profile module
 *     (rules/aircraft-profile, v1.0.0), which the app builds into index.html.
 *   CHANGED — evalNotams(notams, role, etaMin, acftProfile, flightDateISO,
 *     depMin, getWingspan): the 4th argument is the aircraft profile OBJECT, as
 *     built by the aircraft-profile module. A type string or nothing is an
 *     unknown profile: no aircraft filter, so every aircraft-restricted NOTAM
 *     is shown (fail-safe). Nothing else is added for it. The new optional 7th
 *     argument is the aircraft-profile getWingspan(icaoType), passed in by the
 *     caller (as the app passes the NAT parser to ofp-navblue), so this module
 *     stays standalone. _acftApplies() and _twyApplies() call it where they
 *     read the table before — the wingspan of the types a NOTAM names, and the
 *     taxiway wingspan limit. Absent = those types are unknown = NOTAM shown.
 *   UNCHANGED — _acftApplies() and every NOTAM rule: same text, same results
 *     for the profile object the app passes (golden, V0 NOTAM-at-ETA and V0
 *     app-path snapshots unchanged). The only edits to them are marked
 *     "v1.12.0".
 *
 * Changelog v1.11.2 (vs v1.11.1; ledger P-23):
 *   FIX — NOTAMs not in effect during the evaluation window were shown
 *     (Exec, beta 1.9.9-hf3; app #41 QA). Exec rule (7 Nov): a NOTAM is shown
 *     only if it is in effect at some time during the airport's evaluation
 *     window (ETA ± 60 min) on the window's ACTUAL UTC date and time.
 *   NEW — _evalWindows(): the ONE place the window is built. ETA date = flight
 *     date D (DOF); D + 1 when the ETA time of day is earlier than the
 *     departure (OUT) time. Departure time unknown → two candidate windows,
 *     on D and on D + 1 (fail-safe). The date-range check
 *     (nwOverlap_standalone) and the day-of-month schedule check
 *     (_schedWindowMinutes) both use it; DLY schedules keep using its times
 *     of day.
 *   REMOVED — the "ETA before 1200Z → also try D + 1" guard, and every
 *     "try both days" path when the departure time is known.
 *   CHANGED — window edges are included: a NOTAM ending exactly at ETA − 60
 *     or starting exactly at ETA + 60 is in effect.
 *   CHANGED — a flight date that is given but cannot be read → in effect
 *     (D27), as with no flight date.
 *
 * Changelog v1.11.1 (vs v1.11.0; ledger P-22):
 *   FIX — next-day arrival at or after 1200Z: the date-range check
 *     (nwOverlap_standalone) now also tries D + 1 when the ETA time of day
 *     is earlier than the departure time (the flight crossed 0000Z) — the
 *     same rule the schedule check (_schedWindowMinutes) uses for the ETA's
 *     UTC date. Before, it tried D + 1 only for an ETA before 1200Z, so a
 *     NOTAM dated only for the arrival day was hidden before its schedule
 *     was read. Additive: every date tried before is still tried, so a NOTAM
 *     can only change from hidden to shown. Departure time unknown: as before.
 *
 * Changelog v1.11.0 (vs master v1.10.1):
 *   ENGINE — follows the app (src/notam.html, src/airports.html on main):
 *     every NOTAM fix made in the app since June is carried in
 *     (ledger P-14 … P-20: HF-1 R1/R2, HF-5 T1–T6 and audit, HF-6 D43 and
 *     the /YY New-Year window, HF-8 schedules on the UTC date and EST/UFN).
 *   NEW — _splitNotams() moved in from src/airports.html (unchanged).
 *   NEW — Blueprint metadata RULESET_TYPE / RULESET_VERSION / SCHEMA_VERSION /
 *     RULESET_SOURCE and validateSchema() (closes ledger ARCH-01, ARCH-02).
 *   CHANGED — no app state: the window._flightDateISO fallback and write in
 *     xNW_standalone(), nwOverlap_standalone() and evalNotams() are removed;
 *     the caller passes the flight date (the app's only caller already does).
 *   REMOVED — code the app never calls (classifyNotam, extractNotamKeywords,
 *     deriveOperationalImpact, isNotamActive, notamTimeToDate, the D-item
 *     schedule reader, the airport time-zone table, AIRCRAFT_WINGSPAN) and
 *     the first, overridden _twyApplies(). See the SPEC for the full list.
 *
 * DUAL CONTEXT
 *   Node / rules-loader: module.exports = the API object below.
 *   Browser (built into index.html unchanged): no `module` → the API object
 *   is published once as the global NotamRules. Every declaration stays in
 *   the factory scope, so nothing collides with the app's own names
 *   (e.g. the OFP ruleset's RULESET_TYPE). No DOM, no storage, no app state.
 *   Non-strict on purpose: the code runs with the same semantics as the
 *   app's inline script it was copied from.
 *
 * All times are UTC. "EST" in a NOTAM means an estimated end, never a zone.
 *
 * The engine sections below are verbatim copies of the app source; edits are
 * marked "v1.11.0". test/rules/notam-rules.test.js checks the copies.
 * ─────────────────────────────────────────────────────────────────
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.NotamRules = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {

// ═══════════════════════════════════════════════════════════════
// § 1 · RULESET SCHEMA IDENTITY (Blueprint / rules-loader contract)
// ═══════════════════════════════════════════════════════════════

const RULESET_TYPE    = 'notam';
const RULESET_VERSION = '1.16.0';
// Unchanged from the current contract: rules-loader.js v1.0.0 requires
// SCHEMA_VERSION >= 2 for 'notam'. The export shape and the evalNotams()
// return shape are unchanged, so the value stays 2.
const SCHEMA_VERSION  = 2;
const RULESET_SOURCE  = 'ICAO Annex 15, Doc 8126 and Doc 4444 App 6; FAA JO 7930.2 and AIP GEN 3.1; Atlas Air / Polar Air Cargo OFP NOTAM briefing (NavBlue and FlightKeys)';

// ═══════════════════════════════════════════════════════════════
// § 2 · SPLITTING — copied from src/airports.html
// ═══════════════════════════════════════════════════════════════

// Split a NOTAM text blob into individual NOTAM entries.
// Each entry starts with "- ICAO" (Atlas/Polar OFP format).
// v1.13.0: or with a FlightKeys item header (§ 2b). Text with no FlightKeys item
// header takes the NavBlue path below, unchanged.
function _splitNotams(text) {
  // v1.13.0: FlightKeys item headers → cut at each one, and only there: a FlightKeys body
  // line can start with a dash and a four-letter word.
  const fkStarts = _fkItemStarts(text);
  if (fkStarts.length) return _splitAt(text, fkStarts, _fkHeadingLines(text));   // v1.14.0: type headings (§ 2c)
  // Split on lines beginning with "- XXXX" where XXXX is a 4-letter ICAO
  const parts = text.split(/^(?=- [A-Z]{4}\b)/m).filter(s => s.trim());
  return parts.length > 1 ? parts : [text]; // fallback: treat as single block
}

// ═══════════════════════════════════════════════════════════════
// § 2b · FLIGHTKEYS ITEM HEADER (v1.13.0)
//        RPT-OFP-FlightKeys-BriefingGrammar §A.5 / §A.7. The parser hands
//        over the item text in reading order, with its line breaks and
//        indentation (D54); this module never reads positions and never
//        reflows: it only reads the lines.
//
//   <LOCATIONS> <ID>   <START> - <END>          row 1
//   CREATED:<YYYY-Mon-DD HH:MM>   FL: <LO> - <HI>   row 2
//   [SCHEDULE:<text>]                            D) — may wrap onto the next line(s)
//   [SUBJECT: <key>]                             Company NOTAMs
//   <body>
//
//   LOCATIONS  0–7 codes of 3–4 capital letters (ICAO and IATA, either order).
//              More than 3 wrap onto the next row(s), before CREATED:, and the ID
//              may then stand on row 2 or 3 ("header row desync").
//   ID         <series><nnnn>/<yy>, series letter optional; "ASHTAM nnnn".
//   START      YYYY-Mon-DD HH:MM (UTC).
//   END        YYYY-Mon-DD HH:MM · UFN · UFN(EST YYYY-Mon-DD HH:MM).
//
// The same rules as the NavBlue header apply (FK-P): the header is the NOTAM's
// B)/C), so when it is present it alone gives the window — the body is not
// searched for other dates. A FlightKeys date carries its year, so the year
// inference of T1–T5 is not needed; T6 applies in full: a date that cannot be
// read (month, day of month, 29 Feb, hour, minute) or a backwards window → no
// window → in effect, and no date is ever guessed or rolled over.
//   UFN            = NavBlue "-PERM" (same NOTAM in both formats): start kept, the
//                    end is the PERM end (flight year + 50) — no end (D31).
//   UFN(EST date)  = NavBlue "start-date EST": the window ends at the estimated
//                    date and _windowEndEstimated() says EST, so evalNotams()
//                    removes the end (D31).
// ═══════════════════════════════════════════════════════════════

const _FK_DATE = '\\d{4}-[A-Za-z]{3}-\\d{1,2}[ \\t]+\\d{1,2}:\\d{2}';
const _FK_ID   = '(?:[A-Z]?\\d{4}\\/\\d{2}|ASHTAM[ \\t]+\\d{4})';
// Row 1: [locations] [ID] START - END, alone on its line.
const _FK_ROW1 = new RegExp(`^[ \\t]*((?:[A-Z]{3,4}[ \\t]+)*)(?:(${_FK_ID})[ \\t]+)?(${_FK_DATE})[ \\t]*-[ \\t]*(${_FK_DATE}|UFN(?:[ \\t]*\\([ \\t]*EST[ \\t]+(${_FK_DATE})[ \\t]*\\))?)[ \\t]*$`);
// v1.13.0 (QA F1, D61): row 1 whose location/ID cell reads but whose date cell does not
// ("2026-Nov-04 0700", "2026-11-04 07:00", "… - PERM", an en dash, a trailing EST, …): a
// date cell that starts with a digit. It is a header only with its ID and a CREATED: row
// following (_fkHeaderAt); it then stands alone, with no window (T6, D61).
const _FK_ROW1_UNREAD = new RegExp(`^[ \\t]*((?:[A-Z]{3,4}[ \\t]+)*)(?:(${_FK_ID})[ \\t]+)?(\\d.*?)[ \\t]*$`);
// A wrapped location cell row (desync): codes and/or the ID, optionally the FL: cell.
const _FK_WRAP = new RegExp(`^[ \\t]*((?:[A-Z]{3,4}[ \\t]+)*(?:[A-Z]{3,4})?)[ \\t]*(?:(${_FK_ID})(?=[ \\t]|$))?[ \\t]*(FL:[ \\t]*\\S+[ \\t]*-[ \\t]*\\S+)?[ \\t]*$`);
const _FK_CREATED  = /^[ \t]*CREATED:[ \t]*(\S+[ \t]+\S+)?(?:[ \t]+FL:[ \t]*(\S+)[ \t]*-[ \t]*(\S+))?/;
const _FK_SCHEDULE = /^[ \t]*SCHEDULE:(.*)$/;
const _FK_SUBJECT  = /^[ \t]*SUBJECT:/;
// A wrapped SCHEDULE: cell continues on lines made only of schedule words.
const _FK_SCHED_CONT = /^[ \t]*(?:(?:\d{1,4}(?:[-\/]\d{1,4})?|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|MON|TUE|WED|THU|FRI|SAT|SUN|DLY|DAILY|EXC|AND|TO|EVERY|H24|SR|SS|BTN|HOL)(?:[ \t]*[,.]?[ \t]*|$))+$/;

/**
 * Read a FlightKeys item header starting at line i, or null.
 * Row 1 must carry the ID, or the ID must stand on one of the (at most 3)
 * wrapped location rows that follow it before CREATED:.
 * v1.13.0 (QA F1, D61): a row 1 whose date cell cannot be read is a header too when its
 * location/ID cell reads and its CREATED: row follows within the distance _fkHeader() uses
 * (4 lines, no other row 1 between). It is returned with dateUnreadable: true and no
 * start/end, so the NOTAM stands alone (D43) with no window (T6) and is flagged (D61).
 */
function _fkHeaderAt(lines, i) {
  let m = lines[i].match(_FK_ROW1);
  let dateText = null;                              // v1.13.0 (F1): the unread date cell
  if (!m) {
    const u = lines[i].match(_FK_ROW1_UNREAD);
    if (!u) return null;
    m = [u[0], u[1], u[2], null, null, null];
    dateText = u[3];
  }
  const locs = m[1].trim() ? m[1].trim().split(/[ \t]+/) : [];
  let id = m[2] ? m[2].replace(/[ \t]+/g, ' ') : null;
  if (!id && !locs.length) return null;
  let fl = null;
  // Wrapped location cell (desync): up to 3 rows of codes / ID / FL: before CREATED:.
  let k = i + 1;
  const wrapped = [];
  for (; k < lines.length && k <= i + 3; k++) {
    if (_FK_CREATED.test(lines[k])) break;
    const w = lines[k].match(_FK_WRAP);
    if (!w || !lines[k].trim()) { wrapped.length = 0; break; }
    wrapped.push(w);
  }
  if (!(k < lines.length && _FK_CREATED.test(lines[k]))) wrapped.length = 0;   // only before a CREATED: row
  for (const w of wrapped) {
    if (w[1].trim()) locs.push(...w[1].trim().split(/[ \t]+/));
    if (w[2] && !id) id = w[2].replace(/[ \t]+/g, ' ');
    if (w[3]) fl = w[3];
  }
  if (!id) return null;                             // every item has an ID (row 1 or a wrapped row)
  const rows = [i, ...wrapped.map((_, n) => i + 1 + n)];
  if (dateText !== null && !_fkCreatedFollows(lines, rows[rows.length - 1])) return null;   // v1.13.0 (F1)
  return { line: i, locations: locs, id, start: m[3], endText: m[4], est: m[5] || null, rows, fl,
           dateUnreadable: dateText !== null, dateText };
}

// v1.13.0 (F1): a CREATED: row within 4 lines after the header rows (as _fkHeader() looks for
// it), with no other row 1 (one with an ID) between them.
function _fkCreatedFollows(lines, last) {
  for (let k = last + 1; k < lines.length && k <= last + 4; k++) {
    if (_FK_CREATED.test(lines[k])) return true;
    const u = lines[k].match(_FK_ROW1_UNREAD);
    if (_FK_ROW1.test(lines[k]) || (u && u[2])) return false;
  }
  return false;
}

// A FlightKeys date, or (v1.13.0, F1: the header date may be the unreadable one) a CREATED: row.
function _fkMaybe(text) {
  return /\d{4}-[A-Za-z]{3}-\d/.test(text) || /^[ \t]*CREATED:/m.test(text);
}

/** Line indexes where a FlightKeys item header starts (row 1). [] for NavBlue text. */
function _fkItemStarts(text) {
  if (!_fkMaybe(text)) return [];                    // no FlightKeys date or CREATED: row: NavBlue path
  const lines = text.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) if (_fkHeaderAt(lines, i)) out.push(i);
  return out;
}

// Cut text before the given line indexes. The pieces are exact substrings of the text, in
// order (D54: nothing is reflowed); text before the first header is kept as its own piece,
// as the NavBlue split keeps it.
// v1.14.0: headings — line indexes of type heading lines (§ 2c): cut before each and before
// the first non-blank line after it, so every heading line is a piece of its own (with the
// blank lines that follow it) and never part of an item's text. Joined, the pieces still give
// the text back byte for byte.
function _splitAt(text, fkStarts, headings) {
  const lines = text.split('\n');
  const cut = new Set(fkStarts);
  for (const k of headings || []) {                  // v1.14.0
    cut.add(k);
    let j = k + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    if (j < lines.length) cut.add(j);
  }
  const parts = [];
  let cur = [];
  lines.forEach((l, i) => {
    if (cut.has(i) && cur.length) { parts.push(cur.join('\n') + '\n'); cur = []; }
    cur.push(l);
  });
  parts.push(cur.join('\n'));
  const kept = parts.filter(s => s.trim());
  return kept.length > 1 ? kept : [text];
}

// "YYYY-Mon-DD HH:MM" → UTC ms, or null when any part cannot be read (T6). Never rolls over.
function _fkDate(s) {
  const m = String(s).trim().toUpperCase().match(/^(\d{4})-([A-Z]{3})-(\d{1,2})[ \t]+(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const yr = parseInt(m[1], 10), mo = _SMON[m[2]], dd = parseInt(m[3], 10);
  const hh = parseInt(m[4], 10), mi = parseInt(m[5], 10);
  if (mo === undefined || yr < 1900) return null;
  if (!_validDateParts(yr, mo, dd, hh, mi)) return null;
  return Date.UTC(yr, mo, dd, hh, mi);
}

/**
 * The FlightKeys item header of a NOTAM text (the first one in it), or null — always
 * null for NavBlue text. Returns:
 *   { locations[], id, start, endKind: 'DATE'|'UFN'|'UFN_EST'|null, end, created, fl,
 *     dateUnreadable,  // F1/D61: row 1's date cell cannot be read (start, end, endKind null)
 *     dateText,        // that date cell as printed, or null
 *     schedule,        // the D) cell: SCHEDULE: text with its wrapped lines, or null
 *     headerRows,      // line indexes of row 1, wrapped location rows and the CREATED: row
 *     scheduleRows,    // line indexes of the SCHEDULE: cell
 *     subjectRow,      // line index of SUBJECT:, or -1
 *     ambiguous }      // more than one CREATED: row: two items in one text (not trusted)
 * start / end / created are the header texts as printed; _fkWindow() reads them.
 */
function _fkHeader(text) {
  if (!_fkMaybe(text)) return null;                 // v1.13.0 (F1): or a CREATED: row
  const lines = text.split('\n');
  let h = null;
  for (let i = 0; i < lines.length && !h; i++) h = _fkHeaderAt(lines, i);
  if (!h) return null;
  const last = h.rows[h.rows.length - 1];
  // CREATED: row — normally straight after row 1 (or the wrapped rows); a page footer and
  // running header left in the text can sit between them (header split by a page).
  let created = null, fl = h.fl, createdRow = -1;
  for (let k = last + 1; k < lines.length && k <= last + 4; k++) {
    const c = lines[k].match(_FK_CREATED);
    if (c) { created = c[1] || null; if (c[2]) fl = `FL: ${c[2]} - ${c[3]}`; createdRow = k; break; }
  }
  const headerRows = createdRow >= 0 ? [...h.rows, createdRow] : h.rows.slice();
  // D) cell: the first SCHEDULE: line and the lines it wraps onto.
  let schedule = null;
  const scheduleRows = [];
  const s0 = lines.findIndex((l, k) => k > h.line && _FK_SCHEDULE.test(l));
  if (s0 >= 0) {
    const parts = [lines[s0].match(_FK_SCHEDULE)[1].replace(/[ \t]{2,}(?:CREATED:|FL:).*$/, '')];
    scheduleRows.push(s0);
    for (let k = s0 + 1; k < lines.length && _FK_SCHED_CONT.test(lines[k]); k++) {
      parts.push(lines[k]);
      scheduleRows.push(k);
    }
    schedule = parts.map(p => p.trim()).filter(Boolean).join(' ');
  }
  const subjectRow = lines.findIndex((l, k) => k > h.line && _FK_SUBJECT.test(l));
  const nCreated = lines.filter(l => _FK_CREATED.test(l)).length;
  const endKind = h.dateUnreadable ? null : /^UFN/i.test(h.endText) ? (h.est ? 'UFN_EST' : 'UFN') : 'DATE';
  return {
    locations: h.locations, id: h.id, start: h.start,
    endKind, end: endKind === 'DATE' ? h.endText : endKind === 'UFN_EST' ? h.est : null,
    created, fl, schedule, headerRows, scheduleRows, subjectRow,
    ambiguous: nCreated > 1,
    dateUnreadable: h.dateUnreadable, dateText: h.dateText,   // v1.13.0 (F1, D61)
  };
}

/**
 * The window of a FlightKeys header (§ 2b), or null (= in effect: T6, D27).
 * baseYear — the flight year, for the PERM-style end of UFN.
 */
function _fkWindow(h, baseYear) {
  if (h.ambiguous || h.dateUnreadable) return null;   // v1.13.0 (F1): date cell not read → T6
  const startMs = _fkDate(h.start);
  if (startMs === null) return null;
  if (h.endKind === 'UFN') return { startMs, endMs: Date.UTC(baseYear + 50, 0, 1) };
  const endMs = _fkDate(h.end);
  if (endMs === null || startMs > endMs) return null;
  return { startMs, endMs };
}

/**
 * The D) schedule of a FlightKeys item, as the schedule readers read the NavBlue line
 * (FK-P): the SCHEDULE: cell with its wrapped lines joined, "DAILY" as NavBlue prints it
 * ("DLY"). Only this cell is read: a body line is never taken for a schedule, and a
 * wrapped cell is never read in pieces. '' = no schedule (or a header not trusted).
 */
function _fkScheduleText(h) {
  if (!h || h.ambiguous || !h.schedule) return '';
  return h.schedule.replace(/^DAILY\b/i, 'DLY');
}

/**
 * The text the content rules read for a FlightKeys item (obstacle and aircraft filters,
 * classification, highlighting): every line except the header rows (row 1, wrapped
 * location rows, CREATED:/FL:) — i.e. the D) and body lines, as a NavBlue NOTAM's text
 * carries them below its "- ICAO ID dates" line. The header rows carry what a NavBlue
 * header does not (IATA codes such as SID or GLS, CREATED:, FL: SFC - UNL). The lines
 * are taken as they are, in order; nothing is joined or reflowed (D54).
 */
function _fkRuleText(text, h) {
  const skip = new Set(h.headerRows);
  return text.split('\n').filter((_, k) => !skip.has(k)).join('\n');
}

// The display line of a FlightKeys item: its first body line (header rows, the SCHEDULE:
// cell and SUBJECT: skipped), as NavBlue skips its header and schedule lines.
function _fkFirstBodyLine(text, h) {
  const skip = new Set([...h.headerRows, ...h.scheduleRows, h.subjectRow]);
  return text.split('\n').find((l, k) => !skip.has(k) && l.trim()) || null;
}

// D43 key of a FlightKeys item: its location(s) and ID, as for a NavBlue NOTAM. No ID, or
// a text holding more than one item (not trusted) → null (the caller keys it by its text).
function _fkDupKey(h) {
  if (!h || h.ambiguous || !h.id) return null;
  return `ID:${h.locations.join(' ')} ${h.id}`;
}

// ═══════════════════════════════════════════════════════════════
// § 2c · FLIGHTKEYS TYPE HEADINGS (v1.14.0)
//        RPT-OFP-FlightKeys-BriefingGrammar §A.6. Inside an airport (or FIR)
//        block the NOTAM Briefing prints the items under centred type headings,
//        each at most once per block; the items under a heading run to the next
//        heading or block. A heading is a line of its own:
//          - its text, without the leading and trailing spaces, is exactly one of
//            the 17 below (capitals, as printed);
//          - it is indented by at least 15 spaces (centred: at least 100 pt, i.e.
//            29–38 characters in the 26 packages). Body lines sit at indent 0–2,
//            and a body line can be a heading word on its own (NavBlue 5 lines,
//            FlightKeys 1 line, all at indent 0), so an unindented line is never
//            a heading.
//        Only FlightKeys text (a text with at least one item header, § 2b) is read
//        for headings; NavBlue text has none and takes the v1.13.0 path.
//        A heading is never part of an item's text: _splitNotams() cuts it out as a
//        piece of its own, and evalNotams() reads it as the category of the items
//        after it (issues[].fkCategory), never as item content (§ 8).
// ═══════════════════════════════════════════════════════════════

const FK_TYPE_HEADINGS = Object.freeze(['RUNWAY', 'TAXIWAY', 'APPROACH AND LANDING', 'AIRPORT', 'OBSTACLE',
  'NAVIGATION', 'COMMUNICATION', 'AIRSPACE', 'WARNING', 'GENERAL', 'RAMP', 'DEPARTURE PROCEDURES',
  'ARRIVAL PROCEDURES', 'FACILITIES', 'N/A', 'HAZARD', 'SERVICE',
]);
const _FK_HEADING_MIN_INDENT = 15;

/** The type heading a line prints (one of FK_TYPE_HEADINGS), or null. */
function _fkTypeHeading(line) {
  const s = String(line);
  const indent = s.match(/^ */)[0].length;
  if (indent < _FK_HEADING_MIN_INDENT) return null;
  const t = s.trim();
  return FK_TYPE_HEADINGS.includes(t) ? t : null;
}

/** Line indexes of the type heading lines of a FlightKeys text; [] for NavBlue text. */
function _fkHeadingLines(text) {
  const out = [];
  text.split('\n').forEach((l, k) => { if (_fkTypeHeading(l)) out.push(k); });
  return out;
}

/** A piece that holds only type heading lines (and blank lines) → the last heading; else null. */
function _fkHeadingPiece(piece) {
  const ls = String(piece).split('\n').filter(l => l.trim());
  if (!ls.length || !ls.every(l => _fkTypeHeading(l))) return null;
  return _fkTypeHeading(ls[ls.length - 1]);
}

// ═══════════════════════════════════════════════════════════════
// § 6a · STANDALONE UTC WINDOW HELPERS
//        Mirror of index.html xNW / nwOverlap — works without
//        window globals so notam-rules.js is usable in Node and
//        in evalNotams when called from the app.
//
//        Atlas Air OFP NOTAMs embed effectivity inline as one of:
//          (a) DDMMMHHmm–DDMMMHHmm  e.g. 01APR0001-30APR2359
//          (b) YYMMDDHHmm–YYMMDDHHmm (10-digit ICAO)
//          (c) WEF DDMMMHHmm UFC DDMMMHHmm
//          (d) EFFECTIVE DDMMMHHmm UNTIL DDMMMHHmm
//        All four formats are handled here.
// ═══════════════════════════════════════════════════════════════

const _SMON = {JAN:0,FEB:1,MAR:2,APR:3,MAY:4,JUN:5,JUL:6,AUG:7,SEP:8,OCT:9,NOV:10,DEC:11};

/**
 * Parse a single NOTAM date token to UTC milliseconds.
 * Accepts:
 *   DDMMMHHmm  — day/month-abbr/hhmm, year inferred from baseYear / forced by forceYear
 *   YYMMDDHHmm — 10-digit ICAO format
 * @param {string} token
 * @param {number} baseYear  — flight year (for DDMMMHHmm)
 * @param {number} forceYear — explicit year override (for cross-year NOTAM windows)
 * @returns {number|null} UTC ms, or null on failure
 */
function _parseDateToken(token, baseYear, forceYear) {
  const t = token.trim().toUpperCase();

  // 10-digit ICAO: YYMMDDHHmm
  if (/^\d{10}$/.test(t)) {
    const yr = parseInt('20' + t.slice(0, 2));
    const mo = parseInt(t.slice(2, 4)) - 1;
    const dd = parseInt(t.slice(4, 6));
    const hh = parseInt(t.slice(6, 8));
    const mi = parseInt(t.slice(8, 10));
    if (!_validDateParts(yr, mo, dd, hh, mi)) return null;
    return Date.UTC(yr, mo, dd, hh, mi);
  }

  // DDMMMHHmm (9 chars): e.g. 01APR0001
  const m9 = t.match(/^(\d{2})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{4})$/);
  if (m9) {
    const yr = forceYear || baseYear || new Date().getUTCFullYear();
    const mo = _SMON[m9[2]];
    const dd = parseInt(m9[1]);
    const hh = parseInt(m9[3].slice(0, 2));
    const mi = parseInt(m9[3].slice(2, 4));
    if (!_validDateParts(yr, mo, dd, hh, mi)) return null;
    return Date.UTC(yr, mo, dd, hh, mi);
  }

  return null;
}

/**
 * T6: reject impossible date parts BEFORE a date is built, so that an
 * impossible value never rolls over into another date (month 13 must not
 * become January, 30 FEB must not become 02 MAR).
 *   month 0–11 (0-based), day 1–last day of that month (29 FEB in leap
 *   years only), hour 00–23, minute 00–59. "2400" (end of day) is accepted,
 *   as before: it means 00:00 the next day.
 */
function _validDateParts(yr, mo, dd, hh, mi) {
  if (!(mo >= 0 && mo <= 11)) return false;
  const leap = (yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0;
  const dim  = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo];
  if (!(dd >= 1 && dd <= dim)) return false;
  if (!(mi >= 0 && mi <= 59)) return false;
  if (hh === 24 && mi === 0) return true;
  return hh >= 0 && hh <= 23;
}

/**
 * Extract UTC {startMs, endMs} window from a NOTAM text string.
 * Works standalone (no window globals required).
 * Returns null if no parseable date range found.
 *
 * Supports formats:
 *   DDMMMHHmm-DDMMMHHmm[PERM]          — most Atlas OFP NOTAMs
 *   YYMMDDHHmm-YYMMDDHHmm              — ICAO 10-digit
 *   WEF DDMMMHHmm UFC/UNTIL DDMMMHHmm  — some domestic NOTAMs
 *   EFFECTIVE DDMMMHHmm UNTIL/TO ...   — plain language NOTAMs
 *   B) YYMMDDHHmm ... C) YYMMDDHHmm   — structured NOTAM items
 *   v1.13.0: a FlightKeys item header (§ 2b) first, when the text has one
 *
 * @param {string} notamText
 * @param {number|string|null} flightDateISO — 'YYYY-MM-DD' or null (uses current year)
 * @returns {{ startMs: number, endMs: number } | null}
 */
function xNW_standalone(notamText, flightDateISO) {
  // v1.11.0: no window._flightDateISO fallback (no app state); the caller passes the flight date.
  const iso = flightDateISO || null;
  const baseYear = iso ? parseInt(iso.slice(0, 4)) : new Date().getUTCFullYear();
  // Flight month anchors year crossing (D38): end month before the flight
  // month → the window crosses into next year; otherwise it began last year.
  const flightMo = iso ? parseInt(iso.slice(5, 7)) - 1 : new Date().getUTCMonth();
  const tu = notamText.toUpperCase();
  // Read the issue year from the identifier suffix, or null if absent.
  const idM     = tu.match(/\b[A-Z]\d{4}\/(\d{2})\b/);
  const issYear = idM ? 2000 + parseInt(idM[1]) : null;

  // ── v1.13.0: FlightKeys item header (§ 2b) — the item's B)/C) ─────────
  // When present it alone decides: a header that cannot be read → no window
  // (in effect, T6); the body is never searched for another date.
  const fkH = _fkHeader(notamText);
  if (fkH) return _fkWindow(fkH, baseYear);

  // ── B/C structured items (highest confidence) ──────────────────────────
  // B) 2603010000  C) 2603312359 | PERM
  const bcRe = /B\)\s*(\d{10})\s+C\)\s*(\d{10}|PERM)/;
  const bcM  = tu.match(bcRe);
  if (bcM) {
    const startMs = _parseDateToken(bcM[1], baseYear, null);
    const endMs   = bcM[2] === 'PERM'
      ? Date.UTC(baseYear + 50, 0, 1)
      : _parseDateToken(bcM[2], baseYear, null);
    // T6: impossible date or backwards window → no window (in effect).
    if (startMs === null || endMs === null || startMs > endMs) return null;
    return { startMs, endMs };
  }

  // ── WEF … UFC/UNTIL … (inline effectivity) ────────────────────────────
  const wefRe = /WEF\s+(\d{2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\d{4})\s+(?:UFC|UNTIL|TO)\s+(\d{2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\d{4}|PERM)/i;
  const wefM  = tu.match(wefRe);
  if (wefM) {
    return _resolveInlineDateRange(wefM[1], wefM[2], baseYear, issYear, flightMo, iso);
  }

  // ── EFFECTIVE … UNTIL/TO … (plain language) ───────────────────────────
  const effRe = /EFFECTIVE\s+(\d{2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\d{4})\s+(?:UNTIL|TO)\s+(\d{2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\d{4}|PERM)/i;
  const effM  = tu.match(effRe);
  if (effM) {
    return _resolveInlineDateRange(effM[1], effM[2], baseYear, issYear, flightMo, iso);
  }

  // ── DDMMMHHmm-DDMMMHHmm (standard Atlas inline) ──────────────────────
  // Optionally followed by a 4-digit trailing year on the SAME line only.
  // [ \t]+ (not \s+) prevents crossing a newline; 20\d{2} rejects pre-2000
  // values such as schedule times ("1410-2030") that appear on the next line.
  const inlineRe = /(\d{2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\d{4})-(\d{2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\d{4}|PERM)(?:[ \t]+(20\d{2})\b)?/i;
  const inM = tu.match(inlineRe);
  if (inM) {
    const endToken      = inM[2];
    const trailingYear  = inM[3] ? parseInt(inM[3]) : null;
    if (/^PERM$/i.test(endToken)) {
      // T3: PERM start year = issue year (/YY); no /YY → flight year.
      const sMs = _parseDateToken(inM[1], baseYear, issYear || baseYear);
      if (sMs === null) return null;
      return { startMs: sMs, endMs: Date.UTC(baseYear + 50, 0, 1) };
    }
    const startMo = _SMON[inM[1].slice(2, 5).toUpperCase()];
    const endMo   = _SMON[endToken.slice(2, 5).toUpperCase()];
    // Use flight month to anchor cross-year inference correctly.
    // If endMo is on or after the flight month it must be in the same year.
    // If endMo is before the flight month it has wrapped to next year.
    const endYear   = trailingYear ||
                      (endMo < startMo && endMo < flightMo ? baseYear + 1 : baseYear);
    const endMs  = _parseDateToken(endToken, baseYear, endYear);
    if (endMs === null) return null;   // T6: impossible end date → no window
    // T1/T2: when the NOTAM ID carries /YY, start year = EARLIEST Y in
    // [issue year, endYear] such that start(Y) ≤ end. The NOTAM cannot start
    // before it was issued, and the earliest such year is the one it was
    // issued for. No such Y → no window (T6: treated as in effect).
    // An impossible start date in a candidate year (e.g. 29 FEB in a
    // non-leap year) → no window (T6), never a different year.
    if (issYear !== null) {
      for (let Y = issYear; Y <= endYear; Y++) {
        const tryMs = _parseDateToken(inM[1], baseYear, Y);
        if (tryMs === null) return null;
        if (tryMs <= endMs) return { startMs: tryMs, endMs };
      }
      return null;
    }
    // D38 (no /YY): end month before start month → the end rolls into the
    // year after the start (year anchored to the flight month above). Any
    // other backwards window, or an impossible date → no window (in effect).
    const startYear = (endMo < startMo) ? endYear - 1 : endYear;
    const startMs = _parseDateToken(inM[1], baseYear, startYear);
    if (startMs === null || startMs > endMs) return null;
    return { startMs, endMs };
  }

  // ── 10-digit pair: 2603010000-2603312359 ─────────────────────────────
  const tenRe = /(\d{10})\s*[-–]\s*(\d{10})/;
  const tenM  = tu.match(tenRe);
  if (tenM) {
    const startMs = _parseDateToken(tenM[1], baseYear, null);
    const endMs   = _parseDateToken(tenM[2], baseYear, null);
    // T6: impossible date or backwards window → no window (in effect).
    if (startMs === null || endMs === null || startMs > endMs) return null;
    return { startMs, endMs };
  }

  return null; // no parseable date range found
}

/**
 * Helper: resolve an inline DDMMMHHmm date range, handling PERM and cross-year.
 * issYear   — issue year from the NOTAM ID (/YY), or null. Used for PERM (T4)
 *             and to choose the year-crossing rule below.
 * flightMo  — flight month (0–11), anchors the year crossing (D38).
 * flightISO — 'YYYY-MM-DD' flight date, or null; picks the /YY crossing window (D38).
 */
function _resolveInlineDateRange(startToken, endToken, baseYear, issYear, flightMo, flightISO) {
  if (/^PERM$/i.test(endToken)) {
    const sMs = _parseDateToken(startToken, baseYear, issYear || baseYear);
    if (sMs === null) return null;
    return { startMs: sMs, endMs: Date.UTC(baseYear + 50, 0, 1) };
  }
  const startMo = _SMON[(startToken.slice(2, 5) || '').toUpperCase()];
  const endMo   = _SMON[(endToken.slice(2, 5) || '').toUpperCase()];
  if (startMo === undefined || endMo === undefined) return null;
  // D38 with /YY (F2): end month before start month → the end is in the year
  // after the start, and the start year is never before the issue year I.
  // Candidate windows: start in Y, end in Y+1, Y from I to the flight year.
  // The first candidate that covers the flight date (00:00Z–24:00Z) is used.
  // If none covers it, use the flight-anchored window below (start year
  // raised to I if needed): it is not in effect on the flight date.
  // No candidate year, or an impossible date in one → no window (in effect).
  if (endMo < startMo && issYear !== null) {
    if (issYear > baseYear) return null;
    const dayMs   = flightISO ? Date.parse(flightISO + 'T00:00:00Z') : NaN;
    const anchorY = Math.max(issYear, endMo < flightMo ? baseYear : baseYear - 1);
    let anchored  = null;
    for (let Y = issYear; Y <= baseYear; Y++) {
      const sMs = _parseDateToken(startToken, baseYear, Y);
      const eMs = _parseDateToken(endToken,   baseYear, Y + 1);
      if (sMs === null || eMs === null) return null;
      if (sMs < dayMs + 86400000 && eMs > dayMs) return { startMs: sMs, endMs: eMs };
      if (Y === anchorY) anchored = { startMs: sMs, endMs: eMs };
    }
    return anchored;
  }
  // D38 (no /YY): a crossing window lands on the same year pair whether the
  // flight is in late December or early January.
  const endYear   = endMo < startMo && endMo < flightMo
                    ? baseYear + 1 : baseYear;
  const startYear = endMo < startMo ? endYear - 1 : endYear;
  const startMs   = _parseDateToken(startToken, baseYear, startYear);
  const endMs     = _parseDateToken(endToken,   baseYear, endYear);
  if (startMs === null || endMs === null) return null;
  // T6: an inverted window cannot be trusted → no window (in effect).
  if (startMs > endMs) return null;
  return { startMs, endMs };
}

/**
 * v1.11.2 (P-23): THE evaluation window — the one function that builds it.
 * Exec rule (7 Nov): a NOTAM is shown only if it is in effect at some time
 * during the airport's evaluation window (ETA ± 60 min) on the window's
 * ACTUAL UTC date and time.
 *
 * The ETA's UTC date: the flight date D (DOF, the departure UTC date); D + 1
 * when the ETA time of day is earlier than the departure (OUT) time (the
 * flight has crossed 0000Z). The same for every airport role; for the
 * departure airport the "ETA" is the departure time itself, so its window
 * is always on D. Departure time unknown → the date cannot be read, so two
 * candidate windows are returned, on D and on D + 1 (fail-safe: in effect if
 * in effect in either).
 *
 * @param {number}      etaMin        — ETA as minutes-of-day (0–1439)
 * @param {number|null} depMin        — departure (OUT) as minutes-of-day, or null/omitted
 * @param {string}      flightDateISO — 'YYYY-MM-DD' (departure date, DOF)
 * @returns {Array<{ startMs:number, endMs:number }>} ETA − 60 … ETA + 60 in UTC ms,
 *          edges included; one window, or two when the departure time is unknown;
 *          [] when the flight date cannot be read
 */
function _evalWindows(etaMin, depMin, flightDateISO) {
  const base = Date.parse(flightDateISO + 'T00:00:00Z');
  if (isNaN(base)) return [];
  const depKnown = depMin !== null && depMin !== undefined && !isNaN(depMin);
  const days = depKnown ? [etaMin < depMin ? 1 : 0] : [0, 1];
  return days.map(d => {
    const etaMs = base + d * 86400000 + etaMin * 60000;
    return { startMs: etaMs - 3600000, endMs: etaMs + 3600000 };
  });
}

/**
 * Check whether a NOTAM UTC window overlaps with the evaluation window
 * (ETA ± 60 min) on its actual UTC date (_evalWindows). Full UTC millisecond
 * comparison; edges included (a NOTAM ending exactly at ETA − 60, or starting
 * exactly at ETA + 60, is in effect).
 *
 * v1.11.2: the window comes from _evalWindows() only. The v1.11.0 "ETA before
 * 1200Z → also try D + 1" guard and the v1.11.1 extra D + 1 try are removed:
 * with the departure time known exactly one date is checked.
 *
 * @param {{ startMs:number, endMs:number }} w
 * @param {number|null} etaMin        — ETA as minutes-of-day (0–1439), or null
 * @param {string|null} flightDateISO — 'YYYY-MM-DD'
 * @param {number|null} [depMin]      — departure (OUT) as minutes-of-day, or null/omitted
 * @returns {boolean}
 */
function nwOverlap_standalone(w, etaMin, flightDateISO, depMin) {
  if (etaMin === null) return true; // no ETA → treat as active
  // v1.11.0: no window._flightDateISO fallback (no app state); the caller passes the flight date.
  const iso = flightDateISO || null;
  if (!iso) return true; // no flight date → treat as active
  const wins = _evalWindows(etaMin, depMin, iso);
  if (!wins.length) return true; // v1.11.2: flight date unreadable → treat as active (D27)
  return wins.some(x => w.startMs <= x.endMs && w.endMs >= x.startMs);
}

/**
 * D31: is the end of the date range that xNW_standalone() reads an estimated
 * end ("EST")? An estimated end is not an end: the NOTAM stays in effect until
 * it is cancelled or replaced. Looks at the same range xNW_standalone() uses
 * (same patterns, same order) and reports whether "EST" follows its end date:
 *   B) 2604010000 C) 2604241130 EST
 *   WEF 01MAY0800 UNTIL 10MAY1200 EST   /   EFFECTIVE … TO … EST
 *   09MAY0824-11MAY0300 EST   ·   20DEC1930-20MAR2300 2026 EST
 *   2604191606-2605031500EST
 * A UFN end ("01MAY0800-UFN", "UFN(EST …)") is not read as a date range by
 * xNW_standalone(): such a NOTAM has no window and is already in effect (T6).
 * v1.13.0: a FlightKeys item header decides first: true for "UFN(EST …)" only.
 * @param {string} notamText
 * @returns {boolean}
 */
function _windowEndEstimated(notamText) {
  // v1.13.0: a FlightKeys header decides, as in xNW_standalone(): "UFN(EST …)".
  const fkH = _fkHeader(notamText);
  if (fkH) return fkH.endKind === 'UFN_EST';
  const tu  = notamText.toUpperCase();
  const MON = '(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)';
  const estAfter = m => /^[ \t]*\(?EST\b/.test(tu.slice(m.index + m[0].length));
  const order = [
    /B\)\s*(\d{10})\s+C\)\s*(\d{10}|PERM)/,
    new RegExp(`WEF\\s+(\\d{2}${MON}\\d{4})\\s+(?:UFC|UNTIL|TO)\\s+(\\d{2}${MON}\\d{4}|PERM)`, 'i'),
    new RegExp(`EFFECTIVE\\s+(\\d{2}${MON}\\d{4})\\s+(?:UNTIL|TO)\\s+(\\d{2}${MON}\\d{4}|PERM)`, 'i'),
    new RegExp(`(\\d{2}${MON}\\d{4})-(\\d{2}${MON}\\d{4}|PERM)(?:[ \\t]+(20\\d{2})\\b)?`, 'i'),
    /(\d{10})\s*[-–]\s*(\d{10})/,
  ];
  for (const re of order) {
    const m = tu.match(re);
    if (m) return estAfter(m);
  }
  return false;
}

/**
 * Exec schedule rule: a schedule is checked against the actual UTC date and
 * time of every minute of the evaluation window (ETA − 60 min … ETA + 60 min;
 * for ORIG the departure time ± 60 min). The NOTAM is in effect if ANY minute
 * of the window falls in a scheduled period. A window that crosses 0000Z is
 * checked on both UTC dates.
 *
 * v1.11.2: the window is the one _evalWindows() builds (the same window the
 * date-range check uses); this only lists its minutes. Departure time
 * unknown → the minutes of both candidate windows (D and D + 1).
 *
 * @param {number}      etaMin        — ETA as minutes-of-day (0–1439)
 * @param {number|null} depMin        — departure (OUT) as minutes-of-day, or null
 * @param {string}      flightDateISO — 'YYYY-MM-DD' (departure date)
 * @returns {number[]} UTC ms of each minute of each candidate window
 */
function _schedWindowMinutes(etaMin, depMin, flightDateISO) {
  const out = [];
  for (const x of _evalWindows(etaMin, depMin, flightDateISO)) {
    for (let t = x.startMs; t <= x.endMs; t += 60000) out.push(t);
  }
  return out;
}

// "HHMM" → minutes of day, or null when it cannot be read (hour > 24,
// minute > 59, or 24xx other than 2400). D27: an unreadable schedule is not applied.
function _schedHM(s) {
  const hh = parseInt(s.slice(0, 2), 10), mi = parseInt(s.slice(2, 4), 10);
  if (!(mi >= 0 && mi <= 59) || !(hh >= 0 && hh <= 24) || (hh === 24 && mi !== 0)) return null;
  return hh * 60 + mi;
}

// Is minute-of-day m inside the daily period startT–endT (both inclusive)?
// endT < startT: the period crosses 0000Z (e.g. 2200-0300).
function _inDailyPeriod(m, startT, endT) {
  return endT >= startT ? (m >= startT && m <= endT) : (m >= startT || m <= endT);
}

// ═══════════════════════════════════════════════════════════════
// § 10 · UNIVERSAL NOTAM EVALUATION ENGINE
//        notam-notam-rules-reference.md §10
//
//  evalNotams(notams, role, etaMin, acftType, flightDateISO)
//
//  Returns a sorted array of issue objects ready for airport card display.
//  Each issue: { slot, level, text, active, notamRaw }
//
//  Display order per role:
//
//  ORIG (departure window):
//    1  Closed runways
//    2  Closed / wingspan-restricted taxiways
//    3  SID changes
//    4  Approach changes (procedure or minimums)
//    5  Alternate missed approach changes
//    6  All other NOTAMs active during the departure period
//    7  All other NOTAMs (outside period / informational)
//
//  DEST / ALT (arrival window):
//    1  Closed runways
//    2  U/S approaches (ILS/LOC/GS/GLS/RNAV unserviceable)
//    3  Approach changes (procedure or minimums)
//    4  Alternate missed approach changes
//    5  STAR changes
//    6  Closed / wingspan-restricted taxiways
//    7  Other NOTAMs active during the arrival period
//    8  All other NOTAMs (outside period / informational)
//
//  Highlighting:
//    RED   — closures (CLSD), unserviceable (U/S, OTS, INOP, UNUSBL)
//    YELLOW — restrictions, changes, limitations
//
//  Significant keywords within the NOTAM text are wrapped:
//    <span class="nt-red">KEYWORD</span>   for RED items
//    <span class="nt-yel">KEYWORD</span>   for YELLOW items
// ═══════════════════════════════════════════════════════════════

/**
 * Determine whether a NOTAM applies to the given aircraft.
 *
 * Replaces the taxiway-only _twyApplies with a comprehensive filter
 * covering all applicability constraints found in real NOTAM text.
 *
 * Conservative approach: when uncertain, return true (show the NOTAM).
 * Only return false when the NOTAM explicitly excludes this aircraft type.
 *
 * Sources:
 *   FAA AIP GEN 3.1 §5 — NOTAM applicability
 *   ICAO Doc 4444 App 6 — Q-line traffic codes (I/V/IV)
 *   ICAO Annex 14 Table 1-1 — Aerodrome reference codes
 *
 * @param {string} notamText   — raw NOTAM text (any case)
 * @param {object} acft        — aircraft profile object, as built by the aircraft-profile
 *                               module (buildAcftProfile). v1.12.0: not an object (a type
 *                               string, nothing) = unknown profile = NOTAM applies.
 * @param {function} [getWingspan] — v1.12.0: aircraft-profile getWingspan(icaoType) → metres | null,
 *                               passed in by the caller. Absent = every named type is unknown.
 * @returns {boolean}  true = NOTAM applies (show it); false = does not apply (suppress)
 */
function _acftApplies(notamText, acft, getWingspan) {
  // v1.12.0: the profile is the caller's object. No profile (a type string, nothing) = unknown
  // = fail-safe: the NOTAM is shown.
  if (!acft || typeof acft !== 'object') return true;
  const profile = acft;
  const nu = notamText.toUpperCase();

  // ── 1. Wingspan / width limits ─────────────────────────────────────────
  // Patterns: "WS 36M", "MAX WS 60M", "WINGSPAN 52M", "WIDTH LTD 36M",
  //           "MAX ACFT SPAN 60M", "WIDTH LIMITED TO 36M"
  const wsM = nu.match(
    /(?:MAX\s+)?(?:WINGSPAN|ACFT\s+SPAN|WS)\s*(?:LIMITED?\s+TO\s+|LTD\s+TO\s+|OF\s+)?:?\s*(\d+(?:\.\d+)?)\s*M\b|WIDTH(?:\s+\w+){0,3}\s+(\d+(?:\.\d+)?)\s*M\b/i
  );
  if (wsM) {
    const limitM = parseFloat(wsM[1] || wsM[2]);
    if (!isNaN(limitM)) {
      // Show NOTAM if our wingspan exceeds the limit (applies to us)
      return profile.ws > limitM;
    }
  }

  // ── 2. Max MTOW limits ─────────────────────────────────────────────────
  // Patterns: "MAX MTOW 75000KG", "ACFT MAX 5700 KG", "OVER 12500 LBS PROHIBITED"
  const mtowKgM = nu.match(/(?:MAX\s+)?(?:MTOW|TOW|TAKEOFF\s+WEIGHT|TOW)\s*(?:OF\s+)?(\d[\d,]*)\s*(?:T\b|TONNES?|KG)\b/i);
  if (mtowKgM) {
    const limitKg = parseFloat(mtowKgM[1].replace(/,/g,''));
    if (!isNaN(limitKg)) return profile.mtow > limitKg;
  }
  // Pounds: "ACFT OVER 12500 LBS PROHIBITED"
  const mtowLbsM = nu.match(/(?:ACFT\s+)?(?:OVER|ABOVE|GREATER\s+THAN|>)\s*(\d[\d,]*)\s*(?:LBS?|POUNDS?)\s+(?:PROHIBITED|NOT\s+AUTH|NA)\b/i);
  if (mtowLbsM) {
    const limitLbs = parseFloat(mtowLbsM[1].replace(/,/g,''));
    if (!isNaN(limitLbs)) return profile.mtow * 2.20462 > limitLbs;
  }

  // ── 3. Wake turbulence category restrictions ───────────────────────────
  // "HEAVY ACFT ONLY" — applies to Heavy and Super
  if (/\bHEAVY\s+ACFT\s+ONLY\b|\bFOR\s+HEAVY\s+ACFT\b|\bHEAVY\s+AND\s+SUPER\b/i.test(nu)) {
    return profile.wake === 'H' || profile.wake === 'J';
  }
  // "HEAVY ACFT NOT AUTH" / "HEAVY ACFT PROHIBITED" — applies to us (we are heavy)
  if (/\bHEAVY\s+ACFT\s+(?:NOT\s+AUTH|PROHIBITED|NA)\b/i.test(nu)) {
    return profile.wake === 'H' || profile.wake === 'J';
  }
  // "LIGHT ACFT ONLY" — does not apply to Heavy/Super
  if (/\bLIGHT\s+ACFT\s+ONLY\b|\bSMALL\s+ACFT\s+ONLY\b/i.test(nu)) {
    return profile.wake === 'L';
  }

  // ── 4. Aerodrome reference code restrictions ───────────────────────────
  // "CODE E AND F ACFT", "CAT F ACFT ONLY", "CODE E/F AIRCRAFT"
  const codeM = nu.match(/(?:CODE|CAT(?:EGORY)?)\s+([A-F](?:\s*(?:AND|\/|,)\s*[A-F])*)\s+(?:ACFT|AIRCRAFT)/i);
  if (codeM) {
    const codes = codeM[1].replace(/\s+/g,'').split(/AND|\/|,/i).map(s=>s.trim());
    return codes.includes(profile.code);
  }
  // "CODE F ONLY"
  const codeSingle = nu.match(/\bCODE\s+([A-F])\s+(?:ONLY|ACFT)\b/i);
  if (codeSingle) return codeSingle[1] === profile.code;

  // ── 5. Explicit type mentions ──────────────────────────────────────────
  // Patterns: "A380 PROHIBITED", "B747 AND ABOVE PROHIBITED", "B737 AND SMALLER ONLY"
  // Type mention regex — catches B7XX, A3XX, B7XXX, MD11, DC10 etc
  // P-07: Added B773 (Boeing 777-300), A306 (Airbus A300-600), A30B (A300B)
  // per FAA Order JO 7360.1K Aircraft Type Designators (effective 06/12/2025).
  // Include freighter and large-aircraft types used in restrictions.
  const TYPE_RE = /\b(A380|A388|B748|B744|B773|B77[WL]|B772|B778|B779|B76[234]|B75[23]|B73[5-9]|B37M|B38M|B39M|A32[0-1]|A31[89]|A33[23]|A33[89]|A34[23456]|A35[9K]|A306|A30B|MD11|DC10|BLCF)\b/gi;
  const typeMentions = [...nu.matchAll(TYPE_RE)].map(m => m[1].toUpperCase());
  if (typeMentions.length > 0) {
    const myType = profile.type.toUpperCase();
    // Direct match — NOTAM mentions our type
    if (typeMentions.includes(myType)) return true;
    // "X AND ABOVE PROHIBITED" — check if we are heavier/larger
    if (/\bAND\s+ABOVE\s+(?:PROHIBITED|NOT\s+AUTH|NA)\b/i.test(nu)) {
      // Use wingspan as proxy for "and above" — if we are larger than listed types, applies
      const listedWs = typeMentions.map(t => (typeof getWingspan === 'function' ? getWingspan(t.slice(0,4)) : null) || 0);   // v1.12.0: was (AIRCRAFT_DATA[…] || {}).ws || 0
      const maxListedWs = Math.max(...listedWs, 0);
      return profile.ws >= maxListedWs;
    }
    // "X AND SMALLER ONLY" — does not apply to us if we are larger
    if (/\bAND\s+SMALLER\s+ONLY\b/i.test(nu)) {
      const listedWs = typeMentions.map(t => (typeof getWingspan === 'function' ? getWingspan(t.slice(0,4)) : null) || 999);   // v1.12.0: was (AIRCRAFT_DATA[…] || {}).ws || 999
      const maxListedWs = Math.max(...listedWs, 0);
      return profile.ws <= maxListedWs;
    }
    // Type list with PROHIBITED/NOT AUTH — applies to us only if we are listed
    if (/\b(?:PROHIBITED|NOT\s+AUTHORIZED|NOT\s+AUTH|NA)\b/i.test(nu)) {
      return typeMentions.includes(myType);
    }
    // Type list with ONLY — applies to us only if we are in the list
    if (/\bONLY\b/i.test(nu)) {
      return typeMentions.includes(myType);
    }
    // P-05: DISREGARD [restriction] FOR [type list] — INVERTED applicability.
    // The restriction is WAIVED for listed types; applies to ALL others (including us if not listed).
    // FAA 7930.2U has no formal term for this; ICAO uses it for AIP exemption amendments.
    // Logic: if DISREGARD + restriction noun AND we are NOT in the exempt list → applies to us.
    if (/\bDISREGARD\b/i.test(nu) &&
        /\b(?:RESTR(?:ICTION)?|LIMIT(?:ATION)?|PROHIBIT(?:ION)?|WINGSPAN|WS\s+LIMIT)\b/i.test(nu)) {
      return !typeMentions.includes(myType); // restriction applies if we are NOT exempt
    }
  }

  // ── 6. Turbine / jet applicability ────────────────────────────────────
  // "JET ACFT PROHIBITED" — applies to us (we are turbine)
  if (/\b(?:JET|TURBOJET|TURBOFAN|TURBINE)\s+ACFT\s+(?:PROHIBITED|NOT\s+AUTH|NA)\b/i.test(nu)) {
    return profile.turbine; // applies to us if we are turbine (jet cargo always is)
  }
  // "PROP ACFT ONLY" / "PISTON ONLY" — does not apply to jets
  if (/\b(?:PROP(?:ELLER)?|PISTON)\s+(?:ACFT\s+)?ONLY\b/i.test(nu)) {
    return !profile.turbine;
  }

  // ── 7. No restricting qualifier found — applies to all aircraft ────────
  return true;
}

// ── Source: ICAO Doc 4444 App 6 / FAA AIP GEN 3.1 §5
const NM = {
  // ── Shared ──
  AD_CLSD:    /\bAD\s+CLSD\b|\bAIRPORT\s+CLSD\b/,
  // RWY_CLSD: match explicit RWY N CLSD or RWY ALL CLSD.
  // Also catches "RWY 06L/24R CLSD" and "RWY 06L CLSD EXC..." patterns.
  RWY_CLSD:   /\bRWY\s*(?:ALL\s+CLSD|\d{1,2}[LCRB]?(?:\s*(?:\/|AND)\s*\d{1,2}[LCRB]?)?\s+CLSD)\b/,
  RWY_ID:     /RW(?:Y)?\s*(\d{1,2}[LCRB]?(?:\s*(?:\/|AND)\s*\d{1,2}[LCRB]?)?)/,
  // RWY_ID_ALL: extract ALL runway identifiers from a NOTAM (for grouping)
  RWY_ID_ALL: /RW(?:Y)?\s*(\d{1,2}[LCRB]?)/gi,

  // ILS_RWY_EUR: Fallback runway extractor for European/ICAO AD2 format.
  // ICAO Annex 14 AD2 NOTAMs omit the RWY keyword: "ILS 07C DOWNGRADED", "ILS 25C OUT OF SVC".
  // Used as fallback when RWY_ID (which requires the RWY keyword) returns null.
  // Group 1 = runway identifier (e.g. "25C", "07C", "28L").
  ILS_RWY_EUR: /\b(?:ILS|LOC|GLS|RNAV|LNAV(?:\/VNAV)?|VOR|NDB|SRA)\s+(\d{1,2}[LCRB]?)\b/i,

  TWY_CLSD:   /\bTWY\s*[A-Z0-9]+(?:\s*[,\/]\s*[A-Z0-9]+)*\s+CLSD\b|\bFLW\s+TWY\s+CLSD\b/,
  TWY_RESTR:  /\bTWY\s+[A-Z0-9]+(?:\s*[,\/]\s*[A-Z0-9]+)*.*?(?:RESTR|RESTRICTED|WIDTH\s+LTD|WS\s+LTD|WINGSPAN|ACFT\s+SPAN|SPAN\s+LTD|MAX\s+WS|WS\s+\d+M|WINGSP)/i,
  TWY_ID:     /TWY\s+([A-Z0-9]+(?:\s*[,\/]\s*[A-Z0-9]+)*)/,
  TWY_WS:     /WS\s+(\d+(?:\.\d+)?)\s*M|WIDTH\s+(\d+(?:\.\d+)?)\s*M|MAX\s+WS\s+(\d+(?:\.\d+)?)\s*M|WINGSPAN\s+(\d+(?:\.\d+)?)\s*M/i,
  TWY_TYPE:   /(?:B7[0-9]{2}|A3[0-9]{2}|B[0-9]{3}[A-Z]?|A[0-9]{3}[A-Z]?)\b/g,

  // ── ORIG slots ──
  SID:        /\bSID\b[\s\S]{0,600}?(?:AMDT|CHANGE|INOP|CLSD|TEMP|PROC|PROC\s+CHANGE|NOT\s+AVBL|SUSPENDED|\bNA\b)/i,
  SID_NAME:   /\bSID\s+([A-Z]+\d[A-Z]?\b)/,

  // TKOF_MIN: Takeoff minimums / ODP (Obstacle Departure Procedure) changes.
  // These affect departure climb gradients and non-standard takeoff criteria per RWY.
  // Signals: "TAKEOFF MINIMUMS", "MINIMUM CLIMB OF xxx FT PER NM", "OBST DEP PROC", "ODP".
  // Runway extracted from first RWY xx[LCR] group in the NOTAM text.
  TKOF_MIN:   /\bTAKEOFF\s+MINIMUMS?\b|\bOBST(?:ACLE)?\s+DEP(?:ARTURE)?\s+PROC(?:EDURE)?|\bMINIMUM\s+CLIMB\s+OF\s+\d+\s+FT\s+PER\s+NM|\bCLIMB\s+GRADIENT\b/i,
  // Captures the climb rate when present (e.g. "460 FT PER NM") for label
  TKOF_MIN_RATE: /(\d+)\s*FT\s+PER\s+NM/i,

  // ── Tier 1: Precision approach / guidance equipment ─────────────────────
  // GS_US: Glide slope / glide path specifically unserviceable (ILS degrades to LOC-only)
  // P-02: Added OUT OF SVC/SERVICE per ICAO/European NOTAM convention (FAA 7930.2U §5-3-6)
  GS_US:      /\b(?:G[\/\-]?[SP]|GLIDE\s+(?:SLOPE|PATH)|GLIDESLOPE)\s*(?:U\/S|UNSERVICEABLE|OTS|INOP|INOPERATIVE|NOT\s+AVBL|UNUSBL|OUT\s+OF\s+(?:SVC|SERVICE))\b/i,

  // LOC_US: Localizer specifically unserviceable (named with full word)
  // P-02: Added OUT OF SVC/SERVICE
  LOC_US:     /\bLOCALIZ(?:ER|OR)\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL|OUT\s+OF\s+(?:SVC|SERVICE))\b/i,

  // APCH_US: entire approach system unserviceable (ILS/LOC/GLS/RNAV/LNAV/SRA/VOR/NDB)
  // P-02: Added OUT OF SVC/SERVICE (ICAO/European abbrev) + ON FLT CLBR (flight calibration
  //       = ILS transmitting but not approved for operations — 7930.2U §5-3-6.e)
  // P-03: European/ICAO AD2 format omits "RWY" keyword: "ILS 07C OUT OF SVC", "ILS 25C U/S"
  //       RWY token group now optional for the approach type + bare identifier combination.
  APCH_US:    /(?:(?:ILS(?:-LOC)?(?:,[\w-]+)*|LOC|GLS|RNAV|LNAV(?:\/VNAV)?|LNAV|LDA|SDF|NDB|VOR|GBAS|SRA)(?:\s+(?:[A-Z]\s+)?(?:(?:FOR\s+)?RWY\s+)?\d{1,2}[LCRB]?)?[,\s]+){1,4}(?:APPROACHES?\s+)?(?:(?:FOR\s+)?RWY\s+\d{1,2}[LCRB]?\s+)?(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL|UNRELIABLE|UNREL|SUSPENDED|OUT\s+OF\s+(?:SVC|SERVICE)|ON\s+FLT\s+CLB[R]?)\b/i,

  // ── Tier 2: DME — affects approach segments and missed approach climb ───
  // DME_US: DME unserviceable, including ILS DME, VOR/DME, standalone DME
  // Operationally: may raise DA/MDA on DME-required approaches; some Cat III require DME
  DME_US:     /\b(?:ILS\s+)?(?:VOR\/)?DME\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL|UNREL)\b|\bDME\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL)\b/is,

  // VORTAC_US: VORTAC unserviceable — TACAN component used for DME ranging
  VORTAC_US:  /\bVORTAC\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL)\b/i,

  // ── Tier 3: Marker beacons — OM/MM/IM affect decision altitude awareness ─
  // OM/MM/IM/LOM (compass locator) unserviceable
  // Atlas OFP text: "OM U/S", "OUTER MARKER INOP", "LOM OTS", "MM INOP"
  MARKER_US:  /\b(?:OUTER\s+MARKER|MIDDLE\s+MARKER|INNER\s+MARKER|COMPASS\s+LOCATOR|LOM|LMM|OM|MM|IM)\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL)\b|\b(?:OM|MM|IM|LOM|LMM)\s+(?:U\/S|OTS|INOP)\b/i,

  // ── Tier 4: GPS/GNSS/RAIM — affects all RNAV/RNP approaches ─────────────
  // GPS_US: GPS or GNSS signal unavailable or unreliable
  // Operationally: all RNP/RNAV/LPV/LNAV approaches become NA
  GPS_US:     /\b(?:GPS|GNSS|SATNAV)\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL|UNRELIABLE|UNREL|INTERFERENCE|DEGRADED)\b|\b(?:GPS|GNSS)\s+(?:SIGNAL\s+)?(?:UNRELIABLE|UNREL|DEGRADED|LOST|JAMMING|JAM)\b/i,
  // RAIM_NA: RAIM not available — RNP approaches require predictive RAIM
  RAIM_NA:    /\bRAIM\b.*?\b(?:NOT\s+AVBL|NOT\s+AVAILABLE|UNAVBL|NA\b|PREDICTED\s+OUTAGE|OUTAGE)\b/i,

  // ── Tier 5: Approach lighting — directly raises published minimums ───────
  // Source: FAA AIM §2-1-1; approach lighting categories affect ceiling/vis requirements
  // ALS_US: any approach lighting system unserviceable (raises MDA/DA by category)
  // Catches: ALS, ALSF-1/2, SSALS/R/F, MALSR/F, MALS, ODALS, RAIL, APCH LIGHTING SYSTEM
  // Also catches: SHORTENED (reduced), OUT OF TOLERANCE, PARTLY U/S
  ALS_US:     /\b(?:ALS[FR]?-?\d?|ALSF-[12]|SSALS?[FR]?|MALSR?[F]?|MALS\b|ODALS|RAIL|APPROACH\s+LIGHT(?:ING)?S?|APCH\s+LIGHT(?:ING)?(?:\s+SYSTEM)?|APCH\s+LGT)\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL|SHORTENED?|OUT\s+OF\s+TOLERANCE|PARTLY\s+U\/S|REDUCED?|RESTRICTED)\b/i,

  // REIL_US: Runway End Identifier Lights — unserviceable
  REIL_US:    /\bREIL\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL)\b/i,

  // PAPI_US: PAPI or VASI unserviceable — visual glide path indicator lost
  // Operationally: may raise minimums on visual approaches and some IFR procedures
  PAPI_US:    /\b(?:PAPI|VASI|PVASI|APAPI|T-VASIS?|AVASIS?)\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL)\b/i,

  // ── Tier 6: Runway lighting — affects all-weather operations ─────────────
  // HIRL/MIRL unserviceable — high/medium intensity runway edge lights
  // Operationally: may restrict operations to RVR limits where lighting is required
  RWY_LGTS_US:/\b(?:HIRL|MIRL|LIRL|REIL|HIL|MIL|RUNWAY\s+EDGE\s+LIGHTS?|RUNWAY\s+LIGHTS?|LEAD\s*OFF\s+LGT?S?|TKOF\s+HOLD\s+LGT?S?)\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL)\b/i,

  // RCLL_US: Runway centerline lights — required for Cat II/III and low-visibility ops
  RCLL_US:    /\b(?:RCLL?|RCLM|RUNWAY\s+(?:CENTERLINE|CENTRE\s+LINE)\s+LIGHTS?|CL\s+LIGHTS?)\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL)\b/i,

  // TDZ_US: Touchdown zone lights — Cat II/III requirement
  TDZ_US:     /\b(?:TDZL?|TDZ\s+LIGHTS?|TOUCHDOWN\s+ZONE\s+LIGHTS?)\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|NOT\s+AVBL|UNUSBL)\b/i,

  // ── Tier 7: Threshold displacement — affects declared distances ──────────
  // Displaced threshold changes landing distance available (LDA) — ops planning impact
  DSPLCD_THR: /\b(?:DSPLCD?\s+(?:THR|THLD?|THRESHOLD)|THRESHOLD\s+(?:RWY\s+\d{2}[LCRB]?\s+)?DISPLACED?|DISPLACED?\s+(?:THR|THLD?|THRESHOLD))\b/i,

  // ── APCH_CHG: approach procedure text changed, minimums raised, procedure suspended
  APCH_CHG:   /(?:ILS|LOC|GLS|RNAV|LDA|SDF|NDB|VOR|GBAS|IFR\s+APCH|INSTRUMENT\s+APCH|APCH\s+PROC|APPROACH\s+PROC).*?(?:AMDT|CHANGE|REVISED|TEMP|MINIMA\s+RAISED|DA\s+RAISED|MDA\s+RAISED|MIN\s+RAISED|PROC\s+NA|PROC\s+SUSPENDED|NOT\s+AUTHORIZED|CAT\s+[I]{1,3}\s+(?:NOT\s+AUTH|NA|SUSPENDED)|INCREASED\s+FR\s+\d)/i,
  APCH_MIN:   /(?:DA|DH|MDA|MDH|CAT\s+[I]{1,3})\s+(?:RAISED|INCREASED|AMENDED|CHANGED|REVISED)/i,

  // APCH_NAME: extract approach type + runway — extended to handle Atlas "ILS Z RWY 07" patterns
  // Group 1 = approach type/designator, Group 2 = runway
  APCH_NAME:  /(?:(ILS(?:\/DME)?\s*[A-Z]?|LOC|RNAV(?:\s*\([A-Z]+\))?\s*[A-Z]?|RNP(?:\/ILS\/DME)?\s*[A-Z]?|VOR(?:\/DME)?|NDB|LDA|GLS|GBAS))\s+(?:RWY\s*)?(\d{1,2}[LCRB]?)/i,
  // APCH_RWY: extract just the runway number from an approach NOTAM (for grouping)
  APCH_RWY:   /(?:ILS|LOC|GLS|RNAV|RNP|VOR|NDB|LDA|GBAS|GS|G\/S|G\/P|GP|IFR\s+APCH|APPROACH|IAP).*?RWY\s+(\d{1,2}[LCRB]?)/i,

  // APCH_TYPE_NA: a specific approach type (not the full ILS) is not available
  APCH_TYPE_NA: /(?:LOC\s+ONLY|BACKCOURSE.*(?:NA|NOT\s+AVBL|OTS)|VOR\s+APCH.*(?:NA|NOT\s+AVBL)|NDB\s+APCH.*(?:NA|NOT\s+AVBL)|CAT\s+I\s+ONLY|PRECISION\s+APCH.*(?:NA|NOT\s+AVBL))/i,

  // ALT_MINS_CHG: alternate minimums specifically changed
  ALT_MINS_CHG: /(?:ALTN\s+MINS?|ALTERNATE\s+MINS?|ALT\s+MINS?|ALTERNATE\s+MINIMUMS?).*?(?:CHANGE|CHANGED|REVISED|AMENDED|RAISED|INCREASED|NOT\s+STANDARD|NA\b|NOT\s+AVBL|N\/A)/i,

  ALT_MA:     /(?:ALTN\s+PROC|ALTN\s+MA\b|ALTERNATE.*MISSED|MISSED.*APCH.*(?:PROC|CHANGE|AMDT)|ALTN.*APCH\s+PROC|MA\s+PROC\s+ALTN|ALTN.*RWY.*PROC)/i,

  STAR:       /\bSTAR\b[\s\S]{0,600}?(?:AMDT|CHANGE|INOP|CLSD|TEMP|PROC|PROC\s+CHANGE|NOT\s+AVBL|SUSPENDED)/i,
  STAR_NAME:  /\bSTAR\s+([A-Z]+\d[A-Z]?\b)/,

  // ── Unserviceability keywords (RED) ──
  US_WORDS:   /\b(?:U\/S|UNSERVICEABLE|OTS|OUT\s+OF\s+SERVICE|INOP|INOPERATIVE|UNUSBL|UNUSABLE|NOT\s+AVBL|NOT\s+AVAILABLE|UNRELIABLE|UNREL)\b/i,
  // ── Closure keywords (RED) ──
  CLSD_WORDS: /\bCLSD\b|\bCLOSED\b/i,
  // ── Restriction/change keywords (YELLOW) ──
  RESTR_WORDS:/\b(?:RESTR|RESTRICTED|CHANGE|CHANGED|AMDT|AMENDED|REVISED|TEMP|TEMPORARY|LIMIT|LIMITED|RAISED|INCREASED|NOT\s+AUTH|NOT\s+AUTHORIZED|SUSPENDED|PROC\s+NA|CAT\s+[I]{1,3}\s+(?:NA|NOT\s+AUTH))\b/i,

  // ── Active NOTAM — generic active marker ──
  CURFEW:     /\bCURFEW\b|\bNOISE\s+ABATEMENT.*CLSD\b|\bLDG\s+CLSD\b|\bTKOF\s+CLSD\b/i,
  VOLCANIC:   /\bVOLCANIC\s+ASH\b/i,

  // NAVAID_US: VOR/NDB/DME/TACAN/VORTAC unserviceable or restricted.
  // P-02: Added OUT OF SVC/SERVICE (ICAO/European abbreviation).
  // P-08: Added ON MAINT(ENANCE) — FAA 7930.2U §5-3-4: maintenance shutdown = treat as U/S.
  // P-09: Added LTD TO USE — ICAO/Chinese format for partial navaid restriction
  //       (e.g. "VOR/DME ZQX LTD TO USE: U/S BTN RADIAL 090-185 DEG"). Shows only in
  //       specific sectors; operationally, the navaid cannot be relied upon fully.
  // P-09: Added NOT MNT / UNMONITORED — FAA 7930.2U §5-3-5c mandates "NOT MNT" phrase.
  //       Unmonitored ≠ U/S, but signals may be unreliable with no auto-shutdown protection.
  NAVAID_US:  /(?:VOR|NDB|DME|RNAV|TACAN|VORTAC|DVOR|DVOR\/DME|VOR\/DME).*?\b(?:U\/S|UNSERVICEABLE|OTS|INOP|UNUSBL|NOT\s+AVBL|UNREL|OUT\s+OF\s+(?:SVC|SERVICE)|ON\s+MAINT(?:ENANCE)?|LTD\s+TO\s+USE|NOT\s+MNT|UNMONITORED)\b/is,

  // NAV_FALSE_SIG: Navaid transmitting but NOT approved for operations.
  // P-04: Covers three distinct ICAO/FAA scenarios — all more dangerous than U/S because
  //       the navaid emits a signal that could mislead navigation if used:
  //   (a) "DO NOT USE" — explicit prohibition regardless of reason
  //   (b) "FALSE INDICATIONS POSS(IBLE)" — erroneous signal detected
  //   (c) "ON FLT CLBR" (on flight calibration) — 7930.2U §5-3-6.e: ILS/VOR under
  //       flight inspection; approaches NOT authorised during calibration.
  //   (d) "ON TEST" — European/ICAO: navaid undergoing commissioning tests, not operational.
  // Severity RED — higher operational risk than standard U/S.
  NAV_FALSE_SIG: /\bDO\s+NOT\s+USE\b|\bFALSE\s+INDICATIONS?\s+POSS(?:IBLE)?\b|\bON\s+FLT\s+CLB[R]?\b|\bON\s+TEST\b.*?\b(?:DO\s+NOT\s+USE|FALSE\s+INDICATIONS?)\b|\b(?:DO\s+NOT\s+USE|FALSE\s+INDICATIONS?)\b.*?\bON\s+(?:TEST|MAINT)\b/i,

  // ── Approach minimums / procedure changes ──
  // CAT_II_NA: Cat II or III approach explicitly unavailable → RED
  // Fixed: replaced [^A-Z]{0,20} (breaks under /i flag) with [^.]{0,30} to allow
  // text such as "AND III APCH RWY 28" between the CAT level and the status token.
  CAT_II_NA:  /CAT\s*I{2,3}[^.]{0,30}(?:NOT\s+AVBL|NOT\s+AVAILABLE|\bNA\b|SUSPENDED|OTS|U\/S|NOT\s+AUTH)/i,

  // IAP_CHG: IAP NOTAM with any amendment keyword
  IAP_CHG:    /(?:\bIAP\b|\bILS\b|\bLPV\b|\bLNAV\b|\bRNAV\b|\bRNP\b).*?(?:INCREASED\s+FR\s+\d|\bDA\b.*\/HAT|\bMDA\b.*\/HAT|\bPROC\s+NA\b|NOT\s+AVBL|AMDT\s+\d|\bDA\s+\d|\bMDA\s+\d|LPV\s+DA)/i,

  // ── FICON: runway/taxiway/ramp surface conditions ──────────────────────
  // FICON (Field Condition) NOTAMs report surface state for runways, taxiways, aprons.
  // Operationally critical for landing performance, braking, and ground movement.
  FICON:      /\bFICON\b/i,
  // FICON_POOR: conditions that reduce braking below "good" (ice, compacted ice, poor BA codes)
  FICON_POOR: /\bICE\b|\bICY\b|COMPACTED\s+ICE|FICON\s+[12][\/\s]|FICON\s+NIL\b/i,

  // ── ICAO Doc 8126 §6 / Annex 15 Appendix 4 — additional operational patterns ─────

  // LVP: Low Visibility Procedures in force — directly affects Cat II/III and all-weather ops.
  // ICAO Doc 8126 §6.3; Annex 14 §9.9. B747 Cat II/III requires LVP to be active.
  // Signals: "LVP IN FORCE", "LVP ACTIVATED", "LOW VIS PROC IMPLEMENTED"
  LVP:        /\b(?:LVP|LOW\s+VIS(?:IBILITY)?\s+(?:PROC(?:EDURES?)?|OPS?|OPERATIONS?))\b.*?\b(?:IN\s+FORCE|ACTIVATED?|IMPLEMENTED?|IMPOSED|INITIATED?|NOT\s+IN\s+FORCE|CANCELLED?)\b|\bLVP\s+(?:IN\s+FORCE|ACTIVATED?|CANCELLED?|NOT\s+IN\s+FORCE)\b/i,

  // ARFF_RED: ARFF/RFFS category reduced — may directly restrict B747 operations.
  // ICAO Annex 14 Table 9-1: B747 wingspan 60–65m → ARFF Category 9 minimum required.
  // Reduction below Cat 9 requires operator approval or prohibits operations.
  // Captures: "ARFF DOWNGRADED", "FIRE FIGHTING REDUCED", "ACFT RESCUE FIREFIGHTING STATUS DOWNGRADED"
  ARFF_RED:   /\b(?:ARFF|RFFS|RESCUE\s+(?:AND\s+)?FIRE\s*FIGHT(?:ING)?|FIRE\s*FIGHT(?:ING)?\s+(?:SERV(?:ICE)?|STATUS)?|CRASH\s+(?:FIRE|RESCUE)|AIRCRAFT\s+RESCUE|ACFT\s+RESCUE\s+FIRE\s*FIGHT(?:ING)?(?:\s+STATUS)?)\b.*?\b(?:REDUCED?|DECREASED?|CAT(?:EGORY)?\s*[1-8]\b|NIL|UNAVBL|NOT\s+AVBL|U\/S|DOWNGRADED?|LIMITED|SUSPENDED|DEGRADED)\b/i,

  // SNOWTAM_BA: SNOWTAM / GRF (Global Reporting Format) / braking action — landing performance.
  // ICAO Annex 15 Amendment 40 (Nov 2021): GRF replaced SNOWTAM field-condition reporting.
  // Covers: SNOWTAM header, RWYCC codes 0–3 (poor), BA POOR/NIL/FAIR, MU values, contamination.
  // Atlas Air OFP format: FICON N/N/N codes (e.g. "FICON 5/5/5 100 PCT DRY SN")
  SNOWTAM_BA: /\bSNOWTAM\b|\bBRAKING\s+ACTION\b.*?\b(?:POOR|NIL|FAIR|MEDIUM|GOOD|UNRELIABLE)\b|\bBA\b\s+(?:POOR|NIL|FAIR|MEDIUM|GOOD)\b|\bRWYCC\b\s+[0-3]\/|\bGRF\b.*RWY|\bMU\s*(?:VALUE)?[=:]?\s*\d+|\bSLIPPERY\b|\bCONTAMINATED\s+RUNWAY\b|\bRUNWAY\s+CONTAMINATED\b|\bRUNWAY\s+CONDITION\b.*?(?:POOR|NIL|ICE|SNOW|SLUSH|COMPACTED)|\bFICON\b\s+\d\/\d\/\d|\bFICON\b.*?(?:SN|ICE|ICY|SLUSH|COMPACTED|WET|DAMP)/i,

  // SNOWTAM_POOR: severity qualifier — RWYCC 0–2, BA NIL/POOR, or MU ≤ 40 → RED
  SNOWTAM_POOR: /\bRWYCC\s+[012]\/|\bBA\s+(?:NIL|POOR)\b|\bBRAKING\s+ACTION\b.*?\b(?:NIL|POOR)\b|\bMU\s*(?:VALUE)?[=:]?\s*(?:[0-3]\d)\b/i,

  // RNP_AR: RNP Authorization Required approach not available.
  // RNP AR is distinct from generic RNAV/RNP — requires special operator authorization.
  // Suspension directly eliminates precision approach capability for authorized operators.
  RNP_AR:     /\bRNP\s+AR\b.*?\b(?:NA\b|NOT\s+AVBL|NOT\s+AVAILABLE|SUSPENDED|OTS|U\/S|UNAVBL)\b|\bRNP\s+APCH?\b.*?\bAR\b.*?\b(?:NA\b|SUSPENDED|NOT\s+AVBL)\b/i,

  // DECL_DIST: Declared distances changed — affects departure/landing performance calculations.
  // ICAO Annex 14 §2.9. LDA reduction affects landing distances; TORA/TODA affect dep perf.
  // Includes restricted takeoff length and unavailable takeoff run signs.
  DECL_DIST:  /\b(?:DECLARED\s+DISTANCES?|TORA|TODA|ASDA|LDA)\b.*?\b(?:CHANGED?|REDUCED?|AMENDED?|REVISED?|NOW\s+[0-9]+|IS\s+[0-9]+\s*M|NOT\s+AVBL)\b|\bLDA\s+(?:REDUCED?|NOW|IS)\s+[0-9]+|\bRESTRICTED\s+AVBL\s+RWY\s+LENGTH\s+FOR\s+TKOF|\bAVBL\s+RWY\s+LENGTH\b.*?(?:REDUCED?|RESTRICTED|[0-9]+M)\b|\bTORA\s+SIGN\b.*?\bNOT\s+AVBL\b/i,

  // TRANS_ALT: Transition altitude or transition level change — affects altimetry procedures.
  // ICAO Doc 8126 §6 / Annex 15 Appendix 4 Part 1 §1.4. Affects QNH/QNE transition.
  TRANS_ALT:  /\b(?:TRANSITION\s+ALTITUDE?|TRANSITION\s+LEVEL)\b.*?\b(?:CHANGED?|AMENDED?|FROM\s+[0-9]+|NOW\s+(?:FL\s*)?\d+|IS\s+(?:FL\s*)?\d+)\b/i,

  // DISREGARD_RESTR: "DISREGARD [RESTRICTION/LIMITATION] FOR [type list]" — P-05
  // Semantic: the restriction EXISTS but is WAIVED for the listed types.
  // Aircraft NOT in the list (including ours) are still subject to the restriction.
  // This is an inverted-applicability construct — distinct from PROHIBITED/NOT AUTH.
  // Pattern fires when the NOTAM contains DISREGARD + a restriction noun + aircraft/type context.
  // _acftApplies() handles the type-list inversion check separately.
  DISREGARD_RESTR: /\bDISREGARD\b.*?\b(?:TAXI\s+RESTR(?:ICTION)?|LIMIT(?:ATION)?|PROHIB(?:ITION)?|WING\s*SPAN|WS\s+LIMIT|PCN\s+LIMIT)\b|\bDISREGARD\b.*?\b(?:FOR\s+ACFT|FOR\s+[A-Z][0-9]|EXEMPT(?:ION)?\s+FOR)\b/i,

  // NEW_INFRA: New infrastructure placed in operation — P-06
  // ICAO Annex 15 PERM NOTAMs announcing new taxiways, runways, or stands.
  // Operationally relevant: ATC uses new infra in clearances; crew must know routing.
  // "NEW TWY S19 SOUTH OF TWY S IN OPR" / "NEW RWY 15/33 IN OPR"
  NEW_INFRA:  /\bNEW\s+(?:TWY|TAXIWAY|RWY|RUNWAY|ACFT\s+STAND|STAND)\s+[A-Z0-9]+\b.*?\bIN\s+OPR\b|\bNEW\s+(?:TWY|TAXIWAY|RWY|RUNWAY)\s+[A-Z0-9]+\b.*?\bOPENED?\b/i,

  // FUEL_UNAV: Jet fuel unavailable or severely restricted.
  // Critical for cargo operations at remote/single-source fueling stations.
  // Affects alternate fuel planning and dispatch release.
  // Includes unavailable jet fuel and aviation gasoline.
  FUEL_UNAV:  /\b(?:JET\s+(?:FUEL|A-?1?)|JET-?A[1]?|AVJET|JETA[1]?|FUEL\s+\d{2,3}LL)\b.*?\b(?:NOT\s+AVBL|NOT\s+AVAILABLE|UNAVBL|UNAVAILABLE|SHORTAGE|RESTRICTED|SUSPENDED|NIL)\b|\bAD\s+AP\s+FUEL\s+NOT\s+AVBL\b/i,

  // BIRD_HAZARD: Bird activity / migration / strike hazard at AD.
  // ICAO Annex 14 §9.4 / Doc 8126 §6.5. Operationally significant for B747 — engine
  // ingestion risk during takeoff/landing, especially at coastal/agricultural AD.
  // Patterns: "BIRD ACT", "BIRD FLOCKS", "INCREASED BIRD", "BIRD STRIKE HAZARD", "MIGRATION"
  BIRD_HAZARD:/\bBIRD\s+(?:ACT(?:IVITY|IVITIES)?|FLOCKS?|STRIKES?|HAZARD|CONCENTRATION|MIGRATION)\b|\bINCREASED\s+BIRD\b|\bACTIVIT(?:Y|IES)\s+OF\s+BIRD\b|\bBIRD\s+STRIKE\s+HAZARD\b|\bWILDLIFE\s+(?:ACT(?:IVITY)?|HAZARD|ON\s+(?:AND\s+)?AROUND)\b/i,

  // MINIMA_INC: Operating minima raised — OCA/OCH/MOCA/MEA/DA increased due to obstacles.
  // ICAO Doc 8168 PANS-OPS / Doc 8126 §6.4. Directly affects approach minima and
  // landing decision altitude. Common at AD with active construction.
  // Patterns: "OCA(H) RAISED/INCREASED", "MOCA INCREASED", "DA INCREASED", "MINIMA INCREASED"
  // Also captures intervening segment description: "MOCA ON ... SEGMENT ... INCREASED TO"
  MINIMA_INC: /\b(?:OCA\s*\(?\s*[HO]?\s*\)?|OCH|MOCA|MEA\b|DA\b|MDA|MINIMA?)\s*(?:[\w\s\.,()\/-]+?)?\s+(?:VALUES?\s+)?(?:RAISED|INCREASED|AMENDED?|REVISED?|CHANGED?)\b|\bCHANGE\s+OF\s+OPR\s+MINIMA\b|\b(?:CAT\s+[A-D](?:-[A-D]L?)?)\s+INCREASED\s+TO\b|\bINCREASE\s+(?:LPV|LNAV(?:\/VNAV)?|S-ILS|S-LOC|RNP)\b|\b(?:MOCA|MEA|OCA|OCH)\b[^.]*?\bINCREASED\s+TO\b/i,

  // CAT_DG: ILS/Cat capability downgraded (Cat III→II, Cat II→I, etc).
  // Directly affects authorized approach category. ICAO Annex 10 / Doc 8168.
  // B747 with Atlas Air OpsSpec C060 must verify Cat II/III capability before approach.
  // Patterns: "ILS RWY xx DOWNGRADED", "CAT III/II/I U/S", "CAT II AND III NOT AUTH"
  // Fixed 4th alt: allow "APCH RWY XX" between CAT level and NOT AUTH using [^.]{0,30}
  CAT_DG:     /\bILS\s+RWY\s*\d{1,2}[LCRB]?\s+DOWNGRADED\b|\bCAT\s+(?:I{1,3}|[123])\s+(?:AND\s+)?(?:I{1,3}|[123])\s+(?:APCH\b\s+)?(?:U\/S|UNSERVICEABLE|NOT\s+AUTH|NOT\s+AVBL|SUSPENDED)\b|\bDOWNGRADED\s+TO\s+(?:CAT\s+)?(?:I{1,3}|[123])\b|\bCAT\s+I{2,3}\s+(?:AND\s+I{2,3}\s+)?(?:OPS?|APCH)?[^.]{0,30}(?:NOT\s+AUTH|U\/S|SUSPENDED)/i,

  // PCR/PCN: Pavement strength rating change.
  // ICAO Annex 14 Vol I §2.6 (PCN) and Amdt 17-B (PCR, effective Nov 2024).
  // PCR replaced PCN in 2024 ICAO methodology. Affects max allowable aircraft weight.
  // Patterns: "RWY PCR/PCN CHANGED", "PCR/PCN [number]/[code]"
  PCR_CHG:    /\bPC[RN]\b\s+(?:CHANGED?|REVISED?|AMENDED?|REDUCED?|TO\s+READ|IS\s+NOW)\b|\bRWY\s*\d{1,2}[LCRB]?(?:\s*\/\s*\d{1,2}[LCRB]?)?\s+PC[RN]\b|\bPC[RN]\s+\d+\/[A-Z]\/[A-Z]\/[A-Z]\/[A-Z]\b/i,

  // RESA: Runway End Safety Area dimensions changed.
  // ICAO Annex 14 §3.5. RESA shorter than published affects landing performance margin
  // and may restrict operations under wet/contaminated conditions.
  RESA_CHG:   /\bRESA\b\s+(?:DIMENSIONS?\s+)?(?:CHANGED?|REDUCED?|AMENDED?|REVISED?|SHORTENED?|LENGTH\s+\d+M)\b|\bRUNWAY\s+END\s+SAFETY\s+AREA\b.*?(?:CHANGED?|REDUCED?|AMENDED?)/i,

  // DEICE_LTD: De-icing/anti-icing capability limited or unavailable.
  // ICAO Doc 9640 / FAA AC 120-58. Affects winter operations dispatch and turnaround.
  // Ground handling restrictions can affect several airports.
  DEICE_LTD:  /\b(?:DE-?ICING|ANTI-?ICING|DEICE|ANTIICE)\b.*?\b(?:NOT\s+AVBL|UNAVBL|REDUCED?|LIMITED|LTD|NIL|U\/S|UNAVAILABLE|SUSPENDED|NO\s+(?:TRANSIENT\s+)?(?:DE-?ICING|CAPAB))\b|\bNO\s+(?:TRANSIENT\s+)?DE-?ICING\s+(?:CAPAB|AVBL)/i,

  // BEACON_US: Aerodrome rotating beacon out of service.
  // ICAO Annex 14 §5.3.3. Required for night ops at uncontrolled AD; signals AD position.
  BEACON_US:  /\b(?:ROTATING\s+BEACON|AERODROME\s+BEACON|AD\s+BEACON|ABN)\b.*?\b(?:U\/S|UNSERVICEABLE|OTS|OUT\s+OF\s+(?:SVC|SERVICE)|INOP|NOT\s+AVBL|UNUSBL)\b/i,
};

/**
 * Wrap a keyword match in a highlight span.
 * @param {string} text   - Full NOTAM text (plain)
 * @param {string} level  - 'red' | 'yellow'
 * @param {RegExp} keyRe  - Pattern whose first match to highlight
 * @returns {string}      - HTML with the match wrapped in a span
 */
function _hlText(text, level, keyRe) {
  const cls = level === 'red' ? 'nt-red' : 'nt-yel';
  const escaped = text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  if (!keyRe) return escaped;
  return escaped.replace(keyRe, (match) =>
    `<span class="${cls}">${match.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</span>`
  );
}

/**
 * Escape HTML in a string.
 * @param {string} s
 * @returns {string}
 */
function _esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

/**
 * Check if a taxiway restriction applies to this aircraft type.
 * Returns true if:
 *   - No specific type/wingspan mentioned (applies to all)
 *   - A wingspan limit is mentioned AND the aircraft exceeds it
 *   - A specific aircraft type list is mentioned AND the aircraft type matches
 *
 * @param {string} notamText - NOTAM body
 * @param {string} acftType  - ICAO type designator e.g. 'B738'
 * @param {function} [getWingspan] - v1.12.0: aircraft-profile getWingspan, passed in. Absent = type unknown.
 * @returns {boolean}
 */
function _twyApplies(notamText, acftType, getWingspan) {
  const nu = notamText.toUpperCase();
  // Match wingspan/width limit with optional words between keyword and value
  // Handles: "WS 36M", "WIDTH LTD 36M", "MAX WS 36M", "WINGSPAN 36M", "WIDTH LIMITED TO 36M"
  const wsM = nu.match(/(?:MAX\s+)?WS\s+(\d+(?:\.\d+)?)\s*M\b|WIDTH(?:\s+\w+){0,3}\s+(\d+(?:\.\d+)?)\s*M\b|WINGSP(?:AN)?\s+(?:\w+\s+){0,2}(\d+(?:\.\d+)?)\s*M\b/);
  if (wsM) {
    const limitM = parseFloat(wsM[1] || wsM[2] || wsM[3]);
    const acWs   = typeof getWingspan === 'function' ? getWingspan(acftType) : null;   // v1.12.0: was getWingspan(acftType) of this module's table
    if (acWs !== null) {
      return acWs > limitM; // applies if our wingspan exceeds limit
    }
    return true; // limit present but type unknown — be conservative
  }

  // Check explicit type mentions (e.g. "RESTRICTED TO B737 TYPE AND ABOVE")
  const typeMatches = [...nu.matchAll(NM.TWY_TYPE)];
  if (typeMatches.length) {
    // If our type is explicitly mentioned, restriction applies
    const acUpper = (acftType || '').toUpperCase();
    return typeMatches.some(m => acUpper.startsWith(m[0].replace(/[^A-Z0-9]/g,'').slice(0,3)));
  }

  // No type/wingspan qualifier — applies to all
  return true;
}

/**
 * Determine the display slot for a NOTAM given the airport role.
 *
 * Returns:
 *   { slot: number, level: 'red'|'yellow', label: string, keyRe: RegExp|null }
 *
 * ORIG slots 1–7 / DEST|ALT slots 1–8.
 * Slot 99 = skip (not applicable).
 *
 * @param {string} nu       - NOTAM text uppercased
 * @param {string} notamRaw - Original NOTAM text
 * @param {string} role     - 'ORIG' | 'DEST' | string (alt)
 * @param {string} acftType - ICAO type
 * @param {boolean} active  - Is this NOTAM active during the ETA/dep window?
 * @param {function} [getWingspan] - v1.12.0: aircraft-profile getWingspan, passed to _twyApplies
 * @returns {{ slot:number, level:string, label:string, keyRe:RegExp|null }}
 */

/**
 * Extract approach type(s) from a NOTAM string for use in labels.
 * Returns concise approach type string (e.g. "ILS", "LPV", "LOC/LNAV",
 * "ILS CAT II/III", "LNAV/VNAV") or null if not identifiable.
 * @param {string} nu - Upper-cased NOTAM text
 * @returns {string|null}
 */
function _apchTypeLabel(nu) {
  // Pre-normalize compound patterns
  const norm = nu
    .replace(/\bILS-LOC\b/gi, 'ILS')
    .replace(/\b(ILS\s+CAT\s+I{1,3})\s+AND\s+(I{1,3})\b/gi, (_, a, b) => `${a} ILS CAT ${b}`);

  const re = /\b(RNAV\s*\(\s*RNP\s*\)|RNAV\s*\(\s*GPS\s*\)|RNP\s+AR|RNP\s+ILS\/DME|ILS\s*(?:\/\s*DME\s*)?(?:OR\s+LOC\s*)?(?:CAT\s+I{1,3})?|ILS|LNAV\/VNAV|LNAV|LPV|LOC|SRA|GLS|GBAS|VOR(?:\/DME)?|NDB|LDA|RNP)\b/ig;

  const seen = new Set(), tokens = [];
  let m;
  while ((m = re.exec(norm)) !== null) {
    const tok = m[1].replace(/\s+/g, ' ').trim().toUpperCase();
    if (!seen.has(tok)) { seen.add(tok); tokens.push(tok); }
  }

  // Collapse multiple ILS CAT variants into single compound token
  const ilsCats = tokens.filter(t => /^ILS CAT/.test(t));
  let collapsed = [...tokens];
  if (ilsCats.length > 1) {
    const nums = ilsCats.map(t => t.replace('ILS CAT ', ''))
                        .map(r => r === 'III' ? 3 : r === 'II' ? 2 : 1).sort();
    const suffix = nums.map(n => n === 3 ? 'III' : n === 2 ? 'II' : 'I').join('/');
    collapsed = tokens.filter(t => !/^ILS CAT/.test(t));
    collapsed.unshift(`ILS CAT ${suffix}`);
  }

  // Remove redundancies
  if (collapsed.some(t => /^ILS CAT/.test(t))) collapsed = collapsed.filter(t => t !== 'ILS');
  if (collapsed.includes('LNAV/VNAV'))          collapsed = collapsed.filter(t => t !== 'LNAV');

  const top = collapsed[0] || null;
  if (!top) return null;
  // If top type already contains "/" (compound), return it alone — avoids over-long labels
  if (top.includes('/')) return top;
  const second = collapsed[1];
  return second ? `${top}/${second}` : top;
}

// P-27. A subject is one runway list, optionally introduced by a procedure.
// Keep offsets into the rule text. A list can share an action, but the next
// subject starts a new scope (in particular for climb figures).
const _endId = '(?:3[0-6]|[12]\\d|0?[1-9])[LCRB]?';
const _designator = '(?:RWYS?|RUNWAYS?|RW)';
const _procedure = '(?:ILS(?:-LOC|/DME)?(?: OR LOC)?|LOC(?: BC)?|RNAV(?: *\\((?:GPS|RNP)\\))?|RNP(?: AR|/ILS/DME)?|VOR(?:/DME)?|NDB|GLS|GBAS|LDA|SDF|SRA|RADAR(?= +RW)|LNAV(?:/VNAV)?|LPV)(?: CAT I{1,3}[ABC]?)?(?: [A-Z])?';
const _subject = new RegExp('\\b(?:(' + _procedure + ')(?: (?:APCH|APPROACH)(?: FOR)?)? +(?:' +
  _designator + ' *)?|' + _designator + ' *)(' + _endId + '\\b(?: *(?:, *(?:AND )?|/|&|\\bAND\\b|\\bOR\\b|-) *(?:' +
  _designator + ' *)?' + _endId + '\\b)*)', 'g');
const _place = /\b(?:(?:N|S|E|W|NE|NW|SE|SW|NORTH|SOUTH|EAST|WEST|LEFT|RIGHT|END|EDGE|SIDE|ABM|ABEAM|SHORT|THR|THRESHOLD) OF|NEAR|TOWARDS?|BEYOND|ADJ TO|ABM|PARALLEL TO|CROSSING|VIA|OFF|DIST FROM|FROM (?:THE )?THR) (?:THE )?$/;
const _outage = /\b(?:U\/S|UNSERVICEABLE|OTS|INOP(?:ERATIVE)?|NOT AVBL|UNUSBL|OUT OF (?:SVC|SERVICE))\b/;
const _gpsCondition = /\b(?:N\/?A|NOT AUTHORIZED) +EXC(?:EPT)?\b[^.;]{0,90}?\bRNAV\b(?: SYSTEMS?)? *(?:WITH |USING |\( *)?GPS\b/;
const _takeoff = /\b(?:TAKE[ -]?OFF|TKOF) (?:MINIMUMS?|MINS?|OBST(?:ACLE)? NOTES?)\b/;
const _light = /\b(?:PAPI|VASI|APAPI|REIL|MALSR?|ALSF?[-\d]*|RCLL?|TDZL?|HIRL|MIRL|LIRL|LGT[S]?|LIGHT(?:ING|S)?)\b/;
const _climb = /(\d+(?:\.\d+)?) *FT *(?:PER|\/) *NM\b/g;

function _runwaySubjects(text) {
  const hits = [];
  for (const m of text.matchAll(_subject)) {
    const prior = text.slice(0, m.index);
    const clause = prior.split(/[.;]/).pop();
    const name = m[1] || '';
    const ends = m[2].match(new RegExp(_endId, 'g')).map(s => s.replace(/^(\d)([LCRB]?)$/, '0$1$2'));
    const location = _place.test(prior) || /\b(?:BTN|BETWEEN|FROM) $/.test(prior) ||
      /\b(?:MISSED (?:APCH|APPROACH)|MISSED APPROACH PROCEDURE)\b/.test(clause) ||
      (!name && /\b(?:TWY|TAXIWAY)\b.*\b(?:BTN|BETWEEN|FROM|TO|AT|AND)\b/.test(clause) && !NM.CLSD_WORDS.test(clause));
    // Two different procedure names may share a single following runway list.
    const names = [name];
    if (name) {
      const previousName = new RegExp('\\b(' + _procedure + ')(?:, *| (?:AND|OR) )$');
      let prefix = prior, earlier;
      while ((earlier = prefix.match(previousName))) {
        names.unshift(earlier[1]);
        prefix = prefix.slice(0, earlier.index);
      }
    }
    hits.push({ start: m.index, end: m.index + m[0].length, ends, names, name, location });
  }
  for (let n = 0; n < hits.length; n++) {
    const h = hits[n];
    h.before = text.slice(n ? hits[n-1].end : 0, h.start);
    h.after = text.slice(h.end, hits[n+1]?.start).trim();
  }
  return hits;
}

// A closure can give its subjects before the verb or in a following list.
// Parentheses and boundary clauses describe the segment, not extra closures.
function _taxiSubjects(clause, after) {
  const marker = /\b(?:TWYS?|TAXIWAYS?)\b/;
  const start = clause.search(marker);
  if (start < 0) return null;
  const before = clause.slice(0,start);
  const head = clause.slice(start).replace(marker,'').trim();
  const portion = /\b(?:PORTION|SECTION|SEGMENT) OF $/.test(before);
  if (/\bNOT ALL $/.test(before) || /\b(?:AT|VIA|NEAR|OFF|ADJ TO|ALONG|BTN|BETWEEN|FROM|TO|ON) $/.test(before) ||
      /\b(?:STANDS?|APRONS?|APN|GATES?|RAMP|PARKING)\b/.test(before) && !portion && !/\bAND $/.test(before)) return null;
  if ((/\bALL (?:THE )?$/.test(before) && !head.replace(/^(?:IS|ARE)$/,'')) ||
      /^ALL(?: IS| ARE)?$/.test(head)) return 'ALL';

  const phonetic = /^(?:ALFA|ALPHA|BRAVO|CHARLIE|DELTA|ECHO|FOXTROT|GOLF|HOTEL|INDIA|JULIETT?|KILO|LIMA|MIKE|NOVEMBER|OSCAR|PAPA|QUEBEC|ROMEO|SIERRA|TANGO|UNIFORM|VICTOR|WHISKEY|X-?RAY|YANKEE|ZULU)(?: ?\d+)?\b/;
  const names = new Set();
  // Consume boundary endpoints before recognizing the next explicit subject.
  function read(list) {
    let subject = '', endpoints = 0, seen = false;
    for (const token of list.split(/\s+/)) {
      if (endpoints === 1 && seen && marker.test(token)) {
        collect(subject);
        subject = '';
        endpoints = 0;
      }
      if (/^(?:BTN|BETWEEN|FROM|FM|TO|AT|BEYOND|OF|EXC|EXCEPT)$/.test(token)) {
        endpoints = /^(?:BTN|BETWEEN|FROM|FM)$/.test(token) ? 2 : 1;
        seen = false;
      } else if (!endpoints) subject += ' '+token;
      else if (endpoints === 2 && token === 'AND') { endpoints--; seen = false; }
      else if (token && !marker.test(token)) seen = true;
    }
    collect(subject);
  }
  function collect(partList) {
    const subject = partList.split(/\bAND (?:STANDS?|GATES?|APRONS?|APN)\b/)[0];
    if (/\b(?:APRONS?|STANDS?|RAMP|GATES?|APN|LGTS?|LIGHTS?|LIGHTING|MARKINGS?)\b/.test(subject)) return;
    for (const part of subject.split(/[,/&+]|\b(?:AND|OR)\b|(?:^|\s)T(?:WY|AXIWAY)S?\b/)) {
      const id = part.trim().match(phonetic) || part.trim().match(/^(?:[A-Z]{1,2}(?:\d{1,3}[A-Z]?)?|\d{1,3}[A-Z]?)(?:-(?:[A-Z]{1,2}\d{0,3}|\d{1,3}))*\b/);
      if (id && !/^(?:IS|OF|IN|ON|BY|AT|TO|FM|OR|IF|AS|NO|UP)$/.test(id[0])) names.add(id[0]);
    }
  }
  if (!head && (/\b(?:FLW|FOLLOWING) $/.test(before) || /^[^.;]*:/.test(after))) {
    const list = after.replace(/^[^.;]*?:/, '').replace(/\([^()]*\)/g,' ');
    for (const entry of list.split(/(?:^|[.;] *)\d+[.)] *|[.;]\s*|\s+-\s+/)) {
      if (!marker.test(entry)) continue;
      read(entry.slice(entry.search(marker)));
    }
    if (!names.size) return undefined; // unreadable list, keep the prior label
  } else {
    const list = head.replace(/\([^()]*\)/g,' ');
    for (const segment of list.split(/[,;] *(?=T(?:WY|AXIWAY)S? )/)) read(segment);
    if (!names.size && !/\b(?:STANDS?|APRONS?|RAMP|APN|GATES?|LGTS?|LIGHTS?|LIGHTING|MARKINGS?)\b/.test(head)) return undefined;
  }
  return names.size ? [...names].join(',') : null;
}

// Read the subject of a closure before looking at the boundaries of the
// closed portion. A runway in a taxiway boundary is never the closed surface.
function _closures(text, hits, orig, fallback) {
  const rows = [];
  const exception = /\bEXC(?:EPT(?:IONS?)?)?\b/.test(text) ? ' — EXC, CHECK NOTAM' : '';
  const close = rwy => rows.push({ slot: 1, level: 'red', keyRe: NM.CLSD_WORDS, rwy,
    label: (rwy ? 'RWY ' + rwy : 'ALL RWYS') + ' CLSD' + exception });
  let previous = 0;
  for (const m of text.matchAll(/\b(?:CLSD|CLOSED)\b/g)) {
    const left = text.slice(0, m.index);
    const start = Math.max(left.lastIndexOf('.') + 1, left.lastIndexOf(';') + 1, previous);
    previous = m.index + m[0].length;
    const clause = left.slice(start).trimEnd();
    if (/\b(?:ALL (?:THE )?(?:RWYS?|RUNWAYS?)|(?:RWYS?|RUNWAYS?) ALL)(?: ARE| IS)?$/.test(clause)) {
      close(null);
      continue;
    }
    const local = hits.filter(h => h.start >= start && h.end <= m.index);
    const twy = /\b(?:TWYS?|TAXIWAYS?)\b/.exec(clause);
    const head = local.find(h => !h.location && !h.name && !/\b(?:OPEN|IN SERVICE|LGTS?|LIGHTS?)\b/.test(h.after.split(/\b(?:CLSD|CLOSED)\b/)[0]));
    const taxiFirst = twy && (!head || twy.index + start < head.start);
    const boundary = taxiFirst && /\b(?:BTN|BETWEEN|FROM|UP TO|TO|END OF|AT)\b/.test(clause.slice(twy.index));
    const tail = head && left.slice(head.end).trim();
    if (head && !boundary && /^(?:(?:IS|ARE|BOTH|NOW|TEMP(?:ORARILY)?) *)?(?:(?:BTN|BETWEEN|FROM|AT|INCLUDING|AND)\b.*)?$/.test(tail)) {
      head.ends.forEach(close);
    } else if (!boundary) {
      // Retain a direct closure even after other runway references in the
      // same sentence, but never infer a closure from a location alone.
      const direct = local.find(h => !h.location && !h.name && !left.slice(h.end).trim());
      if (direct) direct.ends.forEach(close);
    }
    if (twy && (taxiFirst || /\bAND (?:TWY|TAXIWAY)\b/.test(clause) && !/\b(?:BTN|BETWEEN|FROM)\b/.test(tail))) {
      const ids = _taxiSubjects(clause,text.slice(previous));
      if (ids) rows.push({ slot: orig ? 3 : 6, level: 'yellow', label: 'TWY ' + ids + ' CLSD', keyRe: NM.CLSD_WORDS });
      else if (ids === undefined && /^TWY .* CLSD$/.test(fallback.label) && !/\b(?:AND|OR|ALL)\b/.test(fallback.label)) rows.push(fallback);
    }
  }
  return rows;
}

// Only the aid immediately governed by the outage participates. Recognise
// identifier-first and type-first forms, including a parenthesised identifier.
function _aidOutages(text, orig) {
  const rows = [];
  let masked = '', offset = 0;
  const type = '(?:VOR/DME|VORTAC|VOR|DME|TACAN|NDB)';
  const ident = '(?: +(?!(?:VOR|DME|NDB|TACAN|VORTAC)\\b)(?:IDENT? +)?\\(?([A-Z][A-Z0-9]{1,3})\\)?)?';
  const frequency = '(?: +(?:FREQ |CH )?\\d{2,4}(?:\\.\\d+)?(?: *MHZ| *KHZ|[XY])?)?';
  const re = new RegExp('\\b(' + type + ')\\b' + ident + frequency + ' *(?:IS )?' + _outage.source, 'g');
  for (const m of text.matchAll(re)) {
    const prior = text.slice(0,m.index);
    const front = prior.match(/\b([A-Z0-9]{2,4})\)? *$/);
    const navId = prior.match(/\bNAV ([A-Z0-9]{2,4})\b(?: [A-Z/]+)? $/);
    const id = m[2] && !/^(?:IS|FREQ|CH)$/.test(m[2]) ? m[2] : navId?.[1] || front?.[1];
    if (m[2] && /^(?:APCH|RWY|PROC|ONLY|NOT|GS|LOC|ILS|AND|OR|VOR|DME|NDB)$/.test(m[2])) continue;
    if (/\b(?:ILS|LOC|APCH|APPROACH)[ /]$/.test(prior) && m[1] === 'DME') continue;
    // Keep offsets stable, but prevent the approach and GPS rules from
    // treating the aid's outage verb as their own.
    masked += text.slice(offset, m.index) + ' '.repeat(m[0].length);
    offset = m.index + m[0].length;
    const known = id && !/^(?:IS|NAV|TO|THE|AND|OR|OF|DUE|FOR|IN|ON|AT|ACFT|WITH|USE|IAP|FROM|RWY|NOT|PROC|APCH|ILS|LOC|FIX|VOR|DME|NDB|[0-9]+[LRC]?)$/.test(id);
    rows.push({ slot: orig ? 5 : 2, level: 'yellow', rwy: null, keyRe: NM.US_WORDS,
      label: (known ? id+' ' : '') + m[1] + ' U/S' });
  }
  return { rows, masked: masked + text.slice(offset) };
}

function _takeoffRows(text, subjects, orig) {
  const byEnd = new Map();
  const note = /\bOBST(?:ACLE)? NOTES?\b/;
  const section = text.search(/\b(?:TKOF |TAKEOFF )?OBST(?:ACLE)? NOTES? *(?::|RWY)/);
  for (const h of subjects) {
    const rates = [...h.after.matchAll(_climb)];
    const parts = [];
    for (const [index, rate] of rates.entries()) {
      if (index) {
        const last = rates[index-1];
        const link = h.after.slice(last.index + last[0].length, rate.index);
        parts.push(/\bTHEN\b/.test(link) ? ' THEN ' : /\bOR\b/.test(link) ? ' OR ' : ', ');
      }
      parts.push(rate[1]+'FT/NM');
    }
    const obstacle = (section >= 0 && h.start > section) || note.test(h.after.split(/[;.]/)[0]) ||
      /\bOBST(?:ACLE)? NOTES? *:? *$/.test(h.before);
    for (const rwy of h.ends) {
      if (!byEnd.has(rwy)) byEnd.set(rwy, { rates: new Set(), obstacle: false });
      const entry = byEnd.get(rwy);
      if (parts.length) entry.rates.add(parts.join(''));
      if (obstacle) entry.obstacle = true;
    }
  }
  return Array.from(byEnd, ([rwy, entry]) => ({
    slot: orig ? 2 : 3, level: 'yellow', rwy, keyRe: NM.RESTR_WORDS,
    label: 'TKOF MIN RWY '+rwy+(entry.rates.size ? ' '+[...entry.rates].join(', ') :
      entry.obstacle ? ' — OBSTACLE NOTE' : ''),
  }));
}

// Titles establish scope independently of punctuation. Only a bare end
// requires affirmative approach evidence in its own action.
const _unchanged = /\b(?:UNCHANGED|UNAFFECTED|NOT (?:AFFECTED|CHANGED|AMENDED)|NO (?:\w+ ){0,3}(?:CHANGES?|AMENDMENTS?|EFFECT|IMPACT))\b/;
const _approachLabel = row => !/^ALT MA /.test(row.label) &&
  /PROC CHANGE|APCH TYPE CHG|MINIMA RAISED|CAT II\/III N\/A/.test(row.label);

const _procedureAction = /\b(?:AMDT|AMEND(?:ED|MENT)?|REVISED|CHANGED?|RESTRICTED|RESTR|SUSPENDED|WITHDRAWN|RAISED|INCREASED|UNAVAILABLE|UNAVBL|N\/?A|NOT (?:AUTH(?:ORI[ZS]ED)?|AVBL|AVAILABLE|PERMITTED|ALLOWED)|M?D[AH] \d+|OCH \d+|OCA \d+|MINIMUM ALT(?:ITUDE)? \d+|NOT USABLE)\b/;
const _departureOnly = /\b(?:DEPS?|DEPARTURES?|SIDS?|ODP|TKOF|TAKE[ -]?OFF|CLIMB GRADIENT)\b/;
const _physical = /\b(?:APPROACH|APCH) (?:END|AREA|ZONE|PATH|SURFACE|SIDE|THR|THRESHOLD|LIGHTS?|LIGHTING|LGTS?)\b|\b(?:MARKINGS?|RESA|COORDINATES?|BIRDS?)\b|\b(?:OBST(?:ACLE)?|CRANE) (?:HEIGHT|HGT|ELEVATION|POSITION)\b/;

function _unchangedProcedure(s) {
  const match = _unchanged.exec(s);
  if (!match) return false;
  // A category qualifies only its own minimum.
  const preceding = s.slice(0,match.index);
  return !/\bCATS? [A-E]\b/.test(preceding.split(/[.;]/).pop()) &&
    !(NM.MINIMA_INC.test(preceding) && /\b[A-E]\b/.test(preceding));
}

function _bareApproach(s) {
  if (_unchangedProcedure(s) || _physical.test(s) || _departureOnly.test(s)) return false;
  if (NM.APCH_TYPE_NA.test(s) || NM.CAT_II_NA.test(s) || NM.APCH_US.test(s)) return true;
  return /\b(?:IAP|APCH|APPROACH|ILS|RNAV|RNP|LNAV|LPV|PRECISION|M?D[AH]|OCA|OCH|MINIMA|MINIMUMS?|MINS)\b/.test(s) &&
    (_procedureAction.test(s) || NM.RESTR_WORDS.test(s) || (_outage.test(s) && !_light.test(s)));
}

function _approachActions(hits, text, fallback) {
  const actions = new Map();
  const iap = /\bIAP\b/.test(text);
  const procedure = /\b(?:APCH|APPROACH) PROC(?:EDURE)?S?\b/.test(text);
  // Adjacent titles form a list even across full stops. A directive inside
  // the list separates independent actions.
  const separate = s => _unchanged.test(s) || _procedureAction.test(s) || _outage.test(s) || _departureOnly.test(s);
  let last = -1, directive;
  for (const [i,h] of hits.entries()) {
    if (h.location) continue;
    const before = h.before.split(/[.;]/).pop();
    const lead = i && separate(before) ? '' : before;
    const title = text.slice(h.start,h.end);
    const tail = h.after.split(/[.;]/)[0];
    const local = (lead + title + ' ' + tail).replace(/\b(?:DEP|DEPARTURE) (?:AND|&) (?:APCH|APPROACH)\b/, 'APCH');
    if (_unchangedProcedure(local) || _departureOnly.test(local)) continue;
    if (h.name) {
      if (!NM.RWY_ID.test(title) && h.after.startsWith('/')) continue;
      if (!NM.RWY_ID.test(title) && _departureOnly.test(text) && !/\b(?:IAP|APCH|APPROACH)\b/.test(text) &&
          !NM.APCH_US.test(local) && !_procedureAction.test(tail)) continue;
      if (i > last) {
        last = i;
        while (hits[last+1] && !hits[last+1].location && !separate(hits[last].after) &&
               (hits[last+1].name || _apchTypeLabel(hits[last].after))) last++;
        const prior = i && separate(h.before) ? '' : h.before.split(/[.;]+/).filter(s=>s.trim()).pop();
        const after = hits[last].after.split(/[.;]+/).find(s=>s.trim());
        directive = [prior,after].filter(s=>s && !_departureOnly.test(s)).join(' ');
      }
      if (_unchangedProcedure(directive) && !_procedureAction.test(local)) continue;
      actions.set(h, /\bSUSPENDED\b/.test(directive) && !NM.CAT_II_NA.test(directive));
      continue;
    }
    if (_physical.test(local)) continue;
    // A chart heading can govern several minima entries.
    const header = _apchTypeLabel(before), system = _apchTypeLabel(tail);
    const entry = tail || h.after.split(/[.;]+/)[1] || '';
    const sameSystem = system && hits[i+1] && _apchTypeLabel(hits[i+1].after) === system;
    const unavailable = system && !_light.test(h.after) &&
      (_outage.test(h.after) || (sameSystem && _outage.test(hits[i+1].after)));
    const chart = header && (iap || NM.MINIMA_INC.test(text));
    const restriction = (iap || /\bAMDT\b/.test(tail)) && /\bPROC(?:EDURE)? NA\b/.test(h.after);
    const limits = procedure && (/\b(?:CIRCLING|AUTHORIZED ONLY)\b/.test(local) ||
      (/\bMISSED (?:APCH|APPROACH)\b/.test(text) && _procedureAction.test(text) && /\b(?:ALT|TURN|CLIMB)\b/.test(tail)));
    const gradient = /\b(?:APCH|APPROACH) GRADIENT\b/.test(tail) && NM.RESTR_WORDS.test(text.replace(/\bCHANGES\b/g,'CHANGE'));
    if (_bareApproach(local) || _bareApproach(entry) || unavailable || chart || restriction || limits || gradient ||
        /\bFINAL (?:APCH|APPROACH) TRACK\b[^;]{0,120}\bVALID ONLY\b/.test(h.after)) actions.set(h,false);
  }
  // An unresolved instrument procedure retains the inherited slot action.
  if (!actions.size && _approachLabel(fallback) && iap && !(_unchangedProcedure(text) || _departureOnly.test(text) || _physical.test(text))) {
    const first = hits.find(h => !h.location && h.ends.includes(fallback.rwy));
    if (first) actions.set(first,false);
  }
  return actions;
}

// The legacy slot rules still decide the priority of each action. Bind their
// label to the current subject, never to the first number in the entire text.
function _classifyRowsV15(nu, raw, role, acftType, active, getWingspan, gpsFiled, obstacleFallback) {
  const orig = role === 'ORIG';
  const text = _ownNotamText(nu).replace(/\s+/g, ' ').trim();
  const { rows: aids, masked } = _aidOutages(text, orig);
  const hits = _runwaySubjects(masked);
  const subjects = hits.filter(h => !h.location);
  const base = (s, rwy, name, as = role) => _slotForAction(s, raw, as, acftType, active, getWingspan, rwy, name);
  const first = subjects[0];
  let fallback = base(aids.length && first ? masked : nu, first?.ends[0], first?.name);
  const approaches = _approachActions(hits, masked, fallback);
  const rows = NM.CLSD_WORDS.test(text) ? _closures(text, hits, orig, fallback) : [];
  const surface = rows.length > 0;
  const waiver = masked.search(_gpsCondition);
  const gps = waiver >= 0;
  const takeoff = _takeoff.test(text) || NM.TKOF_MIN.test(text);
  const normalize = s => s.replace(/OUT OF (?:SVC|SERVICE)/g, 'U/S')
    .replace(/\b(?:RWY |RUNWAY )?(?:EDGE )?(?:LIGHTS?|LGTS?)\b/g, 'RUNWAY LIGHTS');
  const ops = normalize(masked);
  const light = _light.test(masked) && _outage.test(masked);
  const approachSubjects = subjects.filter(h => h.name && approaches.has(h));
  const changeSlot = orig ? 5 : 3;
  // Keep a previously grouped notice as a source excerpt in General when
  // the old whole-notice match cannot justify a label.
  const genericProcedure = !hits.length && (!_unchangedProcedure(masked) ||
    masked.split(/[.;]+/).some(s => _bareApproach(s))) && !_departureOnly.test(masked);
  if (/^TWY .* CLSD$/.test(fallback.label) || _approachLabel(fallback) && !genericProcedure &&
      !NM.CAT_II_NA.test(masked)) {
    fallback = { slot: changeSlot, level: 'yellow', rwy: null, label: null };
  }
  const gpsRow = (name, rwy) => ({
    slot: orig ? 5 : 2, level: gpsFiled === false ? 'red' : 'yellow', rwy,
    label: (name || 'APCH') + (rwy ? ' RWY '+rwy : '') +
      (gpsFiled === false ? ' — NA, GPS NOT FILED' : ' — RNAV WITH GPS REQUIRED'),
    keyRe: NM.RESTR_WORDS,
  });

  const departures = new Set();
  if (takeoff && subjects.length && !gps && !rows.length) {
    for (const h of subjects) {
      const title = h.before.split(/[.;]/).pop();
      const independent = h.name && approaches.has(h) && !_departureOnly.test(h.after.split(/[.;]/)[0]);
      if (_takeoff.test(title) || _departureOnly.test(title) || /\bFT *(?:PER|\/) *NM\b/.test(h.after) ||
          (!independent && !_unchanged.test(h.after.split(/[.;]/)[0]))) departures.add(h);
    }
    rows.push(..._takeoffRows(text, departures, orig));
  }
  if (gps || light || approaches.size || (!surface && fallback.rwy)) {
    // A procedure's reason may itself mention another runway or navaid.
    // Restrict implicit scope to coordinated lists and actual procedure titles.
    const targets = subjects.filter(h => !approachSubjects.length || h.name ||
      (approaches.has(h) && !approachSubjects.some(other => other.ends.some(end => h.ends.includes(end)))) ||
      _light.test(h.after.split(/[.;]/)[0]) || /^(?:DA |MDA |MINIMA |FICON )/.test(h.after));
    const gpsTargets = new Set(approachSubjects.length ? approachSubjects : targets.filter(h =>
      !/^(?:CLSD|CLOSED)\b/.test(h.after)));
    if (gps && !gpsTargets.size) rows.push(gpsRow(_apchTypeLabel(text.split(_gpsCondition)[0]),null));
    for (const hit of targets) for (const name of hit.names) {
      if (departures.has(hit) && !(name && approaches.has(hit))) continue;
      const h = { ...hit, name };
      if (surface && !h.name && (!light || /^(?:CLSD|CLOSED)\b/.test(h.after)) && !gps &&
          !/\b(?:APPROACH|APCH)\b/.test(h.after.split(/[.;]/)[0])) continue;
      const prefix = h.before.split(/[.;]/).pop();
      const lead = h.start !== hits[0].start && (_outage.test(prefix) || NM.CLSD_WORDS.test(prefix)) ? '' : prefix;
      const tail = h.after.split(/[;.]/)[0];
      const local = (lead + masked.slice(h.start,h.end) + ' ' + tail).trim();
      const evidence = approaches.has(hit);
      if (h.name && !evidence) continue;
      const independent = _outage.test(tail) || (NM.CAT_II_NA.test(tail) && !_gpsCondition.test(tail));
      const qualified = gps && !_unchangedProcedure(local) && gpsTargets.has(hit) && !independent &&
        (h.start < waiver || _gpsCondition.test(h.after) || !/\b(?:AMDT|NA|CHANGED|RAISED)\b/.test(tail));
      if (!evidence && _unchanged.test(local) && !(_outage.test(local) && _light.test(local))) continue;
      if (/\b(?:IN SERVICE|OPERATIONAL|OPEN)\b/.test(h.after.split(/[.;]/)[0])) continue;
      for (const rwy of h.ends) {
        if (qualified) { rows.push(gpsRow(h.name,rwy)); continue; }
        if (gps && !light && !h.name && !independent) continue;
        const localOps = normalize(local);
        const action = base(localOps, rwy, h.name);
        const shared = base(ops, rwy, h.name);
        let row = action.rwy ? action : shared;
        if (departures.size && !action.rwy) row = action;
        if (!action.rwy && hits.length > 1 && !evidence && !_outage.test(localOps) &&
            !NM.CAT_II_NA.test(localOps) && !light && /U\/S|CAT II\/III N\/A/.test(shared.label)) continue;
        // Do not transfer another subject's outage or restriction to a
        // changed procedure. The local change can still have its own line.
        if (evidence && !action.rwy && shared.level === 'red' && !_outage.test(localOps) &&
            !NM.CAT_II_NA.test(localOps)) row = action;
        if (light && !h.name && (!surface || _light.test(localOps))) {
          const lighting = base(_light.test(localOps) && _outage.test(localOps) ? localOps : ops, rwy, '', 'DEST');
          if (lighting.rwy) row = { ...lighting, slot: changeSlot };
        }
        if (h.name && _outage.test(localOps) && !light && !row.rwy) {
          row = base(localOps, rwy, h.name, 'DEST');
          if (orig && row.rwy) row.slot = changeSlot;
        }
        if (h.name && (/^(?:U\/S|OUT OF (?:SERVICE|SVC)|UNSERVICEABLE|UNAVAILABLE|OTS|INOP)\b/.test(tail) ||
            approaches.get(hit))) {
          row = { slot: orig ? 5 : 2, level: 'red', rwy, keyRe: NM.US_WORDS, label: h.name+' RWY '+rwy+' U/S' };
        }
        if ((!row.rwy || (departures.size && /^TKOF MIN/.test(row.label)) || (aids.length && row.level !== 'red' && !/\b(?:GS|LOCALIZER)\b/.test(local))) &&
            evidence) {
          row = { slot: changeSlot, level: 'yellow', rwy, keyRe: NM.RESTR_WORDS,
            label: (h.name || 'APCH') + ' RWY ' + rwy + ' PROC CHANGE' };
        }
        if (_approachLabel(row) && !evidence) continue;
        if (row.rwy && !(departures.size && /^TKOF MIN/.test(row.label))) rows.push(row);
      }
    }
  }
  if (fallback.category || fallback.label === 'AD CLSD' || fallback.label === 'VOLCANIC ASH' ||
      (fallback.level === 'red' && !gps && !rows.some(r=>r.level === 'red') &&
       !(aids.length && /^(?:VOR |NDB |DME |ILS DME )/.test(fallback.label || '')))) rows.unshift(fallback);
  if (!rows.length && aids.length && !gps && fallback.level === 'red') {
    for (const row of aids) row.level = 'red';
  }
  if (!rows.length && !aids.length) {
    if (obstacleFallback && first && !fallback.rwy && !fallback.label) {
      // Keep the subject for an obstacle card fallback without creating a
      // runway group for a location-only or otherwise unclassified mention.
      for (const h of subjects) for (const rwy of h.ends) rows.push({ ...fallback, subject: rwy });
    } else rows.push(fallback);
  }
  rows.push(...aids);
  const distinct = new Map();
  for (const row of rows) {
    const key = (row.rwy || row.subject || '') + ':' + row.label;
    if (!distinct.has(key) || row.level === 'red') distinct.set(key, row);
  }
  return [...distinct.values()];
}

function _classifyNotamSlot(...args) {
  const rows = _classifyRows(...args);
  return rows.find(r => r.level === 'red') || rows[0];
}

function _slotForAction(nu, notamRaw, role, acftType, active, getWingspan, rwy = null, name = '') {
  const isOrig = role === 'ORIG';
  const activeSlotBase = isOrig ? 7 : 7; // "active during period" catch-all slot
  const otherSlot      = isOrig ? 8 : 8; // "all other" catch-all slot

  // ── AD Closed — always RED, always slot 1 ──────────────────────────────
  if (NM.AD_CLSD.test(nu)) {
    return { slot: 1, level: 'red', label: 'AD CLSD', keyRe: NM.CLSD_WORDS };
  }

  // ── Volcanic ash — always RED, slot 1 priority ────────────────────────
  if (NM.VOLCANIC.test(nu)) {
    return { slot: 1, level: 'red', label: 'VOLCANIC ASH', keyRe: NM.VOLCANIC };
  }

  // ──────── ORIGIN-specific slots ──────────────────────────────────────
  if (isOrig) {
    // Slot 1 — Closed runways / airport / volcanic (handled above, shared)

    // Slot 2 — Takeoff minimums / ODP (NON-STANDARD DEPARTURE CRITERIA)
    // Highest priority after closures: affects departure climb capability.
    // Shown at the top of the ORIG airport card.
    if (NM.TKOF_MIN.test(nu)) {
      const rateM = !rwy && nu.match(NM.TKOF_MIN_RATE);
      const rate  = rateM ? ` ${rateM[1]}FT/NM` : '';
      const lbl   = `TKOF MIN${rwy ? ' RWY ' + rwy : ''}${rate}`;
      return { slot: 2, level: 'yellow', label: lbl, keyRe: NM.RESTR_WORDS, rwy };
    }

    // Slot 3 — Closed / wingspan-restricted taxiways
    if (NM.TWY_CLSD.test(nu) || (NM.TWY_RESTR.test(nu) && _twyApplies(notamRaw, acftType, getWingspan))) {
      const tm = nu.match(NM.TWY_ID);
      const twy = tm ? tm[1] : 'TWY';
      const isClosed = NM.CLSD_WORDS.test(nu);
      return {
        slot: 3,
        level: 'yellow',
        label: `TWY ${twy} ${isClosed ? 'CLSD' : 'RESTR'}`,
        keyRe: isClosed ? NM.CLSD_WORDS : NM.RESTR_WORDS,
      };
    }

    // Slot 4 — SID changes
    if (NM.SID.test(nu)) {
      // Tier 1: ICAO coded identifier requires a digit, e.g. "SID GORMAN7D" or "SID KOKKI2AB".
      const stdM   = nu.match(NM.SID_NAME);
      // Tier 2: prose procedure name — two formats observed in OFPs:
      //   (a) Departure name on its own line.
      //   (b) Departure name after the period ending the location.
      //       (FAA FDC format — commas in location string break ^[A-Z ]+ anchor)
      // Requires ≥2 words before DEPARTURE/TRANSITION/ARRIVAL to prevent
      // bare keyword self-match ("DEPARTURE PROC..." → no match). \b at end
      // prevents "DEPARTURES" from matching as "DEPARTURE".
      const proseM = !stdM && notamRaw.match(
        /(?:^|\.\s+)([A-Z][A-Z]+(?: [A-Z]+)+\s+(?:DEPARTURE|TRANSITION|ARRIVAL))\b/m
      );
      const sid    = (stdM ? stdM[1] : null) || (proseM ? proseM[1].trim() : null) || 'SID';
      const isUS   = NM.US_WORDS.test(nu);
      return { slot: 4, level: 'yellow', label: `${sid} DEP`, keyRe: isUS ? NM.US_WORDS : NM.RESTR_WORDS, category: 'SID' };
    }

    // Slot 5 — Approach changes (includes Cat II/III N/A and IAP minimums raises)
    if (NM.CAT_II_NA.test(nu)) {
      const apchT = name || _apchTypeLabel(nu);
      const apch  = apchT ? (rwy ? `${apchT} RWY ${rwy}` : apchT) : (rwy ? `APCH RWY ${rwy}` : 'APCH');
      return { slot: 5, level: 'red', label: `${apch} CAT II/III N/A`, keyRe: NM.CAT_II_NA, rwy };
    }
    if (NM.GS_US.test(nu)) {
      const rwylabel = rwy ? ` RWY ${rwy}` : '';
      return { slot: 5, level: 'red', label: `ILS GS U/S${rwylabel} (LOC ONLY)`, keyRe: NM.US_WORDS, rwy };
    }
    if (NM.APCH_CHG.test(nu) || NM.APCH_MIN.test(nu) || NM.IAP_CHG.test(nu)) {
      const apchT = name || _apchTypeLabel(nu);
      const apch  = apchT ? (rwy ? `${apchT} RWY ${rwy}` : apchT) : (rwy ? `APCH RWY ${rwy}` : 'APCH');
      return { slot: 5, level: 'yellow', label: `${apch} PROC CHANGE`, keyRe: NM.RESTR_WORDS, rwy };
    }
    if (NM.APCH_TYPE_NA.test(nu)) {
      return { slot: 5, level: 'yellow', label: `APCH TYPE CHG${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.RESTR_WORDS, rwy };
    }
    if (NM.DME_US.test(nu)) {
      return { slot: 5, level: 'yellow', label: `ILS DME U/S${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.US_WORDS, rwy };
    }
    if (NM.PAPI_US.test(nu)) {
      return { slot: 5, level: 'yellow', label: `PAPI/VASI U/S${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.US_WORDS, rwy };
    }
    if (NM.ALT_MINS_CHG.test(nu)) {
      return { slot: 5, level: 'yellow', label: `ALT MINS CHG${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.RESTR_WORDS, rwy };
    }

    // Slot 6 — Alternate missed approach
    if (NM.ALT_MA.test(nu)) {
      return { slot: 6, level: 'yellow', label: `ALT MA PROC CHANGE${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.RESTR_WORDS, rwy };
    }

    // Slot 6 — FICON (surface conditions affect departure performance)
    if (NM.FICON.test(nu) || NM.SNOWTAM_BA.test(nu)) {
      const isPoor  = NM.FICON_POOR.test(nu) || NM.SNOWTAM_POOR.test(nu);
      const isTwy   = /\bTWY\b/i.test(nu);
      const isAPN   = /\b(?:APN|RAMP)\b/i.test(nu);
      if (isTwy || isAPN) {
        const tm  = nu.match(NM.TWY_ID);
        const twy = tm ? tm[1] : (isAPN ? 'APN' : 'TWY');
        return { slot: 3, level: isPoor ? 'red' : 'yellow', label: `TWY ${twy} FICON`, keyRe: NM.FICON };
      }
      return { slot: 2, level: isPoor ? 'red' : 'yellow',
               label: `RWY${rwy ? ' ' + rwy : ''} FICON`, keyRe: NM.FICON, rwy };
    }

    // Slot 6b — LVP in force — directly affects Cat II/III ops eligibility (ORIG role)
    if (NM.LVP.test(nu)) {
      const isNotInForce = /NOT\s+IN\s+FORCE|CANCELLED/i.test(nu);
      return { slot: 6, level: isNotInForce ? 'yellow' : 'red', label: isNotInForce ? 'LVP CANCELLED' : 'LVP IN FORCE', keyRe: NM.RESTR_WORDS };
    }

    // Slot 6c — ARFF/RFFS category reduction — may restrict B747 operations
    if (NM.ARFF_RED.test(nu)) {
      return { slot: 6, level: 'red', label: 'ARFF/RFFS DOWNGRADED', keyRe: NM.US_WORDS };
    }

    // Slot 7 (active) / Slot 8 (other) — catch-all
    return { slot: active ? activeSlotBase : otherSlot, level: 'yellow', label: null, keyRe: null };
  }

  // ──────── DEST / ALT slots ────────────────────────────────────────────

  // ── DEST / ALT SLOT 2: Equipment unserviceable — precision guidance lost ─────
  // Priority order within slot 2: CAT II/III → GS → LOC → full APCH → DME → VORTAC

  // Slot 2a — CAT II/III NOT AVBL → RED
  if (NM.CAT_II_NA.test(nu)) {
    const apch = rwy ? `${name || _apchTypeLabel(nu) || 'APCH'} RWY ${rwy}` : 'APCH';
    return { slot: 2, level: 'red', label: `${apch} CAT II/III N/A`, keyRe: NM.CAT_II_NA, rwy };
  }

  // Slot 2b — Glide slope specifically U/S (ILS → LOC-only)
  if (NM.GS_US.test(nu)) {
    return { slot: 2, level: 'red', label: `ILS GS U/S${rwy ? ' RWY ' + rwy : ''} (LOC ONLY)`, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 2c — Localizer (full word) U/S
  if (NM.LOC_US.test(nu)) {
    return { slot: 2, level: 'red', label: `LOC U/S${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 2d — Full approach system U/S (ILS/LOC/RNAV/VOR/NDB/GLS)
  if (NM.APCH_US.test(nu)) {
    // ILS_RWY_EUR fallback: ICAO AD2 format omits RWY keyword ("ILS 25C OUT OF SVC")
    const apchT = name || _apchTypeLabel(nu);
    const apch  = apchT ? (rwy ? `${apchT} RWY ${rwy}` : apchT) : (rwy ? `APCH RWY ${rwy}` : 'APCH');
    return { slot: 2, level: 'red', label: `${apch} U/S`, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 2e — DME U/S — RED for approach DME, YELLOW for en-route DME
  if (NM.DME_US.test(nu)) {
    const isApchDme = /ILS\s+DME|APCH\s+DME|APPROACH\s+DME/i.test(nu);
    return { slot: 2, level: isApchDme ? 'red' : 'yellow', label: `DME U/S${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 2f — VORTAC U/S (TACAN DME component)
  if (NM.VORTAC_US.test(nu)) {
    return { slot: 2, level: 'yellow', label: 'VORTAC U/S', keyRe: NM.US_WORDS, rwy: null };
  }

  // ── DEST / ALT SLOT 3: Procedure changes and supporting equipment ─────────

  // Slot 3 — Approach procedure / minimums changes (IAP_CHG covers Atlas OFP format)
  if (NM.APCH_CHG.test(nu) || NM.APCH_MIN.test(nu) || NM.IAP_CHG.test(nu)) {
    const apch = rwy ? `${name || _apchTypeLabel(nu) || 'APCH'} RWY ${rwy}` : 'APCH';
    return { slot: 3, level: 'yellow', label: `${apch} PROC CHANGE`, keyRe: NM.RESTR_WORDS, rwy };
  }

  // Slot 3b — Approach type degraded (LOC only, CAT I only, precision N/A)
  if (NM.APCH_TYPE_NA.test(nu)) {
    return { slot: 3, level: 'yellow', label: `APCH TYPE CHG${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.RESTR_WORDS, rwy };
  }

  // Slot 3c — Alternate minimums changed
  if (NM.ALT_MINS_CHG.test(nu)) {
    return { slot: 3, level: 'yellow', label: `ALT MINS CHG${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.RESTR_WORDS, rwy };
  }

  // Slot 3d — Marker beacons U/S (OM/MM/LOM) — DA awareness cue lost
  if (NM.MARKER_US.test(nu)) {
    const isOM = /\b(?:OUTER\s+MARKER|LOM|OM)\b/i.test(nu);
    const lbl = isOM ? `OM/LOM U/S${rwy ? ' RWY ' + rwy : ''}` : `MARKER U/S${rwy ? ' RWY ' + rwy : ''}`;
    return { slot: 3, level: 'yellow', label: lbl, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 3e — GPS/GNSS U/S or unreliable — all RNAV/RNP/LPV approaches affected
  // RED: hard outage (U/S, OTS, lost, jamming); YELLOW: degraded/unreliable
  if (NM.GPS_US.test(nu)) {
    const isHard = /\b(?:U\/S|UNSERVICEABLE|OTS|NOT\s+AVBL|LOST|JAMMING|JAM)\b/i.test(nu);
    return { slot: 3, level: isHard ? 'red' : 'yellow',
             label: isHard ? 'GPS/GNSS U/S — RNAV N/A' : 'GPS/GNSS UNRELIABLE',
             keyRe: NM.US_WORDS, rwy: null };
  }

  // Slot 3f — RAIM not available (RNP approaches require predictive RAIM)
  if (NM.RAIM_NA.test(nu)) {
    return { slot: 3, level: 'yellow', label: 'RAIM NOT AVBL (RNP N/A)', keyRe: NM.RESTR_WORDS, rwy: null };
  }

  // Slot 3g — Approach lighting U/S — directly raises published MDA/DA
  // RED: primary ALS (ALSF-1/2, MALSR, SSALR) — large minima increase
  // YELLOW: supplemental (MALS, REIL, ODALS) — minor impact
  if (NM.ALS_US.test(nu)) {
    const isPrimary = /ALSF|MALSR|SSALR|SSALF/i.test(nu);
    return { slot: 3, level: isPrimary ? 'red' : 'yellow', label: `ALS U/S${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 3h — PAPI/VASI U/S — visual glide path reference lost
  if (NM.PAPI_US.test(nu)) {
    return { slot: 3, level: 'yellow', label: `PAPI/VASI U/S${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 3i — REIL U/S — runway end identifier lights
  if (NM.REIL_US.test(nu)) {
    return { slot: 3, level: 'yellow', label: `REIL U/S${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 3j — Runway centerline lights U/S — Cat II/III and low-vis ops requirement
  if (NM.RCLL_US.test(nu)) {
    return { slot: 3, level: 'yellow', label: `RCLL U/S${rwy ? ' RWY ' + rwy : ''} (CAT II/III IMPACT)`, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 3k — Touchdown zone lights U/S — Cat II/III requirement
  if (NM.TDZ_US.test(nu)) {
    return { slot: 3, level: 'yellow', label: `TDZ LGTS U/S${rwy ? ' RWY ' + rwy : ''} (CAT II/III IMPACT)`, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 3l — runway edge / operational lights U/S
  if (NM.RWY_LGTS_US.test(nu)) {
    // Extract the specific light system for a more informative label
    let lgtsType = 'RWY LGTS';
    if (/\bHIRL\b/i.test(nu))            lgtsType = 'HIRL';
    else if (/\bMIRL\b/i.test(nu))       lgtsType = 'MIRL';
    else if (/\bLIRL\b/i.test(nu))       lgtsType = 'LIRL';
    else if (/LEAD\s*OFF/i.test(nu))     lgtsType = 'LEAD OFF LGT';
    else if (/TKOF\s+HOLD/i.test(nu))    lgtsType = 'TKOF HOLD LGT';
    return { slot: 3, level: 'yellow', label: `${lgtsType} U/S${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.US_WORDS, rwy };
  }

  // Slot 3m — Displaced threshold — affects LDA and approach minima
  if (NM.DSPLCD_THR.test(nu)) {
    return { slot: 3, level: 'yellow', label: `DSPLCD THR${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.RESTR_WORDS, rwy };
  }

  // ── DEST / ALT SLOT 4: Alternate missed approach ──────────────────────────
  if (NM.ALT_MA.test(nu)) {
    return { slot: 4, level: 'yellow', label: `ALT MA PROC CHANGE${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.RESTR_WORDS, rwy };
  }

  // ── DEST / ALT SLOT 5: STAR changes ──────────────────────────────────────
  if (NM.STAR.test(nu)) {
    const sm = nu.match(NM.STAR_NAME);
    const star = sm ? sm[1] : 'STAR';
    return { slot: 5, level: 'yellow', label: `STAR ${star} CHANGE`, keyRe: NM.RESTR_WORDS, rwy: null, category: 'STAR' };
  }

  // Slot 6 — Closed / wingspan-restricted taxiways
  if (NM.TWY_CLSD.test(nu) || (NM.TWY_RESTR.test(nu) && _twyApplies(notamRaw, acftType, getWingspan))) {
    const tm = nu.match(NM.TWY_ID);
    const twy = tm ? tm[1] : 'TWY';
    const isClosed = NM.CLSD_WORDS.test(nu);
    return {
      slot: 6,
      level: 'yellow',
      label: `TWY ${twy} ${isClosed ? 'CLSD' : 'RESTR'}`,
      keyRe: isClosed ? NM.CLSD_WORDS : NM.RESTR_WORDS,
    };
  }

  // Slot 6b — FICON (surface conditions affect landing/rollout/taxi ops)
  if (NM.FICON.test(nu) || NM.SNOWTAM_BA.test(nu)) {
    const isPoor  = NM.FICON_POOR.test(nu) || NM.SNOWTAM_POOR.test(nu);
    const isTwy   = /\bTWY\b/i.test(nu);
    const isAPN   = /\b(?:APN|RAMP)\b/i.test(nu);
    if (isTwy || isAPN) {
      const tm  = nu.match(NM.TWY_ID);
      const twy = tm ? tm[1] : (isAPN ? 'APN' : 'TWY');
      return { slot: 6, level: isPoor ? 'red' : 'yellow', label: `TWY ${twy} FICON`, keyRe: NM.FICON };
    }
    return { slot: 3, level: isPoor ? 'red' : 'yellow',
             label: `RWY${rwy ? ' ' + rwy : ''} FICON`, keyRe: NM.FICON, rwy };
  }

  // Slot 3n — LVP in force — directly affects Cat II/III ops eligibility
  if (NM.LVP.test(nu)) {
    const isNotInForce = /NOT\s+IN\s+FORCE|CANCELLED/i.test(nu);
    return { slot: 3, level: isNotInForce ? 'yellow' : 'red', label: isNotInForce ? 'LVP CANCELLED' : 'LVP IN FORCE', keyRe: NM.RESTR_WORDS };
  }

  // Slot 3o — ARFF/RFFS category reduction — B747 requires Cat 9 minimum
  if (NM.ARFF_RED.test(nu)) {
    return { slot: 3, level: 'red', label: 'ARFF/RFFS DOWNGRADED', keyRe: NM.US_WORDS };
  }

  // Slot 3p — RNP AR not available — eliminates authorization-required precision approach
  if (NM.RNP_AR.test(nu)) {
    return { slot: 3, level: 'yellow', label: `RNP AR N/A${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.RESTR_WORDS, rwy };
  }

  // Slot 3q — Declared distances restricted — affects landing/dep performance calc
  if (NM.DECL_DIST.test(nu)) {
    return { slot: 3, level: 'yellow', label: `DECL DIST${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.RESTR_WORDS, rwy };
  }

  // Slot 3r — Fuel unavailable — affects alternate and dispatch planning
  if (NM.FUEL_UNAV.test(nu)) {
    return { slot: 3, level: 'red', label: 'JET FUEL UNAVBL', keyRe: NM.US_WORDS };
  }

  // Slot 3s — Transition altitude/level changed — affects altimetry
  // category:'INFO' → renders in General Information section, not STAR card
  if (NM.TRANS_ALT.test(nu)) {
    return { slot: 5, level: 'yellow', label: 'TRANS ALT/LVL CHANGED', keyRe: NM.RESTR_WORDS, category: 'INFO' };
  }

  // Slot 3t — Bird/wildlife hazard at AD — engine ingestion risk on TO/landing
  // category:'INFO' → renders in General Information section, not STAR card
  if (NM.BIRD_HAZARD.test(nu)) {
    return { slot: 5, level: 'yellow', label: 'BIRD/WILDLIFE HAZARD', keyRe: NM.BIRD_HAZARD, category: 'INFO' };
  }

  // Slot 3u — Operating minima raised (OCA/MOCA/DA increased) — affects approach
  if (NM.MINIMA_INC.test(nu)) {
    const apchT  = name || _apchTypeLabel(nu);
    const rwySfx = rwy ? ` RWY ${rwy}` : '';
    return { slot: 3, level: 'yellow', label: `${apchT ? apchT + ' ' : ''}MINIMA RAISED${rwySfx}`, keyRe: NM.MINIMA_INC, rwy };
  }

  // Slot 3v — ILS Cat downgraded — directly affects authorized approach category
  if (NM.CAT_DG.test(nu)) {
    // ILS_RWY_EUR fallback: ICAO AD2 format omits RWY keyword ("ILS 07C DOWNGRADED TO CAT I")
    const apchT  = name || _apchTypeLabel(nu);
    const rwySfx = rwy ? ` RWY ${rwy}` : '';
    return { slot: 3, level: 'red', label: `${apchT ? apchT + ' ' : ''}DOWNGRADED${rwySfx}`, keyRe: NM.CAT_DG, rwy };
  }

  // Slot 3w — Pavement strength rating changed (PCR/PCN) — may restrict max weight
  if (NM.PCR_CHG.test(nu)) {
    return { slot: 3, level: 'yellow', label: `PCR/PCN CHANGED${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.PCR_CHG, rwy };
  }

  // Slot 3x — Runway End Safety Area dimensions reduced — affects landing margin
  if (NM.RESA_CHG.test(nu)) {
    return { slot: 3, level: 'yellow', label: `RESA REDUCED${rwy ? ' RWY ' + rwy : ''}`, keyRe: NM.RESA_CHG, rwy };
  }

  // Slot 3y — De-icing/anti-icing limited — winter ops dispatch impact
  if (NM.DEICE_LTD.test(nu)) {
    return { slot: 5, level: 'yellow', label: 'DE-ICING LIMITED', keyRe: NM.DEICE_LTD, category: 'INFO' };
  }

  // Slot 3z — Aerodrome rotating beacon U/S — night ops impact
  // category:'INFO' → General Information section, not STAR card
  if (NM.BEACON_US.test(nu)) {
    return { slot: 5, level: 'yellow', label: 'AD BEACON U/S', keyRe: NM.BEACON_US, category: 'INFO' };
  }

  // Slot 2-prime — Navaid transmitting false / not approved for ops (P-04)
  // Severity RED — more dangerous than U/S; erroneous signal may mislead navigation.
  // "DO NOT USE", "FALSE INDICATIONS POSS", "ON FLT CLBR", "ON TEST…DO NOT USE"
  if (NM.NAV_FALSE_SIG.test(nu)) {
    // Extract navaid identifier if present for the label
    const navM = nu.match(/\b(VOR|VORTAC|TACAN|NDB|DVOR|ILS|DME|DVOR\/DME|VOR\/DME)\b/i);
    const navId = navM ? navM[1].toUpperCase() : 'NAV';
    return { slot: 2, level: 'red', label: `${navId} DO NOT USE`, keyRe: NM.NAV_FALSE_SIG };
  }

  // Slot 3-alpha — DISREGARD restriction (restriction applies to non-listed types) (P-05)
  // "DISREGARD TAXI RESTRICTION FOR A346, B773..." means restriction APPLIES to B744.
  if (NM.DISREGARD_RESTR.test(nu)) {
    const twM = nu.match(/TWY\s+([A-Z0-9]+)/i);
    const twy = twM ? twM[1] : null;
    return { slot: 3, level: 'yellow',
             label: twy ? `TWY ${twy} RESTR (VERIFY)` : 'TAXI RESTR (VERIFY)',
             keyRe: NM.DISREGARD_RESTR };
  }

  // Slot 5-alpha — New infrastructure in operation (P-06)
  // PERM NOTAMs for new taxiways/runways that ATC uses in clearances (crew must know).
  // category:'INFO' → General Information section, not STAR card
  if (NM.NEW_INFRA.test(nu)) {
    const rm = nu.match(/\b(TWY|TAXIWAY|RWY|RUNWAY)\s+([A-Z0-9]+)/i);
    const infra = rm ? `${rm[1].toUpperCase()} ${rm[2].toUpperCase()}` : 'INFRA';
    return { slot: 5, level: 'yellow', label: `NEW ${infra} IN OPR`, keyRe: NM.NEW_INFRA, category: 'INFO' };
  }

  // Slot 7 — active during period / slot 8 — all other
  return { slot: active ? activeSlotBase : otherSlot, level: 'yellow', label: null, keyRe: null };
}

/**
 * Universal NOTAM evaluator — the core engine for airport card display.
 *
 * ─── INTEGRATION CONTRACT (binding requirements for index.html) ───────────
 *
 * 1. WEATHER FIRST — mandatory display order:
 *    The weather section (METAR, TAF, SIGMET, PIREP) MUST be rendered BEFORE
 *    all NOTAM group sections on every airport card type. starIssues, sidIssues,
 *    infoIssues, and the issues list must never push weather below the fold.
 *    Order: Airport header → Weather → rwyGroups → issues → sidIssues/starIssues
 *           → infoIssues (General Information)
 *
 * 2. rwyGroups rendered on ALL card types — mandatory:
 *    The rwyGroups runway-status block MUST be rendered on every airport card
 *    regardless of role: ORIG, DEST, ALT, and CFS/ETP alternates.
 *    rwyGroups contains runway-specific safety-critical items: ILS U/S, CAT II/III
 *    not authorised, declared distance changes, and FICON surface conditions.
 *    Omitting rwyGroups from alternate or ETP card templates silently drops
 *    approach-critical status. FICON items with RWY references (e.g. "RWY 33
 *    FICON 5/5/5") route exclusively to rwyGroups — they will not appear in
 *    the general issues list.
 *    An alternate card must render a category restriction filed under
 *    its runway even if the notice has no other display row.
 *
 * 3. role parameter — correct assignment required:
 *    CFS (ETP/ETOPS) alternates → role = 'ALT'
 *    Destination alternates     → role = 'ALT' or 'DEST'
 *    Departure airport          → role = 'ORIG'
 *    NEVER pass role = 'ORIG' for an alternate or ETP airport. Incorrect role
 *    routes CAT_II_NA and APCH_CHG to slot 5 (ORIG approach path) instead of
 *    slot 3 (DEST runway path), misplacing the items and breaking rwyGroups
 *    population for approach-critical NOTAMs.
 *
 * 4. Return object — all keys must be consumed by the renderer:
 *    { issues, rwyGroups, sidIssues, starIssues, infoIssues, worst }
 *    sidIssues  → SID procedure changes (departure card only)
 *    starIssues → STAR procedure changes (arrival/alternate card only)
 *    infoIssues → General Information collapsible section (all card types):
 *                 BIRD_HAZARD, NEW_INFRA, DEICE_LTD, BEACON_US, TRANS_ALT
 *                 These must NOT appear in the STAR card or main issues list.
 * ─────────────────────────────────────────────────────────────────────────
 *
 * @param {string[]} notams        - Individual NOTAM strings (from _splitNotams)
 * @param {string}   role          - 'ORIG' | 'DEST' | 'ALT' | any alternate role
 * @param {number|null} etaMin     - ETA/DEP as minutes-of-day (0–1439), or null
 * @param {object}   acftProfile  - v1.12.0: the aircraft profile OBJECT, as built by the
 *                                   aircraft-profile module (buildAcftProfile). A type
 *                                   string or nothing = unknown profile: no aircraft
 *                                   filter, every aircraft-restricted NOTAM is shown
 *                                   (fail-safe). This module holds no aircraft data.
 * @param {string}   flightDateISO - 'YYYY-MM-DD' for NOTAM window anchoring
 * @param {number|null} [depMin]   - departure (OUT) as minutes-of-day, or null.
 *                                   Gives the UTC date of the ETA for the
 *                                   date-range and schedule checks (D + 1 when
 *                                   etaMin < depMin; _evalWindows).
 *                                   Not given → both D and D + 1 are tried.
 * @param {function} [getWingspan] - v1.12.0: aircraft-profile getWingspan(icaoType) →
 *                                   metres | null, passed in (as the app passes the NAT
 *                                   parser to ofp-navblue). Used for the wingspan of the
 *                                   types a NOTAM names and for taxiway wingspan limits.
 *                                   Absent = those types are unknown → NOTAM shown.
 *
 * @returns {{
 *   issues:    Array<{slot,level,text,active,notamRaw,rwy,label}>,
 *              v1.13.0 (D61): plus dateUnreadable: true (only then present) on a NOTAM
 *              whose own date range is impossible or unreadable; its text and rowLabel
 *              then start with DATE_UNREADABLE_FLAG.
 *   rwyGroups: Map<string, {
 *                rwy:       string|null,
 *                twy:       string|null,
 *                groupType: 'runway'|'taxiway'|'general',
 *                worst:     string,
 *                label:     string,
 *                items:     Array<{slot,level,label,shortLabel,text,active,notamRaw}>
 *              }>,
 *   worst:     string
 * }}
 *
 * Group label semantics (groupType = 'runway'):
 *   Single item  → label = short operational label, e.g. "ILS GS U/S"
 *                  (rendered as: "RWY 25L — ILS GS U/S")
 *   Multi items  → label = "N Approach NOTAMs"
 *                  (rendered as: "RWY 25L — 3 Approach NOTAMs")
 *                  Each item in group has shortLabel for the indexed list row.
 *
 * Group label semantics (groupType = 'taxiway'):
 *   Single item  → label = "CLSD" | "RESTR"
 *   Multi items  → label = "N Taxiway NOTAMs"
 */
// ═══════════════════════════════════════════════════════════════
// § 7b · BW01 — READ THE NOTAM ONCE, THEN LABEL IT (v1.16.0; ledger P-28; F-162, F-163, F-166, F-171;
//        Exec 30 Dec 2026 – 1 Jan 2027; design of 2 Jan 2027 with the nine corrections of the rebuild)
//
//   _bwRead() reads a NOTAM in one pass, in the same way at the departure, the destination and
//   every alternate:
//    1  R2: a hyphen before U/S or CLSD reads like a space; "RNAV 1" is not runway 01 (_bwNormalize).
//    2  the NOTAM's own text without its header lines (_bwBody); its subject (_bwSubject).
//    3  its statements (_bwStatements): sentences; clauses with a subject and a state of their own;
//       lists with their verb before or after the items; numbered items; chart titles; reasons and
//       conditions, which belong to their statement.
//    4  the facts of each statement (_bwFacts): what R1 to R4 label.
//    5  not sure (_bwNotSure, N1 to N5): the whole NOTAM keeps the v1.15.0 lines.
//    6  the rest (_bwRest): the statements without a fact, read as they are by the v1.15.0 rules
//       (_classifyRowsV15); their lines, the NOTAM-text line included, are kept as they come.
//       A statement with a fact and another subject that has a line of its own gives that subject's
//       words to the v1.15.0 rules too (correction 6). A closed runway or airport of a statement is
//       what v1.15.0 reads in the statement whole (correction 8).
//    7  the lines of the facts (_bwLines); one line per subject, runway and state, the stronger colour.
//    8  the card (_bwCardRows): a departure fact has no line on an arrival card; a NOTAM with
//       nothing else is kept without a line (evalNotams: departureOnly).
//   A NOTAM without a fact has the v1.15.0 lines of its text as R2 reads it.
//   R1 rows are red and marked followsWeather; applyWeather() (§ 10b) gives them the weather's colour.
// ═══════════════════════════════════════════════════════════════

// ── Word lists (one block: wordings are added here) ───────────────────────────────────────
const _BW_OUT   = 'U\\/S|UNSERVICEABLE|OTS|INOP(?:ERATIVE)?|OUT OF (?:SVC|SERVICE)|NOT AVBL|NOT AVAILABLE|UNAVBL|UNAVAILABLE|UNUSBL|UNUSABLE|UNRELIABLE|UNREL';
const _BW_NOUSE = 'ON TEST|ON (?:FLT|FLIGHT) (?:CLBR|CLB|CAL(?:IBRATION)?|CHECK|INSPECTION)|(?:UNDER |FOR )?FLIGHT CALIBRATION|DO NOT USE|NOT TO BE USED|NOT FOR (?:NAV(?:IGATION)?|OPS|OPERATIONAL USE)|FALSE INDICATIONS? POSS(?:IBLE)?';
const _BW_VERB  = new RegExp('\\b(?:(' + _BW_NOUSE + ')|(' + _BW_OUT + '))\\b');
// A gap between a subject and its verb: no sentence mark and no word that starts another statement.
const _BW_GAP   = '(?:(?!\\b(?:REQUIRED|REQ|EXC|EXCEPT|MINIMA|MINIMUMS?|MINS|AMDT|WITHOUT|APCH|APPROACH|PROC|PROCEDURES?|DA|MDA|CAT|WHEN|IF|INOP|DUE|AND|OR|SEGMENTS?|MISSED)\\b)[^.;:,]){0,50}?';
const _BW_END   = '(?:3[0-6]|[12]\\d|0?[1-9])[LCRB]?';
// ── R1 / R2: the parts of an ILS reported out or not to be used, per runway ───────────────
const _BW_PART  = '(?:ILS-LOC|LOC(?:ALI[SZ]ER)?|LLZ|GP|GS|G\\/S|G\\/P|GLIDE ?(?:PATH|SLOPE)|DME|IM|MM|OM|LOM)';
const _BW_VERBS = '(?:' + _BW_NOUSE + '|' + _BW_OUT + ')';
// The gap after an ILS subject holds no word naming a part: "ILS RWY 27C IM U/S" is the marker out.
const _BW_ILS_GAP = _BW_GAP.replace('MISSED)', 'MISSED|IM|MM|OM|LOM|MKR|MONITOR|MON|IDENT|CRITICAL|MARKERS?|INNER|MIDDLE|OUTER|DME|LOC|LOCALI[SZ]ER|LLZ|GP|GS|G\\/S|G\\/P|GLIDE|ALS|PAPI|VASIS?|LIGHTS?|LGTS?|RVR)');
const _BW_ILS_FORMS = [
  // ILS-LOC,GP,DME FOR RWY 23 U/S · THE ILS/DME FOR RWY 32L AT … WILL BE UNSERVICEABLE · ILS FOR RWY 22 ON TEST
  new RegExp('\\b(?:THE )?(ILS(?:-LOC|\\/DME)?)((?:(?:,|\\/| AND | ?& ?)' + _BW_PART + ')*) (?:FOR |OF )(?:RWY|RUNWAY) ?(' + _BW_END + ')\\b' + _BW_ILS_GAP + '\\b(' + _BW_VERBS + ')\\b', 'g'),
  // ILS RWY 07L LOC/GP/DME U/S · NAV ILS RWY 09L DME U/S
  new RegExp('\\bILS (?:FOR )?(?:RWY|RUNWAY) ?(' + _BW_END + ') (' + _BW_PART + '(?:(?:\\/|,| AND )' + _BW_PART + ')*)(?: [A-Z]-?[A-Z]{2,3})? (?:IS |ARE )?(' + _BW_VERBS + ')\\b', 'g'),
  // RWY 10L ILS U/S · RWY 22R GP U/S
  new RegExp('\\b(?:RWY|RUNWAY) ?(' + _BW_END + ') (ILS|LOC(?:ALI[SZ]ER)?|LLZ|GP|GS|G\\/S|G\\/P|GLIDE ?(?:PATH|SLOPE))\\b' + _BW_ILS_GAP + '\\b(' + _BW_VERBS + ')\\b', 'g'),
  // ILS RWY 25C U/S · ILS 25C OUT OF SVC · GP RWY 16L U/S · LOCALIZER RWY 34 ON TEST, DO NOT USE
  new RegExp('\\b(ILS|LOC(?:ALI[SZ]ER)?|LLZ|GP|GS|G\\/S|G\\/P|GLIDE ?(?:PATH|SLOPE)) (?:FOR )?(?:(?:RWY|RUNWAY) ?)?(' + _BW_END + ')\\b' + _BW_ILS_GAP + '\\b(' + _BW_VERBS + ')\\b', 'g'),
];
// ── R1: an ILS downgraded, CAT II/III not available (today's words) ───────────────────────
const _BW_DOWNGRADE = /\bILS\b[^.;]*?\bDOWNGRADED\b|\bDOWNGRADED\b[^.;]*?\bILS\b/;
// ── R1: another approach reported not available, suspended or out ──────────────────────
const _BW_APCH_VERB = /^(?:,? *(?:\([^)]*\)|APCH|APPROACH|PROC(?:EDURE)?S?|IAP|IS|ARE|HAS BEEN|TEMPORARILY|TEMPO)\b *)*(?:NOT AVBL|NOT AVAILABLE|UNAVBL|UNAVAILABLE|SUSPENDED|WITHDRAWN|U\/S|UNSERVICEABLE|OTS|OUT OF (?:SVC|SERVICE)|NOT AUTH(?:ORI[ZS]ED)?|N\/?A)\b(?! *EXC)/;
const _BW_LIST_OUT  = /\b(?:FLW|FOLLOWING) ((?:[A-Z\/-]+ ){0,4})PROCEDURES? (?:ARE |IS )?(?:NOT AVBL|NOT AVAILABLE|UNAVBL|SUSPENDED|WITHDRAWN|U\/S|UNSERVICEABLE|OTS|OUT OF (?:SVC|SERVICE))\b/;
// F-173 (fix round 1, Exec 1 Jan 2027 "Name the approach"): the approaches of a list of approaches not
// available, suspended or out (the verb before the list, or after a list in brackets), and one approach
// alone whose chart name holds a category ("ILS CAT II X", "ILS X CAT II", "ILS W CAT I"). Each half of
// "<approach> OR <approach>" is an approach of its own. Nothing more is claimed: no ILS U/S, no CAT II/III N/A.
const _BW_APCH_TYPE = '(?:ILS(?:\\/DME)?|LOC(?: BC)?|RNAV(?: ?\\((?:GPS|RNP|GNSS)\\))?|RNP(?: AR)?|VOR(?:\\/DME)?|NDB(?:\\/DME)?|GLS|GBAS|LDA|SDF|SRA)';
const _BW_CAT       = 'CAT[- ]?I{1,3}[ABC]?(?:(?: AND |\\/)(?:CAT )?I{1,3}[ABC]?)?';   // correction: also two categories
const _BW_APCH_NAME = _BW_APCH_TYPE + '(?: ' + _BW_CAT + ')?(?: [A-Z](?![A-Z0-9\\/]))?(?: ' + _BW_CAT + ')?';
const _BW_ITEM      = new RegExp('\\b(' + _BW_APCH_NAME + '(?: OR ' + _BW_APCH_NAME + ')*)(?: (?:APCH|APPROACH))? ?(?:RWY|RUNWAY|RW) ?(' +
  _BW_END + '(?: ?(?:\\/|AND|,) ?' + _BW_END + '(?![\\d]))*)\\b', 'g');
const _BW_OUT_AFTER = /\bPROC(?:EDURE)?S? (?:ARE |IS )?(?:TEMPO(?:RARILY)? )?(?:NOT AVBL|NOT AVAILABLE|UNAVBL|UNAVAILABLE|SUSPENDED|WITHDRAWN|U\/S|UNSERVICEABLE|OTS|OUT OF (?:SVC|SERVICE))\b(?! *EXC)/;
// F-175 (fix round 2): the words before PROCEDURES say what is out. Only a list of approaches as such
// gives "<approach> RWY nn U/S"; MISSED APPROACH, CIRCLING and CAT II / CAT III lists read otherwise.
const _BW_LIST_APCH_WORDS = /^(?:(?:PRECISION|NON-PRECISION|NONPRECISION|STANDARD|INSTRUMENT|INST|APPROACH|APPROACHES|APCH|IAP|IAC|RNAV|RNP|GNSS|GPS|ILS|LOC|VOR|NDB|DME|THE|OF) ?)*$/;
// F-174 (fix round 2): CAT II/III not available, with UNSERVICEABLE and OUT OF SERVICE counted like U/S.
const _BW_CAT_NA = /CAT\s*I{2,3}[^.]{0,30}(?:NOT\s+AVBL|NOT\s+AVAILABLE|\bNA\b|SUSPENDED|OTS|U\/S|UNSERVICEABLE|OUT\s+OF\s+(?:SERVICE|SVC)|NOT\s+AUTH)/;
// Correction to fix round 2: a list runs on over its own layout. Item numbers, letters and dashes ("1.", "1)", "A.",
// "-") do not end it and are never a runway; nor does a period (or "...") when the next sentence only names
// approaches with their runways. The list ends at the first sentence that says something of its own.
const _BW_LIST_MARK = /(^|[:;,.] ?)(\d{1,2}[.)] ?|[A-Z][.)] |- )(?=[A-Z(])/g;
const _BW_SENTENCE  = /\.{3} ?|\.(?!\d)(?: |$)/g;
// ── R3: the navaid itself ─────────────────────────────────────────────────────────────────
const _BW_NAV_TYPE = '(?:DVOR\\/DME|VOR\\/DME|DVORTAC|VORTAC|DVOR|VOR|TACAN|NDB|DME)';
const _BW_NAV_WORD = '^(?:AND|OR|THE|OF|TO|NAV|FLW|DUE|FOR|AT|ON|IN|ILS|LOC|RWY|SID|STAR|IAP|ODP|AD|MIL|NEW|ALL|MAINT|FREQ|CH|IS|ARE|AZM|NOT|OUT|OTS|INOP|BTN|BY|VIA|WITH|FM|FROM|NM|DEG|APCH|PROC|REF|AIP|SFC|UNL|LTD|LIMITED|LIMITATION|DDM|IDENT|ID)$';
const _BW_NAV_STOP = new RegExp(_BW_NAV_WORD.slice(0, -2) + '|' +
  // F-176 (fix round 2): helping verbs; places and equipment; work words are never an ident in b or c.
  'DO|DID|HAS|HAD|CAN|WAS|NOW|BE|WILL|ARE|GET|USE|ENR|APT|TWR|RNG|ANT|ARP|FIR|ACC|APP|TMA|CTR|GND|SYS|SVC|PWR|' +
  'WIP|EST|PERM|UFN|WEF|TIL|DLY|H24|HJ|HN)$');
// F-180 (fix round 3): a day or month word is no ident only when a date number stands beside it or the next word is BE.
const _BW_NAV_DATE = /^(?:MON|TUE|WED|THU|FRI|SAT|SUN|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)$/;
const _BW_NAV_ROW = /^(?:(I-[A-Z]{3}|[A-Z0-9]{2,4}) )?(?:ILS )?(DVOR\/DME|VOR\/DME|DVORTAC|VORTAC|DVOR|VOR|TACAN|NDB|DME|NAV) (?:U\/S|DO NOT USE)$/;
const _BW_GPS_UNREL = /\b(?:GPS|GNSS|GLONASS|GALILEO|SATNAV)\b(?: [A-Z]+){0,3}? (?:SIGNALS? )?(?:IS |ARE |MAY BE )?(?:UNRELIABLE|UNREL|DEGRADED|JAMMED|JAMMING|SPOOFED|SPOOFING|INTERFERENCE|INTERFERED WITH|INTERRUPTED|DISTURBED)\b|\b(?:JAMMING|SPOOFING|INTERFERENCE|RFI)\b[^.;]{0,30}\b(?:GPS|GNSS)\b/;
const _BW_GPS_HARD  = /\b(?:GPS|GNSS)\b[^.;]{0,30}\b(?:U\/S|UNSERVICEABLE|OTS|NOT AVBL|NOT AVAILABLE|UNAVBL|LOST|OUT OF (?:SVC|SERVICE))\b/;
// ── R4: what a NOTAM is about (its subject), not the word "procedure" ─────────────────────
const _BW_SCHED = /^(?:\d{2}-\d{2}(?:\s+\d{2}-\d{2})*\s+)?\d{4}-\d{4}$/;
// ── R4: departure and missed approach words ───────────────────────────────────────────────
const _BW_GPS_EXC = /\bEXC(?:EPT)?\b[^.;]{0,80}?\bRNAV\b(?: SYSTEMS?)? *(?:WITH |USING |\( *)?GPS\b/;
const _BW_NUMBER  = '(?:ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|ELEVEN|TWELVE|\\d{1,2})';
const _BW_MISSED = /\bMISSED (?:APCH|APPROACH)\b/;
const _BW_NOT_MISSED = /\b(?:DA|DH|MDA|MDH|HAT|HAA|VIS|RVR|CIRCLING|MINIMUMS?|MINIMA|MINS|N\/?A|NOT AUTH(?:ORI[ZS]ED)?|NOT AVBL|VDP|S-ILS|S-LOC|LPV|LNAV|FAF|DME REQUIRED|PROCEDURE NA|INCREASED?|RAISED)\b/;

// ── The reader's own words (read once, then label) ───────────────────────────────────────
// A statement's state: what is said of its subject (a word, or a value such as "2500M" or "CAT 5").
const _BW_STATE_WORDS = '\\b(?:' + _BW_NOUSE + '|' + _BW_OUT + '|CLSD|CLOSED|SUSPENDED|WITHDRAWN|CHANGED|CHANGES|AMENDED|' +
  'REVISED|RESTRICTED|RESTR|DOWNGRADED|REDUCED|DISPLACED|RELOCATED|POOR|MEDIUM|GOOD|NA|N\\/A|NOT AUTH(?:ORI[ZS]ED)?|' +
  'AUTH(?:ORI[ZS]ED)? ONLY|RAISED|INCREASED|LOWERED|REQUIRED|REQ|DEGRADED|JAMM(?:ED|ING)|SPOOF(?:ED|ING)|INTERFERENCE|' +
  'LTD|LIMITED|WIP|FAIL(?:ED|URE)?|AVBL|AVAILABLE|ACT|ACTIVE|IN SERVICE|OPERATIONAL|RESTORED|CANCELL?ED|PROHIBITED|' +
  'NOT PERMITTED|NOT ALLOWED|EXPECT|CAUTION|HAZARD)\\b|\\b(?:TORA|TODA|ASDA|LDA) ?\\d|\\bCAT ?\\d(?![^()]*\\))';   // (a category in brackets is a chart title's)
const _BW_STMT_STATE = new RegExp(_BW_STATE_WORDS + '|\\b\\d+(?:\\.\\d+)? ?(?:M|FT|NM|KM|KG|T|PCT|MHZ|KHZ)\\b|%');
// A state in words (a value alone, such as a distance or a height, is not the state of a statement of its own).
const _BW_WORD_STATE = new RegExp(_BW_STATE_WORDS);
// Words that name nothing (a part made only of these and state words has no subject of its own).
const _BW_NOT_SUBJECT = /\b(?:THE|A|AN|OF|FOR|TO|ON|IN|AT|BY|WITH|IS|ARE|BE|BEEN|HAS|HAVE|WILL|AND|OR|DUE|ALL|FM|FROM|TIL|UNTIL|EST|PERM|TEMPO|TEMPORARILY|NOW|AS|FLW|FOLLOWING|THIS|THAT|IT|ITS|USE|NOT|DO|NO|FT|NM|M|KM|MHZ|KHZ|DEG|PCT|AMSL|AGL|MSL)\b/g;
// A part that starts a condition, a reference or a reason is part of the statement around it.
const _BW_CONDITION = /^(?:WHEN|IF|WHILE|UNLESS|PROVIDED|EXC(?:EPT)?|WITH(?:OUT)?|FOR (?:INOP|ACFT|AIRCRAFT|OPS|ARR|DEP|ALL|USE)|ONLY (?:WHEN|IF|FOR|WITH))\b/;
const _BW_REFERENCE = /^(?:REF|SEE|IAC\b(?!-)|AIP|IAW|IN ACCORDANCE|AS (?:PUBLISHED|PER)|ALL OTHER DATA)\b/;
const _BW_REASON = /^(?:DUE(?: TO)?|BECAUSE(?: OF)?|OWING TO|CAUSED BY)\b/;
// In a statement, a condition clause ("WHEN ALS INOP", "FOR INOP ALS") gives no fact.
const _BW_COND_CLAUSE = /\b(?:WHEN|IF|WHILE|UNLESS|WITH(?:OUT)?|FOR INOP)\b[^,.;]*/g;
// A keyword lead in the FAA form ("IAP QUUX INTL, QUUXVILLE."): the NOTAM is about that procedure.
const _BW_KEYWORD_LEAD = /^(?:[A-Z0-9]{3,4} )?(IAP|SID|ODP|STAR)\b/;
// What a departure is: a SID, the takeoff minimums, the obstacle departure procedure.
const _BW_SID_WORD = /\b(?:SIDS?|STANDARD INSTRUMENT DEPARTURES?)\b/;
const _BW_TKOF_WORD = /\b(?:TAKE ?-?OFF MINIM(?:UMS?|A)|TKOF MIN(?:IMUMS?|IMA|S)?)\b/;
const _BW_ODP_WORD = /\b(?:ODP|(?:OBST(?:ACLE)?\)? )?DEPARTURE PROC(?:EDURE)?S?|DIVERSE (?:DEPARTURES?|VECTOR AREA))\b/;
const _BW_DEP_STATE = new RegExp('\\b(?:' + _BW_NOUSE + '|' + _BW_OUT + '|SUSPENDED|WITHDRAWN|CHANGED?|CHANGES|AMENDED|REVISED|' +
  'RESTRICTED|NA|N\\/A|NOT AUTH(?:ORI[ZS]ED)?|CANCELL?ED|REQUIRED|REQ|STANDARD|STD|RAISED|INCREASED|CLIMB|CLB|ADD|ADDED|DELETED?|NOTES?)\\b|FT *(?:PER|\\/) *NM');
// What a NOTAM says is not changed ("WX MNM, INST APCH PROC, SID, STAR NO CHANGE") is no fact.
const _BW_NO_CHANGE = /[^:.;]*\b(?:NO CHANGES?|NOT AFFECTED|UNCHANGED)\b/g;
// The procedure words of a list's items (a list of another kind whose items name none: not sure, N3).
const _BW_ITEM_PROC = /\b(?:STARS?|SIDS?|ARRIVALS?|DEPARTURES?|TRANSITIONS?|ROUTES?|IAC|IAPS?|APCH|APPROACH(?:ES)?)\b/;
// Today's lines that the reader leaves to v1.15.0 in the words of a statement with a fact (correction 6):
// a procedure line, the takeoff minimums, a SID line.
const _BW_PROC_ROW = /(?:^(?:APCH|IAP|SID|STAR|PROC)\b.*|PROC CHANGE|\bDEP)$|^TKOF MIN\b/;
const _BW_MKR_ROW = /^(?:MARKER|OM|MM|IM|LOM|OM\/LOM)\b/;
// A restored or available word next to a BW01 subject (not sure, N2).
const _BW_RESTORED = /\b(?:RESTORED|RETURNED TO (?:SERVICE|SVC)|BACK IN (?:SERVICE|SVC)|IN SERVICE|OPERATIONAL|REMAINS? (?:AVBL|AVAILABLE|OPERATIONAL|IN SERVICE))\b|(?<!\bNOT )\b(?:AVBL|AVAILABLE)\b/;
// The BW01 subject words of a statement, taken when only they are taken (correction 6).
const _BW_OWN_WORDS = new RegExp('\\b(?:' + _BW_APCH_NAME + '(?: OR ' + _BW_APCH_NAME + ')*|ILS(?:-LOC|\\/DME)?|LOC(?:ALI[SZ]ER)?|LLZ|GP|GS|G\\/S|G\\/P|' +
  'GLIDE ?(?:PATH|SLOPE)|' + _BW_NAV_TYPE + '|GPS|GNSS|SIDS?|TAKE ?-?OFF MINIM(?:UMS?|A)|TKOF MIN(?:IMUMS?|IMA|S)?|MISSED (?:APCH|APPROACH)|' +
  _BW_CAT + '(?:\\/I{1,3})?)\\b', 'g');
// The lines the reader makes (a v1.15.0 line of one of these kinds in the rest means a fact was left: N1).
const _BW_LINE = new RegExp('^(?:ILS RWY \\S+ U\\/S|LOC U\\/S RWY \\S+|LOC RWY \\S+ U\\/S|ILS GS U\\/S RWY \\S+ \\(LOC ONLY\\)|GS U\\/S\\b.*|' +
  '(?:ILS )?DME U\\/S(?: RWY \\S+)?|.* CAT II\\/III N\\/A|ILS DOWNGRADED\\b.*|.* — MISSED APCH CHANGE\\b.*|GPS\\/GNSS UNRELIABLE|' +
  '(?:' + _procedure + '|APCH) RWY \\S+ U\\/S|(?:(?:I-[A-Z]{3}|[A-Z0-9]{2,4}) )?(?:ILS )?' + _BW_NAV_TYPE.slice(0, -1) + '|NAV) (?:U\\/S|DO NOT USE))$');
// A line of a procedure that needs GPS (v1.15.0 words and R4 words).
const _BW_GPS_ROW = / — (?:RNAV WITH GPS REQUIRED|NA, GPS NOT FILED)$/;
// A DME line of today (v1.15.0), with or without a runway.
const _BW_DME_ROW = /^(?:ILS )?DME U\/S(?: RWY \S+)?$/;
// Closed runway or airport lines: always those v1.15.0 reads in the statement whole (correction 8).
const _BW_CLOSURE = /^(?:RWY \S+ CLSD|AD CLSD|ALL RWYS? CLSD)$/;

// Design § 3, shared words: an ILS part and another subject joined by "AND" share the state after them
// ("ILS AND ALS RWY 27 U/S", "RWY 27 ILS AND APCH LGT U/S", "ILS RWY 27 AND RVR U/S"): the ILS part is out
// too. The other subject keeps the line v1.15.0 gives it.
const _BW_ILS_SHARED = new RegExp('\\b(?:(?:RWY|RUNWAY) ?(' + _BW_END + ') )?(ILS|LOC(?:ALI[SZ]ER)?|LLZ|GP|GS|G\\/S|G\\/P|GLIDE ?(?:PATH|SLOPE))' +
  '(?: (?:FOR )?(?:RWY|RUNWAY) ?(' + _BW_END + '))? AND ((?:[A-Z\\/]+ ){0,2}?[A-Z\\/]+)(?: (?:FOR )?(?:RWY|RUNWAY) ?(' + _BW_END + '))? (?:IS |ARE )?(' + _BW_VERBS + ')\\b', 'g');

// the equipment of an approach that shares the state of an ILS part before it (design § 3)
const _BW_ILS_KIN = /^(?:(?:APCH|APPROACH|RWY|RUNWAY|TDZ|CL|EDGE|THR|SEQUENCED FLASHING) )?(?:ALS|MALSR?|ALSF?[-\d]*|SSALR?|ODALS|PAPI|VASIS?|RVR|TDZL?|RCLL?|HIRL|REIL|LGTS?|LIGHTS?|LIGHTING|DME|IM|MM|OM|LOM|MKR|MARKERS?)(?: (?:LGTS?|LIGHTS?|LIGHTING|SYSTEM))?$/;
// the words after a state that make it a part of the coverage, not the ILS out (R2, as _bwIlsOutages reads them)
const _BW_PARTIAL = /^ *(?:WHEN|IF|WHILE|EXC|EXCEPT|DA|DH|MDA|BLW|BELOW|ABOVE|BEYOND|INSIDE|OUTSIDE|BTN|\d+ ?(?:NM|FT|DEG)\b|\d{3}-\d{3})\b/;
// F-193: what a sentence about a departure speaks of: its climb, route or track, obstacles from the departure end,
// the equipment it needs, a chart reference or note, "all other data remains".
const _BW_DEP_ABOUT = /\b(?:CLIMB|CLB|GRADIENT|FT (?:PER|\/) ?NM|FT\/NM|ROUTE|RTE|TRACK|TRK|HEADING|HDG|TURN|RADIAL|VECTORS?|WAYPOINTS?|WPT|FIX(?:ES)?|TRANSITIONS?|ALTITUDES?|CROSS|MAINTAIN|EXPECT|OBST(?:ACLES?)?|CRANES?|TOWERS?|AGL|A?MSL|DER|DEPARTURE END|EQPT|EQUIPPED|EQUIPMENT|CHARTS?|NOTES?|REF|AIP|AMDT|SUP|ALL OTHER DATA|REMAINS?|UNCHANGED|END PART|MSA)\b/;
// what a sentence says of its own without a state word: a prohibition, a restriction, a requirement, a permission
// (a sentence with none of these and no state, such as a place, a level band or a heading, says nothing of its own)
const _BW_SAYS = /\b(?:NO(?! ?\.)|NOT|ONLY|PPR|PRIOR PERMISSION|NECESSARY|MANDATORY|MUST|SHALL|PERMITTED|APPROVAL)\b/;
// the words of an arrival: a sentence with them says something, and is about the departure only with departure words
const _BW_ARR_WORDS = /\b(?:STARS?|ARRIVALS?|ARR|LANDINGS?|LDG|FINAL|APPROACH(?:ES)?|APCH|IAPS?)\b/;
const _BW_DEP_WORDS = /\b(?:SIDS?|DEPARTURES?|DEP)\b/;

// ── Detectors, each used on one statement ─────────────────────────────────────────────────
function _bwNormalize(nu) {
  return nu.replace(/([A-Z0-9)\]])-(?=(?:U\/S|CLSD)\b)/g, '$1 ')
    .replace(/\b(RNAV|RNP) ([125])\b(?! *[LCRB]\b)(?! *(?:APCH|APPROACH)\b)/g, '$1-$2');
}
const _bwEnd    = s => s.replace(/^(\d)([LCRB]?)$/, '0$1$2');
const _bwPart = p => /^(?:ILS-LOC|LOC|LOCALI[SZ]ER|LLZ)$/.test(p) ? 'LOC' : /^(?:GP|GS|G\/S|G\/P|GLIDE ?(?:PATH|SLOPE))$/.test(p) ? 'GP'
  : p === 'DME' ? 'DME' : /^(?:IM|MM|OM|LOM)$/.test(p) ? 'MKR' : 'ILS';
function _bwIlsOutages(text) {
  const byEnd = new Map();
  const add = (end, parts) => {
    const e = _bwEnd(end);
    if (!byEnd.has(e)) byEnd.set(e, new Set());
    parts.forEach(p => byEnd.get(e).add(_bwPart(p)));
  };
  const s = text.replace(/\bON MAINT(?:ENANCE)?\. /g, 'ON MAINT ');
  // "UNUSABLE DA TO TDZ", "U/S BEYOND 10NM": a part of the coverage, not the ILS out.
  const partial = m => /^ *(?:WHEN|IF|WHILE|EXC|EXCEPT|DA|DH|MDA|BLW|BELOW|ABOVE|BEYOND|INSIDE|OUTSIDE|BTN|\d+ ?(?:NM|FT|DEG)\b|\d{3}-\d{3})\b/.test(s.slice(m.index + m[0].length));
  for (const m of s.matchAll(_BW_ILS_FORMS[0])) {
    if (partial(m)) continue;
    const list = m[2].split(/,|\/| AND | ?& ?/).filter(Boolean);
    add(m[3], list.length ? (m[1] === 'ILS-LOC' ? ['LOC', ...list] : list) : [m[1] === 'ILS-LOC' ? 'LOC' : 'ILS']);
  }
  for (const m of s.matchAll(_BW_ILS_FORMS[1])) if (!partial(m)) add(m[1], m[2].split(/\/|,| AND /));
  for (const m of s.matchAll(_BW_ILS_FORMS[2])) if (!partial(m)) add(m[1], [m[2]]);
  for (const m of s.matchAll(_BW_ILS_FORMS[3])) {
    if (partial(m)) continue;
    const prior = s.slice(0, m.index);
    if (/\b(?:ILS|OR|AND|CAT I{1,3}|[A-Z]) $/.test(prior) && m[1] !== 'ILS') continue;   // a part of an approach title
    if (/\b(?:ILS(?:\/DME)?|LOC)[ \/-]?$/.test(prior)) continue;
    add(m[2], [m[1]]);
  }
  const out = [];
  for (const [rwy, parts] of byEnd) {
    const kind = parts.has('ILS') || (parts.has('LOC') && parts.has('GP')) ? 'ILS'
      : parts.has('LOC') ? 'LOC' : parts.has('GP') ? 'GP' : parts.has('DME') ? 'DME' : null;
    if (kind) out.push({ rwy, kind });
  }
  return out;
}
function _bwClauseRunway(clause) {
  const m = clause.match(new RegExp('\\b(?:RWY|RUNWAY|RW) ?(' + _BW_END + ')\\b')) || clause.match(new RegExp('\\bILS (' + _BW_END + ')\\b'));
  return m ? _bwEnd(m[1]) : null;
}
function _bwListKind(words) {
  const w = (words || '').trim();
  if (/\bMISSED\b/.test(w)) return 'MISSED';
  if (/\bCIRCLING\b/.test(w)) return 'CIRCLING';
  if (/\bCAT[- ]?I/.test(w)) return 'CAT';
  return _BW_LIST_APCH_WORDS.test(w) ? 'APCH' : 'OTHER';
}
// A number or letter is an item mark only in sequence (1, 2, 3 … or A, B, C …): "RWY 09, 27." keeps runway 27.
function _bwMaskMarks(seg) {
  const marks = [];
  let num = 0, let_ = 0;
  const masked = seg.replace(_BW_LIST_MARK, (m, pre, mk) => {
    const n = mk.match(/^\d+/), l = mk.match(/^[A-Z](?=[.)])/);
    if (n && +n[0] !== num + 1) return m;
    if (l && l[0].charCodeAt(0) - 64 !== let_ + 1) return m;
    if (n) { num++; marks.push(_bwEnd(n[0])); } else if (l) let_++;
    return pre + ' '.repeat(mk.length);
  });
  return { masked, marks };
}
function _bwOnlyItems(sentence) {
  return sentence.replace(new RegExp(_BW_ITEM.source, 'g'), ' ').replace(/\([^()]*\)/g, ' ')
    .replace(/\b(?:AND|OR|IAC(?:-\d+)?|IAP)\b|[,;&\/\s]/g, '') === '';
}
// The extent of the list after position "from": { to, masked, marks }.
function _bwListForward(text, from) {
  const { masked, marks } = _bwMaskMarks(text.slice(from));
  const cuts = [...masked.matchAll(_BW_SENTENCE)].map(m => [m.index, m.index + m[0].length]);
  let to = masked.length;
  for (let k = 0; k < cuts.length; k++) {
    const next = masked.slice(cuts[k][1], k + 1 < cuts.length ? cuts[k + 1][0] : masked.length);
    if (next.trim() && !_bwOnlyItems(next)) { to = cuts[k][0]; break; }
  }
  return { to: from + to, masked: masked.slice(0, to), marks };
}
function _bwListedApproaches(text) {
  const items = [];
  // Correction (1 Jan 2027): a lettered pair ("ILS Z OR LOC Z") is two charts; an unlettered pair ("ILS OR LOC") is one.
  const lettered = h => / [A-Z](?= |$)/.test(h.replace(new RegExp(' ' + _BW_CAT, 'g'), ''));
  const take = (m, offset, kind) => {
    const parts = m[1].split(' OR ');
    const halves = parts.length > 1 && parts.every(lettered) ? parts : [m[1]];
    const ends = m[2].match(new RegExp(_BW_END, 'g')).map(_bwEnd);
    items.push({ kind, name: m[1], halves, parts, ends, cat: new RegExp(_BW_CAT).test(m[1]), start: offset + m.index,
      nameEnd: offset + m.index + m[1].length, end: offset + m.index + m[0].length });
  };
  const before = _BW_LIST_OUT.exec(text);
  if (before) {
    const from = before.index + before[0].length, list = _bwListForward(text, from), seg = list.masked;
    const kind = _bwListKind(before[1]);
    items.marks = list.marks; items.listTo = list.to;
    for (const m of seg.matchAll(_BW_ITEM)) if (!/^ *(?:\([^)]*\))? *: *MISSED\b/.test(seg.slice(m.index + m[0].length))) take(m, from, kind);
  }
  const after = _BW_OUT_AFTER.exec(text);
  if (after) {
    const upto = text.slice(0, after.index);
    let from = Math.max(upto.lastIndexOf('. '), upto.lastIndexOf(';')) + 1;
    const kind = _bwListKind(upto.slice(Math.max(upto.lastIndexOf(')') + 1, from)));
    // correction: walk back over sentences that only name approaches (numbered or not)
    const { masked } = _bwMaskMarks(upto);
    for (;;) {
      const head = masked.slice(0, Math.max(0, from - 2)), cut = Math.max(head.lastIndexOf('. '), head.lastIndexOf('... '), head.lastIndexOf(';'));
      const prev = masked.slice(cut < 0 ? 0 : cut + 1, from);
      if (from <= 1 || !prev.replace(/[.\s]/g, '') || !_bwOnlyItems(prev.replace(/\.+\s*$/, ''))) break;
      from = cut < 0 ? 0 : cut + 1;
    }
    for (const p of masked.slice(from).matchAll(/\(([^()]*)\)/g)) {
      const at = from + p.index + 1;
      for (const m of p[1].matchAll(_BW_ITEM)) take(m, at, kind);
    }
  }
  // One approach alone: its chart name holds one category and a letter, a lettered pair (any categories),
  // or an unlettered pair with a category (one chart);
  // the verb follows the runway. One name with two categories alone reports CAT II/III itself (unchanged).
  for (const m of text.matchAll(_BW_ITEM)) {
    if (items.some(i => i.start <= m.index && m.index < i.end)) continue;
    const one = m[1].split(' OR ');
    const single = one.length === 1 && !/(?: AND |\/)(?:CAT )?I{1,3}\b/.test(m[1]) &&
      new RegExp('^' + _BW_APCH_TYPE + '(?: ' + _BW_CAT + ' [A-Z]| [A-Z] ' + _BW_CAT + ')$').test(m[1]);
    const unletteredCat = one.length > 1 && !one.every(lettered) && new RegExp(_BW_CAT).test(m[1]);   // F-177 (fix round 2)
    if (!single && !unletteredCat && !(one.length > 1 && one.every(lettered))) continue;
    if (_BW_APCH_VERB.test(text.slice(m.index + m[0].length).split(/[;:]|\.(?!\d)/)[0].trim())) take(m, 0, 'APCH');
  }
  return items;
}
// F-176 (fix round 2, replaces the fix round 1 order): a. an ident in quotes or slashes, or with its frequency or
// channel; b. the ident after the type; c. the ident before the type; d. none. At most 3 letters (or I-XXX).
function _bwNavName(s, m) {
  const after = s.slice(m.index + m[0].length), prior = s.slice(0, m.index);
  const type = w => new RegExp('^' + _BW_NAV_TYPE + '$').test(w);
  const date = (w, before, next) => _BW_NAV_DATE.test(w) && (/\b\d{1,2} *$/.test(before) || /^ *(?:\d{1,2}\b|(?:NOT )?BE\b)/.test(next));
  const ident = (w, before, next) => w && !_BW_NAV_STOP.test(w) && !type(w) && !/^\d+$/.test(w) && !date(w, before, next) ? w : null;
  // a. in quotes or slashes, or with its frequency or channel: read before the list of ordinary words (F-180)
  const q = after.match(/^ *['’‘`"]([A-Z0-9]{2,3})['’‘`"]/) || prior.match(/\/([A-Z0-9]{2,3})\/ (?:NAV )?$/);
  if (q) return q[1];
  const a = after.match(/^ +(?:IDENT? +)?\(?(I-[A-Z]{3}|[A-Z]{2,3})\)?(?=[ \/,.]|$)/);
  const freq = /^ *(?:\d{3}(?:\.\d+)? ?(?:MHZ|KHZ)|CH ?\d{1,3}[XY]?\b|\d{3}(?:\.\d+)?\/CH)/;
  if (a && freq.test(after.slice(a[0].length)) && !new RegExp(_BW_NAV_WORD).test(a[1]) && !type(a[1])) return a[1];
  // b. after the type
  const aName = a && ident(a[1], prior + m[0] + ' ', after.slice(a[0].length));
  if (aName) return aName;
  // c. before the type
  const b = prior.match(/\b([A-Z0-9]{2,3}) NAV $/) || prior.match(/(?:^|[\s,(])(I-[A-Z]{3}|[A-Z]{2,3})\)? $/);
  return (b && ident(b[1], prior.slice(0, prior.lastIndexOf(b[1], b.index + b[0].length)), ' ' + m[0] + after)) || null;   // d. none
}
const _bwNavCompatible = (row, named) => row === named || named.split('/').includes(row) || row.replace(/^D/, '') === named.replace(/^D/, '') ||
  named.replace(/^D/, '').split('/').includes(row.replace(/^D/, ''));
function _bwNavaids(text) {
  const s = text.replace(/\bON MAINT(?:ENANCE)?\. /g, 'ON MAINT ');
  const re = new RegExp('\\b' + _BW_NAV_TYPE + '\\b', 'g');
  const found = [], named = [];
  for (const m of s.matchAll(re)) {
    const prior = s.slice(0, m.index);
    if (/\b(?:ILS|LOC|LLZ|GP|GS)[ \/-]$/.test(prior)) continue;
    // The DME of an ILS ("ILS RWY 27 DME U/S", "ILS RWY 27 LOC/GP/DME U/S") is the ILS reader's (R1).
    if (m[0] === 'DME' && new RegExp('\\bILS (?:FOR )?(?:RWY|RUNWAY) ?' + _BW_END + '\\b[A-Z\\/, ]{0,20}$').test(prior)) continue;
    const name = _bwNavName(s, m);
    if (name) named.push({ type: m[0], name });
    const rest = s.slice(m.index + m[0].length);
    if (/^(?: [A-Z])? *(?:\(GPS\) *)?(?:RWY|RUNWAY|RW)\b|^ (?:APCH|APPROACH|RADIAL|R-\d|COURSE|CRS|REQUIRED|REQ|RECEIVERS?|MINIMUMS?|FIX)\b|^\/(?:DME)\b/.test(rest)) continue;
    const clause = rest.split(/[;:]|\.(?!\d)/)[0];
    const v = clause.match(new RegExp('^((?:(?!\\b(?:REQUIRED|REQ|EXC|EXCEPT|MINIMA|MINIMUMS?|APCH|APPROACH|PROC(?:EDURES?)?|DUE|SID|STAR|RWY|WITHOUT|IAP|MISSED|FOR INOP|ALS|ILS|LOC|GP|IM|OM|MM|LOM)\\b)' +
      '(?!\\b' + _BW_NAV_TYPE + '\\b)[^;:]){0,60}?)\\b(' + _BW_NOUSE + '|' + _BW_OUT + ')\\b'));
    if (!v) continue;
    // A part of its coverage (a sector, a radial, a range) or a ground checkpoint is not the navaid out.
    if (/\b(?:\d{3}-\d{3}|R-?\d{3}|RADIALS?|BEYOND|BLW|BELOW|ABOVE|SECTORS?|BRG|CHECK ?POINTS?|GND|\d+ ?NM|SFC-)\b/.test(v[1]) ||
        /^ *(?:[A-Z]+ )?(?:BEYOND|BLW|BELOW|ABOVE|BTN|BETWEEN|FM R|RADIALS?|R-?\d{3}|SECTORS?|\d{3}-\d{3})\b/.test(clause.slice(v.index + v[0].length))) continue;
    found.push({ type: m[0], name, nouse: new RegExp('^(?:' + _BW_NOUSE + '|UNRELIABLE|UNREL)$').test(v[2]) });
  }
  const rows = [];
  for (const f of found) {
    let name = f.name;
    if (!name) { const n = named.find(x => _bwNavCompatible(f.type, x.type)); if (n) name = n.name; }
    const label = (name ? name + ' ' : '') + f.type + (f.nouse ? ' DO NOT USE' : ' U/S');
    if (!rows.some(r => r.label === label)) rows.push({ label, type: f.type, name });
  }
  return { rows, named };
}
function _bwLead(nu) {
  const lines = nu.split('\n').map(l => l.trim()).filter(l => l && !_bwHeadLine(l));
  return lines.slice(0, 3).join(' ').replace(/\s+/g, ' ');
}
function _bwSubject(nu) {
  const lead = _bwLead(nu);
  const k = lead.match(/^(?:[A-Z0-9]{3,4} )?(?:\/[A-Z0-9]{3,4}\/ )?(SID|ODP|STAR|IAP|OBST|NAV|RWY|TWY|AD|APRON|SVC|COM|AIRSPACE|CHART|DATA)\b(?! (?:CHANGED|CHANGES|AMDT|RWY))/);
  if (k) return k[1];
  if (/^(?:MOBILE |TEMPO(?:RARY)? )?(?:OBST(?:ACLE)?S?|CRANES?)\b/.test(lead)) return 'OBST';
  // A SID named near the start of the first sentence (no keyword: ICAO form). An obstacle
  // it describes (with a position or a height) makes it an obstacle NOTAM.
  const sid = /\b(?:SIDS?|STANDARD INSTRUMENT DEPARTURES?)\b/.exec(lead.split(/\.(?!\d)/)[0]);
  if (sid && sid.index < 80) {
    return /\b(?:CRANES?|OBST(?:ACLE)?S?)\b[^.]{0,60}\b(?:PSN|\d+ ?FT (?:AMSL|AGL|MSL))\b/.test(_ownNotamText(nu)) ? 'OBST' : 'SID';
  }
  if (/^(?:TAKE ?-?OFF MINIM(?:UMS?|A)|TKOF MIN)/.test(lead)) return 'ODP';
  return null;
}
function _bwSidNames(t) {
  const names = [];
  const re = new RegExp('(?:^|[.,:;] *|\\.\\.\\. *)((?:[A-Z]+ ){0,2}[A-Z]+ ' + _BW_NUMBER + ') DEPARTURE\\b', 'g');
  for (const m of t.matchAll(re)) if (!/\b(?:OBST(?:ACLE)?|DIVERSE|TAKEOFF|DEPARTURE|PROC(?:EDURE)?S?)\b/.test(m[1]) && !names.includes(m[1])) names.push(m[1]);
  if (!names.length) for (const m of t.matchAll(/\bSIDS? ([A-Z]{2,5}\d[A-Z]{1,2})\b/g)) if (!names.includes(m[1])) names.push(m[1]);
  return names;
}
function _bwMissed(t) {
  const at = t.search(_BW_MISSED);
  if (at < 0) return null;
  // The segment form: "… SEGMENTS … NOT AVBL: ILS Z … RWY 33: MISSED APPROACH, VOR RWY 33: MISSED APPROACH."
  const seg = t.match(/\bSEGMENTS? OF [^:]*?(?:NOT AVBL|NOT AVAILABLE|UNAVBL|SUSPENDED|U\/S|WITHDRAWN): *(.*)$/);
  if (seg) {
    const items = [];
    const re = new RegExp('(?:^|, *)([A-Z][A-Z0-9 \\/()-]*?) (?:RWY|RUNWAY) ?(' + _BW_END + ')\\b *: *MISSED (?:APCH|APPROACH)\\b', 'g');
    for (const m of seg[1].matchAll(re)) items.push({ name: m[1].trim(), rwy: _bwEnd(m[2]) });
    return items.length ? { segment: true, items } : null;
  }
  // The FAA form: titles and amendments, then "MISSED APCH: …" and nothing else changed.
  const before = t.slice(0, at);
  const from = before.search(/\b(?:IAP|INSTR(?:UMENT)? APCH PROC(?:EDURE)?|(?:ILS|LOC|RNAV|RNP|VOR|NDB|GLS|LDA|SDF)\b)/);
  if (from < 0 || _BW_NOT_MISSED.test(before.slice(from))) return null;
  // Climb figures from every sentence about the missed approach.
  const climb = t.slice(at).split(/[.;](?!\d)/).filter((c, i) => i === 0 || _BW_MISSED.test(c))
    .flatMap(c => [...c.matchAll(_climb)].map(m => m[1] + 'FT/NM'));
  return { segment: false, climb };
}

const _bwKey = r => (r.rwy || r.subject || '') + ':' + r.label;
// F-193: a sentence with departure words; a sentence about a departure (its words, or a reference)
const _bwDepSentence = t => _BW_DEP_WORDS.test(t) || _BW_TKOF_WORD.test(t) || _BW_ODP_WORD.test(t) || _bwSidNames(t).length > 0;
const _bwAboutDeparture = t => _bwDepSentence(t) || !_BW_ARR_WORDS.test(t) && (_BW_DEP_ABOUT.test(t) || _bwIsReference(t));
// a sentence that names a BW01 subject, a chart or a navaid's signal (ident, frequency), or only a runway (a title, a heading)
const _BW_CHART_WORDS = /\b(?:STARS?|IAPS?|IAC|CHARTS?|AMDT|APCH|APPROACH(?:ES)?|PROC(?:EDURES?)?|ODP)\b/;
const _BW_SIGNAL = /\b(?:IDENT(?:IFICATION)?|IDENT CODE|FREQ(?:UENCY)?|CH(?:ANNEL)?|SIGNALS?|COVERAGE|RADIAT(?:ING|ED|ES|E)|TRANSMI(?:TTING|TTED|TS|T))\b/;
const _bwNamesSubject = t => new RegExp(_BW_OWN_WORDS.source).test(t) || _BW_CHART_WORDS.test(t) || _BW_SIGNAL.test(t) ||
  !_bwHasSubject(t.replace(/\b(?:RWYS?|RUNWAYS?|RW) ?\d\S*/g, ' '));
// F-193: a separate sentence with no state that says something joins the statement beside it only when it is about it:
// beside a departure, about the departure; beside any other, naming a BW01 subject, a chart, a navaid's signal or
// only a runway. A sentence that says nothing of its own (a place, a level band, a heading) stays beside it.
// (a sentence with no subject says nothing of its own and still joins the one before)
const _bwSays = t => _bwHasState(t) || _BW_SAYS.test(t) || _BW_ARR_WORDS.test(t);
const _bwAbout = (s, n) => !_bwSays(s) || (_bwDepSentence(n) ? _bwAboutDeparture(s) : _bwNamesSubject(s));
const _bwStrength = r => r.level === 'red' ? (r.followsWeather ? 2 : 3) : r.level === 'yellow' ? 1 : 0;

// design § 3, shared words: the ILS parts out in "<ILS part> AND <subject> <state>"
function _bwIlsShared(text) {
  const out = [];
  for (const m of text.matchAll(_BW_ILS_SHARED)) {
    const rwy = m[1] || m[3] || m[5];
    // (the other subject is equipment of the approach: its lights, RVR, DME or a marker)
    if (!rwy || !_BW_ILS_KIN.test(m[4])) continue;
    // (a part of the coverage, "U/S BEYOND 20NM", "UNUSABLE BELOW 500FT", is not the ILS out: R2)
    if (_BW_PARTIAL.test(text.slice(m.index + m[0].length))) continue;
    const prior = text.slice(0, m.index);
    if (/\b(?:ILS|OR|AND|CAT I{1,3}|[A-Z]) $/.test(prior) && m[2] !== 'ILS') continue;   // a part of an approach title
    const part = _bwPart(m[2]);
    out.push({ rwy: _bwEnd(rwy), kind: part === 'ILS' ? 'ILS' : part });
  }
  return out;
}

// the sentences of the body: the header lines are no sentence (as _bwLead reads them)
// (FlightKeys: the first line, with the NOTAM ID and its dates, is a header line too)
const _BW_FK_HEAD = /^(?:[A-Z0-9]{3,4}\s+){1,2}[A-Z]\d{4}\/\d{2}\s+\d{4}-[A-Z]{3}-\d{2}\b/;
const _bwHeadLine = l => /^-\s/.test(l) || _BW_FK_HEAD.test(l) || _BW_SCHED.test(l) || /^(?:SCHEDULE|CREATED):/.test(l) ||
  /^(?:\d{2}(?:-\d{2})?[ ,]+)+\d{4}-\d{4}/.test(l);
const _bwBody = nu => _ownNotamText(nu).split('\n').map(l => l.trim()).filter(l => l && !_bwHeadLine(l)).join(' ').replace(/\s+/g, ' ').trim();

// ── The statements of a NOTAM body ────────────────────────────────────────────────────────
const _bwHasState = t => _BW_STMT_STATE.test(t);
const _bwHasWordState = t => _BW_WORD_STATE.test(t);
function _bwHasSubject(t) {
  const s = t.replace(_BW_STMT_STATE, ' ').replace(new RegExp(_BW_STMT_STATE.source, 'g'), ' ').replace(_BW_NOT_SUBJECT, ' ')
    .replace(/\b(?:RWYS?|RUNWAYS?|RW)\b/g, 'RWY');
  return /[A-Z]{2,}/.test(s.replace(/\bRWY\b(?! ?\d)/g, ' ').replace(/\d+[A-Z]?\b/g, ' ').replace(/\b[A-Z]\b/g, ' ')) || /\bRWY ?\d/.test(s);
}
// Sequential item marks (1. 2. … / A. B. … / dashes) blanked; their places are statement starts.
function _bwMarks(body) {
  const at = [];
  let num = 0, let_ = 0;
  const masked = body.replace(_BW_LIST_MARK, (m, pre, mk, off) => {
    const n = mk.match(/^\d+/), l = mk.match(/^[A-Z](?=[.)])/);
    if (n && +n[0] !== num + 1) return m;
    if (l && l[0].charCodeAt(0) - 64 !== let_ + 1) return m;
    if (n) num++; else if (l) let_++;
    at.push(off + pre.length);
    return pre + ' '.repeat(mk.length);
  });
  return { masked, at };
}
// Cut places: [start, end, type] with type S (sentence, item mark) or C (clause: ", ", " AND ", " & ").
function _bwCuts(m, marks, from, to) {
  const cuts = [];
  for (const x of m.slice(from, to).matchAll(/\.{3} ?|\.(?!\d)(?= |$) ?|; ?/g)) cuts.push([from + x.index, from + x.index + x[0].length, 'S']);
  for (const a of marks) if (a >= from && a < to) cuts.push([a, a, 'S']);
  let depth = 0;
  for (let i = from; i < to; i++) {
    const ch = m[i];
    if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth) continue;
    const rest = m.slice(i, i + 6);
    if (/^, +/.test(rest)) { const k = rest.match(/^, +/)[0].length; cuts.push([i, i + k, 'C']); i += k - 1; }
    else if (/^ AND /.test(rest) && !/^ AND (?:CAT )?I{1,3}\b/.test(m.slice(i, i + 12))) { cuts.push([i, i + 5, 'C']); i += 4; }
    else if (/^ & /.test(rest)) { cuts.push([i, i + 3, 'C']); i += 2; }
  }
  return cuts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
// The pieces between the cuts: [{start, end, cut}] (cut: the type of the cut before the piece).
function _bwPieces(m, marks, from, to) {
  const out = [];
  let s = from, type = 'S';
  for (const [a, b, t] of _bwCuts(m, marks, from, to)) {
    if (a < s) { if (t === 'S') type = 'S'; s = Math.max(s, b); continue; }
    if (m.slice(s, a).trim()) { out.push({ start: s, end: a, cut: type }); type = t; }
    else if (t === 'S') type = 'S';
    s = b;
  }
  if (m.slice(s, to).trim()) out.push({ start: s, end: to, cut: type });
  return out;
}
const _bwItemsOnly = t => _bwOnlyItems(t.replace(/\b(?:AMDT|ORIG)(?:[- ]?[A-Z0-9]+)?\b|\b(?:APCH|APPROACH|PROC(?:EDURE)?S?|CHART)\b/g, ' ').replace(/:/g, ' ')) ||
  /^\s*(?:3[0-6]|[12]\d|0?[1-9])[LCRB]?\s*$/.test(t);
// A list with its verb before the items: from its heading to its last item (the first part with its own
// state, or another form of item, ends it). A reason before the heading in its sentence is part of it.
function _bwListSpans(m, marks) {
  const spans = [];
  for (const h of m.matchAll(new RegExp(_BW_LIST_OUT.source, 'g'))) {
    if (spans.some(s => h.index < s.end)) continue;
    const cut = [...m.slice(0, h.index).matchAll(/\.{3} ?|\.(?!\d)(?= |$) ?|; ?/g)].pop();
    const sentence = cut ? cut.index + cut[0].length : 0;
    const prefix = m.slice(sentence, h.index).trim();
    const the = /\bTHE $/.test(m.slice(sentence, h.index)) ? 4 : 0;
    const start = prefix && _BW_REASON.test(prefix) ? sentence : h.index - the;
    let end = h.index + h[0].length;
    // (a reason may stand between the list verb and its items: "… U/S, DUE TO ZQX VOR U/S: 1. …")
    const after = m.slice(end).match(/^ *,? *(?:(?:DUE(?: TO)?|BECAUSE(?: OF)?|OWING TO)\b(?:[^:.;]|\.(?=\d))*:)? *:? */)[0];
    const first = m.slice(end + after.length, end + after.length + 40);
    if (/\b(?:DUE|BECAUSE|OWING)\b/.test(after)) end += after.length;
    let kind = _bwListKind(h[1]);
    if (!h[1].trim() && /^(?:STARS?|SIDS?|ARRIVALS?|DEPARTURES?|TRANSITIONS?|ROUTES?)\b/.test(first)) kind = 'OTHER';
    if (kind === 'OTHER') {
      const stop = m.slice(end).search(/\.(?!\d)(?= |$)|;/);
      end = stop < 0 ? m.length : end + stop;
    } else {
      const bracket = p => /^(?:IAC(?:-\d+)? *)?\(/.test(p.trim());
      let firstForm = null;
      for (const p of _bwPieces(m, marks, end, m.length)) {
        // (the reason of an item is part of it: "… ILS Z RWY 27 DUE TO ZQX VOR U/S.")
        const t = m.slice(p.start, p.end).replace(/\s+(?:DUE(?: TO)?|BECAUSE(?: OF)?|OWING TO)\b.*$/, '');
        if (!_bwItemsOnly(t)) break;
        if (firstForm === null) firstForm = bracket(t);
        else if (bracket(t) !== firstForm) break;
        end = p.end;
      }
    }
    spans.push({ start, end, kind, heading: h.index });
  }
  return spans;
}
const _bwIsCondition = t => _BW_CONDITION.test(t.trim());
const _bwIsReference = t => _BW_REFERENCE.test(t.trim());
const _bwIsReason = t => _BW_REASON.test(t.trim());
// One sentence's parts grouped into statements: a cut only where both sides have a subject and a state
// of their own, the left side is not a condition or a reference, and no runway list, chart name or
// list of values is cut.
function _bwGroup(m, parts) {
  const groups = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i], t = m.slice(p.start, p.end);
    const last = groups[groups.length - 1];
    if (!last || p.cut === 'S') { groups.push({ start: p.start, end: p.end }); continue; }
    const L = m.slice(last.start, last.end);
    const join = _bwIsCondition(t) || _bwIsReference(t) || _bwIsReason(t) || !_bwHasSubject(t) ||
      !_bwHasWordState(L) || _bwIsCondition(L) || _bwIsReference(L) || _bwIsReason(L) ||
      /\b(?:RWYS?|RUNWAYS?|RW) ?(?:3[0-6]|[12]\d|0?[1-9])[LCRB]?$/.test(L) && /^(?:3[0-6]|[12]\d|0?[1-9])[LCRB]?\b/.test(t) ||
      !_bwHasWordState(t) && !parts.slice(i + 1).some(q => q.cut === 'C' && _bwHasWordState(m.slice(q.start, q.end)));
    if (join) last.end = p.end; else groups.push({ start: p.start, end: p.end });
    // a stateless part before a part with its verb joins that part (shared verb, list with its verb after)
  }
  return groups;
}
// The statements of a body: [{ t, m, start, end, list, lead, head }] (t as written, m with item marks blanked).
function _bwStatements(body) {
  const { masked: m, at: marks } = _bwMarks(body);
  const lists = _bwListSpans(m, marks);
  const raw = [];
  let pos = 0;
  const plain = (from, to) => {
    const pieces = _bwPieces(m, marks, from, to);
    const sentences = [];
    for (const p of pieces) { if (p.cut === 'S' || !sentences.length) sentences.push([]); sentences[sentences.length - 1].push(p); }
    for (const s of sentences) for (const g of _bwGroup(m, s)) raw.push({ start: g.start, end: g.end });
  };
  for (const l of lists) { if (l.start > pos) plain(pos, l.start); raw.push({ start: l.start, end: l.end, list: l.kind }); pos = l.end; }
  if (pos < m.length) plain(pos, m.length);
  // Across sentences: a statement with no state joins the next one (a chart or SID title, a heading); one with
  // no subject, a condition, a reference or a reason joins the one before. A keyword lead stands alone.
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const s = raw[i], t = m.slice(s.start, s.end);
    if (!/[A-Z]{2}/.test(t)) continue;
    // (a lead that also names a runway is a chart title as well: it keeps the keyword and joins the next statement)
    if (!out.length && _BW_KEYWORD_LEAD.test(t.trim()) && !_bwHasState(t)) {
      if (/\b(?:RWYS?|RUNWAYS?)\b/.test(t)) out.push({ ...s, open: true, keywordLead: true }); else out.push({ ...s, lead: true });
      continue;
    }
    const last = out[out.length - 1];
    const lastT = last ? m.slice(last.start, last.end) : '';
    if (last && !last.lead && (last.open && !last.list && _bwAbout(lastT, t) ||
        !s.list && (!_bwHasSubject(t) || _bwIsCondition(t) || _bwIsReference(t) || _bwIsReason(t)))) {
      if (last.open && s.list) last.list = s.list;
      if (last.open && !last.title) last.title = { start: last.start, end: last.end };
      last.end = s.end; last.open = !_bwHasState(m.slice(last.start, last.end)) && !last.list;
      continue;
    }
    out.push({ ...s, open: !s.list && !_bwHasState(t) && !/:\s*$/.test(t) });
  }
  // A statement with no state at the end (nothing after it to name) belongs to the one before it.
  const end = out[out.length - 1], before = out[out.length - 2];
  if (end && end.open && before && !before.lead && !end.title && _bwAbout(m.slice(end.start, end.end), m.slice(before.start, before.end))) {
    before.end = end.end; out.pop();
  }
  // A heading that names a navaid ("ZQX VOR/DME LIMITATIONS:") is the subject of the items after it.
  let head = null;
  for (const s of out) {
    const t = m.slice(s.start, s.end);
    if (/:\s*$/.test(t) && new RegExp('\\b' + _BW_NAV_TYPE + '\\b').test(t) && !_bwHasState(t)) { head = t.trim().replace(/:$/, ''); s.heading = true; continue; }
    if (head && marks.some(a => a >= s.start && a <= s.start + 1)) s.head = head; else if (!marks.some(a => a >= s.start && a <= s.start + 1)) head = null;
  }
  return out.map(s => ({ t: body.slice(s.start, s.end).trim(), m: m.slice(s.start, s.end).trim(), start: s.start, end: s.end,
    list: s.list || null, lead: !!s.lead, keywordLead: !!s.keywordLead, head: s.head || null, heading: !!s.heading,
    title: s.title ? { start: s.title.start, end: s.title.end } : null }));
}

// ── The facts of one statement ────────────────────────────────────────────────────────────
// A fact: { kind, chart, ident, rwys, state, climb, departure, reason, label } (design § 1). kind NOTSURE
// carries the reason the reader is not sure (N2, N3, N5).
function _bwFacts(st, ctx) {
  const facts = [];
  if (st.lead || st.heading) return facts;
  const add = f => facts.push({ chart: null, ident: null, rwys: [], state: 'OUT', climb: null, departure: false, reason: false, ...f });
  const t = st.m.replace(/\s+/g, ' ').replace(_BW_NO_CHANGE, c => ' '.repeat(c.length));
  // a condition gives no fact; its first word stays, so that an outage it limits is not an outage
  const d = t.replace(_BW_COND_CLAUSE, c => c.replace(/^(\S+)(.*)$/, (w, a, b) => a + ' '.repeat(b.length)));
  // the reason of the statement ("… DUE TO ZQX VOR U/S", "DUE TO ZQX VOR U/S, …") and the rest of it
  const rm = d.match(/^(?:DUE(?: TO)?|BECAUSE(?: OF)?|OWING TO)\b[^;]*?(?:, |(?= (?:THE )?(?:FOLLOWING|FLW)\b))/) || d.match(/\b(?:DUE(?: TO)?|BECAUSE(?: OF)?|OWING TO)\b.*$/);
  const reasonText = rm ? rm[0] : '', main = rm ? d.slice(0, rm.index) + ' '.repeat(rm[0].length) + d.slice(rm.index + rm[0].length) : d;
  const hits = _runwaySubjects(main).filter(h => !h.location);
  const ends = [...new Set(hits.flatMap(h => h.ends))];

  // R1 / R2 — the ILS, its localizer, glide path or DME out, or not to be used.
  const ils = _bwIlsOutages(d);
  for (const o of _bwIlsShared(d)) if (!ils.some(x => x.rwy === o.rwy)) ils.push(o);
  for (const o of ils) add({ kind: o.kind === 'DME' ? 'ILS_DME' : o.kind, chart: 'ILS', rwys: [o.rwy] });
  // R1 — listed approaches (verb before or after), each half of a lettered pair; a category in a chart name
  // is not CAT II/III not available.
  const listed = _bwListedApproaches(st.list ? st.t.replace(/\s+/g, ' ') : d);
  if (st.list && st.list !== 'OTHER' && !listed.length) add({ kind: 'NOTSURE', why: 'N3' });
  if (st.list === 'OTHER' && !_BW_ITEM_PROC.test(t.slice(t.indexOf(':') + 1))) add({ kind: 'NOTSURE', why: 'N3' });
  for (const it of listed) {
    if (it.kind === 'APCH') for (const half of it.halves) add({ kind: 'APCH', chart: half, rwys: it.ends });
    else if (it.kind === 'MISSED') add({ kind: 'MISSED', chart: it.name, rwys: it.ends, state: 'CHANGED' });
    // a list of circling procedures: the lines v1.15.0 gives the statement alone (F-175)
    else if (it.kind === 'CIRCLING') add({ kind: 'CIRCLING', chart: it.name, rwys: it.ends, state: 'CHANGED', t: st.t });
    else if (it.kind === 'CAT') add({ kind: 'CAT23', chart: 'ILS', rwys: it.ends, state: 'CAT_NA' });
  }
  let catText = d;
  for (const it of listed.filter(i => i.cat && i.kind !== 'CAT' && !st.list)) {
    catText = catText.slice(0, it.start) + catText.slice(it.start, it.nameEnd).replace(new RegExp(_BW_CAT, 'g'), w => ' '.repeat(w.length)) + catText.slice(it.nameEnd);
  }
  if (st.list) catText = '';
  const firstRwy = () => ils[0]?.rwy || ends[0] || null;
  if (_BW_CAT_NA.test(catText) && !listed.some(i => i.kind === 'CAT')) {
    const rwy = _bwClauseRunway(catText) || firstRwy();
    // (today's words, R1: the approach as v1.15.0 names it)
    add({ kind: 'CAT23', chart: _apchTypeLabel(d) || (/\bILS\b/.test(d) ? 'ILS' : 'APCH'), rwys: rwy ? [rwy] : [], state: 'CAT_NA' });
  }
  if (/\bDOWNGRADED\b/.test(catText) && (_BW_DOWNGRADE.test(catText) || NM.CAT_DG.test(catText) && /\bILS\b/.test(d))) {
    const rwy = _bwClauseRunway(catText) || firstRwy();
    add({ kind: 'ILS', state: 'DOWNGRADED', chart: 'ILS', rwys: rwy ? [rwy] : [] });
  }
  // R1 — one approach reported not available, suspended or out ("RNP RWY 27 NOT AVBL").
  if (!st.list) for (const h of hits) {
    if (!h.name || /\bCAT I{1,3}/.test(h.name) || h.name === 'LPV') continue;
    if (/^(?:LGTS?|LIGHTS?|LIGHTING)\b/.test(h.after) || /\b(?:LGTS?|LIGHTS?)\b/.test(h.before.split(/[;,]|\.(?!\d)/).pop())) continue;
    const tail = h.after.split(/[;:]|\.(?!\d)/)[0];
    if (!_BW_APCH_VERB.test(tail)) continue;
    for (const name of h.names) for (const end of h.ends) {
      if (/^(?:ILS|LOC|LOCALI[SZ]ER|LLZ|GP|GS)$/.test(name) && ils.some(o => o.rwy === end)) continue;
      if (listed.some(i => i.ends.includes(end) && (i.halves.includes(name) || i.parts.includes(name)))) continue;   // a part of a chart read
      add({ kind: 'APCH', chart: name, rwys: [end] });
    }
  }
  // R4 — a missed approach: its own words, with its climb figure.
  const ma = _bwMissed(d);
  if (ma && ma.segment) for (const it of ma.items) add({ kind: 'MISSED', chart: it.name, rwys: [it.rwy], state: 'CHANGED' });
  else if (ma && !listed.some(i => i.kind === 'MISSED')) {
    // (its climb figures may stand in the statements about the missed approach after it)
    const at = d.search(_BW_MISSED), maText = d.slice(at) + (st.laterMissed ? '. ' + st.laterMissed : '');
    const figure = rwy => {
      const n = String(parseInt(rwy, 10)), side = rwy.replace(/^\d+/, '');
      const m = maText.match(new RegExp('\\bRWY ?0?' + n + side + '\\b[^.;]{0,60}?(\\d+(?:\\.\\d+)?) *FT *(?:PER|\\/) *NM'));
      return m ? m[1] + 'FT/NM' : ma.climb.length === 1 ? ma.climb[0] : null;
    };
    // (a runway whose chart name is not read still takes the line when a procedure word stands before it)
    const titled = h => h.name || /\b(?:ILS|LOC|RNAV|RNP|VOR|NDB|GLS|LDA|SDF)\b[^.,;:]*$/.test(d.slice(0, h.start));
    for (const h of _runwaySubjects(d.slice(0, at)).filter(x => !x.location && titled(x))) for (const end of h.ends) {
      add({ kind: 'MISSED', chart: h.name || 'APCH', rwys: [end], state: 'CHANGED', climb: figure(end) });
    }
  }
  const approach = facts.some(f => f.kind !== 'NOTSURE');
  if (ctx.obst) return facts;   // an obstacle NOTAM: only approach facts are read (Trap 2)

  // R4 — a departure: a SID, the takeoff minimums, the obstacle departure procedure (its subject, before its state).
  const at = re => { const x = main.search(re); return x < 0 ? Infinity : x; };
  const sidNames = _bwSidNames(main);
  const stateAt = at(_BW_DEP_STATE);
  const sidAt = Math.min(at(_BW_SID_WORD), sidNames.length ? main.indexOf(sidNames[0]) : Infinity);
  const depAt = Math.min(sidAt, at(_BW_TKOF_WORD), at(_BW_ODP_WORD));
  // the keyword makes a statement a departure's only when the NOTAM names a departure (correction 4)
  const keywordDep = (ctx.keyword === 'SID' || ctx.keyword === 'ODP') && ctx.depNamed;
  // "CHANGES TO SID …": the state as a noun before its subject
  const nounState = depAt < Infinity && /\b(?:CHANGES?|AMENDMENTS?|REVISIONS?) (?:TO|OF) (?:THE |ALL )?$/.test(main.slice(0, depAt));
  // a SID and a STAR in one statement keep the line on the arrival card (Trap 2)
  const arrival = /\b(?:STARS?|ARRIVALS?)\b/.test(main);
  // an obstacle beside a departure keeps its rule (Trap 2): outside a SID or ODP NOTAM, an obstacle with its
  // position or height anywhere in the statement (its reason too); in one, an obstacle with no state of the departure
  const obstWords = /\b(?:OBST(?:ACLE)?S?|CRANES?)\b/;
  const obstacle = ctx.keyword === 'SID' || ctx.keyword === 'ODP'
    ? obstWords.test(main.replace(new RegExp(_BW_ODP_WORD.source, 'g'), ' ')) && !_BW_DEP_STATE.test(main) && !_BW_GPS_EXC.test(t)
    : obstWords.test(t.replace(new RegExp(_BW_ODP_WORD.source, 'g'), ' ')) && /\b(?:PSN|AMSL|AGL|MSL)\b|\b\d{4,6}(?:\.\d+)?[NS] ?\d{5,7}(?:\.\d+)?[EW]\b/.test(t);
  const navType = new RegExp('\\b' + _BW_NAV_TYPE + '\\b');
  // in a procedure NOTAM, a statement that names only a navaid gives its reason (below), not a departure
  const navOnly = depAt === Infinity && navType.test(main);
  const gpsExc = _BW_GPS_EXC.test(t);
  let departure = false;
  if (!approach && !navOnly && !arrival && !obstacle && (depAt < Infinity && (depAt <= stateAt || nounState) || keywordDep && (gpsExc || _BW_DEP_STATE.test(main)))) {
    departure = true;
    const sid = sidAt < Infinity || ctx.keyword === 'SID';
    if (gpsExc) {
      const lost = /\bLOST COMM(?:UNICATIONS?|S)?\b/.test(t);
      if (sid) for (const n of sidNames.length ? sidNames : ['SID']) add({ kind: 'SID', ident: n === 'SID' ? null : n, state: lost ? 'GPS_LOST_COMM' : 'GPS_REQUIRED', departure: true });
      else add({ kind: 'ODP', rwys: [...new Set(_runwaySubjects(main).filter(h => !h.location && !h.name).flatMap(h => h.ends))], state: lost ? 'GPS_LOST_COMM' : 'GPS_REQUIRED', departure: true });
    } else add({ kind: sid && at(_BW_TKOF_WORD) > sidAt ? 'SID' : _BW_TKOF_WORD.test(main) ? 'TKOF' : sid ? 'SID' : 'ODP',
      ident: sidNames[0] || null, rwys: ends, state: 'CHANGED', departure: true, byKeyword: depAt === Infinity });
  }

  // R3 — the navaid itself; given as the reason of a fact (or in a procedure NOTAM, FAA form) it has no line (R4).
  const navOf = (text, reason) => {
    for (const n of _bwNavaids(text).rows) {
      const isReason = ctx.keyword && ['IAP', 'SID', 'ODP', 'STAR'].includes(ctx.keyword) || reason && facts.some(f => f.kind !== 'NOTSURE');
      add({ kind: 'NAVAID', ident: n.name, label: n.label, state: / DO NOT USE$/.test(n.label) ? 'NOUSE' : 'OUT', reason: !!isReason,
        departure: !!isReason && (keywordDep || facts.some(f => f.departure)) });
    }
  };
  if (st.head) {
    // numbered items under a heading that names a navaid: each item with a navaid type reported out is that navaid's
    const hm = st.head.match(new RegExp('\\b' + _BW_NAV_TYPE + '\\b'));
    const ident = hm && _bwNavName(st.head, hm);
    const im = d.match(new RegExp('\\b(' + _BW_NAV_TYPE + ')\\b[^.;]{0,40}?\\b(' + _BW_NOUSE + '|' + _BW_OUT + ')\\b'));
    if (ident && im) add({ kind: 'NAVAID', ident, label: `${ident} ${im[1]}${new RegExp('^(?:' + _BW_NOUSE + '|UNRELIABLE|UNREL)$').test(im[2]) ? ' DO NOT USE' : ' U/S'}`,
      state: 'OUT', reason: ['IAP', 'SID', 'ODP', 'STAR'].includes(ctx.keyword), departure: keywordDep });
  } else {
    navOf(main, false);
    if (reasonText) navOf(reasonText, true);
  }
  // a navaid named in a procedure NOTAM with another state ("GMN VOR R-310 RESTRICTED"): the reason, no line (R4)
  if (ctx.keyword && !facts.length && _bwNavaids(main).named.length && _bwHasWordState(main))
    add({ kind: 'NAVAID', ident: null, label: null, reason: true, departure: keywordDep });
  // R3 — GPS unreliable, degraded, jammed or spoofed (GPS out or lost: not taken, v1.15.0 reads it).
  if (_BW_GPS_UNREL.test(d) && !_BW_GPS_HARD.test(d)) add({ kind: 'GPS', state: 'UNRELIABLE', departure: false });
  // N2 — a restored or available word next to an outage the reader read
  if (facts.some(f => !f.departure && f.kind !== 'NOTSURE' && f.kind !== 'MISSED' && f.kind !== 'CIRCLING') &&
      _BW_RESTORED.test(d.replace(/\bNOT FOR OPERATIONAL USE\b/g, ' '))) add({ kind: 'NOTSURE', why: 'N2' });
  return facts;
}

// ── Fact → line (design § 5, with the corrections of the rebuild brief) ───────────────────
// departure(): the v1.15.0 lines of the departure statements at the departure (its SID, TKOF MIN words);
// alone(t): the v1.15.0 lines of one statement on its own, in words of R1 to R4 (a circling list, F-175).
function _bwLines(facts, role, gpsFiled, departure, alone) {
  const orig = role === 'ORIG';
  const apchSlot = orig ? 5 : 2, changeSlot = orig ? 5 : 3, navSlot = orig ? 5 : 2;
  const rows = [];
  const r1 = (rwy, label) => ({ slot: apchSlot, level: 'red', rwy, label, keyRe: NM.US_WORDS, followsWeather: true });
  const ending = f => gpsFiled === false ? ' — NA, GPS NOT FILED' : f.state === 'GPS_LOST_COMM' ? ' — LOST COMM: RNAV WITH GPS REQUIRED' : ' — RNAV WITH GPS REQUIRED';
  for (const f of facts) {
    const out = [];
    const each = fn => { for (const rwy of f.rwys.length ? f.rwys : [null]) out.push(fn(rwy)); };
    if (f.kind === 'ILS' && f.state === 'DOWNGRADED') each(rwy => r1(rwy, rwy ? `ILS DOWNGRADED RWY ${rwy}` : 'ILS DOWNGRADED'));
    else if (f.kind === 'ILS') each(rwy => r1(rwy, `ILS RWY ${rwy} U/S`));
    else if (f.kind === 'LOC') each(rwy => r1(rwy, `LOC U/S RWY ${rwy}`));
    else if (f.kind === 'GP') each(rwy => r1(rwy, `ILS GS U/S RWY ${rwy} (LOC ONLY)`));
    else if (f.kind === 'ILS_DME') each(rwy => ({ slot: apchSlot, level: 'yellow', rwy, label: `ILS DME U/S RWY ${rwy}`, keyRe: NM.US_WORDS }));
    else if (f.kind === 'CAT23') each(rwy => r1(rwy, rwy ? `${f.chart} RWY ${rwy} CAT II/III N/A` : 'APCH CAT II/III N/A'));
    else if (f.kind === 'APCH') each(rwy => r1(rwy, `${f.chart} RWY ${rwy} U/S`));
    else if (f.kind === 'CIRCLING') out.push(...alone(f.t).filter(r => f.rwys.includes(r.rwy)));
    else if (f.kind === 'MISSED') each(rwy => ({ slot: changeSlot, level: 'yellow', rwy, keyRe: NM.RESTR_WORDS,
      label: `${f.chart} RWY ${rwy} — MISSED APCH CHANGE${f.climb ? ', CLIMB ' + f.climb : ''}` }));
    else if (f.kind === 'NAVAID' && !f.reason) out.push({ slot: navSlot, level: 'yellow', rwy: null, label: f.label, keyRe: NM.US_WORDS, navaid: true });
    else if (f.kind === 'GPS') out.push({ slot: orig ? 5 : 3, level: 'yellow', rwy: null, label: 'GPS/GNSS UNRELIABLE', keyRe: NM.US_WORDS });
    else if (f.departure && orig && /^GPS_/.test(f.state)) {
      const level = gpsFiled === false ? 'red' : 'yellow';
      if (f.kind === 'SID') out.push({ slot: 4, level, rwy: null, label: `${f.ident ? f.ident + ' DEPARTURE' : 'SID'}${ending(f)}`, keyRe: NM.RESTR_WORDS, category: 'SID' });
      else each(rwy => ({ slot: 2, level, rwy, label: `DEPARTURE PROC${rwy ? ' RWY ' + rwy : ''}${ending(f)}`, keyRe: NM.RESTR_WORDS }));
    } else if (f.departure && orig) out.push(...departure());
    for (const r of out) rows.push(f.departure ? { ...r, departureFact: true } : r);
  }
  return rows;
}

// ── The card (design § 6): a departure fact has no line on an arrival card ───────────────
function _bwCardRows(facts, rows, role) {
  if (role === 'ORIG') return { rows, departureOnly: false };
  const kept = rows.filter(r => !r.departureFact);
  const departureOnly = !kept.length && facts.some(f => f.departure) && facts.every(f => f.departure || f.kind === 'NAVAID' && f.reason);
  return { rows: departureOnly ? [] : kept, departureOnly };
}

// ── Not sure (design § 4): the whole NOTAM keeps the v1.15.0 lines ───────────────────────
function _bwNotSure(stmts, facts, leftRows, whole) {
  const marker = facts.find(f => f.kind === 'NOTSURE');
  if (marker) return marker.why;
  if (leftRows.some(r => r.label && _BW_LINE.test(r.label))) return 'N1';
  // N4: a condition names another subject that v1.15.0 shows as a line in this NOTAM
  const conds = stmts.filter(s => s.facts.length).flatMap(s => s.m.match(_BW_COND_CLAUSE) || []);
  for (const c of conds) {
    const w = c.match(/\b(?:ALS|MALSR?|ALSF?[-\d]*|PAPI|VASIS?|RVR|TDZL?|RCLL?|HIRL|REIL|LGTS?|LIGHTS?|LIGHTING)\b/);
    if (w && whole().some(r => r.label && !_BW_LINE.test(r.label) && r.label.includes(w[0].replace(/S$/, '')))) return 'N4';
  }
  return null;
}

// ── The rest (design § 3): the statements without a fact, as written ────────────────────
function _bwRest(body, stmts) {
  const pieces = [];
  const other = stmts.some(s => !s.lead && !s.facts.length && !s.cont);
  for (const s of stmts) {
    // the chart title of a statement with a fact names the subject of the rest (design § 2)
    if (other && s.facts.length && s.title) pieces.push({ ...s.title, titleOf: s });
    else if (!s.facts.length && !s.cont && (!s.lead || other)) pieces.push(s);
  }
  let out = '', last = null;
  for (const s of pieces) {
    if (last && !s.titleOf && !last.titleOf && stmts.indexOf(s) === stmts.indexOf(last) + 1) out += body.slice(last.end, s.end);
    else out += (out ? (/[.;]\s*$/.test(out) ? ' ' : '. ') : '') + body.slice(s.start, s.end).trim();
    last = s;
  }
  return out.replace(/^[\s,;&]*(?:AND\b)?[\s,;&]*/, '').replace(/[\s,;&]*(?:\bAND)?[\s,;&]*$/, '').trim();
}

// Today's lines (v1.15.0) in the words of R1 to R4, for the rest and for a NOTAM without a fact: an approach
// out follows the weather (R1); a navaid line is General, yellow, with the navaid's name (R3); a DME line bound
// to a runway needs a DME out (R1: "ILS DME only"), else the approach's own line; in a procedure NOTAM the
// navaid given as the reason has no line (R4).
function _bwToday(rows, text, role, facts, keyword) {
  const orig = role === 'ORIG', navSlot = orig ? 5 : 2, changeSlot = orig ? 5 : 3;
  let out = rows.map(r => ({ ...r }));
  for (const r of out) {
    const label = r.label || '';
    const m = label.match(new RegExp('^(' + _procedure + ') RWY (' + _BW_END + ') U\\/S$'));
    if (m && r.rwy && !/\bCAT I{1,3}/.test(m[1]) || /^(?:ILS GS U\/S RWY \S+ \(LOC ONLY\)|LOC U\/S RWY \S+)$/.test(label) ||
        /CAT II\/III N\/A$|\bDOWNGRADED\b/.test(label) && !/^ARFF|RFFS/.test(label)) Object.assign(r, { level: 'red', followsWeather: true });
  }
  const nav = _bwNavaids(text);
  for (const r of out) if (!r.rwy && _BW_NAV_ROW.test(r.label || '') && !/^NAV /.test(r.label)) {
    const m = r.label.match(_BW_NAV_ROW);
    const named = !m[1] && nav.named.find(x => _bwNavCompatible(m[2], x.type));
    Object.assign(r, { level: 'yellow', navaid: true, slot: navSlot,
      label: named ? `${named.name} ${r.label.replace(/^ILS /, '')}` : r.label.replace(/^ILS (?=DME )/, '') });
  }
  const dmeOut = new Set(facts.filter(f => f.kind === 'ILS_DME').flatMap(f => f.rwys));
  const gone = new Set();
  out = out.filter(r => { if (r.rwy && _BW_DME_ROW.test(r.label || '') && !dmeOut.has(r.rwy)) { gone.add(r.rwy); return false; } return true; });
  const hits = _runwaySubjects(text).filter(h => !h.location && h.name);
  for (const rwy of gone) {
    if (out.some(r => r.rwy === rwy)) continue;
    const h = hits.find(x => x.ends.includes(rwy));
    if (h) out.push({ slot: changeSlot, level: 'yellow', rwy, label: `${h.name} RWY ${rwy} PROC CHANGE`, keyRe: NM.RESTR_WORDS });
  }
  if (['IAP', 'SID', 'ODP', 'STAR'].includes(keyword) && out.some(r => !r.navaid)) out = out.filter(r => !r.navaid);
  return out.length ? out : rows;   // never a NOTAM without a line: today's lines, unchanged
}

// v1.16.0: read the NOTAM once, then label it (§ 7b). classify15: the v1.15.0 reader (_classifyRowsV15).
function _bwRead(nu, raw, role, acftType, active, getWingspan, gpsFiled, obstacleFallback, classify15 = _classifyRowsV15) {
  const n = _bwNormalize(nu);
  const v15 = (t, as = role) => classify15(t, raw, as, acftType, active, getWingspan, gpsFiled, obstacleFallback);
  const whole = () => v15(n);
  const own = _ownNotamText(n), tail = n.slice(own.length);
  const head = own.split('\n').filter(l => { const x = l.trim(); return x && _bwHeadLine(x); });
  const asNotam = t => (head.length ? head.join('\n') + '\n' : '') + t + tail;
  const body = _bwBody(n);
  const lead = _bwLead(n), subject = _bwSubject(n);
  const km = lead.match(_BW_KEYWORD_LEAD);
  const stmts = _bwStatements(body);
  // a part of a NOTAM in parts ("END PART 1 OF 2") repeats its keyword lead: that is no statement of its own
  const leadM = stmts[0] && stmts[0].lead ? stmts[0].m : null;
  for (const x of stmts.slice(1)) {
    x.m = x.m.replace(/\b(?:END )?PART \d+ OF \d+\b/g, w => ' '.repeat(w.length));
    if (leadM) x.m = x.m.split(leadM).join(' '.repeat(leadM.length));
  }
  const ctx = { subject, keyword: km && stmts[0] && (stmts[0].lead || stmts[0].keywordLead) ? km[1] : null, obst: subject === 'OBST',
    depNamed: stmts.some(x => !x.lead && (_BW_TKOF_WORD.test(x.m) || _BW_ODP_WORD.test(x.m) || _bwSidNames(x.m).length)) };
  const aboutMissed = x => /^MISSED (?:APCH|APPROACH)\b/.test(x.m.trim());
  for (const [i, x] of stmts.entries()) x.laterMissed = stmts.slice(i + 1).filter(aboutMissed).map(y => y.m).join('. ');
  for (const s of stmts) s.facts = _bwFacts(s, ctx);
  // a statement about the missed approach after a chart's missed approach fact is part of it (design § 2)
  for (const [i, x] of stmts.entries())
    if (!x.facts.length && aboutMissed(x) && stmts.slice(0, i).some(y => y.facts.some(f => f.kind === 'MISSED'))) x.cont = true;
  const facts = stmts.flatMap(s => s.facts);
  // a CAT II/III statement with no runway is about the ILS of the statement before it ("ILS RWY 27 U/S. CAT II/III NOT AVBL.")
  for (const [i, f] of facts.entries()) if (f.kind === 'CAT23' && !f.rwys.length) {
    const before = facts.slice(0, i).reverse().find(x => /^(?:ILS|LOC|GP|ILS_DME|CAT23)$/.test(x.kind) && x.rwys.length);
    if (before) Object.assign(f, { rwys: before.rwys.slice(), chart: f.chart === 'APCH' ? 'ILS' : f.chart });
  }
  // (CAT II/III is a category of the ILS: with no approach named, in a NOTAM about an ILS, it is the ILS's)
  for (const [i, f] of facts.entries()) if (f.kind === 'CAT23' && f.chart === 'APCH' &&
    facts.slice(0, i).some(x => /^(?:ILS|LOC|GP|ILS_DME)$/.test(x.kind) || /^(?:CAT23|APCH)$/.test(x.kind) && /^ILS\b/.test(x.chart || ''))) f.chart = 'ILS';
  if (!facts.length) return { rows: _bwToday(whole(), body, role, facts, ctx.keyword), departureOnly: false };
  // after a departure statement, a statement with no state in words (its climb, route, obstacle notes) is
  // part of that departure
  const firstDep = stmts.findIndex(x => x.facts.some(f => f.departure));
  // (F-193: only a sentence about the departure; any other stays in the rest, for the v1.15.0 rules)
  if (firstDep >= 0) for (const x of stmts.slice(firstDep + 1)) if (!x.facts.length && !_bwHasWordState(x.m) && (!_bwSays(x.m) || _bwAboutDeparture(x.m))) x.cont = true;
  // the heading of numbered items ("ZQX VOR/DME LIMITATIONS:", "AD OPS:") is part of its items, when they give a fact
  for (const [i, x] of stmts.entries()) {
    if (x.facts.length || !/:\s*$/.test(x.m) || _bwHasState(x.m.replace(/:\s*$/, ''))) continue;
    let j = i + 1;
    while (j < stmts.length && /^(?:\d{1,2}[.)]|[A-Z][.)] |- )/.test(stmts[j].t.trim())) j++;
    if (j > i + 1 && stmts.slice(i + 1, j).some(y => y.facts.length)) x.cont = true;
  }
  // a statement on a navaid of the type named just before it, without its name, is about that navaid
  for (let i = 1; i < stmts.length; i++) {
    const x = stmts[i], prev = stmts[i - 1].facts.filter(f => f.kind === 'NAVAID' && f.ident && f.label);
    const m = !x.facts.length && x.m.match(new RegExp('^(' + _BW_NAV_TYPE + ')\\b'));
    if (m && prev.some(f => _bwNavCompatible(m[1], f.label.slice(f.ident.length + 1).replace(/ (?:U\/S|DO NOT USE)$/, '')))) x.cont = true;
  }
  // correction 6: a statement that also names another subject with a line of its own keeps that subject's
  // words for v1.15.0; its closed runway or airport is read from the statement whole (correction 8)
  const leftRows = [], closures = [];
  for (const s of stmts.filter(x => x.facts.length && !x.facts.some(f => f.kind === 'NOTSURE'))) {
    const idents = s.facts.map(f => f.ident).filter(Boolean).map(x => x.replace(/[\/-]/g, '\\$&'));
    // (a navaid given as the reason takes only its own name and type out of the statement)
    const onlyReason = s.facts.every(f => f.kind === 'NAVAID' && f.reason);
    let left = s.m.replace(onlyReason ? new RegExp('\\b(?:' + _BW_NAV_TYPE + ')\\b', 'g') : _BW_OWN_WORDS, w => ' '.repeat(w.length));
    if (idents.length) left = left.replace(new RegExp('\\b(?:' + idents.join('|') + ')\\b', 'g'), w => ' '.repeat(w.length));
    const words = left.replace(new RegExp(_BW_STMT_STATE.source, 'g'), ' ').replace(_BW_NOT_SUBJECT, ' ')
      .replace(/\b(?:RWYS?|RUNWAYS?|RW|PROC(?:EDURE)?S?|APCH|APPROACH|INSTRUMENT|IAC(?:-\d+)?|[A-Z]|\d+[A-Z]?)\b/g, ' ');
    if (/[A-Z]{2,}/.test(words)) {
      const rows = v15(asNotam(left.replace(/\s+/g, ' ').trim()));
      // a marker of an ILS that is out in the same statement is covered by the ILS line (correction 2)
      const own = r => r.label && !_BW_CLOSURE.test(r.label) && !_BW_PROC_ROW.test(r.label) &&
        !(_BW_MKR_ROW.test(r.label) && s.facts.some(f => /^(?:ILS|LOC|GP)$/.test(f.kind) && f.rwys.includes(r.rwy)));
      const other = rows.filter(r => own(r) && !_BW_LINE.test(r.label) &&
        /[A-Z]{2,}/.test(r.label.replace(/\bRWYS? \d\S*/g, ' ').replace(new RegExp(_BW_STMT_STATE.source, 'g'), ' ')));
      if (other.length) leftRows.push(...rows.filter(own));
    }
    if (NM.CLSD_WORDS.test(s.m)) closures.push(...v15(asNotam(s.t)).filter(r => _BW_CLOSURE.test(r.label || '')));
  }
  const why = _bwNotSure(stmts, facts, leftRows, whole);
  if (why) return { rows: whole(), departureOnly: false, notSure: why };
  const rest = _bwRest(body, stmts);
  const restRows = rest ? _bwToday(v15(asNotam(rest)), rest, role, facts, ctx.keyword) : [];
  // the departure's own lines at the departure: v1.15.0 on its statements (with the keyword lead), once
  // (a departure statement with the statements that are part of it, each group on its own, as the statement alone)
  let depRows = null;
  const groups = [];
  // (a statement that is a departure's only by the NOTAM's keyword, such as the next runway of the takeoff
  // minimums, goes on with the departure before it)
  for (const x of stmts) {
    const dep = x.facts.filter(f => f.departure);
    if (dep.length && (!groups.length || dep.some(f => !f.byKeyword && !f.reason))) groups.push([x]);
    else if ((x.cont || dep.length) && groups.length) groups[groups.length - 1].push(x);
  }
  const leadText = stmts[0] && stmts[0].lead ? stmts[0].t.replace(/[.\s]+$/, '') + '. ' : '';
  const gpsDep = facts.some(f => f.departure && /^GPS_/.test(f.state));
  const departure = () => depRows || (depRows = groups.flatMap(g => v15(asNotam(leadText + g.map(x => x.t.replace(/[.\s]+$/, '')).join('. ') + '.'), 'ORIG'))
    .filter(r => !(r.navaid || !r.rwy && _BW_NAV_ROW.test(r.label || '') || _BW_GPS_ROW.test(r.label || '') && !r.category ||
      _BW_CLOSURE.test(r.label || '') || /^GPS\/GNSS\b/.test(r.label || '') || gpsDep && r.category === 'SID')));
  const alone = t => _bwToday(v15(asNotam(t)), t, role, [], ctx.keyword);
  const lines = _bwLines(facts, role, gpsFiled, departure, alone);
  // merge: one line per subject, runway and state; the stronger colour wins
  const distinct = new Map();
  // (a missed approach, GPS required or out line covers PROC CHANGE of its chart on its runway; a named chart the generic APCH one)
  // (inside one statement only, correction 2: a PROC CHANGE a statement of its own gives stays)
  const ownProc = new Set(stmts.filter(x => !x.facts.length && !x.cont && !x.lead)
    .flatMap(x => v15(asNotam(x.t)).map(r => r.label).filter(l => / PROC CHANGE$/.test(l || ''))));
  const covered = x => { const m = (x.label || '').match(/^(.*) RWY (\S+) PROC CHANGE$/);
    return !!m && !ownProc.has(x.label) && lines.some(l => l.rwy === m[2] && (m[1] === 'APCH' ? !/CAT II\/III N\/A$/.test(l.label || '') :
      (l.label || '').startsWith(m[1] + ' RWY ' + m[2] + ' ') && / (?:— MISSED APCH CHANGE|— RNAV WITH GPS REQUIRED|— NA, GPS NOT FILED|U\/S)\b/.test(l.label))); };
  for (const r of [...lines, ...leftRows.filter(x => !lines.some(l => l.rwy === x.rwy && /PROC CHANGE$/.test(x.label || ''))), ...closures, ...restRows.filter(x => !covered(x))]) {
    const key = _bwKey(r), had = distinct.get(key);
    if (!had || _bwStrength(r) > _bwStrength(had)) distinct.set(key, had && had.departureFact && !r.departureFact ? { ...r } : r);
    else if (had.departureFact && !r.departureFact) distinct.set(key, { ...had, departureFact: false });
  }
  const card = _bwCardRows(facts, [...distinct.values()], role);
  if (!card.rows.length && !card.departureOnly) return { rows: _bwToday(whole(), body, role, facts, ctx.keyword), departureOnly: false };   // never a NOTAM without a line
  return card;
}

// The rows of one NOTAM (v1.15.0's name, kept for _classifyNotamSlot).
function _classifyRows(nu, raw, role, acftType, active, getWingspan, gpsFiled, obstacleFallback) {
  return _bwRead(nu, raw, role, acftType, active, getWingspan, gpsFiled, obstacleFallback).rows;
}


// ═══════════════════════════════════════════════════════════════
// § 8a · OBSTACLE RULE (v1.14.0; Exec decision D67, 18 Nov; replaces E1)
//
//   "Obstacle NOTAMs should only show if it affects a runway, approach, SID or
//    STAR heights or gradients." Both formats.
//   D67a (Exec answers, 18 Nov): show an obstacle NOTAM only when a procedure
//   (runway, approach, SID, STAR, departure, missed approach, circling) is
//   affected. A height given near a runway or a procedure with no effect stated
//   (incl. FAA crane NOTAMs), obstacle-light outages, and men / equipment near a
//   runway with no height are HIDDEN (O-22, O-23); the same test for FlightKeys
//   items under OBSTACLE with no obstacle word (O-24). The four extra
//   other-content cases are shown in a card group with a row (O-25, below).
//   "OCA/H NOT AFFECTED" with a height near a runway and the take-off side not
//   stated stays undecided, shown (O-26).
//
//   OBSTACLE NOTAM  its text (the rule text: FlightKeys D) and body lines) says
//                   OBST, OBSTACLE or CRANE — the v1.13.0 test, unchanged — or it
//                   is a FlightKeys item printed under the OBSTACLE type heading
//                   (§ 2c).
//   Decision, on the rule text in capitals with every run of white space read as
//   one space (wrapped lines read as one; the text itself is not changed), after
//   two kinds of phrase are set aside:
//     - noEffect       a stated non-effect ("OCA/H NOT AFFECTED", "NO IMPACT ON
//                      PROCEDURES"): it is not read as an effect;
//     - obstacleLight  an obstacle light out of service ("OBST LGT … U/S", "TOWER
//                      LGT … U/S"): it is not read as an aerodrome light or a
//                      navaid out of service.
//   1. effect     → SHOWN: the text states an effect on the heights or gradients
//                   of a runway, approach, SID or STAR (OBSTACLE_RULE.effect).
//   2. other      → SHOWN: the NOTAM also changes something else, and is shown by
//                   its own content exactly as v1.13.0 shows it (OBSTACLE_RULE.other).
//   3. undecided  → SHOWN: the patterns cannot clearly decide — a protection
//                   surface penetrated or named, an obstacle in the runway strip
//                   (OBSTACLE_RULE.undecided), or (D67a O-26) the approach side
//                   stated not affected with a height near a runway and the take-off
//                   side not stated (TAKEOFF_SIDE_UNSTATED). Listed for the Exec.
//   4. otherwise  → HIDDEN; a height near a procedure or a runway with no effect
//                   stated is hidden too (D67a O-22; reason HEIGHT_NEAR_PROCEDURE /
//                   HEIGHT_NEAR_RUNWAY).
//   The first pattern that matches is the reason (_obstacleRule().pattern).
//   A NOTAM that is not an obstacle NOTAM is never touched by this rule.
//   "[^.]" below is "the same sentence": a full stop ends it, a decimal point
//   a decimal point inside a value does not.
// ═══════════════════════════════════════════════════════════════

const _OB_SENT = '(?:[^.]|\\.(?=\\d))';
const _OB_US   = '(?:U\\/S|UNSERVICEABLE|OTS|INOP|INOPERATIVE|NOT AVBL|NOT AVAILABLE|UNAVBL|UNUSBL|UNUSABLE|OUT OF (?:SVC|SERVICE))';
const _obRe = (src, flags) => new RegExp(src.replace(/§S/g, _OB_SENT).replace(/§US/g, _OB_US), flags);

const OBSTACLE_RULE = Object.freeze({
  // The obstacle words — the v1.13.0 test, unchanged.
  obstacleWord: /\bOBST\b|\bCRANE\b|\bOBSTACLE\b/,
  // Item 2: an effect on the heights or gradients of a runway, approach, SID or STAR.
  effect: Object.freeze({
    // Approach minima raised or changed (DA/DH, MDA/MDH, OCA/OCH, minima).
    MINIMA_CHANGED: _obRe(String.raw`\b(?:MINIMA|MINIMUMS?|MNM|MINS|DA|DH|MDA|MDH|DA\/H|DA\(H\)|MDA\/H|MDA\(H\)|OCA|OCH|OCA\/H|OCA\(H\)|OCA\/OCH|DECISION (?:ALTITUDE|HEIGHT)|MINIMUM DESCENT (?:ALTITUDE|HEIGHT))(?![A-Z0-9])§S{0,60}?\b(?:RAISED|INCREASED|CHANGED|AMENDED|REVISED|INCR|CHG)\b|\bCHANGE (?:OF|IN) (?:[A-Z\/()]+ ){0,3}(?:MINIMA|OCA|OCH|OCA\/OCH|OCA\/H|OCA\(OCH\)|DA|MDA|MNM)(?![A-Z0-9])`),
    // Approach minima given as values (DA 474/HAT 346, MDA 580, OCA 270, RVR 4500, VIS 1 1/4, MINIMA … 580).
    MINIMA_VALUE: _obRe(String.raw`\b(?:DA|MDA|DH|MDH|HAT|HAA) ?\d{2,5}\b|\bOCA(?:\/H|\/OCH|\(H\)|\(OCH\))? (?:RWY ?\d{2}[LCR]? )?\d{2,5}\b|\bRVR \d{3,4}\b|\bVIS(?:IBILITY)? (?:(?:ALL )?CATS? [A-E](?:\/[A-E])* )?(?:RVR )?\d|\bMINIMA\b§S{0,30}?\b\d{3,5}\b|\bMINIMA TO READ\b`),
    // A procedure or minima not authorised (PROC NA, CIRCLING CAT C/D NA, NOT AUTHORIZED).
    NOT_AUTHORISED: _obRe(String.raw`\b(?:PROC(?:EDURE)?S?|APCH|APPROACH(?:ES)?|IAP|SID|STAR|DP|ODP|DEPARTURES?|ARRIVALS?|MINIMA|MINIMUMS?|MNM|CIRCLING|CIRCLE-TO-LAND|STRAIGHT-IN|LNAV(?:\/VNAV)?|VNAV|LPV|RNAV|RNP|ILS|LOC|GLS|CATS? (?:I{1,3}|[A-E](?:\/[A-E])*))\b§S{0,40}?\b(?:NA|N\/A|NOT AUTH(?:ORI[SZ]ED)?|NOT PERMITTED|PROHIBITED)(?![A-Z0-9\/])`),
    // Glide path / VGSI angle (GP 3.2 DEG, PAPI ANGLE, VDA) or a VGSI not coincident / unusable beyond.
    GLIDE_PATH_VGSI: _obRe(String.raw`\b(?:GP|GS|G\/S|G\/P|GLIDE ?(?:PATH|SLOPE)|GLIDEPATH|GLIDESLOPE|VGSI|PAPI|APAPI|VASIS?|VDA|VPA|VERTICAL (?:DESCENT|PATH) ANGLE|DESCENT ANGLE)\b§S{0,40}?(?:\bANGLE\b|\bDEG(?:REES?)?\b|°)|\b(?:VGSI|PAPI|VASIS?)\b§S{0,60}?\b(?:NOT COINCIDENT|UNUSA?BLE BEYOND|NOT (?:USABLE|AVBL) BEYOND)\b`),
    // Obstacle clearance (OBST CLEARANCE, MOC / MOCA / OCS raised or changed).
    OBSTACLE_CLEARANCE: _obRe(String.raw`\bOBST(?:ACLE)? CLEARANCE\b|\b(?:MOC|MOCA|OCS|OIS)\b§S{0,40}?\b(?:RAISED|INCREASED|CHANGED|AMENDED|REVISED|REDUCED)\b`),
    // Missed-approach or departure climb gradient (FT/NM, FT PER NM, %, PDG, MIN CLIMB).
    CLIMB_GRADIENT: _obRe(String.raw`\b\d{2,4} ?(?:FT|') ?(?:\/|PER) ?NM\b|\b(?:CLIMB|CLB|GRADIENT|PDG)\b§S{0,40}?\d(?:\.\d+)? ?(?:%|PCT\b|PERCENT\b)|\d(?:\.\d+)? ?(?:%|PCT|PERCENT) (?:CLIMB|CLB|GRADIENT|PDG|MIN)\b|\bPDG\b|\bPROC(?:EDURE)? DESIGN GRADIENT\b|\bMIN(?:IMUM)? (?:CLIMB|CLB)\b|\bCLIMB GRADIENT\b|\bMISSED APP?(?:ROA)?CH\b§S{0,60}?\b(?:CLIMB|CLB)\b`),
    // Take-off minimums, ODP, obstacle departure procedure: the v1.13.0 TKOF keywords, unchanged.
    TKOF_ODP: /\bTAKEOFF\s+MINIMUMS?\b|\bOBST(?:ACLE)?\s+DEP(?:ARTURE)?\s+PROC|\bODP\b|\bMINIMUM\s+CLIMB\b|\bMIN\s+CLIMB\b|\bCLIMB\s+GRADIENT\b/i,
    // Take-off minima in other wordings (TAKE-OFF MINIMUMS, TKOF MNM).
    TKOF_MINIMA: _obRe(String.raw`\bTAKE-?OFF MIN(?:IMA|IMUMS?|S)\b|\bTKOF (?:MINIMA|MINIMUMS?|MNM|MINS?)\b`),
    // SID / STAR / approach altitude constraints changed (AT OR ABOVE, ALT RESTRICTION, MIN ALT,
    // ALT:750M on a changed procedure, TURN ALT 600FT VICE 500FT, MSA raised, a procedure coding table).
    PROCEDURE_ALTITUDE: _obRe(String.raw`\b(?:SID|SIDS|STAR|STARS|IAC|IAP|APCH|APPROACH|PROC(?:EDURE)?S?|DEP(?:ARTURE)?S?|ARR(?:IVAL)?S?|TRANSITION|MISSED APCH|MISSED APPROACH|IAF|FAF|SDF|STEP-?DOWN(?: FIX)?|WPT|WAYPOINT|WAY POINT|FIX(?: POINT)?)\b§S{0,200}?(?:\bAT OR (?:ABOVE|ABV|BELOW|BLW)\b|\b(?:ALT(?:ITUDE)?|LEVEL) (?:RESTR(?:ICTION)?S?|CONSTRAINTS?|REQUIREMENTS?|RAISED|INCREASED|CHANGED|AMENDED|REVISED)\b|\bMIN(?:IMUM)? (?:ALT(?:ITUDE)?|CROSSING ALT(?:ITUDE)?)\b|\bMNM ALT\b|\bCROSS(?:ING)? (?:ALT(?:ITUDE)?\b|AT (?:OR (?:ABOVE|ABV) )?\d)|\bALT(?:ITUDE)? ?(?:\((?:M|FT)\))? ?[:=] ?\d|\bALT(?:ITUDE)? \d[\d,]* ?(?:M|FT) VICE\b)|\b(?:MSA|MINIMUM SECTOR ALT(?:ITUDE)?)\b§S{0,40}?\b(?:RAISED|INCREASED|CHANGED|AMENDED|REVISED)\b|\b(?:DATABASE )?CODING TABLE\b`),
    // D67a: a flight procedure or take-off path stated "affected" (moved from undecided).
    PROCEDURE_AFFECTED: _obRe(String.raw`\b(?:FLT PROC(?:EDURE)?S?|TAKE-?OFF PATH|PROC(?:EDURE)?S?)\b§S{0,40}?\bAFFECTED\b`),
    // D67a: a close-in obstacle — noted on the SID / ODP for the departure (moved from undecided).
    CLOSE_IN_OBSTACLE: _obRe(String.raw`\bCLOSE-? ?(?:IN|END) OBST`),
  }),
  // Item 3: the NOTAM also changes something else — shown by its own content as in v1.13.0.
  // (The order only decides which reason is reported when several match: a navaid, light or
  // procedure out of service before the runway it serves.)
  other: Object.freeze({
    NAVAID: _obRe(String.raw`\b(?:ILS|LOC|LLZ|LOCALI[SZ]ER|GS|G\/S|GP|G\/P|GLIDE ?(?:PATH|SLOPE)|GLIDESLOPE|DME|VOR|DVOR|VORTAC|TACAN|NDB|OM|MM|IM|LOM|LMM|MARKER|GBAS|GLS|GPS|GNSS)\b§S{0,80}?\b(?:§US|UNREL|UNRELIABLE|NOT MNT|UNMONITORED|ON TEST|WITHDRAWN FROM (?:SVC|SERVICE|USE)|DECOMMISSIONED|FLUCTUATIONS?|INTERFERENCE|ERRONEOUS|DISTORTION)\b`),
    LIGHTING: _obRe(String.raw`\b(?:ALS[FR]?(?:-\d)?|ALSF-?[12]|SSALS?[FR]?|MALSR?F?|ODALS|RAIL|APCH (?:LGT|LIGHT)(?:S|ING)?|APPROACH LIGHT(?:ING|S)?|PAPI|APAPI|VASIS?|VGSI|REIL|HIRL|MIRL|LIRL|RCLL?|RCLM|TDZL?|TDZ (?:LGT|LIGHT)S?|EDGE (?:LGT|LIGHT)S?|CENTRE ?LINE (?:LGT|LIGHT)S?|CENTERLINE (?:LGT|LIGHT)S?|CL (?:LGT|LIGHT)S?|RWY (?:LGT|LIGHT)S?|RUNWAY (?:LGT|LIGHT)(?:S|ING)?|TWY (?:LGT|LIGHT)S?|STOP ?BARS?|THR (?:LGT|LIGHT)S?|AD BEACON|ABN|ROTATING BEACON|PCL|ARCAL)\b§S{0,40}?\b(?:§US|NOT OPR|REDUCED|WITHDRAWN)\b`),
    PROCEDURE_AVAILABILITY: _obRe(String.raw`\b(?:SID|SIDS|STAR|STARS|IAP|IAC|APCH|APPROACH(?:ES)?|PROC(?:EDURE)?S?|ILS|LOC|RNAV|RNP|GLS|LPV|LNAV)\b§S{0,60}?\b(?:NOT AVBL|NOT AVAILABLE|UNAVBL|SUSPENDED|WITHDRAWN|CANCELLED|CNL|NOT IN USE|UNUSABLE|UNUSBL|U\/S|OTS)\b`),
    PROCEDURE_CHANGE: _obRe(String.raw`\b(?:SID|SIDS|STAR|STARS|IAP|IAC|APCH|APPROACH(?:ES)?|FLT PROC(?:EDURE)?S?|PROC(?:EDURE)?S?)\b§S{0,40}?\b(?:REGULAR OPR|IMPLEMENTED|INTRODUCED|PUT INTO (?:USE|OPR)|ESTABLISHED|ADJUSTED|ADDED|AMENDED|AMD|CHANGED|REVISED)\b`),
    DECLARED_DISTANCES: _obRe(String.raw`\b(?:DECLARED DISTANCES?|TORA|TODA|ASDA|LDA)\b§S{0,40}?\b(?:CHANGED?|REDUCED?|AMENDED?|REVISED?|NOW \d+|IS \d+ ?M|NOT AVBL)\b|\b(?:TORA|TODA|ASDA|LDA) (?:RWY ?\d{2}[LCR]? )?\d{3,5} ?M\b|\bRESTRICTED AVBL RWY LENGTH FOR TKOF\b|\bAVBL RWY LENGTH\b§S{0,40}?(?:REDUCED?|RESTRICTED|\d+ ?M)\b|\bTORA SIGN\b§S{0,40}?\bNOT AVBL\b`),
    THRESHOLD: _obRe(String.raw`\b(?:DSPLCD? (?:THR|THLD?|THRESHOLD)|THRESHOLD (?:RWY \d{2}[LCRB]? )?DISPLACED?|DISPLACED? (?:THR|THLD?|THRESHOLD))\b|\bTHR(?:ESHOLD)? (?:RWY ?)?(?:\d{1,2}[LCRB]? )?(?:IS )?(?:DISPLACED|DSPLCD|RELOCATED|MOVED)\b|\bTEMPO? THR(?:ESHOLD)?\b|\bTEMPORARY THR(?:ESHOLD)?\b`),
    RWY_AVAILABILITY: _obRe(String.raw`\bRWY ?(?:ALL CLSD|\d{1,2}[LCRB]?(?: ?(?:\/|AND) ?\d{1,2}[LCRB]?)? CLSD)\b|\bR(?:WY|UNWAY) ?(?:\d{1,2}[LCRB]?(?: ?\/ ?\d{1,2}[LCRB]?)? )?(?:IS )?(?:CLSD|CLOSED|NOT AVBL|NOT AVAILABLE|UNAVBL|UNUSABLE|UNUSBL|U\/S)\b|\bAD CLSD\b|\bAIRPORT CLSD\b`),
    CLOSED_TO_TRAFFIC: _obRe(String.raw`\bCLSD (?:TO|FOR) (?:ALL )?(?:LDG|TKOF|LANDING|TAKE-?OFF|ACFT|TFC|OPS)\b`),
    // D67b F-2: area closure, including vertical limits near an obstacle.
    AREA_CLOSED: _obRe(String.raw`\b(?:AREA|AIRSPACE|ZONE|SECTOR)\b§S{0,80}?\b(?:CLSD|CLOSED)\b|\b(?:CLSD|CLOSED) (?:FM|FROM) (?:GND|SFC)\b`),
    TWY_AVAILABILITY: _obRe(String.raw`\bTWY ?[A-Z0-9]+(?: ?[,\/] ?[A-Z0-9]+)* CLSD\b|\bFLW TWY CLSD\b|\bT(?:WY|AXIWAY)S? [A-Z0-9]+(?: ?(?:[,\/]|AND) ?[A-Z0-9]+)*§S{0,30}?\b(?:CLSD|CLOSED|NOT AVBL|NOT AVAILABLE|UNAVBL|RESTR|RESTRICTED)\b`),
    APRON_STAND: _obRe(String.raw`\b(?:APRON|APN|STANDS?|PRKG|PARKING|GATES?)\b§S{0,40}?\b(?:CLSD|CLOSED|NOT AVBL|NOT AVAILABLE|UNAVBL|WITHDRAWN)\b`),
    LOW_VIS_OPS: _obRe(String.raw`\b(?:LVP|LOW VIS(?:IBILITY)? (?:OPS|OPERATIONS|PROC(?:EDURE)?S?))\b§S{0,40}?\b(?:AMD|AMENDED|CHANGED|REVISED|SUSPENDED|NOT AVBL|IN FORCE|NOT AUTH(?:ORI[SZ]ED)?)\b`),
  }),
  // Item 5: the patterns cannot clearly decide → shown, listed for the Exec (group U).
  undecided: Object.freeze({
    SURFACE_PENETRATION: _obRe(String.raw`\b(?:PENETRAT|INFRING|PROTRUD)\w*§S{0,80}?\b(?:SURFACES?|SFC|OLS|OCS|OFZ|OIS|TOCS|PLANE)\b|\b(?:SURFACES?|OLS|OCS|OFZ|OIS|TOCS)\b§S{0,40}?\b(?:PENETRAT|INFRING)\w*`),
    SURFACE_NAMED: _obRe(String.raw`\b(?:APCH|APPROACH|TKOF|TAKE-?OFF(?: CLIMB)?|TRANSITION(?:AL)?|INNER HORIZONTAL|HORIZONTAL|CONICAL|BALKED LANDING|CLIMB) (?:SFC|SURFACE)S?\b|\b(?:OLS|OFZ|OBSTACLE FREE ZONE|OBSTACLE LIMITATION SURFACES?)\b`),
    RUNWAY_STRIP: _obRe(String.raw`\b(?:RWY|RUNWAY) STRIP\b|\bGRADED AREA\b|\bRESA\b|\bRUNWAY END SAFETY AREA\b`),
  }),
  // A height (… FT AGL / AMSL / MSL, HGT / HEIGHT / ELEV …, UP TO … M).
  height: _obRe(String.raw`\b\d[\d,]*(?:\.\d+)? ?(?:FT|FEET|M|')?(?: ?\(\d[\d,.]* ?(?:FT|FEET|M)\))? ?\(?(?:AGL|AMSL|MSL|AAL|ASL)\b|\b(?:HGT|HEIGHT|HEIGT|ELEV|ELEVATION)\b\W{0,3}(?:OF )?(?:\( ?)?\d|\bUP TO \d[\d,]* ?(?:FT|M)\b`),
  // A runway named (RWY, threshold, centre line, approach / departure end, final, declared distance).
  runwayRef: /\bR(?:WY|UNWAY)S?\b|\bRW\d|\bTHR\d*\b|\bTHRESHOLD\b|\bRCL\b|\bC\/L\b|\b(?:APCH|DEP(?:ARTURE)?) END\b|\bDER\b|\bFINAL\b|\bTORA\b|\bTODA\b|\bASDA\b|\bCLEARWAY\b|\bCWY\b|\bSTOPWAY\b|\bSWY\b/,
  // A procedure named (approach, SID, STAR, ILS, glide path, missed approach, departure procedure …).
  procedureRef: /\b(?:APCH(?! END)|APPROACH(?:ES|ING)?|IAP|IAC|SIDS?|STARS?|ILS|LOC|LLZ|LOCALI[SZ]ER|GP|GS|G\/S|G\/P|GLIDE ?(?:PATH|SLOPE)|RNAV|RNP|LNAV|VNAV|LPV|GLS|MISSED|DEP(?:ARTURE)? PROC\w*|ARR(?:IVAL)? PROC\w*|CIRCLING|PROC(?:EDURE)?S?|ODP|FLT PROC\w*)\b/,
  // D67b F-4: a tabular NOTAM's column title "FLT PROC/TAKE-OFF PATH AREA AFFECTED" — never itself a
  // procedure affected; the values under it decide (tableValue: a runway with an approach / take-off /
  // departure / missed-approach / circling path or a procedure named; "-" or nothing → not affected).
  tableTitle: /\b(?:FLT|FLIGHT) PROC(?:EDURE)?S? ?\/ ?TAKE-?OFF (?:FLT |FLIGHT )?PATH(?: AREA)? AFFECTED\b\??(?: ?REMARKS\b)?/,
  tableValue: /\bRWY ?\d{2}[LCR]?\b(?:[^.]|\.(?=\d)){0,40}?\b(?:APCH|APPROACH|TAKE-?OFF|TKOF|DEP(?:ARTURE)?|SID|STAR|FINAL|MISSED|CIRCLING|FLT PATH)\b|\b(?:FINAL APCH|TAKE-?OFF FLT PATH|MISSED APCH|SIDS?|STARS?|IAP|IAC|ILS|LOC|VOR\/DME|RNP|RNAV)\b/,
  // D67b F-5: an en-route NOTAM — an airway / route MEA, MOCA (MCA, MRA, MAA) set by an obstacle.
  // Deferred to a later iteration: it is decided exactly as v1.13.0 decided it (E1, e1Keyword).
  enRoute: /\b(?:RTE|ROUTE|AIRWAY|AWY)\b(?:[^.]|\.(?=\d)){0,160}?\b(?:MEA|MOCA|MCA|MRA|MAA)\b|\b[VJQT]\d{1,3}\b(?!\/)(?:[^.]|\.(?=\d)){0,100}?\b(?:MEA|MOCA)\b/,   // Airway designators, excluding notice identifiers.
  // v1.13.0's E1 keywords (the TKOF keywords and the approach / departure keywords), read only for
  // the deferred en-route NOTAMs and to find the NOTAMs v1.13.0's obstacle filter hid (§ 8b).
  e1Keyword: /\bTAKEOFF\s+MINIMUMS?\b|\bOBST(?:ACLE)?\s+DEP(?:ARTURE)?\s+PROC|\bODP\b|\bMINIMUM\s+CLIMB\b|\bMIN\s+CLIMB\b|\bCLIMB\s+GRADIENT\b|\b(?:ILS|LOC|GLS|RNAV|RNP|NDB|VOR|LDA|GBAS|GS|G\/S|G\/P|GP|IFR\s+APCH|IAP|APCH|PROC|RWY|SID|STAR|CAT\s+I{1,3})\b/i,
  // D67b F-3: where a NavBlue NOTAM's own text ends inside its piece of the whole OFP text — the
  // weather (METAR / TAF), "NO … REPORTS FOUND", "- NO OPERATIONAL NOTAMS", an FAA domestic NOTAM
  // ("- QZQ 03/022 …", "- ZQZ 09/150 …", not cut by the split), and a section heading just before them.
  notamEnd: /^\s*(?:(?:METAR|TAF|SPECI)\b|NO (?:METAR|TAF) REPORTS FOUND|-\s+NO OPERATIONAL NOTAMS|-\s+[A-Z0-9]{3}\s+\d{1,2}\/\d{3}\b)/,
  sectionHeading: /^\s*[A-Z][A-Z \/-]{1,40}$/,
  // D67a O-26: a stated non-effect that names the approach side only (OCA/OCH, minima, approach,
  // IAP, STAR) — not the take-off side (SID, departure, take-off) nor all procedures.
  approachSideOnly: /^(?!.*\b(?:SIDS?|DEP(?:ARTURE)?S?|TKOF|TAKE-?OFF|PROC(?:EDURE)?S?|FLT PROC\w*|OBST(?:ACLE)? CLEARANCE)\b)(?:OCA|OCH|MINIMA|MINIMUMS?|APCH|APPROACH|IAP|STARS?|NO (?:IMPACT|EFFECT|CHANGE) (?:ON|TO) (?:THE )?(?:OCA|OCH|MINIMA|APCH|APPROACH|IAP|STAR))/,
  // Set aside before the patterns are read (see above).
  noEffect: /\b(?:OCA|OCH|OCA\/H|OCA\/OCH|OCA\((?:H|OCH)\)|MINIMA|MINIMUMS?|PROC(?:EDURE)?S?|APCH|APPROACH(?:ES)?|IAP|SIDS?|STARS?|DEP(?:ARTURE)?S?|TKOF|TAKE-?OFF|FLT PROC(?:EDURE)?S?|OBST(?:ACLE)? CLEARANCE)(?: [A-Z0-9\/()-]+){0,4}? (?:IS |ARE |WILL BE |REMAIN )?(?:NOT AFFECTED|UNAFFECTED|NOT IMPACTED|UNCHANGED|NOT CHANGED)\b|\bNO (?:IMPACT|EFFECT|CHANGE) (?:ON|TO) (?:THE )?(?:OCA\S*|OCH|MINIMA|PROC\w*|APCH|APPROACH|IAP|SID|STAR)\b|\b(?:MNM|MINIMA|MINIMUMS?|OCA\S*|OCH|PROC(?:EDURE)?S?|APCH|IAP|SIDS?|STARS?)\b(?:[^.]|\.(?=\d)){0,60}? (?:NO CHANGE|NC)\b/g,
  obstacleLight: _obRe(String.raw`\b(?:OBST(?:ACLE)?|OBSTRUCTION|TOWER|CRANE|ANTENNA|MAST|BLDG|BUILDING|STACK|CHIMNEY|TURBINES?|WINDMILL|POLE|PWR LINE)S? (?:LGT|LGTS|LIGHT|LIGHTS|LIGHTING)\b§S{0,200}?\b(?:§US|UNLIT|EXTINGUISHED)\b`, 'g'),
});

/**
 * The obstacle rule (§ 8a) for one NOTAM.
 * @param {string} ruleText   — the text the content rules read (FlightKeys: D) and body lines)
 * @param {string|null} [fkCategory] — the FlightKeys type heading the item sits under (§ 2c)
 * @returns {{ obstacle: boolean, byText: boolean, byHeading: boolean, show: boolean,
 *             group: 'EFFECT'|'OTHER'|'UNDECIDED'|'NONE'|null, pattern: string|null,
 *             noEffectStated: boolean }}
 *   obstacle false → the rule does not apply (show true, group null).
 *   group NONE (hidden): pattern null, or (D67a O-22) HEIGHT_NEAR_PROCEDURE / HEIGHT_NEAR_RUNWAY —
 *   a height near a procedure or runway with no effect stated.
 */
function _obstacleRule(ruleText, fkCategory) {
  const R = OBSTACLE_RULE;
  // v1.14.0 (D67b F-3): the NOTAM's own text only — a NavBlue piece of the whole OFP text can run on
  // into the weather and into FAA domestic NOTAMs the split does not cut (§ 8a).
  const own = _ownNotamText(String(ruleText || ''));
  const t = own.toUpperCase().replace(/\s+/g, ' ');
  const byText = R.obstacleWord.test(t);
  const byHeading = fkCategory === 'OBSTACLE';
  if (!byText && !byHeading) return { obstacle: false, byText, byHeading, show: true, group: null, pattern: null, noEffectStated: false };
  const noEffects = t.match(R.noEffect) || [];
  const noEffectStated = noEffects.length > 0;
  const out = (show, group, pattern) => ({ obstacle: true, byText, byHeading, show, group, pattern, noEffectStated });
  // D67b F-5: en-route MEA / MOCA set by an obstacle — deferred: decided exactly as v1.13.0 (E1).
  if (R.enRoute.test(t)) {
    const full = String(ruleText || '');
    const e1Hidden = R.obstacleWord.test(full.toUpperCase()) && !R.e1Keyword.test(full);
    return out(!e1Hidden, 'DEFERRED', 'EN_ROUTE');
  }
  let n = t.replace(R.noEffect, ' ').replace(R.obstacleLight, ' ');
  // D67b F-4: a table — its column title is no procedure affected; its values decide.
  const tbl = n.match(R.tableTitle);
  if (tbl) {
    const values = n.slice(tbl.index + tbl[0].length);
    if (R.tableValue.test(values)) return out(true, 'EFFECT', 'PROCEDURE_AFFECTED');
    n = n.slice(0, tbl.index) + ' ' + values;
  }
  for (const [id, re] of Object.entries(R.effect))    if (re.test(n)) return out(true, 'EFFECT', id);
  for (const [id, re] of Object.entries(R.other))     if (re.test(n)) return out(true, 'OTHER', id);
  for (const [id, re] of Object.entries(R.undecided)) if (re.test(n)) {
    // D67b O-31 / F-7: a surface notice that states minima / procedures unchanged → hidden.
    return noEffectStated ? out(false, 'NONE', 'STATED_UNCHANGED') : out(true, 'UNDECIDED', id);
  }
  // D67a O-26: the approach side stated not affected, a height near a runway, the take-off side
  // not stated → undecided, shown.
  if (noEffects.length && noEffects.every(p => R.approachSideOnly.test(p)) && R.height.test(n) && R.runwayRef.test(n)) {
    return out(true, 'UNDECIDED', 'TAKEOFF_SIDE_UNSTATED');
  }
  // D67a O-22 / O-24: a height near a procedure or a runway with no effect stated → hidden.
  if (R.height.test(n) && R.procedureRef.test(n)) return out(false, 'NONE', 'HEIGHT_NEAR_PROCEDURE');
  if (R.height.test(n) && R.runwayRef.test(n))    return out(false, 'NONE', 'HEIGHT_NEAR_RUNWAY');
  return out(false, 'NONE', null);
}

// v1.14.0 (D67b F-3): a NavBlue NOTAM's own text — its piece up to the first line where another text
// begins (OBSTACLE_RULE.notamEnd), and without a section heading just before that line. Text with no
// such line (every FlightKeys item) is returned unchanged.
function _ownNotamText(text) {
  const R = OBSTACLE_RULE;
  const ls = text.split('\n');
  let k = ls.findIndex((l, i) => i > 0 && R.notamEnd.test(l));
  if (k < 0) return text;
  while (k > 1 && R.sectionHeading.test(ls[k - 1]) && !/\d/.test(ls[k - 1]) && !R.obstacleWord.test(ls[k - 1])) k--;
  return ls.slice(0, k).join('\n');
}

// ═══════════════════════════════════════════════════════════════
// § 8b · CARD GROUPS OF THE FOUR EXTRA OTHER-CONTENT CASES (v1.14.0; D67a O-25)
//
//   The airport card draws a row only for the runway groups (RWY-<rwy>), GENERAL,
//   TAXIWAYS, SIDs and STARs (E2; src/edit.html, unchanged). An obstacle NOTAM
//   shown for APRON_STAND, CLOSED_TO_TRAFFIC, PROCEDURE_CHANGE or LOW_VIS_OPS whose
//   classification gives it none of these is given:
//     APRON_STAND        → GENERAL              'APRON/STAND CLSD' (… NOT AVBL)
//     CLOSED_TO_TRAFFIC  → GENERAL              'AREA CLSD TO ACFT'
//     PROCEDURE_CHANGE   → a SID named, at the departure airport  → SIDs   '<SID> CHANGE'
//                          a STAR named, at any other airport     → STARs  'STAR <STAR> CHANGE'
//                          a SID / STAR in the other role, or an approach or other
//                          procedure                               → its runway
//                          (RWY-<rwy>) or, with no runway named, GENERAL   '<APCH> PROC CHANGE'
//     LOW_VIS_OPS        → its runway (RWY-<rwy>) or GENERAL     'LVO CHANGED'
//   Level yellow. A classification that already has a row is kept (v1.13.0's own).
//   Runway-group slots: ORIG 5 (approach) / 6 (other ops), DEST 3; GENERAL uses the
//   same slots with no runway. SID slot 4 (ORIG), STAR slot 5 (DEST).
// ═══════════════════════════════════════════════════════════════

const _OB_CARD_CASES = Object.freeze(['APRON_STAND', 'CLOSED_TO_TRAFFIC', 'AREA_CLOSED', 'PROCEDURE_CHANGE', 'LOW_VIS_OPS']);

// Does this classification put the item in a card group with a row (the grouping of evalNotams)?
function _hasCardRow(c, isOrig) {
  if (c.category === 'SID' || c.category === 'STAR') return true;
  if ([3, 6].includes(c.slot) && c.label && /^TWY\b/i.test(c.label)) return true;
  return (isOrig ? [1, 2, 5, 6] : [1, 2, 3, 4]).includes(c.slot);
}

function _obstacleCardGroup(pattern, nu, isOrig, rwy) {
  const sfx = rwy ? ` RWY ${rwy}` : '';
  const base = { level: 'yellow', keyRe: NM.RESTR_WORDS };
  if (pattern === 'APRON_STAND') {
    const na = /\bNOT AVBL\b|\bNOT AVAILABLE\b|\bUNAVBL\b|\bWITHDRAWN\b/.test(nu) && !NM.CLSD_WORDS.test(nu);
    return { ...base, slot: isOrig ? 6 : 3, label: `APRON/STAND ${na ? 'NOT AVBL' : 'CLSD'}`, rwy: null, keyRe: na ? NM.US_WORDS : NM.CLSD_WORDS };
  }
  if (pattern === 'AREA_CLOSED') return { ...base, slot: isOrig ? 6 : 3, label: 'AREA CLSD', rwy: null, keyRe: NM.CLSD_WORDS };   // D67b F-2
  if (pattern === 'CLOSED_TO_TRAFFIC') return { ...base, slot: isOrig ? 6 : 3, label: 'AREA CLSD TO ACFT', rwy: null, keyRe: NM.CLSD_WORDS };
  if (pattern === 'PROCEDURE_CHANGE') {
    const sid = nu.match(/\bSIDS?\b/), star = nu.match(/\bSTARS?\b/);
    if (sid && isOrig) {
      const nm = nu.match(NM.SID_NAME);
      return { ...base, slot: 4, label: `${nm ? nm[1] : 'SID'} CHANGE`, rwy: null, category: 'SID' };
    }
    if (star && !isOrig) {
      const nm = nu.match(NM.STAR_NAME);
      return { ...base, slot: 5, label: `STAR ${nm ? nm[1] + ' ' : ''}CHANGE`, rwy: null, category: 'STAR' };
    }
    if (sid || star) {   // a SID at an arrival airport, a STAR at the departure airport: GENERAL / its runway
      const nm = sid ? nu.match(NM.SID_NAME) : nu.match(NM.STAR_NAME);
      return { ...base, slot: isOrig ? 5 : 3, label: `${sid ? 'SID' : 'STAR'} ${nm ? nm[1] + ' ' : ''}CHANGE${sfx}`, rwy };
    }
    const apch = _apchTypeLabel(nu);
    return { ...base, slot: isOrig ? 5 : 3, label: `${apch || 'APCH'} PROC CHANGE${sfx}`, rwy };
  }
  return { ...base, slot: isOrig ? 6 : 3, label: `LVO CHANGED${sfx}`, rwy };   // LOW_VIS_OPS
}

// v1.13.0 (D61): the flag on a NOTAM whose own date range is impossible or cannot be read.
const DATE_UNREADABLE_FLAG = 'DATE NOT READABLE – CHECK NOTAM';
// v1.13.0 (D61): a NavBlue NOTAM header with its ID — the same pattern as the D43 key below.
const _NB_ID_HDR = /^\s*-\s+((?:[A-Z]{4}\s+)+)([A-Z]\d{1,4}\/\d{2})(?=\s|$)/;

function evalNotams(notams, role, etaMin, acftProfile, flightDateISO, depMin, getWingspan, gpsFiled) {
  if (!notams || !notams.length) {
    return { issues: [], rwyGroups: new Map(), worst: 'unknown' };
  }

  // v1.12.0: the aircraft profile is the caller's object (aircraft-profile module). A type
  // string or nothing is an unknown profile: _acftApplies shows every NOTAM.
  const acft = (acftProfile && typeof acftProfile === 'object') ? acftProfile : null;

  // Resolve flight date
  // v1.11.0: no window._flightDateISO fallback (no app state); the caller passes the flight date.
  const resolvedISO = flightDateISO || null;

  const isOrig    = role === 'ORIG';
  const seen      = new Set();
  const collected = [];
  let   worst     = 'unknown';

  const _bumpW = (lvl) => {
    const order = { unknown:0, green:1, yellow:2, red:3 };
    if ((order[lvl]||0) > (order[worst]||0)) worst = lvl;
  };

  // v1.14.0: the FlightKeys type heading (§ 2c) the next items sit under.
  let fkHeading = null;

  for (const notamRaw of notams) {
    // v1.14.0: a piece that is a type heading (as _splitNotams cuts it out) is no item: it is
    // the category of the items after it.
    const headingPiece = _fkHeadingPiece(notamRaw);
    if (headingPiece) { fkHeading = headingPiece; continue; }

    // v1.13.0: a FlightKeys item (§ 2b) is read by the same rules as a NavBlue NOTAM (FK-P):
    // the content rules read its D) and body lines (ruleRaw), the schedule readers its D)
    // cell (schedRaw). NavBlue text has no FlightKeys header: ruleRaw = schedRaw = notamRaw.
    const fkH      = _fkHeader(notamRaw);
    // v1.14.0: a type heading line inside a FlightKeys item text (a piece not cut by
    // _splitNotams) is never item content: one above the item's row 1 is this item's
    // category, one below it is the category of the items after it (§ 2c).
    let itemHeading = fkHeading;
    const headingRows = [];
    if (fkH) {
      notamRaw.split('\n').forEach((l, k) => {
        const hd = _fkTypeHeading(l);
        if (!hd) return;
        headingRows.push(k);
        if (k < fkH.headerRows[0]) itemHeading = hd;   // above row 1: this item's category
        fkHeading = hd;                                // the items after it
      });
    }
    const fkHx     = fkH && headingRows.length ? { ...fkH, headerRows: [...fkH.headerRows, ...headingRows] } : fkH;   // v1.14.0
    const ruleRaw  = fkHx ? _fkRuleText(notamRaw, fkHx) : notamRaw;
    const schedRaw = fkH ? _fkScheduleText(fkH) : notamRaw;
    const nu = ruleRaw.toUpperCase();

    // ── Obstacle rule (v1.14.0, D67; § 8a) ────────────────────────────────
    // An obstacle NOTAM (OBST / OBSTACLE / CRANE in the text, or printed under the FlightKeys
    // OBSTACLE heading) is shown only if it states an effect on the heights or gradients of a
    // runway, approach, SID or STAR, also changes something else, or cannot be decided.
    // Replaces E1 (v1.13.0: shown when it named any approach/departure keyword).
    const obst = _obstacleRule(ruleRaw, itemHeading);
    if (!obst.show) continue;

    // ── Aircraft applicability filter ─────────────────────────────────────
    // Only applied when the NOTAM contains an explicit restriction qualifier.
    // If no qualifier is found, _acftApplies returns true (conservative — show it).
    if (!_acftApplies(ruleRaw, acft, getWingspan)) continue;   // v1.13.0: ruleRaw

    // ── Active status ─────────────────────────────────────────────────────
    // T6 fail-safe: no resolvable window → in effect. The legacy xNW() is
    // not consulted here (it still carries the pre-hotfix year rules).
    let active = true;
    let w = xNW_standalone(notamRaw, resolvedISO);
    // D31: an estimated end (EST) is not an end — the NOTAM stays in effect
    // until cancelled or replaced. Only its start still limits it.
    if (w && _windowEndEstimated(notamRaw)) w = { startMs: w.startMs, endMs: Infinity };
    if (w) active = nwOverlap_standalone(w, etaMin, resolvedISO, depMin);   // v1.11.2: _evalWindows

    // v1.13.0 (D61, Exec 16 Nov): a NOTAM whose own date range is impossible or cannot be read
    // (the T6 path: it has a NOTAM header — FlightKeys item header, or NavBlue "- LOC ID" — and
    // no window) is ALWAYS shown: no schedule check (day-range or DLY) is made for it, and it
    // carries the flag DATE_UNREADABLE_FLAG. NavBlue and FlightKeys alike.
    const dateUnreadable = w === null && (fkH !== null || _NB_ID_HDR.test(notamRaw));

    // ── OFP inline schedule (Atlas Air format): "DD-DD DD-DD ... HHMM-HHMM" ──
    // These lines follow the NOTAM header and restrict activity to specific
    // day-of-month ranges and a daily time window within the overall validity period.
    // e.g. "08-09 13-17 20-24 1510-2020" — active only on those calendar days, 1510–2020Z.
    // Checked on the actual UTC date and time of every minute of ETA ± 60
    // (_schedWindowMinutes, from the one window of _evalWindows). A period that crosses 0000Z (e.g. "08-09 2200-0300")
    // counts on the listed day from the start time on, on the listed day up to the
    // end time, and on the day after a listed day up to the end time.
    // D27: a day or time that cannot be read → the schedule is not applied.
    if (active !== false && etaMin !== null && resolvedISO && !dateUnreadable) {   // v1.13.0: D61
      const ofpSchedM = schedRaw.match(/^\s*((?:\d{2}-\d{2}\s+)+)(\d{4})-(\d{4})\s*$/m);   // v1.13.0: schedRaw
      if (ofpSchedM) {
        const startT = _schedHM(ofpSchedM[2]);
        const endT   = _schedHM(ofpSchedM[3]);
        const dayRanges = [...ofpSchedM[1].matchAll(/(\d{2})-(\d{2})/g)]
          .map(m => ({ from: parseInt(m[1], 10), to: parseInt(m[2], 10) }));
        const minutes  = _schedWindowMinutes(etaMin, depMin, resolvedISO);   // [] = date unreadable
        const readable = startT !== null && endT !== null && minutes.length > 0 &&
          dayRanges.every(r => r.from >= 1 && r.to <= 31 && r.from <= r.to);
        if (readable) {
          const onDay  = d => dayRanges.some(r => d >= r.from && d <= r.to);
          const crosses = endT < startT;
          active = minutes.some(t => {
            const dt = new Date(t);
            const hm = dt.getUTCHours() * 60 + dt.getUTCMinutes();
            if (onDay(dt.getUTCDate()) && _inDailyPeriod(hm, startT, endT)) return true;
            return crosses && hm <= endT && onDay(new Date(t - 86400000).getUTCDate());
          });
        }
      }
    }

    // ── OFP daily time-window schedule (ICAO Annex 15 / FAA 7930.2U) ─────
    // Handles all observed variants in the corpus:
    //   "2100-0300"           — bare HHMM-HHMM on its own line (legacy)
    //   "DLY 2100-0300"       — DLY-prefixed (most common Atlas/ICAO format)
    //   "DLY 2145 - 0215"     — spaces around the dash
    //   "DLY 1100-1600, 1800-2300" — multiple windows (NOTAM active in either)
    //   "DLY 0400-1000. PLEASE CTC..." — trailing qualifier after period
    // Non-numeric DLY lines ("DLY SS PLUS30-2200", "DLY NORTH ATLANTIC ADVRY")
    // do not start with \d{4} and are safely ignored (conservative: show NOTAM).
    // A daily schedule is the same every day, so only the times matter: in
    // effect if any minute of ETA ± 60 (wrapping past 0000Z) is in a window
    // (v1.11.2: the times of day of the _evalWindows window).
    // D27: a time that cannot be read → the schedule is not applied.
    if (active !== false && etaMin !== null && !dateUnreadable) {   // v1.13.0: D61
      const hasDayRangeSched = /^\s*(?:\d{2}-\d{2}\s+)+\d{4}-\d{4}\s*$/m.test(schedRaw);   // v1.13.0: schedRaw
      if (!hasDayRangeSched) {
        // Match DLY-prefixed or bare HHMM-HHMM schedule line (with optional multiple windows)
        const dlyLine = schedRaw.match(/^\s*(?:DLY\s+)?(\d{4}\s*-\s*\d{4}(?:\s*,\s*\d{4}\s*-\s*\d{4})*)/m);   // v1.13.0: schedRaw
        if (dlyLine) {
          // Extract all HHMM-HHMM window pairs from the line
          const pairs = [...dlyLine[1].matchAll(/(\d{4})\s*-\s*(\d{4})/g)]
            .map(([, s, e]) => ({ startT: _schedHM(s), endT: _schedHM(e) }));
          if (pairs.length > 0 && pairs.every(p => p.startT !== null && p.endT !== null)) {
            let timeOk = false;
            for (let o = -60; o <= 60 && !timeOk; o++) {
              const m = (((etaMin + o) % 1440) + 1440) % 1440;
              // Cross-midnight: e.g. DLY 2100-0300 → active if m>=2100 OR <=0300
              timeOk = pairs.some(p => _inDailyPeriod(m, p.startT, p.endT));
            }
            active = timeOk;
          }
        }
      }
    }

    // Only create status items for NOTAMs inside the evaluation window.
    // When the window cannot be determined (active === true, w === null),
    // we conservatively include the NOTAM.
    if (active === false) continue;

    // v1.16.0 (§ 7b): the NOTAM read once, then labelled. R4 (Exec 1 Jan 2027: "Departure card only"): a NOTAM
    // whose every fact is a departure's has no line on an arrival card and gives it no colour.
    const read = _bwRead(nu, ruleRaw, role, (acft && acft.type) || '', active, getWingspan, gpsFiled,
      obst.group === 'OTHER' && _OB_CARD_CASES.includes(obst.pattern));
    const departureOnly = !isOrig && read.departureOnly;
    const actions = read.rows;
    // ── Build display text ────────────────────────────────────────────────
    // Skip: (1) header lines starting with "- ICAO", (2) day-range+time schedule
    // lines e.g. "08-09 13-17 20-24 1510-2020", (3) pure daily time-window lines
    // e.g. "1410-2030" — all precede the operative NOTAM body text.
    const _SCHED_LINE = /^(?:\d{2}-\d{2}(?:\s+\d{2}-\d{2})*\s+)?\d{4}-\d{4}$/;
    const _notamLines = notamRaw.split('\n');
    const firstLine = (fkH ? (_fkFirstBodyLine(notamRaw, fkHx) || notamRaw) : null) ||   // v1.13.0: FlightKeys body line (v1.14.0: heading lines skipped)
      _notamLines.find(l => {
      const tr = l.trim();
      return tr && !tr.startsWith('-') && !_SCHED_LINE.test(tr);
    }) || _notamLines.find(l => l.trim() && !l.trim().startsWith('-')) || notamRaw;
    const shortLine = firstLine.replace(/^\s*[-–]\s*[A-Z]{4}\s*/,'').trim().slice(0, 120);


    // D43: the NOTAM ID is the unique identifier. Two NOTAMs are duplicates
    // ONLY when they have the same location(s) and the same ID (the same
    // NOTAM printed twice); different IDs are always both shown. A NOTAM with
    // no readable ID is a duplicate only of one whose text is identical after
    // whitespace is normalised. The first copy is kept.
    const idM    = notamRaw.match(/^\s*-\s+((?:[A-Z]{4}\s+)+)([A-Z]\d{1,4}\/\d{2})(?=\s|$)/);
    const fkKey  = fkH ? _fkDupKey(fkH) : null;   // v1.13.0: FlightKeys location(s) + ID
    const dupKey = fkKey ? fkKey : idM
      ? `ID:${idM[1].trim().split(/\s+/).join(' ')} ${idM[2]}`
      : `TXT:${notamRaw.replace(/\s+/g, ' ').trim()}`;
    if (seen.has(dupKey)) continue;
    seen.add(dupKey);
    // v1.16.0 (R4): it stays in the result, without a line, in no group, green (no card colour).
    if (departureOnly) {
      const plain = _esc(shortLine);
      collected.push({ slot: 99, level: 'green', active, text: dateUnreadable ? `${_esc(DATE_UNREADABLE_FLAG)} — ${plain}` : plain,
        notamRaw, notamKey: dupKey, rwy: null, label: null,
        rowLabel: dateUnreadable ? `${DATE_UNREADABLE_FLAG} — ${shortLine.slice(0, 60)}` : shortLine.slice(0, 60),
        category: null, departureOnly: true, rows: [],
        ...(dateUnreadable ? { dateUnreadable: true } : {}), ...(itemHeading ? { fkCategory: itemHeading } : {}) });
      continue;
    }


    const rows = actions.map(cls => {
      // v1.14.0 (D67a O-25): an obstacle NOTAM shown for one of the four extra other-content cases is
      // given the card group whose row it belongs in, when the classifier gave it none (§ 8b).
      if (obst.group === 'OTHER' && _OB_CARD_CASES.includes(obst.pattern) && !_hasCardRow(cls, isOrig)) {
        cls = _obstacleCardGroup(obst.pattern, nu, isOrig, cls.rwy || cls.subject || null);
        if (_approachLabel(cls) && !_bareApproach(_ownNotamText(nu))) {
          cls = { ...cls, rwy: null, label: null };
        }
      }
      // v1.14.0 (D67b O-29 / F-1): a NOTAM shown now that v1.13.0's obstacle filter (E1) hid — an
      // obstacle word anywhere in its text and none of E1's keywords (change list group C) — or an
      // undecided one (group U), with no card row, goes to the airport's GENERAL group on the
      // destination / alternate card. The departure card is step 5e (§ 8b).
      const e1Hid = /\bOBST\b|\bCRANE\b|\bOBSTACLE\b/.test(nu) && !OBSTACLE_RULE.e1Keyword.test(ruleRaw);
      if (!isOrig && obst.group !== 'DEFERRED' && (e1Hid || obst.group === 'UNDECIDED') && !_hasCardRow(cls, false)) {
        cls = { ...cls, slot: 4, rwy: null };
      }
      const { slot, level, label, keyRe, rwy, category } = cls;
      let displayText;
      if (label) {
        const css = level === 'red' ? 'nt-red' : 'nt-yel';
        displayText = `<span class="${css}">${_esc(label)}</span>`;
        if (shortLine && !(actions.length > 1 && /^TKOF MIN/.test(label))) displayText += ` — ${_esc(shortLine)}`;
      } else {
        if (keyRe) {
          displayText = _hlText(shortLine, level, keyRe);
        } else {
          const hasRed = NM.CLSD_WORDS.test(nu) || NM.US_WORDS.test(nu);
          const eL = hasRed ? 'red' : level;
          const eR = hasRed ? (NM.CLSD_WORDS.test(nu) ? NM.CLSD_WORDS : NM.US_WORDS) : NM.RESTR_WORDS;
          displayText = _hlText(shortLine, eL, eR);
        }
      }
      // v1.13.0 (D61): the flag at the start of the display text, escaped like the rest.
      if (dateUnreadable) displayText = `${_esc(DATE_UNREADABLE_FLAG)} — ${displayText}`;

      // rowLabel: the label shown inside an expanded group row.
      // For humans reading a list of RWY 25L issues, the runway MUST be present
      // on each row — e.g. "ILS GS U/S RWY 25L", "PAPI/VASI U/S RWY 25L".
      // We keep the runway that the classifier already embedded in the label.
      // If no label, fall back to the first line of the NOTAM text.
      // v1.13.0 (D61): the row the airport card renders (rowLabel) carries the flag too.
      const rowLabel = dateUnreadable
        ? `${DATE_UNREADABLE_FLAG} — ${label || shortLine.slice(0, 60)}`.replace(/ — $/, '')
        : label || shortLine.slice(0, 60);

      return { slot, level, active, text: displayText, notamRaw, notamKey: dupKey,
                       rwy: rwy || null, label: label || null, rowLabel, category: category || null,
                       ...(dateUnreadable ? { dateUnreadable: true } : {}),   // v1.13.0: D61
                       ...(itemHeading ? { fkCategory: itemHeading } : {}),   // v1.14.0: FlightKeys type heading
                       ...(cls.followsWeather ? { followsWeather: true } : {}) };   // v1.16.0 (R1): see applyWeather
    });
    // One canonical issue, with the most severe action as its summary.
    // Rows have no back pointers. The result remains safe to serialize.
    const primary = rows.find(row => row.level === 'red') || rows[0];
    collected.push({ ...primary, rows });
    _bumpW(primary.level);
  }

  // X-F1: preserve existing same-slot ordering in this module revision.
  const levelRank = { red: 0, yellow: 1, green: 2, unknown: 3 };
  collected.sort((a, b) => {
    if (a.slot !== b.slot)     return a.slot - b.slot;
    if (a.active !== b.active) return a.active ? -1 : 1;
    return (levelRank[a.level]||3) - (levelRank[b.level]||3);
  });

  if (!collected.length) {
    collected.push({ slot: 99, level: 'green', active: true,
                     text: '✓ NOTAMs reviewed — no critical items',
                     notamRaw: '', rwy: null, label: null, rowLabel: '✓ No critical items' });
    worst = 'green';
  }
  if (worst === 'unknown') worst = 'green';

  // ── Build rwyGroups map ───────────────────────────────────────────────────
  //
  // Groups are keyed as:
  //   'RWY-06L'   → all approach/navaid/procedure issues for runway 06L
  //   'TAXIWAYS'  → ALL taxiway issues (every TWY ID merged into one group)
  //   'GENERAL'   → approach/procedure issues with no extractable runway
  //
  // Group header label (rendered as the group's title, runway already in text):
  //   Runway group  → "Approach RWY 25L"  (single or multiple items)
  //   Taxiway group → "Taxiway NOTAMs"
  //   General group → "General NOTAMs"
  //
  // Individual item rowLabel always includes the runway/taxiway identifier
  // so crew can read each item unambiguously:
  //   e.g. "ILS GS U/S RWY 25L",  "PAPI/VASI U/S RWY 25L"
  //
  // Items within each group are sorted alphabetically by rowLabel.
  //
  const RUNWAY_SLOTS_DEST = new Set([1, 2, 3, 4]);
  const RUNWAY_SLOTS_ORIG = new Set([1, 2, 5, 6]); // slot 2=TKOF_MIN, 5=approach, 6=ALT_MA
  const TWY_SLOTS         = new Set([3, 6]); // taxiway slots: ORIG=3, DEST=6
  const runwaySlots = isOrig ? RUNWAY_SLOTS_ORIG : RUNWAY_SLOTS_DEST;

  const rwyGroups = new Map();

  const _addToGroup = (key, groupType, rwy, item) => {
    if (!rwyGroups.has(key)) {
      rwyGroups.set(key, {
        rwy:       rwy   || null,
        groupType,
        worst:     'green',
        label:     '',      // computed after all items collected
        items:     [],
      });
    }
    const grp = rwyGroups.get(key);
    grp.items.push(item);
    const order = { unknown:0, green:1, yellow:2, red:3 };
    if ((order[item.level]||0) > (order[grp.worst]||0)) grp.worst = item.level;
  };

  const displayRows = collected.flatMap(issue => issue.rows || [issue]);
  for (const item of displayRows) {
    const isTwySlot = TWY_SLOTS.has(item.slot) && item.label && /^TWY\b/i.test(item.label);
    const isRwySlot = runwaySlots.has(item.slot);

    if (isTwySlot) {
      // ALL taxiway issues → single 'TAXIWAYS' group regardless of TWY ID
      _addToGroup('TAXIWAYS', 'taxiway', null, item);
    } else if (isRwySlot) {
      const key = item.rwy ? `RWY-${item.rwy.replace(/\s/g,'')}` : 'GENERAL';
      _addToGroup(key, item.rwy ? 'runway' : 'general', item.rwy || null, item);
    }
  }

  // ── Sort items within each group alphabetically by rowLabel ──────────────
  for (const grp of rwyGroups.values()) {
    grp.items.sort((a, b) => (a.rowLabel || '').localeCompare(b.rowLabel || ''));
  }

  // ── Compute group header labels ───────────────────────────────────────────
  for (const grp of rwyGroups.values()) {
    grp.count = new Set(grp.items.map(row => row.notamKey)).size;
    const n = grp.items.length;
    if (n === 0) { grp.label = ''; continue; }

    if (grp.groupType === 'taxiway') {
      grp.label = 'Taxiway NOTAMs';
      continue;
    }

    if (grp.groupType === 'general') {
      grp.label = n === 1
        ? (grp.items[0].rowLabel || 'NOTAM')
        : 'General NOTAMs';
      continue;
    }

    // runway group — header always reads "Approach RWY NN"
    // (the runway is already embedded in each item's rowLabel for the expanded list)
    grp.label = grp.rwy ? `Approach RWY ${grp.rwy}` : 'Approach NOTAMs';
  }

  // category:'SID'  → procedure changes on departure card only
  // category:'STAR' → procedure changes on arrival/alternate card only
  // category:'INFO' → General Information section (BIRD_HAZARD, NEW_INFRA,
  //                   DEICE_LTD, BEACON_US, TRANS_ALT) — not STAR, not issues
  const sidIssues  = displayRows.filter(i => i.category === 'SID')
                               .sort((a,b)=>(a.rowLabel||'').localeCompare(b.rowLabel||''));
  const starIssues = displayRows.filter(i => i.category === 'STAR')
                               .sort((a,b)=>(a.rowLabel||'').localeCompare(b.rowLabel||''));
  const infoIssues = displayRows.filter(i => i.category === 'INFO')
                               .sort((a,b)=>(a.label||'').localeCompare(b.label||''));
  return { issues: collected, rwyGroups, sidIssues, starIssues, infoIssues, worst };
}

// ═══════════════════════════════════════════════════════════════
// § 10b · WEATHER (v1.16.0; R1, F-171; Exec 1 Jan 2027)
//
//   The module does not know the weather; evalNotams() gives every R1 row (an
//   approach out, CAT II/III not available, an ILS downgrade) red and the mark
//   followsWeather: true. applyWeather(result, weatherLevel) takes that result
//   and the airport's weather level:
//     'green'   → the same result with the marked rows yellow (their text colour
//                 too), and each NOTAM's own level and summary, each group's level
//                 and worst worked out again as evalNotams() works them out;
//     any other → the result itself, unchanged ('yellow', 'red', 'unknown', none).
//   It never changes its input. An app that does not call it shows red.
// ═══════════════════════════════════════════════════════════════
function applyWeather(result, weatherLevel) {
  if (weatherLevel !== 'green' || !result || !Array.isArray(result.issues) || !result.issues.length) return result;
  const rank = { unknown: 0, green: 1, yellow: 2, red: 3 };
  const copies = new Map();
  const copy = row => {
    if (!copies.has(row)) {
      copies.set(row, row.followsWeather && row.level === 'red'
        ? { ...row, level: 'yellow', text: String(row.text).replace(/<span class="nt-red">/g, '<span class="nt-yel">') }
        : { ...row });
    }
    return copies.get(row);
  };
  let worst = 'unknown';
  const issues = result.issues.map(issue => {
    if (!Array.isArray(issue.rows) || !issue.rows.length) return copy(issue);
    const rows = issue.rows.map(copy);
    const primary = rows.find(row => row.level === 'red') || rows[0];
    const out = { ...primary, rows };
    if (rank[out.level] > rank[worst]) worst = out.level;
    return out;
  });
  if (worst === 'unknown') worst = 'green';
  const rwyGroups = new Map();
  for (const [key, grp] of result.rwyGroups || new Map()) {
    const items = grp.items.map(copy);
    const level = items.reduce((w, i) => (rank[i.level] || 0) > (rank[w] || 0) ? i.level : w, 'green');
    rwyGroups.set(key, { ...grp, items, worst: level });
  }
  const list = k => Array.isArray(result[k]) ? result[k].map(copy) : result[k];
  return { ...result, issues, rwyGroups, sidIssues: list('sidIssues'), starIssues: list('starIssues'), infoIssues: list('infoIssues'), worst };
}

// ═══════════════════════════════════════════════════════════════
// § 11 · SCHEMA VALIDATION (Blueprint; closes ledger ARCH-02)
// ═══════════════════════════════════════════════════════════════

// Exports the rules-loader requires of a 'notam' ruleset, then the ones the
// app and its tests call.
const REQUIRED_EXPORTS = {
  RULESET_TYPE: 'string', RULESET_VERSION: 'string', SCHEMA_VERSION: 'number',
  RULESET_SOURCE: 'string', evalNotams: 'function', NM: 'object',
  _classifyNotamSlot: 'function',
  _splitNotams: 'function', xNW_standalone: 'function', validateSchema: 'function',
};

/**
 * Check a NOTAM ruleset object against the schema contract.
 * @param {object} [ruleset] — defaults to this module's own exports
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateSchema(ruleset) {
  const r = ruleset === undefined ? API : ruleset;
  const errors = [];
  if (!r || typeof r !== 'object') return { valid: false, errors: ['ruleset is not an object'] };
  for (const k of Object.keys(REQUIRED_EXPORTS)) {
    if (!(k in r)) errors.push(`missing export: ${k}`);
    else if (typeof r[k] !== REQUIRED_EXPORTS[k] || r[k] === null) errors.push(`${k} must be a ${REQUIRED_EXPORTS[k]}`);
  }
  if (r.RULESET_TYPE !== 'notam') errors.push(`RULESET_TYPE must be 'notam', got '${r.RULESET_TYPE}'`);
  if (typeof r.RULESET_VERSION === 'string' && !/^\d+\.\d+\.\d+$/.test(r.RULESET_VERSION)) errors.push(`RULESET_VERSION '${r.RULESET_VERSION}' is not semver`);
  if (typeof r.SCHEMA_VERSION === 'number' && !(Number.isInteger(r.SCHEMA_VERSION) && r.SCHEMA_VERSION >= 2)) errors.push(`SCHEMA_VERSION ${r.SCHEMA_VERSION} must be an integer >= 2`);
  if (typeof r.RULESET_SOURCE === 'string' && !r.RULESET_SOURCE.trim()) errors.push('RULESET_SOURCE is empty');
  if (r.NM && typeof r.NM === 'object') {
    for (const k of Object.keys(r.NM)) {
      if (Object.prototype.toString.call(r.NM[k]) !== '[object RegExp]') errors.push(`NM.${k} is not a RegExp`);
    }
  }
  // v1.14.0: the obstacle rule's pattern set (§ 8a), when the ruleset carries one.
  if (r.OBSTACLE_RULE && typeof r.OBSTACLE_RULE === 'object') {
    const isRe = v => Object.prototype.toString.call(v) === '[object RegExp]';
    for (const [k, v] of Object.entries(r.OBSTACLE_RULE)) {
      if (['effect', 'other', 'undecided'].includes(k)) {
        if (!v || typeof v !== 'object') { errors.push(`OBSTACLE_RULE.${k} is not an object`); continue; }
        for (const [p, re] of Object.entries(v)) if (!isRe(re)) errors.push(`OBSTACLE_RULE.${k}.${p} is not a RegExp`);
      } else if (!isRe(v)) errors.push(`OBSTACLE_RULE.${k} is not a RegExp`);
    }
  }
  return { valid: errors.length === 0, errors };
}

// ═══════════════════════════════════════════════════════════════
// EXPORTS
// ═══════════════════════════════════════════════════════════════

const API = {
  RULESET_TYPE, RULESET_VERSION, SCHEMA_VERSION, RULESET_SOURCE,
  validateSchema,
  _splitNotams,
  _fkHeader,                 // v1.13.0
  _fkWindow,                 // v1.13.0
  _fkScheduleText,           // v1.13.0
  DATE_UNREADABLE_FLAG,      // v1.13.0 (D61)
  FK_TYPE_HEADINGS,          // v1.14.0 (§ 2c)
  _fkTypeHeading,            // v1.14.0 (§ 2c)
  OBSTACLE_RULE,             // v1.14.0 (D67, § 8a): the obstacle rule's pattern set
  _obstacleRule,             // v1.14.0 (D67, § 8a)
  _ownNotamText,             // v1.14.0 (D67b F-3, § 8a)
  evalNotams,
  applyWeather,              // v1.16.0 (R1, § 10b)
  xNW_standalone,
  nwOverlap_standalone,
  _evalWindows,
  _windowEndEstimated,
  _resolveInlineDateRange,
  _classifyNotamSlot,
  _apchTypeLabel,
  _acftApplies,
  NM,
};
return API;
});
