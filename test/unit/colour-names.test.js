'use strict';
/**
 * Sprint 2b PR 1 (colours), acceptance criteria 4 and 5.
 *
 * Criterion 5: the four places that set the colours (light and dark, by the device and by the theme button) agree, and
 * the two new names exist in all of them: --tint-fill (blue behind white) and --sys-yellow-mark (caution dots and edges).
 * Criterion 4 (rule 6): every safety-critical state keeps its own colour name. Positive: the state shows its colour.
 * Negative: the neighbouring state does not.
 *
 * All flights, airports (XXX_) and NOTAM numbers are SYNTHETIC. All times are UTC.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const vm     = require('vm');
const { loadApp } = require('../harness');

const HTML = fs.readFileSync(process.env.PB_INDEX_HTML || path.resolve(__dirname, '..', '..', 'index.html'), 'utf8');
const run  = (app, code) => vm.runInContext(code, app.sandbox);
const RED = 'var(--sys-red)', CAUTION = 'var(--sys-yellow)', MARK = 'var(--sys-yellow-mark)', GREEN = 'var(--sys-green)';

// ══ Criterion 5 ═══════════════════════════════════════════════════════════════
// { name: value } of the first block that opens with `head`, colours in lower case.
function block(head) {
  const at = HTML.indexOf(head);
  assert.ok(at >= 0, `found: ${head}`);
  const body = HTML.slice(at + head.length, HTML.indexOf('}', at)).replace(/\/\*[\s\S]*?\*\//g, '');
  return Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim().toLowerCase()]));
}
const PLACES = {
  'light, by the device': block(':root {'),
  'dark, by the device':  block('@media (prefers-color-scheme: dark) {\n  :root {'),
  'light, by the button': block('html[data-theme="light"] {'),
  'dark, by the button':  block('html[data-theme="dark"] {'),
};
// The approved table (Sketch 6): [light, dark].
const TABLE = {
  '--tint':            ['#005cbe', '#67b4ff'],
  '--tint-fill':       ['#005cbe', '#0963c9'],
  '--sys-green':       ['#007049', '#30d158'],
  '--sys-red':         ['#bb2336', '#ff848e'],
  '--sys-yellow':      ['#946200', '#ff9f0a'],
  '--sys-yellow-mark': ['#c07a00', '#ff9f0a'],
  '--sys-orange':      ['#b34700', '#ff8a3d'],
  '--label2':          ['#636366', '#b8b8c0'],
  '--label3':          ['#63636a', '#a8a8b0'],
};
test('S2b criterion 5: the four places carry the approved colours, light = light and dark = dark, both new names in each', () => {
  for (const [place, vars] of Object.entries(PLACES))
    for (const [name, [light, dark]] of Object.entries(TABLE))
      assert.equal(vars[name], place.startsWith('light') ? light : dark, `${place}: ${name}`);
});

// ══ Criterion 4 ═══════════════════════════════════════════════════════════════
// The colour a class gives: its declaration in the style sheet.
const css = (sel, prop) => {
  const m = HTML.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/\./g, '\\.')}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `rule: ${sel}`);
  return (m[1].match(new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+);`)) || [, null])[1];
};
// A status mark's colour (Sprint 2c): the background of the one rule that draws it, whose selector list names it.
const markRules = sel => [...HTML.matchAll(/(?:^|\n)((?:\.[^{}\n]*::before,?\s*)+)\{([^}]*)\}/g)].filter(m => m[1].split(',').map(s => s.trim()).includes(`${sel}::before`)).map(m => m[2]);
const mark = sel => {
  const r = markRules(sel);
  assert.equal(r.length, 1, `one rule draws ${sel}`);
  return (r[0].match(/background:\s*([^;]+);/) || [, null])[1];
};
test('S2b criterion 4: each status class keeps its colour name; caution words and caution marks use their own', () => {
  for (const [sel, prop, want] of [
    ['.data-value.c-green', 'color', GREEN], ['.data-value.c-yellow', 'color', CAUTION], ['.data-value.c-red', 'color', RED],   // graded weights, Block
    ['.wx-val.g', 'color', GREEN], ['.wx-val.y', 'color', CAUTION], ['.wx-val.r', 'color', RED],                               // weather values
    ['.nt-yel', 'color', CAUTION], ['.nt-red', 'color', RED],
  ]) assert.equal(css(sel, prop), want, sel);
  for (const [sel, want] of [
    ['.apt-dot.green', GREEN], ['.apt-dot.yellow', MARK], ['.apt-dot.red', RED],     // airport status
    ['.notam-dot.g', GREEN], ['.notam-dot.y', MARK], ['.notam-dot.r', RED],          // NOTAM dots
    ['.notam-dot.b', 'var(--tint)'],
    ...[['g', GREEN], ['y', MARK], ['r', RED]].map(([c, w]) => [`.st-${c} > .apt-card-header .apt-status-indicator`, w]),   // the airport card
  ]) assert.equal(mark(sel), want, sel);
});

// A SYNTHETIC Preflight card. The three weights and Block are graded by the room left under the limit.
function preflight(o) {
  const app = loadApp();
  Object.assign(app.S, { weightUnit: 'KGS', origIcao: 'XXXO', destIcao: 'XXXD', outZ: '1000', blockFuel: '100.0', blockFuelRaw: 100000, minfFuel: '90.0',
    minfFuelRaw: 90000, destRemf: '10.0', destRemfRaw: 10000, taxiFuelRaw: 1000, zfwActual: 200000, zfwOFP: 200000, zfwLimit: 210000,
    togwActual: 299000, togwLimit: 310000, ldgwLimit: 220000, zfwIncrFactor: 0, addlFfAdj: null }, o);
  return app.renderPreflightPhase();
}
const rowOf = (h, label) => {
  const m = h.match(new RegExp(`<div class="data-row"[^>]*><span class="data-label"[^>]*>${label}</span>[\\s\\S]*?</div>`));
  assert.ok(m, `row ${label}`);
  return m[0];
};
const gradeOf = (h, label) => (rowOf(h, label).match(/data-value (c-\w+)/) || [, ''])[1];
test('S2b criterion 4: graded weights and Block: green over 2000 left, caution 1000 to 2000, red under 1000', () => {
  // Landing weight = 299000 - (100000 - 10000) = 209000. Block takes the take-off weight's grade.
  const at = left => ({ zfwLimit: 200000 + left, togwLimit: 299000 + left, ldgwLimit: 209000 + left });
  for (const [left, want] of [[2001, 'c-green'], [2000, 'c-yellow'], [1000, 'c-yellow'], [999, 'c-red']])
    for (const label of ['Block', 'ZFW', 'TOGW', 'LDGW']) assert.equal(gradeOf(preflight(at(left)), label), want, `${label}, ${left} left`);
});

test('S2b criterion 4: MINF ADJ is caution, CHECK BLOCK FUEL is red; neither shows, nor takes the other\'s colour, without its cause', () => {
  const colourAt = (h, word) => (h.match(new RegExp(`style="color:(var\\(--[\\w-]+\\))[^"]*">[^<]*${word}`)) || [, null])[1];
  const adj = preflight({ zfwOFP: 198000, zfwIncrFactor: 300 });   // MIN 90.0 + 0.6, below Block
  assert.equal(colourAt(adj, 'MINF ADJ'), CAUTION);
  assert.equal(colourAt(adj, 'CHECK BLOCK FUEL'), null, 'negative: Block is enough');
  const low = preflight({ zfwOFP: 198000, zfwIncrFactor: 300, minfFuelRaw: 99900 });   // MIN 99.9 + 0.6, above Block
  assert.equal(colourAt(low, 'MINF ADJ'), CAUTION, 'negative: the row beside the red line stays caution');
  assert.equal(colourAt(low, 'CHECK BLOCK FUEL'), RED);
  assert.equal(colourAt(preflight({}), 'MINF ADJ'), null, 'negative: no weight increase');
});

test('S2b criterion 4: a CAT II/III restriction is red and at full strength; an approach the OFP authorizes is not red', () => {
  const card = (icao, o) => {
    const app = loadApp();
    Object.assign(app.S, { origIcao: 'XXXO', destIcao: icao, descentAirport: icao, outZ: '1000', etaDest: '1500', altData: [] }, o);
    return run(app, 'renderDescentAirportSummary()');
  };
  const span = (h, text) => { const m = h.match(new RegExp(`<span(?: class="desc-cat-label")? style="([^"]*)">${text}`)); assert.ok(m, text); return m[1]; };
  const ok = { XXXD: [{ cat: 'II/III', rwys: '09L' }], KXXX: [{ cat: 'II/III', rwys: '09L' }] };
  const r = card('XXXD', { catIiIiiApproaches: {}, catIiIiiRestrictions: [{ airport: 'XXXD', category: 'III', text: 'SYNTHETIC LIMIT' }] });
  const us = card('KXXX', { catIiIiiApproaches: ok, catIiIiiRestrictions: [] });
  for (const [h, t] of [[r, 'CAT III'], [r, 'SYNTHETIC LIMIT'], [us, 'NOT AUTHORIZED'], [us, 'OpSpec C060']]) {
    assert.ok(span(h, t).includes(`color:${RED}`), `${t}: red`);
    assert.ok(!/opacity/.test(span(h, t)), `${t}: no fade`);
  }
  const a = card('XXXD', { catIiIiiApproaches: ok, catIiIiiRestrictions: [{ airport: 'XXXA', category: 'III', text: 'SYNTHETIC LIMIT' }] });
  assert.ok(span(a, '09L').includes('color:var(--tint)'), 'negative: an authorized approach is blue');
  assert.ok(!a.includes(RED), 'negative: another airport\'s restriction turns nothing red');
});

test('S2b criterion 4: a DOT exemption has a caution edge and caution words, never red; no exemption draws neither', () => {
  const enroute = dot => {
    const app = loadApp();
    Object.assign(app.S, { origIcao: 'XXXO', destIcao: 'XXXD', outZ: '1000', etaDest: '1500', dotExemption: dot });
    return app.renderEnroutePhase();
  };
  const h = enroute({ number: 'DOT-SP 00000', altRequired: true });
  const at = h.indexOf(`<div class="subcard" style="border-left:3px solid ${MARK}">`);
  assert.ok(at >= 0, 'the edge is a caution mark');
  const card = h.slice(at, h.indexOf('ALTERNATE AIRPORT REQUIRED', at) + 26);
  assert.match(card, /<div class="subcard-header" style="color:var\(--sys-yellow\);/);
  assert.match(card, /color:var\(--sys-yellow\);[^"]*">ALTERNATE AIRPORT REQUIRED/);
  assert.ok(!card.includes(RED), 'negative: not red');
  assert.ok(!enroute(null).includes(MARK), 'negative: no exemption, no edge');
});

// The Airports screen: { icao: the card's markup }.
function airports(data) {
  const app = loadApp(), cards = {};
  Object.assign(app.S, { origIcao: 'XXXO', destIcao: 'XXXD', outZ: '1000', etaDest: '1500', destEtaOffsetMins: 300, altData: [], date: '08 MAR 26' });
  run(app, 'window._flightDateISO = "2026-03-08"');
  run(app, 'airportData').XXXD = Object.assign({ notams: '', weather: '', opsNotes: null }, data);
  const grid = { querySelectorAll: () => [], appendChild: c => { cards[c.id.slice(4)] = c.innerHTML; cards.cls = Object.assign(cards.cls || {}, { [c.id.slice(4)]: c.className }); } };
  app.sandbox.document = new Proxy(app.sandbox.document, {
    get: (t, p) => (p === 'getElementById' ? id => (id === 'airportGrid' ? grid : t.getElementById(id)) : p === 'createElement' ? () => ({}) : t[p]),
  });
  run(app, 'buildAirportCards()');
  return { card: cards.XXXD, cls: cards.cls.XXXD, app };
}
test('S2b criterion 4: a curfew: red word and clock near the ETA, caution word with its own mark colour further out, green when clear', () => {
  for (const [curfew, word, clock, state] of [   // ETA 1500Z
    ['CURFEW 1530Z-1700Z', RED, RED, 'red'], ['CURFEW 1645Z-1800Z', CAUTION, MARK, 'yellow'], ['CURFEW 2000Z-2100Z', GREEN, GREEN, 'green']]) {
    const { card, app } = airports({ curfew });
    assert.equal(app.evalCurfew('XXXD', '1500', 'DEST').color, state, `premise: ${curfew}`);
    const btn = card.slice(card.indexOf('showCurfewDetail'));
    assert.equal(btn.match(/<svg[^>]*stroke="([^"]+)"/)[1], clock, `${state}: the clock`);
    assert.equal(btn.match(/color:(var\(--[\w-]+\))[^>]*>CURFEW/)[1], word, `${state}: the word`);
  }
});

const TAF = v => `TAF XXXD 081100Z 0812/0918 27010KT ${v}`;
const WX = [['9999 SCT040', 'green', GREEN, 'g'], ['4SM BKN015', 'yellow', MARK, 'y'], ['1/2SM FG OVC002', 'red', RED, 'r']];
test('S2b criterion 4: airport status and weather values: clear green, caution and red each its own colour, no neighbour\'s', () => {
  for (const [taf, state, dot, cls] of WX) {
    const { card, cls: classes } = airports({ weather: TAF(taf) });
    assert.deepEqual(classes.split(' ').filter(c => /^st-/.test(c)), [`st-${cls}`], `${state}: the card's status class, no other`);
    assert.ok(card.includes('<div class="apt-status-indicator"></div>'), 'the mark has no colour of its own');
    assert.equal(mark(`.st-${cls} > .apt-card-header .apt-status-indicator`), dot, `${state}: the status mark`);
    const vals = [...card.matchAll(/wx-val (\w)"/g)].map(m => m[1]);
    assert.ok(state === 'green' || vals.length > 0, `${state}: a weather value is drawn`);
    assert.deepEqual(vals.filter(c => c !== cls), [], `negative: ${state}: no other colour on a weather value`);
  }
});

test('S2b criterion 4: NOTAM dots: a runway closure is red, a caution NOTAM is caution, neither the other', () => {
  const dots = t => [...airports({ weather: TAF('9999 SCT040'), notams: `- XXXD A0001/26 08MAR0000-10MAR2359\n${t}\n` }).card.matchAll(/notam-dot (\w)"/g)].map(m => m[1]);
  const red = dots('RWY 09L/27R CLSD'), caution = dots('RWY 09L PAPI U/S');
  assert.ok(red.includes('r') && !red.includes('y'), `closure: ${red}`);
  assert.ok(caution.includes('y') && !caution.includes('r'), `PAPI: ${caution}`);
});

const ruleOf = sel => { const m = HTML.match(new RegExp(`\\n${sel.replace(/\./g, '\\.')} \\{([^}]*)\\}`)); assert.ok(m, `rule: ${sel}`); return m[1]; };
test('S2b: white text and white icons sit on --tint-fill, never on --tint (the light blue of dark mode)', () => {
  const bad = HTML.split('\n').filter(l => /background(?:-color)?:\s*var\(--tint\)/.test(l) && /(?:^|[^-])color:\s*(?:#fff|white)/i.test(l));
  assert.deepEqual(bad, []);
  assert.ok((HTML.match(/background:\s*var\(--tint-fill\)/g) || []).length >= 8, 'the fills use the new name');
  // Sprint 2c: the open phase tab is no longer filled: the page's text colour on a lifted ground, the ninth of the fills
  assert.ok(/background:\s*var\(--lift\)/.test(ruleOf('.phase-tab.active')) && !/color:\s*(?:#fff|white)|--tint/.test(ruleOf('.phase-tab.active')), 'the open phase tab');
});

test('S2b D-TBD-2b-1: the texts the first table did not cover use an approved colour', () => {
  assert.equal(css('.apt-input-ta::placeholder', 'color'), 'var(--label3)');                 // the paste boxes' hints
  assert.equal(css('#dragOverlay .drag-sub', 'color'), 'var(--label)');                      // Release to import
  assert.equal(css('#sw-update-banner .swub-reload', 'background'), 'rgba(255,255,255,0.10)');
  assert.equal(css('#sw-update-banner .swub-dismiss', 'color'), '#fff');
  assert.match(HTML, /<mark style="background:rgba\(255,204,0,\.3\);color:var\(--label\);/);   // a highlighted waypoint name
  assert.match(HTML, /<span style="color:var\(--label3\)">→<\/span>/);                       // the rest planner's arrow
  assert.match(HTML, /aria-label="Remove manual crew" class="rest-chip-x">×</);
  assert.equal(css('.rest-chip-x', 'color'), 'var(--label)');
});
