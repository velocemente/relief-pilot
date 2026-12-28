'use strict';
/**
 * DEF-015 — one Permits subsection in NOTES: the sub-headings OVERFLIGHT, LANDING, TAKE-OFF and ADC, in that order,
 * each once and only with entries; a permit of none of these types first, without a sub-heading. All inputs are
 * SYNTHETIC. The FlightKeys fixtures: TC-177-022; NavBlue byte-identical: TC-177-040.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const { loadApp } = require('../harness');
const { importItems } = require('../lib/app-path');
const S5     = require('../lib/fk-synth');

const run = (app, expr) => vm.runInContext(expr, app.sandbox);
const permit = (type, country, more) => Object.assign({ type, country, reference: '', route: '', restriction: '', adc: '', missing: false }, more);
const HEADER = '<div style="overflow-wrap:anywhere"><span class="notes-sub-header">Permits</span>';
const END = '</div>';   // the Permits block
const sub = label => `<span class="notes-permit-head">${label}</span>`;
const body = (...lines) => `<span class="notes-sub-body">${lines.join('<br>')}</span>`;
// What stands between the DDG group and the scratchpad when there is no remark and no curfew.
function permitsPart(app) {
  const h = run(app, 'renderNotesSection()');
  const from = '<span class="notes-sub-body notes-sub-empty">—</span>', at = h.indexOf(from);
  assert.ok(at >= 0);
  return h.slice(at + from.length, h.indexOf('<span class="notes-sub-header">Notes</span>'));
}
function shown(state) {
  const app = loadApp();
  run(app, `Object.assign(S, ${JSON.stringify(state)})`);
  return permitsPart(app);
}

const O1 = permit('OVERFLIGHT', 'COUNTRY ONE', { reference: 'REF 1', route: 'AAAAA A1 BBBBB', adc: 'ADC NO-1' });
const O2 = permit('OVERFLIGHT', 'COUNTRY TWO', { reference: 'REF 2', restriction: 'N000ZZ AUTH ONLY' });
const L1 = permit('LANDING', 'COUNTRY THREE', { reference: '/////PERMIT MISSING/////', missing: true });
const T1 = permit('TAKEOFF', 'COUNTRY FOUR', { reference: 'REF 4' });
const A1 = permit('ADC', 'COUNTRY FIVE', { adc: 'ADC NO-5' });
const N1 = permit('', 'COUNTRY SIX', { reference: 'REF 6' });
const X1 = permit('SOMETHING ELSE', 'COUNTRY SEVEN', { reference: 'REF 7' });

test('DEF-015 every type, mixed in the printed order: each sub-heading once, in order; each entry once, printed order kept', () => {
  assert.equal(shown({ permits: [A1, T1, O1, N1, L1, O2, X1] }), HEADER
    + body('COUNTRY SIX REF 6', 'COUNTRY SEVEN REF 7')
    + sub('OVERFLIGHT') + body('COUNTRY ONE REF 1', 'AAAAA A1 BBBBB', 'ADC NO-1', 'COUNTRY TWO REF 2', 'N000ZZ AUTH ONLY')
    + sub('LANDING') + body('COUNTRY THREE /////PERMIT MISSING/////')
    + sub('TAKE-OFF') + body('COUNTRY FOUR REF 4')
    + sub('ADC') + body('COUNTRY FIVE ADC NO-5') + END);
});

test('DEF-015 one type only: that sub-heading and no other', () => {
  for (const [p, label, line] of [[O2, 'OVERFLIGHT', ['COUNTRY TWO REF 2', 'N000ZZ AUTH ONLY']], [L1, 'LANDING', ['COUNTRY THREE /////PERMIT MISSING/////']],
    [T1, 'TAKE-OFF', ['COUNTRY FOUR REF 4']], [A1, 'ADC', ['COUNTRY FIVE ADC NO-5']]])
    assert.equal(shown({ permits: [p] }), HEADER + sub(label) + body(...line) + END, label);
});

test('DEF-015 an ADC entry after a landing permit stands under ADC, not under LANDING (S2-F33); a permit\'s own ADC number stays with it', () => {
  assert.equal(shown({ permits: [L1, A1] }), HEADER + sub('LANDING') + body('COUNTRY THREE /////PERMIT MISSING/////') + sub('ADC') + body('COUNTRY FIVE ADC NO-5') + END);
  assert.equal(shown({ permits: [O1] }), HEADER + sub('OVERFLIGHT') + body('COUNTRY ONE REF 1', 'AAAAA A1 BBBBB', 'ADC NO-1') + END);
});

test('DEF-015 a permit without one of the four types: under Permits, without a sub-heading, never hidden', () => {
  assert.equal(shown({ permits: [N1] }), HEADER + body('COUNTRY SIX REF 6') + END);
  assert.equal(shown({ permits: [X1] }), HEADER + body('COUNTRY SEVEN REF 7') + END);
  assert.equal(shown({ permits: [permit('constructor', 'COUNTRY EIGHT')] }), HEADER + body('COUNTRY EIGHT') + END);
});

test('DEF-015 NEGATIVE: no permit → nothing; a flight saved before (no S.permits) → the OFP text under OVERFLIGHTS, as before', () => {
  assert.equal(shown({ permits: [] }), '');
  assert.equal(shown({ permits: [], overflightPerms: 'SYNTHETIC TEXT' }), '', 'the list is the source when there is one');
  assert.equal(shown({ permits: [permit('LANDING', '')] }), '', 'an entry with nothing to print makes no heading');
  assert.equal(shown({}), '');
  assert.equal(shown({ overflightPerms: '--- LANDING PERMIT COUNTRY THREE REF 3' }),
    '<span class="notes-sub-header">OVERFLIGHTS</span><span class="notes-sub-body">--- LANDING PERMIT COUNTRY THREE REF 3</span>');
});

test('DEF-015 esc(): a value with <, & and quotes shows as printed, under a type and without one', () => {
  const X = `<b>&"'`, E = '&lt;b&gt;&amp;&quot;\'';   // synthetic; a single quote in text needs no entity
  const p = type => permit(type, X, { reference: X, route: X, restriction: X, adc: X });
  assert.ok(!shown({ permits: [p('LANDING'), p(X)] }).includes('<b>'), 'no markup from the data');
  assert.equal(shown({ permits: [p('LANDING'), p(X)] }), HEADER + body(`${E} ${E}`, E, E, E) + sub('LANDING') + body(`${E} ${E}`, E, E, E) + END);
});

test('DEF-015 through the parser (synthetic package): printed groups, a permit before any group heading, an ADC clearance of its own', async () => {
  const printed = ['CHINA SYN/0001', '--- LANDING PERMIT', 'TURKEY /////PERMIT MISSING/////', '--- TAKEOFF PERMIT', 'INDIA SYN/0002',
    '--- OVERFLIGHT PERMITS', 'SAUDI ARABIA SYN/0003'];
  const src = S5.release({ remarks: ['NOWHERE ADC NO-0001'] });
  assert.equal(src.split('\nOverflight/Landing Permits\n').length, 2);
  const text = src.replace('\nOverflight/Landing Permits\n', () => ['', 'Overflight/Landing Permits', ...printed, ''].join('\n'));
  const doc = { pages: S5.input(text).pages.map(p => ({ n: p.page, width: p.width, height: p.height,
    items: p.items.map(({ str, x, y, w, h, font }) => ({ str, x, y, w, h, font })) })) };
  const { app } = await importItems(doc, 'SYNTHETIC.pdf');
  assert.deepEqual(JSON.parse(JSON.stringify(run(app, 'S.permits.map(p => p.type)'))), ['', 'LANDING', 'TAKEOFF', 'OVERFLIGHT', 'ADC']);
  const h = run(app, 'renderNotesSection()'), at = h.indexOf(HEADER);
  assert.ok(at >= 0);
  assert.ok(h.slice(at).startsWith(HEADER + body('CHINA SYN/0001')
    + sub('OVERFLIGHT') + body('SAUDI ARABIA SYN/0003')
    + sub('LANDING') + body('TURKEY /////PERMIT MISSING/////')
    + sub('TAKE-OFF') + body('INDIA SYN/0002')
    + sub('ADC') + body('NOWHERE ADC NO-0001') + END), h.slice(at));
});
