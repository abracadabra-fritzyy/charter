import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slidingLimit } from './limit.js';

test('at most max hits per key within the window, then the window slides', () => {
  let t = 1_000;
  const allow = slidingLimit(() => t, 2, 10_000);
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), false);
  assert.equal(allow('b'), true);
  t += 10_001;
  assert.equal(allow('a'), true);
});

test('many distinct keys do not change the limit for any of them', () => {
  let t = 0;
  const allow = slidingLimit(() => t, 1, 60_000);
  for (let i = 0; i < 5_000; i++) assert.equal(allow(`k${i}`), true);
  for (let i = 0; i < 5_000; i++) assert.equal(allow(`k${i}`), false);
  t += 60_001;
  for (let i = 0; i < 5_000; i++) assert.equal(allow(`k${i}`), true);
});

test('the expired-key purge scans at most once per window, however many keys arrive', () => {
  let t = 0;
  let scans = 0;
  const allow = slidingLimit(() => t, 1, 60_000, () => scans++);
  for (let i = 0; i < 5_000; i++) allow(`k${i}`);
  // A purge on every call above 256 keys (the pre-throttle behaviour) would
  // scan ~4,744 times here; the throttle scans once, on the first eligible call.
  assert.equal(scans, 1);
  t += 60_001;
  for (let i = 0; i < 5_000; i++) allow(`k${i}`);
  assert.equal(scans, 2);
});
