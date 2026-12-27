'use strict';
/**
 * Sprint 2b PR 3, part 1 (D-TBD-2b-6, Sketch 10): the flight header collapses up to 600 px.
 *
 * The markup comes from the app's renderNote(); what is shown at a width is worked out here from the style rules in the
 * built index.html (`display: none` on the element or on one above it). All flights and values are SYNTHETIC. Times are UTC.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const vm     = require('vm');
const { loadApp } = require('../harness');

const HTML = fs.readFileSync(process.env.PB_INDEX_HTML || path.resolve(__dirname, '..', '..', 'index.html'), 'utf8');
const NARROW = [320, 350, 351, 375, 390, 490, 600], WIDE = [601, 820, 1180];

// ══ The app with a header element that keeps its markup and classes ═══════════
const FK = { ofpFormat: 'flightkeys', fltNum: 'TST8088/08', verbalCallsign: 'CAMBER', isHeavy: true, date: '08 MAR 26', outZ: '1755', etaDest: '0628',
  origIcao: 'XXXO', destIcao: 'XXXD', ofpRevision: '2.0', etopsSpec: '120/180', etopsEntry: '04:12' };
const { ofpFormat, ofpRevision, ...NB } = FK;
function open(flight, opts) {
  const app = loadApp(opts), cls = new Set(), btn = {};
  const hdr = { innerHTML: '', classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) } };
  const d0 = app.sandbox.document;
  app.sandbox.document = new Proxy(d0, { get: (t, p) => p === 'getElementById' ? id => id === 'briefingStickyHeader' ? hdr : t.getElementById(id)
    : p === 'querySelector' ? q => q === '#briefingStickyHeader .flt-hdr-toggle' ? { setAttribute: (k, v) => { btn[k] = v; hdr.innerHTML = hdr.innerHTML.replace(/(flt-hdr-toggle" aria-expanded=")\w+/, `$1${v}`); } } : t.querySelector(q) : t[p] });
  const run = code => vm.runInContext(code, app.sandbox);
  if (flight) { app.resetStateForNewFlight(); Object.assign(app.S, flight); app.renderNote(); }
  return { app, S: app.S, hdr, btn, run, tap: () => run('toggleFlightHeader()'), collapsed: () => cls.has('hdr-collapsed'),
    expanded: () => (hdr.innerHTML.match(/flt-hdr-toggle" aria-expanded="(\w+)"/) || [])[1] };
}

// ══ What is shown at a width: the text of every element no `display: none` hides ═
const RULES = [];   // { sels, display, min, max }, in file order
{
  const cssText = [...HTML.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const read = (text, media) => {
    for (let i = 0; i < text.length;) {
      const o = text.indexOf('{', i); if (o < 0) break;
      let depth = 1, j = o + 1;
      for (; j < text.length && depth; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
      const head = text.slice(i, o).trim(), body = text.slice(o + 1, j - 1); i = j;
      const m = head.match(/^@media\s*\((min|max)-width:\s*(\d+)px\)$/);
      if (m) read(body, { ...media, [m[1]]: +m[2] });
      const d = !head.startsWith('@') && body.match(/(?:^|[;\s])display:\s*([\w-]+)/);
      if (d) RULES.push({ ...media, display: d[1], sels: head.split(',').map(s => s.trim()).filter(s => /flt-|hdr-|etops|time-row|phase-tab/.test(s) && !/::|>|\+/.test(s)) });
    }
  };
  read(cssText, {});
}
const parts = s => [...s.matchAll(/:not\(\.([\w-]+)\)|\.([\w-]+)|\[([\w-]+)="([^"]*)"\]/g)];
const one = (s, el) => parts(s).every(([, not, c, a, v]) => not ? !el.cls.includes(not) : c ? el.cls.includes(c) : el.tag.includes(`${a}="${v}"`));
function matches(sel, chain) {
  const s = sel.split(/\s+/);
  if (!one(s[s.length - 1], chain[chain.length - 1])) return false;
  let k = s.length - 2;
  for (let i = chain.length - 2; i >= 0 && k >= 0; i--) if (one(s[k], chain[i])) k--;
  return k < 0;
}
function display(chain, w) {
  let best = -1, out = '';
  for (const r of RULES) if (!(r.max < w) && !(r.min > w)) for (const s of r.sels) if (matches(s, chain)) { const n = parts(s).length; if (n >= best) { best = n; out = r.display; } }
  return out;
}
function shown(e, w) {
  const chain = [{ tag: '', cls: e.collapsed() ? ['hdr-collapsed'] : [] }], hidden = [false]; let text = '';
  for (const [t, tag] of e.hdr.innerHTML.matchAll(/(<[^>]*>)|[^<]+/g)) {
    if (!tag) { if (!hidden[hidden.length - 1]) text += t + ' '; continue; }
    if (tag.startsWith('</')) { chain.pop(); hidden.pop(); continue; }
    const c = { tag, cls: ((tag.match(/class="([^"]*)"/) || [, ''])[1]).split(/\s+/).filter(Boolean) };
    chain.push(c); hidden.push(hidden[hidden.length - 1] || display(chain, w) === 'none');
    if (!hidden[hidden.length - 1] && c.cls.includes('flt-hdr-dn')) text += '[down] ';
    if (!hidden[hidden.length - 1] && c.cls.includes('flt-hdr-rt')) text += '[right] ';
    if (!hidden[hidden.length - 1] && c.cls.includes('pb-share-btn')) text += '[share] ';
    if (tag.endsWith('/>')) { chain.pop(); hidden.pop(); }
  }
  return text.replace(/\s+/g, ' ').trim();
}
const TABS = 'Preflight Enroute Descent', FULL = 'TST8088/08 08 MAR 26 ETOPS 120/180 ENTRY 04:12 OUT 1755Z / IN 0628Z [share] ' + TABS;

test('S2b PR 3 (rule 6): up to 600 px, open, ETOPS, ENTRY and OUT / IN are complete; collapsed, only the callsign and the phase tabs show; opened again, all is back unchanged', () => {
  for (const [name, f, rev] of [['FlightKeys', FK, 'REV 2.0 OFP REV '], ['no revision', { ...FK, ofpRevision: undefined }, 'OFP REV '], ['NavBlue', NB, '']]) {
    const e = open(f), html = e.hdr.innerHTML;
    for (const w of NARROW) assert.equal(shown(e, w), `CAMBER 8088 Heavy [down] ${rev}${FULL}`, `${name} at ${w}, open`);
    e.tap(); assert.equal(e.btn['aria-expanded'], 'false');
    assert.equal(e.hdr.innerHTML, html.replace('aria-expanded="true"', 'aria-expanded="false"'), 'the tap changes nothing else in the markup');
    e.app.renderNote(); assert.equal(e.expanded(), 'false', 'nor does a redraw open it');
    for (const w of NARROW) assert.equal(shown(e, w), `CAMBER 8088 Heavy [right] ${TABS}`, `${name} at ${w}, collapsed`);
    e.tap(); assert.equal(e.btn['aria-expanded'], 'true'); e.app.renderNote();
    assert.equal(e.hdr.innerHTML, html); assert.equal(e.collapsed(), false);
  }
  const none = open({ ...FK, etopsSpec: '', etopsEntry: '' });
  assert.ok(!/ETOPS|ENTRY/.test(shown(none, 375)), 'negative: no ETOPS on the flight, none shown');
});

test('S2b PR 3: above 600 px no arrow, no button, always the full header, also when a collapsed window is made wider', () => {
  for (const f of [FK, { ...FK, verbalCallsign: '' }]) {
    const e = open(f), full = shown(e, 820);
    assert.equal(full, `${f.verbalCallsign ? 'CAMBER 8088 Heavy ' : ''}REVISION 2.0 Revised OFP ${FULL}`);
    e.tap();
    for (const w of WIDE) assert.equal(shown(e, w), full, `${w}`);
    assert.ok(shown(e, 600).includes('[right]'), 'narrow again: still collapsed');
  }
});

test('S2b PR 3 (rule 6, D57): collapsed, "Operating date needed" stays and is tappable without a date; negative: a printed date, or one the crew entered, hides', () => {
  const e = open({ ...FK, date: '' }); e.tap();
  for (const w of NARROW) assert.equal(shown(e, w), `CAMBER 8088 Heavy [right] Operating date needed ${TABS}`, `${w}`);
  assert.match(e.hdr.innerHTML, /role="button" tabindex="0" onclick="openEdit\('date'\)">Operating date needed</);
  Object.assign(e.S, { date: '08 MAR 26', dateEnteredByCrew: true }); e.app.renderNote();
  for (const w of NARROW) assert.equal(shown(e, w), `CAMBER 8088 Heavy [right] ${TABS}`, 'negative: entered, still collapsed');
  e.tap(); assert.match(shown(e, 375), /08 MAR 26/); assert.ok(!shown(e, 375).includes('Operating date needed'));
});

test('S2b PR 3: no callsign: the Flight ID line carries the arrow and stays; without a date the prompt stays too', () => {
  const e = open({ ...FK, verbalCallsign: '' });
  assert.equal(shown(e, 375), 'REV 2.0 OFP REV ' + FULL.replace('TST8088/08', 'TST8088/08 [down]'));
  e.tap(); assert.equal(shown(e, 375), `TST8088/08 [right] ${TABS}`);
  e.S.date = ''; e.app.renderNote(); assert.equal(shown(e, 375), `TST8088/08 [right] Operating date needed ${TABS}`);
  assert.equal((e.hdr.innerHTML.match(/<button class="hdr-narrow flt-hdr-toggle"/g) || []).length, 1);
  assert.equal((open(FK).hdr.innerHTML.match(/<button class="hdr-narrow flt-hdr-toggle"/g) || []).length, 1, 'one such button only');
  const bad = open({ ...FK, verbalCallsign: '<img src=x>' });
  assert.ok(!bad.hdr.innerHTML.includes('<img'), 'escaped, in both wordings');
  assert.ok(!open({ ...FK, verbalCallsign: '', fltNum: '<img src=x>' }).hdr.innerHTML.includes('<img'), 'the Flight ID too');
});

test('S2b PR 3: the state holds through phases, tabs, an edit and a redraw; a flight opened, resumed or imported starts with the full header; it is in nothing the app saves', () => {
  const e = open(FK); e.tap();
  const holds = why => { assert.equal(e.collapsed(), true, why); assert.equal(e.expanded(), 'false', why); };
  for (const p of ['enroute', 'descent', 'preflight']) { e.run(`setPhase('${p}')`); holds(p); }
  for (const t of ['airports', 'alternates', 'note']) { e.app.switchFlightTab(t); holds(t); }
  e.app.openEdit('outZ'); e.S.outZ = '1800'; e.app.cancelEdit(); e.app.renderNote(); e.app.saveFlight(); holds('an edit');
  e.app._saveResumeView();
  const store = e.app.sandbox.localStorage, all = JSON.stringify([...Array(store.length).keys()].map(i => [store.key(i), store.getItem(store.key(i))]));
  assert.ok(all.includes('TST8088/08'), 'premise: the flight is saved');
  assert.ok(!/collapsed/i.test(all.replace(/restCardCollapsed/g, '')), 'not saved'); assert.ok(!Object.keys(e.S).some(k => /hdr/i.test(k)), 'not in S');
  const saved = JSON.parse(JSON.stringify(e.app.getFlights()[0])), full = why => { assert.equal(e.collapsed(), false, why); assert.equal(e.expanded(), 'true', why); };
  e.app.loadFlight(saved); full('opened, the same flight too');
  e.tap(); holds('again'); e.app.resetStateForNewFlight(); e.app.renderNote(); full('the reset every import starts with');
  const again = open(null, { storageData: { rp_flights: JSON.stringify([saved]), rp_resume_view: store.getItem('rp_resume_view') } });
  assert.equal(again.S.fltNum, 'TST8088/08'); again.app.renderNote();
  assert.deepEqual([again.collapsed(), again.expanded()], [false, 'true'], 'resumed after a reload');
});
