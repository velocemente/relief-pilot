'use strict';
/**
 * F-158 PR 2 — the app uses NOTAM rules v1.15.0. Made-up flights through the app's own import: a pasted FlightKeys
 * text (#manualText → importManual() → parseOFP()) or a positioned package (processPDF(), processRevisedPDF()), the
 * NOTAMs pasted into the airport's NOTAM box (updateApt()), and what the crew reads: the airport card's rows
 * (renderAptIssues), the airport's status (its dot and word), NOTES, Descent, the alert compare and the copied text.
 *
 *   F158-APP-01  points 1 to 7 on the card and in the airport's status, each positive and negative (rule 6 for 6, 7)
 *   F158-APP-02  point 8: G filed (yellow), G taken out of field 10a (red with the reason), field 10a unreadable or
 *                absent (yellow); whole codes only (G is never part of another code)
 *   F158-APP-03  point 8: a saved flight without the value opens as before and shows yellow; with it, as saved
 *   F158-APP-04  point 8: a revised OFP: the line follows the new field 10a, both directions
 *   F158-APP-05  point 8: the same value in both callers (the card and the alert compare)
 *   F158-APP-06  one NOTAM, several rows: every row opens the NOTAM's own full text, escaped; the issues count it once;
 *                a sub-group counts NOTAMs, not rows; two NOTAMs with the same text stay two (D43)
 *   F158-APP-07  the alert: a worsening edit opens every row of the cause NOTAM, and only those
 *   F158-APP-08  NOTES, Descent and the copied text agree with the card (the sort by source, X-Q3)
 *   F158-APP-09  record section 1a: _d67bRows() gives no fallback row to a NOTAM that has a row (compared by its
 *                key); a NOTAM without a row still gets one; on the fixtures 19 fallback rows, none for a NOTAM with a row
 *   F158-APP-10  the fixtures: field 10a read on every package (counts only)
 *
 * SYNTHETIC: every flight, airport (ZZF_, the fk-synth codes), NOTAM number, navaid ident and text here is invented.
 * Fixtures are read through the app's import path and reported as counts only. A missing fixtures checkout fails,
 * never skips. All times are UTC.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const { loadApp } = require('../harness');
const { unNb } = require('../lib/s3-main');   // S3 PR 1: the .raw-nb marks of a printed text (not text)
const { fakePdfjs, peek, readManifest, requireFixtures, importFixture } = require('../lib/app-path');
const S5 = require('../lib/fk-synth');

const run   = (app, code) => vm.runInContext(code, app.sandbox);
const plain = x => JSON.parse(JSON.stringify(x));
const strip = s => String(s).replace(/<[^>]+>/g, '');
const esc   = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// ══ The pasted flight: ZZFA → ZZFB, alternate ZZFC; OUT 0900Z, DEST ETA 1430Z, 09 MAR 26; field 10a as given ══
const EQ_G    = 'SDE1E2E3FGHIJ3J5M1P2RWXYZ';   // G filed
const EQ_NO_G = 'SDE1E2E3FHIJ3J5M1P2RWXYZ';    // the same codes, G taken out
const OFP = eq => `SYNTHETIC TEST INPUT - INVENTED TEXT, NOT A REAL OFP - NO REAL FLIGHT, CREW OR AIRPORT DATA

TST0158/09MAR/ZZFA-ZZFB/N000ZZ
OPERATIONAL FLIGHT PLAN RLS 01 09MAR26 08:00
TST0158/09 ZZFA - ZZFB 09 MAR 26 N000ZZ
COST INDEX 020 Revision: 1.0
B747-400F / CF6-80C2-B1F / KG / IFR / FF +4.0
PROGS 090800 Release Valid Until 2300Z 09MAR26
ORIG ZZFA/ZFA ALPHA INTL N40000W080000 0900Z
DEST ZZFB/ZFB BRAVO INTL N41000W081000 1430Z
PALT ZZFC/ZFC CHARLIE N42000W082000 1500Z
FUFI: 00000000-0000-0000-0000-000000000000 PAGE 1/2

TST0158/09MAR/ZZFA-ZZFB/N000ZZ
OPERATIONAL FLIGHT PLAN RLS 01 09MAR26 08:00
TIME FUEL
(FPL-TST0158-IS
${eq === null ? '' : `-B744/H-${eq}/LB1D1\n`}-ZZFA0900
-N0481F320 DCT AAAAA DCT BBBBB
-ZZFB0530 ZZFC
-PBN/A1B1 DOF/260309 REG/N000ZZ SEL/ABCD RMK/TCAS II EQUIPPED)
FUFI: 00000000-0000-0000-0000-000000000000 PAGE 2/2
`;
// Paste, then Import Text (the import screen's #manualText box; every other element as it was).
function pasted(eq = EQ_G, opts) {
  const app = loadApp(opts);
  const doc = app.sandbox.document;
  app.sandbox.document = new Proxy(doc, { get: (t, p) => (p === 'getElementById' ? (id => (id === 'manualText' ? { value: OFP(eq) } : t.getElementById(id))) : t[p]) });
  try { app.importManual(); } finally { app.sandbox.document = doc; }
  return app;
}
// A NOTAM as the crew pastes it into the airport's NOTAM box (in effect all day of the flight).
const nt = (icao, id, body, from = '09MAR0000', to = '10MAR2359') => `- ${icao} ${id} ${from}-${to}\n${body}\n`;
const paste = (app, icao, text) => run(app, `updateApt(${JSON.stringify(icao)}, 'notams', ${JSON.stringify(text)})`);

// What the crew reads for one airport.
function status(app, icao) {
  const a = app.getAllAirports().find(x => x.icao === icao);
  const d = peek(app, 'airportData')[icao] || { notams: '', weather: '' };
  return app.evalAirport(icao, a.eta, d.notams, d.weather, a.wxWindow, a.role, app.S.acftType);
}
// The airport's status as its card draws it (dot and word, F-157 _aptCardStatus) and as NOTES counts it.
const word = (app, icao) => plain(run(app, `(() => { const a = getAllAirports().find(x => x.icao === ${JSON.stringify(icao)});
  const d = airportData[a.icao] || { notams: '', weather: '' };
  return _aptCardStatus(evalAirport(a.icao, a.eta, d.notams, d.weather, a.wxWindow, a.role, S.acftType), evalCurfew(a.icao, a.eta, a.role).color); })()`)).sl;
// The card's rows, in drawn order: { g: group label } | { sub: sub-group label } | { row, lvl } | { text, open }.
function card(app, icao) {
  const h = app.renderAptIssues(status(app, icao));
  const out = [];
  const re = /<span class="notam-group-label">([^<]*)<\/span>|<span class="notam-dot (r|y)"><\/span><span class="notam-item-label"( style="font-weight:600")?>([^<]*)<\/span>|<pre class="notam-raw-text"( hidden)?>([\s\S]*?)<\/pre>/g;
  for (const m of h.replace(/<wbr>/g, '').matchAll(re)) {   // S2-F44: the break points in row labels are not text
    if (m[1] !== undefined) out.push({ g: m[1] });
    else if (m[4] !== undefined) out.push(m[3] ? { sub: m[4] } : { row: m[4], lvl: m[2] === 'r' ? 'red' : 'yellow' });
    else out.push({ text: m[6], open: !m[5] });
  }
  return { html: h, items: out, groups: out.filter(x => x.g).map(x => x.g), rows: out.filter(x => x.row).map(x => `${x.lvl} ${x.row}`),
           subs: out.filter(x => x.sub).map(x => x.sub), texts: out.filter(x => x.text !== undefined) };
}
// The rows under one group label (up to the next group).
function under(c, g) {
  const k = c.items.findIndex(x => x.g === g);
  if (k < 0) return null;
  const rest = c.items.slice(k + 1), end = rest.findIndex(x => x.g);
  return (end < 0 ? rest : rest.slice(0, end)).filter(x => x.row).map(x => `${x.lvl} ${x.row}`);
}
const flight = (notams, { eq = EQ_G, icao = 'ZZFB' } = {}) => { const app = pasted(eq); paste(app, icao, notams); return app; };

// ══ F158-APP-01 · points 1 to 7 ═══════════════════════════════════════════════════════════════════════════
test('F158-APP-01 point 1: every runway the NOTAM acts on has its own line; one NOTAM, one issue; negative: a runway reported in service has none', () => {
  const app = flight(nt('ZZFB', 'A0101/26', 'RWY 6L AND RWY 6R PAPI U/S'));
  const c = card(app, 'ZZFB');
  assert.deepEqual(c.groups, ['RWY 06L', 'RWY 06R']);
  assert.deepEqual(under(c, 'RWY 06L'), ['yellow PAPI/VASI U/S RWY 06L']);
  assert.deepEqual(under(c, 'RWY 06R'), ['yellow PAPI/VASI U/S RWY 06R']);
  assert.equal(status(app, 'ZZFB').issues.filter(i => i.notam).length, 1, 'one NOTAM, one issue');
  assert.equal(word(app, 'ZZFB'), 'REVIEW', 'the airport\'s status: yellow');
  const neg = card(flight(nt('ZZFB', 'A0102/26', 'PAPI RWY 14 U/S. RWY 32 PAPI IN SERVICE.')), 'ZZFB');
  assert.deepEqual(neg.groups, ['RWY 14'], 'negative: RWY 32 in service has no line');
});

test('F158-APP-01 point 2: takeoff climb figures per runway; a note alone is an OBSTACLE NOTE; negative: a figure is never borrowed', () => {
  const app = flight(nt('ZZFA', 'A0111/26', 'TAKEOFF MINIMUMS: RWY 4L, 4R MINIMUM CLIMB OF 321 FT PER NM. RWY 8: 487FT/NM.'), { icao: 'ZZFA' });
  const c = card(app, 'ZZFA');
  assert.deepEqual(c.groups, ['RWY 04L', 'RWY 04R', 'RWY 08']);
  assert.deepEqual([under(c, 'RWY 04L'), under(c, 'RWY 04R'), under(c, 'RWY 08')].map(r => r.map(x => x.replace(/^\w+ /, ''))),
    [['TKOF MIN RWY 04L 321FT/NM'], ['TKOF MIN RWY 04R 321FT/NM'], ['TKOF MIN RWY 08 487FT/NM']]);
  const note = card(flight(nt('ZZFA', 'A0112/26', 'TAKEOFF MINIMUMS. RWY 08 OBSTACLE NOTE ONLY. RWY 26 MINIMUM CLIMB OF 432FT PER NM OR 512 FT PER NM.'), { icao: 'ZZFA' }), 'ZZFA');
  assert.deepEqual(under(note, 'RWY 08').map(x => x.replace(/^\w+ /, '')), ['TKOF MIN RWY 08 — OBSTACLE NOTE'], 'the approved label');
  assert.deepEqual(under(note, 'RWY 26').map(x => x.replace(/^\w+ /, '')), ['TKOF MIN RWY 26 432FT/NM OR 512FT/NM']);
  const std = card(flight(nt('ZZFA', 'A0113/26', 'TAKEOFF MINIMUMS RWY 08 STANDARD. RWY 26 344 FT PER NM'), { icao: 'ZZFA' }), 'ZZFA');
  assert.ok(!(under(std, 'RWY 08') || []).join().includes('344'), 'negative: RWY 08 does not borrow the figure of RWY 26');
});

test('F158-APP-01 point 3: a navaid outage gets its own "[IDENT] <type> U/S" line under General; negative: an approach outage alone gets none', () => {
  const c = card(flight(nt('ZZFB', 'A0121/26', 'IAP VOR/DME RWY 22 AMDT 1. ZQX NDB U/S. QXW VOR OUT OF SERVICE.')), 'ZZFB');
  assert.deepEqual(c.groups, ['RWY 22', 'General NOTAMs']);
  assert.deepEqual(under(c, 'General NOTAMs').map(x => x.replace(/^\w+ /, '')), ['QXW VOR U/S', 'ZQX NDB U/S'], 'the approved label, one line each');
  const neg = card(flight(nt('ZZFB', 'A0122/26', 'VOR RWY 22 APCH U/S')), 'ZZFB');
  assert.ok(!neg.groups.includes('General NOTAMs') && !neg.rows.some(r => /VOR U\/S$/.test(r)), 'negative: no navaid line');
});

test('F158-APP-01 point 5: a runway named only as a place gets no line; negative: the runway that does close keeps its line', () => {
  const app = flight(nt('ZZFB', 'A0131/26', 'TWY Z BTN RWY 02 AND RWY 20 CLSD'));
  const c = card(app, 'ZZFB');
  assert.deepEqual(c.groups, ['Taxiway NOTAMs'], 'no runway group');
  assert.equal(word(app, 'ZZFB'), 'REVIEW');
  const neg = card(flight(nt('ZZFB', 'A0132/26', 'RWY 14 OPEN. RWY 32 CLSD')), 'ZZFB');
  assert.deepEqual(neg.groups, ['RWY 32'], 'RWY 14 (open) has no line; RWY 32 (closed) has');
});

test('F158-APP-01 point 6 (rule 6): closures of several runways and of all runways are red, with "EXC, CHECK NOTAM" when excepted; negative: runway lights closed and a taxiway closure are not', () => {
  const app = flight(nt('ZZFB', 'A0141/26', 'RWY 02/20 AND 03L/21R CLSD EXC EMERG'));
  const c = card(app, 'ZZFB');
  assert.deepEqual(c.groups, ['RWY 02', 'RWY 03L', 'RWY 20', 'RWY 21R']);
  for (const r of ['02', '03L', '20', '21R']) assert.deepEqual(under(c, `RWY ${r}`), [`red RWY ${r} CLSD — EXC, CHECK NOTAM`], `RWY ${r}: red, the approved label`);
  assert.equal(word(app, 'ZZFB'), 'ALERT');
  const all = flight(nt('ZZFB', 'A0142/26', 'ALL RWYS CLSD EXC RESCUE'));
  assert.deepEqual(card(all, 'ZZFB').rows, ['red ALL RWYS CLSD — EXC, CHECK NOTAM'], 'all runways: red, the approved label');
  assert.equal(word(all, 'ZZFB'), 'ALERT');
  const plainPair = card(flight(nt('ZZFB', 'A0143/26', 'RWY 02/20 CLSD')), 'ZZFB');
  assert.deepEqual(plainPair.rows, ['red RWY 02 CLSD', 'red RWY 20 CLSD'], 'no exception: no suffix');
  // negative
  const lights = flight(nt('ZZFB', 'A0144/26', 'RWY 14 LIGHTS CLSD'));
  assert.ok(!card(lights, 'ZZFB').rows.some(r => /^red RWY \d+ CLSD/.test(r)), 'negative: runway lights closed is no runway closure');
  const twy = flight(nt('ZZFB', 'A0145/26', 'TWY Z BTN RWY 11 AND RWY 29 CLSD'));
  assert.notEqual(word(twy, 'ZZFB'), 'ALERT', 'negative: a taxiway closure between runways is not red');
});

test('F158-APP-01 point 7 (rule 6): closed taxiways are yellow under Taxiways; negative: braking action poor stays red', () => {
  const app = flight(nt('ZZFB', 'A0151/26', 'TWY J, Q AND Z CLSD'));
  const c = card(app, 'ZZFB');
  assert.deepEqual(c.groups, ['Taxiway NOTAMs']);
  assert.deepEqual(under(c, 'Taxiway NOTAMs'), ['yellow TWY J,Q,Z CLSD']);
  assert.equal(word(app, 'ZZFB'), 'REVIEW', 'the airport\'s status: yellow');
  for (const icao of ['ZZFA', 'ZZFC']) {   // every role
    const other = flight(nt(icao, 'A0152/26', 'TWY J CLSD'), { icao });
    assert.equal(word(other, icao), 'REVIEW', `${icao}: yellow`);
  }
  const neg = flight(nt('ZZFB', 'A0153/26', 'TWY J BRAKING ACTION POOR'));
  assert.equal(word(neg, 'ZZFB'), 'ALERT', 'negative: braking action poor is red');
});

// ══ F158-APP-02 · point 8, field 10a ══════════════════════════════════════════════════════════════════════
const GPS = nt('ZZFB', 'A0161/26', 'IAP ILS RWY 03, LOC RWY 21 AMDT 2. PROC NA EXCEPT WITH SUITABLE RNAV WITH GPS.');
const gpsRows = app => card(app, 'ZZFB').rows;
test('F158-APP-02 point 8 (rule 6): G filed is yellow; G taken out of field 10a is red with the reason; field 10a unreadable or not there is yellow', () => {
  const filed = flight(GPS, { eq: EQ_G });
  assert.equal(filed.S.gpsFiled, true, 'G read from field 10a');
  assert.deepEqual(gpsRows(filed), ['yellow ILS RWY 03 — RNAV WITH GPS REQUIRED', 'yellow LOC RWY 21 — RNAV WITH GPS REQUIRED']);
  assert.equal(word(filed, 'ZZFB'), 'REVIEW');
  const absent = flight(GPS, { eq: EQ_NO_G });
  assert.equal(absent.S.gpsFiled, false, 'field 10a read, G not in it');
  assert.deepEqual(gpsRows(absent), ['red ILS RWY 03 — NA, GPS NOT FILED', 'red LOC RWY 21 — NA, GPS NOT FILED']);
  assert.equal(word(absent, 'ZZFB'), 'ALERT');
  for (const [what, eq] of [['unreadable', 'S??'], ['empty', ''], ['no field 10a line', null]]) {
    const unk = flight(GPS, { eq });
    assert.equal('gpsFiled' in unk.S, false, `${what}: nothing passed`);
    assert.deepEqual(gpsRows(unk), ['yellow ILS RWY 03 — RNAV WITH GPS REQUIRED', 'yellow LOC RWY 21 — RNAV WITH GPS REQUIRED'], `${what}: yellow`);
  }
  // A NOTAM without the exception is not changed by field 10a.
  const other = nt('ZZFB', 'A0162/26', 'RWY 6L AND RWY 6R PAPI U/S');
  assert.deepEqual(card(flight(other, { eq: EQ_G }), 'ZZFB').rows, card(flight(other, { eq: EQ_NO_G }), 'ZZFB').rows, 'negative: another NOTAM, the same lines');
});

test('F158-APP-02 point 8: whole codes only: G stands alone; a G in no code, or the equipment field lost, is not "G filed"', () => {
  const read = eq => pasted(eq).S.gpsFiled;
  assert.equal(read('G'), true, 'G alone');
  assert.equal(read('SDGR'), true, 'G among one-letter codes');
  assert.equal(read('E1E2E3J5M1P2'), false, 'no G: E, J, M and P codes with digits');
  assert.equal(read('G1'), false, 'G1 is another code, not G');
  assert.equal(read('E3J5'), false);
  // the parser's other output does not change with field 10a (rule 15 / D88: the OFP parsers' output is the same)
  const a = pasted(EQ_G).S, b = pasted(EQ_NO_G).S;
  const drop = s => Object.fromEntries(Object.entries(plain(s)).filter(([k]) => !['gpsFiled', 'rawOFP', 'ofpFindings', 'ofpAlerts', 'id', 'importedAt'].includes(k)));
  assert.deepEqual(drop(a), drop(b), 'only gpsFiled differs');
});

// ══ F158-APP-03 · a saved flight ══════════════════════════════════════════════════════════════════════════
test('F158-APP-03 point 8: a saved flight without the value opens as before and shows yellow; one saved with G absent opens red', () => {
  const absent = flight(GPS, { eq: EQ_NO_G });
  absent.saveFlight();
  const saved = JSON.parse(absent.sandbox.localStorage.getItem('rp_flights'));
  assert.equal(saved[0].state.gpsFiled, false, 'saved with the flight');
  const reopen = flights => { const b = loadApp({ storageData: { rp_flights: JSON.stringify(flights) } }); b.loadFlight(b.getFlights()[0]); return b; };
  const kept = reopen(saved);
  assert.equal(kept.S.gpsFiled, false);
  assert.deepEqual(gpsRows(kept), ['red ILS RWY 03 — NA, GPS NOT FILED', 'red LOC RWY 21 — NA, GPS NOT FILED'], 'as saved');
  const old = JSON.parse(JSON.stringify(saved)); delete old[0].state.gpsFiled;   // saved before F-158 PR 2
  const before = reopen(old);
  assert.equal('gpsFiled' in before.S, false);
  assert.deepEqual(gpsRows(before), ['yellow ILS RWY 03 — RNAV WITH GPS REQUIRED', 'yellow LOC RWY 21 — RNAV WITH GPS REQUIRED'], 'yellow');
  // a flight opened after one with the value does not inherit it
  const next = reopen(saved); next.loadFlight(JSON.parse(JSON.stringify(old[0])));
  assert.equal('gpsFiled' in next.S, false, 'the reset clears it');
});

// ══ F158-APP-04 · a revised OFP ═══════════════════════════════════════════════════════════════════════════
const FIXED  = Date.UTC(2026, 9, 30, 0, 0, 0);   // the harness clock
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
const bytes  = tag => { const u = Buffer.from('PBREV:' + tag, 'ascii'); const ab = new ArrayBuffer(u.length); new Uint8Array(ab).set(u); return ab; };
// An app with a stored-PDF stand-in and its timers held (as test/unit/ofp-revision.test.js).
function pdfApp() {
  const store = new Map(), later = fn => setImmediate(fn);
  const db = { transaction() { const tx = { objectStore: () => ({
    put(buf, key) { store.set(key, buf); later(() => tx.oncomplete && tx.oncomplete()); },
    get(key) { const req = {}; later(() => { req.result = store.has(key) ? store.get(key) : undefined; req.onsuccess && req.onsuccess(); }); return req; },
    delete(key) { store.delete(key); } }) }; return tx; } };
  let tick = 0;
  class TickDate extends Date { constructor(...a) { if (a.length) super(...a); else super(FIXED); } static now() { return FIXED + (++tick); } }
  const timers = [];
  const extra = { Date: TickDate, loadPdfJs: async () => {},
    indexedDB: { open() { const req = {}; later(() => req.onsuccess && req.onsuccess({ target: { result: db } })); return req; } },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; } };
  const create = vm.createContext;
  vm.createContext = (sb, ...rest) => { Object.assign(sb, extra); return create.call(vm, sb, ...rest); };
  try { return { app: loadApp(), timers }; } finally { vm.createContext = create; }
}
// The fk-synth package (KAAA → KBBB, alternate KCCC) with field 10a and the revision as given.
const pkg = (eq, rev) => ({ pages: S5.input(S5.release()).pages.map(p => ({ n: p.page, width: p.width, height: p.height,
  items: p.items.map(({ str, x, y, w, h, font }) => ({ str: str.replace(EQ_G, eq).replace('Revision: 1.0', `Revision: ${rev}`), x, y, w, h, font })) })) });
const PKG_GPS = nt('KBBB', 'A0171/26', 'IAP ILS RWY 03, LOC RWY 21 AMDT 2. PROC NA EXCEPT WITH SUITABLE RNAV WITH GPS.', '08MAR0000', '09MAR2359');
test('F158-APP-04 point 8: after a revised OFP the line follows the new field 10a (G taken out: red; G put back: yellow)', async () => {
  const env = pdfApp();
  env.app.sandbox.pdfjsLib = fakePdfjs(pkg(EQ_G, '1.0'));
  await env.app.processPDF({ name: 'a.pdf', arrayBuffer: async () => bytes('a') });
  env.timers.filter(x => x.ms === 400).forEach(t => t.fn()); await settle();
  assert.equal(env.app.S.gpsFiled, true, 'premise: imported with G');
  paste(env.app, 'KBBB', PKG_GPS);
  assert.deepEqual(card(env.app, 'KBBB').rows, ['yellow ILS RWY 03 — RNAV WITH GPS REQUIRED', 'yellow LOC RWY 21 — RNAV WITH GPS REQUIRED']);
  for (const [eq, rev, gps, lvl, words] of [[EQ_NO_G, '2.0', false, 'red', 'NA, GPS NOT FILED'], [EQ_G, '3.0', true, 'yellow', 'RNAV WITH GPS REQUIRED']]) {
    env.app.sandbox.pdfjsLib = fakePdfjs(pkg(eq, rev));
    const r = await env.app.processRevisedPDF({ name: `r${rev}.pdf`, arrayBuffer: async () => bytes(rev) }); await settle();
    assert.equal(plain(r).ok, true, `revision ${rev} loaded`);
    assert.equal(env.app.S.gpsFiled, gps, `revision ${rev}: field 10a of the new OFP`);
    paste(env.app, 'KBBB', PKG_GPS);   // a revision replaces the crew's pasted boxes (as on main); pasted again
    assert.deepEqual(card(env.app, 'KBBB').rows, [`${lvl} ILS RWY 03 — ${words}`, `${lvl} LOC RWY 21 — ${words}`], `revision ${rev}`);
  }
});

// ══ F158-APP-05 · both callers ════════════════════════════════════════════════════════════════════════════
test('F158-APP-05 point 8: the card (evalAirport) and the alert compare (_aptNotamEval) pass the same value', () => {
  for (const [eq, lvl] of [[EQ_G, 'yellow'], [EQ_NO_G, 'red'], ['S??', 'yellow']]) {
    const app = flight(GPS, { eq });
    const snap = plain(run(app, '_aptAlertSnap()')).ZZFB;
    assert.equal(snap.notam, lvl, `${eq}: the alert compare`);
    assert.equal(status(app, 'ZZFB').color, lvl, `${eq}: the card`);
    assert.deepEqual(Object.values(snap.notamIds), [lvl], `${eq}: the NOTAM's own level in the compare`);
  }
  // the call text in both places (TC-151-021 asserts the evalAirport call; this one the alert compare's)
  const src = run(pasted(), '_aptNotamEval.toString()');
  assert.match(src, /AircraftProfile\.getWingspan,\s*_notamGpsFiled\(\)\)/);
});

// ══ F158-APP-06 · one NOTAM, several rows ═════════════════════════════════════════════════════════════════
test('F158-APP-06 point 4: every row opens the NOTAM\'s own full text, escaped; counted once; a sub-group counts NOTAMs; two IDs with the same text stay two', () => {
  const body = 'RWY 6L AND RWY 6R PAPI U/S <WIP> & "Q"';
  const raw = nt('ZZFB', 'A0181/26', body);
  const app = flight(raw);
  const c = card(app, 'ZZFB');
  assert.deepEqual(c.groups, ['RWY 06L', 'RWY 06R']);
  assert.equal(c.texts.length, 2, 'a text under each row');
  // S3 PR 1 (D-TBD-3-1): the text with its .raw-nb marks (U/S on one line); the text itself is the NOTAM's, escaped
  for (const t of c.texts) assert.equal(unNb(t.text), esc(raw.trim()), 'the NOTAM\'s own full text, escaped');
  for (const t of c.texts) assert.ok(t.text.includes('<span class="raw-nb">U/S</span>'), 'U/S kept on one line');
  assert.ok(!/<WIP>/.test(c.html), 'no markup from the NOTAM');
  assert.equal(status(app, 'ZZFB').issues.filter(i => i.notam).length, 1, 'one NOTAM: one issue');
  // a sub-group: one NOTAM with two approach rows under one runway is (1); two NOTAMs are (2)
  const one = card(flight(nt('ZZFB', 'A0182/26', 'IAP ILS AND RNAV RWY 14 AMDT 1')), 'ZZFB');
  assert.deepEqual(under(one, 'RWY 14'), ['yellow ILS RWY 14 PROC CHANGE', 'yellow RNAV RWY 14 PROC CHANGE'], 'premise: two rows');
  assert.deepEqual(one.subs, ['Approach / Navaid (1)'], 'one NOTAM');
  const two = card(flight(nt('ZZFB', 'A0183/26', 'RWY 14 PAPI U/S') + nt('ZZFB', 'A0184/26', 'RWY 14 REIL U/S')), 'ZZFB');
  assert.deepEqual(two.subs, ['Runway Lighting (2)'], 'two NOTAMs');
  // D43: two IDs, the same text: two issues, two rows under each runway, each its own text
  const twin = flight(nt('ZZFB', 'A0185/26', 'RWY 02/20 CLSD') + nt('ZZFB', 'A0186/26', 'RWY 02/20 CLSD'));
  const tc = card(twin, 'ZZFB');
  assert.equal(status(twin, 'ZZFB').issues.filter(i => i.notam).length, 2);
  assert.deepEqual(tc.subs, ['Closed (2)', 'Closed (2)']);
  assert.deepEqual(tc.texts.map(t => (t.text.match(/A018[56]\/26/) || [])[0]), ['A0185/26', 'A0186/26', 'A0185/26', 'A0186/26']);
  // the same NOTAM pasted twice: counted once
  const dup = flight(raw + raw);
  assert.equal(status(dup, 'ZZFB').issues.filter(i => i.notam).length, 1, 'one ID twice: once');
  assert.equal(card(dup, 'ZZFB').texts.length, 2);
});

// ══ F158-APP-07 · the alert ═══════════════════════════════════════════════════════════════════════════════
test('F158-APP-07 the alert: a worsening edit opens every row of the cause NOTAM, and only those', () => {
  // in effect 1600Z-1700Z: not at the imported ETA (1430Z), in effect after OUT 0900 → 1100 (ETA 1630Z)
  const app = flight(nt('ZZFB', 'A0191/26', 'RWY 02/20 CLSD', '09MAR1600', '09MAR1700') + nt('ZZFB', 'A0192/26', 'RWY 02/20 PAPI U/S'));
  assert.deepEqual(card(app, 'ZZFB').rows, ['yellow PAPI/VASI U/S RWY 02', 'yellow PAPI/VASI U/S RWY 20'], 'premise: the closure not in effect');
  const doc = app.sandbox.document, input = { value: '1100', maxLength: 0, focus() {}, select() {}, addEventListener() {} };
  app.sandbox.document = new Proxy(doc, { get: (t, p) => (p === 'getElementById' ? (id => (id === 'editInput' ? input : t.getElementById(id))) : t[p]) });
  try { run(app, "_editField = 'outZ'"); app.confirmEdit(); } finally { app.sandbox.document = doc; }
  assert.equal(run(app, "_aptAlerts.has('ZZFB')"), true, 'premise: the alert');
  const cause = plain(run(app, "_aptAlertCause.get('ZZFB')")).shown;
  assert.deepEqual(cause.keys, [run(app, `_aptNotamKey(${JSON.stringify(nt('ZZFB', 'A0191/26', 'RWY 02/20 CLSD', '09MAR1600', '09MAR1700'))})`)], 'the closure is the cause, once');
  const c = card(app, 'ZZFB');
  const h = run(app, `(() => { const a = getAllAirports().find(x => x.icao === 'ZZFB'), d = airportData.ZZFB;
    const st = evalAirport(a.icao, a.eta, d.notams, d.weather, a.wxWindow, a.role, S.acftType);
    return renderAptIssues(st, _aptAlertView(a, d, st)); })()`);   // as buildAirportCards() and refreshAptCard() draw it
  const open = [...h.matchAll(/<pre class="notam-raw-text">([\s\S]*?)<\/pre>/g)].map(m => (m[1].match(/A019[12]\/26/) || [])[0]);
  assert.deepEqual(open, ['A0191/26', 'A0191/26'], 'both rows of the closure open (RWY 02 and RWY 20); the PAPI rows closed');
  assert.ok(c.rows.includes('red RWY 02 CLSD') && c.rows.includes('red RWY 20 CLSD'));
});

// ══ F158-APP-08 · NOTES, Descent, copy ════════════════════════════════════════════════════════════════════
// The NOTAM / WX words beside the airport, as NOTES and Descent draw them (their colour).
const words = (h, icao) => {
  const k = h.indexOf(`>${icao}</span>`); if (k < 0) return null;
  const seg = h.slice(k, (h.indexOf('apt-dot', k + 1) + 1 || h.length + 1) - 1 + 400);
  return [...seg.matchAll(/color:var\(--sys-(red|yellow)\);font-weight:600;font-size:var\(--type-status\)">(NOTAM|WX|CURFEW)</g)].map(m => `${m[1]} ${m[2]}`);
};
test('F158-APP-08 NOTES, Descent and the copied text agree with the card: a NOTAM line is a NOTAM (X-Q3); negative: the weather stays WX', () => {
  for (const [eq, lvl] of [[EQ_G, 'yellow'], [EQ_NO_G, 'red']]) {
    const app = flight(GPS + nt('ZZFB', 'A0201/26', 'RWY 6L AND RWY 6R LGTS U/S'), { eq });
    assert.equal(status(app, 'ZZFB').issues.filter(i => i.notam && /— (RNAV WITH GPS REQUIRED|NA, GPS NOT FILED)/.test(i.text)).length, 1, 'premise');
    assert.deepEqual(words(app.renderNotesSection(), 'ZZFB'), [`${lvl} NOTAM`], `NOTES: NOTAM ${lvl}, no WX (${eq})`);
    app.S.descentAirport = 'ZZFB';
    assert.deepEqual(words(run(app, 'renderDescentAirportSummary()'), 'ZZFB') || words(run(app, 'renderDescentAirportSummary()').replace(/>ZZFB</, '>ZZFB</span><'), 'ZZFB'), [`${lvl} NOTAM`], `Descent: NOTAM ${lvl}`);
    for (const i of status(app, 'ZZFB').issues.filter(i => i.notam)) assert.equal(run(app, '_issueCategory')(i), 'NOTAM');
  }
  // negative: weather is still WX, a curfew line still CURFEW
  const wx = flight('');
  run(wx, "updateApt('ZZFB', 'weather', 'TAF ZZFB 090600Z 0906/1012 27010KT 9999 SCT030\\nTEMPO 0912/0918 0800 FG BKN002\\n')");
  const wxIssues = status(wx, 'ZZFB').issues.filter(i => i.level === 'red' || i.level === 'yellow');
  assert.ok(wxIssues.length > 0 && wxIssues.every(i => !i.notam && run(wx, '_issueCategory')(i) === 'WX'), 'the weather lines: WX');
  assert.ok(words(wx.renderNotesSection(), 'ZZFB').some(w => / WX$/.test(w)) && !words(wx.renderNotesSection(), 'ZZFB').some(w => / NOTAM$/.test(w)));
  assert.equal(run(wx, "_issueCategory({ level: 'yellow', text: 'CURFEW 2300-0600' })"), 'CURFEW');
  // the copied text holds no NOTAM result: the same with G filed and G absent, and with no NOTAMs
  const copy = app => run(app, 'composeShareText()');
  assert.equal(copy(flight(GPS, { eq: EQ_G })), copy(flight(GPS, { eq: EQ_NO_G })));
  assert.equal(copy(flight(GPS, { eq: EQ_G })), copy(flight('', { eq: EQ_G })));
});

// ══ F158-APP-09 · _d67bRows (record section 1a) ═══════════════════════════════════════════════════════════
test('F158-APP-09 _d67bRows: an obstacle NOTAM with runway rows gets no fallback row (compared by its key); negative: one without a row gets one', () => {
  const app = flight(nt('ZZFA', 'A0211/26', 'TAKEOFF MINIMUMS RWY 08 310 FT PER NM. TAKEOFF OBSTACLE NOTES: RWY 26 TREES.'), { icao: 'ZZFA' });
  const r = run(app, `(() => { const a = getAllAirports().find(x => x.icao === 'ZZFA'); return evalNotams(_splitNotams(airportData.ZZFA.notams), 'orig', pZM(a.eta), null, window._flightDateISO, pZM(a.eta), AircraftProfile.getWingspan, _notamGpsFiled()); })()`);
  assert.ok(r.rwyGroups.size >= 2 && [...r.rwyGroups.values()].every(g => g.items.every(i => i !== r.issues[0])), 'premise: the rows are their own objects, not the issue');
  const rows = plain(app._d67bRows(r));
  assert.deepEqual([rows.sid.length, rows.star.length, rows.general.length], [0, 0, 0], 'no fallback row beside its runway rows');
  // the premise: an obstacle NOTAM, which a comparison by object (keys taken away) gives a fallback SID row
  for (const g of r.rwyGroups.values()) g.items.forEach(i => { delete i.notamKey; });
  r.issues.forEach(i => { delete i.notamKey; });
  assert.equal(plain(app._d67bRows(r)).sid.length, 1, 'premise: compared by object, a duplicate under SIDs');
  // negative: an obstacle NOTAM the module gives no row keeps its fallback row
  const lone = flight(nt('ZZFA', 'A0212/26', 'CRANE 250FT AGL ERECTED WI 1NM OF ARP. RWY 08 DEP AFFECTED SEE TKOF MINIMA'), { icao: 'ZZFA' });
  const lr = run(lone, `(() => { const a = getAllAirports().find(x => x.icao === 'ZZFA'); return evalNotams(_splitNotams(airportData.ZZFA.notams), 'orig', pZM(a.eta), null, window._flightDateISO, pZM(a.eta), AircraftProfile.getWingspan, _notamGpsFiled()); })()`);
  const lrows = plain(lone._d67bRows(lr));
  assert.deepEqual([lrows.sid.length, lrows.star.length, lrows.general.length], [1, 0, 0], 'one fallback row, under SIDs');
});

const FX = () => requireFixtures();
test('F158-APP-09 _d67bRows on the fixtures: 19 fallback rows, none for a NOTAM that has a row (scoping record 1a: 356 duplicates without the key)', async () => {
  const dir = FX();
  const { evalArgsFor, callEvalNotams } = require('../lib/v0-snapshots');
  let fallback = 0, dupe = 0, byIdentity = 0;   // byIdentity: the rows more that a comparison by object would give
  for (const fx of readManifest(dir).fixtures) {
    const imp = await importFixture(fx, dir);
    for (const apt of imp.app.getAllAirports()) {
      const a = evalArgsFor(imp, apt); if (!a) continue;
      const r = callEvalNotams(imp.app, a);
      const keyed = new Set([...(r.sidIssues || []), ...(r.starIssues || [])].map(i => i.notamKey));
      for (const g of r.rwyGroups.values()) g.items.forEach(i => keyed.add(i.notamKey));
      const rows = imp.app._d67bRows(r), all = [...rows.sid, ...rows.star, ...rows.general];
      fallback += all.length;
      dupe += all.filter(i => keyed.has(i.notamKey)).length;
      // the comparison as it was before F-158 PR 2 (by object): the same result with every key taken away
      for (const g of r.rwyGroups.values()) g.items.forEach(i => { delete i.notamKey; });
      [...(r.sidIssues || []), ...(r.starIssues || []), ...r.issues].forEach(i => { delete i.notamKey; });
      const old = imp.app._d67bRows(r);
      byIdentity += old.sid.length + old.star.length + old.general.length - all.length;
    }
  }
  assert.equal(dupe, 0, 'no fallback row for a NOTAM that has a row');
  assert.equal(fallback, 19, 'the fallback rows the scoping record predicts');
  assert.equal(byIdentity, 356, 'compared by object, as before: the 356 duplicate rows of section 1a');
});

// ══ F158-APP-10 · the fixtures, field 10a ═════════════════════════════════════════════════════════════════
test('F158-APP-10 field 10a on the fixtures: read on every package, G filed on each (counts only)', async () => {
  const dir = FX();
  const seen = { true: 0, false: 0, none: 0 };
  for (const fx of readManifest(dir).fixtures) {
    const imp = await importFixture(fx, dir);
    seen['gpsFiled' in imp.S ? String(imp.S.gpsFiled) : 'none']++;
  }
  assert.deepEqual(seen, { true: readManifest(dir).fixtures.length, false: 0, none: 0 });
});
