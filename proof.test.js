'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const P = require('./proof.js');

async function setup() {
  const key = await P.generateKey();
  const block = await P.sign({ domain: 'https://www.Example.com/careers', recruiter: 'sara@example.com', candidate: 'Ali Khan', role: 'Backend Engineer', terms: 'PKR 450,000 / month, remote', validDays: 30 }, key.privateJwk, key);
  return { key, block };
}

test('sign then verify inside a chat message', async () => {
  const { key, block } = await setup();
  const msg = 'Hi Ali, please find your offer below.\n\n' + block + '\n\nRegards, Sara';
  const r = await P.verify(msg);
  assert.equal(r.status, 'valid');
  assert.equal(r.payload.iss, 'example.com');
  assert.equal(r.payload.kid, key.kid);
  const file = P.hiringTxt('example.com', key, { channels: 'careers@example.com' });
  assert.equal(P.matchDomainFile(r.payload, file).listed, true);
});

test('quoted email reply with > markers still verifies', async () => {
  const { block } = await setup();
  const quoted = block.split('\n').map((l) => '> ' + l).join('\n');
  assert.equal((await P.verify(quoted)).status, 'valid');
});

test('tampered salary is rejected', async () => {
  const { block } = await setup();
  const lines = block.split('\n');
  const token = lines.slice(1, -1).join('');
  const [body, sig] = token.split('.');
  const json = JSON.parse(Buffer.from(body, 'base64url').toString());
  json.terms = 'PKR 900,000 / month';
  const forged = Buffer.from(JSON.stringify(json)).toString('base64url') + '.' + sig;
  const r = await P.verify(P.BEGIN + '\n' + forged + '\n' + P.END);
  assert.equal(r.status, 'invalid');
});

test('scammer with own key is not listed on the real domain', async () => {
  const real = await P.generateKey();
  const fake = await P.generateKey();
  const block = await P.sign({ domain: 'example.com', candidate: 'Ali', role: 'Data entry' }, fake.privateJwk, fake);
  const r = await P.verify(block);
  assert.equal(r.status, 'valid'); // signature is internally consistent...
  assert.equal(P.matchDomainFile(r.payload, P.hiringTxt('example.com', real)).listed, false); // ...but not the company's key
});

test('expired and malformed proofs', async () => {
  const { block } = await setup();
  assert.equal((await P.verify(block, { now: Date.now() + 40 * 86400e3 })).status, 'expired');
  assert.equal((await P.verify(P.BEGIN + '\nnot-a-token\n')).status, 'malformed');
  assert.equal((await P.verify(P.BEGIN + '\n!!!.###\n' + P.END)).status, 'malformed');
  assert.equal((await P.verify('no proof here')).found, false);
  assert.throws(() => P.cleanDomain('not a domain'));
});
