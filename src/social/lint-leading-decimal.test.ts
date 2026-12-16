import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lint } from './lint.js';
import type { FactSheet } from './facts.js';
import type { Rules } from './files.js';

const rules: Rules = { banned: ['token', 'toon', 'airdrop'] };
const run = (text: string, fact: string) => {
  const facts: FactSheet = { facts: [{ id: 'f1', text: fact }], txLinks: [], mentionable: [] };
  return lint(text, { facts, rules, siteHost: 'charter.example', selfHandle: 'charterhq' });
};
const rejNumber = (text: string, fact: string) => {
  const r = run(text, fact);
  assert.ok(r.some((x) => x.startsWith('number not in the facts')), `${JSON.stringify(text)} vs fact ${JSON.stringify(fact)}: ${JSON.stringify(r)}`);
};

test('numbers: a leading-dot decimal is not the integer after the dot', () => {
  rejNumber('A home costs .5 USDC per hour.', 'Outside renters opened 5 leases yesterday.');
  rejNumber('A home costs 5 USDC per hour.', 'A home costs .5 USDC per hour.');
  rejNumber('Balance -.5 today.', 'Outside renters opened 5 leases yesterday.');
});

test('numbers: a leading-dot decimal matches the same value written with a zero', () => {
  assert.deepEqual(run('A home costs .5 USDC per hour.', 'A home costs 0.5 USDC per hour.'), []);
  assert.deepEqual(run('A home costs 0.5 USDC per hour.', 'A home costs .5 USDC per hour.'), []);
});

test('numbers: a sentence-ending period still reads as the integer after it', () => {
  assert.deepEqual(run('Rent is current.5 leases served.', '5 leases served.'), []);
});
