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
 * Pills (D-TBD-1b-1, E-11 = A, Q15 – Q20):
 *   TC-188-010  the pill list: fixed order whatever the page order; VA only on ADVISORY; no hscn / pacots pill; the first
 *               WX Charts run; a null or missing heading → null; nothing usable → no pill
 *   TC-188-011  the landing: page top + headingTop × page height − 16 px; null → page top − 16 px; bad input → null
 *   TC-188-012  SYNTHETIC viewer: a FlightKeys flight draws the generated row and never reads the outline; a tap lands
 *               the heading 16 px below the row; a null heading lands the page top 16 px below it; the row markup is
 *               the outline row's
 *   TC-188-013  SYNTHETIC viewer, NEGATIVE: no sections (none, empty list) → no row; an old FlightKeys save (findings
 *               only) → no outline read; a NavBlue flight → the outline pills exactly as before (labels, page top)
 *   TC-188-014  SYNTHETIC import: pills from the PDF just read; pasted text → none; the saved flight has no pills or
 *               sections (its keys are the keys it had before)
 *   TC-188-015  SYNTHETIC reopen: the re-read after the viewer's document → the row appears then; before it → the row
 *               at once; stored PDF missing → no row
 *   TC-188-016  SYNTHETIC reopen of an old FlightKeys save (no ofpFormat, no rawIndex): no outline pill, then the
 *               generated row after the re-read; ofpFormat still not written
 *   TC-188-017  SYNTHETIC ownership: another flight opened before the re-read or the viewer finishes → no row, no pills
 *   TC-188-018  SYNTHETIC reopen, NEGATIVE: a save with neither marker (as NavBlue) → the outline row at once, kept after
 *               the re-read (F-48: cannot see how a FlightKeys save gets there); an old FlightKeys save whose re-parse
 *               fails → no pills, no row, the screens redrawn as on main
 *   TC-188-019  SYNTHETIC viewer: a tap before its page is drawn waits (no scroll), then scrolls once when the page is
 *               added, the heading 16 px below the row; pasted text → no PDF opened, no row
 *   TC-188-020  the 26 through the app path: 184 pills, per pill the close-out §3 page and headingTop (3 decimals);
 *               INTAMS = today's outline INTAMS page (re-derived here); no null heading; NavBlue: none
 *
 * Synthetic packages are labelled SYNTHETIC (test/lib/fk-synth.js, invented identifiers). Fixture tests assert labels,
 * page numbers and fractions only; no crew name, employee number or fixture text is printed or asserted.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const { loadApp } = require('../harness');
const fs     = require('fs');
const path   = require('path');
const { importItems, importFixture, fakePdfjs, findFixtures, readManifest, peek } = require('../lib/app-path');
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

// ══ TC-188-010 … 011 the pill list and the landing (pure) ════════════════════════════════════════

const pure = loadApp();
const sec = (id, startPage, headingTop = 0.1) => ({ id, title: id, startPage, endPage: startPage, anchor: null, headingTop });
const ALL = [sec('hscn', 1), sec('ofp', 2), sec('companyNotams', 8, 0.045), sec('notamBriefing', 9, 0.163), sec('pacots', 12, null),
  sec('weatherBriefing', 15, 0.047), sec('hazardBriefing', 16, 0.661), sec('va', 19, 0.042), sec('charts', 20, 0.12), sec('tlr', 21, 0.058),
  sec('nat', 22, 0.065), sec('wxCharts', 30, 0), sec('wxCharts', 24, 0)];
const ADV = { state: 'ADVISORY' };
const labelsOf = pills => plain(pills).map(p => p.label);

test('TC-188-010 the pill list: the fixed order, VA only on ADVISORY, no hscn / pacots, the first WX Charts run, null heading kept null', () => {
  const p = plain(pure._ofpBookmarkPills(ALL, ADV));
  assert.deepEqual(labelsOf(p), ['OFP', 'NOTAMS', 'WX', 'NAT', 'WX Charts', 'TLR', 'VA', 'Jepp', 'INTAMS', 'SIGMET'], 'the ten, in the fixed order (not page order)');
  assert.deepEqual(p.map(x => x.pageNum), [2, 9, 15, 22, 24, 21, 19, 20, 8, 16]);
  assert.deepEqual(p.find(x => x.label === 'WX Charts'), { label: 'WX Charts', pageNum: 24, headingTop: 0 }, 'the first run in page order, page top');
  assert.equal(p.find(x => x.label === 'SIGMET').headingTop, 0.661, 'not rounded');
  // NEGATIVE: VA without an advisory
  for (const va of [{ state: 'NONE' }, { state: 'UNREADABLE' }, null, undefined, {}]) assert.ok(!labelsOf(pure._ofpBookmarkPills(ALL, va)).includes('VA'), JSON.stringify(va));
  // NEGATIVE: hscn and pacots never give a pill, even alone
  assert.deepEqual(plain(pure._ofpBookmarkPills([sec('hscn', 1), sec('pacots', 3, null)], ADV)), []);
  // a section the package does not have: no pill; the others keep their order
  assert.deepEqual(labelsOf(pure._ofpBookmarkPills([sec('companyNotams', 8), sec('ofp', 2)], ADV)), ['OFP', 'INTAMS']);
  // a null or missing heading → null; a bad start page → no pill
  assert.deepEqual(plain(pure._ofpBookmarkPills([sec('tlr', 5, null)], ADV)), [{ label: 'TLR', pageNum: 5, headingTop: null }]);
  const noKey = sec('tlr', 5); delete noKey.headingTop;
  assert.equal(pure._ofpBookmarkPills([noKey], ADV)[0].headingTop, null, 'a NavBlue-shaped section (no headingTop) → null');
  assert.deepEqual(plain(pure._ofpBookmarkPills([sec('ofp', 0), sec('ofp', null), sec('ofp', 2.5), null], ADV)), []);
  for (const none of [undefined, null, 'x', {}]) assert.deepEqual(plain(pure._ofpBookmarkPills(none, ADV)), [], 'no sections → no pill');
});

test('TC-188-011 the landing: page top + headingTop × height − 16; null → page top − 16; no page top → null', () => {
  assert.equal(pure._ofpPillTargetTop(1000, 600, 0.5), 1000 + 300 - 16);
  assert.equal(pure._ofpPillTargetTop(1000, 600, 0), 984, 'WX Charts: the page top, with the pad');
  assert.equal(pure._ofpPillTargetTop(1000, 600, null), 984, 'null heading: the page top, with the pad');
  assert.equal(pure._ofpPillTargetTop(1000, 600, undefined), 984);
  assert.equal(pure._ofpPillTargetTop(1000, 600, NaN), 984);
  assert.equal(pure._ofpPillTargetTop(-200, 600, 0.25), -200 + 150 - 16, 'a page above the viewer top');
  assert.equal(pure._ofpPillTargetTop(1000, undefined, 0.5), 984, 'no height: the page top');
  for (const t of [null, undefined, NaN, Infinity]) assert.equal(pure._ofpPillTargetTop(t, 600, 0.5), null, String(t));
  // with _ofpPillScrollTop (the bar 47 px, viewer at 111): the heading ends 16 px below the bar
  const top = pure._ofpPillScrollTop(0, 111, pure._ofpPillTargetTop(111 + 2079, 1000, 0.25), 47, 100000, true);
  assert.equal(111 + 2079 + 250 - top - (111 + 47), 16);
});

// ══ the OFP viewer (no browser: the app's own loadOFPPanel against a small fake DOM, as TC DEF-024) ══════════

const flush = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const defer = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const BAR = 47;
// The layout: pill row 47 px, then each page wrapper (its canvas's height + 16 px margin), stacked.
function heightOf(el) {
  if (el.className === 'pb-bookmark-pills') return BAR;
  if (el.attrs['data-page']) return el.children[0].height + 16;
  return 0;
}
function makeEl(tag) {
  return {
    tag, children: [], parent: null, attrs: {}, listeners: {}, style: {}, className: '', textContent: '',
    setAttribute(k, v) { this.attrs[k] = String(v); },
    appendChild(c) { c.parent = this; this.children.push(c); return c; },
    insertBefore(c, ref) {
      c.parent = this; const i = ref ? this.children.indexOf(ref) : -1;
      if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c;
    },
    addEventListener(t, fn) { this.listeners[t] = fn; },
    getContext() { return {}; },
    get firstChild() { return this.children[0] || null; },
    get offsetHeight() { return heightOf(this); },
    set innerHTML(v) { this.children.forEach(c => { c.parent = null; }); this.children = []; },
    get innerHTML() { return ''; },
    querySelectorAll(sel) { return sel === 'button' ? this.children.filter(c => c.tag === 'button') : []; },
    querySelector(sel) {
      const m = /^\[data-page="(\d+)"\]$/.exec(sel);
      const hit = c => (sel === 'canvas' ? c.tag === 'canvas' : sel === '.pb-bookmark-pills' ? c.className === 'pb-bookmark-pills' : !!m && c.attrs['data-page'] === m[1]);
      const walk = n => { for (const c of n.children) { if (hit(c)) return c; const d = walk(c); if (d) return d; } return null; };
      return walk(this);
    },
    getBoundingClientRect() {
      const p = this.parent; if (!p) return { top: 0, height: 0 };
      let y = 0; for (const c of p.children) { if (c === this) break; y += heightOf(c); }
      return { top: y - (p.scrollTop || 0), height: this.attrs['data-page'] ? this.children[0].height : heightOf(this) };
    },
  };
}
function makeContainer() {
  const c = makeEl('div');
  c.scrollTop = 0; c.clientWidth = 800; c.clientHeight = 600; c.scrolls = [];
  Object.defineProperty(c, 'scrollHeight', { get() { return this.children.reduce((t, k) => t + heightOf(k), 0); } });
  c.scrollTo = function (o) { this.scrolls.push(o.top); this.scrollTop = o.top; };
  return c;
}
// Where a page's heading line (fraction f of the page height) is on screen, below the bottom of the pill row.
function headingBelowRow(container, n, f) {
  const box = container.querySelector(`[data-page="${n}"]`).getBoundingClientRect();
  return box.top + f * box.height - BAR;
}

// The app's document is swapped for the fake viewer; pdfjsLib is a stand-in built from an items document (the
// re-read reads its text, the viewer draws its pages), each getDocument() held until the test releases it when
// hold is set. outline: what getOutline() gives (NavBlue). Every getOutline() call is counted.
function rig(app, itemsDoc, { outline = [], hold = false, holdPages = false } = {}) {
  const sb = app.sandbox;
  const container = makeContainer(), counter = makeEl('div');
  const realDoc = sb.document;
  sb.document = new Proxy(realDoc, { get(t, p) {
    if (p === 'getElementById') return id => (id === 'ofpViewerContainer' ? container : id === 'ofpPageCounter' ? counter : t.getElementById(id));
    if (p === 'createElement') return makeEl;
    return t[p];
  } });
  sb.requestAnimationFrame = fn => { fn(); return 0; };
  sb.loadPdfJs = () => Promise.resolve();
  const base = fakePdfjs(itemsDoc);
  const docs = [];
  sb.pdfjsLib = { GlobalWorkerOptions: {}, OPS: base.OPS, getDocument() {
    const d = { gate: defer(), getOutline: 0, pageGates: {} };
    const pageGate = n => (d.pageGates[n] = d.pageGates[n] || defer());
    if (!holdPages) for (let n = 1; n <= itemsDoc.pages.length; n++) pageGate(n).resolve();
    d.pdf = base.getDocument().promise.then(inner => ({
      numPages: inner.numPages,
      getOutline: () => { d.getOutline++; return Promise.resolve(outline); },
      getPageIndex: ref => Promise.resolve(ref.i),
      getDestination: () => Promise.resolve(null),
      getPage: n => pageGate(n).promise.then(() => inner.getPage(n)).then(pg => Object.assign(pg, {
        getViewport: ({ scale = 1 } = {}) => ({ width: itemsDoc.pages[n - 1].width * scale, height: itemsDoc.pages[n - 1].height * scale }),
        render: () => ({ promise: Promise.resolve() }),
      })),
    }));
    if (!hold) d.gate.resolve();
    docs.push(d);
    return { promise: d.gate.promise.then(() => d.pdf), destroy: () => Promise.resolve() };
  } };
  return { app, container, docs,
    outlineReads: () => docs.reduce((t, d) => t + d.getOutline, 0),
    row: () => container.querySelector('.pb-bookmark-pills'),
    labels: () => { const r = container.querySelector('.pb-bookmark-pills'); return r ? r.children.map(b => b.textContent) : null; },
    tap: label => container.querySelector('.pb-bookmark-pills').children.find(b => b.textContent === label).listeners.click(),
  };
}

// A saved flight (from a synthetic import) opened in a fresh app, with its stored PDF (or none), in the fake viewer.
async function reopen(doc, { edit = null, pdfStored = true, hold = false, outline = [] } = {}) {
  const a = await imp(doc);
  run(a.app, 'saveFlight()');
  const saved = JSON.parse(a.app.sandbox.localStorage.getItem('rp_flights'));
  if (edit) edit(saved[0].state);
  const b = loadApp({ storageData: { rp_flights: JSON.stringify(saved) } });
  const v = rig(b, doc, { hold, outline });
  run(b, `_pdfDb.get = () => Promise.resolve(${pdfStored ? 'new ArrayBuffer(8)' : 'null'})`);
  b.loadFlight(b.getFlights()[0]);
  run(b, "document.getElementById('fpanel-ofp').classList.add('active')");   // the crew is on the OFP tab
  return Object.assign(v, { first: a });
}
const DOC = () => synthDoc(['vec', 'vec', 'vec']);   // the synthetic package: OFP p2, INTAMS p6; three pages after it

// ══ TC-188-012 … 013 the viewer ══════════════════════════════════════════════════════════════════

test('TC-188-012 SYNTHETIC viewer: a FlightKeys flight draws the generated row, never reads the outline; a tap lands the heading 16 px below the row', async () => {
  const a = await imp(DOC());
  const pills = plain(peek(a.app, '_ofpPills'));
  assert.deepEqual(labelsOf(pills), ['OFP', 'INTAMS']);
  const v = rig(a.app, DOC(), { outline: [{ title: 'ROOT', items: [{ title: 'Company Notams', dest: [{ i: 0 }] }] }] });
  a.app.loadOFPPanel(); await flush(20);
  assert.deepEqual(v.labels(), ['OFP', 'INTAMS'], 'the generated row');
  assert.equal(v.outlineReads(), 0, 'NEGATIVE: the outline is never read for FlightKeys');
  // the row is the outline row's markup and style
  const row = v.row();
  assert.equal(v.container.children[0], row, 'at the top of the viewer');
  assert.equal(row.style.cssText, 'display:flex;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding:8px 4px 12px;position:sticky;top:0;z-index:2;background:var(--sys-bg)');
  for (const btn of row.children) assert.equal(btn.style.cssText, 'flex-shrink:0;padding:5px 12px;border-radius:14px;border:1.5px solid var(--tint);background:transparent;color:var(--tint);font-size:12px;font-weight:600;letter-spacing:0.03em;cursor:pointer;white-space:nowrap;font-family:inherit');
  for (const p of pills) {
    v.tap(p.label);
    const d = headingBelowRow(v.container, p.pageNum, p.headingTop);
    assert.ok(d >= 16 && d < 17, `${p.label}: the heading ${d} px below the row (16 px, rounded down)`);
    assert.equal(row.children.find(b => b.textContent === p.label).style.background, 'var(--tint)', `${p.label}: highlighted`);
  }
  // a null heading lands the page top 16 px below the row (a synthetic pill on page 7)
  run(a.app, '_ofpPills = [{ label: "TLR", pageNum: 7, headingTop: null }]; clearOFPPanel(); loadOFPPanel()');
  await flush(20);
  v.tap('TLR');
  const d = headingBelowRow(v.container, 7, 0);
  assert.ok(d >= 16 && d < 17, `null heading: the page top ${d} px below the row`);
});

test('TC-188-013 SYNTHETIC viewer, NEGATIVE: no sections → no row; an old FlightKeys save → no outline; NavBlue → the outline row as before', async () => {
  const a = await imp(DOC());
  const outline = [{ title: 'ROOT', items: [{ title: 'Flight Plan', dest: [{ i: 1 }] }, { title: 'Company Notams', dest: [{ i: 5 }] }] }];
  const v = rig(a.app, DOC(), { outline });
  for (const none of ['null', '[]']) {
    run(a.app, `_ofpPills = ${none}; clearOFPPanel(); loadOFPPanel()`);
    await flush(20);
    assert.equal(v.row(), null, `pills ${none}: no row`);
    assert.ok(v.container.querySelector('[data-page="1"]'), 'the pages are drawn');
  }
  assert.equal(v.outlineReads(), 0, 'and no outline read');
  // an old FlightKeys save: no ofpFormat, the findings list only → FlightKeys, no outline
  run(a.app, 'delete S.ofpFormat; _ofpPills = null; clearOFPPanel(); loadOFPPanel()');
  await flush(20);
  assert.equal(run(a.app, 'Array.isArray(S.ofpFindings)'), true);
  assert.equal(v.outlineReads(), 0, 'old FlightKeys save: no outline read');
  assert.equal(v.row(), null);
  // NavBlue (neither marker): the outline row exactly as before — its labels, its page-top landing
  run(a.app, 'delete S.ofpFindings; _ofpPills = [{ label: "X", pageNum: 2, headingTop: 0.5 }]; clearOFPPanel(); loadOFPPanel()');
  await flush(20);
  assert.equal(v.outlineReads(), 1, 'NavBlue: the outline read once');
  assert.deepEqual(v.labels(), ['OFP', 'INTAMS'], 'the outline pills (the _bmMap labels), not the generated ones');
  v.tap('INTAMS');
  assert.equal(v.container.querySelector('[data-page="6"]').getBoundingClientRect().top, BAR, 'NavBlue: the page top just below the row (unchanged)');
});

// ══ TC-188-014 … 017 import, reopen, ownership ═══════════════════════════════════════════════════

test('TC-188-014 SYNTHETIC import: pills from the PDF just read; pasted text none; the saved flight holds no pills or sections', async () => {
  const a = await imp(synthDoc());
  assert.deepEqual(plain(peek(a.app, '_ofpPills')).map(p => [p.label, p.pageNum]), [['OFP', 2], ['INTAMS', 6]]);
  assert.equal(a.app._ofpIsFlightKeys(), true);
  run(a.app, 'saveFlight()');
  const raw = a.app.sandbox.localStorage.getItem('rp_flights');
  assert.ok(!/headingTop|"sections"|_ofpPills|"pills"/.test(raw), 'NEGATIVE: nothing of the pills is saved');
  // the saved state's keys: those of the same import with the pills code taken out of parseOFP (the shape is unchanged)
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
  const cut = '\n    _ofpPills = pdfPages ? _ofpBookmarkPills(result.sections, result.volcanicAsh) : null;';
  assert.equal(html.split(cut).length, 2);
  const o = await importItems(synthDoc(), 'SYNTHETIC.pdf', { html: html.replace(cut, '') });
  run(o.app, 'saveFlight()');
  const keys = x => Object.keys(JSON.parse(x)[0].state).sort();
  assert.deepEqual(keys(raw), keys(o.app.sandbox.localStorage.getItem('rp_flights')), 'saved state keys unchanged');
  assert.equal(peek(o.app, '_ofpPills'), null, '(the cut copy builds none)');
  // pasted text: no PDF, no pills
  const text = a.rawText;
  const p = loadApp(), doc = p.sandbox.document;
  p.sandbox.document = new Proxy(doc, { get: (t, k) => (k === 'getElementById' ? (id => (id === 'manualText' ? { value: text } : t.getElementById(id))) : t[k]) });
  p.importManual();
  assert.equal(p.S.ofpFormat, 'flightkeys', 'parsed as FlightKeys');
  assert.equal(peek(p, '_ofpPills'), null, 'NEGATIVE: pasted text → no pills');
});

test('TC-188-015 SYNTHETIC reopen: re-read after the viewer\'s document → the row then; re-read first → the row at once; stored PDF missing → no row', async () => {
  // the viewer's document first (doc 0), then the re-read (doc 1)
  const v = await reopen(DOC(), { hold: true });
  await flush(4);
  assert.equal(v.docs.length, 2, 'the viewer and the re-read each opened the stored PDF');
  v.docs[0].gate.resolve(); await flush(20);
  assert.ok(v.container.querySelector('[data-page="1"]'), 'pages drawn');
  assert.equal(v.row(), null, 'no row before the re-read');
  assert.equal(peek(v.app, '_ofpPills'), null);
  v.docs[1].gate.resolve(); await flush(30);
  assert.deepEqual(v.labels(), ['OFP', 'INTAMS'], 'the row once the re-read has the sections');
  assert.equal(v.container.children[0], v.row(), 'at the top');
  v.tap('INTAMS');
  const p = plain(peek(v.app, '_ofpPills')).find(x => x.label === 'INTAMS');
  const d = headingBelowRow(v.container, 6, p.headingTop);
  assert.ok(d >= 16 && d < 17, `the heading ${d} px below the row`);
  run(v.app, '_ofpViewBar()'); await flush();
  assert.equal(v.container.children.filter(c => c.className === 'pb-bookmark-pills').length, 1, 'never a second row');
  assert.equal(v.outlineReads(), 0);
  // the re-read first, then the viewer's document
  const w = await reopen(DOC(), { hold: true });
  await flush(4);
  w.docs[1].gate.resolve(); await flush(30);
  assert.deepEqual(labelsOf(plain(peek(w.app, '_ofpPills'))), ['OFP', 'INTAMS']);
  assert.equal(w.row(), null);
  w.docs[0].gate.resolve(); await flush(30);
  assert.deepEqual(w.labels(), ['OFP', 'INTAMS'], 'drawn with the document');
  assert.equal(w.container.children.filter(c => c.className === 'pb-bookmark-pills').length, 1);
  assert.equal(w.outlineReads(), 0);
  // NEGATIVE: the stored PDF missing → no viewer document, no pills, no row
  const x = await reopen(DOC(), { pdfStored: false });
  await flush(30);
  assert.equal(x.docs.length, 0);
  assert.equal(peek(x.app, '_ofpPills'), null);
  assert.equal(x.row(), null);
});

test('TC-188-016 SYNTHETIC reopen of an old FlightKeys save (no ofpFormat, no rawIndex): no outline pill, then the generated row', async () => {
  const outline = [{ title: 'ROOT', items: [{ title: 'Flight Plan', dest: [{ i: 1 }] }, { title: 'Company Notams', dest: [{ i: 5 }] }] }];
  const v = await reopen(DOC(), { hold: true, outline, edit: st => { delete st.ofpFormat; delete st.rawIndex; } });
  await flush(4);
  assert.equal(v.app.S.ofpFormat, undefined);
  assert.equal(v.app.S.rawIndex, undefined);
  v.docs[0].gate.resolve(); await flush(30);
  assert.equal(v.row(), null, 'NEGATIVE: no outline pill');
  assert.equal(v.outlineReads(), 0, 'NEGATIVE: the outline is not read');
  v.docs[1].gate.resolve(); await flush(30);
  assert.deepEqual(v.labels(), ['OFP', 'INTAMS'], 'the generated row after the re-read');
  assert.equal(v.app.S.ofpFormat, undefined, 'nothing saved is written by the re-read');
  assert.equal(v.app.S.rawIndex, undefined);
  assert.equal(run(v.app, '_rawViews'), null, 'the RAW views as before (none for a save without rawIndex)');
});

test('TC-188-017 SYNTHETIC ownership: another flight opened before the re-read or the viewer finishes → no row, no pills for it', async () => {
  for (const order of [[0, 1], [1, 0]]) {
    const v = await reopen(DOC(), { hold: true });
    await flush(4);
    // a second (new, empty) flight is started: the open flight changes, the viewer is wiped
    run(v.app, 'resetStateForNewFlight(); _loadSeq++');
    for (const k of order) { v.docs[k].gate.resolve(); await flush(30); }
    assert.equal(peek(v.app, '_ofpPills'), null, `order ${order}: the old re-read wrote no pills`);
    assert.equal(v.row(), null, `order ${order}: no row`);
    assert.equal(v.container.querySelector('[data-page="1"]'), null, `order ${order}: the old render drew nothing`);
    assert.equal(run(v.app, '_ofpViewBar'), null, 'the old render\'s hook is dropped');
  }
  // the viewer drawn (its hook set), then another flight, then the re-read: no row; the old hook, even called, draws nothing
  const v = await reopen(DOC(), { hold: true });
  await flush(4);
  v.docs[0].gate.resolve(); await flush(30);
  assert.equal(run(v.app, 'typeof _ofpViewBar'), 'function', 'the drawn viewer\'s hook');
  run(v.app, 'globalThis.__oldBar = _ofpViewBar; resetStateForNewFlight(); _loadSeq++');
  assert.equal(run(v.app, '_ofpViewBar'), null, 'dropped with its render');
  v.docs[1].gate.resolve(); await flush(30);
  assert.equal(peek(v.app, '_ofpPills'), null, 'the old re-read wrote no pills');
  run(v.app, '_ofpPills = [{ label: "OFP", pageNum: 2, headingTop: 0.1 }]; __oldBar()');
  assert.equal(v.row(), null, 'NEGATIVE: the superseded render\'s hook draws no row');
});

test('TC-188-018 SYNTHETIC reopen, NEGATIVE: neither marker → the outline row at once and after the re-read; a failed re-parse of an old save → no pills, screens redrawn', async () => {
  const outline = [{ title: 'ROOT', items: [{ title: 'Flight Plan', dest: [{ i: 1 }] }, { title: 'Company Notams', dest: [{ i: 5 }] }] }];
  const v = await reopen(DOC(), { hold: true, outline, edit: st => { delete st.ofpFormat; delete st.ofpFindings; delete st.rawIndex; } });
  await flush(4);
  assert.equal(v.app._ofpIsFlightKeys(), false, 'no marker: taken for NavBlue (as on main)');
  v.docs[0].gate.resolve(); await flush(30);
  assert.deepEqual(v.labels(), ['OFP', 'INTAMS'], 'the outline row at once, before the re-read');
  assert.equal(v.outlineReads(), 1);
  v.docs[1].gate.resolve(); await flush(30);
  assert.deepEqual(v.labels(), ['OFP', 'INTAMS'], 'still the outline row after the re-read');
  assert.equal(v.container.children.filter(c => c.className === 'pb-bookmark-pills').length, 1, 'one row: the generated row is not added');
  v.tap('INTAMS');
  assert.equal(v.container.querySelector('[data-page="6"]').getBoundingClientRect().top, BAR, 'outline landing: the page top');
  // an old FlightKeys save (no ofpFormat, no rawIndex) whose re-parse fails: no pills and no row; the screens are
  // redrawn after the re-read as on main (which did not parse such a save); nothing falls into the "missing" state
  const w = await reopen(DOC(), { hold: true, edit: st => { for (const k of ['ofpFormat', 'rawIndex', 'dispatchPrinted', 'dispatchContact', 'raimAttention']) delete st[k]; } });
  await flush(4);
  assert.equal(run(w.app, '_ofpTextsFlagged()'), false, '(no flagged text: only the redraw tells the two paths apart)');
  run(w.app, 'globalThis.__notes = 0; const __rn = renderNote; renderNote = function () { __notes++; return __rn.apply(this, arguments); }; _ofpParse = () => { throw new Error("stand-in: the parse fails"); }');
  w.docs[0].gate.resolve(); w.docs[1].gate.resolve(); await flush(30);
  assert.equal(peek(w.app, '_ofpPills'), null, 'no pills');
  assert.equal(w.row(), null, 'no row');
  assert.ok(run(w.app, '__notes') >= 1, 'the screens were redrawn after the re-read');
  assert.ok(run(w.app, 'pdfRawText.length') > 0, 'the text re-read as before');
  assert.equal(run(w.app, '_rawViews'), null, 'NEGATIVE: not the "stored PDF missing" state');
});

test('TC-188-019 SYNTHETIC viewer: a tap before its page is drawn waits, then lands the heading 16 px below the row; pasted text → no row', async () => {
  const a = await imp(DOC());
  const v = rig(a.app, DOC(), { holdPages: true });
  a.app.loadOFPPanel(); await flush(20);
  assert.deepEqual(v.labels(), ['OFP', 'INTAMS'], 'the row is there before any page');
  const pages = v.docs[0];
  pages.pageGates[1].resolve(); await flush(10);
  v.tap('INTAMS');                                   // page 6 not drawn yet
  assert.equal(v.container.querySelector('[data-page="6"]'), null);
  assert.deepEqual(v.container.scrolls, [], 'NEGATIVE: no scroll while the page is not drawn');
  for (let n = 2; n <= DOC().pages.length; n++) { pages.pageGates[n].resolve(); await flush(10); }
  assert.equal(v.container.scrolls.length, 1, 'one scroll, when the page could be reached');
  const p = plain(peek(a.app, '_ofpPills')).find(x => x.label === 'INTAMS');
  const d = headingBelowRow(v.container, 6, p.headingTop);
  assert.ok(d >= 16 && d < 17, `the waiting tap kept the heading: ${d} px below the row`);
  // pasted text: no stored PDF, so the viewer opens no document and draws no row
  const p2 = loadApp(), doc2 = p2.sandbox.document;
  p2.sandbox.document = new Proxy(doc2, { get: (t, k) => (k === 'getElementById' ? (id => (id === 'manualText' ? { value: a.rawText } : t.getElementById(id))) : t[k]) });
  p2.importManual();
  const w = rig(p2, DOC());
  p2.loadOFPPanel(); await flush(20);
  assert.equal(w.docs.length, 0, 'no PDF opened');
  assert.equal(w.row(), null, 'NEGATIVE: pasted text → no row');
});

// ══ TC-188-020 the 26 through the app path ════════════════════════════════════════════════════════

const FIX = findFixtures(process.env.PB_FIXTURES || null);
const fixtureTest = (name, fn) => test(name, async () => { assert.ok(FIX, 'fixtures not found (set PB_FIXTURES or clone pilotbrief-fixtures beside the repo)'); return fn(); });
const LBL = Object.fromEntries(Object.entries(require('../rules/data/ofp-flightkeys-v0.3.0-baseline.json').fixtures).map(([id, b]) => [id, b.label]));
// Close-out §3 of the module PR (RPT-OFP-S1bPR1Closeout, every column checked against it; = the PR-1 QA review's own
// measurement): per package, page · headingTop to 3 decimals.
// NOTAMS / WX: the first airport block's badge; SIGMET: the first FIR name line (F-43); WX Charts: the first run, 0.
// OFP 2 · .073 and INTAMS · .045 on all 26; NAT .065, TLR .058, Jepp .120, VA .042.
//          NOTAMS        WX   SIGMET       NAT   WXC   TLR   Jepp  INTAMS
const CLOSE = {
  L01: [[9, 0.163], 15, [16, 0.661], null, 24, 20, null, 8],   L02: [[34, 0.047], 49, [52, 0.772], null, 76, 70, null, 32],
  L03: [[14, 0.483], 24, [26, 0.454], null, 44, 41, null, 13], L04: [[9, 0.047], 15, [16, 0.103], null, 22, 19, null, 8],
  L05: [[8, 0.260], 14, [16, 0.729], null, 25, 21, null, 7],   L06: [[11, 0.639], 18, [19, 0.103], null, 26, 23, null, 10],
  L07: [[12, 0.739], 19, [20, 0.806], null, 25, 22, null, 11], L08: [[11, 0.483], 18, [20, 0.849], 29, 36, 32, null, 10],
  L09: [[15, 0.066], 24, [26, 0.229], null, 42, 38, 36, 13],   L10: [[13, 0.522], 20, [21, 0.744], null, 32, 28, null, 12],
  L11: [[13, 0.868], 24, [26, 0.760], 29, 35, 32, null, 12],   L12: [[11, 0.114], 19, [22, 0.054], 25, 33, 29, null, 10],
  L13: [[18, 0.727], 30, [32, 0.122], null, 44, 41, 39, 17],   L14: [[15, 0.309], 31, [35, 0.290], null, 53, 49, null, 13],
  L15: [[11, 0.833], 22, [24, 0.555], null, 36, 32, null, 10], L16: [[13, 0.047], 21, [23, 0.054], null, 32, 36, null, 12],
  L17: [[14, 0.606], 31, [33, 0.542], null, 39, 36, null, 13], L18: [[12, 0.671], 26, [28, 0.618], null, 41, 47, null, 11],
  L19: [[10, 0.358], 21, [24, 0.716], null, 34, 30, null, 9],  L20: [[34, 0.639], 49, [52, 0.871], null, 75, 71, null, 32],
  L21: [[25, 0.082], 28, [29, 0.144], null, 35, 32, null, 23], L22: [[28, 0.163], 36, [38, 0.818], 41, 47, 44, null, 26],
  L23: [[27, 0.652], 34, [36, 0.316], 40, 46, 43, null, 26],
  T1:  [[14, 0.328], 28, [30, 0.054], null, null, null, null, 13], T2: [[12, 0.852], 21, [22, 0.522], null, null, null, null, 11],
  T3:  [[12, 0.231], 27, [29, 0.054], null, null, null, null, 11],
};
const VA_PILL = { L02: 69 };   // the one package whose volcanic ash page lists an advisory
function expected(lbl) {
  const [nt, wx, sg, nat, wxc, tlr, jepp, cn] = CLOSE[lbl];
  const out = [['OFP', 2, 0.073], ['NOTAMS', nt[0], nt[1]], ['WX', wx, 0.047]];
  if (nat) out.push(['NAT', nat, 0.065]);
  if (wxc) out.push(['WX Charts', wxc, 0]);
  if (tlr) out.push(['TLR', tlr, 0.058]);
  if (VA_PILL[lbl]) out.push(['VA', VA_PILL[lbl], 0.042]);
  if (jepp) out.push(['Jepp', jepp, 0.120]);
  out.push(['INTAMS', cn, 0.045], ['SIGMET', sg[0], sg[1]]);
  return out;
}
// Every airport badge on a page (as TC-187-012): a 4-character item beside an "APT" item (same baseline ±2 pt, at most
// 10 pt to its right), in reading order (left column, then right; top to bottom); its top (y − h) over the page height.
function badges(pg) {
  const apt = pg.items.filter(i => i.str.trim() === 'APT');
  const c = pg.items.filter(i => /^[A-Z0-9]{4}$/.test(i.str.trim()) && apt.some(a => Math.abs(a.y - i.y) <= 2 && i.x - a.x >= 0 && i.x - a.x <= 10));
  const col = i => (i.x < pg.width / 2 ? 0 : 1);
  return c.sort((p, q) => col(p) - col(q) || p.y - q.y).map(i => ({ col: 'LR'[col(i)], top: (i.y - i.h) / pg.height }));
}
// Today's INTAMS pill (src/state.html _bmMap, the NavBlue path, unchanged): re-derived from the PDF outline here.
async function intamsPage(pdfjs, file) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  try {
    const outline = await pdf.getOutline();
    const kids = [].concat(...(outline || []).map(e => (e.items && e.items.length ? e.items : [])));
    const hit = kids.find(k => /Company\s*Notam/i.test(k.title));
    if (!hit) return null;
    const dest = typeof hit.dest === 'string' ? await pdf.getDestination(hit.dest) : hit.dest;
    return Array.isArray(dest) && dest[0] ? (await pdf.getPageIndex(dest[0])) + 1 : null;
  } finally { await pdf.destroy(); }
}

fixtureTest('TC-188-020 the 26 through the app path: 184 pills = close-out §3 (page, headingTop to 3 decimals); INTAMS = today\'s outline page; no null heading; NavBlue none', async () => {
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
  const man = readManifest(FIX);
  const fk = man.fixtures.filter(f => f.format === 'flightkeys').sort((a, b) => LBL[a.id].localeCompare(LBL[b.id]));
  assert.equal(fk.length, 26);
  const count = {}, nulls = [], cols = { L: 0, R: 0 };
  let last = null, second = 0;
  for (const fx of fk) {
    const lbl = LBL[fx.id];
    const r = await importFixture(fx, FIX);
    last = r.app;
    const pills = plain(peek(r.app, '_ofpPills'));
    assert.deepEqual(pills.map(p => [p.label, p.pageNum, p.headingTop === null ? null : Math.round(p.headingTop * 1000) / 1000]), expected(lbl), `${lbl}: the pills, in order`);
    for (const p of pills) { count[p.label] = (count[p.label] || 0) + 1; if (p.headingTop === null) nulls.push(`${lbl}:${p.label}`); }
    assert.equal(r.app._ofpIsFlightKeys(), true);
    // NOTAMS and WX: the first airport block's badge, never the second (computed here from the items)
    const items = JSON.parse(fs.readFileSync(path.join(FIX, fx.files.items), 'utf8'));
    for (const l of ['NOTAMS', 'WX']) {
      const p = pills.find(x => x.label === l), bs = badges(items.pages[p.pageNum - 1]);
      assert.equal(p.headingTop, bs[0].top, `${lbl}: ${l} = the first badge's top, exactly`);
      if (bs.length > 1) { second++; assert.notEqual(p.headingTop, bs[1].top, `${lbl}: ${l} not the second badge`); }
      if (l === 'NOTAMS') cols[bs[0].col]++;
    }
    const today = await intamsPage(pdfjs, path.join(FIX, fx.files.pdf));
    assert.equal(pills.find(p => p.label === 'INTAMS').pageNum, today, `${lbl}: INTAMS = today's outline INTAMS page`);
  }
  assert.deepEqual(count, { OFP: 26, NOTAMS: 26, WX: 26, NAT: 5, 'WX Charts': 23, TLR: 23, VA: 1, Jepp: 2, INTAMS: 26, SIGMET: 26 });
  assert.equal(Object.values(count).reduce((a, b) => a + b, 0), 184);
  assert.deepEqual(nulls, [], 'no null heading on the 26');
  assert.deepEqual(cols, { L: 11, R: 15 }, 'the NOTAMS badge in the left column on 11, the right on 15');
  assert.ok(second > 0, 'pages with a second airport block exist (the negative is exercised)');
  // NEGATIVE: NavBlue / eOFP imports build no pills and are not taken for FlightKeys, also right after a FlightKeys
  // import in the same session (the new flight drops the last one's pills)
  const nb = man.fixtures.filter(f => f.format !== 'flightkeys');
  assert.equal(nb.length, 30);
  for (const fx of nb) {
    const r = await importFixture(fx, FIX, { app: last });
    assert.equal(peek(r.app, '_ofpPills'), null, `${fx.format}: no generated pills`);
    assert.equal(r.app._ofpIsFlightKeys(), false, `${fx.format}: not taken for FlightKeys (no ofpFormat, no findings list)`);
    last = r.app;
  }
  // a real NavBlue import in the viewer: the outline read once, its pills (the _bmMap labels), page-top landing
  const fx = nb[0], items = JSON.parse(fs.readFileSync(path.join(FIX, fx.files.items), 'utf8'));
  const r = await importFixture(fx, FIX);
  const v = rig(r.app, items, { outline: [{ title: 'ROOT', items: [{ title: 'Flight Plan', dest: [{ i: 0 }] }, { title: 'TLR', dest: [{ i: 2 }] }] }] });
  r.app.loadOFPPanel(); await flush(20);
  assert.equal(v.outlineReads(), 1, 'NavBlue: the outline is read');
  assert.deepEqual(v.labels(), ['OFP', 'TLR'], 'NavBlue: the outline pills');
  v.tap('TLR');
  assert.equal(v.container.querySelector('[data-page="3"]').getBoundingClientRect().top, BAR, 'NavBlue: the page top just below the row');
});
