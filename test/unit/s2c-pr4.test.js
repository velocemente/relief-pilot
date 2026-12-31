'use strict';
/**
 * Sprint 2c PR 4: Flights, Import, Settings, Help and the short message.
 *
 * Part 1: in Help the five lines with coloured balls draw the status shapes of the airport card (red octagon,
 *         amber triangle, green dot); the words beside them stay.
 *
 * The rules are read from the built index.html. All texts are the app's own; nothing here comes from a package.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');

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
