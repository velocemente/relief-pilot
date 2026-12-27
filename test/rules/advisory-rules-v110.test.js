'use strict';
/**
 * Tests for rules/advisory-rules v1.1.0 (item 5 PR 2, the OFP Alerts list; Exec E-27 and the Exec's alert table v1.1,
 * whose copy is §7.2 of the SPEC). Built into index.html by item 5 PR 3: moved from rules/advisory-rules-next (bytes
 * unchanged). Compared with v1.0.0 (frozen copy test/oracle/advisory-rules-v1.0.0.js). The tests of evaluateAdvisories() itself are TC-181.
 *
 *   TC-199-091  identity: v1.1.0, key advisory-rules (file, SHA-256); v1.0.0 frozen; built in once; static purity
 *   TC-199-092  validateSchema: valid, the table frozen; negatives
 *   TC-199-093  the module's table = the SPEC's; every key of the parser and the NAT rules has a row; negatives
 *   TC-199-094  SYNTHETIC every row: its finding → its lines, group, order; every "Not shown" key → nothing
 *   TC-199-095  SYNTHETIC nothing is lost (E-27 condition 3)     TC-199-096  SYNTHETIC order and repeats
 *   TC-199-097  SYNTHETIC volcanic ash                           TC-199-098  SYNTHETIC NAT, filed on a track
 *   TC-199-099  SYNTHETIC NAT, no letter filed                   TC-199-100  SYNTHETIC NAT, a message not readable
 *   TC-199-101  SYNTHETIC Dispatch, route instruction, station restriction, other remark
 *   TC-199-102  NavBlue: no alert on the 30 stored results; missing facts; not an object
 *   TC-199-103  the 26: 12 lines on 8 packages, by label and row
 *   TC-199-104  evaluateAdvisories() and the v1.0.0 exports = v1.0.0; the input is never changed
 *   TC-199-105  SYNTHETIC end to end: made-up track messages through the real parser and NAT rules
 *   TC-199-106  fixtures missing → the fixture tests FAIL (never skip)
 *
 * SYNTHETIC cases use made-up identifiers (D87). The fixtures are read, never copied, and cited by label only.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');
const { findFixtures, readManifest } = require('../lib/app-path');
const { MODULES } = require('../../build/build');
const { checkRules } = require('../../build/check-rules');
const { NOT_BUILT_IN } = require('../lib/not-built-in');
const S5 = require('../lib/fk-synth');

const ROOT     = path.resolve(__dirname, '..', '..');
const RULES    = path.join(ROOT, 'rules');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(RULES, 'manifest.json'), 'utf8'));
const req      = k => require(path.join(RULES, MANIFEST[k].file));
const KEY      = 'advisory-rules';
const FILE     = path.join(RULES, MANIFEST[KEY].file);
const SRC      = fs.readFileSync(FILE, 'utf8');
const adv      = require(FILE);                    // v1.1.0
const OLD_FILE = path.join(ROOT, 'test', 'oracle', 'advisory-rules-v1.0.0.js');
const v100     = require(OLD_FILE);                // v1.0.0, frozen
const fk       = req('ofp-flightkeys');            // v1.3.0, contract 2.7
const nat      = req('nat-rules');
const OPTS     = { icaoFpl: req('icao-fpl'), aircraftProfile: req('aircraft-profile'), notamRules: req('notam-rules'), parseNatTrack: nat.parseNatTrack };
const sha      = s => crypto.createHash('sha256').update(s).digest('hex');

// The table as the SPEC prints it (§7.2): the Exec's texts with his own <…> placeholders.
const SPEC  = fs.readFileSync(path.join(RULES, 'advisory-rules', 'SPEC-AdvisoryRules-UPD-20261226-v1.1.0.md'), 'utf8');
const ticks = s => [...s.matchAll(/`([^`]+)`/g)].map(m => m[1]);
const ROWS  = SPEC.slice(SPEC.indexOf('### 7.2'), SPEC.indexOf('### 7.3')).split('\n').filter(l => /^\| \d+[a-z]? \|/.test(l)).map(l => {
  const [row, code, group, order, , line1, line2, values] = l.slice(2, -2).split(' | ');
  return { row, keys: ticks(code), group: group === 'Not shown' ? null : group, order: order === '—' ? null : +order, lines: [...ticks(line1), ...ticks(line2)], values: ticks(values) };
});
const byRow  = Object.fromEntries(ROWS.map(r => [r.row, r]));
const FILL   = /<[^>]+>/g;
const named  = r => { let i = 0; return r.lines.map(t => t.replace(FILL, () => `{${r.values[i++]}}`)); };          // his text, our names
const filled = (row, ...vals) => { let i = 0; return byRow[row].lines.map(t => t.replace(FILL, () => vals[i++])); };   // his text, values in
const alert  = (row, about = {}, code = byRow[row].keys[0]) => ({ code, group: byRow[row].group, order: byRow[row].order, lines: filled(row, ...byRow[row].values.map(k => (about[k] === '' ? 'NONE' : about[k]))), about });

const run   = (ofp, findings) => adv.evaluateAlerts(ofp, findings && { findings }).alerts;
const W     = (code, about, message = `SYNTHETIC ${code}`) => ({ level: 'WARN', field: 'x', message, ...(code ? { code } : {}), ...(about ? { about } : {}) });
const lines = list => list.map(a => a.lines.join(' / '));
const rowsOf = list => list.map(a => (ROWS.find(r => r.group && r.keys.includes(a.code)) || {}).row || null);

// ══ TC-199-091 … 093 module and table ═══════════════════════════════════════════════════════════════

test('TC-199-091 identity: v1.1.0 under advisory-rules (was advisory-rules-next; file, SHA-256); v1.0.0 frozen; built in once; no window, DOM, storage, clock or network', () => {
  assert.deepEqual([adv.RULESET_TYPE, adv.RULESET_VERSION, adv.SCHEMA_VERSION], ['advisory-rules', '1.1.0', 1]);
  const e = MANIFEST[KEY];
  assert.deepEqual([e.version, e.file], ['1.1.0', 'advisory-rules/advisory-rules-v1.1.0.js']);
  assert.equal(sha(fs.readFileSync(FILE)), e.sha256, 'the module file = the manifest SHA-256');
  assert.equal(e.sha256, 'bf6b11ed65c9600e2d4f0ded8614dd2c7944bb17ad60efc50e38268c415ecef2', 'the bytes of the module PR = the Drive master, moved unchanged');
  assert.ok(!NOT_BUILT_IN.includes('advisory-rules-next') && !fs.existsSync(path.join(RULES, 'advisory-rules-next')), 'no longer declared, no *-next folder (D96)');
  assert.equal(checkRules(ROOT).ok, true);
  const old = fs.readFileSync(OLD_FILE, 'utf8'), html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.deepEqual([v100.RULESET_VERSION, sha(old)], ['1.0.0', '8373fb54866a19fbedd7f0547d237046987146e24f9e821cb03863a7f523ebff'], 'v1.0.0 byte for byte');
  assert.equal(html.split(SRC).length, 2, 'index.html carries v1.1.0 once, byte for byte');
  assert.ok(!html.includes(old), 'v1.0.0 is not in index.html');
  assert.equal(MODULES.filter(m => m && /-next$/.test(m.rule)).length, 0, 'build/build.js builds no -next module');
  const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  for (const re of [/\bwindow\b/, /\bdocument\b/, /localStorage|sessionStorage|indexedDB/, /\bDate\b/, /\bfetch\b|XMLHttpRequest|WebSocket/, /\brequire\(/, /['"](?:flightkeys|navblue)['"]/i, /\.format\b/]) assert.doesNotMatch(code, re);
});

test('TC-199-092 validateSchema: valid; the table is frozen through; a text, a row or an order that breaks the style is refused', () => {
  assert.deepEqual(adv.validateSchema(), { valid: true, errors: [] });
  assert.ok(Object.isFrozen(adv.ALERT_TABLE) && Object.isFrozen(adv.DISPATCH_CONTACT_TEXT));
  for (const r of adv.ALERT_TABLE) assert.ok(Object.isFrozen(r) && Object.isFrozen(r.keys) && Object.isFrozen(r.lines), r.row);
  const row  = o => Object.freeze({ row: 'x', keys: Object.freeze(['TEST-KEY']), group: 'ACTION', order: 1, lines: Object.freeze(['TEXT FOR {airport}']), ...o });
  const errs = (...rs) => adv.validateSchema({ ...adv, ALERT_TABLE: Object.freeze(rs) }).errors;
  assert.deepEqual(errs(row()), [], 'positive control');
  const L = (...t) => ({ lines: Object.freeze(t) });
  for (const [o, re] of [[L('Text for {airport}'), /alert style/], [L('CHECK THE OFP.'), /alert style/], [L('OK', 'AT <airport>'), /alert style/], [L('{airport}'), /alert style/],
    [L('CHECK THE OFP (O-177)'), /internal reference/], [L('CHECK THE OFP Q109'), /internal reference/], [L('SEE O-TBD-5-2'), /internal reference/], [L('RULES 1.1.0 FAILED'), /version/],
    [L(), /one or two lines/], [L('A B', 'C D', 'E F'), /one or two lines/], [{ group: 'OTHER' }, /display order/], [{ order: 0 }, /display order/],
    [{ keys: Object.freeze([]) }, /no key/], [{ group: null, order: null }, /not shown but has/], [{ lines: ['OK TEXT'] }, /frozen row/]])
    assert.ok(errs(row(o)).some(e => re.test(e)), JSON.stringify(o));
  assert.ok(errs(row(), row()).some(e => /its own number/.test(e)), 'a row number twice');
  assert.ok(errs(row({ order: 2 }), row({ row: 'y' })).some(e => /display order/.test(e)), 'out of order');
  assert.equal(adv.validateSchema({ ...adv, ALERT_TABLE: [row()] }).valid, false, 'a table that is not frozen');
  assert.equal(adv.validateSchema({ ...adv, DISPATCH_CONTACT_TEXT: { REQUIRED: 'Contact Dispatch', SUGGESTION: 'X' } }).valid, false);
  for (const k of ['evaluateAlerts', 'ALERT_TABLE', 'DISPATCH_CONTACT_TEXT']) assert.equal(adv.validateSchema({ ...adv, [k]: undefined }).valid, false, k);
});

test('TC-199-093 the module\'s table = the SPEC\'s, text by text; every key of ofp-flightkeys v1.3.0 and nat-rules v1.2.0 has a row; a later key fails', () => {
  assert.deepEqual([ROWS.length, ROWS.filter(r => r.group).length, ROWS.filter(r => !r.group).length], [68, 60, 8]);
  assert.deepEqual(adv.ALERT_TABLE.map(r => ({ ...r })), ROWS.map(({ values, ...r }) => ({ ...r, lines: named({ ...r, values }) })));
  for (const r of ROWS) assert.equal((r.lines.join('').match(FILL) || []).length, r.values.length, `row ${r.row}: one value per placeholder`);
  const keys = new Set(ROWS.flatMap(r => r.keys));
  const without = codes => Object.keys(codes).filter(k => !keys.has(k));
  assert.deepEqual([without(fk.FINDING_CODES), without(nat.FINDING_CODES), without(adv.FINDING_CODES)], [[], [], []]);
  assert.deepEqual([Object.keys(fk.FINDING_CODES).length, Object.keys(nat.FINDING_CODES).length], [49, 10]);
  assert.deepEqual(without({ ...fk.FINDING_CODES, 'LATER-KEY': 'WARN' }), ['LATER-KEY'], 'NEGATIVE: a later key without a row is caught');
});

// ══ SYNTHETIC (D87: made-up identifiers) ════════════════════════════════════════════════════════════

// A value for every placeholder, and for the rows that share a key the about that points to them.
const VALUE = { airport: 'KAAA', fir: 'KXXX', row: 'BLOCK', etp: 'ETP1', page: 7, count: 2, tmi: '101', printed: 'WEST', flight: 'EAST', ofp: 'A', fpl: 'B', filed: 'A', direction: 'EAST', item: 'EXIT' };
const ABOUT = { 16: { item: 'DEPARTURE' }, '16b': { item: 'ALTERNATE TIME', airport: 'KAAA' }, '30c': {} };

test('TC-199-094 SYNTHETIC every row: its finding gives its exact lines, group and order; every "Not shown" key gives nothing', () => {
  let shown = 0;
  for (const r of ROWS) for (const code of r.keys) {
    const about = ABOUT[r.row] || Object.fromEntries(r.values.map(k => [k, VALUE[k]]));
    const got = run({ findings: [W(code, about)] });
    if (!r.group) { assert.deepEqual(got, [], `row ${r.row} ${code}: not shown`); continue; }
    assert.deepEqual(got, [{ code, group: r.group, order: r.order, lines: filled(r.row, ...r.values.map(k => String(about[k]))), about }], `row ${r.row} ${code}`);
    shown++;
  }
  assert.equal(shown, 65, 'every row and every key of row 35');
  // the texts once more in full, for a row of each shape
  assert.deepEqual(run({ findings: [W('PAGE-ONE-ITEM-UNREAD', { item: 'ALTERNATE' })] })[0].lines, ['ALTERNATE NOT READ', 'CHECK OFP PAGE 1']);
  assert.deepEqual(run({ findings: [W('NAT-OTHER-DIRECTION-ONLY', { printed: 'WEST', tmi: '101', flight: 'EAST' })] })[0].lines, ['ONLY THE WEST NAT TRACK MESSAGE (TMI 101); NONE FOR THIS EASTBOUND FLIGHT']);
  assert.deepEqual(run({ findings: [W('NAT-FILED-DIFFERS', { ofp: '', fpl: 'A B' })] })[0].lines, ['FILED NAT TRACK DIFFERS: OFP ROUTE NONE, FLIGHT PLAN A B']);
});

test('TC-199-095 SYNTHETIC nothing is lost: a WARN with no key, an unlisted key or a missing value is last under CHECK in its own words; an INFO only when listed', () => {
  const own = (code, message, about = {}) => ({ code, group: 'CHECK', order: 999, lines: [message], about });
  const odd = [W(null, null, 'No key at all.'), W('LATER-KEY', { airport: 'KAAA' }, 'a later key'), W('constructor', {}, 'an odd key'),
    W('FUEL-ROW-UNREAD', {}, 'which row?'), W('CURFEW-UNREAD', { airport: '' }, 'which airport?'), W('NOTAMS-NOT-CUT', { airport: null }, 'which block?'), W('CAT-REMARK-UNREAD', undefined, 'no about')];
  assert.deepEqual(run({ findings: [...odd, W('PERFORMANCE-REPORT-INCOMPLETE')], ofpRemarks: [{ category: 'other', text: 'X' }] }),
    [alert('41'), alert('65'), own(null, 'No key at all.'), own('LATER-KEY', 'a later key', { airport: 'KAAA' }), own('constructor', 'an odd key'),
      own('FUEL-ROW-UNREAD', 'which row?'), own('CURFEW-UNREAD', 'which airport?', { airport: '' }), own('NOTAMS-NOT-CUT', 'which block?', { airport: null }), own('CAT-REMARK-UNREAD', 'no about')]);
  // a rule row never hides the finding when the facts are not in the result
  assert.deepEqual(run({ findings: [W('NAT-FILED-NOT-IN-MESSAGE', undefined, 'as the NAT rules say it')] }), [own('NAT-FILED-NOT-IN-MESSAGE', 'as the NAT rules say it')]);
  // INFO: shown when the table lists its key; NEGATIVE: no key, an unlisted key, a key that is not shown
  const I = (code, message = 'info') => ({ level: 'INFO', field: 'x', message, ...(code ? { code } : {}) });
  assert.deepEqual(run({ findings: [I(null), I('LATER-KEY'), I('NAT-RANDOM-ROUTE'), I('NAT-REMARKS-DIRECTION'), I('NAT-FILED-IGNORED'), I('NAT-VALIDITY-UNREADABLE')] }), [alert('36')]);
});

test('TC-199-096 SYNTHETIC order: group, table, then departure, destination, alternates, the rest as given; the same lines once', () => {
  const at = icao => W('AIRPORT-NOTAMS-MISSING', { airport: icao });
  const ofp = { origIcao: 'KAAA', destIcao: 'KBBB', altData: [{ icao: 'KCCC' }, { icao: 'KDDD' }], findings: ['KZZZ', 'KDDD', 'KYYY', 'KCCC', 'KBBB', 'KAAA'].map(at) };
  assert.deepEqual(run(ofp).map(a => a.about.airport), ['KAAA', 'KBBB', 'KCCC', 'KDDD', 'KZZZ', 'KYYY']);
  const mixed = [W('LATER-KEY'), at('KBBB'), W('NOTAMS-NOT-CUT', {}), W('NOTAMS-NOT-CUT', { fir: 'KXXX' }), W('NOTAMS-NOT-CUT', { airport: 'KBBB' }), W('NOTAMS-NOT-CUT', { airport: 'KAAA' }), W('OFP-PAGES-UNREAD'), W('TKOF-ALTERNATE-MISSING')];
  assert.deepEqual(run({ ...ofp, findings: mixed }).map(a => [a.group, a.order, a.about.airport || a.about.fir || '']),
    [['ACTION', 1, ''], ['CHECK', 1, ''], ['CHECK', 26, 'KBBB'], ['CHECK', 28, 'KAAA'], ['CHECK', 28, 'KBBB'], ['CHECK', 28, 'KXXX'], ['CHECK', 28, ''], ['CHECK', 999, '']]);
  assert.deepEqual(rowsOf(run({ findings: [W('NAT-NO-TRACKS'), W('NAT-MESSAGE-UNREAD'), at('KAAA'), at('KAAA'), at('KBBB'), W(null, null, 'same'), W('LATER-KEY', {}, 'same')] })), ['63', '63', '35', null], 'the same lines once; another airport is another line');
});

const RMK  = (text, category = 'route') => ({ text, category });
const VA   = state => ({ volcanicAsh: { page: 9, state, text: '', advisories: state === 'ADVISORY' ? [{ volcano: 'TESTVOLCANO', vaac: 'X', number: '1' }] : [] } });
const POS  = RMK('ROUTED NORTH TO AVOID POTENTIAL VA FROM TESTVOLCANO'), NEG = RMK('NO VA ACTIVITY AFFECTING FLIGHT');

test('TC-199-097 SYNTHETIC volcanic ash: at most one ACTION line; a page that is not readable is told as well', () => {
  const OTHER = RMK('ROUTED NORTH TO AVOID VA FROM OTHERPEAK'), NONAME = RMK('VOLCANIC ASH REPORTED', 'pcf');
  for (const [page, remarks, want] of [
    ['ADVISORY', [POS], ['4']], ['ADVISORY', [OTHER], ['4']], ['ADVISORY', [NONAME], ['4']], ['ADVISORY', [POS, OTHER, NEG], ['4']],
    ['ADVISORY', [], ['55']], ['ADVISORY', [NEG], ['55']],
    ['NONE', [POS], ['5']], [null, [POS, OTHER], ['5']], ['NONE', [NONAME], ['5']],
    ['NONE', [], []], ['NONE', [NEG], []], [null, [], []], [null, [NEG], []],
    ['UNREADABLE', [POS], ['5', '64']], ['UNREADABLE', [], ['64']], ['UNREADABLE', [NEG], ['64']]]) {
    const ofp = { ...(page ? VA(page) : { volcanicAsh: null }), ofpRemarks: remarks };
    const tag = `${page}, ${remarks.map(r => r.text).join(' + ') || 'no remark'}`;
    assert.deepEqual(run(ofp), want.map(r => alert(r)), tag);
    // the findings of evaluateAdvisories() in the same list (as the app joins them) change nothing
    assert.deepEqual(run({ ...ofp, findings: adv.evaluateAdvisories(ofp).findings }), want.map(r => alert(r)), `${tag}, joined`);
  }
});

// NAT facts by hand: d = the messages' directions, the first selected; letters = the tracks read in it.
const natOfp = ({ ofp = [], fpl = [], d = [], letters = ['A', 'B'], flightDir = 'EAST', firs = [], track = true, findings = [] }) => ({
  filedNatTracks: { ofp, fpl }, routeFirs: firs, findings,
  natMessages: d.map((direction, i) => ({ tmi: String(101 + i), direction, selected: i === 0 })),
  natTrack: d.length && track ? { tmi: '101', flightDir, blocks: letters.length ? [{ dir: d[0], tracks: letters.map(id => ({ id })) }] : [] } : null });
const F   = f => ({ filed: f });
const F7  = (f, direction = 'EAST', tmi = '101') => alert('7', { filed: f, tmi, direction });
const P48 = W('NAT-OTHER-DIRECTION-ONLY', { printed: 'WEST', tmi: '101', flight: 'EAST' }), UNREAD = W('NAT-MESSAGE-UNREAD', {});

test('TC-199-098 SYNTHETIC NAT, filed on a track: rows 6, 7, 57, 58, each with its negative; never row 48 or 59', () => {
  const both = { ofp: ['A'], fpl: ['A'] }, atl = ['KXXX', 'CZQX', 'EGGX'];
  assert.deepEqual(run(natOfp({ ...both, d: ['EAST'], firs: atl })), [], 'NEGATIVE: filed, and in the message for its direction');
  assert.deepEqual(run(natOfp({ ofp: ['A'], d: ['EAST', 'WEST'] })), [], 'NEGATIVE: named by one route only');
  // 7: not in the chosen message; only the other direction's message, whatever letters it prints
  assert.deepEqual(run(natOfp({ ofp: ['Z'], fpl: ['Z'], d: ['EAST'], findings: [W('NAT-FILED-NOT-IN-MESSAGE')] })), [F7('Z')]);
  for (const f of ['A', 'Z']) assert.deepEqual(run(natOfp({ fpl: [f], d: ['WEST'], firs: atl, findings: [P48] })), [F7(f, 'WEST')], f);
  assert.deepEqual(F7('Z').lines, ['FILED NAT Z NOT IN TRACK MESSAGE TMI 101 (EAST)']);
  // 57: no track message; the FIRs do not matter
  for (const firs of [[], atl]) assert.deepEqual(run(natOfp({ ...both, firs })), [alert('57', F('A'))]);
  // 58: messages, no natTrack
  assert.deepEqual(run(natOfp({ ...both, d: ['EAST'], track: false, firs: atl })), [alert('58', F('A'))]);
  // 6: with the row that applies as well; the flight plan's letter is <x>, else the OFP route's
  const six = (ofp, fpl) => alert('6', { ofp, fpl });
  assert.deepEqual(run(natOfp({ ofp: ['A'], fpl: ['B'], d: ['EAST'], findings: [W('NAT-FILED-DIFFERS', { ofp: 'A', fpl: 'B' })] })), [six('A', 'B')]);
  assert.deepEqual(run(natOfp({ ofp: ['A'], fpl: ['Z'], d: ['EAST'] })), [six('A', 'Z'), F7('Z')]);
  assert.deepEqual(run(natOfp({ ofp: ['A'], fpl: ['B'] })), [six('A', 'B'), alert('57', F('B'))], 'no track message in the package');
  assert.deepEqual(run(natOfp({ ofp: ['A', 'B'], d: ['EAST'] })), [six('A B', '')], 'two in one route; the other reads NONE');
  assert.deepEqual(run(natOfp({ ofp: ['A', 'B'], fpl: ['A', 'B'], d: ['EAST'] })), [six('A B', 'A B')]);
});

test('TC-199-099 SYNTHETIC NAT, no letter filed: row 59 with any one of the five FIRs and no message; row 48; else nothing', () => {
  for (const f of ['KZWY', 'LPPO', 'CZQX', 'EGGX', 'BIRD']) {
    assert.deepEqual(run(natOfp({ firs: ['KXXX', f] })), [alert('59')], f);
    assert.deepEqual(run(natOfp({ firs: ['KXXX', f], d: ['EAST'] })), [], `NEGATIVE: ${f}, a message for its direction`);
  }
  for (const firs of [[], ['KXXX', 'CZQM', 'EGTT', 'EGPX']]) assert.deepEqual(run(natOfp({ firs })), [], 'NEGATIVE: none of the five');
  const w48 = (tmi = '101') => alert('48', { printed: 'WEST', tmi, flight: 'EAST' });
  for (const findings of [[], [P48]]) assert.deepEqual(run(natOfp({ d: ['WEST'], firs: ['CZQX'], findings })), [w48()], 'by the facts, with or without the finding');
  assert.deepEqual(run(natOfp({ d: ['WEST', 'WEST'], firs: ['CZQX'] })), [w48('101, 102')]);
  assert.deepEqual(run(natOfp({ d: ['EAST', 'WEST'], firs: ['CZQX'] })), [], 'NEGATIVE: both directions');
  assert.deepEqual(run(natOfp({ d: ['WEST'], track: false, firs: ['CZQX'] })), [], 'NEGATIVE: a message, no natTrack, no letter');
});

test('TC-199-100 SYNTHETIC NAT, a message not readable: row 35; row 7 left out only when a track of the chosen message is not read; row 35 for row 48', () => {
  const z = { fpl: ['Z'], d: ['EAST'] }, r35 = code => alert('35', {}, code);
  for (const code of ['NAT-NO-TRACKS', 'NAT-TRACK-UNREADABLE']) {
    assert.deepEqual(run(natOfp({ ...z, letters: code === 'NAT-NO-TRACKS' ? [] : ['A'], findings: [W(code), W('NAT-FILED-NOT-IN-MESSAGE')] })), [r35(code)], `${code}: row 7 would be a guess`);
    // the same finding on a message the parser did not choose says nothing about the chosen one
    assert.deepEqual(run(natOfp(z), [W(code)]), [F7('Z'), r35(code)], `${code} in options.findings`);
  }
  for (const code of ['NAT-WAYPOINT-UNREAD', 'NAT-TRACK-DUPLICATE', 'NAT-MULTI-MESSAGE', 'NAT-MESSAGE-UNREAD']) assert.deepEqual(run(natOfp({ ...z, findings: [W(code)] })), [F7('Z'), r35(code)], `${code}: row 7 stays`);
  assert.deepEqual(run(natOfp({ fpl: ['A'], d: ['EAST'], letters: ['A'], findings: [W('NAT-TRACK-UNREADABLE')] })), [r35('NAT-TRACK-UNREADABLE')], 'the filed track is read');
  // the printed direction is not read: 35 stands for 48, one line
  const p = W('NAT-OTHER-DIRECTION-ONLY', { printed: 'unknown', tmi: '101', flight: 'EAST' });
  for (const d of [[null], ['WEST', null], [null, 'WEST']]) assert.deepEqual(run(natOfp({ d, firs: ['CZQX'], findings: [UNREAD, p] })), [r35()], String(d));
  assert.deepEqual(run(natOfp({ d: [null], firs: ['CZQX'] })), [r35()], 'also without the finding');
  assert.deepEqual(run(natOfp({ fpl: ['Z'], d: [null], findings: [UNREAD, p] })), [F7('Z', '?'), r35()], 'filed: row 7, never 48');
  // track pages with no message read: not "no track message"
  for (const o of [{ fpl: ['A'] }, { firs: ['CZQX'] }]) assert.deepEqual(run(natOfp({ ...o, findings: [UNREAD] })), [r35()]);
  // options.findings are listed as ofp.findings are; not an array → none
  assert.deepEqual(run({}, [W('NAT-VALIDITY-UNREADABLE'), W('LATER-KEY', {}, 'x')]).map(a => a.lines[0]), ['REVIEW NAT MESSAGE IN OFP', 'x']);
  assert.deepEqual(adv.evaluateAlerts({}, { findings: 'x' }).alerts, []);
});

test('TC-199-101 SYNTHETIC the pointing lines: Dispatch, route instruction, station restriction, other remark; the two Dispatch texts', () => {
  assert.deepEqual(run({ dispatchContact: { category: 'REQUIRED', remark: 'X' } }), [alert('54')]);
  for (const d of [{ category: 'SUGGESTION', remark: 'X' }, null, undefined]) assert.deepEqual(run({ dispatchContact: d }), [], 'NEGATIVE');
  assert.deepEqual(adv.DISPATCH_CONTACT_TEXT, { REQUIRED: 'CONTACT DISPATCH', SUGGESTION: 'CONTACT DISPATCH WITH ANY QUESTIONS' });
  // 56: whole words, any case, over a line break; one line per flight
  for (const t of ['ROUTE MUST STAY SOUTH', 'Avoid AAAAA', 'DO\nNOT ACCEPT DIRECT AAAAA', 'CREW SHALL FILE AAAAA', 'NO VA ACTIVITY AFFECTING FLIGHT\nMUST STAY SOUTH']) assert.deepEqual(run({ ofpRemarks: [RMK(t), RMK(t)] }), [alert('56')], t);
  for (const r of [RMK('ROUTED SOUTH FOR WINDS'), RMK('MUSTARD FIX AVOIDANCE'), RMK('DO TAKE NOTE'), RMK('MUST STAY SOUTH', 'pcf'), NEG]) assert.deepEqual(run({ ofpRemarks: [r] }), [], `NEGATIVE: ${r.text}`);
  assert.deepEqual(run({ ofpRemarks: [POS] }), [alert('5')], 'NEGATIVE: an ash remark is the ash line only');
  assert.deepEqual(run({ ofpRemarks: [POS, RMK('AVOID AAAAA')] }), [alert('5'), alert('56')]);
  // 60: departure and destination, one line each
  const st = (icao, ...texts) => ({ [icao]: { remarks: texts.map(text => ({ text, fleet: '747' })) } });
  const flt = airportData => run({ origIcao: 'KAAA', destIcao: 'KBBB', altData: [{ icao: 'KCCC' }], airportData });
  for (const t of ['PPR REQUIRED', 'Crew must call', 'B747 NOT PERMITTED', 'NIGHT LANDING NOT\nAPPROVED', 'PPR NOT REQUIRED. HANDLING REQUIRED']) for (const i of ['KAAA', 'KBBB']) assert.deepEqual(flt(st(i, t, t)), [alert('60', { airport: i })], t);
  assert.deepEqual(flt({ ...st('KBBB', 'PPR REQUIRED'), ...st('KAAA', 'PPR REQUIRED') }).map(a => a.about.airport), ['KAAA', 'KBBB']);
  for (const a of [st('KAAA', 'PPR NOT REQUIRED'), st('KAAA', 'ppr not\nrequired', 'PARKING PERMITTED'), st('KCCC', 'PPR REQUIRED'), st('KZZZ', 'PPR REQUIRED'), { KAAA: {} }]) assert.deepEqual(flt(a), [], `NEGATIVE: ${JSON.stringify(a)}`);
  // 65: one line, every record named
  const o = adv.evaluateAlerts({ ofpRemarks: [RMK('A', 'pcf'), RMK('B', 'other'), RMK('C', 'fleetNote'), RMK('D', 'other')] });
  assert.deepEqual(o, { alerts: [alert('65')], otherRemarks: [1, 3] });
  assert.deepEqual(adv.evaluateAlerts({ ofpRemarks: [RMK('A', 'pcf')] }), { alerts: [], otherRemarks: [] }, 'NEGATIVE');
});

// ══ TC-199-102 … 104 fixtures ═══════════════════════════════════════════════════════════════════════

const FIX = findFixtures(process.env.PB_FIXTURES || null);
const fixtureTest = (name, fn) => test(name, () => { assert.ok(FIX, 'fixtures not found (set PB_FIXTURES or clone pilotbrief-fixtures beside the repo)'); return fn(); });
const LBL = Object.fromEntries(Object.entries(require('./data/ofp-flightkeys-v0.3.0-baseline.json').fixtures).map(([id, b]) => [id, b.label]));
let _p = null;
const pk = () => (_p = _p || readManifest(FIX).fixtures.filter(f => f.format === 'flightkeys').map(fx => ({ lbl: LBL[fx.id],
  r: fk.parseFlightKeys(fk.inputFromExtractor(fs.readFileSync(path.join(FIX, fx.files.text), 'utf8'), JSON.parse(fs.readFileSync(path.join(FIX, fx.files.items), 'utf8'))), OPTS) })));
// The findings the app holds for the messages the parser did not choose (src/ofp-parse.html _ofpNatMessages).
const otherNat = r => (r.natTrack ? r.natMessages : []).filter(m => !m.selected).flatMap(m => {
  const out = [];
  nat.parseNatTrack(m.text, r.origIcao, r.destIcao, { findings: out });
  return out.filter(f => !['NAT-RANDOM-ROUTE', 'NAT-FILED-NOT-IN-MESSAGE', 'NAT-FILED-IGNORED'].includes(f.code));
});

fixtureTest('TC-199-102 NavBlue: no alert on the 30 stored results, with no format branch; missing facts read as empty; not an object → null', () => {
  const nb = readManifest(FIX).fixtures.filter(f => f.format !== 'flightkeys');
  assert.equal(nb.length, 30);
  for (const fx of nb) {
    const result = JSON.parse(fs.readFileSync(path.join(FIX, 'snapshots', `${fx.id}.json`), 'utf8')).result;
    assert.ok(result && result.origIcao, 'the stored result is read');
    assert.deepEqual(adv.evaluateAlerts(result), { alerts: [], otherRemarks: [] }, `NavBlue fixture ${nb.indexOf(fx) + 1}`);
  }
  assert.deepEqual(adv.evaluateAlerts({}), { alerts: [], otherRemarks: [] });
  for (const x of [null, undefined, 'x', 1]) assert.equal(adv.evaluateAlerts(x), null);
});

fixtureTest('TC-199-103 the 26 with ofp-flightkeys v1.3.0: exactly 12 lines on 8 packages, by label and row; none on the other 18', () => {
  assert.equal(pk().length, 26);
  const got = {};
  for (const { lbl, r } of pk()) {
    const { alerts, otherRemarks } = adv.evaluateAlerts(r, { findings: otherNat(r) });
    const at = a => ({ [r.origIcao]: ' departure', [r.destIcao]: ' destination' }[a.about.airport] || '');
    if (alerts.length) got[lbl] = alerts.map((a, i) => rowsOf(alerts)[i] + (rowsOf(alerts)[i] === '60' ? at(a) : ''));
    assert.equal(otherRemarks.length > 0, lbl === 'T3', lbl);
  }
  assert.deepEqual(got, { L02: ['55'], L03: ['5'], L06: ['60 departure'], L08: ['48'], L21: ['1', '60 departure', '60 destination'], L22: ['60 departure', '48'], L23: ['56', '33'], T3: ['65'] });
});

fixtureTest('TC-199-104 evaluateAdvisories() and the v1.0.0 exports are v1.0.0\'s; neither function changes its input', () => {
  for (const { lbl, r } of pk()) {
    const before = JSON.stringify(r), extra = otherNat(r), extraBefore = JSON.stringify(extra);
    assert.ok(JSON.stringify(adv.evaluateAdvisories(r)) === JSON.stringify(v100.evaluateAdvisories(r)), `${lbl}: evaluateAdvisories()`);
    const e = adv.evaluateAlerts(r, { findings: extra });
    e.alerts.forEach(a => { a.about.airport = 'changed'; });
    assert.ok(JSON.stringify(r) === before && JSON.stringify(extra) === extraBefore, `${lbl}: input changed`);
  }
  const own = ['RULESET_VERSION', 'RULESET_SOURCE'];
  for (const k of Object.keys(v100).filter(x => !own.includes(x))) assert.equal(typeof v100[k] === 'function' ? String(adv[k]) === String(v100[k]) || k === 'validateSchema' : require('util').isDeepStrictEqual(adv[k], v100[k]), true, k);
  assert.deepEqual(Object.keys(adv).filter(k => !(k in v100)), ['evaluateAlerts', 'ALERT_TABLE', 'DISPATCH_CONTACT_TEXT']);
});

// ══ TC-199-105 SYNTHETIC end to end ═════════════════════════════════════════════════════════════════

// A made-up track message as FlightKeys prints it: tracks A and B, levels in one direction.
const msg = (tmi, dir, edit = l => l) => ['NAT-TRACKS', '(NAT-1/1 TRACKS FLS 340/400 INCLUSIVE', 'MAR 08/0100Z TO MAR 08/0800Z', 'PART ONE OF ONE PARTS-',
  ...['A', 'B'].flatMap((id, k) => [`${id} AAAAA 5${k}/20 5${k}/30 5${k}/40 BBBBB`, `EAST LVLS ${dir === 'EAST' ? '340 350' : 'NIL'}`, `WEST LVLS ${dir === 'WEST' ? '340 350' : 'NIL'}`, 'EUR RTS EAST NIL', 'NAR NIL-']),
  'REMARKS.', `1. TMI IS ${tmi}.-`, 'END OF PART ONE OF ONE PARTS)'].map(edit).filter(l => l !== null);
const textPage = ls => ({ width: 612, height: 792, items: ls.map((str, k) => ({ str, x: 58.7, y: 40 + k * 13.2, w: str.length * 5, h: 9.6, font: 'f1' })) });

test('TC-199-105 SYNTHETIC end to end: made-up track messages through ofp-flightkeys v1.3.0 and nat-rules v1.2.0', () => {
  // an eastbound flight to a made-up European airport; route = what stands between the two fixes in both routes
  const flt = (route, pages, { dest = 'EDDA', eet = ' EET/CZQX0100 EGGX0300' } = {}) => {
    const src = S5.release({ boiler: [] }).replace(/KBBB/g, dest).replace('TRIP 100000', `KAAA/F320 DCT AAAAA ${route} BBBBB DCT\nColdest Fuel Temp -40\nTRIP 100000`)
      .replace('DCT AAAAA DCT BBBBB\n', `DCT AAAAA ${route} BBBBB\n`).replace(' REG/N000ZZ', `${eet} REG/N000ZZ`);
    const r = fk.parseFlightKeys(S5.input(src, pages.map(textPage)), OPTS);
    const natRows = new Set(['6', '7', '35', '36', '48', '49', '57', '58', '59', null]);
    const list = adv.evaluateAlerts(r, { findings: otherNat(r) }).alerts;
    return lines(list.filter((a, i) => natRows.has(rowsOf(list)[i])));
  };
  const L = (row, ...v) => filled(row, ...v).join(' / '), NOT_READ = L('35');
  const E = msg('101', 'EAST'), WE = msg('102', 'WEST');
  assert.deepEqual(flt('NATA', [E]), [], 'filed, in the message');
  assert.deepEqual(flt('NATA', [E, WE]), [], 'both directions');
  assert.deepEqual(flt('NATZ', [E, WE]), [L('7', 'Z', '101', 'EAST')]);
  assert.deepEqual(flt('NATZ', [WE]), [L('7', 'Z', '102', 'WEST')], 'the other direction only');
  assert.deepEqual(flt('NATA', []), [L('57', 'A')]);
  assert.deepEqual(flt('NATA', [E], { dest: 'KBBB' }), [L('58', 'A')], 'not a city pair the NAT rules read');
  assert.deepEqual(flt('DCT', []), [L('59')]);
  assert.deepEqual(flt('DCT', [], { eet: '' }), [], 'no oceanic FIR');
  assert.deepEqual(flt('DCT', [E]), []);
  assert.deepEqual(flt('DCT', [WE]), [L('48', 'WEST', '102', 'EAST')]);
  assert.deepEqual(flt('DCT', [E, E]), [L('49', '101', '2')]);
  // not readable: track B has no levels line; the validity line; no direction at all; no message in the pages
  const noB = l => (l.startsWith('B ') ? 'B AAAAA' : l), noDir = l => l.replace(/^(EAST|WEST) LVLS.*/, '$1 LVLS NIL');
  assert.deepEqual(flt('NATZ', [msg('101', 'EAST', noB)]), [NOT_READ], 'row 7 would be a guess');
  assert.deepEqual(flt('NATZ', [E, msg('102', 'WEST', noB)]), [L('7', 'Z', '101', 'EAST'), NOT_READ], 'the unread track is in the other message');
  assert.deepEqual(flt('DCT', [msg('102', 'WEST', noDir)]), [NOT_READ]);
  assert.deepEqual(flt('DCT', [msg('101', 'EAST', l => (/^MAR /.test(l) ? 'MAR 08/0100Z UFN' : l))]), [L('36')]);
  for (const route of ['NATA', 'DCT']) assert.deepEqual(flt(route, [['NAT-TRACKS', 'NEW LAYOUT', 'A AAAAA BBBBB']]), [NOT_READ], `${route}: track pages in an unknown form`);
});

test('TC-199-106 fixtures missing → the fixture tests FAIL (never skip)', () => {
  assert.match(fixtureTest.toString(), /assert\.ok\(FIX,/);
  assert.ok(!/skip/i.test(fixtureTest.toString()));
});
