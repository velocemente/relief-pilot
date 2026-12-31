'use strict';
/**
 * Sprint 2b PR 2 (text sizes, cut-off weights, flight header), acceptance criteria 1, 4, 5 and 8.
 *
 * Criterion 1: only 13, 15, 17, 20 and 28 px are set, the flight screens and, since S2c PR 4, Flights, Import, Settings and Help too.
 * Criterion 4 (rule 6): MINF ADJ and CHECK BLOCK FUEL, each with its value; negative: without their cause neither shows.
 * Criterion 5: the narrow-screen rules of the Fuel & Weight card, the airport card and the flight header.
 * Criterion 8: every section of the airport card has the same side padding.
 * D-TBD-2b-8: one element alone on a second row is centred, more than one are spaced as normal (points 1 to 7).
 *
 * The rules are read from the built index.html at a given width: every rule for exactly that selector, in file order,
 * the later one winning. All flights, airports (XXX_) and values are SYNTHETIC. All times are UTC.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const { loadApp } = require('../harness');

const HTML = fs.readFileSync(process.env.PB_INDEX_HTML || path.resolve(__dirname, '..', '..', 'index.html'), 'utf8');
const SRC  = path.resolve(__dirname, '..', '..', 'src');
const WIDTHS = [320, 350, 351, 374, 375, 390, 440, 441, 520, 521, 560, 561, 600, 601, 610, 611, 759, 760, 820, 1180];

// ══ The style rules at a width ════════════════════════════════════════════════
const RULES = [];   // { sels, decl: [[prop, value]], min, max, at }
{
  const CSS = [...HTML.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const read = (text, media) => {
    for (let i = 0; i < text.length;) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      let depth = 1, j = open + 1;
      for (; j < text.length && depth; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
      const head = text.slice(i, open).trim(), body = text.slice(open + 1, j - 1);
      i = j;
      if (head.startsWith('@')) {
        const m = head.match(/^@media\s*\((min|max)-width:\s*(\d+)px\)$/);
        if (m) read(body, { ...media, [m[1]]: +m[2] });   // other at-rules (dark mode, keyframes, print) set no size here
        continue;
      }
      RULES.push({ ...media, sels: head.split(',').map(s => s.trim().replace(/\s+/g, ' ')),
        decl: body.split(';').map(d => d.trim()).filter(Boolean).map(d => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]) });
    }
  };
  read(CSS, {});
}
function css(sel, w) {
  const o = {};
  for (const r of RULES) if (r.sels.includes(sel) && !(r.max < w) && !(r.min > w)) for (const [p, v] of r.decl) { delete o[p]; o[p] = v; }
  return o;
}
// A value with its names resolved at the width: 'var(--sp4)' → '16px'.
const px = (v, w) => { while (/var\((--[\w-]+)\)/.test(v)) v = v.replace(/var\((--[\w-]+)\)/, (m, n) => css(':root', w)[n]); return v; };
const size = (sel, w) => px(css(sel, w)['font-size'], w);
// [left, right] side padding, from `padding` and the later `padding-left` / `padding-right`.
function sides(sel, w) {
  let l, r;
  for (const [p, v] of Object.entries(css(sel, w))) {
    if (p === 'padding') { const x = px(v, w).split(/\s+/); r = x[1] ?? x[0]; l = x[3] ?? r; }
    if (p === 'padding-left') l = px(v, w);
    if (p === 'padding-right') r = px(v, w);
  }
  return [l, r];
}
const each = (from, to, f) => { const ws = WIDTHS.filter(w => w >= from && w <= to); assert.ok(ws.length > 1); ws.forEach(f); };

// ══ Criterion 1 ═══════════════════════════════════════════════════════════════
const FIVE = ['13px', '15px', '17px', '20px', '28px'];
const NOT_YET = [];   // S2c PR 4: the three rules of Settings and Help that waited (.section-header, .settings-section-header, .seg-btn) are in
test('S2b PR 2 criterion 1, S2c PR 4: every screen sets only 13, 15, 17, 20 and 28 px; the shared names hold them', () => {
  const names = { h1: 28, h2: 28, h3: 20, 'body-lg': 20, body: 17, 'body-sm': 17, caption: 15, overline: 13 };
  for (const [n, v] of Object.entries(names)) assert.equal(css(':root', 820)[`--type-${n}`], `${v}px`, n);
  let read = 0;
  for (const w of WIDTHS) for (const r of RULES) {
    const f = r.decl.find(([p]) => p === 'font-size');
    if (!f || r.max < w || r.min > w || r.sels.every(s => NOT_YET.includes(s))) continue;
    read++; assert.ok(FIVE.includes(px(f[1], w)), `${r.sels.join(', ')} at ${w}: ${f[1]}`);
  }
  assert.ok(read > 1000, `premise: ${read} rules read`);
  for (const file of fs.readdirSync(SRC, { recursive: true }).filter(f => f.endsWith('.html') && f !== 'styles.html'))
    for (const m of fs.readFileSync(path.join(SRC, file), 'utf8').matchAll(/font-size:\s*([^;"'}]+)/g))
      for (const w of [320, 1180]) assert.ok(FIVE.includes(px(m[1].trim(), w)), `${file}: ${m[0]}`);
});

test('S2b PR 2 part 1: the sizes that step down on a narrow screen, and the printed texts', () => {
  for (const w of WIDTHS) {
    const root = n => css(':root', w)[`--type-${n}`];
    assert.equal(root('status'), w <= 440 ? '13px' : '15px', `status words at ${w}`);
    assert.equal(size('.data-value', w), '17px', `every value on a card, the gate included, at ${w}`);
    assert.equal(root('callsign'), w <= 350 ? '20px' : '28px', `callsign at ${w}`);
    assert.equal(root('apt'), w <= 350 ? '15px' : '17px', `Descent airport code at ${w}`);
    for (const sel of ['.notam-raw-text', '#ofpAlertsBody .notes-sub-body']) assert.equal(size(sel, w), '15px', `${sel} at ${w}`);
  }
});

// ══ Criterion 5, part 2: Fuel & Weight ════════════════════════════════════════
function preflight(o) {
  const app = loadApp();
  Object.assign(app.S, { weightUnit: 'KGS', origIcao: 'XXXO', destIcao: 'XXXD', outZ: '1000', blockFuel: '100.0', blockFuelRaw: 100000, minfFuel: '90.0',
    minfFuelRaw: 90000, destRemf: '10.0', destRemfRaw: 10000, taxiFuelRaw: 1000, zfwActual: 200000, zfwOFP: 200000, zfwLimit: 210000,
    togwActual: 299000, togwLimit: 310000, ldgwLimit: 220000, zfwIncrFactor: 0, addlFfAdj: null }, o);
  return app.renderPreflightPhase();
}
test('S2c (Sketch 19; rule 6): Fuel & Weight: two columns with a line between, one column up to 374 px; no value is cut or takes a smaller size; ballast is in its own row', () => {
  const card = '.fw-grid', label = '.fw-grid .data-label', value = '.fw-grid .data-value';
  each(375, 1180, w => assert.equal(css(card, w)['grid-template-columns'], '1fr 1fr', `${w}: two columns`));
  each(320, 374, w => {
    assert.equal(css(card, w)['grid-template-columns'], '1fr', `${w}: one column`);
    assert.ok(/^none/.test(css('.fw-grid > div + div', w)['border-left']) && css('.fw-grid > div + div', w)['border-top'], `${w}: the line lies between them`);
  });
  each(320, 1180, w => {
    // the sizes of every card, with ballast too: nothing of this card's own, and nothing that hides or shortens a value
    assert.deepEqual([size('.data-label', w), size('.data-value', w), css(label, w)['font-size'], css(value, w)['font-size']], ['17px', '17px', undefined, undefined], `${w}`);
    for (const s of ['.data-row', '.data-label', '.data-value', '.fw-grid .data-row', label, value, '.fw-ballast', '.fw-grid > div'])
      assert.ok(!Object.keys(css(s, w)).some(p => /^(overflow|text-overflow|max-width|max-height)$/.test(p)), `${s} at ${w}: nothing cuts it`);
    // a number in a box and one without keep one line: the box reaches as far to the right as the space the others leave
    assert.equal(sides(value, w)[1], css('.fw-grid .field-editable', w)['margin-right'].slice(1), `${w}: numbers under each other`);
  });
  const withB = preflight({ ballastFuel: 12888 }), without = preflight({});
  const row = withB.match(/<div class="data-row fw-ballast">([\s\S]*?)<\/div>/);
  assert.ok(row && /BALLAST/.test(row[1]) && /12[.,]?888/.test(row[1]), 'BALLAST and its value in one row');
  assert.ok(withB.includes('<div class="fw-grid">') && without.includes('<div class="fw-grid">'), 'the same card with and without');
  assert.ok(!/ballast/i.test(without), 'negative: no ballast, no row');
});

// ══ Criterion 4 (rule 6): MINF ADJ and CHECK BLOCK FUEL ═══════════════════════
test('S2b PR 2 criterion 4: a ZFW above the OFP shows MINF ADJ with its value; CHECK BLOCK FUEL only when the adjusted MIN is above Block', () => {
  const adj = h => (h.match(/MINF ADJ<\/span>\s*<span[^>]*>([^<]*)</) || [, null])[1], check = h => h.includes('CHECK BLOCK FUEL');
  const up = { zfwOFP: 198000, zfwIncrFactor: 300 };   // 2000 over the OFP's ZFW, 300 per 1000: MIN + 600
  const ok = preflight(up);
  assert.equal(adj(ok), '+0.6'); assert.equal(check(ok), false, 'negative: Block 100.0 is above MIN 90.0 + 0.6');
  const at = preflight({ ...up, minfFuel: '99.4', minfFuelRaw: 99400 });
  assert.equal(adj(at), '+0.6'); assert.equal(check(at), false, 'negative: adjusted MIN equal to Block');
  const over = preflight({ ...up, minfFuel: '99.9', minfFuelRaw: 99900 });
  assert.equal(adj(over), '+0.6'); assert.equal(check(over), true, 'positive: above Block');
  for (const [name, o] of [['same ZFW', {}], ['lower ZFW', { zfwOFP: 202000, zfwIncrFactor: 300 }]])
    assert.deepEqual([adj(preflight(o)), check(preflight(o))], [null, false], `negative: ${name}, no row`);
});

// ══ Criteria 5 and 8, part 3: the airport card ════════════════════════════════
// S2c PR 3 (Sketch 20): up to 374 px the header alone has 10 px, so that its arrow stays whole (S2-F28); the lines below it keep 12
test('S2b PR 2 criterion 8, S2c: every section of the airport card has the same side padding: 16 px, 12 px up to 440; the header 10 px up to 374', () => {
  for (const w of WIDTHS) {
    const want = w <= 440 ? ['12px', '12px'] : ['16px', '16px'];
    assert.deepEqual(sides('.apt-card-header', w), w <= 374 ? ['10px', '10px'] : want, `header at ${w}`);
    assert.deepEqual(sides('.apt-inputs', w), ['16px', '16px'], `paste boxes at ${w}`);
    assert.deepEqual(sides('.apt-curfew-row', w), want, `curfew at ${w}`);
    assert.deepEqual(sides('.apt-ops-note', w), want, `Company Remarks at ${w}`);
    assert.deepEqual(w <= 440 ? sides('.apt-card .apt-issues-list', w) : sides('.apt-issues-list', w), want, `RWY rows at ${w}`);
  }
  assert.deepEqual(sides('.apt-issues-list', 320), sides('.apt-issues-list', 820), 'negative: the list outside the airport card keeps its padding');
});

// S2c PR 3: stacked up to 610 px instead of 560: with the larger header the longest real words need 607 px on one line
test('S2b PR 2 part 3, S2c (rule 6): up to 610 px the airport words stand under the code, the badges are stacked, and the times stay together', () => {
  each(320, 610, w => {
    assert.equal(css('.apt-cause-row', w)['flex-direction'], 'column', `${w}`);
    assert.equal(css('.apt-cause-row > span > span:first-child', w).display, 'none', 'no leading dot on its own line');
    assert.deepEqual([css('.apt-stack', w).display, css('.apt-stack', w)['flex-direction'], css('.apt-stack', w)['flex-shrink']], ['flex', 'column', '0']);
  });
  each(611, 1180, w => {
    assert.equal(css('.apt-cause-row', w)['flex-direction'], undefined, `${w}: beside the code`);
    assert.equal(css('.apt-stack', w).display, 'contents', `${w}: the badges side by side`);
  });
  each(320, 440, w => {
    assert.equal(css('.apt-wx-window', w)['white-space'], 'normal'); assert.deepEqual(sides('.apt-badge', w), w <= 374 ? ['6px', '6px'] : ['8px', '8px']);
    assert.equal(css('.cat-restr-row', w)['flex-wrap'], 'nowrap', 'the restriction wraps beside its label');
  });
  for (const w of WIDTHS) assert.equal(css('.apt-wx-window span', w)['white-space'], 'nowrap', 'the time window never breaks inside');
});

test('S2-F28 (rule 6): up to 374 px the header gives way in an order that keeps the arrow on the card: the window after EVAL, then the role, last CURFEW under WX; NEGATIVE: wider, no such rule', () => {
  each(320, 374, w => {
    assert.equal(css('.apt-card-header', w).gap, '5px', `${w}`);
    assert.equal(css('.apt-card-titles', w).flex, '1 1 auto'); assert.equal(css('.apt-eta-block', w)['flex-shrink'], '99999');
    assert.deepEqual([css('.apt-cause-row > span', w).display, css('.apt-cause-row > span', w)['flex-wrap'], css('.apt-cause-row > span', w)['white-space']], ['flex', 'wrap', 'nowrap'], 'between the words, never inside one');
  });
  // the curfew time, to be read on one line: 13 px and no space of its own on the right
  each(320, 374, w => assert.deepEqual([size('.apt-curfew-label', w), size('.apt-curfew-delta', w), css('.apt-curfew-delta', w)['padding-right']], ['13px', '13px', '0'], `${w}`));
  each(375, 1180, w => assert.deepEqual([size('.apt-curfew-label', w), size('.apt-curfew-delta', w)], ['15px', '15px'], `${w}`));
  each(375, 1180, w => assert.deepEqual([css('.apt-card-titles', w).flex, css('.apt-eta-block', w)['flex-shrink'], css('.apt-cause-row > span', w)['flex-wrap']], ['1', undefined, undefined], `${w}`));
  for (const w of WIDTHS) assert.equal(css('.apt-eta-tag', w)['white-space'], 'nowrap', 'ETA and its time stay together');
});

// ══ Sprint 2c PR 3: the two lists, and Alternates (Sketch 25) ═══════════════════
test('S2c PR 3: the airport and alternates lists have the page\'s margins inside the safe areas, left, right and bottom; NEGATIVE: no style of their own in the markup', () => {
  for (const id of ['airportGrid', 'altRouteGrid']) {
    for (const w of WIDTHS) assert.equal(css(`#${id}`, w).padding.replace(/\s+/g, ' '), 'var(--sp4) calc(var(--sar) + var(--gut)) calc(var(--sab) + var(--sp10)) calc(var(--sal) + var(--gut))', `${id} at ${w}`);
    assert.ok(HTML.includes(`<div class="scroll-view" id="${id}">`), id);
  }
});

test('S2c PR 3 (Sketch 25): an ETP row: coordinates 17 px, 15 up to 374; its copy button 44 px; the route keeps the typewriter font; NEGATIVE: the DDG copy buttons of the Briefing tab keep their size', () => {
  each(320, 1180, w => {
    assert.equal(size('.etp-point-coord', w), w <= 374 ? '15px' : '17px', `${w}`);
    const b = css('.etp-point-row .etp-copy-btn', w);
    assert.deepEqual([px(b.width, w), px(b.height, w), b.color], ['44px', '44px', 'var(--tint)']);
    assert.deepEqual([css('.etp-copy-btn', w).width, css('.etp-copy-btn', w).height, css('.etp-copy-btn', w).color], ['36px', '36px', 'var(--label3)']);
    assert.equal(css('.altroute-ta', w)['font-family'], 'var(--font-mono)');
    assert.deepEqual([css('.etp-point-coord', w)['font-family'], css('.altroute-mora', w)['font-family']], [undefined, undefined]);
  });
});

// ══ Criteria 5 and 7, part 4: the flight header and the top bars ══════════════
test('S2b PR 2 part 4, S2c (Sketch 19): the flight header has the page\'s margins and the safe areas; its narrow layout up to 600 px, two rows of three from 601', () => {
  const pad = css('.briefing-sticky-header', 820).padding;
  assert.equal(pad, 'var(--sp1) calc(var(--sar) + var(--gut)) 0 calc(var(--sal) + var(--gut))');
  each(320, 600, w => assert.equal(css(':root', w)['--gut'], w <= 550 ? '12px' : '16px'));
  each(601, 1180, w => assert.equal(css(':root', w)['--gut'], w <= 759 ? '16px' : w < 1048 ? '24px' : 'max(24px, calc((100vw - var(--sal) - var(--sar) - 1000px) / 2))', `${w}`));
  assert.ok(!RULES.some(r => r.decl.some(([, v]) => /calc\([^;]*\)[+]|calc\([^;]*[+]var/.test(v))), 'no calc() without spaces round its +: the browser drops the whole line');
  each(320, 600, w => {
    assert.deepEqual([css('.hdr-wide', w).display, css('.hdr-narrow', w).display], ['none', 'inline'], `${w}: REV, OFP REV`);
    assert.equal(css('.flt-hero-row', w).display, 'block', 'the callsign alone on its line');
    const s = css('.flt-rev-stack', w);
    assert.deepEqual([s['flex-direction'], s['justify-content'], s['justify-self']], ['row', 'center', 'stretch'], 'revision and pill centred');
    assert.deepEqual([css('.flt-header-row', w).display, css('.flt-header-row', w)['align-items']], ['grid', 'baseline']);
    assert.deepEqual([css('.flt-header-left', w).display, css('.etops-date-stack', w).display], ['contents', 'contents']);
    const spec = '.etops-date-stack .etops-hdr-inline', at = sel => css(sel, w)['grid-area'];
    assert.deepEqual([at('.flt-id-row'), at(spec), at('.flt-date-row'), at(`${spec} + .etops-hdr-inline`)], ['1 / 1', '1 / 2', '2 / 1', '2 / 2'], 'Flight ID with ETOPS, date with ENTRY');
    for (const s of ['.flt-id', '.flt-date', spec]) assert.equal(css(s, w)['line-height'], '22px');
    assert.equal(css('.flt-rev-pill::after', w).position, 'absolute', 'the tap area is larger than the pill');
    assert.equal(css('.time-row .pb-share-btn', w).position, undefined, 'the share button stays in the OUT / IN row');
  });
  each(601, 1180, w => {
    assert.deepEqual([css('.hdr-wide', w).display, css('.hdr-narrow', w).display], [undefined, 'none'], `${w}: REVISION, Revised OFP`);
    const at = sel => css(sel, w)['grid-area'];
    assert.equal(css('#briefingStickyHeader', w).display, 'grid');
    assert.deepEqual(['.flt-header-left', '.flt-callsign-hero', '.flt-rev-stack', '.time-row', '.etops-date-stack', '.phase-tabs'].map(at),
      ['1 / 1 / 3 / 2', '1 / 2', '1 / 3', '2 / 2', '2 / 3', '3 / 1 / 4 / 4'], `${w}: Flight ID over date; callsign over OUT / IN; revision over ETOPS; the tabs under them`);
  });
  // the share button from 760 px: beside the callsign, its place from the page's left margin with the safe area; the Flight ID ends before it
  each(760, 1180, w => {
    assert.equal(css(':root', w)['--share-at'], 'calc((100vw - var(--sal) - var(--sar)) / 2 - var(--gut) - 206px)', `${w}`);
    const b = css('.time-row .pb-share-btn', w);
    assert.deepEqual([b.position, b.top, b.left, b.right], ['absolute', '26px', 'calc(var(--sal) + var(--gut) + var(--share-at))', undefined]);
    assert.equal(css('.flt-header-left', w)['max-width'], 'calc(var(--share-at) - 2px)');
    assert.equal(css('.time-row', w).position, undefined, 'the header places it');
  });
});

test('S2-F35: from 601 to 759 px the share button hangs on the left edge of the callsign and OUT / IN, with 4 px or more to them and to the Flight ID, whatever their widths; NEGATIVE: no fixed place', () => {
  const px = v => { assert.match(v, /^\d+px$/); return parseInt(v, 10); };
  each(601, 759, w => {
    const root = css(':root', w), b = css('.time-row .pb-share-btn', w), left = css('.flt-header-left', w);
    // to the callsign and OUT / IN: the gap, never under 4 px
    const m = /^clamp\((\d+)px, calc\((\d+)px \+ \(100vw - var\(--sal\) - var\(--sar\) - 601px\) \/ 8\), (\d+)px\)$/.exec(root['--share-gap']);
    assert.ok(m && +m[1] >= 4 && +m[2] >= 4 && +m[3] >= +m[1], `${w}: ${root['--share-gap']}`);
    assert.deepEqual([css('.time-row', w).position, b.position, b.right, b.left], ['relative', 'absolute', 'calc(100% + var(--share-gap))', undefined], `${w}: from their left edge, no fixed place`);
    assert.equal(root['--share-at'], undefined);
    assert.equal(left['max-width'], undefined);
    // to the Flight ID: its padding and the space between the columns hold the button (44 px), the gap and 4 px
    const pad = /^calc\((\d+)px \+ var\(--share-gap\)\)$/.exec(left['padding-right']);
    assert.ok(pad, left['padding-right']);
    assert.equal(css('#briefingStickyHeader', w)['column-gap'], 'var(--sp3)');
    assert.ok(+pad[1] + px(css(':root', w)['--sp3']) - 44 >= 4, `${w}: 4 px to the Flight ID`);
    // the Flight ID's column is never narrower than the Flight ID with that padding: the callsign moves instead
    assert.equal(css('#briefingStickyHeader', w)['grid-template-columns'], '1fr auto minmax(0, 1fr)');
    assert.equal(css('.flt-no-callsign ~ .time-row .pb-share-btn', w).top, 'calc(50% - 22px)', 'without a callsign: inside the OUT / IN row, never above the header');
  });
  // the tap area: 44 px
  assert.deepEqual([css('.icon-btn', 601).width, css('.icon-btn', 601).height, css(':root', 601)['--touch']], ['var(--touch)', 'var(--touch)', '44px']);
});

test('S2b PR 2 part 4c, D-TBD-2b-8 points 1 to 3: the two-row top bar up to 520 px on the flight, 560 on the flight list, 400 elsewhere, and where each button stands', () => {
  const at = (sel, w) => css(sel, w)['grid-area'], COLS = '1fr auto 1fr';
  for (const w of [320, 374, 375, 400, 401, 520, 521, 560, 561, 820]) {
    const flight = w <= 520, list = w <= 560, other = w <= 400;
    // 1. Flight: Flights left, gear in the middle column, FCIR/ASAP right
    assert.deepEqual([css('#flightNavBar', w).display, css('#flightNavBar', w)['grid-template-columns']], flight ? ['grid', COLS] : [undefined, undefined], `flight at ${w}`);
    assert.equal(css('#flightNavRight', w).display, flight ? 'contents' : 'flex');
    assert.deepEqual(['#flightNavBar .nav-brand-title', '#flightNavBar .nav-back', '#flightNavRight .icon-btn', '#flightNavRight .fcir-toggle-row'].map(s => at(s, w)),
      flight ? ['1 / 1 / auto / -1', '2 / 1', '2 / 2', '2 / 3'] : Array(4).fill(undefined), `flight at ${w}`);
    if (flight) assert.deepEqual([css('#flightNavBar .nav-back', w)['justify-self'], css('#flightNavRight .fcir-toggle-row', w)['justify-self']], ['start', 'end']);
    // 3. Flight list: Add New Flight in the middle column, gear right (its margin-left: auto)
    assert.deepEqual([css('#screen-flights .nav-secondary', w).display, css('#screen-flights .nav-secondary', w)['grid-template-columns']], list ? ['grid', COLS] : [undefined, undefined], `flight list at ${w}`);
    assert.deepEqual(['#screen-flights .nav-brand-title', '#screen-flights .flights-add-btn', '#screen-flights .nav-secondary .icon-btn'].map(s => at(s, w)),
      list ? ['1 / 1 / auto / -1', '2 / 2', '2 / 3'] : Array(3).fill(undefined), `flight list at ${w}`);
    assert.equal(css('#screen-flights .flights-add-btn', w)['margin-right'], list ? '0' : undefined);
    // 2. Import, Settings, Help: the back button alone, centred
    assert.deepEqual([css('.nav-secondary', w)['flex-wrap'], css('.nav-secondary .nav-back', w).margin], other ? ['wrap', '0 auto'] : [undefined, undefined], `other screens at ${w}`);
  }
  const bar = id => { const i = HTML.indexOf(`id="screen-${id}"`), j = HTML.indexOf('<div class="nav-bar', i); return HTML.slice(j, HTML.indexOf('<div class="scroll-view', j)); };
  for (const id of ['import', 'settings', 'help']) {
    assert.ok(bar(id).startsWith('<div class="nav-bar nav-secondary"'), id);
    assert.equal((bar(id).match(/<button/g) || []).length, 1, `${id}: the back button is the only one`);
  }
  assert.match(bar('flights'), /class="icon-btn"[^>]*style="margin-left:auto"/);
  assert.ok(HTML.includes('<div id="flightNavRight">'), 'no style of its own that would win over the rules');
});

test('S2b PR 2, D-TBD-2b-8 point 4: EWINS AUTH alone on the second row of a NOTES status row is centred, up to 440 px (S2c: the row grew); no break inside a word; wider, one row', () => {
  const last = '.notes-apt-row > :last-child', sep = '.notes-apt-row > .ewins-sep';
  each(320, 440, w => {
    // as wide as its content on one line: the auto margins are 0 and nothing moves; full width once it wraps
    assert.deepEqual([css('.notes-apt-row', w)['flex-wrap'], css('.notes-apt-row', w).width], ['wrap', 'fit-content'], `${w}`);
    assert.deepEqual([css(last, w)['margin-left'], css(last, w)['margin-right']], ['auto', 'auto']);
  });
  each(320, 350, w => {   // the dot takes no room (3 + 4 + 3 and the gap of 8, less 18), the 18 is given back to EWINS AUTH
    assert.equal(css(sep, w)['margin-right'], '-15px !important'); assert.deepEqual(sides(`${sep} + span`, w), ['18px', '18px']);
  });
  each(351, 1180, w => assert.deepEqual([css(sep, w), css(`${sep} + span`, w)], [{}, {}]));
  each(441, 1180, w => assert.deepEqual([css('.notes-apt-row', w), css(last, w)], [{}, {}], `${w}: one row`));
  each(320, 1180, w => assert.equal(css('.notes-apt-row > span', w)['white-space'], 'nowrap', `${w}: EWINS AUTH is never broken`));
});

test('S2b PR 2, D-TBD-2b-8 point 5: the filed track and TMI on a second row are centred, the arrow stays on the first', () => {
  const trk = '.nat-tm-head > span + span', title = '.nat-tm-head > span:first-child:not(:last-child)', arrow = '.nat-tm-header .nat-tm-chev';
  each(320, 560, w => {
    const h = css('.nat-tm-head', w);
    assert.deepEqual([h.display, h['flex-wrap'], h.gap, h['margin-right']], ['flex', 'wrap', '4px', '-13px'], `${w}`);
    assert.deepEqual([css(trk, w).margin, ...sides(trk, w)], ['0 auto !important', '13px', '13px']);
    assert.equal(css(title, w)['margin-right'], '-7px', 'on one row the track starts 10 px after the title, as before: 4 - 7 + 13');
    assert.equal(css(arrow, w)['align-self'], 'flex-start');
  });
  each(561, 1180, w => assert.deepEqual([css('.nat-tm-head', w).display, css(trk, w), css(arrow, w)], ['contents', {}, {}], `${w}: as before`));
  const app = loadApp();
  const card = o => app.sandbox.renderNatTrack({ trackType: 'NAT', tmi: '000/A', flightDir: 'WEST', assignedId: 'X', rawFallback: '', eastComments: '', westComments: '',
    blocks: [{ dir: 'WEST', tracks: [{ id: 'X', waypoints: ['AAAAA', '50N020W', 'BBBBB'], fl: 'FL340-400', mach: 'M.85', valid: '1130-1900' }] }], ...o }, []);   // SYNTHETIC
  const head = h => (h.match(/<span class="nat-tm-head"><span[^>]*>Track Message<\/span>(?:<span[^>]*>([^<]*)<\/span>)?<\/span><svg class="nat-tm-chev"/) || [, null])[1];
  assert.equal(head(card({})), 'NAT\u00a0X\u00a0\u2014\u00a0FILED\u00a0\u00b7\u00a0TMI\u00a0000/A', 'title and track together, the arrow after them');
  const none = card({ tmi: '', assignedId: '' });
  assert.ok(none.includes('Track Message</span></span><svg class="nat-tm-chev"'), 'negative: neither printed, only the title');
});

test('S2b PR 2, D-TBD-2b-8 points 6 and 7: the lines of DEST ALT / EN ROUTE ALT are centred on each other; its arrow is never squeezed (S2-F14)', () => {
  for (const w of WIDTHS) {
    assert.equal(css('.desc-apt-role', w)['text-align'], 'center', `${w}`);
    assert.equal(css('.desc-apt-role', w)['flex-shrink'], w <= 560 ? '1' : '0');
    assert.equal(css('.desc-apt-role svg', w)['flex-shrink'], '0');
  }
  assert.match(fs.readFileSync(path.join(SRC, 'render-descent.html'), 'utf8'), /class="desc-apt-role"[\s\S]{0,700}?<svg viewBox="0 0 24 24" width="14" height="14"/);
});

// D-TBD-2b-12 (S2b PR 3, S2-F21): 400 px instead of 374, and 6 px between times and length: in the iPad's Menlo the length ran out of its block at 375 px
test('S2b PR 2 and 3, D-TBD-2b-10 and -12: crew rest rows of a 3-pilot flight: up to 400 px the label on its own line above, from 401 px a 52 px label column; no break in the label (S2-F18, S2-F19)', () => {
  const row = '.rest-row', label = '.rest-row > :first-child';
  [...WIDTHS, 400, 401].forEach(w => {
    const r = css(row, w), l = css(label, w), narrow = w <= 400;
    assert.equal(r['grid-template-columns'], narrow ? '1fr auto' : '52px 1fr auto', `${w}`);
    assert.equal(r.gap, narrow ? '3px 6px' : 'var(--sp3)', `${w}`);
    assert.deepEqual([l['grid-column'], l['white-space']], [narrow ? '1 / -1' : undefined, 'nowrap'], `${w}`);
  });
  const app = loadApp();
  const h = app.sandbox.renderBlockList([1, 2, 3].map(n => ({ label: `Rest ${n}`, startZ: '1840', endZ: '2216', durationMins: 216 })), z => z, m => `${m} min`);   // SYNTHETIC
  const tags = h.match(/<div class="rest-row"[^>]*>/g) || [];
  assert.equal(tags.length, 3);
  for (const t of tags) assert.ok(!/grid-template-columns|gap:/.test(t), 'no style of its own that would win over the rules');
  assert.deepEqual([...h.matchAll(/<div class="rest-row"[^>]*><span[^>]*>([^<]*)<\/span>/g)].map(m => m[1]), ['Rest 1', 'Rest 2', 'Rest 3'], 'the label is the first in its row');
  const col = app.sandbox.renderBlockColumn('Halves', [{ label: 'Rest 1', startZ: '1840', endZ: '2216', durationMins: 216 }], z => z, m => `${m} min`);
  assert.ok(col.includes('Rest 1') && !col.includes('rest-row'), 'negative: the 4-pilot view does not use these rules');
});

test('S2b PR 2, D-TBD-2b-11: change list of a revised OFP: 13 px up to 470 px; S2c (Sketch 24): own columns up to 480 and up to 374 px, so that no flight ID, time or fuel is broken (S2-F20)', () => {
  each(320, 1180, w => {
    const g = css('.rev-grid', w);
    assert.equal(g['font-size'], w <= 470 ? '13px' : '15px', `${w}`);
    assert.deepEqual([g['grid-template-columns'], g['column-gap']],
      w <= 374 ? ['1fr minmax(min-content, 63px) 66px 56px', '4px'] : w <= 480 ? ['1fr minmax(min-content, 70px) 76px 66px', '4px'] : ['1.55fr 1fr 1fr 0.75fr', 'var(--sp2)'], `${w}`);
    assert.equal(css('.rev-head', w)['font-size'], 'var(--type-overline)', 'the headings keep their size');
  });
});
