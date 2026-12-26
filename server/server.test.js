'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { validDomain, isPublicIp } = require('./server.js');

test('domain validation', () => {
  assert.equal(validDomain('Example.COM'), 'example.com');
  for (const bad of ['', 'localhost', 'a b.com', 'x.local', 'svc.internal', '127.0.0.1', '../etc', 'http://x.com']) {
    assert.equal(validDomain(bad), null, bad);
  }
});

test('private and special addresses are blocked', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '224.0.0.1']) {
    assert.equal(isPublicIp(ip), false, ip);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) assert.equal(isPublicIp(ip), true, ip);
});
