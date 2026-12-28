import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAccess, extraAccess, sshLine, validAccess } from './access.js';

const ssh = { host: '37.27.86.235', port: 22003, user: 'tenant' };

test('an ssh host on a local-use name prints no line', () => {
  for (const host of ['box.internal', 'home.arpa', 'box.home.arpa']) {
    assert.equal(sshLine({ ssh: { host, port: 22003, user: 'tenant' } }), undefined, host);
  }
  assert.equal(sshLine({ ssh }), 'ssh -p 22003 tenant@37.27.86.235');
});

test('a non-public https address a host publishes is not repeated', () => {
  for (const url of [
    'https://127.0.0.1',
    'https://10.0.0.1',
    'https://192.168.1.1',
    'https://127.1',
    'https://0x7f.0.0.1',
    'https://foo.localhost',
    'https://router.local',
    'https://box.internal',
    'https://box.home.arpa',
  ]) {
    assert.equal(extraAccess({ ssh, http: { url, port: 8080 } }).http, undefined, url);
    assert.equal(validAccess({ ssh, http: { url, port: 8080 } })?.http, undefined, url);
    assert.equal(cleanAccess({ ssh, http: { url, port: 8080 } })?.http, undefined, url);
  }
  const good = { ssh, http: { url: 'https://habc.example.com', port: 8080 } };
  assert.deepEqual(extraAccess(good).http, { url: 'https://habc.example.com', port: 8080 });
  assert.deepEqual(validAccess(good)?.http, { url: 'https://habc.example.com', port: 8080 });
});
