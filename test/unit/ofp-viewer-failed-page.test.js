'use strict';
// DEF-TBD-1a-2 (Sprint 1v PR-2): one page of the OFP that cannot be drawn no longer stops the viewer. The page
// keeps its place and holds one line, "Page N could not be displayed.", in the style of the PDF render error
// (Exec, 4 Dec: wording A; a page that drew only in part is replaced). Every later page is still drawn, and a
// waiting bookmark tap still fires. O-TBD-1v-5: the pdf.js document of a superseded render is destroyed, once;
// the owning render's never. A superseded render's failure writes nothing and requests no page.
//
// No browser: the app's own loadOFPPanel / clearOFPPanel / push run in the harness against a small fake DOM
// that logs every write to the viewer, and a fake pdf.js whose documents, outlines, pages and render tasks are
// released, failed or held by the test. Its destroy() behaves as pdf.js 3.11.174 does: a document still
// loading rejects ("Loading aborted"), every pending or later page, outline or destination request rejects
// ("Transport destroyed"), and a render task in progress is cancelled (rejects).
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { loadApp } = require('../harness');

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };
const defer = () => {
  let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; });
  const d = { promise, settled: false };
  d.resolve = v => { d.settled = true; resolve(v); };
  d.reject = e => { d.settled = true; reject(e); };
  promise.catch(() => {});   // a deferred the app never asked for (a page not requested) is not an app rejection
  return d;
};

// Two flights. The fake pdf.js tells them apart by the length of the bytes it is given.
// A: 4 pages, bookmark CHARTS -> page 3. B: 3 pages, bookmark TLR -> page 2.
const FLIGHTS = {
  A: { bytes: 8,  total: 4, outline: [{ title: 'ROOT A', items: [{ title: 'Charts', dest: [{ i: 2 }] }] }], label: 'CHARTS' },
  B: { bytes: 16, total: 3, outline: [{ title: 'ROOT B', items: [{ title: 'TLR', dest: [{ i: 1 }] }] }], label: 'TLR' },
};
const flightOf = n => Object.keys(FLIGHTS).find(k => FLIGHTS[k].bytes === n);
const MSG = n => `Page ${n} could not be displayed.`;
const MSG_CSS = 'color:var(--sys-red);padding:var(--sp4)';
const WRAP_CSS = 'position:relative;margin:0 auto 16px;max-width:100%';

// ── Fake DOM: a stacked layout (pill row 47 px, drawn page 1000 px + 16 px margin, message line 40 px + 16 px) ──
function heightOf(el) {
  if (el.className === 'pb-bookmark-pills') return 47;
  if (el.attrs['data-page']) {
    const c = el.children[0];
    return (c && c.tag === 'canvas' ? c.height : c ? 40 : 0) + 16;
  }
  return 0;
}
function makeEl(tag, log, fail) {
  const el = {
    tag, children: [], parent: null, attrs: {}, listeners: {}, style: {}, className: '', _text: '',
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    appendChild(c) { if (this.log) this.log.push(['append', c]); c.parent = this; this.children.push(c); return c; },
    removeChild(c) { if (this.log) this.log.push(['remove', c]); const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; return c; },
    insertBefore(c, ref) {
      if (this.log) this.log.push(['insert', c]);
      c.parent = this; const i = ref ? this.children.indexOf(ref) : -1;
      if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c;
    },
    addEventListener(t, fn) { this.listeners[t] = fn; },
    // the canvas of page N of flight F: as the test asks, a context, none (out of canvas memory) or a throw
    getContext() {
      const w = this.parent, mode = w && fail.ctx && fail.ctx[w.attrs['data-page']];
      if (mode === 'null') return null;
      if (mode === 'throw') throw new Error('spy: getContext throws');
      return { canvas: this, drawn: 0 };
    },
    get textContent() { return this._text; },
    set textContent(v) { if (this.log) this.log.push(['text', String(v)]); this._text = String(v); },
    get firstChild() { return this.children[0] || null; },
    get offsetHeight() { return heightOf(this); },
    set innerHTML(v) { if (this.log) this.log.push(['html', String(v)]); this.children.forEach(c => { c.parent = null; }); this.children = []; this.html = String(v); },
    get innerHTML() { return this.html || ''; },
    querySelectorAll(sel) { return sel === 'button' ? this.children.filter(c => c.tag === 'button') : []; },
    querySelector(sel) {
      const m = /^\[data-page="(\d+)"\]$/.exec(sel);
      const hit = c => (sel === 'canvas' ? c.tag === 'canvas' : sel === '.pb-bookmark-pills' ? c.className === 'pb-bookmark-pills' : !!m && c.attrs['data-page'] === m[1]);
      const walk = n => { for (const c of n.children) { if (hit(c)) return c; const d = walk(c); if (d) return d; } return null; };
      return walk(this);
    },
    getBoundingClientRect() {
      const p = this.parent; if (!p) return { top: 0 };
      let y = 0; for (const c of p.children) { if (c === this) break; y += heightOf(c); }
      return { top: y - (p.scrollTop || 0) };
    },
  };
  if (log) el.log = log;
  return el;
}

let unhandled = 0;
process.on('unhandledRejection', () => { unhandled++; });

// fail: per flight, which page fails and how:
//   getPage[n]   'reject'   getPage(n) rejects (a damaged page in the PDF)
//   ctx[n]       'null' | 'throw'   the page's canvas gives no context / throws (a throw inside the page callback)
//   render[n]    'first' | 'partway' | 'hold'   the render task rejects at once / after part of the page is drawn /
//                is held for the test to settle (r.doc(F).renders[n])
async function rig(fail = {}) {
  const app = loadApp(), sb = app.sandbox;
  const writes = [];
  const container = makeEl('div', writes), counter = makeEl('div', writes);
  container.scrollTop = 0; container.clientWidth = 800; container.clientHeight = 600;
  Object.defineProperty(container, 'scrollHeight', { get() { return this.children.reduce((s, k) => s + heightOf(k), 0); } });
  container.scrollTo = function (o) { writes.push(['scroll', o.top]); this.scrollTop = o.top; };
  let current = null;   // the flight whose document is asked for now (getContext reads its failure plan)
  const realDoc = sb.document;
  sb.document = new Proxy(realDoc, { get(t, p) {
    if (p === 'getElementById') return id => (id === 'ofpViewerContainer' ? container : id === 'ofpPageCounter' ? counter : t.getElementById(id));
    if (p === 'createElement') return tag => makeEl(tag, null, (fail[current] || {}));
    return t[p];
  } });
  const hold = { doc: false, destroyRejects: false };
  sb.requestAnimationFrame = fn => { fn(); return 0; };
  sb.loadPdfJs = () => Promise.resolve();
  const docs = [];
  sb.pdfjsLib = { getDocument({ data }) {
    const k = flightOf(data.byteLength), F = FLIGHTS[k], plan = fail[k] || {};
    current = k;
    const d = { flight: k, open: defer(), outline: defer(), pages: {}, renders: {}, getPage: [], destroyed: 0, dead: false, drawn: {} };
    for (let n = 1; n <= F.total; n++) d.pages[n] = defer();
    const gone = () => Promise.reject(new Error('Transport destroyed'));
    const pageObj = n => ({
      getViewport: ({ scale }) => ({ width: 100 * scale, height: 125 * scale }),
      render({ canvasContext }) {
        // like pdf.js 3.11.174 given no context: it has already asked the worker for the page's drawing
        // instructions, then fails reading canvasContext.canvas; when the instructions arrive, its own code
        // fails again and nothing handles that ("renderTasks is not iterable").
        if (!canvasContext) setImmediate(() => { Promise.reject(new TypeError('intentState.renderTasks is not iterable')); });
        const canvas = canvasContext.canvas;
        const r = d.renders[n] = defer(), mode = (plan.render || {})[n];
        if (mode === 'first') r.reject(new Error('spy: drawing fails'));
        else if (mode === 'partway') { canvas.drawnPart = true; r.reject(new Error('spy: drawing fails partway')); }
        else if (mode !== 'hold') { canvas.drawn = true; r.resolve(); }
        return { promise: r.promise };
      },
    });
    d.pdf = { numPages: F.total,
      getOutline: () => (d.dead ? gone() : d.outline.promise),
      getPageIndex: ref => (d.dead ? gone() : Promise.resolve(ref.i)),
      getDestination: () => (d.dead ? gone() : Promise.resolve(null)),
      getPage: n => {
        d.getPage.push(n);
        if (d.dead) return gone();
        return d.pages[n].promise.then(() => {
          if ((plan.getPage || {})[n] === 'reject') throw new Error('Page dictionary kid reference points to wrong type of object');
          return pageObj(n);
        });
      } };
    if (!hold.doc) d.open.resolve(d.pdf);
    docs.push(d);
    return {
      promise: d.open.promise,
      destroy() {
        d.destroyed++; d.dead = true;
        if (!d.open.settled) d.open.reject(new Error('Loading aborted'));
        if (!d.outline.settled) d.outline.reject(new Error('Transport destroyed'));
        Object.values(d.pages).forEach(p => { if (!p.settled) p.reject(new Error('Transport destroyed')); });
        Object.values(d.renders).forEach(r => { if (!r.settled) r.reject(new Error('Rendering cancelled')); });
        // pdf.js's destroy() is async: it rejects when the worker cannot be told to terminate
        return hold.destroyRejects ? Promise.reject(new Error('Worker was destroyed')) : Promise.resolve();
      },
    };
  } };

  const set = flight => { vm.runInContext(`pdfArrayBuffer = ${flight ? `new ArrayBuffer(${FLIGHTS[flight].bytes})` : 'null'}; pdfRawText = '';`, sb); };
  const r = {
    app, sb, container, counter, writes, docs, hold,
    set,
    open: async () => { app.loadOFPPanel(); await flush(); },
    switchTo: async flight => { set(flight); app.clearOFPPanel(); app.loadOFPPanel(); await flush(); },
    doc: (flight, i = 0) => docs.filter(d => d.flight === flight)[i],
    page: async (d, n) => { d.pages[n].resolve(); await flush(); },
    finish: async d => {
      d.open.resolve(d.pdf); await flush();
      d.outline.resolve(FLIGHTS[d.flight].outline); await flush();
      for (let n = 1; n <= FLIGHTS[d.flight].total; n++) { d.pages[n].resolve(); await flush(); }
    },
    mark: () => writes.length,
    since: m => writes.slice(m),
    scrolls: () => writes.filter(w => w[0] === 'scroll').map(w => w[1]),
    rows: () => container.children.filter(c => c.className === 'pb-bookmark-pills'),
    // the viewer's pages, in order: 'n / N' for a drawn page (canvas and label), 'MSG n' for a message
    view: () => container.children.filter(c => c.attrs['data-page']).map(viewOf),
    tap: () => r.rows()[0].children[0].listeners.click(),
  };
  return r;
}

// One page wrapper, described: a drawn page is exactly a canvas and its "n / N" label; a failed page is exactly
// one message element. Anything else (both, a stray canvas or label, extra text) is shown as it is.
function viewOf(w) {
  const n = w.attrs['data-page'], k = w.children.map(c => c.tag + (c.className ? '.' + c.className : ''));
  assert.equal(w.style.cssText, WRAP_CSS, `page ${n}: the wrapper is the page's own, unchanged`);
  if (k.join() === 'canvas,div' && w.children[1].className === '') return w.children[1].textContent;
  if (k.join() === 'div.ofp-raw') {
    const m = w.children[0];
    assert.equal(m.style.cssText, MSG_CSS, `page ${n}: the message is in the style of the PDF render error`);
    assert.equal(m.children.length, 0);
    return 'MSG ' + m.textContent;
  }
  return 'OTHER ' + n + ': ' + k.join() + ' ' + w.children.map(c => c.textContent).join('|');
}
const pagesOf = (total, failed) => Array.from({ length: total }, (_, i) => (i + 1 === failed ? 'MSG ' + MSG(i + 1) : `${i + 1} / ${total}`));
const describe = w => w.map(([k, v]) => k + ':' + (typeof v === 'string' ? v.slice(0, 40) : v && v.attrs ? (v.className || 'page ' + v.attrs['data-page']) : v));

// The five ways a page can fail (scoping report §2; R4, R6), each as the fake pdf.js / canvas makes it.
const KINDS = {
  'getPage rejects (a damaged page)':           p => ({ getPage: { [p]: 'reject' } }),
  'getContext returns null (canvas memory)':    p => ({ ctx: { [p]: 'null' } }),
  'getContext throws':                          p => ({ ctx: { [p]: 'throw' } }),
  'the render task rejects at its first call':  p => ({ render: { [p]: 'first' } }),
  'the render task rejects partway':            p => ({ render: { [p]: 'partway' } }),
};

// ── T9: each kind of failure, on page 2 of 4 and on the last page ────────────────────────────────────────────
for (const [kind, plan] of Object.entries(KINDS)) {
  for (const failed of [2, 4]) {
    test(`T9 positive / negative: ${kind}, page ${failed} of 4: every other page drawn, the message in its place only`, async () => {
      const u0 = unhandled;
      const r = await rig({ A: plan(failed) });
      r.set('A'); await r.open(); await r.finish(r.doc('A'));
      const a = r.doc('A');
      assert.deepEqual(r.view(), pagesOf(4, failed), 'pages 1..4 in order: the failed one holds only the message, the others their canvas and label');
      assert.deepEqual(a.getPage, [1, 2, 3, 4], 'the chain went on to the last page, each page asked for once');
      assert.equal(r.counter.textContent, '4 pages', 'the page counter is unchanged');
      assert.equal(r.rows().length, 1);
      assert.equal(r.container.children[0].className, 'pb-bookmark-pills');
      for (const w of r.container.children.filter(c => c.attrs['data-page'] && +c.attrs['data-page'] !== failed)) {
        assert.equal(w.children[0].drawn, true, `page ${w.attrs['data-page']} was drawn`);
      }
      assert.equal(a.destroyed, 0, 'the owning render\'s document is not destroyed');
      assert.deepEqual(r.scrolls(), []);
      await flush();
      assert.equal(unhandled - u0, 0, 'no unhandled rejection');
    });
  }
}

test('T9 negative: no failure: no message anywhere, every page keeps its canvas and label, nothing destroyed', async () => {
  const u0 = unhandled;
  const r = await rig();
  r.set('A'); await r.open(); await r.finish(r.doc('A'));
  assert.deepEqual(r.view(), ['1 / 4', '2 / 4', '3 / 4', '4 / 4']);
  assert.equal(r.counter.textContent, '4 pages');
  assert.ok(!r.writes.some(w => w[1] && w[1].className === 'ofp-raw'));
  assert.equal(r.doc('A').destroyed, 0);
  await flush(); assert.equal(unhandled - u0, 0);
});

test('T9: the failed page\'s place, exactly: its own wrapper (data-page, same style), one red line, its number', async () => {
  for (const [kind, plan] of Object.entries(KINDS)) {
    const r = await rig({ A: plan(3) });
    r.set('A'); await r.open(); await r.finish(r.doc('A'));
    const w = r.container.querySelector('[data-page="3"]');
    assert.equal(w.children.length, 1, kind);
    const m = w.children[0];
    assert.equal(m.tag, 'div', kind);
    assert.equal(m.className, 'ofp-raw', kind);
    assert.equal(m.style.cssText, MSG_CSS, kind);
    assert.equal(m.textContent, 'Page 3 could not be displayed.', kind);
    assert.equal(w.style.cssText, WRAP_CSS, kind);
    // the data-page numbering is the PDF's: 1, 2, 3, 4
    assert.deepEqual(r.container.children.filter(c => c.attrs['data-page']).map(c => c.attrs['data-page']), ['1', '2', '3', '4'], kind);
  }
});

test('T9: a page that drew only in part is replaced: its canvas and label are removed, nothing half drawn stays', async () => {
  const r = await rig({ A: { render: { 2: 'hold' } } });
  r.set('A'); await r.open(); await r.finish(r.doc('A'));
  const w = r.container.querySelector('[data-page="2"]');
  assert.deepEqual(w.children.map(c => c.tag), ['canvas', 'div'], 'page 2 is in the viewer, its drawing still running');
  const canvas = w.children[0];
  canvas.drawnPart = true;                                    // part of the page drawn ...
  r.doc('A').renders[2].reject(new Error('spy: drawing fails partway')); await flush();   // ... then it fails
  assert.equal(canvas.parent, null, 'the partly drawn canvas is no longer in the viewer');
  assert.deepEqual(r.view(), pagesOf(4, 2));
});

// ── T9: bookmark taps around a failed page ───────────────────────────────────────────────────────────────────
test('T9 positive: a waiting tap on a later page fires when that page is drawn, after page 2 failed', async () => {
  const r = await rig({ A: { getPage: { 2: 'reject' } } });
  r.set('A'); await r.open();
  const a = r.doc('A');
  a.outline.resolve(FLIGHTS.A.outline); await flush();
  r.tap();                                                    // CHARTS -> page 3, not drawn yet: the tap waits
  assert.deepEqual(r.scrolls(), []);
  await r.page(a, 1); await r.page(a, 2);                     // page 2 fails
  assert.deepEqual(r.scrolls(), []);
  await r.page(a, 3);
  assert.deepEqual(r.scrolls(), [47 + 1016 + 56 - 47], 'once, to the top of page 3 below the pill row');
  await r.page(a, 4);
  assert.deepEqual(r.view(), pagesOf(4, 2));
});

for (const kind of ['getPage rejects (a damaged page)', 'getContext returns null (canvas memory)', 'the render task rejects at its first call']) {
  test(`T9 positive: a tap whose target is the failed page lands on its message (${kind})`, async () => {
    const r = await rig({ A: KINDS[kind](3) });
    r.set('A'); await r.open();
    const a = r.doc('A');
    a.outline.resolve(FLIGHTS.A.outline); await flush();
    r.tap();                                                  // CHARTS -> page 3, which fails
    await r.page(a, 1); await r.page(a, 2); await r.page(a, 3);
    const w = r.container.querySelector('[data-page="3"]');
    assert.equal(w.children[0].textContent, MSG(3));
    await r.page(a, 4);                                       // (a one-line message is reachable once page 4 adds height)
    assert.deepEqual(r.scrolls(), [47 + 2 * 1016 - 47], 'once, to the top of the message below the pill row');
  });
}

// T10: the chain finishes after a failure, so a waiting tap that needs the end of the chain (the last drawn page
// in a viewer taller than what is left below it; the 400 px case) fires. On main the chain stopped and it never did.
for (const kind of ['getPage rejects (a damaged page)', 'getContext throws', 'the render task rejects at its first call']) {
  test(`T10 positive: the last page fails (${kind}): the chain completes and a waiting tap on page 3 fires`, async () => {
    const r = await rig({ A: KINDS[kind](4) });
    r.container.clientHeight = 1500;                          // the last drawn page cannot reach the pill row until the end
    r.set('A'); await r.open();
    const a = r.doc('A');
    a.outline.resolve(FLIGHTS.A.outline); await flush();
    await r.page(a, 1); await r.page(a, 2);
    r.tap();                                                  // CHARTS -> page 3, not drawn yet
    await r.page(a, 3);
    assert.deepEqual(r.scrolls(), [], 'page 3 drawn, but the viewer cannot scroll that far while pages are still coming');
    await r.page(a, 4);                                       // page 4 fails: the chain has finished
    assert.deepEqual(r.scrolls(), [47 + 2 * 1016 - 47], 'the waiting tap fires once the chain is complete');
    assert.deepEqual(r.view(), pagesOf(4, 4));
  });
}

// ── Superseded renders: their failures write nothing and request nothing ─────────────────────────────────────
test('negative: a superseded render\'s page fails after the switch: no message, no write, no further page', async () => {
  // A's page 2 is requested and pending at the switch. The switch destroys A's document, so pdf.js rejects
  // it ("Transport destroyed"); if it were not destroyed, the damaged page would reject on its own later.
  const u0 = unhandled;
  const r = await rig({ A: { getPage: { 2: 'reject' } } });
  r.set('A'); await r.open();
  const a = r.doc('A');
  await r.page(a, 1);
  assert.deepEqual(a.getPage, [1, 2]);
  await r.switchTo('B'); await r.finish(r.doc('B'));
  const m = r.mark();
  if (!a.pages[2].settled) a.pages[2].resolve();
  await flush();
  assert.deepEqual(describe(r.since(m)), [], 'A wrote nothing');
  assert.ok(!r.writes.some(w => w[1] && w[1].className === 'ofp-raw'), 'no message anywhere');
  assert.deepEqual(a.getPage, [1, 2], 'A requested no further page');
  assert.deepEqual(r.view(), ['1 / 3', '2 / 3', '3 / 3']);
  await flush(); assert.equal(unhandled - u0, 0);
});

test('negative: a superseded render\'s render task fails after the switch: its old page is not touched', async () => {
  const u0 = unhandled;
  const r = await rig({ A: { render: { 1: 'hold' } } });
  r.set('A'); await r.open();
  const a = r.doc('A');
  a.outline.resolve(FLIGHTS.A.outline); await flush();
  await r.page(a, 1);
  const wrap = r.container.querySelector('[data-page="1"]'), kids = wrap.children.slice();
  assert.deepEqual(kids.map(c => c.tag), ['canvas', 'div']);
  await r.switchTo('B');                                      // the switch cancels A's drawing (its render task rejects)
  assert.equal(a.renders[1].settled, true, 'A\'s render task was cancelled by the destroy');
  await r.finish(r.doc('B'));
  assert.deepEqual(wrap.children, kids, 'A\'s page 1 still holds its canvas and label: no message was written into it');
  assert.ok(!r.writes.some(w => w[1] && w[1].className === 'ofp-raw'), 'no message anywhere');
  assert.deepEqual(r.view(), ['1 / 3', '2 / 3', '3 / 3']);
  await flush(); assert.equal(unhandled - u0, 0);
});

test('negative: B whole after A failed a page and was superseded (no message, no page of A)', async () => {
  const u0 = unhandled;
  const r = await rig({ A: { getPage: { 2: 'reject' } } });
  r.set('A'); await r.open(); await r.finish(r.doc('A'));
  assert.deepEqual(r.view(), pagesOf(4, 2));
  await r.switchTo('B'); await r.finish(r.doc('B'));
  assert.deepEqual(r.view(), ['1 / 3', '2 / 3', '3 / 3']);
  assert.equal(r.counter.textContent, '3 pages');
  assert.deepEqual(r.rows().map(row => row.children.map(b => b.textContent)), [['TLR']]);
  assert.equal(r.doc('A').destroyed, 1);
  assert.equal(r.doc('B').destroyed, 0);
  await flush(); assert.equal(unhandled - u0, 0);
});

// ── O-TBD-1v-5: which documents are destroyed, and when ─────────────────────────────────────────────────────
test('destroy: a switch while A\'s document is still loading destroys it once; B\'s never', async () => {
  const u0 = unhandled;
  const r = await rig();
  r.hold.doc = true;
  r.set('A'); await r.open();
  r.hold.doc = false;
  await r.switchTo('B'); await r.finish(r.doc('B'));
  const a = r.doc('A');
  assert.equal(a.destroyed, 1);
  assert.equal(a.open.settled, true, 'A\'s loading was aborted');
  assert.equal(r.doc('B').destroyed, 0);
  assert.deepEqual(a.getPage, []);
  assert.deepEqual(r.view(), ['1 / 3', '2 / 3', '3 / 3']);
  await flush(); assert.equal(unhandled - u0, 0);
});

test('destroy: a switch mid-chain destroys A once; A requests no further page; B\'s never', async () => {
  const u0 = unhandled;
  const r = await rig();
  r.set('A'); await r.open();
  const a = r.doc('A');
  a.outline.resolve(FLIGHTS.A.outline); await flush();
  await r.page(a, 1); await r.page(a, 2);
  await r.switchTo('B'); await r.finish(r.doc('B'));
  assert.equal(a.destroyed, 1);
  assert.deepEqual(a.getPage, [1, 2, 3]);
  assert.equal(r.doc('B').destroyed, 0);
  assert.deepEqual(r.view(), ['1 / 3', '2 / 3', '3 / 3']);
  assert.equal(r.counter.textContent, '3 pages');
  await flush(); assert.equal(unhandled - u0, 0);
});

test('destroy: a finished render\'s document is destroyed when the viewer is wiped, once, whatever wipes it next', async () => {
  const r = await rig();
  r.set('A'); await r.open(); await r.finish(r.doc('A'));
  assert.equal(r.doc('A').destroyed, 0, 'finished and still shown: kept');
  r.app.clearOFPPanel(); await flush();                       // opening another flight wipes the viewer
  assert.equal(r.doc('A').destroyed, 1);
  r.app.push('screen-flight'); await flush();                 // ... and then pushes the flight screen
  r.set('B'); r.app.loadOFPPanel(); await flush();            // ... and B's OFP tab starts a render
  await r.finish(r.doc('B'));
  assert.equal(r.doc('A').destroyed, 1, 'A destroyed once, not again at the next wipe or render');
  assert.equal(r.doc('B').destroyed, 0);
  r.app.push('screen-flight'); r.app.clearOFPPanel(); await flush();
  assert.equal(r.doc('A').destroyed, 1);
  assert.equal(r.doc('B').destroyed, 1, 'B destroyed once when it in turn was wiped');
});

for (const [name, wipe] of Object.entries({ 'clearOFPPanel()': r => r.app.clearOFPPanel(), "push('screen-flight')": r => r.app.push('screen-flight') })) {
  test(`destroy: ${name} alone, after the chain finished, destroys the document once`, async () => {
    const r = await rig();
    r.set('A'); await r.open(); await r.finish(r.doc('A'));
    wipe(r); await flush();
    assert.equal(r.doc('A').destroyed, 1);
    wipe(r); await flush();
    assert.equal(r.doc('A').destroyed, 1);
  });
}

test('destroy: OFP, Note, OFP of the same flight before the first page: the older document destroyed, the newer kept', async () => {
  const u0 = unhandled;
  const r = await rig();
  r.hold.doc = true;
  r.set('A'); await r.open();
  await r.open();                                             // no canvas yet: a newer render ("Newer wins")
  assert.equal(r.docs.length, 2);
  assert.equal(r.doc('A', 0).destroyed, 1);
  await r.finish(r.doc('A', 1));
  assert.equal(r.doc('A', 1).destroyed, 0);
  assert.deepEqual(r.view(), ['1 / 4', '2 / 4', '3 / 4', '4 / 4']);
  await flush(); assert.equal(unhandled - u0, 0);
});

test('destroy: tab away and back after the first page (the early return): nothing destroyed, the render goes on', async () => {
  const r = await rig();
  r.set('A'); await r.open();
  const a = r.doc('A');
  await r.page(a, 1);
  await r.open();                                             // canvas present: early return
  assert.equal(r.docs.length, 1);
  await r.finish(a);
  assert.equal(a.destroyed, 0);
  assert.deepEqual(r.view(), ['1 / 4', '2 / 4', '3 / 4', '4 / 4']);
  await r.open();                                             // and again once it has finished
  assert.equal(a.destroyed, 0);
});

test('destroy: Back to the flight list (pop) destroys nothing and the render goes on (as on main)', async () => {
  const r = await rig();
  r.set('A'); await r.open();
  const a = r.doc('A');
  await r.page(a, 1);
  vm.runInContext("_navStack = ['screen-flights', 'screen-flight']", r.sb);
  try { vm.runInContext('pop()', r.sb); } catch (e) { /* the flight list redraw needs a DOM the rig does not have */ }
  assert.equal(a.destroyed, 0);
  await r.finish(a);
  assert.equal(a.destroyed, 0);
  assert.deepEqual(r.view(), ['1 / 4', '2 / 4', '3 / 4', '4 / 4']);
});

test('destroy: a destroy() that fails is handled: no unhandled rejection, B whole', async () => {
  const u0 = unhandled;
  const r = await rig();
  r.hold.destroyRejects = true;
  r.set('A'); await r.open(); await r.finish(r.doc('A'));
  await r.switchTo('B'); await r.finish(r.doc('B'));
  assert.equal(r.doc('A').destroyed, 1);
  assert.deepEqual(r.view(), ['1 / 3', '2 / 3', '3 / 3']);
  await flush();
  assert.equal(unhandled - u0, 0);
});

test('no unhandled rejection in any of the above', async () => {
  await flush();
  assert.equal(unhandled, 0);
});
