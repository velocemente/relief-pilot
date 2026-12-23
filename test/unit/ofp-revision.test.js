'use strict';
/**
 * TC-198-029 to -044 — Item 6 PR 2: the revised-OFP logic (no UI). processRevisedPDF() reads a revised FlightKeys OFP
 * aside, compares it with the old OFP (_ofpRevisionDiff, parse result against parse result) and replaces the open
 * flight as a new import would (_ofpRevise), keeping only Notes, Parking and the FCIR/ASAP record (D-TBD-6-8); a
 * different Flight ID or callsign is listed, never refused (D-TBD-6-9); alerts as after an OUT edit (D-TBD-6-4).
 *
 *   TC-198-029  the oracle: crew values in every class + the three kept things, then a revision = a fresh import of
 *               the revised package (S keys, values and order; airportData; timeline) except the three kept things
 *               and the change list; on 5 packages
 *   TC-198-030  block / MIN fuel: positive +1500 / +1200 (a crew block entry is gone); negative other fuel rows
 *   TC-198-031  slot time: positive moved and removed (L16); negative no slot row when the slot did not change
 *   TC-198-032  DOT exemption: positive number changed (L22); negative unchanged DOT not listed
 *   TC-198-033  CAT II/III: positive one airport removed and added (L14); negative the other airports not listed
 *   TC-198-034  ETOPS: positive entry +10 min (L22); negative exit unchanged, not listed
 *   TC-198-035  crew: positive pilots 3 -> 4 (chips rebuilt, crewVerified reset); negative same crew: no row; no name
 *   TC-198-036  airports: positive a NOTAM ID changed at one airport, TAF worsened, curfew moved, crew-pasted boxes
 *               replaced (crew-text-replaced), alerts as the unchanged alert code gives on fresh imports; negative an
 *               unchanged airport is not listed and gets no new alert; L06 -> L07: removed airports' alerts dropped,
 *               added airports listed and not alerted
 *   TC-198-037  times: crew OUT, OFF and IN gone, OFP values dated as at import; negative no crew time = fresh import
 *   TC-198-038  the three kept things: positive kept as entered; negative none entered stay empty; ATIS, scratchpad reset
 *   TC-198-039  identity (D-TBD-6-9): positive another Flight ID, callsign, date, origin, destination accepted and listed,
 *               one saved record under the open id; negative an identical identity lists no identity row
 *   TC-198-040  refusals leave nothing behind: not an OFP (D89), a non-FlightKeys open flight or upload, a commit that throws
 *   TC-198-041  no gate: same, lower and "-.-" revisions accepted; an identical package gives "no-changes"
 *   TC-198-042  save: the stored PDF replaced under the open id, the change list after loadFlight(), no old parse
 *               ("previous-unavailable"), an unsaved open flight saves normally
 *   TC-198-043  comparator inputs (D-TBD-6-7): the findings and flags it reads equal S after an ordinary import (26 x 1)
 *   TC-198-044  the printed revision (S.ofpRevision) on every FlightKeys import, deleted by the reset
 *   TC-198-060  F-120: a block entry made through the edit box (S.blockFuelEntered) is reset by a revision (D-TBD-6-8)
 *
 * Every revised package is SYNTHETIC: a fixture's positioned items, copied and changed in memory only (never written):
 * the release title number, the "Revision:" line, the TLR number and the one printed value under test. Expected values
 * are literals written into the synthetic input or the output of the unchanged code on a fresh import of the package;
 * never a value read from S after the revision or from the comparator. Packages are named by label (T1-T3, L01-L23);
 * no fixture text, airport code, NOTAM ID or name is written here.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const vm     = require('vm');
const { isDeepStrictEqual } = require('util');
const { loadApp } = require('../harness');
const { fakePdfjs, readManifest, requireFixtures, peek } = require('../lib/app-path');

const FIXED = Date.UTC(2026, 9, 30, 0, 0, 0);   // the harness clock
const KEPT = ['userNotes', 'preParkingNotes', 'descParkingNotes', 'fcirAsap', 'fcirNarrative'];
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
const clone = o => JSON.parse(JSON.stringify(o));
const bytes = tag => { const u = Buffer.from('PBREV:' + tag, 'ascii'); const ab = new ArrayBuffer(u.length); new Uint8Array(ab).set(u); return ab; };
const tagOf = buf => buf ? Buffer.from(new Uint8Array(buf)).toString('ascii').replace(/^PBREV:/, '') : null;

// ── The fixtures, by label, as items documents ────────────────────────────────────────────────────────────────
let _docs = null;
function docs() {
  if (_docs) return _docs;
  const dir = requireFixtures();
  let n = 0, t = 0;
  _docs = {};
  for (const fx of readManifest(dir).fixtures.filter(f => f.format === 'flightkeys')) {
    const label = /_prototype$/.test(fx.id) ? 'T' + (++t) : 'L' + String(++n).padStart(2, '0');
    _docs[label] = require('path').resolve(dir, fx.files.items);
  }
  return _docs;
}
const doc = label => { const p = docs()[label]; assert.ok(p, `fixture ${label}`); return JSON.parse(require('fs').readFileSync(p, 'utf8')); };

// ── Synthetic edits on an items document (in memory) ──────────────────────────────────────────────────────────
// The printed lines of a page: items within 2 pt of the same y (as src/pdf.html groups them), left to right.
function lines(page) {
  const out = [];
  page.items.forEach((it, i) => {
    let l = out.find(x => Math.abs(x.y - it.y) <= 2);
    if (!l) { l = { y: it.y, idx: [] }; out.push(l); }
    l.idx.push(i);
  });
  out.forEach(l => { l.idx.sort((a, b) => page.items[a].x - page.items[b].x); l.words = l.idx.filter(i => page.items[i].str.trim()); });
  return out.sort((a, b) => a.y - b.y);
}
const lineText = (page, l) => l.words.map(i => page.items[i].str).join(' ');
// every printed item `label`: the next printed item on its line becomes `value`
function setAfter(d, label, value) {
  let n = 0;
  d.pages.forEach(p => lines(p).forEach(l => { const w = l.words;
    w.forEach((i, k) => { if (p.items[i].str === label && w[k + 1] !== undefined) { p.items[w[k + 1]].str = value; n++; } }); }));
  return n;
}
// every item whose text matches re: re replaced by `by`
function replaceIn(d, re, by) {
  let n = 0;
  d.pages.forEach(p => p.items.forEach(it => { if (re.test(it.str)) { it.str = it.str.replace(re, by); n++; } }));
  return n;
}
// remove every printed line for which pick(text, page, line) is true
function dropLines(d, pick) {
  let n = 0;
  d.pages.forEach(p => { const drop = new Set();
    lines(p).forEach(l => { if (pick(lineText(p, l), p, l)) { l.idx.forEach(i => drop.add(i)); n++; } });
    p.items = p.items.filter((_, i) => !drop.has(i)); });
  return n;
}
// the release number n on every copy: title "PLAN RLS|REV nn", "Revision: n.0", "TLR-n" (they agree: no revision WARN)
function bump(d, n, rev) {
  replaceIn(d, /^PLAN (RLS|REV) \d{2}$/, (m, k) => `PLAN ${k} ${String(n).padStart(2, '0')}`);   // none on an unreleased plan
  assert.ok(setAfter(d, 'Revision:', rev || n + '.0') >= 1, 'Revision: line');
  replaceIn(d, /^TLR-\d+\b/, 'TLR-' + n);
  return d;
}

// ── An app with a stored-PDF stand-in and a clock whose ids differ (Date.now ticks; new Date() is the harness's) ──
function newApp() {
  const store = new Map(), later = fn => setImmediate(fn);
  const db = { transaction() { const tx = { objectStore: () => ({
    put(buf, key) { store.set(key, buf); later(() => tx.oncomplete && tx.oncomplete()); },
    get(key) { const req = {}; later(() => { req.result = store.has(key) ? store.get(key) : undefined; req.onsuccess && req.onsuccess(); }); return req; },
    delete(key) { store.delete(key); } }) }; return tx; } };
  let tick = 0;
  class TickDate extends Date { constructor(...a) { if (a.length) super(...a); else super(FIXED); } static now() { return FIXED + (++tick); } }
  const timers = [], toasts = [];
  const extra = { Date: TickDate, loadPdfJs: async () => {},
    indexedDB: { open() { const req = {}; later(() => req.onsuccess && req.onsuccess({ target: { result: db } })); return req; } },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; } };
  const create = vm.createContext;
  vm.createContext = (sb, ...rest) => { Object.assign(sb, extra); return create.call(vm, sb, ...rest); };
  let app;
  try { app = loadApp(); } finally { vm.createContext = create; }
  vm.runInContext('showToast = (function (f) { return function (t, m) { __toasts.push([t, m]); return f(t, m); }; })(showToast);',
    Object.assign(app.sandbox, { __toasts: toasts }));
  return { app, store, timers, toasts };
}
const read = (env, expr) => peek(env.app, expr);
async function importDoc(env, d, tag) {
  env.app.sandbox.pdfjsLib = fakePdfjs(d);
  env.timers.length = 0;
  await env.app.processPDF({ name: tag + '.pdf', arrayBuffer: async () => bytes(tag) });
  const t = env.timers.filter(x => x.ms === 400);
  assert.equal(t.length, 1, `${tag}: one import timer`);
  t[0].fn();
  await settle();
}
async function revise(env, d, tag) {
  env.app.sandbox.pdfjsLib = fakePdfjs(d);
  const r = await env.app.processRevisedPDF({ name: tag + '.pdf', arrayBuffer: async () => bytes(tag) });
  await settle();
  return r && clone(r);   // the vm's objects, as plain data
}
async function opened(d, tag) { const env = newApp(); await importDoc(env, d, tag); return env; }
// a fresh import (the oracle): S, airportData, timeline, airport status snapshot
async function fresh(d) {
  const env = await opened(d, 'fresh');
  return { S: clone(env.app.S), keys: Object.keys(env.app.S), apt: clone(read(env, 'airportData')), tl: clone(read(env, '_tl')),
           snap: clone(env.app._aptAlertSnap()), env };
}
// the whole open-flight state, as JSON (refusals: byte-identical before and after)
const stateOf = env => JSON.stringify({ S: env.app.S, keys: Object.keys(env.app.S), apt: read(env, 'airportData'), tl: read(env, '_tl'),
  alerts: read(env, '[..._aptAlerts]'), cause: read(env, '[..._aptAlertCause]'), icon: read(env, '_aptAlertIcon'),
  flights: env.app.sandbox.localStorage.getItem('rp_flights'), pdfs: [...env.store].map(([k, v]) => [k, tagOf(v)]),
  fcir: read(env, '_fcirActive'), text: read(env, 'pdfRawText') });

// S after the revision equals the fresh import, except the three kept things (given) and the change list
function assertAsFresh(env, f, kept, what) {
  const S = env.app.S;
  const keys = Object.keys(S).filter(k => k !== 'ofpRevisionChanges');
  assert.deepStrictEqual(keys, f.keys, `${what}: S keys and order`);
  for (const k of keys) {
    if (KEPT.includes(k)) assert.deepStrictEqual(S[k], kept[k], `${what}: ${k} kept`);
    else assert.ok(isDeepStrictEqual(clone(S[k] === undefined ? null : S[k]), f.S[k] === undefined ? null : f.S[k]), `${what}: S.${k} as a fresh import`);
  }
  assert.deepStrictEqual(clone(read(env, 'airportData')), f.apt, `${what}: airportData as a fresh import`);
  assert.deepStrictEqual(clone(read(env, '_tl')), f.tl, `${what}: timeline as a fresh import`);
}
const rowsOf = (r, group) => r.changes.rows.filter(x => x.group === group);

// The crew's entries in every class, and the three kept things
const KEEP = { userNotes: 'INVENTED NOTE', preParkingNotes: 'STAND 1', descParkingNotes: 'STAND 2', fcirAsap: true, fcirNarrative: 'INVENTED NARRATIVE' };
function enterEverything(env) {
  const S = env.app.S, apt = read(env, 'airportData');
  Object.assign(S, { outZ: '0101', offZ: '0102', etaDest: '0103', tocZOverride: '0104', blockFuel: '99.9', blockFuelEntered: 99900,
    zfwEntered: 111111, togwEntered: 222222, oeiSelectedRwy: 'X1', oeiVal: '1', stabTrim: '2', gaFuel: '3', crewVerified: true,
    crewRestBuffer: 90, restGapMins: 10, restSchedView: 'thirds', restCardCollapsed: true, preAtisLetter: 'Q', preAtisNotes: 'ATIS 1',
    descAtisLetter: 'R', descAtisNotes: 'ATIS 2', enrouteScratch: 'SCRATCH', dateEnteredByCrew: true, activePhase: 'enroute',
    showFuelRaw: true, showWeightRaw: true, ofpAlertsSeen: true });
  S.crewMembers = S.crewMembers.map(c => ({ ...c, active: false })).concat([{ role: 'FO', active: true, displayName: '', manual: true }]);
  if (S.altRoutes.length) S.altRoutes = S.altRoutes.map(a => ({ ...a, route: 'CREW ROUTE' }));
  const dest = S.destIcao;
  apt[dest] = { ...apt[dest], notams: 'CREW PASTED NOTAMS', weather: 'CREW PASTED WEATHER' };
  Object.assign(S, KEEP);
  vm.runInContext('_fcirActive = true', env.app.sandbox);
  env.app.saveFlight();
}

// ══ TC-198-029 ══════════════════════════════════════════════════════════════
test('TC-198-029 the oracle: crew values in every class, then a revision = a fresh import of the revised package except the three kept things (5 packages)', async () => {
  for (const label of ['T1', 'L02', 'L09', 'L16', 'L22']) {
    const env = await opened(doc(label), 'old');
    enterEverything(env);
    const nd = bump(doc(label), 7);
    const r = await revise(env, nd, 'new');
    assert.equal(r.ok, true, `${label}: accepted`);
    assertAsFresh(env, await fresh(nd), KEEP, label);
    assert.equal(read(env, '_fcirActive'), true, `${label}: FCIR/ASAP stays active`);
    assert.equal(env.app.getFlights().length, 1, `${label}: one saved flight`);
    assert.equal(env.app.S.ofpRevision, '7.0', `${label}: the printed revision`);
  }
});

// ══ TC-198-030 ══════════════════════════════════════════════════════════════
test('TC-198-030 block / MIN fuel: positive +1500 / +1200 and the crew block entry gone; negative the other fuel rows not listed', async () => {
  const od = doc('L16'), nd = bump(doc('L16'), 3);
  assert.equal(setAfter(od, 'BLOCK', '110000'), 1); assert.equal(setAfter(od, 'MINF', '100000'), 1);
  assert.equal(setAfter(nd, 'BLOCK', '111500'), 1); assert.equal(setAfter(nd, 'MINF', '101200'), 1);
  const env = await opened(od, 'old');
  Object.assign(env.app.S, { blockFuel: '99.9', blockFuelEntered: 99900 }); env.app.saveFlight();
  const r = await revise(env, nd, 'new');
  const fuel = rowsOf(r, 'Fuel');
  assert.deepStrictEqual(fuel.find(x => x.field === 'blockFuel'), { group: 'Fuel', field: 'blockFuel', code: 'changed', old: '110000', new: '111500', delta: 1500 });
  assert.deepStrictEqual(fuel.find(x => x.field === 'minfFuel'), { group: 'Fuel', field: 'minfFuel', code: 'changed', old: '100000', new: '101200', delta: 1200 });
  assert.deepStrictEqual(fuel.map(x => x.field).sort(), ['blockFuel', 'minfFuel'], 'negative: no other fuel row');
  const f = await fresh(nd);
  assert.equal(env.app.S.blockFuel, '111.5'); assert.equal(env.app.S.blockFuelRaw, 111500); assert.equal(env.app.S.minfFuelRaw, 101200);
  assert.equal(env.app.S.blockFuelEntered, null, 'the crew block entry is gone');
  assert.equal(env.app.getFlights()[0].state.blockFuelRaw, 111500, 'saved');
  assertAsFresh(env, f, { userNotes: '', preParkingNotes: '', descParkingNotes: '', fcirAsap: false, fcirNarrative: '' }, 'L16 fuel');
});

// ══ TC-198-031 ══════════════════════════════════════════════════════════════
test('TC-198-031 slot time (L16): positive moved and removed; negative a revision without a slot change lists none', async () => {
  const base = () => { const d = doc('L16'); assert.ok(replaceIn(d, /NOT BEFORE \d{4}Z/, 'NOT BEFORE 1200Z') >= 1); return d; };
  const moved = bump(base(), 3); replaceIn(moved, /NOT BEFORE 1200Z/, 'NOT BEFORE 1230Z');
  let env = await opened(base(), 'old');
  enterEverything(env);
  let r = await revise(env, moved, 'new');
  assertAsFresh(env, await fresh(moved), KEEP, 'slot (oracle)');
  const s = rowsOf(r, 'Times').find(x => x.field === 'slotTime');
  assert.equal(s.code, 'changed'); assert.match(s.old, /1200Z/); assert.match(s.new, /1230Z/);
  assert.match(env.app.S.slotTime, /1230Z/);
  const removed = bump(base(), 3); replaceIn(removed, /WHEELS UP NOT BEFORE 1200Z/, 'WHEELS UP NOW AFTER  1200Z');
  env = await opened(base(), 'old');
  r = await revise(env, removed, 'new');
  const s2 = rowsOf(r, 'Times').find(x => x.field === 'slotTime');
  assert.equal(s2.code, 'removed'); assert.match(s2.old, /1200Z/); assert.equal(s2.new, null);
  assert.equal(env.app.S.slotTime, (await fresh(removed)).S.slotTime);
  env = await opened(base(), 'old');
  r = await revise(env, bump(base(), 3), 'new');
  assert.equal(rowsOf(r, 'Times').filter(x => x.field === 'slotTime').length, 0, 'negative');
});

// ══ TC-198-032 ══════════════════════════════════════════════════════════════
test('TC-198-032 DOT exemption (L22): positive the number changed; negative an unchanged DOT is not listed', async () => {
  const base = () => { const d = doc('L22'); assert.ok(replaceIn(d, /^NO \d+[A-Z]?\.$/, 'NO 11111A.') >= 1); return d; };
  const nd = bump(base(), 4); replaceIn(nd, /^NO 11111A\.$/, 'NO 22222A.');
  let env = await opened(base(), 'old');
  enterEverything(env);
  let r = await revise(env, nd, 'new');
  assertAsFresh(env, await fresh(nd), KEEP, 'DOT (oracle)');
  const row = rowsOf(r, 'Alternates').find(x => x.field === 'dotExemption');
  assert.equal(row.code, 'changed');
  assert.match(row.old.number, /11111A/); assert.match(row.new.number, /22222A/);
  assert.match(env.app.S.dotExemption.number, /22222A/);
  env = await opened(base(), 'old');
  r = await revise(env, bump(base(), 4), 'new');
  assert.equal(r.changes.rows.filter(x => x.field === 'dotExemption').length, 0, 'negative');
});

// ══ TC-198-033 ══════════════════════════════════════════════════════════════
test('TC-198-033 CAT II/III (L14): positive one airport removed, and added (reverse); negative the other airports not listed', async () => {
  const full = doc('L14'), f = await fresh(full);
  const apts = Object.keys(f.S.catIiIiiApproaches);
  assert.ok(apts.length >= 2, 'L14 prints several');
  const last = apts[apts.length - 1];
  const less = clone(full);
  assert.ok(dropLines(less, t => t.startsWith(last + ' CAT ')) >= 1);
  let env = await opened(full, 'old');
  enterEverything(env);
  const lessRev = bump(clone(less), 2);
  let r = await revise(env, lessRev, 'new');
  assertAsFresh(env, await fresh(lessRev), KEEP, 'CAT II/III (oracle)');
  let rows = rowsOf(r, 'CAT II/III');
  assert.deepStrictEqual(rows.map(x => [x.field, x.key, x.code]), [['catIiIiiApproaches', last, 'removed']], 'only that airport');
  assert.equal(rows[0].new, null);
  assert.ok(!(last in env.app.S.catIiIiiApproaches));
  env = await opened(less, 'old');
  r = await revise(env, bump(clone(full), 2), 'new');
  rows = rowsOf(r, 'CAT II/III');
  assert.deepStrictEqual(rows.map(x => [x.key, x.code]), [[last, 'added']]);
  assert.deepStrictEqual(clone(env.app.S.catIiIiiApproaches), f.S.catIiIiiApproaches);
});

// ══ TC-198-034 ══════════════════════════════════════════════════════════════
test('TC-198-034 ETOPS (L22): positive entry +10 min; negative the exit unchanged and not listed', async () => {
  const od = doc('L22'), nd = bump(doc('L22'), 4);
  // the type line: "... ETOPS Entry HH.MM"
  const setEntry = (d, v) => { let n = 0; d.pages.forEach(p => lines(p).forEach(l => { const w = l.words;
    const k = w.findIndex(i => p.items[i].str === 'Entry');
    if (k > 0 && p.items[w[k - 1]].str === 'ETOPS' && w[k + 1] !== undefined) { p.items[w[k + 1]].str = v; n++; } })); return n; };
  assert.ok(setEntry(od, '05.00') >= 1); assert.ok(setEntry(nd, '05.10') >= 1);
  const env = await opened(od, 'old');
  enterEverything(env);
  const r = await revise(env, nd, 'new');
  assertAsFresh(env, await fresh(nd), KEEP, 'ETOPS (oracle)');
  const e = rowsOf(r, 'ETOPS');
  assert.deepStrictEqual(e.find(x => x.field === 'etopsEntry'), { group: 'ETOPS', field: 'etopsEntry', code: 'changed', old: '05:00', new: '05:10', delta: 10 });
  assert.equal(e.filter(x => x.field === 'etopsExit').length, 0, 'negative: exit not listed');
  assert.equal(env.app.S.etopsEntryMins, 310);
});

// ══ TC-198-035 ══════════════════════════════════════════════════════════════
test('TC-198-035 crew (L14): positive 3 -> 4 pilots (chips rebuilt, crewVerified reset); negative same crew: no row; no crew name anywhere', async () => {
  const full = doc('L14'), f = await fresh(full);
  assert.equal(f.S.operatingPilots, 4, 'L14 prints 4 pilots');
  const isPilot = (p, l) => l.words.length > 1 && /^(CA|FO1?|FO2|SO|AO|RO)$/.test(p.items[l.words[0]].str) && /^\d{1,7}$/.test(p.items[l.words[1]].str);
  const three = clone(full);
  three.pages.forEach(p => { const ls = lines(p); const pi = ls.map((l, i) => isPilot(p, l) ? i : -1).filter(i => i >= 0);
    if (pi.length !== 4) return;
    const drop = new Set(ls[pi[3]].idx);
    const nx = ls[pi[3] + 1]; if (nx && lineText(p, nx).startsWith('TO/LNDG')) nx.idx.forEach(i => drop.add(i));
    p.items = p.items.filter((_, i) => !drop.has(i)); });
  const env = await opened(three, 'old');
  assert.equal(env.app.S.operatingPilots, 3);
  enterEverything(env);
  assert.equal(env.app.S.crewVerified, true);
  const fullRev = bump(clone(full), 2);
  const r = await revise(env, fullRev, 'new');
  assertAsFresh(env, await fresh(fullRev), KEEP, 'crew (oracle)');
  const c = rowsOf(r, 'Crew');
  assert.deepStrictEqual(c.find(x => x.field === 'operatingPilots'), { group: 'Crew', field: 'operatingPilots', code: 'changed', old: 3, new: 4, delta: 1 });
  assert.equal(env.app.S.crewMembers.length, 4); assert.equal(env.app.S.crewVerified, false);
  assert.deepStrictEqual(clone(env.app.S.crewMembers), f.S.crewMembers);
  // no name: none of the printed crew names (read from the parser at run time) is in the change list or the save
  const names = f.env.app._ofpParse(read(f.env, 'pdfRawText'), read(f.env, 'pdfPages')).crewMembers.flatMap(m => [m.lastName, m.firstName]).filter(n => n && n.length > 2);
  assert.ok(names.length >= 4);
  const blob = JSON.stringify(r.changes) + env.app.sandbox.localStorage.getItem('rp_flights');
  names.forEach(n => assert.ok(!blob.includes(n), 'no crew name in the change list or the save'));
  const env2 = await opened(full, 'old');
  const r2 = await revise(env2, bump(clone(full), 2), 'new');
  assert.equal(rowsOf(r2, 'Crew').length, 0, 'negative');
});

// ══ TC-198-036 ══════════════════════════════════════════════════════════════
test('TC-198-036 airports: NOTAM ID changed, TAF worsened, curfew moved, crew-pasted boxes replaced; alerts as the alert code gives; unchanged airports not listed; removed / added airports', async () => {
  const od = doc('L14'), f0 = await fresh(od);
  const dest = f0.S.destIcao;
  // one NOTAM ID at the destination (read at run time) becomes an invented one
  const id = (f0.env.app._ofpParse(read(f0.env, 'pdfRawText'), read(f0.env, 'pdfPages')).airportData[dest].notamItems || []).map(x => x.id).find(Boolean);
  assert.ok(id, 'a destination NOTAM with an ID');
  const nd = bump(doc('L14'), 2);
  const esc = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  assert.ok(replaceIn(nd, new RegExp('\\b' + esc(id) + '\\b'), 'Z9901/26') >= 1, 'NOTAM ID');
  assert.ok(replaceIn(nd, /\b(?:P6SM|9999)\b/g, m => (m === '9999' ? '0100' : '1/4SM')) >= 1, 'TAF visibility worsened');
  assert.ok(replaceIn(nd, /(CURFEW:? )\d{4}-\d{4}Z/, '$11200-2100Z') >= 1, 'curfew moved');
  const f1 = await fresh(nd);
  const env = await opened(od, 'old');
  const apt = read(env, 'airportData');
  apt[dest] = { ...apt[dest], notams: apt[dest].notams + '\nCREW PASTED NOTAM', weather: 'CREW PASTED WEATHER' };
  env.app.saveFlight();
  const r = await revise(env, nd, 'new');
  const nrows = rowsOf(r, 'NOTAMs').filter(x => x.field === 'notams' && x.key.startsWith(dest + ' '));
  assert.ok(nrows.some(x => x.code === 'added' && x.key.includes('Z9901/26')), 'the new ID added');
  assert.ok(nrows.some(x => x.code === 'removed' && x.key.includes(id)), 'the old ID removed');
  const now = read(env, 'airportData');
  assert.ok(now[dest].notams.includes('Z9901/26') && !new RegExp('\\b' + esc(id) + '\\b').test(now[dest].notams), 'old NOTAM gone, new present');
  assert.ok(!now[dest].notams.includes('CREW PASTED') && !now[dest].weather.includes('CREW PASTED'), 'crew-pasted boxes replaced (D-TBD-6-8)');
  assert.deepStrictEqual(clone(now), f1.apt, 'airportData as a fresh import of the revision');
  assert.ok(r.changes.rows.some(x => x.code === 'crew-text-replaced' && x.group === 'NOTAMs' && x.key === dest));
  assert.ok(r.changes.rows.some(x => x.code === 'crew-text-replaced' && x.group === 'Weather' && x.key === dest));
  assert.ok(rowsOf(r, 'Weather').some(x => x.code === 'changed'), 'weather listed');
  assert.ok(rowsOf(r, 'Curfew').some(x => x.code === 'changed'), 'curfew listed');
  // alerts: the before / after compare of the unchanged alert code, on fresh imports (with the crew's pasted text before)
  const bEnv = await opened(od, 'b'); const bApt = read(bEnv, 'airportData');
  bApt[dest] = { ...bApt[dest], notams: bApt[dest].notams + '\nCREW PASTED NOTAM', weather: 'CREW PASTED WEATHER' };
  const before = bEnv.app._aptAlertSnap();
  const worse = Object.keys(f1.snap).filter(i => bEnv.app._aptAlertDiff(before[i], f1.snap[i]) === 'worse').sort();
  assert.ok(worse.length >= 1, 'the revision makes an airport worse');
  assert.deepStrictEqual(clone(read(env, '[..._aptAlerts]')).sort(), worse, 'worse airports alerted, no other');
  // negative: a revision that changes the one NOTAM ID only: every other airport keeps its status, gets no new alert, is not listed
  const nd2 = bump(doc('L14'), 2);
  replaceIn(nd2, new RegExp('\\b' + esc(id) + '\\b'), 'Z9901/26');
  const f2 = await fresh(nd2), env2 = await opened(od, 'old');
  enterEverything(env2);
  // a pending alert (with its cause and the red icon) on an airport the revision leaves unchanged is carried over
  const keepI = Object.keys(f2.snap).find(i => i !== dest);
  const cause = { base: f0.snap[keepI], last: { wx: true, curfew: false, keys: [] }, came: [] };
  vm.runInContext(`_aptAlerts.add(${JSON.stringify(keepI)}); _aptAlertCause.set(${JSON.stringify(keepI)}, ${JSON.stringify(cause)}); _aptAlertIcon = true;`, env2.app.sandbox);
  const r2 = await revise(env2, nd2, 'new');
  assertAsFresh(env2, f2, KEEP, 'airports (oracle)');
  assert.ok(clone(read(env2, '[..._aptAlerts]')).includes(keepI), 'pending alert kept');
  const c2 = clone(read(env2, `_aptAlertCause.get(${JSON.stringify(keepI)})`));
  assert.deepStrictEqual([c2.base, c2.last, c2.came], [cause.base, cause.last, cause.came], 'its cause kept');
  assert.equal(read(env2, '_aptAlertIcon'), true, 'the red icon kept');
  const listed = new Set(r2.changes.rows.filter(x => ['NOTAMs', 'Weather', 'Curfew'].includes(x.group)).map(x => x.key.split(' ')[0]));
  assert.deepStrictEqual([...listed], [dest], 'only the destination listed');
  const others = Object.keys(f2.snap).filter(i => i !== dest);
  assert.ok(others.length >= 1);
  others.forEach(i => assert.deepStrictEqual(f2.snap[i], f0.snap[i], `${i}: status kept`));
  assert.ok(clone(read(env2, '[..._aptAlerts]')).every(i => i === dest || i === keepI), 'no new alert elsewhere');
  // better clears: the worsened package open with its alerts pending, revised back: an airport now better loses its alert
  const back = bump(doc('L14'), 3), fb = await fresh(back);
  const better = Object.keys(fb.snap).filter(i => fb.env.app._aptAlertDiff(f1.snap[i], fb.snap[i]) === 'better');
  const sameI = Object.keys(fb.snap).filter(i => fb.env.app._aptAlertDiff(f1.snap[i], fb.snap[i]) === 'same');
  assert.ok(better.length >= 1 && sameI.length >= 1);
  const env3 = await opened(nd, 'worse');
  vm.runInContext(`${JSON.stringify(better.concat(sameI[0]))}.forEach(i => _aptAlerts.add(i)); _aptAlertIcon = true;`, env3.app.sandbox);
  await revise(env3, back, 'back');
  const worseBack = Object.keys(fb.snap).filter(i => fb.env.app._aptAlertDiff(f1.snap[i], fb.snap[i]) === 'worse');
  assert.deepStrictEqual(clone(read(env3, '[..._aptAlerts]')).sort(), [sameI[0], ...worseBack].sort(), 'better cleared, unchanged kept, worse alerted');
  better.forEach(i => assert.ok(!clone(read(env3, '[..._aptAlerts]')).includes(i), `${i}: better, cleared`));

  // L06 -> L07 (a real pair, two legs): a pending alert of an airport the revision removes is dropped; added airports listed, not alerted
  const e6 = await opened(doc('L06'), 'l06');
  const a6 = Object.keys(e6.app._aptAlertSnap()), f7 = await fresh(doc('L07')), a7 = Object.keys(f7.snap);
  const gone = a6.filter(i => !a7.includes(i)), added = a7.filter(i => !a6.includes(i));
  assert.ok(gone.length >= 1 && added.length >= 1);
  vm.runInContext(`_aptAlerts.add(${JSON.stringify(gone[0])}); _aptAlertIcon = true;`, e6.app.sandbox);
  const r6 = await revise(e6, doc('L07'), 'l07');
  assert.equal(r6.ok, true);
  assert.ok(!read(e6, '[..._aptAlerts]').includes(gone[0]), 'removed airport: pending alert dropped');
  added.forEach(i => { assert.ok(r6.changes.rows.some(x => x.group === 'NOTAMs' && x.field === 'airport' && x.key === i && x.code === 'added'), `${i} listed`);
    assert.ok(!read(e6, '[..._aptAlerts]').includes(i), `${i} not alerted`); });
});

// ══ TC-198-037 ══════════════════════════════════════════════════════════════
test('TC-198-037 times: positive the crew OUT, OFF and IN are gone and the OFP times dated as at import; negative no crew time = a fresh import', async () => {
  const nd = bump(doc('L09'), 5), f = await fresh(nd);
  const env = await opened(doc('L09'), 'old');
  Object.assign(env.app.S, { outZ: '0101', offZ: '0202', etaDest: '0303' }); env.app.saveFlight();
  const r = await revise(env, nd, 'new');
  assert.equal(r.ok, true);
  assert.equal(env.app.S.outZ, f.S.outZ); assert.equal(env.app.S.offZ, ''); assert.equal(env.app.S.etaDest, f.S.etaDest);
  assert.notEqual(env.app.S.outZ, '0101');
  assert.deepStrictEqual(clone(read(env, '_tl')), f.tl, 'dated as at import');
  const env2 = await opened(doc('L09'), 'old');
  await revise(env2, nd, 'new');
  assertAsFresh(env2, f, { userNotes: '', preParkingNotes: '', descParkingNotes: '', fcirAsap: false, fcirNarrative: '' }, 'negative');
});

// ══ TC-198-038 ══════════════════════════════════════════════════════════════
test('TC-198-038 the three kept things: positive kept as entered; negative none entered stay empty; ATIS and scratchpad reset', async () => {
  const env = await opened(doc('L16'), 'old');
  Object.assign(env.app.S, KEEP, { preAtisNotes: 'ATIS 1', descAtisLetter: 'R', enrouteScratch: 'SCRATCH' });
  vm.runInContext('_fcirActive = true', env.app.sandbox); env.app.saveFlight();
  await revise(env, bump(doc('L16'), 3), 'new');
  KEPT.forEach(k => assert.deepStrictEqual(clone(env.app.S[k]), KEEP[k], k));
  const saved = env.app.getFlights()[0].state;
  KEPT.forEach(k => assert.deepStrictEqual(saved[k], KEEP[k], `saved ${k}`));
  assert.equal(read(env, '_fcirActive'), true);
  assert.equal(env.app.S.preAtisNotes, ''); assert.equal(env.app.S.descAtisLetter, ''); assert.equal(env.app.S.enrouteScratch, '');
  // a narrative with the toggle off is kept too (O-TBD-6-9: the Exec chose A, keep it)
  const env3 = await opened(doc('L16'), 'old');
  Object.assign(env3.app.S, { fcirAsap: false, fcirNarrative: 'INVENTED NARRATIVE' }); env3.app.saveFlight();
  await revise(env3, bump(doc('L16'), 3), 'new');
  assert.equal(env3.app.S.fcirAsap, false); assert.equal(env3.app.S.fcirNarrative, 'INVENTED NARRATIVE');
  const env2 = await opened(doc('L16'), 'old');
  await revise(env2, bump(doc('L16'), 3), 'new');
  assert.deepStrictEqual(clone(KEPT.map(k => env2.app.S[k])), ['', '', '', false, ''], 'negative: empty / off');
  assert.equal(read(env2, '_fcirActive'), false);
});

// ══ TC-198-039 ══════════════════════════════════════════════════════════════
test('TC-198-039 identity (D-TBD-6-9): another Flight ID, callsign, date, origin and destination accepted, listed, one record under the open id; negative none listed', async () => {
  const fo = await fresh(doc('L01')), fn = await fresh(doc('L22'));
  const cs = s => s.verbalCallsign || s.radioCallsign;
  assert.notEqual(fo.S.fltNum, fn.S.fltNum); assert.notEqual(cs(fo.S), cs(fn.S)); assert.notEqual(fo.S.date, fn.S.date);
  const env = await opened(doc('L01'), 'old');
  enterEverything(env);
  // other saved flights (distinct ids): the open one is in the middle
  const other = { id: 'f_other', fltNum: 'OTHER', date: 'X', at: '', state: {}, aptData: {}, timeline: {} };
  env.app.putFlights([other].concat(env.app.getFlights()).concat([{ ...other, id: 'f_other2' }]));
  const openId = env.app.getFlights()[1].id;
  const r = await revise(env, doc('L22'), 'new');
  assert.equal(r.ok, true);
  assertAsFresh(env, fn, KEEP, 'identity (oracle)');
  const idr = rowsOf(r, 'Identity');
  assert.deepStrictEqual(idr.find(x => x.field === 'fltNum'), { group: 'Identity', field: 'fltNum', code: 'identity-changed', old: fo.S.fltNum, new: fn.S.fltNum });
  assert.deepStrictEqual(idr.find(x => x.field === 'callsign'), { group: 'Identity', field: 'callsign', code: 'identity-changed', old: cs(fo.S), new: cs(fn.S) });
  ['date', 'origIcao', 'destIcao'].forEach(f => assert.ok(idr.some(x => x.field === f && x.code === 'changed'), f));
  const fl = clone(env.app.getFlights());
  assert.deepStrictEqual(fl.map(x => x.id), ['f_other', openId, 'f_other2'], 'one record, same id and place');
  assert.equal(fl[1].fltNum, fn.S.fltNum); assert.equal(fl[1].date, fn.S.date);
  assert.equal(tagOf(env.store.get(openId)), 'new'); assert.equal(env.store.size, 1, 'no second stored PDF');
  const env2 = await opened(doc('L16'), 'old');
  const r2 = await revise(env2, bump(doc('L16'), 3), 'new');
  assert.equal(rowsOf(r2, 'Identity').length, 0, 'negative');
});

// ══ TC-198-040 ══════════════════════════════════════════════════════════════
test('TC-198-040 refusals leave nothing behind: not an OFP (D89), a non-FlightKeys open flight or upload, a commit that throws', async () => {
  const env = await opened(doc('L16'), 'old');
  Object.assign(env.app.S, KEEP, { offZ: '0102' }); env.app.saveFlight();
  vm.runInContext('_aptAlerts.add(S.destIcao); _aptAlertIcon = true;', env.app.sandbox);
  await settle();
  const before = stateOf(env);
  // D89: both format markers
  const mixed = bump(doc('L16'), 3);
  mixed.pages[0].items.push({ str: 'BRIEF PAGE 1 OF 2', x: 30, y: 6, w: 80, h: 8, font: 'f' });   // a line of its own
  const r1 = await revise(env, mixed, 'mixed');
  assert.deepStrictEqual(r1, { ok: false, code: 'not-ofp' });
  assert.equal(env.toasts.at(-1)[0], 'err'); assert.match(env.toasts.at(-1)[1], /^OFP format not recognised: both FlightKeys/);
  assert.equal(stateOf(env), before, 'not an OFP: nothing changed');
  // the upload is not FlightKeys (a synthetic parser result without the FlightKeys fields)
  const r2 = clone(env.app._ofpRevise({ fltNum: 'X', airportData: {} }, null, { buf: bytes('x'), fullText: 'x', pages: null }));
  assert.deepStrictEqual(r2, { ok: false, code: 'not-supported' });
  assert.equal(stateOf(env), before, 'upload not FlightKeys: nothing changed');
  // the open flight is not FlightKeys (synthetic: the format mark taken away)
  const fmt = env.app.S.ofpFormat; delete env.app.S.ofpFormat;
  const b2 = stateOf(env);
  assert.deepStrictEqual(await revise(env, bump(doc('L16'), 3), 'new'), { ok: false, code: 'not-supported' });
  assert.equal(stateOf(env), b2, 'open flight not FlightKeys: nothing changed');
  env.app.S.ofpFormat = fmt;
  const b3 = stateOf(env);   // (the format mark is back, as the last key of S)
  // a commit that throws half-way: everything put back
  vm.runInContext('__tl = _tlBuild; _tlBuild = () => { throw new Error("synthetic"); };', env.app.sandbox);
  assert.deepStrictEqual(await revise(env, bump(doc('L16'), 3), 'new'), { ok: false, code: 'failed' });
  vm.runInContext('_tlBuild = __tl;', env.app.sandbox);
  assert.equal(stateOf(env), b3, 'failed: nothing changed');
});

// ══ TC-198-041 ══════════════════════════════════════════════════════════════
test('TC-198-041 no gate: same, lower and "-.-" revisions accepted; an identical package gives no-changes and a fresh import plus the three kept things', async () => {
  const at = n => bump(doc('L13'), 4, n);   // L13 prints release 4
  for (const [od, nd, what] of [[at('4.0'), at('4.0'), 'same'], [at('4.0'), bump(doc('L13'), 3), 'lower'], [at('4.0'), at('-.-'), '-.- over a number']]) {
    const env = await opened(od, 'old');
    const r = await revise(env, nd, 'new');
    assert.equal(r.ok, true, what);
  }
  const env = await opened(doc('L13'), 'old');
  Object.assign(env.app.S, KEEP); vm.runInContext('_fcirActive = true', env.app.sandbox); env.app.saveFlight();
  const r = await revise(env, doc('L13'), 'new');
  assert.deepStrictEqual(r.changes, { status: 'no-changes', from: '4.0', to: '4.0', rows: [] });
  assertAsFresh(env, await fresh(doc('L13')), KEEP, 'identical');
});

// ══ TC-198-042 ══════════════════════════════════════════════════════════════
test('TC-198-042 save: stored PDF replaced under the open id; the change list after loadFlight(); no old parse; an unsaved open flight saves normally', async () => {
  const nd = bump(doc('L16'), 3);
  assert.equal(setAfter(nd, 'BLOCK', '121500'), 1);
  const env = await opened(doc('L16'), 'old');
  const id = env.app.getFlights()[0].id;
  assert.equal(tagOf(env.store.get(id)), 'old');
  const r = await revise(env, nd, 'new');
  assert.equal(r.previousAvailable, true);
  assert.equal(env.app.getFlights().length, 1); assert.equal(env.app.getFlights()[0].id, id);
  assert.equal(tagOf(env.store.get(id)), 'new', 'stored PDF replaced under the same id'); assert.equal(env.store.size, 1);
  env.app.resetStateForNewFlight();
  env.app.loadFlight(env.app.getFlights()[0]);
  await settle();
  assert.deepStrictEqual(clone(env.app.S.ofpRevisionChanges), r.changes, 'saved with the flight');
  assert.ok(env.app.S.ofpRevisionChanges.rows.some(x => x.field === 'blockFuel' && x.new === '121500'));
  // no old parse: the flight reopened before its PDF was re-read and with no stored PDF
  env.store.clear();
  env.app.loadFlight(env.app.getFlights()[0]); await settle();
  const r2 = await revise(env, bump(doc('L16'), 4), 'newer');
  assert.deepStrictEqual(r2.changes, { status: 'previous-unavailable', from: null, to: '4.0', rows: [] });
  assert.equal(env.app.getFlights().length, 1);
  // pasted text (no PDF): no old parse either
  const envP = newApp();
  envP.app.sandbox.document.getElementById('manualText').value = '';
  const txt = read(await opened(doc('L16'), 'x'), 'pdfRawText');
  vm.runInContext(`++_loadSeq; resetStateForNewFlight(); pdfRawText = ${JSON.stringify(txt)}; pdfArrayBuffer = null; parseOFP();`, envP.app.sandbox);
  const rP = await revise(envP, bump(doc('L16'), 3), 'new');
  assert.equal(rP.changes.status, 'previous-unavailable');
  // an unsaved open flight: saved as an import saves it
  const envU = await opened(doc('L16'), 'old');
  envU.app.putFlights([]);
  const rU = await revise(envU, bump(doc('L16'), 3), 'new');
  assert.equal(rU.ok, true);
  assert.equal(envU.app.getFlights().length, 1); assert.equal(envU.app.getFlights()[0].fltNum, envU.app.S.fltNum);
});

// ══ TC-198-043 ══════════════════════════════════════════════════════════════
test('TC-198-043 comparator inputs (D-TBD-6-7): the findings, Dispatch / RAIM flags and OFP Remarks state it reads equal S after an ordinary import (26 x 1)', async () => {
  let n = 0;
  for (const label of Object.keys(docs())) {
    const env = await opened(doc(label), label);
    const S = env.app.S;
    const r = env.app._ofpRevisionReads(env.app._ofpParse(read(env, 'pdfRawText'), read(env, 'pdfPages')));
    assert.deepStrictEqual(r.shown.map(f => f.message), env.app._ofpShownFindings(S.ofpFindings).map(f => f.message), `${label}: findings`);
    assert.equal(r.dispatchPrinted, S.dispatchPrinted === true, `${label}: dispatchPrinted`);
    assert.equal(r.raimAttention, S.raimAttention === true, `${label}: raimAttention`);
    assert.equal(r.ofpRemarksOpen, S.ofpRemarksOpen === true, `${label}: ofpRemarksOpen`);
    n++;
  }
  assert.equal(n, 26);
});

// ══ TC-198-044 ══════════════════════════════════════════════════════════════
test('TC-198-044 the printed revision: S.ofpRevision on every FlightKeys import as printed (positive), deleted by the reset (negative)', async () => {
  const env = await opened(bump(doc('L16'), 6), 'a');
  assert.equal(env.app.S.ofpRevision, '6.0');
  assert.equal(env.app.getFlights()[0].state.ofpRevision, '6.0');
  const env2 = await opened(bump(doc('L16'), 6, '-.-'), 'b');
  assert.equal(env2.app.S.ofpRevision, '-.-');
  env.app.resetStateForNewFlight();
  assert.ok(!('ofpRevision' in env.app.S) && !('ofpRevisionChanges' in env.app.S));
});

// ══ TC-198-045 to -047: every airport field the card status reads is compared (F-116) ═══════════════════════════
// evalAirport() reads an airport's weather, E-WINS forecast and window, and OFP Remarks weather; evalCurfew() its
// curfew; the timeline an alternate's ETA and offset; evalAirport() a CFS alternate's weather window.
const parsed = env => clone(env.app._ofpParse(read(env, 'pdfRawText'), read(env, 'pdfPages')));
const diffOf = (env, p, n) => clone(env.app._ofpRevisionDiff(p, n, null));

test('TC-198-045 remarks weather (L15): positive only the OFP Remarks weather changed lists one Weather row, no text; negative unchanged lists none', async () => {
  const f0 = await fresh(doc('L15'));
  const res = parsed(f0.env);
  const icao = Object.keys(res.airportData).find(i => (res.airportData[i].remarksWeather || []).length);
  assert.ok(icao, 'an airport with remarks weather');
  const w = res.airportData[icao].remarksWeather[0];
  // the literal written into the remark's own printed lines (its page), nowhere else
  const setRemark = (d, value) => { const p = d.pages[w.page - 1]; let n = 0;
    lines(p).filter(l => l.words.length && w.text.includes(lineText(p, l))).forEach(l => l.words.forEach(i => {
      if (/^(9999|8000|0100)$/.test(p.items[i].str) && !n) { p.items[i].str = value; n++; } }));
    assert.equal(n, 1, 'one visibility in the remark'); return d; };
  const base = () => setRemark(doc('L15'), '8000');
  const nd = setRemark(bump(doc('L15'), 2), '0100');
  const env = await opened(base(), 'old');
  assert.match(read(env, 'airportData')[icao].remarksWeather[0].text, /\b8000\b/);
  enterEverything(env);
  const r = await revise(env, nd, 'new');
  assertAsFresh(env, await fresh(nd), KEEP, 'remarks weather (oracle)');
  const wx = rowsOf(r, 'Weather').filter(x => x.code !== 'crew-text-replaced');
  assert.deepStrictEqual(wx.map(x => [x.field, x.key, x.code]), [['remarksWeather', icao, 'changed']]);
  assert.ok(!('old' in wx[0]) && !('new' in wx[0]), 'no weather text in the row');
  assert.match(read(env, 'airportData')[icao].remarksWeather[0].text, /\b0100\b/);
  const env2 = await opened(base(), 'old');
  const r2 = await revise(env2, setRemark(bump(doc('L15'), 2), '8000'), 'new');
  assert.equal(rowsOf(r2, 'Weather').length, 0, 'negative: no Weather row');
});

test('TC-198-046 E-WINS window (L22, synthetic parser result): positive set or changed lists one Weather row; negative unchanged, or without an E-WINS forecast, lists none', async () => {
  const env = await opened(doc('L22'), 'old');
  const prev = parsed(env);
  const ew = Object.keys(prev.airportData).find(i => prev.airportData[i].ewinsWeather);
  const other = Object.keys(prev.airportData).find(i => !prev.airportData[i].ewinsWeather);
  assert.ok(ew && other);
  assert.equal(prev.airportData[ew].ewinsWindow, '', 'the FlightKeys parser gives no E-WINS window (D66)');
  const set = (r, icao, v) => { const n = clone(r); n.airportData[icao].ewinsWindow = v; return n; };
  const n1 = set(prev, ew, '1000Z-1400Z');
  assert.deepStrictEqual(diffOf(env, prev, n1), [{ group: 'Weather', field: 'ewinsWindow', key: ew, code: 'added' }]);
  assert.deepStrictEqual(diffOf(env, n1, set(n1, ew, '1100Z-1500Z')), [{ group: 'Weather', field: 'ewinsWindow', key: ew, code: 'changed' }]);
  assert.deepStrictEqual(diffOf(env, n1, clone(n1)), [], 'negative: unchanged');
  assert.deepStrictEqual(diffOf(env, prev, set(prev, other, '1000Z-1400Z')), [], 'negative: no E-WINS forecast (not stored, not read)');
});

test('TC-198-047 alternates (L14, synthetic parser result): positive a CFS weather window or an offset from OUT changed is listed; negative unchanged, or the alternate removed, lists no such row', async () => {
  const env = await opened(doc('L14'), 'old');
  const prev = parsed(env);
  const ci = prev.altData.findIndex(a => a.wxWindow), oi = prev.altData.findIndex(a => typeof a.ofpOffsetMins === 'number');
  assert.ok(ci >= 0 && oi >= 0);
  const key = i => (prev.altData[i].role || '') + ' ' + prev.altData[i].icao;
  const alt = (i, f, v) => { const n = clone(prev); n.altData[i][f] = v; return n; };
  const p1 = alt(ci, 'wxWindow', '0100Z-0300Z');
  assert.deepStrictEqual(diffOf(env, p1, alt(ci, 'wxWindow', '0000Z-0400Z')), [{ group: 'Weather', field: 'wxWindow', key: key(ci), code: 'changed' }]);
  const p2 = alt(oi, 'ofpOffsetMins', 300);
  assert.deepStrictEqual(diffOf(env, p2, alt(oi, 'ofpOffsetMins', 315)),
    [{ group: 'Alternates', field: 'ofpOffsetMins', key: key(oi), code: 'changed', old: 300, new: 315, delta: 15 }]);
  assert.deepStrictEqual(diffOf(env, p1, clone(p1)), [], 'negative: unchanged');
  const gone = clone(prev); gone.altData.splice(ci, 1);
  const rows = diffOf(env, prev, gone).filter(x => x.key === key(ci));
  assert.deepStrictEqual(rows.map(x => [x.group, x.field, x.code]), [['Alternates', 'altData', 'removed']], 'negative: removed, listed once');
  // a real revision: the CFS window as its scenario row prints it ("HH:MM-HH:MM"), a literal written into the items
  const printed = prev.altData[ci].wxWindow.replace(/^(\d{2})(\d{2})Z-(\d{2})(\d{2})Z$/, '$1:$2-$3:$4');
  const nd = bump(doc('L14'), 2);
  assert.ok(replaceIn(nd, new RegExp('^' + printed + '$'), '00:00-04:00') >= 1, 'the window in the items');
  enterEverything(env);
  const r = await revise(env, nd, 'new');
  const f1 = await fresh(nd);
  assertAsFresh(env, f1, KEEP, 'CFS window (oracle)');
  const wrow = rowsOf(r, 'Weather').find(x => x.field === 'wxWindow');
  assert.deepStrictEqual([wrow.key, wrow.code, 'old' in wrow], [key(ci), 'changed', false]);
  const f0 = await fresh(doc('L14')), icao = prev.altData[ci].icao;
  assert.deepStrictEqual(wrow.status, { old: f0.snap[icao].wx, new: f1.snap[icao].wx }, 'status levels as two fresh imports give');
  assert.equal(env.app.S.altData.find(a => a.icao === icao && a.role === prev.altData[ci].role).wxWindow, '0000Z-0400Z');
});

// ══ TC-198-048 (F-119) ══════════════════════════════════════════════════════
test('TC-198-048 a plain PDF that is not an OFP: not-supported, no message, nothing changed (not-ofp is only the mixed D89 file)', async () => {
  const env = await opened(doc('L16'), 'old');
  const plain = { pages: [{ width: 612, height: 792, items: [{ str: 'INVENTED INVOICE', x: 72, y: 72, w: 120, h: 12 }, { str: 'TOTAL 120.00', x: 72, y: 100, w: 80, h: 12 }] }] };
  const before = stateOf(env), toasts = env.toasts.length;
  assert.deepStrictEqual(await revise(env, plain, 'plain'), { ok: false, code: 'not-supported' });
  assert.equal(env.toasts.length, toasts, 'no message');
  assert.equal(stateOf(env), before, 'nothing changed');
});

// ══ TC-198-060 (F-120) ══════════════════════════════════════════════════════
test('TC-198-060 F-120: a crew block entry made through the edit box is reset by a revision; the revised block and TOGW as a fresh import', async () => {
  const od = doc('L16'), nd = bump(doc('L16'), 3);
  assert.equal(setAfter(od, 'BLOCK', '110000'), 1); assert.equal(setAfter(nd, 'BLOCK', '111500'), 1);
  const env = await opened(od, 'old');
  const inp = { value: '', maxLength: 0, focus() {}, select() {} }, d0 = env.app.sandbox.document;
  env.app.sandbox.document = new Proxy(d0, { get: (t, p) => (p === 'getElementById' ? (id => (id === 'editInput' ? inp : t.getElementById(id))) : t[p]) });
  try { env.app.openEdit('blockFuel'); inp.value = '110.9'; env.app.confirmEdit(); } finally { env.app.sandbox.document = d0; }
  assert.equal(env.app.S.blockFuelEntered, 110900, 'the entry is taken');
  const f = await fresh(nd);
  const r = await revise(env, nd, 'new');
  assert.equal(r.ok, true);
  assert.equal(env.app.S.blockFuelEntered, null, 'the crew block entry is gone');
  assert.equal(env.app.S.blockFuel, '111.5');
  assert.equal(env.app.S.togwActual, f.S.togwActual, 'TOGW as a fresh import');
  assertAsFresh(env, f, { userNotes: '', preParkingNotes: '', descParkingNotes: '', fcirAsap: false, fcirNarrative: '' }, 'L16 block entry');
});
