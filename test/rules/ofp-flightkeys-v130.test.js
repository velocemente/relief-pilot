'use strict';
/**
 * Tests for rules/ofp-flightkeys v1.3.0 (item 5 PR 1, OFP Alerts inputs; Exec E-27, O-TBD-5-6 = A). Built into
 * index.html by item 5 PR 3: moved from rules/ofp-flightkeys-next (bytes unchanged). Compared with v1.2.0 (frozen copy
 * test/oracle/ofp-flightkeys-v1.2.0.js).
 *
 *   TC-199-001  identity: v1.3.0, contract 2.7, key ofp-flightkeys (file, SHA-256); v1.2.0 frozen in test/oracle; built in once
 *   TC-199-002  validateSchema: the exports, 22 extensions in order, FINDING_CODES frozen; negatives
 *   TC-199-003  every WARN site in the source has a listed code and its about keys; level, field and message text as
 *               v1.2.0's site; each code belongs to one row; no code of nat-rules or advisory-rules; no format name
 *   TC-199-010  on the 26: identical to v1.2.0 but code / about on WARNs and the two new fields; no new WARN
 *   TC-199-011  on the 26: filed letters on L11 only; an oceanic FIR on L08, L11, L12, L22, L23 only
 *   TC-199-020  SYNTHETIC code / about at run time; INFO findings keep three keys
 *   TC-199-021  SYNTHETIC a page 1 alternate line that cannot be read (F-145)
 *   TC-199-030  SYNTHETIC slot remark not read (F-137)          TC-199-031  the plain "no slot" forms, and what is not one
 *   TC-199-040  SYNTHETIC exemption not read (F-138)
 *   TC-199-050  SYNTHETIC no NOTAM block (F-141)                 TC-199-051  no NOTAM Briefing at all
 *   TC-199-060  SYNTHETIC Dispatch: the new forms (DEF-020)      TC-199-061  a negative for every verb and noun
 *   TC-199-062  SYNTHETIC not read: advise / notify / coordinate, documents, other words between
 *   TC-199-063  SYNTHETIC where a sentence ends                  TC-199-064  the 23 packages with a suggestion unchanged
 *   TC-199-070  SYNTHETIC NAT facts
 *   TC-199-090  fixtures missing → the fixture tests FAIL (never skip)
 *
 * SYNTHETIC cases use made-up identifiers (D87). The fixtures are read, never copied, and cited by label only.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');
const { findFixtures, readManifest } = require('../lib/app-path');
const { MODULES } = require('../../build/build');
const { checkRules } = require('../../build/check-rules');
const { NOT_BUILT_IN } = require('../lib/not-built-in');
const S5 = require('../lib/fk-synth');

const ROOT     = path.resolve(__dirname, '..', '..');
const RULES    = path.join(ROOT, 'rules');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(RULES, 'manifest.json'), 'utf8'));
const req      = k => require(path.join(RULES, MANIFEST[k].file));
const NEW_FILE = path.join(RULES, MANIFEST['ofp-flightkeys'].file);
const NEW_SRC  = fs.readFileSync(NEW_FILE, 'utf8');
const OLD_FILE = path.join(ROOT, 'test', 'oracle', 'ofp-flightkeys-v1.2.0.js');
const OLD_SRC  = fs.readFileSync(OLD_FILE, 'utf8');
const mod      = require(NEW_FILE);           // v1.3.0
const v120     = require(OLD_FILE);           // v1.2.0, frozen
const OPTS     = { icaoFpl: req('icao-fpl'), aircraftProfile: req('aircraft-profile'), notamRules: req('notam-rules'), parseNatTrack: req('nat-rules').parseNatTrack };
const HTML     = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sha      = s => crypto.createHash('sha256').update(s).digest('hex');
const parse    = (inp, m = mod) => m.parseFlightKeys(inp, OPTS);
const warns    = (r, code) => r.findings.filter(f => f.level === 'WARN' && (!code || f.code === code));

// The OFP Alerts table: row → [code, the about keys of its sites]. A site may use fewer keys than listed.
const ROWS = {
  1: ['TKOF-ALTERNATE-MISSING', []], 2: ['EXEMPTION-ALTERNATE-NOT-STATED', []], 3: ['PERMIT-MISSING', ['country', 'permit']],
  6: ['NAT-FILED-DIFFERS', ['ofp', 'fpl']], 8: ['OFP-PAGES-UNREAD', []], 9: ['OFP-COPIES-DIFFER', []], 10: ['REVISION-UNCERTAIN', []],
  11: ['FLIGHT-NUMBER-UNCERTAIN', []], 12: ['FPL-UNREAD', []], 13: ['AIRCRAFT-TYPE-UNKNOWN', []], 14: ['WEIGHT-UNIT-ASSUMED', []],
  15: ['FLIGHT-DATE-DIFFERS', []], 16: ['PAGE-ONE-ITEM-UNREAD', ['item', 'airport']], 17: ['FUEL-ROW-UNREAD', ['row']], 18: ['WEIGHT-ROW-UNREAD', ['row']],
  19: ['REMARKS-UNREAD', []], 20: ['CAT-REMARK-UNREAD', ['airport']], 21: ['ETOPS-ENTRY-UNCERTAIN', []], 22: ['ETOPS-EXIT-OR-RULE-UNREAD', ['item']],
  23: ['ETP-TIME-UNREAD', ['etp']], 24: ['ETOPS-ALTERNATE-WINDOW-UNREAD', ['airport']], 25: ['POR-UNCERTAIN', []], 26: ['NAV-LOG-UNREAD', []],
  27: ['BRIEFING-UNREAD', []], 28: ['BRIEFING-PAGES-UNREAD', ['page']], 29: ['AIRPORT-WEATHER-MISSING', ['airport']], 30: ['NOTAMS-NOT-CUT', ['airport', 'fir']],
  31: ['WEATHER-LINES-UNPLACED', ['airport']], 32: ['EWINS-MORE-THAN-ONE', ['airport']], 33: ['CURFEW-UNCERTAIN', ['airport']], 34: ['CURFEW-UNREAD', ['airport']],
  35: ['NAT-MESSAGE-UNREAD', []], 37: ['MEL-LIST-UNREAD', []], 38: ['PERMIT-LIST-UNREAD', []], 39: ['CREW-LIST-UNREAD', []], 40: ['LANDING-EXPIRY-UNREAD', []],
  41: ['PERFORMANCE-REPORT-INCOMPLETE', []], 42: ['WAKE-UNREAD', []], 43: ['FLIGHT-DATE-UNREAD', []], 44: ['SPECIAL-QUALIFICATION-DIFFERS', []],
  45: ['PAGE-MARGIN-LINE', ['page']], 46: ['AIRPORT-BLOCK-TWICE', ['airport']], 47: ['FIR-NOTAMS-KEPT-TWICE', ['count']],
  48: ['NAT-OTHER-DIRECTION-ONLY', ['printed', 'tmi', 'flight']], 49: ['NAT-MESSAGE-TWICE', ['tmi', 'count']], 50: ['MEL-NOTE-LAYOUT', ['item']],
  61: ['SLOT-UNREAD', []], 62: ['EXEMPTION-UNREAD', []], 63: ['AIRPORT-NOTAMS-MISSING', ['airport']],
};
const CODES = Object.fromEntries(Object.values(ROWS));
const OCEANIC = ['KZWY', 'LPPO', 'CZQX', 'EGGX', 'BIRD'];

// ══ TC-199-001 … 003 module ═════════════════════════════════════════════════════════════════════════

test('TC-199-001 identity: v1.3.0, contract 2.7, under ofp-flightkeys (was ofp-flightkeys-next; file, SHA-256); v1.2.0 frozen; built in once', () => {
  assert.deepEqual([mod.RULESET_TYPE, mod.OFP_FORMAT, mod.RULESET_VERSION, mod.SCHEMA_VERSION, mod.CONTRACT_VERSION], ['ofp', 'flightkeys', '1.3.0', 2, '2.7']);
  const e = MANIFEST['ofp-flightkeys'];
  assert.deepEqual([e.version, e.file, e.sha256], ['1.3.0', 'ofp-flightkeys/ofp-flightkeys-v1.3.0.js', '5562d44c145387379c588df27b3ac6b25ee98656f1f96e35b9efee7212f56676']);
  assert.equal(sha(fs.readFileSync(NEW_FILE)), e.sha256, 'the module file = the manifest SHA-256');
  assert.ok(!NOT_BUILT_IN.includes('ofp-flightkeys-next') && !fs.existsSync(path.join(RULES, 'ofp-flightkeys-next')), 'no longer declared, no *-next folder (D96)');
  assert.equal(checkRules(ROOT).ok, true);
  assert.deepEqual([v120.RULESET_VERSION, sha(OLD_SRC)], ['1.2.0', 'a15332969581ceefebef34eccf65fe8b8c08a86a23780cd9488f4628b1e40feb'], 'v1.2.0 byte for byte');
  assert.equal(MODULES.filter(m => m && /-next$/.test(m.rule)).length, 0, 'build/build.js builds no -next module');
  assert.equal(HTML.split(NEW_SRC).length, 2, 'index.html carries v1.3.0 once, byte for byte');
  assert.ok(!HTML.includes(OLD_SRC) && !HTML.includes("const RULESET_VERSION  = '1.2.0';"), 'nothing of v1.2.0 in index.html');
});

test('TC-199-002 validateSchema: valid; 22 extensions, the two new ones before findings; FINDING_CODES frozen; negatives', () => {
  assert.deepEqual(mod.validateSchema(), { valid: true, errors: [] });
  assert.deepEqual(mod.EXTENSION_FIELDS.filter(k => !v120.EXTENSION_FIELDS.includes(k)), ['filedNatTracks', 'routeFirs']);
  assert.deepEqual(mod.EXTENSION_FIELDS.slice(-4), ['sections', 'filedNatTracks', 'routeFirs', 'findings']);
  assert.deepEqual(mod.CORE_FIELDS, v120.CORE_FIELDS);
  assert.ok(Object.isFrozen(mod.FINDING_CODES));
  // NEGATIVE: no table, a table that is not frozen, a bad key, a bad level
  const bad = c => mod.validateSchema(Object.assign({}, mod, { FINDING_CODES: c })).valid;
  assert.equal(bad(mod.FINDING_CODES), true, 'positive control');
  for (const c of [undefined, Object.assign({}, mod.FINDING_CODES), Object.freeze({}), Object.freeze({ 'slot-unread': 'WARN' }), Object.freeze({ 'SLOT-UNREAD': 'INFO' })]) assert.equal(bad(c), false);
});

// Every add(…) call of a module source: [the argument texts]. Strings and templates are skipped as a whole.
function addCalls(src) {
  const out = [];
  for (const m of src.matchAll(/(?:\bctx\.|(?<![\w.]))add\(/g)) {
    const line = src.slice(src.lastIndexOf('\n', m.index) + 1, m.index);
    if (/^\s*\*|\/\//.test(line)) continue;                 // a comment
    const args = [''];
    let i = m.index + m[0].length, depth = 0;
    const str = q => { let s = src[i++]; while (src[i] !== q) { if (src[i] === '\\') s += src[i++]; if (q === '`' && src[i] === '$' && src[i + 1] === '{') { s += '${'; i += 2; let d = 1; while (d) { if (/['"`]/.test(src[i])) { s += str(src[i]); continue; } if (src[i] === '{') d++; if (src[i] === '}') d--; s += src[i++]; } continue; } s += src[i++]; } i++; return s + q; };
    for (;;) {
      const c = src[i];
      if (/['"`]/.test(c)) { args[args.length - 1] += str(c); continue; }
      if ('([{'.includes(c)) depth++;
      if (')]}'.includes(c)) { if (!depth) break; depth--; }
      if (c === ',' && !depth) args.push(''); else args[args.length - 1] += c;
      i++;
    }
    out.push(args.map(a => a.replace(/\s+/g, ' ').trim()));
  }
  return out;
}
const isWarn = a => /'WARN'/.test(a[0]);

test('TC-199-003 every WARN site in the source has a listed code and its about keys; level, field and message as v1.2.0; one row per code', () => {
  const sites = addCalls(NEW_SRC).filter(isWarn), old = addCalls(OLD_SRC).filter(isWarn);
  assert.ok(old.length > 90, `the scan reads the sites (${old.length} in v1.2.0)`);
  const seen = new Set();
  const isNew = a => literal(a) === 'AIRPORT-NOTAMS-MISSING' || a[4] === "{ item: 'ALTERNATE' }";      // the sites v1.2.0 does not have
  const literal = a => (/^'([A-Z-]+)'$/.exec(a[3] || '') || [])[1];
  const problems = a => {
    const code = literal(a);
    if (!code || mod.FINDING_CODES[code] !== 'WARN') return `no listed code: ${a.join(' | ')}`;
    const about = a[4];
    if (about === undefined) return null;
    const ok = about === 'about' ? code === 'NOTAMS-NOT-CUT' : /^_pageOneTime\(/.test(about) ? code === 'PAGE-ONE-ITEM-UNREAD'
      : /^\{.*\}$/.test(about) && [...about.matchAll(/(?:^\{|,)\s*(\w+)\s*(?=[:,}])/g)].every(m => CODES[code].includes(m[1]));
    return ok ? null : `about keys: ${a.join(' | ')}`;
  };
  const table = sites.filter(a => a[3] === 'u.code');       // the two remark kinds share one site, codes from UNREAD_REMARKS
  assert.equal(table.length, 1);
  for (const code of ['SLOT-UNREAD', 'EXEMPTION-UNREAD']) { assert.equal(NEW_SRC.split(`code: '${code}'`).length, 2, code); seen.add(code); }
  for (const a of sites) { if (table.includes(a)) continue; assert.equal(problems(a), null); seen.add(literal(a)); }
  // NEGATIVE: a site without a code, with a code not listed, with an about key of another row
  for (const s of ["add('WARN', 'x', 'y');", "add('WARN', 'x', 'y', 'NOT-LISTED');", "add('WARN', 'x', `a ${b(1, 'c')}`, 'SLOT-UNREAD', { airport: i });"]) assert.notEqual(problems(addCalls(s)[0]), null, s);
  // no WARN is made any other way: findings.push only in add() and for the findings of the NAT ruleset
  assert.deepEqual([...NEW_SRC.matchAll(/findings\.push\((\w+)/g)].map(m => m[1]), ['level', 'f']);
  // the sites of v1.2.0, in order, with the same level, field and message text; only the new ones are added
  const kept = sites.filter(a => !table.includes(a) && !isNew(a));
  assert.equal(sites.length, old.length + 3, 'three new sites: the remarks, the NOTAM block, the alternate line');
  assert.deepEqual(kept.map(a => a.slice(0, 3)), old.map(a => a.slice(0, 3)));
  // the codes: the table's, each used, each one row; none of another module's; no format name
  assert.deepEqual(Object.keys(mod.FINDING_CODES), Object.values(ROWS).map(r => r[0]));
  assert.equal(new Set(Object.keys(mod.FINDING_CODES)).size, Object.keys(ROWS).length);
  assert.deepEqual([...seen].sort(), Object.keys(mod.FINDING_CODES).sort());
  const others = ['nat-rules', 'advisory-rules'].flatMap(k => Object.keys(req(k).FINDING_CODES));
  assert.ok(others.length > 5, 'positive control: the other modules list codes');
  for (const c of Object.keys(mod.FINDING_CODES)) { assert.ok(!others.includes(c), c); assert.ok(!/FLIGHTKEYS|NAVBLUE|\bFK\b/.test(c), c); }
});

// ══ TC-199-010 … 011 the 26 FlightKeys packages ═════════════════════════════════════════════════════

const FIX = findFixtures(null);
const fixtureTest = (name, fn) => test(name, () => { assert.ok(FIX, 'fixtures not found (set PB_FIXTURES or clone pilotbrief-fixtures beside the repo)'); return fn(); });
const LBL = Object.fromEntries(Object.entries(require('./data/ofp-flightkeys-v0.3.0-baseline.json').fixtures).map(([id, b]) => [id, b.label]));
let _fk = null;
const fk = () => (_fk = _fk || readManifest(FIX).fixtures.filter(f => f.format === 'flightkeys').map(fx => {
  const inp = mod.inputFromExtractor(fs.readFileSync(path.join(FIX, fx.files.text), 'utf8'), JSON.parse(fs.readFileSync(path.join(FIX, fx.files.items), 'utf8')));
  return { lbl: LBL[fx.id], a: parse(inp, v120), b: parse(inp) };
}));

fixtureTest('TC-199-010 on the 26: identical to v1.2.0 but code / about on the WARNs and the two new fields; no new WARN', () => {
  assert.equal(fk().length, 26);
  const seen = {};
  for (const { lbl, a, b } of fk()) {
    assert.deepEqual(Object.keys(b).filter(k => !(k in a)), ['filedNatTracks', 'routeFirs'], lbl);
    for (const k of Object.keys(a)) if (k !== 'findings') assert.ok(JSON.stringify(a[k]) === JSON.stringify(b[k]), `${lbl}: ${k} differs`);
    assert.ok(a.findings.length === b.findings.length, `${lbl}: a finding was added or left out`);
    b.findings.forEach((f, i) => {
      const { about, ...g } = f;
      if ('about' in f) { assert.equal(f.level, 'WARN', lbl); assert.equal(mod.FINDING_CODES[f.code], 'WARN', lbl); delete g.code; (seen[lbl] = seen[lbl] || []).push(f.code); }
      assert.ok(JSON.stringify(g) === JSON.stringify(a.findings[i]), `${lbl}: finding ${i} differs`);
      if (f.level === 'WARN') assert.ok('about' in f || 'code' in a.findings[i], `${lbl}: a WARN of this module has code and about`);
    });
  }
  assert.deepEqual(seen, { T1: ['PERMIT-MISSING', 'PERMIT-MISSING'], L08: ['NAT-OTHER-DIRECTION-ONLY'], L21: ['TKOF-ALTERNATE-MISSING'], L22: ['NAT-OTHER-DIRECTION-ONLY'], L23: ['CURFEW-UNCERTAIN'] });
  // the known slot and exemption packages keep their value (and, above, raise nothing)
  const having = k => fk().filter(x => x.b[k]).map(x => x.lbl).sort();
  assert.deepEqual(having('slotTime'), ['L16']);
  assert.deepEqual(having('dotExemption'), ['L08', 'L11', 'L13', 'L15', 'L21', 'L22']);
});

fixtureTest('TC-199-011 on the 26: filed letters on L11 only; an oceanic FIR on L08, L11, L12, L22, L23 only', () => {
  const on = f => fk().filter(x => f(x.b)).map(x => x.lbl).sort();
  assert.deepEqual(on(b => b.filedNatTracks.ofp.length), ['L11']);
  assert.deepEqual(on(b => b.filedNatTracks.fpl.length), ['L11']);
  assert.deepEqual(on(b => b.routeFirs.some(x => OCEANIC.includes(x))), ['L08', 'L11', 'L12', 'L22', 'L23']);
  for (const { lbl, b } of fk()) assert.equal(new Set(b.routeFirs).size, b.routeFirs.length, `${lbl}: once each`);
});

// ══ SYNTHETIC (D87: made-up identifiers) ════════════════════════════════════════════════════════════

const rel  = (remarks, edit = s => s) => S5.input(edit(S5.release({ boiler: [], remarks })));
const rmk  = (...remarks) => parse(rel(remarks));
const recs = (...rs) => rmk(...rs.flatMap((r, i) => (i ? [S5.BL, r] : [r])));   // one record per entry

test('TC-199-020 SYNTHETIC code / about at run time; INFO findings keep three keys', () => {
  const r = parse(rel([], s => s.replace(' 1755Z', ' 1775Z').replace(' 0328Z', ' 0399Z').replace(' 0345Z', ' 2560Z').replace('TRIP 100000 09.33 4000\n', '')));
  assert.deepEqual(warns(r, 'PAGE-ONE-ITEM-UNREAD').map(f => f.about), [{ item: 'OUT' }, { item: 'IN' }, { item: 'ALTERNATE TIME', airport: 'KCCC' }]);
  assert.ok(warns(r, 'FUEL-ROW-UNREAD').some(f => f.about.row === 'TRIP'));
  for (const f of r.findings) assert.deepEqual(Object.keys(f), f.level === 'WARN' ? ['level', 'field', 'message', 'code', 'about'] : ['level', 'field', 'message']);
  const gone = parse(rel([], s => s.replace(/^(ORIG|DEST) .*\n/gm, '')));
  assert.deepEqual(warns(gone, 'PAGE-ONE-ITEM-UNREAD').map(f => f.about), [{ item: 'DEPARTURE' }, { item: 'DESTINATION' }]);
  // NEGATIVE: the items printed → none of these
  const ok = parse(rel([]));
  assert.equal(warns(ok, 'PAGE-ONE-ITEM-UNREAD').length + warns(ok, 'FUEL-ROW-UNREAD').length, 0);
});

test('TC-199-021 SYNTHETIC a page 1 alternate line that cannot be read is told, one per line, and no value is guessed', () => {
  const LINE = 'PALT KCCC/CCC CHARLIE N42000W082000 0345Z';
  const alt = (...ls) => parse(rel([], s => s.replace(LINE + '\n', ls.map(l => l + '\n').join(''))));
  const told = r => warns(r, 'PAGE-ONE-ITEM-UNREAD').map(f => f.about);
  const ALT = { item: 'ALTERNATE' };
  for (const kw of ['PALT', 'SALT', 'RAPT', 'RALT', 'TALT']) {
    const ok = `${kw} KDDD/DDD DELTA N43000W083000 0400Z`;
    // time not printed as nnnnZ, no position, no ICAO code, keyword alone, code glued to the keyword
    for (const bad of [ok.replace('0400Z', '----'), ok.replace(' N43000W083000', ''), ok.replace('KDDD/DDD', 'DELTA'), kw, ok.replace(' KDDD', 'KDDD')]) {
      const r = alt(LINE, bad);
      assert.deepEqual(told(r), [ALT], bad);
      assert.deepEqual([r.altData, 'KDDD' in r.airportData], [alt(LINE).altData, false], `${bad}: the other alternate as before, this one not guessed`);
    }
    // NEGATIVE: the readable line
    const r = alt(LINE, ok);
    assert.deepEqual([told(r), 'KDDD' in r.airportData], [[], true], ok);
  }
  const two = alt('PALT KCCC/CCC CHARLIE N42000W082000 ----', 'SALT KDDD/DDD DELTA N43000W083000 ----');
  assert.deepEqual([told(two), two.altData], [[ALT, ALT], []], 'two unread lines, two warnings');
  assert.deepEqual(told(alt('PALT KCCC/CCC CHARLIE N42000W082000 2560Z')), [{ item: 'ALTERNATE TIME', airport: 'KCCC' }], 'NEGATIVE: a line that is read, its time is no clock time (O-TBD-5-8)');
  // NEGATIVE: no alternate line at all; the same words elsewhere in the OFP or as part of a longer word on page 1
  assert.deepEqual(told(alt()), []);
  assert.deepEqual(told(rmk('SALT SPRAY NOTED', 'PALT KDDD/DDD DELTA')), [], 'in the Remarks');
  assert.deepEqual(told(parse(rel([], s => s.replace('MORA 3000', 'TALT KDDD\nMORA 3000')))), [], 'on a later release page');
  assert.deepEqual(told(alt(LINE, 'SALTY DCT BBBBB')), []);
  // the briefing: a SALT line in a NOTAM text
  assert.deepEqual(told(parse(S5.input(S5.release(), [S5.notamPage(['COMPANY NOTAMS', 'SALT TESTVILLE AREA'])]))), []);
});

test('TC-199-030 SYNTHETIC slot remark not read: told once per remark, slotTime unchanged; the six known forms are not told', () => {
  const n = r => warns(r, 'SLOT-UNREAD').length;
  for (const t of ['SLOT TIME 1230Z', 'WHEELS UP AT 1230Z', 'CTOT 1230', 'Ctot 12:30', 'WHEELS-UP NOT BEFORE 1230Z', 'SLOTS CONFIRMED']) {
    const r = rmk(t);
    assert.deepEqual([n(r), r.slotTime], [1, null], t);
    assert.deepEqual([warns(r, 'SLOT-UNREAD')[0].field, warns(r, 'SLOT-UNREAD')[0].about], ['slotTime', {}], t);
  }
  for (const [t, v] of [['WHEELS UP MUST BE BETWEEN 1230Z AND 1330Z', '1230Z – 1330Z'], ['WHEELS UP NOT BEFORE 1230Z', 'NOT BEFORE 1230Z'], ['WHEELS UP BEFORE 1230Z', 'BEFORE 1230Z'],
    ['EARLIEST WHEELS UP 1230Z', 'NOT BEFORE 1230Z'], ['WHEELS UP 1230Z', 'AT 1230Z'], ['NO EARLY DEPARTURE DUE TO SLOT. FIELD CLOSED TILL 0600Z', 'NOT BEFORE 0600Z'], ['WHEELS UP NOT BEFORE 1230Z DUE TO SLOT', 'NOT BEFORE 1230Z']]) {
    const r = rmk(t);
    assert.deepEqual([n(r), r.slotTime], [0, v], t);
  }
  assert.equal(n(rmk('WHEELS UP NOT', 'BEFORE 1230Z')), 0, 'a known form over two printed lines');
  // an unread remark beside a read one is told, as its own remark or as the next line of the same one
  for (const r of [recs('WHEELS UP NOT BEFORE 1230Z', 'CTOT 1300Z'), rmk('WHEELS UP NOT BEFORE 1230Z', 'SLOT TIME 1300Z')]) assert.deepEqual([n(r), r.slotTime], [1, 'NOT BEFORE 1230Z']);
  assert.equal(n(recs('SLOT TIME 1200Z', 'CTOT 1300Z')), 2, 'two unread remarks, two warnings');
  // NEGATIVE: no slot word
  for (const t of ['SLATS CHECKED', 'DO NOT LAND BEFORE 0500Z', 'DEPARTURE GATE 12']) assert.equal(n(rmk(t)), 0, t);
});

test('TC-199-031 SYNTHETIC a plain "no slot" is not told; a sentence that leaves the slot open is', () => {
  const n = t => warns(rmk(t), 'SLOT-UNREAD').length;
  for (const t of ['NO SLOT REQUIRED', 'No slot required.', 'SLOT NOT REQUIRED', 'SLOT TIME IS NOT REQUIRED', 'NO ATC SLOT', 'NO SLOT', 'CTOT: NONE', 'SLOT NO LONGER REQUIRED']) assert.equal(n(t), 0, t);
  for (const t of ['NO SLOT YET', 'NO SLOT AVAILABLE', 'SLOT NOT REQUIRED BEFORE 1200Z', 'NO SLOT REQUIRED UNLESS DELAYED', 'NO SLOT REQUIRED. CTOT 1230', 'SLOT NOT CONFIRMED']) assert.equal(n(t), 1, t);
});

test('TC-199-040 SYNTHETIC exemption not read: told, dotExemption unchanged; the two known forms and a plain "no exemption" are not', () => {
  const n = r => warns(r, 'EXEMPTION-UNREAD').length;
  for (const t of ['OPERATING UNDER FAA EXEMPTION 12345', 'EXEMPTION NO. 12345 APPLIES']) {
    const r = rmk(t);
    assert.deepEqual([n(r), r.dotExemption, warns(r, 'EXEMPTION-UNREAD')[0].field, warns(r, 'EXEMPTION-UNREAD')[0].about], [1, null, 'dotExemption', {}], t);
  }
  for (const [t, v] of [['*OPERATING UNDER EXEMPTION DOT-SP12345*', 'DOT-SP12345'], ['FLIGHT RELEASED UNDER EXEMPTION NO 12345A. ALTERNATE AIRPORT REQUIRED.', 'Exemption 12345A']]) {
    const r = rmk(t);
    assert.deepEqual([n(r), r.dotExemption.number], [0, v], t);
  }
  for (const t of ['NO EXEMPTION REQUIRED', 'EXEMPTION NOT REQUIRED', 'CREW EXEMPT FROM TESTING']) assert.equal(n(rmk(t)), 0, t);
  const r = recs('*OPERATING UNDER EXEMPTION DOT-SP12345*', 'FAA EXEMPTION 777 ALSO APPLIES');
  assert.deepEqual([n(r), r.dotExemption.number], [1, 'DOT-SP12345'], 'an unread remark beside a read one');
});

// Briefing pages (positions as TC-187 builds them): an airport block at column base c, name line baseline y.
const W = 841.889, H = 595.275, LC = 30.346, RC = 430.03;
const T = (str, x, y, h = 8) => ({ str, x, y, w: str.length * 4.8, h, font: 'f8' });
const page = (items, id) => ({ width: W, height: H, items: [T('TST0001/KAAA-KBBB/2026-03-08/N000ZZ', 28.346, 19.877), T('2026-Mar-08 08:17', 747.2, 19.877),
  ...items, T('Page 1 of 1', 28.346, 579.398), T(`00000000-0000-4000-8000-0000000000${id}`, 671.1, 579.398)] });
const blocks = (c, icaos, head, body) => icaos.flatMap((icao, k) => {
  const y = 41 + k * 100;
  return [T(`${icao.slice(1)} - TESTPORT INTL`, c + 86.6, y, 9), T(`${{ KAAA: 'DEPARTURE', KBBB: 'DESTINATION' }[icao] || 'ALTN'} 08 17:00 - 08 19:00`, c + 246, y, 9),
    T('APT', c + 9.7, y + 10.16, 9), T(icao, c + 12.6, y + 10.75, 24), T(head, c + 170, y + 30), T(body(icao), c, y + 40)];
});
const notams = icaos => page([T('COMPANY NOTAMS', LC + 141.7, 38.55, 12), T('GENERAL', LC + 172, 50.4), T('A0001/26 TEST COMPANY NOTAM', LC, 60), ...blocks(RC, icaos, 'RUNWAY', () => 'RWY 01/19 CLSD')], 'b1');
const weather = icaos => page(blocks(LC, icaos, 'TAF', i => `TAF ${i} 081100Z 0812/0912 24010KT P6SM SKC`), 'c1');
const brief = (n, w) => parse(S5.input(S5.release(), [...(n ? [notams(n)] : []), ...(w ? [weather(w)] : [])]));
const ALL = ['KAAA', 'KBBB', 'KCCC'];                 // departure, destination, page 1 alternate
const missing = r => warns(r, 'AIRPORT-NOTAMS-MISSING').map(f => f.about.airport), noWx = r => warns(r, 'AIRPORT-WEATHER-MISSING').map(f => f.about.airport);

test('TC-199-050 SYNTHETIC no NOTAM block for a release airport: told once; an extra briefing airport is not', () => {
  assert.deepEqual([missing(brief(ALL, ALL)), noWx(brief(ALL, ALL))], [[], []], 'NEGATIVE: every block printed');
  for (const x of ALL) {
    const r = brief(ALL.filter(i => i !== x), ALL);
    assert.deepEqual([missing(r), noWx(r)], [[x], []], `${x} without a NOTAM block: NOTAMs only`);
    const none = brief(ALL.filter(i => i !== x), ALL.filter(i => i !== x));
    assert.deepEqual([missing(none), noWx(none)], [[x], [x]], `${x} with neither block: both facts, each once`);
  }
  assert.deepEqual([missing(brief(ALL, ['KBBB', 'KCCC'])), noWx(brief(ALL, ['KBBB', 'KCCC']))], [[], ['KAAA']], 'NEGATIVE: weather only missing');
  const extra = brief(ALL, [...ALL, 'KDDD']);
  assert.ok('KDDD' in extra.airportData, 'the extra briefing airport is read');
  assert.deepEqual(missing(extra), [], 'NEGATIVE: an extra briefing airport with weather only');
});

test('TC-199-051 SYNTHETIC no NOTAM Briefing at all: the briefing warning only, no line per airport', () => {
  for (const r of [brief(null, ALL), brief(null, null)]) { assert.deepEqual(missing(r), []); assert.ok(warns(r, 'BRIEFING-UNREAD').length >= 1); }
});

const only = (...ls) => rmk(...ls).dispatchContact;
const REQ = remark => ({ category: 'REQUIRED', remark }), SUG = remark => ({ category: 'SUGGESTION', remark });
const TARGETS = ['Dispatch', 'the Dispatcher', 'Dispatcher', 'the dispatch desk', 'DSP', 'the DSP', 'Example Air Dispatch', 'Example Air Cargo Dispatch'];
const VERBS = ['Contact', 'Call', 'CTC'];

test('TC-199-060 SYNTHETIC Dispatch: each new form, required and with questions', () => {
  for (const v of VERBS) for (const t of TARGETS) {
    const s = `${v} ${t}`;
    for (const u of [s, s.toUpperCase(), s.toLowerCase()]) {
      assert.deepEqual(only(`${u} before departure.`), REQ(`${u} before departure`));
      assert.deepEqual(only(`${u} with questions.`), SUG(`${u} with questions`));
    }
    assert.deepEqual(only(v, `${t} before departure.`), REQ(`${s} before departure`), 'wrapped');
  }
  for (const n of ['Dispatch', 'Dispatcher', 'DSP']) {
    assert.deepEqual(only(`${n} contact required.`), REQ(`${n} contact required`));
    assert.deepEqual(only(`${n} contact is required if you have questions.`), SUG(`${n} contact is required if you have questions`));
    assert.deepEqual(only(`Do not depart without calling ${n}.`), REQ(`Do not depart without calling ${n}`), 'two negatives: call');
    assert.deepEqual(only(`Report the delay by calling ${n}.`), REQ(`Report the delay by calling ${n}`));
  }
  assert.deepEqual(only('If no release is received, CTC DSP.'), REQ('If no release is received, CTC DSP'), 'a negation of the condition');
});

test('TC-199-061 SYNTHETIC R2e: a negative for every verb and noun is ignored, alone and beside a real sentence', () => {
  const NEG = [];
  for (const t of TARGETS) {
    for (const v of ['contact', 'call', 'ctc']) NEG.push(`Do not ${v} ${t}`, `No need to ${v} ${t}`, `Crews are not to ${v} ${t}`, `Never ${v} ${t}`, `${v} ${t} is not required`);
    NEG.push(`You may depart without calling ${t}`, `Avoid calling ${t}`, `Do not contact or call ${t}`, `No need for calling ${t}`);
  }
  for (const n of ['Dispatch', 'Dispatcher', 'DSP']) NEG.push(`${n} contact not required`, `${n} contact is no longer required`, `No ${n} contact required`, `No further ${n} contact is required`);
  for (const t of NEG) {
    assert.equal(only(`${t}.`), null, t);
    assert.deepEqual(only(`${t}. Call the Dispatcher before departure.`), REQ('Call the Dispatcher before departure'), t);
  }
});

test('TC-199-062 SYNTHETIC not read: advise / notify / coordinate, a document, other words or punctuation between', () => {
  for (const t of ['Advise Dispatch of delays', 'Notify the Dispatcher', 'Coordinate with Dispatch', 'DISPATCH CONTACTED CREW', 'Dispatch contact number is on the release', 'CONTACT NUMBER FOR DISPATCH',
    'Contact ATC, Dispatch has released the flight', 'Contact Example Air dispatch release desk', 'Contact the one two three four Dispatch', 'Contact the chief pilot']) assert.equal(only(`${t}.`), null, t);
});

test('TC-199-063 SYNTHETIC a sentence ends at . ? ! and a space, whatever the next letter; an abbreviation before its number does not end it', () => {
  assert.deepEqual(only('contact dispatch before departure. call the station with questions.'), REQ('contact dispatch before departure'), 'two lower-case sentences are two');
  assert.deepEqual(only('contact dispatch with questions! call dispatch before departure'), REQ('call dispatch before departure'));
  assert.deepEqual(only('any changes? contact dispatch.'), REQ('contact dispatch'));
  assert.deepEqual(only('Contact Dispatch at ext. 12 with questions.'), SUG('Contact Dispatch at ext. 12 with questions'));
  assert.deepEqual(only('contact dispatch before departure with questions.'), SUG('contact dispatch before departure with questions'), 'NEGATIVE: one sentence');
});

fixtureTest('TC-199-064 the 23 packages with a suggestion keep it as printed; the other three have none', () => {
  assert.equal(fk().filter(x => x.b.dispatchContact && x.b.dispatchContact.category === 'SUGGESTION').length, 23);
  for (const { lbl, a, b } of fk()) { assert.ok(JSON.stringify(a.dispatchContact) === JSON.stringify(b.dispatchContact), lbl); assert.equal(b.dispatchContact === null, /^T/.test(lbl), lbl); }
});

test('TC-199-070 SYNTHETIC NAT facts: filled without a track message; the two routes apart; empty when nothing is read', () => {
  const nat = (ofp, fpl, eet = '') => parse(rel([], s => s.replace('TRIP 100000', `KAAA/F320 DCT AAAAA ${ofp} BBBBB DCT\nColdest Fuel Temp -40\nTRIP 100000`)
    .replace('DCT AAAAA DCT BBBBB\n', `DCT AAAAA ${fpl} BBBBB\n`).replace(' REG/N000ZZ', `${eet} REG/N000ZZ`).replace('SID TOC', '(KZZA) TESTLAND\nSID TOC')));
  const same = nat('NATB', 'NATB', ' EET/KZZB0100 KZZA0200 KZZC0300');
  assert.deepEqual(same.natMessages, [], 'no track message in the package');
  assert.deepEqual(same.filedNatTracks, { ofp: ['B'], fpl: ['B'] });
  assert.deepEqual(same.routeFirs, ['KZZA', 'KZZB', 'KZZC'], 'navigation log, then FPL EET, once each');
  assert.deepEqual(nat('NATB', 'NATC').filedNatTracks, { ofp: ['B'], fpl: ['C'] });
  assert.deepEqual(nat('DCT', 'NATC').filedNatTracks, { ofp: [], fpl: ['C'] });
  // NEGATIVE: none
  assert.deepEqual(nat('DCT', 'DCT').filedNatTracks, { ofp: [], fpl: [] });
  const none = parse(rel([], s => s.replace('(FPL-', '(XXX-')));
  assert.deepEqual([none.filedNatTracks, none.routeFirs], [{ ofp: [], fpl: [] }, []]);
});

test('TC-199-090 fixtures missing → the fixture tests FAIL (never skip)', () => {
  assert.match(fixtureTest.toString(), /assert\.ok\(FIX,/);
  assert.ok(!/skip/i.test(fixtureTest.toString()));
});
