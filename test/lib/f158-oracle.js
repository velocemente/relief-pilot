'use strict';
/**
 * test/lib/f158-oracle.js — F-158 PR 2 (the app uses NOTAM rules v1.15.0).
 *
 * The tests pinned on a build before F-158 PR 2 (screen digests, change lists of the v1.14.0 switch) check what they
 * checked on an ORACLE BUILD: the index.html of this branch with the frozen NOTAM v1.14.0 (test/oracle) in place of
 * the built v1.15.0, in memory only. With mainSort(app) the NOTES / Descent sort of main (_issueCategory before
 * F-158) is put back in that app as well. That build must give main's pins byte for byte: the app changes of PR 2
 * (gpsFiled passed, rows matched and counted by notamKey) change nothing on v1.14.0's output, and only the module
 * and the sort change a screen. What v1.15.0 changes is checked by the snapshots and test/unit/f158-app.test.js.
 */
const fs   = require('fs');
const path = require('path');
const vm   = require('vm');

const ROOT     = path.resolve(__dirname, '..', '..');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'rules', 'manifest.json'), 'utf8'));
const V15_SRC  = fs.readFileSync(path.join(ROOT, 'rules', MANIFEST['notam-rules'].file), 'utf8');
const V14_FILE = path.join(ROOT, 'test', 'oracle', 'notam-rules-v1.14.0.js');
const V14_SRC  = fs.readFileSync(V14_FILE, 'utf8');
const V14_SHA256 = '139ce1691574a440a2c371296aea82985bfe26904d77114fa81969c8e86621cb';   // v1.14.0 as listed in rules/manifest.json before F-158 PR 2

// html with the built NOTAM module replaced by src (it must be there once, byte for byte).
function withNotamModule(html, src) {
  const parts = html.split(V15_SRC);
  if (parts.length !== 2) throw new Error('index.html does not hold the built NOTAM module once');
  return parts.join(src);
}
const HTML    = () => fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
let _v14 = null;
const HTML_V14 = () => (_v14 = _v14 || withNotamModule(HTML(), V14_SRC));

// main's _issueCategory (src/render-descent.html at c2f069a), byte for byte: the words of a line decide.
const MAIN_ISSUE_CATEGORY = `function _issueCategory(issue) {
  if (issue.level !== 'red' && issue.level !== 'yellow') return null;
  const t = (issue.text || '').replace(/<[^>]+>/g, '');  // strip HTML spans
  if (/CURFEW|NOISE\\s+ABATEMENT/i.test(t))               return 'CURFEW';
  // WX signals — prevailing conditions, groups, special phenomena
  if (/CEILING|CIG\\b|VIS\\b|CAVOK|TEMPO|BECMG|PROB\\d{2}|TS\\b|TSRA|FZRA|FZDZ|FZ\\s+PRECIP|PRECIP|Windshear|LLWS|Open|Operational|Red\\s*—|Instruments|RVR\\b/i.test(t)) return 'WX';
  // NOTAM signals — NOTAMs reviewed with issues
  return 'NOTAM';
}`;
function mainSort(app) {
  vm.runInContext(`_issueCategory = ${MAIN_ISSUE_CATEGORY};`, app.sandbox);
  return app;
}

module.exports = { V14_FILE, V14_SRC, V14_SHA256, V15_SRC, HTML_V14, withNotamModule, MAIN_ISSUE_CATEGORY, mainSort };
