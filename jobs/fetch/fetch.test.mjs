// Tests for the fetch job's routing decision (jobs/fetch/fetch.mjs): when a
// request may take the pinned path, and when it must go through the browser
// (which honours the configured proxy) instead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usePinnedFetch } from './fetch.mjs';

const withAddresses = { ok: true, addresses: ['93.184.216.34'] };
const withoutAddresses = { ok: true };

test('takes the pinned path when the verdict carries addresses and no proxy is configured', () => {
  assert.equal(usePinnedFetch(withAddresses, undefined), true);
});

test('never takes the pinned path when a proxy is configured, even with checked addresses', () => {
  assert.equal(usePinnedFetch(withAddresses, 'http://127.0.0.1:8080'), false);
});

test('does not take the pinned path when the verdict carries no addresses', () => {
  assert.equal(usePinnedFetch(withoutAddresses, undefined), false);
  assert.equal(usePinnedFetch(withoutAddresses, 'http://127.0.0.1:8080'), false);
});
