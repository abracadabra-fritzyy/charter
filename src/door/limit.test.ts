import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slidingLimit } from './limit.js';

test('slidingLimit bounds the retained set: a flood of distinct keys evicts the oldest', () => {
  let t = 1_000;
  const allow = slidingLimit(() => t, 2, 60_000);
  // 'victim' reaches its limit first.
  assert.equal(allow('victim'), true);
  assert.equal(allow('victim'), true);
  assert.equal(allow('victim'), false);
  // 300 distinct keys inside the same window: past the 256-key cap.
  for (let i = 0; i < 300; i++) assert.equal(allow(`key-${i}`), true);
  // The oldest key was evicted, so its count restarts...
  assert.equal(allow('victim'), true);
  // ...while a key retained through the flood still counts its hits.
  assert.equal(allow('key-299'), true);
  assert.equal(allow('key-299'), false);
});

test('slidingLimit still enforces the per-key limit inside the window', () => {
  let t = 1_000;
  const allow = slidingLimit(() => t, 2, 60_000);
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), false);
  assert.equal(allow('b'), true);
  t += 60_001;
  assert.equal(allow('a'), true);
});
