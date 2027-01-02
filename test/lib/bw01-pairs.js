'use strict';
/**
 * test/lib/bw01-pairs.js — the two-facts test of BW01 PR 1 (TC-199-190, design § 8), shared by the files
 * test/rules/notam-bw01-pairs-<n>.test.js that run side by side.
 *
 * SYNTHETIC: every statement is made up (airport QZZQ, navaids ZQX / QXW / ZQQ / QZX / XQZ, SID QZAXO1A); no fixture text.
 *
 * The 56 statements: the 9 lists and 31 other sentences of TC-199-167, the 6 extra sentences of TC-199-169, its
 * 3 openings and the 7 parts of the wordings of F-183, F-184 and F-185. Every ordered pair (A, B) is joined by a
 * period, a comma and "AND", read at the departure, the destination and an alternate, in both formats, with GPS
 * filed and not filed. Expected: the lines of A alone and of B alone put together (one line per subject, runway and
 * state; the stronger colour wins; a NOTAM hidden only when both are hidden). A pair of two statements of another
 * kind (no BW01 subject) expects what v1.15.0 gives the joined text (design § 8, conflict 2: the hyphen of R2 read
 * as a space). Correction 9: a pair may be "not sure" only if one of its two statements is "not sure" alone.
 *
 * F-193 (correction before QA): 4 arrival sentences without a state word, each a separate sentence beside each of the
 * 56 statements in both orders and beside each other: 460 pairs, joined by a period only (inside one sentence the
 * reading does not change, D-TBD-BW-26). Expected as above; a sentence of another kind is a v1.15.0 subject.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const V15 = require(path.join(ROOT, 'rules', 'notam-rules', 'notam-rules-v1.15.0.js'));
const FILE = path.join(ROOT, 'rules', 'notam-rules-next', 'notam-rules-v1.16.0.js');

const LISTS = [
  'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27, VOR RWY 09.',
  'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 27. 2. VOR RWY 09.',
  'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z OR LOC Z RWY 27.',
  'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS OR LOC RWY 27.',
  'THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ILS RWY 27, VOR RWY 09.',
  'THE FOLLOWING CIRCLING PROCEDURES NOT AVAILABLE: VOR RWY 09.',
  'THE FOLLOWING CAT II PROCEDURES NOT AVAILABLE: ILS RWY 27.',
  'RNP Z RWY 27 SUSPENDED.',
  'IAC-1 (ILS Z RWY 27), IAC-2 (VOR Y RWY 09) PROCEDURES ARE SUSPENDED.'];
const SENTENCES = ['RWY 09/27 CLSD.', 'RWY 19/01 CLSD.', 'RWYS 02 AND 20 CLSD.', 'RUNWAY 09 CLOSED.', 'RWY 09L/27R CLSD.', 'RWY 02-CLSD.',
  'RWY 01 CLSD TO ALL TRAFFIC.', 'ILS RWY 01 U/S.', 'ILS 02 U/S.', 'LOC RWY 09 U/S.', 'GP RWY 09 U/S.', 'ILS RWY 09 CAT II/III NOT AVBL.',
  'ZQX VOR U/S.', 'QXW NDB U/S.', 'ZQQ DME U/S.', 'QZX VORTAC U/S.', 'XQZ VOR/DME ON TEST, DO NOT USE.', 'GPS UNRELIABLE.', 'PAPI RWY 09 U/S.',
  'RWY 09 EDGE LGT U/S.', 'APCH LGT RWY 01 U/S.', 'RWY 09 THR DISPLACED 300M.', 'RWY 09 TORA 2500M.', 'RWY 02 LDA 2400M.', 'FUEL NOT AVBL.',
  'JET A1 NOT AVBL.', 'AD CLSD.', 'TWY A CLSD.', 'RFFS CAT REDUCED TO CAT 6.', 'TWR CLSD.', 'ATIS U/S.'];
const EXTRA = ['ILS RWY 27 DOWNGRADED TO CAT I.', 'ILS RWY 27 CAT II/III NOT AVBL.', 'RNP RWY 27 NOT AVBL.', 'RFFS CAT 5.',
  'RWY 27 BRAKING ACTION POOR.', 'RWY 27 PAPI U/S.'];
const OPENINGS = ['SID QZAXO1A NOT AVBL.', 'SID QZAXO1A NOT AVBL DUE TO ZQX VOR U/S.', 'TAKEOFF MINIMUMS RWY 27 CHANGED.'];
const PARTS = ['THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ILS Y RWY 27.',
  'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Y RWY 27, RNP Z RWY 27.',
  'ILS RWY 27 DME U/S.', 'ILS OR LOC RWY 27 MISSED APPROACH CHANGED.', 'ILS RWY 27 GP U/S.', 'LIGHTS RWY 27 U/S.', 'RWY 27 TORA REDUCED TO 2500M.'];
// F-193 (correction before QA): arrival sentences without a state word; none is about a departure, so none joins one
const STATEMENTS = Object.freeze([...LISTS, ...SENTENCES, ...EXTRA, ...OPENINGS, ...PARTS]);
// F-193: arrival sentences without a state word (all of another kind: no BW01 fact; the last names an approach
// and gives the line v1.15.0 gives it, PROC CHANGE)
const ARRIVAL = Object.freeze(['NO LANDINGS 2300-0500.', 'LANDING RWY 09 ONLY.', 'PPR FOR ALL ARRIVALS.', 'ILS RWY 27 DA 350FT.']);

// the statements of another kind: no BW01 subject (closed runway or airport, lights, declared distances, services)
const OTHER_KIND = new Set(['RWY 09/27 CLSD.', 'RWY 19/01 CLSD.', 'RWYS 02 AND 20 CLSD.', 'RUNWAY 09 CLOSED.', 'RWY 09L/27R CLSD.',
  'RWY 02-CLSD.', 'RWY 01 CLSD TO ALL TRAFFIC.', 'PAPI RWY 09 U/S.', 'RWY 09 EDGE LGT U/S.', 'APCH LGT RWY 01 U/S.',
  'RWY 09 THR DISPLACED 300M.', 'RWY 09 TORA 2500M.', 'RWY 02 LDA 2400M.', 'FUEL NOT AVBL.', 'JET A1 NOT AVBL.', 'AD CLSD.', 'TWY A CLSD.',
  'RFFS CAT REDUCED TO CAT 6.', 'TWR CLSD.', 'ATIS U/S.', 'RFFS CAT 5.', 'RWY 27 BRAKING ACTION POOR.', 'RWY 27 PAPI U/S.',
  'LIGHTS RWY 27 U/S.', 'RWY 27 TORA REDUCED TO 2500M.',
  'NO LANDINGS 2300-0500.', 'LANDING RWY 09 ONLY.', 'PPR FOR ALL ARRIVALS.', 'ILS RWY 27 DA 350FT.']);

// Correction 9: the pairs allowed "not sure", by wording (none: no statement is "not sure" alone)
const ALLOWED_NOT_SURE = Object.freeze([]);

const JOINS = ['. ', ', ', ' AND '];
const ROLES = ['ORIG', 'DEST', 'ALT'];
const notice = (b, fk) => fk ? 'QZZQ Z9876/34 2034-May-10 02:00 - 2034-May-15 09:00\nCREATED:2034-May-09 01:00 FL: SFC - UNL\n' + b
  : '- QZZQ Z9876/34 10MAY0200-15MAY0900\n' + b;
const lines = out => {
  const res = [];
  for (const i of out.issues) {
    if (!i.notamRaw) continue;
    if (!i.rows.length) { res.push('HIDDEN'); continue; }
    for (const r of i.rows) res.push(`${r.level}${r.followsWeather ? '*' : ''}|${r.rwy || r.category || 'GENERAL'}|${r.label}`);
  }
  return res;
};
const evalLines = (mod, body, role, fk, gps) => lines(mod.evalNotams([notice(body, fk)], role, 690, null, '2034-05-11', 420, undefined, gps));
const strength = x => x.startsWith('red*') ? 2 : x.startsWith('red') ? 3 : x.startsWith('yellow') ? 1 : 0;
const key = x => x.replace(/^[a-z]+\*?\|/, '');
function together(a, b) {
  const m = new Map();
  for (const x of [...a, ...b]) {
    if (x === 'HIDDEN') continue;
    const k = key(x);
    if (!m.has(k) || strength(x) > strength(m.get(k))) m.set(k, x);
  }
  if (!m.size && (a.includes('HIDDEN') || b.includes('HIDDEN'))) return ['HIDDEN'];
  return [...m.values()].sort();
}

// The module as the test reads it: its evalNotams, and its _bwRead to see "not sure" (design § 4: the reader keeps
// the v1.15.0 lines of the whole NOTAM), reached by the function's name in the source. broken: a copy of the reader
// broken on purpose, where only the first fact of a NOTAM gives a line (the negative: the check can fail).
const CUT = 'const lines = _bwLines(facts, role, gpsFiled, departure, alone);';
// broken: true, only the first fact of a NOTAM gives a line; 'joins', a sentence with no state joins the statement
// beside it whatever it is about (the reader at e1c21c1, F-193)
const JOIN = 'const _bwAbout = (s, n) => ';
function load(broken) {
  let src = require('fs').readFileSync(FILE, 'utf8');
  if (!src.includes(CUT) || !src.includes(JOIN) || !src.includes('const API = {')) throw new Error('the reader could not be read');
  src = src.replace('const API = {', 'const API = { _bwRead, _bwNormalize,');
  if (broken === true) src = src.replace(CUT, CUT.replace('(facts,', '(facts.slice(0, 1),'));
  if (broken === 'joins') src = src.replace(JOIN, JOIN + 'true || ').replace('(!_bwSays(x.m) || _bwAboutDeparture(x.m))', 'true');
  const m = { exports: {} };
  new Function('module', 'exports', 'require', src)(m, m.exports, require);
  return { evalNotams: broken ? m.exports.evalNotams : require(FILE).evalNotams, api: m.exports };
}
function notSure(mod, body) {
  const nu = mod.api._bwNormalize(notice(body, false));
  return ROLES.some(role => !!mod.api._bwRead(nu, nu, role, '', true, () => null, true, false).notSure);
}

// Run the pairs of one part (part of parts, by the index of the ordered pair). Returns counts and the failures.
function run(part, parts, mod = load(false)) {
  const alone = new Map();
  const get = (s, role, fk, gps) => {
    const k = [s, role, fk, gps].join('|');
    if (!alone.has(k)) alone.set(k, evalLines(mod, s, role, fk, gps));
    return alone.get(k);
  };
  const notSureAlone = new Set([...STATEMENTS, ...ARRIVAL].filter(s => notSure(mod, s)));
  let evaluations = 0, pairs = 0, arrivalPairs = 0, idx = 0, notSurePairs = 0;
  const fails = [];
  const tasks = [];
  for (const a of STATEMENTS) for (const b of STATEMENTS) if (a !== b) tasks.push([a, b, JOINS]);
  for (const a of ARRIVAL) {
    for (const s of STATEMENTS) tasks.push([a, s, ['. ']], [s, a, ['. ']]);
    for (const b of ARRIVAL) if (a !== b) tasks.push([a, b, ['. ']]);
  }
  for (const [a, b, joins] of tasks) {
    if (idx++ % parts !== part) continue;
    if (joins === JOINS) pairs++; else arrivalPairs++;
    const other = OTHER_KIND.has(a) && OTHER_KIND.has(b);
    for (const j of joins) {
      const body = a.replace(/\.$/, '') + j + b;
      if (notSure(mod, body)) {
        notSurePairs++;
        if (!notSureAlone.has(a) && !notSureAlone.has(b) && !ALLOWED_NOT_SURE.includes(body)) fails.push({ body, cause: 'not sure (correction 9)' });
      }
      for (const role of ROLES) for (const fk of [false, true]) for (const gps of [true, false]) {
        evaluations++;
        const got = evalLines(mod, body, role, fk, gps).sort();
        const want = other ? evalLines(V15, body.replace(/([A-Z0-9)\]])-(?=(?:U\/S|CLSD)\b)/g, '$1 '), role, fk, gps).sort()
          : together(get(a, role, fk, gps), get(b, role, fk, gps));
        if (got.join('\n') !== want.join('\n')) fails.push({ body, role, fk, gps, cause: other ? 'another kind: not as v1.15.0' : 'not the lines of each alone', got, want });
      }
    }
  }
  return { pairs, arrivalPairs, evaluations, notSurePairs, fails };
}

module.exports = { STATEMENTS, ARRIVAL, OTHER_KIND, ALLOWED_NOT_SURE, JOINS, ROLES, run, load, evalLines };
