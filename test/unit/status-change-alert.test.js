'use strict';
/**
 * TC-190 — Item 4, status-change alert (Exec rulings D-TBD-4-1 to -5, 8–9 Dec).
 *
 * After a valid OUT or OFF edit the app evaluates every airport (getAllAirports() →
 * evalAirport(), evalCurfew(), and the NOTAM IDs in effect) just before the edit and again after
 * the recalculation, and compares them. An airport that got worse (a part's level rose, or a
 * NOTAM — by its ID — or a weather condition — by its rule kind — is newly in effect or rose)
 * gets an alert: its card ICAO turns red or yellow (the worst of its current WX, NOTAM and curfew
 * levels; yellow at least while pending), and the Airports tab button turns red while any alert
 * is pending. Opening the card clears that airport's alert. A later OUT/OFF edit that finds the
 * airport improved clears it too. An IN edit or a date entry changes nothing about alerts. The
 * alerts live in memory only (session): not in S, not saved.
 *
 *   TC-190-001  WX positive: L06 OUT −30, DEST weather green → yellow, card unchanged
 *   TC-190-002  WX positive: L09 OUT +60, ORIG weather green → red (departure re-evaluated)
 *   TC-190-003  WX negative: L05 OUT −30, DEST weather red → green
 *   TC-190-004  no change: L08, all six shifts: no alert, tab off
 *   TC-190-005  synthetic: the same weather rows in another order: no alert
 *   TC-190-006  NOTAM positive: L02 OUT +30, DEST ALT NOTAM yellow → red
 *   TC-190-007  NOTAM positive (option C): L20 OUT +60, both EN ROUTE ALTs a NOTAM newly in effect, same level
 *   TC-190-008  NOTAM negative: T3 OUT −120, an EN ROUTE ALT NOTAM red → yellow
 *   TC-190-009  NOTAM negative: T3 OUT +30, a NOTAM only drops out of effect
 *   TC-190-010  curfew positive: L14 OUT +60, DEST ALT curfew green → red, card stays yellow: red marker
 *   TC-190-011  curfew positive: T1 OUT +120, DEST curfew green → yellow: marker = worst of three
 *   TC-190-012  curfew negative: L02 OUT −120, DEST ALT curfew red → green
 *   TC-190-013  no data: synthetic airports without text, unknown / none never alert
 *   TC-190-014  ETA becomes known: synthetic package without OUT, OUT entered inside a curfew
 *   TC-190-015  synthetic green card whose weather goes yellow: alert, yellow marker
 *   TC-190-016  L22, all six shifts: the OFP-window (CFS) alternates never move and never alert (F-58)
 *   TC-190-017  invalid entry: OUT "2400" (L02, and a synthetic flight without a date): no alert
 *   TC-190-018  L02 OUT +120: two alerts; opening one keeps the tab red; opening both clears it
 *   TC-190-019  second edit: a pending alert stays through a no-change edit; a new worsening adds or renews
 *   TC-190-020  L02 OUT +60, then back to the OFP OUT: the alert clears by itself; statuses as at import
 *   TC-190-021  session only: nothing saved, no key in S; flight switch, reset and new import clear; tab switch keeps
 *   TC-190-022  OFF trigger: L12 OFF = planned OFF +60
 *   TC-190-023  IN edit (L12 +60, T1 −60, L06 −60): no alert, no card rebuild, pending alerts untouched
 *   TC-190-024  the evaluation is unchanged: evalAirport() equals snapshots-app on every FlightKeys package
 *   TC-190-025  level falls, part unchanged: L23 OUT +30 DEST (a weather condition red → yellow); NOTAM synthetic
 *   TC-190-026  midnight crossing: L16 −30, L01 +120, L11 −120: alerts as found; the dated timeline moves a day
 *   TC-190-027  a date entry (_d57Set) raises no alert and leaves pending alerts untouched
 *   TC-190-028  partial improvement: L14 OUT +60 then +30: the alert clears; a no-change edit keeps it
 *   TC-190-029  mixed edit: one part worse, another better: alert (synthetic flight and compare)
 *   TC-190-030  the tab-button class
 *   TC-190-031  the card-marker class
 *   TC-190-032  the card markup: the class is on the rebuilt card's ICAO after the edit, gone after opening
 *   TC-190-033  a status read that fails (an exception inside the compare): the edit is still made, no alert, nothing thrown
 *
 * Fixtures are read at run time through the app's import path; packages are named by label
 * (T1–T3, L01–L23) and airports by role. No ICAO code from a fixture appears here or in a
 * message. Synthetic airports are XXXO / XXXX / XXXA / XXXB. All times are UTC.
 */

const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const fs     = require('fs');
const path   = require('path');
const { loadApp } = require('../harness');
const { importFixture, readManifest, requireFixtures, peek } = require('../lib/app-path');
const { evalArgsFor, callEvalNotams, notamIdOf } = require('../lib/v0-snapshots');
// Key-order independent JSON (the committed snapshots are written with sorted keys).
const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]])) : x));

// A boolean compare for values that hold fixture data (ICAO codes, NOTAM IDs): a failure prints no fixture text.
const same = (x, y) => canon(x) === canon(y);

const run  = (app, code) => vm.runInContext(code, app.sandbox);
const hm   = s => parseInt(s.slice(0, 2), 10) * 60 + parseInt(s.slice(2), 10);
const addHM = (hhmm, mins) => { const t = ((hm(hhmm) + mins) % 1440 + 1440) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + String(t % 60).padStart(2, '0'); };
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const ofpDate = d => `${d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(2, 4)}`;
const SHIFTS = [-120, -60, -30, 30, 60, 120];
const RANK = { green: 1, yellow: 2, red: 3 };

// ── The app as the crew drives it ────────────────────────────────────────────
// The edit pop-up: confirmEdit() reads document.getElementById('editInput').value. Other ids can
// be given fakes (fakes[id]); everything else is the harness stub.
function withDoc(app) {
  if (app._fakes) return app._fakes;
  const fakes = { editInput: { value: '', maxLength: 0, focus() {}, select() {}, addEventListener() {} } };
  const doc = app.sandbox.document;
  app.sandbox.document = new Proxy(doc, {
    get: (t, p) => (p === 'getElementById' ? (id => (id in fakes ? fakes[id] : t.getElementById(id)))
      : p === 'createElement' && fakes.__createElement ? fakes.__createElement : t[p]),
  });
  app._fakes = fakes;
  return fakes;
}
function edit(app, field, value) {
  withDoc(app).editInput.value = value;
  run(app, `_editField = ${JSON.stringify(field)}`);
  app.confirmEdit();
}
// The pending alerts (ICAO codes), read without the feature's own helpers: on a build without the
// feature this is empty, so a positive test fails on its assertion.
const pending = app => JSON.parse(run(app, "JSON.stringify(typeof _aptAlerts === 'undefined' ? [] : [..._aptAlerts])"));
// The pending alerts as the sorted roles of their airports (never the ICAO).
function alertRoles(app) {
  const p = new Set(pending(app));
  return [...app.getAllAirports()].filter(a => p.has(a.icao)).map(a => a.role).sort();
}
const icaoOf = (app, role, k = 0) => app.getAllAirports().filter(a => a.role === role)[k].icao;
const fn = (app, name) => {
  assert.equal(typeof app[name], 'function', `${name} is not implemented`);
  return app[name];
};
const tabClass = app => fn(app, '_aptAlertTabClass')();
const mark = (app, icao, cardColor, curfewColor) => fn(app, '_aptAlertMark')(icao, cardColor, curfewColor);

// ── Fixtures, by label ───────────────────────────────────────────────────────
const PROTO = { 'FK_UAAA-EHAM_27OCT26_prototype': 'T1', 'FK_ZUCK-UAAA_27OCT26_prototype': 'T2', 'FK_KLAX-RKSI_31OCT26_rda-etp_prototype': 'T3' };
let _fx = null;
function fixtures() {
  if (_fx) return _fx;
  const dir = requireFixtures();
  let n = 0;
  const byLabel = new Map();
  for (const fx of readManifest(dir).fixtures.filter(f => f.format === 'flightkeys'))
    byLabel.set(PROTO[fx.id] || 'L' + String(++n).padStart(2, '0'), fx);
  _fx = { dir, byLabel };
  return _fx;
}
async function load(label) {
  const { dir, byLabel } = fixtures();
  assert.ok(byLabel.has(label), `fixture ${label}`);
  const imp = await importFixture(byLabel.get(label), dir);
  imp.label = label;
  imp.ofpOut = imp.S.outZ;
  imp.ofpIn = imp.S.etaDest;
  imp.plannedOff = run(imp.app, '_tlHHMM(_tlPlannedOffMs())');
  return imp;
}
const out = (imp, mins) => edit(imp.app, 'outZ', addHM(imp.ofpOut, mins));

// ── Independent oracle (test/lib, not the code under test) ───────────────────
// Per airport: the card colour, the weather level (worst of the card's weather rows), the NOTAM
// IDs in effect at yellow / red (evalNotams() called as the NOTAM golden calls it, IDs keyed as it
// keys them) with the worst NOTAM level, and the curfew colour.
function oracle(imp) {
  const { app } = imp;
  const res = {};
  for (const apt of app.getAllAirports()) {
    const d = imp.airportData[apt.icao] || { notams: '', weather: '' };
    const st = app.evalAirport(apt.icao, apt.eta, d.notams, d.weather, apt.wxWindow, apt.role, imp.S.acftType);
    const wx = (st.wxIssues || []).reduce((w, i) => ((RANK[i.level] || 0) > (RANK[w] || 0) ? i.level : w), 'none');
    const a = evalArgsFor(imp, apt);
    let notam = 'none'; const ids = new Map();
    if (a) {
      const r = callEvalNotams(app, a);
      notam = r.worst;
      r.issues.filter(i => i.notamRaw && RANK[i.level] > 1).forEach(i => ids.set(notamIdOf(i.notamRaw), i.level));
    }
    res[apt.icao] = { role: apt.role, card: st.color, wx, notam, ids, curfew: app.evalCurfew(apt.icao, apt.eta, apt.role).color,
                      wxRows: (st.wxIssues || []).filter(i => RANK[i.level] > 1).length };
  }
  return res;
}
const newIds = (b, a) => [...a.ids.keys()].filter(k => !b.ids.has(k));
const goneIds = (b, a) => [...b.ids.keys()].filter(k => !a.ids.has(k));

// ── Synthetic flights (as test/unit/deval-dates.test.js builds them) ─────────
//   alts: [{ icao, role, off }]; data: { ICAO: { notams, weather, curfew } }
function flight({ dof = '2026-03-09', out = '1000', destOff = 300, trip = null, taxi = 20, alts = [], data = {} } = {}) {
  const app = loadApp();
  run(app, 'resetStateForNewFlight()');
  Object.assign(app.S, {
    fltNum: 'XXX1', date: dof ? ofpDate(dof) : '', outZ: out, origIcao: 'XXXO', destIcao: 'XXXX',
    etaDest: out ? addHM(out, destOff) : '', destEtaOffsetMins: destOff,
    tripMinutes: trip === null ? destOff - taxi : trip, taxiMins: taxi, acftType: 'B744',
    altData: alts.map(a => ({ icao: a.icao, role: a.role, ofpEta: out ? addHM(out, a.off) : '', ofpOffsetMins: a.off, currentEta: out ? addHM(out, a.off) : '' })),
  });
  app.sandbox.window._flightDateISO = dof;
  const ad = peek(app, 'airportData');
  for (const [icao, d] of Object.entries(data)) ad[icao] = Object.assign({ notams: '', weather: '' }, d);
  run(app, '_tlBuild()');
  return app;
}
const synCard = (app, icao) => {
  const apt = app.getAllAirports().find(a => a.icao === icao);
  const d = peek(app, 'airportData')[icao] || { notams: '', weather: '' };
  return { st: app.evalAirport(apt.icao, apt.eta, d.notams, d.weather, apt.wxWindow, apt.role, app.S.acftType),
           cf: app.evalCurfew(apt.icao, apt.eta, apt.role) };
};
// A synthetic part snapshot for the compare.
const snap = (o = {}) => Object.assign({ wx: 'green', notam: 'green', curfew: 'none', wxKinds: {}, notamIds: {} }, o);
const diff = (app, b, a) => fn(app, '_aptAlertDiff')(b, a);

// A fake airport card (toggleAptInputs, _aptAlertOpen) and the tab button, recording what is set.
function fakeCard(app, icao, expanded) {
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
function fakeTab(app) {
  const fakes = withDoc(app);
  if (!fakes['ftab-airports']) {
    const cls = new Set(['flight-tab']);
    fakes['ftab-airports'] = { cls, classList: { toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; },
                                                 add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) } };
  }
  return fakes['ftab-airports'].cls;
}

// ══ TC-190-001 ══════════════════════════════════════════════════════════════
test('TC-190-001 WX positive: L06 OUT −30, DEST weather green → yellow under an unchanged card: alert, tab red', async () => {
  const imp = await load('L06'); const { app } = imp;
  const tab = fakeTab(app);
  const dest = icaoOf(app, 'DEST');
  const b = oracle(imp)[dest];
  out(imp, -30);
  const a = oracle(imp)[dest];
  assert.deepEqual([b.wx, a.wx], ['green', 'yellow'], 'premise: DEST weather green → yellow');
  assert.equal(a.card, b.card, 'premise: the card colour does not change');
  assert.deepEqual(alertRoles(app), ['DEST']);
  assert.equal(tabClass(app), 'apt-alert');
  assert.ok(tab.has('apt-alert'), 'the Airports tab button carries the class');
});

// ══ TC-190-002 ══════════════════════════════════════════════════════════════
test('TC-190-002 WX positive: L09 OUT +60, ORIG weather green → red at the new departure time: alert on ORIG', async () => {
  const imp = await load('L09'); const { app } = imp;
  const orig = icaoOf(app, 'ORIG');
  const b = oracle(imp)[orig];
  out(imp, 60);
  const a = oracle(imp)[orig];
  assert.deepEqual([b.wx, a.wx], ['green', 'red'], 'premise: ORIG weather green → red');
  assert.deepEqual(alertRoles(app), ['ORIG']);
});

// ══ TC-190-003 ══════════════════════════════════════════════════════════════
test('TC-190-003 WX negative: L05 OUT −30, DEST weather red → green: no alert', async () => {
  const imp = await load('L05'); const { app } = imp;
  const dest = icaoOf(app, 'DEST');
  const b = oracle(imp)[dest];
  out(imp, -30);
  const a = oracle(imp)[dest];
  assert.deepEqual([b.wx, a.wx], ['red', 'green'], 'premise: DEST weather red → green');
  assert.deepEqual(alertRoles(app), []);
  assert.equal(tabClass(app), '');
});

// ══ TC-190-004 ══════════════════════════════════════════════════════════════
test('TC-190-004 no change: L08, all six OUT shifts: no airport changes and no alert, tab off', async () => {
  let airportShifts = 0;
  for (const sh of SHIFTS) {
    const imp = await load('L08'); const { app } = imp;
    const b = oracle(imp);
    out(imp, sh);
    const a = oracle(imp);
    for (const k of Object.keys(a)) {
      assert.ok(same([a[k].wx, a[k].notam, a[k].curfew, [...a[k].ids.keys()].sort()],
                     [b[k].wx, b[k].notam, b[k].curfew, [...b[k].ids.keys()].sort()]), `premise: ${a[k].role} unchanged at ${sh}`);
      airportShifts++;
    }
    assert.deepEqual(alertRoles(app), [], `OUT ${sh}`);
    assert.equal(tabClass(app), '', `tab at ${sh}`);
  }
  assert.equal(airportShifts, 30);
});

// ══ TC-190-005 ══════════════════════════════════════════════════════════════
// The same two weather rows (one red, one yellow), produced in the opposite order (the forecast
// and the OFP Remarks weather swapped): the airport is the same, so no alert.
test('TC-190-005 synthetic: the same weather rows in another order: the compare finds no change', () => {
  const tafA = 'TAF XXXX 091100Z 0912/1018 27010KT 1SM BR OVC005\n';   // a red row
  const tafB = 'TAF XXXX 091100Z 0912/1018 27010KT P6SM SKC TSRA\n';
  const app = flight({ data: { XXXX: { weather: tafA, remarksWeather: [{ text: tafB }] } } });
  const first = [...synCard(app, 'XXXX').st.wxIssues].map(i => i.level + ' ' + i.text);
  const before = fn(app, '_aptAlertSnap')();
  const d = peek(app, 'airportData').XXXX;
  d.weather = tafB; d.remarksWeather = [{ text: tafA }];
  const second = [...synCard(app, 'XXXX').st.wxIssues].map(i => i.level + ' ' + i.text);
  assert.equal(first.length, 2, 'premise: two weather rows');
  assert.deepEqual(first.map(r => r.split(' ')[0]), ['red', 'yellow'], 'premise: of different levels');
  assert.deepEqual([...second].sort(), [...first].sort(), 'premise: the same rows');
  assert.notDeepEqual(second, first, 'premise: in another order');
  const after = fn(app, '_aptAlertSnap')();
  assert.equal(diff(app, before.XXXX, after.XXXX), 'same');
});

// ══ TC-190-006 ══════════════════════════════════════════════════════════════
test('TC-190-006 NOTAM positive: L02 OUT +30, DEST ALT NOTAM yellow → red: alert', async () => {
  const imp = await load('L02'); const { app } = imp;
  const alt = icaoOf(app, 'DEST ALT');
  const b = oracle(imp)[alt];
  out(imp, 30);
  const a = oracle(imp)[alt];
  assert.deepEqual([b.notam, a.notam], ['yellow', 'red'], 'premise: DEST ALT NOTAM yellow → red');
  assert.deepEqual(alertRoles(app), ['DEST ALT']);
});

// ══ TC-190-007 ══════════════════════════════════════════════════════════════
test('TC-190-007 NOTAM positive (option C): L20 OUT +60, a NOTAM newly in effect at the same level: alert on both EN ROUTE ALTs', async () => {
  const imp = await load('L20'); const { app } = imp;
  const b = oracle(imp);
  out(imp, 60);
  const a = oracle(imp);
  const changed = Object.keys(a).filter(k => newIds(b[k], a[k]).length);
  assert.deepEqual(changed.map(k => a[k].role).sort(), ['EN ROUTE ALT', 'EN ROUTE ALT'], 'premise: two airports with a new NOTAM ID');
  for (const k of changed) {
    assert.deepEqual([b[k].notam, b[k].wx, b[k].curfew], [a[k].notam, a[k].wx, a[k].curfew], 'premise: no part level changes');
  }
  assert.deepEqual(alertRoles(app), ['EN ROUTE ALT', 'EN ROUTE ALT']);
});

// ══ TC-190-008 ══════════════════════════════════════════════════════════════
test('TC-190-008 NOTAM negative: T3 OUT −120, an EN ROUTE ALT NOTAM red → yellow: no alert', async () => {
  const imp = await load('T3'); const { app } = imp;
  const b = oracle(imp);
  out(imp, -120);
  const a = oracle(imp);
  const fell = Object.keys(a).filter(k => b[k].notam === 'red' && a[k].notam === 'yellow');
  assert.deepEqual(fell.map(k => a[k].role), ['EN ROUTE ALT'], 'premise: one NOTAM part red → yellow');
  assert.equal(newIds(b[fell[0]], a[fell[0]]).length, 0, 'premise: nothing new in effect');
  assert.deepEqual(alertRoles(app), []);
});

// ══ TC-190-009 ══════════════════════════════════════════════════════════════
test('TC-190-009 NOTAM negative: T3 OUT +30, a NOTAM only drops out of effect: no alert (not a set inequality)', async () => {
  const imp = await load('T3'); const { app } = imp;
  const b = oracle(imp);
  out(imp, 30);
  const a = oracle(imp);
  const k = Object.keys(a).find(x => goneIds(b[x], a[x]).length);
  assert.ok(k, 'premise: a NOTAM drops out of effect');
  assert.equal(newIds(b[k], a[k]).length, 0, 'premise: none comes into effect');
  assert.deepEqual([b[k].notam, b[k].wx, b[k].curfew], [a[k].notam, a[k].wx, a[k].curfew], 'premise: no part level changes');
  assert.deepEqual(alertRoles(app), []);
});

// ══ TC-190-010 ══════════════════════════════════════════════════════════════
test('TC-190-010 curfew positive: L14 OUT +60, DEST ALT curfew green → red while the card stays yellow: alert, red marker', async () => {
  const imp = await load('L14'); const { app } = imp;
  const alt = icaoOf(app, 'DEST ALT');
  const b = oracle(imp)[alt];
  out(imp, 60);
  const a = oracle(imp)[alt];
  assert.deepEqual([b.curfew, a.curfew], ['green', 'red'], 'premise: curfew green → red');
  assert.deepEqual([b.card, a.card], ['yellow', 'yellow'], 'premise: the card stays yellow');
  assert.deepEqual(alertRoles(app), ['DEST ALT']);
  assert.equal(mark(app, alt, a.card, a.curfew), 'nt-red', 'the marker is red: the worst of WX, NOTAM and curfew, not the card colour');
});

// ══ TC-190-011 ══════════════════════════════════════════════════════════════
test('TC-190-011 curfew positive: T1 OUT +120, DEST curfew green → yellow: alert; marker = the worst of the three as measured', async () => {
  const imp = await load('T1'); const { app } = imp;
  const dest = icaoOf(app, 'DEST');
  const b = oracle(imp)[dest];
  out(imp, 120);
  const a = oracle(imp)[dest];
  assert.deepEqual([b.curfew, a.curfew], ['green', 'yellow'], 'premise: curfew green → yellow');
  assert.deepEqual([b.wx, b.notam, b.card], [a.wx, a.notam, a.card], 'premise: weather and NOTAM levels unchanged');
  assert.equal(a.card, 'red', 'measured: the card is red (NOTAM)');
  assert.deepEqual(alertRoles(app), ['DEST']);
  assert.equal(mark(app, dest, a.card, a.curfew), 'nt-red');
});

// ══ TC-190-012 ══════════════════════════════════════════════════════════════
test('TC-190-012 curfew negative: L02 OUT −120, DEST ALT curfew red → green: no alert', async () => {
  const imp = await load('L02'); const { app } = imp;
  const alt = icaoOf(app, 'DEST ALT');
  const b = oracle(imp)[alt];
  out(imp, -120);
  const a = oracle(imp)[alt];
  assert.deepEqual([b.curfew, a.curfew], ['red', 'green'], 'premise: curfew red → green');
  assert.deepEqual(alertRoles(app), []);
});

// ══ TC-190-013 ══════════════════════════════════════════════════════════════
test('TC-190-013 no data: unknown and none never alert and never rank above or below a level', () => {
  const app = flight({ alts: [{ icao: 'XXXA', role: 'DEST ALT', off: 330 }] });
  edit(app, 'outZ', '1200');
  assert.deepEqual(pending(app), [], 'airports with no NOTAM, weather or curfew text: no alert');
  const s = fn(app, '_aptAlertSnap')();
  for (const k of ['XXXO', 'XXXX', 'XXXA']) assert.deepEqual([s[k].wx, s[k].notam, s[k].curfew], ['none', 'none', 'none'], 'no data');
  // The compare: a part that is unknown / none on either side is not compared.
  for (const [p, none] of [['wx', 'none'], ['notam', 'none'], ['curfew', 'none'], ['wx', 'unknown'], ['notam', 'unknown']]) {
    for (const lvl of ['green', 'yellow', 'red']) {
      assert.equal(diff(app, snap({ [p]: none }), snap({ [p]: lvl })), 'same', `${p} ${none} → ${lvl}`);
      assert.equal(diff(app, snap({ [p]: lvl }), snap({ [p]: none })), 'same', `${p} ${lvl} → ${none}`);
    }
    assert.equal(diff(app, snap({ [p]: none }), snap({ [p]: none })), 'same');
  }
  // …while a known level still compares (positive and negative).
  assert.equal(diff(app, snap({ curfew: 'green' }), snap({ curfew: 'yellow' })), 'worse');
  assert.equal(diff(app, snap({ curfew: 'yellow' }), snap({ curfew: 'green' })), 'better');
});

// ══ TC-190-014 ══════════════════════════════════════════════════════════════
test('TC-190-014 ETA becomes known: a package without OUT, curfew text; the crew enters an OUT inside the window: alert', () => {
  const data = { XXXX: { curfew: 'CURFEW 2200-0600Z' } };
  const app = flight({ out: '', destOff: 300, data });
  assert.equal(synCard(app, 'XXXX').cf.color, 'green', 'premise: ETA unknown → curfew advisory green');
  edit(app, 'outZ', '1800');
  assert.equal(app.S.etaDest, '2300', 'premise: DEST ETA now known');
  assert.equal(synCard(app, 'XXXX').cf.color, 'red', 'premise: inside the curfew');
  assert.deepEqual(pending(app), ['XXXX']);
  // Negative: entered well outside the window → the curfew stays green, no alert.
  const app2 = flight({ out: '', destOff: 300, data });
  edit(app2, 'outZ', '0900');
  assert.equal(synCard(app2, 'XXXX').cf.color, 'green');
  assert.deepEqual(pending(app2), []);
});

// ══ TC-190-015 ══════════════════════════════════════════════════════════════
const TAF_LATE_TEMPO = 'TAF XXXX 091100Z 0912/1018 27010KT P6SM SKC\nTEMPO 0916/0919 4SM BR\n';
test('TC-190-015 synthetic green card whose weather goes yellow: alert, yellow marker', () => {
  const app = flight({ out: '0900', destOff: 300, data: { XXXX: { weather: TAF_LATE_TEMPO } } });
  assert.equal(synCard(app, 'XXXX').st.color, 'green', 'premise: green card (ETA 1400Z)');
  edit(app, 'outZ', '1100');
  const c = synCard(app, 'XXXX');
  assert.equal(c.st.color, 'yellow', 'premise: yellow card (ETA 1600Z, TEMPO 4SM)');
  assert.deepEqual(pending(app), ['XXXX']);
  assert.equal(mark(app, 'XXXX', c.st.color, c.cf.color), 'nt-yel');
  // Negative: the same edit on the same weather without the TEMPO → no alert.
  const app2 = flight({ out: '0900', destOff: 300, data: { XXXX: { weather: 'TAF XXXX 091100Z 0912/1018 27010KT P6SM SKC\n' } } });
  edit(app2, 'outZ', '1100');
  assert.deepEqual(pending(app2), []);
});

// ══ TC-190-016 ══════════════════════════════════════════════════════════════
test('TC-190-016 L22, all six OUT shifts: the OFP-window (CFS) alternates do not move and never alert (F-58)', async () => {
  let cfsChecked = 0;
  for (const sh of SHIFTS) {
    const imp = await load('L22'); const { app } = imp;
    const cfsBefore = app.getAllAirports().filter(a => a.wxWindow).map(a => [a.icao, a.eta]);
    out(imp, sh);
    const cfsAfter = app.getAllAirports().filter(a => a.wxWindow).map(a => [a.icao, a.eta]);
    assert.equal(cfsBefore.length, 3, 'premise: three CFS alternates');
    assert.ok(same(cfsAfter, cfsBefore), `the CFS alternates' ETAs do not move (${sh})`);
    const p = new Set(pending(app));
    for (const [icao] of cfsAfter) { assert.equal(p.has(icao), false, `no CFS alert (${sh})`); cfsChecked++; }
    assert.deepEqual(alertRoles(app), [], `L22 has no alert at ${sh}`);
  }
  assert.equal(cfsChecked, 18);
});

// ══ TC-190-017 ══════════════════════════════════════════════════════════════
test('TC-190-017 invalid entry: OUT "2400" changes nothing and cannot alert', async () => {
  const imp = await load('L02'); const { app } = imp;
  const tl0 = JSON.stringify(run(app, '_tl'));
  edit(app, 'outZ', '2400');
  assert.equal(JSON.stringify(run(app, '_tl')), tl0, 'the timeline is unchanged');
  assert.deepEqual(alertRoles(app), []);
  // A pending alert is not touched by an invalid entry either.
  out(imp, 30);
  assert.deepEqual(alertRoles(app), ['DEST ALT']);
  for (const v of ['2400', '003', '']) edit(app, 'outZ', v);
  assert.deepEqual(alertRoles(app), ['DEST ALT'], 'pending alert unchanged by invalid entries');
  // Without a flight date (no timeline) "2400" still recalculates the HHMM the evaluation reads:
  // the ETA moves into the curfew, but an invalid entry is never compared (D-TBD-4-3).
  const syn = flight({ dof: '', out: '1000', destOff: 300, data: { XXXX: { curfew: 'CURFEW 0300-0600Z' } } });
  edit(syn, 'outZ', '2400');
  assert.equal(synCard(syn, 'XXXX').cf.color, 'red', 'premise: the HHMM moved into the curfew');
  assert.deepEqual(pending(syn), [], 'no alert from an invalid entry');
  // Positive control on the same flight: a valid OUT that moves the ETA into the curfew alerts.
  const syn2 = flight({ dof: '', out: '1000', destOff: 300, data: { XXXX: { curfew: 'CURFEW 0300-0600Z' } } });
  edit(syn2, 'outZ', '0000');
  assert.deepEqual(pending(syn2), ['XXXX']);
});

// ══ TC-190-018 ══════════════════════════════════════════════════════════════
test('TC-190-018 L02 OUT +120: two alerts; opening one keeps the tab red; opening the second clears it', async () => {
  const imp = await load('L02'); const { app } = imp;
  const tab = fakeTab(app);
  out(imp, 120);
  assert.deepEqual(alertRoles(app), ['DEST ALT', 'EN ROUTE ALT']);
  const alt = icaoOf(app, 'DEST ALT'), enr = icaoOf(app, 'EN ROUTE ALT');
  const c1 = fakeCard(app, alt, false);
  app.toggleAptInputs(alt);                       // the crew taps the header: the card opens
  assert.equal(c1.hdr.attrs['aria-expanded'], 'true');
  assert.deepEqual(alertRoles(app), ['EN ROUTE ALT'], 'that airport\'s alert is cleared');
  assert.equal(c1.cls.has('nt-red') || c1.cls.has('nt-yel'), false, 'its marker is removed');
  assert.equal(mark(app, alt, 'red', 'red'), '', 'and is not drawn on the next build');
  assert.equal(tabClass(app), 'apt-alert', 'one of two opened: the tab stays red');
  assert.ok(tab.has('apt-alert'));
  fakeCard(app, enr, false);
  app.toggleAptInputs(enr);
  assert.deepEqual(alertRoles(app), []);
  assert.equal(tabClass(app), '', 'all opened: the tab clears');
  assert.equal(tab.has('apt-alert'), false);
});

// ══ TC-190-019 ══════════════════════════════════════════════════════════════
test('TC-190-019 second edit: a pending alert stays through a no-change edit; a new worsening adds an alert or renews an opened one', async () => {
  const imp = await load('L02'); const { app } = imp;
  out(imp, 30);
  assert.deepEqual(alertRoles(app), ['DEST ALT']);
  const b = oracle(imp);
  out(imp, 60);                                   // +30 → +60: nothing changes on any airport
  const a = oracle(imp);
  for (const k of Object.keys(a)) assert.ok(same([a[k].wx, a[k].notam, a[k].curfew, [...a[k].ids.keys()].sort()],
                                                 [b[k].wx, b[k].notam, b[k].curfew, [...b[k].ids.keys()].sort()]), `premise: ${a[k].role} no change`);
  assert.deepEqual(alertRoles(app), ['DEST ALT'], 'the pending alert stays');
  out(imp, 120);                                  // +60 → +120: EN ROUTE ALT curfew worse
  assert.deepEqual(alertRoles(app), ['DEST ALT', 'EN ROUTE ALT'], 'a new worsening adds an alert; none is cleared');
  // Renewal on an airport opened earlier (L14 DEST ALT: curfew green → yellow, then yellow → red).
  const imp2 = await load('L14'); const app2 = imp2.app;
  out(imp2, 30);
  assert.deepEqual(alertRoles(app2), ['DEST ALT']);
  const alt = icaoOf(app2, 'DEST ALT');
  fakeCard(app2, alt, false); app2.toggleAptInputs(alt);
  assert.deepEqual(alertRoles(app2), [], 'opened');
  out(imp2, 60);
  assert.deepEqual(alertRoles(app2), ['DEST ALT'], 'a new worsening starts the cycle again');
});

// ══ TC-190-020 ══════════════════════════════════════════════════════════════
test('TC-190-020 L02 OUT +60, then back to the OFP OUT: statuses as at import, the alert clears by itself', async () => {
  const imp = await load('L02'); const { app } = imp;
  const o0 = oracle(imp);
  out(imp, 60);
  assert.deepEqual(alertRoles(app), ['DEST ALT']);
  edit(app, 'outZ', imp.ofpOut);
  const o1 = oracle(imp);
  for (const k of Object.keys(o0)) assert.ok(same([o1[k].card, o1[k].wx, o1[k].notam, o1[k].curfew, [...o1[k].ids.keys()].sort()],
                                                  [o0[k].card, o0[k].wx, o0[k].notam, o0[k].curfew, [...o0[k].ids.keys()].sort()]), `${o0[k].role} as at import`);
  assert.deepEqual(alertRoles(app), [], 'improved against the status just before the edit: cleared');
  assert.equal(tabClass(app), '');
});

// ══ TC-190-021 ══════════════════════════════════════════════════════════════
test('TC-190-021 session only: no alert data saved, no key in S; flight switch, reset and new import clear; tab switch keeps', async () => {
  const imp = await load('L02'); const { app } = imp;
  const keys0 = Object.keys(app.S).sort();
  out(imp, 30);
  assert.deepEqual(alertRoles(app), ['DEST ALT']);
  assert.deepEqual(Object.keys(app.S).sort(), keys0, 'no key added to S');
  assert.equal(Object.keys(app.S).some(k => /^apt.*alert/i.test(k)), false);
  app.saveFlight();
  const saved = JSON.stringify(app.getFlights());
  run(app, 'typeof _aptAlerts !== "undefined" && _aptAlerts.clear()');
  app.saveFlight();
  const savedNone = JSON.stringify(app.getFlights().map(f => ({ ...f, at: undefined })));
  assert.equal(JSON.stringify(JSON.parse(saved).map(f => ({ ...f, at: undefined }))), savedNone, 'the save is the same with or without alerts');
  // Raise again; a tab switch (which rebuilds the cards) keeps it.
  edit(app, 'outZ', imp.ofpOut); out(imp, 30);
  assert.deepEqual(alertRoles(app), ['DEST ALT']);
  fn(app, 'switchFlightTab')('airports');
  assert.deepEqual(alertRoles(app), ['DEST ALT'], 'tab switch keeps the alert');
  // Flight switch (loadFlight) → none, and none comes back from the save.
  app.loadFlight(app.getFlights()[0]);
  assert.equal(pending(app).length, 0, 'flight switch: lost (session only)');
  // Reset → none.
  edit(app, 'outZ', imp.ofpOut); out(imp, 30);
  assert.equal(pending(app).length, 1, 'raised again');
  fn(app, 'resetStateForNewFlight')();
  assert.equal(pending(app).length, 0, 'reset for a new flight: cleared');
  // A new import in the same session → none, and S has no alert key.
  const imp2 = await load('L02'); out(imp2, 30);
  assert.deepEqual(alertRoles(imp2.app), ['DEST ALT']);
  const { dir, byLabel } = fixtures();
  await importFixture(byLabel.get('L02'), dir, { app: imp2.app });
  assert.equal(pending(imp2.app).length, 0, 'a new import clears');
  assert.equal(fn(imp2.app, '_aptAlertTabClass')(), '');
});

// ══ TC-190-022 ══════════════════════════════════════════════════════════════
test('TC-190-022 OFF trigger: L12 OFF = planned OFF +60: alert on DEST as found', async () => {
  const imp = await load('L12'); const { app } = imp;
  const dest = icaoOf(app, 'DEST');
  const b = oracle(imp)[dest];
  edit(app, 'offZ', addHM(imp.plannedOff, 60));
  const a = oracle(imp)[dest];
  assert.deepEqual([b.wx, a.wx], ['green', 'yellow'], 'premise: DEST weather green → yellow');
  assert.deepEqual(alertRoles(app), ['DEST']);
  // Negative: OFF at the planned OFF moves nothing → no alert.
  const imp2 = await load('L12');
  edit(imp2.app, 'offZ', imp2.plannedOff);
  assert.deepEqual(alertRoles(imp2.app), []);
});

// ══ TC-190-023 ══════════════════════════════════════════════════════════════
test('TC-190-023 IN edit (L12 +60, T1 −60, L06 −60): no alert, no card rebuild, pending alerts untouched', async () => {
  for (const [label, sh] of [['L12', 60], ['T1', -60], ['L06', -60]]) {
    const imp = await load(label); const { app } = imp;
    const dest = icaoOf(app, 'DEST');
    let rebuilds = 0;
    const realBuild = app.sandbox.buildAirportCards;
    app.sandbox.buildAirportCards = function () { rebuilds++; return realBuild.apply(this, arguments); };
    const b = oracle(imp)[dest];
    const wxBadge = () => run(app, `buildAptStatusLines().some(l => l.includes('>${dest}<') && l.includes('>WX</span>'))`);
    const badgeBefore = wxBadge();
    edit(app, 'etaDest', addHM(imp.ofpIn, sh));
    const a = oracle(imp)[dest];
    assert.ok(RANK[a.wx] > RANK[b.wx] || newIds(b, a).length, `premise ${label}: DEST is worse after the IN edit`);
    // The Briefing tab shows the change as on main: on L12 and L06 the DEST line gains its WX badge.
    // (T1's DEST line has a WX badge before the edit already, from NOTAM rows the Briefing counts as WX.)
    if (label !== 'T1') assert.ok(!badgeBefore && wxBadge(), `${label}: the Briefing DEST line gains its WX badge`);
    assert.deepEqual(alertRoles(app), [], `${label}: no alert`);
    assert.equal(rebuilds, 0, `${label}: no card rebuild`);
    app.sandbox.buildAirportCards = realBuild;
  }
  // Pending alerts are not changed by an IN edit (neither added nor cleared).
  const imp = await load('L06'); const { app } = imp;
  let rebuilds = 0;
  const realBuild = app.sandbox.buildAirportCards;
  app.sandbox.buildAirportCards = function () { rebuilds++; return realBuild.apply(this, arguments); };
  out(imp, -30);
  assert.equal(rebuilds, 1, 'control: an OUT edit rebuilds the cards once (the spy sees it)');
  assert.deepEqual(alertRoles(app), ['DEST']);
  edit(app, 'etaDest', imp.ofpIn);                // DEST weather improves at the OFP ETA
  assert.deepEqual(alertRoles(app), ['DEST'], 'an IN edit does not clear a pending alert');
  assert.equal(rebuilds, 1, 'and does not rebuild the cards');
});

// ══ TC-190-024 ══════════════════════════════════════════════════════════════
test('TC-190-024 the evaluation is unchanged: every FlightKeys package at the OFP times equals snapshots-app; no alert after import', async () => {
  const { dir, byLabel } = fixtures();
  let n = 0;
  for (const [label, fx] of byLabel) {
    const imp = await importFixture(fx, dir); const { app } = imp;
    const snapFile = path.join(dir, 'snapshots-app', `${fx.id}.json`);
    const want = JSON.parse(fs.readFileSync(snapFile, 'utf8')).status;
    const got = app.getAllAirports().map(apt => {
      const d = imp.airportData[apt.icao] || { notams: '', weather: '' };
      const st = app.evalAirport(apt.icao, apt.eta, d.notams, d.weather, apt.wxWindow, apt.role, imp.S.acftType);
      return { icao: apt.icao, role: apt.role, color: st.color, isEwins: st.isEwins, issues: st.issues.map(i => ({ level: i.level, text: i.text })) };
    });
    assert.ok(canon(got) === canon(want), `${label}: evalAirport() equals snapshots-app`);   // a boolean: no fixture text in the log
    assert.equal(Object.keys(app.S).some(k => /^apt.*alert/i.test(k)), false, `${label}: no alert key in S`);
    assert.equal(pending(app).length, 0, `${label}: no alert after import`);
    n++;
  }
  assert.equal(n, 26);
});

// ══ TC-190-025 ══════════════════════════════════════════════════════════════
test('TC-190-025 an item whose level only falls (part unchanged) is not new: L23 OUT +30 DEST; NOTAM synthetic', async () => {
  const imp = await load('L23'); const { app } = imp;
  const dest = icaoOf(app, 'DEST');
  const b = oracle(imp)[dest];
  out(imp, 30);
  const a = oracle(imp)[dest];
  assert.deepEqual([b.card, b.wx, b.notam, b.curfew], [a.card, a.wx, a.notam, a.curfew], 'premise: parts and card unchanged');
  assert.ok(same([...a.ids.keys()].sort(), [...b.ids.keys()].sort()), 'premise: the same NOTAMs in effect');
  const s = fn(app, '_aptAlertSnap')()[dest];
  assert.ok(Object.values(s.wxKinds).includes('yellow'), 'premise (measured): a weather condition now yellow…');
  assert.deepEqual(alertRoles(app), [], 'no alert');
  // The NOTAM form, synthetic: the same NOTAM ID, red → yellow; part level unchanged (another red one).
  const id1 = 'ID:XXXX A0001/26', id2 = 'ID:XXXX A0002/26';
  assert.equal(diff(app, snap({ notam: 'red', notamIds: { [id1]: 'red', [id2]: 'red' } }),
                         snap({ notam: 'red', notamIds: { [id1]: 'yellow', [id2]: 'red' } })), 'same', 'level fell: not new, not an improvement');
  assert.equal(diff(app, snap({ notam: 'red', notamIds: { [id1]: 'yellow', [id2]: 'red' } }),
                         snap({ notam: 'red', notamIds: { [id1]: 'red', [id2]: 'red' } })), 'worse', 'level rose: a worsening');
});

// ══ TC-190-026 ══════════════════════════════════════════════════════════════
test('TC-190-026 midnight crossing (D51): L16 −30, L01 +120, L11 −120 alert as the compare finds; the dated timeline moves a day', async () => {
  const DAY = 86400000;
  const day = ms => Math.floor(ms / DAY);
  for (const [label, sh, want] of [['L16', -30, []], ['L01', 120, []], ['L11', -120, ['DEST ALT', 'EN ROUTE ALT']]]) {
    const imp = await load(label); const { app } = imp;
    const t0 = run(app, '({ out: _tl.outMs, dest: _tl.etaDestMs })');
    out(imp, sh);
    const t1 = run(app, '({ out: _tl.outMs, dest: _tl.etaDestMs })');
    assert.equal(t1.out, t0.out + sh * 60000, `${label}: OUT moved by ${sh} min on the dated timeline`);
    assert.equal(t1.dest, t0.dest + sh * 60000, `${label}: DEST ETA follows`);
    assert.ok(day(t1.out) !== day(t0.out) || day(t1.dest) !== day(t0.dest), `${label}: a time crossed 0000Z onto another date`);
    assert.deepEqual(alertRoles(app), want, label);
  }
});

// ══ TC-190-027 ══════════════════════════════════════════════════════════════
test('TC-190-027 a flight-date entry (_d57Set) raises no alert and leaves pending alerts untouched', async () => {
  const imp = await load('L14'); const { app } = imp;
  const b = oracle(imp);
  edit(app, 'date', (() => { const d = new Date(Date.parse(app.sandbox.window._flightDateISO + 'T00:00:00Z') + 86400000).toISOString(); return `${d.slice(8, 10)} ${d.slice(5, 7)} ${d.slice(0, 4)}`; })());
  const a = oracle(imp);
  assert.ok(Object.keys(a).some(k => RANK[a[k].wx] > RANK[b[k].wx] || RANK[a[k].notam] > RANK[b[k].notam] || newIds(b[k], a[k]).length),
            'premise: the date +1 day makes an airport worse');
  assert.deepEqual(alertRoles(app), [], 'no alert from a date entry');
  // Pending alert untouched by a date entry.
  const imp2 = await load('L14'); const app2 = imp2.app;
  out(imp2, 60);
  assert.deepEqual(alertRoles(app2), ['DEST ALT']);
  fn(app2, '_d57Set')(app2.sandbox.window._flightDateISO);
  assert.deepEqual(alertRoles(app2), ['DEST ALT'], 'pending alert unchanged');
});

// ══ TC-190-028 ══════════════════════════════════════════════════════════════
test('TC-190-028 partial improvement: L14 OUT +60 then +30 (still worse than import): the alert clears; a no-change edit keeps it', async () => {
  const imp = await load('L14'); const { app } = imp;
  const alt = icaoOf(app, 'DEST ALT');
  const o0 = oracle(imp)[alt];
  out(imp, 60);
  assert.deepEqual(alertRoles(app), ['DEST ALT']);
  out(imp, 30);
  const o2 = oracle(imp)[alt];
  assert.deepEqual([o0.curfew, o2.curfew], ['green', 'yellow'], 'premise: still worse than before the first edit');
  assert.deepEqual(alertRoles(app), [], 'improved against the status just before this edit: cleared (Q40)');
  // A no-change edit keeps a pending alert (L02 +30 → +60, TC-190-019).
  const imp2 = await load('L02');
  out(imp2, 30); out(imp2, 60);
  assert.deepEqual(alertRoles(imp2.app), ['DEST ALT']);
});

// ══ TC-190-029 ══════════════════════════════════════════════════════════════
test('TC-190-029 mixed edit: one part worse and another better: alert (the worsening wins)', () => {
  // DEST: red TEMPO until 1400Z; curfew from 1700Z. OUT 0900 → ETA 1400 (weather red, curfew green);
  // OUT 1100 → ETA 1600 (weather green, curfew red, 60 min).
  const data = { XXXX: { weather: 'TAF XXXX 090800Z 0909/1015 27010KT P6SM SKC\nTEMPO 0912/0914 1SM BR OVC005\n', curfew: 'CURFEW 1700-2300Z' } };
  const app = flight({ out: '0900', destOff: 300, data });
  const c0 = synCard(app, 'XXXX');
  edit(app, 'outZ', '1100');
  const c1 = synCard(app, 'XXXX');
  assert.deepEqual([c0.st.color, c1.st.color], ['red', 'green'], 'premise: weather red → green');
  assert.deepEqual([c0.cf.color, c1.cf.color], ['green', 'red'], 'premise: curfew green → red');
  assert.deepEqual(pending(app), ['XXXX']);
  // The compare on its own: worse wins over better, in every pairing of parts and items.
  assert.equal(diff(app, snap({ wx: 'red', curfew: 'green' }), snap({ wx: 'green', curfew: 'red' })), 'worse');
  assert.equal(diff(app, snap({ notamIds: { 'ID:XXXX A0001/26': 'red' } }), snap({ notamIds: { 'ID:XXXX A0002/26': 'yellow' } })), 'worse', 'one NOTAM out, another in');
  assert.equal(diff(app, snap({ wx: 'yellow', notam: 'red' }), snap({ wx: 'red', notam: 'yellow' })), 'worse');
  // Negative: only better.
  assert.equal(diff(app, snap({ wx: 'red', curfew: 'red' }), snap({ wx: 'green', curfew: 'green' })), 'better');
});

// ══ TC-190-030 ══════════════════════════════════════════════════════════════
test('TC-190-030 the tab-button class is on while any alert (red or yellow) is pending, off when none', () => {
  const app = flight({ out: '0900', destOff: 300, alts: [{ icao: 'XXXA', role: 'DEST ALT', off: 330 }],
                       data: { XXXX: { weather: TAF_LATE_TEMPO }, XXXA: { curfew: 'CURFEW 1700-2200Z' } } });
  const tab = fakeTab(app);
  assert.equal(tabClass(app), '', 'no alert: off');
  edit(app, 'outZ', '1100');                      // DEST weather yellow; ALT ETA 1430Z → 1630Z, curfew green → red
  assert.deepEqual(pending(app).sort(), ['XXXA', 'XXXX']);
  assert.equal(tabClass(app), 'apt-alert');
  assert.ok(tab.has('apt-alert'));
  fakeCard(app, 'XXXX', false); app.toggleAptInputs('XXXX');
  assert.equal(tabClass(app), 'apt-alert', 'a red alert still pending (yellow one opened): on');
  fakeCard(app, 'XXXA', true); app.toggleAptInputs('XXXA');      // collapsing does nothing
  assert.deepEqual(pending(app), ['XXXA'], 'collapsing a card does not clear its alert');
  assert.equal(tabClass(app), 'apt-alert');
  fakeCard(app, 'XXXA', false); app.toggleAptInputs('XXXA');
  assert.equal(tabClass(app), '', 'none pending: off');
  assert.equal(tab.has('apt-alert'), false);
  // A yellow alert alone turns the tab on as well.
  const app2 = flight({ out: '0900', destOff: 300, data: { XXXX: { weather: TAF_LATE_TEMPO } } });
  edit(app2, 'outZ', '1100');
  assert.equal(tabClass(app2), 'apt-alert', 'a yellow alert alone: on');
});

// ══ TC-190-031 ══════════════════════════════════════════════════════════════
test('TC-190-031 the card-marker class: red if any current level is red, else yellow; none without a pending alert', () => {
  const app = flight({ out: '0900', destOff: 300, data: { XXXX: { weather: TAF_LATE_TEMPO } } });
  assert.equal(mark(app, 'XXXX', 'red', 'red'), '', 'no pending alert: no class');
  edit(app, 'outZ', '1100');
  assert.deepEqual(pending(app), ['XXXX']);
  // Positive / negative pairs on the colour rule.
  assert.equal(mark(app, 'XXXX', 'red', 'none'), 'nt-red', 'card red');
  assert.equal(mark(app, 'XXXX', 'yellow', 'red'), 'nt-red', 'curfew red on a yellow card: red (not the card colour)');
  assert.equal(mark(app, 'XXXX', 'green', 'red'), 'nt-red', 'curfew red on a green card: red');
  assert.equal(mark(app, 'XXXX', 'yellow', 'none'), 'nt-yel');
  assert.equal(mark(app, 'XXXX', 'yellow', 'green'), 'nt-yel');
  assert.equal(mark(app, 'XXXX', 'green', 'yellow'), 'nt-yel', 'curfew yellow on a green card: yellow');
  // Yellow floor while pending: an IN edit improves DEST (does not clear the alert) → green now.
  edit(app, 'etaDest', '1400');
  const c = synCard(app, 'XXXX');
  assert.equal(c.st.color, 'green', 'premise: DEST green again after the IN edit');
  assert.deepEqual(pending(app), ['XXXX'], 'still pending');
  assert.equal(mark(app, 'XXXX', c.st.color, c.cf.color), 'nt-yel', 'green while pending: yellow');
  assert.equal(mark(app, 'XXXX', 'unknown', 'none'), 'nt-yel', 'unknown while pending: yellow');
});

// ══ TC-190-032 ══════════════════════════════════════════════════════════════
// The cards as buildAirportCards() writes them (a fake grid records each card's markup). The
// compare runs before the rebuild of the same edit, so the rebuilt card already carries the class.
function fakeGrid(app) {
  const fakes = withDoc(app);
  const cards = new Map();
  fakes.airportGrid = { querySelectorAll: () => [], appendChild: c => cards.set(c.id, c) };
  fakes.emptyAirports = { style: {} };
  fakes.__createElement = () => ({ className: '', id: '', innerHTML: '' });
  return cards;
}
const icaoDiv = (cards, icao) => {
  const m = cards.get(`apc-${icao}`).innerHTML.match(/<div class="([^"]*)">([A-Z0-9]{3,4})<\/div>/);
  assert.ok(m && m[2] === icao, 'the card header ICAO');
  return m[1];
};
test('TC-190-032 the card markup: the marker class is on the rebuilt card after the edit, gone after opening; none without an alert', async () => {
  const app = flight({ out: '0900', destOff: 300, data: { XXXX: { weather: TAF_LATE_TEMPO } } });
  const cards = fakeGrid(app);
  fn(app, 'switchFlightTab')('airports');
  assert.equal(icaoDiv(cards, 'XXXX'), 'apt-card-icao', 'no alert: the class as on main');
  edit(app, 'outZ', '1100');                      // confirmEdit() rebuilds the cards itself
  assert.equal(icaoDiv(cards, 'XXXX'), 'apt-card-icao nt-yel', 'the card built by the edit carries the marker');
  assert.equal(icaoDiv(cards, 'XXXO'), 'apt-card-icao', 'an airport without an alert: unchanged');
  fakeCard(app, 'XXXX', false); app.toggleAptInputs('XXXX');
  const cards2 = fakeGrid(app);
  fn(app, 'switchFlightTab')('airports');
  assert.equal(icaoDiv(cards2, 'XXXX'), 'apt-card-icao', 'opened: the next build has no marker');
  // Fixture: L14 OUT +60, the DEST ALT card (curfew red, card yellow) is built with the red class.
  const imp = await load('L14');
  const fc = fakeGrid(imp.app);
  out(imp, 60);
  const alt = icaoOf(imp.app, 'DEST ALT');
  assert.equal(icaoDiv(fc, alt), 'apt-card-icao nt-red');
  for (const a of imp.app.getAllAirports()) if (a.icao !== alt) assert.equal(icaoDiv(fc, a.icao), 'apt-card-icao', `${a.role}: no marker`);
});

// ══ TC-190-033 ══════════════════════════════════════════════════════════════
// The compare's own status read (_aptNotamEval, used by nothing else) is made to throw: the crew's
// OUT entry must still be written and the cards rebuilt; no alert is raised and a pending one is
// neither added nor cleared.
test('TC-190-033 a failing status read: the OUT edit is still made and the cards rebuilt; no alert; a pending alert is untouched', async () => {
  const imp = await load('L06'); const { app } = imp;
  const realEval = app.sandbox._aptNotamEval;
  assert.equal(typeof realEval, 'function', '_aptNotamEval is not implemented');
  let rebuilds = 0;
  const realBuild = app.sandbox.buildAirportCards;
  app.sandbox.buildAirportCards = function () { rebuilds++; return realBuild.apply(this, arguments); };
  // 1. Fails before the edit: the edit that alerts without the fault (TC-190-001) is written, no alert.
  app.sandbox._aptNotamEval = () => { throw new Error('test fault'); };
  const tl0 = run(app, '_tl.outMs');
  assert.doesNotThrow(() => out(imp, -30));
  assert.equal(app.S.outZ, addHM(imp.ofpOut, -30), 'the OUT entry is written');
  assert.equal(run(app, '_tl.outMs'), tl0 - 30 * 60000, 'the timeline moves');
  assert.equal(rebuilds, 1, 'the cards are rebuilt');
  assert.deepEqual(alertRoles(app), [], 'no alert');
  // 2. Fails only after the edit, with an alert pending: the alert is neither cleared nor added.
  app.sandbox._aptNotamEval = realEval;
  edit(app, 'outZ', imp.ofpOut); out(imp, -30);
  assert.deepEqual(alertRoles(app), ['DEST'], 'control: without the fault the edit alerts');
  let calls = 0;
  app.sandbox._aptNotamEval = function () { calls++; return realEval.apply(this, arguments); };
  fn(app, '_aptAlertSnap')();
  const perSnap = calls;                          // the reads in one status snapshot
  assert.ok(perSnap > 0, 'premise: the snapshot reads NOTAMs');
  calls = 0;
  let thrown = 0;
  app.sandbox._aptNotamEval = function () { if (++calls > perSnap) { thrown++; throw new Error('test fault'); } return realEval.apply(this, arguments); };
  assert.doesNotThrow(() => edit(app, 'outZ', imp.ofpOut));   // DEST improves: would clear without the fault
  assert.equal(app.S.outZ, imp.ofpOut, 'the OUT entry is written');
  assert.equal(thrown, 1, 'premise: the read after the edit failed');
  assert.deepEqual(alertRoles(app), ['DEST'], 'the pending alert is untouched');
  // Control: the same edit without the fault clears it (the status improved, TC-190-020).
  app.sandbox._aptNotamEval = realEval;
  out(imp, -30); edit(app, 'outZ', imp.ofpOut);
  assert.deepEqual(alertRoles(app), [], 'control: without the fault the improvement clears the alert');
  app.sandbox.buildAirportCards = realBuild;
});
