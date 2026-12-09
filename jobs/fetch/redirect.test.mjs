import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redirectRequest } from './redirect.mjs';

const post = {
  method: 'POST',
  postData: Buffer.from('{"order":1}'),
  headers: { 'content-type': 'application/json', 'content-length': '11', accept: '*/*' },
  url: 'https://shop.example/api/order',
  location: '/api/order/done',
};

test('303 turns a POST into a GET with no body, like fetch does', () => {
  const next = redirectRequest({ ...post, status: 303 });
  assert.equal(next.url, 'https://shop.example/api/order/done');
  assert.equal(next.method, 'GET');
  assert.equal(next.postData, undefined);
  assert.equal(next.headers['content-type'], undefined);
  assert.equal(next.headers['content-length'], undefined);
  assert.equal(next.headers.accept, '*/*');
});

test('301 and 302 turn a POST into a GET, but keep other methods', () => {
  for (const status of [301, 302]) {
    assert.equal(redirectRequest({ ...post, status }).method, 'GET');
    assert.equal(redirectRequest({ ...post, status, method: 'PUT' }).method, 'PUT');
    assert.ok(redirectRequest({ ...post, status, method: 'PUT' }).postData);
  }
});

test('303 keeps GET and HEAD as they are', () => {
  assert.equal(redirectRequest({ ...post, status: 303, method: 'HEAD', postData: undefined }).method, 'HEAD');
  assert.equal(redirectRequest({ ...post, status: 303, method: 'GET', postData: undefined }).method, 'GET');
});

test('307 and 308 replay the method and body unchanged', () => {
  for (const status of [307, 308]) {
    const next = redirectRequest({ ...post, status });
    assert.equal(next.method, 'POST');
    assert.equal(next.postData.toString(), '{"order":1}');
    assert.equal(next.headers['content-type'], 'application/json');
  }
});

test('a status fetch does not follow is not a redirect, Location or not', () => {
  for (const status of [200, 300, 304, 305, 306]) {
    assert.equal(redirectRequest({ ...post, status }), undefined);
  }
  assert.equal(redirectRequest({ ...post, status: 303, location: undefined }), undefined);
});
