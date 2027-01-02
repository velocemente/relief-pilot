'use strict';
/**
 * test/rules/notam-bw01-pairs-1.test.js — TC-199-190 (BW01 PR 1, design § 8), part 1 of 4: the two-facts test.
 * The statements, the pairs and the expected lines are in test/lib/bw01-pairs.js; the four parts run side by side.
 * SYNTHETIC: no fixture text.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../lib/bw01-pairs');

test('TC-199-190 SYNTHETIC two facts, part 1 of 4: every ordered pair of the 56 statements, three joins, and the arrival sentences beside them (F-193), every role, both formats, GPS filed and not: the lines of each statement alone', () => {
  const r = P.run(0, 4);
  assert.ok(r.pairs >= 770 && r.arrivalPairs >= 115 && r.evaluations === r.pairs * 36 + r.arrivalPairs * 12, 'all pairs, no sampling');
  assert.deepEqual(r.fails.slice(0, 10), [], r.fails.length + ' failures');
});

test('TC-199-190 SYNTHETIC two facts, negative: a reader broken on purpose (only the first fact of a NOTAM gives a line) turns the test red', () => {
  const r = P.run(0, 4, P.load(true));
  assert.ok(r.fails.length > 100, 'the broken reader is caught: ' + r.fails.length + ' failures');
  assert.ok(r.fails.some(f => f.cause === 'not the lines of each alone'));
});
