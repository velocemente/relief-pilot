'use strict';
/**
 * test/lib/s3-items.js — Sprint 3 PR 1 (D-TBD-3-2, D-TBD-3-6): reading back what a printed NOTAM or weather group
 * draws, and checking it against the printed text without the app's own cut.
 *
 *   drawn(html)         the group body as drawn, in order: { head } for a small label (.raw-sub-label), { text, row }
 *                       for a printed text (row: the label of the row it is under, or null when it stands alone)
 *                       S3 PR 2: the reader's texts too (pre.raw-reader-text: { text, row: null }, and k, its data-k
 *                       item number, when it has one)
 *   walk(text, drawn, o) the drawn pieces laid end to end against the printed text: every text is the next piece of
 *                       the printed text, character for character; every label is a printed type heading line
 *                       (NOTAM rules _fkTypeHeading) with the blank lines around it. ok: the whole text, nothing
 *                       joined, cut, moved or left out. o.noHeads (S3 PR 2, the NOTAMS reader): no labels are drawn;
 *                       a printed type heading line with the blank lines around it is the only printed text that may be
 *                       passed over between two texts (heads: how many were)
 *   wxParts(text)       a printed weather block as its sub-blocks { head, line, body }, in printed order
 */
const fs   = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'rules', 'manifest.json'), 'utf8'));
const NR = require(path.join(ROOT, 'rules', MANIFEST['notam-rules'].file));

const unesc = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const unNb  = h => h.replace(/<span class="raw-nb">([^<]*)<\/span>/g, '$1');

function drawn(html) {
  const re = /<span class="raw-sub-label">([^<]*)<\/span>|<div class="notam-item"><div class="notam-item-hdr" onclick="toggleNotamItem\(this\)"><span class="notam-item-label">((?:[^<]|<span class="raw-nb">[^<]*<\/span>)*)<\/span><svg[\s\S]*?<\/svg><\/div><pre class="notam-raw-text" hidden>([\s\S]*?)<\/pre><\/div>|<pre class="notam-raw-text">([\s\S]*?)<\/pre>|<pre class="raw-reader-text"(?: data-k="(\d+)")?>([\s\S]*?)<\/pre>/g;
  return [...String(html).matchAll(re)].map(m => (m[1] !== undefined ? { head: unesc(m[1]) }
    : m[2] !== undefined ? { text: unesc(unNb(m[3])), row: unesc(unNb(m[2])) }
    : m[6] !== undefined ? (m[5] === undefined ? { text: unesc(unNb(m[6])), row: null } : { text: unesc(unNb(m[6])), row: null, k: Number(m[5]) })
    : { text: unesc(unNb(m[4])), row: null }));
}

function walk(text, pieces, o = {}) {
  const t = String(text);
  let at = 0, heads = 0;
  const lineAt = k => { const nl = t.indexOf('\n', k); return { line: t.slice(k, nl < 0 ? t.length : nl), next: nl < 0 ? t.length : nl + 1 }; };
  // a printed type heading line at k, with the blank lines around it: where the text after it starts; none: -1
  const overHead = (k, head) => {
    while (k < t.length && !lineAt(k).line.trim()) k = lineAt(k).next;
    const { line, next } = lineAt(k);
    const h = NR._fkTypeHeading(line);
    if (!h || (head !== undefined && h !== head)) return -1;
    k = next;
    while (k < t.length && !lineAt(k).line.trim()) k = lineAt(k).next;
    return k;
  };
  for (const p of pieces) {
    if (p.text !== undefined) {
      if (o.noHeads) while (!t.startsWith(p.text, at)) { const k = overHead(at); if (k < 0) break; at = k; heads++; }
      if (!t.startsWith(p.text, at)) return { ok: false, at, why: 'a text is not the next printed piece' };
      at += p.text.length;
      continue;
    }
    if (o.noHeads) return { ok: false, at, why: 'a label where none is drawn' };
    const k = overHead(at, p.head);
    if (k < 0) return { ok: false, at, why: 'a label is not the printed type heading' };
    at = k;
  }
  return at === t.length ? (o.noHeads ? { ok: true, heads } : { ok: true }) : { ok: false, at, why: 'printed text left over' };
}

function wxParts(text) {
  const t = String(text), out = [];
  let at = 0;
  t.split('\n').forEach(l => {
    const m = l.match(/^\s+(TAF|METAR|ATIS)\s*$/);
    if (m) out.push({ head: m[1], line: at, body: at + l.length + 1 });
    at += l.length + 1;
  });
  return out.map((p, k) => ({ head: p.head, line: t.slice(p.line, p.body), body: t.slice(p.body, k + 1 < out.length ? out[k + 1].line : t.length) }));
}

// The printed NOTAM IDs of a text, in printed order, by the NOTAM rules' header reader on each line start (a CREATED:
// row follows within the reader's reach). Independent of the app's cut.
const ids = text => NR._splitNotams(String(text)).map(p => NR._fkHeader(p)).filter(h => h && h.id).map(h => h.id);

module.exports = { drawn, walk, wxParts, ids, unesc, unNb, NR };
