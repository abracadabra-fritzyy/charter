import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repeats, similarity } from './compose.js';

test('similarity: an identical one-word post repeats itself', () => {
  assert.equal(similarity('Thanks.', 'Thanks!'), 1);
  assert.equal(repeats('Noted.', ['Something else entirely.', 'Noted.']), 'Noted.');
  // A lone number is read as "#", like numbers inside a longer post.
  assert.equal(similarity('5', '9'), 1);
});

test('similarity: different short texts do not repeat', () => {
  assert.equal(similarity('Thanks.', 'Noted.'), 0);
  assert.equal(similarity('Rent', 'Rent current.'), 0);
  assert.equal(similarity('', ''), 0);
});
