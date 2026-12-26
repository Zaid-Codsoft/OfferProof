'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { analyze, _internal } = require('./engine.js');

test('task scam with wallet fee scores as scam', () => {
  const r = analyze({
    text: 'Assalam o Alaikum! Ghar baithe kamai karein. Like YouTube videos and earn Rs 3000 rozana 500. Registration fee Rs 1500 JazzCash pe bhejein. Limited seats, jaldi karein. Contact on WhatsApp.',
  });
  assert.ok(r.score >= 70, 'score ' + r.score);
  assert.equal(r.verdict.level, 'scam');
  const ids = r.flags.map((f) => f.id);
  for (const id of ['upfront-fee', 'wallet-transfer', 'task-scam', 'chat-move', 'urgency']) assert.ok(ids.includes(id), id);
});

test('fake cheque equipment scam', () => {
  const r = analyze({
    text: 'Congratulations, you have been selected based on your resume on Indeed. The interview will be conducted via Telegram chat. We will send you a check to purchase your equipment from our approved vendor. No experience required, $45/hour data entry.',
    senderEmail: 'hr.dept@gmail.com',
    company: 'Microsoft',
  });
  assert.equal(r.verdict.level, 'scam');
  const ids = r.flags.map((f) => f.id);
  for (const id of ['cheque-equipment', 'chat-interview', 'free-mail', 'pay-mismatch', 'chat-move']) assert.ok(ids.includes(id), id);
});

test('real-looking offer stays clean', () => {
  const r = analyze({
    text: 'Hi Sara, thanks for applying to the Backend Engineer role. Next step is a 45 minute video call with the hiring manager, then a technical interview. We need 3+ years experience with PostgreSQL and Node.js. If successful you will receive an offer letter after reference checks.',
    senderEmail: 'talent@stripe.com',
    company: 'Stripe',
  });
  assert.equal(r.flags.length, 0, JSON.stringify(r.flags));
  assert.equal(r.verdict.level, 'clean');
  assert.ok(r.positives.length >= 2);
});

test('look-alike domain is caught', () => {
  const r = analyze({ text: 'Please send your CNIC copy front and back.', senderEmail: 'jobs@amaz0n-careers.com', company: 'Amazon' });
  const ids = r.flags.map((f) => f.id);
  assert.ok(ids.includes('lookalike'), JSON.stringify(ids));
  assert.ok(ids.includes('early-pii'));
});

test('positives do not cancel a fee demand', () => {
  const r = analyze({ text: 'Technical interview with the hiring manager. 3 years experience in React. Pay a refundable security deposit of $200 before joining.' });
  assert.ok(r.score >= 30, 'score ' + r.score);
});

test('empty and hostile input is safe', () => {
  assert.equal(analyze({}).score, 0);
  assert.equal(analyze(null).score, 0);
  const big = 'a'.repeat(100000);
  assert.equal(analyze({ text: big }).checkedChars, 20000);
  assert.equal(_internal.normalizeDomain('nope'), '');
  assert.equal(_internal.levenshtein('amazon', 'amaz0n'), 1);
});
