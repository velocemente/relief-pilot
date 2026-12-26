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
// The messages, one per line, as the crew reads them.
const alertLines = app => { const h = alertsHtml(app); return h ? h.split('<br>').map(unesc) : []; };
// For a negative check: the same reader, on the same flight, finds a message when there is one.
function assertReads(app) {
  const S = app.S, had = 'ofpFindings' in S, keep = S.ofpFindings;
  S.ofpFindings = (Array.isArray(keep) ? [...keep] : []).concat({ level: 'WARN', field: 'x', message: 'CONTROL <b>&' });
  try { assert.ok(alertLines(app).includes('CONTROL <b>&'), 'control: the reader finds a message when there is one'); }
  finally { if (had) S.ofpFindings = keep; else delete S.ofpFindings; }
}

module.exports = { CARD, CARD_OPEN, alertsHtml, alertLines, assertReads };
