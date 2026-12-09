import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const URI = 'https://charterhome.dev/.well-known/agent-registration.json';

// No key file exists at this path, so a run that gets past argument parsing
// stops there, before any RPC call: exit 2 means the arguments were refused.
const run = (script, args) =>
  spawnSync(process.execPath, [join(here, script), '/nonexistent/identity.key', ...args], {
    encoding: 'utf8',
    env: { ...process.env, BASE_RPC_URL: 'http://127.0.0.1:9' },
  });

test('register refuses a typoed --dry-run instead of sending the transaction', () => {
  for (const flag of ['--dryrun', '--dry-run=true', '--againn']) {
    const r = run('register.mjs', [URI, flag]);
    assert.equal(r.status, 2, flag);
    assert.match(r.stderr, new RegExp(`unknown flag ${flag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), flag);
  }
});

test('set-uri refuses a typoed --dry-run instead of sending the transaction', () => {
  for (const flag of ['--dryrun', '--dry-run=true', '--again']) {
    const r = run('set-uri.mjs', ['1', URI, flag]);
    assert.equal(r.status, 2, flag);
    assert.match(r.stderr, new RegExp(`unknown flag ${flag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), flag);
  }
});

test('both refuse an extra positional argument', () => {
  assert.equal(run('register.mjs', [URI, 'extra']).status, 2);
  assert.equal(run('set-uri.mjs', ['1', URI, 'extra']).status, 2);
});

test('the documented flags still get past argument parsing', () => {
  // Both stop at the missing key file, not at usage: the flags were accepted.
  assert.notEqual(run('register.mjs', [URI, '--dry-run', '--again']).status, 2);
  assert.notEqual(run('set-uri.mjs', ['1', URI, '--dry-run']).status, 2);
});
