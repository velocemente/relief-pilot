'use strict';
/**
 * TC-198 — Item 4, F-89 / F-90: a pending card opens every NOTAM that a worsening edit newly brought into effect
 * while the alert is pending and that is still in effect, and shows the words (WX, CURFEW) of the current status
 * and of the last worsening edit. The Exec, 14 Dec: Q82 ("Any NOTAM trigger must show expanded in its own group"),
 * Q83 = O-TBD-4-34 B ("Keep every closure a worsening edit newly brought into effect while the alert is pending, and
 * show those still in effect, expanded in their group. Rule 6 tests: positive (a closure that leaves and returns
 * opens, on the pill and the line tap) and negative (a closure in effect throughout isn't opened; one that left and
 * didn't return isn't drawn)").
 *
 * The history (the diagnosis's H1): a runway closure in effect at the alert's base (the status before the alert was
 * first raised, O-TBD-4-28 C) leaves with the first worsening edit (weather, curfew or another NOTAM rises) and comes
 * back with a later one. On main the base hides it (it is never new against the base) and the rest of the cause
 * still above the base hides the latest edit's causes: the closure is drawn collapsed.
 *
 *   TC-198-001  positive: the history with weather; the pill: the closure's group, row and text open; taps 1 to 3
 *   TC-198-002  positive: the same reached by the airport-line tap (no pill)
 *   TC-198-003  positive: the history with a curfew rise
 *   TC-198-004  positive: the history with weather and curfew
 *   TC-198-005  positive: the history with a taxiway closure holding the alert
 *   TC-198-006  positive: a third edit brings a second closure in: both shown, both groups open, the word kept
 *   TC-198-007  F-90: the word of the weather the last edit raised, with the base-relative part non-empty and empty
 *   TC-198-008  negative: a closure in effect throughout (in the base, never left) is no cause and is not opened;
 *               a base NOTAM whose level only rose and fell back is no cause
 *   TC-198-009  negative: a closure that left and did not return is not drawn and not shown; one that came back and
 *               left again while pending is not shown
 *   TC-198-010  negative: a PAPI or lighting NOTAM in effect throughout is not opened beside the returned closure
 *   TC-198-011  negative: a better-only edit clears the alert and what it kept; single edits from the imported times
 *               as on main; main's fall-back (the latest edit's causes when nothing is above the base) kept
 *   TC-198-012  in memory only: not in S, not saved; dropped by a reset, a flight switch and a better-only clear
 *   TC-198-013  two pending airports: one's kept NOTAMs never open the other's
 *   TC-198-014  the look freeze: pending draws and draws after tap 1 whose cause is unchanged are byte-identical to
 *               main (8a59eaa), synthetic and fixtures
 *
 * Synthetic flights use FlightKeys-shaped NOTAM items (header, CREATED:, SCHEDULE:) with invented codes (ZZQA,
 * ZZQB, ZZQC), invented NOTAM numbers and an invented date (09 MAR 26). Expected values come from this file's own
 * timetable and its own reading of the drawn card (an oracle that never calls the code under test). Fixtures are
 * read through the app's import path, named by label (T1–T3, L01–L23) and airports by role; no fixture text, code
 * or NOTAM ID appears here. A missing fixtures checkout fails, never skips. All times are UTC.
 */

const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const crypto = require('crypto');
const { loadApp } = require('../harness');
const { importFixture, readManifest, requireFixtures, peek } = require('../lib/app-path');
const { HTML_V14 } = require('../lib/f158-oracle');   // F-158 PR 2: main's pins (TC-198-014) on the oracle build
const { s3Main } = require('../lib/s3-main');   // S3 PR 1: main's printed-text markup put back for the pins (marks only)

const run = (app, code) => vm.runInContext(code, app.sandbox);
const hm  = s => parseInt(s.slice(0, 2), 10) * 60 + parseInt(s.slice(2), 10);
const addHM = (hhmm, mins) => { const t = ((hm(hhmm) + mins) % 1440 + 1440) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + String(t % 60).padStart(2, '0'); };
const unEsc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const sha = s => crypto.createHash('sha256').update(s.replace(/<wbr>/g, '')).digest('hex');   // S2-F44 (S2-Q9 A): the <wbr> break points in row labels are not text; the pins of main are compared without them
// Sprint 2c: the status mark takes its colour from the card's class (st-g / st-y / st-r / st-u). With main's inline colour
// of that status put back, the card must still give main's digest.
// So too the curfew row (D-TBD-2c-9): the time's colour, which must be the word's, is taken off and main's line is put back.
const DOT = { 'st-g': 'var(--sys-green)', 'st-y': 'var(--sys-yellow-mark)', 'st-r': 'var(--sys-red)', 'st-u': 'var(--label3)' };
const cardAsMain = card => {
  const st = card.className.split(/\s+/).filter(c => c in DOT);
  assert.equal(st.length, 1, 'one status class on the card');
  assert.equal(card.innerHTML.split('<div class="apt-status-indicator"></div>').length, 2, 'one status mark');
  let h = card.innerHTML.replace('<div class="apt-status-indicator"></div>', `<div class="apt-status-indicator" style="background:${DOT[st[0]]}"></div>`);
  if (h.includes('apt-curfew-row')) {
    const word = h.match(/<span class="apt-curfew-label" style="color:(var\(--sys-(?:green|yellow|red)\))">/), time = h.match(/<span class="apt-curfew-delta" style="color:([^"]*)">/);
    assert.ok(word && time && time[1] === word[1], 'the curfew time has the colour of the word CURFEW');
    h = h.replace(time[0], '<span class="apt-curfew-delta">');
    h = h.replace(/(<div class="apt-curfew-row"[^>]*aria-label="[^"]*")>/, '$1 style="border-top:0.5px solid var(--sep)">');
  }
  return h;
};
const plain = x => JSON.parse(JSON.stringify(x));
const pending = app => JSON.parse(run(app, "JSON.stringify([..._aptAlerts])"));
const causeOf = app => icao => plain(run(app, `(() => { const c = _aptAlertCause.get(${JSON.stringify(icao)}); return c ? JSON.parse(JSON.stringify(c)) : null; })()`));
const shownKeys = (app, icao) => { const c = causeOf(app)(icao); return c && c.shown ? [...c.shown.keys].sort() : null; };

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
function withDoc(app) {
  if (app._fakes) return app._fakes;
  const fakes = { editInput: { value: '', maxLength: 0, focus() {}, select() {}, addEventListener() {} } };
  const doc = app.sandbox.document;
  app.sandbox.document = new Proxy(doc, {
    get: (t, p) => (p === 'getElementById'
      ? (id => (id in fakes ? fakes[id] : (fakes.__lookup && fakes.__lookup(id)) || t.getElementById(id)))
      : p === 'createElement' && fakes.__createElement ? fakes.__createElement : t[p]),
  });
  app.sandbox.MutationObserver = FakeMutationObserver;
  app._fakes = fakes;
  return fakes;
}
function page(app) {
  const fakes = withDoc(app);
  const cards = new Map();
  fakes.airportGrid = { scrollTop: 0, querySelectorAll: () => [], appendChild: c => cards.set(c.id, c), getBoundingClientRect: () => ({ top: 100 }) };
  fakes.emptyAirports = { style: {} };
  fakes.__createElement = tag => new El(tag);
  fakes.__lookup = id => {
    if (cards.has(id)) return cards.get(id);
    for (const c of cards.values()) { const e = c._all().find(x => x.id === id); if (e) return e; }
    return null;
  };
  const card = icao => cards.get(`apc-${icao}`);
  return { cards, card, list: icao => card(icao).querySelector('.apt-issues-list'), paste: icao => fakes.__lookup(`api-in-${icao}`) };
}
function edit(app, field, value) {
  withDoc(app).editInput.value = value;
  run(app, `_editField = ${JSON.stringify(field)}`);
  app.confirmEdit();
}
const tap = (app, icao) => app.toggleAptInputs(icao);

// ══ The oracle: this file's own reading of the card ═══════════════════════════
const pres = list => list.querySelectorAll('pre.notam-raw-text');
const openPres = list => pres(list).filter(p => !p.hasAttribute('hidden'));
const rowLabel = pre => { const h = pre.previousElementSibling; const l = h && h.querySelector('.notam-item-label'); return l ? l.textContent : ''; };
const chevOpen = pre => { const c = pre.previousElementSibling && pre.previousElementSibling.querySelector('.notam-chev'); return !!(c && c.classList.contains('open')); };
// A text the crew can see: neither it nor a box around it (up to the issues list) is hidden.
const seen = (pre, list) => { for (let x = pre; x && x !== list; x = x.parentNode) if (x.hasAttribute('hidden')) return false; return true; };
// The bodies of the groups and sub-groups (anything after a group / row header that is not a NOTAM's own text).
const bodies = root => root.querySelectorAll('.notam-group-hdr, .notam-item-hdr').map(h => h.nextElementSibling).filter(b => b && b.tagName !== 'PRE');
const openBodies = root => bodies(root).filter(b => !b.hasAttribute('hidden'));
// A NOTAM's own text on the card (found by its invented number), whether it is drawn, and whether the crew sees it open.
const textOf  = (list, nr) => pres(list).find(p => p.textContent.includes(` ${nr} `)) || null;
const drawn   = (list, nr) => !!textOf(list, nr);
const isOpen  = (list, nr) => { const p = textOf(list, nr); return !!p && seen(p, list) && chevOpen(p); };
// F-158 PR 2 (point 1): every row of one NOTAM (one under each runway it names), each with the NOTAM's text.
const textsOf = (list, nr) => pres(list).filter(p => p.textContent.includes(` ${nr} `));
const allOpen = (list, nr) => textsOf(list, nr).length > 0 && textsOf(list, nr).every(p => seen(p, list) && chevOpen(p));
const groupsOf = (list, nr) => textsOf(list, nr).map(p => groupOf(list, nr, p));
// The group around a row (its header label) and whether that group's body is open.
function groupOf(list, nr, at) {
  const p = at || textOf(list, nr);
  for (let x = p; x && x !== list; x = x.parentNode) if (x.classList.contains('notam-group')) {
    const h = x.querySelector('.notam-group-hdr'), b = h && h.nextElementSibling;
    return { label: h ? h.querySelector('.notam-group-label').textContent : rowLabel(p), open: b ? !b.hasAttribute('hidden') : true };
  }
  return null;
}
// The words beside the code: the text of the header between the code and the role line.
function wordOf(cardHtml, icao) {
  const m = cardHtml.match(new RegExp(`<div class="apt-card-icao[^"]*">${icao}</div>([\\s\\S]*?)<div class="apt-card-role">`));
  assert.ok(m, 'the card header');
  return unEsc(m[1].replace(/<[^>]+>/g, '')).trim();
}
// The Airports pill as screens.html wires it: onclick="_aptAlertSelect(); switchFlightTab('airports')".
const pill = app => { run(app, '_aptAlertSelect()'); app.switchFlightTab('airports'); };

// ══ Synthetic flights: FlightKeys-shaped items, invented codes ══════════════════
// ORIG ZZQA (ETA = OUT), DEST ZZQB (ETA = OUT + 5:30), alternates as given. Flight date 09 MAR 26, OUT 0900Z.
// The NOTAM and weather windows the app reads are the ETA ± 60 min (src/airports.html, unchanged here).
function flight({ orig = {}, dest = {}, alts = [], html } = {}) {
  const app = loadApp(html ? { html } : undefined);
  run(app, 'resetStateForNewFlight()');
  const out = '0900', destOff = 330, taxi = 20;
  Object.assign(app.S, {
    fltNum: 'ZZQ1', date: '09 MAR 26', outZ: out, origIcao: 'ZZQA', destIcao: 'ZZQB',
    etaDest: addHM(out, destOff), destEtaOffsetMins: destOff, tripMinutes: destOff - taxi, taxiMins: taxi, acftType: 'B744',
    altData: alts.map(a => ({ icao: a.icao, role: a.role, ofpEta: addHM(out, a.off), ofpOffsetMins: a.off, currentEta: addHM(out, a.off) })),
  });
  app.sandbox.window._flightDateISO = '2026-03-09';
  const ad = peek(app, 'airportData');
  const put = (icao, d) => { ad[icao] = Object.assign({ notams: '', weather: '' }, d); };
  put('ZZQA', orig); put('ZZQB', dest); alts.forEach(a => put(a.icao, { notams: a.notams || '', weather: a.weather || '', curfew: a.curfew }));
  run(app, '_tlBuild()');
  return app;
}
// A FlightKeys NOTAM item: row 1 (locations, number, window), CREATED:, an optional SCHEDULE:, the body.
const fk = (locs, nr, from, to, body, sched) =>
  `${locs} ${nr}   2026-Mar-09 ${from} - 2026-Mar-09 ${to}\nCREATED:2026-Mar-01 01:23   FL: SFC - UNL\n${sched ? `SCHEDULE: ${sched}\n` : ''}${body}\n\n`;
const key = (locs, nr) => `ID:${locs} ${nr}`;
// The DEST ETA of each OUT used here: 0900 → 1430 (import), 1000 → 1530, 1100 → 1630, 1300 → 1830, 1500 → 2030.
//   K   runway closure, DLY 1400-1500 and 1800-1900: in effect at 1430, 1530, 1830; not at 1630 or 2030
//   K6  the same closure, DLY 1400-1500 and 1800-2100: also in effect at 2030
//   P   PAPI, L lighting, K0 another runway's closure: in effect all day
//   T   taxiway closure 1600-2000: not at 1430, in effect at 1630, 1830 (and 2030: its window touches)
//   C2  taxiway closure 2000-2100: in effect at 2030 only
const NR = { K: 'A1001/26', P: 'A1002/26', T: 'A1003/26', C2: 'A1004/26', L: 'A1005/26', K0: 'A1007/26' };
const K   = fk('ZZQB', NR.K, '14:00', '23:00', 'RWY 10/28 CLSD', 'DLY 1400-1500, 1800-1900');
const K6  = fk('ZZQB', NR.K, '14:00', '23:00', 'RWY 10/28 CLSD', 'DLY 1400-1500, 1800-2100');
const P   = fk('ZZQB', NR.P, '00:00', '23:59', 'RWY 10/28 PAPI U/S');
const L   = fk('ZZQB', NR.L, '00:00', '23:59', 'RWY 10/28 ALS U/S');
const K0  = fk('ZZQB', NR.K0, '00:00', '23:59', 'RWY 04/22 CLSD');
const T   = fk('ZZQB', NR.T, '16:00', '20:00', 'TWY B CLSD');
const C2  = fk('ZZQB', NR.C2, '20:00', '21:00', 'TWY C CLSD');
//   WX  fog from 1600 to 2200: not at 1430, at 1530 (its window touches), 1630, 1830, 2030
//   WX2 fog 1300-1500 and 1800-2000: at 1430 and 1830, not at 1630
//   CF  curfew 1630-2300: yellow at 1430 (120 min to it), red from 1500
const WX  = 'TAF ZZQB 090600Z 0906/1012 27010KT 9999 SCT030\nTEMPO 0916/0922 0800 FG BKN002\n';
const WX2 = 'TAF ZZQB 090600Z 0906/1012 27010KT 9999 SCT030\nTEMPO 0913/0915 0800 FG BKN002\nTEMPO 0918/0920 0800 FG BKN002\n';
const CF  = 'CURFEW 1630-2300Z';
const H = { notams: K + P };   // the closure and its runway's PAPI: drawn together in the RWY 10/28 group

// The edits as the crew makes them on the Briefing (the real edit pop-up's confirm).
const outs = (app, ...vals) => vals.forEach(v => edit(app, 'outZ', v));
// A built flight on the Airport card, its cards drawn before the first edit (as the crew sees them).
function onCard(opts) { const app = flight(opts); const pg = page(app); app.switchFlightTab('airports'); return { app, pg }; }

// The common positive check after the pill (or the line's first draw): the returned closure's group, row and text
// are open; its runway's PAPI row is drawn with its text closed; the card is pending with the given word.
function closureOpen(app, pg, what, word) {
  const list = pg.list('ZZQB');
  assert.ok(pending(app).includes('ZZQB'), `${what}: premise: DEST is pending`);
  assert.ok(drawn(list, NR.K), `${what}: premise: the closure is drawn (in effect)`);
  // F-158 PR 2 (point 1, NOTAM v1.15.0): RWY 10/28 CLSD has a row under RWY 10 and under RWY 28; both groups open
  assert.deepEqual(groupsOf(list, NR.K), [{ label: 'RWY 10', open: true }, { label: 'RWY 28', open: true }], `${what}: the closure's runway groups are open`);
  assert.equal(allOpen(list, NR.K), true, `${what}: the closure's rows and their texts are open`);
  assert.equal(drawn(list, NR.P) && textsOf(list, NR.P).every(p => !seen(p, list)), true, `${what}: the PAPI beside it: drawn, its text closed`);
  if (word !== undefined) assert.equal(wordOf(pg.card('ZZQB').innerHTML, 'ZZQB'), word, `${what}: the word`);
}

// ══ TC-198-001 ════════════════════════════════════════════════════════════════
test('TC-198-001 positive: a closure in effect at the base leaves (weather rises) and returns: open on the pill landing; tap 1 keeps it, tap 2 closes all, tap 3 opens the groups', () => {
  const { app, pg } = onCard({ dest: Object.assign({ weather: WX }, H) });
  assert.equal(drawn(pg.list('ZZQB'), NR.K), true, 'premise: the closure is in effect at the imported ETA (1430)');
  outs(app, '1100');                                   // ETA 1630: weather rises, the closure leaves (worse wins)
  assert.deepEqual(pending(app), ['ZZQB'], 'premise: the alert is raised');
  assert.equal(drawn(pg.list('ZZQB'), NR.K), false, 'premise: the closure is not in effect at 1630');
  outs(app, '1300');                                   // ETA 1830: the closure is back, the weather stays
  assert.equal(drawn(pg.list('ZZQB'), NR.K), true, 'premise: the closure is back');
  pill(app);
  closureOpen(app, pg, 'after the pill', '·WX');
  assert.deepEqual(shownKeys(app, 'ZZQB'), [key('ZZQB', NR.K)], 'the returned closure is a shown cause');
  // Tap 1 on the airport line: the alert is cleared, the closure stays open.
  tap(app, 'ZZQB');
  assert.deepEqual(pending(app), [], 'tap 1 clears the alert');
  const l1 = pg.list('ZZQB');
  assert.equal(isOpen(l1, NR.K), true, 'tap 1: the closure is open');
  assert.deepEqual(openPres(l1).map(p => p.textContent.includes(NR.K)), [true, true], 'tap 1: only the closure\'s texts are open (its RWY 10 and RWY 28 rows, F-158 point 1)');
  // Tap 2 closes everything, the closure's text included (Q67 B).
  tap(app, 'ZZQB');
  assert.equal(openPres(pg.list('ZZQB')).length, 0, 'tap 2: no NOTAM text open');
  assert.equal(openBodies(pg.list('ZZQB')).length, 0, 'tap 2: every group closed');
  // Tap 3 opens the groups and sub-groups; a NOTAM's own text stays closed.
  tap(app, 'ZZQB');
  const l3 = pg.list('ZZQB');
  assert.equal(openBodies(l3).length, bodies(l3).length, 'tap 3: every group open');
  assert.ok(bodies(l3).length > 0);
  assert.equal(openPres(l3).length, 0, 'tap 3: the texts stay closed');
});

// ══ TC-198-002 ════════════════════════════════════════════════════════════════
test('TC-198-002 positive: the same history reached by the airport-line tap (the card drawn and first tapped after the last edit)', () => {
  const app = flight({ dest: Object.assign({ weather: WX }, H) }); const pg = page(app);
  outs(app, '1100', '1300');                           // no card drawn between the edits
  app.switchFlightTab('airports');                     // the card as drawn, no pill
  assert.equal(run(app, '_aptAlertIcon'), true, 'premise: the pill was not tapped');
  closureOpen(app, pg, 'before the line tap', '·WX');
  tap(app, 'ZZQB');
  assert.deepEqual(pending(app), []);
  assert.equal(isOpen(pg.list('ZZQB'), NR.K), true, 'tap 1 on the line: the closure is open');
  assert.equal(wordOf(pg.card('ZZQB').innerHTML, 'ZZQB'), '', 'tap 1 removes the word');
  tap(app, 'ZZQB');
  assert.equal(openPres(pg.list('ZZQB')).length + openBodies(pg.list('ZZQB')).length, 0, 'tap 2 closes everything');
});

// ══ TC-198-003 / -004 / -005 ════════════════════════════════════════════════════
test('TC-198-003 positive: the history with a curfew rise holding the alert: the returned closure is open', () => {
  const { app, pg } = onCard({ dest: Object.assign({ curfew: CF }, H) });
  outs(app, '1100', '1300');
  pill(app);
  closureOpen(app, pg, 'curfew', '·CURFEW');
});
test('TC-198-004 positive: the history with weather and curfew: the returned closure is open', () => {
  const { app, pg } = onCard({ dest: Object.assign({ weather: WX, curfew: CF }, H) });
  outs(app, '1100', '1300');
  pill(app);
  closureOpen(app, pg, 'weather and curfew', '·WX/CURFEW');
});
test('TC-198-005 positive: the history with a taxiway closure holding the alert: both the taxiway closure and the returned closure are open', () => {
  const { app, pg } = onCard({ dest: { notams: K + P + T } });
  outs(app, '1100');                                   // 1630: the taxiway closure arrives, the runway closure leaves
  assert.deepEqual(pending(app), ['ZZQB']);
  outs(app, '1300');                                   // 1830: the runway closure is back, the taxiway closure stays
  pill(app);
  closureOpen(app, pg, 'taxiway', '');
  const list = pg.list('ZZQB');
  assert.equal(isOpen(list, NR.T), true, 'the taxiway closure (above the base) stays open');
  assert.deepEqual(groupOf(list, NR.T), { label: 'Taxiway NOTAMs', open: true });
});

// ══ TC-198-006 ════════════════════════════════════════════════════════════════
test('TC-198-006 positive: a third edit brings a second closure in while the first is still in effect: both shown, both groups open', () => {
  const { app, pg } = onCard({ dest: { notams: K6 + P + C2, weather: WX } });
  outs(app, '1100', '1300');                           // the closure leaves and returns (1830)
  outs(app, '1500');                                   // 2030: the closure stays in effect; the taxiway closure C2 arrives
  assert.deepEqual(pending(app), ['ZZQB'], 'premise: still pending');
  pill(app);
  closureOpen(app, pg, 'third edit', '·WX');
  const list = pg.list('ZZQB');
  assert.equal(isOpen(list, NR.C2), true, 'the new taxiway closure is open');
  assert.deepEqual(groupOf(list, NR.C2), { label: 'Taxiway NOTAMs', open: true });
  assert.deepEqual(shownKeys(app, 'ZZQB'), [key('ZZQB', NR.K), key('ZZQB', NR.C2)]);
});

// ══ TC-198-007 ════════════════════════════════════════════════════════════════
test('TC-198-007 F-90: the weather the last edit raised is shown as the word, whether or not anything is above the base', () => {
  // (a) Base-relative part non-empty: fog at the base (1430); the first edit (1630) drops it and brings the taxiway
  // closure in; the second (1830) brings the fog back (as at the base) with the taxiway closure still in effect.
  {
    const { app, pg } = onCard({ dest: { notams: T + P, weather: WX2 } });
    outs(app, '1100');
    assert.deepEqual(pending(app), ['ZZQB'], 'premise: the taxiway closure raises the alert');
    assert.equal(wordOf(pg.card('ZZQB').innerHTML, 'ZZQB'), '', 'premise: no word (the weather fell)');
    outs(app, '1300');
    pill(app);
    assert.equal(wordOf(pg.card('ZZQB').innerHTML, 'ZZQB'), '·WX', 'the fog the last edit raised is shown');
    assert.equal(isOpen(pg.list('ZZQB'), NR.T), true, 'the taxiway closure stays open');
  }
  // (b) Base-relative part empty: as (a) with a taxiway closure of 1600-1700, which the second edit (1830) takes out
  // again: the fog is back at its base level and nothing is above the base (the fall-back, as on main).
  {
    const T2 = fk('ZZQB', NR.T, '16:00', '17:00', 'TWY B CLSD');
    const { app, pg } = onCard({ dest: { notams: T2 + P, weather: WX2 } });
    outs(app, '1100', '1300');                         // 1830: the taxiway closure (1600-1700) is out, the fog is back
    assert.deepEqual(pending(app), ['ZZQB'], 'premise: still pending (the fog rose)');
    assert.equal(drawn(pg.list('ZZQB'), NR.T), false, 'premise: nothing above the base');
    pill(app);
    assert.equal(wordOf(pg.card('ZZQB').innerHTML, 'ZZQB'), '·WX', 'the fog the last edit raised is shown');
  }
});

// ══ TC-198-008 ════════════════════════════════════════════════════════════════
test('TC-198-008 negative: a closure in effect throughout is no cause and is not opened; a base NOTAM whose level only rose and fell back is no cause', () => {
  // (a) The other runway's closure K0 is in effect at the base and at every edit; the returned closure K is the cause.
  const { app, pg } = onCard({ dest: { notams: K + P + K0, weather: WX } });
  outs(app, '1100', '1300');
  pill(app);
  const list = pg.list('ZZQB');
  closureOpen(app, pg, 'beside K0', '·WX');
  assert.equal(drawn(list, NR.K0), true, 'premise: K0 is drawn (in effect)');
  assert.equal(textsOf(list, NR.K0).some(p => seen(p, list)), false, 'K0\'s texts are closed');
  // F-158 PR 2 (point 1): K0 has a row under RWY 04 and under RWY 22; neither group is opened
  assert.deepEqual(groupsOf(list, NR.K0), [{ label: 'RWY 04', open: false }, { label: 'RWY 22', open: false }], 'K0\'s groups are closed');
  assert.ok(!shownKeys(app, 'ZZQB').includes(key('ZZQB', NR.K0)), 'K0 is not a shown cause');
  tap(app, 'ZZQB');
  assert.equal(textsOf(pg.list('ZZQB'), NR.K0).some(p => seen(p, pg.list('ZZQB'))), false, 'tap 1 does not open K0');
  // (b) A NOTAM in the base at yellow rises to red with a weather rise, then falls back to yellow while a new weather
  // kind keeps the alert: it never left and is back at its base level: not a cause (as on main).
  const app2 = flight({ dest: H });
  const id = key('ZZQB', NR.P);
  const s = (wx, kinds, lvl) => ({ ZZQB: { wx, notam: lvl, curfew: 'none', wxKinds: kinds, notamIds: { [id]: lvl } } });
  const apply = run(app2, '_aptAlertApply');
  apply(s('green', {}, 'yellow'), s('red', { 'TEMPO VIS': 'red' }, 'red'));
  assert.deepEqual(shownKeys(app2, 'ZZQB'), [id], 'premise: while it is above its base level it is a cause');
  apply(s('red', { 'TEMPO VIS': 'red' }, 'red'), s('red', { 'TEMPO VIS': 'red', TSRA: 'red' }, 'yellow'));
  assert.deepEqual(pending(app2), ['ZZQB'], 'premise: still pending (a new weather kind)');
  assert.deepEqual(shownKeys(app2, 'ZZQB'), [], 'back at its base level, never left: not a cause');
});

// ══ TC-198-009 ════════════════════════════════════════════════════════════════
test('TC-198-009 negative: a closure that left and did not return is not drawn or shown; one that returned and left again is not shown', () => {
  // (a) K leaves at 1605 (fog rises) and stays out; a taxiway closure arrives at 1655 (a second worsening).
  {
    const T3 = fk('ZZQB', NR.T, '17:30', '18:00', 'TWY B CLSD');   // not at 1605, in effect at 1655
    const { app, pg } = onCard({ dest: { notams: K + P + T3, weather: WX } });
    outs(app, '1035', '1125');                         // ETA 1605 (the fog rises), 1655 (T3 arrives): K out at both
    assert.deepEqual(pending(app), ['ZZQB']);
    pill(app);
    const list = pg.list('ZZQB');
    assert.equal(drawn(list, NR.K), false, 'the closure that left is not drawn');
    assert.ok(!shownKeys(app, 'ZZQB').includes(key('ZZQB', NR.K)), 'and not a shown cause');
  }
  // (b) K returns at 1830 (kept), then leaves again at 2030 while C2 keeps the alert: K is not shown or drawn.
  {
    const { app, pg } = onCard({ dest: { notams: K + P + C2, weather: WX } });
    outs(app, '1100', '1300');
    assert.deepEqual(shownKeys(app, 'ZZQB'), [key('ZZQB', NR.K)], 'premise: K returned and is shown');
    outs(app, '1500');                                 // 2030: K out, C2 in
    assert.deepEqual(pending(app), ['ZZQB'], 'premise: still pending');
    pill(app);
    assert.equal(drawn(pg.list('ZZQB'), NR.K), false, 'K is not drawn');
    assert.deepEqual(shownKeys(app, 'ZZQB'), [key('ZZQB', NR.C2)], 'only C2 is shown');
    assert.equal(isOpen(pg.list('ZZQB'), NR.C2), true);
  }
});

// ══ TC-198-010 ════════════════════════════════════════════════════════════════
test('TC-198-010 negative: a PAPI and a lighting NOTAM in effect throughout are not opened beside the returned closure', () => {
  const { app, pg } = onCard({ dest: { notams: K + P + L, weather: WX } });
  outs(app, '1100', '1300');
  pill(app);
  closureOpen(app, pg, 'PAPI and lighting', '·WX');
  const list = pg.list('ZZQB');
  for (const nr of [NR.P, NR.L]) {
    assert.equal(drawn(list, nr), true, `premise: ${nr} drawn`);
    assert.equal(textsOf(list, nr).some(p => seen(p, list)), false, `${nr}: its texts are closed`);
  }
  assert.deepEqual(shownKeys(app, 'ZZQB'), [key('ZZQB', NR.K)], 'only the returned closure is a cause');
  assert.deepEqual(openPres(list).map(p => p.textContent.includes(NR.K)), [true, true], 'the open texts: the closure\'s two rows (F-158 point 1)');
});

// ══ TC-198-011 ════════════════════════════════════════════════════════════════
test('TC-198-011 negative: a better-only edit clears the alert and what it kept; single edits from the imported times as on main; main\'s fall-back kept', () => {
  // (a) After the history, a better-only edit clears; a new alert in which K is in effect throughout does not open K.
  {
    const { app, pg } = onCard({ dest: Object.assign({ weather: WX }, H) });
    outs(app, '1100', '1300');
    assert.deepEqual(shownKeys(app, 'ZZQB'), [key('ZZQB', NR.K)], 'premise: the returned closure is kept and shown');
    outs(app, '0900');                                 // 1430: the fog goes, K stays: better only
    assert.deepEqual(pending(app), [], 'the better-only edit clears the alert');
    assert.equal(causeOf(app)('ZZQB'), null, 'and everything it kept');
    outs(app, '1000');                                 // 1530: the fog rises, K stays in effect throughout
    assert.deepEqual(pending(app), ['ZZQB'], 'premise: a new alert');
    pill(app);
    const list = pg.list('ZZQB');
    assert.equal(drawn(list, NR.K), true, 'premise: K drawn');
    assert.equal(seen(textOf(list, NR.K), list), false, 'K (in effect throughout the new alert) is not opened');
    assert.deepEqual(shownKeys(app, 'ZZQB'), [], 'no NOTAM cause');
    assert.equal(wordOf(pg.card('ZZQB').innerHTML, 'ZZQB'), '·WX');
  }
  // (b) Single OUT edits from the imported times: every NOTAM new or higher at a pending airport (this file's own
  // reading of the status before and after) is the shown cause and is drawn open; nothing else is shown.
  for (let m = -240; m <= 480; m += 30) {
    const { app, pg } = onCard({ orig: { notams: fk('ZZQA', 'A2001/26', '09:00', '12:00', 'RWY 05/23 CLSD') },
                                 dest: { notams: K + P + T + C2 + K0, weather: WX, curfew: CF } });
    const b = plain(run(app, '_aptAlertSnap()'));
    const out = addHM('0900', m);
    outs(app, out);
    const a = plain(run(app, '_aptAlertSnap()'));
    const R = { green: 1, yellow: 2, red: 3 };
    for (const icao of pending(app)) {
      const want = Object.keys(a[icao].notamIds).filter(k => (R[a[icao].notamIds[k]] || 0) > (R[b[icao].notamIds[k]] || 0)).sort();
      assert.deepEqual(shownKeys(app, icao), want, `OUT ${out} ${icao}: the shown NOTAM causes are those new or higher`);
      const list = pg.list(icao);
      pres(list).forEach(p => {
        const nr = (p.textContent.match(/ (A\d{4}\/26) /) || [])[1];
        const isCause = want.some(k => k.endsWith(` ${nr}`));
        assert.equal(seen(p, list), isCause, `OUT ${out} ${icao} ${nr}: open exactly when a cause`);
      });
    }
  }
  // (c) Main's fall-back: nothing is above the base, the latest worsening edit's NOTAM is shown (base K red; K falls to
  // yellow while J arrives; J leaves while K rises back to red).
  {
    const app = flight({ dest: H });
    const k = key('ZZQB', NR.K), j = key('ZZQB', NR.T);
    const s = ids => ({ ZZQB: { wx: 'none', notam: Object.values(ids).includes('red') ? 'red' : 'yellow', curfew: 'none', wxKinds: {}, notamIds: ids } });
    const apply = run(app, '_aptAlertApply');
    apply(s({ [k]: 'red' }), s({ [k]: 'yellow', [j]: 'red' }));
    assert.deepEqual(shownKeys(app, 'ZZQB'), [j], 'premise');
    apply(s({ [k]: 'yellow', [j]: 'red' }), s({ [k]: 'red' }));
    assert.deepEqual(pending(app), ['ZZQB'], 'premise: still pending (K rose)');
    assert.deepEqual(shownKeys(app, 'ZZQB'), [k], 'the latest worsening edit\'s cause, as on main');
  }
});

// ══ TC-198-012 ════════════════════════════════════════════════════════════════
test('TC-198-012 in memory only: what the alert keeps is not in S and not saved; a reset, a flight switch and a better-only clear drop it', () => {
  const kOf = key('ZZQB', NR.K);
  // What the alert's entry holds besides its base, last and shown (the kept NOTAMs).
  const extra = app => { const c = causeOf(app)('ZZQB'); if (!c) return ''; const { base, last, shown, ...rest } = c; return JSON.stringify(rest); };
  const history = () => { const r = onCard({ dest: Object.assign({ weather: WX }, H) }); outs(r.app, '1100', '1300'); return r; };
  // The same flight afterwards with K in effect throughout a new alert: K must not be opened.
  const freshAlert = (app, pg) => {
    app.switchFlightTab('airports');
    outs(app, '0900');                                 // 1430: no alert (the fog goes, or nothing changes)
    assert.deepEqual(pending(app), [], 'premise: no alert at 1430');
    outs(app, '1000');                                 // 1530: the fog rises, K in effect throughout
    assert.deepEqual(pending(app), ['ZZQB'], 'premise: a new alert');
    pill(app);
    assert.equal(seen(textOf(pg.list('ZZQB'), NR.K), pg.list('ZZQB')), false, 'nothing kept from before opens K');
  };
  {
    const { app } = history();
    assert.ok(extra(app).includes(kOf), 'premise: the alert keeps the returned closure');
    assert.ok(!JSON.stringify(app.S).includes(kOf), 'the kept key is not in S');
    app.saveFlight();
    assert.ok(!JSON.stringify(app.getFlights()).includes(kOf), 'nor in the saved flights');
  }
  // A reset (new import) drops it.
  {
    const { app } = history();
    run(app, 'resetStateForNewFlight()');
    assert.equal(run(app, '_aptAlertCause.size'), 0);
    const again = onCard({ dest: Object.assign({ weather: WX }, H) });
    // The same app after a reset, set up again with the same flight: no carry-over.
    const ad = peek(app, 'airportData');
    Object.assign(app.S, plain(again.app.S)); ad.ZZQA = plain(peek(again.app, 'airportData').ZZQA); ad.ZZQB = plain(peek(again.app, 'airportData').ZZQB);
    app.sandbox.window._flightDateISO = '2026-03-09'; run(app, '_tlBuild()');
    const pg = page(app);
    freshAlert(app, pg);
  }
  // A flight switch (loadFlight of a saved flight) drops it.
  {
    const { app } = history();
    app.saveFlight();
    app.loadFlight(app.getFlights()[0]);
    assert.equal(run(app, '_aptAlertCause.size'), 0, 'the flight switch drops the alert and what it kept');
    const pg = page(app);
    freshAlert(app, pg);
  }
  // A better-only clear drops it (TC-198-011 (a) shows it opens nothing afterwards).
  {
    const { app } = history();
    outs(app, '0900');
    assert.equal(causeOf(app)('ZZQB'), null);
    assert.equal(extra(app), '');
  }
});

// ══ TC-198-013 ════════════════════════════════════════════════════════════════
test('TC-198-013 two pending airports: one airport\'s kept NOTAMs never open the other\'s', () => {
  // One NOTAM number listed at DEST and at the DEST ALT ZZQC (ETA OUT + 6:30: 1530, 1730, 1930). At DEST it leaves and
  // returns (kept); at ZZQC it is in effect throughout, and the fog (1700-2200) raises ZZQC's alert.
  const shared = 'ZZQB ZZQC';
  const KB = fk(shared, NR.K, '14:00', '23:00', 'RWY 10/28 CLSD', 'DLY 1400-1500, 1800-1900');
  const KC = fk(shared, NR.K, '00:00', '23:59', 'RWY 10/28 CLSD');
  const { app, pg } = onCard({
    dest: { notams: KB + P, weather: WX },
    alts: [{ icao: 'ZZQC', role: 'DEST ALT', off: 390, notams: KC, weather: 'TAF ZZQC 090600Z 0906/1012 27010KT 9999 SCT030\nTEMPO 0917/0922 0800 FG BKN002\n' }],
  });
  outs(app, '1100', '1300');
  assert.deepEqual(pending(app).sort(), ['ZZQB', 'ZZQC'], 'premise: both pending');
  pill(app);
  assert.deepEqual(shownKeys(app, 'ZZQB'), [key(shared, NR.K)], 'premise: DEST keeps and shows the returned NOTAM');
  assert.equal(isOpen(pg.list('ZZQB'), NR.K), true, 'DEST: open');
  const lc = pg.list('ZZQC');
  assert.equal(drawn(lc, NR.K), true, 'premise: ZZQC draws the same NOTAM (in effect throughout)');
  assert.equal(seen(textOf(lc, NR.K), lc), false, 'ZZQC: not opened by DEST\'s kept NOTAM');
  assert.deepEqual(shownKeys(app, 'ZZQC'), [], 'ZZQC: no NOTAM cause');
  assert.equal(wordOf(pg.card('ZZQC').innerHTML, 'ZZQC'), '·WX');
});

// ══ TC-198-014 ════════════════════════════════════════════════════════════════
// The look freeze. Each case is a history of edits (OUT or OFF, minutes from the OFP's planned time; 'tap': the crew
// opens a pending card, which clears it) on the synthetic flight or a fixture. For every card pending at the end, in
// list order: the digest of the card after the pill and after tap 1, its shown cause, and the NOTAM texts the last edit
// newly drew on it (and whether each is open after the pill: this file's oracle).
// ── look-freeze runner start
function lfFixtures() {
  const dir = requireFixtures();
  let n = 0, t = 0;
  const byLabel = new Map();
  for (const fx of readManifest(dir).fixtures.filter(f => f.format === 'flightkeys'))
    byLabel.set(/_prototype$/.test(fx.id) ? 'T' + (++t) : 'L' + String(++n).padStart(2, '0'), fx);
  return { dir, byLabel };
}
// The app's clock fixed at 12:00Z on a date (the harness fixes it at 30 Oct 2026 00:00Z).
function atNoon(app, iso) {
  const t = Date.parse(`${iso}T12:00:00Z`);
  assert.ok(Number.isFinite(t), 'a package date');
  const D = app.sandbox.Date;
  app.sandbox.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(t); } static now() { return t; } };
}
async function lfRun(c, html) {
  let app;
  if (c.syn) app = flight(Object.assign({ html }, LF_SYN[c.syn]));
  else {
    const { dir, byLabel } = lfFixtures();
    const fx = byLabel.get(c.label);
    assert.ok(fx, `fixture ${c.label}`);
    app = loadApp(html ? { html } : undefined);
    atNoon(app, fx.date);   // the clock the diagnosis used: the package's date at 12:00Z
    app = (await importFixture(fx, dir, { app })).app;
  }
  if (html) s3Main(app);   // S3 PR 1: the NOTAM text under a row gains .raw-nb marks only (test/unit/s3-reader.test.js)
  const pg = page(app);
  app.switchFlightTab('airports');
  const out0 = app.S.outZ, off0 = addHM(app.S.outZ, Number(app.S.taxiMins) || 0);
  const textsOf = icao => { const l = pg.list(icao); return l ? pres(l).map(p => p.textContent) : []; };
  let before = {};
  c.steps.forEach((s, i) => {
    if (i === c.steps.length - 1) app.getAllAirports().forEach(a => { before[a.icao] = new Set(textsOf(a.icao)); });
    if (s[0] === 'tap') { tap(app, app.getAllAirports().find(a => a.role === s[1]).icao); return; }   // the crew taps a card's line
    // OUT / OFF: minutes from the OFP's planned time; OUT+ / OFF+: minutes from the time as it stands (a step).
    const cur = s[0] === 'OUT+' ? app.S.outZ : s[0] === 'OFF+' ? (app.S.offZ || addHM(app.S.outZ, Number(app.S.taxiMins) || 0)) : null;
    edit(app, s[0].startsWith('OUT') ? 'outZ' : 'offZ', addHM(cur || (s[0] === 'OUT' ? out0 : off0), s[1]));
  });
  pill(app);
  const res = [];
  const order = app.getAllAirports().filter(a => pending(app).includes(a.icao));
  order.forEach((a, n) => {
    const c0 = causeOf(app)(a.icao);
    const shown = c0 && c0.shown ? { wx: !!c0.shown.wx, curfew: !!c0.shown.curfew, keys: c0.shown.keys.length ? sha([...c0.shown.keys].sort().join('|')).slice(0, 16) : '' } : null;
    const list = pg.list(a.icao);
    const fresh = pres(list).filter(p => !(before[a.icao] || new Set()).has(p.textContent));
    const r = { card: `${c.name} ${a.role} #${n + 1}`, pending: sha(cardAsMain(pg.card(a.icao))), shown,
                fresh: fresh.length, freshOpen: fresh.filter(p => seen(p, list)).length };
    tap(app, a.icao);
    r.tap1 = sha(cardAsMain(pg.card(a.icao)));
    res.push(r);
  });
  return res;
}
// ── look-freeze runner end
// The synthetic flights of TC-198-001…013, by name.
const LF_SYN = {
  H_WX:    { dest: Object.assign({ weather: WX }, H) },
  H_CF:    { dest: Object.assign({ curfew: CF }, H) },
  H_WXCF:  { dest: Object.assign({ weather: WX, curfew: CF }, H) },
  H_TWY:   { dest: { notams: K + P + T } },
  H_3:     { dest: { notams: K6 + P + C2, weather: WX } },
  H_K0:    { dest: { notams: K + P + K0, weather: WX } },
  WORD_A:  { dest: { notams: T + P, weather: WX2 } },
  WORD_B:  { dest: { notams: fk('ZZQB', NR.T, '16:00', '17:00', 'TWY B CLSD') + P, weather: WX2 } },
  TWO:     { dest: { notams: fk('ZZQB ZZQC', NR.K, '14:00', '23:00', 'RWY 10/28 CLSD', 'DLY 1400-1500, 1800-1900') + P, weather: WX },
             alts: [{ icao: 'ZZQC', role: 'DEST ALT', off: 390, notams: fk('ZZQB ZZQC', NR.K, '00:00', '23:59', 'RWY 10/28 CLSD'),
                      weather: 'TAF ZZQC 090600Z 0906/1012 27010KT 9999 SCT030\nTEMPO 0917/0922 0800 FG BKN002\n' }] },
};
// Minutes from the synthetic OUT (0900): +120 → 1100 (ETA 1630), +240 → 1300 (1830), +360 → 1500 (2030), +60 → 1000 (1530).
const LF_CASES = [
  { name: 'syn H_WX single',        syn: 'H_WX',   steps: [['OUT', 120]] },
  { name: 'syn H_WX history',       syn: 'H_WX',   steps: [['OUT', 120], ['OUT', 240]] },
  { name: 'syn H_CF history',       syn: 'H_CF',   steps: [['OUT', 120], ['OUT', 240]] },
  { name: 'syn H_WXCF history',     syn: 'H_WXCF', steps: [['OUT', 120], ['OUT', 240]] },
  { name: 'syn H_TWY single',       syn: 'H_TWY',  steps: [['OUT', 120]] },
  { name: 'syn H_TWY history',      syn: 'H_TWY',  steps: [['OUT', 120], ['OUT', 240]] },
  { name: 'syn H_3 history',        syn: 'H_3',    steps: [['OUT', 120], ['OUT', 240], ['OUT', 360]] },
  { name: 'syn H_K0 history',       syn: 'H_K0',   steps: [['OUT', 120], ['OUT', 240]] },
  { name: 'syn WORD_A history',     syn: 'WORD_A', steps: [['OUT', 120], ['OUT', 240]] },
  { name: 'syn WORD_B history',     syn: 'WORD_B', steps: [['OUT', 120], ['OUT', 240]] },
  { name: 'syn H_WX cleared again', syn: 'H_WX',   steps: [['OUT', 120], ['OUT', 240], ['OUT', 0], ['OUT', 60]] },
  { name: 'syn TWO history',        syn: 'TWO',    steps: [['OUT', 120], ['OUT', 240]] },
  // Fixtures: single edits (TC-194-041's and the diagnosis's single-edit cells) and the diagnosis's histories.
  { name: 'T1 single',  label: 'T1',  steps: [['OUT', -60]] },
  { name: 'L20 single', label: 'L20', steps: [['OUT', 60]] },
  { name: 'L23 single', label: 'L23', steps: [['OUT', -60]] },
  { name: 'L02 single', label: 'L02', steps: [['OUT', 145]] },
  { name: 'L14 single', label: 'L14', steps: [['OUT', 235]] },
  { name: 'L14 history', label: 'L14', steps: [['OUT', 225], ['tap', 'DEST'], ['OUT', 690], ['OUT', 240]] },
  { name: 'L18 history', label: 'L18', steps: [['OUT', 135], ['tap', 'ORIG'], ['tap', 'ORIG'], ['OUT', -285], ['OUT', -270]] },
  { name: 'L06 history', label: 'L06', steps: [['OUT', -150], ['OUT', -135]] },
  // The diagnosis's chain sweep, read as steps (each edit moves OUT or OFF from where it stands; OFF from OUT + taxi
  // when it is not set): four L06 runs whose DEST is drawn collapsed on main, and an L11 run with its cause unchanged.
  { name: 'L06 chain2 a', label: 'L06', steps: [['OUT+', -180], ['OUT+', 60]] },
  { name: 'L06 chain2 b', label: 'L06', steps: [['OUT+', -180], ['OFF+', 60]] },
  { name: 'L06 chain2 c', label: 'L06', steps: [['OFF+', -180], ['OUT+', -60]] },
  { name: 'L06 chain2 d', label: 'L06', steps: [['OFF+', -180], ['OFF+', 60]] },
  { name: 'L11 chain2 a', label: 'L11', steps: [['OFF+', -120], ['OUT+', -120]] },
];

// Digests taken on main (8a59eaa) with this runner: every card whose shown cause the change leaves as it is.
// Re-recorded for the Sprint 2b colours: with the new colour settings mapped back, every digest was the one before.
// Re-recorded for the Sprint 2b text sizes: with the sizes and the airport header's spacing taken out, every digest was the one before.
const PIN_014 = {
  "syn H_WX single DEST #1 pending": "8f1f74c7d80e2f568de227e44bcfff212cb9e95a9f8d313714a788203190c14f",
  "syn H_WX single DEST #1 after tap 1": "274aa9482613a26484cad39d197aa6cf815512b79e15724381f8f145bc297714",
  "syn H_TWY single DEST #1 pending": "c58e689c8f1470aa5acf3017d04f3d2d401064f29ba2fdc5aee7295c8d74c264",
  "syn H_TWY single DEST #1 after tap 1": "137d2e72107ad1d5c118b5b1c34b79c0ac069ba50d085cc88945bde21d88ab5a",
  "syn WORD_B history DEST #1 pending": "0f18d287767533ef909ba5c9008a88cc6a579e1f316d727632f0ee5a401142c1",
  "syn WORD_B history DEST #1 after tap 1": "829f6e7598c9d279b45d399e8628ee01520b8f227b675036dba275a284d4f07d",
  "syn H_WX cleared again DEST #1 pending": "33d7fdbe295512c645fbcafea22c49b0a081fdfecc06a8e416fea84323497791",
  "syn H_WX cleared again DEST #1 after tap 1": "c5d342e79aa9294d9f5ff7b6ab404a81b7a7ba1a15b8a9242ed6e621bfb9551d",
  "syn TWO history DEST ALT #2 pending": "1717fa1170359b6f6951f256786d659c86b200f92bbdfd22a98ff0f3dbd416b7",
  "syn TWO history DEST ALT #2 after tap 1": "37cdc55244ab11f842e921c6094b543036461aed7e0e41b90c85914352021d0c",
  "T1 single DEST #1 pending": "81e93c818e73a2cdedfc3619862d1dcb05c63df02ed4f91a91161aee21c54639",
  "T1 single DEST #1 after tap 1": "932f89911844c6d2f3bf0ad86b4c2d51a21fa1f8e2fae27c03c27e1864fe1371",
  "T1 single DEST ALT #2 pending": "0210d1e96b6d1873f7c250b8342155e0ce2dc4f8146ad977578e103ead956550",
  "T1 single DEST ALT #2 after tap 1": "c39f5faec4050a9bd1ef554e1e4190445fe4e3c53f52669ca31b82b6610c5936",
  "L20 single EN ROUTE ALT #1 pending": "a09e3ad363f39519670a69aaa522d331b1552720db1257afd25bb8fcedc05814",
  "L20 single EN ROUTE ALT #1 after tap 1": "a7e583e70b101095dac0e38f3c4348ea9f97ce5b7adeca2c1e6b95c458a55141",
  "L20 single EN ROUTE ALT #2 pending": "ce7267ffd1e60ceab7491abc7b31815b2c800823ea812ac3aecf9e0781db948f",
  "L20 single EN ROUTE ALT #2 after tap 1": "4994ed82e8eb0ebced190b80e76cb48c257d5cbf22473ab407fe559cf6ba94a6",
  "L23 single ORIG #1 pending": "7fc3ccf4cc05ef07905d86691b7583008ef8c2f4787b7ef3daedb05c1359a6cd",
  "L23 single ORIG #1 after tap 1": "99043c6214551b1b0b491690ad96e5b36dc4f938a776dc5275426e6604c99bca",
  "L02 single DEST ALT #1 pending": "628b0b4f47d7d99a4138434eeac48942589539c7c6a61f75af72e0b150988888",
  "L02 single DEST ALT #1 after tap 1": "79930a83f4b4fc453ee512075c30397b54bb42483b6c52e0e8cf7a413f425237",
  "L02 single EN ROUTE ALT #2 pending": "dddf9769868e4ddc0ef95645732b0e8a728d986a730a06cbcbc11a60f8c105f4",
  "L02 single EN ROUTE ALT #2 after tap 1": "a18ec86edcea743f619d35eb5f16aeba78ccf34fa691de25e1b8c565d8165e4e",
  "L02 single EN ROUTE ALT #3 pending": "0aaaf3275f68bf262ac06335d7e136bcf6616b807d005a593ea6154380cd4181",
  "L02 single EN ROUTE ALT #3 after tap 1": "95d0c57ed74d15dad3b9f2500db8f06e24ba4ade4769f7f4cfc04217200367f7",
  "L14 single DEST ALT #1 pending": "b4420b24bdaf32a1009e165a0bece854b9aaa8af262375ef77b2dd4dbc8ad414",
  "L14 single DEST ALT #1 after tap 1": "627e9b5338437cf5babe28945d11137fe491248bb884e639303aa0b04318445c",
  "L14 single EN ROUTE ALT #2 pending": "71d2509ae40783b6ea8f413652de58167de6c147e9c48fdf493ed4a45766b9bf",
  "L14 single EN ROUTE ALT #2 after tap 1": "5dd92aec0286ff7cac4c2b227c402b27668e0a5824ab5d4c2be7c1c310eefdb0",
  "L14 single EN ROUTE ALT #3 pending": "ce10c00947e4ea287cb6c81e57abc578741f832c6234b4451cec95355c697e64",
  "L14 single EN ROUTE ALT #3 after tap 1": "d98ca84910cbceae99bc494dd797d2750f783996dd09ae1f309c1cccc6d08d21",
  "L14 history DEST ALT #1 pending": "267d7505747e0c8ebfa885d8e90d6171687006491736929b10ca754c2ce7ee9f",
  "L14 history DEST ALT #1 after tap 1": "f8360ff8f359f44aed9ef592269c24f28bb4169094492be46726d1c01cfcf34d",
  "L14 history EN ROUTE ALT #3 pending": "830dae2b098697274bd2de856891b042b50702dcc9b4df33e4990adaa3a49f7a",
  "L14 history EN ROUTE ALT #3 after tap 1": "66ecfff8e5f2af0162106684aed6ea742a3f683a2318eeb9c1c386e1890999e4",
  "L18 history EN ROUTE ALT #2 pending": "a0b313cfe010f034d70a922381db3b48557629353d5fbba82e61da145c8448f6",
  "L18 history EN ROUTE ALT #2 after tap 1": "bb5a6312b1e49679ee74869179dc52ee278a9d3de4de0bf1ae667f4eee160bee",
  "L11 chain2 a DEST ALT #1 pending": "c1737aeb2231afc074111f2489017d9264d6b17ed66ee82bfc4d936ee043b1f8",
  "L11 chain2 a DEST ALT #1 after tap 1": "cbc8faf30002db72f683192b34fea3cbb84a13d87744d64f1bf371990a725d18",
  "L11 chain2 a EN ROUTE ALT #2 pending": "16899afc5bf1b2b104fc11be94e9469d1ba6b83d5c538058339a6a9461b5ab63",
  "L11 chain2 a EN ROUTE ALT #2 after tap 1": "31f9239c25f4254d3370f59d41eeefb95c308d1c547813a5acb3c369f505db45",
};
const CHANGED_014 = new Set([
  "syn H_WX history DEST #1",
  "syn H_CF history DEST #1",
  "syn H_WXCF history DEST #1",
  "syn H_TWY history DEST #1",
  "syn H_3 history DEST #1",
  "syn H_K0 history DEST #1",
  "syn WORD_A history DEST #1",
  "syn TWO history DEST #1",
  "L14 history EN ROUTE ALT #2",
  "L18 history ORIG #1",
  "L06 history DEST #1",
  "L06 chain2 a DEST #1",
  "L06 chain2 b DEST #1",
  "L06 chain2 c DEST #1",
  "L06 chain2 d DEST #1",
]);
test('TC-198-014 the look freeze: pending draws and draws after tap 1 whose cause is unchanged are byte-identical to main; changed cards open every NOTAM the last edit drew', async () => {
  // F-158 PR 2: the pins are main's draws, so they run on the oracle build (the frozen NOTAM v1.14.0, test/lib/f158-oracle);
  // the changed cards' own check also runs on this build below.
  const got = new Map(), V14 = HTML_V14();
  for (const c of LF_CASES) {
    const res = await lfRun(c, V14);
    assert.ok(res.length > 0, `${c.name}: premise: at least one card is pending at the end`);
    res.forEach(r => got.set(r.card, r));
  }
  const names = [...got.keys()];
  assert.deepEqual(names.filter(n => !CHANGED_014.has(n) && !(`${n} pending` in PIN_014)), [], 'every card is pinned or listed as changed');
  assert.deepEqual([...CHANGED_014].filter(n => !got.has(n)), [], 'every changed card is drawn pending');
  // Every pinned card is drawn pending, byte-identical to main, pending and after tap 1.
  for (const [k, v] of Object.entries(PIN_014)) {
    const n = k.replace(/ (pending|after tap 1)$/, ''), r = got.get(n);
    assert.ok(r, `${n}: pending, as on main`);
    assert.equal(/ pending$/.test(k) ? r.pending : r.tap1, v, `${k}: byte-identical to main`);
  }
  // The cause changes (a NOTAM that came back, or the word of the last edit): this file's oracle instead.
  for (const n of CHANGED_014) {
    const r = got.get(n);
    assert.equal(r.freshOpen, r.fresh, `${n}: every NOTAM text the last edit newly drew is open after the pill`);
  }
  // This build (NOTAM v1.15.0): every changed card that is pending opens every text the last edit newly drew (a NOTAM
  // with a row under each runway opens in each row); the synthetic flights are all still pending.
  const now = new Map();
  for (const c of LF_CASES) (await lfRun(c)).forEach(r => now.set(r.card, r));
  assert.deepEqual([...CHANGED_014].filter(n => n.startsWith('syn ') && !now.has(n)), [], 'the synthetic changed cards are pending on this build');
  for (const n of CHANGED_014) {
    const r = now.get(n);
    if (r) assert.equal(r.freshOpen, r.fresh, `${n} (this build): every NOTAM text the last edit newly drew is open after the pill`);
  }
});
