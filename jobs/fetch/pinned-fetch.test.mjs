// Tests for jobs/fetch/pinned-fetch.mjs: fetching pinned to the addresses the
// SSRF guard already checked, so a second DNS answer can never steer the
// connection inward (DNS rebinding).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { pinnedFetch } from './pinned-fetch.mjs';

function serve(handler) {
  const server = createServer(handler);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

test('fetches through the checked address even when the hostname would resolve elsewhere', async () => {
  const { server, port } = await serve((req, res) => res.end('hello'));
  try {
    // example.com resolves publicly; the connection must still go to the
    // checked address 127.0.0.1 or it hits a closed port on the public IP.
    const r = await pinnedFetch(`http://example.com:${port}/hello`, ['127.0.0.1']);
    assert.equal(r.status, 200);
    assert.equal(r.body.toString(), 'hello');
  } finally {
    server.close();
  }
});

test('fetches a hostname that does not resolve at all via the pinned address', async () => {
  const { server, port } = await serve((req, res) => res.end('pinned'));
  try {
    const r = await pinnedFetch(`http://pinned.test:${port}/`, ['127.0.0.1']);
    assert.equal(r.status, 200);
    assert.equal(r.body.toString(), 'pinned');
  } finally {
    server.close();
  }
});

test('returns status and headers and forwards method and headers', async () => {
  let seen;
  const { server, port } = await serve((req, res) => {
    seen = { method: req.method, echo: req.headers['x-test'] };
    res.setHeader('x-echo', 'yes');
    res.writeHead(201);
    res.end('created');
  });
  try {
    const r = await pinnedFetch(`http://pinned.test:${port}/`, ['127.0.0.1'], {
      method: 'POST',
      headers: { 'x-test': '1', 'content-type': 'text/plain' },
      body: Buffer.from('data'),
    });
    assert.equal(r.status, 201);
    assert.equal(r.headers['x-echo'], 'yes');
    assert.equal(r.body.toString(), 'created');
    assert.deepEqual(seen, { method: 'POST', echo: '1' });
  } finally {
    server.close();
  }
});

test('does not follow redirects', async () => {
  let targets = 0;
  const { server, port } = await serve((req, res) => {
    if (req.url === '/target') targets++;
    res.writeHead(302, { location: '/target' });
    res.end();
  });
  try {
    const r = await pinnedFetch(`http://pinned.test:${port}/redir`, ['127.0.0.1']);
    assert.equal(r.status, 302);
    assert.equal(r.headers['location'], '/target');
    assert.equal(targets, 0);
  } finally {
    server.close();
  }
});

test('rejects when nothing listens on the pinned address', async () => {
  const { server, port } = await serve(() => {});
  await new Promise((resolve) => server.close(resolve));
  await assert.rejects(pinnedFetch(`http://pinned.test:${port}/`, ['127.0.0.1']), /ECONNREFUSED/);
});

test('rejects a body past the cap', async () => {
  const { server, port } = await serve((req, res) => res.end('x'.repeat(100)));
  try {
    await assert.rejects(
      pinnedFetch(`http://pinned.test:${port}/`, ['127.0.0.1'], { maxBytes: 10 }),
      /exceeds/,
    );
  } finally {
    server.close();
  }
});

test('times out a hung response', async () => {
  const { server, port } = await serve(() => {});
  try {
    await assert.rejects(
      pinnedFetch(`http://pinned.test:${port}/`, ['127.0.0.1'], { timeoutMs: 100 }),
      /timed out/,
    );
  } finally {
    server.close();
  }
});
