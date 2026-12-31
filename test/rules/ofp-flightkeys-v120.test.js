'use strict';
/**
 * TC-187 — FlightKeys OFP parser v1.2.0 (Sprint 1b PR-1, module PR; Exec E-11 = A and E-12 = "A, with two
 * conditions", 8 Dec; Q16 = C; Q17, Q18). sections[] only: every section gets headingTop (the top edge of its
 * heading line on its start page, a fraction of the page height from the top) and a new section id wxCharts
 * (pages with no positioned text items AND the input flag hasImage: true; one per contiguous run). Built into
 * index.html by the Sprint 1b integration PR (PR-2): moved from rules/ofp-flightkeys-next to rules/ofp-flightkeys
 * (bytes unchanged); v1.1.1 left rules/ (frozen copy test/oracle/ofp-flightkeys-v1.1.1.js), and is the comparator
 * here. The bookmark bar is TC-188.
 * Item 5 PR 3 (integration): v1.3.0 replaced v1.2.0, which left rules/ (frozen copy test/oracle/ofp-flightkeys-v1.2.0.js,
 * SHA-256 a1533296…); the tests below pin v1.2.0's behaviour on that frozen copy.
 *
 *   TC-187-001  identity: v1.2.0, contract 2.6, frozen in test/oracle (SHA-256; replaced by v1.3.0, item 5 PR 3); v1.1.1
 *               frozen in test/oracle (SHA-256); only the declared *-next key; the other modules as pinned; a changed byte is
 *               caught (negative)
 *   TC-187-002  replaced (item 5 PR 3): index.html carries v1.3.0 once and neither v1.2.0 nor v1.1.1; build = index.html
 *   TC-187-003  the code differs from v1.1.1 only in the declared declarations; PATTERNS and schema lists identical
 *   TC-187-010  rule 16 (FK-P) on all 26: every top-level field but sections byte-identical to v1.1.1, with the flag
 *               and with it removed; findings byte-identical; without the flag sections = v1.1.1's + headingTop (the
 *               last key); with the flag only the wxCharts entries are added
 *   TC-187-011  start pages on all 26 = the scoping report §3.2 table (OFP, NOTAMS, WX, NAT, WX Charts, TLR, VA,
 *               Jepp); absent sections absent (NAT 21, TLR 3, Jepp 24, wxCharts 3); anchor words printed elsewhere
 *               (VA words in a NOTAM on 9, Jepp words on L09 / L13, the OFP heading on p1 and the Company NOTAMs)
 *               move no start page
 *   TC-187-012  headingTop on all 26 = the scoping values to 3 decimals, and = the heading item's top edge over the
 *               page height computed independently here; NOTAMS / WX = the FIRST airport block's ICAO badge, in its
 *               column (NOTAMS right 15, left 11), never the second block's; wxCharts 0; pacots null
 *   TC-187-013  wxCharts on the 26: 142 pages, 25 sections on 23 packages (L16, L18 two runs, interior run first);
 *               T1–T3 none; every chart page is text-free and flagged
 *   TC-187-014  INTAMS (Q15): companyNotams.startPage = the page today's INTAMS pill lands on, 26/26, re-derived
 *               here from each PDF's own outline with pdf.js (the app's _bmMap rule; test only, never the module)
 *   TC-187-015  SIGMET (Q18): hazardBriefing on 26/26 with its heading (the first FIR block's name line) found
 *   TC-187-016  E-12 condition 2: the sections whose headingTop is null on the 26 = the pacots sections only (no
 *               landing by design); no landing section has a null heading
 *   TC-187-017  the module never reads the outline: meta.outline removed from every items file → identical output
 *   TC-187-020  SYNTHETIC charts: an interior and a trailing run → two wxCharts sections, first in page order,
 *               headingTop 0, anchor null, title "SigWx Charts"
 *   TC-187-021  SYNTHETIC / fixture NEGATIVES of the chart rule: text-free page without the flag; flag + text;
 *               blank page with hasImage false; flag absent everywhere → v1.1.1's sections; a truthy non-true flag
 *   TC-187-022  SYNTHETIC badge: first airport block in the right column and in the left; the second block's badge
 *               is never used; headingTop = (y − h) / height
 *   TC-187-023  heading not found → headingTop null and NO finding (fixture and synthetic)
 *   TC-187-024  SYNTHETIC absent sections: no FIR block → no hazardBriefing; no NAT / TLR / Jepp page → none
 *   TC-187-025  SYNTHETIC anchor words inside NOTAM text (VOLCANIC ASH, + JEPPESEN, OPERATIONAL FLIGHT PLAN,
 *               TAKEOFF AND LANDING REPORT, NAT-TRACKS) move no section and no heading
 *   TC-187-090  fixtures missing → the fixture tests FAIL (never skip)
 *
 * Synthetic cases are built here and by test/lib/fk-synth.js and labelled SYNTHETIC (D87): made-up identifiers.
 * The fixtures are read, never copied; they are cited by label (L01–L23, T1–T3). Expected values are the scoping
 * report's (RPT-OFP-S1bGeneratedBookmarksScoping-NEW-20261208-v1.0 §1.2, §2.1, §3.2): pages and fractions only.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const os     = require('os');
const path   = require('path');
const crypto = require('crypto');
const { findFixtures, readManifest } = require('../lib/app-path');
const { MODULES, assemble } = require('../../build/build');
const { checkRules } = require('../../build/check-rules');
const { NOT_BUILT_IN } = require('../lib/not-built-in');
const S5 = require('../lib/fk-synth');

const ROOT     = path.resolve(__dirname, '..', '..');
const RULES    = path.join(ROOT, 'rules');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(RULES, 'manifest.json'), 'utf8'));
// Item 5 PR 3: v1.3.0 replaced v1.2.0 under the key ofp-flightkeys; v1.2.0 is frozen in test/oracle.
const NEW_FILE = path.join(ROOT, 'test', 'oracle', 'ofp-flightkeys-v1.2.0.js');
const BUILT_FILE = path.join(RULES, MANIFEST['ofp-flightkeys'].file);   // v1.3.0, built in
const BUILT_SRC  = fs.readFileSync(BUILT_FILE, 'utf8');
const OLD_FILE = path.join(ROOT, 'test', 'oracle', 'ofp-flightkeys-v1.1.1.js');
const NEW_SRC  = fs.readFileSync(NEW_FILE, 'utf8');
const OLD_SRC  = fs.readFileSync(OLD_FILE, 'utf8');
const mod      = require(NEW_FILE);    // v1.2.0, frozen (built in from Sprint 1b PR-2 to item 5 PR 3)
const v111     = require(OLD_FILE);    // v1.1.1, frozen (built in until Sprint 1b PR-2)
const OPTS     = {
  icaoFpl:         require(path.join(RULES, MANIFEST['icao-fpl'].file)),
  aircraftProfile: require(path.join(RULES, MANIFEST['aircraft-profile'].file)),
  notamRules:      require(path.join(RULES, MANIFEST['notam-rules'].file)),
  parseNatTrack:   require(path.join(RULES, MANIFEST['nat-rules'].file)).parseNatTrack,
};
const HTML  = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sha   = s => crypto.createHash('sha256').update(s).digest('hex');
const j     = x => JSON.stringify(x);
const parse = (inp, m = mod) => m.parseFlightKeys(inp, OPTS);
const r3    = x => Math.round(x * 1000) / 1000;
const noTop = s => { const { headingTop, ...r } = s; return r; };   // eslint-disable-line no-unused-vars
const LANDING = ['ofp', 'notamBriefing', 'weatherBriefing', 'nat', 'wxCharts', 'tlr', 'va', 'charts', 'companyNotams', 'hazardBriefing'];

// ══ TC-187-001 … 003 module ══════════════════════════════════════════════════════════════════════

test('TC-187-001 identity: v1.2.0, contract 2.6, frozen in test/oracle (replaced by v1.3.0 under ofp-flightkeys); v1.1.1 frozen in test/oracle; others as pinned; a changed byte is caught', () => {
  assert.deepEqual([mod.RULESET_TYPE, mod.OFP_FORMAT, mod.RULESET_VERSION, mod.SCHEMA_VERSION, mod.CONTRACT_VERSION], ['ofp', 'flightkeys', '1.2.0', 2, '2.6']);
  const e = MANIFEST['ofp-flightkeys'];
  assert.deepEqual(Object.keys(e), ['version', 'file', 'sha256']);
  assert.equal(sha(fs.readFileSync(NEW_FILE)), 'a15332969581ceefebef34eccf65fe8b8c08a86a23780cd9488f4628b1e40feb', 'test/oracle/ofp-flightkeys-v1.2.0.js = the v1.2.0 bytes of the module PR (#91) = the Drive master');
  assert.deepEqual([e.version, e.file], ['1.3.0', 'ofp-flightkeys/ofp-flightkeys-v1.3.0.js'], 'item 5 PR 3: v1.3.0 replaced v1.2.0 under ofp-flightkeys');
  assert.equal(sha(fs.readFileSync(BUILT_FILE)), e.sha256, 'the module file = the manifest SHA-256');
  assert.deepEqual(fs.readdirSync(path.join(RULES, 'ofp-flightkeys')).filter(f => f.endsWith('.js')), ['ofp-flightkeys-v1.3.0.js'], 'one module file in rules/ofp-flightkeys (v1.2.0 and v1.1.1 out)');
  assert.deepEqual(NOT_BUILT_IN, [], 'F-158 PR 2: NOTAM v1.15.0 is built in; no *-next key is declared (D90, D96)');
  assert.deepEqual(Object.keys(MANIFEST).filter(k => /-next$/.test(k)), NOT_BUILT_IN, 'no *-next key but the declared ones');
  assert.deepEqual(fs.readdirSync(RULES).filter(d => /-next$/.test(d)), NOT_BUILT_IN, 'no *-next folder but the declared ones');
  // v1.1.1: frozen in test/oracle, byte for byte (the bytes of the DEF-013 module PR, built in by its integration PR)
  assert.equal(v111.RULESET_VERSION, '1.1.1');
  assert.equal(sha(fs.readFileSync(OLD_FILE)), 'dbe3ee963ed003fd462ea1cdaabcb8188ca98adfd4229c3f7ebb28dd05e1415c', 'test/oracle/ofp-flightkeys-v1.1.1.js = v1.1.1 byte for byte');
  const pinned = {
    'ofp-navblue':      ['2.0.1',  'f7dd7b28f2c61555a1cdfd9a21d601bd6c10ddc0af3d3df890d53541079c6025'],
    'nat-rules':        ['1.2.0',  'a0ed2a31a344680424e96fd31d3046ac8cd65244e58cebd553fe5021fa2ca80d'],
    'notam-rules':      ['1.15.0', '314a59f55b2e55e067b7b0ee8451988018cd158a685eca52cc2f92843978aa8e'],   // F-158 PR 2: v1.15.0 built in
    'icao-fpl':         ['1.0.0',  'd7b432506f32a3675ce3ffa68a07b7e194ed523c9e8dcbd3177f78da36d49ad2'],
    'aircraft-profile': ['1.0.0',  '7ca993193303228d595454ac5bf24ee82eddb9ae1fecc56ad7176dad238a4be5'],
    'advisory-rules':   ['1.1.0',  'bf6b11ed65c9600e2d4f0ded8614dd2c7944bb17ad60efc50e38268c415ecef2'],
  };
  for (const [k, v] of Object.entries(pinned)) assert.deepEqual([MANIFEST[k].version, MANIFEST[k].sha256], v, k);
  assert.equal(checkRules(ROOT).ok, true);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tc187-'));
  try {   // NEGATIVE: one changed byte in a copy of rules/ → the manifest check fails
    fs.cpSync(RULES, path.join(tmp, 'rules'), { recursive: true });
    fs.appendFileSync(path.join(tmp, 'rules', e.file), ' ');
    const c = checkRules(tmp);
    assert.equal(c.ok, false);
    assert.ok(c.errors.some(x => /ofp-flightkeys.*does not match the manifest/.test(x)), c.errors.join('; '));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('TC-187-002 replaced (item 5 PR 3): index.html carries v1.3.0 once and neither v1.2.0 nor v1.1.1; build = index.html', () => {
  assert.equal(HTML.split(BUILT_SRC).length, 2, 'index.html carries v1.3.0 once, byte for byte');
  assert.ok(!HTML.includes(NEW_SRC), 'v1.2.0 is not in index.html');
  assert.ok(!HTML.includes(OLD_SRC), 'v1.1.1 is not in index.html');
  assert.ok(!HTML.includes("const RULESET_VERSION  = '1.1.1';"), 'no v1.1.1 version line');
  assert.ok(!HTML.includes("const RULESET_VERSION  = '1.2.0';"), 'no v1.2.0 version line');
  assert.ok(HTML.includes("const RULESET_VERSION  = '1.3.0';") && HTML.includes('_chartRuns'), 'the v1.2.0 chart code (kept in v1.3.0) is in index.html');
  assert.equal(MODULES.filter(m => m && m.rule === 'ofp-flightkeys').length, 1);
  assert.equal(MODULES.filter(m => m && /-next$/.test(m.rule)).length, 0, 'build/build.js builds no -next module');
  assert.equal(sha(assemble(ROOT)), sha(fs.readFileSync(path.join(ROOT, 'index.html'))), 'the build = the committed index.html');
});

// Top-level declarations ("function x" / "const X" at column 0) → { name: code without comment lines }.
function decls(src) {
  const out = {};
  let name = null, buf = [];
  const flush = () => { if (name) out[name] = buf.filter(l => !/^\s*(?:\/\/|\/\*\*|\*)/.test(l)).join('\n').replace(/\s+\/\/[^'"`\n]*$/gm, ''); };
  for (const l of src.split('\n')) {
    const m = /^(?:function\s+(\w+)|const\s+(\w+))/.exec(l);
    if (m) { flush(); name = m[1] || m[2]; buf = []; }
    if (name) buf.push(l);
  }
  flush();
  return out;
}

test('TC-187-003 the code differs from v1.1.1 only in the declared declarations; PATTERNS and schema lists identical', () => {
  const a = decls(OLD_SRC), b = decls(NEW_SRC);
  assert.deepEqual(Object.keys(b).filter(k => !(k in a)).sort(), ['_badgeTop', '_chartRuns', '_headingLines', '_headingTop', '_inputPage', '_lineTopOf', '_topFraction'], 'new declarations');
  assert.deepEqual(Object.keys(a).filter(k => !(k in b)), [], 'nothing removed');
  assert.deepEqual(Object.keys(a).filter(k => a[k] !== b[k]).sort(), ['CONTRACT_VERSION', 'RULESET_VERSION', '_readSections', 'inputFromExtractor'], 'changed declarations (comments aside)');
  assert.equal(j(Object.entries(mod.PATTERNS).map(([k, v]) => [k, String(v)])), j(Object.entries(v111.PATTERNS).map(([k, v]) => [k, String(v)])), 'PATTERNS identical');
  for (const k of ['CORE_FIELDS', 'EXTENSION_FIELDS', 'AIRPORT_EXTENSION_FIELDS', 'DDG_EXTENSION_FIELDS', 'CREW_EXTENSION_FIELDS', 'DEFERRED_FIELDS']) assert.equal(j(mod[k]), j(v111[k]), k);
  assert.deepEqual(mod.validateSchema(), { valid: true, errors: [] });
  assert.ok(!/\badd\(|findings\.push/.test(b._chartRuns + b._headingLines + b._topFraction + b._headingTop + b._lineTopOf + b._badgeTop), 'the new code adds no finding');
});

// ══ fixtures ════════════════════════════════════════════════════════════════════════════════════

const FIX = findFixtures(process.env.PB_FIXTURES || null);
const fixtureTest = (name, fn) => test(name, async () => { assert.ok(FIX, 'fixtures not found (set PB_FIXTURES or clone pilotbrief-fixtures beside the repo)'); return fn(); });
const LBL = Object.fromEntries(Object.entries(require('./data/ofp-flightkeys-v0.3.0-baseline.json').fixtures).map(([id, b]) => [id, b.label]));
const stripFlag = items => Object.assign({}, items, { pages: items.pages.map(p => { const { hasImage, ...q } = p; return q; }) });   // eslint-disable-line no-unused-vars
let _fk = null;
function fk() {
  if (_fk) return _fk;
  _fk = readManifest(FIX).fixtures.filter(f => f.format === 'flightkeys').map(fx => {
    const text = fs.readFileSync(path.join(FIX, fx.files.text), 'utf8'), items = JSON.parse(fs.readFileSync(path.join(FIX, fx.files.items), 'utf8'));
    return { fx, lbl: LBL[fx.id], text, items, a: parse(v111.inputFromExtractor(text, items), v111), b: parse(mod.inputFromExtractor(text, items)) };
  }).sort((x, y) => x.lbl.localeCompare(y.lbl));
  return _fk;
}
const one = (r, id) => r.sections.filter(s => s.id === id);

// Scoping report §3.2 "Every pill's landing per package": start pages (null = no section).
//            OFP NOTAMS WX  NAT   WXC   TLR   VA  Jepp
const START = {
  L01: [2,  9, 15, null, 24, 20, 19, null], L02: [2, 34, 49, null, 76, 70, 69, null], L03: [2, 14, 24, null, 44, 41, 40, null],
  L04: [2,  9, 15, null, 22, 19, 18, null], L05: [2,  8, 14, null, 25, 21, 20, null], L06: [2, 11, 18, null, 26, 23, 22, null],
  L07: [2, 12, 19, null, 25, 22, 21, null], L08: [2, 11, 18, 29, 36, 32, 31, null],   L09: [2, 15, 24, null, 42, 38, 35, 36],
  L10: [2, 13, 20, null, 32, 28, 27, null], L11: [2, 13, 24, 29, 35, 32, 31, null],   L12: [2, 11, 19, 25, 33, 29, 28, null],
  L13: [2, 18, 30, null, 44, 41, 38, 39],   L14: [2, 15, 31, null, 53, 49, 48, null], L15: [2, 11, 22, null, 36, 32, 31, null],
  L16: [2, 13, 21, null, 32, 36, 31, null], L17: [2, 14, 31, null, 39, 36, 35, null], L18: [2, 12, 26, null, 41, 47, 40, null],
  L19: [2, 10, 21, null, 34, 30, 29, null], L20: [2, 34, 49, null, 75, 71, 70, null], L21: [2, 25, 28, null, 35, 32, 31, null],
  L22: [2, 28, 36, 41, 47, 44, 43, null],   L23: [2, 27, 34, 40, 46, 43, 42, null],
  T1:  [2, 14, 28, null, null, null, 34, null], T2: [2, 12, 21, null, null, null, 24, null], T3: [2, 12, 27, null, null, null, 42, null],
};
const COLS = ['ofp', 'notamBriefing', 'weatherBriefing', 'nat', 'wxCharts', 'tlr', 'va', 'charts'];
// Scoping §3.2: the NOTAMS badge per package (column, top to 3 decimals); every other pill one value.
const NOTAMS = {
  L01: ['R', 0.163], L02: ['L', 0.047], L03: ['R', 0.483], L04: ['R', 0.047], L05: ['R', 0.260], L06: ['R', 0.639], L07: ['L', 0.739],
  L08: ['L', 0.483], L09: ['L', 0.066], L10: ['R', 0.522], L11: ['L', 0.868], L12: ['R', 0.114], L13: ['R', 0.727], L14: ['L', 0.309],
  L15: ['R', 0.833], L16: ['R', 0.047], L17: ['L', 0.606], L18: ['R', 0.671], L19: ['R', 0.358], L20: ['L', 0.639], L21: ['L', 0.082],
  L22: ['L', 0.163], L23: ['R', 0.652], T1: ['R', 0.328], T2: ['L', 0.852], T3: ['R', 0.231],
};
const TOP = { ofp: 0.073, weatherBriefing: 0.047, nat: 0.065, tlr: 0.058, va: 0.042, charts: 0.120 };
// Scoping §2.1: the chart runs (first–last PDF page).
const RUNS = {
  L01: [[24, 25]], L02: [[76, 83]], L03: [[44, 47]], L04: [[22, 24]], L05: [[25, 27]], L06: [[26, 31]], L07: [[25, 27]], L08: [[36, 44]],
  L09: [[42, 45]], L10: [[32, 37]], L11: [[35, 40]], L12: [[33, 40]], L13: [[44, 47]], L14: [[53, 60]], L15: [[36, 41]],
  L16: [[32, 35], [39, 42]], L17: [[39, 46]], L18: [[41, 46], [51, 56]], L19: [[34, 39]], L20: [[75, 82]], L21: [[35, 40]],
  L22: [[47, 52]], L23: [[46, 53]], T1: [], T2: [], T3: [],
};
// Brief Objective 3a (scoping §1.2): the page today's INTAMS pill lands on.
const INTAMS = { L01: 8, L02: 32, L03: 13, L04: 8, L05: 7, L06: 10, L07: 11, L08: 10, L09: 13, L10: 12, L11: 12, L12: 10, L13: 17,
  L14: 13, L15: 10, L16: 12, L17: 13, L18: 11, L19: 9, L20: 32, L21: 23, L22: 26, L23: 26, T1: 13, T2: 11, T3: 11 };

fixtureTest('TC-187-010 rule 16 on all 26: every field but sections byte-identical to v1.1.1 (flag present and removed); findings identical; sections = v1.1.1 + headingTop (+ wxCharts with the flag)', () => {
  assert.equal(fk().length, 26);
  for (const { lbl, text, items, a, b } of fk()) {
    const c = parse(mod.inputFromExtractor(text, stripFlag(items)));
    for (const r of [b, c]) {
      assert.deepEqual(Object.keys(r), Object.keys(a), `${lbl}: keys, same order`);
      for (const k of Object.keys(a)) if (k !== 'sections') assert.equal(j(r[k]), j(a[k]), `${lbl}: ${k} byte-identical`);
      assert.equal(j(r.findings), j(a.findings), `${lbl}: no new, no changed finding`);
      for (const s of r.sections) assert.deepEqual(Object.keys(s), ['id', 'title', 'startPage', 'endPage', 'anchor', 'headingTop'], `${lbl}: headingTop the one added key, last`);
    }
    assert.equal(j(c.sections.map(noTop)), j(a.sections), `${lbl}: no flag → v1.1.1's sections entry by entry`);
    assert.ok(!c.sections.some(s => s.id === 'wxCharts'), `${lbl}: no flag → no wxCharts`);
    assert.equal(j(b.sections.filter(s => s.id !== 'wxCharts')), j(c.sections), `${lbl}: the flag adds only wxCharts entries`);
    assert.equal(j(b.sections), j(b.sections.slice().sort((x, y) => x.startPage - y.startPage || x.endPage - y.endPage)), `${lbl}: page order`);
  }
});

fixtureTest('TC-187-011 start pages on all 26 = the scoping table; absent sections absent; anchor words elsewhere move nothing', () => {
  const n = { nat: 0, tlr: 0, charts: 0, wxCharts: 0 };
  for (const { lbl, b } of fk()) {
    COLS.forEach((id, k) => {
      const s = one(b, id), want = START[lbl][k];
      if (want === null) { assert.equal(s.length, 0, `${lbl}: no ${id} section`); return; }
      if (id in n) n[id]++;
      assert.equal(s[0].startPage, want, `${lbl}: ${id} starts on p${want}`);
      if (id !== 'wxCharts') assert.equal(s.length, 1, `${lbl}: one ${id} section`);
    });
    // the anchor words printed elsewhere (OFP heading on p1 and in the Company NOTAMs; VA / Jepp words in NOTAMs)
    assert.ok(one(b, 'ofp')[0].startPage === 2 && one(b, 'hscn')[0].startPage === 1, `${lbl}: the OFP is not p1`);
  }
  assert.deepEqual(n, { nat: 5, tlr: 23, charts: 2, wxCharts: 23 }, 'NAT 5, TLR 23, Jepp 2, WX Charts 23 packages');
});

// Independent position reading (test code): items of a page grouped into lines by column (briefing pages: the
// halves below the 27.5 pt header band; text pages: none) and baseline (2 pt); the top of an item = y − h.
function linesOf(pg, twoCol) {
  const its = pg.items.filter(i => i.str.trim() && (!twoCol || (i.y >= 27.5 && i.y <= 571.6)));
  const cols = twoCol ? [its.filter(i => i.x < pg.width / 2), its.filter(i => i.x >= pg.width / 2)] : [its];
  const out = [];
  cols.forEach((c, ci) => {
    const rows = [];
    for (const i of c.slice().sort((p, q) => p.y - q.y || p.x - q.x)) {
      const r = rows[rows.length - 1];
      if (r && Math.abs(i.y - r.y) <= 2) r.items.push(i); else rows.push({ col: twoCol ? 'LR'[ci] : 'P', y: i.y, items: [i] });
    }
    out.push(...rows);
  });
  return out.map(r => Object.assign(r, { key: r.items.slice().sort((p, q) => p.x - q.x).map(i => i.str).join('').replace(/\s+/g, ''), top: Math.min(...r.items.filter(i => i.h > 0).map(i => i.y - i.h)) / pg.height }));
}
const pageOf = (items, n) => items.pages.find(p => p.n === n);
// Every airport badge on a page: a 4-character item beside an "APT" item (same baseline ±2 pt, starting at most
// 10 pt to its right), in reading order (left column, then right; top to bottom).
function badges(pg) {
  const apt = pg.items.filter(i => i.str.trim() === 'APT');
  const c = pg.items.filter(i => /^[A-Z0-9]{4}$/.test(i.str.trim()) && apt.some(a => Math.abs(a.y - i.y) <= 2 && i.x - a.x >= 0 && i.x - a.x <= 10));
  const col = i => (i.x < pg.width / 2 ? 0 : 1);
  return c.sort((p, q) => col(p) - col(q) || p.y - q.y).map(i => ({ icao: i.str.trim(), col: 'LR'[col(i)], top: (i.y - i.h) / pg.height, h: i.h }));
}

fixtureTest('TC-187-012 headingTop on all 26 = the scoping values (3 decimals) and = the heading item top over page height, computed here; first badge, its column; wxCharts 0; pacots null', () => {
  const side = { L: 0, R: 0 };
  let second = 0;
  for (const { lbl, items, b } of fk()) {
    for (const s of b.sections) {
      if (s.id === 'pacots') { assert.equal(s.headingTop, null, `${lbl}: pacots null (no landing)`); continue; }
      if (s.id === 'wxCharts') { assert.equal(s.headingTop, 0, `${lbl}: wxCharts 0 (page top)`); continue; }
      assert.equal(typeof s.headingTop, 'number', `${lbl}: ${s.id} heading found`);
      assert.ok(s.headingTop > 0 && s.headingTop < 1, `${lbl}: ${s.id} a fraction of the page`);
      const pg = pageOf(items, s.startPage);
      if (s.id === 'notamBriefing' || s.id === 'weatherBriefing') {
        const bs = badges(pg);
        assert.ok(bs.length >= 1 && bs[0].h > 15 && bs[0].icao === s.anchor.slice(3), `${lbl}: ${s.id} the first badge on the page is the first block's, printed large`);
        assert.equal(s.headingTop, bs[0].top, `${lbl}: ${s.id} = the first block's badge top`);
        if (bs.length > 1) { second++; assert.notEqual(s.headingTop, bs[1].top, `${lbl}: ${s.id} not the second block's badge`); }
        if (s.id === 'notamBriefing') { side[bs[0].col]++; assert.deepEqual([bs[0].col, r3(s.headingTop)], NOTAMS[lbl], `${lbl}: NOTAMS column and top (scoping)`); }
        else assert.equal(r3(s.headingTop), TOP.weatherBriefing, `${lbl}: WX top (scoping)`);
        continue;
      }
      const two = ['hscn', 'companyNotams', 'hazardBriefing', 'va'].includes(s.id);
      const line = linesOf(pg, two).find(l => l.key.includes(s.anchor.replace(/\s+/g, '')));
      assert.ok(line, `${lbl}: ${s.id} a line holds the anchor`);
      assert.equal(s.headingTop, line.top, `${lbl}: ${s.id} = the first anchor line's top (y − h) / height`);
      assert.notEqual(s.headingTop, line.items[0].y / pg.height, `${lbl}: ${s.id} not the baseline`);
      if (s.id in TOP) assert.equal(r3(s.headingTop), TOP[s.id], `${lbl}: ${s.id} top (scoping)`);
    }
  }
  assert.deepEqual(side, { L: 11, R: 15 }, 'NOTAMS badge: right column 15, left 11 (scoping §3.2)');
  assert.ok(second > 0, 'some start pages print a second airport block (the negative is exercised)');
});

fixtureTest('TC-187-013 wxCharts on the 26: 142 pages, 25 sections on 23 packages; L16 / L18 two runs, interior first; T1–T3 none; every chart page text-free and flagged', () => {
  let pages = 0, secs = 0;
  for (const { lbl, items, b } of fk()) {
    const w = one(b, 'wxCharts');
    assert.deepEqual(w.map(s => [s.startPage, s.endPage]), RUNS[lbl], `${lbl}: the runs of scoping §2.1`);
    for (const s of w) {
      assert.deepEqual([s.title, s.anchor, s.headingTop], ['SigWx Charts', null, 0]);
      for (let n = s.startPage; n <= s.endPage; n++) { const p = pageOf(items, n); assert.ok(p.items.length === 0 && p.hasImage === true, `${lbl}: p${n} text-free and flagged`); pages++; }
    }
    secs += w.length;
    const flagged = items.pages.filter(p => 'hasImage' in p).map(p => p.n);
    assert.deepEqual(flagged, [].concat(...RUNS[lbl].map(([x, y]) => Array.from({ length: y - x + 1 }, (_, i) => x + i))), `${lbl}: the flag on exactly the chart pages`);
  }
  assert.deepEqual([pages, secs, fk().filter(f => one(f.b, 'wxCharts').length).length], [142, 25, 23]);
  for (const l of ['L16', 'L18']) { const w = one(fk().find(f => f.lbl === l).b, 'wxCharts'); assert.equal(w.length, 2); assert.ok(w[0].startPage < w[1].startPage, `${l}: interior run first in page order`); }
});

// Today's INTAMS pill (src/state.html _bmMap): the children of the top-level outline entries; the first whose title
// matches /Company\s*Notam/i; its destination resolved to a 1-based page. Test only: the module never reads it.
async function intamsPage(pdfjs, file) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  try {
    const outline = await pdf.getOutline();
    const kids = [].concat(...(outline || []).map(e => (e.items && e.items.length ? e.items : [])));
    const hit = kids.find(k => /Company\s*Notam/i.test(k.title));
    if (!hit) return null;
    const dest = typeof hit.dest === 'string' ? await pdf.getDestination(hit.dest) : hit.dest;
    return Array.isArray(dest) && dest[0] ? (await pdf.getPageIndex(dest[0])) + 1 : null;
  } finally { await pdf.destroy(); }
}

fixtureTest('TC-187-014 INTAMS (Q15): companyNotams.startPage = the page today\'s INTAMS pill lands on, 26/26 (re-derived from each PDF outline here)', async () => {
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
  for (const { fx, lbl, b } of fk()) {
    const cn = one(b, 'companyNotams');
    assert.equal(cn.length, 1, `${lbl}: a Company NOTAMs section`);
    const today = await intamsPage(pdfjs, path.join(FIX, fx.files.pdf));
    assert.equal(today, INTAMS[lbl], `${lbl}: today's INTAMS pill page (outline) = scoping §1.2`);
    assert.equal(cn[0].startPage, today, `${lbl}: companyNotams starts where today's INTAMS pill lands`);
    assert.equal(r3(cn[0].headingTop), 0.045, `${lbl}: the COMPANY NOTAMS heading top`);
  }
});

fixtureTest('TC-187-015 SIGMET (Q18): hazardBriefing on 26/26, after the airport weather, its heading (the first FIR block name line) found', () => {
  for (const { lbl, items, b } of fk()) {
    const h = one(b, 'hazardBriefing'), w = one(b, 'weatherBriefing')[0];
    assert.equal(h.length, 1, `${lbl}: one hazardBriefing`);
    assert.ok(h[0].startPage >= w.startPage && h[0].startPage <= w.endPage, `${lbl}: inside the Weather Briefing document`);
    assert.equal(typeof h[0].headingTop, 'number', `${lbl}: heading found`);
    const line = linesOf(pageOf(items, h[0].startPage), true).find(l => l.key === h[0].anchor.replace(/\s+/g, ''));
    assert.ok(line && line.top === h[0].headingTop, `${lbl}: = the FIR name line exactly`);
  }
});

fixtureTest('TC-187-016 E-12 condition 2: null headingTop on the 26 = the pacots sections only; every landing section has its heading', () => {
  const nulls = [];
  for (const { lbl, b } of fk()) for (const s of b.sections) if (s.headingTop === null) nulls.push(`${lbl}:${s.id}`);
  assert.ok(nulls.every(x => x.endsWith(':pacots')), nulls.join(', '));
  assert.equal(nulls.length, 13, 'the 13 PACOTS sets on 10 packages');
  assert.equal(new Set(nulls.map(x => x.split(':')[0])).size, 10);
  for (const { lbl, b } of fk()) for (const s of b.sections) if (LANDING.includes(s.id)) assert.notEqual(s.headingTop, null, `${lbl}: ${s.id}`);
});

fixtureTest('TC-187-017 the module never reads the outline: meta.outline removed from every items file → identical output', () => {
  for (const { lbl, text, items, b } of fk()) {
    const noOutline = Object.assign({}, items, { meta: Object.assign({}, items.meta, { outline: undefined }) });
    delete noOutline.meta.outline;
    assert.equal(j(parse(mod.inputFromExtractor(text, noOutline))), j(b), lbl);
  }
  assert.ok(!/getOutline|\.outline\b/.test(NEW_SRC), 'no outline in the module source');
});

// ══ SYNTHETIC briefing pages (D87: made-up identifiers) ═══════════════════════════════════════════

const W = 841.889, H = 595.275, LC = 30.346, RC = 430.03;
const T = (str, x, y, h = 8) => ({ str, x, y, w: str.length * 4.8, h, font: 'f8' });
const page = (items, uuid) => ({ width: W, height: H, items: [T('TST0001/KAAA-KBBB/2026-03-08/N000ZZ', 28.346, 19.877), T('2026-Mar-08 08:17', 747.2, 19.877),
  ...items, T('Page 1 of 1', 28.346, 579.398), T(uuid, 671.1, 579.398)] });
// An airport block at column base c, name line baseline y: name/role line, the APT line (the small "APT" label and the
// ICAO badge, 24 pt), a centred category or WX heading, one body line.
const apt = (c, y, code, icao, role, head = 'RUNWAY', bodyLine = 'RWY 01/19 CLSD') => [
  T(`${code} - TESTPORT INTL`, c + 86.6, y, 9), T(`${role} 08 17:00 - 08 19:00`, c + 246, y, 9),
  T('APT', c + 9.7, y + 10.16, 9), T(icao, c + 12.6, y + 10.75, 24),
  T(head, c + 170, y + 30), T(bodyLine, c, y + 40)];
const fir = (c, y, name, code) => [T(name, c + 86.6, y, 9), T('FIR', c + 9.7, y + 8.8, 9), T(code, c + 12.6, y + 10.7, 24), T('SIGMET', c + 170, y + 30), T('NIL', c, y + 40)];
const top = (y, h) => (y - h) / H;
const NOTAM_UUID = '00000000-0000-4000-8000-0000000000b1', WX_UUID = '00000000-0000-4000-8000-0000000000c1';
// A NOTAM Briefing page (Company NOTAMs heading, a Company NOTAM line, then blocks) and a Weather Briefing page.
const notamDoc = (blocks, cnText = ['GENERAL', 'A0001/26 TEST COMPANY NOTAM']) => page([T('COMPANY NOTAMS', LC + 141.7, 38.55, 12),
  ...cnText.map((t, k) => T(t, LC + (k ? 0 : 172), 50.4 + k * 9.6)), ...blocks], NOTAM_UUID);
const wxDoc = (withFir = true) => page([...apt(LC, 41, 'AAA', 'KAAA', 'DEPARTURE', 'TAF', 'TAF KAAA 081100Z 0812/0912 24010KT P6SM SKC'),
  ...(withFir ? fir(LC, 200, 'TESTLAND FIR', 'ZZZZ') : [])], WX_UUID);
const chart = () => ({ width: W, height: H, items: [] });
// SYNTHETIC package: cover + release (p1–5), NOTAM p6, WX p7, then the extra pages; flags set by `flags` (PDF page → value).
function synth(extra = [], o = {}) {
  const inp = S5.input(S5.release(), [o.notam || notamDoc(apt(RC, 120, 'AAA', 'KAAA', 'DEPARTURE')), o.wx || wxDoc(o.fir !== false), ...extra]);
  for (const [n, v] of Object.entries(o.flags || {})) inp.pages[+n - 1].hasImage = v;
  return inp;
}

test('TC-187-020 SYNTHETIC charts: an interior and a trailing run → two wxCharts sections, first in page order; title, anchor null, headingTop 0', () => {
  // p8–9 charts, p10 a VA page (text), p11–12 charts
  const inp = synth([chart(), chart(), S5.vaPage(S5.VA_NONE_LINES), chart(), chart()], { flags: { 8: true, 9: true, 11: true, 12: true } });
  const r = parse(inp);
  assert.deepEqual(one(r, 'wxCharts'), [
    { id: 'wxCharts', title: 'SigWx Charts', startPage: 8, endPage: 9, anchor: null, headingTop: 0 },
    { id: 'wxCharts', title: 'SigWx Charts', startPage: 11, endPage: 12, anchor: null, headingTop: 0 }]);
  assert.ok(r.sections.findIndex(s => s.id === 'wxCharts') < r.sections.findIndex(s => s.id === 'va'), 'the interior run comes first, in page order');
  // the page number is the input's page, never the array index: a renumbered input moves the run with it
  const shifted = synth([chart(), chart()], { flags: { 8: true, 9: true } });
  shifted.pages = shifted.pages.map(p => Object.assign({}, p, { page: p.page + 100 }));
  assert.deepEqual(one(parse(shifted), 'wxCharts').map(s => [s.startPage, s.endPage]), [[108, 109]], 'run pages follow pages[].page');
  // a single chart page is a run of one
  assert.deepEqual(one(parse(synth([chart()], { flags: { 8: true } })), 'wxCharts').map(s => [s.startPage, s.endPage]), [[8, 8]]);
});

test('TC-187-021 SYNTHETIC / NEGATIVES of the chart rule: no flag; flag + text; blank page hasImage false; truthy non-true flag; flag absent everywhere = v1.1.1', () => {
  const pages = [chart(), chart(), chart(), chart()];   // p8 … p11
  // text-free page without the flag (p8), with hasImage false (p9), with the string 'true' (p10), with 1 (p11) → none
  const r = parse(synth(pages, { flags: { 9: false, 10: 'true', 11: 1 } }));
  assert.deepEqual(one(r, 'wxCharts'), [], 'only hasImage === true on a text-free page makes a chart page');
  // the flag on a page WITH text is not a chart page (the VA page p8 flagged)
  const t = parse(synth([S5.vaPage(S5.VA_NONE_LINES), chart()], { flags: { 8: true, 9: true } }));
  assert.deepEqual(one(t, 'wxCharts').map(s => [s.startPage, s.endPage]), [[9, 9]], 'a flagged page with text is not a chart page; it ends no run into itself');
  // the flag absent everywhere → v1.1.1's sections + headingTop, no wxCharts
  const inp = synth([chart(), chart()]);
  const a = parse(inp, v111), b = parse(inp);
  assert.equal(j(b.sections.map(noTop)), j(a.sections));
  assert.equal(j(b.findings), j(a.findings));
  // positive control: the same pages flagged are charts
  assert.equal(one(parse(synth([chart(), chart()], { flags: { 8: true, 9: true } })), 'wxCharts').length, 1);
  // inputFromExtractor copies a boolean flag only
  const doc = { pages: [{ n: 1, width: 1, height: 1, items: [], hasImage: true }, { n: 2, width: 1, height: 1, items: [], hasImage: false }, { n: 3, width: 1, height: 1, items: [], hasImage: 'yes' }, { n: 4, width: 1, height: 1, items: [] }] };
  assert.deepEqual(mod.inputFromExtractor('', doc).pages.map(p => p.hasImage), [true, false, undefined, undefined]);
  assert.deepEqual(mod.inputFromExtractor('', doc).pages.map(p => 'hasImage' in p), [true, true, false, false]);
});

fixtureTest('TC-187-021b fixture NEGATIVES: a chart page given text, and the flag removed from one page, split / shorten the run', () => {
  const L16 = fk().find(f => f.lbl === 'L16');
  const items = JSON.parse(j(L16.items));
  pageOf(items, 33).items.push({ str: 'X', x: 10, y: 10, w: 5, h: 8, font: 'f' });   // flag + text on p33
  delete pageOf(items, 40).hasImage;                                                    // text-free, no flag on p40
  assert.deepEqual(one(parse(mod.inputFromExtractor(L16.text, items)), 'wxCharts').map(s => [s.startPage, s.endPage]), [[32, 32], [34, 35], [39, 39], [41, 42]]);
});

test('TC-187-022 SYNTHETIC badge: first block right column and left column; the second block\'s badge is never used; (y − h) / height', () => {
  // right column first (the left holds the Company NOTAMs), a second block lower in the right column
  const right = parse(synth([], { notam: notamDoc([...apt(RC, 120, 'AAA', 'KAAA', 'DEPARTURE'), ...apt(RC, 300, 'BBB', 'KBBB', 'DESTINATION')]) }));
  const nb = one(right, 'notamBriefing')[0];
  assert.deepEqual([nb.startPage, nb.anchor], [6, 'APTKAAA']);
  assert.equal(nb.headingTop, top(120 + 10.75, 24), 'right column: the badge top');
  assert.notEqual(nb.headingTop, top(300 + 10.75, 24), 'not the second block');
  assert.notEqual(nb.headingTop, top(120, 9), 'not the name line');
  assert.notEqual(nb.headingTop, (120 + 10.75) / H, 'not the badge baseline');
  // left column first (below the Company NOTAMs), a second block in the right column HIGHER on the page
  const left = parse(synth([], { notam: notamDoc([...apt(LC, 300, 'AAA', 'KAAA', 'DEPARTURE'), ...apt(RC, 60, 'BBB', 'KBBB', 'DESTINATION')]) }));
  const nl = one(left, 'notamBriefing')[0];
  assert.equal(nl.anchor, 'APTKAAA');
  assert.equal(nl.headingTop, top(300 + 10.75, 24), 'left column first in reading order: its badge');
  assert.notEqual(nl.headingTop, top(60 + 10.75, 24), 'never the right column\'s block, even when higher');
  // the Weather Briefing: the first block's badge; the hazard: the FIR name line (anchor-line rule)
  const wx = one(right, 'weatherBriefing')[0], hz = one(right, 'hazardBriefing')[0];
  assert.deepEqual([wx.startPage, wx.headingTop], [7, top(41 + 10.75, 24)]);
  assert.deepEqual([hz.startPage, hz.anchor, hz.headingTop], [7, 'TESTLAND FIR', top(200, 9)]);
  const cn = one(right, 'companyNotams')[0];
  assert.deepEqual([cn.startPage, cn.headingTop], [6, top(38.55, 12)]);
});

test('TC-187-023 heading not found → headingTop null and NO finding (synthetic)', () => {
  // the badge item carries no numeric height: the block is read, its heading position is not
  const inp = synth([]);
  const k = inp.pages[5].items.findIndex(i => i.str === 'KAAA' && i.h === 24);
  assert.ok(k >= 0);
  const base = parse(inp);
  inp.pages[5].items[k] = Object.assign({}, inp.pages[5].items[k], { h: undefined });
  const r = parse(inp);
  assert.equal(one(r, 'notamBriefing')[0].headingTop, null);
  assert.equal(one(r, 'notamBriefing')[0].startPage, 6, 'the section stays');
  assert.equal(j(r.findings), j(base.findings), 'no finding added');
  // the release title line removed from the positions only: the ofp section stays (read from the text), heading null
  const inp2 = synth([]);
  inp2.pages[1].items = inp2.pages[1].items.filter(i => !/^OPERATIONAL FLIGHT PLAN/.test(i.str));
  const r2 = parse(inp2), base2 = parse(synth([]));
  assert.deepEqual([one(r2, 'ofp')[0].startPage, one(r2, 'ofp')[0].headingTop], [2, null]);
  assert.equal(j(r2.findings), j(base2.findings), 'no finding added');
  assert.equal(typeof one(base2, 'ofp')[0].headingTop, 'number', 'positive control: found with the line');
});

fixtureTest('TC-187-023b heading not found on a fixture → null, no finding: the L01 NOTAMS badge without a height', () => {
  const L01 = fk().find(f => f.lbl === 'L01');
  const items = JSON.parse(j(L01.items));
  const nb = one(L01.b, 'notamBriefing')[0];
  const it = pageOf(items, nb.startPage).items.find(i => i.str.trim() === nb.anchor.slice(3) && i.h > 15);
  delete it.h;
  const r = parse(mod.inputFromExtractor(L01.text, items));
  assert.deepEqual([one(r, 'notamBriefing')[0].startPage, one(r, 'notamBriefing')[0].headingTop], [nb.startPage, null]);
  assert.equal(j(r.findings), j(L01.b.findings));
});

test('TC-187-024 SYNTHETIC absent sections: no FIR block → no hazardBriefing; no NAT / TLR / Jepp page → none', () => {
  const r = parse(synth([], { fir: false }));
  assert.equal(one(r, 'hazardBriefing').length, 0, 'no FIR block, no hazard section');
  assert.equal(one(r, 'weatherBriefing').length, 1, 'positive control: the Weather Briefing is read');
  for (const id of ['nat', 'tlr', 'charts', 'wxCharts', 'pacots']) assert.equal(one(r, id).length, 0, id);
  assert.equal(one(parse(synth([])), 'hazardBriefing').length, 1, 'positive control: with the FIR block');
});

test('TC-187-025 SYNTHETIC anchor words inside NOTAM text move no section and no heading', () => {
  const words = ['VOLCANIC ASH REPORTED NEAR TESTPEAK', '+ JEPPESEN CHART CHANGE', 'OPERATIONAL FLIGHT PLAN AMENDED', 'TAKEOFF AND LANDING REPORT NOTE', 'NAT-TRACKS NOT AVAILABLE'];
  const plain = parse(synth([S5.vaPage(S5.VA_NONE_LINES)]));
  const planted = parse(synth([S5.vaPage(S5.VA_NONE_LINES)], { notam: notamDoc(apt(RC, 120, 'AAA', 'KAAA', 'DEPARTURE'), ['GENERAL', ...words]) }));
  assert.equal(j(planted.sections), j(plain.sections), 'every section and heading as without the words');
  assert.equal(one(planted, 'va')[0].startPage, 8);
  assert.deepEqual([one(planted, 'ofp')[0].startPage, one(planted, 'charts').length, one(planted, 'tlr').length, one(planted, 'nat').length], [2, 0, 0, 0]);
});

test('TC-187-090 fixtures missing → the fixture tests FAIL (never skip)', () => {
  assert.equal(findFixtures('/nonexistent/path/xyz'), findFixtures(null), 'a wrong explicit path falls back to the same search');
  const miss = fixtureTest.toString();
  assert.match(miss, /assert\.ok\(FIX,/);
  assert.ok(!/skip/i.test(miss));
});
