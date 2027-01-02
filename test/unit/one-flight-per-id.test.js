'use strict';
/**
 * BW03 PR 1 (F-109 with F-117): one saved flight per Flight ID. TC-199-170 … TC-199-189.
 *
 *   R1  the same flight = the same Flight ID and the same departure (the Flight ID's day read as the full date
 *       nearest the operating date; the earlier of two equally near); no day or no date: Flight ID and date
 *   R2  a new OFP (chosen, dropped, shared PDF, pasted text) replaces the earlier save: one row, its place and id,
 *       the new OFP's data only, the new PDF or (pasted text) none; Add New Flight carries the FCIR/ASAP record only
 *   R3  the crew's entries, the revised OFP and "reopen the last flight" go to the open flight by its saved id
 *   R4  two saves of the same flight: nothing deleted at start; a new OFP or the date entry leaves one, the FCIR/ASAP
 *       record carried when the open flight has none active, an active record not carried is never deleted
 *   R5  a refused, unreadable or overtaken import, or a save refused for storage full, changes no save and no PDF
 *
 * Each test checks the list, the saved id, the saved data and the stored PDF. (a), (b) and (c) of the brief are
 * TC-199-173, -174 and -175: each fails on main cc6cae8 and passes here. The app runs unmodified in the harness vm
 * with stand-ins for IndexedDB (gated reads and writes), pdf.js, the 400 ms import timer and the few elements read
 * (as test/unit/import-supersedes.test.js). Every package and text here is SYNTHETIC (test/lib/fk-synth.js, invented
 * flight numbers); the fixture tests (TC-199-187, -188) cite packages by their place in a pair only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadApp } = require('../harness');
const fk = require('../lib/fk-synth');
const { fakeOperatorPage, FAKE_OPS, requireFixtures, readManifest } = require('../lib/app-path');

// ── Synthetic packages: TST0001 with the Flight ID's day, the operating date, the block fuel and the revision ──────
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function pkg(day, iso, block, rev = '1.0') {
  const [y, m, d] = iso.split('-'), mon = MON[+m - 1], yy = y.slice(2);
  return fk.release().replace(/TST0001\/08 /, `TST0001/${day} `).replace(/TST0001\/08MAR/g, `TST0001/${day}${mon}`)
    .replace(/08 MAR 26/g, `${d} ${mon} ${yy}`).replace(/08MAR26/g, `${d}${mon}${yy}`).replace('DOF/260308', `DOF/${yy}${m}${d}`)
    .replace('PROGS 081200', `PROGS ${d}1200`).replace('BLOCK 122500', `BLOCK ${block}`).replace('Revision: 1.0', `Revision: ${rev}`);
}
const TEXT = {
  A:   pkg('08', '2026-03-08', '122500'),          // the flight
  A2:  pkg('08', '2026-03-09', '133300'),          // the same flight, operating date one day later (R1)
  A2R: pkg('08', '2026-03-08', '133300', '2.0'),   // its revised OFP (a new revision)
  A3:  pkg('08', '2026-04-08', '144400'),          // the same number a month later: another flight
  N:   pkg('09', '2026-03-09', '155500'),          // the next day's flight with the same number (trap 4)
  Y1:  pkg('30', '2026-12-30', '166600'),          // trap 3: the year changes
  Y2:  pkg('30', '2027-01-01', '177700'),
  F1:  pkg('31', '2026-01-31', '188800'),          // trap 3: day 31 near the end of February
  F2:  pkg('31', '2026-03-01', '199900'),
  MIX: fk.release().replace('COST INDEX 020 Revision: 1.0', 'COST INDEX 020 Revision: 1.0\nBRIEF PAGE 1 OF 2'),   // D89: refused
  JUNK: 'INVENTED FILLER PAGE ONE\nNO FORMAT MARKER ON THIS PAGE\n\n',   // F-18: an empty, unsaved flight
};
const BLOCK = { A: '122.5', A2: '133.3', A2R: '133.3', A3: '144.4', N: '155.5', Y1: '166.6', Y2: '177.7', F1: '188.8', F2: '199.9' };
const DOCS = {};
for (const [id, t] of Object.entries(TEXT)) {
  DOCS[id] = { pages: fk.input(t).pages.map(p => ({ width: p.width, height: p.height,
    items: p.items.map(({ str, x, y, w, h, font }) => ({ str, x, y, w, h, font })) })) };
}
const NOTE = 'INVENTED CREW NOTE', PARK = 'INVENTED STAND 00', NARR = 'INVENTED FCIR LINE';
// A package's PDF bytes carry its id, so every buffer held or stored can be told apart.
const bytesOf = id => { const u = Buffer.from('PBTEST:' + id, 'ascii'); const ab = new ArrayBuffer(u.length); new Uint8Array(ab).set(u); return ab; };
const pkgOf = buf => {
  if (!buf) return null;
  const u = ArrayBuffer.isView(buf) ? buf : new Uint8Array(buf);
  let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return s.startsWith('PBTEST:') ? s.slice(7) : '?';
};

// ── Gates: a wait is open unless the test holds it ───────────────────────────────────────────────────────────────
function deferred() { let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); p.catch(() => {}); return { p, res, rej }; }
function makeGates() {
  const held = new Map();
  return {
    hold(name) { if (!held.has(name)) held.set(name, deferred()); },
    release(name) { const d = held.get(name); held.delete(name); if (d) d.res(); },
    wait(name) { const d = held.get(name); return d ? d.p : Promise.resolve(); },
  };
}
// IndexedDB stand-in in the shape _pdfDb uses. get waits on 'idb:<pkg>', put on 'put:<pkg>'; delete is at once.
// F-190: a label in abort ('put:<pkg>', 'get:<pkg>') makes that transaction abort as a browser does at commit when storage
// is full: onabort only, no error event, nothing stored or read.
function makeIdb(gates) {
  const store = new Map(), abort = new Set(), later = fn => setImmediate(fn);
  const aborts = (tx, label) => { if (!abort.has(label)) return false; tx.error = { name: 'QuotaExceededError' }; later(() => tx.onabort && tx.onabort()); return true; };
  const db = {
    transaction() {
      const tx = {
        objectStore: () => ({
          put(buf, key) { gates.wait('put:' + pkgOf(buf)).then(() => {
            if (aborts(tx, 'put:' + pkgOf(buf))) return;
            store.set(key, buf); later(() => tx.oncomplete && tx.oncomplete()); }); },
          get(key) {
            const req = {};
            if (aborts(tx, 'get:' + (store.has(key) ? pkgOf(store.get(key)) : 'none'))) return req;
            gates.wait('idb:' + (store.has(key) ? pkgOf(store.get(key)) : 'none')).then(() => {
              req.result = store.has(key) ? store.get(key) : undefined; req.onsuccess && req.onsuccess(); });
            return req;
          },
          delete(key) { store.delete(key); },
        }),
      };
      return tx;
    },
  };
  return { store, abort, indexedDB: { open() { const req = {}; later(() => req.onsuccess && req.onsuccess({ target: { result: db } })); return req; } } };
}
function makePdfjs(gates) {
  return {
    GlobalWorkerOptions: {}, OPS: FAKE_OPS,
    getDocument({ data }) {
      const id = pkgOf(data), src = DOCS[id];
      return { promise: gates.wait('doc:' + id).then(() => ({
        numPages: src.pages.length,
        getPage: async n => {
          const pg = src.pages[n - 1];
          return Object.assign({
            getViewport: () => ({ width: pg.width, height: pg.height }),
            getTextContent: async () => {
              if (n === src.pages.length) await gates.wait('text:' + id);
              return { items: pg.items.map(it => ({ str: it.str, transform: [0, 0, 0, 0, it.x, pg.height - it.y], width: it.w, height: it.h, fontName: it.font })) };
            },
          }, fakeOperatorPage(pg, n));
        },
      })) };
    },
  };
}

const CLOCK = { base: Date.UTC(2026, 9, 30, 0, 0, 0), tick: 0 };
// The app, stand-ins in place before its script runs (the resume runs while it loads).
function makeApp({ storageData, idbData } = {}) {
  const gates = makeGates(), idb = makeIdb(gates), timers = [];
  if (idbData) for (const [k, v] of idbData) idb.store.set(k, v);
  class TickDate extends Date {   // saved ids come from Date.now(): one ms per read, same day as the harness clock
    constructor(...a) { if (a.length) super(...a); else super(CLOCK.base + CLOCK.tick); }
    static now() { return CLOCK.base + (++CLOCK.tick); }
  }
  const extra = { Date: TickDate, indexedDB: idb.indexedDB, pdfjsLib: makePdfjs(gates), loadPdfJs: () => gates.wait('pdfjs'),
    setTimeout: (fn, ms) => { timers.push({ fn, ms, fired: false }); return timers.length; } };
  const create = vm.createContext;
  vm.createContext = (sb, ...rest) => { Object.assign(sb, extra); return create.call(vm, sb, ...rest); };
  let app;
  try { app = loadApp({ storageData }); } finally { vm.createContext = create; }
  const sb = app.sandbox, doc = sb.document, stub = doc.getElementById('any');
  const over = t => new Proxy(t, { get: (o, p) => (p in o ? o[p] : stub[p]), set: (o, p, v) => { o[p] = v; return true; } });
  const classes = () => { const s = new Set(); return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c),
    toggle: (c, f) => ((f === undefined ? !s.has(c) : f) ? s.add(c) : s.delete(c)) }; };
  const ids = { manualText: over({ value: '' }), editInput: over({ value: '' }), fcirToggle: over({ checked: false }),
    fcirLabel: over({ classList: classes() }) };
  sb.document = new Proxy(doc, { get: (t, p) => (p === 'getElementById' ? (id => (id in ids ? ids[id] : t.getElementById(id))) : t[p]) });
  const toasts = [];
  const f = sb.showToast; sb.showToast = function (...a) { toasts.push(a.join(' ')); return f.apply(this, a); };
  // Storage full (O-107): the flight list cannot be written while full is set.
  const ls = sb.localStorage, set = ls.setItem, full = { on: false };
  ls.setItem = (k, v) => { if (full.on && k === 'rp_flights') throw new Error('QuotaExceededError (synthetic)'); return set(k, v); };
  sb.__pkgOf = pkgOf;
  const run = code => vm.runInContext(code, sb);
  const fire = () => timers.filter(t => t.ms === 400 && !t.fired).forEach(t => { t.fired = true; t.fn(); });
  return { app, sb, gates, idb, ids, toasts, full, run, fire };
}
const settle = async (n = 60) => { for (let k = 0; k < n; k++) await new Promise(r => setImmediate(r)); };
const file = (r, id) => ({ name: id + '.pdf', type: 'application/pdf', arrayBuffer: async () => bytesOf(id) });
// Add New Flight with a PDF (chosen, dropped or shared: all go through processPDF()), or with pasted text.
async function importPdf(r, id) { const p = r.app.processPDF(file(r, id)); await settle(); r.fire(); await settle(); await p; }
async function paste(r, id) { r.ids.manualText.value = TEXT[id]; r.app.importManual(); await settle(); }
const back = r => r.app.push('screen-flights');
// A crew entry as the Notes pad saves it; FCIR/ASAP as its switch and pad; Parking as its pad.
const note = (r, t) => { r.app.S.userNotes = t; r.app.saveFlight(); };
const fcirOn = (r, t) => { r.ids.fcirToggle.checked = true; r.run('toggleFCIR(true)');   // the tap ticks the switch, then its onchange
  r.app.S.fcirNarrative = t; r.app.saveFlight(); };
const park = (r, t) => { r.app.S.preParkingNotes = t; r.app.saveFlight(); };
// The date pop-up (D57) as the crew uses it.
const enterDate = (r, ddmmyyyy) => { r.run("openEdit('date')"); r.ids.editInput.value = ddmmyyyy; r.run('confirmEdit()'); };

// What storage holds: each save's id, Flight ID, date, block, note, FCIR/ASAP and stored PDF, in list order.
const list = r => JSON.parse(JSON.stringify(r.app.getFlights())).map(f => ({ id: f.id, flt: f.fltNum, date: f.date, block: f.state.blockFuel,
  note: f.state.userNotes || '', fcir: !!f.state.fcirAsap, narr: f.state.fcirNarrative || '', pdf: pkgOf(r.idb.store.get(f.id)) }));
const rows = r => list(r).map(({ id, ...x }) => x);
const stored = r => [...r.idb.store.keys()].sort();
// The open flight.
const open = r => JSON.parse(r.run(`JSON.stringify({ id: typeof _openFlightId === 'undefined' ? null : _openFlightId, flt: S.fltNum, date: S.date, block: S.blockFuel, note: S.userNotes,
  park: S.preParkingNotes, fcir: S.fcirAsap, narr: S.fcirNarrative, active: _fcirActive, bytes: __pkgOf(pdfArrayBuffer) })`));
const shown = r => ({ toggle: r.ids.fcirToggle.checked, label: r.ids.fcirLabel.classList.contains('active'), active: r.run('_fcirActive') });
// A saved entry in full (state, airport data, timeline), its id, save time and the FCIR/ASAP record left out.
const full = f => { const { id, at, ...rest } = JSON.parse(JSON.stringify(f)); delete rest.state.fcirAsap; delete rest.state.fcirNarrative; return rest; };
// The storage of a session, to start another on it (a reload of the app).
const reload = r => makeApp({ storageData: { rp_flights: r.sb.localStorage.getItem('rp_flights') || '[]',
  ...(r.sb.localStorage.getItem('rp_resume_view') ? { rp_resume_view: r.sb.localStorage.getItem('rp_resume_view') } : {}) },
  idbData: [...r.idb.store.entries()] });

// A session with package id imported (its PDF stored), the note written, back on the flight list.
async function withSaved(id, o = {}) {
  const r = o.r || makeApp();
  await importPdf(r, id);
  if (o.note !== false) note(r, NOTE);
  if (o.fcir) fcirOn(r, NARR);
  if (o.park) park(r, PARK);
  await settle();
  back(r);
  return r;
}
const saveOf = (r, fltDay, date) => r.app.getFlights().find(f => f.fltNum === 'TST0001/' + fltDay && f.date === date);

// ══ R1 ══════════════════════════════════════════════════════════════════════════════════════════════════════
const R1 = () => { const r = makeApp(); return { dep: (f, d) => r.run(`_flightDeparture(${JSON.stringify(f)}, ${JSON.stringify(d)})`),
  same: (a, b) => r.run(`_sameFlight(${JSON.stringify({ fltNum: a[0], date: a[1] })}, ${JSON.stringify(b[0])}, ${JSON.stringify(b[1])})`) }; };
test('TC-199-170 R1 positive: the Flight ID\'s day read as the date nearest the operating date; the same departure is the same flight', () => {
  const { dep, same } = R1();
  assert.equal(dep('ABC123/30', '30 DEC 26'), '2026-12-30');
  assert.equal(dep('ABC123/30', '01 JAN 27'), '2026-12-30', 'operating date one day later, the year changes');
  assert.equal(dep('ABC123/01', '08 JAN 27'), '2027-01-01', 'seven days later (the furthest on the 56 packages)');
  assert.equal(dep('ABC123/15', '01 MAR 26'), '2026-02-15', 'two equally near (14 days each way): the earlier');
  assert.ok(same(['ABC123/30', '30 DEC 26'], ['ABC123/30', '01 JAN 27']), 'one flight (30 DEC)');
  assert.ok(same(['ABC123/08', '08 MAR 26'], ['ABC123/08', '09 MAR 26']));
  assert.ok(same(['ABC123', '08 MAR 26'], ['ABC123', '08 MAR 26']), 'no day: the Flight ID and the date, as before');
  assert.ok(same(['ABC123/30', ''], ['ABC123/30', '']), 'no operating date: the Flight ID and the date, as before');
});
test('TC-199-171 R1 negative (trap 4): another month, the next day\'s number, no day with another date, one side without a date: other flights', () => {
  const { dep, same } = R1();
  assert.equal(dep('ABC123/30', '30 JAN 27'), '2027-01-30');
  assert.ok(!same(['ABC123/30', '30 DEC 26'], ['ABC123/30', '30 JAN 27']), '"/30" on 30 JAN is another flight');
  assert.ok(!same(['ABC123/30', '30 DEC 26'], ['ABC123/31', '30 DEC 26']), '"/30" and "/31": another flight');
  assert.ok(!same(['ABC123/30', '30 DEC 26'], ['ABC124/30', '30 DEC 26']), 'another number');
  assert.ok(!same(['ABC123', '30 DEC 26'], ['ABC123', '31 DEC 26']), 'no day: another date is another flight, as before');
  assert.ok(!same(['ABC123/30', ''], ['ABC123/30', '30 DEC 26']), 'no operating date on one side: matched by date, as before');
  assert.equal(dep('ABC123', '30 DEC 26'), null);
  assert.equal(dep('ABC123/30', ''), null);
});
test('TC-199-172 trap 3: the year changes either way; day 29, 30 or 31 near the end of February: the nearest real date with that day', () => {
  const { dep, same } = R1();
  assert.equal(dep('X/01', '31 DEC 26'), '2027-01-01');
  assert.equal(dep('X/31', '01 JAN 27'), '2026-12-31');
  assert.equal(dep('X/31', '01 MAR 26'), '2026-01-31', 'no 31 FEB: 31 JAN (29 days) before 31 MAR (30 days)');
  assert.equal(dep('X/30', '28 FEB 26'), '2026-01-30', 'no 30 FEB: 30 JAN (29 days) before 30 MAR (30 days)');
  assert.equal(dep('X/29', '01 MAR 28'), '2028-02-29', 'a leap year has 29 FEB');
  assert.equal(dep('X/29', '01 MAR 26'), '2026-03-29', 'no 29 FEB 2026: 29 MAR (28 days) before 29 JAN (31 days)');
  assert.equal(dep('X/31', '30 APR 26'), '2026-03-31', 'no 31 APR: 31 MAR (30 days) before 31 MAY (31 days)');
  // Negative: never a date that does not exist, never another day than the Flight ID's.
  for (const [f, d] of [['X/31', '01 MAR 26'], ['X/30', '28 FEB 26'], ['X/29', '01 MAR 26'], ['X/31', '30 APR 26'], ['X/31', '01 JAN 27']]) {
    const iso = dep(f, d), t = new Date(iso + 'T00:00:00Z');
    assert.equal(t.toISOString().slice(0, 10), iso, iso + ' is a real date');
    assert.equal(iso.slice(8), f.slice(2));
  }
  assert.ok(same(['X/30', '30 DEC 26'], ['X/30', '01 JAN 27']));
  assert.ok(!same(['X/31', '31 DEC 26'], ['X/31', '31 JAN 27']));
});

// ══ (a) Add New Flight with the same Flight ID and another date ═════════════════════════════════════════════════
test('TC-199-173 (a) positive: Add New Flight of the same flight with the next day\'s operating date replaces the save: one row, its place and id, the new OFP and PDF', async () => {
  const r = await withSaved('A');
  await importPdf(r, 'N'); back(r);   // another flight saved after it: A is second in the list
  const [n0, a0] = list(r);
  assert.equal(a0.flt, 'TST0001/08');
  await importPdf(r, 'A2');
  assert.deepEqual(list(r), [n0, { id: a0.id, flt: 'TST0001/08', date: '09 MAR 26', block: BLOCK.A2, note: '', fcir: false, narr: '', pdf: 'A2' }],
    'one row for the flight, in its place, under its id, with the new OFP\'s data and PDF');
  assert.deepEqual(stored(r), [n0.id, a0.id].sort());
  assert.equal(open(r).id, a0.id, 'the open flight is that save');
  // trap 3 in the app: the year changes; 31 FEB does not exist.
  for (const [x, y, d] of [['Y1', 'Y2', '01 JAN 27'], ['F1', 'F2', '01 MAR 26']]) {
    const s = await withSaved(x); const before = list(s)[0];
    await importPdf(s, y);
    assert.deepEqual(list(s), [{ ...before, date: d, block: BLOCK[y], note: '', pdf: y }], x + ' then ' + y + ': one flight');
  }
});
test('TC-199-173 (a) negative: the same number a month later, or the next day\'s flight (trap 4), is another flight: a second row, the first unchanged', async () => {
  const r = await withSaved('A');
  const a0 = list(r)[0];
  await importPdf(r, 'A3'); back(r);
  await importPdf(r, 'N');
  assert.equal(list(r).length, 3);
  assert.deepEqual(list(r)[2], a0, 'A\'s save, data and PDF unchanged');
  assert.deepEqual(rows(r).map(x => [x.date, x.block, x.pdf]), [['09 MAR 26', BLOCK.N, 'N'], ['08 APR 26', BLOCK.A3, 'A3'], ['08 MAR 26', BLOCK.A, 'A']]);
});

// ══ (b) pasted text over a flight from a PDF ════════════════════════════════════════════════════════════════════
test('TC-199-174 (b) positive: pasted text of the same flight replaces the save and removes its PDF; reopened, no old OFP text or pages', async () => {
  for (const [id, date] of [['A', '08 MAR 26'], ['A2', '09 MAR 26']]) {   // the same operating date, and the next day's
    const r = await withSaved('A');
    const a0 = list(r)[0];
    await paste(r, id); await settle();
    assert.deepEqual(list(r), [{ id: a0.id, flt: 'TST0001/08', date, block: BLOCK[id], note: '', fcir: false, narr: '', pdf: null }], id);
    assert.deepEqual(stored(r), [], id + ': the earlier PDF is removed');
    back(r); r.app.loadFlight(r.app.getFlights()[0]); await settle();
    assert.equal(open(r).bytes, null, id + ': no PDF restored');
    assert.equal(r.run('pdfRawText'), '', id + ': no OFP text re-read from the old PDF');
    assert.equal(r.run('pdfPages'), null);
    assert.equal(open(r).block, BLOCK[id]);
  }
});
test('TC-199-174 (b) negative: pasted text of another flight keeps A\'s PDF; a PDF import of the same flight stores the new PDF', async () => {
  const r = await withSaved('A');
  const a0 = list(r)[0];
  await paste(r, 'N'); await settle();
  assert.deepEqual(list(r)[1], a0, 'A\'s save and PDF unchanged');
  assert.equal(list(r)[0].pdf, null);
  back(r);
  await importPdf(r, 'A2'); await settle();
  assert.deepEqual(list(r).find(x => x.id === a0.id), { ...a0, date: '09 MAR 26', block: BLOCK.A2, note: '', pdf: 'A2' });
});

// ══ (c) two saves of the same flight: the open one is saved ═════════════════════════════════════════════════════
// What main leaves after a revision or a date entry: two saves with one Flight ID and date. The first in the list is
// another save than the one the crew opens.
async function twoSaves() {
  const r = await withSaved('A', { note: false });
  const [p] = r.app.getFlights();
  const q = { ...JSON.parse(JSON.stringify(p)), id: 'f_invented_q', state: { ...p.state, userNotes: 'INVENTED Q NOTE' } };
  const flights = [p, q];
  const s = makeApp({ storageData: { rp_flights: flights }, idbData: [[p.id, bytesOf('A')], [q.id, bytesOf('A2')]] });
  return { s, p, q };
}
test('TC-199-175 (c) positive: the crew\'s entry on the second of two saves of one flight goes to that save; the first is unchanged', async () => {
  const { s, p, q } = await twoSaves();
  const before = list(s);
  s.app.loadFlight(s.app.getFlights()[1]); await settle();
  note(s, 'INVENTED EDIT ON Q'); await settle();
  assert.deepEqual(list(s), [before[0], { ...before[1], note: 'INVENTED EDIT ON Q' }], 'P as it was, Q with the entry');
  assert.equal(open(s).id, q.id);
  s.run('switchFlightTab("airports")');
  assert.equal(JSON.parse(s.sb.localStorage.getItem('rp_resume_view')).flightId, q.id, 'reopen the last flight: Q');
  assert.equal(p.id, before[0].id);
});
test('TC-199-175 (c) negative (R4): two saves of one flight are both kept when the app starts and when either is opened and edited', async () => {
  const { s } = await twoSaves();
  const before = list(s);
  assert.equal(before.length, 2);
  s.app.loadFlight(s.app.getFlights()[0]); await settle();
  note(s, 'INVENTED EDIT ON P'); await settle();
  assert.deepEqual(list(s), [{ ...before[0], note: 'INVENTED EDIT ON P' }, before[1]]);
  const t = reload(s);
  assert.equal(list(t).length, 2, 'nothing deleted at start');
});

// ══ R2 the FCIR/ASAP record (trap 5) ═══════════════════════════════════════════════════════════════════════════
test('TC-199-176 R2 positive (trap 5): Add New Flight carries the active FCIR/ASAP record, shown at once and saved; Notes and Parking start fresh', async () => {
  for (const how of ['pdf', 'paste']) {
    const r = await withSaved('A', { fcir: true, park: true });
    const a0 = list(r)[0];
    assert.deepEqual(shown(r), { toggle: true, label: true, active: true });
    await (how === 'pdf' ? importPdf(r, 'A2') : paste(r, 'A2'));
    assert.deepEqual(open(r), { id: a0.id, flt: 'TST0001/08', date: '09 MAR 26', block: BLOCK.A2, note: '', park: '', fcir: true, narr: NARR,
      active: true, bytes: how === 'pdf' ? 'A2' : null }, how);
    assert.deepEqual(shown(r), { toggle: true, label: true, active: true }, how + ': the switch, its label and the yellow Flight ID (_fcirActive)');
    assert.deepEqual(rows(r), [{ flt: 'TST0001/08', date: '09 MAR 26', block: BLOCK.A2, note: '', fcir: true, narr: NARR, pdf: how === 'pdf' ? 'A2' : null }]);
    assert.equal(r.app.getFlights()[0].state.preParkingNotes, '', how + ': Parking empty');
  }
});
test('TC-199-176 R2 negative: no FCIR/ASAP carried from a flight without an active record, nor from another flight', async () => {
  const r = await withSaved('A');   // FCIR/ASAP off
  await importPdf(r, 'A2');
  assert.deepEqual(shown(r), { toggle: false, label: false, active: false });
  assert.equal(list(r)[0].fcir, false);
  back(r);
  const s = await withSaved('N', { fcir: true });
  await importPdf(s, 'A2');
  assert.deepEqual(shown(s), { toggle: false, label: false, active: false }, 'N\'s record stays with N');
  assert.deepEqual(rows(s).map(x => [x.flt, x.fcir]), [['TST0001/08', false], ['TST0001/09', true]]);
  // A switched off before the import: nothing to carry.
  const t = await withSaved('A', { fcir: true }); t.app.loadFlight(t.app.getFlights()[0]); await settle(); t.ids.fcirToggle.checked = false; t.run('toggleFCIR(false)'); back(t);
  await importPdf(t, 'A2');
  assert.equal(open(t).fcir, false);
});

// ══ R2 / R4 the revised OFP ════════════════════════════════════════════════════════════════════════════════════
async function revise(r, id) { const p = r.app.processRevisedPDF(file(r, id)); await settle(); return p; }
test('TC-199-177 R2 positive: the Revised OFP pill keeps Notes, Parking and FCIR/ASAP as today, under the open save\'s id, with the new PDF', async () => {
  const r = await withSaved('A', { fcir: true, park: true });
  const a0 = list(r)[0];
  r.app.loadFlight(r.app.getFlights()[0]); await settle();
  const res = await revise(r, 'A2R');
  assert.equal(res.ok, true);
  assert.deepEqual(open(r), { id: a0.id, flt: 'TST0001/08', date: '08 MAR 26', block: BLOCK.A2R, note: NOTE, park: PARK, fcir: true, narr: NARR, active: true, bytes: 'A2R' });
  await settle();
  assert.deepEqual(list(r), [{ ...a0, block: BLOCK.A2R, pdf: 'A2R' }]);
});
test('TC-199-177 R4 negative/positive: a revision that makes the open flight the same as another save leaves one (the open one); an active record not carried stays', async () => {
  // Z: the same Flight ID a month later. The revision's operating date moves the open flight onto Z's departure.
  const revToZ = pkg('08', '2026-04-09', '133300', '2.0'); TEXT.AZ = revToZ;
  DOCS.AZ = { pages: fk.input(revToZ).pages.map(p => ({ width: p.width, height: p.height, items: p.items.map(({ str, x, y, w, h, font }) => ({ str, x, y, w, h, font })) })) };
  for (const [zFcir, aFcir] of [[false, false], [true, false], [true, true]]) {
    const r = await withSaved('A3', { note: false, fcir: zFcir });
    await withSaved('A', { r, fcir: aFcir });
    const [a0, z0] = list(r);
    r.app.loadFlight(r.app.getFlights()[0]); await settle();
    assert.equal((await revise(r, 'AZ')).ok, true);
    await settle();
    const carried = zFcir && !aFcir;
    const a1 = { ...a0, date: '09 APR 26', block: BLOCK.A2R, pdf: 'AZ', fcir: aFcir || carried, narr: aFcir || carried ? NARR : '' };
    if (zFcir && aFcir) assert.deepEqual(list(r), [a1, z0], 'Z has an active record not carried: it stays, with its PDF');
    else assert.deepEqual(list(r), [a1], `Z ${zFcir ? 'carried and ' : ''}removed`);
    assert.deepEqual(stored(r), (zFcir && aFcir ? [a0.id, z0.id] : [a0.id]).sort(), 'a removed save\'s PDF is removed');
    assert.equal(open(r).fcir, aFcir || carried);
    assert.deepEqual(shown(r), { toggle: aFcir || carried, label: aFcir || carried, active: aFcir || carried });
  }
});

// ══ R3 the revised OFP and the resume by the saved id ═══════════════════════════════════════════════════════════
test('TC-199-178 R3 positive: with two saves of one flight, the revision compares with and is saved to the one open', async () => {
  // P (revision 1.0, PDF A) first in the list, Q (revision 3.0, its PDF) second; the crew opens Q.
  const q3 = pkg('08', '2026-03-08', '122500', '3.0'); TEXT.Q3 = q3;
  DOCS.Q3 = { pages: fk.input(q3).pages.map(p => ({ width: p.width, height: p.height, items: p.items.map(({ str, x, y, w, h, font }) => ({ str, x, y, w, h, font })) })) };
  const r0 = await withSaved('Q3', { note: false });
  const q = r0.app.getFlights()[0];
  const r1 = await withSaved('A', { note: false });
  const p = r1.app.getFlights()[0];
  const s = makeApp({ storageData: { rp_flights: [p, { ...q, id: 'f_invented_q' }] }, idbData: [[p.id, bytesOf('A')], ['f_invented_q', bytesOf('Q3')]] });
  s.gates.hold('text:Q3');   // Q's re-read not landed: the revision reads the old OFP from the stored PDF
  s.app.loadFlight(s.app.getFlights()[1]); await settle();
  const pending = s.app.processRevisedPDF(file(s, 'A2R')); await settle();
  s.gates.release('text:Q3');   // the revision's read of the stored PDF (and Q's re-read) now land
  const res = await pending;
  assert.equal(res.ok, true);
  assert.equal(res.changes.from, '3.0', 'compared with Q\'s own OFP');
  await settle();
  assert.deepEqual(list(s), [{ id: 'f_invented_q', flt: 'TST0001/08', date: '08 MAR 26', block: BLOCK.A2R, note: '', fcir: false, narr: '', pdf: 'A2R' }],
    'saved to Q; P (the same flight, no active record) replaced (R4)');
  assert.equal(JSON.parse(s.sb.localStorage.getItem('rp_resume_view')).flightId, 'f_invented_q');
  await settle();
  assert.equal(open(s).bytes, 'A2R', 'Q\'s re-read writes nothing over the revision');
});
test('TC-199-178 R3 negative: an entry on a flight never saved is saved as a new save; an entry never goes to another flight\'s save', async () => {
  const r = await withSaved('A');
  const a0 = list(r)[0];
  await importPdf(r, 'N');
  const n = list(r)[0];
  note(r, 'INVENTED EDIT ON N'); await settle();
  assert.deepEqual(list(r), [{ ...n, note: 'INVENTED EDIT ON N' }, a0]);
  assert.notEqual(n.id, a0.id);
});

// ══ R4 the date entry ═══════════════════════════════════════════════════════════════════════════════════════════
// A flight saved without an operating date (D57), as a save made before: A's save with its date removed.
async function noDateAndA(o = {}) {
  const r0 = await withSaved('A', { note: false, fcir: o.aFcir });
  const a = r0.app.getFlights()[0];
  const nd = JSON.parse(JSON.stringify(a));
  Object.assign(nd, { id: 'f_invented_nodate', date: '' });
  Object.assign(nd.state, { date: '', blockFuel: BLOCK.A2, userNotes: 'INVENTED NO-DATE NOTE', fcirAsap: !!o.ndFcir, fcirNarrative: o.ndFcir ? 'INVENTED OWN LINE' : '' });
  const s = makeApp({ storageData: { rp_flights: [a, nd] }, idbData: [[a.id, bytesOf('A')], [nd.id, bytesOf('A2')]] });
  return { s, a, nd };
}
test('TC-199-179 R4 positive: the date entry makes the open flight the same as another save: one left, the open one, with its own PDF; the other\'s record carried', async () => {
  for (const aFcir of [false, true]) {
    const { s, a, nd } = await noDateAndA({ aFcir });
    s.app.loadFlight(s.app.getFlights()[1]); await settle();
    enterDate(s, '08 03 2026'); await settle();
    assert.deepEqual(list(s), [{ id: nd.id, flt: 'TST0001/08', date: '08 MAR 26', block: BLOCK.A2, note: 'INVENTED NO-DATE NOTE', fcir: aFcir, narr: aFcir ? NARR : '', pdf: 'A2' }]);
    assert.deepEqual(stored(s), [nd.id], 'the removed save\'s PDF is removed; the open one\'s kept');
    assert.deepEqual(shown(s), { toggle: aFcir, label: aFcir, active: aFcir });
    assert.equal(a.id !== nd.id, true);
  }
});
test('TC-199-179 R4 negative: nothing deleted at start; a save with an active record not carried (the open one has its own) stays; another date merges nothing', async () => {
  const { s, a, nd } = await noDateAndA({ aFcir: true, ndFcir: true });
  assert.equal(list(s).length, 2, 'nothing deleted at start');
  s.app.loadFlight(s.app.getFlights()[1]); await settle();
  enterDate(s, '08 03 2026'); await settle();
  assert.deepEqual(rows(s), [{ flt: 'TST0001/08', date: '08 MAR 26', block: BLOCK.A, note: '', fcir: true, narr: NARR, pdf: 'A' },
    { flt: 'TST0001/08', date: '08 MAR 26', block: BLOCK.A2, note: 'INVENTED NO-DATE NOTE', fcir: true, narr: 'INVENTED OWN LINE', pdf: 'A2' }]);
  assert.equal(open(s).narr, 'INVENTED OWN LINE');
  const t = (await noDateAndA()).s;
  t.app.loadFlight(t.app.getFlights()[1]); await settle();
  enterDate(t, '08 04 2026'); await settle();
  assert.deepEqual(rows(t).map(x => x.date), ['08 MAR 26', '08 APR 26'], 'another departure: both kept');
  assert.equal(t.app.getFlights()[1].id, 'f_invented_nodate', 'the date saved to the open flight\'s save');
  // Add New Flight over two saves (P none, Q active, R none): Q's place and id, Q's record; P and R removed.
  const r = await withSaved('A', { note: false });
  const p = r.app.getFlights()[0], Q = JSON.parse(JSON.stringify(p)), R = JSON.parse(JSON.stringify(p));
  Object.assign(Q, { id: 'f_invented_q' }); Object.assign(Q.state, { fcirAsap: true, fcirNarrative: NARR });
  Object.assign(R, { id: 'f_invented_r' });
  const u = makeApp({ storageData: { rp_flights: [p, Q, R] }, idbData: [[p.id, bytesOf('A')], [Q.id, bytesOf('A')], [R.id, bytesOf('A')]] });
  await importPdf(u, 'A2'); await settle();
  assert.deepEqual(list(u), [{ id: 'f_invented_q', flt: 'TST0001/08', date: '09 MAR 26', block: BLOCK.A2, note: '', fcir: true, narr: NARR, pdf: 'A2' }]);
  assert.deepEqual(stored(u), ['f_invented_q']);
  assert.equal(a.id !== nd.id, true);
});

// ══ R5 nothing is lost when something fails ═════════════════════════════════════════════════════════════════════
test('TC-199-180 R5 negative: storage full, a refused package, an unreadable file or an overtaken import: the saves and their PDFs as they were', async () => {
  const r = await withSaved('A', { fcir: true });
  const before = list(r);
  r.full.on = true;
  await importPdf(r, 'A2'); await settle();
  assert.deepEqual(list(r), before, 'storage full: the save unchanged');
  assert.deepEqual(stored(r), [before[0].id]);
  assert.equal(pkgOf(r.idb.store.get(before[0].id)), 'A', 'its PDF unchanged');
  assert.ok(r.toasts.includes('err Flight not saved \u2013 storage full'), 'today\'s message');
  await paste(r, 'A2'); await settle();
  assert.deepEqual(list(r), before, 'pasted text, storage full: the PDF is not removed');
  assert.equal(pkgOf(r.idb.store.get(before[0].id)), 'A');
  r.full.on = false; back(r);
  await importPdf(r, 'MIX'); await settle();
  assert.deepEqual(list(r), before, 'refused (D89)');
  const bad = { name: 'x.pdf', arrayBuffer: async () => { throw new Error('synthetic unreadable file'); } };
  await r.app.processPDF(bad); await settle();
  assert.deepEqual(list(r), before, 'unreadable');
  r.gates.hold('text:A2');
  const p = r.app.processPDF(file(r, 'A2')); await settle();
  r.app.loadFlight(r.app.getFlights()[0]);   // overtaken by a flight tap
  r.gates.release('text:A2'); await settle(); r.fire(); await settle(); await p;
  assert.deepEqual(list(r), before, 'overtaken');
  assert.equal(pkgOf(r.idb.store.get(before[0].id)), 'A');
});
test('TC-199-180 R5 positive: once storage has room, the next save of that OFP replaces the save as the import would have', async () => {
  const r = await withSaved('A');
  const a0 = list(r)[0];
  r.full.on = true;
  await paste(r, 'A2'); await settle();
  r.full.on = false;
  note(r, 'INVENTED EDIT'); await settle();
  assert.deepEqual(list(r), [{ ...a0, date: '09 MAR 26', block: BLOCK.A2, note: 'INVENTED EDIT', pdf: null }]);
  assert.deepEqual(stored(r), []);
});

// ══ Trap 1: an edit while the stored PDF is loading ═════════════════════════════════════════════════════════════
test('TC-199-181 trap 1 negative: an entry made while the stored PDF is still loading does not remove it', async () => {
  const r = await withSaved('A');
  const a0 = list(r)[0];
  r.gates.hold('idb:A');
  r.app.loadFlight(r.app.getFlights()[0]); await settle();
  assert.equal(open(r).bytes, null, 'no PDF in memory yet');
  note(r, 'INVENTED EDIT WHILE LOADING'); await settle();
  r.gates.release('idb:A'); await settle();
  assert.deepEqual(list(r), [{ ...a0, note: 'INVENTED EDIT WHILE LOADING', pdf: 'A' }]);
  assert.equal(open(r).bytes, 'A', 'the restore then lands');
});
test('TC-199-181 trap 1 positive: only an import without a PDF removes it', async () => {
  const r = await withSaved('A');
  r.gates.hold('idb:A');
  r.app.loadFlight(r.app.getFlights()[0]); await settle();
  back(r);
  await paste(r, 'A2');
  r.gates.release('idb:A'); await settle();
  assert.equal(list(r)[0].pdf, null);
  assert.equal(open(r).bytes, null, 'the old restore writes nothing (_loadSeq)');
});

// ══ Trap 2: an older write or restore that ends late ════════════════════════════════════════════════════════════
test('TC-199-182 trap 2 negative: an older PDF write that ends late does not come back over the removal or the new PDF', async () => {
  for (const how of ['paste', 'pdf']) {
    const r = await withSaved('A');
    r.app.loadFlight(r.app.getFlights()[0]); await settle();
    assert.equal(open(r).bytes, 'A');
    r.gates.hold('put:A');
    note(r, 'INVENTED EDIT'); await settle();   // its write of A's PDF is held
    back(r);
    await (how === 'paste' ? paste(r, 'A2') : importPdf(r, 'A2'));
    r.gates.release('put:A'); await settle();
    assert.deepEqual(list(r).map(x => x.pdf), [how === 'paste' ? null : 'A2'], how);
    assert.equal(list(r).length, 1);
  }
  // Reopened at once while the removal still waits on that write: the old PDF is not restored.
  const r = await withSaved('A');
  r.app.loadFlight(r.app.getFlights()[0]); await settle();
  r.gates.hold('put:A');
  note(r, 'INVENTED EDIT'); await settle();
  back(r);
  await paste(r, 'A2'); back(r);
  r.app.loadFlight(r.app.getFlights()[0]); await settle();
  r.gates.release('put:A'); await settle();
  assert.equal(open(r).bytes, null, 'reopened: no PDF');
  assert.equal(r.run('pdfRawText'), '', 'no old OFP text');
  assert.equal(list(r)[0].pdf, null);
});
test('TC-199-182 trap 2 negative (F-190): a PDF write or read the browser aborts without an error event holds up no later read or write', async () => {
  const r = await withSaved('A');
  await withSaved('N', { r });
  const [n0, a0] = list(r);
  r.app.loadFlight(r.app.getFlights()[1]); await settle();
  assert.equal(open(r).bytes, 'A');
  r.idb.abort.add('put:A');   // storage full at commit: the write of A's PDF aborts
  note(r, 'INVENTED EDIT'); await settle();
  back(r); r.app.loadFlight(r.app.getFlights()[0]); await settle();
  assert.equal(open(r).bytes, 'N', 'another flight opened after it: its stored PDF');
  assert.equal(r.run('pdfRawText').includes('TST0001/09'), true, 'and its OFP text re-read');
  back(r);
  await importPdf(r, 'A2'); await settle();
  assert.deepEqual(list(r).map(x => [x.id, x.pdf]), [[n0.id, 'N'], [a0.id, 'A2']], 'the next write is stored');
  r.idb.abort.add('get:N');   // a read aborted: the flight opens without its PDF, and the queue goes on
  back(r); r.app.loadFlight(r.app.getFlights()[0]); await settle();
  assert.equal(open(r).bytes, null);
  back(r); r.app.loadFlight(r.app.getFlights()[1]); await settle();
  assert.equal(open(r).bytes, 'A2', 'the next read');
});
test('TC-199-182 trap 2 positive: an older restore that ends late writes nothing; a write not overtaken stores its PDF', async () => {
  const r = await withSaved('A');
  r.gates.hold('idb:A');
  r.app.loadFlight(r.app.getFlights()[0]); await settle();
  back(r);
  await importPdf(r, 'A2');
  r.gates.release('idb:A'); await settle();
  assert.equal(open(r).bytes, 'A2');
  assert.equal(list(r)[0].pdf, 'A2');
  r.gates.hold('put:A2');
  note(r, 'INVENTED EDIT'); await settle();
  r.gates.release('put:A2'); await settle();
  assert.equal(list(r)[0].pdf, 'A2');
  // F-190 positive: a normal write as before, and the next read after it.
  await withSaved('N', { r });
  assert.deepEqual(list(r).map(x => x.pdf), ['N', 'A2']);
  r.app.loadFlight(r.app.getFlights()[1]); await settle();
  assert.equal(open(r).bytes, 'A2');
});

// ══ Trap 6: "reopen the last flight" ════════════════════════════════════════════════════════════════════════════
test('TC-199-183 trap 6 positive: reopen the last flight still finds the flight after it was replaced (Add New Flight, revised OFP)', async () => {
  const r = await withSaved('A');
  const a0 = list(r)[0];
  r.app.loadFlight(r.app.getFlights()[0]); await settle();
  r.run('switchFlightTab("airports")');
  r.run('_navStack.push("screen-import")');   // the iPad share sheet or a drop: no Back to the list
  await importPdf(r, 'A2'); await settle();
  const t = reload(r); await settle();
  assert.equal(open(t).id, a0.id, 'reopened');
  assert.equal(open(t).block, BLOCK.A2, 'with the new OFP');
  assert.equal(open(t).bytes, 'A2');
  const res = await revise(t, 'A2R'); assert.equal(res.ok, true); await settle();
  const u = reload(t); await settle();
  assert.equal(open(u).id, a0.id);
  assert.equal(open(u).bytes, 'A2R');
});
test('TC-199-183 trap 6 negative: not after it was deleted, nor after the date entry removed it as the same flight', async () => {
  const r = await withSaved('A');
  r.app.loadFlight(r.app.getFlights()[0]); await settle();
  r.run('switchFlightTab("airports")');
  const kept = r.sb.localStorage.getItem('rp_resume_view');
  r.run('_fcirActive = false'); r.app.deleteFlight(r.app.getFlights()[0].id); await settle();
  r.sb.localStorage.setItem('rp_resume_view', kept);
  const t = reload(r); await settle();
  assert.equal(open(t).id, null, 'not reopened');
  assert.equal(t.run('S.fltNum'), '');
  // A's save removed by the date entry of the same flight (R4); the resume key still naming A.
  const { s, a } = await noDateAndA();
  s.sb.localStorage.setItem('rp_resume_view', JSON.stringify({ flightId: a.id, screen: 'screen-flight', tab: 'note', phase: 'preflight', scrollY: 0 }));
  s.app.loadFlight(s.app.getFlights()[1]); await settle();
  enterDate(s, '08 03 2026'); await settle();
  s.sb.localStorage.setItem('rp_resume_view', JSON.stringify({ flightId: a.id, screen: 'screen-flight', tab: 'note', phase: 'preflight', scrollY: 0 }));
  const u = reload(s); await settle();
  assert.equal(open(u).id, null);
});

// ══ Trap 7: an unrecognised PDF; a flight never saved ═══════════════════════════════════════════════════════════
test('TC-199-184 trap 7: an unrecognised PDF gives an empty, unsaved flight and changes no save; a flight never saved saves as a new one', async () => {
  const r = await withSaved('A');
  const before = list(r);
  await importPdf(r, 'JUNK'); await settle();
  assert.equal(r.run('_navStack[_navStack.length - 1]'), 'screen-flight', 'opens (F-18)');
  assert.deepEqual(open(r), { id: null, flt: '', date: '', block: '', note: '', park: '', fcir: false, narr: '', active: false, bytes: 'JUNK' });
  note(r, 'INVENTED EDIT ON EMPTY'); await settle();
  assert.deepEqual(list(r), before, 'no save: no Flight ID, no date (as on main)');
  enterDate(r, '08 03 2026'); await settle();
  const [x, a] = list(r);
  assert.deepEqual(a, before[0], 'A unchanged: another Flight ID');
  assert.deepEqual({ flt: x.flt, date: x.date, pdf: x.pdf }, { flt: '', date: '08 MAR 26', pdf: 'JUNK' }, 'a new save');
  assert.notEqual(x.id, a.id);
  // A second unrecognised PDF given the same date: no Flight ID, so not the same flight; both kept.
  back(r);
  await importPdf(r, 'JUNK'); await settle();
  enterDate(r, '08 03 2026'); await settle();
  assert.equal(list(r).length, 3, 'no save without a Flight ID is merged');
  assert.deepEqual(list(r).slice(1), [x, a]);
  back(r);
  await paste(r, 'N');
  assert.equal(list(r).length, 4, 'a flight never saved: a new save');
});

// ══ Trap 8: flights saved by the app as it is today ═════════════════════════════════════════════════════════════
test('TC-199-185 trap 8: flights saved as today open and save normally (their id, data and PDF); an entry on one leaves the other unchanged', async () => {
  const r0 = await withSaved('A', { fcir: true });
  await withSaved('N', { r: r0 });
  const saves = JSON.parse(r0.sb.localStorage.getItem('rp_flights'));
  saves.forEach(f => assert.deepEqual(Object.keys(f), ['id', 'fltNum', 'date', 'at', 'state', 'aptData', 'timeline'], 'the save\'s shape is unchanged'));
  const s = makeApp({ storageData: { rp_flights: saves }, idbData: [...r0.idb.store.entries()] });
  const before = list(s);
  s.app.loadFlight(s.app.getFlights()[1]); await settle();
  assert.deepEqual(open(s), { id: before[1].id, flt: 'TST0001/08', date: '08 MAR 26', block: BLOCK.A, note: NOTE, park: '', fcir: true, narr: NARR, active: true, bytes: 'A' });
  note(s, 'INVENTED LATER EDIT'); await settle();
  assert.deepEqual(list(s), [before[0], { ...before[1], note: 'INVENTED LATER EDIT' }]);
});

// ══ Acceptance 2: a second import equals a fresh import of the new OFP, the FCIR/ASAP record aside ══════════════
test('TC-199-186 a second import of the same flight equals a fresh import of the new OFP, except the FCIR/ASAP record (PDF and pasted text)', async () => {
  for (const how of ['pdf', 'paste']) {
    const fresh = makeApp();
    await (how === 'pdf' ? importPdf(fresh, 'A2') : paste(fresh, 'A2')); await settle();
    const r = await withSaved('A', { fcir: true, park: true });
    r.app.loadFlight(r.app.getFlights()[0]); await settle();
    r.app.S.oeiSelectedRwy = 'INVENTED'; r.app.S.crewVerified = true; r.app.S.enrouteScratch = 'INVENTED'; r.app.saveFlight();
    back(r);
    await (how === 'pdf' ? importPdf(r, 'A2') : paste(r, 'A2')); await settle();
    assert.equal(list(r).length, 1);
    assert.deepEqual(full(r.app.getFlights()[0]), full(fresh.app.getFlights()[0]), how + ': the save in full');
    assert.equal(list(r)[0].pdf, list(fresh)[0].pdf, how + ': the stored PDF');
    assert.deepEqual({ fcir: list(r)[0].fcir, narr: list(r)[0].narr }, { fcir: true, narr: NARR });
  }
});

// ══ Acceptance 2 on the packages; R1 on the 56 packages ═════════════════════════════════════════════════════════
// The packages in pairs that are the same flight, found from the app snapshots (no label, number or code written here).
function fixtureSet() {
  const dir = requireFixtures();
  const m = readManifest(dir);
  const all = m.fixtures.map(fx => {
    const s = JSON.parse(fs.readFileSync(path.join(dir, 'snapshots-app', fx.id + '.json'), 'utf8'));
    return { fx, fltNum: s.state.fltNum, date: s.state.date };
  });
  return { dir, all };
}
async function importFixture(r, fx, dir, tag) {
  const items = JSON.parse(fs.readFileSync(path.join(dir, fx.files.items), 'utf8'));
  DOCS['FX' + tag] = { pages: items.pages };
  await importPdf(r, 'FX' + tag);
}
test('TC-199-187 the same flight in two packages (both pairs, one in both formats): the second import equals a fresh import of it, except the FCIR/ASAP record', async () => {
  const { dir, all } = fixtureSet();
  const byKey = new Map();
  const r1 = makeApp();
  all.forEach(x => { const k = r1.run(`_flightKey(${JSON.stringify(x.fltNum)}, ${JSON.stringify(x.date)})`); byKey.set(k, [...(byKey.get(k) || []), x]); });
  const pairs = [...byKey.values()].filter(v => v.length > 1);
  assert.equal(pairs.length, 2, 'two pairs of packages are the same flight');
  for (const [k, [first, second]] of pairs.entries()) {
    const fresh = makeApp();
    await importFixture(fresh, second.fx, dir, k + 'b'); await settle();
    const r = makeApp();
    await importFixture(r, first.fx, dir, k + 'a');
    note(r, NOTE); fcirOn(r, NARR); park(r, PARK); await settle(); back(r);
    const id = list(r)[0].id;
    await importFixture(r, second.fx, dir, k + 'b'); await settle();
    assert.equal(list(r).length, 1, `pair ${k + 1}: one row`);
    assert.equal(list(r)[0].id, id, `pair ${k + 1}: the earlier save's id`);
    assert.equal(list(r)[0].pdf, 'FX' + k + 'b', `pair ${k + 1}: the second package's PDF`);
    assert.deepEqual(full(r.app.getFlights()[0]), full(fresh.app.getFlights()[0]), `pair ${k + 1}: the save in full`);
    assert.deepEqual({ fcir: list(r)[0].fcir, narr: list(r)[0].narr, note: list(r)[0].note }, { fcir: true, narr: NARR, note: '' });
  }
});
test('TC-199-188 R1 on the 56 packages: every departure is read, 0 to 7 days before the operating date; only the two pairs share one', () => {
  const { all } = fixtureSet();
  const r = makeApp(), count = {};
  assert.equal(all.length, 56);
  const keys = all.map(x => {
    const dep = r.run(`_flightDeparture(${JSON.stringify(x.fltNum)}, ${JSON.stringify(x.date)})`);
    assert.ok(dep, 'a departure for every package');
    const op = r.run(`new Date(Date.UTC(2000 + +${JSON.stringify(x.date)}.slice(7), _FLT_MON[${JSON.stringify(x.date)}.slice(3, 6)], +${JSON.stringify(x.date)}.slice(0, 2)))`);
    const days = Math.round((new Date(op) - new Date(dep + 'T00:00:00Z')) / 864e5);
    assert.ok(days >= 0 && days <= 7, 'the operating date is 0 to 7 days after the departure');
    count[days] = (count[days] || 0) + 1;
    return r.run(`_flightKey(${JSON.stringify(x.fltNum)}, ${JSON.stringify(x.date)})`);
  });
  assert.deepEqual(count, { 0: 40, 1: 12, 2: 1, 3: 1, 4: 1, 7: 1 }, 'as counted for the brief');
  const shared = keys.filter((k, i) => keys.indexOf(k) !== i).length;
  assert.equal(shared, 2, 'two packages share a departure with an earlier one: the two pairs');
  const byDate = all.map(x => x.fltNum + '|' + x.date);
  assert.equal(byDate.filter((k, i) => byDate.indexOf(k) !== i).length, 2, 'the same two pairs as by Flight ID and date');
});

// ══ Acceptance 3: no place finds the open flight by Flight ID and date ══════════════════════════════════════════
test('TC-199-189 no place left that finds the open flight by Flight ID and date; the five places go by the saved id', () => {
  const dir = path.join(__dirname, '..', '..', 'src');
  const files = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]);
  const src = files(dir).filter(f => /\.(html|js)$/.test(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n');
  assert.doesNotMatch(src, /f(?:lights\[\w+\]|)\.fltNum\s*===\s*S\.fltNum/, 'no save found by the open Flight ID');
  assert.doesNotMatch(src, /\.date\s*===\s*(?:S\.date|oldDate)/, 'no save found by the open date');
  const fn = name => src.slice(src.indexOf('function ' + name + '('), src.indexOf('\n}', src.indexOf('function ' + name + '(')));
  assert.match(fn('saveFlight'), /f\.id === _openFlightId/);
  assert.match(fn('_saveResumeView'), /f\.id === _openFlightId/);
  assert.match(fn('processRevisedPDF'), /_pdfDb\.get\(_openFlightId\)/);
  assert.match(fn('_ofpRevise'), /const openSaved = _openFlightId/);
  assert.doesNotMatch(fn('_d57Set'), /getFlights|putFlights/, 'the date entry leaves the save to saveFlight()');
});
