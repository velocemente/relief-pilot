'use strict';
/**
 * Sprint 3 PR 1 (D-TBD-3-2, D-TBD-3-3, D-TBD-3-6, D107, D43, D27): the printed NOTAM groups as one row per NOTAM and
 * the printed weather as ATIS -> METAR -> TAF, on the 26 FlightKeys packages (rule 6: crew-facing NOTAM and weather
 * text). The rows and sub-blocks are read back from the app's own markup and laid end to end against the printed
 * text with test/lib/s3-items.js, which cuts nothing itself.
 *
 *   S3-R-01  positive: the rows: airport 2,292, FIR 989 (L03 50, the parser's list 49), Company 3 (of 272 in the
 *            parser's list, the others not printed on any screen, as on main: O-TBD-3-7); in printed ID order
 *   S3-R-02  negative: no NOTAM joined, cut, moved or left out; a text with no ID stays whole (2 airport boxes,
 *            43 FIR boxes); an ID printed twice stays two rows (L15); Hazards and Other briefing airports not split
 *   S3-R-03  weather: every block (285) ATIS, METAR, TAF, each sub-block as printed, its "no ..." line included;
 *            Remarks Weather keeps its place and its single block
 *   S3-R-04  D107: the saved flight holds no item limit or part; a flight opened again cuts the same rows
 *   S3-R-05  esc(): SYNTHETIC <, & and quotes in a row label, a row text, a heading and a weather part
 *
 * Fixture tests assert counts and labels only (T1-T3, L01-L23); no crew name, employee number or fixture text is
 * printed or asserted. All times are UTC.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const { loadApp } = require('../harness');
const { findFixtures, readManifest, importFixture, peek } = require('../lib/app-path');
const S3 = require('../lib/s3-items');

const FIX = findFixtures(process.env.PB_FIXTURES || null);
const fixtureTest = (name, fn) => test(name, async () => { assert.ok(FIX, 'fixtures not found (set PB_FIXTURES or clone pilotbrief-fixtures beside the repo)'); return fn(); });
const LBL = Object.fromEntries(Object.entries(require('../rules/data/ofp-flightkeys-v0.3.0-baseline.json').fixtures).map(([id, b]) => [id, b.label]));
const run = (app, code) => vm.runInContext(code, app.sandbox);
const J = JSON.stringify;

let _fk = null;
const _imp = new Map();
const fk = () => (_fk = _fk || readManifest(FIX).fixtures.filter(f => f.format === 'flightkeys'));
async function imported(fx) {
  if (!_imp.has(fx.id)) _imp.set(fx.id, await importFixture(fx, FIX));
  return _imp.get(fx.id);
}
// The RAW groups of a screen's markup: { label, body }.
const groups = html => html.split('<div class="notam-group">').slice(1).map(g => ({
  label: S3.unesc(g.match(/<span class="notam-group-label">([^<]*)<\/span>/)[1]), readAll: g.includes('class="raw-read-all"'),
  body: g.slice(g.indexOf('<div class="notam-group-body"')) }));
const rowsOf = d => d.filter(x => x.row !== undefined && x.row !== null);
const idOf = row => row.split(' \u00b7 ')[0];
// The airports with a printed NOTAM or weather block, and the Enroute screen's groups, of one package.
function screens(imp) {
  const v = peek(imp.app, '_rawViews'), apt = {};
  for (const icao of Object.keys(v.apt || {})) apt[icao] = groups(run(imp.app, `renderAptRaw(${J(icao)})`));
  return { v, apt, enr: groups(run(imp.app, 'renderEnrouteRaw()')) };
}

fixtureTest('S3-R-01 (rule 6, positive): one row per printed NOTAM: airport 2,292, FIR 989 (L03 50), Company 3, in printed ID order', async () => {
  const T = { apt: 0, fir: 0, co: 0, coList: 0, packages: 0 };
  let l03 = null;
  for (const fx of fk()) {
    const imp = await imported(fx), { v, apt, enr } = screens(imp);
    const r = imp.app._ofpParse(imp.rawText, peek(imp.app, 'pdfPages'));
    T.packages++;
    for (const [icao, gs] of Object.entries(apt)) {
      const n = gs.find(g => g.label === 'NOTAMS');
      if (!n || !(v.apt[icao].notams || '').trim()) continue;
      const rows = rowsOf(S3.drawn(n.body));
      T.apt += rows.length;
      assert.deepEqual(rows.map(x => idOf(x.row)), S3.ids(v.apt[icao].notams), `${LBL[fx.id]} ${icao}: printed ID order`);
      assert.deepEqual(rows.map(x => idOf(x.row)), [...(r.airportData[icao].notamItems || [])].map(i => String(i.id)), `${LBL[fx.id]} ${icao}: the parser's order`);
      assert.equal(n.readAll, true, `${LBL[fx.id]} ${icao}: Read all beside the group title (a whole text: that text)`);
    }
    let fir = 0;
    enr.filter(g => / NOTAMs$/.test(g.label) && g.label !== 'Company NOTAMs').forEach((g, k) => {
      const rows = rowsOf(S3.drawn(g.body));
      fir += rows.length;
      assert.deepEqual(rows.map(x => idOf(x.row)), S3.ids(v.fir[k].raw), `${LBL[fx.id]} FIR ${k}: printed ID order`);
    });
    T.fir += fir;
    if (LBL[fx.id] === 'L03') l03 = { rows: fir, parser: r.firNotams.flatMap(b => b.items).filter(i => i.origin !== 'COMPANY').length };
    enr.filter(g => g.label === 'Company NOTAMs').forEach(g => { T.co += rowsOf(S3.drawn(g.body)).length; });
    T.coList += (r.companyNotams || []).filter(i => i.origin === 'COMPANY').length;
  }
  assert.equal(T.packages, 26);
  assert.equal(T.apt, 2292, 'airport rows');
  assert.equal(T.fir, 989, 'FIR rows (scoping §2.2 rows; its total 990 is off by one: S3-F7)');
  assert.deepEqual(l03, { rows: 50, parser: 49 }, 'L03: cut from the printed FIR text, not the parser list (S3-F1)');
  assert.equal(T.co, 3, 'Company rows: the Company items keyed to a FIR, the only Company text printed on a screen');
  assert.equal(T.coList, 272, 'the parser\'s Company list (O-TBD-3-7: not printed on any screen, unchanged from main)');
});

fixtureTest('S3-R-02 (rule 6, negative): no NOTAM joined, cut, moved or left out; a text with no ID stays whole; an ID printed twice stays two rows; Hazards and Other briefing airports stay whole', async () => {
  const C = { aptWhole: [], firWhole: 0, twice: 0, haz: 0, other: 0 };
  for (const fx of fk()) {
    const imp = await imported(fx), { v, apt, enr } = screens(imp);
    for (const [icao, gs] of Object.entries(apt)) {
      const n = gs.find(g => g.label === 'NOTAMS'), text = v.apt[icao].notams;
      if (!n || !(text || '').trim()) continue;
      const d = S3.drawn(n.body);
      assert.deepEqual(S3.walk(text, d), { ok: true }, `${LBL[fx.id]} ${icao}: end to end the printed text`);
      rowsOf(d).forEach(x => assert.equal(S3.ids(x.text).length, 1, `${LBL[fx.id]} ${icao}: a row is one NOTAM`));
      if (!rowsOf(d).length) { assert.deepEqual(d, [{ text, row: null }], `${LBL[fx.id]} ${icao}: whole`); C.aptWhole.push(LBL[fx.id]); }
      const ids = rowsOf(d).map(x => idOf(x.row));
      C.twice += ids.length - new Set(ids).size;
    }
    enr.forEach((g, k) => {
      const d = S3.drawn(g.body);
      if (/^FIR .* NOTAMs$/.test(g.label)) {
        const b = v.fir[enr.slice(0, k).filter(x => /^FIR .* NOTAMs$/.test(x.label)).length];
        assert.deepEqual(S3.walk(b.raw, d), { ok: true }, `${LBL[fx.id]} ${g.label}: end to end the printed text`);
        if (!rowsOf(d).length) { assert.deepEqual(d, [{ text: b.raw, row: null }]); C.firWhole++; }
      } else if (/ Hazards$/.test(g.label)) {
        assert.equal(d.length, 1); assert.equal(d[0].row, null, 'Hazards: one block'); assert.equal(g.readAll, false); C.haz++;
      } else if (g.label !== 'Company NOTAMs') {
        assert.equal(rowsOf(d).length, 0, `${g.label}: not split`); assert.equal(g.readAll, false); C.other++;
      }
    });
  }
  assert.deepEqual(C.aptWhole.sort(), ['L13', 'L15'], 'the 2 airport boxes with no ID, whole');
  assert.equal(C.firWhole, 43, 'the FIR blocks with no ID (a "no active NOTAMs" box), whole');
  assert.equal(C.twice, 23, 'L15: the IDs printed twice stay two rows (D43)');
  assert.ok(C.haz > 0 && C.other > 0, `premise: Hazards ${C.haz}, other groups ${C.other}`);
});

fixtureTest('S3-R-03 weather: every printed block ATIS, METAR, TAF, each sub-block as printed with its "no ..." line; Remarks Weather kept', async () => {
  let blocks = 0, parts = 0, remarks = 0;
  for (const fx of fk()) {
    const imp = await imported(fx), { v, apt } = screens(imp);
    for (const [icao, gs] of Object.entries(apt)) {
      const w = gs.find(g => g.label === 'Weather'), text = v.apt[icao].weather;
      if (w && (text || '').trim()) {
        blocks++;
        const want = S3.wxParts(text), d = S3.drawn(w.body);
        assert.deepEqual(want.map(p => p.head), ['TAF', 'METAR', 'ATIS'], `${LBL[fx.id]} ${icao}: premise, the printed order`);
        assert.equal(want.map(p => p.line + p.body).join(''), text, 'premise: the sub-blocks are the whole block');
        const order = ['ATIS', 'METAR', 'TAF'].map(h => want.find(p => p.head === h));
        assert.deepEqual(d, order.flatMap(p => [{ head: p.head }, { text: p.body, row: null }]), `${LBL[fx.id]} ${icao}: ATIS, METAR, TAF`);
        order.forEach(p => assert.ok(p.body.trim(), 'each part shown, an empty one by its printed line'));
        parts += order.length;
        assert.equal(w.readAll, false);
      }
      const rw = gs.find(g => g.label === 'Remarks Weather');
      if (rw) {
        remarks++;
        const want = [...imp.airportData[icao].remarksWeather].map(x => [x.source, x.text].filter(Boolean).join('\n'));
        assert.deepEqual(S3.drawn(rw.body), want.map(text => ({ text, row: null })), `${LBL[fx.id]} ${icao}: Remarks Weather as before`);
        assert.equal(gs[gs.length - 1].label, 'Remarks Weather', 'its place: last');
      }
    }
  }
  assert.equal(blocks, 285); assert.equal(parts, 855); assert.equal(remarks, 1);
});

fixtureTest('S3-R-04 D107: the saved flight holds no item limit or part; a flight opened again cuts the same rows', async () => {
  for (const fx of fk()) {
    const imp = await imported(fx), save = imp.app.sandbox.localStorage.getItem('rp_flights');
    for (const k of ['notamItems', 'weatherParts', 'companyItems', '"kind":"head"', '"kind":"item"']) assert.ok(!save.includes(k), `${LBL[fx.id]}: ${k} not saved`);
    assert.ok(!/"rawIndex":\{[^}]*"items"/.test(save), `${LBL[fx.id]}: rawIndex flags only`);
  }
  // opened again: src/storage.html builds the views with _ofpRawViews() from a new parse of the stored OFP text
  const fx = fk().find(f => LBL[f.id] === 'L03'), imp = await imported(fx);
  const again = run(imp.app, 'JSON.stringify(_ofpRawViews(_ofpParse(pdfRawText, pdfPages)))');
  assert.equal(again, J(peek(imp.app, '_rawViews')), 'the same rows and parts');
  assert.ok(again.includes('"notamItems":[') && again.includes('"weatherParts":['), 'premise: in memory they are there');
});

test('S3-R-05 esc(): SYNTHETIC <, & and quotes reach the card escaped in a row label, a row text, a heading and a weather part', () => {
  const app = loadApp();
  run(app, 'resetStateForNewFlight()');
  Object.assign(app.S, { ofpFormat: 'flightkeys', rawIndex: { apt: { XBBB: 'NW' } } });
  const N = `${' '.repeat(30)}RUNWAY\nXBBB A0401/26   2026-Mar-09 09:00 - 2026-Mar-09 10:00\nCREATED:2026-Mar-01 01:23   FL: SFC - UNL\nRWY <09> & "27" 'X' CLSD SYNTHETIC\n`;
  const W = `${' '.repeat(38)}TAF\nTAF XBBB <X> & "Q" SYNTHETIC\n${' '.repeat(37)}METAR\nMETAR XBBB\n${' '.repeat(38)}ATIS\nNO ATIS <X>\n`;
  app.sandbox.__t = { N, W };
  run(app, "_rawViews = { apt: { XBBB: { notams: __t.N, weather: __t.W, notamItems: _rawItems(__t.N), weatherParts: _rawWxParts(__t.W) } }, fir: [], haz: [] }");
  const h = run(app, "renderAptRaw('XBBB')");
  assert.ok(!/<09>|<X>|& "/.test(h), 'nothing unescaped');
  assert.equal(h.split(`RWY &lt;09&gt; &amp; &quot;27&quot; 'X' CLSD SYNTHETIC`).length, 3, 'the row label and the row text, escaped (esc())');
  const [wx, nt] = groups(h);
  assert.deepEqual(S3.drawn(nt.body), [{ head: 'RUNWAY' }, { text: N.slice(N.indexOf('XBBB')), row: 'A0401/26 \u00b7 RWY <09> & "27" \'X\' CLSD SYNTHETIC' }]);
  assert.deepEqual(S3.drawn(wx.body).map(x => x.head || x.text), ['ATIS', 'NO ATIS <X>\n', 'METAR', 'METAR XBBB\n', 'TAF', 'TAF XBBB <X> & "Q" SYNTHETIC\n']);
  // negative: a text the cut cannot read stays whole, escaped
  app.sandbox.__t.N = 'SYNTHETIC <B> & "C"';
  run(app, '_rawViews.apt.XBBB.notams = __t.N; _rawViews.apt.XBBB.notamItems = _rawItems(__t.N)');
  assert.equal(run(app, '_rawViews.apt.XBBB.notamItems'), null);
  assert.deepEqual(S3.drawn(groups(run(app, "renderAptRaw('XBBB')"))[1].body), [{ text: 'SYNTHETIC <B> & "C"', row: null }]);
});
