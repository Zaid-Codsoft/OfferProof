'use strict';
// Netlify Function: GET /api/hiring-txt?domain=example.com (routed by netlify.toml)
const { lookupHiringTxt } = require('../../server/server.js');

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') return { statusCode: 405, body: 'Method not allowed' };
  const r = await lookupHiringTxt((event.queryStringParameters || {}).domain);
  return {
    statusCode: r.status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': r.status === 200 ? 'public, max-age=300' : 'no-store' },
    body: r.body,
  };
};
