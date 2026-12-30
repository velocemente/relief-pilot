'use strict';
/**
 * Sprint 2c PR 2 (the common look), acceptance criterion 4.
 *
 * Status shapes (rule 6): red an octagon, amber a triangle, green a round dot, no data a ring. Positive: each status draws
 * its own shape, on the airport card, in NOTES and in Descent. Negative: never another's, and a mark without a status
 * draws nothing. (The airport card after typing, also with EWINS: TC-198-015 and TC-198-016, card-refresh.test.js.)
 *
 * Then the parts whose markup changed: the value shows when it is there; without it no box and no row.
 *
 * All flights, airports (XXX_ and ZZQ_) and NOTAM numbers are SYNTHETIC. All times are UTC.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const vm     = require('vm');
const { loadApp } = require('../harness');

const HTML = fs.readFileSync(process.env.PB_INDEX_HTML || path.resolve(__dirname, '..', '..', 'index.html'), 'utf8');
const CSS  = HTML.slice(HTML.indexOf('<style>'), HTML.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, '');
const run  = (app, code) => vm.runInContext(code, app.sandbox);

// ══ The shapes, read from the style sheet ═════════════════════════════════════
// Every rule that draws a ::before of a status mark: { selector: declarations }.
const MARKS = {};
for (const [, sels, body] of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g))
  for (const sel of sels.split(',').map(s => s.trim()))
    if (/(apt-dot|notam-dot|apt-status-indicator)[^ ]*::/.test(sel)) (MARKS[sel] = MARKS[sel] || []).push(body);
const shapeOf = body => {
  const at = (body.match(/clip-path:\s*polygon\(([^)]*)\)/) || [])[1];
  if (at) return { 3: 'triangle', 8: 'octagon' }[at.split(',').length];
  if (!/border-radius:\s*50%/.test(body)) return 'square';
  return /background:/.test(body) ? 'round dot' : /border:\s*2px solid/.test(body) ? 'ring' : 'nothing';
};
const colourOf = body => (body.match(/(?:background|border):[^;]*var\((--[\w-]+)\)/) || [])[1];
const CARD = c => `.st-${c} > .apt-card-header .apt-status-indicator::before`;
const WANT = {
  '.apt-dot.red::before':    ['octagon', '--sys-red'],          '.notam-dot.r::before': ['octagon', '--sys-red'],          [CARD('r')]: ['octagon', '--sys-red'],
  '.apt-dot.yellow::before': ['triangle', '--sys-yellow-mark'], '.notam-dot.y::before': ['triangle', '--sys-yellow-mark'], [CARD('y')]: ['triangle', '--sys-yellow-mark'],
  '.apt-dot.green::before':  ['round dot', '--sys-green'],      '.notam-dot.g::before': ['round dot', '--sys-green'],      [CARD('g')]: ['round dot', '--sys-green'],
  [CARD('u')]: ['ring', '--label3'],
  '.notam-dot.b::before': ['round dot', '--tint'],              // Company Remarks: not a status
};
test('S2c criterion 4: each status has its own shape and colour; NEGATIVE: one rule each, and a mark with no status class draws nothing', () => {
  assert.deepEqual(Object.keys(MARKS).sort(), Object.keys(WANT).sort(), 'no other rule draws a mark');
  for (const [sel, want] of Object.entries(WANT)) {
    assert.equal(MARKS[sel].length, 1, `${sel}: one rule`);
    assert.deepEqual([shapeOf(MARKS[sel][0]), colourOf(MARKS[sel][0])], want, sel);
  }
  // The element itself has no ground: without a status class there is no mark, not a green one.
  const base = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, s]) => s.split(',').some(x => /(apt-dot|notam-dot|apt-status-indicator)$/.test(x.trim())));
  assert.ok(base.length >= 1);
  base.forEach(([, s, b]) => assert.ok(!/background|border/.test(b), `no ground: ${s.trim()}`));
});

// ══ The marks drawn ═══════════════════════════════════════════════════════════
// One airport, DEST XXXD, ETA 1500Z, in a given state.
const TAF = v => `TAF XXXD 081100Z 0812/0918 27010KT ${v}`;
const CLSD = '- XXXD A0001/26 08MAR0000-10MAR2359\nRWY 09L/27R CLSD\n';
const FINE = TAF('9999 SCT040');
const STATES = [
  ['clear', { weather: FINE }, 'green'],
  ['weather, amber', { weather: TAF('4SM BKN015') }, 'yellow'],
  ['weather, red', { weather: TAF('1/2SM FG OVC002') }, 'red'],
  ['NOTAM, red', { weather: FINE, notams: CLSD }, 'red'],
  ['curfew, amber', { weather: FINE, curfew: 'CURFEW 1645Z-1800Z' }, 'yellow'],
  ['curfew, red', { weather: FINE, curfew: 'CURFEW 1530Z-1700Z' }, 'red'],
];
function flight(data) {
  const app = loadApp();
  Object.assign(app.S, { origIcao: 'XXXO', destIcao: 'XXXD', descentAirport: 'XXXD', outZ: '1000', etaDest: '1500', destEtaOffsetMins: 300, altData: [], date: '08 MAR 26' });
  run(app, 'window._flightDateISO = "2026-03-08"');
  run(app, 'airportData').XXXD = Object.assign({ notams: '', weather: '', opsNotes: null }, data);
  return app;
}
const dots = h => [...h.matchAll(/<span class="apt-dot ([^"]*)"([^>]*)><\/span>/g)].map(m => [m[1], m[2]]);
test('S2c criterion 4: Descent and NOTES draw the shape of the airport\'s status, and no other', () => {
  for (const [what, data, want] of STATES) {
    const app = flight(data);
    assert.deepEqual(dots(run(app, 'renderDescentAirportSummary()')), [[want, '']], `Descent, ${what}`);
    const notes = run(app, 'renderNotesSection()');
    const line = notes.split('<div class="apt-status-row notes-apt-row">').slice(1).find(l => l.includes('>XXXD<'));
    assert.ok(line, `NOTES, ${what}: the airport has its line`);
    assert.deepEqual(dots(line.slice(0, line.indexOf('</div>'))), [[want, '']], `NOTES, ${what}`);
  }
});

// The airport card as first drawn: { classes, html }.
function card(app) {
  let c = null;
  const grid = { querySelectorAll: () => [], appendChild: x => { if (x.id === 'apc-XXXD') c = x; } };
  app.sandbox.document = new Proxy(app.sandbox.document, {
    get: (t, p) => (p === 'getElementById' ? id => (id === 'airportGrid' ? grid : t.getElementById(id)) : p === 'createElement' ? () => ({}) : t[p]),
  });
  run(app, 'buildAirportCards()');
  return { classes: c.className.split(' '), html: c.innerHTML };
}
// TC-199-139 (F-157, D-TBD-2c-11): the card counts the curfew as NOTES does, so the two curfew states are in.
test('S2c criterion 4: the airport card as first drawn: the shape of its status badge and no other, no data, curfew and EWINS included', () => {
  const C = { green: ['st-g', 'CLEAR'], yellow: ['st-y', 'REVIEW'], red: ['st-r', 'ALERT'], unknown: ['st-u', 'NO DATA'] };
  const cases = [...STATES, ['no data', {}, 'unknown'],
    ['EWINS, clear', { weather: TAF('1/2SM FG OVC002'), ewinsWeather: FINE, ewinsWindow: '' }, 'green'],
    ['EWINS, NOTAM red', { weather: FINE, ewinsWeather: FINE, ewinsWindow: '', notams: CLSD }, 'red']];
  for (const [what, data, want] of cases) {
    const { classes, html } = card(flight(data));
    const badges = [...html.matchAll(/<(?:div|span) class="apt-badge ?(\w?)"[^>]*>([^<]*)</g)].map(m => m[2].trim());
    assert.equal(badges[badges.length - 1], C[want][1], `${what}: premise: the status badge`);
    assert.equal(badges.length, /EWINS/.test(what) ? 2 : 1, `${what}: premise: the badges`);
    assert.deepEqual(classes.filter(c => /^st-/.test(c)), [C[want][0]], what);
    assert.equal(html.split('<div class="apt-status-indicator"></div>').length, 2, `${what}: one mark, no colour written on it`);
  }
});

// ══ The curfew row of the airport card (Sprint 2c PR 3, D-TBD-2c-9) ════════════
// ETA 1500Z. The row's [word, its colour, time, its colour]; null: no row.
const curfewRow = data => {
  const h = card(flight(data)).html;
  if (!h.includes('apt-curfew-row')) { assert.ok(!/CURFEW|apt-curfew|to window/.test(h), 'no part of a row'); return null; }
  const at = c => { const m = h.match(new RegExp(`<span class="${c}" style="color:([^";]*)">([^<]*)</span>`)); assert.ok(m, c); return [m[2], m[1]]; };
  return [...at('apt-curfew-label'), ...at('apt-curfew-delta')];
};
const RED = 'var(--sys-red)', AMBER = 'var(--sys-yellow)', GREEN = 'var(--sys-green)';
test('D-TBD-2c-9 (rule 6): the curfew time has the colour of the word CURFEW: red, amber, green and ETA INSIDE CURFEW; NEGATIVE: no curfew, no row', () => {
  for (const [curfew, want] of [
    ['CURFEW 1530Z-1700Z', ['CURFEW', RED, '30 min to window', RED]],
    ['CURFEW 1630Z-1700Z', ['CURFEW', RED, '1 hr 30 min to window', RED]],
    ['CURFEW 1631Z-1700Z', ['CURFEW', AMBER, '1 hr 31 min to window', AMBER]],
    ['CURFEW 1700Z-1800Z', ['CURFEW', AMBER, '2 hr to window', AMBER]],
    ['CURFEW 1701Z-1800Z', ['CURFEW \u2713', GREEN, '2 hr 1 min to window', GREEN]],
    ['CURFEW 1400Z-1600Z', ['CURFEW', RED, 'ETA INSIDE CURFEW', RED]],
  ]) assert.deepEqual(curfewRow({ weather: FINE, curfew }), want, curfew);
  for (const d of [{ weather: FINE }, { weather: FINE, curfew: '' }, {}, { weather: TAF('1/2SM FG OVC002'), notams: CLSD }]) assert.equal(curfewRow(d), null);
});
test('D-TBD-2c-9: the curfew time is bold at every width; NEGATIVE: the style sheet gives it no colour of its own', () => {
  const rules = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, s]) => s.includes('.apt-curfew-delta')).map(m => m[2]);
  assert.ok(rules.length >= 1);
  assert.deepEqual(rules.flatMap(b => [...b.matchAll(/font-weight:\s*(\d+)/g)].map(m => m[1])), ['700']);
  for (const [, sels, body] of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (/apt-curfew-(?:delta|row|label)/.test(sels)) assert.ok(!/(?:^|[;\s])color:/.test(body), sels.trim());
});
test('S2c (Sketch 20): NO DATA: a ring of its own round the badge, and the line under it grey; NEGATIVE: no other status', () => {
  const rule = sel => { const m = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, s]) => s.trim() === sel); assert.equal(m.length, 1, sel); return m[0][2]; };
  assert.match(rule('.apt-badge.u'), /background: var\(--well\);\s*color: var\(--label2\);\s*box-shadow: inset 0 0 0 1px var\(--edge\);/);
  assert.match(rule('.apt-card.st-u .apt-issue.g'), /background: var\(--well\); color: var\(--label2\);/);
  for (const c of ['g', 'y', 'r']) { assert.ok(!/box-shadow/.test(rule(`.apt-badge.${c}`))); assert.ok(!CSS.includes(`.st-${c} .apt-issue`)); }
});

// ══ Enroute ═══════════════════════════════════════════════════════════════════
const enroute = o => {
  const app = loadApp();
  Object.assign(app.S, { origIcao: 'XXXO', destIcao: 'XXXD', outZ: '1000', etaDest: '1500', taxiMins: 20 }, o);
  return app.renderEnroutePhase();
};
test('S2c (Sketch 22): the OFF row says what its time comes from; NEGATIVE: with an OFF time of the crew no tag and no empty box', () => {
  const tags = h => [...h.matchAll(/<span class="basis-tag">([^<]*)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(tags(enroute({})), ['OUT+20m']);
  assert.deepEqual(tags(enroute({ taxiMins: null })), ['OUT']);
  assert.deepEqual(tags(enroute({ offZ: '1025' })), []);
});

test('S2-F30: the filed track starts open with its arrow open; NEGATIVE: a track that starts closed keeps the closed arrow; a waypoint is never broken', () => {
  const app = loadApp();
  const nt = { trackType: 'NAT', tmi: '307', flightDir: 'WEST', assignedId: 'B', rawFallback: '', eastComments: '', westComments: '',
    blocks: [{ dir: 'WEST', tracks: ['A', 'B'].map(id => ({ id, waypoints: [id.repeat(5), '52/20'], fl: '', mach: '', valid: '', assigned: id === 'B' })) }] };
  const h = app.sandbox.renderNatTrack(nt, []);
  const rows = h.split('<div class="notam-group">').filter(r => /AAAAA|BBBBB/.test(r));
  assert.equal(rows.length, 2);
  for (const r of rows) {
    const filed = /BBBBB/.test(r), body = r.match(/<div (?:id="[^"]*" )?class="notam-group-body"([^>]*)>/);
    assert.equal(!/hidden/.test(body[1]), filed, 'premise: only the filed track is open');
    assert.equal(/<svg style="transform:rotate\(90deg\);/.test(r), filed, 'the arrow says the same');
  }
  assert.match(CSS, /\.nat-route > span:not\(\.nat-arrow\) \{ white-space: nowrap; \}/);
  assert.match(rows[0], /<div class="nat-route">/);
});

// ══ Descent ═══════════════════════════════════════════════════════════════════
const descent = o => { const app = flight({ weather: FINE }); Object.assign(app.S, o); return run(app, 'renderDescentAirportSummary()'); };
const cat = h => h.split('<div class="desc-cat">').slice(1).map(b => [...b.matchAll(/<span class="desc-cat-label"[^>]*>([^<]*)<\/span><span[^>]*>([^<]*)<\/span>/g)].map(m => [m[1], m[2]]));
test('S2c (Sketch 23; rule 6): CAT II/III: every approach and restriction of the airport, label and value; NEGATIVE: none of its own, no box and no line', () => {
  const rwys = '15L/15R/16L/16R/33L/33R/34L/34R', limit = 'SYNTHETIC LIMIT RUNWAY 09L ONLY UNTIL 1800Z & <NOT> AFTER';
  assert.deepEqual(cat(descent({ catIiIiiApproaches: { XXXD: [{ cat: 'II', rwys: '09L' }, { cat: 'III', rwys }] },
    catIiIiiRestrictions: [{ airport: 'XXXD', category: 'II/III', text: limit }] })),
    [[['CAT II', '09L'], ['CAT III', rwys]], [['CAT II/III', limit.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')]]]);
  for (const o of [{}, { catIiIiiApproaches: { XXXA: [{ cat: 'II', rwys: '09L' }] }, catIiIiiRestrictions: [{ airport: 'XXXA', category: 'III', text: 'SYNTHETIC LIMIT' }] }])
    assert.ok(!/desc-cat|CAT I/.test(descent(o)), 'nothing drawn');
});

test('S2-F4 (rule 6): NOTAM, WX and CURFEW together: up to 374 px the airport role stands under them, so CURFEW is whole; NEGATIVE: with fewer words the row stays as it is', () => {
  const row = data => run(flight(data), 'renderDescentAirportSummary()').match(/<div class="apt-status-row ([^"]*)">([\s\S]*?)<\/div>/);
  const three = row({ weather: TAF('1/2SM FG OVC002'), notams: CLSD, curfew: 'CURFEW 1530Z-1700Z' });
  assert.equal(three[1], 'desc-apt-row three-words');
  assert.deepEqual([...three[2].matchAll(/>(NOTAM|WX|CURFEW)</g)].map(m => m[1]), ['NOTAM', 'WX', 'CURFEW']);
  assert.equal(row({ weather: FINE, notams: CLSD, curfew: 'CURFEW 1530Z-1700Z' })[1], 'desc-apt-row');
  assert.equal(row({ weather: FINE })[1], 'desc-apt-row');
  const narrow = CSS.match(/@media \(max-width: 374px\) \{[^@]*\.desc-apt-row\.three-words \{ flex-wrap: wrap;[^@]*\.three-words > \.desc-apt-role \{ flex: 1 0 100%;/);
  assert.ok(narrow, 'the role takes the second line');
});

test('S2c (rule 6): in NOTES the two times of a curfew stay on one line; text of the OFP is still escaped; NEGATIVE: a number that is no time range is left alone', () => {
  const nb = t => run(loadApp(), `_nbTimes(esc(${JSON.stringify(t)}))`);
  assert.equal(nb('MON 2100-0500 UTC <b>'), 'MON <span class="nb">2100-0500</span> UTC &lt;b&gt;');
  assert.equal(nb('1810Z–1825Z'), '<span class="nb">1810Z–1825Z</span>');
  assert.equal(nb('1810Z – 1825Z'), '<span class="nb">1810Z – 1825Z</span>', 'S2-F36: also with spaces around the dash');
  for (const t of ['TEL 555-12345-6', 'UTC+1', '2100', 'A-B']) assert.equal(nb(t).replace(/<[^>]*>/g, ''), t, 'the words stay');
  assert.equal(nb('NOT BEFORE 1627Z'), 'NOT BEFORE 1627Z');
  assert.match(CSS, /\.nb \{ white-space: nowrap; \}/);
  const app = flight({ weather: FINE, curfew: 'CURFEW 1530Z-1700Z' });
  assert.match(run(app, 'renderNotesSection()'), /<span class="curfew-hours">[^\n]*<span class="nb">1530Z-1700Z<\/span>/);
  assert.ok(!/curfew-hours/.test(run(flight({ weather: FINE }), 'renderNotesSection()')), 'NEGATIVE: no curfew, no row');
});

test('S2c (rule 6): in the change list the old and the new slot time each stay on one line; NEGATIVE: an added slot has no old time, a single time gets no mark', () => {
  const list = r => run(loadApp(), `renderRevisionChanges(${JSON.stringify({ status: 'changes', rows: [{ group: 'Times', field: 'slotTime', ...r }] })}, 'KGS')`);
  const both = list({ code: 'changed', old: '1740Z–1755Z', new: '1810Z–1825Z' });
  assert.ok(both.includes('<span><span class="nb">1740Z–1755Z</span></span><span class="rev-new rev-wide"><span class="nb">1810Z–1825Z</span></span>'), both);
  assert.ok(list({ code: 'added', old: '', new: '1810Z–1825Z' }).includes('<span>—</span><span class="rev-new rev-wide">Added · <span class="nb">1810Z–1825Z</span></span>'));
  assert.ok(list({ code: 'changed', old: '1740Z – 1755Z', new: '1810Z – 1825Z' }).includes('<span><span class="nb">1740Z – 1755Z</span></span><span class="rev-new rev-wide"><span class="nb">1810Z – 1825Z</span></span>'), 'S2-F36: with spaces');
  assert.ok(!list({ code: 'changed', old: 'NOT BEFORE 1627Z', new: 'NOT BEFORE 1700Z' }).includes('class="nb"'));
});
