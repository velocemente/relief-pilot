'use strict';
/**
 * Sprint 2b PR 4 (D-TBD-2a-2, D-TBD-2a-5, D-TBD-2b-14 Sketch 18, D-TBD-2b-15): a tap on a printed NOTAM or weather
 * text with a line too long for its place opens it in a bottom sheet; the text box has 6 px side margins.
 * S3 PR 1 (D-TBD-3-1, Sketch 2 without the switch): the sheet is the reader: the text at 15 px at every width (no
 * shrink-to-fit), wrapping at a space; "Read all" opens every item of a group, a line between them. The app's own
 * markup and its own tap listener, in a small DOM whose texts are laid out with Menlo's character width (0.602 of the
 * size). All flights, airports (X___) and texts are SYNTHETIC. All times are UTC.
 *
 *   1  every kind of text opens (FlightKeys and NavBlue), with its title and its text, character for character, escaped
 *   2  the text decides: a line that does not fit in place opens, a text that fits does not, at each width
 *   3  the size: 15 px at every width, set by the style sheet only; the window changing changes nothing; not known: opens
 *   3a "Read all": every item of the group in printed order, the type headings as labels, escaped; nothing else opens it
 *   4  RAW not available, an empty text and selected text open nothing
 *   5  (rule 6) a pending airport alert, its cause text, the statuses and the rows are the same after the tap
 *   6  closing: Done, a tap outside, another flight, an import; a redraw of the same flight leaves it open
 *      (a revised OFP: test/unit/ofp-revision.test.js)
 *   7  the look: the OFP Alerts sheet's classes, the grey box, the margins; the reader text's style
 * S3 PR 2 (D-TBD-3-20, D-TBD-3-4; Sketch 7 B, Sketch 4): an airport card's Weather and NOTAMS are no printed text on the
 * card: their header opens the reader on the whole group (3a, was "Read all"); the printed text in place used in 2, 4
 * and 8 is the Remarks Weather block (still on the card). 3b: "Show in NOTAMS list" under an evaluated row's text, and
 * "Back to row".
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const vm     = require('vm');
const { loadApp, INDEX_HTML } = require('../harness');

const HTML = fs.readFileSync(INDEX_HTML, 'utf8');
const SYN  = fs.readFileSync(path.join(__dirname, '..', 'synthetic', 'SYNTHETIC-o68-filed-nat-not-in-message.txt'), 'utf8');
const run  = (app, code) => vm.runInContext(code, app.sandbox);
const ADV  = 0.602;   // Menlo's (and DejaVu Sans Mono's) character width, as a part of the size

// ══ A small DOM: the app's markup as elements, with a layout for the printed texts ══
const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
const enc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
class Text { constructor(t) { this.text = t; } get textContent() { return this.text; } get html() { return enc(this.text); } cloneNode() { return new Text(this.text); } }
class El {
  constructor(page, tag, at = {}) { this.page = page; this.tagName = tag.toUpperCase(); this.at = at; this.childNodes = []; this.parentElement = null; this.style = {}; this.scrollTop = 0; }
  get id() { return this.at.id || ''; } set id(v) { this.at.id = v; }
  get className() { return this.at.class || ''; } set className(v) { this.at.class = v; }
  hasAttribute(n) { return n in this.at; } getAttribute(n) { return n in this.at ? this.at[n] : null; }
  setAttribute(n, v) { this.at[n] = String(v); this.page.note(this, n); } removeAttribute(n) { delete this.at[n]; this.page.note(this, n); }
  get classList() {
    const l = () => this.className.split(/\s+/).filter(Boolean), put = x => { this.className = x.join(' '); };
    return { contains: c => l().includes(c), add: c => put([...new Set([...l(), c])]), remove: (...c) => put(l().filter(x => !c.includes(x))),
      toggle: (c, on) => put(on ? [...new Set([...l(), c])] : l().filter(x => x !== c)) };
  }
  get children() { return this.childNodes.filter(n => n instanceof El); }
  get previousElementSibling() { const k = this.parentElement ? this.parentElement.children : []; return k[k.indexOf(this) - 1] || null; }
  get nextElementSibling() { const k = this.parentElement ? this.parentElement.children : []; return k[k.indexOf(this) + 1] || null; }
  append(...n) { n.forEach(x => { if (x instanceof El) x.parentElement = this; this.childNodes.push(x); }); }
  appendChild(n) { this.append(n); return n; }
  replaceChildren(...n) { this.childNodes = []; this.append(...n); }
  remove() { const p = this.parentElement; if (p) p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentElement = null; }
  cloneNode() { const e = new El(this.page, this.tagName, { ...this.at }); e.append(...this.childNodes.map(n => n.cloneNode())); return e; }
  get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
  set textContent(v) { this.childNodes = [new Text(String(v))]; }
  get html() { return `<${this.tagName}${Object.entries(this.at).map(([k, v]) => ` ${k}="${v}"`).join('')}>${this.innerHTML}</>`; }
  get innerHTML() { return this.childNodes.map(n => n.html).join(''); }
  set innerHTML(s) {
    this.childNodes = [];
    const stack = [this];
    for (const m of s.matchAll(/<!--[\s\S]*?-->|<\/[a-z0-9]+\s*>|<([a-z0-9]+)((?:\s+[^\s=>\/]+(?:="[^"]*")?)*)\s*(\/?)>|[^<]+/gi)) {
      const top = stack[stack.length - 1];
      if (m[0].startsWith('<!--')) continue;
      if (m[0].startsWith('</')) stack.pop();
      else if (m[1]) {
        const e = new El(this.page, m[1], Object.fromEntries([...m[2].matchAll(/([^\s=]+)(?:="([^"]*)")?/g)].map(a => [a[1], a[2] || ''])));
        top.append(e);
        if (!m[3] && !/^(br|wbr|input|hr|img)$/i.test(m[1])) stack.push(e);
      } else top.append(new Text(dec(m[0])));
    }
    assert.equal(stack.length, 1, 'balanced markup');
  }
  all() { return this.children.flatMap(c => [c, ...c.all()]); }
  // the forms the app uses here: tag.class, .class, [id^="x"] > tag
  matches(sel) {
    return sel.split(',').some(one => {
      const p = one.trim().match(/^\[id\^="([^"]+)"\] > (\w+)$/);
      if (p) return this.tagName === p[2].toUpperCase() && !!this.parentElement && this.parentElement.id.startsWith(p[1]);
      const m = one.trim().match(/^(\w*)((?:\.[\w-]+)*)$/);
      if (!m) throw new Error(`selector not supported here: ${one}`);
      return (!m[1] || m[1].toUpperCase() === this.tagName) && m[2].split('.').filter(Boolean).every(c => this.classList.contains(c));
    });
  }
  closest(sel) { for (let e = this; e; e = e.parentElement) if (e.matches(sel)) return e; return null; }
  querySelectorAll(sel) { return this.all().filter(e => e.matches(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  addEventListener() {}
  getBoundingClientRect() { return this.page.rect(this); }
}

// The side padding of the text box, from the built style sheet.
const boxPad = () => parseFloat(HTML.match(/\n\.notam-raw-text \{[^}]*?padding: var\(--sp2\) ([^;]+);/)[1]);
// The page at a window width: #airportGrid and #noteBody with the app's markup, the sheet, the ruler's layout.
function page(app, width) {
  const p = { width, sel: null, broken: false, els: {}, seen: [] };
  p.note = (target, name) => p.seen.forEach(o => { if (o.on.has(target) && o.on.get(target).attributeFilter.includes(name)) o.q.push({ target }); });
  app.sandbox.MutationObserver = class { constructor() { this.on = new Map(); this.q = []; p.seen.push(this); } observe(t, o) { this.on.set(t, o); } takeRecords() { return this.q.splice(0); } disconnect() { this.on.clear(); } };
  const root = new El(p, 'body');
  for (const id of ['airportGrid', 'noteBody', 'emptyAirports', 'rawTextOverlay', 'rawTextBack', 'rawTextTitle', 'rawTextBox', 'rawTextBody']) { p.els[id] = new El(p, 'div', { id }); root.append(p.els[id]); }
  // the text box in place, as measured in a browser: the window less 82 px on the airport card, less 74 up to 440 px
  p.room = el => (el.matches('.notam-raw-text') ? p.width - (p.width > 440 ? 82 : 74) - 2 * boxPad() : p.width - 74);
  p.rect = el => {
    if (p.broken) throw new Error('no layout');
    if (el === p.els.rawTextBody) return { width: p.width - 2 * 8 - 2 * 6 };
    if (el.style.cssText) {   // the ruler: a line breaks after as many characters as fit; the spaces at its end hang
      const per = Math.floor(parseFloat(el.style.width) / (ADV * parseFloat(el.style.fontSize)) + 1e-9);
      return { height: 20 * el.textContent.replace(/\n$/, '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.trimEnd().length / per)), 0) };
    }
    return { width: p.room(el) + (el.matches('.notam-raw-text') ? 2 * boxPad() : 0), top: 0 };
  };
  const d0 = app.sandbox.document;
  app.sandbox.document = new Proxy(d0, { get: (t, k) => (k === 'body' ? root : k === 'createElement' ? (tag => new El(p, tag))
    : k === 'getElementById' ? (id => p.els[id] || root.all().find(e => e.id === id) || t.getElementById(id)) : t[k]) });
  app.sandbox.getComputedStyle = el => ({ fontSize: '15px', paddingLeft: el.matches('.notam-raw-text') ? `${boxPad()}px` : '0px', paddingRight: el.matches('.notam-raw-text') ? `${boxPad()}px` : '0px', paddingTop: '0px' });
  app.sandbox.getSelection = () => p.sel;
  const fire = (on, type, e) => app.listeners.filter(l => l.on === on && l.type === type).forEach(l => l.fn(e));
  p.tap = el => { fire('document', 'pointerdown', { target: el }); fire('document', 'click', { target: el }); };
  p.click = el => fire('document', 'click', { target: el });
  p.down = el => fire('document', 'pointerdown', { target: el });
  p.resize = w => { p.width = w; fire('window', 'resize', {}); };
  p.open = () => p.els.rawTextOverlay.classList.contains('open');
  p.title = () => p.els.rawTextTitle.textContent;
  p.shown = () => p.els.rawTextBody.children;   // the reader's items and labels
  p.texts = where => p.els[where].all().filter(e => e.tagName === 'PRE');
  p.root = root;
  return p;
}

// ══ SYNTHETIC flights ═════════════════════════════════════════════════════════
const line = n => ('X0001/26 ' + 'ABCDE FGHI '.repeat(12)).slice(0, n - 1) + 'Z';
const nt = (icao, id, text, from, to) => `- ${icao} ${id} ${from ? `09MAR${from}-09MAR${to}` : '09MAR0000-10MAR2359'}\n${text}\n`;
const LONG = 'RWY 09/27 CLSD <WIP> & "Q" \'S\' ACFT TO USE THE OTHER RUNWAY UNTIL ADVISED BY TOWER';
const SID  = 'SID KILO1 PROC CHANGE: NOT AUTHORIZED FOR AIRCRAFT WITHOUT RNAV 1 EQUIPMENT <X> & "Q"';
const STAR = 'STAR KILO2 PROC CHANGE: NOT AUTHORIZED FOR AIRCRAFT WITHOUT RNAV 1 EQUIPMENT <X> & "Q"';
function flight({ flightkeys = true, alts = [], missing = false, data = {} } = {}) {
  const app = loadApp();
  run(app, 'resetStateForNewFlight()');
  Object.assign(app.S, { fltNum: 'XXX1/09', date: '09 MAR 26', outZ: '0900', offZ: '0920', origIcao: 'XAAA', destIcao: 'XBBB', etaDest: '1400',
    destEtaOffsetMins: 300, tripMinutes: 280, taxiMins: 20, acftType: 'B744', altData: alts });
  app.sandbox.window._flightDateISO = '2026-03-09';
  app.sandbox.__in = { data: { XAAA: { notams: nt('XAAA', 'A0101/26', LONG) + nt('XAAA', 'A0104/26', SID), weather: '' },
    XBBB: { notams: nt('XBBB', 'A0101/26', LONG) + nt('XBBB', 'A0102/26', 'TWY B CLSD') + nt('XBBB', 'A0105/26', STAR), weather: '', ...(flightkeys ? { remarksWeather: [{ source: 'SRC', text: line(80) }] } : {}) }, ...data } };
  run(app, 'Object.assign(airportData, __in.data)');
  if (flightkeys) {
    Object.assign(app.S, { ofpFormat: 'flightkeys', rawIndex: { apt: { XBBB: 'NW', XDDD: 'NW' }, fir: [{ code: 'XFIR', company: true, open: true }], haz: [{ code: 'XFIR' }] } });
    app.sandbox.__in.raw = missing ? { missing: true } : { apt: { XBBB: { weather: `WX <X> & "Q" 'S'\n  indented\n${line(80)}`, notams: `${'='.repeat(79)}\n  RUNWAY` }, XDDD: { weather: line(80), notams: line(79) } },
      fir: [{ raw: line(79), company: [line(99), 'SHORT'] }], haz: [{ text: line(76) }] };
    run(app, '_rawViews = __in.raw');
  } else {
    app.S.enrouteNotams = { fir: `<b>FIR</b> & "Q"\n${line(80)}`, waypoint: `${line(79)}\nEND` };
    app.S.navLog = [{ wpt: 'ABCDE' }];
  }
  run(app, '_tlBuild()');
  return app;
}
function drawn(app, width) {
  const p = page(app, width);
  app.S.activePhase = 'enroute'; app.renderNote(); run(app, 'buildAirportCards()');
  return p;
}
const state = (app, p) => JSON.stringify([app.S, run(app, 'JSON.stringify([airportData, [..._aptAlerts], [..._aptAlertCause], _aptAlertIcon, _aptAlertTexts.size])'), p.els.airportGrid.innerHTML, p.els.noteBody.innerHTML]);
const find = (p, where, title) => p.texts(where).filter(e => { p.tap(e); const hit = p.open() && p.title() === title; if (p.open()) run(p.app, 'closeRawText()'); return hit; });
const setup = (o, w) => { const app = flight(o), p = drawn(app, w); p.app = app; return { app, p }; };

test('S2b PR 4 criterion 1: every kind of printed text opens at 320, 375 and 390 px with its title and its text, character for character; no value reaches the page unescaped', () => {
  for (const w of [320, 375, 390]) {
    const fk = setup({}, w), nb = setup({ flightkeys: false }, w);
    // S3 PR 2 (D-TBD-3-20): an airport's Weather and NOTAMS are not printed text on the card (their header opens them: 3a)
    const kinds = [[fk, 'airportGrid', 'XBBB · Remarks Weather'], [fk, 'noteBody', 'FIR XFIR NOTAMs'],
      [fk, 'noteBody', 'Company NOTAMs'], [fk, 'noteBody', 'FIR XFIR Hazards'], [fk, 'noteBody', 'XDDD'], [nb, 'noteBody', 'FIR Company NOTAMs'], [nb, 'noteBody', 'Waypoint Company NOTAMs']];
    for (const f of [fk, nb]) {   // the single NOTAMs, SID and STAR: titled with the airport and the row's own label
      const rows = f.p.texts('airportGrid').filter(e => e.previousElementSibling && e.previousElementSibling.matches('.notam-item-hdr'));
      const texts = rows.map(e => e.textContent).join('\n');
      for (const t of [LONG, SID, STAR]) assert.ok(texts.includes(t), `premise: a row holds "${t.slice(0, 12)}"`);
      for (const e of rows.filter(e => [LONG, SID, STAR].some(t => e.textContent.includes(t))))
        kinds.push([f, 'airportGrid', `${e.closest('.apt-card').id.slice(4)} · ${e.previousElementSibling.querySelector('.notam-item-label').textContent.trim()}`]);
    }
    // F-158 PR 2 (NOTAM v1.15.0): per format 7 rows, not 4: RWY 09/27 CLSD has a row under each runway at both airports
    // (point 1), and the STAR NOTAM's "RNAV 1" is read as runway 01, so it also has a row under RWY 01 (module gap,
    // reported to the Exec as X-Q4; in no fixture). Every one of them opens its own title and the NOTAM's text.
    assert.equal(kinds.length, 7 + 14);
    for (const [{ app, p }, where, title] of kinds) {
      const hits = find(p, where, title);
      assert.ok(hits.length >= 1, `${title} at ${w}`);
      for (const el of hits) {
        p.tap(el);
        const body = p.els.rawTextBody, [pre] = p.shown();
        assert.equal(body.textContent, el.textContent, `${title}: the same text`);
        // S3 PR 1: the reader holds one item, a copy of the shown text: the same marks, escaped as in place
        assert.deepEqual(p.shown().map(e => [e.tagName, e.className]), [['PRE', 'raw-reader-text']], `${title}: one item`);
        assert.equal(pre.innerHTML, el.innerHTML, `${title}: the same marks, escaped as in place`);
        assert.ok(pre.all().every(e => e.tagName === 'MARK' || e.matches('span.raw-nb')), 'no element but the waypoint marks and the no-break groups');
        assert.equal(pre.style.fontSize, undefined, 'no size set on it: the style sheet\'s 15 px');
        assert.equal(p.root.children.filter(e => e.style.cssText).length, 0, 'the ruler is gone');
        run(app, 'closeRawText()');
      }
    }
    const wpt = find(nb.p, 'noteBody', 'Waypoint Company NOTAMs')[0];
    nb.p.tap(wpt); assert.ok(nb.p.els.rawTextBody.all().length > 0, 'the waypoint marks are in the pop-out');
  }
});

test('S2b PR 4 criterion 2: the text decides: positive a line that does not fit in place opens; negative a text whose lines all fit does not', () => {
  // S3 PR 2: the Remarks Weather block (an airport's Weather is no longer printed on the card, D-TBD-3-20)
  const opens = (w, n) => { const { app, p } = setup({}, w); run(app, `airportData.XBBB.remarksWeather = [{ text: ${JSON.stringify('A\n' + line(n) + '   \nB')} }]`); run(app, 'buildAirportCards()');
    const el = p.texts('airportGrid').find(e => e.textContent.startsWith('A\n')); p.tap(el); return p.open(); };
  // per width: the longest line that fits in place, and one character more
  for (const [w, n] of [[320, 25], [375, 32], [390, 33], [744, 71], [820, 80]]) {
    assert.equal(opens(w, n), false, `${n} characters at ${w}: fits (spaces at its end do not count)`);
    assert.equal(opens(w, n + 1), true, `${n + 1} characters at ${w}: does not`);
  }
  for (const n of [79, 80, 99]) assert.equal(opens(1180, n), false, `${n} at 1180`);
});

// S3 PR 1 (D-TBD-3-1: no shrink-to-fit): was "the text size is the largest at which the longest line is whole, at most
// 15 px; it fits again when the window changes". The reader now keeps 15 px at every width and nothing sets a size.
test('S3 PR 1 criterion 5: the reader text is 15 px at every width: no size is set on it, the window changing changes nothing; the layout not known: it still opens', () => {
  for (const w of [320, 375, 390, 744, 820, 1180]) {
    const { app, p } = setup({}, w);
    for (const n of [20, 53, 79, 80, 99]) {
      const el = new El(p, 'pre', { class: 'notam-raw-text' }); el.append(new Text('A\n' + line(n) + '\nB')); app.sandbox.__el = el;
      run(app, "openRawText('T', __el)");
      assert.deepEqual(p.shown().map(e => [e.className, e.style.fontSize]), [['raw-reader-text', undefined]], `${n} at ${w}`);
      assert.equal(p.els.rawTextBody.style.fontSize, undefined, `${n} at ${w}: nor on the body`);
    }
    p.resize(w === 320 ? 1180 : 320); assert.ok(p.open(), 'the window changes: open'); assert.equal(p.shown()[0].style.fontSize, undefined, 'and no size');
  }
  // the size the style sheet gives: 15 px, and no other rule (a narrow window included) gives the reader another
  const css = HTML.slice(HTML.indexOf('<style'), HTML.indexOf('</style>'));
  const rules = [...css.matchAll(/([^{}]*raw-reader-text[^{}]*)\{([^}]*)\}/g)].filter(m => /font-size/.test(m[2]));
  assert.deepEqual(rules.map(m => m[2].match(/font-size:\s*([^;]+);/)[1]), ['15px']);
  assert.ok(!/rawTextBody[^{}]*\{[^}]*font-size/.test(css.replace(rules[0][0], '')), 'no other size for the reader');
  // it cannot be worked out: the tap still opens it, and it wraps
  const { p } = setup({}, 375);
  p.broken = true; const el = p.texts('airportGrid')[0]; p.tap(el);
  assert.ok(p.open()); assert.equal(p.els.rawTextBody.textContent, el.textContent);
});

// ── 3a: the airport card's Weather and NOTAMS open the reader (S3 PR 2, D-TBD-3-20, Sketch 7 B; was "Read all" on the
// card, S3 PR 1). "Read all" stays on the Enroute FIR and Company groups (test/unit/display-5f.test.js, s3-reader). ──
const fkN = (icao, id, body, win = '2026-Mar-09 09:00 - 2026-Mar-09 10:00') => `${icao} ${id}   ${win}\nCREATED:2026-Mar-01 01:23   FL: SFC - UNL\n${body}\n\n`;
const HEAD = n => `${' '.repeat(30)}${n}\n`;
const ITEMS = HEAD('RUNWAY') + fkN('XBBB', 'A0301/26', 'RWY 09 CLSD <WIP> & "Q"') + fkN('XBBB', 'A0302/26', 'RWY 27 CLSD')
  + HEAD('TAXIWAY') + fkN('XBBB', 'A0303/26', 'TWY B CLSD ' + 'ABCDE FGHI '.repeat(8));
const WX = `${' '.repeat(38)}TAF\nTAF XBBB 090900Z <X> & "Q"\n${' '.repeat(37)}METAR\nMETAR XBBB 090850Z\n${' '.repeat(38)}ATIS\nXBBB ATIS B\n`;
// o.notams: XBBB's printed NOTAMs (default ITEMS); o.evaluated: its NOTAM text as evaluated (default: as before)
function aptPop(w = 375, o = {}) {
  const app = flight(o), p = page(app, w); p.app = app;
  app.sandbox.__t = { n: o.notams || ITEMS, w: WX, e: o.evaluated };
  if (!o.missing) run(app, "_rawViews.apt.XBBB = { notams: __t.n, weather: __t.w, notamItems: _rawItems(__t.n), weatherParts: _rawWxParts(__t.w) }");
  if (o.evaluated) run(app, 'airportData.XBBB.notams = __t.e');
  app.S.activePhase = 'enroute'; app.renderNote(); run(app, 'buildAirportCards()');
  const card = () => p.els.airportGrid.querySelectorAll('.apt-card').find(c => c.id === 'apc-XBBB');
  const hdr = lbl => card().querySelectorAll('.notam-group-hdr').find(h => h.querySelector('.notam-group-label').textContent.trim() === lbl);
  // a tap on a header or a link: its own onclick, as the browser runs it
  const press = el => { app.sandbox.__el = el; run(app, el.getAttribute('onclick').replace('this', '__el')); };
  return { app, p, card, hdr, press };
}
const shownOf = p => p.shown().map(e => [e.className, e.textContent]);
test('S3 PR 2 3a (D-TBD-3-20): positive one tap on an airport\'s NOTAMS or Weather opens the reader on the whole group, titled, printed order, the NOTAMs without type headings, the weather ATIS, METAR, TAF, escaped; Done or a tap outside leaves the card as it was; negative the card draws no rows, text or Read all for them', () => {
  for (const w of [320, 820]) {
    const { app, p, card, hdr, press } = aptPop(w);
    for (const lbl of ['Weather', 'NOTAMS']) {
      assert.ok(hdr(lbl), `${lbl}: its header`);
      assert.equal(hdr(lbl).nextElementSibling, null, `${lbl}: no rows or text on the card`);
    }
    assert.equal(card().querySelectorAll('button.raw-read-all').length, 0, 'no Read all on the card');
    const before = state(app, p);
    press(hdr('NOTAMS'));
    assert.ok(p.open()); assert.equal(p.title(), 'XBBB \u00b7 NOTAMS');
    const shown = shownOf(p);
    assert.deepEqual(shown.map(x => x[0]), ['raw-reader-text', 'raw-reader-text', 'raw-reader-text'], 'one text per NOTAM, no type heading labels');
    ['A0301/26', 'A0302/26', 'A0303/26'].forEach((id, k) => assert.ok(shown[k][1].startsWith(`XBBB ${id}`), `${id}: printed order`));
    assert.equal(shown.map(x => x[1]).join(''), ITEMS.replace(HEAD('RUNWAY'), '').replace(HEAD('TAXIWAY'), ''), 'end to end the printed text, the type heading lines aside');
    assert.ok(p.shown()[0].innerHTML.includes('&lt;WIP&gt; &amp; "Q"'), 'escaped');
    assert.ok(p.shown().every(e => e.all().every(x => x.matches('span.raw-nb'))), 'no element from the text');
    assert.equal(p.els.rawTextBack.hasAttribute('hidden'), true, 'no Back to row');
    assert.ok(!p.shown().some(e => e.classList.contains('raw-reader-mark')), 'nothing outlined');
    run(app, 'closeRawText()'); assert.equal(p.open(), false); assert.equal(state(app, p), before, 'Done: the card as it was');
    press(hdr('Weather'));
    assert.equal(p.title(), 'XBBB \u00b7 Weather');
    assert.deepEqual(shownOf(p), [['raw-sub-label', 'ATIS'], ['raw-reader-text', 'XBBB ATIS B\n'], ['raw-sub-label', 'METAR'], ['raw-reader-text', 'METAR XBBB 090850Z\n'],
      ['raw-sub-label', 'TAF'], ['raw-reader-text', 'TAF XBBB 090900Z <X> & "Q"\n']]);
    app.sandbox.__e = { target: p.els.rawTextOverlay }; run(app, 'closeRawText(__e)');
    assert.equal(p.open(), false, 'a tap outside'); assert.equal(state(app, p), before, 'the card as it was');
    // negative: the page's tap on a printed text is not the header's
    p.tap(hdr('NOTAMS')); assert.equal(p.open(), false);
  }
  // the PDF missing: the reader says so, and nothing else
  const m = aptPop(375, { missing: true });
  for (const lbl of ['NOTAMS', 'Weather']) {
    m.press(m.hdr(lbl));
    assert.deepEqual(shownOf(m.p), [['raw-reader-text', 'RAW not available \u2013 re-import the package']], lbl);
    run(m.app, 'closeRawText()');
  }
  // negative: a text the cut cannot read (the "no active NOTAMs" box): whole
  const box = aptPop(375, { notams: 'NO ACTIVE NOTAMS SYNTHETIC <B>\n' });
  box.press(box.hdr('NOTAMS'));
  assert.deepEqual(shownOf(box.p), [['raw-reader-text', 'NO ACTIVE NOTAMS SYNTHETIC <B>\n']]);
});

// ── 3b: "Show in NOTAMS list" under an evaluated row's text, and "Back to row" (S3 PR 2, D-TBD-3-4, Sketch 4) ──
// SYNTHETIC: XBBB's printed NOTAMs, evaluated as printed; RWY 09/27 CLSD gives a row under each runway; one ID printed
// twice (D43, two texts); a NOTAM evaluated but not in the printed text (no link).
const WIDE = '2026-Mar-01 00:00 - 2026-Mar-31 23:59';
const PRINTED = HEAD('RUNWAY') + fkN('XBBB', 'A0601/26', 'RWY 09/27 CLSD <WIP> & "Q"', WIDE) + fkN('XBBB', 'A0605/26', 'RWY 09 ILS U/S SYNTHETIC', WIDE)
  + HEAD('TAXIWAY') + fkN('XBBB', 'A0602/26', 'TWY B CLSD', WIDE) + fkN('XBBB', 'A0605/26', 'RWY 27 ILS U/S SYNTHETIC', WIDE);
const NOT_PRINTED = fkN('XBBB', 'A0609/26', 'RWY 09 PAPI U/S SYNTHETIC', WIDE);
const links = f => f.card().querySelectorAll('button.raw-row-link');
const rowOf = el => el.closest('.notam-item');
const labelOf = row => row.querySelector('.notam-item-label').textContent.trim();
test('S3 PR 2 3b (D-TBD-3-4): positive each row whose text is a printed item links to that item (the copy of an ID printed twice whose text it is; every row of one NOTAM to the same item): the reader on it, outlined, "‹ Back to row"; negative a row whose text is printed nowhere, a NavBlue card and a missing PDF have none; the tap toggles nothing', () => {
  for (const w of [320, 820]) {
    const { app, p, card, press } = aptPop(w, { notams: PRINTED, evaluated: PRINTED + NOT_PRINTED });
    const rows = card().querySelectorAll('.notam-item').filter(r => r.children[1] && r.children[1].matches('pre.notam-raw-text'));
    assert.ok(rows.length >= 5, `premise: the evaluated rows (${rows.length})`);
    const printedTexts = run(app, '_rawViews.apt.XBBB.notamItems.map(x => _rawViews.apt.XBBB.notams.slice(x.at, x.end))');
    const byRow = new Map();
    for (const r of rows) {
      const pre = r.children[1], link = r.children[2];
      const mine = printedTexts.map((t, k) => ({ t, k })).filter(x => x.t.trim() === pre.textContent.trim());
      if (pre.textContent.includes('PAPI')) { assert.equal(link, undefined, 'negative: a row whose text is in no printed item: no link'); continue; }
      assert.equal(mine.length, 1, 'premise: its text is one printed item');
      assert.ok(link && link.matches('button.raw-row-link'), `${labelOf(r)}: a link under its text`);
      assert.equal(link.textContent, 'Show in NOTAMS list \u203a');
      assert.match(link.getAttribute('onclick'), new RegExp(`^openRawRowItem\\(this,${mine[0].k}\\)$`), 'to the item whose text is the row\'s');
      byRow.set(r, mine[0].k);
    }
    const ks = [...byRow.values()];
    assert.ok(ks.filter(k => printedTexts[k].includes('09/27 CLSD')).length >= 2, 'RWY 09/27 CLSD: a row under each runway, each to the same item');
    const twice = printedTexts.map((t, k) => ({ t, k })).filter(x => / A0605\/26 /.test(x.t)).map(x => x.k);
    assert.equal(twice.length, 2, 'premise: A0605/26 printed twice, two items (D43)');
    // the module gives the ID one row (its first copy's text, as on the L15 package): it links to that copy, never the other
    const linked = twice.filter(k => ks.includes(k));
    assert.equal(linked.length, 1, 'one copy linked');
    assert.ok(printedTexts[linked[0]].includes('RWY 09 ILS U/S'), 'the copy whose text is the row\'s');
    // the tap: the reader on the item, outlined, Back to row; the row and the card unchanged
    for (const [r, k] of byRow) {
      const link = r.children[2], before = state(app, p);
      p.tap(link); assert.equal(p.open(), false, 'the page\'s tap on a printed text is not the link\'s');
      let top = 100; const rect = p.rect; p.rect = el => (el === r ? { top, width: 0 } : rect(el));
      p.els.airportGrid.scrollTop = 40;
      press(link);
      assert.ok(p.open()); assert.equal(p.title(), 'XBBB \u00b7 NOTAMS');
      const marked = p.shown().filter(e => e.classList.contains('raw-reader-mark'));
      assert.equal(marked.length, 1, 'one item outlined');
      assert.equal(marked[0].getAttribute('data-k'), String(k));
      assert.equal(marked[0].textContent.trim(), r.children[1].textContent.trim(), 'the item is the row\'s text');
      assert.equal(p.els.rawTextBack.hasAttribute('hidden'), false, '"‹ Back to row" shown');
      assert.equal(p.shown().length, 4, 'the whole list, the other items above and below');
      assert.equal(state(app, p), before, 'the row not toggled, nothing on the card changed');
      // Back to row (its onclick is closeRawText(), the look test): the row where it was; it moved 30 px meanwhile: scrolled by 30
      top = 130; run(app, 'closeRawText()');
      assert.equal(p.open(), false); assert.equal(p.els.rawTextBack.hasAttribute('hidden'), true);
      assert.equal(p.els.airportGrid.scrollTop, 70, 'the row back at the same place');
      // Done and a tap outside: the same; a row that did not move: no scroll
      press(link); run(app, 'closeRawText()'); assert.equal(p.els.airportGrid.scrollTop, 70, 'Done: not moved, not scrolled');
      press(link); app.sandbox.__e = { target: p.els.rawTextOverlay }; run(app, 'closeRawText(__e)');
      assert.equal(p.open(), false); assert.equal(p.els.airportGrid.scrollTop, 70);
      assert.equal(state(app, p), before, 'the card as it was');
      p.rect = rect;
    }
    // the link shows and hides with the row's text (the style sheet)
    assert.match(HTML, /\n\.notam-raw-text\[hidden\] \+ \.raw-row-link \{ display: none; \}/);
    assert.match(HTML, /\n\.raw-row-link, \.raw-back \{\s*display: block; background: none; border: none; color: var\(--tint\); font-size: 15px; font-family: inherit;\s*min-height: 44px;/, 'the link colour, a 44 px target');
  }
  // negative: no printed list, no link
  const none = o => { const f = aptPop(375, { notams: PRINTED, evaluated: PRINTED, ...o }); return links(f).length; };
  assert.ok(none({}) >= 4, 'premise');
  assert.equal(none({ missing: true }), 0, 'the PDF missing');
  const nb = setup({ flightkeys: false }, 375);
  assert.equal(nb.p.els.airportGrid.querySelectorAll('button.raw-row-link').length, 0, 'NavBlue');
});

test('S3 PR 2 3b (D-TBD-3-4, rule 6): the link\'s tap on a pending card marks nothing as seen and is not the crew\'s tap on the row: the card\'s next tap still closes the alert\'s text', () => {
  const app = flight(), p = page(app, 375); p.app = app;
  const LATE = fkN('XBBB', 'A0701/26', 'RWY 09/27 CLSD LATE SYNTHETIC', '2026-Mar-09 15:30 - 2026-Mar-09 16:30');
  app.sandbox.__t = { n: PRINTED + LATE };
  run(app, "_rawViews.apt.XBBB = { notams: __t.n, weather: '', notamItems: _rawItems(__t.n), weatherParts: null }; airportData.XBBB.notams = __t.n");
  app.S.activePhase = 'enroute'; app.renderNote(); run(app, "switchFlightTab('airports'); buildAirportCards()");
  p.els.editInput = { value: '1100', maxLength: 0, focus() {}, select() {}, addEventListener() {} };
  run(app, "_editField = 'outZ'; confirmEdit(); buildAirportCards()");
  assert.equal(run(app, "_aptAlerts.has('XBBB')"), true, 'premise: a pending alert');
  run(app, "toggleAptInputs('XBBB')");
  const kept = run(app, "_aptAlertTexts.get('XBBB').texts.length");
  assert.ok(kept >= 1, 'premise: the alert\'s texts drawn open');
  const open = p.texts('airportGrid').filter(e => e.closest('.apt-card').id === 'apc-XBBB' && !e.hasAttribute('hidden') && e.textContent.includes('LATE'));
  const link = open[0].nextElementSibling;
  assert.ok(link && link.matches('button.raw-row-link'), 'premise: the cause row has its link');
  const before = state(app, p);
  app.sandbox.__el = link; run(app, link.getAttribute('onclick').replace('this', '__el'));
  assert.ok(p.open()); run(app, 'closeRawText()');
  assert.equal(state(app, p), before, 'nothing seen, nothing toggled');
  assert.equal(p.seen.flatMap(o => o.q).length, 0, 'not the crew\'s own tap on the row');
  run(app, "toggleAptInputs('XBBB')");
  assert.ok(open.every(e => e.hasAttribute('hidden')), 'the card\'s next tap closes the alert\'s texts, as before');
});

test('S2b PR 4 criterion 2, negative: RAW not available, an empty text and selected text open nothing', () => {
  const { p } = setup({ missing: true }, 320);
  const raws = [...p.texts('airportGrid'), ...p.texts('noteBody')].filter(e => e.textContent.startsWith('RAW not available'));
  assert.equal(raws.length, 4, 'premise: the Enroute groups say so (S3 PR 2: an airport\'s Weather and NOTAMS say it in the reader, 3a)');
  raws.forEach(e => { p.tap(e); assert.equal(p.open(), false); });
  const ok = setup({}, 320), el = ok.p.texts('airportGrid').find(e => e.textContent.startsWith('SRC')), sel = { isCollapsed: false, containsNode: n => n === el };
  // long press: selected while the finger is down
  ok.p.down(el); ok.p.sel = sel; ok.p.click(el); assert.equal(ok.p.open(), false);
  // the tap that ends the selection
  ok.p.down(el); ok.p.sel = null; ok.p.click(el); assert.equal(ok.p.open(), false);
  ok.p.tap(el); assert.equal(ok.p.open(), true, 'positive: the next tap opens it');
  run(ok.app, 'closeRawText()'); ok.p.sel = { isCollapsed: false, containsNode: () => false };
  ok.p.tap(el); assert.equal(ok.p.open(), true, 'positive: text selected elsewhere does not count');
  run(ok.app, 'closeRawText()'); ok.p.sel = null;
  el.replaceChildren(); ok.p.tap(el); assert.equal(ok.p.open(), false, 'an empty text');
  ok.p.tap(ok.p.els.airportGrid.querySelector('.notam-group-hdr')); assert.equal(ok.p.open(), false, 'a row is not a text');
});

test('S2b PR 4 criterion 3 (rule 6): positive a pending airport alert, its cause text, every status, dot and row are the same before and after the tap; negative the card\'s own next tap still closes the alert\'s text', () => {
  const { app, p } = setup({ flightkeys: false, alts: [{ icao: 'XCCC', role: 'DEST ALT', ofpEta: '1430', ofpOffsetMins: 330, currentEta: '1430' }],
    data: { XCCC: { notams: nt('XCCC', 'A0201/26', LONG, '1600', '1700'), weather: '' } } }, 375);
  run(app, "switchFlightTab('airports')");
  p.els.editInput = { value: '1100', maxLength: 0, focus() {}, select() {}, addEventListener() {} };
  run(app, "_editField = 'outZ'; confirmEdit(); buildAirportCards()");
  assert.equal(run(app, "_aptAlerts.has('XCCC')"), true, 'premise: a pending alert');
  const cause = () => p.texts('airportGrid').find(e => e.closest('.apt-card').id === 'apc-XCCC' && !e.hasAttribute('hidden'));
  assert.ok(cause() && cause().textContent.includes('RWY 09/27 CLSD'), 'premise: its text is drawn open');
  let before = state(app, p);
  p.tap(cause()); assert.equal(p.open(), true); assert.equal(state(app, p), before, 'pending: unchanged while open');
  run(app, 'closeRawText()'); assert.equal(state(app, p), before, 'and after Done'); assert.equal(run(app, "_aptAlerts.has('XCCC')"), true);
  // the alert's text once the card is opened: kept for the next tap on the card's line
  // F-158 PR 2 (point 1): the cause NOTAM has a row under RWY 09 and under RWY 27; both rows are drawn open, the same text
  run(app, "toggleAptInputs('XCCC')"); assert.equal(run(app, "_aptAlertTexts.get('XCCC').texts.length"), 2);
  const both = p.texts('airportGrid').filter(e => e.closest('.apt-card').id === 'apc-XCCC' && !e.hasAttribute('hidden'));
  assert.equal(both.length, 2); assert.equal(both[0].textContent, both[1].textContent, 'one NOTAM, the same text in each row');
  before = state(app, p); const el = cause();
  p.tap(el); run(app, 'closeRawText()');
  assert.equal(state(app, p), before); assert.equal(p.seen.flatMap(o => o.q).length, 0, 'not the crew\'s own tap');
  run(app, "toggleAptInputs('XCCC')"); assert.equal(el.hasAttribute('hidden'), true, 'negative: the next tap on the card closes it, as before');
  assert.ok(both.every(e => e.hasAttribute('hidden')), 'and the other row\'s text with it');
});

test('S2b PR 4 point 8: positive Done, a tap outside, another flight and an import close it; negative a tap inside and a redraw of the same flight do not, and closing changes nothing', () => {
  const start = () => { const f = setup({}, 375); f.el = f.p.texts('airportGrid').find(e => e.textContent.startsWith('SRC')); f.p.tap(f.el); assert.ok(f.p.open()); return f; };
  const { app, p, el } = start(), before = state(app, p), text = el.textContent, inside = p.els.rawTextBox;
  app.sandbox.__e = { target: inside }; run(app, 'closeRawText(__e)'); assert.equal(p.open(), true, 'inside');
  run(app, 'closeRawText()'); assert.equal(p.open(), false, 'Done'); assert.equal(state(app, p), before); assert.equal(p.els.rawTextBody.textContent, '');
  p.tap(el); app.sandbox.__e = { target: p.els.rawTextOverlay }; run(app, 'closeRawText(__e)'); assert.equal(p.open(), false, 'outside'); assert.equal(state(app, p), before);
  // the same flight redrawn
  p.tap(el); app.renderNote(); run(app, 'buildAirportCards()'); assert.equal(p.open(), true); assert.equal(p.els.rawTextBody.textContent, text);
  // another flight opened
  app.loadFlight({ id: 'f_2', fltNum: 'XXX2/09', date: '09 MAR 26', aptData: {}, state: { fltNum: 'XXX2/09', date: '09 MAR 26', origIcao: 'XEEE', destIcao: 'XFFF', activePhase: 'preflight' } });
  assert.equal(p.open(), false, 'another flight'); assert.equal(p.els.rawTextBody.textContent, ''); app.renderNote(); assert.equal(p.open(), false);
  // an import
  const b = start(); b.p.els.manualText = { value: SYN }; b.app.importManual(); assert.equal(b.p.open(), false, 'an import');
  // an import that is then refused or cannot be read: closed at its first step, before any redraw
  const c = start(); run(c.app, 'resetStateForNewFlight()'); assert.equal(c.p.open(), false, 'a refused import'); assert.equal(c.p.els.rawTextBody.textContent, '');
});

test('S2b PR 4 criteria 5 and 7: the look: the OFP Alerts sheet with a title, the grey box and Done; 8 px beside the sheet, 6 px in the box; the text in place has 6 px', () => {
  const at = HTML.indexOf('<div class="oei-overlay" id="rawTextOverlay" onclick="closeRawText(event)">');
  assert.ok(at > 0); assert.equal(HTML.split('id="rawTextOverlay"').length, 2, 'one sheet');
  const s = HTML.slice(at, HTML.indexOf('<!--', at)), style = id => s.match(new RegExp(`id="${id}"\\s+style="([^"]*)"`))[1].replace(/\s+/g, '');
  // S3 PR 2 (D-TBD-3-4, Sketch 4 mark 4): "‹ Back to row" before the title, hidden until a row's link opens the reader
  assert.deepEqual([...s.matchAll(/class="([^"]+)"/g)].map(m => m[1]), ['oei-overlay', 'oei-sheet', 'raw-back', 'oei-sheet-title', 'oei-cancel-btn'], 'existing classes and the Back button');
  assert.match(s, /<button class="raw-back" id="rawTextBack" onclick="closeRawText\(\)" hidden>\u2039 Back to row<\/button>\s*<div class="oei-sheet-title" id="rawTextTitle"/);
  assert.match(s, /<div class="oei-sheet" onclick="event\.stopPropagation\(\)" style="max-height:70vh;display:flex;flex-direction:column;padding-left:8px;padding-right:8px">/);
  assert.match(s, /<button class="oei-cancel-btn" onclick="closeRawText\(\)" style="flex-shrink:0">Done<\/button>/);
  assert.equal(style('rawTextBox'), 'flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;background:var(--fill4);border-radius:var(--r-md);padding:var(--sp2)6px;min-height:80px');
  // S3 PR 1: the reader's body holds the items; their style is in the style sheet (D-TBD-3-7: --label, bold, 15 px)
  assert.match(s, /<div id="rawTextBody"><\/div>/);
  assert.match(HTML, /\n#rawTextBody > \.raw-reader-text \{\s*margin: 0; padding: var\(--sp2\) 0;\s*font-family: var\(--font-mono\); font-size: 15px; line-height: 1\.5; font-weight: 700;\s*color: var\(--label\); white-space: pre-wrap; overflow-wrap: anywhere;\s*\}/);
  assert.match(HTML, /\n#rawTextBody > \.raw-reader-text \+ \.raw-reader-text \{ border-top: 1px solid var\(--line\); \}/, 'a line between the items');
  assert.ok(!/word-break: break-all/.test(HTML.match(/\n\.notam-raw-text \{[^}]*\}/)[0]), 'no break inside a word');
  assert.equal(s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), '\u2039 Back to row Done', 'no other text');
  assert.equal(boxPad(), 6); assert.equal((HTML.match(/^\s*\.notam-raw-text \{/gm) || []).length, 1, 'at every width');
  assert.match(HTML, /\n\.notam-raw-text, \[id\^="enr-notam-"\] > pre \{ cursor: pointer; \}/, 'Safari sends the tap');
});
