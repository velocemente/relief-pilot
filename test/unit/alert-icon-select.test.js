'use strict';
/**
 * TC-192 — Item 4 fix, D-TBD-4-7 (Exec, Q52 = A, 9 Dec): selecting the AIRPORT CARD ICON clears it.
 *
 * Terms (plan v1.35): the AIRPORT CARD ICON is the tower graphic on the Airports pill (#ftab-airports)
 * in the bottom pill row; the marker is the airport code text in an individual airport card's header
 * (.apt-card-icao, nt-red / nt-yel while that airport's alert is pending).
 *
 * The rule: an OUT or OFF edit that newly worsens an airport turns the icon red. A tap on the Airports
 * pill (a "selection", also when the Airport card is already open) clears the icon at once and leaves
 * every marker as it was. Each marker clears only when its card is opened, or when a later edit finds
 * that airport improved (Q33 4-10, Q38 C, unchanged). The icon also clears when no alert is pending any
 * more. A new worsening after a selection turns it red again. Reaching the Airport card any other way
 * (a resume, a flight load: switchFlightTab() called by the app) is not a selection. A new flight clears
 * it. The icon's state is memory only, like the alerts (not in S, not saved).
 *
 *   TC-192-001  selecting the icon clears it; every marker stays (positive); no selection keeps it (negative)
 *   TC-192-002  the pill's own tap calls the selection; no other pill does; switchFlightTab() alone does not clear
 *   TC-192-003  a new worsening after a selection turns the icon red again (another airport, or the same one renewed)
 *   TC-192-004  an improving edit that clears the last marker clears the icon; one that leaves a marker keeps it
 *   TC-192-005  a new flight (reset, a flight load) clears the icon
 *   TC-192-006  selecting with no alert pending changes nothing
 *   TC-192-007  opening a card clears only that marker; one of two leaves the other marker and the icon as it was
 *   TC-192-008  an IN edit, a date entry, an invalid OUT, an edit that changes no airport and a failed status read
 *               leave the icon as it was (red stays red; cleared stays clear)
 *   TC-192-009  T1 OUT −60 (two alerts): selecting clears the icon, both markers stay; opening one leaves the other
 *
 * Synthetic airports are XXXO / XXXX / XXXA (no fixture data). The one fixture case names its package by
 * label and its airports by role. All times are UTC.
 */

const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const fs     = require('fs');
const path   = require('path');
const { loadApp } = require('../harness');
const { importFixture, readManifest, requireFixtures } = require('../lib/app-path');

const run   = (app, code) => vm.runInContext(code, app.sandbox);
const hm    = s => parseInt(s.slice(0, 2), 10) * 60 + parseInt(s.slice(2), 10);
const addHM = (hhmm, mins) => { const t = ((hm(hhmm) + mins) % 1440 + 1440) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + String(t % 60).padStart(2, '0'); };

// ── The app as the crew drives it (as TC-190 drives it) ──────────────────────
function withDoc(app) {
  if (app._fakes) return app._fakes;
  const fakes = { editInput: { value: '', maxLength: 0, focus() {}, select() {}, addEventListener() {} } };
  const doc = app.sandbox.document;
  app.sandbox.document = new Proxy(doc, {
    get: (t, p) => (p === 'getElementById' ? (id => (id in fakes ? fakes[id] : t.getElementById(id))) : t[p]),
  });
  app._fakes = fakes;
  return fakes;
}
function edit(app, field, value) {
  withDoc(app).editInput.value = value;
  run(app, `_editField = ${JSON.stringify(field)}`);
  app.confirmEdit();
}
// The Airports pill: records its classes. The icon is red while it carries apt-alert
// (.flight-tab.apt-alert { color: var(--sys-red); } colours the tower graphic, stroke="currentColor").
function fakePill(app) {
  const fakes = withDoc(app);
  if (!fakes['ftab-airports']) {
    const cls = new Set(['flight-tab']);
    fakes['ftab-airports'] = { cls, classList: { toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; },
                                                 add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) } };
  }
  return fakes['ftab-airports'].cls;
}
// An individual airport card (toggleAptInputs, _aptAlertOpen): its header and its code text.
function fakeCard(app, icao, expanded = false) {
  const fakes = withDoc(app);
  const hdr = { attrs: { 'aria-expanded': expanded ? 'true' : 'false' },
                getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; } };
  const cls = new Set(['apt-card-icao', 'nt-red']);
  const icaoEl = { classList: { remove: (...c) => c.forEach(x => cls.delete(x)), add: (...c) => c.forEach(x => cls.add(x)),
                                contains: c => cls.has(c), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) } };
  fakes[`apc-${icao}`] = { querySelector: s => (s === '.apt-card-header' ? hdr : s === '.apt-card-icao' ? icaoEl : null), querySelectorAll: () => [] };
  fakes[`api-in-${icao}`] = { style: {} };
  return { hdr, cls };
}
const open = (app, icao) => { fakeCard(app, icao, false); app.toggleAptInputs(icao); };

// What the crew sees, read without the code under test where possible:
//   red  — the pill carries apt-alert (the icon is drawn red), and the tab-class helper agrees;
//   pending — the airports whose marker is drawn (_aptAlerts, read directly).
const pending = app => JSON.parse(run(app, "JSON.stringify(typeof _aptAlerts === 'undefined' ? [] : [..._aptAlerts].sort())"));
function iconRed(app) {
  const pill = fakePill(app).has('apt-alert');
  const helper = app._aptAlertTabClass() === 'apt-alert';
  assert.equal(helper, pill, 'the tab-class helper and the drawn pill agree');
  return pill;
}
function select(app) {
  assert.equal(typeof app.sandbox._aptAlertSelect, 'function', '_aptAlertSelect (the Airports pill tap) is not implemented');
  app.sandbox._aptAlertSelect();
}
const marker = (app, icao, cardColor = 'red', curfewColor = 'none') => app._aptAlertMark(icao, cardColor, curfewColor);

// ── A synthetic flight (as TC-190 builds them) ───────────────────────────────
// Measured on this build (premises re-checked in each test through the cards' own evaluation):
//   OUT 0900: nothing yellow or red; 0900 → 1000: DEST ALT curfew green → red (DEST unchanged);
//   1000 → 1030: DEST weather green → yellow (DEST ALT unchanged); 1030 → 1000: DEST better.
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const TAF_LATE_TEMPO = 'TAF XXXX 091100Z 0912/1018 27010KT P6SM SKC\nTEMPO 0916/0919 4SM BR\n';
function flight(out = '0900') {
  const app = loadApp();
  run(app, 'resetStateForNewFlight()');
  Object.assign(app.S, {
    fltNum: 'XXX1', date: `09 ${MON[2]} 26`, outZ: out, origIcao: 'XXXO', destIcao: 'XXXX',
    etaDest: addHM(out, 300), destEtaOffsetMins: 300, tripMinutes: 280, taxiMins: 20, acftType: 'B744',
    altData: [{ icao: 'XXXA', role: 'DEST ALT', ofpEta: addHM(out, 330), ofpOffsetMins: 330, currentEta: addHM(out, 330) }],
  });
  app.sandbox.window._flightDateISO = '2026-03-09';
  const ad = vm.runInContext('airportData', app.sandbox);
  ad.XXXX = { notams: '', weather: TAF_LATE_TEMPO };
  ad.XXXA = { notams: '', weather: '', curfew: 'CURFEW 1700-2200Z' };
  run(app, '_tlBuild()');
  fakePill(app);
  return app;
}
// The cards' own evaluation (evalAirport, evalCurfew), for the premises.
function status(app, icao) {
  const apt = app.getAllAirports().find(a => a.icao === icao);
  const d = vm.runInContext('airportData', app.sandbox)[icao] || { notams: '', weather: '' };
  return { card: app.evalAirport(apt.icao, apt.eta, d.notams, d.weather, apt.wxWindow, apt.role, app.S.acftType).color,
           curfew: app.evalCurfew(apt.icao, apt.eta, apt.role).color };
}
// Two airports pending, icon red: OUT 0900 → 1000 → 1030.
function twoPending() {
  const app = flight();
  edit(app, 'outZ', '1000');
  edit(app, 'outZ', '1030');
  assert.deepEqual(pending(app), ['XXXA', 'XXXX'], 'premise: both airports pending');
  assert.equal(iconRed(app), true, 'premise: the icon is red');
  return app;
}

// ══ TC-192-001 ══════════════════════════════════════════════════════════════
test('TC-192-001 selecting the AIRPORT CARD ICON clears it at once; every marker stays', () => {
  const app = flight();
  const b = status(app, 'XXXA');
  edit(app, 'outZ', '1000');
  const a = status(app, 'XXXA');
  assert.deepEqual([b.curfew, a.curfew], ['green', 'red'], 'premise: DEST ALT curfew green → red');
  assert.deepEqual(pending(app), ['XXXA']);
  assert.equal(iconRed(app), true, 'an OUT edit that newly worsens an airport turns the icon red');
  // Negative: without a selection the icon stays red (opening nothing, switching nothing).
  edit(app, 'outZ', '1000');                      // an OUT edit that changes no airport
  assert.equal(iconRed(app), true, 'no selection: the icon stays red');
  // Positive: the crew taps the Airports pill.
  select(app);
  assert.equal(iconRed(app), false, 'selected: the icon is cleared');
  assert.deepEqual(pending(app), ['XXXA'], 'the alert itself stays pending');
  assert.equal(marker(app, 'XXXA', 'yellow', 'red'), 'nt-red', 'the marker is still drawn, colour unchanged');
  // A second tap (the Airport card already open) changes nothing more.
  select(app);
  assert.equal(iconRed(app), false);
  assert.deepEqual(pending(app), ['XXXA']);
  // Two pending: one selection clears the icon and leaves both markers.
  const app2 = twoPending();
  select(app2);
  assert.equal(iconRed(app2), false);
  assert.deepEqual(pending(app2), ['XXXA', 'XXXX'], 'both markers stay');
  assert.equal(marker(app2, 'XXXX', 'yellow'), 'nt-yel');
  assert.equal(marker(app2, 'XXXA', 'yellow', 'red'), 'nt-red');
});

// ══ TC-192-002 ══════════════════════════════════════════════════════════════
// The harness does not run onclick attributes: the pill's tap is read from the built page, and the
// app's own way of reaching the Airport card (switchFlightTab, called by a resume) is run.
test('TC-192-002 the Airports pill tap is the selection; no other pill is; switchFlightTab() alone does not clear', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
  const pills = [...html.matchAll(/<button class="flight-tab[^"]*" id="ftab-(\w+)"\s+onclick="([^"]*)"/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(pills.map(p => p[0]), ['note', 'airports', 'ofp', 'alternates'], 'premise: the four pills of the bottom pill row');
  const tap = Object.fromEntries(pills);
  assert.match(tap.airports, /^_aptAlertSelect\(\);\s*switchFlightTab\('airports'\)$/, 'the Airports pill tap selects, then opens the Airport card');
  for (const p of ['note', 'ofp', 'alternates']) assert.doesNotMatch(tap[p], /_aptAlertSelect/, `the ${p} pill does not select`);
  // The pill tap as the page runs it: the same statement, in the app.
  const app = flight();
  edit(app, 'outZ', '1000');
  assert.equal(iconRed(app), true, 'premise');
  // Negative: reaching the Airport card without a tap (a resume calls switchFlightTab itself).
  const fakes = withDoc(app);
  fakes.airportGrid = { querySelectorAll: () => [], appendChild() {} };
  fakes.emptyAirports = { style: {} };
  app.switchFlightTab('airports');
  assert.equal(iconRed(app), true, 'switchFlightTab alone is not a selection: the icon stays red');
  assert.deepEqual(pending(app), ['XXXA']);
  run(app, tap.airports);                         // the pill's own onclick text
  assert.equal(iconRed(app), false, 'the pill tap clears the icon');
  assert.deepEqual(pending(app), ['XXXA'], 'and leaves the marker');
  assert.equal(run(app, '_activeFlightTab'), 'airports', 'and opens the Airport card as before');
});

// ══ TC-192-003 ══════════════════════════════════════════════════════════════
test('TC-192-003 a new worsening after a selection turns the icon red again', () => {
  // Another airport worsens.
  const app = flight();
  edit(app, 'outZ', '1000');
  select(app);
  assert.equal(iconRed(app), false, 'premise: selected');
  const b = status(app, 'XXXX');
  edit(app, 'outZ', '1030');
  assert.deepEqual([b.card, status(app, 'XXXX').card], ['green', 'yellow'], 'premise: DEST green → yellow');
  assert.deepEqual(pending(app), ['XXXA', 'XXXX']);
  assert.equal(iconRed(app), true, 'a new worsening: red again');
  // The same airport worsens again after it was selected and opened (the cycle restarts, Q33).
  const app2 = flight();
  edit(app2, 'outZ', '1000');
  select(app2); open(app2, 'XXXA');
  assert.deepEqual(pending(app2), [], 'premise: opened');
  assert.equal(iconRed(app2), false);
  edit(app2, 'outZ', '0900');                     // DEST ALT better (no alert, nothing pending)
  assert.equal(iconRed(app2), false, 'an improvement does not light the icon');
  edit(app2, 'outZ', '1000');                     // DEST ALT worse again
  assert.deepEqual(pending(app2), ['XXXA']);
  assert.equal(iconRed(app2), true, 'renewed on the same airport: red again');
  // A pending airport that gets worse again also re-lights a selected icon.
  const app3 = flight();
  edit(app3, 'outZ', '1000');
  select(app3);
  run(app3, "_aptAlertApply({ XXXA: { wx: 'none', notam: 'none', curfew: 'yellow', wxKinds: {}, notamIds: {} } }, " +
            "{ XXXA: { wx: 'none', notam: 'none', curfew: 'red', wxKinds: {}, notamIds: {} } })");
  assert.deepEqual(pending(app3), ['XXXA']);
  assert.equal(iconRed(app3), true, 'worse again while pending: red again');
});

// ══ TC-192-004 ══════════════════════════════════════════════════════════════
test('TC-192-004 an improving edit that clears the last marker clears the icon; one that leaves a marker keeps it', () => {
  // Positive: the only pending airport improves → no marker left → icon cleared (no selection made).
  const app = flight();
  edit(app, 'outZ', '1000');
  assert.equal(iconRed(app), true, 'premise');
  const b = status(app, 'XXXA');
  edit(app, 'outZ', '0900');
  assert.deepEqual([b.curfew, status(app, 'XXXA').curfew], ['red', 'green'], 'premise: DEST ALT curfew red → green');
  assert.deepEqual(pending(app), [], 'improved: the marker clears (Q38 C)');
  assert.equal(iconRed(app), false, 'no alert pending: the icon clears');
  // Negative: one of two improves, the other marker stays → the icon stays red (not selected).
  const app2 = twoPending();
  edit(app2, 'outZ', '1000');                     // DEST better, DEST ALT unchanged
  assert.deepEqual(pending(app2), ['XXXA'], 'one marker left');
  assert.equal(iconRed(app2), true, 'a marker left and no selection: the icon stays red');
  // An improving edit after a selection does not light it.
  const app3 = twoPending();
  select(app3);
  edit(app3, 'outZ', '1000');
  assert.deepEqual(pending(app3), ['XXXA']);
  assert.equal(iconRed(app3), false, 'selected, then an improvement: the icon stays clear');
});

// ══ TC-192-005 ══════════════════════════════════════════════════════════════
test('TC-192-005 a new flight clears the icon (reset; a stored flight loaded)', () => {
  const app = twoPending();
  app.resetStateForNewFlight();
  assert.deepEqual(pending(app), []);
  assert.equal(iconRed(app), false, 'reset: cleared');
  assert.equal(run(app, '_aptAlertTabClass()'), '');
  // A selection flag left from an earlier flight is not carried either: the next flight starts
  // with nothing pending and a red icon only after its own worsening.
  const app2 = flight();
  edit(app2, 'outZ', '1000');
  app2.saveFlight();
  edit(app2, 'outZ', '1030');
  assert.equal(iconRed(app2), true, 'premise');
  app2.loadFlight(app2.getFlights()[0]);
  assert.deepEqual(pending(app2), [], 'a flight load clears the alerts');
  assert.equal(iconRed(app2), false, 'a flight load clears the icon');
  // No key in S, nothing in the save.
  assert.equal(Object.keys(app2.S).some(k => /alert|icon|select/i.test(k) && /apt/i.test(k)), false, 'no key in S');
  assert.doesNotMatch(JSON.stringify(app2.getFlights()), /aptAlert/i, 'nothing saved');
});

// ══ TC-192-006 ══════════════════════════════════════════════════════════════
test('TC-192-006 selecting with no alert pending changes nothing', () => {
  const app = flight();
  assert.deepEqual(pending(app), []);
  assert.equal(iconRed(app), false);
  assert.doesNotThrow(() => select(app));
  assert.deepEqual(pending(app), []);
  assert.equal(iconRed(app), false);
  // A selection made before any alert does not pre-clear a later one.
  edit(app, 'outZ', '1000');
  assert.equal(iconRed(app), true, 'the next worsening still turns the icon red');
});

// ══ TC-192-007 ══════════════════════════════════════════════════════════════
test('TC-192-007 opening a card clears only that marker; opening one of two leaves the other and the icon as it was', () => {
  // Not selected: opening one of two leaves the other marker and the icon red; opening both clears.
  const app = twoPending();
  open(app, 'XXXX');
  assert.deepEqual(pending(app), ['XXXA'], 'only the opened airport is cleared');
  assert.equal(marker(app, 'XXXA', 'yellow', 'red'), 'nt-red', 'the other marker stays');
  assert.equal(marker(app, 'XXXX', 'red'), '', 'the opened card has no marker');
  assert.equal(iconRed(app), true, 'a marker left: the icon stays red');
  open(app, 'XXXA');
  assert.deepEqual(pending(app), []);
  assert.equal(iconRed(app), false, 'the last marker cleared: the icon clears');
  // Selected: opening cards never lights the icon again.
  const app2 = twoPending();
  select(app2);
  open(app2, 'XXXA');
  assert.deepEqual(pending(app2), ['XXXX']);
  assert.equal(iconRed(app2), false);
  // Collapsing a card (the closing direction) clears nothing.
  fakeCard(app2, 'XXXX', true); app2.toggleAptInputs('XXXX');
  assert.deepEqual(pending(app2), ['XXXX'], 'collapsing keeps the marker');
  // A card without an alert: opening it touches nothing.
  const app3 = flight();
  edit(app3, 'outZ', '1000');
  open(app3, 'XXXX');
  assert.deepEqual(pending(app3), ['XXXA'], 'a card that is not alerted is not touched');
  assert.equal(iconRed(app3), true);
});

// ══ TC-192-008 ══════════════════════════════════════════════════════════════
test('TC-192-008 an IN edit, a date entry, an invalid OUT, an edit that changes nothing and a failed read leave the icon as it was', () => {
  for (const selected of [false, true]) {
    const app = flight();
    edit(app, 'outZ', '1000');
    if (selected) select(app);
    const want = !selected;
    const check = what => {
      assert.deepEqual(pending(app), ['XXXA'], `${what}: the marker stays`);
      assert.equal(iconRed(app), want, `${what}: the icon as it was (${want ? 'red' : 'clear'})`);
    };
    edit(app, 'etaDest', '1700');                  check('IN edit');
    run(app, "_d57Set('2026-03-10')");             check('date entry');
    edit(app, 'outZ', '2400');                     check('invalid OUT 2400');
    edit(app, 'outZ', '003');                      check('invalid OUT 003');
    edit(app, 'outZ', '1000');                     check('OUT edit that changes no airport');
    edit(app, 'blockFuel', '1234');                check('an unrelated field');
    // F-68: the status read fails → no compare; the icon is left as it was.
    const real = app.sandbox._aptNotamEval;
    vm.runInContext('airportData', app.sandbox).XXXA.notams = 'XXXA\n- A0001/26 RWY 01/19 CLSD\n';
    app.sandbox._aptNotamEval = () => { throw new Error('test fault'); };
    edit(app, 'outZ', '0900');                     check('failed status read');
    app.sandbox._aptNotamEval = real;
  }
});

// ══ TC-192-009 ══════════════════════════════════════════════════════════════
test('TC-192-009 T1 OUT −60: two alerts; selecting clears the icon and leaves both markers; opening one leaves the other', async () => {
  const dir = requireFixtures();
  let t = 0, fx = null;
  for (const f of readManifest(dir).fixtures.filter(f => f.format === 'flightkeys')) if (/_prototype$/.test(f.id) && ++t === 1) fx = f;
  assert.ok(fx, 'fixture T1');
  const { app } = await importFixture(fx, dir);
  fakePill(app);
  const out0 = app.S.outZ;
  const roles = () => { const p = new Set(pending(app)); return [...app.getAllAirports()].filter(a => p.has(a.icao)).map(a => a.role).sort(); };
  const icao = r => app.getAllAirports().find(a => a.role === r).icao;
  edit(app, 'outZ', addHM(out0, -60));
  assert.deepEqual(roles(), ['DEST', 'DEST ALT'], 'premise: QA measured two alerts');
  assert.equal(iconRed(app), true);
  select(app);
  assert.equal(iconRed(app), false, 'selected: the icon clears');
  assert.deepEqual(roles(), ['DEST', 'DEST ALT'], 'both markers stay');
  open(app, icao('DEST'));
  assert.deepEqual(roles(), ['DEST ALT'], 'opening DEST leaves the DEST ALT marker');
  assert.equal(iconRed(app), false);
  edit(app, 'outZ', out0);
  assert.deepEqual(roles(), [], 'OUT back: DEST ALT improved, its marker clears');
  assert.equal(iconRed(app), false);
  // Negative: the same edit, not selected: opening one of two leaves the icon red.
  edit(app, 'outZ', addHM(out0, -60));
  assert.equal(iconRed(app), true, 'a new worsening: red again');
  open(app, icao('DEST ALT'));
  assert.deepEqual(roles(), ['DEST']);
  assert.equal(iconRed(app), true, 'not selected, one marker left: red');
});
