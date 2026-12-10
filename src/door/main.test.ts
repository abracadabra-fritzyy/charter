import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const MAIN = fileURLToPath(new URL('./main.ts', import.meta.url));
const ROOT = join(dirname(MAIN), '..', '..');

/** The door entry as the operator runs it, with none of the door's env set. */
function runDoor(...args: string[]) {
  return spawnSync(process.execPath, ['--import', 'tsx', MAIN, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' },
    timeout: 60_000,
  });
}

test('an unknown charter-door command is a usage error, not a second door', () => {
  // A typoed operator command, as in `node dist/door/main.js referals list`: it must not fall
  // through to main() and start the door (here that would fail on CHARTER_DOOR_PORT instead).
  const typo = runDoor('referals', 'list');
  assert.equal(typo.status, 2, typo.stderr);
  assert.match(typo.stderr, /usage: charter-door/);
  assert.doesNotMatch(typo.stderr, /CHARTER_DOOR_PORT/);

  // A known command still reaches its own handler.
  const known = runDoor('referrals');
  assert.equal(known.status, 2, known.stderr);
  assert.match(known.stderr + known.stdout, /CHARTER_DATA_DIR is required/);
});
