'use strict';
/**
 * TC-198-049 to -059 — F-120 / F-121: a crew's block fuel entry is taken (D-F120-1 Option 1, D-F120-2).
 * The entry is kept in kg in S.blockFuelEntered; S.blockFuel mirrors it to the tenth; the Preflight and Descent
 * cascades add its change from the OFP block to REMF, TOGW and LDGW once (the edit no longer moves togwActual).
 *
 *   TC-198-049  positive: OFP block +0.9 t through the real path (tap -> box -> Done): Block, both REMF rows, TOGW and
 *               LDGW follow once; the box reopens with the entry; the stored OFP weights do not move (L01, L12, L15, T1)
 *   TC-198-050  positive: the formats of the reading (nnn, nnn.n, nnn,n, nnn.nn, nnnnnn, nnn,nnn, nnn.nnn, nnn nnn),
 *               rounded half-up to 0.1 t, shown to the tenth, stored in kg; 250.0 t is taken
 *   TC-198-051  positive: look-alike characters an iPad keyboard can give (fullwidth / Arabic-Indic digits, dot
 *               leaders, Arabic decimal separator, no-break / thin / zero-width spaces, a leading U+FEFF)
 *   TC-198-052  negative (F-121): empty, zero, negative, letters, bad separators, too large: nothing changes
 *   TC-198-053  negative: an entry equal to the OFP block (after reading) is no entry; nothing moves
 *   TC-198-054  positive: block then ZFW; block then a direct TOGW (shown as typed, not shifted); block after TOGW
 *   TC-198-055  positive: a second entry replaces the first; saveFlight -> loadFlight keeps the entry
 *   TC-198-056  positive / negative: the MINF "CHECK BLOCK FUEL" test follows the entry both ways; a MIN entry still
 *               sticks and reopens with its value
 *   TC-198-057  positive / negative: the MLDW test follows the entry
 *   TC-198-058  positive: the share text's Block, TOGW and REMF lines show the values the screen shows; negative:
 *               without an entry (or after a refused one) the lines are as before
 *   TC-198-059  negative: an ordinary re-import resets the entry; an OFP without a block: the entry shows, nothing moves
 *   TC-198-061  positive: after a block entry the TOGW box opens with the TOGW shown, and Done without typing moves
 *               nothing; negative: without a block entry the TOGW box opens with the stored TOGW, as before
 *   TC-198-062  D-F120-3: positive an entry equal to the trip fuel (REMF 0) or 0.1 t above it is taken; negative one
 *               0.1 t below it or a dropped point is refused (nothing changes, a previous entry stays); no floor
 *               without a parsed REMF; an OFP without a block unchanged
 *
 * Every package gets its own BLOCK value (110000, and for TC-198-056 its own MINF 109900) written into its positioned
 * items in memory, never into a file; expected values are those literals and the entered deltas, against the same
 * screen before the entry (O-F120-9). Packages are named by label (L01-L23, T1-T3); no fixture text or figure here.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const { loadApp } = require('../harness');
const { importItems, readManifest, requireFixtures, peek } = require('../lib/app-path');

// ── The FlightKeys packages, by label ─────────────────────────────────────────────────────────────────────────
let _docs = null;
function docs() {
  if (_docs) return _docs;
  const dir = requireFixtures();
  let n = 0, t = 0;
  _docs = {};
  for (const fx of readManifest(dir).fixtures.filter(f => f.format === 'flightkeys')) {
    const label = /_prototype$/.test(fx.id) ? 'T' + (++t) : 'L' + String(++n).padStart(2, '0');
    _docs[label] = path.resolve(dir, fx.files.items);
  }
  return _docs;
}
// The printed lines of a page: items within 2 pt of the same y (as src/pdf.html groups them), left to right.
function lines(page) {
  const out = [];
  page.items.forEach((it, i) => {
    let l = out.find(x => Math.abs(x.y - it.y) <= 2);
    if (!l) { l = { y: it.y, idx: [] }; out.push(l); }
    l.idx.push(i);
  });
  out.forEach(l => { l.idx.sort((a, b) => page.items[a].x - page.items[b].x); l.words = l.idx.filter(i => page.items[i].str.trim()); });
  return out;
}
// every printed item `label`: the next printed item on its line becomes `value`
function setAfter(d, label, value) {
  let n = 0;
  d.pages.forEach(p => lines(p).forEach(l => { const w = l.words;
    w.forEach((i, k) => { if (p.items[i].str === label && w[k + 1] !== undefined) { p.items[w[k + 1]].str = value; n++; } }); }));
  return n;
}
// every printed item `label` followed by a 5-7 digit fuel figure: that figure becomes `value`
function setFuelAfter(d, label, value) {
  let n = 0;
  d.pages.forEach(p => lines(p).forEach(l => { const w = l.words;
    w.forEach((i, k) => { if (p.items[i].str === label && w[k + 1] !== undefined && /^\d{5,7}$/.test(p.items[w[k + 1]].str)) { p.items[w[k + 1]].str = value; n++; } }); }));
  return n;
}
function pkg(label, minf, remf) {
  const p = docs()[label];
  assert.ok(p, `fixture ${label}`);
  const d = JSON.parse(fs.readFileSync(p, 'utf8'));
  assert.ok(setAfter(d, 'BLOCK', '110000') >= 1, `${label}: the BLOCK line`);
  if (minf) assert.ok(setAfter(d, 'MINF', minf) >= 1, `${label}: the MINF line`);
  if (remf) assert.ok(setFuelAfter(d, 'REMF', remf) >= 1, `${label}: the REMF line`);
  return d;
}

// ── The app as the crew drives it: the Block value's tap opens the box, the crew types, Done confirms ────────
async function open(label, minf, remf) {
  const app = loadApp({ domModel: true });
  app.fireDomReady();
  const d = pkg(label, minf, remf);
  await importItems(d, label + '.pdf', { app });
  const env = { app, S: app.S, inp: app.document.getElementById('editInput'), doc: d, label };
  assert.equal(env.S.blockFuelRaw, 110000, `${label}: the block written into the items`);
  return env;
}
// tap the value (the ev() span's onclick), type into the box, tap Done (its onclick)
function enter(env, field, value) {
  assert.match(env.app.renderPreflightPhase() + env.app.renderDescentPhase(), new RegExp(`onclick="openEdit\\('${field}'\\)"`), `${field}: a tap target`);
  env.app.openEdit(field);
  env.inp.value = value;
  env.app.confirmEdit();
  assert.equal(peek(env.app, '_editField'), null, `${field} "${value}": the box is closed`);
}
// what the box shows when the value is tapped again
function reopen(env, field) { env.app.openEdit(field); const v = env.inp.value; env.app.cancelEdit(); return v; }

const tag = s => s.replace(/<[^>]+>/g, '').trim();
function row(h, label) {
  const m = h.match(new RegExp(`<span class="data-label"[^>]*>${label}</span><span class="data-value[^"]*"[^>]*>([\\s\\S]*?)</span></div>`));
  return m ? tag(m[1]) : null;
}
// The screen: Preflight Block, MIN, REMF, TOGW, LDGW, the CHECK BLOCK FUEL row; Descent REMF and the MLDW rows.
function screen(env) {
  const pre = env.app.renderPreflightPhase(), desc = env.app.renderDescentPhase();
  return { block: row(pre, 'Block'), min: row(pre, 'MIN'), remf: row(pre, 'REMF'), togw: row(pre, 'TOGW'), ldgw: row(pre, 'LDGW'),
           check: /CHECK BLOCK FUEL/.test(pre), descRemf: row(desc, 'REMF'), mldw: row(desc, 'MLDW') !== null };
}
const kgOfT  = s => Math.round(parseFloat(s) * 1000);          // "13.9" -> 13900
const kgOfWt = s => parseInt(String(s).replace(/,/g, ''), 10);  // "261,140" -> 261140
const keys = S => JSON.stringify({ blockFuel: S.blockFuel, blockFuelEntered: S.blockFuelEntered, togwActual: S.togwActual,
  ldgwActual: S.ldgwActual, zfwActual: S.zfwActual, minfFuel: S.minfFuel, destRemf: S.destRemf, togwEntered: S.togwEntered, zfwEntered: S.zfwEntered });
function shareLines(env) {
  const t = env.app.composeShareText().split('\n');
  return { fuel: t.find(l => /^\s*Block: /.test(l)) || null, togw: t.find(l => /^\s*TOGW: /.test(l)) || null, arr: t.find(l => /^\s*REMF: /.test(l)) || null };
}

// the screen after an entry of `delta` kg, against the screen before it: Block shown, everything else moved once
function assertMoved(before, after, shown, delta, what) {
  assert.equal(after.block, shown, `${what}: Block shown`);
  assert.equal(kgOfT(after.remf) - kgOfT(before.remf), delta, `${what}: Preflight REMF follows once`);
  assert.equal(kgOfT(after.descRemf) - kgOfT(before.descRemf), delta, `${what}: Descent REMF follows once`);
  assert.equal(kgOfWt(after.togw) - kgOfWt(before.togw), delta, `${what}: TOGW follows once`);
  assert.equal(kgOfWt(after.ldgw) - kgOfWt(before.ldgw), delta, `${what}: LDGW follows once`);
}

// ══ TC-198-049 ══════════════════════════════════════════════════════════════
test('TC-198-049 positive: OFP block +0.9 t through the real path: Block, both REMF rows, TOGW and LDGW follow once (L01, L12, L15, T1)', async () => {
  for (const label of ['L01', 'L12', 'L15', 'T1']) {
    const env = await open(label), S = env.S;
    const before = screen(env), togw0 = S.togwActual, ldgw0 = S.ldgwActual;
    assert.equal(before.block, '110.0', `${label}: the OFP block shown`);
    assert.equal(reopen(env, 'blockFuel'), '110.0', `${label}: the box opens with the OFP block`);
    enter(env, 'blockFuel', '110.9');
    assertMoved(before, screen(env), '110.9', 900, label);
    assert.equal(S.blockFuelEntered, 110900, `${label}: the entry in kg`);
    assert.equal(S.blockFuel, '110.9', `${label}: the readable mirror`);
    assert.equal(S.togwActual, togw0, `${label}: the stored OFP TOGW does not move (the render adds the entry)`);
    assert.equal(S.ldgwActual, ldgw0, `${label}: the stored OFP LDGW does not move`);
    assert.equal(reopen(env, 'blockFuel'), '110.9', `${label}: the box reopens with the entry`);
    const saved = env.app.getFlights()[0].state;
    assert.deepStrictEqual([saved.blockFuelEntered, saved.blockFuel, saved.togwActual], [110900, '110.9', togw0], `${label}: saved`);
  }
});

// ══ TC-198-050 ══════════════════════════════════════════════════════════════
test('TC-198-050 positive: every format of the reading gives the literal Block shown and kg stored; each entry replaces the last', async () => {
  const env = await open('L15'), S = env.S, before = screen(env);
  const CASES = [
    ['120', '120.0', 120000], ['120.0', '120.0', 120000], ['120,5', '120.5', 120500], ['119.14', '119.1', 119100],
    ['119.15', '119.2', 119200], ['119100', '119.1', 119100], ['120,000', '120.0', 120000], ['120.000', '120.0', 120000],
    ['119 100', '119.1', 119100], ['119.100', '119.1', 119100], ['115,3', '115.3', 115300], [' 112.4 ', '112.4', 112400],
    ['250.0', '250.0', 250000], ['250000', '250.0', 250000], ['100,25', '100.3', 100300],
  ];
  for (const [typed, shown, kg] of CASES) {
    enter(env, 'blockFuel', typed);
    assert.equal(S.blockFuelEntered, kg, `"${typed}": kg stored`);
    assert.equal(S.blockFuel, shown, `"${typed}": the mirror to the tenth`);
    assertMoved(before, screen(env), shown, kg - 110000, `"${typed}"`);
    assert.equal(reopen(env, 'blockFuel'), shown, `"${typed}": the box reopens with it`);
  }
  // "1,2" reads as 1.2 t: below this package's trip fuel, so it is refused (D-F120-3, TC-198-062)
  const scr = JSON.stringify(screen(env)), st = keys(S);
  enter(env, 'blockFuel', '1,2');
  assert.deepStrictEqual([JSON.stringify(screen(env)), keys(S)], [scr, st], '"1,2": below the trip fuel: refused');
});

// ══ TC-198-051 ══════════════════════════════════════════════════════════════
test('TC-198-051 positive: look-alike characters are read as the digits, point and spaces they look like', async () => {
  const env = await open('L12'), S = env.S, before = screen(env);
  const CASES = [
    ['fullwidth digits', '\uFF11\uFF12\uFF10.\uFF15'], ['Arabic-Indic digits and decimal separator', '\u0661\u0662\u0660\u066B\u0665'],
    ['extended Arabic-Indic digits', '\u06F1\u06F2\u06F0.\u06F5'], ['one-dot leader', '120\u20245'], ['fullwidth full stop', '120\uFF0E5'],
    ['no-break space', '120.\u00A05'], ['thin space', '120\u2009.5'], ['zero-width space', '120.5\u200B'], ['leading U+FEFF', '\uFEFF120.5'],
    ['narrow no-break space in kg', '120\u202F500'],
  ];
  for (const [what, typed] of CASES) {
    enter(env, 'blockFuel', '110.9');   // a different entry first, so each case is seen to move
    enter(env, 'blockFuel', typed);
    assert.equal(S.blockFuelEntered, 120500, `${what}: kg stored`);
    assertMoved(before, screen(env), '120.5', 10500, what);
  }
});

// ══ TC-198-052 ══════════════════════════════════════════════════════════════
test('TC-198-052 negative (F-121): an entry that cannot be read, zero, negative or above 250.0 t is not taken: nothing changes', async () => {
  const BAD = ['', '   ', '0', '0.0', '000', '0,04', '-120', '-1.5', 'ABC', '12A.0', 'l20.0', '1.2.3', '120,0.5', '12,34,5', '120.',
    '120.0000', '120000000', '250.1', '250100', '999.9', '1 2 0 . 0 0 0 0'];
  const env = await open('L01'), S = env.S;
  for (const entryFirst of [false, true]) {
    if (entryFirst) enter(env, 'blockFuel', '110.9');   // a crew entry already there stays as it is
    const scr = JSON.stringify(screen(env)), st = keys(S), saved = JSON.stringify(env.app.getFlights()[0].state);
    for (const typed of BAD) {
      enter(env, 'blockFuel', typed);
      assert.equal(JSON.stringify(screen(env)), scr, `"${typed}": Block, REMF, TOGW, LDGW unchanged${entryFirst ? ' (after an entry)' : ''}`);
      assert.equal(keys(S), st, `"${typed}": blockFuel, blockFuelEntered, togwActual, ldgwActual unchanged`);
      assert.equal(JSON.stringify(env.app.getFlights()[0].state), saved, `"${typed}": the saved flight unchanged`);
      assert.equal(reopen(env, 'blockFuel'), entryFirst ? '110.9' : '110.0', `"${typed}": the field reverts`);
    }
  }
});

// ══ TC-198-053 ══════════════════════════════════════════════════════════════
test('TC-198-053 negative: an entry equal to the OFP block after reading is no entry; nothing moves; it also clears an entry', async () => {
  const env = await open('L12'), S = env.S;
  const scr = JSON.stringify(screen(env)), st = keys(S);
  for (const typed of ['110.0', '110', '110000', '110,0', '110.04', '109.96', '110,000']) {
    enter(env, 'blockFuel', typed);
    assert.equal(S.blockFuelEntered, null, `"${typed}": no entry`);
    assert.equal(keys(S), st, `"${typed}": nothing changes`);
    assert.equal(JSON.stringify(screen(env)), scr, `"${typed}": nothing moves`);
  }
  enter(env, 'blockFuel', '110.9');
  enter(env, 'blockFuel', '110.0');
  assert.equal(S.blockFuelEntered, null, 'back to the OFP block: the entry is cleared');
  assert.equal(keys(S), st, 'back to the OFP block: state as imported');
  assert.equal(JSON.stringify(screen(env)), scr, 'back to the OFP block: screen as imported');
});

// ══ TC-198-054 ══════════════════════════════════════════════════════════════
test('TC-198-054 positive: block then ZFW; block then a direct TOGW (shown as typed, not shifted); block entry after a TOGW entry', async () => {
  for (const label of ['L01', 'L15']) {
    let env = await open(label);
    let before = screen(env);
    enter(env, 'blockFuel', '110.9');
    enter(env, 'zfwActual', String(env.S.zfwActual + 1000));
    let s = screen(env);
    assert.equal(s.block, '110.9', `${label}: Block kept after ZFW`);
    assert.equal(kgOfWt(s.togw) - kgOfWt(before.togw), 1900, `${label}: TOGW = OFP + block 900 + ZFW 1000`);
    assert.equal(kgOfWt(s.ldgw) - kgOfWt(before.ldgw), 1900, `${label}: LDGW = OFP + block 900 + ZFW 1000`);
    assert.equal(kgOfT(s.remf) - kgOfT(before.remf), 900, `${label}: REMF follows the block only`);

    env = await open(label);
    before = screen(env);
    const typed = kgOfWt(before.togw) + 5000;
    enter(env, 'blockFuel', '110.9');
    enter(env, 'togwActual', String(typed));
    s = screen(env);
    assert.equal(kgOfWt(s.togw), typed, `${label}: the typed TOGW is shown, not shifted by the block entry`);
    assert.equal(kgOfWt(s.ldgw) - kgOfWt(before.ldgw), 5000, `${label}: LDGW follows the typed TOGW`);
    assert.equal(s.block, '110.9', `${label}: Block kept after TOGW`);
    enter(env, 'blockFuel', '111.5');
    s = screen(env);
    assert.equal(kgOfWt(s.togw), typed + 600, `${label}: a block entry after a TOGW entry moves TOGW by its own change`);
    assert.equal(kgOfWt(s.ldgw) - kgOfWt(before.ldgw), 5600, `${label}: and LDGW`);

    env = await open(label);   // a TOGW entry with no block entry: as today
    before = screen(env);
    enter(env, 'togwActual', String(kgOfWt(before.togw) + 2000));
    s = screen(env);
    assert.equal(kgOfWt(s.togw) - kgOfWt(before.togw), 2000, `${label}: TOGW entry alone`);
    assert.equal(kgOfWt(s.ldgw) - kgOfWt(before.ldgw), 2000, `${label}: LDGW follows it`);
    assert.equal(s.block, '110.0', `${label}: Block untouched`);
  }
});

// ══ TC-198-055 ══════════════════════════════════════════════════════════════
test('TC-198-055 positive: a second entry replaces the first; saveFlight -> loadFlight keeps the entry', async () => {
  const env = await open('T1'), S = env.S, before = screen(env);
  enter(env, 'blockFuel', '110.9');
  enter(env, 'blockFuel', '111.5');
  const after = screen(env);
  assertMoved(before, after, '111.5', 1500, 'second entry');
  env.app.saveFlight();
  env.app.loadFlight(env.app.getFlights()[0]);
  assert.equal(S.blockFuelEntered, 111500, 'reload: the entry kept');
  assert.equal(S.blockFuel, '111.5', 'reload: the mirror kept');
  assert.equal(JSON.stringify(screen(env)), JSON.stringify(after), 'reload: the same screen');
  assert.equal(reopen(env, 'blockFuel'), '111.5', 'reload: the box reopens with the entry');
});

// ══ TC-198-056 ══════════════════════════════════════════════════════════════
test('TC-198-056 positive / negative: the CHECK BLOCK FUEL test follows the entry both ways; a MIN entry still sticks', async () => {
  for (const label of ['L12', 'L15', 'T1']) {
    let env = await open(label, '109900');
    const f = env.S.zfwIncrFactor;
    assert.ok(f > 100 && f < 1000, `${label}: a MINF increase factor between 0.1 and 1.0 t per t (this test's precondition)`);
    enter(env, 'zfwActual', String(env.S.zfwActual + 1000));   // adjusted MINF = 109.9 t + factor: above the 110.0 t block
    assert.equal(screen(env).check, true, `${label}: adjusted MINF above the OFP block: CHECK shown`);
    enter(env, 'blockFuel', '111.0');
    assert.equal(screen(env).check, false, `${label}: entry above the adjusted MINF: CHECK cleared`);
    enter(env, 'blockFuel', '109.9');
    assert.equal(screen(env).check, true, `${label}: entry below the adjusted MINF: CHECK shown again`);
    enter(env, 'blockFuel', '110.0');
    assert.equal(screen(env).check, true, `${label}: back to the OFP block: CHECK as before`);

    env = await open(label, '109900');   // MIN entry: unchanged behaviour
    enter(env, 'blockFuel', '112.0');
    enter(env, 'minfFuel', '100.5');
    assert.equal(screen(env).min, '100.5', `${label}: a MIN entry is shown`);
    assert.equal(reopen(env, 'minfFuel'), '100.5', `${label}: the MIN box reopens with it`);
    assert.equal(env.S.blockFuelEntered, 112000, `${label}: the block entry is kept`);
  }
});

// ══ TC-198-057 ══════════════════════════════════════════════════════════════
test('TC-198-057 positive / negative: the MLDW test follows the entered block', async () => {
  for (const label of ['L01', 'L15']) {
    const env = await open(label), S = env.S;
    // synthetic: the landing weight limit set 3.5 t above the LDGW the screen shows (state in memory only)
    S.ldgwLimit = kgOfWt(screen(env).ldgw) + 3500;
    assert.equal(screen(env).mldw, false, `${label}: 3.5 t margin: no MLDW rows`);
    enter(env, 'blockFuel', '110.4');
    assert.equal(screen(env).mldw, false, `${label}: +0.4 t: 3.1 t margin: no MLDW rows`);
    enter(env, 'blockFuel', '110.6');
    assert.equal(screen(env).mldw, true, `${label}: +0.6 t: 2.9 t margin: MLDW rows shown`);
    enter(env, 'blockFuel', '110.0');
    assert.equal(screen(env).mldw, false, `${label}: back to the OFP block: no MLDW rows`);
  }
});

// ══ TC-198-058 ══════════════════════════════════════════════════════════════
test('TC-198-058 the share text: Block, TOGW and REMF lines show the screen values; without an entry they are as before', async () => {
  for (const label of ['L12', 'T1']) {
    const env = await open(label), S = env.S;
    const lines0 = shareLines(env), before = screen(env);
    assert.ok(lines0.fuel && lines0.togw && lines0.arr, `${label}: the three lines`);
    enter(env, 'blockFuel', 'ABC');
    assert.deepStrictEqual(shareLines(env), lines0, `${label}: refused entry: the lines as before`);
    enter(env, 'blockFuel', '110.0');
    assert.deepStrictEqual(shareLines(env), lines0, `${label}: entry equal to the OFP: the lines as before`);
    enter(env, 'blockFuel', '110.9');
    const l = shareLines(env), s = screen(env);
    assert.match(l.fuel, /Block: 110\.9(\s|$)/, `${label}: Block line`);
    const togw = +l.togw.match(/TOGW: (\d+) \//)[1];
    assert.equal(togw, kgOfWt(s.togw), `${label}: TOGW line = the screen TOGW`);
    assert.equal(togw - +lines0.togw.match(/TOGW: (\d+) \//)[1], 900, `${label}: TOGW line moved once`);
    const remf = +l.arr.match(/REMF: (\d+)/)[1];
    assert.equal((remf / 1000).toFixed(1), s.remf, `${label}: REMF line = the screen REMF (kg, as the line prints it)`);
    assert.equal(remf - +lines0.arr.match(/REMF: (\d+)/)[1], 900, `${label}: REMF line moved once`);
    assert.equal(kgOfT(s.remf) - kgOfT(before.remf), 900);
    assert.equal(S.blockFuelEntered, 110900);
  }
});

// ══ TC-198-059 ══════════════════════════════════════════════════════════════
test('TC-198-059 negative: an ordinary re-import resets the entry; an OFP without a block: the entry shows, nothing moves', async () => {
  let env = await open('L15');
  const before = screen(env), st = keys(env.S);
  enter(env, 'blockFuel', '110.9');
  await importItems(pkg('L15'), 'L15.pdf', { app: env.app });
  assert.equal(env.S.blockFuelEntered, null, 're-import: the entry is reset');
  assert.equal(keys(env.S), st, 're-import: state as imported');
  assert.equal(JSON.stringify(screen(env)), JSON.stringify(before), 're-import: screen as imported');

  env = await open('L01');
  // synthetic: an OFP whose block was not read (blockFuelRaw 0): the Block row reads S.blockFuel
  Object.assign(env.S, { blockFuelRaw: 0, blockFuel: '' });
  const b0 = screen(env), w0 = [env.S.togwActual, env.S.ldgwActual];
  assert.equal(b0.block, '___');
  enter(env, 'blockFuel', '110.9');
  const b1 = screen(env);
  assert.equal(b1.block, '110.9', 'no OFP block: the entry is shown');
  assert.deepStrictEqual([b1.togw, b1.ldgw, b1.remf, b1.descRemf], [b0.togw, b0.ldgw, b0.remf, b0.descRemf], 'no OFP block: TOGW, LDGW, REMF do not move');
  assert.equal(env.S.blockFuelEntered, null, 'no OFP block: no entry key');
  assert.deepStrictEqual([env.S.togwActual, env.S.ldgwActual], w0, 'no OFP block: stored weights unchanged');
  enter(env, 'blockFuel', '');
  assert.equal(screen(env).block, '110.9', 'no OFP block: an empty entry is not taken');
});

// ══ TC-198-061 ══════════════════════════════════════════════════════════════
test('TC-198-061 positive / negative: the TOGW box opens with the TOGW shown; Done without typing moves nothing', async () => {
  for (const label of ['L12', 'L15']) {
    let env = await open(label);
    const t0 = env.S.togwActual;
    assert.equal(reopen(env, 'togwActual'), String(t0), `${label}: no block entry: the stored TOGW, as before`);
    enter(env, 'togwActual', String(t0));
    assert.equal(env.S.togwActual, t0, `${label}: no block entry: Done without typing changes nothing`);

    env = await open(label);
    enter(env, 'blockFuel', '110.9');
    const s1 = screen(env);
    assert.equal(reopen(env, 'togwActual'), String(kgOfWt(s1.togw)), `${label}: after a block entry: the TOGW shown`);
    env.app.openEdit('togwActual'); env.app.confirmEdit();   // Done with the box as it opened
    const s2 = screen(env);
    assert.deepStrictEqual([s2.togw, s2.ldgw, s2.block], [s1.togw, s1.ldgw, s1.block], `${label}: Done without typing moves nothing`);
  }
});

// ══ TC-198-062 ══════════════════════════════════════════════════════════════
test('TC-198-062 D-F120-3: an entry below the trip fuel is refused; equal to it or above is taken; no floor without a REMF or a block', async () => {
  for (const label of ['L01', 'L15', 'T1']) {
    const env = await open(label, null, '020000'), S = env.S;   // own block 110.0 t, own REMF 20.0 t: trip fuel 90.0 t
    assert.equal(S.destRemfRaw, 20000, `${label}: the REMF written into the items`);
    const before = screen(env);
    assert.equal(before.remf, '20.0', `${label}: REMF shown`);
    enter(env, 'blockFuel', '90.0');
    let s = screen(env);
    assert.equal(S.blockFuelEntered, 90000, `${label}: equal to the trip fuel: taken`);
    assert.deepStrictEqual([s.block, s.remf, s.descRemf], ['90.0', '0.0', '0.0'], `${label}: REMF 0 on both screens`);
    enter(env, 'blockFuel', '90.1');
    s = screen(env);
    assert.equal(S.blockFuelEntered, 90100, `${label}: 0.1 t above the trip fuel: taken`);
    assert.deepStrictEqual([s.block, s.remf, s.descRemf], ['90.1', '0.1', '0.1'], `${label}: REMF 0.1 on both screens`);
    for (const prior of [null, '112.0']) {
      if (prior) enter(env, 'blockFuel', prior); else enter(env, 'blockFuel', '110.0');
      const scr = JSON.stringify(screen(env)), st = keys(S), saved = JSON.stringify(env.app.getFlights()[0].state);
      for (const typed of ['89.9', '89900', '89,94', '12', '1,2', '1.0']) {
        enter(env, 'blockFuel', typed);
        assert.equal(JSON.stringify(screen(env)), scr, `${label} "${typed}": below the trip fuel: screen unchanged`);
        assert.equal(keys(S), st, `${label} "${typed}": blockFuel, blockFuelEntered, togwActual, ldgwActual unchanged`);
        assert.equal(JSON.stringify(env.app.getFlights()[0].state), saved, `${label} "${typed}": the saved flight unchanged`);
        assert.equal(reopen(env, 'blockFuel'), prior || '110.0', `${label} "${typed}": the field reverts${prior ? ' (the previous entry stays)' : ''}`);
      }
    }
  }
  // synthetic: an OFP without a parsed REMF (destRemfRaw 0) has no trip fuel: no floor
  let env = await open('L12', null, '020000');
  env.S.destRemfRaw = 0;
  enter(env, 'blockFuel', '12');
  assert.equal(env.S.blockFuelEntered, 12000, 'no REMF: no floor, the entry is taken');
  assert.equal(screen(env).block, '12.0');
  // synthetic: an OFP without a block: unchanged (the row shows the entry, nothing follows it)
  env = await open('L12', null, '020000');
  Object.assign(env.S, { blockFuelRaw: 0, blockFuel: '' });
  const b0 = screen(env);
  enter(env, 'blockFuel', '12');
  const b1 = screen(env);
  assert.equal(b1.block, '12.0', 'no block: the entry is shown');
  assert.deepStrictEqual([b1.togw, b1.ldgw, b1.remf], [b0.togw, b0.ldgw, b0.remf], 'no block: nothing follows it');
  assert.equal(env.S.blockFuelEntered, null);
});
