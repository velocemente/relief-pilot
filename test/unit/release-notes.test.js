'use strict';
/**
 * TC-178-030 — step 5e-3 release: the 1.10.0 section of RELEASE_NOTES.md (newest first, on top) is crew language. No internal
 * reference (D-, O-, SME-, CS-, package or step numbers), no crew name or number. (Before the release these notes were a
 * draft file; the draft is gone and the tests read RELEASE_NOTES.md.)
 * TC-178-031: the 1.11.0 section, second since the 1.11.0-hf1 release, is unchanged (SHA-256 of the section, and of the file from
 *             its heading down, as on main at 719930a), with its sections and its own known limits (nine: four new, five carried
 *             word for word); the 1.10.0 section is byte-identical to main's (SHA-256). (Its "labels say 1.11.0" lines moved to TC-178-035.)
 * TC-178-033: the notes carry no forward-looking promise (a Planned heading, "coming soon", "future release", "will be shown").
 * TC-178-034: the Exec's wording of the release (window, hidden obstacle height, type headings, unclear cases, display as built).
 * TC-178-035: 1.11.0-hf1 release: the 1.11.0-hf1 section is the first heading of the file, with its sections and the nine 1.11.0
 *             known limits carried byte for byte; crew language; no forward-looking words; the labels say 1.11.0-hf1.
 * TC-178-036: the internal-reference scan used on the 1.11.0-hf1 section bites (D-, O-, SME-, CS-, DEF-, SEC-, PR-, F- numbers,
 *             DEF-TBD labels, package or step numbers); ordinary words and the version heading do not trip it.
 * TC-178-037: the checks that hold the carried limits and the 1.11.0 section bite: a tenth limit, swapped limits, a changed limit
 *             and a changed byte in the 1.11.0 section are each caught; the unchanged ones are not.
 */
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');

const ROOT  = path.resolve(__dirname, '..', '..');
const ALL   = fs.readFileSync(path.join(ROOT, 'RELEASE_NOTES.md'), 'utf8');
// the 1.10.0 section: from its heading to the next release heading
const START = ALL.indexOf('# PilotBrief 1.10.0 Release Notes');
const NOTES = START < 0 ? '' : ALL.slice(START).split(/\n(?=# PilotBrief )/)[0];
// the 1.11.0 section: from its heading to the next release heading
const START11 = ALL.indexOf('# PilotBrief 1.11.0 Release Notes');
const NOTES11 = START11 < 0 ? '' : ALL.slice(START11).split(/\n(?=# PilotBrief )/)[0];
// the 1.11.0-hf1 section: from its heading to the next release heading
const STARTHF = ALL.indexOf('# PilotBrief 1.11.0-hf1 Release Notes');
const NOTESHF = STARTHF < 0 ? '' : ALL.slice(STARTHF).split(/\n(?=# PilotBrief )/)[0];
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const limitsOf = t => t.split('## Known Limits')[1].split('\n').filter(l => l.startsWith('- '));
// one scan for the 1.11.0-hf1 section and for its bite test (TC-178-035, -036): an internal reference on a line
const INTERNAL_REF = l => /\b(?:D|O|SME|CS|DEF|SEC|PR)-?\d+[a-z]?\b/.test(l) || /\bF-\d+\b/.test(l) || /\b(?:D|O|DEF|F)-TBD\b/.test(l)
  || /\b(?:package|step|sub-package)\s+\d/i.test(l) || /\b5[efg](?:-\d)?\b/.test(l);
const FORWARD = t => /^#+\s*planned\b/im.test(t) || /coming soon|future release|will be shown/i.test(t);

test('TC-178-030 release notes: no internal reference (D-, O-, SME-, CS-, package or step numbers)', () => {
  assert.ok(NOTES.length > 0, 'the 1.10.0 section exists in RELEASE_NOTES.md');
  const bad = NOTES.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) =>
    /\b(?:D|O|SME|CS)-?\d+[a-z]?\b/.test(l) || /\b(?:package|step|sub-package)\s+\d/i.test(l) || /\b5[efg](?:-\d)?\b/.test(l));
  assert.deepEqual(bad, []);
});

test('TC-178-031 release notes: 1.11.0 section second and unchanged, its sections and limits; the 1.10.0 section unchanged; no planned items', () => {
  assert.ok(NOTES11.length > 0, 'the 1.11.0 section exists in RELEASE_NOTES.md');
  for (const h of ['## What\'s New', '## Known Limits'])
    assert.ok(NOTES11.includes(h), h);
  const limits = NOTES11.split('## Known Limits')[1].split('\n').filter(l => l.startsWith('- '));
  assert.equal(limits.length, 9);
  // the five 1.10.0 limits that are still true, carried word for word (the volcanic ash / RAIM limit and the Dispatch REQUIRED limit are fixed in this release)
  const CARRIED = [
    '- Obstacle NOTAMs cited in the Takeoff and Landing Report are hidden like other obstacle NOTAMs when they affect no procedure - check the report\'s NOTAM list.',
    '- NOTAMs printed with the year after the time are flagged "DATE NOT READABLE \u2013 CHECK NOTAM" although they are valid.',
    '- Pasted FlightKeys text has no briefing NOTAMs or weather; a warning shows on the Preflight card.',
    '- If the stored PDF is missing, the OFP tab is empty after a reload.',
    '- En-route obstacle NOTAMs (MEA / MOCA) are treated inconsistently.',
  ];
  assert.deepEqual(limits.slice(4), CARRIED);
  assert.ok(!/volcanic ash advisories are not shown/i.test(NOTES11) && !/can show REQUIRED/.test(NOTES11), 'the two fixed limits are not carried');
  assert.ok(!/^#+\s*planned\b/im.test(NOTES11), 'no Planned heading (Exec)');
  assert.ok(!/coming soon|future release|will be shown/i.test(NOTES11), 'no forward-looking promise (Exec)');
  // crew language: no internal reference (decision, open item, defect, finding, PR or package numbers)
  const bad = NOTES11.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) =>
    /\b(?:D|O|SME|CS|DEF|SEC|PR)-?\d+[a-z]?\b/.test(l) || /\b(?:package|step|sub-package)\s+\d/i.test(l) || /\b5[efg](?:-\d)?\b/.test(l));
  assert.deepEqual(bad, []);
  assert.ok(/^# PilotBrief 1\.11\.0 Release Notes/.test(NOTES11) && !/DRAFT/.test(NOTES11), 'a release section, not a draft');
  // newest first: the 1.11.0-hf1 heading is the first of the file, the 1.11.0 section is the second, the 1.10.0 section follows it
  assert.equal(ALL.indexOf('# PilotBrief '), 0);
  assert.equal(ALL.indexOf('# PilotBrief ', 1), START11);
  assert.ok(START11 > 0 && START > START11, '1.11.0 is second, 1.10.0 is kept, below');
  // the 1.11.0 section is main\'s, byte for byte (SHA-256 of the section as it stood on main at 719930a), and so is the file from its heading down
  assert.equal(sha(NOTES11), '5e72f3d6587adec9d0e96b3ae69a7217e67863b982830977c008f7dff33005cb');
  assert.equal(sha(ALL.slice(START11)), '8bb93fbeb9e413d1e173c4aec8b8f7dba314325e7a28d8014d8a5fb4f7f0bf71');
  // the 1.10.0 section is main\'s, byte for byte (SHA-256 of the section as it stood on main at e984505)
  assert.equal(crypto.createHash('sha256').update(NOTES).digest('hex'), '23eec51d60a7e00ad1b3eb6979c2d8b08c1b3b28ba2b1080485e4cef6c18c1c1');
  assert.ok(ALL.indexOf('# PilotBrief 1.9.9-hf6 Release Notes') > START, 'the previous release is kept, below');
  // the draft file is gone
  assert.ok(!fs.existsSync(path.join(ROOT, 'docs', 'release', '1.10.0-draft.md')), 'the draft file is deleted');
});

test('TC-178-032 the scan bites: an internal reference in the text is found', () => {
  const scan = t => /\b(?:D|O|SME|CS)-?\d+[a-z]?\b/.test(t);
  for (const s of ['see D57', 'O-68 gate', 'SME-3', 'CS-1']) assert.ok(scan(s), s);
  assert.ok(!scan('FL340–400 and B747 and TMI 307'));
});

test('TC-178-033 the forward-looking scan bites; ordinary words do not trip it', () => {
  const scan = t => /^#+\s*planned\b/im.test(t) || /coming soon|future release|will be shown/i.test(t);
  for (const s of ['## Planned\n- x', 'Coming soon: x', 'in a future release', 'it will be shown']) assert.ok(scan(s), s);
  for (const s of ['planned fuel', 'unplanned stop', 'The planned route is shown']) assert.ok(!scan(s), s);
});

test('TC-178-034 release notes carry the Exec\'s wording; the superseded wording is gone', () => {
  const has = s => NOTES.includes(s);
  // NOTAMs
  assert.ok(has("against the airport's time window for its role in the flight"));
  assert.ok(!/ETA\s*(?:\+\/-|±)\s*60/.test(NOTES), 'no fixed ETA window in the 1.10.0 notes');
  assert.ok(has('an obstacle height near a runway that affects no procedure'));
  assert.ok(!has('or procedure with no stated effect') && !has('a height near a runway or procedure'));
  assert.ok(!has('A heading can no longer hide a NOTAM.'));
  assert.ok(has('Unclear cases are shown, on the safe side,') && has('for example an obstacle notice near a runway that says obstacle clearance is not affected but not whether the take-off side is.'));
  assert.ok(!has('One unclear case is shown'));
  // Display, as built
  assert.ok(has('OFP Alerts are in NOTES, below the airport status rows'));
  assert.ok(has('in the OFP Remarks group, below DDG in NOTES'));
  assert.ok(has('The Dispatch contact and any Security message') && !has('(REQUIRED or IF QUESTIONS, as printed)'));
  assert.ok(has('The Dispatch contact can show REQUIRED when the OFP only asks you to contact dispatch if you have questions - check the OFP remarks.'));
  assert.ok(has('open when the Dispatch contact is REQUIRED or a security message is present'));
  assert.ok(has('Each card shows Weather, then NOTAMS, as printed in the briefing'));
  assert.ok(has('Company Remarks is collapsed too: tap it to open. A departure CAT II/III restriction is inside Company Remarks.'));
  assert.ok(has('The chevron on the airport ID row opens or closes all groups of the card.'));
  assert.ok(has("TMI row of the message it names"));
  // the old display text is gone
  assert.ok(!has('under Departure') && !has('top of the Preflight card') && !has('RAW NOTAMs and RAW Weather'));
});

test('TC-178-035 release notes: 1.11.0-hf1 section first, its sections, the nine 1.11.0 limits carried byte for byte, crew language, no forward-looking words, labels 1.11.0-hf1', () => {
  assert.ok(NOTESHF.length > 0, 'the 1.11.0-hf1 section exists in RELEASE_NOTES.md');
  assert.ok(/^# PilotBrief 1\.11\.0-hf1 Release Notes\n\n## What's New\n/.test(ALL) && !/DRAFT/.test(NOTESHF), 'a release section, first in the file, not a draft');
  assert.equal(STARTHF, 0);
  for (const h of ['## What\'s New', '## Known Limits']) assert.ok(NOTESHF.includes(h), h);
  assert.ok(START11 > STARTHF, '1.11.0 is kept, below');
  // a fixes-only release that says once that nothing else looks or behaves differently
  const news = NOTESHF.split('## Known Limits')[0];
  assert.ok(/fixes/i.test(news), 'says it fixes things');
  assert.equal((news.match(/Nothing else looks or behaves differently/g) || []).length, 1, 'said once');
  // the nine 1.11.0 limits, word for word, in the same order, and nothing else in the block
  const limits = limitsOf(NOTESHF);
  assert.equal(limits.length, 9);
  assert.deepEqual(limits, limitsOf(NOTES11));
  assert.equal(NOTESHF.split('## Known Limits')[1].replace(/\n---\n*$/, ''), NOTES11.split('## Known Limits')[1].replace(/\n---\n*$/, ''), 'the whole block is the 1.11.0 block');
  assert.ok(!FORWARD(NOTESHF), 'no forward-looking promise (Exec)');
  assert.deepEqual(NOTESHF.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => INTERNAL_REF(l)), []);
  // the three labels say 1.11.0-hf1 (TC-176-090 pins the exact lines)
  assert.match(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), /const APP_VERSION = '1\.11\.0-hf1';/);
  assert.match(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), /const CACHE_NAME\s*=\s*'pb-v1\.11\.0-hf1';/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')).version, '1.11.0-hf1');
});

test('TC-178-036 the internal-reference scan bites; ordinary words and the version heading do not trip it', () => {
  for (const s of ['see D57', 'O-68 gate', 'SME-3', 'CS-1', 'DEF-023 fixed', 'DEF-TBD-1v-1', 'DEF-TBD-rel-1', 'O-TBD-1v-5', 'SEC-01', 'PR-2', 'found F-31',
                   'F-4', 'package 3', 'step 5', 'sub-package 2', 'step 5f'])
    assert.ok(INTERNAL_REF(s), s);
  for (const s of ['# PilotBrief 1.11.0-hf1 Release Notes', 'FL340-400 and B747 and TMI 307', 'Page N could not be displayed.', 'OFP Alerts and OFP Remarks',
                   'Tapping a bookmark pill on the OFP tab', 'step down to the next page', 'a package of pages', 'DEFAULT and PRESS'])
    assert.ok(!INTERNAL_REF(s), s);
  // the forward-looking scan used with it
  for (const s of ['## Planned\n- x', 'Coming soon: x', 'in a future release', 'it will be shown']) assert.ok(FORWARD(s), s);
  for (const s of ['planned fuel', 'unplanned stop', 'The planned route is shown']) assert.ok(!FORWARD(s), s);
});

test('TC-178-037 the limit and section pins bite: a tenth limit, swapped limits, a changed limit, a changed byte in 1.11.0 are caught', () => {
  const carried = limitsOf(NOTES11);
  const same = (a, b) => a.length === b.length && a.every((l, i) => l === b[i]);
  assert.ok(same(limitsOf(NOTESHF), carried), 'positive: the hf1 limits are the 1.11.0 limits');
  assert.ok(!same([...carried, '- a tenth limit.'], carried), 'a tenth limit');
  assert.ok(!same(carried.slice(1), carried), 'a missing limit');
  const swapped = carried.slice(); [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
  assert.ok(!same(swapped, carried), 'two limits swapped');
  assert.ok(!same(carried.map((l, i) => i === 3 ? l.replace('blue', 'red') : l), carried), 'a changed word');
  // the section pin
  assert.equal(sha(NOTES11), sha(ALL.slice(START11).split(/\n(?=# PilotBrief )/)[0]), 'positive: same section, same hash');
  assert.notEqual(sha(NOTES11.replace('RAIM', 'RAIN')), sha(NOTES11), 'a changed byte changes the hash');
  assert.notEqual(sha(NOTES11 + ' '), sha(NOTES11), 'an added byte changes the hash');
});
