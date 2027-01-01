'use strict';
/**
 * TC-194 — Item 4, D-TBD-4-6: the trigger display (what caused the alert, shown on the Airport card).
 * Exec answers of 10 Dec: Q62 A (Look A: label L1, NOTAM N1), Q63 U3, Q64 C with fall-back A, Q65 S2,
 * O-TBD-4-20, -21, -22, -23, -25 all A.
 *
 * While an airport's status-change alert is pending, its individual airport card shows what caused it:
 * the words WX and / or CURFEW beside the airport code (only the parts that got worse), and the cause
 * NOTAM(s) drawn open (their group, sub-group and own raw text; siblings and other groups closed). A cause
 * NOTAM the card has no row for is drawn as one opened row in General NOTAMs while pending (U3). The causes
 * are the current status against the airport's status before the alert was raised (C); when that finds
 * none, the latest worsening edit's causes (A). The Airports pill tap that clears a red AIRPORT CARD ICON
 * brings the first pending card in list order to the top of the list (once). The first tap on a pending
 * card's airport line clears its marker and opens only the cause. Nothing that decides what raises or
 * clears an alert changes.
 *
 *   TC-194-001  positive: a new runway closure: cause recorded; its group and raw text open; marker red
 *   TC-194-002  negative: an edit that changes no status: no cause; the card as main (string-equal)
 *   TC-194-003  only the cause path open: sibling row, other groups closed; the STAR group open as on main
 *   TC-194-004  two causes in two groups: both open
 *   TC-194-005  a NOTAM already in effect at the same level is not a cause
 *   TC-194-006  an existing NOTAM key that rises yellow → red is a cause
 *   TC-194-007  WX label on a new weather kind (TEMPO VIS)
 *   TC-194-008  no WX label when the weather is unchanged
 *   TC-194-009  F-62: a NOTAM whose text holds a weather word, weather unchanged: no WX label
 *   TC-194-010  CURFEW label when the curfew level rose
 *   TC-194-011  no CURFEW label when the curfew is unchanged
 *   TC-194-012  mixed edit: only the worse part is shown
 *   TC-194-013  Q38 C: an improving edit clears the alert and its display
 *   TC-194-014  first tap on a pending card: marker cleared, only the cause open, paste boxes; next taps
 *   TC-194-015  first tap on a card with no alert: as main (everything opens)
 *   TC-194-016  the pill tap that clears a red icon scrolls to the first pending card in list order
 *   TC-194-017  no scroll: a second pill tap, a resume, a flight load
 *   TC-194-018  redraw while pending (tab switch, buildAirportCards): drawn identically
 *   TC-194-019  F-82: a paste into a pending card keeps the cause open
 *   TC-194-020  U3: a cause NOTAM with no row: one opened row in General NOTAMs; a non-cause one gets none
 *   TC-194-021  a cause that leaves effect while pending is not shown; one with unreadable dates is (rule 12)
 *   TC-194-022  rule 13: two NOTAMs with the same text and different IDs, one a cause
 *   TC-194-023  rule 2: markup in a no-row NOTAM's first line is drawn escaped
 *   TC-194-024  D-TBD-4-7 and #94/#95: session only, reset clears, the six readings
 *   TC-194-025  O-TBD-4-28 C, not A: a second worsening while the first cause is in effect: both shown, baseline kept
 *   TC-194-026  the fall-back: pending but no worse than the baseline: the latest worsening edit's causes
 *   TC-194-027  O-TBD-4-25: two pending airports each draw their own cause
 *   TC-194-028  O-TBD-4-20: list order, not ETA order
 *   TC-194-029  the label carries no apt-badge class; refreshAptCard writes the status badge as on main
 *   TC-194-030  O-TBD-4-21 A: the pill clears no marker; a tap on a cause row or group header clears none
 *   TC-194-031  a cause that cannot be read (a failing NOTAM read): the cards are built as without it; the tap clears
 *
 * Synthetic flights only (invented codes XXXO / XXXX / XXXA / XXXB, NOTAMs and TAFs, as in the approved
 * sketches). No fixture is read. All times are UTC.
 */

const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const { loadApp } = require('../harness');
const { peek } = require('../lib/app-path');
const { unNb } = require('../lib/s3-main');
const { MAIN_ISSUE_CATEGORY } = require('../lib/f158-oracle');   // F-158 PR 2 (X-Q3): main's NOTES / Descent word test

const run = (app, code) => vm.runInContext(code, app.sandbox);
const hm  = s => parseInt(s.slice(0, 2), 10) * 60 + parseInt(s.slice(2), 10);
const addHM = (hhmm, mins) => { const t = ((hm(hhmm) + mins) % 1440 + 1440) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + String(t % 60).padStart(2, '0'); };
const unEsc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const plain = x => JSON.parse(JSON.stringify(x));
// A name the feature adds, read without failing on a build that lacks it (the test then fails on its assertion).
const has = (app, name) => run(app, `typeof ${name} !== 'undefined'`);
const causeOf = (app, icao) => (has(app, '_aptAlertCause')
  ? plain(run(app, `(() => { const c = _aptAlertCause.get(${JSON.stringify(icao)}); return c ? JSON.parse(JSON.stringify(c)) : null; })()`))
  : undefined);
const pending = app => JSON.parse(run(app, "JSON.stringify(typeof _aptAlerts === 'undefined' ? [] : [..._aptAlerts])"));

// ── The page as the crew drives it (fakes for the elements the code reads) ───
function withDoc(app) {
  if (app._fakes) return app._fakes;
  const fakes = { editInput: { value: '', maxLength: 0, focus() {}, select() {}, addEventListener() {} } };
  const doc = app.sandbox.document;
  app.sandbox.document = new Proxy(doc, {
    get: (t, p) => (p === 'getElementById'
      ? (id => (id in fakes ? fakes[id] : (fakes.__lookup && fakes.__lookup(id)) || t.getElementById(id)))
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
// The Airport card's list (#airportGrid) and the cards buildAirportCards() writes into it. tops: each card's
// top inside the list's content (px), for the scroll; the list itself is 100 px from the top of the screen.
function page(app, tops = {}) {
  const fakes = withDoc(app);
  const cards = new Map();
  const grid = { scrollTop: 0, querySelectorAll: () => [], appendChild: c => cards.set(c.id, c), getBoundingClientRect: () => ({ top: 100 }) };
  fakes.airportGrid = grid;
  fakes.emptyAirports = { style: {} };
  fakes.__createElement = () => {
    const c = { className: '', id: '', innerHTML: '' };
    c.getBoundingClientRect = () => ({ top: 100 + (tops[c.id.slice(4)] || 0) - grid.scrollTop });
    return c;
  };
  fakes.__lookup = id => cards.get(id);
  return { cards, grid, html: icao => cards.get(`apc-${icao}`).innerHTML };
}
// The Airports pill as screens.html wires it: onclick="_aptAlertSelect(); switchFlightTab('airports')".
const pill = app => { run(app, '_aptAlertSelect()'); app.switchFlightTab('airports'); };
// A card for the header tap (toggleAptInputs): records _aptToggleAll's walk, the issues list it draws,
// the paste boxes and the marker / label beside the code.
function tapCard(app, icao, expanded = false, next = 'SPAN') {
  const fakes = withDoc(app);
  const hdr = { attrs: { 'aria-expanded': expanded ? 'true' : 'false' }, getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; } };
  const cls = new Set(['apt-card-icao', 'nt-red']);
  const label = { tagName: next, removed: false, remove() { this.removed = true; } };   // next: the element after the code
  const icaoEl = { classList: { remove: (...c) => c.forEach(x => cls.delete(x)), add: (...c) => c.forEach(x => cls.add(x)), contains: c => cls.has(c) },
                   get nextElementSibling() { return label.removed ? null : label; } };
  const walks = [];
  fakes[`apc-${icao}`] = { querySelector: s => (s === '.apt-card-header' ? hdr : s === '.apt-card-icao' ? icaoEl : null),
                           querySelectorAll: s => { walks.push(s); return []; } };
  const list = { innerHTML: null };
  const paste = { style: {} };
  fakes[`api-${icao}`] = list;
  fakes[`api-in-${icao}`] = paste;
  return { hdr, cls, label, walks, list, paste };
}

// ── The NOTAM rows as the card draws them ────────────────────────────────────
// Every group / sub-group / row header of the issues list, in order: its label, whether it has a body
// (group body, sub-group body, or the row's own raw text) and whether that body is open.
function rows(html) {
  const out = [];
  const re = /<span class="notam-(group|item)-label"[^>]*>([^<]*)<\/span>(<svg class="notam-chev( open)?"[\s\S]*?<\/svg>)?<\/div>(<(?:div|pre)[^>]*>)?/g;
  let m;
  html = html.replace(/<wbr>/g, '');   // S2-F44: the break points in row labels are not text
  while ((m = re.exec(html))) {
    const tag = m[5] || '';
    const body = /notam-group-body|padding-left:14px|notam-raw-text/.test(tag);
    out.push({ kind: m[1], label: unEsc(m[2]), body, open: body && !/ hidden/.test(tag), chev: !!m[4] });
  }
  return out;
}
const opened = html => rows(html).filter(r => r.open).map(r => r.label);
// The issues list of a built card (div.apt-issues-list, up to its closing tag in buildAirportCards' template).
// S3 PR 1 (D-TBD-3-1, D-TBD-3-7): the no-break marks around a word of a printed text are look only; the texts are
// compared without them (the marks themselves: test/unit/f158-app.test.js F158-APP-06, test/unit/s3-reader.test.js).
const issuesOf = cardHtml => { const i = cardHtml.indexOf('class="apt-issues-list"'); return unNb(cardHtml.slice(i, cardHtml.indexOf('\n      </div>', i))); };
// The words beside the code: the text of the header between the code and the role line.
function labelOf(cardHtml, icao) {
  const m = cardHtml.match(new RegExp(`<div class="apt-card-icao[^"]*">${icao}</div>([\\s\\S]*?)<div class="apt-card-role">`));
  assert.ok(m, 'the card header');
  return unEsc(m[1].replace(/<[^>]+>/g, '')).trim();
}
const markerOf = (cardHtml, icao) => cardHtml.match(new RegExp(`<div class="(apt-card-icao[^"]*)">${icao}</div>`))[1];

// ── Synthetic flights ────────────────────────────────────────────────────────
//   alts: [{ icao, role, off }]; data: { ICAO: { notams, weather, curfew } }. Flight date 09 MAR 26, DEST ETA = OUT + 5 h.
function flight({ out = '0900', destOff = 300, taxi = 20, alts = [], data = {} } = {}) {
  const app = loadApp();
  run(app, 'resetStateForNewFlight()');
  Object.assign(app.S, {
    fltNum: 'XXX1', date: '09 MAR 26', outZ: out, origIcao: 'XXXO', destIcao: 'XXXX',
    etaDest: addHM(out, destOff), destEtaOffsetMins: destOff, tripMinutes: destOff - taxi, taxiMins: taxi, acftType: 'B744',
    altData: alts.map(a => ({ icao: a.icao, role: a.role, ofpEta: addHM(out, a.off), ofpOffsetMins: a.off, currentEta: addHM(out, a.off) })),
  });
  app.sandbox.window._flightDateISO = '2026-03-09';
  const ad = peek(app, 'airportData');
  for (const [icao, d] of Object.entries(data)) ad[icao] = Object.assign({ notams: '', weather: '' }, d);
  run(app, '_tlBuild()');
  return app;
}
// A NOTAM: in effect from..to on 09 MAR (HHMM), or all day 09–10 MAR.
const nt = (icao, id, text, from, to) => `- ${icao} ${id} ${from ? `09MAR${from}-09MAR${to}` : '09MAR0000-10MAR2359'}\n${text}\n`;
const key = (icao, id) => `ID:${icao} ${id}`;

// The approved sketches' flight: EN ROUTE ALT XXXB (ETA OUT + 3:20) and DEST ALT XXXA (OUT + 5:30). OUT 0900 → 1100:
// XXXA (1430Z → 1630Z) gets a new runway closure (A0101, 1600–1700Z) and new TEMPO weather; XXXB (1220Z → 1420Z)
// gets its ETA inside its curfew (yellow → red). Other NOTAMs are in effect all day.
const TAF_A = 'TAF XXXA 091100Z 0912/1018 27010KT 9999 SCT030\nTEMPO 0916/0918 1200 BR BKN004\n';
const TAF_B = 'TAF XXXB 091100Z 0912/1018 18008KT 9999 FEW040\n';
const N_CLSD = nt('XXXA', 'A0101/26', 'RWY 09/27 CLSD', '1600', '1700');
const N_PAPI = nt('XXXA', 'A0102/26', 'RWY 09/27 PAPI U/S');
const N_TWYB = nt('XXXA', 'A0103/26', 'TWY B CLSD');
const N_ILS  = nt('XXXA', 'A0105/26', 'RWY 18 ILS GP U/S');
function sketch({ notamsA = N_CLSD + N_PAPI + N_TWYB + N_ILS, weatherA = TAF_A, altsOrder = null } = {}) {
  return flight({
    alts: altsOrder || [{ icao: 'XXXB', role: 'EN ROUTE ALT', off: 200 }, { icao: 'XXXA', role: 'DEST ALT', off: 330 }],
    data: { XXXA: { weather: weatherA, notams: notamsA },
            XXXB: { weather: TAF_B, notams: nt('XXXB', 'A0201/26', 'RWY 04/22 PAPI U/S'), curfew: 'CURFEW 1400-2200Z' } },
  });
}
// One DEST ALT (XXXA, ETA OUT + 5:30) with the given NOTAMs and no weather.
const oneAlt = notams => flight({ alts: [{ icao: 'XXXA', role: 'DEST ALT', off: 330 }], data: { XXXA: { notams } } });

// ══ TC-194-001 ══════════════════════════════════════════════════════════════
test('TC-194-001 positive: an OUT edit brings a runway closure into effect: cause recorded; its group and raw text drawn open; marker red', () => {
  const app = sketch(); const pg = page(app);
  app.switchFlightTab('airports');
  assert.deepEqual(opened(issuesOf(pg.html('XXXA'))), [], 'premise: nothing open before the edit');
  edit(app, 'outZ', '1100');
  assert.deepEqual(pending(app).sort(), ['XXXA', 'XXXB'], 'premise: both alternates alert');
  const c = causeOf(app, 'XXXA');
  assert.ok(c && c.shown, 'the cause is recorded for the pending airport');
  assert.deepEqual(c.shown.keys, [key('XXXA', 'A0101/26')], 'the new closure is the NOTAM cause');
  const h = pg.html('XXXA');
  assert.deepEqual(opened(issuesOf(h)), ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD'], 'its runway group and its own raw text are open');
  assert.match(issuesOf(h), /<pre class="notam-raw-text">- XXXA A0101\/26 09MAR1600-09MAR1700\nRWY 09\/27 CLSD<\/pre>/, 'the raw text (ID, times, text) is shown');
  assert.equal(markerOf(h, 'XXXA'), 'apt-card-icao nt-red', 'the marker as on #94');
  for (const r of rows(issuesOf(h))) if (r.body) assert.equal(r.chev, r.open, `${r.label}: the chevron follows its body`);
});

// ══ TC-194-002 ══════════════════════════════════════════════════════════════
test('TC-194-002 negative: an OUT edit that changes no status: no cause; the card is drawn as main (string-equal)', () => {
  const app = sketch(); const pg = page(app);
  app.switchFlightTab('airports');
  const before = new Map([...pg.cards].map(([id, c]) => [id, issuesOf(c.innerHTML)]));
  edit(app, 'outZ', '0905');                      // XXXA 1435Z, XXXB 1225Z: nothing changes
  assert.deepEqual(pending(app), [], 'premise: no alert');
  assert.equal(has(app, '_aptAlertCause'), true, 'the cause store exists');
  assert.equal(run(app, '_aptAlertCause.size'), 0, 'no cause is kept');
  for (const [id, c] of pg.cards) {
    assert.equal(issuesOf(c.innerHTML), before.get(id), `${id}: the issues list is string-equal to the build before the edit`);
    assert.match(c.innerHTML, /<div class="apt-card-titles">\s*<div class="apt-card-icao">XXX[A-Z]<\/div>\s*<div class="apt-card-role">/, `${id}: the header as main (no label, no wrapper)`);
  }
  // The issues list with no cause is main's: renderAptIssues(status) and renderAptIssues(status, null) agree.
  const apt = app.getAllAirports().find(a => a.icao === 'XXXA');
  const d = peek(app, 'airportData').XXXA;
  const st = app.evalAirport('XXXA', apt.eta, d.notams, d.weather, apt.wxWindow, apt.role, 'B744');
  assert.equal(app.renderAptIssues(st, null), app.renderAptIssues(st));
  assert.equal(opened(app.renderAptIssues(st)).length, 0);
});

// ══ TC-194-003 ══════════════════════════════════════════════════════════════
test('TC-194-003 only the cause path is open: its sibling row and the other groups stay closed; the STAR group stays open as on main', () => {
  const star = nt('XXXA', 'A0106/26', 'STAR ALPHA1 NOT AVBL');
  const app = sketch({ notamsA: N_CLSD + N_PAPI + N_TWYB + N_ILS + star }); const pg = page(app);
  edit(app, 'outZ', '1100');
  const r = rows(issuesOf(pg.html('XXXA')));
  const by = l => r.find(x => x.label === l);
  // F-158 PR 2 (point 1): the closure and the PAPI each have a row under RWY 09 and under RWY 27
  assert.deepEqual([by('RWY 09').open, by('RWY 09 CLSD').open, by('RWY 27').open, by('RWY 27 CLSD').open], [true, true, true, true], 'the cause paths');
  assert.deepEqual([by('PAPI/VASI U/S RWY 09').open, by('PAPI/VASI U/S RWY 27').open], [false, false], 'the sibling in the same groups: closed');
  assert.equal(by('RWY 18').open, false, 'another runway group: closed');
  assert.equal(by('Taxiway NOTAMs').open, false, 'the taxiway group: closed');
  assert.equal(by('STARs').open, true, 'the STAR group: open by default, as on main');
  assert.equal(by('STAR ALPHA1 CHANGE').open, false, 'a STAR row that is no cause: closed');
  assert.deepEqual(opened(issuesOf(pg.html('XXXA'))), ['STARs', 'RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD']);
});

// ══ TC-194-004 ══════════════════════════════════════════════════════════════
test('TC-194-004 two cause NOTAMs in two groups: both are open (not the first key only)', () => {
  const twyC = nt('XXXA', 'A0107/26', 'TWY C CLSD', '1600', '1700');
  const app = sketch({ notamsA: N_CLSD + N_PAPI + N_TWYB + N_ILS + twyC }); const pg = page(app);
  edit(app, 'outZ', '1100');
  assert.deepEqual([...causeOf(app, 'XXXA').shown.keys].sort(), [key('XXXA', 'A0101/26'), key('XXXA', 'A0107/26')]);
  const o = opened(issuesOf(pg.html('XXXA')));
  assert.deepEqual(o, ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD', 'Taxiway NOTAMs', 'TWY C CLSD']);
  assert.ok(!o.includes('TWY B CLSD'), 'the taxiway sibling stays closed');
});

// ══ TC-194-005 ══════════════════════════════════════════════════════════════
test('TC-194-005 a NOTAM already in effect at the same level before the edit is not a cause (not every yellow / red item)', () => {
  const app = sketch(); const pg = page(app);
  edit(app, 'outZ', '1100');
  const keys = causeOf(app, 'XXXA').shown.keys;
  for (const id of ['A0102/26', 'A0103/26', 'A0105/26']) assert.ok(!keys.includes(key('XXXA', id)), `${id} was in effect before: no cause`);
  const o = opened(issuesOf(pg.html('XXXA')));
  for (const l of ['PAPI/VASI U/S RWY 09/27', 'TWY B CLSD', 'ILS GS U/S RWY 18 (LOC ONLY)', 'RWY 18', 'Taxiway NOTAMs']) assert.ok(!o.includes(l), `${l}: closed`);
});

// ══ TC-194-006 ══════════════════════════════════════════════════════════════
// 0 on the fixtures: synthetic only. The compare is fed the airport's real status (after) and the same with the
// closure one level lower (before): an existing ID that rises yellow → red is a worsening and its row opens.
test('TC-194-006 an existing NOTAM key that rises yellow → red is a cause and is drawn open', () => {
  const app = sketch(); const pg = page(app);
  edit(app, 'outZ', '1100');                      // the real edit; its own alert is set aside
  run(app, "_aptAlerts.clear(); if (typeof _aptAlertCause !== 'undefined') _aptAlertCause.clear(); _aptAlertIcon = false");
  const after = plain(run(app, '_aptAlertSnap()'));
  const before = plain(after);
  before.XXXA.notamIds[key('XXXA', 'A0101/26')] = 'yellow';
  before.XXXB = after.XXXB;
  assert.deepEqual(Object.keys(before.XXXA.notamIds).sort(), Object.keys(after.XXXA.notamIds).sort(), 'premise: no new key');
  assert.equal(has(app, '_aptAlertCauses'), true, '_aptAlertCauses is implemented');
  assert.deepEqual(plain(run(app, '_aptAlertCauses')(before.XXXA, after.XXXA)).keys, [key('XXXA', 'A0101/26')]);
  run(app, '_aptAlertApply')(before, after);
  assert.deepEqual(pending(app), ['XXXA']);
  app.switchFlightTab('airports');
  assert.deepEqual(opened(issuesOf(pg.html('XXXA'))), ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD']);
  // Negative: the same key falling red → yellow is no cause.
  assert.deepEqual(plain(run(app, '_aptAlertCauses')(after.XXXA, before.XXXA)).keys, []);
});

// ══ TC-194-007 / -008 ═══════════════════════════════════════════════════════
test('TC-194-007 WX label: a new weather kind (TEMPO VIS) at the new ETA: "·WX" beside the code, in red', () => {
  const app = sketch(); const pg = page(app);
  const s0 = plain(run(app, '_aptAlertSnap()')).XXXA;
  edit(app, 'outZ', '1100');
  const s1 = plain(run(app, '_aptAlertSnap()')).XXXA;
  assert.ok(!('TEMPO VIS' in s0.wxKinds) && s1.wxKinds['TEMPO VIS'] === 'red', 'premise: TEMPO VIS is new, red');
  const h = pg.html('XXXA');
  assert.equal(labelOf(h, 'XXXA'), '·WX', 'the word beside the code (no NOTAM word, U1 not chosen)');
  assert.match(h, /<span style="color:var\(--label3\);margin:0 3px">·<\/span><span style="color:var\(--sys-red\);font-weight:600;font-size:var\(--type-status\)">WX<\/span>/, 'L1: the Briefing badge look, red');
});
test('TC-194-008 no WX label when the weather is unchanged (EN ROUTE ALT: curfew only)', () => {
  const app = sketch(); const pg = page(app);
  const s0 = plain(run(app, '_aptAlertSnap()')).XXXB;
  edit(app, 'outZ', '1100');
  const s1 = plain(run(app, '_aptAlertSnap()')).XXXB;
  assert.deepEqual([s0.wx, s0.wxKinds], [s1.wx, s1.wxKinds], 'premise: XXXB weather unchanged');
  assert.deepEqual(pending(app).sort(), ['XXXA', 'XXXB']);
  assert.equal(causeOf(app, 'XXXB').shown.wx, false);
  assert.ok(!/\bWX\b/.test(labelOf(pg.html('XXXB'), 'XXXB')), 'no WX word');
});

// ══ TC-194-009 ══════════════════════════════════════════════════════════════
test('TC-194-009 F-62: a new NOTAM whose text holds a weather word, weather unchanged: no WX label (not the Briefing word test)', () => {
  const wxWord = nt('XXXA', 'A0108/26', 'RWY 09/27 CLSD DUE LOW VIS PROC', '1600', '1700');
  const app = flight({ alts: [{ icao: 'XXXA', role: 'DEST ALT', off: 330 }], data: { XXXA: { weather: TAF_B.replace('XXXB', 'XXXA'), notams: wxWord + N_PAPI } } });
  const pg = page(app);
  const s0 = plain(run(app, '_aptAlertSnap()')).XXXA;
  edit(app, 'outZ', '1100');
  const s1 = plain(run(app, '_aptAlertSnap()')).XXXA;
  assert.deepEqual([s0.wx, s0.wxKinds], [s1.wx, s1.wxKinds], 'premise: the weather is unchanged');
  assert.deepEqual(pending(app), ['XXXA'], 'premise: the NOTAM alerts');
  const apt = app.getAllAirports().find(a => a.icao === 'XXXA');
  const d = peek(app, 'airportData').XXXA;
  const st = app.evalAirport('XXXA', apt.eta, d.notams, d.weather, apt.wxWindow, apt.role, 'B744');
  // F-158 PR 2 (X-Q3): main's Briefing word test would call it WX; this build sorts a NOTAM line by its source
  const mainWords = vm.runInContext(`(${MAIN_ISSUE_CATEGORY})`, app.sandbox);
  assert.ok(st.issues.some(i => mainWords(i) === 'WX' && /LOW VIS/.test(i.text)), 'premise: main\'s Briefing word test would call it WX');
  assert.ok(st.issues.filter(i => /LOW VIS/.test(i.text)).every(i => run(app, '_issueCategory')(i) === 'NOTAM'), 'this build: NOTAM, as the card');
  assert.equal(causeOf(app, 'XXXA').shown.wx, false);
  assert.equal(labelOf(pg.html('XXXA'), 'XXXA'), '', 'no label (the NOTAM is opened instead)');
  assert.deepEqual(opened(issuesOf(pg.html('XXXA'))), ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD']);
});

// ══ TC-194-010 / -011 ═══════════════════════════════════════════════════════
test('TC-194-010 CURFEW label: the curfew level rose (yellow → red): "·CURFEW" in red', () => {
  const app = sketch(); const pg = page(app);
  const c0 = app.evalCurfew('XXXB', app.getAllAirports().find(a => a.icao === 'XXXB').eta, 'EN ROUTE ALT').color;
  edit(app, 'outZ', '1100');
  const c1 = app.evalCurfew('XXXB', app.getAllAirports().find(a => a.icao === 'XXXB').eta, 'EN ROUTE ALT').color;
  assert.deepEqual([c0, c1], ['yellow', 'red'], 'premise');
  const h = pg.html('XXXB');
  assert.equal(labelOf(h, 'XXXB'), '·CURFEW');
  assert.match(h, /<span style="color:var\(--sys-red\);font-weight:600;font-size:var\(--type-status\)">CURFEW<\/span>/);
  assert.deepEqual(opened(issuesOf(h)), [], 'nothing else opens on a curfew-only cause');
});
test('TC-194-011 no CURFEW label when the curfew is unchanged (DEST ALT without curfew; a curfew that stays red)', () => {
  const app = sketch(); const pg = page(app);
  edit(app, 'outZ', '1100');
  assert.ok(!/CURFEW/.test(labelOf(pg.html('XXXA'), 'XXXA')));
  assert.equal(causeOf(app, 'XXXA').shown.curfew, false);
  // A curfew red before and after (ETA inside the window both times), with a new NOTAM: no CURFEW word.
  const app2 = flight({ alts: [{ icao: 'XXXA', role: 'DEST ALT', off: 330 }], data: { XXXA: { curfew: 'CURFEW 1300-2200Z', notams: N_CLSD + N_PAPI } } });
  const pg2 = page(app2);
  const cf = () => app2.evalCurfew('XXXA', app2.getAllAirports().find(a => a.icao === 'XXXA').eta, 'DEST ALT').color;
  const c0 = cf(); edit(app2, 'outZ', '1100');
  assert.deepEqual([c0, cf()], ['red', 'red'], 'premise');
  assert.deepEqual(pending(app2), ['XXXA']);
  assert.equal(labelOf(pg2.html('XXXA'), 'XXXA'), '');
  assert.equal(causeOf(app2, 'XXXA').shown.curfew, false);
});

// ══ TC-194-012 ══════════════════════════════════════════════════════════════
test('TC-194-012 mixed edit (weather better, curfew worse at one airport): only CURFEW is shown', () => {
  const data = { XXXX: { weather: 'TAF XXXX 090800Z 0909/1015 27010KT P6SM SKC\nTEMPO 0912/0914 1SM BR OVC005\n', curfew: 'CURFEW 1700-2300Z' } };
  const app = flight({ out: '0900', data }); const pg = page(app);
  edit(app, 'outZ', '1100');
  assert.deepEqual(pending(app), ['XXXX'], 'premise: worse wins (TC-190-029)');
  const c = causeOf(app, 'XXXX').shown;
  assert.deepEqual([c.wx, c.curfew, c.keys], [false, true, []]);
  assert.equal(labelOf(pg.html('XXXX'), 'XXXX'), '·CURFEW', 'the better part (WX) has no word');
});

// ══ TC-194-013 ══════════════════════════════════════════════════════════════
test('TC-194-013 Q38 C: an improving edit clears the alert and its display; the card is drawn as main', () => {
  const app = sketch(); const pg = page(app);
  app.switchFlightTab('airports');
  const main = new Map([...pg.cards].map(([id, c]) => [id, c.innerHTML]));
  edit(app, 'outZ', '1100');
  assert.ok(causeOf(app, 'XXXA'), 'premise: pending with a cause');
  edit(app, 'outZ', '0900');
  assert.deepEqual(pending(app), [], 'cleared by the improving edit');
  assert.equal(causeOf(app, 'XXXA'), null, 'the cause is gone');
  assert.equal(causeOf(app, 'XXXB'), null);
  for (const [id, c] of pg.cards) assert.equal(c.innerHTML, main.get(id), `${id}: the card as before the alert`);
});

// ══ TC-194-014 ══════════════════════════════════════════════════════════════
test('TC-194-014 first tap on a pending card: marker and label cleared, only the cause open, paste boxes shown; next taps as today', () => {
  const app = sketch(); const pg = page(app);
  edit(app, 'outZ', '1100');
  const drawn = issuesOf(pg.html('XXXA'));
  const t = tapCard(app, 'XXXA', false);
  app.toggleAptInputs('XXXA');
  assert.equal(t.hdr.attrs['aria-expanded'], 'true');
  assert.deepEqual(t.walks, [], 'the first tap does not open every group (_aptToggleAll not run)');
  assert.ok(t.list.innerHTML !== null, 'the issues list is drawn with only the cause open');
  assert.deepEqual(opened(t.list.innerHTML), ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD']);
  assert.ok(drawn.includes(unNb(t.list.innerHTML.trim())), 'the same list as drawn while pending');
  assert.equal(t.paste.style.display, 'flex', 'the paste boxes open, as today');
  assert.deepEqual(pending(app), ['XXXB'], 'that marker is cleared');
  assert.equal(t.cls.has('nt-red') || t.cls.has('nt-yel'), false);
  assert.equal(t.label.removed, true, 'the label goes with the marker');
  assert.equal(causeOf(app, 'XXXA'), null, 'the cause is cleared with the alert');
  // Second tap: as today, everything closes; third: everything opens.
  app.toggleAptInputs('XXXA');
  assert.equal(t.hdr.attrs['aria-expanded'], 'false');
  assert.equal(t.walks.length, 1, 'the second tap closes everything (_aptToggleAll)');
  assert.equal(t.paste.style.display, 'none');
  app.toggleAptInputs('XXXA');
  assert.equal(t.hdr.attrs['aria-expanded'], 'true');
  assert.equal(t.walks.length, 2, 'the third tap opens everything');
  // A pending card without a label (NOTAM-only cause): the element after the code is the role line (a DIV); it stays.
  const app2 = oneAlt(N_CLSD + N_PAPI); page(app2);
  edit(app2, 'outZ', '1100');
  assert.equal(causeOf(app2, 'XXXA').shown.wx || causeOf(app2, 'XXXA').shown.curfew, false, 'premise: no word');
  const t2 = tapCard(app2, 'XXXA', false, 'DIV');
  app2.toggleAptInputs('XXXA');
  assert.equal(t2.label.removed, false, 'the role line is not removed');
  assert.deepEqual(pending(app2), []);
  // A built card after the tap: no marker, no label, nothing drawn open.
  app.switchFlightTab('airports');
  assert.equal(labelOf(pg.html('XXXA'), 'XXXA'), '');
  assert.deepEqual(opened(issuesOf(pg.html('XXXA'))), []);
});

// ══ TC-194-015 ══════════════════════════════════════════════════════════════
test('TC-194-015 first tap on a card with no pending alert: as main, every group opens (_aptToggleAll), no redraw', () => {
  const app = sketch(); page(app);
  edit(app, 'outZ', '1100');
  assert.ok(causeOf(app, 'XXXA'), 'premise: XXXA pending with a cause; XXXX not pending');
  for (const icao of ['XXXX', 'XXXA']) {
    if (icao === 'XXXA') { const t0 = tapCard(app, 'XXXA', false); app.toggleAptInputs('XXXA'); app.toggleAptInputs('XXXA'); assert.equal(t0.hdr.attrs['aria-expanded'], 'false'); }
    const t = tapCard(app, icao, false);
    app.toggleAptInputs(icao);
    assert.deepEqual(t.walks, ['.notam-group-hdr, .notam-item-hdr'], `${icao}: _aptToggleAll opens every group`);
    assert.equal(t.list.innerHTML, null, `${icao}: the issues list is not redrawn`);
    assert.equal(t.paste.style.display, 'flex');
  }
});

// ══ TC-194-016 ══════════════════════════════════════════════════════════════
const TOPS = { XXXO: 0, XXXX: 300, XXXB: 600, XXXA: 900 };
test('TC-194-016 the Airports pill tap that clears a red icon brings the first pending card (list order) to the top of the list', () => {
  const app = sketch(); const pg = page(app, TOPS);
  edit(app, 'outZ', '1100');
  assert.equal(run(app, '_aptAlertIcon'), true, 'premise: the icon is red');
  assert.deepEqual(plain(app.getAllAirports().map(a => a.icao)), ['XXXO', 'XXXX', 'XXXB', 'XXXA'], 'premise: list order');
  pg.grid.scrollTop = 0;
  pill(app);
  assert.equal(run(app, '_aptAlertIcon'), false, 'the tap clears the icon (D-TBD-4-7)');
  assert.equal(pg.grid.scrollTop, 600, 'XXXB (first pending in list order) at the top');
  // From a hand-scrolled position as well (a new worsening relights the icon).
  edit(app, 'outZ', '0900'); edit(app, 'outZ', '1100');
  assert.equal(run(app, '_aptAlertIcon'), true);
  pg.grid.scrollTop = 1200;
  pill(app);
  assert.equal(pg.grid.scrollTop, 600);
});

// ══ TC-194-017 ══════════════════════════════════════════════════════════════
test('TC-194-017 no scroll: a second pill tap with no new alert (after a hand scroll), a resume, a flight load', () => {
  const app = sketch(); const pg = page(app, TOPS);
  edit(app, 'outZ', '1100');
  pill(app);
  assert.equal(pg.grid.scrollTop, 600, 'premise: the first tap scrolled');
  pg.grid.scrollTop = 250;                        // the crew scrolls
  pill(app);
  assert.equal(pg.grid.scrollTop, 250, 'second pill tap: the crew\'s scroll is kept');
  // Resume / flight load: the Airport card shown by switchFlightTab without a selection.
  const app2 = sketch(); const pg2 = page(app2, TOPS);
  edit(app2, 'outZ', '1100');
  assert.equal(run(app2, '_aptAlertIcon'), true);
  pg2.grid.scrollTop = 40;
  app2.switchFlightTab('airports');
  assert.equal(pg2.grid.scrollTop, 40, 'a resume (switchFlightTab) does not scroll');
  run(app2, 'resetStateForNewFlight()');
  app2.switchFlightTab('airports');
  assert.equal(pg2.grid.scrollTop, 40, 'a flight load does not scroll');
  // A pill tap while the icon is not red (nothing new) does not scroll either.
  const app3 = sketch(); const pg3 = page(app3, TOPS);
  pg3.grid.scrollTop = 70;
  pill(app3);
  assert.equal(pg3.grid.scrollTop, 70, 'no alert: no scroll');
});

// ══ TC-194-018 ══════════════════════════════════════════════════════════════
test('TC-194-018 redraw while pending (tab switch and back; buildAirportCards): the display is drawn identically', () => {
  const app = sketch(); const pg = page(app);
  edit(app, 'outZ', '1100');
  const first = new Map([...pg.cards].map(([id, c]) => [id, c.innerHTML]));
  assert.deepEqual(opened(issuesOf(first.get('apc-XXXA'))), ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD'], 'premise');
  app.switchFlightTab('note'); app.switchFlightTab('airports');
  for (const [id, h] of first) assert.equal(pg.cards.get(id).innerHTML, h, `${id}: tab switch`);
  run(app, 'buildAirportCards()');
  for (const [id, h] of first) assert.equal(pg.cards.get(id).innerHTML, h, `${id}: buildAirportCards`);
});

// ══ TC-194-019 ══════════════════════════════════════════════════════════════
function refreshCard(app, icao) {
  const fakes = withDoc(app);
  const dot = { style: {} }, badge = { className: '', textContent: '' }, list = { innerHTML: null };
  const classes = new Set(['apt-card', 'section', 'st-g']);   // refreshAptCard sets the status class
  fakes[`apc-${icao}`] = { classList: { add: c => classes.add(c), remove: (...c) => c.forEach(x => classes.delete(x)) }, querySelector: s => (s === '.apt-status-indicator' ? dot : s === '.apt-badge' ? badge : null) };
  fakes[`api-${icao}`] = list;
  return { dot, badge, list, classes };
}
test('TC-194-019 F-82: a paste into a pending card (refreshAptCard) keeps the cause drawn open', () => {
  const app = sketch(); page(app);
  edit(app, 'outZ', '1100');
  const r = refreshCard(app, 'XXXA');
  run(app, 'updateApt')('XXXA', 'weather', TAF_A + ' ');
  assert.deepEqual(opened(r.list.innerHTML), ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD']);
  // Negative: a card with no pending alert is drawn with nothing open.
  const r2 = refreshCard(app, 'XXXX');
  run(app, 'updateApt')('XXXX', 'notams', N_PAPI.replace(/XXXA/g, 'XXXX'));
  assert.deepEqual(opened(r2.list.innerHTML), []);
});

// ══ TC-194-020 ══════════════════════════════════════════════════════════════
test('TC-194-020 U3: a cause NOTAM with no row (catch-all) is drawn as one opened row in General NOTAMs; a catch-all that is no cause gets none', () => {
  const apron3 = nt('XXXA', 'A0111/26', 'APRON 3 CLSD', '1600', '1700');
  const apron4 = nt('XXXA', 'A0112/26', 'APRON 4 CLSD');   // a catch-all in effect all day: no cause
  const app = oneAlt(apron3 + apron4 + N_PAPI); const pg = page(app);
  app.switchFlightTab('airports');
  const r0 = rows(issuesOf(pg.html('XXXA')));
  assert.ok(!r0.some(r => /APRON/.test(r.label)), 'premise: no catch-all row on main');
  edit(app, 'outZ', '1100');
  assert.deepEqual(pending(app), ['XXXA'], 'premise: the catch-all alerts');
  assert.deepEqual(causeOf(app, 'XXXA').shown.keys, [key('XXXA', 'A0111/26')]);
  const h = issuesOf(pg.html('XXXA'));
  const r = rows(h);
  assert.deepEqual(r.filter(x => /APRON/.test(x.label)).map(x => [x.label, x.open]), [['APRON 3 CLSD', true]], 'one row, its raw text open; APRON 4 none');
  assert.match(h, /<pre class="notam-raw-text">- XXXA A0111\/26 09MAR1600-09MAR1700\nAPRON 3 CLSD<\/pre>/);
  // The existing component: a General group with one item is a lone row (no header), after the runway groups.
  assert.ok(!/General NOTAMs/.test(h), 'one item: a lone row, as main draws it');
  assert.ok(h.indexOf('APRON 3 CLSD') > h.indexOf('RWY 09/27'), 'after the runway group');
  // Gone at the first redraw after the alert clears.
  const t = tapCard(app, 'XXXA'); app.toggleAptInputs('XXXA');
  assert.ok(/APRON 3 CLSD/.test(t.list.innerHTML), 'the first tap shows the cause');
  app.switchFlightTab('airports');
  assert.ok(!/APRON/.test(issuesOf(pg.html('XXXA'))), 'the next build: as main');
  // Two General items (an existing General row + the U3 row): the group header, opened, the existing row closed.
  const app2 = oneAlt(apron3 + nt('XXXA', 'A0113/26', 'RNAV STAR KILO2 ARRIVAL NOT AUTHORIZED')); const pg2 = page(app2);
  edit(app2, 'outZ', '1100');
  const r2 = rows(issuesOf(pg2.html('XXXA')));
  assert.deepEqual(r2.map(x => [x.label, x.open]), [['General NOTAMs', true], ['APCH PROC CHANGE', false], ['APRON 3 CLSD', true]]);
});

// ══ TC-194-021 ══════════════════════════════════════════════════════════════
test('TC-194-021 a cause that leaves effect while pending is not shown; a cause whose dates cannot be read is shown (rule 12)', () => {
  const n1 = nt('XXXA', 'A0121/26', 'RWY 09/27 CLSD', '1600', '1700');
  const n3 = nt('XXXA', 'A0123/26', 'RWY 18/36 CLSD', '1800', '1900');
  const app = oneAlt(n1 + n3 + N_PAPI); const pg = page(app);
  edit(app, 'outZ', '1100');                      // ETA 1630: n1 in effect
  assert.deepEqual(causeOf(app, 'XXXA').shown.keys, [key('XXXA', 'A0121/26')]);
  edit(app, 'outZ', '1300');                      // ETA 1830: n1 out, n3 in (mixed: worse wins)
  assert.deepEqual(pending(app), ['XXXA'], 'premise: still pending');
  assert.deepEqual(causeOf(app, 'XXXA').shown.keys, [key('XXXA', 'A0123/26')], 'only the cause in effect');
  const h = issuesOf(pg.html('XXXA'));
  assert.ok(!/RWY 09\/27 CLSD/.test(h), 'the NOTAM no longer in effect is not drawn');
  assert.deepEqual(opened(h), ['RWY 18', 'RWY 18 CLSD', 'RWY 36', 'RWY 36 CLSD']);
  // Rule 12: a NOTAM whose dates cannot be read is in effect (shown, D27); as a cause it is drawn open.
  const odd = '- XXXA A0124/26 SOMETIME\nRWY 18/36 CLSD\n';
  const app2 = oneAlt(odd + N_PAPI); const pg2 = page(app2);
  const after = plain(run(app2, '_aptAlertSnap()'));
  assert.ok(key('XXXA', 'A0124/26') in after.XXXA.notamIds, 'premise: in effect with unreadable dates');
  const before = plain(after); delete before.XXXA.notamIds[key('XXXA', 'A0124/26')];
  run(app2, '_aptAlertApply')(before, after);
  app2.switchFlightTab('airports');
  assert.deepEqual(opened(issuesOf(pg2.html('XXXA'))), ['RWY 18', 'DATE NOT READABLE – CHECK NOTAM — RWY 18 CLSD', 'RWY 36', 'DATE NOT READABLE – CHECK NOTAM — RWY 36 CLSD'], 'the module\'s own row (D27), opened');
});

// ══ TC-194-022 ══════════════════════════════════════════════════════════════
test('TC-194-022 rule 13: two NOTAMs with the same text and different IDs, one a cause: only the cause ID opens', () => {
  const cause = nt('XXXA', 'A0131/26', 'RWY 09/27 CLSD', '1600', '1700');
  const twin  = nt('XXXA', 'A0132/26', 'RWY 09/27 CLSD');
  const app = oneAlt(cause + twin); const pg = page(app);
  edit(app, 'outZ', '1100');
  assert.deepEqual(causeOf(app, 'XXXA').shown.keys, [key('XXXA', 'A0131/26')]);
  const h = issuesOf(pg.html('XXXA'));
  // F-158 PR 2 (point 1): each NOTAM has a row under RWY 09 and under RWY 27; in each group the cause ID's row opens
  assert.equal(h.split('<pre class="notam-raw-text">- XXXA A0131/26 09MAR1600-09MAR1700\nRWY 09/27 CLSD</pre>').length - 1, 2, 'the cause ID: open, in both rows');
  assert.equal(h.split('<pre class="notam-raw-text" hidden>- XXXA A0132/26 09MAR0000-10MAR2359\nRWY 09/27 CLSD</pre>').length - 1, 2, 'the other ID, same text: closed, in both rows');
  assert.deepEqual(rows(h).filter(x => /^RWY \d+$|^Closed/.test(x.label)).map(x => [x.label, x.open]),
    [['RWY 09', true], ['Closed (2)', true], ['RWY 27', true], ['Closed (2)', true]], 'the groups and the sub-groups open; two NOTAMs in each');
  for (const r of ['09', '27']) {
    const items = rows(h).filter(x => x.label === `RWY ${r} CLSD`);
    assert.deepEqual(items.map(x => x.open).sort(), [false, true], `RWY ${r}: one of the two rows open`);
  }
});

// ══ TC-194-023 ══════════════════════════════════════════════════════════════
test('TC-194-023 rule 2: markup in a no-row cause NOTAM\'s first line is drawn escaped', () => {
  const evil = nt('XXXA', 'A0141/26', 'APRON <img src=x onerror=alert(1)> & "Q"', '1600', '1700');
  const app = oneAlt(evil + N_PAPI); const pg = page(app);
  edit(app, 'outZ', '1100');
  assert.deepEqual(pending(app), ['XXXA'], 'premise');
  const h = issuesOf(pg.html('XXXA'));
  assert.ok(!/<img/.test(h), 'no live markup');
  assert.match(h, /<span class="notam-item-label">APRON &lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;Q&quot;<\/span>/, 'the row label escaped');
  assert.match(h, /<pre class="notam-raw-text">- XXXA A0141\/26 09MAR1600-09MAR1700\nAPRON &lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;Q&quot;<\/pre>/, 'the raw text escaped');
});

// ══ TC-194-024 ══════════════════════════════════════════════════════════════
test('TC-194-024 D-TBD-4-7 and #94/#95: the cause is session-only; reset and flight switch clear it; the six readings hold', () => {
  const app = sketch(); const pg = page(app);
  edit(app, 'outZ', '1100');
  assert.ok(causeOf(app, 'XXXA'), 'premise');
  // (5) in memory only: not in S, not in the saved flight.
  const saved = JSON.stringify(app.S);
  assert.ok(!/A0101\/26|_aptAlert|shown|wxKinds|notamIds/.test(saved), 'nothing of the cause in S');
  // (1) a resume or flight load is no selection: the icon stays red; (4) markers unchanged by the tap.
  app.switchFlightTab('airports');
  assert.equal(run(app, '_aptAlertIcon'), true, 'a switchFlightTab alone is no selection');
  pill(app);
  assert.equal(run(app, '_aptAlertIcon'), false, '(1)(2) the pill tap clears the icon');
  assert.deepEqual(pending(app).sort(), ['XXXA', 'XXXB'], '(4) the markers are unchanged by the tap');
  assert.equal(markerOf(pg.html('XXXA'), 'XXXA'), 'apt-card-icao nt-red');
  // (3) a pending airport that gets worse again relights the icon.
  edit(app, 'outZ', '1110');
  assert.equal(run(app, '_aptAlertIcon'), false, 'premise: no new worsening at +10');
  // (5) reset clears the cause and the scroll request.
  run(app, '_aptAlertScroll = true');
  run(app, 'resetStateForNewFlight()');
  assert.equal(run(app, '_aptAlertCause.size'), 0);
  assert.equal(run(app, '_aptAlertScroll'), false);
  assert.deepEqual(pending(app), []);
  assert.equal(run(app, '_aptAlertIcon'), false);
  assert.equal(run(app, '_aptAlerts instanceof Set'), true, '_aptAlerts stays a Set');
});

// ══ TC-194-025 ══════════════════════════════════════════════════════════════
test('TC-194-025 O-TBD-4-28 C, not A: a second worsening while the first cause is in effect: both causes shown; the baseline is kept', () => {
  const n1 = nt('XXXA', 'A0151/26', 'RWY 09/27 CLSD', '1600', '2000');
  const n2 = nt('XXXA', 'A0152/26', 'TWY C CLSD', '1800', '2000');
  const app = oneAlt(n1 + n2 + N_PAPI); const pg = page(app);
  const base = plain(run(app, '_aptAlertSnap()')).XXXA;
  edit(app, 'outZ', '1100');                      // ETA 1630: n1
  assert.deepEqual(causeOf(app, 'XXXA').shown.keys, [key('XXXA', 'A0151/26')]);
  assert.deepEqual(causeOf(app, 'XXXA').base, base, 'the baseline: the status before the alert was raised');
  run(app, '_aptAlertIcon = false');
  edit(app, 'outZ', '1300');                      // ETA 1830: n1 still, n2 new
  assert.equal(run(app, '_aptAlertIcon'), true, 'premise: a renewed worsening');
  const c = causeOf(app, 'XXXA');
  assert.deepEqual(c.base, base, 'the baseline is not overwritten by the second worsening');
  assert.deepEqual(c.last.keys, [key('XXXA', 'A0152/26')], 'the latest edit\'s cause alone');
  assert.deepEqual([...c.shown.keys].sort(), [key('XXXA', 'A0151/26'), key('XXXA', 'A0152/26')], 'both shown (C)');
  assert.deepEqual(opened(issuesOf(pg.html('XXXA'))), ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD', 'Taxiway NOTAMs', 'TWY C CLSD']);
});

// ══ TC-194-026 ══════════════════════════════════════════════════════════════
test('TC-194-026 the fall-back: pending but no worse than the baseline: the latest worsening edit\'s causes are shown; an improving edit then clears', () => {
  const n0 = nt('XXXA', 'A0160/26', 'RWY 09/27 CLSD', '1300', '1500');
  const n1 = nt('XXXA', 'A0161/26', 'TWY C CLSD', '1600', '1645');
  const app = oneAlt(n0 + n1 + N_PAPI); const pg = page(app);
  const base = plain(run(app, '_aptAlertSnap()')).XXXA;
  assert.ok(key('XXXA', 'A0160/26') in base.notamIds, 'premise: n0 in effect at ETA 1430');
  edit(app, 'outZ', '1100');                      // ETA 1630: n0 leaves, n1 arrives (mixed → worse)
  assert.deepEqual(pending(app), ['XXXA']);
  assert.deepEqual(causeOf(app, 'XXXA').shown.keys, [key('XXXA', 'A0161/26')]);
  edit(app, 'outZ', '0900');                      // back: n1 leaves, n0 arrives (mixed → worse), status = baseline
  assert.deepEqual(pending(app), ['XXXA'], 'premise: still pending');
  assert.deepEqual(plain(run(app, '_aptAlertSnap()')).XXXA, base, 'premise: the status equals the baseline (C finds nothing)');
  const c = causeOf(app, 'XXXA');
  assert.deepEqual(c.shown.keys, [key('XXXA', 'A0160/26')], 'the latest worsening edit\'s cause (A)');
  const o = opened(issuesOf(pg.html('XXXA')));
  assert.ok(o.length > 0, 'a pending marker never has nothing opened');
  assert.deepEqual(o, ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD']);
  // A no-change edit keeps it.
  edit(app, 'outZ', '0905');
  assert.deepEqual(causeOf(app, 'XXXA').shown.keys, [key('XXXA', 'A0160/26')]);
  // Negative: an improving edit clears alert and display.
  edit(app, 'outZ', '1230');                      // ETA 1800: n0 out, nothing new
  assert.deepEqual(pending(app), []);
  assert.equal(causeOf(app, 'XXXA'), null);
  assert.deepEqual(opened(issuesOf(pg.html('XXXA'))), []);
});

// ══ TC-194-027 ══════════════════════════════════════════════════════════════
test('TC-194-027 O-TBD-4-25: two pending airports each draw their own cause, neither the other\'s', () => {
  const nB = nt('XXXB', 'A0202/26', 'RWY 04/22 CLSD', '1400', '1500');
  const app = sketch(); const pg = page(app);
  peek(app, 'airportData').XXXB.notams += nB;
  edit(app, 'outZ', '1100');
  assert.deepEqual(pending(app).sort(), ['XXXA', 'XXXB']);
  const hA = pg.html('XXXA'), hB = pg.html('XXXB');
  assert.equal(labelOf(hA, 'XXXA'), '·WX');
  assert.equal(labelOf(hB, 'XXXB'), '·CURFEW');
  assert.deepEqual(opened(issuesOf(hA)), ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD']);
  assert.deepEqual(opened(issuesOf(hB)), ['RWY 04', 'RWY 04 CLSD', 'RWY 22', 'RWY 22 CLSD']);
  // With XXXA listed before XXXB, each still draws its own.
  const app2 = sketch({ altsOrder: [{ icao: 'XXXA', role: 'DEST ALT', off: 330 }, { icao: 'XXXB', role: 'EN ROUTE ALT', off: 200 }] }); const pg2 = page(app2);
  peek(app2, 'airportData').XXXB.notams += nB;
  edit(app2, 'outZ', '1100');
  assert.equal(labelOf(pg2.html('XXXA'), 'XXXA'), '·WX');
  assert.equal(labelOf(pg2.html('XXXB'), 'XXXB'), '·CURFEW');
  assert.deepEqual(opened(issuesOf(pg2.html('XXXB'))), ['RWY 04', 'RWY 04 CLSD', 'RWY 22', 'RWY 22 CLSD']);
  // Raised in the other order (XXXA at the first edit, XXXB at the second) while XXXB is first in the list.
  const app3 = flight({ alts: [{ icao: 'XXXB', role: 'EN ROUTE ALT', off: 200 }, { icao: 'XXXA', role: 'DEST ALT', off: 330 }],
    data: { XXXA: { notams: nt('XXXA', 'A0109/26', 'RWY 09/27 CLSD', '1600', '1900') + N_PAPI }, XXXB: { notams: nt('XXXB', 'A0203/26', 'RWY 04/22 CLSD', '1600', '1700') } } });
  const pg3 = page(app3);
  edit(app3, 'outZ', '1100');                     // XXXA 1630: its closure; XXXB 1420: nothing yet
  assert.deepEqual(pending(app3), ['XXXA'], 'premise');
  edit(app3, 'outZ', '1220');                     // XXXB 1540: its closure; XXXA 1750: unchanged
  assert.deepEqual(pending(app3), ['XXXA', 'XXXB'], 'premise: raised in this order');
  assert.deepEqual(opened(issuesOf(pg3.html('XXXA'))), ['RWY 09', 'RWY 09 CLSD', 'RWY 27', 'RWY 27 CLSD']);
  assert.deepEqual(opened(issuesOf(pg3.html('XXXB'))), ['RWY 04', 'RWY 04 CLSD', 'RWY 22', 'RWY 22 CLSD']);
});

// ══ TC-194-028 ══════════════════════════════════════════════════════════════
test('TC-194-028 O-TBD-4-20 list order, not ETA order: the later card in the list with the earlier ETA is not where the pill lands', () => {
  // XXXB listed first with the later ETA (OUT + 5:40), XXXA second with the earlier ETA (OUT + 5:30).
  const app = flight({ alts: [{ icao: 'XXXB', role: 'EN ROUTE ALT', off: 340 }, { icao: 'XXXA', role: 'DEST ALT', off: 330 }],
    data: { XXXA: { notams: N_CLSD + N_PAPI }, XXXB: { notams: nt('XXXB', 'A0202/26', 'RWY 04/22 CLSD', '1600', '1800') } } });
  const pg = page(app, { XXXO: 0, XXXX: 300, XXXB: 600, XXXA: 900 });
  edit(app, 'outZ', '1100');
  const apts = app.getAllAirports();
  assert.deepEqual(pending(app).sort(), ['XXXA', 'XXXB'], 'premise');
  assert.ok(apts.findIndex(a => a.icao === 'XXXB') < apts.findIndex(a => a.icao === 'XXXA'), 'premise: XXXB first in the list');
  assert.ok(hm(apts.find(a => a.icao === 'XXXA').eta) < hm(apts.find(a => a.icao === 'XXXB').eta), 'premise: XXXA has the earlier ETA');
  pill(app);
  assert.equal(pg.grid.scrollTop, 600, 'the pill lands on XXXB (list order)');
});

// ══ TC-194-029 ══════════════════════════════════════════════════════════════
test('TC-194-029 the label carries no apt-badge class; refreshAptCard writes the status badge as on main (non-EWINS)', () => {
  const app = sketch(); const pg = page(app);
  edit(app, 'outZ', '1100');
  const h = pg.html('XXXA');
  const head = h.slice(0, h.indexOf('class="apt-issues-list"'));
  assert.equal((head.match(/class="apt-badge/g) || []).length, 1, 'one apt-badge: the status badge');
  const icaoAt = head.indexOf('>XXXA</div>'), badgeAt = head.indexOf('class="apt-badge');
  assert.ok(icaoAt > 0 && icaoAt < badgeAt, 'premise: the label sits before the status badge');
  assert.ok(!/apt-badge/.test(head.slice(icaoAt, head.indexOf('class="apt-card-role"'))), 'no apt-badge in the label');
  assert.equal(labelOf(h, 'XXXA'), '·WX', 'premise: the label is drawn');
  const r = refreshCard(app, 'XXXA');
  run(app, 'updateApt')('XXXA', 'weather', TAF_A + ' ');
  assert.deepEqual([r.badge.className, r.badge.textContent], ['apt-badge r', 'ALERT'], 'the status badge, as main writes it');
  assert.deepEqual([...r.classes], ['apt-card', 'section', 'st-r'], 'the status mark: red, and no other status');
  assert.deepEqual(r.dot.style, {}, 'the mark takes nothing but the class');
});

// ══ TC-194-030 ══════════════════════════════════════════════════════════════
test('TC-194-030 O-TBD-4-21 A: the pill clears the icon and no marker; a tap on a cause row or group header clears no marker', () => {
  const app = sketch(); const pg = page(app, TOPS);
  edit(app, 'outZ', '1100');
  pill(app);
  assert.equal(run(app, '_aptAlertIcon'), false);
  assert.deepEqual(pending(app).sort(), ['XXXA', 'XXXB'], 'no marker cleared by the pill, not even the first airport\'s');
  assert.ok(causeOf(app, 'XXXB') && causeOf(app, 'XXXA'), 'the causes stay');
  assert.equal(markerOf(pg.html('XXXB'), 'XXXB'), 'apt-card-icao nt-red');
  assert.equal(labelOf(pg.html('XXXB'), 'XXXB'), '·CURFEW');
  // A tap on the cause row and on its group header (toggleNotamItem / toggleNotamGroup).
  const body = { hidden: false, hasAttribute() { return this.hidden; }, setAttribute() { this.hidden = true; }, removeAttribute() { this.hidden = false; } };
  const hdr = { nextElementSibling: body, querySelector: () => null, closest: () => ({ id: 'apc-XXXA' }), parentElement: null };
  run(app, 'toggleNotamItem')(hdr);
  run(app, 'toggleNotamGroup')(hdr);
  assert.deepEqual(pending(app).sort(), ['XXXA', 'XXXB'], 'no marker cleared by a row or group tap');
  assert.ok(causeOf(app, 'XXXA'));
});

// ══ TC-194-031 ══════════════════════════════════════════════════════════════
// The cause's own NOTAM read (_aptNotamEval, needed for a NOTAM-key cause) is made to fail after the alert is
// raised: the Airport card is still built, the failing airport's card as without a cause, and its tap still clears.
test('TC-194-031 a cause that cannot be read: the cards are built as without it; the tap still clears the marker', () => {
  const apron3 = nt('XXXA', 'A0111/26', 'APRON 3 CLSD', '1600', '1700');
  const app = oneAlt(apron3 + N_CLSD + N_PAPI); const pg = page(app);
  edit(app, 'outZ', '1100');
  assert.deepEqual(causeOf(app, 'XXXA').shown.keys.sort(), [key('XXXA', 'A0101/26'), key('XXXA', 'A0111/26')], 'premise: NOTAM-key causes');
  const real = app.sandbox._aptNotamEval;
  app.sandbox._aptNotamEval = () => { throw new Error('test fault'); };
  assert.doesNotThrow(() => app.switchFlightTab('airports'), 'the Airport card is built');
  const h = pg.html('XXXA');
  assert.equal(markerOf(h, 'XXXA'), 'apt-card-icao nt-red', 'the marker stays (the alert is pending)');
  assert.deepEqual(opened(issuesOf(h)), [], 'nothing drawn open: the card as without a cause');
  const t = tapCard(app, 'XXXA');
  assert.doesNotThrow(() => app.toggleAptInputs('XXXA'));
  assert.deepEqual(pending(app), [], 'the tap clears the marker');
  assert.equal(t.paste.style.display, 'flex');
  app.sandbox._aptNotamEval = real;
});
