'use strict';
/**
 * TC-194-032…043 — Item 4, D-TBD-4-6 on PR #96: tap 2 also closes the NOTAM text the alert opened
 * (Exec, 11 Dec, Q67 = B): "after the alert is recognized, tap 2 closes the NOTAM text the alert opened (the
 * lone row included), then the card works as today; cards without an alert and NOTAMs opened by hand are
 * unchanged." Q66 A and Q68 A (the look approval is the as-built screen) build nothing.
 *
 * The PM's readings (R1–R6): tap 1 = the first tap on a pending card's airport line (clears the marker and the
 * word, opens only the cause); tap 2 = the next tap on that line (open → close); tap 2 closes every
 * pre.notam-raw-text that tap 1's redraw drew open (hidden set, the row's chevron closed: what toggleNotamItem
 * does), the row's own line stays; tap 2 also closes every group and sub-group as today, and from tap 3 the card
 * is as today (tap 3 opens the groups, never a NOTAM's own text); a text the crew toggled by hand between taps 1
 * and 2 is the crew's; a redraw, a paste, a reset or a flight switch leaves nothing to close; in memory only.
 *
 *   TC-194-032  a cause row inside a group: tap 2 closes its text and every group (synthetic; T1)
 *   TC-194-033  a lone no-row (U3) row: tap 2 closes its text; its row line stays (synthetic; L23; T1 DEST ALT)
 *   TC-194-034  a U3 row inside the General group (header form): as -032 (synthetic; L20)
 *   TC-194-035  R5: a non-cause text the crew opened by hand: unchanged (as a never-pending card)
 *   TC-194-036  R5: a cause text the crew closed and re-opened is not closed; one closed by hand stays closed
 *   TC-194-037  R4: tap 3 opens the groups and sub-groups, the alert's text stays closed; tap 4 closes;
 *               the cycle equals a never-pending card's (synthetic; T1)
 *   TC-194-038  a card with no alert: taps 1–4 as 631c257 (pinned) and as close-all / open-all (negative)
 *   TC-194-039  R6: a redraw, a paste, a reset, a flight switch: nothing left, nothing thrown; not in S, not saved
 *   TC-194-040  two pending cards: tap 2 on one closes only that card's texts
 *   TC-194-041  the look freeze: the pending draw and the draw after tap 1 as 631c257 (pinned digests)
 *   TC-194-042  fail-safe: the close throws, or the browser has no MutationObserver: tap 2 still closes every
 *               group and the card still works
 *   TC-194-043  tap 1 unchanged: marker and word cleared, only the cause open; the pill clears the icon only
 *
 * The cards are built by the app (buildAirportCards) into a small DOM written here (parse, serialize, the
 * element methods the app calls); MutationObserver is a stand-in that queues records and hands them over only
 * when the page would (flush: the callback, as after a tap's task; takeRecords). Expected values come from this
 * file's own reading of the DOM (an oracle that never calls the code under test), from a never-pending card of
 * the same flight, or from digests taken on 631c257. Synthetic flights use invented codes (XXXO / XXXX / XXXA /
 * XXXB). Fixtures are read through the app's import path, named by label (T1–T3, L01–L23) and airports by role;
 * no fixture text, code or NOTAM ID appears here or in a message. A missing fixtures checkout fails, never skips.
 * All times are UTC.
 */

const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const crypto = require('crypto');
const { loadApp } = require('../harness');
const { importFixture, readManifest, requireFixtures, peek } = require('../lib/app-path');
const { HTML_V14 } = require('../lib/f158-oracle');   // F-158 PR 2: 631c257's pins on the oracle build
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
const has = (app, name) => run(app, `typeof ${name} !== 'undefined'`);
const pending = app => JSON.parse(run(app, "JSON.stringify([..._aptAlerts])"));
// The new in-memory store, read without failing on a build that lacks it (-1: absent).
const kept = app => (has(app, '_aptAlertTexts') ? run(app, '_aptAlertTexts.size') : -1);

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
const frag = html => { const e = new El('div'); e.innerHTML = html; return e; };
// The same elements, attributes and text, attribute order aside (an attribute removed and set again moves to the
// end, as in a browser; the page is the same), and without the white space around the list.
const norm = html => { const e = frag(html.trim()); e._all().forEach(x => x.attrs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))); return e.innerHTML; };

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
const handToggle = (app, hdr) => run(app, 'toggleNotamItem')(hdr);   // the crew taps a NOTAM row (onclick)
// A never-pending twin of a card: the same flight at the same ETA, the alert cleared before the cards are drawn.
function neverPending(app) { run(app, '_aptAlerts.clear(); _aptAlertCause.clear()'); run(app, 'buildAirportCards()'); }

// ══ The oracle: this file's own reading of the card ═══════════════════════════
const pres = list => list.querySelectorAll('pre.notam-raw-text');
const openPres = list => pres(list).filter(p => !p.hasAttribute('hidden'));
const rowLabel = pre => { const h = pre.previousElementSibling; const l = h && h.querySelector('.notam-item-label'); return l ? l.textContent : ''; };
const chevOpen = pre => { const c = pre.previousElementSibling && pre.previousElementSibling.querySelector('.notam-chev'); return !!(c && c.classList.contains('open')); };
// A text the crew can see: neither it nor a box around it (up to the issues list) is hidden.
const seen = (pre, list) => { for (let x = pre; x && x !== list; x = x.parentNode) if (x.hasAttribute('hidden')) return false; return true; };
const seenTexts = list => pres(list).filter(p => seen(p, list));
// The bodies of the groups and sub-groups (anything after a group / row header that is not a NOTAM's own text).
const bodies = root => root.querySelectorAll('.notam-group-hdr, .notam-item-hdr').map(h => h.nextElementSibling).filter(b => b && b.tagName !== 'PRE');
const openBodies = root => bodies(root).filter(b => !b.hasAttribute('hidden'));
// Q67 B as this file reads it, on a copy of the card after tap 1: each listed text closed as a row tap closes
// it, then every group and sub-group of the card closed (close-all as today).
function expectTap2(cardHtmlAfterTap1, closeIdx) {
  const c = frag(cardHtmlAfterTap1);
  c.querySelector('.apt-card-header').setAttribute('aria-expanded', 'false');
  const list = c.querySelector('.apt-issues-list');
  pres(list).forEach((p, i) => {
    if (!closeIdx.includes(i)) return;
    p.setAttribute('hidden', '');
    p.previousElementSibling.querySelector('.notam-chev').classList.toggle('open', false);
  });
  c.querySelectorAll('.notam-group-hdr, .notam-item-hdr').forEach(h => {
    const b = h.nextElementSibling;
    if (!b || b.tagName === 'PRE') return;
    b.setAttribute('hidden', '');
    const ch = h.querySelector('.notam-chev'); if (ch) ch.classList.toggle('open', false);
  });
  return c.innerHTML;
}
const idxOf = (list, subset) => pres(list).map((p, i) => (subset.includes(p) ? i : -1)).filter(i => i >= 0);

// ══ Synthetic flights (as trigger-display.test.js builds them) ═════════════════
// F-158 PR 2: the pins of 631c257 (TC-194-038, TC-194-041) are drawn on the oracle build (the frozen NOTAM v1.14.0,
// test/lib/f158-oracle) while PIN_HTML is set; every other test runs on this build.
let PIN_HTML;
function flight({ out = '0900', destOff = 300, taxi = 20, alts = [], data = {} } = {}) {
  const app = loadApp(PIN_HTML ? { html: PIN_HTML } : undefined);
  if (PIN_HTML) s3Main(app);   // S3 PR 1: the NOTAM text under a row gains .raw-nb marks only (test/unit/s3-reader.test.js)
  run(app, 'resetStateForNewFlight()');
  Object.assign(app.S, {
    fltNum: 'XXX1', date: '09 MAR 26', outZ: out, origIcao: 'XXXO', destIcao: 'XXXX',
    etaDest: addHM(out, destOff), destEtaOffsetMins: destOff, tripMinutes: destOff - taxi, taxiMins: taxi, acftType: 'B744',
    altData: alts.map(a => ({ icao: a.icao, role: a.role, ofpEta: addHM(out, a.off), ofpOffsetMins: a.off, currentEta: addHM(out, a.off) })),
  });
  app.sandbox.window._flightDateISO = '2026-03-09';
  const ad = peek(app, 'airportData');
  for (const [icao, d] of Object.entries(data)) ad[icao] = Object.assign({ notams: '', weather: '' }, d);
  run(app, '_tlBuild()');
  return app;
}
const nt = (icao, id, text, from, to) => `- ${icao} ${id} ${from ? `09MAR${from}-09MAR${to}` : '09MAR0000-10MAR2359'}\n${text}\n`;
// The approved sketches' flight: OUT 0900 → 1100 makes XXXA (DEST ALT) worse (a new runway closure, A0101, in the
// RWY 09/27 group beside the PAPI row; new TEMPO weather) and XXXB (EN ROUTE ALT) worse (its curfew).
const TAF_A = 'TAF XXXA 091100Z 0912/1018 27010KT 9999 SCT030\nTEMPO 0916/0918 1200 BR BKN004\n';
const TAF_B = 'TAF XXXB 091100Z 0912/1018 18008KT 9999 FEW040\n';
const N_CLSD = nt('XXXA', 'A0101/26', 'RWY 09/27 CLSD', '1600', '1700');
const N_PAPI = nt('XXXA', 'A0102/26', 'RWY 09/27 PAPI U/S');
const N_TWYB = nt('XXXA', 'A0103/26', 'TWY B CLSD');
const N_ILS  = nt('XXXA', 'A0105/26', 'RWY 18 ILS GP U/S');
const N_TWYC = nt('XXXA', 'A0104/26', 'TWY C CLSD', '1600', '1700');            // a second cause, in Taxiway
const N_CLS2 = nt('XXXA', 'A0107/26', 'RWY 09/27 CLSD');                         // same sub-group as A0101, not a cause
const N_APR3 = nt('XXXA', 'A0111/26', 'APRON 3 CLSD', '1600', '1700');           // a catch-all cause: no row (U3)
const N_STAR = nt('XXXA', 'A0113/26', 'RNAV STAR KILO2 ARRIVAL NOT AUTHORIZED'); // an existing General row
const N_B_CL = nt('XXXB', 'A0202/26', 'RWY 04/22 CLSD', '1400', '1500');         // a NOTAM cause at XXXB
function sketch({ notamsA = N_CLSD + N_PAPI + N_TWYB + N_ILS, notamsB = nt('XXXB', 'A0201/26', 'RWY 04/22 PAPI U/S') } = {}) {
  return flight({
    alts: [{ icao: 'XXXB', role: 'EN ROUTE ALT', off: 200 }, { icao: 'XXXA', role: 'DEST ALT', off: 330 }],
    data: { XXXA: { weather: TAF_A, notams: notamsA }, XXXB: { weather: TAF_B, notams: notamsB, curfew: 'CURFEW 1400-2200Z' } },
  });
}
const oneAlt = notams => flight({ alts: [{ icao: 'XXXA', role: 'DEST ALT', off: 330 }], data: { XXXA: { notams } } });
// The synthetic cases: build, page, the OUT edit that raises the alert.
const CASES = {
  group:    () => sketch(),                                                  // a cause row inside a runway group
  subgroup: () => sketch({ notamsA: N_CLSD + N_CLS2 + N_PAPI + N_TWYB }),   // a cause row inside "Closed (2)"
  two:      () => sketch({ notamsA: N_CLSD + N_PAPI + N_TWYB + N_TWYC + N_ILS }),   // two cause texts, two groups
  lone:     () => oneAlt(N_APR3 + N_PAPI),                                   // U3: a lone row (no header)
  header:   () => oneAlt(N_APR3 + N_STAR),                                   // U3: inside the General group
  twoCards: () => sketch({ notamsB: nt('XXXB', 'A0201/26', 'RWY 04/22 PAPI U/S') + N_B_CL }),
};
function syn(name, { twin = false } = {}) {
  const app = CASES[name](); const pg = page(app);
  app.switchFlightTab('airports');
  edit(app, 'outZ', '1100');
  if (twin) neverPending(app);
  return { app, pg };
}

// ══ Fixtures, by label ════════════════════════════════════════════════════════
let _fx = null;
function fixtures() {
  if (_fx) return _fx;
  const dir = requireFixtures();
  let n = 0, t = 0;
  const byLabel = new Map();
  for (const fx of readManifest(dir).fixtures.filter(f => f.format === 'flightkeys'))
    byLabel.set(/_prototype$/.test(fx.id) ? 'T' + (++t) : 'L' + String(++n).padStart(2, '0'), fx);
  _fx = { dir, byLabel };
  return _fx;
}
// A fixture flight with the OUT edit made (mins from the OFP OUT); the cards drawn into the small DOM.
async function fixture(label, mins, { twin = false } = {}) {
  const { dir, byLabel } = fixtures();
  assert.ok(byLabel.has(label), `fixture ${label}`);
  const imp = await importFixture(byLabel.get(label), dir, PIN_HTML ? { html: PIN_HTML } : undefined);
  const app = imp.app; const pg = page(app);
  if (PIN_HTML) s3Main(app);   // S3 PR 1: main's printed-text markup for the pins (test/lib/s3-main.js)
  app.switchFlightTab('airports');
  edit(app, 'outZ', addHM(imp.S.outZ, mins));
  if (twin) neverPending(app);
  const byRole = role => app.getAllAirports().filter(a => a.role === role).map(a => a.icao);
  return { app, pg, byRole, label };
}
const FIX = [['T1', -60], ['L20', 60], ['L23', -60]];

// One tap-1 / tap-2 check of a pending card against the oracle; returns what it saw (counts only).
function tap12(app, pg, icao, what) {
  assert.ok(pending(app).includes(icao), `${what}: premise: the card is pending`);
  tap(app, icao);
  const list = pg.list(icao);
  const alertTexts = openPres(list);
  assert.ok(alertTexts.length > 0, `${what}: premise: tap 1 opens the cause's text`);
  const after1 = pg.card(icao).innerHTML;
  tap(app, icao);
  const want = expectTap2(after1, idxOf(list, alertTexts));
  assert.ok(pg.card(icao).innerHTML === want, `${what}: after tap 2 the card is the tap-1 card with the alert's texts and every group closed`);
  assert.equal(openPres(pg.list(icao)).length, 0, `${what}: no NOTAM text of the issues list is open`);
  assert.equal(openBodies(pg.list(icao)).length, 0, `${what}: every group and sub-group is closed`);
  alertTexts.forEach(p => assert.equal(chevOpen(p), false, `${what}: the row's chevron is closed`));
  assert.equal(pg.paste(icao).style.display, 'none', `${what}: the paste boxes close, as today`);
  return { texts: alertTexts.length, notams: new Set(alertTexts.map(p => p.textContent)).size };
}

// ══ TC-194-032 ════════════════════════════════════════════════════════════════
test('TC-194-032 a cause row inside a group: after tap 1 its text is open; after tap 2 its text and every group are closed', async () => {
  for (const name of ['group', 'subgroup', 'two']) {
    const { app, pg } = syn(name);
    tap(app, 'XXXA');
    const list = pg.list('XXXA');
    const open1 = openPres(list).map(rowLabel);
    // F-158 PR 2 (point 1): the closure A0101 has a row under RWY 09 and under RWY 27; both open
    assert.deepEqual(open1, name === 'two' ? ['RWY 09 CLSD', 'RWY 27 CLSD', 'TWY C CLSD'] : ['RWY 09 CLSD', 'RWY 27 CLSD'], `${name}: tap 1 opens only the cause text(s)`);
    const after1 = pg.card('XXXA').innerHTML;
    const alertTexts = openPres(list);
    tap(app, 'XXXA');
    assert.equal(pg.card('XXXA').innerHTML, expectTap2(after1, idxOf(list, alertTexts)), `${name}: the card after tap 2`);
    alertTexts.forEach(p => { assert.equal(p.hasAttribute('hidden'), true, `${name}: ${rowLabel(p)} closed`); assert.equal(chevOpen(p), false); });
    assert.deepEqual(openBodies(pg.list('XXXA')), [], `${name}: every group and sub-group closed`);
    assert.deepEqual(seenTexts(pg.list('XXXA')), []);
  }
  // T1 OUT −60: DEST (three cause texts with rows) and DEST ALT (two, one a lone no-row row).
  const f = await fixture('T1', -60);
  const r = ['DEST', 'DEST ALT'].map(role => tap12(f.app, f.pg, f.byRole(role)[0], `T1 ${role}`));
  // F-158 PR 2 (point 1): one of DEST's three cause NOTAMs now has a row under each of two runways: 4 texts, 3 NOTAMs
  assert.deepEqual(r.map(x => x.texts), [4, 2], 'T1: the alert opened 4 and 2 texts');
  assert.deepEqual(r.map(x => x.notams), [3, 2], 'T1: of 3 and 2 NOTAMs, as before');
});

// ══ TC-194-033 ════════════════════════════════════════════════════════════════
test('TC-194-033 a lone no-row (U3) row: after tap 2 its text is closed and its row line is still there', async () => {
  const { app, pg } = syn('lone');
  tap(app, 'XXXA');
  const list = pg.list('XXXA');
  const [p] = openPres(list);
  assert.equal(rowLabel(p), 'APRON 3 CLSD', 'premise: the lone row\'s text is open after tap 1');
  assert.ok(!/General NOTAMs/.test(list.innerHTML), 'premise: no group header (the lone form)');
  assert.equal(seen(p, list), true);
  const after1 = pg.card('XXXA').innerHTML;
  tap(app, 'XXXA');
  assert.equal(pg.card('XXXA').innerHTML, expectTap2(after1, idxOf(list, [p])));
  assert.equal(p.hasAttribute('hidden'), true, 'its text is closed');
  assert.equal(chevOpen(p), false, 'its chevron is closed');
  assert.equal(seen(p, list), false, 'the crew no longer sees it');
  const line = p.previousElementSibling;
  assert.equal(line.classList.contains('notam-item-hdr'), true);
  assert.equal(seen(line, list), true, 'the row line (dot, label, chevron) stays visible');
  assert.equal(line.querySelector('.notam-item-label').textContent, 'APRON 3 CLSD');
  // The negative: on 631c257 the lone text stayed visible after close-all; that is what changed.
  assert.deepEqual(seenTexts(pg.list('XXXA')), []);
  // L23 OUT −60 (the departure card's lone no-row row) and T1's DEST ALT (a lone no-row row beside rows).
  const f = await fixture('L23', -60);
  tap12(f.app, f.pg, f.byRole('ORIG')[0], 'L23 ORIG');
  const lone = f.pg.list(f.byRole('ORIG')[0]).querySelectorAll('.notam-item-hdr').filter(h => seen(h, f.pg.list(f.byRole('ORIG')[0])));
  assert.ok(lone.length >= 1, 'L23: the lone row line is still shown');
});

// ══ TC-194-034 ════════════════════════════════════════════════════════════════
test('TC-194-034 a U3 row inside the General group (header form): after tap 2 its text and every group are closed', async () => {
  const { app, pg } = syn('header');
  tap(app, 'XXXA');
  const list = pg.list('XXXA');
  assert.match(list.innerHTML, /General NOTAMs/, 'premise: the header form');
  const alertTexts = openPres(list);
  assert.deepEqual(alertTexts.map(rowLabel), ['APRON 3 CLSD']);
  const after1 = pg.card('XXXA').innerHTML;
  tap(app, 'XXXA');
  assert.equal(pg.card('XXXA').innerHTML, expectTap2(after1, idxOf(list, alertTexts)));
  assert.deepEqual(openBodies(pg.list('XXXA')), []);
  assert.equal(alertTexts[0].hasAttribute('hidden'), true);
  // L20 OUT +60: both EN ROUTE ALTs, each a no-row cause in its existing General group.
  const f = await fixture('L20', 60);
  const alts = f.byRole('EN ROUTE ALT').filter(i => pending(f.app).includes(i));
  assert.equal(alts.length, 2, 'L20: premise: two pending EN ROUTE ALTs');
  alts.forEach((icao, k) => {
    assert.match(f.pg.list(icao).innerHTML, /General NOTAMs/, `L20 EN ROUTE ALT ${k + 1}: premise: header form`);
    tap12(f.app, f.pg, icao, `L20 EN ROUTE ALT ${k + 1}`);
  });
});

// ══ TC-194-035 ════════════════════════════════════════════════════════════════
test('TC-194-035 R5: a non-cause text the crew opened by hand is unchanged by tap 2 (as on a never-pending card)', () => {
  // The crew opens the PAPI row (not a cause, in the cause's own group) between tap 1 and tap 2.
  const seq = twin => {
    const { app, pg } = syn('group', { twin });
    tap(app, 'XXXA');
    const list = pg.list('XXXA');
    const papi = pres(list).find(p => rowLabel(p) === 'PAPI/VASI U/S RWY 09');   // F-158 PR 2: its RWY 09 row
    assert.ok(papi && papi.hasAttribute('hidden'), 'premise: the PAPI text is closed after tap 1');
    handToggle(app, papi.previousElementSibling); flush();
    const out = [];
    for (let k = 2; k <= 4; k++) { tap(app, 'XXXA'); out.push([papi.hasAttribute('hidden'), seen(papi, pg.list('XXXA'))]); }
    const cause = pres(pg.list('XXXA')).find(p => rowLabel(p) === 'RWY 09 CLSD');
    return { out, cause };
  };
  const mine = seq(false), twin = seq(true);
  assert.deepEqual(mine.out, [[false, false], [false, true], [false, false]], 'tap 2: hides with its group (still open); tap 3: shown again; tap 4: hidden with its group');
  assert.deepEqual(mine.out, twin.out, 'the same as on a never-pending card');
  assert.equal(mine.cause.hasAttribute('hidden'), true, 'the alert\'s own text is closed at tap 2 (the positive beside it)');
  // A no-alert card: the same hand-opened text behaves the same (nothing remembered).
  assert.equal(twin.cause.hasAttribute('hidden'), true, 'premise: on the twin the cause row was never opened');
});

// ══ TC-194-036 ════════════════════════════════════════════════════════════════
test('TC-194-036 R5: a cause text closed and re-opened by hand is not closed by tap 2; one closed by hand stays closed', () => {
  // (a) Two cause texts; the crew closes and re-opens one. With flush: the observer's callback has run (as in a
  // page: the records are handed over before the next tap); without: tap 2 reads them with takeRecords().
  for (const handed of [true, false]) {
    const { app, pg } = syn('two');
    tap(app, 'XXXA');
    const list = pg.list('XXXA');
    // F-158 PR 2 (point 1): the closure's rows under RWY 09 and RWY 27, and the taxiway closure
    const [rwy, rwy27, twy] = openPres(list);
    assert.deepEqual([rowLabel(rwy), rowLabel(rwy27), rowLabel(twy)], ['RWY 09 CLSD', 'RWY 27 CLSD', 'TWY C CLSD'], 'premise');
    handToggle(app, twy.previousElementSibling); if (handed) flush();
    handToggle(app, twy.previousElementSibling); if (handed) flush();
    assert.equal(twy.hasAttribute('hidden'), false, 'premise: re-opened by hand');
    tap(app, 'XXXA');
    assert.equal(twy.hasAttribute('hidden'), false, `the re-opened text is the crew's: not closed (${handed ? 'callback' : 'takeRecords'})`);
    assert.equal(chevOpen(twy), true);
    assert.equal(seen(twy, list), false, 'it hides with its group, as a hand-opened text does today');
    assert.equal(rwy.hasAttribute('hidden'), true, 'the other alert text, untouched, is closed (the positive)');
    assert.equal(rwy27.hasAttribute('hidden'), true, 'and the closure\'s other row');
    tap(app, 'XXXA');
    assert.equal(seen(twy, list), true, 'tap 3: shown again, open, as today');
    assert.equal(seen(rwy, list), false, 'tap 3: the alert\'s text stays closed');
  }
  // (b) A cause text the crew closed by hand stays closed through taps 2 and 3.
  {
    const { app, pg } = syn('group');
    tap(app, 'XXXA');
    const [p] = openPres(pg.list('XXXA'));
    handToggle(app, p.previousElementSibling); flush();
    tap(app, 'XXXA'); assert.equal(p.hasAttribute('hidden'), true, 'tap 2: closed');
    tap(app, 'XXXA'); assert.equal(p.hasAttribute('hidden'), true, 'tap 3: still closed');
    assert.equal(chevOpen(p), false);
  }
  // (c) The lone row closed and re-opened by hand: the crew's; it stays visible after tap 2 (no group hides it).
  {
    const { app, pg } = syn('lone');
    tap(app, 'XXXA');
    const [p] = openPres(pg.list('XXXA'));
    handToggle(app, p.previousElementSibling); handToggle(app, p.previousElementSibling); flush();
    tap(app, 'XXXA');
    assert.equal(seen(p, pg.list('XXXA')), true, 'the lone row the crew re-opened is left open');
  }
});

// ══ TC-194-037 ════════════════════════════════════════════════════════════════
test('TC-194-037 R4: tap 3 opens the groups and sub-groups and leaves the alert\'s text closed; tap 4 closes; the cycle equals a never-pending card\'s', async () => {
  for (const name of ['group', 'subgroup', 'two']) {
    const mine = syn(name), twin = syn(name, { twin: true });
    tap(mine.app, 'XXXA'); tap(twin.app, 'XXXA');
    const alertTexts = openPres(mine.pg.list('XXXA'));
    for (let k = 2; k <= 6; k++) {
      tap(mine.app, 'XXXA'); tap(twin.app, 'XXXA');
      // norm: tap 1 drew the pending list afresh, without the card template's white space around it.
      assert.equal(norm(mine.pg.list('XXXA').innerHTML), norm(twin.pg.list('XXXA').innerHTML), `${name}: tap ${k}: the issues list equals the never-pending card's`);
      assert.equal(mine.pg.paste('XXXA').style.display, twin.pg.paste('XXXA').style.display);
    }
    // Tap 7 opens (as tap 3): groups and sub-groups open, the alert's texts closed; tap 8 closes (as tap 4).
    tap(mine.app, 'XXXA');
    const l = mine.pg.list('XXXA');
    assert.equal(openBodies(l).length, bodies(l).length, `${name}: tap 3: every group and sub-group open`);
    alertTexts.forEach(p => assert.equal(p.hasAttribute('hidden'), true, `${name}: tap 3: the alert's text stays closed`));
    tap(mine.app, 'XXXA');
    assert.equal(openBodies(l).length, 0, `${name}: tap 4: every group closed`);
  }
  // U3 cards have one more row than a never-pending card: their structure.
  for (const name of ['lone', 'header']) {
    const { app, pg } = syn(name);
    tap(app, 'XXXA'); const [p] = openPres(pg.list('XXXA'));
    tap(app, 'XXXA'); tap(app, 'XXXA');
    const l = pg.list('XXXA');
    assert.equal(openBodies(l).length, bodies(l).length, `${name}: tap 3 opens every group`);
    assert.equal(p.hasAttribute('hidden'), true, `${name}: tap 3: the alert's text stays closed`);
    tap(app, 'XXXA'); assert.equal(openBodies(l).length, 0);
  }
  // T1 OUT −60, DEST (rows only): the cycle equals the never-pending card's.
  const mine = await fixture('T1', -60), twin = await fixture('T1', -60, { twin: true });
  const icao = mine.byRole('DEST')[0];
  tap(mine.app, icao); tap(twin.app, icao);
  for (let k = 2; k <= 4; k++) {
    tap(mine.app, icao); tap(twin.app, icao);
    assert.ok(norm(mine.pg.list(icao).innerHTML) === norm(twin.pg.list(icao).innerHTML), `T1 DEST: tap ${k}: the issues list equals the never-pending card's`);
  }
});

// ══ TC-194-038 ════════════════════════════════════════════════════════════════
// Digests of the whole card after each of taps 1–4, taken on 631c257 (the build before this change).
// Re-recorded for the Sprint 2b colours: with the new colour settings mapped back, every digest was the one before.
// Re-recorded for the Sprint 2b text sizes: with the sizes and the airport header's spacing taken out, every digest was the one before.
// Re-recorded for F-157 (D-TBD-2c-11): XXXB's red curfew now counts in its status: REVIEW to ALERT; with the badge and the dot mapped back, every digest was the one before.
const PIN_038 = {
  "sketch-noalert XXXA": [
    '3db43a9fa2624f0e582a4037d220861cbe4a87fe8e8113b4c24b9591fd16df75',
    '9e4fb046368da4ebb67461d9b2a6a8f7e660f75f57744532f892636a08c3d394',
    '3db43a9fa2624f0e582a4037d220861cbe4a87fe8e8113b4c24b9591fd16df75',
    '9e4fb046368da4ebb67461d9b2a6a8f7e660f75f57744532f892636a08c3d394',
  ],
  "sketch XXXB (curfew cause only)": [
    'a71bed7c01b9743b5d404495b95561133654a54c926d03588f4b52deda01a930',
    '230c3af41c60d1a225e5eaf32a8a0656e9c66a1e3841a80577f7c0732296e2f2',
    'f8102e9e6c0041f94c90167dc085ddd1ab177dc115500c45f5411a77c6774d2e',
    '230c3af41c60d1a225e5eaf32a8a0656e9c66a1e3841a80577f7c0732296e2f2',
  ],
  "T1-60 ORIG": [
    '25f0d7eeebb1a7f0f50a3c959ff511df1e46e9eb40b0d5c2fb9f22c109cc7606',
    '2fed1636dc243e4dbf020f7e6cfa5564c164f0c02d6ef43ebf1bde2907cc5874',
    '25f0d7eeebb1a7f0f50a3c959ff511df1e46e9eb40b0d5c2fb9f22c109cc7606',
    '2fed1636dc243e4dbf020f7e6cfa5564c164f0c02d6ef43ebf1bde2907cc5874',
  ],
};
test('TC-194-038 a card with no alert: taps 1 to 4 are byte-identical to 631c257 and are close-all / open-all (negative)', async () => {
  PIN_HTML = HTML_V14();   // F-158 PR 2: 631c257's pins, on the oracle build
  try {
  const cycle = (app, pg, icao, name) => {
    const got = [];
    for (let k = 1; k <= 4; k++) {
      const before = pg.card(icao).innerHTML;
      tap(app, icao);
      // The oracle: close-all / open-all, as this file reads it (every group / sub-group body; no NOTAM text).
      const c = frag(before), open = k % 2 === 1;
      c.querySelector('.apt-card-header').setAttribute('aria-expanded', String(open));
      c.querySelectorAll('.notam-group-hdr, .notam-item-hdr').forEach(h => {
        const b = h.nextElementSibling; if (!b || b.tagName === 'PRE') return;
        if (open) b.removeAttribute('hidden'); else b.setAttribute('hidden', '');
        const ch = h.querySelector('.notam-chev'); if (ch) ch.classList.toggle('open', open);
      });
      if (!(name.includes('curfew') && k === 1)) assert.ok(pg.card(icao).innerHTML === c.innerHTML, `${name}: tap ${k} is close-all / open-all`);
      got.push(sha(cardAsMain(pg.card(icao))));
      assert.equal(kept(app) <= 0, true, `${name}: nothing remembered`);
    }
    assert.deepEqual(got, PIN_038[name], `${name}: taps 1–4 as 631c257`);
  };
  { // The sketch flight with an edit that changes nothing: no alert.
    const app = CASES.group(); const pg = page(app);
    app.switchFlightTab('airports'); edit(app, 'outZ', '0905');
    assert.deepEqual(pending(app), [], 'premise: no alert');
    cycle(app, pg, 'XXXA', 'sketch-noalert XXXA');
  }
  { // A pending card whose cause is its curfew only: tap 1 opens no NOTAM text, so tap 2 has nothing to close.
    const { app, pg } = syn('group');
    assert.ok(pending(app).includes('XXXB'), 'premise');
    cycle(app, pg, 'XXXB', 'sketch XXXB (curfew cause only)');
  }
  { // A fixture card with no alert (T1 OUT −60, ORIG).
    const f = await fixture('T1', -60);
    const icao = f.byRole('ORIG')[0];
    assert.ok(!pending(f.app).includes(icao), 'premise: T1 ORIG not pending');
    cycle(f.app, f.pg, icao, 'T1-60 ORIG');
  }
  } finally { PIN_HTML = undefined; }
});

// ══ TC-194-039 ════════════════════════════════════════════════════════════════
test('TC-194-039 R6: a redraw, a paste, a reset and a flight switch leave nothing to close and throw nothing; not in S, not saved', () => {
  const sKeys = app => JSON.stringify(Object.keys(app.S).sort());
  // The store exists and holds the card after tap 1 (the positive the redraws undo).
  {
    const { app } = syn('group');
    const s0 = sKeys(app), saved0 = JSON.stringify(app.S);
    app.saveFlight();
    const store0 = JSON.stringify(app.getFlights());
    tap(app, 'XXXA');
    assert.equal(kept(app), 1, 'after tap 1 the alert\'s texts are remembered for that card');
    assert.equal(run(app, '_aptAlertTexts instanceof Map'), true);
    assert.equal(sKeys(app), s0, 'not in S');
    assert.equal(JSON.stringify(app.S), saved0, 'S unchanged by the taps');
    app.saveFlight();
    assert.equal(JSON.stringify(app.getFlights()), store0, 'nothing of it saved: the saved flight as before tap 1');
    assert.equal(run(app, '_aptAlerts instanceof Set'), true, '_aptAlerts stays a Set');
  }
  const redraws = {
    'tab switch':        (app) => app.switchFlightTab('airports'),
    'buildAirportCards': (app) => run(app, 'buildAirportCards()'),
    'paste NOTAM':       (app) => run(app, 'updateApt')('XXXA', 'notams', peek(app, 'airportData').XXXA.notams + nt('XXXA', 'A0199/26', 'TWY D CLSD')),
    'paste WX':          (app) => run(app, 'updateApt')('XXXA', 'weather', TAF_A),
    'reset':             (app) => run(app, 'resetStateForNewFlight()'),
  };
  for (const [what, act] of Object.entries(redraws)) {
    const { app, pg } = syn('group');
    tap(app, 'XXXA');
    assert.equal(kept(app), 1, `${what}: premise`);
    assert.doesNotThrow(() => act(app), `${what}: no throw`);
    assert.equal(kept(app), 0, `${what}: nothing left to close`);
    if (what === 'reset') continue;
    // The card then works as on main: drawn as a never-pending card at the same ETA, and its taps close-all / open-all.
    const twin = syn('group', { twin: true });
    tap(twin.app, 'XXXA'); act(twin.app);
    if (what.startsWith('paste')) assert.equal(pg.list('XXXA').innerHTML, twin.pg.list('XXXA').innerHTML, `${what}: the issues list as a never-pending card's`);
    else assert.equal(pg.card('XXXA').innerHTML, twin.pg.card('XXXA').innerHTML, `${what}: the card drawn as a never-pending card's`);
    assert.doesNotThrow(() => { tap(app, 'XXXA'); tap(app, 'XXXA'); tap(app, 'XXXA'); });
    tap(twin.app, 'XXXA'); tap(twin.app, 'XXXA'); tap(twin.app, 'XXXA');
    assert.equal(pg.list('XXXA').innerHTML, twin.pg.list('XXXA').innerHTML, `${what}: the next taps as a never-pending card's`);
  }
  // A flight switch (loadFlight of a saved flight) clears it too.
  {
    const { app } = syn('group');
    app.saveFlight();
    tap(app, 'XXXA');
    assert.equal(kept(app), 1, 'flight switch: premise');
    assert.doesNotThrow(() => app.loadFlight(app.getFlights()[0]));
    assert.equal(kept(app), 0, 'flight switch: nothing left');
  }
  // Tap 2 forgets: nothing is kept after it, and tap 4 has nothing to close.
  {
    const { app } = syn('group');
    tap(app, 'XXXA'); tap(app, 'XXXA');
    assert.equal(kept(app), 0, 'tap 2 forgets the card\'s texts');
  }
});

// ══ TC-194-040 ════════════════════════════════════════════════════════════════
test('TC-194-040 two pending cards: tap 2 on one closes only that card\'s alert texts', () => {
  const { app, pg } = syn('twoCards');
  assert.deepEqual(pending(app).sort(), ['XXXA', 'XXXB'], 'premise');
  tap(app, 'XXXA'); tap(app, 'XXXB');
  const a = openPres(pg.list('XXXA')), b = openPres(pg.list('XXXB'));
  // F-158 PR 2 (point 1): each closure has a row under each of its runways; all open
  assert.deepEqual([a.map(rowLabel), b.map(rowLabel)], [['RWY 09 CLSD', 'RWY 27 CLSD'], ['RWY 04 CLSD', 'RWY 22 CLSD']], 'premise: each card opened its own cause');
  assert.equal(kept(app), 2);
  const bCard = pg.card('XXXB').innerHTML;
  tap(app, 'XXXA');
  assert.ok(a.every(p => p.hasAttribute('hidden')), 'XXXA: its alert texts closed');
  assert.ok(b.every(p => !p.hasAttribute('hidden')), 'XXXB: its alert texts are not touched');
  assert.equal(pg.card('XXXB').innerHTML, bCard, 'XXXB: the card is unchanged');
  assert.equal(kept(app), 1, 'XXXB is still remembered');
  tap(app, 'XXXB');
  assert.equal(b[0].hasAttribute('hidden'), true, 'XXXB: its own tap 2 closes it');
  assert.equal(kept(app), 0);
});

// ══ TC-194-041 ════════════════════════════════════════════════════════════════
// Digests taken on 631c257: per pending card, the card as buildAirportCards() wrote it (pending draw) and the
// whole card after tap 1. Keys: case, then the card (synthetic code, or the fixture airport's role).
// Re-recorded for the Sprint 2b colours: with the new colour settings mapped back, every digest was the one before.
// Re-recorded for the Sprint 2b text sizes: with the sizes and the airport header's spacing taken out, every digest was the one before.
// Re-recorded for F-157 (D-TBD-2c-11): the XXXB cards (group, subgroup, two): its red curfew now counts: REVIEW to ALERT; with the badge and the dot mapped back, every digest was the one before.
const PIN_041 = {
  "group XXXA pending": '3456a3673521d0fef555eb043e8de28eb077450b3f4e39fb17a20efb00950637',
  "group XXXA after tap 1": '6604db5378cadab4a84541aa43eb0de72d0cb3dfc9a09e532615676089dbb255',
  "group XXXB pending": '12aefd9954b2711056c33f3eae6223b0030099ff090696ace3ac6485d5eee31b',
  "group XXXB after tap 1": 'a71bed7c01b9743b5d404495b95561133654a54c926d03588f4b52deda01a930',
  "subgroup XXXA pending": 'e2e5343d87cda22e815f26f0d219c6c290a04ef4f0ad37d0fceb305029c870b1',
  "subgroup XXXA after tap 1": '9124f126d4c5f185c3d7f1a6b955008b488232ea1996401b094a489d7c4b8a5a',
  "subgroup XXXB pending": '12aefd9954b2711056c33f3eae6223b0030099ff090696ace3ac6485d5eee31b',
  "subgroup XXXB after tap 1": 'a71bed7c01b9743b5d404495b95561133654a54c926d03588f4b52deda01a930',
  "two XXXA pending": 'df66405ccb69964bfdc7f9e1ca6135a1e46777fad4a52b1ffa60e3de71a6ed6f',
  "two XXXA after tap 1": 'd5304f336ece4d70ba5f2d3b76625a0428cce5a2d4ec7575ce2cf54b5ab104c5',
  "two XXXB pending": '12aefd9954b2711056c33f3eae6223b0030099ff090696ace3ac6485d5eee31b',
  "two XXXB after tap 1": 'a71bed7c01b9743b5d404495b95561133654a54c926d03588f4b52deda01a930',
  "lone XXXA pending": '8f879033302d05f9858fbb8044a9c61f69cf76c5cc9056307241060989acdfa5',
  "lone XXXA after tap 1": '6624e2331e81aa06b207987cf516f44dd038e0e860d3f03343ababc89b89f424',
  "header XXXA pending": '55190569db729fa603816febde130d03b6bf2f67c1ea8a4695e22dd705bd7138',
  "header XXXA after tap 1": '6b159af3613f7428b9a8d37ad5950925c7bd50dd3abdf2aaeaa55fbf0071e882',
  "twoCards XXXA pending": '3456a3673521d0fef555eb043e8de28eb077450b3f4e39fb17a20efb00950637',
  "twoCards XXXA after tap 1": '6604db5378cadab4a84541aa43eb0de72d0cb3dfc9a09e532615676089dbb255',
  "twoCards XXXB pending": '5ff46f152ddd414cadf6a85ae118140c4c1eb7ce2ee9e7489013317e608c6070',
  "twoCards XXXB after tap 1": 'a6ba8687d1a1d42d2b68f9518fc13e171e17904544c2684b6257df8f85b8d3de',
  "T1-60 DEST #1 pending": '81e93c818e73a2cdedfc3619862d1dcb05c63df02ed4f91a91161aee21c54639',
  "T1-60 DEST #1 after tap 1": '932f89911844c6d2f3bf0ad86b4c2d51a21fa1f8e2fae27c03c27e1864fe1371',
  "T1-60 DEST ALT #2 pending": '0210d1e96b6d1873f7c250b8342155e0ce2dc4f8146ad977578e103ead956550',
  "T1-60 DEST ALT #2 after tap 1": 'c39f5faec4050a9bd1ef554e1e4190445fe4e3c53f52669ca31b82b6610c5936',
  "L20+60 EN ROUTE ALT #1 pending": 'a09e3ad363f39519670a69aaa522d331b1552720db1257afd25bb8fcedc05814',
  "L20+60 EN ROUTE ALT #1 after tap 1": 'a7e583e70b101095dac0e38f3c4348ea9f97ce5b7adeca2c1e6b95c458a55141',
  "L20+60 EN ROUTE ALT #2 pending": 'ce7267ffd1e60ceab7491abc7b31815b2c800823ea812ac3aecf9e0781db948f',
  "L20+60 EN ROUTE ALT #2 after tap 1": '4994ed82e8eb0ebced190b80e76cb48c257d5cbf22473ab407fe559cf6ba94a6',
  "L23-60 ORIG #1 pending": '7fc3ccf4cc05ef07905d86691b7583008ef8c2f4787b7ef3daedb05c1359a6cd',
  "L23-60 ORIG #1 after tap 1": '99043c6214551b1b0b491690ad96e5b36dc4f938a776dc5275426e6604c99bca',
};
test('TC-194-041 the look freeze: the pending draw and the draw after tap 1 are byte-identical to 631c257', async () => {
  PIN_HTML = HTML_V14();   // F-158 PR 2: 631c257's pins, on the oracle build
  try {
  const got = {};
  const take = (app, pg, icao, k) => {
    got[`${k} pending`] = sha(cardAsMain(pg.card(icao)));
    tap(app, icao);
    got[`${k} after tap 1`] = sha(cardAsMain(pg.card(icao)));
  };
  for (const name of Object.keys(CASES)) {
    const { app, pg } = syn(name);
    for (const icao of pending(app).sort()) take(app, pg, icao, `${name} ${icao}`);
  }
  for (const [label, mins] of FIX) {
    const f = await fixture(label, mins);
    const roleOf = icao => f.app.getAllAirports().find(a => a.icao === icao).role;
    const order = f.app.getAllAirports().map(a => a.icao).filter(i => pending(f.app).includes(i));
    order.forEach((icao, n) => take(f.app, f.pg, icao, `${label}${mins > 0 ? '+' : ''}${mins} ${roleOf(icao)} #${n + 1}`));
  }
  const missing = Object.keys(got).filter(k => !(k in PIN_041));
  assert.deepEqual(missing.map(k => `${k}: ${got[k]}`), [], 'every card has a digest from 631c257');
  for (const [k, v] of Object.entries(PIN_041)) assert.equal(got[k], v, `${k}: byte-identical to 631c257`);
  } finally { PIN_HTML = undefined; }
});

// ══ TC-194-042 ════════════════════════════════════════════════════════════════
test('TC-194-042 fail-safe: if closing the texts throws, tap 2 still closes every group and the card still works', () => {
  // (a) The close itself throws (a row's toggle fails).
  {
    const { app, pg } = syn('group');
    tap(app, 'XXXA');
    run(app, 'toggleNotamItem = function () { throw new Error("stand-in failure"); }');
    assert.doesNotThrow(() => tap(app, 'XXXA'), 'tap 2 throws nothing');
    const l = pg.list('XXXA');
    assert.equal(openBodies(l).length, 0, 'every group and sub-group closed');
    assert.deepEqual(seenTexts(l), [], 'nothing of the cause is seen');
    assert.equal(pg.paste('XXXA').style.display, 'none', 'the paste boxes close');
    assert.equal(kept(app), 0, 'nothing left to close at tap 4');
    tap(app, 'XXXA');
    assert.equal(openBodies(l).length, bodies(l).length, 'tap 3 opens every group');
    tap(app, 'XXXA');
    assert.equal(openBodies(l).length, 0, 'tap 4 closes');
  }
  // (b) The hand-toggle records cannot be read: nothing is closed (the crew's text is never closed on a guess).
  {
    const { app, pg } = syn('group');
    tap(app, 'XXXA');
    const [p] = openPres(pg.list('XXXA'));
    run(app, '_aptAlertTexts.forEach(m => { m.obs.takeRecords = function () { throw new Error("stand-in failure"); }; })');
    assert.doesNotThrow(() => tap(app, 'XXXA'));
    assert.equal(p.hasAttribute('hidden'), false, 'not closed');
    assert.equal(openBodies(pg.list('XXXA')).length, 0, 'every group closed');
    assert.equal(kept(app), 0);
  }
  // (c) No MutationObserver (the harness's no-op stand-in): nothing is remembered; tap 2 is 631c257's close-all.
  {
    const app = CASES.group(); const pg = page(app);
    app.sandbox.MutationObserver = undefined;
    app.switchFlightTab('airports'); edit(app, 'outZ', '1100');
    assert.doesNotThrow(() => tap(app, 'XXXA'));
    assert.equal(kept(app), 0, 'nothing remembered');
    const [p] = openPres(pg.list('XXXA'));
    assert.doesNotThrow(() => tap(app, 'XXXA'));
    assert.equal(p.hasAttribute('hidden'), false, 'the text is left as on 631c257 (hidden with its group)');
    assert.equal(openBodies(pg.list('XXXA')).length, 0);
  }
  // (d) The issues list cannot be read at tap 1: nothing remembered, no throw, the first tap still clears.
  {
    const { app, pg } = syn('group');
    const list = pg.list('XXXA');
    list.querySelectorAll = () => { throw new Error('stand-in failure'); };
    assert.doesNotThrow(() => tap(app, 'XXXA'));
    assert.equal(kept(app), 0);
    assert.ok(!pending(app).includes('XXXA'), 'the alert is still cleared');
    assert.doesNotThrow(() => tap(app, 'XXXA'));
  }
});

// ══ TC-194-043 ════════════════════════════════════════════════════════════════
test('TC-194-043 the first tap still clears the marker and the word and opens only the cause; the pill still clears the icon only', () => {
  const { app, pg } = syn('group');
  const pendingList = pg.list('XXXA').innerHTML;
  assert.match(pg.card('XXXA').innerHTML, /<div class="apt-card-icao nt-red">XXXA<\/div><span>/, 'premise: marker and word');
  // The pill: the icon clears; markers, words and the drawn cause stay.
  run(app, '_aptAlertSelect()'); app.switchFlightTab('airports');
  assert.equal(run(app, '_aptAlertIcon'), false, 'the pill clears the icon');
  assert.deepEqual(pending(app).sort(), ['XXXA', 'XXXB'], 'the pill clears no marker');
  assert.match(pg.card('XXXA').innerHTML, /<div class="apt-card-icao nt-red">XXXA<\/div><span>/);
  assert.equal(pg.list('XXXA').innerHTML.trim(), pendingList.trim());
  // Tap 1.
  tap(app, 'XXXA');
  assert.ok(!pending(app).includes('XXXA'), 'the marker is cleared');
  const h = pg.card('XXXA').innerHTML;
  assert.match(h, /<div class="apt-card-icao">XXXA<\/div><\/div>/, 'code drawn as before, the word removed');
  assert.equal(pg.list('XXXA').innerHTML.trim(), pendingList.trim(), 'the issues list as drawn while pending (bar the template\'s white space): only the cause open');
  assert.deepEqual(openPres(pg.list('XXXA')).map(rowLabel), ['RWY 09 CLSD', 'RWY 27 CLSD']);   // F-158 PR 2 (point 1)
  assert.equal(pg.paste('XXXA').style.display, 'flex', 'the paste boxes open');
  assert.equal(pg.card('XXXA').querySelector('.apt-card-header').getAttribute('aria-expanded'), 'true');
});
