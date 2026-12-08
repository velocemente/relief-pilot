'use strict';
/**
 * TC-188 — Sprint 1b PR-2 (integration of ofp-flightkeys v1.2.0; D90, rule 14; D-TBD-1b-1; E-11 = A; E-12 conditions
 * 1 and 2; Q15 – Q20). The app's PDF reader writes the image flag, and a FlightKeys flight's OFP viewer shows the
 * ten generated bookmark pills (OFP · NOTAMS · WX · NAT · WX Charts · TLR · VA · Jepp · INTAMS · SIGMET), built from
 * the parser's sections[] and volcanicAsh, never from the PDF outline. NavBlue keeps its outline pills unchanged.
 *
 * Reader (E-12 condition 1; the app = the extractor is TC-174-013):
 *   TC-188-001  SYNTHETIC: a text-free image page → hasImage true; a text-free page without an image → no key; a page
 *               with text never gets one (its operator list is not even read), even when it paints an image
 *   TC-188-002  SYNTHETIC: the operator list of one page cannot be read → that page has no flag, the next image page
 *               still has it; the import goes on (parsed, flight screen, no error toast)
 *   TC-188-003  SYNTHETIC: the same failure on the re-read of a saved flight (_ofpRederive) → no "missing" state,
 *               the flag on the readable pages
 *
 * Synthetic packages are labelled SYNTHETIC (test/lib/fk-synth.js, invented identifiers). Fixture tests assert labels,
 * page numbers and fractions only; no crew name, employee number or fixture text is printed or asserted.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const { loadApp } = require('../harness');
const { importItems, fakePdfjs, peek } = require('../lib/app-path');
const S5 = require('../lib/fk-synth');

const run   = (app, code) => vm.runInContext(code, app.sandbox);
const plain = x => JSON.parse(JSON.stringify(x));

// ── synthetic packages ───────────────────────────────────────────────────────────────────────────────
// The fk-synth release (4 pages) and a NOTAM page, then extra pages: { kind } →
//   'img'    text-free, paints an image          'vec'   text-free, vector drawing only
//   'txtimg' text AND an image on the page       'bad'   text-free image page whose operator list cannot be read
const W = 841.889, H = 595.275;
function synthDoc(extra = []) {
  const base = S5.input(S5.release(), [S5.notamPage(['COMPANY NOTAMS', 'NIL'])]).pages.map(p => ({ n: p.page, width: p.width, height: p.height,
    items: p.items.map(({ str, x, y, w, h, font }) => ({ str, x, y, w, h, font })) }));
  for (const kind of extra) {
    const pg = { n: base.length + 1, width: W, height: H, items: [] };
    if (kind === 'img') pg.hasImage = true;
    if (kind === 'txtimg') { pg.items = [{ str: 'SYNTHETIC TEXT', x: 40, y: 60, w: 70, h: 8, font: 'f1' }]; pg.hasImage = true; }
    if (kind === 'bad') { pg.hasImage = true; pg.opListError = true; }
    base.push(pg);
  }
  return { pages: base };
}
// processPDF() → parseOFP() in a fresh app whose toasts are recorded.
async function imp(doc) {
  const app = loadApp();
  const toasts = [];
  app.sandbox.showToast = (kind, msg) => { toasts.push([kind, String(msg)]); };
  const r = await importItems(doc, 'SYNTHETIC.pdf', { app });
  return Object.assign(r, { toasts, pages: plain(peek(app, 'pdfPages')) });
}
const flags = pages => pages.map(p => ('hasImage' in p ? p.hasImage : '-'));

// ══ TC-188-001 … 003 the reader ═══════════════════════════════════════════════════════════════════

test('TC-188-001 SYNTHETIC reader: text-free image page flagged; text-free vector page and a page with text (even with an image) carry no key', async () => {
  const r = await imp(synthDoc(['img', 'vec', 'txtimg', 'img']));
  const n0 = r.pages.length - 4;
  assert.deepEqual(flags(r.pages.slice(n0)), [true, '-', '-', true], 'img → true; vec → none; text + image → none; img → true');
  assert.deepEqual(flags(r.pages.slice(0, n0)), Array(n0).fill('-'), 'no flag on the release and NOTAM pages');
  // the operator list is read only for the three text-free pages, each released after
  assert.deepEqual(r.pdfjs.calls.operatorList, [n0 + 1, n0 + 2, n0 + 4]);
  assert.deepEqual(r.pdfjs.calls.cleanup, [n0 + 1, n0 + 2, n0 + 4]);
  assert.ok(!r.pdfjs.calls.operatorList.some(n => r.pages[n - 1].items.length), 'NEGATIVE: never asked for a page with text');
  assert.deepEqual(r.toasts.filter(t => t[0] === 'err'), []);
});

test('TC-188-002 SYNTHETIC reader: an operator list that cannot be read → no flag on that page only; the import goes on, no error shown', async () => {
  const r = await imp(synthDoc(['img', 'bad', 'img']));
  const n0 = r.pages.length - 3;
  assert.deepEqual(flags(r.pages.slice(n0)), [true, '-', true], 'the failed page has no flag; the pages around it keep theirs');
  assert.deepEqual(r.pdfjs.calls.operatorList, [n0 + 1, n0 + 2, n0 + 3], 'the read went on past the failed page');
  assert.match(r.S.fltNum, /^TST0001/, 'parsed');
  assert.equal(r.S.ofpFormat, 'flightkeys');
  assert.equal(run(r.app, '_navStack[_navStack.length - 1]'), 'screen-flight', 'the crew is on the flight screen');
  assert.deepEqual(r.toasts.filter(t => t[0] === 'err'), [], 'no error toast');
});

test('TC-188-003 SYNTHETIC re-read (_ofpRederive): an operator list that cannot be read → no "missing" state; the flag on the readable pages', async () => {
  const doc = synthDoc(['img', 'bad', 'img']);
  const a = await imp(doc);
  run(a.app, 'saveFlight()');
  const b = loadApp({ storageData: { rp_flights: a.app.sandbox.localStorage.getItem('rp_flights') } });
  b.sandbox.pdfjsLib = fakePdfjs(doc);
  b.sandbox.loadPdfJs = async () => {};
  run(b, '_pdfDb.get = () => Promise.resolve(new ArrayBuffer(8))');
  b.loadFlight(b.getFlights()[0]);
  for (let k = 0; k < 400 && !run(b, 'pdfRawText.length > 0'); k++) await new Promise(res => setImmediate(res));
  for (let k = 0; k < 20; k++) await new Promise(res => setImmediate(res));
  const pages = plain(peek(b, 'pdfPages'));
  assert.deepEqual(flags(pages.slice(-3)), [true, '-', true]);
  assert.equal(run(b, '_rawViews && _rawViews.missing === true'), false, 'NEGATIVE: the re-read did not fall into the "stored PDF missing" state');
  assert.equal(run(b, '!!(_rawViews && _rawViews.apt)'), true, 'the RAW views were rebuilt');
});
