'use strict';
/**
 * TC-198-029 to -044 — Item 6 PR 2: the revised-OFP logic (no UI). processRevisedPDF() reads a revised FlightKeys OFP
 * aside, compares it with the old OFP (_ofpRevisionDiff, parse result against parse result) and replaces the open
 * flight as a new import would (_ofpRevise), keeping only Notes, Parking and the FCIR/ASAP record (D-TBD-6-8); a
 * different callsign is listed, never refused (D-TBD-6-9); a different Flight ID is refused (D-TBD-6-14, amending
 * D-TBD-6-9 for the Flight ID); alerts as after an OUT edit (D-TBD-6-4).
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
 *   TC-198-039  identity (D-TBD-6-14, was D-TBD-6-9): positive another Flight ID refused, nothing changed; negative the
 *               same Flight ID with another callsign, date, origin, destination and aircraft type accepted and listed,
 *               one saved record under the open id; an identical identity lists no identity row
 *   TC-198-040  refusals leave nothing behind: not an OFP (D89), a non-FlightKeys open flight or upload, a commit that throws
 *   TC-198-041  (plan v1.54, was D-TBD-6-2) the same revision asks "Same revision", Yes loads; lower and "-.-" load with
 *               no question; an identical package: asked, Yes gives "no-changes", No changes nothing
 *   TC-198-042  save: the stored PDF replaced under the open id, the change list after loadFlight(), no old parse
 *               ("previous-unavailable"), an unsaved open flight saves normally
 *   TC-198-043  comparator inputs (D-TBD-6-7): the OFP Alerts and flags it reads equal S after an ordinary import (26 x 1)
 *   TC-198-044  the printed revision (S.ofpRevision) on every FlightKeys import, deleted by the reset
 *   TC-198-063  PR 3, the header: the revision as printed and the pill; negative none printed, not FlightKeys, markup
 *   TC-198-064  the pill's path: chooser, sheet, each refusal's message, nothing changed
 *   TC-198-065  the change list's exact strings, every group and code, both sentences, the title, esc()
 *   TC-198-066 to -068  rule 6 end to end, positive and negative: fuel, slot; DOT, ETOPS; CAT II/III, crew, airports
 *   TC-198-069  (D-TBD-6-14, was D-TBD-6-9) another Flight ID: the toast, no sheet; the same Flight ID with another
 *               callsign: listed first under Flight, does not block
 *   TC-198-070  close, reopen, from the saved flight; removed by an ordinary import
 *   TC-198-071  the other cards, the airport issues and the share text are the same with and without a list
 *   TC-198-072  D-TBD-6-10: ETOPS, Route, MEL/DDG and Remarks as groups of their own, positive and negative each
 *   TC-198-073  D-TBD-6-12: the DOT exemption alternate in the NOTES section's words, both directions; unchanged: no line, no word
 *   TC-198-074  D-TBD-6-14: only the Flight ID changed (number; day), same date and revision: refused before the undo,
 *               byte-identical, the toast "Flight ID does not match" only, the sheet as it was; negative the same ID loads
 *   TC-198-075  D-TBD-6-14: an empty Flight ID on the open flight, the revision or both: refused, nothing changed; the
 *               flight plan's ID (no day) raises the question (D-TBD-6-15 / -16), No: nothing changed
 *   TC-198-076  D-TBD-6-16 Question 1 "Different Flight ID": Yes keeps the open Flight ID, callsign and record, no Flight
 *               ID line (both directions); No and a tap outside: byte-identical, "OFP was not loaded"; negative another
 *               airline code or number without the day refused, no question; both without the day and equal: no question
 *   TC-198-077  D-TBD-6-16 Question 2 "Revision not readable": Yes loads with "-.-" against the open revision; No and a
 *               tap outside: byte-identical with the toast; negative "-.-" printed, a readable revision, an open flight
 *               without a revision: no question; both questions apply: Question 1 only
 *   TC-198-078  the questions: overtaken while open (discarded, nothing loads), only one open, the IDs escaped
 *   TC-198-083  Item 5a (Q99): the OFP Alerts sheet open while the stored PDF is re-read (stays) and while a revised
 *               OFP loads (closes, red again) or is refused (stays)
 *   TC-198-079  plan v1.54 Question 3 "Same revision": Yes loads and compares, No and a tap outside change nothing, "-.-"
 *               on both asks, overtaken discards; negative a different readable revision and an open flight without a
 *               revision ask nothing; Question 1 wins over the same revision
 *   TC-199-124  item 5 PR 3, F-132: Yes to "Different Flight ID" → no "FLIGHT NUMBER/CALLSIGN NOT CERTAIN" on OFP Alerts
 *               nor in the change list, now and at the next revision; every other alert stays; negative an ordinary import
 *   TC-199-125  item 5 PR 3, the change list end to end: positive a route remark removed (L23) = one alert removed;
 *               negative the same alerts: no OFP Alerts line; the new list saved with the flight
 *   TC-198-060  F-120: a block entry made through the edit box (S.blockFuelEntered) is reset by a revision (D-TBD-6-8)
 *   TC-198-084  S3 PR 3 (D-TBD-6-8): a revised OFP drops every reader highlight, from S and the save, and the three kept
 *               things stay; negative an ordinary reopen of the same flight keeps them (the same items)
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
// D-TBD-6-14: the release Flight ID (XXX123/DD, the first word of the first identity line "XXX123/DD AAAA - BBBB
// DD MON YY"), on every item that starts with it, becomes the literal `id`; other numbers of that shape are left alone
function setFlightId(d, id) {
  let rel = null;
  for (const p of d.pages) { for (const l of lines(p)) {
    const m = /^([A-Z]{2,3}\d{1,5}\/\d{2})\s+[A-Z]{4}\s+-\s+[A-Z]{4}\s+\d{2}\s+[A-Z]{3}\s+\d{2}(?:\s|$)/.exec(lineText(p, l));
    if (m) { rel = m[1]; break; } } if (rel) break; }
  assert.ok(rel, 'the release identity line');
  assert.ok(replaceIn(d, new RegExp('^' + rel.replace('/', '\\/') + '(?=\\s|$)'), id) >= 1, 'Flight ID printed');
  return d;
}
// a "VERBAL CALLSIGN - name" remark, after the last word of the first line of the release Remarks block
function addVerbalCallsign(d, name) {
  for (const p of d.pages) {
    const ls = lines(p), k = ls.findIndex(l => /^Remarks\s*$/.test(lineText(p, l)));
    if (k < 0 || !ls[k + 1]) continue;
    const last = p.items[ls[k + 1].words[ls[k + 1].words.length - 1]];
    p.items.push({ ...last, str: 'VERBAL CALLSIGN - ' + name, x: last.x + (last.w || 0) + 12, w: 120 });
    return d;
  }
  assert.fail('a Remarks block');
}
// the aircraft type in FPL field 9 ("-TYPE/W-"), on every copy, becomes the literal `type`
function setFplType(d, type) {
  assert.ok(replaceIn(d, /^-[A-Z0-9]{2,4}\/([HJML])-/, (m, w) => `-${type}/${w}-`) >= 1, 'FPL field 9');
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
  const r6 = await reviseYes(e6, doc('L07'), 'l07');   // plan v1.54: the pair prints the same revision, so it asks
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
// D-TBD-6-14 (Exec, 24 Dec) amends D-TBD-6-9 for the Flight ID: this test listed another Flight ID (L01 -> L22) and
// accepted it; it now expects the refusal, and the identity rows are tested with the same Flight ID on both sides.
test('TC-198-039 identity (D-TBD-6-14): positive another Flight ID refused, nothing changed; negative the same Flight ID with another callsign, date, origin, destination and type accepted, listed, one record under the open id', async () => {
  const cs = s => s.verbalCallsign || s.radioCallsign;
  // other saved flights (distinct ids): the open one is in the middle
  const others = env => { const other = { id: 'f_other', fltNum: 'OTHER', date: 'X', at: '', state: {}, aptData: {}, timeline: {} };
    env.app.putFlights([other].concat(env.app.getFlights()).concat([{ ...other, id: 'f_other2' }])); return env.app.getFlights()[1].id; };
  // positive: the OFP of another flight (L01 open, L22 chosen)
  const fo = await fresh(doc('L01')), fn = await fresh(doc('L22'));
  assert.notEqual(fo.S.fltNum, fn.S.fltNum);
  const env0 = await opened(doc('L01'), 'old');
  enterEverything(env0); others(env0); await settle();
  const before = stateOf(env0);
  assert.deepStrictEqual(await revise(env0, doc('L22'), 'new'), { ok: false, code: 'flight-id-mismatch' });
  assert.equal(stateOf(env0), before, 'another Flight ID: nothing changed');
  // negative: the same Flight ID (literal) on both, everything else of another flight, and a callsign remark
  const od = () => setFlightId(doc('L01'), 'TST0001/08'), nd = () => setFplType(addVerbalCallsign(setFlightId(bump(doc('L22'), 7), 'TST0001/08'), 'TESTER'), 'B748');   // plan v1.54: another revision, no question
  const so = await fresh(od()), sn = await fresh(nd());
  assert.equal(so.S.fltNum, 'TST0001/08'); assert.equal(sn.S.fltNum, 'TST0001/08'); assert.equal(sn.S.verbalCallsign, 'TESTER'); assert.equal(sn.S.acftType, 'B748');
  ['date', 'origIcao', 'destIcao', 'acftType'].forEach(f => assert.notEqual(so.S[f], sn.S[f], `${f} differs`));
  const env = await opened(od(), 'old');
  enterEverything(env);
  const openId = others(env);
  const r = await revise(env, nd(), 'new');
  assert.equal(r.ok, true);
  assertAsFresh(env, sn, KEEP, 'identity (oracle)');
  const idr = rowsOf(r, 'Identity');
  assert.ok(!idr.some(x => x.field === 'fltNum'), 'the same Flight ID: no Flight ID row');
  assert.deepStrictEqual(idr.find(x => x.field === 'callsign'), { group: 'Identity', field: 'callsign', code: 'identity-changed', old: cs(so.S), new: 'TESTER' });
  ['date', 'origIcao', 'destIcao', 'acftType'].forEach(f => assert.ok(idr.some(x => x.field === f && x.code === 'changed'), f));
  const fl = clone(env.app.getFlights());
  assert.deepStrictEqual(fl.map(x => x.id), ['f_other', openId, 'f_other2'], 'one record, same id and place');
  assert.equal(fl[1].fltNum, 'TST0001/08'); assert.equal(fl[1].date, sn.S.date);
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
  assert.equal(read(env, '_parseAs'), null, 'failed: the import step as for any other import');
});

// ══ TC-198-041 ══════════════════════════════════════════════════════════════
// Plan v1.54 (Exec 25 Dec, "Ask the crew") replaces D-TBD-6-2 on this path: this test accepted the same revision with no
// question; the same revision now asks "Same revision" (Yes loads, No changes nothing). Lower and "-.-" still load.
test('TC-198-041 (plan v1.54) the same revision asks, Yes loads; lower and "-.-" revisions load with no question; an identical package: asked, Yes gives no-changes and a fresh import plus the three kept things, No changes nothing', async () => {
  const at = n => bump(doc('L13'), 4, n);   // L13 prints release 4
  for (const [od, nd, what] of [[at('4.0'), bump(doc('L13'), 3), 'lower'], [at('4.0'), at('-.-'), '-.- over a number']]) {
    const env = await opened(od, 'old'), els = screen(env);
    const r = await revise(env, nd, 'new');
    assert.equal(r.ok, true, what); assert.equal(els.reviseAskOverlay.classList.contains('open'), false, `${what}: no question`);
  }
  assert.equal((await reviseYes(await opened(at('4.0'), 'old'), at('4.0'), 'same')).ok, true, 'same: asked, Yes loads');
  const env = await opened(doc('L13'), 'old');
  Object.assign(env.app.S, KEEP); vm.runInContext('_fcirActive = true', env.app.sandbox); env.app.saveFlight();
  const r = await reviseYes(env, doc('L13'), 'new');
  assert.deepStrictEqual(r.changes, { status: 'no-changes', from: '4.0', to: '4.0', rows: [] });
  assertAsFresh(env, await fresh(doc('L13')), KEEP, 'identical');
  const e2 = await opened(doc('L13'), 'old'), els2 = screen(e2), b2 = stateOf(e2);
  const no = await askThen(e2, els2, () => revise(e2, doc('L13'), 'new'), false);
  assert.deepStrictEqual([no.sheet.title, no.result], ['Same revision', { ok: false, code: 'not-loaded' }]); assert.equal(stateOf(e2), b2);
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
test('TC-198-043 comparator inputs (D-TBD-6-7): the OFP Alerts (item 5 PR 3; the findings before), Dispatch / RAIM flags and OFP Remarks state it reads equal S after an ordinary import (26 x 1)', async () => {
  let n = 0, withAlerts = 0;
  for (const label of Object.keys(docs())) {
    const env = await opened(doc(label), label);
    const S = env.app.S;
    const r = env.app._ofpRevisionReads(env.app._ofpParse(read(env, 'pdfRawText'), read(env, 'pdfPages')));
    assert.deepStrictEqual(clone(r.alerts), clone(S.ofpAlerts), `${label}: alerts`);
    if (S.ofpAlerts.length) withAlerts++;
    assert.equal(r.dispatchPrinted, S.dispatchPrinted === true, `${label}: dispatchPrinted`);
    assert.equal(r.raimAttention, S.raimAttention === true, `${label}: raimAttention`);
    assert.equal(r.ofpRemarksOpen, S.ofpRemarksOpen === true, `${label}: ofpRemarksOpen`);
    n++;
  }
  assert.equal(n, 26); assert.equal(withAlerts, 8, 'the packages with alerts');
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

// ══ TC-198-063 to -072: Item 6 PR 3, the revised OFP on the screen ═════════════════════════════════════════════
// The elements the header, the sheet and the pill use, as plain objects (the harness's stub keeps nothing); every
// other element stays the stub. Expected strings are literals written here.
function screen(env) {
  const els = {};
  ['briefingStickyHeader', 'noteBody', 'revisionOverlay', 'revisionTitle', 'revisionBody', 'revisedPdfInput',
   'reviseAskOverlay', 'reviseAskTitle', 'reviseAskBody', 'ofpAlertsOverlay', 'ofpAlertsBody',
   'rawTextOverlay', 'rawTextTitle', 'rawTextBox', 'rawTextBody'].forEach(id => {
    const cls = new Set();
    els[id] = { id, innerHTML: '', textContent: '', value: 'C:\\fakepath\\last.pdf', clicks: [], querySelector: () => null, querySelectorAll: () => [],
      addEventListener() {}, click() { this.clicks.push(this.value); }, style: {}, replaceChildren(...n) { this.shown = n; },
      classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) } };
  });
  const d0 = env.app.sandbox.document;
  env.app.sandbox.document = new Proxy(d0, { get: (t, p) => (p === 'getElementById' ? (id => els[id] || t.getElementById(id)) : t[p]) });
  els.open = () => els.revisionOverlay.classList.contains('open');
  return els;
}
const unesc = s => s.replace(/<br>/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
// the sheet's body → [[heading, [cells of a line], ...], ...]; the four column titles are checked and left out
function table(html) {
  return html.split('<span class="notes-sub-header">').slice(1).map(g => {
    const cells = [...g.matchAll(/<span( class="[^"]*")?>(.*?)<\/span>/g)].map(m => [m[1] || '', unesc(m[2])]);
    assert.deepStrictEqual(cells.slice(0, 4).map(c => c[1]), ['Field', 'Original', 'Revised', 'Δ']);
    const out = []; let cur = [];
    cells.slice(4).forEach(([cls, t], i, all) => {
      cur.push(t);
      const end = /rev-text|rev-wide/.test(cls) || (cur.length === 4);
      if (end) { out.push(cur); cur = []; }
    });
    assert.equal(cur.length, 0, 'whole lines');
    return [unesc(g.slice(0, g.indexOf('</span>'))), ...out];
  });
}
const listOf = (env, rows, unit = 'KGS') => table(env.app.renderRevisionChanges({ status: 'changes', from: '1.0', to: '2.0', rows }, unit));
const groupIn = (els, name) => (table(els.revisionBody.innerHTML).find(g => g[0] === name) || [name]).slice(1);
// a revision through the pill's own path
async function pill(env, d, tag) {
  env.app.sandbox.pdfjsLib = fakePdfjs(d);
  await env.app.revisedPDFChosen({ name: tag + '.pdf', arrayBuffer: async () => bytes(tag) });
  await settle();
}
const count = (s, x) => s.split(x).length - 1;

test('TC-198-063 header: positive REVISION / REV as printed and the pill, Revised OFP / OFP REV, on a FlightKeys flight; negative none printed (pill only), another format (neither), markup escaped', async () => {
  const env = await opened(doc('L16'), 'old'), els = screen(env), S = env.app.S;
  const hdr = v => { if (v === undefined) delete S.ofpRevision; else S.ofpRevision = v; env.app.renderNote(); return els.briefingStickyHeader.innerHTML; };
  let h = hdr('2.0');
  assert.equal(count(h, 'REVISION 2.0'), 1); assert.equal(count(h, '>Revised OFP<'), 1);
  // up to 600 px the same tap targets read REV and OFP REV: both wordings in the markup, one shown by CSS (text-sizes.test.js)
  assert.equal(count(h, '<span class="hdr-wide">REVISION 2.0</span><span class="hdr-narrow">REV 2.0</span>'), 1);
  assert.equal(count(h, '<span class="hdr-wide">Revised OFP</span><span class="hdr-narrow">OFP REV</span></button>'), 1);
  assert.ok(h.startsWith('<div class="flt-hero-row"><div class="flt-callsign-hero">'), 'beside the callsign');
  assert.ok(h.indexOf('REVISION 2.0') < h.indexOf('>Revised OFP<') && h.indexOf('>Revised OFP<') < h.indexOf('flt-header-row'), 'the pill under it, above the Flight ID row');
  assert.ok(!h.includes('openRevisionChanges'), 'no list: the revision is not a tap target');
  assert.equal(count(hdr('-.-'), 'REVISION -.-'), 1); assert.equal(count(hdr('-.-'), '>REV -.-<'), 1);
  h = hdr(undefined);
  assert.ok(!h.includes('REVISION') && !h.includes('>REV ')); assert.equal(count(h, '>Revised OFP<'), 1, 'pill stays'); assert.equal(count(h, '>OFP REV<'), 1);
  h = hdr('<img src=x>');
  assert.ok(!h.includes('<img') && h.includes('REVISION &lt;img') && h.includes('REV &lt;img'), 'escaped');
  S.ofpRevision = '2.0'; S.verbalCallsign = ''; env.app.renderNote();
  assert.ok(['REVISION 2.0', '>REV 2.0<'].every(x => els.briefingStickyHeader.innerHTML.includes(x)), 'also without a callsign');
  S.ofpRevisionChanges = { status: 'no-changes', from: '2.0', to: '2.0', rows: [] };
  delete S.ofpFormat; env.app.renderNote(); h = els.briefingStickyHeader.innerHTML;
  assert.ok(!/REVISION|REV |Revised OFP|OFP REV|flt-rev|flt-hero-row/.test(h), 'not FlightKeys: neither');
  assert.equal(env.app.renderRevisionHeader('HERO'), 'HERO', 'the callsign row as it was');
});

test('TC-198-064 pill path: the chooser opens empty; ok opens the sheet; unreadable / failed: one toast, nothing changed; not-ofp: its own toast only; not-supported and null: nothing', async () => {
  const env = await opened(doc('L16'), 'old'), els = screen(env);
  env.app.chooseRevisedPDF();
  assert.deepStrictEqual(els.revisedPdfInput.clicks, [''], 'opened once, the last choice cleared');
  const before = stateOf(env), MSG = ['err', 'OFP could not be read. The flight was not changed.'];
  const said = async f => { const n = env.toasts.length; await f(); await settle(); return clone(env.toasts.slice(n)); };
  // the real refusals
  assert.deepStrictEqual(await said(() => env.app.revisedPDFChosen({ name: 'x.pdf', arrayBuffer: async () => { throw new Error('unreadable'); } })), [MSG]);
  const plain = { pages: [{ width: 612, height: 792, items: [{ str: 'INVENTED INVOICE', x: 72, y: 72, w: 120, h: 12 }] }] };
  assert.deepStrictEqual(await said(() => pill(env, plain, 'plain')), [], 'not-supported');
  vm.runInContext('__keepParse = _ofpParse; _ofpParse = function () { const e = new Error("INVENTED REFUSAL"); e.name = "OfpFormatMixedError"; throw e; };', env.app.sandbox);
  assert.deepStrictEqual(await said(() => pill(env, doc('L16'), 'mixed')), [['err', 'INVENTED REFUSAL']], 'not-ofp: the existing toast once, text unchanged');
  vm.runInContext('_ofpParse = __keepParse; __keepSave = saveFlight; saveFlight = function () { throw new Error("INVENTED"); };', env.app.sandbox);
  assert.deepStrictEqual(await said(() => pill(env, bump(doc('L16'), 3), 'throws')), [MSG], 'failed');
  vm.runInContext('saveFlight = __keepSave;', env.app.sandbox);
  assert.equal(stateOf(env), before, 'byte-identical'); assert.equal(els.open(), false);
  // overtaken (null): another load starts while the file is read
  assert.deepStrictEqual(await said(() => env.app.revisedPDFChosen({ name: 'x.pdf', arrayBuffer: async () => { vm.runInContext('++_loadSeq', env.app.sandbox); return bytes('x'); } })), []);
  assert.equal(els.open(), false);
  // the file reaches processRevisedPDF once, and ok opens the sheet
  vm.runInContext('__n = 0; processRevisedPDF = (f => function (x) { __n++; return f(x); })(processRevisedPDF);', env.app.sandbox);
  assert.deepStrictEqual(await said(() => pill(env, bump(doc('L16'), 3), 'new')), []);
  assert.equal(env.app.sandbox.__n, 1); assert.equal(els.open(), true);
  assert.equal(env.app.S.ofpRevision, '3.0');
});

test('TC-198-065 the list: every group in order with its exact strings', async () => {
  const { app } = newApp(), env = { app };
  const rows = [
    { group: 'Crew', field: 'operatingPilots', code: 'changed', old: 3, new: 4, delta: 1 },
    { group: 'Crew', field: 'roles', code: 'changed', old: ['CA', 'FO'], new: ['CA', 'FO', 'FO'] },
    { group: 'Identity', field: 'fltNum', code: 'identity-changed', old: 'TST0001/08', new: 'TST0002/08' },
    { group: 'Identity', field: 'callsign', code: 'identity-changed', old: 'TESTER', new: null },
    { group: 'Identity', field: 'date', code: 'changed', old: '2026-03-08', new: '2026-03-09' },
    { group: 'Times', field: 'outZ', code: 'changed', old: '1755', new: '1840', delta: 45 },
    { group: 'Times', field: 'tripMinutes', code: 'changed', old: 600, new: 585, delta: -15 },
    { group: 'Times', field: 'slotTime', code: 'removed', old: 'NOT BEFORE 1200Z', new: null },
    { group: 'Fuel', field: 'blockFuel', code: 'changed', old: '122500', new: '124000', delta: 1500 },
    { group: 'Fuel', field: 'minfFuel', code: 'changed', old: '110010', new: '110030', delta: 20 },
    { group: 'Fuel', field: 'ballastFuel', code: 'added', old: null, new: 4000 },
    { group: 'Fuel', field: 'addlFfAdj', code: 'changed', old: '+1.00', new: '+1.25', delta: 0.25 },
    { group: 'Weights', field: 'togwActual', code: 'changed', old: 372500, new: 371000, delta: -1500 },
    { group: 'Weights', field: 'hasVzfwCkLimit', code: 'changed', old: false, new: true },
    { group: 'Alternates', field: 'altData', key: 'DEST ALT ZZZB', code: 'added', old: null, new: '0455' },
    { group: 'Alternates', field: 'altData', key: 'DEST ALT ZZZA', code: 'removed', old: '0455', new: null },
    { group: 'Alternates', field: 'altData', key: 'CFS ALT ZZZC', code: 'changed', old: '2350', new: '0005', delta: 15 },
    { group: 'Alternates', field: 'dotExemption', code: 'changed', old: { number: 'Exemption 11111A', altRequired: true }, new: { number: 'Exemption 22222A', altRequired: false } },
    { group: 'NOTAMs', field: 'airport', key: 'ZZZD', code: 'added' },
    { group: 'NOTAMs', field: 'notams', key: 'ZZZZ ID:ZZZZ A0001/26', code: 'added' },
    { group: 'NOTAMs', field: 'notams', key: 'ZZZZ TXT#1abc.20', code: 'added' },
    { group: 'NOTAMs', field: 'notams', key: 'ZZZZ ID:ZZZZ ZZZY A0003/26', code: 'removed' },
    { group: 'NOTAMs', field: 'companyNotams', key: 'ZZZZ B0001/26', code: 'changed' },
    { group: 'NOTAMs', field: 'firNotams', key: 'ZZZF INVENT 0001', code: 'removed' },
    { group: 'NOTAMs', field: 'firNotams', key: 'ZZZF 1abc9.44', code: 'removed' },
    { group: 'NOTAMs', field: 'notams', key: 'ZZZZ', code: 'crew-text-replaced' },
    { group: 'Weather', field: 'weather', key: 'ZZZZ', code: 'changed', status: { old: 'green', new: 'yellow' } },
    { group: 'Weather', field: 'remarksWeather', key: 'ZZZZ', code: 'changed', status: { old: 'green', new: 'yellow' } },
    { group: 'Weather', field: 'wxWindow', key: 'CFS ALT ZZZC', code: 'changed', status: { old: 'none', new: 'red' } },
    { group: 'Weather', field: 'weather', key: 'ZZZE', code: 'removed' },
    { group: 'Weather', field: 'weather', key: 'ZZZZ', code: 'crew-text-replaced' },
    { group: 'Curfew', field: 'curfew', key: 'ZZZZ', code: 'changed', status: { old: 'green', new: 'red' } },
    { group: 'CAT II/III', field: 'catIiIiiApproaches', key: 'ZZZZ', code: 'changed', old: 'II 01', new: 'II/III 01/02' },
    { group: 'CAT II/III', field: 'catIiIiiRestrictions', key: 'ZZZZ III', code: 'added', old: null, new: '01' },
    { group: 'ETOPS', field: 'etopsEntry', code: 'changed', old: '02:04', new: '02:14', delta: 10 },
    { group: 'ETOPS', field: 'etpPoints', key: 'ETP1', code: 'changed', old: 218, new: 210, delta: -8 },
    { group: 'Route', field: 'altRoutes', code: 'changed' },
    { group: 'MEL/DDG', field: 'ddgItems', key: 'MEL 21-00-01', code: 'added' },
    { group: 'Remarks', field: 'ofpFindings', key: '1abc.30', code: 'added', old: null, new: 'WARN' },
    { group: 'Remarks', field: 'ofpRemarks', key: 'pcf 1abc.30', code: 'removed', old: 'pcf', new: null },
    { group: 'Remarks', field: 'ofpRemarksOpen', code: 'changed', old: false, new: true },
    { group: 'Remarks', field: 'hasPerishables', code: 'changed', old: false, new: true },
  ];
  const PASTED = 'Your pasted NOTAM/weather text was replaced by the revised OFP';
  assert.deepStrictEqual(listOf(env, rows), [
    ['Flight', ['Flight ID', 'TST0001/08', 'TST0002/08'], ['Callsign', 'TESTER', '—'], ['Date', '08 MAR 26', '09 MAR 26']],
    ['Times', ['OUT', '1755Z', '1840Z', '+45 min'], ['Trip', '600 min', '585 min', '-15 min'], ['Slot time', 'NOT BEFORE 1200Z', 'Removed']],
    ['Fuel (KGS ×1000)', ['Block', '122.5', '124.0', '+1.5'], ['MIN', '110.010', '110.030', '+0.020'], ['Ballast', '—', 'Added · 4.0'], ['FF ADJ', '+1.00%', '+1.25%', '+0.25%']],
    ['Weights (KGS)', ['TOGW', '372,500', '371,000', '-1,500'], ['MTOW LTD BY VZFW/CK', 'No', 'Yes']],
    ['Alternates', ['DEST ALT ZZZB', '—', 'Added'], ['DEST ALT ZZZA', 'was listed', 'Removed'], ['CFS ALT ZZZC ETA', '2350Z', '0005Z', '+15 min'],
      ['DOT exemption', "Exemption 11111A — ALT REQ'D", 'Exemption 22222A — OPERATING UNDER DOT EXEMPTION']],
    ['NOTAMs', ['Airport ZZZD', '—', 'Added'], ['ZZZZ', '—', '2 added · 1 removed\nAdded: A0001/26\nRemoved: A0003/26'],
      ['Company ZZZZ', '—', '1 updated\nUpdated: B0001/26'], ['FIR ZZZF', '—', '2 removed\nRemoved: INVENT 0001'], ['ZZZZ', PASTED]],
    ['Weather', ['ZZZZ', 'CLEAR', 'REVIEW · updated'], ['ZZZZ', PASTED], ['ZZZC', '—', 'ALERT · updated'], ['ZZZE', '—', 'Removed']],
    ['Curfew', ['ZZZZ', 'CLEAR', 'ALERT · updated']],
    ['CAT II/III', ['ZZZZ', 'II 01', 'II/III 01/02'], ['ZZZZ III restriction', '—', 'Added · 01']],
    ['Crew', ['Pilots', '3', '4', '+1'], ['Roles', 'CA FO', 'CA FO FO']],
    ['ETOPS', ['ETOPS entry', '02:04', '02:14', '+10 min'], ['ETP1', '03:38', '03:30', '-8 min']],
    ['Route', ['Alternate routes', '—', 'updated']],
    ['MEL/DDG', ['MEL 21-00-01', '—', 'Added']],
    ['Remarks', ['OFP Alerts', '—', '1 added'], ['OFP Remarks', '—', '1 removed'], ['Perishables', 'No', 'Yes']],
  ]);
  // two units: no unit in a heading, no difference that would mix them
  assert.deepStrictEqual(listOf(env, [rows[8], { group: 'Weights', field: 'weightUnit', code: 'changed', old: 'KGS', new: 'LBS' }], 'LBS'),
    [['Fuel (×1000)', ['Block', '122.5', '124.0']], ['Weights', ['Unit', 'KGS', 'LBS']]]);
  // rule 2: a value, a key and an unknown group's name with markup are text
  const h = app.renderRevisionChanges({ status: 'changes', rows: [
    { group: 'Identity', field: 'callsign', code: 'identity-changed', old: '<b>A</b>', new: '<img src=x>' },
    { group: 'NOTAMs', field: 'notams', key: '<i> ID:<i> <u>', code: 'added' }, { group: '<s>', field: '<s>', code: 'changed', old: '<s>', new: 'x' }] }, '<u>');
  assert.ok(!/<(b|img|i|u|s)\b/.test(h), 'escaped');
  const only = s => app.renderRevisionChanges({ status: s, rows: [] }, 'KGS').replace(/<[^>]*>/g, '');
  assert.equal(only('no-changes'), 'No changes found between the two OFPs.');
  assert.equal(only('previous-unavailable'), 'Revised OFP loaded. The previous OFP is not available to compare.');
  assert.deepStrictEqual([['1.0', '2.0'], [null, '2.0'], ['1.0', null], [null, null]].map(([from, to]) => app._revisionTitle({ from, to })),
    ['OFP revised · Revision 1.0 → 2.0', 'OFP revised · Revision 2.0', 'OFP revised · Revision 1.0 → —', 'OFP revised']);
});

// ── Rule 6, end to end: a synthetic revision through the pill, read from the sheet ──
test('TC-198-066 rule 6, fuel and slot (L16): positive block, MIN and slot shown; negative an unchanged field gives no line', async () => {
  const od = doc('L16'), nd = bump(doc('L16'), 3);
  setAfter(od, 'BLOCK', '110000'); setAfter(od, 'MINF', '100000'); setAfter(nd, 'BLOCK', '111500'); setAfter(nd, 'MINF', '101200');
  replaceIn(od, /NOT BEFORE \d{4}Z/, 'NOT BEFORE 1200Z'); replaceIn(nd, /NOT BEFORE \d{4}Z/, 'NOT BEFORE 1230Z');
  const env = await opened(od, 'old'), els = screen(env);
  await pill(env, nd, 'new');
  assert.deepStrictEqual(groupIn(els, 'Fuel (KGS ×1000)'), [['Block', '110.0', '111.5', '+1.5'], ['MIN', '100.0', '101.2', '+1.2']]);
  assert.deepStrictEqual(groupIn(els, 'Times'), [['Slot time', 'NOT BEFORE 1200Z', 'NOT BEFORE 1230Z']]);
  assert.match(els.revisionTitle.textContent, /^OFP revised · Revision \d\.\d → 3\.0$/);
  await pill(env, bump(clone(nd), 4), 'same');
  assert.equal(els.revisionBody.innerHTML, '<div class="notes-sub-body">No changes found between the two OFPs.</div>', 'negative');
});

test('TC-198-067 rule 6, DOT and ETOPS (L22): positive number, entry and exit shown; negative unchanged gives no line', async () => {
  const set = (d, dot, entry) => { replaceIn(d, /^NO \d+[A-Z]?\.$/, `NO ${dot}.`);
    d.pages.forEach(p => lines(p).forEach(l => { const w = l.words, k = w.findIndex(i => p.items[i].str === 'Entry');
      if (k > 0 && p.items[w[k - 1]].str === 'ETOPS' && w[k + 1] !== undefined) p.items[w[k + 1]].str = entry; })); return d; };
  const env = await opened(set(doc('L22'), '11111A', '05.00'), 'old'), els = screen(env);
  await pill(env, set(bump(doc('L22'), 4), '22222A', '05.10'), 'new');
  const dot = groupIn(els, 'Alternates');
  assert.equal(dot.length, 1); assert.equal(dot[0][0], 'DOT exemption');
  assert.match(dot[0][1], /11111A — ALT REQ'D$/); assert.match(dot[0][2], /22222A — ALT REQ'D$/);
  assert.deepStrictEqual(groupIn(els, 'ETOPS'), [['ETOPS entry', '05:00', '05:10', '+10 min']], 'negative: the exit is not listed');
  await pill(env, set(bump(doc('L22'), 5), '22222A', '05.10'), 'same');
  assert.deepStrictEqual([groupIn(els, 'Alternates'), groupIn(els, 'ETOPS')], [[], []], 'negative');
  // the exit, through the comparator on two parser results
  const p = parsed(env), x = (e, m) => ({ ...clone(p), etopsExit: e, etopsExitMins: m });
  assert.deepStrictEqual(listOf(env, diffOf(env, x('09:00', 540), x('08:45', 525))), [['ETOPS', ['ETOPS exit', '09:00', '08:45', '-15 min']]]);
});

test('TC-198-068 rule 6, CAT II/III, crew, airports (L14): positive shown; negative the others not listed; no crew name, no NOTAM or weather text, no crew-pasted text', async () => {
  const full = doc('L14'), f = await fresh(full), dest = f.S.destIcao;
  const apts = Object.keys(f.S.catIiIiiApproaches), last = apts[apts.length - 1];
  const env = await opened(full, 'old'), els = screen(env);
  const p = parsed(env), id = p.airportData[dest].notamItems.map(x => x.id).find(Boolean);
  const nd = bump(doc('L14'), 2);
  dropLines(nd, t => t.startsWith(last + ' CAT '));
  replaceIn(nd, new RegExp('\\b' + id.replace('/', '\\/') + '\\b'), 'Z9901/26');
  replaceIn(nd, /\b(?:P6SM|9999)\b/g, m => (m === '9999' ? '0100' : '1/4SM'));
  assert.ok(replaceIn(nd, /(CURFEW:? )\d{4}-\d{4}Z/, '$11200-2100Z') >= 1);
  const apt = read(env, 'airportData');
  apt[dest] = { ...apt[dest], notams: apt[dest].notams + '\nMARKERPASTE', weather: 'MARKERPASTE' };
  env.app.saveFlight();
  await pill(env, nd, 'new');
  const cat = groupIn(els, 'CAT II/III');
  assert.equal(cat.length, 1); assert.deepStrictEqual([cat[0][0], cat[0][2]], [last, 'Removed']); assert.ok(cat[0][1].length > 1 && cat[0][1] !== '—', 'what was authorised');
  const n = groupIn(els, 'NOTAMs').filter(l => l[0] === dest);
  assert.equal(n.length, 2); assert.match(n[0][2], /added/); assert.ok(n[0][2].includes('Z9901/26') && n[0][2].includes(id));
  assert.equal(n[1][1], 'Your pasted NOTAM/weather text was replaced by the revised OFP');
  const f1 = await fresh(nd), word = { green: 'CLEAR', yellow: 'REVIEW', red: 'ALERT', unknown: 'NO DATA' };
  const other = groupIn(els, 'Weather').find(l => l[0] !== dest && l.length === 3 && f.snap[l[0]] && f1.snap[l[0]]);
  assert.ok(other, 'weather listed');
  assert.deepStrictEqual(other.slice(1), [word[f.snap[other[0]].wx] || '—', word[f1.snap[other[0]].wx] ? word[f1.snap[other[0]].wx] + ' · updated' : 'updated']);
  assert.ok(groupIn(els, 'Curfew').length >= 1 && groupIn(els, 'Curfew').every(l => /updated$/.test(l[2])));
  assert.equal(groupIn(els, 'Crew').length, 0, 'negative: same crew');
  const html = els.revisionBody.innerHTML;
  assert.ok(!html.includes('MARKERPASTE'), 'no crew-pasted text');
  p.crewMembers.flatMap(m => [m.lastName, m.firstName]).filter(x => x && x.length > 2).forEach(x => assert.ok(!html.includes(x), 'no crew name'));
  Object.values(p.airportData).flatMap(a => [a.notams, a.weather]).concat((p.ofpRemarks || []).map(r => r.text), (p.ddgItems || []).map(d => d.desc || d.description || d.text))
    .flatMap(t => String(t || '').split('\n')).map(t => t.trim()).filter(t => t.length > 20).forEach(t => assert.ok(!html.includes(t), 'no NOTAM, weather, remark or MEL text'));
  assert.ok(!/TXT#|[0-9a-z]{5,}\.\d+/.test(html.replace(/<[^>]*>/g, ' ')), 'no internal key');
  // crew: the pilot count, through the comparator on two parser results
  const q = clone(p); assert.equal(p.operatingPilots, 4); q.operatingPilots = 3;
  const crew = listOf(env, diffOf(env, q, p)).find(g => g[0] === 'Crew');
  assert.deepStrictEqual(crew.find(l => l[0] === 'Pilots'), ['Pilots', '3', '4', '+1']);
  // negative: only the NOTAM ID changed
  const env2 = await opened(full, 'old'), els2 = screen(env2), nd2 = bump(doc('L14'), 2);
  replaceIn(nd2, new RegExp('\\b' + id.replace('/', '\\/') + '\\b'), 'Z9901/26');
  await pill(env2, nd2, 'new');
  assert.deepStrictEqual(table(els2.revisionBody.innerHTML).map(g => [g[0], g.length]), [['NOTAMs', 2]], 'one airport, nothing else');
});

// D-TBD-6-14 amends D-TBD-6-9 for the Flight ID: this test listed another Flight ID first (L01 -> L22); that OFP is now
// refused with the toast, and the first line under Flight is tested with the same Flight ID and another callsign.
test('TC-198-069 identity (D-TBD-6-14): another Flight ID gives the toast and no sheet; the same Flight ID with another callsign is listed first under Flight and does not block', async () => {
  const env0 = await opened(doc('L01'), 'old'), els0 = screen(env0), before = stateOf(env0), n0 = env0.toasts.length;
  await pill(env0, doc('L22'), 'new');
  assert.deepStrictEqual(clone(env0.toasts.slice(n0)), [['err', 'Flight ID does not match']]);
  assert.equal(els0.open(), false); assert.equal(stateOf(env0), before, 'nothing changed');
  const od = setFlightId(doc('L01'), 'TST0001/08'), nd = setFplType(addVerbalCallsign(setFlightId(bump(doc('L22'), 7), 'TST0001/08'), 'TESTER'), 'B748');   // plan v1.54: another revision
  const fo = await fresh(od), fn = await fresh(nd);
  const env = await opened(od, 'old'), els = screen(env);
  await pill(env, nd, 'new');
  assert.equal(els.open(), true); assert.equal(env.app.S.fltNum, 'TST0001/08'); assert.equal(env.app.S.date, fn.S.date);
  assert.equal(table(els.revisionBody.innerHTML)[0][0], 'Flight');
  const cs = s => s.verbalCallsign || s.radioCallsign;
  assert.deepStrictEqual(groupIn(els, 'Flight')[0], ['Callsign', cs(fo.S), 'TESTER']);
  assert.deepStrictEqual(groupIn(els, 'Flight').map(l => l[0]), ['Callsign', 'Date', 'Origin', 'Destination', 'Aircraft type'], 'listed, no Flight ID line');
});

test('TC-198-070 closed and reopened: Done closes, the revision reopens the same list, also from the saved flight; another import removes it, open sheet included', async () => {
  const od = doc('L16'), nd = bump(doc('L16'), 3);
  setAfter(od, 'BLOCK', '110000'); setAfter(nd, 'BLOCK', '111500');
  const env = await opened(od, 'old'), els = screen(env);
  env.app.openRevisionChanges(); assert.equal(els.open(), false, 'no list: nothing opens');
  await pill(env, nd, 'new');
  const html = els.revisionBody.innerHTML;
  env.app.closeRevisionChanges({ target: els.revisionBody }); assert.equal(els.open(), true, 'a tap inside does not close');
  env.app.closeRevisionChanges(); assert.equal(els.open(), false, 'Done');
  assert.match(els.briefingStickyHeader.innerHTML, /role="button" tabindex="0" onclick="openRevisionChanges\(\)"><span class="hdr-wide">REVISION 3\.0<\/span><span class="hdr-narrow">REV 3\.0</);
  els.revisionBody.innerHTML = '';
  env.app.openRevisionChanges(); assert.equal(els.open(), true); assert.equal(els.revisionBody.innerHTML, html, 'the same list');
  env.app.closeRevisionChanges(); els.revisionBody.innerHTML = '';
  env.app.loadFlight(clone(env.app.getFlights()[0])); await settle();
  env.app.openRevisionChanges(); assert.equal(els.revisionBody.innerHTML, html, 'from the saved flight');
  assert.equal(els.open(), true);
  await importDoc(env, doc('L09'), 'other');   // an ordinary import while the sheet is open
  assert.equal(els.open(), false, 'the previous flight\'s list does not stay');
  assert.ok(!('ofpRevisionChanges' in env.app.S)); assert.ok(!els.briefingStickyHeader.innerHTML.includes('openRevisionChanges'));
});

// S2b PR 3 (D-TBD-2b-6): the collapsed header is the open flight's; a revised OFP opens it, a revision that was not loaded does not
test('S2b PR 3 revised OFP: loaded, the header is full again; negative: not loaded (unreadable, failed), it stays collapsed; an import opens it', async () => {
  const env = await opened(doc('L16'), 'old'), els = screen(env), on = () => [read(env, '_hdrCollapsed'), els.briefingStickyHeader.classList.contains('hdr-collapsed')];
  vm.runInContext('toggleFlightHeader()', env.app.sandbox); assert.deepEqual([...on()], [true, true]);
  await env.app.revisedPDFChosen({ name: 'x.pdf', arrayBuffer: async () => { throw new Error('unreadable'); } }); assert.deepEqual([...on()], [true, true], 'unreadable');
  vm.runInContext('__keepSave = saveFlight; saveFlight = function () { throw new Error("INVENTED"); };', env.app.sandbox);
  await pill(env, bump(doc('L16'), 3), 'throws'); assert.deepEqual([...on()], [true, true], 'failed: the flight as it was');
  vm.runInContext('saveFlight = __keepSave;', env.app.sandbox);
  await pill(env, bump(doc('L16'), 3), 'new'); assert.equal(env.app.S.ofpRevision, '3.0'); assert.deepEqual([...on()], [false, false], 'loaded');
  vm.runInContext('toggleFlightHeader()', env.app.sandbox); assert.deepEqual([...on()], [true, true]);
  await importDoc(env, doc('L09'), 'other'); env.app.renderNote(); assert.deepEqual([...on()], [false, false], 'an import');
});

test('TC-198-071 nothing else moved: with and without a change list the three phase cards, the rest of the header, the airport issues and the share text are the same', async () => {
  const env = await opened(doc('L14'), 'old'), els = screen(env), S = env.app.S, apt = read(env, 'airportData');
  const all = () => ['preflight', 'enroute', 'descent'].map(p => { S.activePhase = p; env.app.renderNote();
    const h = els.briefingStickyHeader.innerHTML; return [els.noteBody.innerHTML, h.slice(h.indexOf('<div class="flt-header-row">'))]; })
    .concat([[env.app.composeShareText(), env.app.getAllAirports().map(a => env.app.renderAptIssues(env.app.evalAirport(a.icao, a.eta, apt[a.icao].notams, apt[a.icao].weather, a.wxWindow, a.role, S.acftType))).join('')]]);
  const before = clone(all());
  assert.ok(before[0][0].length > 100);
  S.ofpRevisionChanges = { status: 'changes', from: '1.0', to: '2.0', rows: [{ group: 'Times', field: 'outZ', code: 'changed', old: '0001', new: '0002', delta: 1 }] };
  assert.deepStrictEqual(clone(all()), before);
});

// D-TBD-6-10 (Exec, 24 Dec 2026): ETOPS, Route, MEL/DDG and Remarks are groups of their own, after the approved ones.
test('TC-198-072 ETOPS, Route, MEL/DDG, Remarks (L22, literals in a synthetic parser result): positive a change is listed, without its text; negative unchanged gives no group', async () => {
  const env = await opened(doc('L22'), 'old');
  const base = { ...parsed(env), etopsEntry: '05:00', etopsEntryMins: 300, etopsExit: '09:00', etopsExitMins: 540, porWpt: 'AAAAA', overflightPerms: 'MARKERTEXT ONE',
    permits: [{ type: 'OVF', country: 'INVENTIA', reference: 'MARKERTEXT ONE' }], ddgItems: [{ type: 'MEL', code: '21-00-01', desc: 'MARKERTEXT ONE' }],
    ofpRemarks: [{ category: 'pcf', text: 'MARKERTEXT ONE' }], securityMessages: [], hasPerishables: false };
  const list = change => { const n = Object.assign(clone(base), change), rows = diffOf(env, base, n);
    const html = env.app.renderRevisionChanges({ status: 'changes', from: '1.0', to: '2.0', rows }, 'KGS');
    assert.ok(!html.includes('MARKERTEXT'), 'no text'); return table(html); };
  // ETOPS (rule 6): entry and exit, each changed alone (the other is not listed)
  assert.deepStrictEqual(list({ etopsEntry: '05:10', etopsEntryMins: 310 }), [['ETOPS', ['ETOPS entry', '05:00', '05:10', '+10 min']]]);
  assert.deepStrictEqual(list({ etopsExit: '08:45', etopsExitMins: 525 }), [['ETOPS', ['ETOPS exit', '09:00', '08:45', '-15 min']]]);
  assert.deepStrictEqual(list({ etopsEntry: '', etopsEntryMins: null }), [['ETOPS', ['ETOPS entry', '05:00', 'Removed']]]);
  assert.deepStrictEqual(list({ porWpt: 'BBBBB', overflightPerms: 'MARKERTEXT TWO', permits: [{ type: 'OVF', country: 'ELSEWHERE', reference: 'MARKERTEXT TWO' }] }),
    [['Route', ['Overflight permits', '—', 'updated'], ['Permit OVF INVENTIA', '—', 'Removed'], ['Permit OVF ELSEWHERE', '—', 'Added'], ['POR', 'AAAAA', 'BBBBB']]]);
  assert.deepStrictEqual(list({ ddgItems: [{ type: 'MEL', code: '21-00-01', desc: 'MARKERTEXT TWO' }, { type: 'MEL', code: '21-00-02', desc: 'MARKERTEXT' }] }),
    [['MEL/DDG', ['MEL 21-00-01', '—', 'updated'], ['MEL 21-00-02', '—', 'Added']]]);
  assert.deepStrictEqual(list({ ofpRemarks: [{ category: 'pcf', text: 'MARKERTEXT TWO' }], hasPerishables: true }),
    [['Remarks', ['OFP Remarks', '—', '1 added · 1 removed'], ['Perishables', 'No', 'Yes']]]);
  // negative: the same values give none of the four; with another field changed, only that field's group
  assert.deepStrictEqual(diffOf(env, base, clone(base)), []);
  assert.deepStrictEqual(list({ operatingPilots: 9 }).map(g => g[0]), ['Crew']);
});

// D-TBD-6-12 (Exec, 24 Dec 2026): the DOT exemption alternate reads as the NOTES section (renderNotesSection) words it.
test('TC-198-073 rule 6, DOT exemption alternate (L22, literals in a synthetic parser result): positive each direction in the NOTES section\'s words; negative unchanged gives no line and no word', async () => {
  const env = await opened(doc('L22'), 'old'), els = screen(env), S = env.app.S;
  const dot = alt => ({ ...parsed(env), dotExemption: { number: 'Exemption 11111A', altRequired: alt, restrictions: '' } });
  const REQ = "Exemption 11111A — ALT REQ'D", NOT = 'Exemption 11111A — OPERATING UNDER DOT EXEMPTION';
  const yes = dot(true), no = dot(false);
  assert.deepStrictEqual(listOf(env, diffOf(env, yes, no)), [['Alternates', ['DOT exemption', REQ, NOT]]], 'required → not printed');
  assert.deepStrictEqual(listOf(env, diffOf(env, no, yes)), [['Alternates', ['DOT exemption', NOT, REQ]]], 'not printed → required');
  // the same words in the NOTES section itself (Preflight card)
  for (const [d, words] of [[yes, REQ], [no, NOT]]) {
    S.dotExemption = d.dotExemption; S.activePhase = 'preflight'; env.app.renderNote();
    assert.ok(unesc(els.noteBody.innerHTML).includes(words + '</div>'), words);
  }
  // negative: unchanged, alone and beside another change
  for (const d of [yes, no]) {
    assert.deepStrictEqual(diffOf(env, d, clone(d)), []);
    const html = env.app.renderRevisionChanges({ status: 'changes', rows: diffOf(env, d, { ...clone(d), operatingPilots: 9 }) }, 'KGS');
    assert.deepStrictEqual(table(html).map(g => g[0]), ['Crew']);
    assert.ok(!/DOT|ALT REQ|EXEMPTION/i.test(html), 'no word');
  }
});

// ══ TC-198-074 / -075: D-TBD-6-14 (Exec, 24 Dec 2026): "Refuse the OFP with the text "Flight ID does not match"" ══
test('TC-198-074 rule 6, Flight ID (L16, literals): positive another number or another day, same date and revision, refused before anything changes, the toast only, the sheet as it was; negative the same Flight ID loads', async () => {
  const at = (id, n) => setFlightId(bump(doc('L16'), n), id);
  const env = await opened(setFlightId(doc('L16'), 'TST0001/08'), 'old'), els = screen(env);
  enterEverything(env);
  await pill(env, at('TST0001/08', 3), 'rev3');   // an accepted revision first: a change list and an open sheet exist
  assert.equal(els.open(), true); assert.equal(env.app.S.ofpRevision, '3.0');
  vm.runInContext('__u = 0; _ofpReviseUndo = (f => function () { __u++; return f(); })(_ofpReviseUndo);', env.app.sandbox);
  for (const [id, what] of [['TST0002/08', 'another number'], ['TST0001/09', 'another day']]) {
    for (const open of [true, false]) {
      if (open) env.app.openRevisionChanges(); else env.app.closeRevisionChanges();
      await settle();
      const before = stateOf(env), body = els.revisionBody.innerHTML, n = env.toasts.length;
      assert.deepStrictEqual(await revise(env, at(id, 3), 'other'), { ok: false, code: 'flight-id-mismatch' }, what);
      await pill(env, at(id, 3), 'other');
      assert.deepStrictEqual(clone(env.toasts.slice(n)), [['err', 'Flight ID does not match']], `${what}: the toast, once, nothing else`);
      assert.equal(stateOf(env), before, `${what}: byte-identical`);
      assert.equal(els.open(), open, `${what}: the sheet as it was`); assert.equal(els.revisionBody.innerHTML, body, `${what}: the list as it was`);
      assert.equal(env.app.sandbox.__u, 0, `${what}: refused before the undo is taken`);
    }
  }
  assert.equal(env.app.S.fltNum, 'TST0001/08'); assert.equal(env.app.S.ofpRevision, '3.0');
  // negative: the same Flight ID, the next revision, loads and opens the list
  const n = env.toasts.length;
  await pill(env, at('TST0001/08', 4), 'rev4');
  assert.equal(els.open(), true); assert.equal(env.app.S.ofpRevision, '4.0'); assert.deepStrictEqual(clone(env.toasts.slice(n)), []);
  assert.equal(env.app.sandbox.__u, 1, 'the accepted revision takes the undo (the count above is live)');
  assert.equal(env.app.getFlights().length, 1);
});

test('TC-198-075 rule 6, an empty Flight ID (L14): positive empty on the open flight, on the revision or on both is refused, nothing changed; negative the same non-empty Flight ID loads', async () => {
  const run = async (emptyOpen, emptyNext, rev) => {
    const env = await opened(doc('L14'), 'old');
    const next = clone(env.app._ofpParse(read(env, 'pdfRawText'), read(env, 'pdfPages')));   // the same flight, parsed again
    if (emptyOpen) { env.app.S.fltNum = ''; env.app.saveFlight(); await settle(); }
    if (emptyNext) next.fltNum = '';
    if (rev) next.revision = { ...next.revision, revision: rev };
    const before = stateOf(env);
    const r = clone(env.app._ofpRevise(next, null, { buf: bytes('next'), fullText: read(env, 'pdfRawText'), pages: read(env, 'pdfPages') }));
    await settle();
    return { r, same: stateOf(env) === before };
  };
  for (const [o, x, what] of [[true, false, 'open flight'], [false, true, 'revision'], [true, true, 'both']]) {
    assert.deepStrictEqual(await run(o, x), { r: { ok: false, code: 'flight-id-mismatch' }, same: true }, `empty on the ${what}`);
  }
  // the release identity line without its Flight ID: the flight plan's ID (no day). D-TBD-6-15 / -16 changed this case:
  // it was refused (D-TBD-6-14); it now raises Question 1 (TC-198-076), and No leaves everything as it was
  const noId = () => setFlightId(bump(doc('L14'), 2), '');
  const fb = (await fresh(noId())).S.fltNum;
  assert.ok(fb && !fb.includes('/'), 'a Flight ID without the day');
  const env = await opened(doc('L14'), 'old'), els = screen(env), before = stateOf(env);
  const a = await askThen(env, els, () => revise(env, noId(), 'noid'), false);
  assert.equal(a.sheet.title, 'Different Flight ID'); assert.deepStrictEqual(a.result, { ok: false, code: 'not-loaded' });
  assert.equal(stateOf(env), before);
  // negative
  assert.equal((await run(false, false, '9.0')).r.ok, true);   // plan v1.54: another revision (the same one asks, TC-198-079)
});

// ══ TC-198-076 to -078: D-TBD-6-15 / -16 (Exec, 24-25 Dec 2026): the two questions before a revision loads ══
// the flight plan's flight ID ("(FPL-ID-"), on every copy, becomes the literal `id`
function setFplId(d, id) {
  assert.ok(replaceIn(d, /^\(FPL-[A-Z]{2,3}\d{1,5}-/, `(FPL-${id}-`) >= 1, 'FPL field 7');
  return d;
}
// a package with the literal Flight ID: the release "TST0001/08" and the flight plan "TST0001"; dayless: the release
// identity line without its Flight ID, so the app reads the flight plan's (no day)
const lit = (d, { fpl = 'TST0001', id = 'TST0001/08', dayless = false } = {}) => setFlightId(setFplId(d, fpl), dayless ? '' : id);
// the question's sheet as the crew sees it, the state while it is open, then the answer: true / false (the buttons),
// 'outside' (a tap on the dimmed area) or a function run while it is open. start() begins the revision.
async function askThen(env, els, start, answer) {
  const p = start();
  // (open, with its title written: a test that asks twice clears the title in between)
  for (let i = 0; i < 400 && !(els.reviseAskOverlay.classList.contains('open') && els.reviseAskTitle.textContent); i++) await new Promise(r => setImmediate(r));
  const sheet = { open: els.reviseAskOverlay.classList.contains('open'), title: els.reviseAskTitle.textContent, body: els.reviseAskBody.innerHTML };
  const during = stateOf(env);
  if (typeof answer === 'function') await answer();
  else if (answer === 'outside') { env.app.answerReviseAsk(false, { target: els.reviseAskBody });   // inside the sheet: no answer
    assert.equal(els.reviseAskOverlay.classList.contains('open'), true, 'a tap inside the sheet does not answer');
    env.app.answerReviseAsk(false, { target: els.reviseAskOverlay }); }
  else env.app.answerReviseAsk(answer);
  const result = await p; await settle();
  return { sheet, during, result: result && clone(result), closed: !els.reviseAskOverlay.classList.contains('open') };
}
const viaPill = (env, d, tag) => () => { env.app.sandbox.pdfjsLib = fakePdfjs(d); return env.app.revisedPDFChosen({ name: tag + '.pdf', arrayBuffer: async () => bytes(tag) }); };
const Q1 = ['Open flight&nbsp;&nbsp;TST0001/08', 'This OFP&nbsp;&nbsp;TST0001', 'Load this OFP as a revision of the open flight?']
  .map(t => `<div class="notes-sub-body">${t}</div>`).join('');
const Q2 = '<div class="notes-sub-body">The revision number of this OFP could not be read. Is it a new revision of this flight?</div>';
const NOT_LOADED = [['err', 'OFP was not loaded']];
// plan v1.54: a revision that prints the open flight's revision asks "Same revision"; Yes, then its result
async function reviseYes(env, d, tag) {
  const a = await askThen(env, screen(env), () => revise(env, d, tag), true);
  assert.equal(a.sheet.title, 'Same revision', `${tag}: asked`);
  return a.result;
}

test('TC-198-076 rule 6, Question 1 "Different Flight ID" (L16, literals): positive Yes keeps the open Flight ID, callsign and record with no Flight ID line, No and a tap outside change nothing with the toast; negative another code or number without the day refused, no question; both without the day and equal: no question', async () => {
  const cs = s => s.verbalCallsign || s.radioCallsign;
  const fo = await fresh(lit(doc('L16'))), fx = await fresh(lit(bump(doc('L16'), 3), { dayless: true }));
  assert.equal(fo.S.fltNum, 'TST0001/08'); assert.equal(fx.S.fltNum, 'TST0001'); assert.notEqual(cs(fx.S), cs(fo.S));
  // Yes: the revision loads as a revision of the open flight
  const env = await opened(lit(doc('L16')), 'old'), els = screen(env);
  enterEverything(env); await settle();
  const before = stateOf(env), openId = env.app.getFlights()[0].id, n = env.toasts.length;
  const a = await askThen(env, els, viaPill(env, lit(bump(doc('L16'), 3), { dayless: true }), 'new'), true);
  assert.deepStrictEqual([a.sheet.open, a.sheet.title, a.sheet.body], [true, 'Different Flight ID', Q1]);
  assert.equal(a.during, before, 'nothing changes while the question is open');
  assert.equal(a.closed, true); assert.equal(els.open(), true, 'the change list opens'); assert.deepStrictEqual(clone(env.toasts.slice(n)), []);
  const S = env.app.S;
  assert.equal(S.fltNum, 'TST0001/08', 'the open Flight ID kept'); assert.equal(cs(S), cs(fo.S), 'the open callsign kept');
  assert.equal(S.ofpRevision, '3.0');
  const fl = clone(env.app.getFlights());
  assert.deepStrictEqual(fl.map(f => [f.id, f.fltNum]), [[openId, 'TST0001/08']], 'one record, the open one');
  assert.equal(tagOf(env.store.get(openId)), 'new'); assert.equal(env.store.size, 1);
  assert.ok(!S.ofpRevisionChanges.rows.some(r => r.field === 'fltNum' || r.field === 'callsign'), 'no Flight ID or callsign row');
  assert.ok(!groupIn(els, 'Flight').some(l => l[0] === 'Flight ID' || l[0] === 'Callsign'));
  assert.equal(read(env, '_parseAs'), null, 'the import step as for any other import afterwards');
  // a second revision without the day, Yes again: still no Flight ID or callsign line (the stored PDF prints the other form)
  const a2 = await askThen(env, els, viaPill(env, lit(bump(doc('L16'), 4), { dayless: true }), 'newer'), true);
  assert.equal(a2.sheet.title, 'Different Flight ID'); assert.equal(env.app.S.fltNum, 'TST0001/08'); assert.equal(env.app.S.ofpRevision, '4.0');
  assert.ok(!env.app.S.ofpRevisionChanges.rows.some(r => r.field === 'fltNum' || r.field === 'callsign'), 'second Yes: no Flight ID or callsign row');
  // an ordinary import afterwards is unchanged: the package without the day reads without the day
  await importDoc(env, lit(bump(doc('L16'), 5), { dayless: true }), 'plain');
  assert.equal(env.app.S.fltNum, 'TST0001');
  // the other direction: the open flight read without its day, this OFP with it; Yes keeps the open "TST0001"
  const envD = await opened(lit(doc('L16'), { dayless: true }), 'old'), elsD = screen(envD);
  const d = await askThen(envD, elsD, viaPill(envD, lit(bump(doc('L16'), 3)), 'new'), true);
  assert.equal(d.sheet.title, 'Different Flight ID'); assert.match(d.sheet.body, /Open flight&nbsp;&nbsp;TST0001<.*This OFP&nbsp;&nbsp;TST0001\/08</);
  assert.equal(envD.app.S.fltNum, 'TST0001'); assert.equal(envD.app.S.ofpRevision, '3.0');
  // No, and a tap outside the sheet (= No): byte-identical, the toast
  for (const ans of [false, 'outside']) {
    const e2 = await opened(lit(doc('L16')), 'old'), els2 = screen(e2);
    enterEverything(e2); await settle();
    const b2 = stateOf(e2), n2 = e2.toasts.length;
    const r = await askThen(e2, els2, viaPill(e2, lit(bump(doc('L16'), 3), { dayless: true }), 'new'), ans);
    assert.equal(r.sheet.title, 'Different Flight ID'); assert.equal(r.closed, true);
    assert.equal(stateOf(e2), b2, `${ans}: nothing changed`); assert.equal(els2.open(), false);
    assert.deepStrictEqual(clone(e2.toasts.slice(n2)), NOT_LOADED, `${ans}: the toast`);
  }
  // negative: another airline code or another number, without the day on one side: refused, no question
  for (const fpl of ['TSX0001', 'TST0002']) {
    const e3 = await opened(lit(doc('L16')), 'old'), els3 = screen(e3), b3 = stateOf(e3), n3 = e3.toasts.length;
    assert.deepStrictEqual(await revise(e3, lit(bump(doc('L16'), 3), { fpl, dayless: true }), 'new'), { ok: false, code: 'flight-id-mismatch' }, fpl);
    await pill(e3, lit(bump(doc('L16'), 3), { fpl, dayless: true }), 'new');
    assert.equal(els3.reviseAskOverlay.classList.contains('open'), false, `${fpl}: no question`);
    assert.deepStrictEqual(clone(e3.toasts.slice(n3)), [['err', 'Flight ID does not match']]); assert.equal(stateOf(e3), b3);
  }
  // negative: both without the day and equal: they match exactly, no question
  const e4 = await opened(lit(doc('L16'), { dayless: true }), 'old'), els4 = screen(e4);
  await pill(e4, lit(bump(doc('L16'), 3), { dayless: true }), 'new');
  assert.equal(els4.reviseAskOverlay.classList.contains('open'), false, 'no question');
  assert.equal(els4.open(), true); assert.equal(e4.app.S.fltNum, 'TST0001'); assert.equal(e4.app.S.ofpRevision, '3.0');
});

test('TC-198-077 rule 6, Question 2 "Revision not readable" (L22, literals): positive Yes loads with "-.-" compared with the open revision, No and a tap outside change nothing with the toast; negative "-.-" printed, a readable revision and an open flight without a revision raise no question; both questions apply: Question 1 only', async () => {
  const illegible = d => { assert.ok(setAfter(d, 'Revision:', 'X.X') >= 1); return d; };   // the parser reads no revision
  assert.equal((await fresh(illegible(lit(bump(doc('L22'), 3))))).S.ofpRevision, undefined, 'no revision read');
  // Yes
  const env = await opened(lit(bump(doc('L22'), 2)), 'old'), els = screen(env);
  enterEverything(env); await settle();
  const before = stateOf(env), n = env.toasts.length;
  const a = await askThen(env, els, viaPill(env, illegible(lit(bump(doc('L22'), 3))), 'new'), true);
  assert.deepStrictEqual([a.sheet.open, a.sheet.title, a.sheet.body], [true, 'Revision not readable', Q2]);
  assert.equal(a.during, before, 'nothing changes while the question is open'); assert.deepStrictEqual(clone(env.toasts.slice(n)), []);
  const S = env.app.S;
  assert.equal(S.ofpRevision, '-.-'); assert.equal(S.fltNum, 'TST0001/08');
  assert.deepStrictEqual([S.ofpRevisionChanges.from, S.ofpRevisionChanges.to], ['2.0', '-.-'], 'compared with the open revision');
  assert.equal(els.open(), true); assert.equal(els.revisionTitle.textContent, 'OFP revised · Revision 2.0 → -.-');
  env.app.renderNote(); assert.ok(els.briefingStickyHeader.innerHTML.includes('REVISION -.-'), 'the header as an unreleased plan');
  // No, and a tap outside (= No)
  for (const ans of [false, 'outside']) {
    const e2 = await opened(lit(bump(doc('L22'), 2)), 'old'), els2 = screen(e2), b2 = stateOf(e2), n2 = e2.toasts.length;
    const r = await askThen(e2, els2, viaPill(e2, illegible(lit(bump(doc('L22'), 3))), 'new'), ans);
    assert.equal(r.sheet.title, 'Revision not readable');
    assert.equal(stateOf(e2), b2, `${ans}: nothing changed`); assert.deepStrictEqual(clone(e2.toasts.slice(n2)), NOT_LOADED);
  }
  // negative: no question for "-.-" printed, a readable revision, an open flight without a revision
  for (const [od, nd, rev, what] of [[lit(bump(doc('L22'), 2)), lit(bump(doc('L22'), 3, '-.-')), '-.-', '-.- printed'],
      [lit(bump(doc('L22'), 2)), lit(bump(doc('L22'), 3)), '3.0', 'readable'],
      [illegible(lit(bump(doc('L22'), 2))), illegible(lit(bump(doc('L22'), 3))), undefined, 'open flight without a revision']]) {
    const e3 = await opened(od, 'old'), els3 = screen(e3);
    await pill(e3, nd, 'new');
    assert.equal(els3.reviseAskOverlay.classList.contains('open'), false, `${what}: no question`);
    assert.equal(els3.open(), true, `${what}: loads`); assert.equal(e3.app.S.ofpRevision, rev, what);
  }
  // both questions apply: Question 1 only
  const e5 = await opened(lit(bump(doc('L22'), 2)), 'old'), els5 = screen(e5);
  const q = await askThen(e5, els5, viaPill(e5, illegible(lit(bump(doc('L22'), 3), { dayless: true })), 'new'), true);
  assert.equal(q.sheet.title, 'Different Flight ID'); assert.equal(els5.reviseAskOverlay.classList.contains('open'), false, 'no second question');
  assert.equal(e5.app.S.fltNum, 'TST0001/08'); assert.equal(els5.open(), true);
  // Q106 B (Exec 25 Dec): after the Question 1 Yes the unreadable revision shows as "-.-", as after a Question 2 Yes
  assert.equal(e5.app.S.ofpRevision, '-.-'); assert.equal(els5.revisionTitle.textContent, 'OFP revised · Revision 2.0 → -.-');
});

test('TC-198-078 the questions (L14, L01): overtaken while open the answer is discarded and nothing loads; only one question is open; the Flight IDs escaped', async () => {
  // overtaken: a flight opened or an import started while the question is open (_loadSeq)
  const env = await opened(lit(bump(doc('L14'), 2)), 'old'), els = screen(env), before = stateOf(env), n = env.toasts.length;
  const a = await askThen(env, els, viaPill(env, lit(bump(doc('L14'), 3), { dayless: true }), 'new'),
    () => { vm.runInContext('++_loadSeq', env.app.sandbox); env.app.answerReviseAsk(true); });
  assert.equal(a.sheet.title, 'Different Flight ID'); assert.equal(a.closed, true);
  assert.equal(stateOf(env), before, 'nothing loads'); assert.deepStrictEqual(clone(env.toasts.slice(n)), [], 'no message');
  // only one question: a second replaces the first, which loads nothing and says nothing
  const e2 = await opened(lit(bump(doc('L01'), 2)), 'old'), els2 = screen(e2), b2 = stateOf(e2), n2 = e2.toasts.length;
  let first;
  const first0 = lit(bump(doc('L01'), 3), { dayless: true });
  const r = await askThen(e2, els2, () => { e2.app.sandbox.pdfjsLib = fakePdfjs(first0); return e2.app.processRevisedPDF({ name: 'first.pdf', arrayBuffer: async () => bytes('first') }); }, async () => {
    els2.reviseAskTitle.textContent = '';
    first = await askThen(e2, els2, viaPill(e2, lit(bump(doc('L01'), 4), { dayless: true }), 'second'), false);
  });
  assert.equal(r.result, null, 'the first: replaced, nothing'); assert.equal(first.sheet.title, 'Different Flight ID');
  assert.equal(stateOf(e2), b2); assert.deepStrictEqual(clone(e2.toasts.slice(n2)), NOT_LOADED, 'one toast, for the second');
  // esc(): the two IDs as text
  const e3 = await opened(doc('L01'), 'x'), els3 = screen(e3);
  const p = e3.app._ofpReviseAsk('flight-id', '<b>A</b>', '<img src=x>');
  assert.ok(!els3.reviseAskBody.innerHTML.includes('<b>') && !els3.reviseAskBody.innerHTML.includes('<img'));
  assert.ok(els3.reviseAskBody.innerHTML.includes('&lt;b&gt;A&lt;/b&gt;') && els3.reviseAskBody.innerHTML.includes('&lt;img src=x&gt;'));
  e3.app.answerReviseAsk(false); assert.equal(await p, false);
});

// ══ TC-198-079: plan v1.54 (Exec 25 Dec, "Ask the crew"): the same revision number ══
test('TC-198-079 rule 6, Question 3 "Same revision" (L16, L14, literals): positive the same revision asks, Yes loads and compares, No and a tap outside change nothing with the toast, "-.-" on both asks, overtaken discards; negative a different readable revision and an open flight without a revision ask nothing; Question 1 wins', async () => {
  const Q3 = '<div class="notes-sub-body">This OFP has the same revision number as the open flight. Is it a new revision?</div>';
  const same = () => { const d = lit(bump(doc('L16'), 3)); assert.equal(setAfter(d, 'BLOCK', '121500'), 1); return d; };
  // Yes: loads and is compared like any revision
  const env = await opened(lit(bump(doc('L16'), 3)), 'old'), els = screen(env);
  enterEverything(env); await settle();
  const before = stateOf(env), n = env.toasts.length;
  const a = await askThen(env, els, viaPill(env, same(), 'new'), true);
  assert.deepStrictEqual([a.sheet.open, a.sheet.title, a.sheet.body], [true, 'Same revision', Q3]);
  assert.equal(a.during, before, 'nothing changes while the question is open'); assert.deepStrictEqual(clone(env.toasts.slice(n)), []);
  assert.equal(els.open(), true); assert.equal(els.revisionTitle.textContent, 'OFP revised · Revision 3.0 → 3.0');
  assert.deepStrictEqual(env.app.S.ofpRevisionChanges.rows.find(r => r.field === 'blockFuel').new, '121500', 'compared');
  assert.equal(env.app.S.blockFuelRaw, 121500); assert.equal(env.app.getFlights().length, 1);
  // No, and a tap outside (= No)
  for (const ans of [false, 'outside']) {
    const e2 = await opened(lit(bump(doc('L16'), 3)), 'old'), els2 = screen(e2);
    enterEverything(e2); await settle();
    const b2 = stateOf(e2), n2 = e2.toasts.length;
    const r = await askThen(e2, els2, viaPill(e2, same(), 'new'), ans);
    assert.equal(r.sheet.title, 'Same revision');
    assert.equal(stateOf(e2), b2, `${ans}: nothing changed`); assert.deepStrictEqual(clone(e2.toasts.slice(n2)), NOT_LOADED);
  }
  // "-.-" printed on both asks
  const e3 = await opened(lit(bump(doc('L14'), 3, '-.-')), 'old'), els3 = screen(e3);
  const d3 = await askThen(e3, els3, viaPill(e3, lit(bump(doc('L14'), 4, '-.-')), 'new'), true);
  assert.equal(d3.sheet.title, 'Same revision'); assert.equal(e3.app.S.ofpRevision, '-.-'); assert.equal(els3.open(), true);
  // overtaken while open: discarded, nothing loads, no message
  const e4 = await opened(lit(bump(doc('L14'), 3)), 'old'), els4 = screen(e4), b4 = stateOf(e4), n4 = e4.toasts.length;
  const o = await askThen(e4, els4, viaPill(e4, lit(bump(doc('L14'), 3)), 'new'), () => { vm.runInContext('++_loadSeq', e4.app.sandbox); e4.app.answerReviseAsk(true); });
  assert.equal(o.sheet.title, 'Same revision'); assert.equal(stateOf(e4), b4); assert.deepStrictEqual(clone(e4.toasts.slice(n4)), []);
  // negative: a different readable revision, an open flight without a revision: no question
  const illegible = d => { assert.ok(setAfter(d, 'Revision:', 'X.X') >= 1); return d; };
  for (const [od, nd, what] of [[lit(bump(doc('L16'), 3)), lit(bump(doc('L16'), 4)), 'another revision'],
      [illegible(lit(bump(doc('L16'), 3))), lit(bump(doc('L16'), 3)), 'open flight without a revision']]) {
    const e5 = await opened(od, 'old'), els5 = screen(e5);
    await pill(e5, nd, 'new');
    assert.equal(els5.reviseAskOverlay.classList.contains('open'), false, `${what}: no question`); assert.equal(els5.open(), true, `${what}: loads`);
  }
  // Question 1 wins over the same revision: asked once, Yes loads with the revision as printed
  const e6 = await opened(lit(bump(doc('L16'), 3)), 'old'), els6 = screen(e6);
  const q = await askThen(e6, els6, viaPill(e6, lit(bump(doc('L16'), 3), { dayless: true }), 'new'), true);
  assert.equal(q.sheet.title, 'Different Flight ID'); assert.equal(els6.reviseAskOverlay.classList.contains('open'), false, 'no second question');
  assert.deepStrictEqual([e6.app.S.fltNum, e6.app.S.ofpRevision], ['TST0001/08', '3.0']); assert.equal(els6.open(), true);
});

// ══ TC-198-083: Item 5a (Q99), the OFP Alerts sheet and the open flight's own redraws ══
test('TC-198-083 the OFP Alerts sheet (L22, two alerts; L14, none): positive a revised OFP loaded while it is open closes it and starts red, or has no card; negative the re-read of the stored PDF and a refused revision leave it open with the same list', async () => {
  const env = await opened(doc('L22'), 'old'), els = screen(env), S = env.app.S;
  const open = () => els.ofpAlertsOverlay.classList.contains('open'), lines = () => els.ofpAlertsBody.innerHTML.split('<br>').length;
  const red = () => / nt-red">OFP Alerts</.test(els.noteBody.innerHTML);
  env.app.loadFlight(clone(env.app.getFlights()[0]));
  assert.equal(red(), true);
  env.app.openOfpAlerts(); assert.equal(open(), true); assert.equal(lines(), 2); assert.equal(red(), false);
  const list = els.ofpAlertsBody.innerHTML;
  // NEGATIVE: the re-read of the same flight's stored PDF redraws the screen
  assert.equal(read(env, 'pdfRawText'), '', 'not re-read yet');
  els.noteBody.innerHTML = ''; await settle();
  assert.ok(read(env, 'pdfRawText').length > 1000 && els.noteBody.innerHTML.length > 100, 're-read and redrawn');
  assert.equal(open(), true); assert.equal(els.ofpAlertsBody.innerHTML, list);
  // NEGATIVE: another Flight ID is refused: the open flight and its sheet as they were
  await pill(env, setFlightId(bump(doc('L22'), 7), 'TST9999/09'), 'refused');
  env.app.renderNote(); assert.equal(open(), true); assert.equal(els.ofpAlertsBody.innerHTML, list); assert.equal(S.ofpAlertsSeen, true);
  // POSITIVE: a revised OFP with alerts: the alerts sheet closes, the change list opens, the title is red again
  await pill(env, bump(doc('L22'), 7), 'new');
  assert.equal(S.ofpRevision, '7.0'); assert.equal(els.open(), true, 'the change list');
  assert.equal(open(), false); assert.equal(red(), true); assert.equal('ofpAlertsSeen' in S, false);
  env.app.renderNote(); assert.equal(open(), false);
  // a flight with no alerts imported while it is open: closed, no card
  env.app.openOfpAlerts(); assert.equal(open(), true);
  await importDoc(env, doc('L14'), 'other');
  assert.equal(open(), false); assert.ok(!els.noteBody.innerHTML.includes('OFP Alerts'));
});

// ══ Sprint 2b PR 4: the pop-out for printed text and the open flight's own redraws ══
test('S2b PR 4 point 8 (L22): positive a revised OFP loaded while a printed text is popped out closes it; negative the re-read of the stored PDF and a refused revision leave it open', async () => {
  const env = await opened(doc('L22'), 'old'), els = screen(env);
  env.app.loadFlight(clone(env.app.getFlights()[0]));
  const el = { childNodes: [{ cloneNode: () => 'SYNTHETIC TEXT' }] };
  // S3 PR 1: the reader puts the copy in a pre of its own (_rawReaderText): a recording element for it
  const d1 = env.app.sandbox.document;
  env.app.sandbox.document = new Proxy(d1, { get: (t, p) => (p === 'createElement' ? (tag => ({ tag, append(...n) { this.kids = n; } })) : t[p]) });
  const popOut = () => { env.app.sandbox.__el = el; vm.runInContext("openRawText('XBBB', __el)", env.app.sandbox); };
  const open = () => els.rawTextOverlay.classList.contains('open');
  popOut(); assert.equal(open(), true);
  assert.deepStrictEqual(els.rawTextBody.shown.map(x => [x.tag, x.className, x.kids]), [['pre', 'raw-reader-text', ['SYNTHETIC TEXT']]]);
  els.noteBody.innerHTML = ''; await settle();
  assert.ok(els.noteBody.innerHTML.length > 100, 're-read and redrawn'); assert.equal(open(), true);
  await pill(env, setFlightId(bump(doc('L22'), 7), 'TST9999/09'), 'refused');
  env.app.renderNote(); assert.equal(open(), true);
  await pill(env, bump(doc('L22'), 7), 'new');
  assert.equal(env.app.S.ofpRevision, '7.0'); assert.equal(open(), false); assert.deepStrictEqual(els.rawTextBody.shown, []);
});

// ══ TC-199-124 / -125: item 5 PR 3, the OFP Alerts list and a revised OFP ══
const UNCERTAIN = 'FLIGHT-NUMBER-UNCERTAIN';
const alertCodes = env => clone(env.app.S.ofpAlerts).map(a => a.code);
const alertRows = env => clone(env.app.S.ofpRevisionChanges.rows).filter(r => r.field === 'ofpAlerts').map(r => [r.key, r.code]);

test('TC-199-124 F-132 (L22, literals): positive Yes to "Different Flight ID": no FLIGHT-NUMBER-UNCERTAIN on OFP Alerts nor in the change list, also at the next revision and reopened, every other alert stays; negative the same package by an ordinary import has it; an open flight that had it: removed', async () => {
  // negative: an ordinary import of the package without its Flight ID line
  const plain = await opened(lit(bump(doc('L22'), 7), { dayless: true }), 'plain');
  assert.deepStrictEqual(alertCodes(plain), ['STATION-RESTRICTION', UNCERTAIN, 'NAT-OTHER-DIRECTION-ONLY']);
  // positive: the same package as a revision, Yes
  const env = await opened(lit(doc('L22')), 'old'), els = screen(env);
  assert.deepStrictEqual(alertCodes(env), ['STATION-RESTRICTION', 'NAT-OTHER-DIRECTION-ONLY']);
  const a = await askThen(env, els, viaPill(env, lit(bump(doc('L22'), 7), { dayless: true }), 'new'), true);
  assert.equal(a.sheet.title, 'Different Flight ID'); assert.equal(env.app.S.ofpRevision, '7.0');
  assert.deepStrictEqual(alertCodes(env), ['STATION-RESTRICTION', 'NAT-OTHER-DIRECTION-ONLY'], 'every other alert stays');
  assert.deepStrictEqual(alertRows(env), [], 'and no change is listed');
  assert.deepStrictEqual(clone(env.app.getFlights()[0].state.ofpAlerts), clone(env.app.S.ofpAlerts), 'saved');
  env.app.loadFlight(clone(env.app.getFlights()[0])); await settle();
  assert.ok(!alertCodes(env).includes(UNCERTAIN), 'reopened');
  // the next revision prints the Flight ID again: its old OFP (the stored PDF) was loaded with that Yes: nothing removed
  await pill(env, lit(bump(doc('L22'), 8)), 'next');
  assert.equal(env.app.S.ofpRevision, '8.0'); assert.deepStrictEqual(alertRows(env), []);
  // the other direction: the open flight shows it (an ordinary import); the revision is answered Yes: listed as removed
  const envD = await opened(lit(doc('L22'), { dayless: true }), 'old'), elsD = screen(envD);
  assert.ok(alertCodes(envD).includes(UNCERTAIN));
  await askThen(envD, elsD, viaPill(envD, lit(bump(doc('L22'), 7)), 'new'), true);
  assert.ok(!alertCodes(envD).includes(UNCERTAIN)); assert.deepStrictEqual(alertRows(envD), [[UNCERTAIN, 'removed']]);
});

test('TC-199-125 the change list end to end (L23): positive the route remark removed: "OFP Alerts" 1 removed; negative the same alerts: no such line', async () => {
  const env = await opened(doc('L23'), 'old'), els = screen(env);
  assert.deepStrictEqual(alertCodes(env), ['ROUTE-INSTRUCTION', 'CURFEW-UNCERTAIN']);
  await pill(env, bump(doc('L23'), 7), 'same');
  assert.equal(env.app.S.ofpRevision, '7.0'); assert.deepStrictEqual(alertRows(env), []);
  assert.ok(!groupIn(els, 'Remarks').some(l => l[0] === 'OFP Alerts'), 'negative');
  const route = clone(env.app.S.ofpRemarks).filter(r => r.category === 'route').flatMap(r => r.text.split('\n').map(t => t.trim()));
  assert.ok(route.length > 0);
  const less = bump(doc('L23'), 8); assert.ok(dropLines(less, t => route.includes(t.replace(/\s+/g, ' ').trim())) >= 1);
  await pill(env, less, 'less');
  assert.equal(env.app.S.ofpRevision, '8.0'); assert.deepStrictEqual(alertCodes(env), ['CURFEW-UNCERTAIN']);
  assert.deepStrictEqual(alertRows(env).map(r => r[1]), ['removed']);
  assert.deepStrictEqual(groupIn(els, 'Remarks').filter(l => l[0] === 'OFP Alerts').map(l => l.slice(1)), [['—', '1 removed']]);
});

// ══ TC-198-084 S3 PR 3: highlights and a revised OFP ═══════════════════════════════════════════════════════════
test('TC-198-084 S3 PR 3 (D-TBD-6-8): a revised OFP drops every reader highlight (S and the save), the three kept things stay; negative a reopen keeps them', async () => {
  const env = await opened(doc('L09'), 'old');
  Object.assign(env.app.S, KEEP);
  // two highlights made as the reader makes them: the first characters of an airport's first NOTAM and weather items
  vm.runInContext(`(function () {
    const bs = _hlBlocks().filter(b => b.g === 'N' || b.g === 'W').slice(0, 2);
    S.highlights = bs.map(b => { const it = b.items[0], t = b.text.slice(it.at, it.at + 6);
      return { b: b.b, g: b.g, k: it.k, id: it.id, s: 0, e: 6, n: it.end - it.at, h: _hlCheckNo(t), c: 'blue' }; });
    saveFlight();
  })()`, env.app.sandbox);
  assert.equal(read(env, 'S.highlights.filter(x => _hlItem(x)).length'), 2, 'premise: two highlights on their items');
  // negative: the same flight opened again: kept
  env.app.loadFlight(clone(env.app.getFlights()[0])); await settle();
  assert.equal(clone(env.app.S.highlights).length, 2, 'a reopen keeps them');
  const r = await revise(env, bump(doc('L09'), 7), 'new');
  assert.equal(r.ok, true, 'accepted');
  assert.equal(env.app.S.highlights, undefined, 'none in S');
  assert.equal(env.app.getFlights()[0].state.highlights, undefined, 'none in the save');
  assert.equal(env.app.getFlights().length, 1);
  for (const k of Object.keys(KEEP)) assert.deepStrictEqual(env.app.S[k], KEEP[k], `${k} kept`);
});
