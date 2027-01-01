'use strict';
/**
 * Sprint 3 PR 2 (D-TBD-3-20, D-TBD-3-4, D-TBD-3-11; D43, D107): on the 26 FlightKeys packages (rule 6: crew-facing NOTAM
 * and weather text), the airport card's Weather and NOTAMS in the reader, the link from an evaluated row to its printed
 * NOTAM, and the Enroute row labels. The tap itself, Back to row, Done and a tap outside: test/unit/raw-text-popout.test.js
 * (3a, 3b); the texts read back with test/lib/s3-items.js, which cuts nothing itself.
 *
 *   S3-P-01  criterion 1 (positive): every card airport: its NOTAMS header opens the reader on every printed NOTAM, in
 *            printed ID order, one text each, whole; end to end the printed text, the type heading lines aside,
 *            character for character; its Weather header on ATIS, METAR, TAF; no header without a printed block
 *   S3-P-02  criterion 3: every evaluated row on a card links to exactly one item whose text is the row's; every row of
 *            one NOTAM to the same item; an ID printed twice (L15) to the copy whose text is the row's, never by ID
 *            alone; negative: a SYNTHETIC row whose text is printed nowhere has no link, nor has any row with the PDF
 *            missing
 *   S3-P-03  criterion 5: the Enroute FIR and Company row labels break inside no word, date with its time or UFN(EST …)
 *            at 320, 375, 390, 820 and 1180 px (a layout model: a line breaks at a space, inside a word at any place
 *            a browser may, and at its edge only for what is longer than a whole line); before this PR: some
 *
 * Fixture tests assert counts and labels only (T1-T3, L01-L23); no crew name, employee number or fixture text is
 * printed or asserted. All times are UTC.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const { findFixtures, readManifest, importFixture, peek } = require('../lib/app-path');
const S3 = require('../lib/s3-items');

const FIX = findFixtures(process.env.PB_FIXTURES || null);
const fixtureTest = (name, fn) => test(name, async () => { assert.ok(FIX, 'fixtures not found (set PB_FIXTURES or clone pilotbrief-fixtures beside the repo)'); return fn(); });
const LBL = Object.fromEntries(Object.entries(require('../rules/data/ofp-flightkeys-v0.3.0-baseline.json').fixtures).map(([id, b]) => [id, b.label]));
const run = (app, code) => vm.runInContext(code, app.sandbox);
const J = JSON.stringify;

let _fk = null;
const _imp = new Map();
const fk = () => (_fk = _fk || readManifest(FIX).fixtures.filter(f => f.format === 'flightkeys'));
async function imported(fx) {
  if (!_imp.has(fx.id)) _imp.set(fx.id, await importFixture(fx, FIX));
  return _imp.get(fx.id);
}
const POP = /<div class="notam-group"><div class="notam-group-hdr" onclick="openAptRaw\(this,'([WN])'\)" role="button"><span class="notam-group-label">([^<]*)<\/span>/g;
const pops = (app, icao) => [...run(app, `renderAptRaw(${J(icao)})`).matchAll(POP)].map(m => ({ kind: m[1], label: S3.unesc(m[2]) }));
const reader = (app, icao, kind) => S3.drawn(run(app, `_aptRawHtml(${J(icao)}, ${J(kind)})`));
// A card's evaluated rows, as drawn: each printed text under a row and the link after it ({ text, k } or k null).
function cardRows(app, icao) {
  const h = run(app, `(function(){const a=getAllAirports().find(x=>x.icao===${J(icao)});const d=airportData[a.icao]||{notams:'',weather:''};
    const s=evalAirport(a.icao,a.eta,d.notams,d.weather,a.wxWindow,a.role,S.acftType);return renderAptIssues(s,null,a.icao)})()`);
  return [...h.matchAll(/<pre class="notam-raw-text"(?: hidden)?>([\s\S]*?)<\/pre>(<button class="raw-row-link" onclick="openRawRowItem\(this,(\d+)\)">Show in NOTAMS list \u203a<\/button>)?/g)]
    .map(m => ({ text: S3.unesc(S3.unNb(m[1])), k: m[3] === undefined ? null : Number(m[3]), link: m[2] || null }));
}

fixtureTest('S3-P-01 criterion 1 (rule 6, positive): every card airport\'s NOTAMS open on every printed NOTAM, printed order, whole, end to end the printed text (type headings aside); its Weather on ATIS, METAR, TAF', async () => {
  const T = { cards: 0, notams: 0, whole: 0, heads: 0, weather: 0 };
  for (const fx of fk()) {
    const imp = await imported(fx), v = peek(imp.app, '_rawViews');
    for (const a of imp.app.getAllAirports()) {
      const p = pops(imp.app, a.icao), va = v.apt[a.icao] || {};
      if (!p.length) continue;
      T.cards++;
      assert.deepEqual(p.map(x => [x.kind, x.label]), [['W', 'Weather'], ['N', 'NOTAMS']].filter(([k]) => (k === 'W' ? va.weather : va.notams || '').trim()),
        `${LBL[fx.id]} ${a.icao}: a header for each printed block`);
      const n = reader(imp.app, a.icao, 'N'), wk = S3.walk(va.notams, n, { noHeads: true });
      assert.equal(wk.ok, true, `${LBL[fx.id]} ${a.icao}: end to end the printed text, type headings aside`);
      assert.ok(!n.some(x => x.head), 'no type heading label');
      const items = n.filter(x => S3.ids(x.text).length);
      items.forEach(x => assert.equal(S3.ids(x.text).length, 1, `${LBL[fx.id]} ${a.icao}: one NOTAM per text, whole`));
      assert.deepEqual(items.map(x => S3.ids(x.text)[0]), S3.ids(va.notams), `${LBL[fx.id]} ${a.icao}: every printed NOTAM, printed order`);
      T.notams += items.length; T.heads += wk.heads;
      if (!n.some(x => x.k !== undefined)) { assert.deepEqual(n, [{ text: va.notams, row: null }], 'a text the cut cannot read: whole'); T.whole++; }
      const w = reader(imp.app, a.icao, 'W');
      assert.deepEqual(w.filter(x => x.head).map(x => x.head), ['ATIS', 'METAR', 'TAF'], `${LBL[fx.id]} ${a.icao}: ATIS, METAR, TAF`);
      assert.deepEqual(w.filter(x => x.text !== undefined).map(x => x.text).sort(), S3.wxParts(va.weather).map(x => x.body).sort(), 'each as printed');
      T.weather++;
    }
  }
  console.log(`S3-P-01: ${T.cards} cards, ${T.notams} NOTAMs in the readers, ${T.whole} whole boxes, ${T.heads} type headings left out, ${T.weather} weather readers`);
  assert.equal(T.cards, 118);
  assert.equal(T.weather, 118);
  assert.equal(T.whole, 2, 'the 2 "no active NOTAMs" boxes (L13, L15)');
  assert.ok(T.notams > 2000 && T.heads > 0, `premise: ${T.notams} NOTAMs, ${T.heads} headings`);
});

fixtureTest('S3-P-02 criterion 3: every evaluated row links to exactly one item whose text is its own; the rows of one NOTAM to the same item; an ID printed twice to the right copy; negative no link for a text printed nowhere or with the PDF missing', async () => {
  const T = { rows: 0, linked: 0, unmatched: 0, several: 0, twice: 0 };
  for (const fx of fk()) {
    const imp = await imported(fx), v = peek(imp.app, '_rawViews');
    for (const a of imp.app.getAllAirports()) {
      const va = v.apt[a.icao], rows = cardRows(imp.app, a.icao);
      if (!rows.length) continue;
      const texts = va && Array.isArray(va.notamItems) ? [...va.notamItems].map(x => (x.kind === 'item' ? va.notams.slice(x.at, x.end).trim() : null)) : [];
      const byText = new Map();
      for (const r of rows) {
        T.rows++;
        const mine = texts.map((t, k) => ({ t, k })).filter(x => x.t === r.text.trim());
        if (r.k === null) { T.unmatched++; assert.notEqual(mine.length, 1, `${LBL[fx.id]} ${a.icao}: no link only when no single item is the row's text`); continue; }
        T.linked++;
        assert.deepEqual(mine.map(x => x.k), [r.k], `${LBL[fx.id]} ${a.icao}: the one item whose text is the row's`);
        if (byText.has(r.text)) { assert.equal(byText.get(r.text), r.k, 'the rows of one NOTAM: the same item'); T.several++; }
        byText.set(r.text, r.k);
        // an ID printed twice: its row goes to its own copy, which the ID alone could not tell
        const id = S3.ids(r.text)[0], copies = texts.map((t, k) => ({ t, k })).filter(x => x.t && S3.ids(x.t)[0] === id);
        if (copies.length > 1) { T.twice++; assert.ok(copies.some(x => x.k !== r.k && x.t !== r.text.trim()), 'the other copy differs'); }
      }
    }
  }
  console.log(`S3-P-02: ${T.linked} of ${T.rows} rows linked, ${T.unmatched} unmatched, ${T.several} rows sharing a NOTAM's item, ${T.twice} on an ID printed twice`);
  assert.equal(T.unmatched, 0, 'every row links');
  assert.equal(T.linked, T.rows);
  assert.equal(T.rows, 1360, 'the evaluated rows the cards draw (scoping §2.3 counted 1,491 its own way)');
  assert.ok(T.several > 0 && T.twice > 0, `premise: ${T.several} shared, ${T.twice} twice-printed`);
  // negative: a SYNTHETIC row whose text is in no printed item; the PDF missing; a row with no text
  const fx = fk().find(f => LBL[f.id] === 'L15'), imp = await imported(fx);
  const icao = (imp.app.getAllAirports().find(a => cardRows(imp.app, a.icao).some(r => r.k !== null)) || {}).icao;
  assert.ok(icao, 'premise: a card with linked rows');
  assert.equal(run(imp.app, `_rawRowLink(${J(icao)}, 'SYNTHETIC NOTAM TEXT PRINTED NOWHERE')`), '');
  assert.equal(run(imp.app, `_rawRowLink(${J(icao)}, '')`), '');
  run(imp.app, 'var __v = _rawViews; _rawViews = { missing: true }');
  assert.ok(cardRows(imp.app, icao).length > 0 && cardRows(imp.app, icao).every(r => r.k === null), 'the PDF missing: no link');
  run(imp.app, '_rawViews = __v');
});

// ── criterion 5: a layout model of a row label (15 px, the body font taken as 0.55 of the size per character) ──
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// the label's pieces: { text, whole } (whole: a .raw-nb span, which breaks only at its edge when longer than a line)
const pieces = html => [...html.matchAll(/<span class="raw-nb">([^<]*)<\/span>|[^<]+/g)].map(m => (m[1] !== undefined ? { text: S3.unesc(m[1]), whole: true } : { text: S3.unesc(m[0]), whole: false }));
// where a browser may break a line in the label: after a space run; inside a plain word after - ‐ ‑ ‒ – — ? ! |, after
// a / not before a digit (09/27 gives none) and before ( [ {; a whole span only as a unit. Laid out greedily at n characters a line; a part longer than the line breaks
// at its edge. Returns the character positions of the breaks.
function breaks(html, n) {
  const ps = pieces(html), segs = [];
  let at = 0;
  for (const p of ps) {
    if (p.whole) { segs.push({ from: at, to: at + p.text.length }); at += p.text.length; continue; }
    let s = at;
    for (let i = 0; i < p.text.length; i++) {
      const c = p.text[i], nx = p.text[i + 1];
      const after = /\s/.test(c) ? nx !== undefined && !/\s/.test(nx)
        : nx !== undefined && !/\s/.test(nx) && (/[-\u2010-\u2015?!|]/.test(c) || (c === '/' && !/\d/.test(nx)));
      const before = /[([{]/.test(nx || '') && !/\s/.test(c);
      if (after || before) { segs.push({ from: s, to: at + i + 1 }); s = at + i + 1; }
    }
    segs.push({ from: s, to: at + p.text.length }); at += p.text.length;
  }
  const out = [];
  let col = 0;
  for (const g of segs.filter(x => x.to > x.from)) {
    const len = g.to - g.from;
    if (col > 0 && col + len > n) { out.push(g.from); col = 0; }
    let k = g.from;
    while (g.to - k > n - col) { k += n - col; out.push(k); col = 0; }   // longer than the line: at its edge
    col += g.to - k;
  }
  return out;
}
// the units that never break: each word, a date with its time, a UFN(EST …); one longer than the whole line may
const units = t => [...[...t.matchAll(/\S+/g)], ...[...t.matchAll(/\d{4}-[A-Za-z]{3}-\d{1,2}[ \t]+\d{1,2}:\d{2}|UFN[ \t]*\([ \t]*EST[ \t]+[^)\n]*\)/g)]].map(m => ({ from: m.index, to: m.index + m[0].length }));
const inside = (t, bs, n) => bs.filter(b => units(t).some(u => u.to - u.from <= n && b > u.from && b < u.to)).length;
// the label's place on Enroute at a window width: the screen less 74 px, the group's 22 px indent, the chevron and its gap
const perLine = w => Math.floor((w - 74 - 22 - 17) / (0.55 * 15));

fixtureTest('S3-P-03 criterion 5 (D-TBD-3-11): the Enroute FIR and Company row labels break inside no word, date with its time or UFN(EST …) at 320, 375, 390, 820 and 1180 px; before this PR some did', async () => {
  const W = [320, 375, 390, 820, 1180], now = Object.fromEntries(W.map(w => [w, 0])), before = Object.fromEntries(W.map(w => [w, 0]));
  let labels = 0;
  for (const fx of fk()) {
    const imp = await imported(fx);
    const h = run(imp.app, 'renderEnrouteRaw()');
    for (const m of h.matchAll(/onclick="toggleNotamItem\(this\)"><span class="notam-item-label">((?:[^<]|<span class="raw-nb">[^<]*<\/span>)*)<\/span><svg/g)) {
      const html = m[1], text = S3.unesc(S3.unNb(html));
      if (!/ \u00b7 /.test(text)) continue;   // a FIR or Company row ("ID · first line"), not an Other briefing airport
      labels++;
      assert.equal(S3.unesc(html.replace(/<[^>]+>/g, '')), text, 'only marks added: the label reads the same');
      assert.ok(!/<(?!\/?span)/.test(html), 'no element but the no-break spans');
      for (const w of W) {
        const n = perLine(w);
        now[w] += inside(text, breaks(html, n), n);
        before[w] += inside(text, breaks(esc(text), n), n);   // the label as esc() alone drew it (S3 PR 1)
      }
    }
  }
  console.log(`S3-P-03: ${labels} labels; breaks inside a word, date or time, this PR ${J(now)}, before ${J(before)}`);
  assert.ok(labels > 900, `premise: ${labels} labels`);
  assert.deepEqual(now, Object.fromEntries(W.map(w => [w, 0])), 'none at any width');
  assert.ok(before[320] > 0, 'premise: the label as S3 PR 1 drew it breaks inside a word at 320 px');
});
