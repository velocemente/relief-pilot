'use strict';
/**
 * Sprint 3 PR 3 (D-TBD-3-5, D-TBD-3-8; Sketches 8 and 6; scoping §2.6, R2 to R5; D107, D-TBD-6-8, D43): Highlight and
 * Copy in the reader. The app's own reader markup (from the built index.html) and its own listeners, in a small DOM with
 * a selection. All flights, airports (X___), FIRs and texts in the SYNTHETIC tests are made up. All times are UTC.
 *
 *   S3-H-01  steps a-d (Sketch 8): a selection shows "Copy | Highlight"; Highlight marks it yellow at once and opens the
 *            picker (yellow chosen, Done); a colour changes the mark at once, the picker stays; Done or a tap anywhere
 *            else closes the picker only, the mark stays in the colour shown, the reader stays open (rule 6 positive)
 *   S3-H-02  rule 6 negative: a tap away before Highlight leaves no mark; after it, a yellow mark; a new highlight is
 *            yellow whatever was chosen last
 *   S3-H-03  a selection over two items makes one highlight per item, each with its own check; two colours
 *   S3-H-04  saved as a position and a colour only; dropped (from the save, drawn nowhere) when its item changed: one
 *            character, the length, the ID, the item number; kept and not drawn while the PDF is missing
 *   S3-H-05  Copy: exactly the selected characters (the .raw-nb marks are not text), only in the tap on Copy; refused:
 *            nothing else; Remove takes the mark away and out of the save
 *   S3-H-06  drawn wherever the reader shows the item (an airport's NOTAMS, an evaluated row's text, Enroute Read all
 *            and a row's text); cards show none; the reader without highlights is as before; esc() on every piece
 *   S3-H-07  the closing rules of PR 1 and PR 2 hold (Done, a tap outside, Back to row, another flight)
 *   S3-F10   _rawRowItem: each copy of an ID printed twice is found by its own text; the ID alone would not
 *   S3-H-10… (fixtures, 26 FlightKeys packages by label): a highlight on the first NOTAM and weather items, two colours,
 *            survives Done, closing the flight and a reload; the save holds no printed text (TC-177-030's scan); the
 *            saved record changed: dropped at the read; the PDF missing: kept; the L15 copies by their own text; every
 *            Enroute FIR / Company text and every linked evaluated row in the reader is its item
 *
 * Fixture tests assert counts and labels only; no crew name, employee number, airport code or fixture text is printed
 * or asserted in the repository.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const vm     = require('vm');
const { loadApp, INDEX_HTML } = require('../harness');
const { findFixtures, readManifest, importFixture, fakePdfjs } = require('../lib/app-path');

const HTML = fs.readFileSync(INDEX_HTML, 'utf8');
const run  = (app, code) => vm.runInContext(code, app.sandbox);
const J    = JSON.stringify;
const plain = x => JSON.parse(JSON.stringify(x));

// ══ A small DOM with a selection ══════════════════════════════════════════════════════════════════════════════
const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
const enc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
class Text {
  constructor(t) { this.text = t; this.nodeType = 3; this.parentElement = null; }
  get textContent() { return this.text; } get html() { return enc(this.text); } cloneNode() { return new Text(this.text); }
}
class El {
  constructor(tag, at = {}) { this.nodeType = 1; this.tagName = tag.toUpperCase(); this.at = at; this.childNodes = []; this.parentElement = null; this.style = {}; this.scrollTop = 0; this.offsetWidth = 200; this.offsetHeight = 44; }
  get id() { return this.at.id || ''; } set id(v) { this.at.id = v; }
  get className() { return this.at.class || ''; } set className(v) { this.at.class = v; }
  hasAttribute(n) { return n in this.at; } getAttribute(n) { return n in this.at ? this.at[n] : null; }
  setAttribute(n, v) { this.at[n] = String(v); } removeAttribute(n) { delete this.at[n]; }
  get classList() {
    const l = () => this.className.split(/\s+/).filter(Boolean), put = x => { this.className = x.join(' '); };
    return { contains: c => l().includes(c), add: c => put([...new Set([...l(), c])]), remove: (...c) => put(l().filter(x => !c.includes(x))),
      toggle: (c, on) => put(on ? [...new Set([...l(), c])] : l().filter(x => x !== c)) };
  }
  get children() { return this.childNodes.filter(n => n instanceof El); }
  get previousElementSibling() { const k = this.parentElement ? this.parentElement.children : []; return k[k.indexOf(this) - 1] || null; }
  get nextElementSibling() { const k = this.parentElement ? this.parentElement.children : []; return k[k.indexOf(this) + 1] || null; }
  append(...n) { n.forEach(x => { x.parentElement = this; this.childNodes.push(x); }); }
  appendChild(n) { this.append(n); return n; }
  replaceChildren(...n) { this.childNodes = []; this.append(...n); }
  remove() { const p = this.parentElement; if (p) p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentElement = null; }
  cloneNode() { const e = new El(this.tagName, { ...this.at }); e.append(...this.childNodes.map(n => n.cloneNode())); return e; }
  get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
  set textContent(v) { this.childNodes = []; this.append(new Text(String(v))); }
  get html() { return `<${this.tagName.toLowerCase()}${Object.entries(this.at).map(([k, v]) => ` ${k}="${v}"`).join('')}>${this.innerHTML}</${this.tagName.toLowerCase()}>`; }
  get innerHTML() { return this.childNodes.map(n => n.html).join(''); }
  set innerHTML(s) {
    this.set = String(s);   // the HTML as the app wrote it
    this.childNodes = [];
    const stack = [this];
    for (const m of String(s).matchAll(/<!--[\s\S]*?-->|<\/[a-z0-9]+\s*>|<([a-z0-9]+)((?:\s+[^\s=>\/]+(?:="[^"]*")?)*)\s*(\/?)>|[^<]+/gi)) {
      const top = stack[stack.length - 1];
      if (m[0].startsWith('<!--')) continue;
      if (m[0].startsWith('</')) stack.pop();
      else if (m[1]) {
        const e = new El(m[1], Object.fromEntries([...m[2].matchAll(/([^\s=]+)(?:="([^"]*)")?/g)].map(a => [a[1], a[2] || ''])));
        top.append(e);
        if (!m[3] && !/^(br|wbr|input|hr|img|path)$/i.test(m[1])) stack.push(e);
      } else top.append(new Text(dec(m[0])));
    }
    assert.equal(stack.length, 1, 'balanced markup');
  }
  all() { return this.children.flatMap(c => [c, ...c.all()]); }
  matches(sel) {
    return sel.split(',').some(one => {
      const q = one.trim().match(/^\[id\^="([^"]+)"\] > (\w+)$/);
      if (q) return this.tagName === q[2].toUpperCase() && !!this.parentElement && this.parentElement.id.startsWith(q[1]);
      const m = one.trim().match(/^(\w*)((?:\.[\w-]+)*)$/);
      if (!m) throw new Error(`selector not supported here: ${one}`);
      return (!m[1] || m[1].toUpperCase() === this.tagName) && m[2].split('.').filter(Boolean).every(c => this.classList.contains(c));
    });
  }
  closest(sel) { for (let e = this; e; e = e.parentElement) if (e.matches(sel)) return e; return null; }
  querySelectorAll(sel) { return this.all().filter(e => e.matches(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getBoundingClientRect() { return { top: 300, bottom: 320, left: 40, width: 100, height: 20 }; }
  addEventListener() {}
}
// the reader as the built index.html has it (the overlay, the sheet, the callout)
const READER = HTML.slice(HTML.indexOf('<div class="oei-overlay" id="rawTextOverlay"'), HTML.indexOf('<!-- D-TBD-6-15'));

function page(app) {
  const root = new El('body');
  const p = { app, root, sel: null, copied: [], refuse: false };
  root.innerHTML = `<div id="airportGrid"></div><div id="noteBody"></div><div id="emptyAirports"></div>${READER}`;
  const byId = id => root.all().find(e => e.id === id) || null;
  const d0 = app.sandbox.document;
  app.sandbox.document = new Proxy(d0, { get: (t, k) => (k === 'body' ? root : k === 'createElement' ? (tag => new El(tag))
    : k === 'getElementById' ? (id => byId(id) || t.getElementById(id)) : t[k]) });
  app.sandbox.getSelection = () => p.sel;
  app.sandbox.navigator.clipboard = { writeText: t => { p.copied.push(t); return p.refuse ? Promise.reject(new Error('refused')) : Promise.resolve(); } };
  p.el = byId;
  const L = type => app.listeners.filter(l => l.on === 'document' && l.type === type);
  const capture = fn => [app.sandbox._hlDown, app.sandbox._hlClickGuard, app.sandbox._hlTap].includes(fn);
  // a tap as a browser runs it: the capture listeners, then the element's own onclick and its ancestors', then the rest
  p.tap = el => {
    const ev = { target: el, type: 'click', stopped: false, now: false, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.now = this.stopped = true; }, preventDefault() {} };
    L('pointerdown').filter(l => capture(l.fn)).forEach(l => l.fn(ev));
    L('pointerdown').filter(l => !capture(l.fn)).forEach(l => l.fn(ev));
    L('click').filter(l => capture(l.fn)).forEach(l => { if (!ev.now) l.fn(ev); });
    for (let e = el; e && !ev.stopped; e = e.parentElement) {
      const code = e.getAttribute('onclick');
      if (code) { app.sandbox.__ev = ev; app.sandbox.__this = e; run(app, code.replace(/\bevent\b/g, '__ev').replace(/\bthis\b/g, '__this')); }
    }
    if (!ev.stopped) L('click').filter(l => !capture(l.fn)).forEach(l => l.fn(ev));
  };
  // the characters a..z of the texts in the reader's body (offsets in its text), as a long press and drag selects them
  p.select = (a, z) => {
    const body = byId('rawTextBody'), nodes = [];
    const walk = n => { if (n instanceof Text) nodes.push(n); else n.childNodes.forEach(walk); };
    walk(body);
    const at = k => { let n = 0; for (const t of nodes) { if (k <= n + t.text.length) return [t, k - n]; n += t.text.length; } return [body, body.childNodes.length]; };
    const [sc, so] = at(a), [ec, eo] = at(z);
    p.sel = { isCollapsed: false, rangeCount: 1, removeAllRanges() { p.sel = null; },
      getRangeAt: () => ({ startContainer: sc, startOffset: so, endContainer: ec, endOffset: eo, getBoundingClientRect: () => ({ top: 300, bottom: 320, left: 40, width: 100 }) }) };
    L('selectionchange').forEach(l => l.fn({}));
  };
  p.unselect = () => { p.sel = null; L('selectionchange').forEach(l => l.fn({})); };
  p.body = () => byId('rawTextBody');
  p.bar = () => byId('rawHlBar');
  p.barOpen = () => !p.bar().hasAttribute('hidden');
  p.buttons = () => p.bar().querySelectorAll('button').map(b => b.getAttribute('aria-label') || b.textContent);
  p.button = name => p.bar().querySelectorAll('button').find(b => (b.getAttribute('aria-label') || b.textContent) === name);
  p.open = () => byId('rawTextOverlay').classList.contains('open');
  // the marks drawn: per highlight (its spans, one per word or space), its colour and its characters, in order
  p.marks = () => { const out = [];
    p.body().querySelectorAll('span.raw-hl').forEach(m => { const c = m.className.replace('raw-hl raw-hl-', ''), i = m.getAttribute('data-hl'), last = out[out.length - 1];
      if (last && last.i === i) last.t += m.textContent; else out.push({ i, c, t: m.textContent }); });
    return out.map(x => [x.c, x.t]); };
  // offset of the n-th reader text in the body's text
  p.startOf = n => { const t = p.body().children; let k = 0; for (const e of t) { if (e === t.filter(x => x.matches('pre.raw-reader-text'))[n]) return k; k += e.textContent.length; } return -1; };
  return p;
}
const saved = app => { const f = JSON.parse(app.sandbox.localStorage.getItem('rp_flights') || '[]'); return f.length ? f[0].state.highlights : undefined; };

// ══ SYNTHETIC flights ═════════════════════════════════════════════════════════════════════════════════════════
const fkN = (icao, id, body, win = '2026-Mar-01 00:00 - 2026-Mar-31 23:59') => `${icao} ${id}   ${win}\nCREATED:2026-Mar-01 01:23   FL: SFC - UNL\n${body}\n\n`;
const HEAD = n => `${' '.repeat(30)}${n}\n`;
const ITEMS = HEAD('RUNWAY') + fkN('XBBB', 'A0301/26', 'RWY 09 CLSD <WIP> & "Q" \'S\'') + fkN('XBBB', 'A0302/26', 'RWY 27 CLSD SYNTHETIC')
  + HEAD('TAXIWAY') + fkN('XBBB', 'A0303/26', 'TWY B CLSD SYNTHETIC');
const WX = `${' '.repeat(38)}TAF\nTAF XBBB 090900Z SYNTHETIC\n${' '.repeat(37)}METAR\nMETAR XBBB 090850Z SYNTHETIC\n${' '.repeat(38)}ATIS\nXBBB ATIS B\n`;
const FIR = fkN('XFIR', 'A0401/26', 'AIRSPACE SYNTHETIC ONE') + fkN('XFIR', 'A0402/26', 'AIRSPACE SYNTHETIC TWO');
const CO  = [fkN('XFIR', 'C0001/26', 'SUBJECT: SYNTHETIC\nCOMPANY TEXT ONE')];
function flight(o = {}) {
  const app = loadApp();
  run(app, 'resetStateForNewFlight()');
  Object.assign(app.S, { fltNum: 'XXX1/09', date: '09 MAR 26', outZ: '0900', offZ: '0920', origIcao: 'XAAA', destIcao: 'XBBB', etaDest: '1400',
    destEtaOffsetMins: 300, tripMinutes: 280, taxiMins: 20, acftType: 'B744', altData: [] });
  app.sandbox.window._flightDateISO = '2026-03-09';
  app.sandbox.__t = { n: o.notams || ITEMS, w: WX, f: FIR, c: CO, e: o.evaluated || o.notams || ITEMS };
  run(app, "Object.assign(airportData, { XAAA: { notams: '', weather: '' }, XBBB: { notams: __t.e, weather: '' } })");
  Object.assign(app.S, { ofpFormat: 'flightkeys', rawIndex: { apt: { XBBB: 'NW' }, fir: [{ code: 'XFIR', name: '', company: 1 }], haz: [] } });
  run(app, `_rawViews = { apt: { XBBB: { notams: __t.n, weather: __t.w, notamItems: _rawItems(__t.n), weatherParts: _rawWxParts(__t.w) } },
    fir: [{ code: 'XFIR', name: '', raw: __t.f, company: __t.c, items: _rawItems(__t.f), companyItems: __t.c.map(t => _rawItems(t)) }], haz: [] }`);
  run(app, '_tlBuild(); saveFlight()');
  const p = page(app);
  app.S.activePhase = 'enroute'; app.renderNote(); run(app, 'buildAirportCards()');
  const card = () => p.el('airportGrid').querySelectorAll('.apt-card').find(c => c.id === 'apc-XBBB');
  p.openApt = kind => { app.sandbox.__c = card(); run(app, `openAptRaw(__c.querySelector('.notam-group-label'), ${J(kind)})`); };
  p.card = card;
  return { app, p };
}
const shown = p => p.body().children.filter(e => e.matches('pre.raw-reader-text')).map(e => e.textContent);

test('S3-H-01 steps a-d (Sketch 8, rule 6 positive): Copy | Highlight; yellow at once and the picker; a colour at once, the picker stays; Done closes the picker only, the mark stays, the reader stays open', () => {
  const { app, p } = flight();
  p.openApt('N');
  const t0 = shown(p)[0], a = p.startOf(0) + t0.indexOf('RWY 09'), z = a + 'RWY 09 CLSD'.length;
  p.select(a, z);
  assert.deepEqual(p.buttons(), ['Copy', 'Highlight'], 'a: "Copy | Highlight", in that order');
  assert.equal(p.bar().all().filter(e => e.matches('span.raw-hl-sep')).length, 1, 'a: the divider between them');
  p.tap(p.button('Highlight'));
  assert.deepEqual(p.marks(), [['yellow', 'RWY 09 CLSD']], 'b: yellow at once, on the selected characters');
  assert.deepEqual(p.buttons(), ['Yellow', 'Blue', 'Violet', 'Teal', 'Done'], 'b: the picker: four colours and Done');
  assert.equal(p.button('Yellow').getAttribute('aria-pressed'), 'true', 'b: yellow chosen');
  assert.equal(p.sel, null, 'b: the selection ends');
  assert.equal(saved(app).length, 1, 'b: saved at once');
  p.tap(p.button('Blue'));
  assert.deepEqual(p.marks(), [['blue', 'RWY 09 CLSD']], 'c: the mark changes at once');
  assert.ok(p.barOpen() && p.button('Blue').getAttribute('aria-pressed') === 'true', 'c: the picker stays, blue chosen');
  assert.equal(saved(app)[0].c, 'blue', 'c: saved');
  p.tap(p.button('Teal')); p.tap(p.button('Blue'));
  p.tap(p.button('Done'));
  assert.equal(p.barOpen(), false, 'd: Done closes the picker');
  assert.ok(p.open(), 'd: the reader stays open');
  assert.deepEqual(p.marks(), [['blue', 'RWY 09 CLSD']], 'd: the mark in the colour shown');
  // d: a tap anywhere else (here outside the sheet) closes the picker only
  p.select(a + 1, z); p.tap(p.button('Highlight'));
  p.tap(p.el('rawTextOverlay'));
  assert.equal(p.barOpen(), false, 'd: a tap elsewhere closes the picker');
  assert.ok(p.open(), 'd: that tap does not close the reader');
  // done, and the reader opened again: the marks as shown (a later one drawn over an earlier)
  p.tap(p.el('rawTextOverlay'));
  assert.equal(p.open(), false, 'with nothing open, a tap outside closes the reader (PR 1)');
  p.openApt('N');
  assert.deepEqual(p.marks(), [['blue', 'R'], ['yellow', 'WY 09 CLSD']], 'the same characters, the colours shown');
});

test('S3-H-02 rule 6 negative: a tap away before Highlight leaves no mark; a tap away after it leaves a yellow mark; a new highlight starts yellow whatever was chosen last', () => {
  const { app, p } = flight();
  p.openApt('N');
  const before = p.body().innerHTML;
  p.select(p.startOf(1), p.startOf(1) + 8);
  assert.ok(p.barOpen());
  p.tap(p.body().children[0]); p.unselect();
  assert.equal(p.barOpen(), false, 'a tap elsewhere closes it');
  assert.deepEqual(p.marks(), [], 'nothing is marked');
  assert.equal(app.S.highlights, undefined, 'nothing saved'); assert.equal(saved(app), undefined);
  assert.equal(p.body().innerHTML, before, 'the reader as it was');
  assert.ok(p.open(), 'the reader stays open');
  p.select(p.startOf(1), p.startOf(1) + 8); p.tap(p.button('Highlight')); p.tap(p.button('Violet')); p.tap(p.button('Done'));
  p.select(p.startOf(2), p.startOf(2) + 8); p.tap(p.button('Highlight'));
  assert.equal(p.button('Yellow').getAttribute('aria-pressed'), 'true', 'yellow chosen, though violet was last');
  p.tap(p.body());
  assert.deepEqual(p.marks().map(m => m[0]), ['violet', 'yellow'], 'a tap away after Highlight: the yellow mark stays');
  assert.deepEqual(saved(app).map(x => x.c), ['violet', 'yellow']);
});

test('S3-H-03 a selection over two items makes one highlight per item, each with its own check; two colours both drawn', () => {
  const { app, p } = flight();
  p.openApt('N');
  const t = shown(p), a = p.startOf(0) + t[0].indexOf('CLSD'), z = p.startOf(1) + t[1].indexOf('RWY 27') + 6;
  p.select(a, z); p.tap(p.button('Highlight'));
  const h = plain(app.S.highlights);
  assert.equal(h.length, 2, 'one per item');
  assert.deepEqual(h.map(x => [x.b, x.g, x.id]), [['XBBB', 'N', 'A0301/26'], ['XBBB', 'N', 'A0302/26']]);
  assert.notEqual(h[0].h, h[1].h, 'each its own check number');
  assert.deepEqual(h.map(x => x.n), [t[0].length, t[1].length], 'each item\'s own length');
  assert.equal(h[1].s, 0, 'the second starts at its item\'s start');
  p.tap(p.button('Teal'));
  assert.deepEqual([...new Set(p.marks().map(m => m[0]))], ['teal'], 'the colour on both');
  p.tap(p.button('Done'));
  p.select(p.startOf(2), p.startOf(2) + 4); p.tap(p.button('Highlight')); p.tap(p.button('Done'));
  assert.deepEqual(saved(app).map(x => [x.id, x.c]), [['A0301/26', 'teal'], ['A0302/26', 'teal'], ['A0303/26', 'yellow']]);
  // Weather: the parts are the items (their sub-heading the ID)
  run(app, 'closeRawText()'); p.openApt('W');
  const w = shown(p);
  p.select(p.startOf(1), p.startOf(2) + 5); p.tap(p.button('Highlight'));
  assert.deepEqual(plain(app.S.highlights).slice(3).map(x => [x.g, x.id]), [['W', 'METAR'], ['W', 'TAF']], 'the METAR part and the TAF part');
  assert.ok(w.length === 3, 'premise: ATIS, METAR, TAF');
});

test('S3-H-04 saved as a position and a colour only; an item changed (one character, the length, the ID, the item number): dropped from the save and drawn nowhere; the PDF missing: kept, not drawn', () => {
  const mk = () => {
    const f = flight();
    f.p.openApt('N');
    const t = shown(f.p)[1], a = f.p.startOf(1) + t.indexOf('RWY 27');
    f.p.select(a, a + 'RWY 27 CLSD'.length); f.p.tap(f.p.button('Highlight')); f.p.tap(f.p.button('Done'));
    run(f.app, 'closeRawText()');
    return f;
  };
  const { app, p } = mk();
  assert.deepEqual(Object.keys(saved(app)[0]), ['b', 'g', 'k', 'id', 's', 'e', 'n', 'h', 'c'], 'the saved fields');
  const x = saved(app)[0];
  assert.deepEqual([x.b, x.g, x.id, x.c], ['XBBB', 'N', 'A0302/26', 'yellow']);
  ['k', 's', 'e', 'n', 'h'].forEach(k => assert.equal(typeof x[k], 'number', `${k}: a number`));
  assert.ok(!JSON.stringify(saved(app)).includes('RWY 27') && !JSON.stringify(saved(app)).includes('CLSD'), 'no character of the text');
  // the same views read again: kept
  run(app, '_hlCheck()'); assert.equal(saved(app).length, 1, 'the same item: kept');
  const reread = (f, notams) => { f.app.sandbox.__n = notams;
    run(f.app, '_rawViews = { ..._rawViews, apt: { XBBB: { ..._rawViews.apt.XBBB, notams: __n, notamItems: _rawItems(__n) } } }; _hlCheck()'); };
  const P2 = fkN('XBBB', 'A0302/26', 'RWY 27 CLSD SYNTHETIC');
  const changes = {
    'one character': ITEMS.replace('RWY 27 CLSD', 'RWY 27 CLSE'),
    'the length': ITEMS.replace(P2, fkN('XBBB', 'A0302/26', 'RWY 27 CLSD SYNTHETIC2')),
    'the ID': ITEMS.replace('A0302/26', 'A0312/26'),
    'the item number': fkN('XBBB', 'A0300/26', 'RWY 18 CLSD SYNTHETIC') + ITEMS,
  };
  for (const [what, notams] of Object.entries(changes)) {
    const f = mk();
    reread(f, notams);
    assert.equal(f.app.S.highlights, undefined, `${what}: dropped`);
    assert.equal(saved(f.app), undefined, `${what}: dropped from the save`);
    f.p.openApt('N');
    assert.deepEqual(f.p.marks(), [], `${what}: drawn nowhere`);
    assert.ok(shown(f.p).some(s => s.includes('RWY 27 CLS')), `${what}: premise, the text still shown`);
  }
  // the PDF missing: kept in the save, not drawn; read again as before: drawn again
  const f = mk(), views = run(f.app, '_rawViews');
  run(f.app, '_rawViews = { missing: true }; _hlCheck()');
  assert.equal(saved(f.app).length, 1, 'the PDF missing: kept');
  f.p.openApt('N');
  assert.deepEqual(shown(f.p), ['RAW not available \u2013 re-import the package']);
  assert.deepEqual(f.p.marks(), [], 'not drawn');
  assert.equal(f.p.buttons().length, 0, 'premise: nothing open');
  f.p.select(0, 5); assert.deepEqual(f.p.buttons(), ['Copy'], 'no printed item: Copy only');
  run(f.app, 'closeRawText()'); f.app.sandbox.__v = views; run(f.app, '_rawViews = __v; _hlCheck()');
  f.p.openApt('N'); assert.deepEqual(f.p.marks(), [['yellow', 'RWY 27 CLSD']], 'read again: drawn');
  // a new flight or an import: none (resetStateForNewFlight)
  run(f.app, 'resetStateForNewFlight()'); assert.equal(f.app.S.highlights, undefined, 'reset: none');
  assert.equal(p.open(), false);
});

test('S3-H-05 Copy (R5): exactly the selected characters, the .raw-nb marks are not text, only in the tap on Copy, the callout closes; refused: nothing else. Remove: the mark and the save gone', () => {
  const { app, p } = flight();
  p.openApt('N');
  const t = shown(p), a = p.startOf(0) + t[0].indexOf('2026-Mar-09 09:00'), z = p.startOf(1) + 10;
  assert.ok(p.body().children[0].all().some(e => e.matches('span.raw-nb')), 'premise: the text has .raw-nb marks');
  p.select(a, z);
  assert.deepEqual(p.copied, [], 'a selection copies nothing');
  run(app, '_hlCopy()'); run(app, "_hlCopy({ type: 'selectionchange' })");
  assert.deepEqual(p.copied, [], 'Copy outside a tap does nothing');
  p.tap(p.button('Copy'));
  assert.deepEqual(p.copied, [(t[0] + t[1]).slice(a - p.startOf(0), z - p.startOf(0))], 'exactly the selected characters');
  assert.equal(p.barOpen(), false, 'the callout closes');
  assert.equal(app.S.highlights, undefined, 'Copy marks nothing');
  run(app, "_hlCopy({ type: 'click' })"); assert.equal(p.copied.length, 1, 'no callout open: nothing');
  // refused by the clipboard: nothing else happens
  p.refuse = true; const html = p.body().innerHTML;
  p.select(a, z); p.tap(p.button('Copy'));
  assert.equal(p.copied.length, 2); assert.equal(p.barOpen(), false); assert.ok(p.open()); assert.equal(p.body().innerHTML, html);
  // Remove: a tap on a mark offers Remove; a tap elsewhere keeps it; Remove takes it away and out of the save
  p.select(p.startOf(2), p.startOf(2) + 10); p.tap(p.button('Highlight')); p.tap(p.button('Done'));
  p.select(p.startOf(1), p.startOf(1) + 10); p.tap(p.button('Highlight')); p.tap(p.button('Done'));
  assert.equal(saved(app).length, 2);
  const mark = () => p.body().children.filter(e => e.matches('pre.raw-reader-text'))[1].querySelector('span.raw-hl');
  p.tap(mark());
  assert.deepEqual(p.buttons(), ['Remove'], 'a tap on a highlight: Remove');
  p.tap(p.body()); assert.equal(p.barOpen(), false); assert.equal(saved(app).length, 2, 'a tap elsewhere: kept');
  p.tap(mark()); p.tap(p.button('Remove'));
  assert.equal(mark(), null, 'the mark gone');
  assert.deepEqual(saved(app).map(x => x.id), ['A0303/26'], 'out of the save; the other stays');
  p.tap(p.body().querySelector('span.raw-hl')); p.tap(p.button('Remove'));
  assert.equal(app.S.highlights, undefined, 'the last one: no highlights left in S');
  assert.equal(saved(app), undefined, 'nor in the save');
  assert.equal(p.copied.length, 2, 'nothing copied but by Copy');
});

test('S3-H-06 drawn wherever the reader shows the item (an airport\'s NOTAMS and an evaluated row\'s text; Enroute Read all and a row\'s text); cards show none; without highlights the reader as before; esc() on every piece', () => {
  const { app, p } = flight();
  p.openApt('N');
  const plainHtml = p.body().innerHTML;
  // esc(): made up <, & and quotes, highlighted across them
  const t = shown(p)[0], a = p.startOf(0) + t.indexOf('<WIP>'), z = p.startOf(0) + t.indexOf("'S'") + 3;
  p.select(a, z); p.tap(p.button('Highlight')); p.tap(p.button('Done'));
  const pre0 = p.body().children[0];
  assert.equal(pre0.textContent, t, 'shown as printed');
  assert.ok(pre0.set.includes('&lt;WIP&gt;') && pre0.set.includes('&amp;') && pre0.set.includes('&quot;Q&quot;') && !/<WIP|"Q"/.test(pre0.set), 'escaped');
  assert.deepEqual(p.marks(), [['yellow', '<WIP> & "Q" \'S\'']]);
  assert.ok(pre0.all().every(e => e.matches('span.raw-nb') || e.matches('span.raw-hl')), 'no element from the text');
  assert.equal(run(app, `_rawHtml('<b>&"\\'-x <i>', [{ a: 0, z: 6, i: 0, c: 'teal' }, { a: 9, z: 11, i: 1, c: 'blue' }])`),
    '<span class="raw-nb"><span class="raw-hl raw-hl-teal" data-hl="0">&lt;b&gt;&amp;&quot;\'</span>-x</span> <span class="raw-hl raw-hl-blue" data-hl="1">&lt;i</span>&gt;', 'esc() on each piece');
  // the other items as before
  const others = p.body().children.slice(1).map(e => e.html).join('');
  run(app, 'closeRawText()'); app.sandbox.__h = app.S.highlights; delete app.S.highlights; p.openApt('N');
  assert.equal(p.body().innerHTML, plainHtml, 'without highlights: as before');
  assert.equal(p.body().children.slice(1).map(e => e.html).join(''), others, 'the items without one: as before');
  run(app, 'closeRawText(); S.highlights = __h');
  // an evaluated row's text (the same item) in the reader
  const rowPre = p.card().querySelectorAll('pre.notam-raw-text').find(e => e.textContent.trim() === t.trim());
  assert.ok(rowPre, 'premise: an evaluated row with the item\'s text');
  assert.equal(p.card().querySelectorAll('span.raw-hl').length, 0, 'the card shows none');
  app.sandbox.__el = rowPre; run(app, "openRawText('T', __el)");
  assert.deepEqual(p.marks(), [['yellow', '<WIP> & "Q" \'S\'']], 'on the row\'s text: the same characters');
  run(app, 'closeRawText()');
  // Enroute: Read all of the FIR group, then the same item from its row; the Company group
  p.el('noteBody').innerHTML = run(app, 'renderEnrouteRaw()');
  const groups = p.el('noteBody').querySelectorAll('.notam-group');
  p.tap(groups[0].querySelector('button.raw-read-all'));
  assert.equal(shown(p).length, 2, 'premise: the FIR group\'s two items');
  const f1 = p.startOf(1) + shown(p)[1].indexOf('AIRSPACE');
  p.select(f1, f1 + 8); p.tap(p.button('Highlight')); p.tap(p.button('Violet')); p.tap(p.button('Done'));
  assert.deepEqual(plain(app.S.highlights).slice(-1).map(x => [x.b, x.g, x.id, x.c]), [['XFIR', 'F0', 'A0402/26', 'violet']]);
  run(app, 'closeRawText()');
  app.sandbox.__el = groups[0].querySelectorAll('pre.notam-raw-text')[1]; run(app, "openRawText('T', __el)");
  assert.deepEqual(p.marks(), [['violet', 'AIRSPACE']], 'the row\'s text: drawn');
  run(app, 'closeRawText()');
  p.tap(groups[1].querySelector('button.raw-read-all'));
  const c0 = shown(p)[0].indexOf('COMPANY');
  p.select(c0, c0 + 7); p.tap(p.button('Highlight'));
  assert.deepEqual(plain(app.S.highlights).slice(-1).map(x => [x.b, x.g, x.id]), [['XFIR', 'C0', 'C0001/26']]);
  assert.equal(groups.flatMap(g => g.querySelectorAll('span.raw-hl')).length, 0, 'the Enroute cards show none');
  // a text that is no printed item (Remarks Weather): Copy only
  run(app, 'closeRawText()');
  const rw = new El('pre', { class: 'notam-raw-text' }); rw.append(new Text('REMARKS SYNTHETIC')); app.sandbox.__el = rw;
  run(app, "openRawText('T', __el)"); p.select(0, 7);
  assert.deepEqual(p.buttons(), ['Copy'], 'no printed item: Copy only, nothing to save');
});

test('S3-H-07 the closing rules of PR 1 and PR 2 hold: Done, a tap outside, Back to row and another flight close the reader and the callout', () => {
  const { app, p } = flight();
  p.openApt('N'); p.select(p.startOf(0), p.startOf(0) + 5);
  p.tap(p.el('rawTextOverlay').querySelector('button.oei-cancel-btn'));
  assert.ok(p.open() && !p.barOpen(), 'with the callout open, a tap on Done closes the callout only');
  p.tap(p.el('rawTextOverlay').querySelector('button.oei-cancel-btn'));
  assert.equal(p.open(), false, 'then Done closes the reader');
  p.openApt('N'); p.tap(p.el('rawTextOverlay')); assert.equal(p.open(), false, 'a tap outside');
  // Back to row after a row's link
  const link = p.card().querySelectorAll('button.raw-row-link')[0];
  assert.ok(link, 'premise: a row link');
  p.tap(link); assert.ok(p.open() && !p.el('rawTextBack').hasAttribute('hidden'), 'the link opens the reader, Back to row shown');
  p.select(p.startOf(0), p.startOf(0) + 5); p.tap(p.button('Highlight'));
  p.tap(p.el('rawTextBack')); assert.ok(p.open() && !p.barOpen(), 'the picker open: that tap closes the picker only');
  p.tap(p.el('rawTextBack')); assert.equal(p.open(), false, 'Back to row');
  // another flight: the reader and the callout close
  p.openApt('N'); p.select(p.startOf(0), p.startOf(0) + 5);
  run(app, '_loadSeq++; renderNote()');
  assert.equal(p.open(), false, 'another flight'); assert.equal(p.barOpen(), false, 'and the callout');
});

test('S3-F10 _rawRowItem: each copy of an ID printed twice is found by its own text, never by the ID alone (SYNTHETIC, D43)', () => {
  const W = '2026-Mar-01 00:00 - 2026-Mar-31 23:59';
  const twice = HEAD('RUNWAY') + fkN('XBBB', 'A0605/26', 'RWY 09 ILS U/S SYNTHETIC', W) + fkN('XBBB', 'A0602/26', 'TWY B CLSD', W)
    + HEAD('TAXIWAY') + fkN('XBBB', 'A0605/26', 'RWY 27 ILS U/S SYNTHETIC', W);
  const { app } = flight({ notams: twice });
  const items = run(app, '_rawViews.apt.XBBB.notamItems.map((x, k) => [k, x.kind, x.id, _rawViews.apt.XBBB.notams.slice(x.at, x.end)])').filter(x => x[2] === 'A0605/26');
  assert.equal(items.length, 2, 'premise: the ID printed twice');
  for (const [k, , , text] of items) assert.equal(run(app, `_rawRowItem('XBBB', ${J(text)})`), k, `copy ${k}: its own item`);
  assert.notEqual(items[0][0], items[1][0]);
});

// ══ Fixtures: the 26 FlightKeys packages, by label ═══════════════════════════════════════════════════════════
const FIX = findFixtures(process.env.PB_FIXTURES || null);
const fixtureTest = (name, fn) => test(name, async () => { assert.ok(FIX, 'fixtures not found (set PB_FIXTURES or clone pilotbrief-fixtures beside the repo)'); return fn(); });
const LBL = Object.fromEntries(Object.entries(require('../rules/data/ofp-flightkeys-v0.3.0-baseline.json').fixtures).map(([id, b]) => [id, b.label]));
const fk = () => readManifest(FIX).fixtures.filter(f => f.format === 'flightkeys');
const items = fx => JSON.parse(fs.readFileSync(require('path').join(FIX, fx.files.items), 'utf8'));
async function settle(app, done) { for (let i = 0; i < 200 && !done(); i++) await new Promise(r => setImmediate(r)); }
async function reopened(fx, storage, { pdf = true } = {}) {
  const app = loadApp({ storageData: { rp_flights: storage } });
  app.sandbox.pdfjsLib = fakePdfjs(items(fx));
  app.sandbox.loadPdfJs = async () => {};
  run(app, `_pdfDb.get = () => Promise.resolve(${pdf ? 'new ArrayBuffer(8)' : 'null'})`);
  app.loadFlight(app.getFlights()[0]);
  await settle(app, () => run(app, '_rawViews !== null'));
  return app;
}
// the first carded airport with printed NOTAM items and weather parts
const firstApt = app => app.getAllAirports().map(a => a.icao).find(i => run(app, `!!(_rawViews.apt[${J(i)}] && Array.isArray(_rawViews.apt[${J(i)}].notamItems) && Array.isArray(_rawViews.apt[${J(i)}].weatherParts))`));
function openApt(app, p, icao, kind) { app.sandbox.__c = { closest: () => ({ id: 'apc-' + icao }) }; run(app, `openAptRaw(__c, ${J(kind)})`); return p; }
// some characters of a printed text to select: from its second line of 6 characters or more (else its first), at most 24
const inner = t => { const ls = t.split('\n').map(l => l.trim()).filter(l => l.length >= 6); const l = ls[1] || ls[0] || t.trim();
  const a = t.indexOf(l); return [a, a + Math.min(l.length, 24)]; };

fixtureTest('S3-H-10 (26 packages, rule 6 positive) the first NOTAM and weather items highlighted in two colours survive Done, closing the flight and a reload, on the same characters; the save holds no printed text (TC-177-030 scan)', async () => {
  let n = 0;
  for (const fx of fk()) {
    const imp = await importFixture(fx, FIX), app = imp.app, p = page(app), icao = firstApt(app);
    assert.ok(icao, `${LBL[fx.id]}: premise, an airport with items`);
    const before = JSON.parse(app.sandbox.localStorage.getItem('rp_flights'));
    const want = [];
    for (const [kind, colour] of [['N', 'blue'], ['W', 'violet']]) {
      openApt(app, p, icao, kind);
      const t = shown(p)[0], [a, z] = inner(t);
      p.select(p.startOf(0) + a, p.startOf(0) + z); p.tap(p.button('Highlight')); p.tap(p.button(colour[0].toUpperCase() + colour.slice(1))); p.tap(p.button('Done'));
      want.push([colour, t.slice(a, z)]);
      assert.deepEqual(p.marks(), [want[want.length - 1]], `${LBL[fx.id]} ${kind}`);
      p.tap(p.el('rawTextOverlay').querySelector('button.oei-cancel-btn'));
      assert.equal(p.open(), false);
    }
    const storage = app.sandbox.localStorage.getItem('rp_flights'), after = JSON.parse(storage);
    // the scan: the save is as before but for S.highlights, whose values are positions, a code, an ID, a colour
    const h = after[0].state.highlights;
    assert.equal(h.length, 2, `${LBL[fx.id]}: two saved`);
    const rest = x => { const y = plain(x); delete y[0].at; delete y[0].state.highlights; return y; };
    assert.deepEqual(rest(after), rest(before), `${LBL[fx.id]}: nothing else in the save changed`);
    h.forEach((x, i) => {
      assert.deepEqual(Object.keys(x), ['b', 'g', 'k', 'id', 's', 'e', 'n', 'h', 'c']);
      assert.equal(x.b, icao); assert.equal(x.g, ['N', 'W'][i]);
      assert.ok(/^[A-Z]\d{1,4}\/\d{2}$/.test(x.id) || ['ATIS', 'METAR', 'TAF'].includes(x.id), 'an ID or a sub-heading');
      ['k', 's', 'e', 'n', 'h'].forEach(k => assert.ok(Number.isInteger(x[k]), k));
    });
    want.forEach(([, t]) => assert.ok(!JSON.stringify(h).includes(t) && !JSON.stringify(h).includes(t.slice(0, 8)), `${LBL[fx.id]}: no highlighted text in the save`));
    // closing the flight and a reload: the same characters, the same colours
    const app2 = await reopened(fx, storage), p2 = page(app2);
    assert.deepEqual(plain(app2.S.highlights), h, `${LBL[fx.id]}: kept at the read`);
    for (const [k, kind] of [[0, 'N'], [1, 'W']]) { openApt(app2, p2, icao, kind); assert.deepEqual(p2.marks(), [want[k]], `${LBL[fx.id]} ${kind}: after a reload`); run(app2, 'closeRawText()'); }
    n++;
  }
  console.log(`S3-H-10: ${n} packages, 2 highlights each, back after a reload`);
  assert.equal(n, 26);
});

fixtureTest('S3-H-11 (rule 6 negative, the real read): a saved highlight whose item no longer matches (check number, ID, length, item number) is dropped at the read, from the save, drawn nowhere; the PDF missing: kept and not drawn; a revised OFP: test/unit/ofp-revision.test.js', async () => {
  const fx = fk().find(f => LBL[f.id] === 'L05'), imp = await importFixture(fx, FIX), app = imp.app, p = page(app), icao = firstApt(app);
  openApt(app, p, icao, 'N');
  const [a, z] = inner(shown(p)[0]);
  p.select(p.startOf(0) + a, p.startOf(0) + z); p.tap(p.button('Highlight')); p.tap(p.button('Done'));
  const good = app.sandbox.localStorage.getItem('rp_flights');
  for (const [what, edit] of [['check number', x => { x.h = (x.h + 1) >>> 0; }], ['ID', x => { x.id = 'Z9999/99'; }], ['length', x => { x.n += 1; }], ['item number', x => { x.k += 1; }]]) {
    const f = JSON.parse(good); edit(f[0].state.highlights[0]);
    const app2 = await reopened(fx, JSON.stringify(f)), p2 = page(app2);
    assert.equal(app2.S.highlights, undefined, `${what}: dropped`);
    assert.equal(saved(app2), undefined, `${what}: out of the save`);
    openApt(app2, p2, icao, 'N'); assert.deepEqual(p2.marks(), [], `${what}: drawn nowhere`);
  }
  const app3 = await reopened(fx, good, { pdf: false }), p3 = page(app3);
  assert.equal(run(app3, '_rawViews.missing'), true, 'premise: the PDF missing');
  assert.equal(saved(app3).length, 1, 'the PDF missing: kept'); assert.equal(app3.S.highlights.length, 1);
  openApt(app3, p3, icao, 'N'); assert.deepEqual(p3.marks(), [], 'not drawn');
});

fixtureTest('S3-F10 (L15) each copy of an ID printed twice is found by its own text: a row matched by the ID alone would take the wrong copy for one of them', async () => {
  const fx = fk().find(f => LBL[f.id] === 'L15'), imp = await importFixture(fx, FIX), app = imp.app;
  let pairs = 0;
  for (const icao of run(app, 'Object.keys(_rawViews.apt)')) {
    const list = run(app, `(function(v){return Array.isArray(v.notamItems)?v.notamItems.map((x,k)=>[k,x.kind,x.id,v.notams.slice(x.at,x.end)]):[]})(_rawViews.apt[${J(icao)}])`).filter(x => x[1] === 'item');
    const byId = new Map();
    list.forEach(x => byId.set(x[2], [...(byId.get(x[2]) || []), x]));
    for (const copies of byId.values()) {
      if (copies.length < 2 || new Set(copies.map(c => c[3].trim())).size < copies.length) continue;
      pairs++;
      // as an evaluated row on its airport (the row's text: the item's text), each copy gives its own item
      run(app, `S.rawIndex.apt[${J(icao)}] = S.rawIndex.apt[${J(icao)}] || 'N'`);
      for (const [k, , , text] of copies) assert.equal(run(app, `_rawRowItem(${J(icao)}, ${J(text)})`), k, 'its own copy');
    }
  }
  console.log(`S3-F10: ${pairs} IDs printed twice with two texts (L15), each copy by its own text`);
  assert.ok(pairs >= 1, `premise: ${pairs}`);
});

fixtureTest('S3-H-12 (26 packages) every Enroute FIR and Company text and every linked evaluated row, opened in the reader, is its own printed item (a highlight there is saved on it)', async () => {
  const T = { fir: 0, company: 0, rows: 0, none: 0 };
  for (const fx of fk()) {
    const imp = await importFixture(fx, FIX), app = imp.app, p = page(app);
    p.el('noteBody').innerHTML = run(app, 'renderEnrouteRaw()');
    for (const g of p.el('noteBody').querySelectorAll('.notam-group')) {
      const label = g.querySelector('.notam-group-label').textContent.trim();
      const kind = /^FIR .* NOTAMs$/.test(label) ? 'fir' : label === 'Company NOTAMs' ? 'company' : null;
      if (!kind) continue;
      for (const el of g.querySelectorAll('pre.notam-raw-text')) {
        app.sandbox.__el = el;
        const seg = run(app, '(function(s){return s && [s.blk.g, s.blk.text.slice(s.base + s.lo, s.base + s.hi) === __el.textContent.slice(s.lo, s.hi)]})(_hlSegOfCard(__el))');
        if (!seg) { T.none++; continue; }
        assert.equal(seg[0][0], kind === 'fir' ? 'F' : 'C'); assert.equal(seg[1], true, 'its own text');
        T[kind]++;
      }
    }
    p.el('airportGrid').innerHTML = run(app, 'getAllAirports().map(a => `<div class="apt-card" id="apc-${a.icao}">${renderAptIssues(evalAirport(a.icao, a.eta, (airportData[a.icao]||{}).notams||"", (airportData[a.icao]||{}).weather||"", a.wxWindow, a.role, S.acftType), null, a.icao)}</div>`).join("")');
    for (const b of p.el('airportGrid').querySelectorAll('button.raw-row-link')) {
      const el = b.previousElementSibling; app.sandbox.__el = el;
      const ok = run(app, '(function(s){return !!s && s.blk.g === "N" && s.blk.text.slice(s.base + s.lo, s.base + s.hi) === __el.textContent.slice(s.lo, s.hi)})(_hlSegOfCard(__el))');
      if (ok) T.rows++; else T.none++;
    }
  }
  console.log(`S3-H-12: FIR texts ${T.fir}, Company texts ${T.company}, linked rows ${T.rows}, not an item ${T.none}`);
  assert.equal(T.none, 0, 'every one is its item');
  assert.ok(T.fir > 900 && T.rows === 1360, `premise: ${J(T)}`);
});
