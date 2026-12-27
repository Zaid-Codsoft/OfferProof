'use strict';
// Vercel Function: GET /api/hiring-txt?domain=example.com
const { lookupHiringTxt } = require('../server/server.js');

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.statusCode = 405; return res.end('Method not allowed'); }
  const domain = new URL(req.url, 'http://localhost').searchParams.get('domain');
  const r = await lookupHiringTxt(domain);
  res.statusCode = r.status;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('cache-control', r.status === 200 ? 'public, max-age=300' : 'no-store');
  res.end(r.body);
};
