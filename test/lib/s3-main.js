'use strict';
/**
 * test/lib/s3-main.js — Sprint 3 PR 1 (the reader: NOTAMs as items by ID, weather ATIS → METAR → TAF, wrapping at a
 * space only; D-TBD-3-1, -2, -3, -6, -7).
 *
 * The tests pinned on main's screens (byte-identical digests, look freezes) check what they checked with s3Main(app):
 * this PR's printed-text markup put back to main's in that app, as mainSort() puts back main's NOTES sort
 * (test/lib/f158-oracle.js). Main's code, byte for byte (src/edit.html at d164084):
 *   - a printed text is esc(text) (_rawHtml adds the .raw-nb spans of D-TBD-3-1: marks only, the text is the same);
 *   - a printed NOTAM text and a printed weather block are one block each (_rawItemsBody, _rawWxBody: rows by ID and
 *     sub-blocks in the order of operation);
 *   - a RAW group has no "Read all" (renderRawGroup's fourth argument).
 * S3 PR 2 (D-TBD-3-20, D-TBD-3-4), put back the same way:
 *   - the airport card's Weather and NOTAMS are groups that open on the card, one block each (renderAptRaw, main's
 *     code at d164084; PR 2 draws their headers only, and a tap opens the reader: test/unit/s3-popout-link.test.js);
 *   - no "Show in NOTAMS list" under an evaluated row's text (_rawRowLink).
 * With it every screen must give main's pins byte for byte: so this PR changes nothing else on them. What this PR
 * changes is checked by test/unit/s3-reader.test.js and the updated display tests. The look (CSS) is not in a digest.
 */
const vm = require('vm');

const MAIN_RENDER_RAW_GROUP = `function (label, bodyHtml, open) {
  const CHEV = \`<svg class="notam-chev\${open ? ' open' : ''}" viewBox="0 0 9 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 1l6.5 6L1 13"/></svg>\`;
  let h = \`<div class="notam-group"><div class="notam-group-hdr" onclick="toggleNotamGroup(this)">\`;
  h += \`<span class="notam-group-label">\${esc(label)}</span>\${CHEV}</div>\`;
  h += \`<div class="notam-group-body"\${open ? '' : ' hidden'}>\${bodyHtml}</div></div>\`;
  return h;
}`;

// main's renderAptRaw (src/edit.html at d164084), byte for byte
const MAIN_RENDER_APT_RAW = `function (icao) {
  const ix = S.rawIndex && S.rawIndex.apt ? S.rawIndex.apt[icao] : null;
  const v  = _rawViews && _rawViews.apt ? _rawViews.apt[icao] : null;
  const rw = (airportData[icao] || {}).remarksWeather;
  let h = '';
  // O-157 / O-158: "Weather" first, then "NOTAMS"; the printed text is unchanged.
  if (ix && ix.includes('W')) h += renderRawGroup('Weather', _rawBody(v ? v.weather : null));
  if (ix && ix.includes('N')) h += renderRawGroup('NOTAMS', _rawBody(v ? v.notams : null));
  if (Array.isArray(rw) && rw.length) {
    h += renderRawGroup('Remarks Weather', rw.map(w => _rawBody([w.source, w.text].filter(Boolean).join('\\n'))).join(''));
  }
  return h ? \`<div class="apt-issues-list"><div class="notam-groups">\${h}</div></div>\` : '';
}`;

function s3Main(app) {
  vm.runInContext(`_rawHtml = esc; _rawItemsBody = text => _rawBody(text);
    renderRawGroup = ${MAIN_RENDER_RAW_GROUP}; renderAptRaw = ${MAIN_RENDER_APT_RAW}; _rawRowLink = () => '';`, app.sandbox);
  return app;
}
// main's markup of a printed text in HTML already drawn: the .raw-nb spans taken out (marks, not text).
const unNb = h => String(h).replace(/<span class="raw-nb">([^<]*)<\/span>/g, '$1');

module.exports = { s3Main, unNb, MAIN_RENDER_RAW_GROUP, MAIN_RENDER_APT_RAW };
