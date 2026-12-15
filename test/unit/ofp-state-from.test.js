'use strict';
/**
 * TC-198-021 to -028 — Item 6 PR 1 (refactor, no behaviour change): the OFP-to-state mapping moved out of
 * parseOFP() into one pure function, _ofpStateFrom(result, adv) (src/ofp-parse.html). parseOFP() applies its
 * result to S, then resets the crew's entries and writes the fields that read S, as before.
 *
 *   TC-198-021  every field the function gives equals the value S holds after the app's full import (26 x 1)
 *   TC-198-022  slot time: positive L16 (not empty, equals S); negative every other package (null, as S)
 *   TC-198-023  DOT exemption: positive L08, L11, L13, L15, L21, L22; negative every other package (null, as S)
 *   TC-198-024  CAT II/III approaches: positive every package that prints them (L02 among them);
 *               negative every package that does not (null, as S)
 *   TC-198-025  ETOPS entry and exit: positive L03, L14, L15, L20-L23 (times and minutes);
 *               negative every other package ('' and null, as S)
 *   TC-198-026  block fuel, minimum fuel, crew: positive every package; negative a result without them
 *               ('', 0, null, [] as S holds after resetStateForNewFlight(), never undefined)
 *   TC-198-027  purity: the input is not changed (and a deep-frozen input gives the same output), two calls
 *               give deeply equal output, S / airportData / timeline / saved flights unchanged, and the output
 *               holds none of the crew's entries nor the fields that stay in parseOFP()
 *   TC-198-028  a key parseOFP() writes only on a condition is absent from the output when it does not hold
 *
 * Fixtures are read at run time through the app's real import path (processPDF -> parseOFP) and named by
 * label (T1-T3, L01-L23); every expected value is the one S holds, never a literal from a fixture. The
 * main-vs-branch byte comparison (S, airportData, timeline, saved flight) was run once outside the repo.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('../harness');
const { importFixture, readManifest, requireFixtures, peek } = require('../lib/app-path');

// group (b): the crew's entries and the override entries parseOFP() resets on every import
const CREW_RESETS = ['dateEnteredByCrew', 'activePhase', 'offZ', 'preAtisLetter', 'preAtisNotes', 'preParkingNotes',
  'descAtisLetter', 'descAtisNotes', 'descParkingNotes', 'enrouteScratch', 'oeiVal', 'stabTrim', 'gaFuel',
  'userNotes', 'fcirAsap', 'fcirNarrative', 'blockFuelEntered', 'zfwEntered', 'togwEntered'];
// group (c): what stays in parseOFP() because it reads S or the import's unsaved views
const STAYS = ['oeiSelectedRwy', 'crewRestBuffer', 'dispatchPrinted', 'raimAttention', 'ofpRemarksOpen', 'rawIndex'];

const deepFreeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v); }); return Object.freeze(o); };
const isEmptyArray = v => Array.isArray(v) && v.length === 0;

// Every FlightKeys package imported once, by label; a fresh parser result (and advisory result) of the same
// PDF text and positioned items, and the function's output for it.
let _all = null;
function all() {
  if (_all) return _all;
  _all = (async () => {
    const dir = requireFixtures();
    let n = 0, t = 0;
    const out = [];
    for (const fx of readManifest(dir).fixtures.filter(f => f.format === 'flightkeys')) {
      const label = /_prototype$/.test(fx.id) ? 'T' + (++t) : 'L' + String(++n).padStart(2, '0');
      const imp = await importFixture(fx, dir);
      const app = imp.app;
      const fn = peek(app, '_ofpStateFrom');
      const parse = () => { const r = app._ofpParse(peek(app, 'pdfRawText'), peek(app, 'pdfPages')); return { r, adv: app._ofpAdvisories(r) }; };
      const { r, adv } = parse();
      out.push({ label, app, S: app.S, fn, parse, result: r, adv, o: fn(r, adv) });
    }
    return out;
  })();
  return _all;
}
const byLabel = (list, l) => { const x = list.find(f => f.label === l); assert.ok(x, `fixture ${l}`); return x; };

// ══ TC-198-021 ══════════════════════════════════════════════════════════════
test('TC-198-021 every field _ofpStateFrom gives equals the value S holds after the full import (26 x 1)', async () => {
  const list = await all();
  assert.equal(list.length, 26, 'the 26 FlightKeys packages (T1-T3, L01-L23)');
  for (const f of list) {
    assert.equal(typeof f.fn, 'function', `${f.label}: _ofpStateFrom`);
    const keys = Object.keys(f.o);
    assert.ok(keys.length >= 60, `${f.label}: ${keys.length} fields`);
    for (const k of keys) {
      assert.ok(Object.prototype.hasOwnProperty.call(f.S, k), `${f.label}: S.${k} is written`);
      assert.deepStrictEqual(f.o[k], f.S[k], `${f.label}: ${k}`);
    }
  }
});

// The rule 6 pairs: positive on the packages that carry the field (not empty, equals S), negative on the others
// (the same empty value S holds: not undefined).
async function pair(field, carries, isSet, emptyCheck) {
  const list = await all();
  let pos = 0, neg = 0;
  for (const f of list) {
    assert.ok(Object.prototype.hasOwnProperty.call(f.o, field), `${f.label}: ${field} is in the output`);
    assert.deepStrictEqual(f.o[field], f.S[field], `${f.label}: ${field} equals S`);
    if (carries(f.label)) { assert.ok(isSet(f.o[field]), `${f.label}: ${field} set`); pos++; }
    else { assert.ok(emptyCheck(f.o[field]), `${f.label}: ${field} empty as S`); neg++; }
  }
  return { pos, neg };
}
const isNull = v => v === null;
const inList = l => x => l.includes(x);

// ══ TC-198-022 ══════════════════════════════════════════════════════════════
test('TC-198-022 slot time: positive L16, negative every other package', async () => {
  const c = await pair('slotTime', inList(['L16']), v => typeof v === 'string' && !!v.trim(), isNull);
  assert.deepEqual(c, { pos: 1, neg: 25 });
});

// ══ TC-198-023 ══════════════════════════════════════════════════════════════
test('TC-198-023 DOT exemption: positive L08, L11, L13, L15, L21, L22; negative every other package', async () => {
  const c = await pair('dotExemption', inList(['L08', 'L11', 'L13', 'L15', 'L21', 'L22']),
    v => !!v && typeof v === 'object' && Object.keys(v).length > 0, isNull);
  assert.deepEqual(c, { pos: 6, neg: 20 });
});

// ══ TC-198-024 ══════════════════════════════════════════════════════════════
test('TC-198-024 CAT II/III approaches: positive where printed (L02 among them), negative where not', async () => {
  const list = await all();
  const printed = list.filter(f => f.S.catIiIiiApproaches !== null).map(f => f.label);
  assert.ok(printed.includes('L02'), 'L02 prints CAT II/III approaches');
  assert.ok(printed.length < list.length, 'at least one package prints none');
  const c = await pair('catIiIiiApproaches', inList(printed),
    v => !!v && typeof v === 'object' && Object.keys(v).length > 0, isNull);
  assert.ok(c.pos >= 1 && c.neg >= 1);
});

// ══ TC-198-025 ══════════════════════════════════════════════════════════════
test('TC-198-025 ETOPS entry and exit: positive L03, L14, L15, L20-L23; negative every other package', async () => {
  const etops = inList(['L03', 'L14', 'L15', 'L20', 'L21', 'L22', 'L23']);
  const str = v => typeof v === 'string' && !!v.trim(), num = v => typeof v === 'number' && Number.isFinite(v);
  const empty = v => v === '';
  for (const [field, isSet, isEmpty] of [['etopsEntry', str, empty], ['etopsExit', str, empty],
                                         ['etopsEntryMins', num, isNull], ['etopsExitMins', num, isNull]])
    assert.deepEqual(await pair(field, etops, isSet, isEmpty), { pos: 7, neg: 19 }, field);
});

// ══ TC-198-026 ══════════════════════════════════════════════════════════════
test('TC-198-026 block fuel, minimum fuel, crew: positive every package; negative a result without them', async () => {
  const list = await all();
  for (const f of list) {
    for (const k of ['blockFuel', 'minfFuel']) {
      assert.ok(typeof f.o[k] === 'string' && !!f.o[k], `${f.label}: ${k}`);
      assert.equal(f.o[k], f.S[k], `${f.label}: ${k} equals S`);
    }
    for (const k of ['blockFuelRaw', 'minfFuelRaw']) {
      assert.ok(f.o[k] > 0, `${f.label}: ${k}`);
      assert.equal(f.o[k], f.S[k], `${f.label}: ${k} equals S`);
    }
    assert.ok(Number.isInteger(f.o.operatingPilots) && f.o.operatingPilots > 0, `${f.label}: operatingPilots`);
    assert.ok(Array.isArray(f.o.crewMembers) && f.o.crewMembers.length === f.o.operatingPilots, `${f.label}: one chip per pilot`);
    assert.deepStrictEqual(f.o.crewMembers, f.S.crewMembers, `${f.label}: crewMembers equals S`);
    assert.equal(f.o.operatingPilots, f.S.operatingPilots, `${f.label}: operatingPilots equals S`);
  }
  // Negative: the same package's result without block fuel, minimum fuel or operating pilots gives the
  // empty values S holds after resetStateForNewFlight() (what a flight without them keeps), not undefined.
  const blank = loadApp(); blank.resetStateForNewFlight();
  const f = byLabel(list, 'L01');
  const { r, adv } = f.parse();
  const bare = { ...r, operatingPilots: null, crewMembers: [] };
  delete bare.blockFuelRaw; delete bare.minfFuelRaw;
  const o = f.fn(bare, adv);
  for (const k of ['blockFuel', 'minfFuel', 'blockFuelRaw', 'minfFuelRaw', 'operatingPilots']) {
    assert.ok(o[k] !== undefined, `${k} not undefined`);
    assert.equal(o[k], blank.S[k], `${k} as S holds without it`);
  }
  assert.deepEqual([o.blockFuel, o.minfFuel, o.blockFuelRaw, o.minfFuelRaw, o.operatingPilots], ['', '', 0, 0, null]);
  assert.ok(isEmptyArray(o.crewMembers) && isEmptyArray(blank.S.crewMembers), 'crewMembers []');
});

// ══ TC-198-027 ══════════════════════════════════════════════════════════════
test('TC-198-027 purity: input unchanged, repeatable, S and the stores untouched, no crew entry in the output', async () => {
  const list = await all();
  for (const f of list) {
    const app = f.app;
    const before = { S: JSON.stringify(app.S), keys: JSON.stringify(Object.keys(app.S)),
      apt: JSON.stringify(peek(app, 'airportData')), tl: JSON.stringify(peek(app, '_tl')),
      flights: JSON.stringify(app.getFlights()), win: app.sandbox.window._flightDateISO };
    // the input is not changed
    const { r, adv } = f.parse();
    const rIn = JSON.stringify(r), advIn = JSON.stringify(adv);
    const o1 = f.fn(r, adv);
    assert.equal(JSON.stringify(r), rIn, `${f.label}: the parser result is not changed`);
    assert.equal(JSON.stringify(adv), advIn, `${f.label}: the advisory result is not changed`);
    // a deep-frozen input gives the same output, twice
    const fz = f.parse(); deepFreeze(fz.r); if (fz.adv) deepFreeze(fz.adv);
    const o2 = f.fn(fz.r, fz.adv), o3 = f.fn(fz.r, fz.adv);
    assert.deepStrictEqual(o2, o3, `${f.label}: two calls on the same input`);
    assert.equal(JSON.stringify(o2), JSON.stringify(o1), `${f.label}: frozen input, same output`);
    assert.deepStrictEqual(Object.keys(o2), Object.keys(o1), `${f.label}: same keys, same order`);
    // S, airportData, the timeline, the saved flights and the window date are untouched
    assert.equal(JSON.stringify(app.S), before.S, `${f.label}: S unchanged`);
    assert.equal(JSON.stringify(Object.keys(app.S)), before.keys, `${f.label}: S keys unchanged`);
    assert.equal(JSON.stringify(peek(app, 'airportData')), before.apt, `${f.label}: airportData unchanged`);
    assert.equal(JSON.stringify(peek(app, '_tl')), before.tl, `${f.label}: timeline unchanged`);
    assert.equal(JSON.stringify(app.getFlights()), before.flights, `${f.label}: saved flights unchanged`);
    assert.equal(app.sandbox.window._flightDateISO, before.win, `${f.label}: _flightDateISO unchanged`);
    // none of the crew's entries, nor the fields that stay in parseOFP()
    for (const k of CREW_RESETS.concat(STAYS))
      assert.ok(!Object.prototype.hasOwnProperty.call(o1, k), `${f.label}: ${k} not in the output`);
  }
});

// ══ TC-198-028 ══════════════════════════════════════════════════════════════
test('TC-198-028 conditional keys: absent from the output when parseOFP() would not write them', async () => {
  const list = await all();
  const f = byLabel(list, 'L01');
  // positive: the FlightKeys package has them
  for (const k of ['ofpFindings', 'ofpFormat', 'securityMessages', 'permits', 'catIiIiiRestrictions', 'ofpRemarks'])
    assert.ok(Object.prototype.hasOwnProperty.call(f.o, k), `${k} present for a FlightKeys package`);
  // negative: no firRaw, no findings, no advisory result, no ZFW factor, no printed verbal callsign
  const { r } = f.parse();
  const bare = { ...r, zfwIncrFactor: null };
  delete bare.firRaw; delete bare.findings; delete bare.parsedVerbalCallsign;
  const o = f.fn(bare, null);
  for (const k of ['ofpFindings', 'ofpFormat', 'securityMessages', 'permits', 'catIiIiiRestrictions', 'ofpRemarks', 'zfwIncrFactor'])
    assert.ok(!Object.prototype.hasOwnProperty.call(o, k), `${k} absent`);
  const cs = f.app.deriveCallsign(bare.fltNum);
  assert.equal(o.verbalCallsign, cs.verbalCallsign, 'verbalCallsign from the flight number');
  assert.equal(o.radioCallsign, cs.radioCallsign);
});
