'use strict';
/**
 * TC-199-107 to -123 — Item 5 PR 3: the OFP Alerts list in the app. The advisory rules (rules/advisory-rules v1.1.0,
 * AdvisoryRules.evaluateAlerts) decide which alerts there are, their group, order and text; the app saves the list at
 * import (S.ofpAlerts), draws it, compares it and reads it for the NAT card. Every input is SYNTHETIC (test/lib/fk-synth.js,
 * invented identifiers) unless a package is named by its label; expected texts are literals written here.
 *
 *   TC-199-107  the list is made once, at import, and saved: with alerts, and also when empty; NEGATIVE NavBlue has no key
 *   TC-199-108  cleared for a new flight; NEGATIVE an edit, a redraw and the tap do not make it again
 *   TC-199-109  the sheet: a heading and then its alerts, one or two lines; NEGATIVE no heading without an alert, no card
 *               without a list; esc() on every line; existing classes only
 *   TC-199-110  a warning with a key the table does not list reaches the sheet in its own words (E-27); NEGATIVE an INFO does not
 *   TC-199-111  the findings of a track message the parser did not choose are in the list; NEGATIVE with a readable one, none
 *   TC-199-112  a new saved flight reopened: the same list, with its stored PDF or without it
 *   TC-199-113  a flight saved before (no S.ofpAlerts): its old lines, one list, no heading; opening it rewrites nothing;
 *               imported again it has the new list
 *   TC-199-114  the change list: compared by code and about; a page shift alone is no change; own words by their lines
 *   TC-199-115  the change list's words; one saved earlier (ofpFindings) still draws
 *   TC-199-116  F-132 (the list): Yes to "Different Flight ID" → no FLIGHT-NUMBER-UNCERTAIN, every other alert stays;
 *               NEGATIVE any other import (end to end: TC-199-124, test/unit/ofp-revision.test.js)
 *   TC-199-117  NAT card: a message with no readable track always gives "NAT TRACK MESSAGE NOT FULLY READ"
 *   TC-199-118  NAT card: "Tracks not readable" only with that alert; a flight saved before as before
 *   TC-199-119  NAT card: the filed-track warning is the row 7 alert's line 1, on the row of its TMI; NEGATIVE none without it
 *   TC-199-120  Dispatch contact (Q116): the category's text, saved, no PDF needed; NEGATIVE no category → no row; never the sentence
 *   TC-199-121  other remarks (Q110 A): shown as printed after the route remark, do not open the group; NEGATIVE none
 *   TC-199-122  (L08, L11, L12, L22, L23) the NAT card on the five NAT packages: no unreadable direction, no filed-track warning
 *   TC-199-123  the 26 through the real import: exactly the 12 alerts on 8 packages, by row; T3's other remark
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const vm     = require('vm');
const { loadApp, INDEX_HTML } = require('../harness');
const { importFixture, importItems, fakePdfjs, readManifest, requireFixtures } = require('../lib/app-path');
const { CARD, alertsHtml, alertGroups, alertLines, assertReads } = require('../lib/ofp-alerts');
const S5 = require('../lib/fk-synth');

const HTML  = fs.readFileSync(INDEX_HTML, 'utf8');
const plain = x => JSON.parse(JSON.stringify(x));
const run   = (app, expr) => vm.runInContext(expr, app.sandbox);
const call  = (app, fn, ...args) => run(app, fn)(...args);   // a function of the app the harness does not list
const NAT_UNREAD = ['NAT TRACK MESSAGE NOT FULLY READ', 'USE THE MESSAGE ON THE OFP TAB'];
const alert = (code, group, order, lines, about = {}) => ({ code, group, order, lines, about });

// ── Synthetic packages through the real import: items → processPDF() → parseOFP() ──
const synthDoc = (o = {}, extra) => ({ pages: S5.input(S5.release(o), extra).pages.map(p => ({ n: p.page, width: p.width, height: p.height,
  items: p.items.map(({ str, x, y, w, h, font }) => ({ str, x, y, w, h, font })) })) });
const synth = (o, extra, opts) => importItems(synthDoc(o, extra), 'SYNTHETIC.pdf', opts);
// a page of plain lines (the NAT track messages), as an item each
const linesPage = lines => ({ width: 841.889, height: 595.275, items: lines.map((str, k) => ({ str, x: 30, y: 20 + k * 10, w: str.length * 4.8, h: 8, font: 'f8' })) });
// a one-part NAT track message (invented): dir WEST (0800-1900Z tracks with WEST LVLS) or EAST
const natMsg = (dir, tmi, tracks) => linesPage(['NAT-TRACKS', '(NAT-1/1 TRACKS FLS 340/400 INCLUSIVE', dir === 'WEST' ? 'MAR 08/1130Z TO MAR 08/1900Z' : 'MAR 09/0100Z TO MAR 09/0800Z',
  'PART ONE OF ONE PARTS-', ...tracks, 'REMARKS.', `1. TMI IS ${tmi}.`, '2. SECOND REMARK.-', 'END OF PART ONE OF ONE PARTS)']);
const track = (dir, id) => [`${id} AAAAA 51/20 51/30 51/40 BBBBB`, ...(dir === 'WEST' ? ['EAST LVLS NIL', 'WEST LVLS 340 350'] : ['EAST LVLS 340 350', 'WEST LVLS NIL']), 'EUR RTS WEST NIL', 'NAR NIL-'];
// the package from EDDA instead of KAAA (an Atlantic crossing, westbound), with these NAT pages
const natDoc = pages => { const d = synthDoc({}, pages); d.pages.forEach(p => p.items.forEach(it => { it.str = it.str.replace(/KAAA/g, 'EDDA'); })); return d; };
const nat = pages => importItems(natDoc(pages), 'SYNTHETIC.pdf');
const withRoute = (doc, route) => { let n = 0; doc.pages.forEach(p => p.items.forEach(it => { if (/^-N0481F320 /.test(it.str)) { it.str = '-N0481F320 ' + route; n++; } })); assert.equal(n, 1); return doc; };

// A second session that opens the flight saved by `app`, with its stored PDF (doc) or without it.
const savedJson = app => app.sandbox.localStorage.getItem('rp_flights') || '';
async function reopened(saves, doc) {
  const b = loadApp({ storageData: { rp_flights: saves } });
  b.sandbox.pdfjsLib = fakePdfjs(doc || { pages: [] });
  b.sandbox.loadPdfJs = async () => {};
  run(b, `_pdfDb.get = () => Promise.resolve(${doc ? 'new ArrayBuffer(8)' : 'null'})`);
  b.loadFlight(b.getFlights()[0]);
  for (let k = 0; k < 60; k++) await new Promise(r => setImmediate(r));
  if (doc) assert.ok(run(b, 'pdfRawText.length') > 0, 'the stored PDF was read again');
  return b;
}
const heads = app => alertGroups(app).map(g => g.heading);

// ══ criterion 2: the saved list ═══════════════════════════════════════════════════
test('TC-199-107 SYNTHETIC: S.ofpAlerts is made at import and saved, with alerts and also when empty; NEGATIVE a NavBlue result gives no list and no key', async () => {
  const a = await synth({ boiler: ['Contact Dispatch before departure.'] });
  assert.ok(Array.isArray(a.S.ofpAlerts));
  assert.deepEqual(plain(a.S.ofpAlerts[0]), alert('DISPATCH-CONTACT-REQUIRED', 'ACTION', 2, ['REVIEW OFP REMARKS', 'CONTACT DISPATCH']), 'as the module returns it');
  assert.deepEqual(JSON.parse(savedJson(a.app))[0].state.ofpAlerts, plain(a.S.ofpAlerts), 'saved with the flight');
  assert.ok(Array.isArray(a.S.ofpFindings) && a.S.ofpFindings.length > 0, 'S.ofpFindings stays saved');
  // empty: a FlightKeys result with nothing to say (the synthetic package's own warnings taken out)
  const app = loadApp();
  run(app, '__p = _ofpParse; _ofpParse = function () { const r = __p.apply(this, arguments); r.findings = r.findings.filter(f => f.level === "INFO"); return r; };');
  const e = await synth({}, undefined, { app });
  assert.deepEqual(plain(e.S.ofpAlerts), [], 'the key is there, empty');
  assert.deepEqual(JSON.parse(savedJson(app))[0].state.ofpAlerts, []);
  assert.ok(!app.renderPreflightPhase().includes('OFP Alerts'), 'no card');
  assertReads(app);
  // NEGATIVE: NavBlue (no firRaw): null, so parseOFP() writes no key (on the 30 packages: TC-199-123)
  assert.equal(call(app, '_ofpAlertList', { fltNum: 'TST0001/08', airportData: {} }), null);
  assert.equal(call(app, '_ofpAlertList', null), null);
});

test('TC-199-108 SYNTHETIC: the list is cleared for a new flight; NEGATIVE a crew entry, a redraw and the tap leave it as saved', async () => {
  const { app, S } = await synth({ boiler: ['Contact Dispatch before departure.'] });
  const before = JSON.stringify(S.ofpAlerts);
  run(app, '__n = 0; AdvisoryRules.evaluateAlerts = (f => function () { __n++; return f.apply(this, arguments); })(AdvisoryRules.evaluateAlerts);');
  run(app, "updateApt('KBBB', 'weather', '')"); app.renderNote(); app.openOfpAlerts(); app.saveFlight();
  assert.equal(JSON.stringify(S.ofpAlerts), before); assert.equal(run(app, '__n'), 0, 'not made again');
  app.resetStateForNewFlight();
  assert.ok(!('ofpAlerts' in app.S));
  assert.ok(!app.renderPreflightPhase().includes('OFP Alerts'));
});

// ══ criterion 3: the sheet ════════════════════════════════════════════════════════
const ONE = alert('MADE-UP-A', 'ACTION', 1, ['SYNTHETIC ONE LINE']);
const TWO = alert('MADE-UP-B', 'CHECK', 2, ['SYNTHETIC LINE 1 <b>&', 'SYNTHETIC "LINE 2" <i>&']);

test('TC-199-109 SYNTHETIC, the sheet: "Action", then "Check the OFP", each alert of one or two lines, every line escaped; NEGATIVE no heading without its alerts, nothing without a list; existing classes only', () => {
  const app = loadApp(), S = app.S;
  S.ofpAlerts = [ONE, TWO];
  assert.deepEqual(alertGroups(app), [{ heading: 'Action', alerts: [['SYNTHETIC ONE LINE']] },
    { heading: 'Check the OFP', alerts: [['SYNTHETIC LINE 1 <b>&', 'SYNTHETIC "LINE 2" <i>&']] }]);
  const row = t => `<div class="data-row"><span class="notes-sub-body">${t}</span></div>`;
  assert.equal(alertsHtml(app), '<span class="notes-sub-header">Action</span><div class="data-table">' + row('SYNTHETIC ONE LINE') + '</div>'
    + '<span class="notes-sub-header">Check the OFP</span><div class="data-table">' + row('SYNTHETIC LINE 1 &lt;b&gt;&amp;<br>SYNTHETIC &quot;LINE 2&quot; &lt;i&gt;&amp;') + '</div>');
  for (const c of ['.notes-sub-header', '.notes-sub-body', '.data-row']) assert.ok(HTML.includes(`${c} {`), `${c} exists`);
  // .data-table has no rule of its own since Sprint 2c: a selector of the style sheet names it, the markup alone is not enough
  const sheet = HTML.slice(HTML.indexOf('<style>'), HTML.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(sheet, /\.data-table(?![\w-])[^{};]*\{/, '.data-table exists');
  // the closed card: the title only
  const h = app.renderPreflightPhase();
  assert.match(h, CARD); assert.ok(!/SYNTHETIC|Check the OFP/.test(h));
  // NEGATIVE: one group only → its heading only
  S.ofpAlerts = [ONE]; assert.deepEqual(heads(app), ['Action']);
  S.ofpAlerts = [TWO]; assert.deepEqual(heads(app), ['Check the OFP']);
  // NEGATIVE: an empty list → no card, no sheet, nothing marked, whatever the findings hold
  S.ofpAlerts = []; S.ofpFindings = [{ level: 'WARN', field: 'x', message: 'SYNTHETIC OLD LINE' }];
  assert.ok(!app.renderPreflightPhase().includes('OFP Alerts')); assert.equal(call(app, 'renderOfpAlertsList'), '');
  app.openOfpAlerts(); assert.ok(!('ofpAlertsSeen' in S));
});

test('TC-199-110 SYNTHETIC (E-27): a warning with a key the table does not list, or with no key, is imported, saved and on the sheet in its own words; NEGATIVE an INFO with such a key is not', async () => {
  const app = loadApp();
  run(app, `__p = _ofpParse; _ofpParse = function () { const r = __p.apply(this, arguments); r.findings = r.findings.filter(f => f.level === 'INFO').concat([
    { level: 'WARN', field: 'x', code: 'MADE-UP-KEY', message: 'synthetic warning <b>& one', about: {} },
    { level: 'WARN', field: 'x', message: 'synthetic warning two' },
    { level: 'INFO', field: 'x', code: 'MADE-UP-INFO', message: 'synthetic info', about: {} }]); return r; };`);
  const { S } = await synth({}, undefined, { app });
  assert.deepEqual(alertGroups(app), [{ heading: 'Check the OFP', alerts: [['synthetic warning <b>& one'], ['synthetic warning two']] }]);
  assert.ok(alertsHtml(app).includes('synthetic warning &lt;b&gt;&amp; one'));
  assert.deepEqual(plain(S.ofpAlerts).map(a => a.order), [999, 999]);
  assert.ok(!alertLines(app).some(l => /info/.test(l)));
  assert.deepEqual(alertLines(await reopened(savedJson(app))), ['synthetic warning <b>& one', 'synthetic warning two'], 'saved');
});

test('TC-199-111 SYNTHETIC: the findings of the track message the parser did not choose are in the list; NEGATIVE both messages readable: no such alert', async () => {
  const bad  = await nat([natMsg('WEST', '067', track('WEST', 'A')), natMsg('EAST', '068', ['SYNTHETIC UNREADABLE LINE'])]);
  const other = bad.S.natMessages.find(m => !m.selected);
  assert.ok(bad.S.natMessages.length === 2 && other.findings.some(f => f.level === 'WARN'), 'the other message has its own warning');
  assert.ok(!bad.S.ofpFindings.some(f => f.code === 'NAT-NO-TRACKS'), 'which is not one of the parser\'s findings');
  assert.deepEqual(alertGroups(bad.app).flatMap(g => g.alerts).filter(a => a[0] === NAT_UNREAD[0]), [NAT_UNREAD], 'on the sheet, once');
  const good = await nat([natMsg('WEST', '067', track('WEST', 'A')), natMsg('EAST', '068', track('EAST', 'U'))]);
  assert.equal(good.S.natMessages.length, 2);
  assert.ok(!alertLines(good.app).includes(NAT_UNREAD[0]));
});

test('TC-199-112 SYNTHETIC: a flight saved with the list, reopened with its stored PDF and without it: the same list; red until opened, then as selected', async () => {
  const o = { boiler: ['Contact Dispatch before departure.'] }, a = await synth(o);
  const want = alertGroups(a.app);
  assert.deepEqual(heads(a.app), ['Action', 'Check the OFP']);
  for (const doc of [synthDoc(o), null]) {
    const b = await reopened(savedJson(a.app), doc);
    assert.deepEqual(alertGroups(b), want);
    assert.match(b.renderPreflightPhase(), /callout-title nt-red">OFP Alerts/);
    b.openOfpAlerts();
    assert.deepEqual(alertGroups(await reopened(savedJson(b), doc)), want);
    assert.match(b.renderPreflightPhase(), /callout-title">OFP Alerts/);
  }
});

// ══ criterion 4: a flight saved before this update ════════════════════════════════
test('TC-199-113 SYNTHETIC: a flight saved before (no S.ofpAlerts) keeps its old lines in one list without headings; opening it rewrites nothing; imported again it has the new list', async () => {
  const o = { boiler: ['Contact Dispatch before departure.'] }, a = await synth(o), flights = JSON.parse(savedJson(a.app));
  delete flights[0].state.ofpAlerts;
  flights[0].state.ofpFindings = [{ level: 'WARN', field: 'x', message: 'SYNTHETIC OLD <b>& ONE' }, { level: 'INFO', field: 'natTrack', code: 'NAT-RANDOM-ROUTE', message: 'SYNTHETIC OLD TWO' }];
  const saves = JSON.stringify(flights);
  for (const doc of [synthDoc(o), null]) {
    const b = await reopened(saves, doc);
    assert.equal(alertsHtml(b), 'SYNTHETIC OLD &lt;b&gt;&amp; ONE<br>SYNTHETIC OLD TWO');
    assert.ok(!('ofpAlerts' in b.S), 'no list made on opening');
    assert.equal(savedJson(b), saves, 'the save as it was');
    b.openOfpAlerts();
    assert.ok(!('ofpAlerts' in JSON.parse(savedJson(b))[0].state), 'nor when its alerts are opened');
    await importItems(synthDoc(o), 'SYNTHETIC.pdf', { app: b });
    assert.deepEqual(heads(b), ['Action', 'Check the OFP'], 'imported again');
  }
});

// ══ criterion 5: the change list ══════════════════════════════════════════════════
test('TC-199-114 SYNTHETIC, the change list: added and removed by code and about; NEGATIVE the same alerts, or a PDF page number alone, are no change; an alert in its own words is compared by its lines', async () => {
  const { app, rawText } = await synth({}), base = plain(app._ofpParse(rawText, run(app, 'pdfPages')));
  const W = (code, about, message = 'SYNTHETIC') => ({ level: 'WARN', field: 'x', code, message, about });
  const rows = (a, b) => plain(app._ofpRevisionDiff({ ...base, findings: a }, { ...base, findings: b }, null)).filter(r => r.field === 'ofpAlerts').map(r => r.code);
  const CURF = W('CURFEW-UNREAD', { airport: 'KAAA' });
  assert.deepEqual(rows([], [CURF]), ['added']); assert.deepEqual(rows([CURF], []), ['removed']);
  assert.deepEqual(rows([CURF], [W('CURFEW-UNREAD', { airport: 'KBBB' })]).sort(), ['added', 'removed'], 'another airport');
  assert.deepEqual(rows([CURF], [CURF]), []);
  assert.deepEqual(rows([CURF], [{ ...CURF, message: 'SYNTHETIC OTHER MODULE TEXT' }]), [], 'the module\'s own text is not compared');
  // F-143: rows 28 and 45, the page number only
  for (const code of ['BRIEFING-PAGES-UNREAD', 'PAGE-MARGIN-LINE']) {
    assert.deepEqual(rows([W(code, { page: 12 })], [W(code, { page: 14 })]), [], `${code}: a page shift alone`);
    assert.deepEqual(rows([W(code, { page: 12 })], [W(code, { page: 14 }), W(code, { page: 15 })]), ['added'], `${code}: one more page`);
    assert.deepEqual(rows([W(code, { page: 12 })], []), ['removed']);
  }
  // order 999: by its lines
  assert.deepEqual(rows([W('MADE-UP-KEY', {}, 'synthetic a')], [W('MADE-UP-KEY', {}, 'synthetic a')]), []);
  assert.deepEqual(rows([W('MADE-UP-KEY', {}, 'synthetic a')], [W('MADE-UP-KEY', {}, 'synthetic b')]).sort(), ['added', 'removed']);
  // no text of an alert is kept in the change list
  assert.ok(!/SYNTHETIC|synthetic|KAAA/.test(JSON.stringify(plain(app._ofpRevisionDiff({ ...base, findings: [] }, { ...base, findings: [CURF, W('MADE-UP-KEY', {}, 'synthetic a')] }, null)).filter(r => r.field === 'ofpAlerts'))));
});

test('TC-199-115 SYNTHETIC, the change list\'s words: the OFP Alerts line counts the new list\'s alerts; a list saved earlier (ofpFindings) still draws; NEGATIVE no such row, no line', () => {
  const app = loadApp();
  const row = (field, key, code) => ({ group: 'Remarks', field, key, code, old: code === 'added' ? null : 'CHECK', new: code === 'removed' ? null : code === 'changed' ? 'ACTION' : 'CHECK' });
  const line = rows => plain(call(app, '_revRemarkLines', rows)).map(l => [l.label, l.now]);
  assert.deepEqual(line([row('ofpAlerts', 'A', 'added'), row('ofpAlerts', 'B', 'added'), row('ofpAlerts', 'C', 'removed'), row('ofpAlerts', 'D', 'changed')]), [['OFP Alerts', '2 added · 1 removed · 1 updated']]);
  assert.deepEqual(line([row('ofpFindings', '1abc.30', 'added')]), [['OFP Alerts', '1 added']], 'saved earlier');
  assert.deepEqual(line([row('securityMessages', '1abc.30', 'added')]), [['Security', '1 added']]);
  const h = call(app, 'renderRevisionChanges', { status: 'changes', from: '1.0', to: '2.0', rows: [row('ofpAlerts', 'A', 'added')] }, 'KGS');
  assert.ok(h.includes('OFP Alerts') && h.includes('1 added'));
});

// ══ criterion 6: F-132 ════════════════════════════════════════════════════════════
test('TC-199-116 SYNTHETIC, F-132: a result the crew confirmed (Yes to "Different Flight ID") has no FLIGHT-NUMBER-UNCERTAIN, in the list and in the comparison, and every other alert; NEGATIVE any other result has it', async () => {
  const { app, rawText } = await synth({}), base = plain(app._ofpParse(rawText, run(app, 'pdfPages')));
  const r = { ...base, findings: base.findings.concat({ level: 'WARN', field: 'fltNum', code: 'FLIGHT-NUMBER-UNCERTAIN', message: 'SYNTHETIC', about: {} }) };
  const codes = x => plain(call(app, '_ofpAlertList', x)).map(a => a.code), UNC = 'FLIGHT-NUMBER-UNCERTAIN';
  const yes = call(app, '_ofpReviseAs', r, 'flight-id', 'TST0001/08', null);
  assert.ok(codes(r).includes(UNC), 'NEGATIVE: as read');
  assert.ok(codes(r).length > 1);
  assert.deepEqual(codes(yes), codes(r).filter(c => c !== UNC), 'POSITIVE: only that alert goes');
  for (const ask of ['revision', 'same-revision']) assert.ok(codes(call(app, '_ofpReviseAs', r, ask, 'TST0001/08', '1.0')).includes(UNC), `NEGATIVE: the question "${ask}" is not about the Flight ID`);
  assert.deepEqual(plain(call(app, '_ofpRevisionReads', yes).alerts), plain(call(app, '_ofpAlertList', yes)), 'the comparison reads the same list');
  assert.equal(r.flightIdConfirmed, undefined, 'the parser result is not changed');
});

// ══ criterion 7: the NAT card ═════════════════════════════════════════════════════
const UNREADABLE = 'Tracks not readable – see OFP Alerts';
// Messages with no readable track, as different as the reader can meet them
const NO_TRACKS = {
  'no track line': [], 'text only': ['SYNTHETIC UNREADABLE LINE'], 'letter without a route': ['A', 'EAST LVLS NIL', 'WEST LVLS 340 350', 'EUR RTS WEST NIL', 'NAR NIL-'],
  'levels without a track': ['EAST LVLS NIL', 'WEST LVLS 340 350', 'NAR NIL-'], 'broken words': ['A A A 5 1/2 0', 'W E S T LVLS'] };

test('TC-199-117 SYNTHETIC: a direction whose message has no readable track always has "NAT TRACK MESSAGE NOT FULLY READ", chosen message or not; NEGATIVE a readable one does not', async () => {
  let n = 0, shown = 0;
  for (const [what, tracks] of Object.entries(NO_TRACKS)) for (const dir of ['WEST', 'EAST']) for (const second of [false, true]) {
    const other = dir === 'WEST' ? 'EAST' : 'WEST';
    const { app, S } = await nat([natMsg(dir, '067', tracks), ...(second ? [natMsg(other, '068', track(other, 'U'))] : [])]);
    const none = (S.natMessages || []).filter(m => !(m.track.blocks || []).some(b => b.tracks && b.tracks.length));
    assert.equal(none.length, 1, `${what} ${dir}: the message is read and has no track`);
    assert.ok(alertGroups(app).flatMap(g => g.alerts).some(a => a.join() === NAT_UNREAD.join()), `${what} ${dir} ${second}: the alert`);
    // the card points to it, unless the direction it counts under (F-6: the flight's when its own cannot be read) has a readable track
    const counts = none[0].direction || none[0].track.flightDir || 'WEST', covered = second && counts === other;
    assert.equal(app.renderEnroutePhase().includes(UNREADABLE), !covered, `${what} ${dir} ${second}: the card`);
    n++; shown += covered ? 0 : 1;
  }
  assert.equal(n, 20); assert.ok(shown >= 10);
  // the rule itself, in the NAT ruleset the app has built in: a message is read with no track only with this warning
  const { parseNatTrack } = require(path.join(__dirname, '..', '..', 'rules', require('../../rules/manifest.json')['nat-rules'].file));
  let bare = 0;
  for (const tracks of [...Object.values(NO_TRACKS), track('WEST', 'A'), track('EAST', 'U')]) for (const end of [true, false]) {
    const lines = natMsg('WEST', '067', tracks).items.map(i => i.str), findings = [];
    const t = parseNatTrack(lines.slice(1, end ? undefined : -1).join('\n'), 'EDDA', 'KBBB', { findings });
    const none = !(t.blocks || []).some(b => b.tracks && b.tracks.length);
    assert.equal(findings.some(f => f.level === 'WARN' && f.code === 'NAT-NO-TRACKS'), none);
    bare += none ? 1 : 0;
  }
  assert.equal(bare, 10);
  const good = await nat([natMsg('WEST', '067', track('WEST', 'A'))]);
  assert.ok(!alertLines(good.app).includes(NAT_UNREAD[0]) && !good.app.renderEnroutePhase().includes(UNREADABLE));
});

test('TC-199-118 SYNTHETIC: "Tracks not readable – see OFP Alerts" only when the saved list holds that alert; NEGATIVE without it, whatever the findings say; a flight saved before: as before', async () => {
  const { app, S } = await nat([natMsg('WEST', '067', ['SYNTHETIC UNREADABLE LINE'])]);
  const card = () => app.renderEnroutePhase().includes(UNREADABLE), list = S.ofpAlerts;
  assert.equal(card(), true);
  assert.ok(S.ofpFindings.some(f => f.code === 'NAT-NO-TRACKS'));
  S.ofpAlerts = list.filter(a => a.lines[0] !== NAT_UNREAD[0]); assert.equal(card(), false, 'NEGATIVE: the list without it');
  S.ofpAlerts = [alert('NAT-VALIDITY-UNREADABLE', 'CHECK', 36, ['REVIEW NAT MESSAGE IN OFP'])]; assert.equal(card(), false, 'NEGATIVE: another NAT alert');
  delete S.ofpAlerts; assert.equal(card(), true, 'saved before: from the findings');
  S.ofpFindings = S.ofpFindings.filter(f => f.field !== 'natTrack'); assert.equal(card(), false, 'saved before, without a warning: none');
});

test('TC-199-119 SYNTHETIC: the filed-track warning on the TMI row is line 1 of the list\'s row 7 alert; NEGATIVE the letter printed, or no such alert → none; two such alerts have one row each', async () => {
  const W7 = 'FILED NAT Z NOT IN TRACK MESSAGE TMI 067 (WEST)', pages = [natMsg('WEST', '067', track('WEST', 'A'))];
  const at = route => importItems(withRoute(natDoc(pages), route), 'SYNTHETIC.pdf');
  const { app, S } = await at('DCT AAAAA NATZ BBBBB');
  assert.deepEqual(plain(S.ofpAlerts.find(a => a.code === 'NAT-FILED-NOT-IN-MESSAGE').about), { filed: 'Z', tmi: '067', direction: 'WEST' });
  assert.ok(alertLines(app).includes(W7));
  const h = app.renderEnroutePhase();
  assert.equal(h.split(W7).length, 2); assert.ok(!h.includes('CHECK OCEANIC CLEARANCE'), 'not the module\'s own text');
  assert.deepEqual(plain(app._natCardTrack().dirWarn), { WEST: [W7] });
  // NEGATIVE: no row 7 alert in the list
  const keep = S.ofpAlerts;
  S.ofpAlerts = keep.filter(a => a.code !== 'NAT-FILED-NOT-IN-MESSAGE'); assert.deepEqual(plain(app._natCardTrack().dirWarn), {});
  assert.ok(!app.renderEnroutePhase().includes('NOT IN TRACK MESSAGE'));
  S.ofpAlerts = keep.concat(alert('NAT-FILED-NOT-IN-MESSAGE', 'ACTION', 8, ['SYNTHETIC SECOND LINE 1', 'SYNTHETIC LINE 2'], { filed: 'Y', tmi: '067', direction: 'WEST' }));
  assert.deepEqual(plain(app._natCardTrack().dirWarn), { WEST: [W7, 'SYNTHETIC SECOND LINE 1'] }, 'line 1 only');
  const ok = await at('DCT AAAAA NATA BBBBB');
  assert.ok(!alertLines(ok.app).some(l => /NOT IN TRACK MESSAGE/.test(l)) && !ok.app.renderEnroutePhase().includes('NOT IN TRACK MESSAGE'));
  assertReads(ok.app);
});

// ══ criterion 8: the OFP Remarks group ════════════════════════════════════════════
const rowOf = app => { const m = app.renderPreflightPhase().match(/<span class="data-label">Dispatch contact<\/span><span class="data-value">([^<]*)<\/span>/); return m ? m[1] : null; };
const groupOpen = app => { const h = app.renderPreflightPhase(), at = h.indexOf('<span class="notam-group-label">OFP Remarks</span>'); return at < 0 ? null : !/^[\s\S]*?<div class="notam-group-body" hidden>/.test(h.slice(at, h.indexOf('notam-group-body', at) + 30)); };

test('TC-199-120 SYNTHETIC, Dispatch contact (Q116): the text of the category, at import and reopened with or without the PDF; NEGATIVE nothing printed, or no category known → no row; the sentence never in the row', async () => {
  const CASES = [[['Contact Dispatch before departure.'], 'CONTACT DISPATCH', true], [undefined, 'CONTACT DISPATCH WITH ANY QUESTIONS', false], [[], null, null]];
  for (const [boiler, want, open] of CASES) {
    const o = boiler ? { boiler } : {}, a = await synth(o);
    assert.equal(rowOf(a.app), want); assert.equal(groupOpen(a.app), open, 'the open state as before');
    assert.deepEqual(plain(a.S.dispatchContact), want ? { category: want === 'CONTACT DISPATCH' ? 'REQUIRED' : 'SUGGESTION' } : null, 'the category is saved, not the sentence');
    for (const doc of [synthDoc(o), null]) { const b = await reopened(savedJson(a.app), doc); assert.equal(rowOf(b), want); assert.equal(groupOpen(b), open); assert.ok(!b.renderPreflightPhase().includes('Review OFP Remarks')); }
  }
  // NEGATIVE: a save of 1.10.0 (a label, no category), its PDF missing: no row; with the PDF, the row
  const a = await synth({}), f = JSON.parse(savedJson(a.app)); f[0].state.dispatchContact = { label: 'REQUIRED' };
  assert.equal(rowOf(await reopened(JSON.stringify(f), null)), null);
  assert.equal(rowOf(await reopened(JSON.stringify(f), synthDoc({}))), 'CONTACT DISPATCH WITH ANY QUESTIONS');
});

test('TC-199-121 SYNTHETIC, other remarks (Q110 A): a remark the app does not recognise is shown as printed after the route remark, with its alert, and does not open the group; NEGATIVE without one neither', async () => {
  const OTHER = 'SYNTHETIC HANDLING NOTE <B>& ONE', ROUTE = 'ROUTED NORTH FOR SYNTHETIC WINDS';
  const a = await synth({ remarks: [S5.BL, OTHER, S5.BL, ROUTE, S5.BL] });
  const rem = plain(a.S.ofpRemarks);
  assert.deepEqual(rem.map(r => r.text), [ROUTE, OTHER], 'after the route remark, though printed before it');
  assert.equal(rem[1].category, 'other');
  const h = a.app.renderPreflightPhase();
  assert.ok(h.indexOf('SYNTHETIC HANDLING NOTE &lt;B&gt;&amp; ONE') > h.indexOf(ROUTE) && h.indexOf(ROUTE) > 0 && !h.includes('<B>'), 'as printed, escaped');
  assert.equal(groupOpen(a.app), false, 'the group starts collapsed');
  assert.ok(alertLines(a.app).includes('OTHER REMARK IN THE OFP'));
  assert.deepEqual(plain((await reopened(savedJson(a.app), null)).S.ofpRemarks), rem, 'saved');
  const b = await synth({ remarks: [S5.BL, ROUTE, S5.BL] });
  assert.deepEqual(plain(b.S.ofpRemarks).map(r => r.text), [ROUTE]);
  assert.ok(!alertLines(b.app).includes('OTHER REMARK IN THE OFP'));
  // a RAIM record that is also such a remark is shown once
  const d = call(a.app, '_ofpRemarkTexts', { ofpRemarks: [{ category: 'other', text: 'SYNTHETIC RAIM NOTE' }] }, { raim: { attention: [{ text: 'SYNTHETIC RAIM NOTE' }, { text: 'SYNTHETIC RAIM 2' }] } });
  assert.deepEqual(plain(d.raim), ['SYNTHETIC RAIM 2']);
});

// ══ the packages ══════════════════════════════════════════════════════════════════
const LBL = Object.fromEntries(Object.entries(require('../rules/data/ofp-flightkeys-v0.3.0-baseline.json').fixtures).map(([id, b]) => [id, b.label]));

test('TC-199-122 the NAT card of L08, L11, L12, L22 and L23: shown, no unreadable direction, no filed-track warning (the whole Enroute screen is pinned to main\'s by TC-186-050)', async () => {
  const dir = requireFixtures(), seen = [];
  for (const fx of readManifest(dir).fixtures.filter(f => f.format === 'flightkeys')) {
    const { app, S } = await importFixture(fx, dir);
    if (!S.natTrack) continue;
    seen.push(LBL[fx.id]);
    const c = app._natCardTrack();
    assert.deepEqual([plain(c.unreadableDirs), plain(c.dirWarn)], [[], {}], LBL[fx.id]);
  }
  assert.deepEqual(seen.sort(), ['L08', 'L11', 'L12', 'L22', 'L23']);
});

test('TC-199-123 the 26 through the real import: exactly 12 alerts on 8 packages, by row; no card on the other 18; T3 shows its other remark; the 30 NavBlue packages have no list and no card', async () => {
  const dir = requireFixtures(), table = run(loadApp(), 'AdvisoryRules.ALERT_TABLE'), rows = {}, others = {};
  let nav = 0, fk = 0;
  for (const fx of readManifest(dir).fixtures) {
    const { app, S } = await importFixture(fx, dir), h = app.renderPreflightPhase();
    if (fx.format !== 'flightkeys') { assert.ok(!('ofpAlerts' in S) && !h.includes('OFP Alerts'), fx.id); nav++; continue; }
    fk++;
    const lbl = LBL[fx.id];
    if (S.ofpAlerts.length) rows[lbl] = plain(S.ofpAlerts).map(a => (table.find(r => r.keys.includes(a.code)) || { row: 'own words' }).row);
    assert.equal(CARD.test(h), S.ofpAlerts.length > 0, `${lbl}: the card`); assert.equal(h.includes('OFP Alerts'), S.ofpAlerts.length > 0, lbl);
    assert.equal(alertGroups(app).flatMap(g => g.alerts).length, S.ofpAlerts.length, `${lbl}: every alert on the sheet`);
    const o = S.ofpRemarks.filter(r => r.category === 'other').length; if (o) others[lbl] = o;
  }
  assert.deepEqual([fk, nav], [26, 30]);
  assert.deepEqual(plain(rows), { L02: ['55'], L03: ['5'], L06: ['60'], L08: ['48'], L21: ['1', '60', '60'], L22: ['60', '48'], L23: ['56', '33'], T3: ['65'] });
  assert.deepEqual(others, { T3: 1 });
});
