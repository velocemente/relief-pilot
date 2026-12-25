'use strict';
/**
 * Item 5a (Q99, D125): the OFP Alerts card in NOTES shows its title only and opens a bottom sheet that lists the
 * messages. Which alerts exist, their wording and order are not changed. Every value is a literal written here;
 * synthetic findings and flights, in memory.
 *
 *   TC-198-080  the card: the icon and the title, red until opened, no message; NEGATIVE no alerts → no card, and the
 *               tap handler opens and marks nothing
 *   TC-198-081  the real tap: the sheet lists exactly the old card's lines, in its order, escaped; it marks the alerts
 *               seen (saved); Done and a tap outside close; NEGATIVE a tap inside does not, closing changes nothing
 *   TC-198-082  change of flight while the sheet is open: it closes and shows nothing of the previous flight, the new
 *               flight without alerts, with unseen alerts (still red) or with seen ones; opened, or imported (red again)
 *   TC-198-083  (test/unit/ofp-revision.test.js) the same for a revised OFP, and the re-read of the stored PDF
 *   TC-198-084  the same flight redrawn (an edit) keeps the sheet open with the current list; never open → never drawn
 *   TC-198-085  the sheet's markup: the approved look, existing classes only
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const vm     = require('vm');
const { loadApp, INDEX_HTML } = require('../harness');
const { CARD, alertLines } = require('../lib/ofp-alerts');

const HTML = fs.readFileSync(INDEX_HTML, 'utf8');
const SYN  = fs.readFileSync(path.join(__dirname, '..', 'synthetic', 'SYNTHETIC-o68-filed-nat-not-in-message.txt'), 'utf8');
const plain = x => JSON.parse(JSON.stringify(x));

// Out of order on purpose: the WARNs come first, then the NAT INFO; the parser's own INFO is not shown (O-88), the
// repeated text once (F-3); the last line is the card's own NAT parse (D92).
const FINDINGS = [
  { level: 'INFO', field: 'natTrack', code: 'NAT-RANDOM-ROUTE', message: 'NAT INFO LINE' },
  { level: 'WARN', field: 'permits', message: 'FIRST <b>x</b> & "Q"' },
  { level: 'INFO', field: 'crewMembers', message: 'NOT SHOWN' },
  { level: 'WARN', field: 'permits', message: 'SECOND LINE' },
  { level: 'WARN', field: 'permits', message: 'SECOND LINE' }];
const NAT = [{ tmi: '301', direction: 'WEST', selected: false, track: null, findings: [{ level: 'WARN', field: 'natTrack', code: 'NAT-NO-TRACKS', message: 'NAT MESSAGE LINE' }] }];
// What the card listed before item 5a for these findings (22f802f), as a literal.
const OLD_LIST = 'FIRST &lt;b&gt;x&lt;/b&gt; &amp; &quot;Q&quot;<br>SECOND LINE<br>NAT MESSAGE LINE<br>NAT INFO LINE';

const flight = (n, more = {}) => ({ id: 'f_' + n, fltNum: `TST000${n}/01`, date: '01 NOV 26', aptData: {},
  state: { fltNum: `TST000${n}/01`, date: '01 NOV 26', origIcao: 'KAAA', destIcao: 'KBBB', activePhase: 'preflight', ...more } });
const A    = () => flight(1, { ofpFindings: plain(FINDINGS), natMessages: plain(NAT) });
const NEW  = { level: 'WARN', field: 'x', message: 'NEW FLIGHT LINE' };

// The elements the card and its sheet use; every other element stays the harness's stub.
function screen(app, extra = {}) {
  const els = {};
  for (const id of ['noteBody', 'ofpAlertsOverlay', 'ofpAlertsBody']) {
    const cls = new Set();
    els[id] = { id, innerHTML: '', querySelector: () => null, querySelectorAll: () => [],
      classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) } };
  }
  Object.assign(els, extra);
  const d0 = app.sandbox.document;
  app.sandbox.document = new Proxy(d0, { get: (t, p) => (p === 'getElementById' ? (id => els[id] || t.getElementById(id)) : t[p]) });
  els.open = () => els.ofpAlertsOverlay.classList.contains('open');
  els.title = () => { const m = els.noteBody.innerHTML.match(CARD); return m ? (m[1] ? 'red' : 'normal') : null; };
  // the tap: what the drawn card's own onclick runs
  els.tap = () => { const m = els.noteBody.innerHTML.match(/<div class="callout" onclick="([^"]+)"/); assert.ok(m, 'a card to tap'); vm.runInContext(m[1], app.sandbox); };
  return els;
}
function shown(entry, storage = [entry]) {
  const app = loadApp({ storageData: { rp_flights: storage } }), els = screen(app);
  app.loadFlight(plain(entry));
  return { app, els };
}
const savedSeen = (app, id) => app.getFlights().find(f => f.id === id).state.ofpAlertsSeen;
const TEXTS = ['FIRST', 'SECOND LINE', 'NAT MESSAGE LINE', 'NAT INFO LINE', 'NOT SHOWN'];

test('TC-198-080 the card: positive the icon and the title, red until opened, none of the messages; negative no alerts → no card, nothing opened, nothing marked', () => {
  const { app, els } = shown(A());
  assert.match(els.noteBody.innerHTML, CARD);
  assert.equal(els.title(), 'red');
  for (const t of TEXTS) assert.ok(!els.noteBody.innerHTML.includes(t), `not on the card: ${t}`);
  assert.equal(els.noteBody.innerHTML.split('OFP Alerts').length - 1, 2, 'the title and the aria-label, once each');
  assert.equal(els.open(), false, 'drawing the card opens nothing');
  assert.equal('ofpAlertsSeen' in app.S, false, 'and marks nothing');
  assert.equal(alertLines(app).length, 4);
  assert.equal('ofpAlertsSeen' in app.S, false);
  // the other phases have no card
  for (const p of ['enroute', 'descent']) { app.S.activePhase = p; app.renderNote(); assert.ok(!els.noteBody.innerHTML.includes('openOfpAlerts'), p); }
  // NEGATIVE: none, or none that is shown
  for (const f of [undefined, [], [{ level: 'INFO', field: 'crewMembers', message: 'NOT SHOWN' }]]) {
    const n = shown(flight(2, f ? { ofpFindings: f } : {}));
    assert.ok(!n.els.noteBody.innerHTML.includes('OFP Alerts') && !n.els.noteBody.innerHTML.includes('class="callout"'), 'no card');
    n.app.openOfpAlerts();
    assert.equal(n.els.open(), false); assert.equal(n.els.ofpAlertsBody.innerHTML, '', 'no sheet content');
    assert.equal('ofpAlertsSeen' in n.app.S, false, 'nothing marked');
  }
});

test('TC-198-081 the sheet: positive the tap lists exactly the old card\'s lines in its order, escaped, and marks them seen, saved; negative a tap inside does not close, closing changes nothing', () => {
  const { app, els } = shown(A());
  els.tap();
  assert.equal(els.open(), true);
  assert.equal(els.ofpAlertsBody.innerHTML, OLD_LIST);
  assert.ok(!els.ofpAlertsBody.innerHTML.includes('<b>'), 'escaped (rule 2)');
  assert.deepEqual(alertLines(app), ['FIRST <b>x</b> & "Q"', 'SECOND LINE', 'NAT MESSAGE LINE', 'NAT INFO LINE'], 'the tests\' reader reads what the tap put in the sheet');
  // seen: the card redrawn, the flight saved
  assert.equal(app.S.ofpAlertsSeen, true); assert.equal(els.title(), 'normal'); assert.equal(savedSeen(app, 'f_1'), true);
  // NEGATIVE: a tap inside the sheet does not close it
  app.closeOfpAlerts({ target: els.ofpAlertsBody }); assert.equal(els.open(), true);
  // Done; a tap outside: closed, nothing else changed
  const before = JSON.stringify([app.S, app.getFlights()]), note = els.noteBody.innerHTML;
  app.closeOfpAlerts(); assert.equal(els.open(), false, 'Done');
  els.tap(); assert.equal(els.open(), true, 'opens again once seen'); assert.equal(els.ofpAlertsBody.innerHTML, OLD_LIST, 'the same messages');
  app.closeOfpAlerts({ target: els.ofpAlertsOverlay }); assert.equal(els.open(), false, 'a tap outside');
  assert.equal(JSON.stringify([app.S, app.getFlights()]), before); assert.equal(els.noteBody.innerHTML, note);
  // the selection is the flight's: normal when it is opened again
  const again = shown(plain(app.getFlights()[0]));
  assert.equal(again.els.title(), 'normal'); assert.equal(again.els.open(), false);
});

test('TC-198-082 another flight while the sheet is open: positive it closes and shows nothing of the previous flight; the new flight has no alerts, unseen ones (still red) or seen ones; negative the new flight is never marked seen, an import starts red', () => {
  const B = { none: flight(2), unseen: flight(3, { ofpFindings: [NEW] }), seen: flight(4, { ofpFindings: [NEW], ofpAlertsSeen: true }) };
  const WANT = { none: null, unseen: 'red', seen: 'normal' };
  for (const k of Object.keys(B)) {
    const { app, els } = shown(A(), [A(), B[k]]);
    els.tap(); assert.equal(els.open(), true, k);
    app.loadFlight(plain(B[k]));
    assert.equal(els.open(), false, `${k}: closed`);
    assert.equal(els.title(), WANT[k], `${k}: the new flight's title`);
    assert.equal(app.S.ofpAlertsSeen, k === 'seen' ? true : undefined, `${k}: not marked by the change`);
    assert.equal(savedSeen(app, B[k].id), k === 'seen' ? true : undefined, `${k}: nor in its save`);
    app.renderNote(); assert.equal(els.open(), false, `${k}: stays closed`);
    assert.equal(els.ofpAlertsBody.innerHTML, '', `${k}: nothing of the previous flight, not refilled with the new one's`);
    if (k === 'none') { app.openOfpAlerts(); assert.equal(els.open(), false, 'nothing of the previous flight can be opened'); }
    else { els.tap(); assert.equal(els.ofpAlertsBody.innerHTML, 'NEW FLIGHT LINE', `${k}: its own alerts only`); }
    // the previous flight keeps its own selection
    assert.equal(savedSeen(app, 'f_1'), true);
  }
  // an import (pasted text) while the sheet is open: closed, the new flight's alerts red
  const app = loadApp({ storageData: { rp_flights: [A()] } }), els = screen(app, { manualText: { value: SYN } });
  app.loadFlight(A()); els.tap(); assert.equal(els.open(), true);
  app.importManual();
  assert.equal(els.open(), false); assert.equal(els.title(), 'red'); assert.equal('ofpAlertsSeen' in app.S, false);
  assert.ok(alertLines(app).includes('FILED NAT Z NOT IN TRACK MESSAGE TMI 361 (WEST) – CHECK OCEANIC CLEARANCE'));
  // the same package imported again after its alerts were seen: red again
  els.tap(); assert.equal(els.title(), 'normal');
  els.manualText.value = SYN; app.importManual();
  assert.equal(els.open(), false); assert.equal(els.title(), 'red', 'a new import starts red');
});

test('TC-198-084 the same flight redrawn: positive the sheet stays open with the current list; negative a closed sheet is not opened, drawn or marked by a redraw', () => {
  const { app, els } = shown(A());
  // NEGATIVE: never opened
  app.renderNote(); app.saveFlight(); app.renderNote();
  assert.equal(els.open(), false); assert.equal(els.ofpAlertsBody.innerHTML, ''); assert.equal('ofpAlertsSeen' in app.S, false); assert.equal(els.title(), 'red');
  els.tap();
  vm.runInContext("updateApt('KBBB', 'weather', '')", app.sandbox);   // a crew entry
  assert.equal(els.open(), true); assert.equal(els.ofpAlertsBody.innerHTML, OLD_LIST);
  app.S.ofpFindings = [NEW]; app.S.natMessages = []; app.renderNote();
  assert.equal(els.open(), true); assert.equal(els.ofpAlertsBody.innerHTML, 'NEW FLIGHT LINE', 'the current list');
  // NEGATIVE: closed by the crew, then redrawn
  app.closeOfpAlerts(); app.renderNote(); assert.equal(els.open(), false);
});

test('TC-198-085 the sheet\'s markup: the title, a scrolling body, Done, a tap outside; existing classes only', () => {
  const at = HTML.indexOf('<div class="oei-overlay" id="ofpAlertsOverlay" onclick="closeOfpAlerts(event)">');
  assert.ok(at > 0); assert.equal(HTML.split('id="ofpAlertsOverlay"').length, 2, 'one sheet');
  const s = HTML.slice(at, HTML.indexOf('<!--', HTML.indexOf('Done</button>', at)));
  assert.match(s, /<div class="oei-sheet" onclick="event\.stopPropagation\(\)" style="max-height:70vh;display:flex;flex-direction:column">/);
  assert.match(s, /<div class="oei-sheet-title" style="flex-shrink:0">OFP Alerts<\/div>/);
  assert.match(s, /<div class="callout-text" id="ofpAlertsBody" style="flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch">/);
  assert.match(s, /<button class="oei-cancel-btn" onclick="closeOfpAlerts\(\)" style="flex-shrink:0">Done<\/button>/);
  const classes = [...s.matchAll(/class="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(classes, ['oei-overlay', 'oei-sheet', 'oei-sheet-title', 'callout-text', 'oei-cancel-btn']);
  for (const c of classes) assert.ok(HTML.includes(`.${c} {`), `${c} exists`);
  assert.equal(s.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').trim().replace(/\s+/g, ' '), 'OFP Alerts Done', 'no other text');
});
