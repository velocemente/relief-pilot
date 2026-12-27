'use strict';
// Item 5a (Q99): the OFP Alerts card in NOTES shows its title only; the messages are in the bottom sheet it opens.
// The reader every test uses for the messages: what the sheet lists (renderOfpAlertsList(), the text openOfpAlerts()
// puts in it; TC-198-080 proves the two are the same through the real tap). Reading marks nothing seen.
const assert = require('node:assert/strict');
const vm = require('vm');

const unesc = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// The closed card, whole: the info icon and the title, no other text.
const CARD_OPEN = '<div class="section"><div class="callout" onclick="openOfpAlerts()" role="button" aria-label="OFP Alerts">';
const CARD = /<div class="section"><div class="callout" onclick="openOfpAlerts\(\)" role="button" aria-label="OFP Alerts"><svg [^>]*><circle [^>]*\/><path [^>]*\/><\/svg><span class="callout-text"><span class="callout-title( nt-red)?">OFP Alerts<\/span><\/span><\/div><\/div>/;

// The sheet's body as HTML; '' when the Preflight page has no card to open it.
const alertsHtml = app => (CARD.test(app.renderPreflightPhase()) ? vm.runInContext('renderOfpAlertsList()', app.sandbox) : '');
// Item 5 PR 3: the list saved at import (S.ofpAlerts) is drawn in groups, a heading and then its alerts, each of one or two
// lines; a flight saved before it (no S.ofpAlerts) keeps its one list, a message per <br>. alertGroups() reads the first form
// back as { heading, alerts: [[line 1, line 2?], …] }, and fails on any markup it does not know.
const GROUP_RE = /<span class="notes-sub-header">([^<]*)<\/span><div class="data-table">((?:<div class="data-row"[^>]*>(?:(?!<\/div>)[\s\S])*<\/div>)+)<\/div>/g;
const ROW_RE   = /<div class="data-row"[^>]*><span class="notes-sub-body"[^>]*>([\s\S]*?)<\/span><\/div>/g;
function alertGroups(app) {
  const h = alertsHtml(app);
  if (!h) return [];
  assert.equal(h.replace(GROUP_RE, ''), '', 'the sheet holds headings and alerts only');
  return [...h.matchAll(GROUP_RE)].map(g => {
    assert.equal(g[2].replace(ROW_RE, ''), '', 'a group holds alerts only');
    return { heading: unesc(g[1]), alerts: [...g[2].matchAll(ROW_RE)].map(r => r[1].split('<br>').map(unesc)) };
  });
}
// Every line the crew reads, in order, the headings aside (both forms).
const alertLines = app => {
  const h = alertsHtml(app);
  if (!h) return [];
  return Array.isArray(app.S.ofpAlerts) ? alertGroups(app).flatMap(g => g.alerts.flat()) : h.split('<br>').map(unesc);
};
// For a negative check: the same reader, on the same flight, finds a message when there is one.
function assertReads(app) {
  const S = app.S, k = Array.isArray(S.ofpAlerts) ? 'ofpAlerts' : 'ofpFindings', had = k in S, keep = S[k];
  const control = k === 'ofpAlerts' ? { code: 'CONTROL', group: 'CHECK', order: 999, lines: ['CONTROL <b>&'], about: {} } : { level: 'WARN', field: 'x', message: 'CONTROL <b>&' };
  S[k] = (Array.isArray(keep) ? [...keep] : []).concat(control);
  try { assert.ok(alertLines(app).includes('CONTROL <b>&'), 'control: the reader finds a message when there is one'); }
  finally { if (had) S[k] = keep; else delete S[k]; }
}

module.exports = { CARD, CARD_OPEN, alertsHtml, alertGroups, alertLines, assertReads };
