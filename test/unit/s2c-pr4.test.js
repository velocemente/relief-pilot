'use strict';
/**
 * Sprint 2c PR 4: Flights, Import, Settings, Help and the short message.
 *
 * Part 1: in Help the five lines with coloured balls draw the status shapes of the airport card (red octagon,
 *         amber triangle, green dot); the words beside them stay.
 * Part 2: the short message (S2-F29, F-125) stands 24 px above the bottom, inside the safe area, on a solid ground in its
 *         colour; S2-F42: every call of showToast gives the type first, so each message shows its own text in its colour.
 * Part 3: S2-F39 (rule 6, airport NOTAM): a row label too long for its line goes on to the next line, in every row with
 *         that class (airport cards, Company Remarks, NOTES, Enroute); a label that fits keeps its lines. Measured in a
 *         browser on the 56 packages for the PR; here the rule itself, so that the test fails if it is taken out.
 * S2-F44 (S2-Q9 A, rule 6): in a NOTAM row label a long list goes on to the next line only after a comma or slash, so a
 *         taxiway name is never split; esc() comes first, the label's text stays the same, overflow-wrap stays the fallback.
 *
 * The rules are read from the built index.html. All texts are the app's own; airports (XXX_), NOTAM
 * numbers and taxiway names are SYNTHETIC. All times are UTC.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const vm     = require('vm');
const { loadApp } = require('../harness');

const HTML = fs.readFileSync(process.env.PB_INDEX_HTML || path.resolve(__dirname, '..', '..', 'index.html'), 'utf8');
const CSS  = HTML.slice(HTML.indexOf('<style>'), HTML.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, '');
// Every rule for exactly this selector, in file order, folded: the later declaration wins.
function rule(sel) {
  const o = {};
  for (const [, sels, body] of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!sels.split(',').map(s => s.trim().replace(/\s+/g, ' ')).includes(sel)) continue;
    for (const d of body.split(';').map(x => x.trim()).filter(Boolean)) { const p = d.slice(0, d.indexOf(':')).trim(); delete o[p]; o[p] = d.slice(d.indexOf(':') + 1).trim(); }
  }
  return o;
}
const HELP = HTML.slice(HTML.indexOf('<div class="screen" id="screen-help">'), HTML.indexOf('<!-- FCIR/ASAP -->'));

// ══ Part 1: the shapes in Help ════════════════════════════════════════════════
test('S2c PR 4 part 1: the five Help lines draw the shapes of the airport card beside the same words; NEGATIVE: no ball is left', () => {
  const lines = [...HELP.matchAll(/<p [^>]*>(?:(?!<\/p>)[\s\S])*help-mark(?:(?!<\/p>)[\s\S])*<\/p>/g)].map(m => m[0]);
  assert.equal(lines.length, 5, 'five lines');
  const marks = lines.flatMap(l => [...l.matchAll(/<span class="help-mark( y| g)?"><\/span> <strong>([^<]+)<\/strong>/g)].map(m => [m[2], (m[1] || '').trim() || 'r']));
  assert.deepEqual(marks, [['Green', 'g'], ['Yellow', 'y'], ['Red', 'r'], ['Closed', 'r'], ['Approach / Navaid', 'r'], ['Runway Lighting', 'y'], ['Procedure Changes', 'y']]);
  assert.ok(!HELP.includes('●'), 'no coloured ball in Help');
  // the words beside them, as on main
  for (const w of ['no issues', 'advisory', 'closure or curfew issue', 'runway or airport closure', 'ILS, GS, LOC, RNAV, GPS/GNSS, DME, marker beacons',
    'PAPI, VASI, ALS, REIL, RCLL, TDZ, HIRL, MIRL, lead-off lights', 'IAP amendments, minimums raised, missed approach, STAR/SID changes'])
    assert.ok(lines.some(l => l.includes(`— ${w}`)), w);
  // the shapes and colours of Sketch 21
  const r = rule('.help-mark'), y = rule('.help-mark.y'), g = rule('.help-mark.g');
  assert.equal(r.background, 'var(--sys-red)'); assert.equal(r['clip-path'].match(/polygon\(([^)]*)\)/)[1].split(',').length, 8, 'red: an octagon');
  assert.equal(y.background, 'var(--sys-yellow-mark)'); assert.equal(y['clip-path'].match(/polygon\(([^)]*)\)/)[1].split(',').length, 3, 'amber: a triangle');
  assert.equal(g.background, 'var(--sys-green)'); assert.match(g['clip-path'], /^circle\(/, 'green: a round dot');
});

// ══ Part 2: the short message ═════════════════════════════════════════════════
// Every calc() of the page: a + or - between two values needs a space on each side, or the browser drops the whole
// declaration (S2-F29: the message's bottom was dropped and it stood at the top).
function calcs(text) {
  const out = [];
  for (let i = text.indexOf('calc('); i >= 0; i = text.indexOf('calc(', i + 1)) {
    let d = 0, j = i + 4;
    for (; j < text.length; j++) { if (text[j] === '(') d++; else if (text[j] === ')' && !--d) break; }
    out.push(text.slice(i, j + 1));
  }
  return out;
}
const badCalc = e => /[^\s(]\+|\+\S/.test(e) || /\)-|(px|%|vw|vh|em)-[\d(v]/.test(e);
test('S2c PR 4 part 2 (S2-F29, F-125): the short message stands 24 px above the bottom inside the safe area; NEGATIVE: no calc() the browser would drop', () => {
  const tag = HTML.match(/<div id="globalToast"[^>]*>/)[0], style = tag.match(/style="([^"]*)"/)[1];
  const decl = Object.fromEntries(style.split(';').filter(Boolean).map(d => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]));
  assert.equal(decl.position, 'fixed');
  assert.equal(decl.bottom, 'calc(var(--sab) + 24px)', 'at the bottom: the safe area and 24 px');
  assert.ok(!('top' in decl) && !('top' in rule('#globalToast')) && !('bottom' in rule('#globalToast')), 'nothing else places it');
  assert.ok(!badCalc(decl.bottom), 'a bottom the browser keeps');
  assert.ok(badCalc('calc(var(--sab)+20px)') && badCalc('calc(var(--sab)-20px)') && !badCalc('calc(var(--sab) + 20px)') && !badCalc('calc(-1 * var(--gut))'), 'premise: the check knows the fault');
  const all = calcs(HTML);
  assert.ok(all.length > 30, `premise: ${all.length} calc() read`);
  assert.deepEqual(all.filter(badCalc), [], 'no calc() in the page that the browser drops');
});

test('S2c PR 4 part 2: ok, info and err each have a solid ground in their colour, over the card ground', () => {
  for (const [t, c] of [['ok', '--sys-green'], ['info', '--tint'], ['err', '--sys-red']]) {
    const r = rule(`.import-toast.${t}`), bg = { ok: '--sys-green-bg', info: '--tint-bg', err: '--sys-red-bg' }[t];
    assert.equal(r.background, `linear-gradient(var(${bg}), var(${bg})), var(--sys-bg2)`, `${t}: its tint over a solid ground`);
    assert.equal(r.color, `var(${c})`, `${t}: its colour`);
  }
  assert.equal(rule('#globalToast')['font-weight'], '600');
});

// S2-F42: the type comes first; the text second, as written.
const TYPES = ['ok', 'info', 'err'];
test('S2c PR 4 part 2 (S2-F42): every call of showToast gives a type first; NEGATIVE: no call gives the text first', () => {
  const SRC = path.resolve(__dirname, '..', '..', 'src');
  let n = 0;
  for (const file of fs.readdirSync(SRC).filter(f => f.endsWith('.html')))
    for (const m of fs.readFileSync(path.join(SRC, file), 'utf8').replace(/^\s*\/\/.*$/gm, '').matchAll(/showToast\(\s*(['"`])((?:(?!\1).)*)\1\s*,/g)) {
      n++; assert.ok(TYPES.includes(m[2]), `${file}: showToast('${m[2]}', …): the type comes first`);
    }
  assert.ok(n >= 25, `premise: ${n} calls with two arguments`);
});

test('S2c PR 4 part 2 (S2-F42): the delete and the two Rest messages show their own text as err and info; the flight is not deleted', () => {
  const app = loadApp({ storageData: { rp_flights: [{ id: 'f1', fltNum: 'XXX001', date: '08 MAR 26', at: 0, state: { fcirAsap: true } }] } });
  const run = code => vm.runInContext(code, app.sandbox);
  run('var _toasts = []; showToast = (a, b) => _toasts.push([a, b]);');
  run('_fcirActive = true; deleteFlight("f1");');
  run('S.crewMembers = [{ role: "CA", active: true }, { role: "FO", active: true }, { role: "FO", active: true }]; toggleCrewMember(0);');
  run('calcInflightRest = () => null; copyInflightRestLog();');
  assert.deepEqual(JSON.parse(run('JSON.stringify(_toasts)')), [
    ['err', 'Turn off FCIR/ASAP toggle before deleting this flight.'],
    ['info', 'Minimum 3 operating crew required'],
    ['info', 'No schedule to copy'],
  ]);
  assert.equal(app.getFlights().length, 1, 'the flight is kept');
  assert.equal(run('S.crewMembers[0].active'), true, 'the third pilot stays on');
});

// ══ Part 3: S2-F39 ════════════════════════════════════════════════════════════
// Every rule, in any width, whose selector ends in the label or its row: { selector: declarations }.
function rulesFor(re) {
  const out = [];
  for (const [, sels, body] of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    for (const sel of sels.split(',').map(x => x.trim().replace(/\s+/g, ' '))) if (re.test(sel)) out.push([sel, body]);
  return out;
}
test('S2c PR 4 part 3 (S2-F39, rule 6): a long row label goes on to the next line; NEGATIVE: nothing keeps it on one line, cuts it or breaks a label that fits', () => {
  // positive: the rule, on the class every such row uses
  assert.equal(rule('.notam-item-label')['overflow-wrap'], 'anywhere', 'a label too long for its line goes on to the next line');
  // negative: no other rule, at any width or on any screen, takes it back or hides what does not fit
  const label = rulesFor(/(^|[\s>])\.notam-item-label$/), row = rulesFor(/(^|[\s>])\.notam-item-hdr$/);
  assert.ok(label.length >= 1 && row.length >= 1, 'premise: the rules are read');
  for (const [sel, body] of [...label, ...row]) {
    assert.ok(!/white-space\s*:\s*(nowrap|pre)\b/.test(body), `${sel}: not kept on one line`);
    assert.ok(!/(^|;)\s*overflow(-x)?\s*:\s*(hidden|clip)/.test(body) && !/text-overflow/.test(body), `${sel}: nothing cut`);
    assert.ok(!/word-break\s*:\s*(break-all|keep-all)/.test(body), `${sel}: a word that fits is not broken (and a long one may break)`);
    if (sel === '.notam-item-label') continue;
    assert.ok(!/overflow-wrap|word-wrap/.test(body), `${sel}: no other wrapping rule`);
  }
  // the label keeps its size and line height: a label that fits today draws as before
  assert.deepEqual([rule('.notam-item-label')['font-size'], rule('.notam-item-label')['line-height'], rule('.notam-item-label').flex], ['15px', '1.4', '1']);
  // the rows draw the whole list in that class: a taxiway list printed without spaces, and a short label beside it
  const app = loadApp();
  const run = code => vm.runInContext(code, app.sandbox);
  Object.assign(app.S, { origIcao: 'XXXO', destIcao: 'XXXD', outZ: '1000', etaDest: '1500', destEtaOffsetMins: 300, altData: [], date: '08 MAR 26' });
  run('window._flightDateISO = "2026-03-08"');
  const LIST = 'TWY Q1,Q2,Q3-Q10,R1,R2,R3,R4,R5,R6,R7,R11,R12,R13,R14,R15,S1 CLSD';
  const N = `- XXXD A0001/26 08MAR0000-10MAR2359\n${LIST}\n- XXXD A0002/26 08MAR0000-10MAR2359\nTWY K CLSD\n`;
  const h = run(`renderAptIssues(evalAirport('XXXD', '1500', ${JSON.stringify(N)}, '', null, 'DEST', S.acftType), null)`);
  const labels = [...h.matchAll(/<span class="notam-item-label">((?:[^<]|<wbr>)*)<\/span>/g)].map(m => m[1].replace(/<wbr>/g, ''));   // S2-F44 break points are not text
  assert.ok(labels.includes(LIST), 'the whole list, every taxiway, in a label of that class');
  assert.ok(labels.includes('TWY K CLSD'), 'a short label in the same class');
});

// ══ S2-F44 (S2-Q9 A) ══════════════════════════════════════════════════════════
// Both row renderers: _renderItem (runway, taxiway and general groups) and _renderSidStarItem (SIDs, STARs).
function rowLabels(rows) {
  const app = loadApp();
  const run = code => vm.runInContext(code, app.sandbox);
  run(`globalThis.__rows = ${JSON.stringify(rows)}`);
  const h = run(`renderAptIssues({ starIssues: __rows, rwyGroups: new Map([['TAXIWAYS', { rwy: null, groupType: 'taxiway', label: '', items: __rows }]]) }, null)`);
  const labels = [...h.matchAll(/<span class="notam-item-label">([\s\S]*?)<\/span>/g)].map(m => m[1]);
  assert.equal(labels.length, rows.length * 2, 'premise: every row is drawn by both renderers');
  return { star: labels.slice(0, rows.length), twy: labels.slice(rows.length), esc: s => run(`esc(${JSON.stringify(s)})`) };
}
const row = rowLabel => ({ level: 'yellow', rowLabel, notamRaw: '- XXXD A0001/26 08MAR0000-10MAR2359\n' + rowLabel });
test('S2c PR 4 (S2-F44, S2-Q9 A, rule 6): a long list may go on to the next line after each comma and each slash', () => {
  const LIST = 'TWY Q1,Q2,Q3-Q10,R1,R12,R13,S1A,T CLSD', SLASH = 'TWY K/L/M1 CLSD';
  const { star, twy } = rowLabels([row(LIST), row(SLASH)]);
  for (const l of [star, twy]) {
    assert.equal(l[0], 'TWY Q1,<wbr>Q2,<wbr>Q3-Q10,<wbr>R1,<wbr>R12,<wbr>R13,<wbr>S1A,<wbr>T CLSD', 'a break point after every comma');
    assert.equal(l[1], 'TWY K/<wbr>L/<wbr>M1 CLSD', 'a break point after every slash');
  }
});
test('S2c PR 4 (S2-F44): NEGATIVE: no break inside a name; a short label is unchanged; HTML characters stay escaped', () => {
  const LIST = 'TWY Q1,Q2,Q3-Q10,R1,R12,R13,S1A,T CLSD', SHORT = 'TWY K CLSD', NUM = 'RWY 18/36 CLSD 1,000FT 1/2SM', HTML_ = 'TWY A,<B>&C/D,"E" CLSD';
  const { star, twy, esc } = rowLabels([row(LIST), row(SHORT), row(NUM), row(HTML_)]);
  for (const l of [star, twy]) {
    // every break point follows a comma or slash and comes before a letter: never inside a name
    for (const lbl of l) for (const m of lbl.matchAll(/<wbr>/g)) {
      assert.ok(/[,/]$/.test(lbl.slice(0, m.index)), `a break point follows a comma or slash: ${lbl}`);
      assert.ok(/^[A-Za-z]/.test(lbl.slice(m.index + 5)), `a break point comes before the next name: ${lbl}`);
    }
    // the names between the break points are the names of the list, whole
    assert.deepEqual(l[0].replace(/^TWY | CLSD$/g, '').split(/(?<=[,/])<wbr>/).map(n => n.replace(/[,/]$/, '')), ['Q1', 'Q2', 'Q3-Q10', 'R1', 'R12', 'R13', 'S1A', 'T']);
    // a short label, and numbers with a comma or slash, are drawn as before
    assert.equal(l[1], SHORT);
    assert.equal(l[2], esc(NUM), 'no break point in 18/36, 1,000 or 1/2');
    // esc() first: the characters stay escaped, no break point lands in an entity, the text is the same
    assert.equal(l[3], 'TWY A,&lt;B&gt;&amp;C/<wbr>D,&quot;E&quot; CLSD');
    assert.ok(!/<(?!wbr>)/.test(l[3]), 'no markup but the break points');
    // the label reads the same without the break points (also the pop-out title, which reads its text)
    l.forEach((lbl, i) => assert.equal(lbl.replace(/<wbr>/g, ''), esc([LIST, SHORT, NUM, HTML_][i])));
  }
});
