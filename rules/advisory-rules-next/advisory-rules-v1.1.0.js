/**
 * advisory-rules.js — Volcanic ash and RAIM advisory rules; the OFP Alerts list  (v1.1.0)
 * ─────────────────────────────────────────────────────────────────
 * Standalone shared module (ADR-005 §2.1, §2.2; Exec answer O-173, 22 Nov
 * 2026): the interpretation of what an OFP prints about volcanic ash and RAIM.
 * D88: the format parsers only extract and normalise; the same content gives
 * the same result whatever the format. The app calls evaluateAdvisories() in
 * parseOFP() AFTER the format parser, on the parser's contract object, so the
 * NavBlue parser and its 30 golden snapshots are untouched (D47, D118).
 *
 * v1.1.0 (item 5 PR 2; E-27; the Exec's alert table v1.1 of 26 Dec 2026): evaluateAlerts() turns
 * a parser result (contract 2.7: findings with code / about, filedNatTracks, routeFirs) into the finished OFP
 * Alerts list (§ 7): what is an alert, its group, order and text. The table is data (ALERT_TABLE). Everything
 * of v1.0.0 is unchanged: evaluateAdvisories() and its findings give the same result.
 *
 * WHAT IT DECIDES (Exec answers O-169 … O-181; D115, D116):
 *   § 3  Volcanic ash (O-169, O-170, O-177, O-178, D116)
 *        - An advisory = the FlightKeys Volcanic Ash Advisories page with an
 *          actual advisory listed (volcanicAsh.state ADVISORY, ofp-flightkeys
 *          v1.1.0). The "no advisories" page is none.
 *        - A VA remark = an OFP remark of ANY category (RAIM records included,
 *          QA F-02) that carries a term of the closed VA term list
 *          (VA_TERMS). It is NEGATIVE when, after every form of the
 *          closed negative list (VA_NEGATIVE_FORMS) is taken out, no VA term is
 *          left; otherwise POSITIVE.
 *        - An advisory is linked to a positive remark that names its volcano.
 *        - Advisory + linked remark → WARN VA_WARN.ADVISORY (D116).
 *          Advisory, no linked remark → nothing (O-170, Exec-decided).
 *          Positive remark not linked to an advisory (no page, NONE page, an
 *          UNREADABLE page, or another volcano) → WARN VA_WARN.ROUTING (O-177).
 *   § 4  RAIM (O-171, D115)
 *        - Any PASSED form printed (plain or ETOPS ALTN) → no RAIM output for
 *          the flight, even if another RAIM remark is printed too (Exec-decided).
 *        - A RAIM remark = an ofpRemarks record of category raim, or a remark of
 *          another category flagged raim: true (ofp-flightkeys v1.1.0, QA
 *          F-01); the PASSED hide suppresses only this RAIM attention output,
 *          never a remark, a field or another rule's result (the VA WARN).
 *        - No PASSED form + any other RAIM remark (outage, unreadable, unknown
 *          form) → a RAIM attention record per remark, text as printed. Never an
 *          OFP Alerts line (O-171).
 *   § 5  Volcanic FIR items (O-180): the FIR NOTAMs (ASHTAM included) and the FIR
 *        hazards whose text carries a term of the same closed list are flagged,
 *        "no ash cloud" items too; the display opens their groups by default.
 *   § 6  The OFP Remarks group flag (O-179): a positive VA remark or a RAIM
 *        attention record.
 *
 *   § 7  The OFP Alerts list (v1.1.0): evaluateAlerts(), ALERT_TABLE, DISPATCH_CONTACT_TEXT.
 *
 * NOT IN THIS MODULE — reading the page or the remarks (ofp-flightkeys), the
 * display (the integration PR), the 1.10.0 open conditions of the OFP Remarks
 * group (O-181: the display keeps them), the Dispatch contact (D131, O-173).
 * NOT BUILT INTO index.html (D90): rules/advisory-rules-next until the
 * integration PR.
 *
 * DUAL CONTEXT
 *   Node / rules-loader: module.exports = the API object below.
 *   Browser (a plain script): no `module` → the API object is published once as
 *   the global AdvisoryRules. Every declaration stays in the factory scope. No
 *   window, no DOM, no storage, no clock, no app state, no network.
 *
 * All times are UTC; the module reads no time.
 * ─────────────────────────────────────────────────────────────────
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.AdvisoryRules = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
'use strict';

// ═══════════════════════════════════════════════════════════════
// § 1 · RULESET SCHEMA IDENTITY
// ═══════════════════════════════════════════════════════════════

var RULESET_TYPE    = 'advisory-rules';
var RULESET_VERSION = '1.1.0';
var SCHEMA_VERSION  = 1;
var RULESET_SOURCE  = 'Exec answers O-169 … O-181 (22 Nov 2026), D115, D116; the OFP contract of ofp-flightkeys v1.1.0 (contract 2.5: volcanicAsh, ofpRemarks raim, firNotams, hazards) and of the locked NavBlue parser (no such fields); v1.1.0: E-27 and the alert table of the Exec, v1.1 (26 Dec 2026), contract 2.7 (findings code / about, filedNatTracks, routeFirs)';

// ═══════════════════════════════════════════════════════════════
// § 2 · CLOSED LISTS AND CREW TEXTS
// ═══════════════════════════════════════════════════════════════

// The VA term list (O-177, O-180): one list for the remarks, the FIR NOTAMs and
// the hazards. "VA" counts in capitals only (a word of its own); the other terms
// in any case, as whole words. Adding a term later is safe; a term is never
// taken out to quiet an item.
var VA_TERMS = Object.freeze([
  { term: 'VA',        re: /\bVA\b/ },
  { term: 'VOLCANO',   re: /\bvolcano(?:es)?\b/i },
  { term: 'VOLCANIC',  re: /\bvolcanic\b/i },
  { term: 'ASH',       re: /\bash\b/i },
  { term: 'ASHTAM',    re: /\bashtam\b/i },
  { term: 'ERUPTION',  re: /\beruptions?\b/i },
  { term: 'VAAC',      re: /\bvaac\b/i },
]);
// The closed negative list (O-177): a remark form that says the flight is NOT
// affected. Only the form seen in the corpus (L14). Matched as whole words,
// line breaks and runs of spaces read as one space, a full stop after it allowed.
var VA_NEGATIVE_FORMS = Object.freeze([
  'NO VA ACTIVITY AFFECTING FLIGHT',
]);
// O-171: the closed list of the RAIM PASSED forms (the two seen in both corpora).
var RAIM_PASSED_FORMS = Object.freeze([
  /^RAIM VALIDATION PASSED$/,
  /^RAIM VALIDATION FOR ETOPS ALTN [A-Z]{4} PASSED$/,
]);
// O-178 (Exec, 22 Nov): the crew texts, exact (capitals, en dash, no full stop; D79). No
// internal reference (D103) and no version number (D99).
var VA_WARN = Object.freeze({
  ADVISORY: 'VOLCANIC ASH ADVISORY FOR THIS FLIGHT – SEE OFP REMARKS AND THE VA PAGE ON THE OFP TAB',
  ROUTING:  'VOLCANIC ASH ROUTING IN OFP REMARKS – CHECK ROUTE',
});
// The findings this module adds. Every entry: { level, field: 'volcanicAsh', code, message }.
var FINDING_CODES = Object.freeze({
  'VA-ADVISORY-REMARK': 'WARN',   // D116: an advisory with a linked OFP remark
  'VA-REMARK-ROUTING':  'WARN',   // O-177: a positive VA remark with no linked advisory
});

// A text as one line: line breaks and runs of white space → one space; capitals.
function _flat(s) { return String(s || '').replace(/\s+/g, ' ').trim().toUpperCase(); }
function _escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
// The VA terms a text carries, in list order (the case rule of each term applies to
// the text as printed, line breaks read as spaces).
function vaTerms(text) {
  var t = String(text || '').replace(/\s+/g, ' ');
  return VA_TERMS.filter(function (x) { return x.re.test(t); }).map(function (x) { return x.term; });
}

// ═══════════════════════════════════════════════════════════════
// § 3 · VOLCANIC ASH
// ═══════════════════════════════════════════════════════════════

// A VA remark → POSITIVE / NEGATIVE / null (no VA term).
function remarkPolarity(text) {
  if (!vaTerms(text).length) return null;
  var t = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
  VA_NEGATIVE_FORMS.forEach(function (f) {
    t = t.replace(new RegExp('(^|[^A-Za-z0-9])' + _escRe(f).replace(/ /g, '\\s+') + '\\.?(?=[^A-Za-z0-9]|$)', 'g'), '$1 ');
  });
  return vaTerms(t).length ? 'POSITIVE' : 'NEGATIVE';
}
// Does a remark name the volcano? Whole words, any case, line breaks read as spaces.
function namesVolcano(text, volcano) {
  var v = _flat(volcano);
  if (!v) return false;
  return new RegExp('(^|[^A-Z0-9])' + _escRe(v) + '(?=[^A-Z0-9]|$)').test(_flat(text));
}

function _volcanicAsh(ofp, add) {
  var page = ofp && ofp.volcanicAsh && typeof ofp.volcanicAsh === 'object' ? ofp.volcanicAsh : null;
  var state = page ? page.state : null;
  var remarks = [];
  (Array.isArray(ofp && ofp.ofpRemarks) ? ofp.ofpRemarks : []).forEach(function (r, i) {
    // QA F-02: every remark is read, whatever its category — RAIM records too (the O-171 hide is for RAIM
    // output only, never for volcanic ash content)
    if (!r || typeof r.text !== 'string') return;
    var pol = remarkPolarity(r.text);
    if (pol) remarks.push({ index: i, text: r.text, page: r.page, line: r.line, polarity: pol, terms: vaTerms(r.text), advisories: [] });
  });
  var advisories = (page && Array.isArray(page.advisories) ? page.advisories : []).map(function (a, k) {
    return { index: k, volcano: a.volcano || null, vaac: a.vaac || null, number: a.number || null, remarks: [] };
  });
  // O-169: the link is by volcano name, from a POSITIVE remark, on an ADVISORY page only
  // (an UNREADABLE page links nothing: its positive remarks are O-177 routing remarks).
  if (state === 'ADVISORY') {
    remarks.forEach(function (r) {
      if (r.polarity !== 'POSITIVE') return;
      advisories.forEach(function (a) {
        if (a.volcano && namesVolcano(r.text, a.volcano)) { a.remarks.push(r.index); r.advisories.push(a.index); }
      });
    });
  }
  var noted = advisories.some(function (a) { return a.remarks.length > 0; });
  var routing = remarks.some(function (r) { return r.polarity === 'POSITIVE' && !r.advisories.length; });
  if (noted) add('WARN', 'VA-ADVISORY-REMARK', VA_WARN.ADVISORY);
  if (routing) add('WARN', 'VA-REMARK-ROUTING', VA_WARN.ROUTING);
  return {
    state: state,                               // null (no page), NONE, ADVISORY, UNREADABLE
    page: page ? page.page : null,
    advisories: advisories,                     // with the indexes of their linked remarks
    remarks: remarks,                           // every VA remark, POSITIVE or NEGATIVE
    noted: noted,                               // D116: an advisory with a linked remark
    routing: routing,                           // O-177: a positive remark with no linked advisory
  };
}

// ═══════════════════════════════════════════════════════════════
// § 4 · RAIM
// ═══════════════════════════════════════════════════════════════

function isRaimPassed(text) {
  var t = String(text || '').trim();
  return RAIM_PASSED_FORMS.some(function (re) { return re.test(t); });
}

function _raim(ofp) {
  var records = [];
  (Array.isArray(ofp && ofp.ofpRemarks) ? ofp.ofpRemarks : []).forEach(function (r, i) {
    // a raim record, or a remark of another category flagged raim (QA F-01: it keeps its own category)
    if (r && (r.category === 'raim' || r.raim === true) && typeof r.text === 'string') records.push({ index: i, text: r.text, page: r.page, line: r.line, passed: isRaimPassed(r.text) });
  });
  var passed = records.some(function (r) { return r.passed; });
  return {
    passed: passed,                             // a PASSED form printed → no RAIM output (O-171)
    records: records,
    attention: passed ? [] : records.map(function (r) { return { text: r.text, page: r.page, line: r.line }; }),
  };
}

// ═══════════════════════════════════════════════════════════════
// § 5 · VOLCANIC FIR ITEMS (O-180)
// ═══════════════════════════════════════════════════════════════

// A SIGMET product of a hazard block starts at "<id> SIGMET <n> VALID …"; any product
// (SIGMET, AIRMET "<id> WA <ddhhmm>", TWC) ends the one before it.
var SIGMET_START  = /^\S+ SIGMET\b.*\bVALID\b/;
var PRODUCT_START = /^(?:\S+ SIGMET\b.*\bVALID\b|TWC\b|\S+ WA \d{6}\b|\S+ AIRMET\b)/;
function vaSigmetCount(text) {
  var n = 0, cur = null;
  var done = function () { if (cur !== null && vaTerms(cur).length) n++; };
  String(text || '').split('\n').forEach(function (l) {
    var t = l.trim();
    if (PRODUCT_START.test(t)) { done(); cur = SIGMET_START.test(t) ? t : null; return; }
    if (cur !== null) cur += '\n' + t;
  });
  done();
  return n;
}

function _volcanicFir(ofp) {
  var notams = [], hazards = [];
  (Array.isArray(ofp && ofp.firNotams) ? ofp.firNotams : []).forEach(function (b, i) {
    (b && Array.isArray(b.items) ? b.items : []).forEach(function (it, k) {
      var terms = vaTerms(it && it.text);
      if (terms.length) notams.push({ fir: b.code, name: b.name, block: i, item: k, id: it.id || null, origin: it.origin || null, terms: terms });
    });
  });
  (Array.isArray(ofp && ofp.hazards) ? ofp.hazards : []).forEach(function (h, i) {
    var terms = vaTerms(h && h.text);
    if (terms.length) hazards.push({ fir: h.code, name: h.name, index: i, vaSigmets: vaSigmetCount(h.text), terms: terms });
  });
  var uniq = function (a) { return a.filter(function (x, k) { return a.indexOf(x) === k; }); };
  return {
    notams: notams,                             // flagged FIR NOTAM items (ASHTAM included)
    hazards: hazards,                           // flagged hazard blocks
    notamFirs: uniq(notams.map(function (x) { return x.fir; })),     // groups to open by default
    hazardFirs: uniq(hazards.map(function (x) { return x.fir; })),
  };
}

// ═══════════════════════════════════════════════════════════════
// § 6 · ENTRY POINT
// ═══════════════════════════════════════════════════════════════

/**
 * evaluateAdvisories(ofp) → { volcanicAsh, raim, volcanicFir, openOfpRemarks, findings }
 *
 * ofp – the format parser's contract object (ofp-flightkeys v1.1.0, or the NavBlue
 *       parser: its missing volcanicAsh / ofpRemarks / firNotams / hazards read as
 *       empty, D118). Never changed.
 * findings – the crew WARNs (OFP Alerts), { level, field: 'volcanicAsh', code, message };
 *       at most one per code. RAIM adds none (O-171).
 * openOfpRemarks – O-179: a positive VA remark or a RAIM attention record.
 * null / not an object → null.
 */
function evaluateAdvisories(ofp) {
  if (!ofp || typeof ofp !== 'object') return null;
  var findings = [];
  var add = function (level, code, message) { findings.push({ level: level, field: 'volcanicAsh', code: code, message: message }); };
  var va = _volcanicAsh(ofp, add);
  var raim = _raim(ofp);
  var positive = va.remarks.some(function (r) { return r.polarity === 'POSITIVE'; });
  return {
    volcanicAsh: va,
    raim: raim,
    volcanicFir: _volcanicFir(ofp),
    openOfpRemarks: positive || raim.attention.length > 0,
    findings: findings,
  };
}

// ═══════════════════════════════════════════════════════════════
// § 7 · THE OFP ALERTS LIST (v1.1.0)
// ═══════════════════════════════════════════════════════════════

// The Exec's alert table (v1.1, 26 Dec 2026), letter for letter: row, key(s), group, order in the group, line 1 and
// the action. {name} stands for a value of `about`. The key of a rule row (54 … 60, 64, 65) is this module's.
// Group null: a row the Exec does not show. Rows of one key (16 / 16b, 30 / 30b / 30c) are told apart by _variant().
function _row(row, keys, group, order, lines) {
  return Object.freeze({ row: row, keys: Object.freeze(keys), group: group, order: order, lines: Object.freeze(lines) });
}
var ALERT_TABLE = Object.freeze([
  _row('1', ['TKOF-ALTERNATE-MISSING'], 'ACTION', 1, ['TO ALT REQUIRED PER COMPANY REMARKS']),
  _row('54', ['DISPATCH-CONTACT-REQUIRED'], 'ACTION', 2, ['REVIEW OFP REMARKS', 'CONTACT DISPATCH']),
  _row('4', ['VA-ADVISORY-REMARK'], 'ACTION', 3, ['VOLCANIC ASH ADVISORY FOR THIS FLIGHT', 'SEE OFP REMARKS AND THE VA PAGE ON THE OFP TAB']),
  _row('55', ['VA-ADVISORY-NO-REMARK'], 'ACTION', 4, ['VOLCANIC ASH ADVISORY FOR THIS FLIGHT', 'SEE THE VA PAGE ON THE OFP TAB']),
  _row('5', ['VA-REMARK-ROUTING'], 'ACTION', 5, ['VOLCANIC ASH ROUTING IN OFP REMARKS', 'CHECK ROUTE']),
  _row('56', ['ROUTE-INSTRUCTION'], 'ACTION', 6, ['ROUTE INSTRUCTION IN OFP REMARKS', 'SEE OFP REMARKS']),
  _row('6', ['NAT-FILED-DIFFERS'], 'ACTION', 7, ['FILED NAT TRACK DIFFERS: OFP ROUTE {ofp}, FLIGHT PLAN {fpl}']),
  _row('7', ['NAT-FILED-NOT-IN-MESSAGE'], 'ACTION', 8, ['FILED NAT {filed} NOT IN TRACK MESSAGE TMI {tmi} ({direction})']),
  _row('57', ['NAT-FILED-NO-MESSAGE'], 'ACTION', 9, ['FILED NAT {filed}, NO TRACK MESSAGE IN PACKAGE']),
  _row('58', ['NAT-FILED-NOT-SHOWN'], 'ACTION', 10, ['FILED NAT {filed}, TRACKS NOT SHOWN ON ENROUTE CARD', 'VERIFY IN OFP']),
  _row('59', ['NAT-NO-MESSAGE'], 'ACTION', 11, ['NO NAT TRACK MESSAGE IN PACKAGE', 'CONTACT DISPATCH']),
  _row('60', ['STATION-RESTRICTION'], 'ACTION', 12, ['STATION RESTRICTION AT {airport}', 'SEE COMPANY REMARKS']),
  _row('8', ['OFP-PAGES-UNREAD'], 'CHECK', 1, ['OFP PAGES MISSING OR NOT READ', 'READ THE OFP ON THE OFP TAB']),
  _row('10', ['REVISION-UNCERTAIN'], 'CHECK', 2, ['REVISION NUMBER NOT CERTAIN']),
  _row('11', ['FLIGHT-NUMBER-UNCERTAIN'], 'CHECK', 3, ['FLIGHT NUMBER/CALLSIGN NOT CERTAIN']),
  _row('12', ['FPL-UNREAD'], 'CHECK', 4, ['ICAO FLIGHT PLAN NOT READ', 'VERIFY AIRCRAFT TYPE AND DATE']),
  _row('13', ['AIRCRAFT-TYPE-UNKNOWN'], 'CHECK', 5, ['AIRCRAFT TYPE NOT KNOWN', 'CHECK WHICH STATION RESTRICTIONS APPLY']),
  _row('14', ['WEIGHT-UNIT-ASSUMED'], 'CHECK', 6, ['WEIGHT UNIT NOT READ, KG ASSUMED', 'CHECK THE OFP']),
  _row('15', ['FLIGHT-DATE-DIFFERS'], 'CHECK', 7, ['FLIGHT DATE DIFFERS: OFP HEADER AND FLIGHT PLAN', 'CHECK THE DATE']),
  _row('43', ['FLIGHT-DATE-UNREAD'], 'CHECK', 8, ['VERIFY OPERATING DATE']),
  _row('16', ['PAGE-ONE-ITEM-UNREAD'], 'CHECK', 9, ['{item} NOT READ', 'CHECK OFP PAGE 1']),
  _row('16b', ['PAGE-ONE-ITEM-UNREAD'], 'CHECK', 9, ['ALTERNATE TIME FOR {airport} NOT READ', 'CHECK OFP PAGE 1']),
  _row('17', ['FUEL-ROW-UNREAD'], 'CHECK', 10, ['{row} FUEL NOT READ', 'CHECK OFP PAGE 1']),
  _row('18', ['WEIGHT-ROW-UNREAD'], 'CHECK', 11, ['{row} NOT READ', 'CHECK OFP PAGE 1']),
  _row('19', ['REMARKS-UNREAD'], 'CHECK', 12, ['OFP REMARKS NOT FULLY READ', 'READ THE REMARKS ON THE OFP TAB']),
  _row('61', ['SLOT-UNREAD'], 'CHECK', 13, ['SLOT OR WHEELS UP TIME IN OFP REMARKS NOT READ', 'VERIFY OFP']),
  _row('20', ['CAT-REMARK-UNREAD'], 'CHECK', 14, ['CAT II/III REMARK FOR {airport} NOT READ', 'READ THE REMARKS ON THE OFP TAB']),
  _row('62', ['EXEMPTION-UNREAD'], 'CHECK', 15, ['DOT EXEMPTION IN OFP REMARKS NOT READ', 'VERIFY OFP']),
  _row('21', ['ETOPS-ENTRY-UNCERTAIN'], 'CHECK', 16, ['ETOPS ENTRY NOT CERTAIN', 'CHECK OFP PAGE 1 AND THE NAV LOG']),
  _row('22', ['ETOPS-EXIT-OR-RULE-UNREAD'], 'CHECK', 17, ['ETOPS {item} NOT READ', 'CHECK THE OFP']),
  _row('23', ['ETP-TIME-UNREAD'], 'CHECK', 18, ['{etp} TIME NOT READ', 'CHECK THE NAV LOG']),
  _row('24', ['ETOPS-ALTERNATE-WINDOW-UNREAD'], 'CHECK', 19, ['WEATHER WINDOW FOR ETOPS ALTERNATE {airport} NOT READ', 'CHECK THE OFP']),
  _row('25', ['POR-UNCERTAIN'], 'CHECK', 20, ['POR NOT CERTAIN', 'CHECK OFP PAGE 1 AND THE NAV LOG']),
  _row('26', ['NAV-LOG-UNREAD'], 'CHECK', 21, ['NAV LOG NOT FULLY READ', 'CHECK ENROUTE AND REST TIMES']),
  _row('27', ['BRIEFING-UNREAD'], 'CHECK', 22, ['NOTAMS OR WEATHER NOT READ', 'READ THE BRIEFING ON THE OFP TAB']),
  _row('28', ['BRIEFING-PAGES-UNREAD'], 'CHECK', 23, ['BRIEFING PAGES NOT READ (PDF PAGE {page})']),
  _row('45', ['PAGE-MARGIN-LINE'], 'CHECK', 24, ['REVIEW PDF P{page}']),
  _row('29', ['AIRPORT-WEATHER-MISSING'], 'CHECK', 25, ['NO WEATHER FOR {airport} IN THE BRIEFING', 'CHECK WITH DISPATCH']),
  _row('63', ['AIRPORT-NOTAMS-MISSING'], 'CHECK', 26, ['NO NOTAMS FOR {airport}', 'REVIEW OFP']),
  _row('46', ['AIRPORT-BLOCK-TWICE'], 'CHECK', 27, ['{airport} LISTED TWICE IN OFP']),
  _row('30', ['NOTAMS-NOT-CUT'], 'CHECK', 28, ['NOTAMS FOR {airport} NOT READ', 'REFER TO OFP']),
  _row('30b', ['NOTAMS-NOT-CUT'], 'CHECK', 28, ['NOTAMS FOR FIR {fir} NOT READ', 'REFER TO OFP']),
  _row('30c', ['NOTAMS-NOT-CUT'], 'CHECK', 28, ['COMPANY NOTAMS NOT READ', 'REFER TO OFP']),
  _row('47', ['FIR-NOTAMS-KEPT-TWICE'], 'CHECK', 29, ['{count} FIR NOTAM(S) PRINTED UNDER MORE THAN ONE FIR BLOCK, BUT NO FIR OF THE OFP WAS READ']),
  _row('31', ['WEATHER-LINES-UNPLACED'], 'CHECK', 30, ['WEATHER FOR {airport} NOT FULLY READ', 'REFER TO OFP']),
  _row('32', ['EWINS-MORE-THAN-ONE'], 'CHECK', 31, ['MORE THAN ONE E-WINS FORECAST FOR {airport}', 'CHECK WHICH APPLIES']),
  _row('33', ['CURFEW-UNCERTAIN'], 'CHECK', 32, ['CURFEW AT {airport} NOT CERTAIN, ALL WINDOWS SHOWN']),
  _row('34', ['CURFEW-UNREAD'], 'CHECK', 33, ['CURFEW AT {airport} NOT READ', 'READ THE COMPANY NOTAM ON THE OFP TAB']),
  _row('64', ['VA-PAGE-UNREAD'], 'CHECK', 34, ['VOLCANIC ASH PAGE NOT READ', 'READ THE VA PAGE ON THE OFP TAB']),
  _row('35', ['NAT-MESSAGE-UNREAD', 'NAT-NO-TRACKS', 'NAT-TRACK-UNREADABLE', 'NAT-WAYPOINT-UNREAD', 'NAT-TRACK-DUPLICATE', 'NAT-MULTI-MESSAGE'], 'CHECK', 35, ['NAT TRACK MESSAGE NOT FULLY READ', 'USE THE MESSAGE ON THE OFP TAB']),
  _row('36', ['NAT-VALIDITY-UNREADABLE'], 'CHECK', 36, ['REVIEW NAT MESSAGE IN OFP']),
  _row('48', ['NAT-OTHER-DIRECTION-ONLY'], 'CHECK', 37, ['ONLY THE {printed} NAT TRACK MESSAGE (TMI {tmi}); NONE FOR THIS {flight}BOUND FLIGHT']),
  _row('49', ['NAT-MESSAGE-TWICE'], 'CHECK', 38, ['NAT MESSAGE TMI {tmi} PRINTED {count} TIMES WITH THE SAME DIRECTION AND VALIDITY']),
  _row('37', ['MEL-LIST-UNREAD'], 'CHECK', 39, ['MEL/CDL ITEMS NOT FULLY READ', 'REVIEW OFP']),
  _row('50', ['MEL-NOTE-LAYOUT'], 'CHECK', 40, ['VERIFY {item}']),
  _row('38', ['PERMIT-LIST-UNREAD'], 'CHECK', 41, ['PERMIT LIST NOT FULLY READ', 'VERIFY ON THE OFP']),
  _row('39', ['CREW-LIST-UNREAD'], 'CHECK', 42, ['VERIFY OPERATING CREW COUNT']),
  _row('40', ['LANDING-EXPIRY-UNREAD'], 'CHECK', 43, ['VERIFY CREW TAKEOFF AND LANDING EXPIRY']),
  _row('41', ['PERFORMANCE-REPORT-INCOMPLETE'], 'CHECK', 44, ['TAKEOFF AND LANDING REPORT INCOMPLETE', 'VERIFY ON OFP']),
  _row('65', ['OTHER-REMARK'], 'CHECK', 45, ['OTHER REMARK IN THE OFP', 'SEE OFP REMARKS']),
  _row('2', ['EXEMPTION-ALTERNATE-NOT-STATED'], null, null, []),
  _row('3', ['PERMIT-MISSING'], null, null, []),
  _row('9', ['OFP-COPIES-DIFFER'], null, null, []),
  _row('42', ['WAKE-UNREAD'], null, null, []),
  _row('44', ['SPECIAL-QUALIFICATION-DIFFERS'], null, null, []),
  _row('51', ['NAT-RANDOM-ROUTE'], null, null, []),
  _row('52', ['NAT-REMARKS-DIRECTION'], null, null, []),
  _row('53', ['NAT-FILED-IGNORED'], null, null, []),
]);
// Q116: the Dispatch contact row of OFP Remarks reads one of these and nothing else.
var DISPATCH_CONTACT_TEXT = Object.freeze({
  REQUIRED:   'CONTACT DISPATCH',
  SUGGESTION: 'CONTACT DISPATCH WITH ANY QUESTIONS',
});

var GROUPS = ['ACTION', 'CHECK'];
var UNLISTED_ORDER = 999;                   // after every row of the table: a finding shown in its own words
// Q109: a flight that enters any one of these FIRs crosses the North Atlantic.
var NAT_FIRS = ['KZWY', 'LPPO', 'CZQX', 'EGGX', 'BIRD'];
var ROUTE_INSTRUCTION = /\b(?:MUST|AVOID|DO\s+NOT|SHALL)\b/i;
var STATION_ACTION    = /\b(?:REQUIRED|MUST|NOT\s+PERMITTED|NOT\s+APPROVED)\b/i;
var NOT_REQUIRED      = /\bNOT\s+REQUIRED\b/gi;

var _KEY_ROWS = (function () {              // key → its rows, in table order; no prototype, so any key is safe
  var m = Object.create(null);
  ALERT_TABLE.forEach(function (r) { r.keys.forEach(function (k) { (m[k] = m[k] || []).push(r); }); });
  return m;
})();
function _list(x) { return Array.isArray(x) ? x : []; }
function _obj(x) { return x && typeof x === 'object' ? x : {}; }

// The row of a finding: its key's, and where a key has more than one row, the one `about` points to.
function _variant(code, about) {
  var rows = typeof code === 'string' ? _KEY_ROWS[code] : null;
  if (!rows) return null;
  var id = code === 'PAGE-ONE-ITEM-UNREAD' ? (about.item === 'ALTERNATE TIME' ? '16b' : '16')
    : code === 'NOTAMS-NOT-CUT' ? ('airport' in about ? '30' : 'fir' in about ? '30b' : '30c')
    : rows[0].row;
  return rows.filter(function (r) { return r.row === id; })[0];
}
// The lines of a row with its values; null when a value is missing. A route that names no letter reads NONE (row 6).
function _fill(row, about) {
  var ok = true;
  var lines = row.lines.map(function (t) {
    return t.replace(/\{(\w+)\}/g, function (_, k) {
      var v = about[k];
      if (row.row === '6' && v === '') return 'NONE';
      if ((typeof v === 'string' && v.trim()) || (typeof v === 'number' && isFinite(v))) return String(v);
      ok = false;
      return '';
    });
  });
  return ok ? lines : null;
}

// Volcanic ash: at most one ACTION line, and the page that is not readable (rows 4, 5, 55, 64).
function _ashAlerts(ofp, raise) {
  var state = _obj(ofp.volcanicAsh).state;
  var remark = _list(ofp.ofpRemarks).some(function (r) { return r && typeof r.text === 'string' && remarkPolarity(r.text) === 'POSITIVE'; });
  var key = state === 'ADVISORY' ? (remark ? 'VA-ADVISORY-REMARK' : 'VA-ADVISORY-NO-REMARK') : remark ? 'VA-REMARK-ROUTING' : null;
  if (key) raise(key, {});
  if (state === 'UNREADABLE') raise('VA-PAGE-UNREAD', {});
  return key ? ['VA-ADVISORY-REMARK', 'VA-REMARK-ROUTING'] : [];
}

// NAT, from the facts of the contract, never from a message text (rows 6, 7, 48, 57, 58, 59; row 35 where the
// printed direction is not read). → the finding keys the facts have decided; the caller does not list those again.
function _natAlerts(ofp, raise) {
  var letters = _obj(ofp.filedNatTracks), o = _list(letters.ofp), f = _list(letters.fpl);
  var msgs = _list(ofp.natMessages).filter(Boolean), track = ofp.natTrack && typeof ofp.natTrack === 'object' ? ofp.natTrack : null;
  var has = function (code) { return _list(ofp.findings).some(function (x) { return x && x.code === code; }); };   // the chosen message only
  var dirs = msgs.map(function (m) { return m.direction || null; }).filter(function (d, i, a) { return a.indexOf(d) === i; });
  // no message for the flight's direction: certain only when every printed direction is read
  var noneForFlight = !!track && !!track.flightDir && msgs.length > 0 && dirs.indexOf(track.flightDir) < 0;
  var otherOnly = noneForFlight && dirs.indexOf(null) < 0;
  // track pages that give no message at all: "no track message" would be wrong; row 35 says it
  var noMessage = !msgs.length && !has('NAT-MESSAGE-UNREAD');
  var filed = f.length ? f[0] : o.length ? o[0] : null;

  if (filed) {
    if (o.concat(f).some(function (x) { return x !== filed; })) raise('NAT-FILED-DIFFERS', { ofp: o.join(' '), fpl: f.join(' ') });
    if (noMessage) raise('NAT-FILED-NO-MESSAGE', { filed: filed });
    else if (msgs.length && !track) raise('NAT-FILED-NOT-SHOWN', { filed: filed });
    else if (track) {
      var printed = _list(track.blocks).some(function (b) { return _list(b && b.tracks).some(function (t) { return t && t.id === filed; }); });
      var guess = has('NAT-NO-TRACKS') || has('NAT-TRACK-UNREADABLE');
      var chosen = msgs.filter(function (m) { return m.selected; })[0] || {};
      if ((otherOnly || !printed) && !guess) raise('NAT-FILED-NOT-IN-MESSAGE', { filed: filed, tmi: track.tmi || chosen.tmi || '?', direction: chosen.direction || '?' });
    }
    return ['NAT-FILED-DIFFERS', 'NAT-FILED-NOT-IN-MESSAGE', 'NAT-OTHER-DIRECTION-ONLY'];
  }
  if (noMessage && _list(ofp.routeFirs).some(function (x) { return NAT_FIRS.indexOf(x) >= 0; })) raise('NAT-NO-MESSAGE', {});
  if (otherOnly) raise('NAT-OTHER-DIRECTION-ONLY', { printed: dirs.join(' / '), tmi: msgs.map(function (m) { return m.tmi || '?'; }).join(', '), flight: track.flightDir });
  else if (noneForFlight) raise('NAT-MESSAGE-UNREAD', {});
  return noneForFlight ? ['NAT-OTHER-DIRECTION-ONLY'] : [];
}

// The lines that point to a remark or a contact (rows 54, 56, 60, 65). → the indexes of the row 65 records.
function _pointingAlerts(ofp, raise) {
  var other = [];
  if (_obj(ofp.dispatchContact).category === 'REQUIRED') raise('DISPATCH-CONTACT-REQUIRED', {});
  _list(ofp.ofpRemarks).forEach(function (r, i) {
    if (!r) return;
    if (r.category === 'other') other.push(i);
    if (r.category === 'route' && typeof r.text === 'string' && ROUTE_INSTRUCTION.test(r.text) && remarkPolarity(r.text) !== 'POSITIVE') raise('ROUTE-INSTRUCTION', {});
  });
  if (other.length) raise('OTHER-REMARK', {});
  [ofp.origIcao, ofp.destIcao].forEach(function (icao) {
    if (!icao) return;
    var hit = _list(_obj(_obj(ofp.airportData)[icao]).remarks).some(function (r) {
      return r && typeof r.text === 'string' && STATION_ACTION.test(r.text.replace(NOT_REQUIRED, ' '));
    });
    if (hit) raise('STATION-RESTRICTION', { airport: icao });
  });
  return other;
}

/**
 * evaluateAlerts(ofp, options?) → { alerts, otherRemarks }
 *
 * ofp     – the format parser's contract object (2.7). A missing fact reads as empty, a missing about as {}.
 *           Never changed.
 * options – findings: NAT findings of the track messages the parser did not choose; read like ofp.findings.
 * alerts  – the finished list, in display order: { code, group 'ACTION' | 'CHECK', order, lines [1 or 2 texts], about }.
 *           The lines hold values of the OFP: the display escapes them.
 * otherRemarks – the indexes in ofpRemarks of the records row 65 is about.
 * null / not an object → null.
 *
 * Nothing is lost: a WARN with no key, a key the table does not have, or a value its text needs missing is shown
 * last under CHECK in its own words. An INFO is shown only when the table lists its key.
 */
function evaluateAlerts(ofp, options) {
  if (!ofp || typeof ofp !== 'object') return null;
  var found = [];
  var add = function (row, code, lines, about, message) {
    var copy = {};
    Object.keys(about).forEach(function (k) { copy[k] = about[k]; });
    found.push({ at: row ? ALERT_TABLE.indexOf(row) : ALERT_TABLE.length, n: found.length,
      alert: { code: code, group: row ? row.group : 'CHECK', order: row ? row.order : UNLISTED_ORDER, lines: lines || [message], about: copy } });
  };
  var list = function (code, about, message) {
    var row = _variant(code, about);
    if (row && !row.group) return;                      // the Exec does not show it
    var lines = row ? _fill(row, about) : null;
    if (lines) add(row, code, lines, about);
    else if (message) add(null, code, null, about, message);
  };
  var decided = _ashAlerts(ofp, list).concat(_natAlerts(ofp, list));
  var other = _pointingAlerts(ofp, list);
  _list(ofp.findings).concat(_list(_obj(options).findings)).forEach(function (f) {
    if (!f || typeof f !== 'object') return;
    var code = typeof f.code === 'string' && f.code ? f.code : null;
    if (f.level === 'INFO' && !(code && _KEY_ROWS[code])) return;
    if (code && decided.indexOf(code) >= 0) return;
    list(code, _obj(f.about), String(f.message || code || ''));
  });

  // the table's order; one row for several airports: departure, destination, alternates, the rest; then as given
  var place = [ofp.origIcao, ofp.destIcao].concat(_list(ofp.altData).map(function (a) { return a && a.icao; }));
  var rank = function (x) {
    if (x.at === ALERT_TABLE.length) return 0;
    var i = x.alert.about.airport ? place.indexOf(x.alert.about.airport) : -1;
    return i < 0 ? place.length : i;
  };
  found.sort(function (a, b) { return a.at - b.at || rank(a) - rank(b) || a.n - b.n; });
  var seen = [];
  return {
    alerts: found.map(function (x) { return x.alert; }).filter(function (a) {
      var t = a.lines.join('\n');
      return seen.indexOf(t) < 0 && seen.push(t) > 0;
    }),
    otherRemarks: other,
  };
}

// The checks of the alert table for validateSchema(): every text in the one style, the rows in display order.
function _alertTableErrors(r, errors) {
  var text = function (t, where) {
    var bare = typeof t === 'string' ? t.replace(/\{\w+\}/g, '') : '';
    if (!bare.trim() || bare !== bare.toUpperCase() || /[{}<>]/.test(bare) || /\.\s*$/.test(t)) errors.push(where + ' text not in the alert style (capitals outside placeholders, no full stop): ' + t);
    if (/\b[ODQFEK]-?\d|\b(?:SME|TBD|DEF|TC|ADR)-|\bv?\d+\.\d+/i.test(bare)) errors.push(where + ' text carries an internal reference or a version: ' + t);
  };
  if (r.ALERT_TABLE && typeof r.ALERT_TABLE === 'object') {
    if (!Array.isArray(r.ALERT_TABLE) || !r.ALERT_TABLE.length || !Object.isFrozen(r.ALERT_TABLE)) errors.push('ALERT_TABLE must be a frozen list');
    var ids = [], last = [0, 0];
    _list(r.ALERT_TABLE).forEach(function (x) {
      var where = 'ALERT_TABLE row ' + (x && x.row);
      if (!x || !Object.isFrozen(x) || !Object.isFrozen(x.keys) || !Object.isFrozen(x.lines) || typeof x.row !== 'string' || ids.indexOf(x.row) >= 0) { errors.push(where + ' is not a frozen row with its own number'); return; }
      ids.push(x.row);
      if (!_list(x.keys).length || !x.keys.every(function (k) { return /^[A-Z]+(?:-[A-Z]+)+$/.test(k); })) errors.push(where + ' has no key in the form WORD-WORD');
      if (x.group === null) { if (x.order !== null || x.lines.length) errors.push(where + ' is not shown but has an order or a text'); last = [GROUPS.length, 0]; return; }
      var at = [GROUPS.indexOf(x.group), x.order];
      if (at[0] < 0 || !(at[1] > 0) || at[0] < last[0] || (at[0] === last[0] && at[1] < last[1])) errors.push(where + ' is out of the display order');
      last = at;
      if (x.lines.length < 1 || x.lines.length > 2) errors.push(where + ' must have one or two lines');
      x.lines.forEach(function (t) { text(t, where); });
    });
  }
  if (r.DISPATCH_CONTACT_TEXT && typeof r.DISPATCH_CONTACT_TEXT === 'object')
    ['REQUIRED', 'SUGGESTION'].forEach(function (k) { text(r.DISPATCH_CONTACT_TEXT[k], 'DISPATCH_CONTACT_TEXT.' + k); });
}

// ═══════════════════════════════════════════════════════════════
// § 8 · SCHEMA VALIDATION
// ═══════════════════════════════════════════════════════════════

var REQUIRED_EXPORTS = {
  RULESET_TYPE: 'string', RULESET_VERSION: 'string', SCHEMA_VERSION: 'number', RULESET_SOURCE: 'string',
  evaluateAdvisories: 'function', validateSchema: 'function', FINDING_CODES: 'object', VA_TERMS: 'object',
  VA_NEGATIVE_FORMS: 'object', RAIM_PASSED_FORMS: 'object', VA_WARN: 'object',
  evaluateAlerts: 'function', ALERT_TABLE: 'object', DISPATCH_CONTACT_TEXT: 'object',
};
// No parser and no app logic belongs to this module.
var FORBIDDEN_EXPORTS = ['parseFlightKeys', 'parseNavBlue', 'parseOFP', '_ofpRulesetParse', 'parseNatTrack'];

function validateSchema(ruleset) {
  var r = ruleset === undefined ? API : ruleset;
  var errors = [];
  if (!r || typeof r !== 'object') return { valid: false, errors: ['ruleset is not an object'] };
  Object.keys(REQUIRED_EXPORTS).forEach(function (k) {
    if (!(k in r)) errors.push('missing export: ' + k);
    else if (typeof r[k] !== REQUIRED_EXPORTS[k] || r[k] === null) errors.push(k + ' must be a ' + REQUIRED_EXPORTS[k]);
  });
  FORBIDDEN_EXPORTS.forEach(function (k) { if (k in r) errors.push(k + ' must not be exported'); });
  if (r.RULESET_TYPE !== 'advisory-rules') errors.push("RULESET_TYPE must be 'advisory-rules'");
  if (typeof r.RULESET_VERSION === 'string' && !/^\d+\.\d+\.\d+$/.test(r.RULESET_VERSION)) errors.push('RULESET_VERSION is not semver');
  var msgs = r.VA_WARN && typeof r.VA_WARN === 'object' ? Object.keys(r.VA_WARN).map(function (k) { return r.VA_WARN[k]; }) : [];
  msgs.forEach(function (m) {
    if (typeof m !== 'string' || m !== m.toUpperCase() || /\.$/.test(m) || m.indexOf('–') < 0) errors.push('VA_WARN text not in the alert style (capitals, en dash, no full stop): ' + m);
    if (/\b[OD]-?\d|\bSME-|\bv?\d+\.\d+\.\d+\b/.test(m)) errors.push('VA_WARN text carries an internal reference or a version: ' + m);
  });
  if (r.FINDING_CODES && typeof r.FINDING_CODES === 'object') {
    Object.keys(r.FINDING_CODES).forEach(function (k) { if (r.FINDING_CODES[k] !== 'WARN' && r.FINDING_CODES[k] !== 'INFO') errors.push('FINDING_CODES.' + k + ' must be WARN or INFO'); });
  }
  _alertTableErrors(r, errors);
  return { valid: errors.length === 0, errors: errors };
}

// ═══════════════════════════════════════════════════════════════
// EXPORTS
// ═══════════════════════════════════════════════════════════════

var API = {
  RULESET_TYPE: RULESET_TYPE, RULESET_VERSION: RULESET_VERSION, SCHEMA_VERSION: SCHEMA_VERSION, RULESET_SOURCE: RULESET_SOURCE,
  validateSchema: validateSchema,
  evaluateAdvisories: evaluateAdvisories,   // (ofp) → { volcanicAsh, raim, volcanicFir, openOfpRemarks, findings } | null
  remarkPolarity: remarkPolarity,           // (text) → 'POSITIVE' | 'NEGATIVE' | null
  namesVolcano: namesVolcano,               // (text, volcano) → boolean
  isRaimPassed: isRaimPassed,               // (text) → boolean
  vaTerms: vaTerms,                         // (text) → the VA terms it carries
  vaSigmetCount: vaSigmetCount,             // (hazard text) → the number of SIGMETs with a VA term
  FINDING_CODES: FINDING_CODES, VA_TERMS: VA_TERMS, VA_NEGATIVE_FORMS: VA_NEGATIVE_FORMS,
  RAIM_PASSED_FORMS: RAIM_PASSED_FORMS, VA_WARN: VA_WARN,
  // v1.1.0
  evaluateAlerts: evaluateAlerts,           // (ofp, { findings }?) → { alerts, otherRemarks } | null
  ALERT_TABLE: ALERT_TABLE,                 // the Exec's alert table, in display order, then the rows not shown
  DISPATCH_CONTACT_TEXT: DISPATCH_CONTACT_TEXT,   // the Dispatch contact row of OFP Remarks, by category
};
return API;
});
