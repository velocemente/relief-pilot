'use strict';
/**
 * test/rules/notam-bw01-pairs-2.test.js — TC-199-190 (BW01 PR 1, design § 8), part 2 of 4: the two-facts test.
 * The statements, the pairs and the expected lines are in test/lib/bw01-pairs.js; the four parts run side by side.
 * SYNTHETIC: no fixture text.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../lib/bw01-pairs');

test('TC-199-190 SYNTHETIC two facts, part 2 of 4: every ordered pair of the 56 statements, three joins, and the arrival sentences beside them (F-193), every role, both formats, GPS filed and not: the lines of each statement alone', () => {
  const r = P.run(1, 4);
  assert.ok(r.pairs >= 770 && r.arrivalPairs >= 115 && r.evaluations === r.pairs * 36 + r.arrivalPairs * 12, 'all pairs, no sampling');
  assert.deepEqual(r.fails.slice(0, 10), [], r.fails.length + ' failures');
});

test('TC-199-190 SYNTHETIC two facts, negative (F-193): a reader that joins a sentence with no state to the statement beside it, whatever it is about, turns the arrival pairs red', () => {
  const r = P.run(1, 4, P.load('joins'));
  const arrival = r.fails.filter(f => P.ARRIVAL.some(a => f.body && f.body.includes(a.replace(/\.$/, ''))));
  assert.ok(arrival.length > 50, 'the joining reader is caught: ' + arrival.length + ' arrival failures');
});
