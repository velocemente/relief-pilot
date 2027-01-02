'use strict';
/**
 * test/rules/notam-bw01.test.js — BW01 PR 1: NOTAM rules v1.16.0 (navaid and ILS labels: F-162, F-163, F-166, F-171),
 * staged under notam-rules-next (D90, D96), not built into index.html. v1.15.0 stays built in, byte for byte.
 * Built again (BW01 PR1 rebuild): the reader reads each statement once, then labels its facts (design RPT-NOTAM-
 * BW01Design, with its nine corrections). The tests of PR 126 are taken over with their expected values; each
 * changed value is marked "BW01 PR1 rebuild: changed expected value" with its reason.
 *
 * SYNTHETIC: every NOTAM below is made up (airport QZZQ, navaids ZQX / QXW / ZQ, SIDs QZAXO / QZUVE); no fixture text.
 * Each rule has a positive and a negative test at the departure (ORIG), the destination (DEST) and an alternate (ALT);
 * the R1 rows with the weather green, yellow, red, unknown and not given.
 *
 *   TC-199-140  identity: v1.16.0 under notam-rules-next (file, SHA-256); v1.15.0 unchanged; exports; not built in
 *   TC-199-141  R1 the ILS out or not to be used: "ILS RWY nn U/S", follows the weather; negative: a marker, a part of coverage
 *   TC-199-142  R1 glide slope / localizer out; CAT II/III N/A and downgrade, a line of their own
 *   TC-199-143  R1 another approach out; negative: PROC CHANGE, one minima line, circling, a marker stay yellow
 *   TC-199-144  R1 only the DME of an ILS: one line "ILS DME U/S RWY nn", yellow in any weather, none under General
 *   TC-199-145  R1 red in any weather: closed runway or airport, GPS out at the destination, "NA, GPS NOT FILED"
 *   TC-199-146  R2 the localizer, glide path or ILS out is an ILS outage; a hyphen before U/S or CLSD reads like a space
 *   TC-199-147  R3 the navaid itself: General, yellow, named, every role and weather; negative: PAPI / TWY / RWY DO NOT USE
 *   TC-199-148  R3 GPS unreliable, jammed, spoofed: "GPS/GNSS UNRELIABLE"; negative: GPS out or lost as today
 *   TC-199-149  R4 SID with GPS, lost comm, GPS not filed; departure only
 *   TC-199-150  R4 obstacle departure procedure: per runway, General without one; departure only
 *   TC-199-151  R4 missed approach, with a climb figure replacing TKOF MIN; negative: a real takeoff climb stays TKOF MIN
 *   TC-199-152  traps: equipment FOR DEPARTURE PROC, obstacle NOTAMs, SID+STAR, closed runway, RNAV 1, "not affected"
 *   TC-199-153  traps: an unreadable date keeps its flag and the mark (D27, D61); different IDs are never merged (D43)
 *   TC-199-154  applyWeather(): green only; never changes its input; levels, text colour, groups and worst recomputed
 *   TC-199-155  the 56 packages, each airport in its own role: every line gone or lower than v1.15.0 is named by a
 *               rule of R1 to R4 and the line that takes its place is there (criterion 2); the weather marks
 *   TC-199-156  fixtures missing → the fixture test FAILS (never skips)
 *   Fix round 1 (F-172, F-173):
 *   TC-199-157  F-173 a list of approaches out, the verb before it: every approach and each half of a pair its own line
 *   TC-199-158  F-173 a list in brackets, the verb after it
 *   TC-199-159  F-173 one approach alone whose name holds a category
 *   TC-199-160  F-173 negatives: CAT II/III itself not available; a missed approach list; changed, NA EXCEPT; a SID or STAR in the list
 *   TC-199-161  F-172 the name of a navaid: the name before the type first; an ordinary word after it is never a name
 *   Correction to fix round 1:
 *   TC-199-162  an unlettered pair is one chart: "ILS OR LOC RWY nn U/S", no "ILS RWY nn U/S"; a lettered pair is two
 *   TC-199-163  a name with two categories counts like one: in both list forms and as a pair alone; alone it reports CAT II/III
 *   TC-199-164  a navaid ident has at most 3 letters; a 4-letter word before or after the type is not one
 *   Fix round 2 (F-174 … F-177):
 *   TC-199-165  one table: every wording of both QA reports, the fix round 1 prompt, its correction and fix round 2,
 *               with its expected lines at the departure, destination and an alternate, both formats, every weather
 *               (its correction: a list runs on over its own layout; an item number is never a runway)
 *               (rebuild: widened with F-183, F-184, F-185, the shared words of design § 3 and the corrections)
 *   TC-199-166  the same table against v1.15.0: no line lost and no lower colour, unless R3 or R4 says so
 *   Fix round 3 (F-174, F-175, F-177 … F-181): no sentence changes the line of another sentence
 *   TC-199-168  F-174, F-175, F-177 … F-181 by name with their negatives (rows added to the TC-199-165 table)
 *   (TC-199-167 and TC-199-169 are replaced by the two-facts test, TC-199-190)
 *   Rebuild (the design and its nine corrections):
 *   TC-199-190  two facts: every ordered pair of the 56 statements (test/rules/notam-bw01-pairs-1 … 4.test.js)
 *   TC-199-191  correction 8: a closed runway or airport read from the whole statement, as v1.15.0 reads it
 *   TC-199-192  correction 2: a line covers another only inside one statement; correction 6: another subject
 *   TC-199-193  correction 4, D-TBD-BW-26 narrowed: hidden on an arrival card only when a departure fact was read
 *   TC-199-194  corrections 1, 3 and 5: the words of R1 to R4; a reason navaid of a STAR list; a condition gives no line
 *   TC-199-195  F-193: a separate sentence joins a departure only when it is about the departure; any other stays
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const RULES = path.join(ROOT, 'rules');
const FILE = path.join(RULES, 'notam-rules-next', 'notam-rules-v1.16.0.js');
const V15_FILE = path.join(RULES, 'notam-rules', 'notam-rules-v1.15.0.js');
const M = require(FILE);
const V15 = require(V15_FILE);
const MANIFEST = JSON.parse(fs.readFileSync(path.join(RULES, 'manifest.json'), 'utf8'));
const { NOT_BUILT_IN } = require('../lib/not-built-in');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

const ROLES = ['ORIG', 'DEST', 'ALT'];
const WEATHER = ['green', 'yellow', 'red', 'unknown', undefined];
const notice = (body, fk, id = 'Z9876/34') => fk
  ? 'QZZQ ' + id + ' 2034-May-10 02:00 - 2034-May-15 09:00\nCREATED:2034-May-09 01:00 FL: SFC - UNL\n' + body
  : '- QZZQ ' + id + ' 10MAY0200-15MAY0900\n' + body;
const ev = (mod, raw, role, gps) => mod.evalNotams([].concat(raw), role, 690, null, '2034-05-11', 420, undefined, gps);
// Every line of a result: [level, where, label, mark]; a NOTAM kept without a line is ['HIDDEN', level].
function lines(out) {
  const res = [];
  for (const i of out.issues) {
    if (!i.notamRaw) continue;
    if (!i.rows.length) { res.push(['HIDDEN', i.level]); continue; }
    for (const r of i.rows) res.push([r.level, r.rwy || r.category || 'GENERAL', r.label, !!r.followsWeather]);
  }
  return res;
}
const run = (body, role, { fk = false, gps, wx } = {}) => {
  const out = ev(M, notice(body, fk), role, gps);
  return wx === undefined ? out : M.applyWeather(out, wx);
};
const L = (body, role, o) => lines(run(body, role, o));
const labels = (body, role, o) => L(body, role, o).map(x => x[2]);
// Both header formats: NavBlue ("- QZZQ …") and FlightKeys (D118: the same rules, no format branch).
const eachFormat = f => { for (const fk of [false, true]) f(fk); };

// ══ TC-199-140 identity ═══════════════════════════════════════════════════════════════════════════

test('TC-199-140 identity: v1.16.0 under notam-rules-next (file, SHA-256); v1.15.0 unchanged; exports; not built in', () => {
  assert.deepEqual([M.RULESET_TYPE, M.RULESET_VERSION, M.SCHEMA_VERSION], [V15.RULESET_TYPE, '1.16.0', V15.SCHEMA_VERSION]);
  assert.equal(M.validateSchema().valid, true);
  const e = MANIFEST['notam-rules-next'];
  assert.deepEqual([e.version, e.file], ['1.16.0', 'notam-rules-next/notam-rules-v1.16.0.js']);
  assert.equal(sha(fs.readFileSync(FILE)), e.sha256, 'the file = the manifest SHA-256');
  assert.deepEqual(NOT_BUILT_IN, ['notam-rules-next'], 'BW01 PR 1: only NOTAM v1.16.0 is staged (D90, D96)');
  // v1.15.0: its bytes and its key
  assert.deepEqual(MANIFEST['notam-rules'], { version: '1.15.0', file: 'notam-rules/notam-rules-v1.15.0.js',
    sha256: '314a59f55b2e55e067b7b0ee8451988018cd158a685eca52cc2f92843978aa8e' });
  assert.equal(sha(fs.readFileSync(V15_FILE)), MANIFEST['notam-rules'].sha256, 'v1.15.0 byte for byte');
  // exports: every v1.15.0 export, in order, and applyWeather after evalNotams
  const k15 = Object.keys(V15), k16 = Object.keys(M);
  assert.deepEqual(k16.filter(k => k !== 'applyWeather'), k15);
  assert.equal(k16[k16.indexOf('evalNotams') + 1], 'applyWeather');
  assert.equal(M.evalNotams.length, V15.evalNotams.length, 'evalNotams keeps its arguments');
  assert.equal(M.applyWeather.length, 2);
  // not built in: index.html carries v1.15.0 and no byte of v1.16.0
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes("RULESET_VERSION = '1.15.0'") && !html.includes("RULESET_VERSION = '1.16.0'"));
  assert.ok(!fs.readFileSync(path.join(ROOT, 'build', 'build.js'), 'utf8').includes('notam-rules-next'));
  // NEGATIVE: a changed byte is caught
  const buf = Buffer.from(fs.readFileSync(FILE)); buf[buf.length - 2] ^= 1;
  assert.notEqual(sha(buf), e.sha256);
  // the result shape is v1.15.0's
  const out = ev(M, notice('ILS RWY 27 U/S'), 'DEST');
  assert.deepEqual(Object.keys(out), Object.keys(ev(V15, notice('ILS RWY 27 U/S'), 'DEST')));
});

// ══ TC-199-141 … 145 R1 ═══════════════════════════════════════════════════════════════════════════

// An R1 row: red and marked with the weather not given, yellow, red or unknown; yellow with the weather green.
function assertFollowsWeather(body, role, label, rwy, o = {}) {
  for (const wx of WEATHER) {
    const got = L(body, role, { ...o, wx }).filter(x => x[2] === label);
    assert.equal(got.length, 1, `${role} ${wx}: one line ${label} — ${body}`);
    assert.deepEqual(got[0], [wx === 'green' ? 'yellow' : 'red', rwy, label, true], `${role} weather ${wx}: ${body}`);
  }
}

test('TC-199-141 SYNTHETIC R1 the ILS out or not to be used: "ILS RWY nn U/S", following the weather; negatives', () => {
  eachFormat(fk => {
    for (const role of ROLES) {
      for (const s of ['ILS RWY 27 U/S', 'ILS RWY 27 OUT OF SERVICE', 'ILS RWY 27 ON TEST', 'ILS RWY 27 NOT TO BE USED',
                       'ILS RWY 27 ON FLIGHT CALIBRATION', 'RWY 27 ILS U/S', 'ILS 27 OUT OF SVC']) {
        assertFollowsWeather(s, role, 'ILS RWY 27 U/S', '27', { fk });
        assert.deepEqual(labels(s, role, { fk }), ['ILS RWY 27 U/S'], s);
      }
      // NEGATIVE: a marker beacon is not the ILS out (yellow, no mark, any weather)
      for (const wx of WEATHER) {
        assert.deepEqual(L('NAV ILS RWY 27 IM U/S', role, { fk, wx }), [['yellow', '27', 'MARKER U/S RWY 27', false]]);
        assert.deepEqual(L('NAV ILS RWY 27 OM U/S', role, { fk, wx }), [['yellow', '27', 'OM/LOM U/S RWY 27', false]]);
      }
      // NEGATIVE: a part of the coverage is not the ILS out
      assert.ok(!labels('NAV ILS RWY 27 UNUSABLE DA TO TDZ', role, { fk }).includes('ILS RWY 27 U/S'));
      // NEGATIVE: the ILS monitor, or the ILS out only under a condition, is not the ILS out (as v1.15.0)
      for (const s of ['RWY 27 ILS MONITOR U/S', 'ILS RWY 27 UNUSABLE WHEN RWY 09 IN USE']) {
        assert.deepEqual(L(s, role, { fk }), lines(ev(V15, notice(s, fk), role)), s);
        assert.ok(!labels(s, role, { fk }).includes('ILS RWY 27 U/S'), s);
      }
      // NEGATIVE: an ILS in service gives no ILS line
      assert.ok(!labels('ILS RWY 27 RETURNED TO SERVICE', role, { fk }).some(l => /ILS RWY 27 U\/S/.test(l)));
    }
  });
});

test('TC-199-142 SYNTHETIC R1 glide slope and localizer out; CAT II/III N/A and downgrade, always a line of their own', () => {
  eachFormat(fk => {
    for (const role of ROLES) {
      assertFollowsWeather('ILS RWY 27 GP U/S', role, 'ILS GS U/S RWY 27 (LOC ONLY)', '27', { fk });
      assertFollowsWeather('GLIDE PATH RWY 27 U/S', role, 'ILS GS U/S RWY 27 (LOC ONLY)', '27', { fk });
      assertFollowsWeather('ILS RWY 27 LOC U/S', role, 'LOC U/S RWY 27', '27', { fk });
      assertFollowsWeather('LOCALIZER RWY 27 ON TEST', role, 'LOC U/S RWY 27', '27', { fk });
      assertFollowsWeather('ILS RWY 27 CAT II/III NOT AVBL', role, 'ILS RWY 27 CAT II/III N/A', '27', { fk });
      assertFollowsWeather('ILS CAT-3 FOR RWY 27 DOWNGRADED TO CAT-2', role, 'ILS DOWNGRADED RWY 27', '27', { fk });
      assert.deepEqual(labels('ILS CAT-3 FOR RWY 27 DOWNGRADED TO CAT-2', role, { fk }), ['ILS DOWNGRADED RWY 27'], 'its own line only');
      // CAT II/III N/A is its own line also when the same NOTAM reports the ILS out
      const both = labels('ILS RWY 27 U/S. CAT II/III NOT AVBL', role, { fk });
      assert.ok(both.includes('ILS RWY 27 U/S') && both.includes('ILS RWY 27 CAT II/III N/A'), both.join());
      // NEGATIVE: the glide path of one runway is not the localizer; one runway is not the other
      assert.deepEqual(labels('ILS RWY 27 GP U/S', role, { fk }), ['ILS GS U/S RWY 27 (LOC ONLY)']);
      assert.ok(!labels('ILS RWY 27 GP U/S', role, { fk }).some(l => /RWY 09/.test(l)));
    }
  });
});

test('TC-199-143 SYNTHETIC R1 another approach not available, suspended or out: "<approach> RWY nn U/S"; negatives stay yellow', () => {
  eachFormat(fk => {
    for (const role of ROLES) {
      for (const [s, label] of [['INST APCH PROC RNP RWY 27 NOT AVBL', 'RNP RWY 27 U/S'], ['INST APCH PROC RNP Z RWY 27 NOT AVBL', 'RNP Z RWY 27 U/S'],
                                ['INST APCH PROC VOR RWY 27 NOT AVBL', 'VOR RWY 27 U/S'], ['INST APCH PROC NDB RWY 27 SUSPENDED', 'NDB RWY 27 U/S'],
                                ['GLS RWY 27 NOT AVBL', 'GLS RWY 27 U/S']]) {
        assertFollowsWeather(s, role, label, '27', { fk });
      }
      // the list form: "FLW APPROACH PROCEDURES U/S … <approach> RWYnn"
      assertFollowsWeather("FLW APPROACH PROCEDURES U/S,DUE TO QUUX VOR/DME 'ZQX' 116.8MHZ U/S: 1.IAC ILS/DME Y RWY27(QZZQ-10A).",
        role, 'ILS/DME Y RWY 27 U/S', '27', { fk });
      // NEGATIVE: PROC CHANGE, one minima line not available, circling: not an approach out (yellow, no mark)
      for (const s of ['IAP QUUX INTL. RNAV (GPS) RWY 27, AMDT 2... LPV MINIMA NA', 'IAP QUUX INTL. ILS OR LOC RWY 27, AMDT 2... CIRCLING NA',
                       'IAP QUUX INTL. ILS OR LOC RWY 27, AMDT 2... PROC CHANGE']) {
        for (const wx of WEATHER) for (const x of L(s, role, { fk, wx })) assert.deepEqual([x[0], x[3]], ['yellow', false], s);
      }
    }
  });
});

test('TC-199-144 SYNTHETIC R1 only the DME of an ILS out: one line "ILS DME U/S RWY nn", yellow in any weather, none under General', () => {
  eachFormat(fk => {
    for (const role of ROLES) for (const wx of WEATHER) {
      assert.deepEqual(L('NAV ILS RWY 27 DME U/S', role, { fk, wx }), [['yellow', '27', 'ILS DME U/S RWY 27', false]]);
      // with another navaid in the same NOTAM: that one keeps its General line
      assert.deepEqual(L('ILS RWY 27 DME U/S. ZQX VOR U/S', role, { fk, wx }),
        [['yellow', '27', 'ILS DME U/S RWY 27', false], ['yellow', 'GENERAL', 'ZQX VOR U/S', false]]);
    }
    // NEGATIVE: DME named in minima words is no DME outage
    for (const role of ROLES) {
      assert.ok(!labels('INST APCH PROC AMENDMENT ILS OR LOC RWY 27 S-LOC 27 MINIMA WITHOUT DME: CAT A 1655-3/4', role, { fk })
        .some(l => /DME U\/S/.test(l)));
    }
  });
});

test('TC-199-145 SYNTHETIC R1 red in any weather: closed runway or airport, fire services, GPS out at the destination, "NA, GPS NOT FILED"', () => {
  eachFormat(fk => {
    for (const role of ROLES) for (const wx of WEATHER) {
      assert.deepEqual(L('RWY 27 CLSD', role, { fk, wx }), [['red', '27', 'RWY 27 CLSD', false]]);
      assert.deepEqual(L('AD CLSD', role, { fk, wx }).map(x => [x[0], x[2], x[3]]), [['red', 'AD CLSD', false]]);
      const gps = L('IAP QUUX INTL. RNAV (GPS) RWY 27, AMDT 2... PROC NA EXC FOR ACFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS, ZQX VOR U/S.',
        role, { fk, wx, gps: false });
      assert.deepEqual(gps, [['red', '27', 'RNAV (GPS) RWY 27 — NA, GPS NOT FILED', false]], 'red, and the reason navaid has no line');
    }
    for (const role of ['DEST', 'ALT']) for (const wx of WEATHER) {
      assert.deepEqual(L('GPS U/S', role, { fk, wx }).map(x => [x[0], x[2]]), [['red', 'GPS/GNSS U/S — RNAV N/A']]);
      assert.deepEqual(L('GNSS NOT AVBL', role, { fk, wx }).map(x => [x[0], x[2]]), [['red', 'GPS/GNSS U/S — RNAV N/A']]);
    }
    // NEGATIVE: with GPS filed, the same NOTAM is a yellow line
    for (const role of ROLES) {
      assert.equal(L('IAP QUUX INTL. RNAV (GPS) RWY 27, AMDT 2... PROC NA EXC FOR ACFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS.',
        role, { fk, gps: true })[0][0], 'yellow');
    }
  });
});

// ══ TC-199-146 R2 ═════════════════════════════════════════════════════════════════════════════════

test('TC-199-146 SYNTHETIC R2 the localizer, glide path or whole ILS out is an ILS outage, not a DME outage; a hyphen reads like a space', () => {
  eachFormat(fk => {
    for (const role of ROLES) {
      for (const s of ['ILS-LOC,GP,DME FOR RWY 23-U/S DUE TO CONST', 'ILS-LOC,GP,DME,IM FOR RWY 23-U/S', 'THE ILS/DME FOR RWY 23 AT QUUX WILL BE UNSERVICEABLE',
                       'NAV ILS RWY 23 LOC/GP/DME U/S', 'ILS-LOC,GP FOR RWY 23 U/S']) {
        assert.deepEqual(labels(s, role, { fk }), ['ILS RWY 23 U/S'], s);
        assertFollowsWeather(s, role, 'ILS RWY 23 U/S', '23', { fk });
      }
      // a hyphen before U/S or CLSD, for every type
      assert.deepEqual(L('RWY 23-CLSD', role, { fk }), [['red', '23', 'RWY 23 CLSD', false]]);
      assert.deepEqual(labels('TWY A-CLSD', role, { fk }), ['TWY A CLSD']);
      assert.deepEqual(labels('PAPI RWY 23-U/S', role, { fk }), ['PAPI/VASI U/S RWY 23']);
      // NEGATIVE: a hyphen inside a word or a number range is no verb
      assert.ok(!labels('RWY 05-23 MARKINGS FADED', role, { fk }).some(l => /CLSD|U\/S/.test(l)));
    }
  });
});

// ══ TC-199-147 … 148 R3 ═══════════════════════════════════════════════════════════════════════════

test('TC-199-147 SYNTHETIC R3 the navaid itself: General, yellow, with its name, every role and weather; negatives', () => {
  const cases = [
    ['/ZQX/ NAV VOR U/S', 'ZQX VOR U/S'], ['ZQX NAV VOR U/S', 'ZQX VOR U/S'], ['ZQX VOR U/S', 'ZQX VOR U/S'],
    ["VOR/DME 'ZQX' U/S", 'ZQX VOR/DME U/S'], ['DME ZQX CH70X U/S', 'ZQX DME U/S'], ['ZQX DVOR U/S', 'ZQX DVOR U/S'],
    ['QUUX DVOR/DME ZQX 114.10MHZ/CH88X ON MAINT. DO NOT USE, FALSE INDICATION POSS.', 'ZQX DVOR/DME DO NOT USE'],
    ['TACAN ZQX/QUUX CH95X AZM U/S', 'ZQX TACAN U/S'], ['/ZQX/ NAV TACAN AZM U/S', 'ZQX TACAN U/S'],
    ["NDB 'ZQ' 224 U/S", 'ZQ NDB U/S'], ['VORTAC ZQX UNRELIABLE', 'ZQX VORTAC DO NOT USE'],
    ['DVORTAC ZQX ON TEST', 'ZQX DVORTAC DO NOT USE'], ['ZQX VOR NOT TO BE USED', 'ZQX VOR DO NOT USE'], ['ZQX TACAN OUT OF SVC', 'ZQX TACAN U/S'],
  ];
  eachFormat(fk => {
    for (const role of ROLES) for (const wx of WEATHER) for (const [s, label] of cases) {
      assert.deepEqual(L(s, role, { fk, wx }), [['yellow', 'GENERAL', label, false]], `${role} ${wx}: ${s}`);
    }
    for (const role of ROLES) {
      // NEGATIVE: "AZM" is not a name; a navaid in service has no line; DO NOT USE on a PAPI, taxiway or runway stays red
      assert.ok(!labels('TACAN ZQX/QUUX CH95X AZM U/S', role, { fk }).some(l => /\bAZM\b/.test(l)));
      assert.ok(!labels('ZQX VOR IN SERVICE', role, { fk }).some(l => /VOR U\/S/.test(l)));
      for (const s of ['PAPI RWY 27 DO NOT USE', 'TWY B DO NOT USE', 'RWY 27 DO NOT USE']) {
        for (const wx of WEATHER) {
          assert.deepEqual(L(s, role, { fk, wx }), lines(ev(V15, notice(s, fk), role)), 'as today: ' + s);
          if (role !== 'ORIG') assert.ok(L(s, role, { fk, wx }).every(x => x[0] === 'red'), s);
        }
      }
      // NEGATIVE: a sector, a radial or a ground checkpoint is not the navaid out
      for (const s of ['/ZQX/ NAV VOR 210-220 BEYOND 11NM UNUSABLE', 'QUUX DVOR/DME ZQX RADIAL 250 UNUSABLE FM 0NM - 31NM',
                       'RWY 24 - VOR GND CHECKPOINT 062 LOCATED ON TWY D UNAVBL.']) {
        assert.ok(!labels(s, role, { fk }).some(l => /^ZQX .*U\/S$|^GND VOR/.test(l)), s);
      }
    }
  });
});

test('TC-199-148 SYNTHETIC R3 GPS unreliable, degraded, jammed, interfered with or spoofed: "GPS/GNSS UNRELIABLE", General, yellow, every role', () => {
  eachFormat(fk => {
    for (const role of ROLES) for (const wx of WEATHER) {
      for (const s of ['GPS SIGNALS UNRELIABLE WI 50NM', 'GNSS JAMMING IN AREA', 'GPS INTERFERENCE WI 30NM RADIUS', 'GNSS SPOOFING REPORTED', 'GPS DEGRADED']) {
        assert.deepEqual(L(s, role, { fk, wx }), [['yellow', 'GENERAL', 'GPS/GNSS UNRELIABLE', false]], s);
      }
    }
    // NEGATIVE: GPS out, not available or lost: as today (red at the destination and an alternate)
    for (const role of ['DEST', 'ALT']) for (const s of ['GPS U/S', 'GPS LOST WI 40NM']) {
      assert.deepEqual(L(s, role, { fk }), lines(ev(V15, notice(s, fk), role)), s);
      assert.equal(L(s, role, { fk })[0][0], 'red');
    }
    assert.deepEqual(L('GPS U/S', 'ORIG', { fk }), lines(ev(V15, notice('GPS U/S', fk), 'ORIG')), 'departure as today');
  });
});

// ══ TC-199-149 … 151 R4 ═══════════════════════════════════════════════════════════════════════════

const SID1 = 'SID QUUX INTL, QUUXVILLE. QZAXO TWO DEPARTURE... QUUX TRANSITION NA EXC FOR ACFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS, ZQX VOR U/S.';
const SID2 = 'SID QUUX INTL, QUUXVILLE. QZAXO TWO DEPARTURE... QZUVE THREE DEPARTURE... DEPARTURE PROC NA EXC FOR ACFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS, ZQX VOR U/S.';
const SIDL = 'SID QUUX INTL, QUUXVILLE. QZAXO TWO DEPARTURE... LOST COMMUNICATIONS: NA EXC FOR ACFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS, ZQX VOR U/S.';
const ODP2 = 'ODP QUUX INTL, QUUXVILLE. TAKEOFF MINIMUMS AND (OBST) DEPARTURE PROCEDURES AMDT 3... DEPARTURE PROC: RWYS 09, 27 NA EXC FOR ACFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS, ZQX VOR U/S.';
const ODP0 = 'ODP QUUX INTL, QUUXVILLE. TAKEOFF MINIMUMS AND (OBST) DEPARTURE PROCEDURES AMDT 3... DEPARTURE PROC NA EXC FOR ACFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS, ZQX VOR U/S.';
const TKOF = 'ODP QUUX INTL, QUUXVILLE. TAKEOFF MINIMUMS AND (OBST) DEPARTURE PROCEDURES AMDT 3... TAKEOFF MINIMUMS: RWY 27, STANDARD WITH MINIMUM CLIMB OF 350 FT PER NM TO 1800.';
const ICAO_SID = 'SID QZAXO2A QZUVE3A NOT AVBL REF AIP AD 2.24';

// A departure-only NOTAM on an arrival card: in the result, no line, no group, no colour.
function assertHidden(body, role, o = {}) {
  const out = run(body, role, o);
  const mine = out.issues.filter(i => i.notamRaw);
  assert.equal(mine.length, 1, 'the NOTAM stays in the result');
  assert.deepEqual([mine[0].rows, mine[0].level, mine[0].departureOnly], [[], 'green', true]);
  assert.equal(out.worst, 'green', 'it gives the card no colour');
  for (const g of out.rwyGroups.values()) assert.ok(!g.items.includes(mine[0]));
  for (const k of ['sidIssues', 'starIssues', 'infoIssues']) assert.ok(!out[k].includes(mine[0]), k);
}

test('TC-199-149 SYNTHETIC R4 a SID that needs GPS, lost comm, GPS not filed: SID lines at the departure only', () => {
  eachFormat(fk => {
    assert.deepEqual(L(SID1, 'ORIG', { fk }), [['yellow', 'SID', 'QZAXO TWO DEPARTURE — RNAV WITH GPS REQUIRED', false]], 'no navaid line, no APCH line');
    assert.deepEqual(L(SID1, 'ORIG', { fk, gps: false }), [['red', 'SID', 'QZAXO TWO DEPARTURE — NA, GPS NOT FILED', false]]);
    assert.deepEqual(L(SID2, 'ORIG', { fk }).map(x => x[2]),
      ['QZAXO TWO DEPARTURE — RNAV WITH GPS REQUIRED', 'QZUVE THREE DEPARTURE — RNAV WITH GPS REQUIRED'], 'one line per SID named');
    assert.deepEqual(L(SIDL, 'ORIG', { fk }), [['yellow', 'SID', 'QZAXO TWO DEPARTURE — LOST COMM: RNAV WITH GPS REQUIRED', false]]);
    assert.deepEqual(L(SIDL, 'ORIG', { fk, gps: false }), [['red', 'SID', 'QZAXO TWO DEPARTURE — NA, GPS NOT FILED', false]]);
    for (const role of ['DEST', 'ALT']) for (const s of [SID1, SID2, SIDL, ICAO_SID]) {
      assertHidden(s, role, { fk });
      assertHidden(s, role, { fk, gps: false });
    }
    // NEGATIVE: an ILS out given as the SID's reason stays on the arrival card, red, following the weather
    for (const role of ['DEST', 'ALT']) assertFollowsWeather('SID QZAXO2A NOT AVBL DUE ILS RWY 27 U/S', role, 'ILS RWY 27 U/S', '27', { fk });
    // NEGATIVE: at the departure the SID NOTAM keeps a line (no NOTAM loses its last line there)
    assert.ok(L(ICAO_SID, 'ORIG', { fk }).length >= 1 && L(ICAO_SID, 'ORIG', { fk }).every(x => x[0] !== 'HIDDEN'));
  });
});

test('TC-199-150 SYNTHETIC R4 an obstacle departure procedure: at each runway, General with none; departure only', () => {
  eachFormat(fk => {
    assert.deepEqual(L(ODP2, 'ORIG', { fk }), [['yellow', '09', 'DEPARTURE PROC RWY 09 — RNAV WITH GPS REQUIRED', false],
                                              ['yellow', '27', 'DEPARTURE PROC RWY 27 — RNAV WITH GPS REQUIRED', false]]);
    assert.deepEqual(L(ODP2, 'ORIG', { fk, gps: false }).map(x => [x[0], x[2]]), [['red', 'DEPARTURE PROC RWY 09 — NA, GPS NOT FILED'],
                                                                                ['red', 'DEPARTURE PROC RWY 27 — NA, GPS NOT FILED']]);
    assert.deepEqual(L(ODP0, 'ORIG', { fk }), [['yellow', 'GENERAL', 'DEPARTURE PROC — RNAV WITH GPS REQUIRED', false]]);
    assert.deepEqual(L(ODP0, 'ORIG', { fk, gps: false }), [['red', 'GENERAL', 'DEPARTURE PROC — NA, GPS NOT FILED', false]]);
    for (const role of ['DEST', 'ALT']) for (const s of [ODP2, ODP0, TKOF]) assertHidden(s, role, { fk });
    // NEGATIVE: no "APCH … RNAV WITH GPS REQUIRED" line from a departure NOTAM at the departure
    assert.ok(!L(ODP2, 'ORIG', { fk }).some(x => /^APCH\b/.test(x[2])));
  });
});

test('TC-199-151 SYNTHETIC R4 a missed approach: "<approach> — MISSED APCH CHANGE"; a climb figure replaces TKOF MIN; negatives', () => {
  const MA = 'IAP QUUX INTL, QUUXVILLE. ILS OR LOC RWY 27, AMDT 3... MISSED APCH: CLIMB TO 2000 THEN RIGHT TURN TO 4000 DIRECT QXW VORTAC AND HOLD, ZQX VOR U/S.';
  const MC = 'IAP QUUX INTL, QUUXVILLE. ILS OR LOC RWY 27, AMDT 3... MISSED APCH: CLIMB TO 2000 THEN DIRECT QXW VORTAC AND HOLD. +MISSED APCH REQUIRES MINIMUM CLIMB OF 350 FT PER NM TO 2000, ZQX VOR U/S.';
  const MC2 = 'IAP QUUX INTL, QUUXVILLE. ILS OR LOC RWY 27, AMDT 3... ILS OR LOC RWY 09, AMDT 1... MISSED APCH: CLIMB TO 2000 AND HOLD. MISSED APCH RWY 27 REQUIRES MINIMUM CLIMB OF 350 FT PER NM TO 2000. MISSED APCH RWY 09 REQUIRES MINIMUM CLIMB OF 410 FT PER NM TO 2000.';
  const SEG = 'DUE TO UNSERVICEABILITY OF DVOR AND DME ZQX THE FOLLOWING SEGMENTS OF INSTRUMENT APPROACH PROCEDURES NOT AVBL: ILS Z CAT II AND III OR LOC Z RWY 27: MISSED APPROACH, VOR RWY 27: MISSED APPROACH.';
  eachFormat(fk => {
    for (const role of ROLES) for (const wx of WEATHER) {
      assert.deepEqual(L(MA, role, { fk, wx }), [['yellow', '27', 'ILS OR LOC RWY 27 — MISSED APCH CHANGE', false]], 'the reason navaid has no line');
      assert.deepEqual(L(MC, role, { fk, wx }), [['yellow', '27', 'ILS OR LOC RWY 27 — MISSED APCH CHANGE, CLIMB 350FT/NM', false]], 'no TKOF MIN line');
      assert.deepEqual(L(MC2, role, { fk, wx }).map(x => x[2]).sort(),
        ['ILS OR LOC RWY 09 — MISSED APCH CHANGE, CLIMB 410FT/NM', 'ILS OR LOC RWY 27 — MISSED APCH CHANGE, CLIMB 350FT/NM'], 'each runway its own figure');
      // the trap: a missed approach of "ILS Z CAT II AND III OR LOC Z" is not CAT II/III out
      assert.deepEqual(L(SEG, role, { fk, wx }).map(x => [x[0], x[2], x[3]]),
        [['yellow', 'ILS Z CAT II AND III OR LOC Z RWY 27 — MISSED APCH CHANGE', false], ['yellow', 'VOR RWY 27 — MISSED APCH CHANGE', false]]);
    }
    // NEGATIVE: a real takeoff climb figure stays TKOF MIN at the departure
    assert.deepEqual(L(TKOF, 'ORIG', { fk }), [['yellow', '27', 'TKOF MIN RWY 27 350FT/NM', false]]);
  });
});

// ══ TC-199-152 … 153 traps ════════════════════════════════════════════════════════════════════════

test('TC-199-152 SYNTHETIC traps: the subject decides; obstacle NOTAMs; SID+STAR; closed runway; RNAV 1; "not affected"', () => {
  eachFormat(fk => {
    for (const role of ROLES) {
      // equipment "FOR DEPARTURE PROC" keeps its line on every card
      assert.deepEqual(L('ZQX VOR U/S FOR DEPARTURE PROC', role, { fk }), [['yellow', 'GENERAL', 'ZQX VOR U/S', false]]);
      // an obstacle NOTAM that mentions a SID or takeoff minimums: unchanged on every card
      for (const s of ['OBST CRANE 350FT AMSL 1NM S OF THR RWY 27. SID QZAXO2A AFFECTED. TAKEOFF MINIMUMS RWY 27 350 FT PER NM',
                       'TEMPO CRANE 400FT AMSL BTN PSN 0112N 00112E AND 0111N 00111E. SID QZAXO2A TAKEOFF MINIMA RAISED',
                       'SIDS RWY 27 QZAXO2A, QZUVE3A CLOSE-IN OBST BTN PSN 0112N 00112E AND 0111N 00111E, 155FT AMSL, MARKED AND LGTD.',
                       'RWY 09 AND 27: DEVIATION FM SID STRICTLY PROHIBITED UP TO 400FT AMSL DUE TO CRANES BTN PSN 0112N 00112E AND 0111N 00111E.']) {
        assert.deepEqual(L(s, role, { fk }), lines(ev(V15, notice(s, fk), role)), s);
        assert.ok(L(s, role, { fk }).every(x => x[0] !== 'HIDDEN'), s);
      }
      // the words "SID" in another word ("EITHER SIDE") make no SID NOTAM
      assert.ok(L('UA OPS WILL TAKE PLACE OPR WI 25M EITHER SIDE OF A LINE BTN PSN 0112N 00112E AND 0111N 00111E', role, { fk }).every(x => x[0] !== 'HIDDEN'));
    }
    for (const role of ['DEST', 'ALT']) {
      // a SID+STAR NOTAM, or one that also closes a runway, keeps its line on the arrival card
      assert.deepEqual(labels('SID QZAXO2A AND STAR QZUVE1B NOT AVBL', role, { fk }), ['STAR QZUVE1B CHANGE']);
      assert.deepEqual(L('SID QZAXO2A NOT AVBL DUE RWY 27 CLSD', role, { fk }), [['red', '27', 'RWY 27 CLSD', false]]);
      // "RNAV 1" in an arrival NOTAM is not runway 01
      for (const s of ['STAR QZUVE1B RNAV 1 REQUIRED', 'ARRIVAL ROUTE QZUVE RNAV 1 FROM ZQX']) {
        assert.ok(!L(s, role, { fk }).some(x => x[1] === '01' || /RWY 01/.test(x[2] || '')), s);
      }
      // the runways of an approach said to be not affected do not get that approach's name
      assert.deepEqual(L('IAP QUUX INTL. RNAV (GPS) RWY 09 AND ILS RWY 09 NOT AFFECTED. VOR RWY 27 NOT AVBL', role, { fk }).map(x => [x[1], x[2]]),
        [['27', 'VOR RWY 27 U/S']]);
    }
  });
});

test('TC-199-153 SYNTHETIC traps: an unreadable date keeps its flag and the R1 mark (D27, D61); different IDs are never merged (D43)', () => {
  for (const role of ROLES) {
    const raw = '- QZZQ Z9876/34 INVALID\nILS RWY 27 U/S';
    const out = ev(M, raw, role);
    const it = out.issues.find(i => i.notamRaw);
    assert.ok(it && it.dateUnreadable, 'shown, flagged');
    assert.ok(it.rows[0].rowLabel.startsWith(M.DATE_UNREADABLE_FLAG) && it.rows[0].text.startsWith(M.DATE_UNREADABLE_FLAG));
    assert.equal(it.rows[0].followsWeather, true, 'the R1 mark as well');
    const g = M.applyWeather(out, 'green').issues.find(i => i.notamRaw);
    assert.equal(g.rows[0].level, 'yellow');
    assert.ok(g.rows[0].rowLabel.startsWith(M.DATE_UNREADABLE_FLAG), 'the flag stays with the weather green');
    // a departure-only NOTAM with an unreadable date keeps its flag on the arrival card
    if (role !== 'ORIG') {
      const h = ev(M, '- QZZQ Z9877/34 INVALID\n' + ICAO_SID, role).issues.find(i => i.notamRaw);
      assert.ok(h.dateUnreadable && h.text.startsWith(M.DATE_UNREADABLE_FLAG) && h.rows.length === 0);
    }
    // D43: two IDs with the same text are two NOTAMs
    const two = ev(M, [notice('ILS RWY 27 U/S', false, 'Z0001/34'), notice('ILS RWY 27 U/S', false, 'Z0002/34')], role);
    assert.equal(two.issues.filter(i => i.notamRaw).length, 2);
    // NEGATIVE: the same NOTAM twice is one
    assert.equal(ev(M, [notice('ILS RWY 27 U/S'), notice('ILS RWY 27 U/S')], role).issues.filter(i => i.notamRaw).length, 1);
  }
});

// ══ TC-199-154 applyWeather ═══════════════════════════════════════════════════════════════════════

const snap = o => JSON.stringify(o, (k, v) => v instanceof Map ? ['Map', [...v]] : v);

test('TC-199-154 SYNTHETIC applyWeather(result, weatherLevel): green only; never changes its input; levels, colour, groups, worst', () => {
  const notams = [notice('ILS RWY 27 U/S', false, 'Z0001/34'), notice('NAV ILS RWY 09 DME U/S', false, 'Z0002/34'),
                  notice('ZQX VOR U/S', false, 'Z0003/34'), notice('INST APCH PROC RNP RWY 09 NOT AVBL', false, 'Z0004/34')];
  for (const role of ROLES) {
    const out = ev(M, notams, role);
    const before = snap(out);
    for (const wx of ['yellow', 'red', 'unknown', undefined, null, 'GREEN', '']) assert.equal(M.applyWeather(out, wx), out, String(wx));
    assert.equal(out.worst, 'red');
    const g = M.applyWeather(out, 'green');
    assert.equal(snap(out), before, 'the input is unchanged');
    assert.notEqual(g, out);
    assert.equal(g.worst, 'yellow', 'worst worked out again');
    const rows = g.issues.flatMap(i => i.rows);
    for (const r of rows.filter(x => x.followsWeather)) {
      assert.equal(r.level, 'yellow');
      assert.ok(!r.text.includes('nt-red') && r.text.includes('<span class="nt-yel">'), 'text colour');
    }
    assert.ok(rows.filter(x => !x.followsWeather).every(x => x.level === 'yellow'));
    for (const i of g.issues.filter(x => x.notamRaw)) assert.equal(i.level, i.rows.find(r => r.level === 'red') ? 'red' : i.rows[0].level, 'issue level');
    const grp = g.rwyGroups.get('RWY-27');
    assert.equal(grp.worst || grp.level, 'yellow');
    assert.ok(grp.items.every(it => rows.includes(it)), 'the groups hold the new rows');
    // NEGATIVE: a red row without the mark stays red with the weather green
    const closed = M.applyWeather(ev(M, [notice('RWY 27 CLSD'), notice('ILS RWY 09 U/S', false, 'Z0005/34')], role), 'green');
    assert.equal(closed.worst, 'red');
    assert.deepEqual(lines(closed).map(x => x[0]).sort(), ['red', 'yellow']);
    // nothing to change: the same result
    const empty = ev(M, [], role);
    assert.equal(M.applyWeather(empty, 'green').worst, empty.worst);
  }
});

// ══ TC-199-155 … 156 the 56 packages ══════════════════════════════════════════════════════════════

const { readManifest, importFixture } = require('../lib/app-path');
const { evalArgsFor } = require('../lib/v0-snapshots');
const AP = require('../../rules/aircraft-profile/aircraft-profile-v1.0.0.js');
function requireFixturesDir() {
  const d = process.env.PB_FIXTURES ? path.resolve(process.env.PB_FIXTURES) : path.join(ROOT, '..', 'pilotbrief-fixtures');
  if (!fs.existsSync(path.join(d, 'manifest.json'))) throw new Error('fixtures not found (set PB_FIXTURES or clone pilotbrief-fixtures beside the repo)');
  return d;
}
const rowsOf = (mod, a, wx) => {
  let r = mod.evalNotams(a.notamArr, a.evalRole, a.etaMin, AP.buildAcftProfile(a.acftType || ''), a.flightISO, a.depMin, AP.getWingspan, a.gpsFiled);
  return wx === undefined ? r : mod.applyWeather(r, wx);
};
const NAVAID = /(?:^|\s)(?:D?VOR(?:\/DME)?|DME|TACAN|D?VORTAC|NDB)(?: U\/S| DO NOT USE)$/;

// Criterion 2: each v1.15.0 line that is gone or lower in v1.16.0 is named by a rule of R1 to R4, and the line that
// takes its place is there. Returns the rule, or null (no rule: the test fails). No fixture text is printed.
const R4_DEP = /(?:DEPARTURE(?: PROC(?: RWY \S+)?)? — (?:RNAV WITH GPS REQUIRED|NA, GPS NOT FILED|LOST COMM: RNAV WITH GPS REQUIRED)|— MISSED APCH CHANGE\b|DEP$)/;
const BW_LINE = /(?: RWY \S+ U\/S$|^ILS DOWNGRADED\b|^LOC U\/S RWY|^ILS GS U\/S RWY|^ILS DME U\/S RWY|CAT II\/III N\/A$|^ILS DOWNGRADED|— MISSED APCH CHANGE\b|— RNAV WITH GPS REQUIRED$|— NA, GPS NOT FILED$|^GPS\/GNSS UNRELIABLE$|(?:D?VOR(?:\/DME)?|DME|TACAN|D?VORTAC|NDB) (?:U\/S|DO NOT USE)$|DEP$)/;
const NAV_TYPE = /(D?VOR(?:\/DME)?|D?VORTAC|TACAN|NDB|DME)(?= (?:U\/S|DO NOT USE)$)/;
function auditRule(ra, ib, role, raw, kind) {
  const L = ra.label || '', nb = ib.rows.map(r => r.label || '');
  if (!ib.rows.length) return role !== 'ORIG' && ib.departureOnly && ib.level === 'green' ? 'R4 departure-only' : null;
  if (kind === 'lower') return !ra.rwy && NAVAID.test(L) && ib.rows.some(r => r.label === L && r.level === 'yellow') ? 'R3 navaid yellow' : null;
  if (!ra.label) return nb.some(l => BW_LINE.test(l)) ? 'R1-R4 line in place of the text line' : null;
  // (R1 "ILS DME only": a runway DME line needs a DME out; else the approach's own line on that runway, or the
  // navaid with its DME named under General, R3)
  if (/^(?:ILS )?DME U\/S/.test(L)) return ib.rows.some(r => ra.rwy ? r.rwy === ra.rwy || !r.rwy && NAVAID.test(r.label || '') && /DME|VORTAC|TACAN/.test(r.label) : BW_LINE.test(r.label || '')) ? 'R1/R2 DME' : null;
  const nav = L.match(NAV_TYPE);
  if (nav && !ra.rwy) {
    if (ib.rows.some(r => !r.rwy && (r.label || '') !== L && (r.label || '').includes(nav[1]))) return 'R3 navaid named';
    return /\b(?:DUE|BECAUSE|OWING|SID|STAR|IAP|ODP|APCH|APPROACH|PROC(?:EDURES?)?|DEPARTURES?|DEP)\b/.test(raw) ? 'R3/R4 navaid reason' : null;
  }
  if (/^NAV DO NOT USE$/.test(L)) return ib.rows.some(r => !r.rwy && NAVAID.test(r.label || '')) ? 'R3 navaid named' : null;
  const pc = L.match(/^(.*) RWY (\S+) PROC CHANGE$/);
  if (pc) return ib.rows.some(r => r.rwy === pc[2] && (BW_LINE.test(r.label || '') || (r.label || '').startsWith(pc[1] + ' RWY ')))
    ? 'R1/R4 named chart or state covers PROC CHANGE' : null;
  if (/^TKOF MIN/.test(L)) return nb.some(l => /— MISSED APCH CHANGE, CLIMB/.test(l) || R4_DEP.test(l)) ? 'R4 climb figure or departure words' : null;
  if (/DEP$|— RNAV WITH GPS REQUIRED$/.test(L)) return nb.some(l => R4_DEP.test(l) && l !== L) ? 'R4 departure words' : null;
  return null;
}

test('TC-199-155 the 56 packages, each airport in its own role: every line gone or lower than v1.15.0 is named by a rule of R1 to R4', { timeout: 900000 }, async () => {
  const dir = requireFixturesDir();
  const man = readManifest(dir);
  assert.equal(man.fixtures.length, 56);
  let evaluations = 0, hidden = 0, lastLineLost = 0, changedByWx = 0, markedOnly = 0;
  const gone = new Map(), lower = new Map(), noRule = [];
  for (const [p, fx] of man.fixtures.entries()) {
    const imp = await importFixture(fx, dir);
    for (const apt of imp.app.getAllAirports()) {
      const a = evalArgsFor(imp, apt);
      if (!a) continue;
      evaluations++;
      const A = rowsOf(V15, a), B = rowsOf(M, a);
      const byKey = r => new Map(r.issues.filter(i => i.notamRaw).map(i => [i.notamKey, i]));
      const ma = byKey(A), mb = byKey(B);
      // the same NOTAMs (no fixture key is printed if this fails): nothing dropped by accident
      assert.ok(mb.size === ma.size && [...mb.keys()].every(k => ma.has(k)), 'the same NOTAMs in both results');
      for (const [k, ib] of mb) {
        const ia = ma.get(k);
        if (!ib.rows.length) hidden++;
        if (a.evalRole === 'ORIG' && !ib.rows.length && ia.rows.length) lastLineLost++;
        for (const ra of ia.rows) {
          const same = ib.rows.find(r => r.label === ra.label && (r.rwy || '') === (ra.rwy || ''));
          const kind = !same ? 'gone' : same.level === 'yellow' && ra.level === 'red' || same.level === 'green' && ra.level !== 'green' ? 'lower' : null;
          if (!kind) continue;
          const rule = auditRule(ra, ib, a.evalRole, ib.notamRaw, kind);
          if (!rule) { noRule.push(`P${p + 1} ${a.evalRole} ${kind}`); continue; }
          const m = kind === 'gone' ? gone : lower;
          m.set(rule, (m.get(rule) || 0) + 1);
        }
      }
      // the weather: yellow and red change nothing; green lowers only the marked rows
      for (const wx of ['yellow', 'red']) assert.equal(M.applyWeather(B, wx), B);
      const G = rowsOf(M, a, 'green');
      const gk = byKey(G);
      for (const [k, ib] of mb) ib.rows.forEach((r, i) => {
        const rg = gk.get(k).rows[i];
        if (r.level !== rg.level) { changedByWx++; if (r.followsWeather && r.level === 'red' && rg.level === 'yellow') markedOnly++; }
      });
    }
  }
  assert.equal(evaluations, 258);
  assert.deepEqual(noRule, [], 'every line gone or lower is named by a rule (package label, role, kind)');
  const sum = m => [...m.values()].reduce((x, y) => x + y, 0);
  // the counts of the report (RPT-NOTAM-BW01PR1Rebuild): gone 488, lower 6
  assert.equal(sum(gone), 488, JSON.stringify([...gone]));
  assert.equal(sum(lower), 6, JSON.stringify([...lower]));
  // 97: the 93 of PR 126, and 4 SID NOTAMs where the reader read only a departure fact (design § 6, correction 4)
  assert.equal(hidden, 97, 'departure-only NOTAMs on arrival cards');
  assert.equal(lastLineLost, 0, 'at the departure, no NOTAM loses its last line');
  assert.equal(changedByWx, markedOnly, 'green changes only the marked rows, red to yellow');
  assert.ok(markedOnly > 0);
  // NEGATIVE: a line gone without its replacement has no rule
  assert.equal(auditRule({ label: 'ILS RWY 27 PROC CHANGE', rwy: '27', level: 'yellow' }, { rows: [{ label: 'TWY A CLSD', level: 'yellow' }] }, 'DEST', '', 'gone'), null);
  assert.equal(auditRule({ label: 'ZQX VOR U/S', level: 'red' }, { rows: [{ label: 'TWY A CLSD', level: 'yellow' }] }, 'DEST', 'ZQX VOR U/S', 'gone'), null);
  assert.equal(auditRule({ label: 'RWY 27 CLSD', rwy: '27', level: 'red' }, { rows: [{ label: 'RWY 27 CLSD', rwy: '27', level: 'yellow' }] }, 'DEST', '', 'lower'), null);
});

test('TC-199-156 fixtures missing: the fixture test fails, it is never skipped', () => {
  const saved = process.env.PB_FIXTURES;
  process.env.PB_FIXTURES = path.join(ROOT, 'does-not-exist');
  try {
    assert.throws(() => requireFixturesDir(), /fixtures not found/);
  } finally { if (saved === undefined) delete process.env.PB_FIXTURES; else process.env.PB_FIXTURES = saved; }
});

// ══ TC-199-157 … 161 fix round 1 ═════════════════════════════════════════════════════════════════

// Every listed approach: red with the mark (yellow when the weather is green), and nothing more is claimed.
function assertListed(body, role, fk, want, rwys) {
  for (const label of want) assertFollowsWeather(body, role, label, label.match(/RWY (\S+) U\/S$/)[1], { fk });
  const got = labels(body, role, { fk });
  assert.ok(want.every(l => got.includes(l)), got.join());
  for (const r of rwys) {
    assert.ok(!got.some(l => l === `ILS RWY ${r} U/S` || /CAT II\/III N\/A$/.test(l)), 'nothing more is claimed: ' + got.join());
    assert.ok(!got.some(l => /PROC CHANGE$/.test(l)), 'the PROC CHANGE line is replaced: ' + got.join());
  }
}

test('TC-199-157 SYNTHETIC F-173 a list of approaches not available, the verb before it: each approach, each half, its own line', () => {
  const LIST = 'DUE TO UNSERVICEABILITY OF DVOR/DME ZQX THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ' +
    'ILS CAT II X OR LOC X RWY 27 (CAT A/B/C/D), ILS CAT II Y OR LOC Y RWY 27 (CAT A/B/C/D), VOR Z RWY 09 (CAT A/B/C/D).';
  const PAIR = 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z OR LOC Z RWY 27, RNP Y RWY 09.';
  const SID  = 'THE FOLLOWING PROCEDURES NOT AVAILABLE: SID QZAXO2A RWY 27, ILS Y RWY 27.';
  eachFormat(fk => {
    for (const role of ROLES) {
      assertListed(LIST, role, fk, ['ILS CAT II X RWY 27 U/S', 'LOC X RWY 27 U/S', 'ILS CAT II Y RWY 27 U/S', 'LOC Y RWY 27 U/S', 'VOR Z RWY 09 U/S'], ['27', '09']);
      assertListed(PAIR, role, fk, ['ILS Z RWY 27 U/S', 'LOC Z RWY 27 U/S', 'RNP Y RWY 09 U/S'], ['27', '09']);
      assertListed(SID, role, fk, ['ILS Y RWY 27 U/S'], ['27']);
      assert.ok(!labels(SID, role, { fk }).some(l => /QZAXO/.test(l)), 'the SID gets no approach line');
    }
  });
});

test('TC-199-158 SYNTHETIC F-173 a list in brackets with the verb after it', () => {
  const S = 'IAC-1 (NDB Z RWY 27), IAC-2 (ILS X CAT II RWY 27), IAC-3 (ILS W CAT I RWY 09) PROCEDURES ARE SUSPENDED';
  eachFormat(fk => {
    for (const role of ROLES) assertListed(S, role, fk, ['NDB Z RWY 27 U/S', 'ILS X CAT II RWY 27 U/S', 'ILS W CAT I RWY 09 U/S'], ['27', '09']);
    // NEGATIVE: the same list in service gives no U/S line
    for (const role of ROLES) assert.ok(!labels(S.replace('ARE SUSPENDED', 'ARE AVBL'), role, { fk }).some(l => /U\/S$/.test(l)));
  });
});

test('TC-199-159 SYNTHETIC F-173 one approach alone whose name holds a category: the same one line, with the mark', () => {
  eachFormat(fk => {
    for (const role of ROLES) {
      for (const [s, label] of [['ILS CAT II X RWY 27 SUSPENDED', 'ILS CAT II X RWY 27 U/S'], ['ILS X CAT II RWY 27 NOT AVBL', 'ILS X CAT II RWY 27 U/S'],
                                ['ILS W CAT I RWY 27 OUT OF SERVICE', 'ILS W CAT I RWY 27 U/S']]) {
        assertFollowsWeather(s, role, label, '27', { fk });
        assert.deepEqual(labels(s, role, { fk }), [label], 'one line: ' + s);
      }
      // NEGATIVE: that approach available is no U/S line
      assert.ok(!labels('ILS CAT II X RWY 27 AVBL', role, { fk }).some(l => /U\/S$/.test(l)));
    }
  });
});

test('TC-199-160 SYNTHETIC F-173 negatives: CAT II/III itself; a missed approach list; a changed approach; NA EXCEPT; a STAR in the list', () => {
  eachFormat(fk => {
    for (const role of ROLES) {
      // CAT II/III itself not available: today's line "… CAT II/III N/A", with the mark
      for (const [s, label] of [['ILS RWY 27 CAT II/III NOT AVBL', 'ILS RWY 27 CAT II/III N/A'], ['ILS Z CAT II AND III RWY 27 NOT AVBL', 'ILS RWY 27 CAT II/III N/A'],
                                ['ILS CAT II MINIMA NOT AVBL RWY 27', 'ILS CAT II RWY 27 CAT II/III N/A']]) {
        assertFollowsWeather(s, role, label, '27', { fk });
        assert.deepEqual(labels(s, role, { fk }), [label], 'no approach U/S line: ' + s);
      }
      // a list of approaches whose missed approach is not available: MISSED APCH CHANGE, yellow
      const MA = 'THE FOLLOWING SEGMENTS OF INSTRUMENT APPROACH PROCEDURES NOT AVBL: ILS Z CAT II AND III OR LOC Z RWY 27: MISSED APPROACH, VOR RWY 27: MISSED APPROACH.';
      for (const wx of WEATHER) assert.deepEqual(L(MA, role, { fk, wx }).map(x => [x[0], x[2]]),
        [['yellow', 'ILS Z CAT II AND III OR LOC Z RWY 27 — MISSED APCH CHANGE'], ['yellow', 'VOR RWY 27 — MISSED APCH CHANGE']]);
      // a changed approach in a list with amendment numbers, and NA EXCEPT FOR AIRCRAFT EQUIPPED: not out of service
      for (const s of ['FLW APPROACH PROCEDURES CHANGED DUE TO OBST: IAC RNP ILS/DME Z RWY27(QZZQ-5L-11), INTERMEDIATE APPROACH MOCA CHANGED.',
                       'IAP QUUX INTL. ILS OR LOC RWY 27, AMDT 3... RNAV (GPS) RWY 09, AMDT 2... PROCEDURE NA EXCEPT FOR AIRCRAFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS']) {
        assert.ok(L(s, role, { fk }).every(x => !/U\/S$/.test(x[2]) && !x[3]), s);
      }
      // a STAR in the list: no approach line
      const STAR = "DUE TO QUUX VOR/DME 'ZQX' U/S, FLW PROCEDURES U/S: STAR RWY27/09(QZZQ-9B):QUUX-2V, ZOBAK-2V.";
      assert.ok(!L(STAR, role, { fk }).some(x => /RWY (?:27|09) U\/S$/.test(x[2])), 'no approach line for a STAR');
    }
  });
});

test('TC-199-161 SYNTHETIC F-172 the name of a navaid: the name before the type first; an ordinary word after it is never a name', () => {
  const cases = [['ABC DVOR/DME DO NOT USE', 'ABC DVOR/DME DO NOT USE'], ['ABC VOR DO NOT USE', 'ABC VOR DO NOT USE'],
                 ['ABC VOR WILL BE OUT OF SERVICE', 'ABC VOR U/S'], ['ABC VORTAC HAS BEEN U/S', 'ABC VORTAC U/S'], ['ABC NDB TWR U/S', 'ABC NDB U/S'],
                 // the forms R3 already read keep their names
                 ['/ZQX/ NAV VOR U/S', 'ZQX VOR U/S'], ["VOR/DME 'ZQX' U/S", 'ZQX VOR/DME U/S'], ['DME ZQX CH70X U/S', 'ZQX DME U/S'],
                 ['QUUX DVOR/DME ZQX 114.10MHZ/CH88X ON MAINT. DO NOT USE, FALSE INDICATION POSS.', 'ZQX DVOR/DME DO NOT USE'],
                 ['TACAN ZQX/QUUX CH95X AZM U/S', 'ZQX TACAN U/S'], ["NDB 'ZQ' 224 U/S", 'ZQ NDB U/S']];
  eachFormat(fk => {
    for (const role of ROLES) for (const [s, label] of cases) assert.deepEqual(L(s, role, { fk }), [['yellow', 'GENERAL', label, false]], `${role}: ${s}`);
  });
  // NEGATIVE: the word ending the date line (EST, an estimated end) is never a name
  for (const role of ROLES) {
    const raw = '- QZZQ Z9876/34 10MAY0200-15MAY0900 EST\nTACAN ZQX/QUUX CH95X AZM U/S';
    assert.deepEqual(lines(ev(M, raw, role)), [['yellow', 'GENERAL', 'ZQX TACAN U/S', false]]);
    assert.deepEqual(lines(ev(M, '- QZZQ Z9876/34 10MAY0200-15MAY0900 EST\nVOR U/S', role)), [['yellow', 'GENERAL', 'VOR U/S', false]]);
  }
});

// ══ TC-199-162 … 164 correction to fix round 1 ════════════════════════════════════════════════════

test('TC-199-162 SYNTHETIC an unlettered pair is one chart: one line "ILS OR LOC RWY nn U/S"; a lettered pair is two', () => {
  const FORMS = [['THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS OR LOC RWY 27, VOR Z RWY 09.', 'VOR Z RWY 09 U/S'],
                 ['IAC-1 (ILS OR LOC RWY 27), IAC-2 (NDB Z RWY 09) PROCEDURES ARE SUSPENDED', 'NDB Z RWY 09 U/S']];
  eachFormat(fk => {
    for (const role of ROLES) {
      for (const [s, other] of FORMS) {
        assertListed(s, role, fk, ['ILS OR LOC RWY 27 U/S', other], ['27', '09']);
        assert.deepEqual(labels(s, role, { fk }).sort(), ['ILS OR LOC RWY 27 U/S', other].sort(), 'no ILS U/S, no LOC U/S of its own: ' + s);
      }
      // an unlettered pair with categories is one chart too
      const CAT = 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS CAT II AND III OR LOC RWY 27.';
      assertListed(CAT, role, fk, ['ILS CAT II AND III OR LOC RWY 27 U/S'], ['27']);
      assert.deepEqual(labels(CAT, role, { fk }), ['ILS CAT II AND III OR LOC RWY 27 U/S']);
      // NEGATIVE: a lettered pair is two charts, two lines
      const LET = 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z OR LOC Z RWY 27.';
      assert.deepEqual(labels(LET, role, { fk }).sort(), ['ILS Z RWY 27 U/S', 'LOC Z RWY 27 U/S']);
    }
  });
});

test('TC-199-163 SYNTHETIC a name with two categories counts like one; alone, the ILS with two categories reports CAT II/III', () => {
  const LISTS = [
    ['THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z CAT II AND III OR LOC Z RWY 27, VOR Z RWY 09.',
     ['ILS Z CAT II AND III RWY 27 U/S', 'LOC Z RWY 27 U/S', 'VOR Z RWY 09 U/S']],
    ['THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z CAT II/III RWY 27, VOR Z RWY 09.', ['ILS Z CAT II/III RWY 27 U/S', 'VOR Z RWY 09 U/S']],
    ['IAC-1 (ILS Z CAT II AND III OR LOC Z RWY 27), IAC-2 (ILS Z CAT II/III RWY 09) PROCEDURES ARE SUSPENDED',
     ['ILS Z CAT II AND III RWY 27 U/S', 'LOC Z RWY 27 U/S', 'ILS Z CAT II/III RWY 09 U/S']],
    // a pair on its own
    ['ILS Z CAT II AND III OR LOC Z RWY 27 NOT AVBL', ['ILS Z CAT II AND III RWY 27 U/S', 'LOC Z RWY 27 U/S']],
    ['ILS Z CAT II/III OR LOC Z RWY 27 NOT AVBL', ['ILS Z CAT II/III RWY 27 U/S', 'LOC Z RWY 27 U/S']],
  ];
  eachFormat(fk => {
    for (const role of ROLES) {
      for (const [s, want] of LISTS) {
        assertListed(s, role, fk, want, ['27', '09']);
        const got = labels(s, role, { fk });
        assert.deepEqual(got.slice().sort(), want.slice().sort(), s);
        assert.ok(!got.some(l => /CAT II\/III N\/A$|DOWNGRADED|PROC CHANGE$/.test(l)), 'never CAT II/III N/A, a downgrade or PROC CHANGE: ' + got.join());
      }
      // NEGATIVE (unchanged): alone, an ILS whose name holds two categories, or CAT II/III after the runway, reports CAT II/III itself
      for (const s of ['ILS Z CAT II AND III RWY 27 NOT AVBL', 'ILS Z CAT II/III RWY 27 NOT AVBL', 'ILS RWY 27 CAT II/III NOT AVBL']) {
        assertFollowsWeather(s, role, 'ILS RWY 27 CAT II/III N/A', '27', { fk });
        assert.deepEqual(labels(s, role, { fk }), ['ILS RWY 27 CAT II/III N/A'], s);
      }
    }
  });
});

test('TC-199-164 SYNTHETIC a navaid ident has at most 3 letters; a 4-letter word before or after the type is not one', () => {
  const cases = [['QUUX VOR/DME ZQX U/S', 'ZQX VOR/DME U/S'], ['QUUX VOR/DME ZQX 114.1MHZ U/S', 'ZQX VOR/DME U/S'],
                 ["QUUX VOR/DME 'ZQX' U/S", 'ZQX VOR/DME U/S'], ['QUUX DVORTAC ZQX OUT OF SERVICE', 'ZQX DVORTAC U/S'],
                 // NEGATIVE: a 4-letter word is never the name, before or after the type
                 ['ZQXA VOR U/S', 'VOR U/S'], ['VOR ZQXA U/S', 'VOR U/S'],
                 // NEGATIVE: a 3-letter name before the type stays the name
                 ['ABC VOR U/S', 'ABC VOR U/S'], ['ZQX NDB DO NOT USE', 'ZQX NDB DO NOT USE']];
  eachFormat(fk => {
    for (const role of ROLES) for (const wx of WEATHER) for (const [s, label] of cases) {
      assert.deepEqual(L(s, role, { fk, wx }), [['yellow', 'GENERAL', label, false]], `${role} ${wx}: ${s}`);
    }
  });
});

// ══ TC-199-165 … 166 fix round 2 ═════════════════════════════════════════════════════════════════

// [source, wording, gps filed, ORIG lines, DEST lines (an alternate too), lower than v1.15.0 because of].
// A line is "level|where|label"; a * after the level is the R1 mark (it follows the weather). All made up.
// QA1 N8 and T5 (an unreadable date; two IDs, the same text) are TC-199-153.
const TABLE = [
  ['QA1 E1', 'ILS RWY 27 U/S', undefined, ['red*|27|ILS RWY 27 U/S'], ['red*|27|ILS RWY 27 U/S'], ''],
  ['QA1 E2', 'ILS RWY 27 ON TEST, DO NOT USE', undefined, ['red*|27|ILS RWY 27 U/S'], ['red*|27|ILS RWY 27 U/S'], ''],
  ['QA1 E3', 'ILS RWY 27 UNUSABLE DUE FLIGHT CALIBRATION', undefined, ['red*|27|ILS RWY 27 U/S'], ['red*|27|ILS RWY 27 U/S'], ''],
  ['QA1 E3', 'ILS RWY 27 NOT AVBL DUE FLIGHT CALIBRATION', undefined, ['red*|27|ILS RWY 27 U/S'], ['red*|27|ILS RWY 27 U/S'], ''],
  ['QA1 E4', 'ILS-LOC,GP,DME FOR RWY 27-U/S', undefined, ['red*|27|ILS RWY 27 U/S'], ['red*|27|ILS RWY 27 U/S'], ''],
  ['QA1 E5', 'ILS RWY 27 LOC/GP/DME U/S', undefined, ['red*|27|ILS RWY 27 U/S'], ['red*|27|ILS RWY 27 U/S'], ''],
  ['QA1 E5', 'THE ILS/DME FOR RWY 27 WILL BE UNSERVICEABLE', undefined, ['red*|27|ILS RWY 27 U/S'], ['red*|27|ILS RWY 27 U/S'], ''],
  ['QA1 E6', 'ILS RWY 27 GP U/S', undefined, ['red*|27|ILS GS U/S RWY 27 (LOC ONLY)'], ['red*|27|ILS GS U/S RWY 27 (LOC ONLY)'], ''],
  ['QA1 E6', 'GLIDE PATH RWY 27 U/S', undefined, ['red*|27|ILS GS U/S RWY 27 (LOC ONLY)'], ['red*|27|ILS GS U/S RWY 27 (LOC ONLY)'], ''],
  ['QA1 E7', 'LOCALIZER RWY 27 U/S', undefined, ['red*|27|LOC U/S RWY 27'], ['red*|27|LOC U/S RWY 27'], ''],
  ['QA1 E8', 'ILS RWY 27 CAT II/III NOT AVBL', undefined, ['red*|27|ILS RWY 27 CAT II/III N/A'], ['red*|27|ILS RWY 27 CAT II/III N/A'], ''],
  ['QA1 E9', 'ILS RWY 27 U/S. CAT II/III NOT AVBL', undefined, ['red*|27|ILS RWY 27 U/S','red*|27|ILS RWY 27 CAT II/III N/A'], ['red*|27|ILS RWY 27 U/S','red*|27|ILS RWY 27 CAT II/III N/A'], ''],
  ['QA1 E10', 'ILS RWY 27 DOWNGRADED TO CAT I', undefined, ['red*|27|ILS DOWNGRADED RWY 27'], ['red*|27|ILS DOWNGRADED RWY 27'], ''],
  ['QA1 E11', 'APCH PROC RNP RWY 09 NOT AVBL', undefined, ['red*|09|RNP RWY 09 U/S'], ['red*|09|RNP RWY 09 U/S'], ''],
  ['QA1 E12', 'IAP VOR RWY 09 NOT AVBL', undefined, ['red*|09|VOR RWY 09 U/S'], ['red*|09|VOR RWY 09 U/S'], ''],
  ['QA1 E13', 'GLS RWY 09 SUSPENDED', undefined, ['red*|09|GLS RWY 09 U/S'], ['red*|09|GLS RWY 09 U/S'], ''],
  ['QA1 E13', 'RNAV (GPS) RWY 09 NOT AVBL', undefined, ['red*|09|RNAV (GPS) RWY 09 U/S'], ['red*|09|RNAV (GPS) RWY 09 U/S'], ''],
  ['QA1 E13', 'IAP NDB RWY 09 U/S', undefined, ['red*|09|NDB RWY 09 U/S'], ['red*|09|NDB RWY 09 U/S'], ''],
  ['QA1 E13', 'SRA RWY 09 NOT AVBL', undefined, ['red*|09|SRA RWY 09 U/S'], ['red*|09|SRA RWY 09 U/S'], ''],
  ['QA1 E14', 'ILS RWY 27 DME U/S', undefined, ['yellow|27|ILS DME U/S RWY 27'], ['yellow|27|ILS DME U/S RWY 27'], ''],
  ['QA1 N1', 'ILS RWY 27 RESTORED', undefined, ['yellow|27|ILS RWY 27 PROC CHANGE'], ['yellow|27|ILS RWY 27 PROC CHANGE'], ''],
  ['QA1 N1', 'ILS RWY 27 IN SERVICE', undefined, ['yellow|GENERAL|null'], ['yellow|GENERAL|null'], ''],
  ['QA1 N2', 'IAP ILS OR LOC RWY 27, AMDT 3. DA RAISED TO 300FT', undefined, ['yellow|27|ILS OR LOC RWY 27 PROC CHANGE'], ['yellow|27|ILS OR LOC RWY 27 PROC CHANGE'], ''],
  ['QA1 N3', 'LPV MINIMA RWY 09 NOT AVBL', undefined, ['yellow|09|LPV RWY 09 PROC CHANGE'], ['yellow|09|LPV RWY 09 PROC CHANGE'], ''],
  ['QA1 N3', 'CIRCLING NA', undefined, ['yellow|GENERAL|null'], ['yellow|GENERAL|null'], ''],
  ['QA1 N3', 'OM RWY 27 U/S', undefined, ['yellow|GENERAL|null'], ['yellow|27|OM/LOM U/S RWY 27'], ''],
  ['QA1 N4', 'RWY 27 CLSD', undefined, ['red|27|RWY 27 CLSD'], ['red|27|RWY 27 CLSD'], ''],
  ['QA1 N5', 'ILS RWY 27 U/S. RWY 09 CLSD', undefined, ['red|09|RWY 09 CLSD','red*|27|ILS RWY 27 U/S'], ['red|09|RWY 09 CLSD','red*|27|ILS RWY 27 U/S'], ''],
  ['QA1 N6', 'GPS U/S', undefined, ['yellow|GENERAL|null'], ['red|GENERAL|GPS/GNSS U/S — RNAV N/A'], ''],
  ['QA1 N6', 'GPS NOT AVBL', undefined, ['yellow|GENERAL|null'], ['red|GENERAL|GPS/GNSS U/S — RNAV N/A'], ''],
  ['QA1 N7', 'RNAV SID QZAXO2A RWY 27 NOT AVBL', false, ['yellow|SID|QZAXO2A DEP'], ['HIDDEN'], 'R4'],
  ['QA1 R3a', 'ZQX VOR U/S', undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], 'R3'],
  ['QA1 R3b', 'ZQX DVOR/DME DO NOT USE', undefined, ['yellow|GENERAL|ZQX DVOR/DME DO NOT USE'], ['yellow|GENERAL|ZQX DVOR/DME DO NOT USE'], 'R3'],
  ['QA1 R3c', '/ZQX/ NAV VOR U/S', undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], 'R3'],
  ['QA1 R3c', 'VOR/DME \'ZQX\' U/S', undefined, ['yellow|GENERAL|ZQX VOR/DME U/S'], ['yellow|GENERAL|ZQX VOR/DME U/S'], ''],
  ['QA1 R3c', 'DME ZQX U/S', undefined, ['yellow|GENERAL|ZQX DME U/S'], ['yellow|GENERAL|ZQX DME U/S'], ''],
  ['QA1 R3c', 'ZQX DVORTAC OUT OF SERVICE', undefined, ['yellow|GENERAL|ZQX DVORTAC U/S'], ['yellow|GENERAL|ZQX DVORTAC U/S'], ''],
  ['QA1 R3c', 'ZQX TACAN UNRELIABLE', undefined, ['yellow|GENERAL|ZQX TACAN DO NOT USE'], ['yellow|GENERAL|ZQX TACAN DO NOT USE'], ''],
  ['QA1 R3c', 'ZQX NDB ON TEST', undefined, ['yellow|GENERAL|ZQX NDB DO NOT USE'], ['yellow|GENERAL|ZQX NDB DO NOT USE'], ''],
  ['QA1 R3d', 'AZM DME U/S', undefined, ['yellow|GENERAL|DME U/S'], ['yellow|GENERAL|DME U/S'], ''],
  ['QA1 R3e', 'GPS UNRELIABLE', undefined, ['yellow|GENERAL|GPS/GNSS UNRELIABLE'], ['yellow|GENERAL|GPS/GNSS UNRELIABLE'], ''],
  ['QA1 R3e', 'GNSS JAMMING', undefined, ['yellow|GENERAL|GPS/GNSS UNRELIABLE'], ['yellow|GENERAL|GPS/GNSS UNRELIABLE'], 'R3'],
  ['QA1 R3e', 'GNSS SPOOFING', undefined, ['yellow|GENERAL|GPS/GNSS UNRELIABLE'], ['yellow|GENERAL|GPS/GNSS UNRELIABLE'], ''],
  ['QA1 R3e', 'GNSS INTERFERENCE', undefined, ['yellow|GENERAL|GPS/GNSS UNRELIABLE'], ['yellow|GENERAL|GPS/GNSS UNRELIABLE'], ''],
  ['QA1 R3e', 'GNSS DEGRADED', undefined, ['yellow|GENERAL|GPS/GNSS UNRELIABLE'], ['yellow|GENERAL|GPS/GNSS UNRELIABLE'], ''],
  ['QA1 R3n', 'ZQX VOR IN SERVICE', undefined, ['yellow|GENERAL|null'], ['yellow|GENERAL|null'], ''],
  ['QA1 R3p', 'PAPI RWY 27 DO NOT USE', undefined, ['yellow|GENERAL|null'], ['red|GENERAL|NAV DO NOT USE'], ''],
  ['QA1 R3p', 'TWY A DO NOT USE', undefined, ['yellow|GENERAL|null'], ['red|GENERAL|NAV DO NOT USE'], ''],
  ['QA1 R3p', 'RWY 27 DO NOT USE', undefined, ['yellow|GENERAL|null'], ['red|GENERAL|NAV DO NOT USE'], ''],
  ['QA1 F-172', 'ABC VORTAC TWR U/S', undefined, ['yellow|GENERAL|ABC VORTAC U/S'], ['yellow|GENERAL|ABC VORTAC U/S'], ''],
  ['QA1 R4d', 'IAP ILS OR LOC RWY 09 MISSED APPROACH CHANGED DUE ZQX VOR U/S', undefined, ['yellow|09|ILS OR LOC RWY 09 — MISSED APCH CHANGE'], ['yellow|09|ILS OR LOC RWY 09 — MISSED APCH CHANGE'], ''],
  ['QA1 R4e', 'IAP ILS OR LOC RWY 09, AMDT 2. MISSED APPROACH: MINIMUM CLIMB OF 350 FT PER NM TO 3000.', undefined, ['yellow|09|ILS OR LOC RWY 09 — MISSED APCH CHANGE, CLIMB 350FT/NM'], ['yellow|09|ILS OR LOC RWY 09 — MISSED APCH CHANGE, CLIMB 350FT/NM'], ''],
  ['QA1 R4f', 'TAKEOFF MINIMUMS RWY 09: STANDARD WITH MINIMUM CLIMB OF 400 FT PER NM TO 2000', undefined, ['yellow|09|TKOF MIN RWY 09 400FT/NM'], ['HIDDEN'], 'R4'],
  ['QA1 R4g', 'STAR QUUX1A RNAV 1 REQUIRED', undefined, ['yellow|GENERAL|null'], ['yellow|GENERAL|null'], ''],
  ['QA1 T1', 'ZQX VOR U/S FOR DEPARTURE PROC', undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], 'R3'],
  ['QA1 T2', 'CRANE 250FT AGL 1NM SW OF RWY 27 THR AFFECTS SID QZAXO2A', undefined, [], [], ''],
  ['QA1 T2', 'SID QZAXO2A AND STAR QUUX1A NOT AVBL', undefined, ['yellow|SID|QZAXO2A DEP'], ['yellow|STAR|STAR QUUX1A CHANGE'], ''],
  ['QA1 T2', 'SID QZAXO2A NOT AVBL DUE RWY 09 CLSD', undefined, ['yellow|SID|QZAXO2A DEP','red|09|RWY 09 CLSD'], ['red|09|RWY 09 CLSD'], ''],
  ['QA1 T3', 'ILS Z CAT II AND III OR LOC Z RWY 09: MISSED APPROACH NOT AVBL', undefined, ['yellow|09|LOC Z RWY 09 — MISSED APCH CHANGE'], ['yellow|09|LOC Z RWY 09 — MISSED APCH CHANGE'], ''],
  ['QA1 T4', 'ILS RWY 09 NOT AFFECTED. RNAV (GPS) RWY 27 NOT AVBL', undefined, ['red*|27|RNAV (GPS) RWY 27 U/S'], ['red*|27|RNAV (GPS) RWY 27 U/S'], ''],
  ['QA1 T6', 'TWY A-CLSD', undefined, ['yellow|GENERAL|TWY A CLSD'], ['yellow|GENERAL|TWY A CLSD'], ''],
  ['QA1 T6', 'PAPI RWY 09-U/S', undefined, ['yellow|09|PAPI/VASI U/S RWY 09'], ['yellow|09|PAPI/VASI U/S RWY 09'], ''],
  ['QA1 T6', 'RWY 09-CLSD', undefined, ['red|09|RWY 09 CLSD'], ['red|09|RWY 09 CLSD'], ''],
  ['FIX1 F-173', 'DUE TO UNSERVICEABILITY OF DVOR/DME ZQX THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS CAT II X OR LOC X RWY 27 (CAT A/B/C/D), ILS CAT II Y OR LOC Y RWY 27 (CAT A/B/C/D), VOR Z RWY 09 (CAT A/B/C/D).', undefined, ['red*|27|LOC X RWY 27 U/S','red*|27|LOC Y RWY 27 U/S','red*|09|VOR Z RWY 09 U/S','red*|27|ILS CAT II X RWY 27 U/S','red*|27|ILS CAT II Y RWY 27 U/S'], ['red*|27|LOC X RWY 27 U/S','red*|27|LOC Y RWY 27 U/S','red*|09|VOR Z RWY 09 U/S','red*|27|ILS CAT II X RWY 27 U/S','red*|27|ILS CAT II Y RWY 27 U/S'], ''],
  ['FIX1 F-173', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z OR LOC Z RWY 27, RNP Y RWY 09.', undefined, ['red*|27|LOC Z RWY 27 U/S','red*|09|RNP Y RWY 09 U/S','red*|27|ILS Z RWY 27 U/S'], ['red*|27|LOC Z RWY 27 U/S','red*|09|RNP Y RWY 09 U/S','red*|27|ILS Z RWY 27 U/S'], ''],
  ['FIX1 F-173', 'THE FOLLOWING PROCEDURES NOT AVAILABLE: SID QZAXO2A RWY 27, ILS Y RWY 27.', undefined, ['red*|27|ILS Y RWY 27 U/S'], ['red*|27|ILS Y RWY 27 U/S'], ''],
  ['FIX1 F-173', 'IAC-1 (NDB Z RWY 27), IAC-2 (ILS X CAT II RWY 27), IAC-3 (ILS W CAT I RWY 09) PROCEDURES ARE SUSPENDED', undefined, ['red*|27|NDB Z RWY 27 U/S','red*|27|ILS X CAT II RWY 27 U/S','red*|09|ILS W CAT I RWY 09 U/S'], ['red*|27|NDB Z RWY 27 U/S','red*|27|ILS X CAT II RWY 27 U/S','red*|09|ILS W CAT I RWY 09 U/S'], ''],
  ['FIX1 F-173', 'IAC-1 (NDB Z RWY 27), IAC-2 (ILS X CAT II RWY 27), IAC-3 (ILS W CAT I RWY 09) PROCEDURES ARE AVBL', undefined, ['yellow|27|NDB Z RWY 27 PROC CHANGE'], ['yellow|27|NDB Z RWY 27 PROC CHANGE'], ''],
  ['FIX1 F-173', 'ILS CAT II X RWY 27 SUSPENDED', undefined, ['red*|27|ILS CAT II X RWY 27 U/S'], ['red*|27|ILS CAT II X RWY 27 U/S'], ''],
  ['FIX1 F-173', 'ILS X CAT II RWY 27 NOT AVBL', undefined, ['red*|27|ILS X CAT II RWY 27 U/S'], ['red*|27|ILS X CAT II RWY 27 U/S'], ''],
  ['FIX1 F-173', 'ILS W CAT I RWY 27 OUT OF SERVICE', undefined, ['red*|27|ILS W CAT I RWY 27 U/S'], ['red*|27|ILS W CAT I RWY 27 U/S'], ''],
  ['FIX1 F-173', 'ILS CAT II X RWY 27 AVBL', undefined, ['yellow|27|ILS CAT II X RWY 27 PROC CHANGE'], ['yellow|27|ILS CAT II X RWY 27 PROC CHANGE'], ''],
  ['FIX1 F-173', 'ILS Z CAT II AND III RWY 27 NOT AVBL', undefined, ['red*|27|ILS RWY 27 CAT II/III N/A'], ['red*|27|ILS RWY 27 CAT II/III N/A'], ''],
  ['FIX1 F-173', 'ILS CAT II MINIMA NOT AVBL RWY 27', undefined, ['red*|27|ILS CAT II RWY 27 CAT II/III N/A'], ['red*|27|ILS CAT II RWY 27 CAT II/III N/A'], ''],
  ['FIX1 F-173', 'THE FOLLOWING SEGMENTS OF INSTRUMENT APPROACH PROCEDURES NOT AVBL: ILS Z CAT II AND III OR LOC Z RWY 27: MISSED APPROACH, VOR RWY 27: MISSED APPROACH.', undefined, ['yellow|27|ILS Z CAT II AND III OR LOC Z RWY 27 — MISSED APCH CHANGE','yellow|27|VOR RWY 27 — MISSED APCH CHANGE'], ['yellow|27|ILS Z CAT II AND III OR LOC Z RWY 27 — MISSED APCH CHANGE','yellow|27|VOR RWY 27 — MISSED APCH CHANGE'], ''],
  ['FIX1 F-173', 'FLW APPROACH PROCEDURES CHANGED DUE TO OBST: IAC RNP ILS/DME Z RWY27(QZZQ-5L-11), INTERMEDIATE APPROACH MOCA CHANGED.', undefined, ['yellow|27|ILS/DME Z RWY 27 PROC CHANGE'], ['yellow|27|ILS/DME Z RWY 27 PROC CHANGE'], ''],
  ['FIX1 F-173', 'IAP QUUX INTL. ILS OR LOC RWY 27, AMDT 3... RNAV (GPS) RWY 09, AMDT 2... PROCEDURE NA EXCEPT FOR AIRCRAFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS', undefined, ['yellow|27|ILS OR LOC RWY 27 — RNAV WITH GPS REQUIRED','yellow|09|RNAV (GPS) RWY 09 — RNAV WITH GPS REQUIRED'], ['yellow|27|ILS OR LOC RWY 27 — RNAV WITH GPS REQUIRED','yellow|09|RNAV (GPS) RWY 09 — RNAV WITH GPS REQUIRED'], ''],
  ['FIX1 F-173', 'DUE TO QUUX VOR/DME \'ZQX\' U/S, FLW PROCEDURES U/S: STAR RWY27/09(QZZQ-9B):QUUX-2V, ZOBAK-2V.', undefined, ['yellow|GENERAL|ZQX VOR/DME U/S'], ['yellow|GENERAL|ZQX VOR/DME U/S'], ''],
  ['FIX1 F-172', 'ABC DVOR/DME DO NOT USE', undefined, ['yellow|GENERAL|ABC DVOR/DME DO NOT USE'], ['yellow|GENERAL|ABC DVOR/DME DO NOT USE'], 'R3'],
  ['FIX1 F-172', 'ABC VOR DO NOT USE', undefined, ['yellow|GENERAL|ABC VOR DO NOT USE'], ['yellow|GENERAL|ABC VOR DO NOT USE'], 'R3'],
  ['FIX1 F-172', 'ABC VOR WILL BE OUT OF SERVICE', undefined, ['yellow|GENERAL|ABC VOR U/S'], ['yellow|GENERAL|ABC VOR U/S'], ''],
  ['FIX1 F-172', 'ABC VORTAC HAS BEEN U/S', undefined, ['yellow|GENERAL|ABC VORTAC U/S'], ['yellow|GENERAL|ABC VORTAC U/S'], ''],
  ['FIX1 F-172', 'ABC NDB TWR U/S', undefined, ['yellow|GENERAL|ABC NDB U/S'], ['yellow|GENERAL|ABC NDB U/S'], ''],
  ['FIX1 F-172', 'DME ZQX CH70X U/S', undefined, ['yellow|GENERAL|ZQX DME U/S'], ['yellow|GENERAL|ZQX DME U/S'], ''],
  ['FIX1 F-172', 'QUUX DVOR/DME ZQX 114.10MHZ/CH88X ON MAINT. DO NOT USE, FALSE INDICATION POSS.', undefined, ['yellow|GENERAL|ZQX DVOR/DME DO NOT USE'], ['yellow|GENERAL|ZQX DVOR/DME DO NOT USE'], 'R3'],
  ['FIX1 F-172', 'TACAN ZQX/QUUX CH95X AZM U/S', undefined, ['yellow|GENERAL|ZQX TACAN U/S'], ['yellow|GENERAL|ZQX TACAN U/S'], ''],
  ['FIX1 F-172', 'NDB \'ZQ\' 224 U/S', undefined, ['yellow|GENERAL|ZQ NDB U/S'], ['yellow|GENERAL|ZQ NDB U/S'], ''],
  ['CORR 1', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS OR LOC RWY 27, VOR Z RWY 09.', undefined, ['red*|27|ILS OR LOC RWY 27 U/S','red*|09|VOR Z RWY 09 U/S'], ['red*|27|ILS OR LOC RWY 27 U/S','red*|09|VOR Z RWY 09 U/S'], ''],
  ['CORR 1', 'IAC-1 (ILS OR LOC RWY 27), IAC-2 (NDB Z RWY 09) PROCEDURES ARE SUSPENDED', undefined, ['red*|27|ILS OR LOC RWY 27 U/S','red*|09|NDB Z RWY 09 U/S'], ['red*|27|ILS OR LOC RWY 27 U/S','red*|09|NDB Z RWY 09 U/S'], ''],
  ['CORR 1', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS CAT II AND III OR LOC RWY 27.', undefined, ['red*|27|ILS CAT II AND III OR LOC RWY 27 U/S'], ['red*|27|ILS CAT II AND III OR LOC RWY 27 U/S'], ''],
  ['CORR 2', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z CAT II AND III OR LOC Z RWY 27, VOR Z RWY 09.', undefined, ['red*|27|LOC Z RWY 27 U/S','red*|09|VOR Z RWY 09 U/S','red*|27|ILS Z CAT II AND III RWY 27 U/S'], ['red*|27|LOC Z RWY 27 U/S','red*|09|VOR Z RWY 09 U/S','red*|27|ILS Z CAT II AND III RWY 27 U/S'], ''],
  ['CORR 2', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z CAT II/III RWY 27, VOR Z RWY 09.', undefined, ['red*|09|VOR Z RWY 09 U/S','red*|27|ILS Z CAT II/III RWY 27 U/S'], ['red*|09|VOR Z RWY 09 U/S','red*|27|ILS Z CAT II/III RWY 27 U/S'], ''],
  ['CORR 2', 'IAC-1 (ILS Z CAT II AND III OR LOC Z RWY 27), IAC-2 (ILS Z CAT II/III RWY 09) PROCEDURES ARE SUSPENDED', undefined, ['red*|27|ILS Z CAT II AND III RWY 27 U/S','red*|27|LOC Z RWY 27 U/S','red*|09|ILS Z CAT II/III RWY 09 U/S'], ['red*|27|ILS Z CAT II AND III RWY 27 U/S','red*|27|LOC Z RWY 27 U/S','red*|09|ILS Z CAT II/III RWY 09 U/S'], ''],
  ['CORR 2', 'ILS Z CAT II AND III OR LOC Z RWY 27 NOT AVBL', undefined, ['red*|27|LOC Z RWY 27 U/S','red*|27|ILS Z CAT II AND III RWY 27 U/S'], ['red*|27|LOC Z RWY 27 U/S','red*|27|ILS Z CAT II AND III RWY 27 U/S'], ''],
  ['CORR 2', 'ILS Z CAT II/III OR LOC Z RWY 27 NOT AVBL', undefined, ['red*|27|LOC Z RWY 27 U/S','red*|27|ILS Z CAT II/III RWY 27 U/S'], ['red*|27|LOC Z RWY 27 U/S','red*|27|ILS Z CAT II/III RWY 27 U/S'], ''],
  ['CORR 2', 'ILS Z CAT II/III RWY 27 NOT AVBL', undefined, ['red*|27|ILS RWY 27 CAT II/III N/A'], ['red*|27|ILS RWY 27 CAT II/III N/A'], ''],
  ['CORR 3', 'QUUX VOR/DME ZQX U/S', undefined, ['yellow|GENERAL|ZQX VOR/DME U/S'], ['yellow|GENERAL|ZQX VOR/DME U/S'], ''],
  ['CORR 3', 'QUUX VOR/DME ZQX 114.1MHZ U/S', undefined, ['yellow|GENERAL|ZQX VOR/DME U/S'], ['yellow|GENERAL|ZQX VOR/DME U/S'], ''],
  ['CORR 3', 'QUUX VOR/DME \'ZQX\' U/S', undefined, ['yellow|GENERAL|ZQX VOR/DME U/S'], ['yellow|GENERAL|ZQX VOR/DME U/S'], ''],
  ['CORR 3', 'QUUX DVORTAC ZQX OUT OF SERVICE', undefined, ['yellow|GENERAL|ZQX DVORTAC U/S'], ['yellow|GENERAL|ZQX DVORTAC U/S'], ''],
  ['CORR 3', 'ZQXA VOR U/S', undefined, ['yellow|GENERAL|VOR U/S'], ['yellow|GENERAL|VOR U/S'], 'R3'],
  ['CORR 3', 'VOR ZQXA U/S', undefined, ['yellow|GENERAL|VOR U/S'], ['yellow|GENERAL|VOR U/S'], ''],
  ['CORR 3', 'ZQX NDB DO NOT USE', undefined, ['yellow|GENERAL|ZQX NDB DO NOT USE'], ['yellow|GENERAL|ZQX NDB DO NOT USE'], 'R3'],
  ['QA2 F-174', 'ILS CAT II X RWY 27 SUSPENDED. ILS RWY 09 CAT III UNSERVICEABLE.', undefined, ['red*|27|ILS CAT II X RWY 27 U/S','red*|09|ILS RWY 09 CAT II/III N/A'], ['red*|27|ILS CAT II X RWY 27 U/S','red*|09|ILS RWY 09 CAT II/III N/A'], ''],
  ['FIX2 F-174', 'ILS RWY 09 CAT III UNSERVICEABLE', undefined, ['red*|09|ILS RWY 09 CAT II/III N/A'], ['red*|09|ILS RWY 09 CAT II/III N/A'], ''],
  ['FIX2 F-174', 'ILS RWY 09 CAT III OUT OF SERVICE', undefined, ['red*|09|ILS RWY 09 CAT II/III N/A'], ['red*|09|ILS RWY 09 CAT II/III N/A'], ''],
  ['FIX2 F-174', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS CAT II X RWY 27. ILS RWY 09 CAT III UNSERVICEABLE.', undefined, ['red*|09|ILS RWY 09 CAT II/III N/A','red*|27|ILS CAT II X RWY 27 U/S'], ['red*|09|ILS RWY 09 CAT II/III N/A','red*|27|ILS CAT II X RWY 27 U/S'], ''],
  ['QA2 F-175', 'THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ILS X RWY 27, VOR RWY 09.', undefined, ['yellow|27|ILS X RWY 27 — MISSED APCH CHANGE','yellow|09|VOR RWY 09 — MISSED APCH CHANGE'], ['yellow|27|ILS X RWY 27 — MISSED APCH CHANGE','yellow|09|VOR RWY 09 — MISSED APCH CHANGE'], ''],
  ['QA2 F-175', 'IAC-1 (ILS X CAT II RWY 27), IAC-2 (VOR Z RWY 09) MISSED APPROACH PROCEDURES ARE SUSPENDED', undefined, ['yellow|27|ILS X CAT II RWY 27 — MISSED APCH CHANGE','yellow|09|VOR Z RWY 09 — MISSED APCH CHANGE'], ['yellow|27|ILS X CAT II RWY 27 — MISSED APCH CHANGE','yellow|09|VOR Z RWY 09 — MISSED APCH CHANGE'], 'R4'],
  ['QA2 F-175', 'THE FOLLOWING CIRCLING PROCEDURES NOT AVAILABLE: ILS X RWY 27, VOR RWY 09.', undefined, ['yellow|27|ILS X RWY 27 PROC CHANGE','yellow|09|VOR RWY 09 PROC CHANGE'], ['yellow|27|ILS X RWY 27 PROC CHANGE','yellow|09|VOR RWY 09 PROC CHANGE'], ''],
  ['QA2 F-175', 'THE FOLLOWING CAT II PROCEDURES NOT AVAILABLE: ILS RWY 27, ILS RWY 09.', undefined, ['red*|27|ILS RWY 27 CAT II/III N/A','red*|09|ILS RWY 09 CAT II/III N/A'], ['red*|27|ILS RWY 27 CAT II/III N/A','red*|09|ILS RWY 09 CAT II/III N/A'], ''],
  ['FIX2 F-175', 'THE FOLLOWING CAT III PROCEDURES NOT AVAILABLE: ILS Z RWY 27.', undefined, ['red*|27|ILS RWY 27 CAT II/III N/A'], ['red*|27|ILS RWY 27 CAT II/III N/A'], ''],
  ['FIX2 F-175', 'THE FOLLOWING CAT II AND III PROCEDURES NOT AVAILABLE: ILS Z RWY 27.', undefined, ['red*|27|ILS RWY 27 CAT II/III N/A'], ['red*|27|ILS RWY 27 CAT II/III N/A'], ''],
  ['FIX2 F-175', 'IAC-1 (ILS Z RWY 27), IAC-2 (ILS Y RWY 09) CAT II PROCEDURES ARE SUSPENDED', undefined, ['red*|27|ILS RWY 27 CAT II/III N/A','red*|09|ILS RWY 09 CAT II/III N/A'], ['red*|27|ILS RWY 27 CAT II/III N/A','red*|09|ILS RWY 09 CAT II/III N/A'], ''],
  ['FIX2 F-175', 'IAC-1 (ILS Z RWY 27), IAC-2 (VOR Y RWY 09) CIRCLING PROCEDURES ARE SUSPENDED', undefined, ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR Y RWY 09 U/S'], ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR Y RWY 09 U/S'], ''],
  ['QA2 F-176', 'ENR NAV VOR ZQX U/S', undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], ''],
  ['QA2 F-176', 'TWR VOR ZQX U/S', undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], ''],
  ['QA2 F-176', 'APT VOR ZQX U/S', undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], ''],
  ['QA2 F-176', 'RNG VOR ZQX U/S', undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], ''],
  ['FIX2 F-176', 'ANT VOR ZQX U/S', undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], ''],
  ['FIX2 F-176', 'ABC VOR ZQX U/S', undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], ''],
  ['QA2 F-172', 'QOLA VOR DO NOT USE', undefined, ['yellow|GENERAL|VOR DO NOT USE'], ['yellow|GENERAL|VOR DO NOT USE'], 'R3'],
  ['QA2 F-172', 'QOLA NDB MAY BE UNRELIABLE', undefined, ['yellow|GENERAL|NDB DO NOT USE'], ['yellow|GENERAL|NDB DO NOT USE'], ''],
  ['QA2 F-172', 'NDB HAS FAILED. DO NOT USE', undefined, ['yellow|GENERAL|null'], ['yellow|GENERAL|NDB DO NOT USE'], 'R3'],
  ['FIX2 F-172', 'VOR DO NOT USE', undefined, ['yellow|GENERAL|VOR DO NOT USE'], ['yellow|GENERAL|VOR DO NOT USE'], 'R3'],
  ['FIX2 F-172', 'ABC NDB HAD FAILED', undefined, ['yellow|GENERAL|null'], ['yellow|GENERAL|null'], ''],
  ['FIX2 F-172', 'ABC VOR CAN NOT BE USED', undefined, ['yellow|GENERAL|null'], ['yellow|GENERAL|null'], ''],
  ['FIX2 F-172', 'ABC VOR WAS U/S', undefined, ['yellow|GENERAL|ABC VOR U/S'], ['yellow|GENERAL|ABC VOR U/S'], ''],
  ['FIX2 F-172', 'ABC VOR NOW U/S', undefined, ['yellow|GENERAL|ABC VOR U/S'], ['yellow|GENERAL|ABC VOR U/S'], ''],
  ['QA2 F-172', 'DUE WIP VOR U/S', undefined, ['yellow|GENERAL|VOR U/S'], ['yellow|GENERAL|VOR U/S'], 'R3'],
  ['QA2 F-172', 'VOR TWR U/S', undefined, ['yellow|GENERAL|VOR U/S'], ['yellow|GENERAL|VOR U/S'], ''],
  ['QA2', 'RWY 27 AND RWY 09 RNAV INST APCH PROCEDURES ARE NOT AVBL', undefined, ['yellow|27|APCH RWY 27 PROC CHANGE','yellow|09|APCH RWY 09 PROC CHANGE'], ['yellow|27|APCH RWY 27 PROC CHANGE','yellow|09|APCH RWY 09 PROC CHANGE'], ''],
  ['QA2 F-177', 'ILS CAT II AND III OR LOC RWY 27 NOT AVBL', undefined, ['red*|27|ILS CAT II AND III OR LOC RWY 27 U/S'], ['red*|27|ILS CAT II AND III OR LOC RWY 27 U/S'], ''],
  ['QA2 F-177', 'ILS CAT II OR LOC RWY 27 NOT AVBL', undefined, ['red*|27|ILS CAT II OR LOC RWY 27 U/S'], ['red*|27|ILS CAT II OR LOC RWY 27 U/S'], ''],
  ['FIX2 F-177', 'ILS OR LOC RWY 27 NOT AVBL', undefined, ['red*|27|ILS OR LOC RWY 27 U/S'], ['red*|27|ILS OR LOC RWY 27 U/S'], ''],

  // correction to fix round 2: a list runs on over its own layout, and each way it ends ("end")
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 27. 2. VOR RWY 09.', undefined, ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: A. ILS Z RWY 27. B. VOR RWY 09.', undefined, ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1) ILS Z RWY 27. 2) VOR RWY 09.', undefined, ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: - ILS Z RWY 27. - VOR RWY 09.', undefined, ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27. VOR RWY 09.', undefined, ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27... VOR RWY 09...', undefined, ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 25, 2. VOR RWY 07.', undefined, ['red*|25|ILS Z RWY 25 U/S','red*|07|VOR RWY 07 U/S'], ['red*|25|ILS Z RWY 25 U/S','red*|07|VOR RWY 07 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 25, 2. VOR RWY 02.', undefined, ['red*|25|ILS Z RWY 25 U/S','red*|02|VOR RWY 02 U/S'], ['red*|25|ILS Z RWY 25 U/S','red*|02|VOR RWY 02 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1.ILS Z RWY 27(QZZQ-10A). 2.VOR RWY 09(QZZQ-10D).', undefined, ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C end', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27. ILS RWY 09 CAT II/III NOT AVBL.', undefined, ['red*|09|ILS RWY 09 CAT II/III N/A','red*|27|ILS Z RWY 27 U/S'], ['red*|09|ILS RWY 09 CAT II/III N/A','red*|27|ILS Z RWY 27 U/S'], ''],
  ['FIX2C end', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27. RNP RWY 09 AVBL.', undefined, ['yellow|09|RNP RWY 09 PROC CHANGE','red*|27|ILS Z RWY 27 U/S'], ['yellow|09|RNP RWY 09 PROC CHANGE','red*|27|ILS Z RWY 27 U/S'], ''],
  ['FIX2C end', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 27. 2. VOR RWY 09. RNP RWY 18 AVBL.', undefined, ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C end', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: A. ILS Z RWY 27. B. VOR RWY 09. ILS RWY 18 CAT II/III NOT AVBL.', undefined, ['red*|18|ILS RWY 18 CAT II/III N/A','red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['red*|18|ILS RWY 18 CAT II/III N/A','red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C end', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1) ILS Z RWY 27. 2) VOR RWY 09. RNP RWY 18 AVBL.', undefined, ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C end', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: - ILS Z RWY 27. - VOR RWY 09. RNP RWY 18 AVBL.', undefined, ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C end', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27... VOR RWY 09... RNP RWY 18 AVBL.', undefined, ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS Z RWY 27 U/S','red*|09|VOR RWY 09 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: 1. ILS X RWY 27. 2. VOR RWY 09.', undefined, ['yellow|27|ILS X RWY 27 — MISSED APCH CHANGE','yellow|09|VOR RWY 09 — MISSED APCH CHANGE'], ['yellow|27|ILS X RWY 27 — MISSED APCH CHANGE','yellow|09|VOR RWY 09 — MISSED APCH CHANGE'], ''],
  ['FIX2C end', 'THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: 1. ILS X RWY 27. 2. VOR RWY 09. RNP RWY 18 NOT AVBL.', undefined, ['red*|18|RNP RWY 18 U/S','yellow|27|ILS X RWY 27 — MISSED APCH CHANGE','yellow|09|VOR RWY 09 — MISSED APCH CHANGE'], ['red*|18|RNP RWY 18 U/S','yellow|27|ILS X RWY 27 — MISSED APCH CHANGE','yellow|09|VOR RWY 09 — MISSED APCH CHANGE'], ''],
  ['FIX2C', 'THE FOLLOWING CIRCLING PROCEDURES NOT AVAILABLE: 1. ILS X RWY 27. 2. VOR RWY 09.', undefined, ['yellow|27|ILS X RWY 27 PROC CHANGE','yellow|09|VOR RWY 09 PROC CHANGE'], ['yellow|27|ILS X RWY 27 PROC CHANGE','yellow|09|VOR RWY 09 PROC CHANGE'], ''],
  ['FIX2C end', 'THE FOLLOWING CIRCLING PROCEDURES NOT AVAILABLE: - ILS X RWY 27. - VOR RWY 09. RNP RWY 18 NOT AVBL.', undefined, ['yellow|27|ILS X RWY 27 PROC CHANGE','yellow|09|VOR RWY 09 PROC CHANGE','red*|18|RNP RWY 18 U/S'], ['yellow|27|ILS X RWY 27 PROC CHANGE','yellow|09|VOR RWY 09 PROC CHANGE','red*|18|RNP RWY 18 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING CAT II PROCEDURES NOT AVAILABLE: 1. ILS RWY 27. 2. ILS RWY 09.', undefined, ['red*|27|ILS RWY 27 CAT II/III N/A','red*|09|ILS RWY 09 CAT II/III N/A'], ['red*|27|ILS RWY 27 CAT II/III N/A','red*|09|ILS RWY 09 CAT II/III N/A'], ''],
  ['FIX2C end', 'THE FOLLOWING CAT II PROCEDURES NOT AVAILABLE: A. ILS RWY 27. B. ILS RWY 09. RNP RWY 18 AVBL.', undefined, ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS RWY 27 CAT II/III N/A','red*|09|ILS RWY 09 CAT II/III N/A'], ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS RWY 27 CAT II/III N/A','red*|09|ILS RWY 09 CAT II/III N/A'], ''],
  ['FIX2C', '1. IAC-1 (ILS Z RWY 27). 2. IAC-2 (VOR Y RWY 09) PROCEDURES ARE SUSPENDED', undefined, ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR Y RWY 09 U/S'], ['red*|27|ILS Z RWY 27 U/S','red*|09|VOR Y RWY 09 U/S'], ''],
  // BW01 PR1 rebuild: changed expected value (was red* "RNP RWY 18 U/S"): a sentence with its own state is its own
  // statement (design § 2); an approach reported available is not out (R1), so it keeps its yellow line, as the rows above
  ['FIX2C end', 'RNP RWY 18 AVBL. IAC-1 (ILS Z RWY 27), IAC-2 (VOR Y RWY 09) PROCEDURES ARE SUSPENDED', undefined, ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS Z RWY 27 U/S','red*|09|VOR Y RWY 09 U/S'], ['yellow|18|RNP RWY 18 PROC CHANGE','red*|27|ILS Z RWY 27 U/S','red*|09|VOR Y RWY 09 U/S'], 'R1'],
  ['FIX2C end', 'ILS RWY 18 CAT II/III NOT AVBL. IAC-1 (ILS Z RWY 27), IAC-2 (VOR Y RWY 09) PROCEDURES ARE SUSPENDED', undefined, ['red*|18|ILS RWY 18 CAT II/III N/A','red*|27|ILS Z RWY 27 U/S','red*|09|VOR Y RWY 09 U/S'], ['red*|18|ILS RWY 18 CAT II/III N/A','red*|27|ILS Z RWY 27 U/S','red*|09|VOR Y RWY 09 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 09, 27. VOR RWY 18.', undefined, ['red*|09|ILS Z RWY 09 U/S','red*|27|ILS Z RWY 27 U/S','red*|18|VOR RWY 18 U/S'], ['red*|09|ILS Z RWY 09 U/S','red*|27|ILS Z RWY 27 U/S','red*|18|VOR RWY 18 U/S'], ''],
  ['FIX2C', 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 02. 2. VOR RWY 09.', undefined, ['red*|02|ILS Z RWY 02 U/S','red*|09|VOR RWY 09 U/S'], ['red*|02|ILS Z RWY 02 U/S','red*|09|VOR RWY 09 U/S'], ''],
  // fix round 3 (F-174, F-175, F-177 … F-181): no sentence changes the line of another sentence ("neg": negative)
  ['FIX3 F-178', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 27. RWY 19/01 CLSD.", undefined, ['red*|27|ILS Z RWY 27 U/S','red|01|RWY 01 CLSD','red|19|RWY 19 CLSD'], ['red*|27|ILS Z RWY 27 U/S','red|01|RWY 01 CLSD','red|19|RWY 19 CLSD'], ''],
  ['FIX3 F-178', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 27. 2. VOR RWY 09. RWYS 02 AND 20 CLSD.", undefined, ['red*|09|VOR RWY 09 U/S','red*|27|ILS Z RWY 27 U/S','red|02|RWY 02 CLSD','red|20|RWY 20 CLSD'], ['red*|09|VOR RWY 09 U/S','red*|27|ILS Z RWY 27 U/S','red|02|RWY 02 CLSD','red|20|RWY 20 CLSD'], ''],
  ['FIX3 F-178', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 27. 2. VOR RWY 09. ILS 02 U/S.", undefined, ['red*|02|ILS RWY 02 U/S','red*|09|VOR RWY 09 U/S','red*|27|ILS Z RWY 27 U/S'], ['red*|02|ILS RWY 02 U/S','red*|09|VOR RWY 09 U/S','red*|27|ILS Z RWY 27 U/S'], ''],
  ['FIX3 F-178', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 27. ILS RWY 01 U/S.", undefined, ['red*|01|ILS RWY 01 U/S','red*|27|ILS Z RWY 27 U/S'], ['red*|01|ILS RWY 01 U/S','red*|27|ILS Z RWY 27 U/S'], ''],
  ['FIX3 F-178', "RWY 19/01 CLSD. THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 27.", undefined, ['red*|27|ILS Z RWY 27 U/S','red|01|RWY 01 CLSD','red|19|RWY 19 CLSD'], ['red*|27|ILS Z RWY 27 U/S','red|01|RWY 01 CLSD','red|19|RWY 19 CLSD'], ''],
  ['FIX3 F-178 neg', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 27. 2. VOR RWY 09. RWY 18 CLSD.", undefined, ['red*|09|VOR RWY 09 U/S','red*|27|ILS Z RWY 27 U/S','red|18|RWY 18 CLSD'], ['red*|09|VOR RWY 09 U/S','red*|27|ILS Z RWY 27 U/S','red|18|RWY 18 CLSD'], ''],
  ['FIX3 F-179', "ILS RWY 27 U/S. THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ILS RWY 27.", undefined, ['red*|27|ILS RWY 27 U/S','yellow|27|ILS RWY 27 — MISSED APCH CHANGE'], ['red*|27|ILS RWY 27 U/S','yellow|27|ILS RWY 27 — MISSED APCH CHANGE'], ''],
  // BW01 PR1 rebuild: changed expected value (the NOTAM-text line added): the text line of another statement stays
  // beside a BW01 line (Q1, Exec answer to the design report)
  ['FIX3 F-179', "ILS RWY 27 U/S. THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ILS RWY 27. FUEL NOT AVBL.", undefined, ['red*|27|ILS RWY 27 U/S','yellow|27|ILS RWY 27 — MISSED APCH CHANGE','yellow|GENERAL|null'], ['red*|27|ILS RWY 27 U/S','yellow|27|ILS RWY 27 — MISSED APCH CHANGE','yellow|GENERAL|null'], ''],
  ['FIX3 F-179', "THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ILS RWY 27. ILS RWY 27 U/S.", undefined, ['red*|27|ILS RWY 27 U/S','yellow|27|ILS RWY 27 — MISSED APCH CHANGE'], ['red*|27|ILS RWY 27 U/S','yellow|27|ILS RWY 27 — MISSED APCH CHANGE'], ''],
  ['FIX3 F-179 neg', "THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ILS RWY 27, VOR RWY 09.", undefined, ['yellow|09|VOR RWY 09 — MISSED APCH CHANGE','yellow|27|ILS RWY 27 — MISSED APCH CHANGE'], ['yellow|09|VOR RWY 09 — MISSED APCH CHANGE','yellow|27|ILS RWY 27 — MISSED APCH CHANGE'], ''],
  ['FIX3 F-181', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27. ZQX VOR U/S.", undefined, ['red*|27|ILS Z RWY 27 U/S','yellow|GENERAL|ZQX VOR U/S'], ['red*|27|ILS Z RWY 27 U/S','yellow|GENERAL|ZQX VOR U/S'], ''],
  ['FIX3 F-181', "ZQX NDB U/S. THE FOLLOWING CIRCLING PROCEDURES NOT AVAILABLE: VOR RWY 09.", undefined, ['yellow|09|VOR RWY 09 PROC CHANGE','yellow|GENERAL|ZQX NDB U/S'], ['yellow|09|VOR RWY 09 PROC CHANGE','yellow|GENERAL|ZQX NDB U/S'], ''],
  ['FIX3 F-181', "THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ILS RWY 27. ZQX DME U/S.", undefined, ['yellow|27|ILS RWY 27 — MISSED APCH CHANGE','yellow|GENERAL|ZQX DME U/S'], ['yellow|27|ILS RWY 27 — MISSED APCH CHANGE','yellow|GENERAL|ZQX DME U/S'], ''],
  ['FIX3 F-181', "THE FOLLOWING CAT II PROCEDURES NOT AVAILABLE: ILS RWY 27. ZQX VORTAC U/S.", undefined, ['red*|27|ILS RWY 27 CAT II/III N/A','yellow|GENERAL|ZQX VORTAC U/S'], ['red*|27|ILS RWY 27 CAT II/III N/A','yellow|GENERAL|ZQX VORTAC U/S'], ''],
  ['FIX3 F-181', "ZQX VOR U/S. THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: 1. ILS Z RWY 27. 2. VOR RWY 09.", undefined, ['red*|09|VOR RWY 09 U/S','red*|27|ILS Z RWY 27 U/S','yellow|GENERAL|ZQX VOR U/S'], ['red*|09|VOR RWY 09 U/S','red*|27|ILS Z RWY 27 U/S','yellow|GENERAL|ZQX VOR U/S'], ''],
  ['FIX3 F-181 neg', "IAP QZZQ INTL. ILS RWY 27, AMDT 2... DME REQUIRED, ZQX VOR U/S.", undefined, ['yellow|27|ILS RWY 27 PROC CHANGE'], ['yellow|27|ILS RWY 27 PROC CHANGE'], ''],
  ['FIX3 F-181 neg', "IAP QZZQ INTL. NDB RWY 27, AMDT 1B... FIX MINIMUMS NA. ZQX DME OTS.", undefined, ['yellow|27|NDB RWY 27 PROC CHANGE'], ['yellow|27|NDB RWY 27 PROC CHANGE'], ''],
  ['FIX3 F-181 neg', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27 DUE TO ZQX VOR U/S.", undefined, ['red*|27|ILS Z RWY 27 U/S'], ['red*|27|ILS Z RWY 27 U/S'], ''],
  ['FIX3 F-174', "ILS CAT II X RWY 27 SUSPENDED. CAT III UNSERVICEABLE RWY 09.", undefined, ['red*|09|ILS RWY 09 CAT II/III N/A','red*|27|ILS CAT II X RWY 27 U/S'], ['red*|09|ILS RWY 09 CAT II/III N/A','red*|27|ILS CAT II X RWY 27 U/S'], ''],
  ['FIX3 F-174', "ILS RWY 27 CAT II/III NOT AVBL. CAT III UNSERVICEABLE RWY 09.", undefined, ['red*|09|ILS RWY 09 CAT II/III N/A','red*|27|ILS RWY 27 CAT II/III N/A'], ['red*|09|ILS RWY 09 CAT II/III N/A','red*|27|ILS RWY 27 CAT II/III N/A'], ''],
  ['FIX3 F-174', "RWY 09 CAT II/III NOT AVBL. RWY 27 CAT III NOT AVBL.", undefined, ['red*|09|APCH RWY 09 CAT II/III N/A','red*|27|APCH RWY 27 CAT II/III N/A'], ['red*|09|APCH RWY 09 CAT II/III N/A','red*|27|APCH RWY 27 CAT II/III N/A'], ''],
  ['FIX3 F-174 neg', "ILS CAT II X RWY 27 SUSPENDED.", undefined, ['red*|27|ILS CAT II X RWY 27 U/S'], ['red*|27|ILS CAT II X RWY 27 U/S'], ''],
  ['FIX3 F-175', "THE FOLLOWING PRECISION APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27.", undefined, ['red*|27|ILS Z RWY 27 U/S'], ['red*|27|ILS Z RWY 27 U/S'], ''],
  ['FIX3 F-175', "THE FOLLOWING NON-PRECISION APPROACH PROCEDURES NOT AVAILABLE: VOR RWY 09, RNP RWY 27.", undefined, ['red*|09|VOR RWY 09 U/S','red*|27|RNP RWY 27 U/S'], ['red*|09|VOR RWY 09 U/S','red*|27|RNP RWY 27 U/S'], ''],
  ['FIX3 F-175', "THE FOLLOWING STANDARD APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27.", undefined, ['red*|27|ILS Z RWY 27 U/S'], ['red*|27|ILS Z RWY 27 U/S'], ''],
  ['FIX3 F-175', "THE FOLLOWING STANDARD INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27.", undefined, ['red*|27|ILS Z RWY 27 U/S'], ['red*|27|ILS Z RWY 27 U/S'], ''],
  ['FIX3 F-175 neg', "THE FOLLOWING STANDARD ARRIVAL PROCEDURES NOT AVAILABLE: QZAXO1A.", undefined, ['yellow|GENERAL|null'], ['yellow|GENERAL|null'], ''],
  ['FIX3 F-177', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS CAT II OR LOC RWY 27.", undefined, ['red*|27|ILS CAT II OR LOC RWY 27 U/S'], ['red*|27|ILS CAT II OR LOC RWY 27 U/S'], ''],
  ['FIX3 F-177', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS CAT II OR LOC RWY 27, VOR RWY 09.", undefined, ['red*|09|VOR RWY 09 U/S','red*|27|ILS CAT II OR LOC RWY 27 U/S'], ['red*|09|VOR RWY 09 U/S','red*|27|ILS CAT II OR LOC RWY 27 U/S'], ''],
  ['FIX3 F-177 neg', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z CAT II OR LOC Z RWY 27.", undefined, ['red*|27|ILS Z CAT II RWY 27 U/S','red*|27|LOC Z RWY 27 U/S'], ['red*|27|ILS Z CAT II RWY 27 U/S','red*|27|LOC Z RWY 27 U/S'], ''],
  ['FIX3 F-180', "VORTAC SUN 115.0MHZ U/S", undefined, ['yellow|GENERAL|SUN VORTAC U/S'], ['yellow|GENERAL|SUN VORTAC U/S'], ''],
  ['FIX3 F-180', "SUN VOR/DME U/S", undefined, ['yellow|GENERAL|SUN VOR/DME U/S'], ['yellow|GENERAL|SUN VOR/DME U/S'], ''],
  ['FIX3 F-180', "VORTAC HAS 113.5MHZ U/S", undefined, ['yellow|GENERAL|HAS VORTAC U/S'], ['yellow|GENERAL|HAS VORTAC U/S'], ''],
  ['FIX3 F-180', "VORTAC 'TWR' 113.5MHZ U/S", undefined, ['yellow|GENERAL|TWR VORTAC U/S'], ['yellow|GENERAL|TWR VORTAC U/S'], ''],
  ['FIX3 F-180', "NDB MAR 350KHZ U/S", undefined, ['yellow|GENERAL|MAR NDB U/S'], ['yellow|GENERAL|MAR NDB U/S'], ''],
  ['FIX3 F-180', "MAR NDB U/S", undefined, ['yellow|GENERAL|MAR NDB U/S'], ['yellow|GENERAL|MAR NDB U/S'], 'R3'],
  ['FIX3 F-180 neg', "VOR/DME MAY BE U/S", undefined, ['yellow|GENERAL|VOR/DME U/S'], ['yellow|GENERAL|VOR/DME U/S'], ''],
  ['FIX3 F-180 neg', "ZQX VOR U/S SUN 12 MAY", undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], 'R3'],
  ['FIX3 F-180 neg', "MON 12 VOR U/S", undefined, ['yellow|GENERAL|VOR U/S'], ['yellow|GENERAL|VOR U/S'], 'R3'],
  ['FIX3 rule', "IAP QZZQ INTL. ILS OR LOC RWY 09, AMDT 2... ILS RWY 09 (CAT II AND III), AMDT 2... MISSED APCH: CLIMB TO 3000 ON HEADING 090.", undefined, ['yellow|09|ILS OR LOC RWY 09 — MISSED APCH CHANGE','yellow|09|ILS RWY 09 — MISSED APCH CHANGE'], ['yellow|09|ILS OR LOC RWY 09 — MISSED APCH CHANGE','yellow|09|ILS RWY 09 — MISSED APCH CHANGE'], ''],
  ['FIX3 rule', "ZQX DVORTAC 116.20MHZ ON MAINT. DO NOT USE, FALSE INDICATION POSS.", undefined, ['yellow|GENERAL|ZQX DVORTAC DO NOT USE'], ['yellow|GENERAL|ZQX DVORTAC DO NOT USE'], 'R3'],
  // BW01 PR1 rebuild: changed expected value (the third line "ZQX VOR/DME U/S" at the destination gone): the heading of
  // numbered items is part of its items, a navaid in it the subject of each (design § 2: "2 facts, both named")
  ['FIX3 rule', "ZQX VOR/DME LIMITATION AS FLW: 1.VOR U/S BEYOND 30NM ON RADIAL 027. 2.DME U/S BEYOND 20NM ON RADIAL 027.", undefined, ['yellow|GENERAL|ZQX DME U/S','yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX DME U/S','yellow|GENERAL|ZQX VOR U/S'], 'R3'],
  ['FIX3 rule', "RWY 09 CLSD. ILS RWY 27 U/S.", undefined, ['red*|27|ILS RWY 27 U/S','red|09|RWY 09 CLSD'], ['red*|27|ILS RWY 27 U/S','red|09|RWY 09 CLSD'], ''],
  ['FIX3 rule', "ILS RWY 27 U/S. RWY 27 CLSD.", undefined, ['red*|27|ILS RWY 27 U/S','red|27|RWY 27 CLSD'], ['red*|27|ILS RWY 27 U/S','red|27|RWY 27 CLSD'], ''],
  // fix round 3, its own code review: a reason in a sentence of its own; numbered statements; a date beside NAV
  ['FIX3 review neg', "RNAV RWY 09 APCH NOT AVBL. DUE TO ZQX VOR U/S.", undefined, ['red*|09|RNAV RWY 09 U/S'], ['red*|09|RNAV RWY 09 U/S'], ''],
  ['FIX3 review neg', "THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27. DUE TO ZQX VOR U/S.", undefined, ['red*|27|ILS Z RWY 27 U/S'], ['red*|27|ILS Z RWY 27 U/S'], ''],
  ['FIX3 review', "AD OPS: 1. RNAV RWY 09 APCH NOT AVBL DUE TO ZQX VOR U/S. 2. QXW NDB U/S.", undefined, ['red*|09|RNAV RWY 09 U/S','yellow|GENERAL|QXW NDB U/S'], ['red*|09|RNAV RWY 09 U/S','yellow|GENERAL|QXW NDB U/S'], ''],
  ['FIX3 review neg', "12 SUN NAV VOR U/S", undefined, ['yellow|GENERAL|VOR U/S'], ['yellow|GENERAL|VOR U/S'], 'R3'],
  ['FIX3 review', "SUN NAV VOR U/S", undefined, ['yellow|GENERAL|SUN VOR U/S'], ['yellow|GENERAL|SUN VOR U/S'], 'R3'],
  // ── BW01 PR1 rebuild (design § 3, § 8; the nine corrections): expected lines written from R1 to R4 ──
  // F-183: two lists on the same chart and runway, a missed approach and an approach out, are two statements (correction 2)
  ['F-183', 'THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ILS Y RWY 27. THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ILS Y RWY 27, RNP Z RWY 27.', undefined,
    ['yellow|27|ILS Y RWY 27 — MISSED APCH CHANGE','red*|27|ILS Y RWY 27 U/S','red*|27|RNP Z RWY 27 U/S'], ['yellow|27|ILS Y RWY 27 — MISSED APCH CHANGE','red*|27|ILS Y RWY 27 U/S','red*|27|RNP Z RWY 27 U/S'], ''],
  // F-184: only the DME of the ILS out (R1, yellow) beside a missed approach of the same runway
  ['F-184', 'ILS RWY 27 DME U/S. ILS OR LOC RWY 27 MISSED APPROACH CHANGED.', undefined,
    ['yellow|27|ILS DME U/S RWY 27','yellow|27|ILS OR LOC RWY 27 — MISSED APCH CHANGE'], ['yellow|27|ILS DME U/S RWY 27','yellow|27|ILS OR LOC RWY 27 — MISSED APCH CHANGE'], ''],
  // F-185: the takeoff minimums are the departure's (R4); the lights keep their line in every role
  ['F-185', 'TAKEOFF MINIMUMS RWY 27 CHANGED, LIGHTS RWY 27 U/S.', undefined,
    ['yellow|27|TKOF MIN RWY 27','yellow|27|RWY LGTS U/S RWY 27'], ['yellow|27|RWY LGTS U/S RWY 27'], ''],
  // design § 3, shared words: the state after "A AND B" is the state of both; each subject its own line
  ['§ 3 shared', 'ILS AND ALS RWY 27 U/S.', undefined, ['red*|27|ILS RWY 27 U/S','yellow|27|ALS U/S RWY 27'], ['red*|27|ILS RWY 27 U/S','yellow|27|ALS U/S RWY 27'], ''],
  ['§ 3 shared', 'RWY 27 ILS AND APCH LGT U/S.', undefined, ['red*|27|ILS RWY 27 U/S','yellow|27|RWY LGTS U/S RWY 27'], ['red*|27|ILS RWY 27 U/S','yellow|27|RWY LGTS U/S RWY 27'], ''],
  ['§ 3 shared', 'LOC AND PAPI RWY 09 U/S.', undefined, ['red*|09|LOC U/S RWY 09','yellow|09|PAPI/VASI U/S RWY 09'], ['red*|09|LOC U/S RWY 09','yellow|09|PAPI/VASI U/S RWY 09'], ''],
  ['§ 3 shared', 'GP AND TDZ LGT RWY 27 OUT OF SERVICE.', undefined, ['red*|27|ILS GS U/S RWY 27 (LOC ONLY)','yellow|27|TDZ LGTS U/S RWY 27 (CAT II/III IMPACT)'],
    ['red*|27|ILS GS U/S RWY 27 (LOC ONLY)','yellow|27|TDZ LGTS U/S RWY 27 (CAT II/III IMPACT)'], ''],
  // correction 6: another subject without a line of another kind: the whole statement is the ILS's; no closed runway
  ['corr 6', 'ILS RWY 27 AND RVR U/S.', undefined, ['red*|27|ILS RWY 27 U/S'], ['red*|27|ILS RWY 27 U/S'], ''],
  // correction 2: two statements, the same chart and runway, another state: both lines
  ['corr 2', 'ILS OR LOC RWY 27 PROCEDURE CHANGED. ILS OR LOC RWY 27 MISSED APPROACH CHANGED.', undefined,
    ['yellow|27|ILS OR LOC RWY 27 PROC CHANGE','yellow|27|ILS OR LOC RWY 27 — MISSED APCH CHANGE'], ['yellow|27|ILS OR LOC RWY 27 PROC CHANGE','yellow|27|ILS OR LOC RWY 27 — MISSED APCH CHANGE'], ''],
  // NEGATIVE of correction 2: inside one statement (a chart title and its change) the missed approach covers PROC CHANGE
  ['corr 2 neg', 'IAP QZZQ INTL. ILS OR LOC RWY 09, AMDT 2... MISSED APCH: CLIMB TO 3000 ON HEADING 090.', undefined,
    ['yellow|09|ILS OR LOC RWY 09 — MISSED APCH CHANGE'], ['yellow|09|ILS OR LOC RWY 09 — MISSED APCH CHANGE'], ''],
  // correction 5 (P7): a condition gives no line; NEGATIVE: the same subject in a statement of its own keeps its line
  ['corr 5', 'IAP QZZQ INTL. VOR RWY 09, AMDT 3... CIRCLING NOT AUTHORIZED WHEN PAPI RWY 27 U/S.', undefined,
    ['yellow|09|VOR RWY 09 PROC CHANGE'], ['yellow|09|VOR RWY 09 PROC CHANGE'], ''],
  ['corr 5 neg', 'PAPI RWY 27 U/S. ILS RWY 09 U/S.', undefined, ['yellow|27|PAPI/VASI U/S RWY 27','red*|09|ILS RWY 09 U/S'], ['yellow|27|PAPI/VASI U/S RWY 27','red*|09|ILS RWY 09 U/S'], ''],
  // correction 1: the words of R1 and R3 (a navaid not to be used; the localizer out, one line)
  ['corr 1', 'ZQX VOR ON TEST.', undefined, ['yellow|GENERAL|ZQX VOR DO NOT USE'], ['yellow|GENERAL|ZQX VOR DO NOT USE'], 'R3'],
  ['corr 1', 'LOC RWY 27 U/S.', undefined, ['red*|27|LOC U/S RWY 27'], ['red*|27|LOC U/S RWY 27'], ''],
  // correction 3 (P36): a navaid given as the reason of a STAR list keeps PR 126's navaid line
  ['corr 3', 'DUE TO ZQX VOR U/S, FOLLOWING PROCEDURES U/S: STAR QZAXO1A.', undefined, ['yellow|GENERAL|ZQX VOR U/S'], ['yellow|GENERAL|ZQX VOR U/S'], 'R3'],
];
const tableLines = (body, role, o) => lines(run(body, role, o)).map(x => x[0] === 'HIDDEN' ? 'HIDDEN' : `${x[0]}${x[3] ? '*' : ''}|${x[1]}|${x[2]}`);

test('TC-199-165 SYNTHETIC fix round 2: every wording of both QA reports and the prompts, its expected lines, every role, format and weather', () => {
  assert.ok(TABLE.length >= 130);
  for (const [src, body, gps, orig, dest] of TABLE) eachFormat(fk => {
    for (const role of ROLES) {
      const want = role === 'ORIG' ? orig : dest;
      assert.deepEqual(tableLines(body, role, { fk, gps }).sort(), want.slice().sort(), `${src} ${role} ${fk ? 'FK' : 'NB'}: ${body}`);
      // R1 lines (marked) are yellow only when the weather is green; every other line keeps its colour
      for (const wx of WEATHER) {
        const got = tableLines(body, role, { fk, gps, wx }).sort();
        const exp = want.map(l => wx === 'green' && /^red\*/.test(l) ? l.replace(/^red\*/, 'yellow*') : l).sort();
        assert.deepEqual(got, exp, `${src} ${role} ${wx}: ${body}`);
      }
    }
  });
  // the points of fix round 2, by name
  const at = w => TABLE.find(r => r[1] === w);
  assert.deepEqual(at('ILS CAT II X RWY 27 SUSPENDED. ILS RWY 09 CAT III UNSERVICEABLE.')[4].sort(),
    ['red*|09|ILS RWY 09 CAT II/III N/A', 'red*|27|ILS CAT II X RWY 27 U/S'], 'F-174: the other runway keeps its CAT II/III line');
  assert.deepEqual(at('ILS RWY 09 CAT III UNSERVICEABLE')[4], ['red*|09|ILS RWY 09 CAT II/III N/A'], 'F-174: UNSERVICEABLE counts like U/S');
  assert.deepEqual(at('THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ILS X RWY 27, VOR RWY 09.')[4].sort(),
    ['yellow|09|VOR RWY 09 — MISSED APCH CHANGE', 'yellow|27|ILS X RWY 27 — MISSED APCH CHANGE'], 'F-175: MISSED');
  assert.deepEqual(at('THE FOLLOWING CIRCLING PROCEDURES NOT AVAILABLE: ILS X RWY 27, VOR RWY 09.')[4].sort(),
    ['yellow|09|VOR RWY 09 PROC CHANGE', 'yellow|27|ILS X RWY 27 PROC CHANGE'], 'F-175: CIRCLING as in v1.15.0');
  assert.deepEqual(at('THE FOLLOWING CAT II PROCEDURES NOT AVAILABLE: ILS RWY 27, ILS RWY 09.')[4].sort(),
    ['red*|09|ILS RWY 09 CAT II/III N/A', 'red*|27|ILS RWY 27 CAT II/III N/A'], 'F-175: CAT II, no ILS U/S');
  for (const w of ['ENR NAV VOR ZQX U/S', 'TWR VOR ZQX U/S', 'APT VOR ZQX U/S', 'RNG VOR ZQX U/S', 'ABC VOR ZQX U/S'])
    assert.deepEqual(at(w)[4], ['yellow|GENERAL|ZQX VOR U/S'], 'F-176: the ident after the type: ' + w);
  for (const w of ['QOLA VOR DO NOT USE', 'VOR DO NOT USE']) assert.deepEqual(at(w)[4], ['yellow|GENERAL|VOR DO NOT USE'], 'F-172: no name: ' + w);
  assert.deepEqual(at('ILS CAT II AND III OR LOC RWY 27 NOT AVBL')[4], ['red*|27|ILS CAT II AND III OR LOC RWY 27 U/S'], 'F-177');
  assert.deepEqual(at('ILS CAT II OR LOC RWY 27 NOT AVBL')[4], ['red*|27|ILS CAT II OR LOC RWY 27 U/S'], 'F-177');
  // correction: item numbers, letters, dashes and a sentence that only names approaches do not end a list
  const LIST = 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ';
  for (const w of ['1. ILS Z RWY 27. 2. VOR RWY 09.', 'A. ILS Z RWY 27. B. VOR RWY 09.', '1) ILS Z RWY 27. 2) VOR RWY 09.',
                   '- ILS Z RWY 27. - VOR RWY 09.', 'ILS Z RWY 27. VOR RWY 09.', 'ILS Z RWY 27... VOR RWY 09...'])
    assert.deepEqual(at(LIST + w)[4].slice().sort(), ['red*|09|VOR RWY 09 U/S', 'red*|27|ILS Z RWY 27 U/S'], 'the list runs on: ' + w);
  assert.deepEqual(at(LIST + '1. ILS Z RWY 25, 2. VOR RWY 07.')[4].slice().sort(), ['red*|07|VOR RWY 07 U/S', 'red*|25|ILS Z RWY 25 U/S'], 'an item number is no runway');
  assert.deepEqual(at(LIST + 'ILS Z RWY 09, 27. VOR RWY 18.')[4].slice().sort(),
    ['red*|09|ILS Z RWY 09 U/S', 'red*|18|VOR RWY 18 U/S', 'red*|27|ILS Z RWY 27 U/S'], 'a runway after a comma is still a runway');
  // NEGATIVE: the list ends at the first sentence that says something of its own
  assert.ok(at(LIST + '1. ILS Z RWY 27. 2. VOR RWY 09. RNP RWY 18 AVBL.')[4].includes('yellow|18|RNP RWY 18 PROC CHANGE'));
  assert.ok(at(LIST + 'ILS Z RWY 27. ILS RWY 09 CAT II/III NOT AVBL.')[4].includes('red*|09|ILS RWY 09 CAT II/III N/A'));
  assert.ok(!at(LIST + 'ILS Z RWY 27. ILS RWY 09 CAT II/III NOT AVBL.')[4].includes('red*|09|ILS RWY 09 U/S'));
});

test('TC-199-166 SYNTHETIC fix round 2: the table against v1.15.0, no line lost and no lower colour unless R3 or R4 says so', () => {
  const rank = out => Math.max(0, ...out.issues.filter(i => i.notamRaw).map(i => ({ red: 2, yellow: 1 })[i.level] || 0));
  const hasLine = out => out.issues.some(i => i.notamRaw && i.rows.length);
  let lower = 0;
  for (const [src, body, gps, , , why] of TABLE) for (const role of ROLES) eachFormat(fk => {
    const a = ev(V15, notice(body, fk), role, gps), b = ev(M, notice(body, fk), role, gps);
    if (rank(b) < rank(a)) { lower++; assert.ok(why === 'R3' || why === 'R4', `lower than v1.15.0 without R3 or R4: ${src} ${role}: ${body}`); }
    if (hasLine(a) && !hasLine(b)) assert.equal(why, 'R4', `a line lost (only a departure-only NOTAM on an arrival card, R4): ${src} ${role}: ${body}`);
  });
  assert.ok(lower > 0, 'the check can fail');
});

// ══ TC-199-168 fix round 3: no sentence changes the line of another sentence (TC-199-167: now the two-facts test) ═

test('TC-199-168 SYNTHETIC fix round 3: F-174, F-175, F-177 to F-181 by name, with their negatives (rows of the TC-199-165 table)', () => {
  const at = w => { const r = TABLE.find(x => x[1] === w); assert.ok(r, 'in the table: ' + w); return r; };
  const L = 'THE FOLLOWING INSTRUMENT APPROACH PROCEDURES NOT AVAILABLE: ', MA = 'THE FOLLOWING MISSED APPROACH PROCEDURES NOT AVAILABLE: ';
  const has = (w, line, role = 4) => assert.ok(at(w)[role].includes(line), `${line} in ${w}`);
  const hasNot = (w, line, role = 4) => assert.ok(!at(w)[role].includes(line), `no ${line} in ${w}`);
  for (const role of [3, 4]) {
    // F-178: an item number never hides a line of a real runway
    has(L + '1. ILS Z RWY 27. RWY 19/01 CLSD.', 'red|01|RWY 01 CLSD', role);
    has('RWY 19/01 CLSD. ' + L + '1. ILS Z RWY 27.', 'red|01|RWY 01 CLSD', role);
    has(L + '1. ILS Z RWY 27. 2. VOR RWY 09. RWYS 02 AND 20 CLSD.', 'red|02|RWY 02 CLSD', role);
    has(L + '1. ILS Z RWY 27. 2. VOR RWY 09. ILS 02 U/S.', 'red*|02|ILS RWY 02 U/S', role);
    has(L + '1. ILS Z RWY 27. ILS RWY 01 U/S.', 'red*|01|ILS RWY 01 U/S', role);
    // NEGATIVE: an item number alone is still no runway
    assert.ok(!at(L + '1. ILS Z RWY 27. 2. VOR RWY 09. RWY 18 CLSD.')[role].some(x => /\|0[12]\|/.test(x)));
    assert.ok(!at(L + '1. ILS Z RWY 25, 2. VOR RWY 07.')[role].some(x => /\|0[12]\|/.test(x)));
    // F-179: the ILS out reported on its own stays beside a missed approach list; both lines show
    for (const w of ['ILS RWY 27 U/S. ' + MA + 'ILS RWY 27.', MA + 'ILS RWY 27. ILS RWY 27 U/S.', 'ILS RWY 27 U/S. ' + MA + 'ILS RWY 27. FUEL NOT AVBL.']) {
      has(w, 'red*|27|ILS RWY 27 U/S', role); has(w, 'yellow|27|ILS RWY 27 — MISSED APCH CHANGE', role);
    }
    // NEGATIVE: the missed approach list alone gives no ILS out line, and its own lines take the NOTAM-text line's place (R4)
    assert.deepEqual(at(MA + 'ILS RWY 27, VOR RWY 09.')[role].slice().sort(), ['yellow|09|VOR RWY 09 — MISSED APCH CHANGE', 'yellow|27|ILS RWY 27 — MISSED APCH CHANGE']);
    // F-181: a navaid outage beside a list keeps its line (VOR, NDB, DME, VORTAC)
    has(L + 'ILS Z RWY 27. ZQX VOR U/S.', 'yellow|GENERAL|ZQX VOR U/S', role);
    has('ZQX VOR U/S. ' + L + '1. ILS Z RWY 27. 2. VOR RWY 09.', 'yellow|GENERAL|ZQX VOR U/S', role);
    has('ZQX NDB U/S. THE FOLLOWING CIRCLING PROCEDURES NOT AVAILABLE: VOR RWY 09.', 'yellow|GENERAL|ZQX NDB U/S', role);
    has(MA + 'ILS RWY 27. ZQX DME U/S.', 'yellow|GENERAL|ZQX DME U/S', role);
    has('THE FOLLOWING CAT II PROCEDURES NOT AVAILABLE: ILS RWY 27. ZQX VORTAC U/S.', 'yellow|GENERAL|ZQX VORTAC U/S', role);
    // NEGATIVE: the navaid given as the reason (its own sentence's "DUE TO", or a procedure NOTAM) has no line (R4)
    for (const w of [L + 'ILS Z RWY 27 DUE TO ZQX VOR U/S.', 'IAP QZZQ INTL. ILS RWY 27, AMDT 2... DME REQUIRED, ZQX VOR U/S.',
                     'IAP QZZQ INTL. NDB RWY 27, AMDT 1B... FIX MINIMUMS NA. ZQX DME OTS.'])
      assert.ok(!at(w)[role].some(x => /^yellow\|GENERAL\|ZQX /.test(x)), 'reason: ' + w);
    // a reason in a sentence of its own is still the reason; numbered statements are sentences of their own
    for (const w of ['RNAV RWY 09 APCH NOT AVBL. DUE TO ZQX VOR U/S.', L + 'ILS Z RWY 27. DUE TO ZQX VOR U/S.'])
      assert.ok(!at(w)[role].some(x => /^yellow\|GENERAL\|ZQX /.test(x)), 'reason: ' + w);
    has('AD OPS: 1. RNAV RWY 09 APCH NOT AVBL DUE TO ZQX VOR U/S. 2. QXW NDB U/S.', 'yellow|GENERAL|QXW NDB U/S', role);
    hasNot('AD OPS: 1. RNAV RWY 09 APCH NOT AVBL DUE TO ZQX VOR U/S. 2. QXW NDB U/S.', 'yellow|GENERAL|ZQX VOR U/S', role);
    // F-174: the runway of a CAT II/III line comes from its own sentence, before or after the category
    assert.deepEqual(at('ILS CAT II X RWY 27 SUSPENDED. CAT III UNSERVICEABLE RWY 09.')[role].slice().sort(),
      ['red*|09|ILS RWY 09 CAT II/III N/A', 'red*|27|ILS CAT II X RWY 27 U/S']);
    has('ILS RWY 27 CAT II/III NOT AVBL. CAT III UNSERVICEABLE RWY 09.', 'red*|09|ILS RWY 09 CAT II/III N/A', role);
    has('ILS RWY 27 CAT II/III NOT AVBL. CAT III UNSERVICEABLE RWY 09.', 'red*|27|ILS RWY 27 CAT II/III N/A', role);
    // NEGATIVE: a listed approach's own category reports no CAT II/III line
    assert.deepEqual(at('ILS CAT II X RWY 27 SUSPENDED.')[role], ['red*|27|ILS CAT II X RWY 27 U/S']);
    // F-175: precision, non-precision, standard (instrument) approach procedures are approaches: each one U/S
    for (const w of ['PRECISION', 'STANDARD', 'STANDARD INSTRUMENT'])
      assert.deepEqual(at(`THE FOLLOWING ${w} APPROACH PROCEDURES NOT AVAILABLE: ILS Z RWY 27.`)[role], ['red*|27|ILS Z RWY 27 U/S']);
    assert.deepEqual(at('THE FOLLOWING NON-PRECISION APPROACH PROCEDURES NOT AVAILABLE: VOR RWY 09, RNP RWY 27.')[role].slice().sort(),
      ['red*|09|VOR RWY 09 U/S', 'red*|27|RNP RWY 27 U/S']);
    // NEGATIVE: standard arrival procedures are no approaches (as v1.15.0)
    assert.deepEqual(at('THE FOLLOWING STANDARD ARRIVAL PROCEDURES NOT AVAILABLE: QZAXO1A.')[role], ['yellow|GENERAL|null']);
    // F-177: in a list, an unlettered pair with one category is one line with its full name
    assert.deepEqual(at(L + 'ILS CAT II OR LOC RWY 27.')[role], ['red*|27|ILS CAT II OR LOC RWY 27 U/S']);
    hasNot(L + 'ILS CAT II OR LOC RWY 27, VOR RWY 09.', 'yellow|27|ILS CAT II RWY 27 PROC CHANGE', role);
    // NEGATIVE: a lettered pair is two charts, two lines
    assert.deepEqual(at(L + 'ILS Z CAT II OR LOC Z RWY 27.')[role].slice().sort(), ['red*|27|ILS Z CAT II RWY 27 U/S', 'red*|27|LOC Z RWY 27 U/S']);
    // F-180: an ident with its frequency or channel, or in quotes, is read first; a day or month word is an ident
    // unless a date number stands beside it or the next word is BE
    for (const [w, line] of [['VORTAC SUN 115.0MHZ U/S', 'yellow|GENERAL|SUN VORTAC U/S'], ['SUN VOR/DME U/S', 'yellow|GENERAL|SUN VOR/DME U/S'],
      ['VORTAC HAS 113.5MHZ U/S', 'yellow|GENERAL|HAS VORTAC U/S'], ["VORTAC 'TWR' 113.5MHZ U/S", 'yellow|GENERAL|TWR VORTAC U/S'],
      ['NDB MAR 350KHZ U/S', 'yellow|GENERAL|MAR NDB U/S'], ['MAR NDB U/S', 'yellow|GENERAL|MAR NDB U/S'], ['SUN NAV VOR U/S', 'yellow|GENERAL|SUN VOR U/S'],
      // NEGATIVE: beside a date number or before BE, a day or month word is no ident
      ['VOR/DME MAY BE U/S', 'yellow|GENERAL|VOR/DME U/S'], ['ZQX VOR U/S SUN 12 MAY', 'yellow|GENERAL|ZQX VOR U/S'], ['MON 12 VOR U/S', 'yellow|GENERAL|VOR U/S'], ['12 SUN NAV VOR U/S', 'yellow|GENERAL|VOR U/S']])
      assert.deepEqual(at(w)[role], [line], w);
    // the sentences of one statement: a chart title and its change; a sentence that starts with its verb; numbered items
    assert.ok(!at('IAP QZZQ INTL. ILS OR LOC RWY 09, AMDT 2... ILS RWY 09 (CAT II AND III), AMDT 2... MISSED APCH: CLIMB TO 3000 ON HEADING 090.')[role]
      .some(x => /PROC CHANGE$/.test(x)), 'a chart title is the subject of its change');
    assert.deepEqual(at('ZQX DVORTAC 116.20MHZ ON MAINT. DO NOT USE, FALSE INDICATION POSS.')[role], ['yellow|GENERAL|ZQX DVORTAC DO NOT USE']);
    assert.ok(!at('ZQX VOR/DME LIMITATION AS FLW: 1.VOR U/S BEYOND 30NM ON RADIAL 027. 2.DME U/S BEYOND 20NM ON RADIAL 027.')[role]
      .includes('yellow|GENERAL|DME U/S'), 'a numbered item keeps the name of its list');
    // two sentences, two lines (positive of the rule)
    assert.deepEqual(at('RWY 09 CLSD. ILS RWY 27 U/S.')[role].slice().sort(), ['red*|27|ILS RWY 27 U/S', 'red|09|RWY 09 CLSD']);
  }
});

// ══ TC-199-190 the two-facts test: test/rules/notam-bw01-pairs-1.test.js to -4 (test/lib/bw01-pairs.js) ═════

// ══ TC-199-191 … 194 BW01 PR1 rebuild: the nine corrections ═════════════════════════════════════════════

// the closed-runway and closed-airport lines of a result
const closures = out => lines(out).filter(x => /^(?:RWYS? \S+ CLSD|AD CLSD)\b/.test(x[2] || '')).map(x => `${x[0]}|${x[1]}|${x[2]}`).sort();

test('TC-199-191 SYNTHETIC correction 8: a closed runway or airport is read from the whole statement, as v1.15.0 reads it, every role, both formats', () => {
  const CASES = [
    ['SID QZAXO1A AND RWY 27 CLSD.', ['red|27|RWY 27 CLSD']],
    ['RWY 09 AND ILS RWY 27 CLSD.', ['red|09|RWY 09 CLSD']],
    // NEGATIVE: a closed taxiway is no closed runway; the taxiway keeps its line
    ['ILS RWY 27 AND TWY B CLSD.', []]];
  eachFormat(fk => { for (const role of ROLES) for (const [w, want] of CASES) {
    const got = run(w, role, { fk });
    assert.deepEqual(closures(got), want, `${role} ${fk ? 'FK' : 'NB'} ${w}`);
    assert.deepEqual(closures(got), closures(ev(V15, notice(w, fk), role)), 'as v1.15.0 for the statement whole: ' + w);
    // none made from the text that is left: the runway of the ILS is not closed
    if (/ILS RWY 27/.test(w)) assert.ok(!closures(got).some(x => x.includes('|27|')), w);
  } });
  eachFormat(fk => { for (const role of ROLES) {
    assert.ok(labels('ILS RWY 27 AND TWY B CLSD.', role, { fk }).includes('TWY B CLSD'), 'the taxiway keeps its line');
    // the SID stays the departure's: its line at the departure only
    assert.equal(labels('SID QZAXO1A AND RWY 27 CLSD.', role, { fk }).includes('QZAXO1A DEP'), role === 'ORIG');
  } });
});

test('TC-199-192 SYNTHETIC correction 2: a line covers another only inside one statement; correction 6: another subject', () => {
  const TWO = 'ILS OR LOC RWY 27 PROCEDURE CHANGED. ILS OR LOC RWY 27 MISSED APPROACH CHANGED.';
  eachFormat(fk => { for (const role of ROLES) {
    // two statements, subject and runway the same, another state: both lines
    assert.deepEqual(labels(TWO, role, { fk }).sort(), ['ILS OR LOC RWY 27 PROC CHANGE', 'ILS OR LOC RWY 27 — MISSED APCH CHANGE']);
    // two statements, subject, runway and state the same: one line
    assert.deepEqual(labels('ILS RWY 27 U/S. ILS RWY 27 OUT OF SERVICE.', role, { fk }), ['ILS RWY 27 U/S']);
    // NEGATIVE: inside one statement (a chart title and its change) the missed approach covers PROC CHANGE
    assert.deepEqual(labels('IAP QZZQ INTL. ILS OR LOC RWY 09, AMDT 2... MISSED APCH: CLIMB TO 3000 ON HEADING 090.', role, { fk }),
      ['ILS OR LOC RWY 09 — MISSED APCH CHANGE']);
    // correction 6: no line of another kind names more than the runway: the whole statement is the ILS's, no closed runway
    assert.deepEqual(L('ILS RWY 27 AND RVR U/S.', role, { fk }), [['red', '27', 'ILS RWY 27 U/S', true]]);
    // NEGATIVE: another subject with a line of its own keeps it beside the BW01 line
    assert.deepEqual(labels('ILS AND ALS RWY 27 U/S.', role, { fk }).sort(), ['ALS U/S RWY 27', 'ILS RWY 27 U/S']);
    // NEGATIVE of the shared words (design § 3): a part of the coverage is not the ILS out (R2); a service that is no
    // equipment of the approach does not share its state with the ILS
    for (const w of ['ILS AND DME RWY 27 U/S BEYOND 20NM.', 'RWY 27 GP AND PAPI UNUSABLE BELOW 500FT.', 'ILS RWY 27 AND ATIS U/S.'])
      assert.ok(!labels(w, role, { fk }).some(l => /^(?:ILS RWY 27 U\/S|ILS GS U\/S RWY 27|LOC U\/S RWY 27)/.test(l || '')), w);
  } });
});

test('TC-199-193 SYNTHETIC correction 4 and D-TBD-BW-26 narrowed: hidden on an arrival card only when a departure fact was read', () => {
  eachFormat(fk => { for (const role of ROLES) {
    const arr = role !== 'ORIG';
    // a SID not available: the departure's line at the departure; hidden on an arrival card
    const sid = run('SID QZAXO1A NOT AVBL.', role, { fk });
    assert.equal(lines(sid).every(x => x[0] === 'HIDDEN'), arr, role);
    if (arr) assert.ok(sid.issues.some(i => i.departureOnly));
    // a second fact after AND with its own subject and state shows on the arrival card
    assert.ok(labels('SID QZAXO1A NOT AVBL AND RWY 27 PAPI U/S.', role, { fk }).includes('PAPI/VASI U/S RWY 27'), role);
    // a SID and a second fact without a line of its own stays departure-only
    assert.equal(lines(run('SID QZAXO1A AND QZAXO1B NOT AVBL.', role, { fk })).every(x => x[0] === 'HIDDEN'), arr, role);
    // NEGATIVE (P33): the word SID without a departure read keeps its text on every card, as v1.15.0
    const word = 'NEW SID CHARTS IN FORCE, REF AIP SUP 12/34.';
    assert.deepEqual(L(word, role, { fk }), lines(ev(V15, notice(word, fk), role)), role);
    assert.ok(lines(run(word, role, { fk })).some(x => x[0] !== 'HIDDEN'));
  } });
});

test('TC-199-194 SYNTHETIC corrections 1, 3, 5: the words of R1 to R4; a reason navaid of a STAR list; a condition gives no line', () => {
  eachFormat(fk => { for (const role of ROLES) {
    // correction 1: a navaid on test, unreliable or not to be used; the localizer out, one line
    for (const w of ['ZQX VOR ON TEST.', 'ZQX VOR UNRELIABLE.', 'ZQX VOR NOT TO BE USED.', 'ZQX VOR DO NOT USE.'])
      assert.deepEqual(L(w, role, { fk }), [['yellow', 'GENERAL', 'ZQX VOR DO NOT USE', false]], w);
    assert.deepEqual(labels('LOC RWY 27 U/S.', role, { fk }), ['LOC U/S RWY 27']);
    // NEGATIVE: the navaid out keeps "U/S"
    assert.deepEqual(labels('ZQX VOR U/S.', role, { fk }), ['ZQX VOR U/S']);
    // correction 3 (P36): the navaid given as the reason of a list of STARs: the navaid line, as PR 126
    assert.deepEqual(L('DUE TO ZQX VOR U/S, FOLLOWING PROCEDURES U/S: STAR QZAXO1A.', role, { fk }), [['yellow', 'GENERAL', 'ZQX VOR U/S', false]]);
    // correction 5 (P7): circling not authorized when the PAPI is out: no PAPI line
    const CIRC = 'IAP QZZQ INTL. VOR RWY 09, AMDT 3... CIRCLING NOT AUTHORIZED WHEN PAPI RWY 27 U/S.';
    assert.ok(!labels(CIRC, role, { fk }).some(l => /PAPI/.test(l || '')), role);
    // NEGATIVE: the PAPI out in a statement of its own keeps its line
    assert.ok(labels('PAPI RWY 27 U/S. ILS RWY 09 U/S.', role, { fk }).includes('PAPI/VASI U/S RWY 27'));
  } });
  // the ODP and the SID with GPS not filed: red, "— NA, GPS NOT FILED", at the departure (correction 1)
  eachFormat(fk => {
    const odp = L('ODP RWY 27 NA EXC FOR ACFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS.', 'ORIG', { fk, gps: false });
    assert.deepEqual(odp.map(x => x.slice(0, 3)), [['red', '27', 'DEPARTURE PROC RWY 27 — NA, GPS NOT FILED']]);
    // NEGATIVE: GPS filed, yellow, "— RNAV WITH GPS REQUIRED"
    assert.deepEqual(L('ODP RWY 27 NA EXC FOR ACFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS.', 'ORIG', { fk, gps: true }).map(x => x.slice(0, 3)),
      [['yellow', '27', 'DEPARTURE PROC RWY 27 — RNAV WITH GPS REQUIRED']]);
  });
});

// ══ TC-199-195 F-193 (correction before QA): a sentence beside a departure ══════════════════════════

test('TC-199-195 SYNTHETIC F-193: a separate sentence joins a departure only when it is about the departure; any other sentence stays, in both orders', () => {
  const SID = 'SID QZAXO1A NOT AVBL.', DEP = ['yellow', 'SID', 'QZAXO1A DEP'], TEXT = ['yellow', 'GENERAL', null];
  const strip = b => L(b.body, b.role, { fk: b.fk }).map(x => x.slice(0, 3));
  eachFormat(fk => {
    // arrival sentences without a state word, before and after the departure: the arrival card shows them;
    // the departure card shows the departure and the sentence
    // (an arrival with route or altitude words, and a restriction with NOT, are arrivals too)
    for (const arr of ['NO LANDINGS 2300-0500.', 'LANDING RWY 09 ONLY.', 'PPR FOR ALL ARRIVALS.', 'LANDINGS NOT BEFORE 0600.',
      'MAINTAIN 3000FT UNTIL ESTABLISHED ON FINAL RWY 27.', 'STAR ARRIVALS CROSS QZXYZ AT 5000FT.']) for (const body of [SID + ' ' + arr, arr + ' ' + SID]) {
      for (const role of ['DEST', 'ALT']) assert.deepEqual(strip({ body, role, fk }), [TEXT], body + ' ' + role);
      assert.deepEqual(strip({ body, role: 'ORIG', fk }), [DEP, TEXT], body);
    }
    // an approach's minimum beside a departure: the line v1.15.0 gives it
    for (const body of [SID + ' ILS RWY 27 DA 350FT.', 'ILS RWY 27 DA 350FT. ' + SID]) {
      for (const role of ['DEST', 'ALT']) assert.deepEqual(strip({ body, role, fk }), [['yellow', '27', 'ILS RWY 27 PROC CHANGE']], body + ' ' + role);
      assert.deepEqual(strip({ body, role: 'ORIG', fk }), [DEP, ['yellow', '27', 'ILS RWY 27 PROC CHANGE']], body);
    }
    // NEGATIVE: a sentence about the departure (its climb, "all other data", a departure title before it) is the
    // departure's: hidden on the arrival card, no line of its own at the departure
    for (const body of [SID + ' CLIMB 350FT PER NM TO 3000.', SID + ' ALL OTHER DATA REMAINS AS PUBLISHED.', 'RWY 27 DEPARTURES. ' + SID]) {
      for (const role of ['DEST', 'ALT']) assert.deepEqual(L(body, role, { fk }), [['HIDDEN', 'green']], body + ' ' + role);
      assert.deepEqual(strip({ body, role: 'ORIG', fk }), [DEP], body);
    }
    for (const role of ROLES) {
      // beside another BW01 statement: a sentence that says something of its own stays, in both orders
      for (const body of ['ILS RWY 27 U/S. PPR FOR ALL ARRIVALS.', 'PPR FOR ALL ARRIVALS. ILS RWY 27 U/S.'])
        assert.deepEqual(strip({ body, role, fk }), [['red', '27', 'ILS RWY 27 U/S'], TEXT], body + ' ' + role);
      // NEGATIVE: a sentence about the navaid's signal is the navaid's, in both orders
      for (const body of ['ILS RWY 27 U/S. NO IDENT CODE RADIATED.', 'NO IDENT CODE RADIATED. ILS RWY 27 U/S.'])
        assert.deepEqual(strip({ body, role, fk }), [['red', '27', 'ILS RWY 27 U/S']], body + ' ' + role);
      // NEGATIVE: a part of a sentence does not change (D-TBD-BW-26): the clause is read with the departure
      assert.deepEqual(L(SID.replace(/\.$/, '') + ', NO LANDINGS 2300-0500.', role, { fk }).map(x => x.slice(0, 3)),
        role === 'ORIG' ? [DEP] : [['HIDDEN', 'green']], role);
    }
  });
});
