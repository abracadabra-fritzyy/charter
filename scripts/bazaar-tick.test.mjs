// Run: node --test scripts/bazaar-tick.test.mjs
// An unknown argument must be refused before anything is fetched or paid: a typoed
// --dry-run (or --help) with BAZAAR_KEY_FILE set otherwise pays a real tick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), 'bazaar-tick.mjs');

function run(args) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [script, ...args],
      // An unreachable door: a run that gets past argument checking fails fetching it,
      // so a usage refusal proves nothing was fetched, let alone paid.
      { env: { ...process.env, CHARTER_DOOR_URL: 'http://127.0.0.1:9', BAZAAR_KEY_FILE: '/nonexistent/bazaar-payer' } },
      (err, stdout, stderr) => resolve({ status: err?.code ?? 0, stdout, stderr }),
    );
  });
}

test('a typoed --dry-run is refused with usage, before the door is fetched', async () => {
  const r = await run(['--dryrun']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown argument --dryrun/);
  assert.match(r.stderr, /--dry-run/);
  assert.doesNotMatch(r.stderr, /fetch failed/);
});

test('--help and a stray positional argument are refused the same way', async () => {
  for (const args of [['--help'], ['--rentt'], ['rent'], ['--dry-run', '--bogus']]) {
    const r = await run(args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /unknown argument/, args.join(' '));
    assert.doesNotMatch(r.stderr, /fetch failed/, args.join(' '));
  }
});

test('the documented flags still pass argument checking', async () => {
  const r = await run(['--dry-run', '--rent']);
  assert.notEqual(r.status, 2);
  assert.doesNotMatch(r.stderr, /unknown argument/);
});
