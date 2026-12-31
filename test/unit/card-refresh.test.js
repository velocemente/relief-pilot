'use strict';
/**
 * TC-198 (bug window) — F-80 and DEF-TBD-4-1 (both S2; the Exec, 15 Dec: "A fix two, waive rest"; "Ensure this fix
 * is for a pattern"). The class: after the crew types or pastes into an airport card's NOTAM or WX box,
 * refreshAptCard() (src/airports.html) redraws the card; it must draw what buildAirportCards() draws for the same
 * airport and the same text (the card after a tab switch). Two members were seen on main (c6a6a49):
 *   F-80          the status was written into the first .apt-badge, which on an EWINS airport is the EWINS badge:
 *                 "EWINS" was lost and the status badge kept its old status.
 *   DEF-TBD-4-1   the card was re-evaluated without the OFP weather window (null where the build passes
 *                 apt.wxWindow): a CFS alternate's weather rows could read Open, or drop a yellow row.
 *
 *   TC-198-015  equivalence, every role (ORIG, DEST, DEST / EN ROUTE / TKOF ALT, CFS ALT with and without an OFP
 *               weather window), not EWINS: a no-op edit and edits through the WX and NOTAM boxes that move the
 *               status green→red, red→green, green→yellow, yellow→red, red→yellow, yellow→unknown,
 *               unknown→green: the typed card equals the card built from the same text
 *   TC-198-016  equivalence, the same roles under EWINS (with and without an OFP weather window): a no-op edit in
 *               the WX box and NOTAM edits in each direction: the typed card equals the built card
 *   TC-198-017  F-80 positive: an EWINS airport keeps its EWINS badge and its status badge shows the new status
 *   TC-198-018  F-80 negative: a non-EWINS airport has its single badge, written as on main
 *   TC-198-019  DEF-TBD-4-1 positive: a CFS alternate whose OFP window selects a TEMPO period: after typing, the
 *               weather rows are the built rows (no Open where the build shows a condition; a yellow row on a
 *               card held red by a NOTAM is not dropped); the weather never reads better than at build
 *   TC-198-020  DEF-TBD-4-1 negative: an airport with no window: the rows after typing are byte-identical to the
 *               rows main (c6a6a49) draws for the same typing
 *
 * Synthetic flights only (invented codes ZZRA…ZZRI, NOTAMs and TAFs). No fixture is read. All times are UTC.
 * The oracle is the app's own build path (the card buildAirportCards() draws from the same text), never the
 * refresh path under test.
 */

const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const crypto = require('crypto');
const fs     = require('fs');
const path   = require('path');
const { loadApp } = require('../harness');
const { peek } = require('../lib/app-path');
const { HTML_V14 } = require('../lib/f158-oracle');   // F-158 PR 2: main's digest, on the oracle build
const { s3Main } = require('../lib/s3-main');           // S3 PR 1: main's printed-text markup put back (marks only)

const run = (app, code) => vm.runInContext(code, app.sandbox);
const unEsc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

// ══ A small DOM ═══════════════════════════════════════════════════════════════
// Enough of the DOM for the airport card as the app writes it: elements with ordered attributes, text kept as
// written (entities not decoded), serialization that gives back the parsed string byte for byte.
const MO = { all: new Set() };
class FakeMutationObserver {   // records are queued; handed over by flush() (the callback) or takeRecords()
  constructor(cb) { this.cb = cb; this.q = []; this.targets = new Map(); MO.all.add(this); }
  observe(t, opts) { this.targets.set(t, opts); (t._obs || (t._obs = new Set())).add(this); }
  disconnect() { for (const t of this.targets.keys()) t._obs.delete(this); this.targets.clear(); this.q = []; }
  takeRecords() { return this.q.splice(0); }
}
const flush = () => MO.all.forEach(o => { if (o.q.length) o.cb(o.q.splice(0), o); });

class Text { constructor(t) { this.text = t; this.parentNode = null; } get html() { return this.text; } }
class El {
  constructor(tag, attrs = [], selfClose = false) {
    this.tag = tag; this.tagName = tag.toUpperCase(); this.attrs = attrs; this.selfClose = selfClose;
    this.childNodes = []; this.parentNode = null; this.style = {};
  }
  _a(n) { return this.attrs.find(a => a[0] === n); }
  getAttribute(n) { const a = this._a(n); return a ? (a[1] === null ? '' : a[1]) : null; }
  hasAttribute(n) { return !!this._a(n); }
  _note(n) {
    if (!this._obs) return;
    for (const o of this._obs) {
      const opts = o.targets.get(this);
      if (opts && opts.attributes && (!opts.attributeFilter || opts.attributeFilter.includes(n))) o.q.push({ type: 'attributes', target: this, attributeName: n });
    }
  }
  setAttribute(n, v) { const a = this._a(n); if (a) a[1] = String(v); else this.attrs.push([n, String(v)]); this._note(n); }
  removeAttribute(n) { const i = this.attrs.findIndex(a => a[0] === n); if (i >= 0) { this.attrs.splice(i, 1); this._note(n); } }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get classList() {
    const get = () => this.className.split(/\s+/).filter(Boolean);
    const put = l => this.setAttribute('class', l.join(' '));
    return {
      contains: c => get().includes(c),
      add: (...c) => { const l = get(); c.forEach(x => { if (!l.includes(x)) l.push(x); }); put(l); },
      remove: (...c) => put(get().filter(x => !c.includes(x))),
      toggle: (c, force) => { const on = force === undefined ? !get().includes(c) : !!force; if (on) { if (!get().includes(c)) put([...get(), c]); } else put(get().filter(x => x !== c)); return on; },
    };
  }
  get children() { return this.childNodes.filter(n => n instanceof El); }
  _sib(d) { const p = this.parentNode; if (!p) return null; const k = p.children; return k[k.indexOf(this) + d] || null; }
  get nextElementSibling() { return this._sib(1); }
  get previousElementSibling() { return this._sib(-1); }
  remove() { if (this.parentNode) { const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; } }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  _all() { const out = []; const walk = e => e.children.forEach(c => { out.push(c); walk(c); }); walk(this); return out; }
  _match(sel) {
    return sel.split(',').map(s => s.trim()).some(s => {
      const m = s.match(/^([a-z]*)((?:\.[\w-]+)*)$/i);
      if (!m) throw new Error(`selector not supported here: ${s}`);
      if (m[1] && m[1].toUpperCase() !== this.tagName) return false;
      return m[2].split('.').filter(Boolean).every(c => this.classList.contains(c));
    });
  }
  querySelectorAll(sel) { return this._all().filter(e => e._match(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getBoundingClientRect() { return { top: 100 }; }
  get textContent() { return this.childNodes.map(n => (n instanceof El ? n.textContent : unEsc(n.text))).join(''); }
  set textContent(v) { this.childNodes = [new Text(String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'))]; this.childNodes[0].parentNode = this; }
  get html() {
    const at = this.attrs.map(([n, v]) => (v === null || v === '' ? ` ${n}` : ` ${n}="${v}"`)).join('');
    return this.selfClose ? `<${this.tag}${at}/>` : this.isVoid ? `<${this.tag}${at}>` : `<${this.tag}${at}>${this.innerHTML}</${this.tag}>`;
  }
  get outerHTML() { return this.html; }
  get innerHTML() { return this.childNodes.map(n => n.html).join(''); }
  set innerHTML(s) {
    this.childNodes.forEach(n => { n.parentNode = null; });
    this.childNodes = [];
    const re = /<\/([a-zA-Z0-9]+)\s*>|<([a-zA-Z0-9]+)((?:\s+[^\s=>\/]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g;
    const stack = [this];
    let m, at = 0;
    while ((m = re.exec(s))) {
      if (m.index !== at) throw new Error(`cannot parse at ${at}`);
      at = re.lastIndex;
      const top = stack[stack.length - 1];
      if (m[5] !== undefined) { const t = new Text(m[5]); t.parentNode = top; top.childNodes.push(t); }
      else if (m[1]) { if (top.tag !== m[1] || stack.length === 1) throw new Error(`unbalanced </${m[1]}>`); stack.pop(); }
      else {
        const attrs = [...m[3].matchAll(/\s+([^\s=>\/]+)(?:="([^"]*)")?/g)].map(a => [a[1], a[2] === undefined ? null : a[2]]);
        const e = new El(m[2], attrs, m[4] === '/'); e.parentNode = top; top.childNodes.push(e);
        e.isVoid = !e.selfClose && /^(br|hr|img|input|wbr)$/i.test(m[2]);   // no end tag in HTML
        if (!e.selfClose && !e.isVoid) stack.push(e);
      }
    }
    if (at !== s.length || stack.length !== 1) throw new Error('unbalanced markup');
  }
}

// ── The page: #airportGrid and the cards buildAirportCards() writes into it, as small-DOM elements ──
function page(app) {
  const fakes = {};
  const doc = app.sandbox.document;
  app.sandbox.document = new Proxy(doc, {
    get: (t, p) => (p === 'getElementById' ? (id => (id in fakes ? fakes[id] : fakes.__lookup(id)) || t.getElementById(id))
      : p === 'createElement' ? (tag => new El(tag)) : t[p]),
  });
  app.sandbox.MutationObserver = FakeMutationObserver;
  const cards = new Map();
  fakes.airportGrid = { scrollTop: 0, querySelectorAll: () => [], appendChild: c => cards.set(c.id, c), getBoundingClientRect: () => ({ top: 100 }) };
  fakes.emptyAirports = { style: {} };
  fakes.__lookup = id => {
    if (cards.has(id)) return cards.get(id);
    for (const c of cards.values()) { const e = c._all().find(x => x.id === id); if (e) return e; }
    return null;
  };
  return { card: icao => cards.get(`apc-${icao}`) };
}

// What the crew sees of a card: its markup, with the card's own classes (its status class st-g / st-y / st-r / st-u
// gives the status mark its shape and colour), and without the whitespace-only text between the items of the issues list (a flex column: such text is never
// drawn; the build's template indents the list, refreshAptCard writes it unindented).
function view(card) {
  const dot = card.querySelector('.apt-status-indicator');
  assert.ok(!dot.hasAttribute('style') && !dot.style.background, 'the mark has no colour of its own beside the class');
  const lists = card.querySelectorAll('.apt-issues-list').map(l => [l, l.childNodes]);
  lists.forEach(([l, kids]) => { l.childNodes = kids.filter(n => n instanceof El || /\S/.test(n.text)); });
  const html = card.outerHTML;
  lists.forEach(([l, kids]) => { l.childNodes = kids; });
  return html;
}
// The card's status classes: exactly one, the one of its status (S2c criterion 4: the shape of the mark hangs on it).
const marks = card => card.className.split(/\s+/).filter(c => /^st-/.test(c));
const ST = { green: ['st-g'], yellow: ['st-y'], red: ['st-r'], unknown: ['st-u'] };
// S2c PR 3 (Sketch 20): the red edge of the card's header. Read from the style sheet: each rule that draws an edge on the
// header, as the classes it asks of the card and the colour; then the edges a card has with the classes it carries now.
const CSS = (h => h.slice(h.indexOf('<style>'), h.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, ''))(fs.readFileSync(process.env.PB_INDEX_HTML || path.resolve(__dirname, '..', '..', 'index.html'), 'utf8'));
const EDGES = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sels, body]) => {
  const c = (body.match(/(?:box-shadow|border(?:-left)?):[^;]*var\((--[\w-]+)\)/) || [])[1];
  return c ? sels.split(',').map(x => x.trim()).filter(x => /\.apt-card-header$/.test(x)).map(x => [x.replace(/[ >]*\.apt-card-header$/, '').split('.').filter(Boolean), c]) : [];
});
const edges = card => { const has = card.className.split(/\s+/); return EDGES.filter(([cls]) => cls.every(c => has.includes(c))).map(([, c]) => c); };
const edgeOf = label => (label === 'ALERT' ? ['--sys-red'] : []);
// The header's badges, as text and class: [[class, text], …].
const badges = card => card.querySelectorAll('.apt-badge').map(b => [b.className, b.textContent]);
// The weather rows: the flat .apt-issue rows of the issues list, as drawn.
const wxRows = card => card.querySelector('.apt-issues-list').children.filter(e => e.classList.contains('apt-issue')).map(e => e.outerHTML);
const RANK = { g: 1, y: 2, r: 3 };
const wxWorst = rows => rows.reduce((w, r) => Math.max(w, RANK[(r.match(/class="apt-issue (\w)/) || [])[1]] || 0), 0);

// The crew types into the box (the textarea's oninput); then the card as typed, and the card as the build draws it
// from the same text (the tab switch), taken from the same flight.
function type(app, pg, icao, field, value) {
  run(app, 'updateApt')(icao, field, value);
  const card = pg.card(icao);
  const typed = { html: view(card), marks: marks(card), edges: edges(card), badges: badges(card), rows: wxRows(card) };
  app.switchFlightTab('airports');
  const b = pg.card(icao);
  assert.notEqual(b, card, 'premise: the tab switch built a new card');
  const built = { html: view(b), marks: marks(b), edges: edges(b), badges: badges(b), rows: wxRows(b) };
  return { typed, built };
}

// ══ Synthetic flight ═══════════════════════════════════════════════════════════
// OUT 0900Z, 09 MAR 26. ORIG ZZRA (0900), DEST ZZRB (1430), DEST ALT ZZRC (1500), EN ROUTE ALT ZZRD (1220),
// TKOF ALT ZZRE (1000), CFS ALT ZZRF (ETA 1200, OFP window 1500Z-1700Z), CFS ALT ZZRG (ETA 1200, no window printed).
const APTS = [
  { icao: 'ZZRA', role: 'ORIG' }, { icao: 'ZZRB', role: 'DEST' },
  { icao: 'ZZRC', role: 'DEST ALT', off: 360 }, { icao: 'ZZRD', role: 'EN ROUTE ALT', off: 200 },
  { icao: 'ZZRE', role: 'TKOF ALT', off: 60 },
  { icao: 'ZZRF', role: 'CFS ALT', eta: '1200', win: '1500Z-1700Z' }, { icao: 'ZZRG', role: 'CFS ALT', eta: '1200', win: null },
];
const addHM = (hhmm, m) => { const t = (parseInt(hhmm.slice(0, 2), 10) * 60 + parseInt(hhmm.slice(2), 10) + m) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + String(t % 60).padStart(2, '0'); };
function flight(data = {}, html) {
  const app = loadApp(html ? { html } : undefined);
  run(app, 'resetStateForNewFlight()');
  Object.assign(app.S, {
    fltNum: 'ZZR1', date: '09 MAR 26', outZ: '0900', origIcao: 'ZZRA', destIcao: 'ZZRB', etaDest: '1430',
    destEtaOffsetMins: 330, tripMinutes: 310, taxiMins: 20, acftType: 'B744',
    altData: APTS.filter(a => a.role !== 'ORIG' && a.role !== 'DEST').map(a => a.win !== undefined
      ? { icao: a.icao, role: a.role, ofpEta: a.eta, ofpOffsetMins: null, currentEta: a.eta, wxWindow: a.win, etpName: 'ETP1' }
      : { icao: a.icao, role: a.role, ofpEta: addHM('0900', a.off), ofpOffsetMins: a.off, currentEta: addHM('0900', a.off) }),
  });
  app.sandbox.window._flightDateISO = '2026-03-09';
  const ad = peek(app, 'airportData');
  APTS.forEach(a => { ad[a.icao] = Object.assign({ notams: '', weather: '' }, data[a.icao] || {}); });
  run(app, '_tlBuild()');
  const pg = page(app);
  app.switchFlightTab('airports');
  return { app, pg };
}
// TAFs. Prevailing: OPEN (green), BKN015 (OPERATIONAL, yellow), FG BKN002 (red). In the CFS window only
// (TEMPO 1500–1700Z, outside ETA ± 60 min): the same conditions, read only through the OFP window.
const taf = (icao, base, tempo) => `TAF ${icao} 090600Z 0906/1012 27010KT ${base}\n${tempo ? `TEMPO 0915/0917 ${tempo}\n` : ''}`;
const WX = {
  green:  icao => taf(icao, '9999 SCT030'),
  yellow: icao => taf(icao, '9999 BKN015'),
  red:    icao => taf(icao, '0800 FG BKN002'),
};
const WX_WIN = {
  green:  icao => taf(icao, '9999 SCT030'),
  yellow: icao => taf(icao, '9999 SCT030', '9999 BKN015'),
  red:    icao => taf(icao, '9999 SCT030', '0800 FG BKN002'),
};
// NOTAMs in effect all day: a runway closure (red at every role here) and a PAPI (yellow at the arrival roles).
const nt = (icao, id, text) => `- ${icao} ${id} 09MAR0000-10MAR2359\n${text}\n`;
const CLSD = icao => nt(icao, 'A0001/26', 'RWY 10/28 CLSD');
const PAPI = icao => nt(icao, 'A0002/26', 'RWY 10/28 PAPI U/S');
const LBL = { green: 'CLEAR', yellow: 'REVIEW', red: 'ALERT', unknown: 'NO DATA' };

// ══ TC-198-015 ════════════════════════════════════════════════════════════════
test('TC-198-015 equivalence, not EWINS: every role, with and without an OFP window; a no-op edit and each status direction: the typed card is the built card', () => {
  const { app, pg } = flight(Object.fromEntries(APTS.map(a => [a.icao, { weather: (a.win ? WX_WIN : WX).green(a.icao) }])));
  for (const a of APTS) {
    const W = a.win ? WX_WIN : WX, i = a.icao;
    const steps = [
      ['no-op',            'weather', W.green(i) + ' ',  'green'],
      ['green → red',      'weather', W.red(i),          'red'],
      ['red → green',      'weather', W.green(i),        'green'],
      ['green → yellow',   'weather', W.yellow(i),       'yellow'],
      ['yellow → red',     'notams',  CLSD(i),           'red'],
      ['red → yellow',     'notams',  '',                'yellow'],
      ['yellow → red',     'weather', W.red(i),          'red'],
      ['red → yellow',     'weather', W.yellow(i),       'yellow'],
      ['yellow → unknown', 'weather', '',                'unknown'],
      ['unknown → green',  'weather', W.green(i),        'green'],
    ];
    for (const [what, field, value, color] of steps) {
      const { typed, built } = type(app, pg, i, field, value);
      const at = `${a.role} ${i}${a.win ? ' (OFP window)' : ''}, ${what} (${field})`;
      assert.equal(built.badges[built.badges.length - 1][1], LBL[color], `${at}: premise: the built status`);
      assert.equal(typed.html, built.html, `${at}: the typed card is the built card`);
      assert.deepEqual([typed.marks, built.marks], [ST[color], ST[color]], `${at}: the mark: this status's shape and no other, as typed and as built`);
      assert.deepEqual([typed.edges, built.edges], [edgeOf(LBL[color]), edgeOf(LBL[color])], `${at}: the red edge on ALERT only`);
    }
  }
});

// ══ TC-198-016 ════════════════════════════════════════════════════════════════
// EWINS: the E-WINS forecast controls the weather (the WX box does not change it); the status moves through the
// NOTAM box. ZZRF: the E-WINS forecast read through the airport's OFP window (no E-WINS window printed);
// ZZRG: through the E-WINS window; the others: prevailing, no window.
test('TC-198-016 equivalence, EWINS: every role, with and without a window; a no-op WX edit and NOTAM edits in each direction: the typed card is the built card', () => {
  const ew = a => a.icao === 'ZZRF' ? { ewinsWeather: WX_WIN.yellow(a.icao), ewinsWindow: '' }
                : a.icao === 'ZZRG' ? { ewinsWeather: WX_WIN.yellow(a.icao), ewinsWindow: '1500Z-1700Z' }
                : { ewinsWeather: WX.green(a.icao), ewinsWindow: '' };
  const { app, pg } = flight(Object.fromEntries(APTS.map(a => [a.icao, Object.assign({ weather: WX.red(a.icao) }, ew(a))])));
  for (const a of APTS) {
    const i = a.icao, base = a.icao === 'ZZRF' || a.icao === 'ZZRG' ? 'yellow' : 'green';
    const steps = [
      ['no-op (WX box)',   'weather', WX.red(i) + ' ',   base],
      ['WX box changed',   'weather', WX.green(i),       base],
      ['→ red',            'notams',  CLSD(i),           'red'],
      ['red →',            'notams',  '',                base],
      ['→ red, again',     'notams',  PAPI(i) + CLSD(i), 'red'],
      ['red → PAPI only',  'notams',  PAPI(i),           null],
      ['PAPI → none',      'notams',  '',                base],
    ];
    for (const [what, field, value, color] of steps) {
      const { typed, built } = type(app, pg, i, field, value);
      const at = `EWINS ${a.role} ${i}, ${what} (${field})`;
      assert.equal(built.badges[0][1], 'EWINS', `${at}: premise: built with the EWINS badge`);
      if (color) assert.equal(built.badges[built.badges.length - 1][1], LBL[color], `${at}: premise: the built status`);
      assert.equal(typed.html, built.html, `${at}: the typed card is the built card`);
      // the mark follows the status badge (the last one), never the EWINS badge
      const status = Object.keys(LBL).find(k => LBL[k] === built.badges[built.badges.length - 1][1]);
      assert.deepEqual([typed.marks, built.marks], [ST[status], ST[status]], `${at}: the mark: the status's shape and no other, as typed and as built`);
      assert.deepEqual([typed.edges, built.edges], [edgeOf(LBL[status]), edgeOf(LBL[status])], `${at}: the red edge on ALERT only`);
    }
  }
});

test('S2c PR 3 (rule 6): the red edge at the first drawing: ALERT, with and without EWINS; NEGATIVE: CLEAR, REVIEW and NO DATA have none, and one rule draws it', () => {
  assert.deepEqual(EDGES, [[['apt-card', 'st-r'], '--sys-red']]);
  const D = { green: i => ({ weather: WX.green(i) }), yellow: i => ({ weather: WX.yellow(i) }), red: i => ({ weather: WX.red(i) }), unknown: () => ({}) };
  for (const [color, d] of Object.entries(D)) for (const ew of color === 'unknown' ? [false] : [false, true]) {
    const { pg } = flight({ ZZRB: ew ? { weather: WX.green('ZZRB'), ewinsWeather: d('ZZRB').weather, ewinsWindow: '' } : d('ZZRB') });
    const c = pg.card('ZZRB'), b = badges(c);
    assert.deepEqual([b.length, b[b.length - 1][1]], [ew ? 2 : 1, LBL[color]], 'premise');
    assert.deepEqual(edges(c), color === 'red' ? ['--sys-red'] : [], `${LBL[color]}${ew ? ', EWINS' : ''}`);
  }
});

// ══ TC-198-017 ════════════════════════════════════════════════════════════════
test('TC-198-017 F-80 positive: an EWINS airport keeps its EWINS badge and its status badge shows the new status', () => {
  const { app, pg } = flight({ ZZRB: { weather: WX.red('ZZRB'), ewinsWeather: WX.green('ZZRB'), ewinsWindow: '' } });
  const ewins = pg.card('ZZRB').querySelector('.apt-badge').outerHTML;
  assert.deepEqual(badges(pg.card('ZZRB')), [['apt-badge', 'EWINS'], ['apt-badge g', 'CLEAR']], 'premise: as built');
  run(app, 'updateApt')('ZZRB', 'notams', CLSD('ZZRB'));
  assert.deepEqual(badges(pg.card('ZZRB')), [['apt-badge', 'EWINS'], ['apt-badge r', 'ALERT']], 'green → red: EWINS kept, the status badge red');
  assert.equal(pg.card('ZZRB').querySelector('.apt-badge').outerHTML, ewins, 'the EWINS badge as built (text, colour, spacing)');
  run(app, 'updateApt')('ZZRB', 'notams', PAPI('ZZRB'));
  assert.deepEqual(badges(pg.card('ZZRB')), [['apt-badge', 'EWINS'], ['apt-badge y', 'REVIEW']], 'red → yellow');
  run(app, 'updateApt')('ZZRB', 'weather', WX.red('ZZRB') + ' ');
  assert.deepEqual(badges(pg.card('ZZRB')), [['apt-badge', 'EWINS'], ['apt-badge y', 'REVIEW']], 'a WX box edit (one space): both badges kept');
  run(app, 'updateApt')('ZZRB', 'notams', '');
  assert.deepEqual(badges(pg.card('ZZRB')), [['apt-badge', 'EWINS'], ['apt-badge g', 'CLEAR']], 'yellow → green');
  assert.equal(pg.card('ZZRB').querySelector('.apt-badge').outerHTML, ewins, 'the EWINS badge as built');
});

// ══ TC-198-018 ════════════════════════════════════════════════════════════════
test('TC-198-018 F-80 negative: a non-EWINS airport has its single badge, written as on main', () => {
  const { app, pg } = flight({ ZZRB: { weather: WX.green('ZZRB') } });
  assert.deepEqual(badges(pg.card('ZZRB')), [['apt-badge g', 'CLEAR']], 'premise: one badge');
  run(app, 'updateApt')('ZZRB', 'weather', WX.red('ZZRB'));
  assert.deepEqual(badges(pg.card('ZZRB')), [['apt-badge r', 'ALERT']], 'green → red: one badge, red');
  run(app, 'updateApt')('ZZRB', 'weather', WX.yellow('ZZRB'));
  assert.deepEqual(badges(pg.card('ZZRB')), [['apt-badge y', 'REVIEW']], 'red → yellow');
  run(app, 'updateApt')('ZZRB', 'weather', '');
  assert.deepEqual(badges(pg.card('ZZRB')), [['apt-badge u', 'NO DATA']], 'yellow → unknown');
  assert.deepEqual(marks(pg.card('ZZRB')), ['st-u'], 'the mark: the no-data ring, no other status left on the card');
});

// ══ TC-198-019 ════════════════════════════════════════════════════════════════
test('TC-198-019 DEF-TBD-4-1 positive: a CFS alternate read through its OFP window: after typing, its weather rows are the built rows, never better', () => {
  // A: TEMPO fog only inside the OFP window (1500–1700Z), clear at ETA ± 60 min: the build shows the condition.
  // B: the card held red by a runway closure, TEMPO BKN015 inside the window: the build shows the yellow rows.
  for (const [what, d, color] of [
    ['A (condition, no NOTAM)', { weather: WX_WIN.red('ZZRF') }, 'red'],
    ['B (red card, yellow rows)', { weather: WX_WIN.yellow('ZZRF'), notams: CLSD('ZZRF') }, 'red'],
  ]) {
    const { app, pg } = flight({ ZZRF: d });
    const atBuild = wxRows(pg.card('ZZRF'));
    assert.ok(atBuild.length && atBuild.every(r => !/Open/.test(r)), `${what}: premise: the build shows a condition, no Open`);
    assert.ok(atBuild.some(r => /class="apt-issue (r|y)"[^>]*>[^<]*TEMPO/.test(r)), `${what}: premise: the TEMPO row from the window`);
    for (const [field, value] of [['weather', d.weather + ' '], ['notams', (d.notams || '') + ' ']]) {
      const { typed, built } = type(app, pg, 'ZZRF', field, value);
      assert.deepEqual(typed.rows, built.rows, `${what}, typed in ${field}: the rows are the built rows`);
      assert.deepEqual(typed.rows, atBuild, `${what}, typed in ${field}: the rows are the rows first shown`);
      assert.ok(!typed.rows.some(r => /Open/.test(r)), `${what}, typed in ${field}: no Open`);
      assert.ok(wxWorst(typed.rows) >= wxWorst(built.rows), `${what}, typed in ${field}: never better than at build`);
      assert.equal(typed.badges[0][1], LBL[color], `${what}, typed in ${field}: the status`);
    }
  }
});

// ══ TC-198-020 ════════════════════════════════════════════════════════════════
// Digest of every no-window airport's weather rows and issues list after the typing below, taken on main
// (c6a6a49) with this runner: unchanged by this fix.
const MAIN_NO_WINDOW = 'ed8402d61cb54f50cf01a14ef6358ed2de19fd531794e65615de388035acfb2d';
test('TC-198-020 DEF-TBD-4-1 negative: an airport with no OFP window: the rows after typing are byte-identical to main\'s', () => {
  const noWin = APTS.filter(a => !a.win);
  // F-158 PR 2: main's digest, on the oracle build (the frozen NOTAM v1.14.0: one row for RWY 10/28 CLSD, as on main);
  // the same typing on this build gives the closure a row under each runway end (f158-app.test.js).
  const { app, pg } = flight(Object.fromEntries(noWin.map(a => [a.icao, { weather: WX.green(a.icao) }])), HTML_V14());
  s3Main(app);   // S3 PR 1: the NOTAM text under a row gains .raw-nb marks only (D-TBD-3-1; test/unit/s3-reader.test.js)
  const out = [];
  for (const a of noWin) {
    const i = a.icao;
    for (const [field, value] of [['weather', WX_WIN.red(i)], ['weather', WX.yellow(i)], ['notams', CLSD(i)], ['weather', WX.red(i)], ['weather', '']]) {
      run(app, 'updateApt')(i, field, value);
      out.push([i, field, pg.card(i).querySelector('.apt-issues-list').outerHTML]);
      const { typed, built } = type(app, pg, i, field, value);
      assert.deepEqual(typed.rows, built.rows, `${a.role} ${i} (${field}): the typed rows are the built rows`);
    }
  }
  if (process.env.PB_PRINT_DIGEST) console.log('DIGEST', sha(JSON.stringify(out)));
  assert.equal(sha(JSON.stringify(out)), MAIN_NO_WINDOW, 'the no-window rows as main draws them');
});

// ══ F-157 (D-TBD-2c-11): the card's status counts the curfew ════════════════════
// The Exec, 27 Dec ("Approve all three"): the airport card's dot and badge take the worst of weather, NOTAMs and curfew,
// as NOTES does. A green curfew or none changes nothing; a curfew never lowers the level; without weather or NOTAMs a
// yellow or red curfew gives its own level, and with a green curfew or none the card stays NO DATA. Dot (st-*), badge
// word and colour and the red edge show one level, on the first draw and after an entry (one shared function).
//   TC-199-126  first draw: every WX/NOTAM level (green, yellow, red, no data) with every curfew (none, green, yellow, red)
//   TC-199-127  after an entry in the WX box: the same sixteen, and the typed card is the built card
//   TC-199-128  positive: no WX or NOTAMs with a yellow or red curfew: the curfew's level (REVIEW, ALERT)
//   TC-199-129  negative: no WX or NOTAMs with a green curfew or none: NO DATA, as on main
//   TC-199-130  negative: a curfew never lowers: ALERT under a yellow or green curfew stays ALERT; a NOTAM red too
//   TC-199-131  an OUT edit that moves the ETA into the curfew raises the badge; one that moves it out lowers it again
//   TC-199-132  an IN edit that moves the ETA into the curfew raises the badge; one that moves it out lowers it again
//   TC-199-133  positive: an EWINS airport keeps its EWINS badge; only the status badge counts the curfew
//   TC-199-134  negative: a non-EWINS airport under a curfew has its single badge
//   TC-199-135  point 5 positive: a card without WX or NOTAMs that a curfew raises keeps its "no issues" line grey
//   TC-199-136  point 5 negative: on a card with data the line is drawn as on main (green); no grey rule for it
//   TC-199-137  negative: what the issues list, NOTES and the alert get is unchanged: the card's issues list is
//               renderAptIssues() of evalAirport() as is, and the card's level is the NOTES dot (every pair above)
//   TC-199-138  on every fixture airport the card's level is the NOTES dot; the card differs from evalAirport() only
//               where a yellow or red curfew is worse, and then shows the curfew's level
// DEST ZZRB, ETA 1430Z (OUT 0900Z). SYNTHETIC curfews: red 30 min to the window, yellow 1 hr 45 min, green 2 hr 30 min.
const CF = { none: '', green: 'CURFEW 1700Z-1800Z', yellow: 'CURFEW 1615Z-1800Z', red: 'CURFEW 1500Z-1700Z' };
const BASE = { green: WX.green('ZZRB'), yellow: WX.yellow('ZZRB'), red: WX.red('ZZRB'), unknown: '' };
const R4 = { unknown: 0, green: 1, yellow: 2, red: 3 };
const want157 = (base, cf) => ((cf === 'yellow' || cf === 'red') && R4[cf] > R4[base] ? cf : base);
const SC = { green: 'g', yellow: 'y', red: 'r', unknown: 'u' };
// The level a card shows, read from each of its parts; every part must agree.
function levelOf(c, what) {
  const st = c.marks, b = c.badges[c.badges.length - 1];
  assert.equal(st.length, 1, `${what}: one status class`);
  const lvl = Object.keys(SC).find(k => st[0] === `st-${SC[k]}`);
  assert.deepEqual(b, [`apt-badge ${SC[lvl]}`, LBL[lvl]], `${what}: the badge word and colour are the dot's level`);
  assert.deepEqual(c.edges, edgeOf(LBL[lvl]), `${what}: the red edge goes with the level`);
  return lvl;
}
const seen = card => ({ html: view(card), marks: marks(card), edges: edges(card), badges: badges(card), rows: wxRows(card), nodata: card.classList.contains('apt-nodata') });
const one157 = (base, cf, extra = {}) => flight({ ZZRB: Object.assign({ weather: BASE[base], curfew: CF[cf] }, extra) });
const PAIRS = Object.keys(BASE).flatMap(b => Object.keys(CF).map(c => [b, c]));

test('TC-199-126 F-157: first draw: each WX/NOTAM level with each curfew colour gives the worst of the two; green or no curfew changes nothing', () => {
  for (const [base, cf] of PAIRS) {
    const { app, pg } = one157(base, cf);
    assert.equal(run(app, `evalAirport('ZZRB', '1430', airportData.ZZRB.notams, airportData.ZZRB.weather, null, 'DEST', S.acftType).color`), base, `${base}/${cf}: premise: the WX level`);
    assert.equal(run(app, `evalCurfew('ZZRB', '1430', 'DEST').color`), cf, `${base}/${cf}: premise: the curfew`);
    assert.equal(levelOf(seen(pg.card('ZZRB')), `${base}/${cf}`), want157(base, cf), `${base} with curfew ${cf}`);
  }
});

test('TC-199-127 F-157: after an entry in the WX box: each pair gives the same level, and the typed card is the built card', () => {
  for (const [base, cf] of PAIRS) {
    const from = base === 'red' ? 'green' : 'red';   // start elsewhere, then type the weather of the pair
    const { app, pg } = one157(from, cf);
    run(app, 'updateApt')('ZZRB', 'weather', BASE[base]);
    const typed = seen(pg.card('ZZRB'));
    app.switchFlightTab('airports');
    const built = seen(pg.card('ZZRB'));
    assert.deepEqual(typed, built, `${base}/${cf}: the typed card is the built card`);
    assert.equal(levelOf(typed, `${base}/${cf} typed`), want157(base, cf), `${base} with curfew ${cf}, typed`);
  }
});

test('TC-199-128 F-157 (rule 6) positive: no WX or NOTAMs with a yellow or red curfew: the card shows the curfew\'s level', () => {
  for (const [cf, lbl] of [['yellow', 'REVIEW'], ['red', 'ALERT']]) {
    const c = seen(one157('unknown', cf).pg.card('ZZRB'));
    assert.equal(levelOf(c, cf), cf);
    assert.equal(c.badges[c.badges.length - 1][1], lbl);
  }
});

test('TC-199-129 F-157 (rule 6) negative: no WX or NOTAMs with a green curfew or none: NO DATA, as on main', () => {
  for (const cf of ['none', 'green']) {
    const c = seen(one157('unknown', cf).pg.card('ZZRB'));
    assert.equal(levelOf(c, cf), 'unknown');
    assert.deepEqual(c.badges, [['apt-badge u', 'NO DATA']]);
  }
});

test('TC-199-130 F-157 (rule 6) negative: a curfew never lowers the level', () => {
  for (const cf of ['none', 'green', 'yellow']) {
    assert.equal(levelOf(seen(one157('red', cf).pg.card('ZZRB')), `WX red/${cf}`), 'red');
    assert.equal(levelOf(seen(flight({ ZZRB: { weather: BASE.green, notams: CLSD('ZZRB'), curfew: CF[cf] } }).pg.card('ZZRB')), `NOTAM red/${cf}`), 'red');
  }
  for (const cf of ['none', 'green', 'yellow']) assert.equal(levelOf(seen(one157('yellow', cf).pg.card('ZZRB')), `yellow/${cf}`), 'yellow');
});

// The edit pop-up: confirmEdit() reads #editInput (as deval-dates.test.js).
function editTime(app, field, value) {
  if (!app._input) {
    const input = app._input = { value: '', maxLength: 0, focus() {}, select() {}, addEventListener() {} };
    const doc = app.sandbox.document;
    app.sandbox.document = new Proxy(doc, { get: (t, p) => (p === 'getElementById' ? (id => (id === 'editInput' ? input : t.getElementById(id))) : t[p]) });
  }
  app._input.value = value;
  run(app, `_editField = ${JSON.stringify(field)}`);
  app.confirmEdit();
  app.switchFlightTab('airports');   // the Airports tab as the crew opens it after the edit
}
// A curfew 1600Z-1700Z: at ETA 1430Z it is 90 min away (red); ETA 1300Z, 3 hr away (green).
test('TC-199-131 F-157 (rule 6): an OUT edit that moves the ETA into the curfew raises the badge; one that moves it out lowers it again', () => {
  const { app, pg } = flight({ ZZRB: { weather: BASE.green, curfew: 'CURFEW 1600Z-1700Z' } });
  editTime(app, 'outZ', '0730');
  assert.equal(levelOf(seen(pg.card('ZZRB')), 'OUT 0730'), 'green', 'premise: ETA 1300Z, clear of the curfew');
  editTime(app, 'outZ', '0900');
  assert.equal(app.S.etaDest, '1430', 'premise: the ETA moved');
  assert.equal(levelOf(seen(pg.card('ZZRB')), 'OUT 0900'), 'red', 'into the curfew: ALERT');
  editTime(app, 'outZ', '0730');
  assert.equal(levelOf(seen(pg.card('ZZRB')), 'OUT 0730 again'), 'green', 'NEGATIVE: out of the curfew: CLEAR again');
});

test('TC-199-132 F-157 (rule 6): an IN edit that moves the ETA into the curfew raises the badge; one that moves it out lowers it again', () => {
  const { app, pg } = flight({ ZZRB: { weather: BASE.yellow, curfew: 'CURFEW 1600Z-1700Z' } });
  editTime(app, 'etaDest', '1300');
  assert.equal(levelOf(seen(pg.card('ZZRB')), 'IN 1300'), 'yellow', 'premise: clear of the curfew: the weather\'s REVIEW');
  editTime(app, 'etaDest', '1545');
  assert.equal(levelOf(seen(pg.card('ZZRB')), 'IN 1545'), 'red', 'into the curfew: ALERT');
  editTime(app, 'etaDest', '1300');
  assert.equal(levelOf(seen(pg.card('ZZRB')), 'IN 1300 again'), 'yellow', 'NEGATIVE: out of the curfew: REVIEW again');
});

test('TC-199-133 F-157 positive: an EWINS airport keeps its EWINS badge; only the status badge counts the curfew', () => {
  for (const cf of ['none', 'green', 'yellow', 'red']) {
    const { app, pg } = one157('red', cf, { ewinsWeather: BASE.green, ewinsWindow: '' });   // the E-WINS forecast is clear
    const want = want157('green', cf);
    const first = seen(pg.card('ZZRB'));
    assert.deepEqual(first.badges, [['apt-badge', 'EWINS'], [`apt-badge ${SC[want]}`, LBL[want]]], `EWINS ${cf}: built`);
    run(app, 'updateApt')('ZZRB', 'notams', ' ');
    const typed = seen(pg.card('ZZRB'));
    assert.deepEqual(typed.badges, first.badges, `EWINS ${cf}: typed`);
    assert.equal(levelOf(typed, `EWINS ${cf}`), want);
  }
});

test('TC-199-134 F-157 negative: a non-EWINS airport under a curfew has its single status badge', () => {
  for (const cf of ['yellow', 'red']) {
    const { app, pg } = one157('green', cf);
    assert.deepEqual(seen(pg.card('ZZRB')).badges, [[`apt-badge ${SC[cf]}`, LBL[cf]]], `${cf}: built`);
    run(app, 'updateApt')('ZZRB', 'weather', BASE.green + ' ');
    assert.deepEqual(seen(pg.card('ZZRB')).badges, [[`apt-badge ${SC[cf]}`, LBL[cf]]], `${cf}: typed`);
  }
});

// The rules that colour the "no issues" line (.apt-issue.g) inside a card, as the classes they ask of the card.
const LINE_RULES = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sels, body]) => sels.split(',').map(x => x.trim())
  .filter(x => /^\.apt-card[\w.-]* \.apt-issue\.g$/.test(x)).map(x => [x.split(' ')[0].split('.').filter(Boolean), body.trim()]));
const lineLook = (cardEl) => { const has = cardEl.className.split(/\s+/); return LINE_RULES.filter(([cls]) => cls.every(c => has.includes(c))).map(([, b]) => b); };
const GREY = 'background: var(--well); color: var(--label2);';
const NO_ISSUES = '<div class="apt-issue g">✓ No issues at ETA window</div>';
test('TC-199-135 F-157 point 5 positive: a card without WX or NOTAMs that a curfew raises keeps its "no issues" line grey, built and typed', () => {
  for (const cf of ['none', 'green', 'yellow', 'red']) {
    const { app, pg } = one157('unknown', cf);
    const check = (el, how) => {
      assert.ok(el.querySelector('.apt-issues-list').innerHTML.includes(NO_ISSUES), `${cf} ${how}: premise: the line, its words unchanged`);
      assert.ok(lineLook(el).length >= 1 && lineLook(el).every(b => b === GREY), `${cf} ${how}: grey`);
    };
    check(pg.card('ZZRB'), 'built');
    run(app, 'updateApt')('ZZRB', 'weather', BASE.green); run(app, 'updateApt')('ZZRB', 'weather', '');   // data in, then out
    check(pg.card('ZZRB'), 'typed');
  }
});

test('TC-199-136 F-157 point 5 negative: on a card with WX or NOTAMs a green line is drawn as on main: no grey rule applies', () => {
  for (const cf of ['none', 'green', 'yellow', 'red']) {
    const { app, pg } = one157('green', cf);
    for (const [how, el] of [['built', pg.card('ZZRB')], ['typed', (run(app, 'updateApt')('ZZRB', 'weather', BASE.green + ' '), pg.card('ZZRB'))]]) {
      assert.ok(el.querySelector('.apt-issues-list').innerHTML.includes('<div class="apt-issue g">'), `${cf} ${how}: premise: a green line`);
      assert.deepEqual(lineLook(el), [], `${cf} ${how}: green, as on main`);
      assert.ok(!el.classList.contains('apt-nodata'), `${cf} ${how}: no no-data class`);
    }
  }
  // A card without data that gets weather typed in loses the grey (and its no-data class).
  const { app, pg } = one157('unknown', 'red');
  run(app, 'updateApt')('ZZRB', 'weather', BASE.green);
  assert.deepEqual(lineLook(pg.card('ZZRB')), [], 'data typed in: green');
  assert.ok(!pg.card('ZZRB').classList.contains('apt-nodata'));
});

test('TC-199-137 F-157 negative: the issues list gets evalAirport() as is, and the card\'s level is the NOTES dot', () => {
  for (const [base, cf] of PAIRS) {
    const { app, pg } = one157(base, cf);
    const el = pg.card('ZZRB');
    const want = run(app, `renderAptIssues(evalAirport('ZZRB', '1430', airportData.ZZRB.notams, airportData.ZZRB.weather, null, 'DEST', S.acftType), null)`);
    const list = el.querySelector('.apt-issues-list');
    assert.equal(list.innerHTML.trim(), want.trim(), `${base}/${cf}: the issues list`);
    const line = run(app, 'buildAptStatusLines()').find(l => l.includes('>ZZRB<'));
    const lvl = levelOf(seen(el), `${base}/${cf}`);
    if (base === 'unknown') { assert.equal(line, undefined, `${base}/${cf}: NOTES leaves an airport without data out, as on main`); continue; }
    assert.equal((line.match(/apt-dot (\w+)/) || [])[1], lvl, `${base}/${cf}: the NOTES dot`);
  }
});

test('TC-199-138 F-157: on every fixture airport the card\'s level is the NOTES dot; it differs from evalAirport() only where a curfew is worse', async () => {
  const { findFixtures, readManifest, importFixture } = require('../lib/app-path');
  const fx = findFixtures(process.env.PB_FIXTURES || null);
  assert.ok(fx, 'fixtures not found (set PB_FIXTURES or clone pilotbrief-fixtures beside the repo)');
  let n = 0, raised = 0;
  for (const f of readManifest(fx).fixtures) {
    const imp = await importFixture(f, fx), app = imp.app;
    const cards = new Map(), doc = app.sandbox.document;
    const grid = { querySelectorAll: () => [], appendChild: c => cards.set(c.id, c) };
    app.sandbox.document = new Proxy(doc, { get: (t, p) => (p === 'getElementById' ? (id => (id === 'airportGrid' ? grid : id === 'emptyAirports' ? { style: {} } : t.getElementById(id))) : p === 'createElement' ? (tag => new El(tag)) : t[p]) });
    run(app, 'buildAirportCards()');
    app.sandbox.document = doc;
    const notes = new Map(run(app, 'buildAptStatusLines()').map(l => [(l.match(/display:inline-block">([^<]*)</) || [])[1], (l.match(/apt-dot (\w+)/) || [])[1]]));
    for (const apt of app.getAllAirports()) {
      const d = imp.airportData[apt.icao] || { notams: '', weather: '' };
      const base = app.evalAirport(apt.icao, apt.eta, d.notams, d.weather, apt.wxWindow, apt.role, imp.S.acftType).color;
      const cf = run(app, `evalCurfew(${JSON.stringify(apt.icao)}, ${JSON.stringify(apt.eta)}, ${JSON.stringify(apt.role)})`).color;
      const lvl = levelOf(seen(cards.get(`apc-${apt.icao}`)), `${f.id} #${n}`);
      assert.equal(lvl, want157(base, cf), `${f.id} #${n}: the worst of the two`);
      if (base !== 'unknown') assert.equal(lvl, notes.get(apt.icao), `${f.id} #${n}: the NOTES dot`);
      n++; if (lvl !== base) raised++;
    }
  }
  assert.ok(n > 0 && raised > 0, `premise: ${n} airports, ${raised} raised by a curfew`);
});
