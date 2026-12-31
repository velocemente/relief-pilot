'use strict';
/**
 * Sprint 2c PR 4: Flights, Import, Settings, Help and the short message.
 *
 * Part 1: in Help the five lines with coloured balls draw the status shapes of the airport card (red octagon,
 *         amber triangle, green dot); the words beside them stay.
 * Part 2: the short message (S2-F29, F-125) stands 24 px above the bottom, inside the safe area, on a solid ground in its
 *         colour; S2-F42: every call of showToast gives the type first, so each message shows its own text in its colour.
 *
 * The rules are read from the built index.html. All texts are the app's own; nothing here comes from a package.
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
