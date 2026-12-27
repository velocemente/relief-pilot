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
 *   TC-188-011  the landing (Sprint 1b PR-3, Q24 = C): page top − 16 px, whatever headingTop; bad input → null
 *   TC-188-012  SYNTHETIC viewer: a FlightKeys flight draws the generated row and never reads the outline; a tap lands
 *               the page top 16 px below the row (also with a null heading); the row markup is the outline row's
 *   TC-188-013  SYNTHETIC viewer, NEGATIVE: no sections (none, empty list) → no row; an old FlightKeys save (findings
 *               only) → no outline read; a NavBlue flight → the outline pills exactly as before (labels, page top)
 *   TC-188-014  SYNTHETIC import: pills from the PDF just read; pasted text → none; the saved flight has no pills or
 *               sections (its keys are the keys it had before)
 *   TC-188-015  SYNTHETIC reopen: the re-read after the viewer's document → the row appears then (a tap: the page top
 *               16 px below the row); before it → the row at once; stored PDF missing → no row
 *   TC-188-016  SYNTHETIC reopen of an old FlightKeys save (no ofpFormat, no rawIndex): no outline pill, then the
 *               generated row after the re-read; ofpFormat still not written
 *   TC-188-017  SYNTHETIC ownership: another flight opened before the re-read or the viewer finishes → no row, no pills
 *   TC-188-018  SYNTHETIC reopen, NEGATIVE: a save with neither marker (as NavBlue) → the outline row at once, kept after
 *               the re-read (F-48: cannot see how a FlightKeys save gets there); an old FlightKeys save whose re-parse
 *               fails → no pills, no row, the screens redrawn as on main
 *   TC-188-019  SYNTHETIC viewer: a tap before its page is drawn waits (no scroll), then scrolls once when the page is
 *               added, the page top 16 px below the row; pasted text → no PDF opened, no row
 *   TC-188-020  the 26 through the app path: 184 pills, per pill the close-out §3 page and headingTop (3 decimals);
 *               INTAMS = today's outline INTAMS page (re-derived here); no null heading; NOTAMS / WX / SIGMET on the
 *               page of the first airport block / the Weather Briefing's FIR block (positive and negative, PR-3);
 *               NavBlue: none
 *
 * Landing on the page top (Sprint 1b PR-3, Q24 = C, D-TBD-1b-3; the pad Q17: 16 CSS px):
 *   TC-189-001  SYNTHETIC viewer: pills on one page with any headingTop (0.01 … 0.99, null) land alike, the page top
 *               16 px below the row, on a portrait and a landscape page; a NavBlue outline pill on the same page lands
 *               flush with the row
 *   TC-189-002  SYNTHETIC import: a NOTAM Briefing that starts low on the Company NOTAMs' page, its second airport on
 *               the next page; a Weather Briefing whose second airport and FIR block are on its second page → NOTAMS,
 *               WX, SIGMET pills on their own start pages; a tap lands that page's top, never the next page's
 *   TC-189-003  SYNTHETIC import, NEGATIVE: the first airport block on the page after the Company NOTAMs' → NOTAMS is
 *               that page, not the Company NOTAMs' page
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

test('TC-188-011 the landing (PR-3, Q24 = C): page top − 16, whatever headingTop; no page top → null', () => {
  assert.equal(pure._ofpPillTargetTop(1000), 984, 'the page top, with the 16 px pad');
  // PR-3: the heading position no longer moves the landing (called as PR-2 called it: page top, height, headingTop)
  for (const f of [0.5, 0.01, 0.045, 0.99, 0, null, undefined, NaN]) assert.equal(pure._ofpPillTargetTop(1000, 600, f), 984, `headingTop ${f}`);
  assert.equal(pure._ofpPillTargetTop(1000, 1200, 0.5), 984, 'nor the page height');
  assert.equal(pure._ofpPillTargetTop(-200), -216, 'a page above the viewer top');
  for (const t of [null, undefined, NaN, Infinity, '1000']) assert.equal(pure._ofpPillTargetTop(t), null, String(t));
  // with _ofpPillScrollTop (the bar 47 px, viewer at 111): the page top ends 16 px below the bar
  const top = pure._ofpPillScrollTop(0, 111, pure._ofpPillTargetTop(111 + 2079), 47, 100000, true);
  assert.equal(111 + 2079 - top - (111 + 47), 16);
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
// Where a page's top edge is on screen, below the bottom of the pill row (PR-3: where every FlightKeys pill lands).
function pageTopBelowRow(container, n) {
  return container.querySelector(`[data-page="${n}"]`).getBoundingClientRect().top - BAR;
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

test('TC-188-012 SYNTHETIC viewer: a FlightKeys flight draws the generated row, never reads the outline; a tap lands the page top 16 px below the row', async () => {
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
  for (const btn of row.children) assert.equal(btn.style.cssText, 'flex-shrink:0;padding:5px 12px;border-radius:14px;border:1.5px solid var(--tint);background:transparent;color:var(--tint);font-size:13px;font-weight:600;letter-spacing:0.03em;cursor:pointer;white-space:nowrap;font-family:inherit');
  for (const p of pills) {
    assert.equal(typeof p.headingTop, 'number', `${p.label}: a heading position the landing must ignore`);
    v.tap(p.label);
    const d = pageTopBelowRow(v.container, p.pageNum);
    assert.ok(d >= 16 && d < 17, `${p.label}: the page top ${d} px below the row (16 px, rounded down)`);
    assert.equal(row.children.find(b => b.textContent === p.label).style.background, 'var(--tint-fill)', `${p.label}: highlighted`);
    for (const b of row.children) assert.equal(b.style.borderColor, b.textContent === p.label ? 'var(--tint-fill)' : 'var(--tint)', `${p.label} tapped: the border of ${b.textContent}`);
  }
  // a null heading lands the page top 16 px below the row (a synthetic pill on page 7)
  run(a.app, '_ofpPills = [{ label: "TLR", pageNum: 7, headingTop: null }]; clearOFPPanel(); loadOFPPanel()');
  await flush(20);
  v.tap('TLR');
  const d = pageTopBelowRow(v.container, 7);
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
  const d = pageTopBelowRow(v.container, 6);
  assert.ok(d >= 16 && d < 17, `the page top ${d} px below the row`);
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

test('TC-188-019 SYNTHETIC viewer: a tap before its page is drawn waits, then lands the page top 16 px below the row; pasted text → no row', async () => {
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
  const d = pageTopBelowRow(v.container, 6);
  assert.ok(d >= 16 && d < 17, `the waiting tap kept its page: the page top ${d} px below the row`);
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
// label 'FIR': the FIR blocks' badges the same way.
function badges(pg, label = 'APT') {
  const apt = pg.items.filter(i => i.str.trim() === label);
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

fixtureTest('TC-188-020 the 26 through the app path: 184 pills = close-out §3 (page, headingTop to 3 decimals); INTAMS = today\'s outline page; no null heading; NOTAMS / WX / SIGMET page identity; NavBlue none', async () => {
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
  const man = readManifest(FIX);
  const fk = man.fixtures.filter(f => f.format === 'flightkeys').sort((a, b) => LBL[a.id].localeCompare(LBL[b.id]));
  assert.equal(fk.length, 26);
  const count = {}, nulls = [], cols = { L: 0, R: 0 }, lower = { NOTAMS: [], WX: [], SIGMET: [] };
  let last = null, laterPage = { NOTAMS: 0, WX: 0 }, cnLast = 0, wxLast = 0;
  for (const fx of fk) {
    const lbl = LBL[fx.id];
    const r = await importFixture(fx, FIX);
    last = r.app;
    const pills = plain(peek(r.app, '_ofpPills'));
    assert.deepEqual(pills.map(p => [p.label, p.pageNum, p.headingTop === null ? null : Math.round(p.headingTop * 1000) / 1000]), expected(lbl), `${lbl}: the pills, in order`);
    for (const p of pills) { count[p.label] = (count[p.label] || 0) + 1; if (p.headingTop === null) nulls.push(`${lbl}:${p.label}`); }
    assert.equal(r.app._ofpIsFlightKeys(), true);
    // Page identity (rule 6; PR-3: the pill lands on the top of this page, so the page is what matters).
    // Positive: the module's own section start page (through the app's parse of the same import); independently, the
    // page of the first airport block, computed here from the items: NOTAMS = the first page of the package with an
    // airport badge, WX = the first after the NOTAM Briefing, SIGMET = the first FIR badge from the Weather Briefing on.
    const items = JSON.parse(fs.readFileSync(path.join(FIX, fx.files.items), 'utf8'));
    const secs = plain(run(r.app, '_ofpParse(pdfRawText, pdfPages).sections'));
    const sec = id => secs.filter(x => x.id === id);
    const [nb, wb, hz, cn] = ['notamBriefing', 'weatherBriefing', 'hazardBriefing', 'companyNotams'].map(id => { assert.equal(sec(id).length, 1, `${lbl}: one ${id}`); return sec(id)[0]; });
    const pill = l => pills.find(x => x.label === l).pageNum;
    const marks = label => [].concat(...items.pages.map((pg, i) => badges(pg, label).map(() => i + 1)));   // a page per badge, in order
    const apt = marks('APT'), firs = marks('FIR');
    const inSec = (pages, s) => pages.filter(n => n >= s.startPage && n <= s.endPage);
    assert.equal(pill('NOTAMS'), nb.startPage, `${lbl}: NOTAMS = the NOTAM Briefing's start page`);
    assert.equal(pill('NOTAMS'), apt[0], `${lbl}: NOTAMS = the page of the first airport block`);
    assert.equal(pill('WX'), wb.startPage, `${lbl}: WX = the Weather Briefing's start page`);
    assert.equal(pill('WX'), apt.find(n => n > nb.endPage), `${lbl}: WX = the page of its first airport block`);
    assert.equal(pill('SIGMET'), hz.startPage, `${lbl}: SIGMET = the Hazard Briefing's start page`);
    assert.equal(pill('SIGMET'), firs.find(n => n >= wb.startPage), `${lbl}: SIGMET = the page of the Weather Briefing's first FIR block`);
    // Negative: never the second airport's page (where that is a later page), never HSCN / PACOTS, never the Company
    // NOTAMs' start page; SIGMET never the Weather Briefing's start page.
    for (const [l, s] of [['NOTAMS', nb], ['WX', wb]]) {
      const second = inSec(apt, s)[1];
      assert.ok(second, `${lbl}: ${l} has a second airport block`);
      if (second !== pill(l)) { laterPage[l]++; assert.notEqual(pill(l), second, `${lbl}: ${l} not the second airport's page`); }
    }
    for (const s of [...sec('hscn'), ...sec('pacots')]) assert.notEqual(pill('NOTAMS'), s.startPage, `${lbl}: NOTAMS not the ${s.id} page`);
    assert.notEqual(pill('NOTAMS'), cn.startPage, `${lbl}: NOTAMS not the Company NOTAMs' start page`);
    assert.notEqual(pill('SIGMET'), wb.startPage, `${lbl}: SIGMET not the Weather Briefing's page`);
    // Information for the Exec (counts only): the module's notamBriefing / weatherBriefing / hazardBriefing headingTop
    // in the lower half of the page (how far down the block is when the page top is shown); the module's NOTAMS page
    // = the Company NOTAMs' last page; SIGMET page = the Weather Briefing's last page.
    for (const [l, s] of [['NOTAMS', nb], ['WX', wb], ['SIGMET', hz]]) if (s.headingTop > 0.5) lower[l].push(lbl);
    if (nb.startPage === cn.endPage) cnLast++;
    if (hz.startPage === wb.endPage) wxLast++;
    cols[badges(items.pages[pill('NOTAMS') - 1])[0].col]++;
    const today = await intamsPage(pdfjs, path.join(FIX, fx.files.pdf));
    assert.equal(pills.find(p => p.label === 'INTAMS').pageNum, today, `${lbl}: INTAMS = today's outline INTAMS page`);
  }
  assert.deepEqual(count, { OFP: 26, NOTAMS: 26, WX: 26, NAT: 5, 'WX Charts': 23, TLR: 23, VA: 1, Jepp: 2, INTAMS: 26, SIGMET: 26 });
  assert.equal(Object.values(count).reduce((a, b) => a + b, 0), 184);
  assert.deepEqual(nulls, [], 'no null heading on the 26');
  assert.deepEqual(cols, { L: 11, R: 15 }, 'the NOTAMS badge in the left column on 11, the right on 15');
  assert.deepEqual(laterPage, { NOTAMS: 20, WX: 0 }, 'the second airport on a later page: NOTAMS 20 of 26 (the negative is exercised); WX none (TC-189-002 covers it)');
  assert.deepEqual(lower, {
    NOTAMS: ['L06', 'L07', 'L10', 'L11', 'L13', 'L15', 'L17', 'L18', 'L20', 'L23', 'T2'],
    WX: [],
    SIGMET: ['L01', 'L02', 'L05', 'L07', 'L08', 'L10', 'L11', 'L15', 'L17', 'L18', 'L19', 'L20', 'L22', 'T2'],
  }, 'the first block in the lower half of its page (information, Q24 = C)');
  assert.deepEqual([cnLast, wxLast], [26, 26], 'the NOTAMS page is the Company NOTAMs\' last page and the SIGMET page the Weather Briefing\'s last page, on 26/26');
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

// ══ TC-189 Sprint 1b PR-3: every FlightKeys pill lands on its page top (Q24 = C, D-TBD-1b-3) ═══════════════════

test('TC-189-001 SYNTHETIC viewer: any headingTop on one page lands alike, the page top 16 px below the row (portrait and landscape); NavBlue on that page flush', async () => {
  const a = await imp(DOC());
  const v = rig(a.app, DOC());
  // page 2: the release (612 × 792, portrait); page 7: a briefing-sized page (841.9 × 595.3, landscape)
  const H5 = [0.01, 0.045, 0.5, 0.99, null];
  const list = [].concat(...[2, 7].map(n => H5.map((f, k) => ({ label: `P${n}-${k}`, pageNum: n, headingTop: f }))));
  run(a.app, `_ofpPills = ${JSON.stringify(list)}; clearOFPPanel(); loadOFPPanel()`);
  await flush(20);
  assert.deepEqual(v.labels(), list.map(p => p.label));
  const at = {};
  for (const p of list) {
    v.container.scrollTop = 0;                            // each tap from the document top
    v.tap(p.label);
    const d = pageTopBelowRow(v.container, p.pageNum);
    assert.ok(d >= 16 && d < 17, `${p.label} (headingTop ${p.headingTop}): the page top ${d} px below the row`);
    (at[p.pageNum] = at[p.pageNum] || []).push(v.container.scrollTop);
  }
  for (const n of [2, 7]) assert.equal(new Set(at[n]).size, 1, `page ${n}: one landing for every headingTop (${at[n]})`);
  const h = n => v.container.querySelector(`[data-page="${n}"]`).getBoundingClientRect().height;
  assert.ok(Math.abs(h(2) - h(7)) > 100, `two page heights (${h(2)}, ${h(7)}): a pad in proportion to the page cannot give 16 px on both`);
  // NEGATIVE control: an outline pill (NavBlue, no headingTop) to the same page lands flush with the row, no pad
  run(a.app, 'delete S.ofpFindings; delete S.ofpFormat; _ofpPills = null; clearOFPPanel(); loadOFPPanel()');
  const w = rig(a.app, DOC(), { outline: [{ title: 'ROOT', items: [{ title: 'Company Notams', dest: [{ i: 6 }] }] }] });
  a.app.loadOFPPanel(); await flush(20);
  assert.deepEqual(w.labels(), ['INTAMS']);
  w.tap('INTAMS');
  assert.equal(pageTopBelowRow(w.container, 7), 0, 'NavBlue: the page top flush with the row (unchanged)');
});

// SYNTHETIC briefing pages, as TC-187 builds them (test/rules/ofp-flightkeys-v120.test.js; D87: made-up identifiers):
// an airport block (name line, "APT" label + 24 pt ICAO badge, heading, one body line), a FIR block, a page with the
// running header and the footer "Page i of n <uuid>" (one uuid per briefing document).
const BW = 841.889, BH = 595.275, LC = 30.346;
const T = (str, x, y, h = 8) => ({ str, x, y, w: str.length * 4.8, h, font: 'f8' });
const bPage = (items, uuid, foot) => ({ width: BW, height: BH, items: [T('TST0001/KAAA-KBBB/2026-03-08/N000ZZ', 28.346, 19.877), T('2026-Mar-08 08:17', 747.2, 19.877),
  ...items, T(foot, 28.346, 579.398), T(uuid, 671.1, 579.398)] });
const aptBlock = (c, y, code, icao, role, head = 'RUNWAY', bodyLine = 'RWY 01/19 CLSD') => [
  T(`${code} - TESTPORT INTL`, c + 86.6, y, 9), T(`${role} 08 17:00 - 08 19:00`, c + 246, y, 9),
  T('APT', c + 9.7, y + 10.16, 9), T(icao, c + 12.6, y + 10.75, 24), T(head, c + 170, y + 30), T(bodyLine, c, y + 40)];
const firBlock = (c, y, name, code) => [T(name, c + 86.6, y, 9), T('FIR', c + 9.7, y + 8.8, 9), T(code, c + 12.6, y + 10.7, 24), T('SIGMET', c + 170, y + 30), T('NIL', c, y + 40)];
const NU = '00000000-0000-4000-8000-0000000000b1', WU = '00000000-0000-4000-8000-0000000000c1';
const CN = [T('COMPANY NOTAMS', LC + 141.7, 38.55, 12), T('GENERAL', LC + 172, 50.4), T('A0001/26 TEST COMPANY NOTAM', LC, 60)];
const TAF = icao => `TAF ${icao} 081100Z 0812/0912 24010KT P6SM SKC`;
// The release (p1–5), then the NOTAM pages, then the Weather Briefing: p(n) its first page with the departure block,
// p(n+1) the destination block and the FIR block. notam: the NOTAM document's pages (item lists), in order.
function briefingDoc(notam) {
  const nn = notam.length;
  const pages = [...notam.map((items, k) => bPage(items, NU, `Page ${k + 1} of ${nn}`)),
    bPage(aptBlock(LC, 41, 'AAA', 'KAAA', 'DEPARTURE', 'TAF', TAF('KAAA')), WU, 'Page 1 of 2'),
    bPage([...aptBlock(LC, 41, 'BBB', 'KBBB', 'DESTINATION', 'TAF', TAF('KBBB')), ...firBlock(LC, 300, 'TESTLAND FIR', 'ZZZZ')], WU, 'Page 2 of 2')];
  return { pages: S5.input(S5.release(), pages).pages.map(p => ({ n: p.page, width: p.width, height: p.height,
    items: p.items.map(({ str, x, y, w, h, font }) => ({ str, x, y, w, h, font })) })) };
}
const sectionsOf = app => plain(run(app, '_ofpParse(pdfRawText, pdfPages).sections'));

test('TC-189-002 SYNTHETIC: NOTAMS, WX, SIGMET on their own start pages (the first airport low on a shared page; the second airport and the FIR on the next page); a tap lands that page top', async () => {
  // p6: the Company NOTAMs, then the first airport block low on the page; p7: the second airport block.
  // p8: the Weather Briefing's departure block; p9: its destination block and the FIR block.
  const doc = briefingDoc([[...CN, ...aptBlock(LC, 400, 'AAA', 'KAAA', 'DEPARTURE')], aptBlock(LC, 60, 'BBB', 'KBBB', 'DESTINATION')]);
  const a = await imp(doc);
  const secs = sectionsOf(a.app), one = id => secs.filter(x => x.id === id);
  assert.deepEqual(['companyNotams', 'notamBriefing', 'weatherBriefing', 'hazardBriefing'].map(id => one(id).map(x => [x.startPage, x.endPage])),
    [[[6, 6]], [[6, 7]], [[8, 9]], [[9, 9]]], 'the module\'s sections (the synthetic layout is read as built)');
  assert.ok(one('notamBriefing')[0].headingTop > 0.5, 'the first airport block is in the lower half of its page');
  const pills = plain(peek(a.app, '_ofpPills')), pg = l => pills.find(x => x.label === l).pageNum;
  assert.deepEqual(pills.map(p => [p.label, p.pageNum]), [['OFP', 2], ['NOTAMS', 6], ['WX', 8], ['INTAMS', 6], ['SIGMET', 9]]);
  // NEGATIVE: never the second airport's page, never the next page; SIGMET never the Weather Briefing's start page
  assert.notEqual(pg('NOTAMS'), 7, 'NOTAMS: not the second airport\'s page');
  assert.notEqual(pg('WX'), 9, 'WX: not the second airport\'s page');
  assert.notEqual(pg('SIGMET'), 8, 'SIGMET: not the Weather Briefing\'s page');
  // in the viewer: each lands on the top of its own page, 16 px below the row (never the next page's top)
  const v = rig(a.app, doc);
  a.app.loadOFPPanel(); await flush(20);
  for (const l of ['NOTAMS', 'WX', 'SIGMET']) {
    v.container.scrollTop = 0;
    v.tap(l);
    const d = pageTopBelowRow(v.container, pg(l));
    assert.ok(d >= 16 && d < 17, `${l}: the top of page ${pg(l)} ${d} px below the row`);
    if (pg(l) < doc.pages.length) assert.ok(pageTopBelowRow(v.container, pg(l) + 1) > 100, `${l}: not the next page's top`);
  }
});

test('TC-189-003 SYNTHETIC, NEGATIVE: the first airport block on the page after the Company NOTAMs\' → NOTAMS on that page, not the Company NOTAMs\' page', async () => {
  // p6: the Company NOTAMs only; p7: the first airport block; p8: the second
  const doc = briefingDoc([CN, aptBlock(LC, 60, 'AAA', 'KAAA', 'DEPARTURE'), aptBlock(LC, 60, 'BBB', 'KBBB', 'DESTINATION')]);
  const a = await imp(doc);
  const secs = sectionsOf(a.app), one = id => secs.filter(x => x.id === id);
  assert.deepEqual([one('companyNotams')[0].startPage, one('notamBriefing')[0].startPage], [6, 7], 'the module\'s sections');
  const pills = plain(peek(a.app, '_ofpPills')), pg = l => pills.find(x => x.label === l).pageNum;
  assert.equal(pg('NOTAMS'), 7, 'the first airport block\'s page');
  assert.notEqual(pg('NOTAMS'), pg('INTAMS'), 'not the Company NOTAMs\' page');
  assert.notEqual(pg('NOTAMS'), 8, 'not the second airport\'s page');
  assert.equal(pg('INTAMS'), 6);
});
