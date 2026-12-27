'use strict';
/*
 * OfferProof server. Zero dependencies (Node 20+).
 *  GET /                  -> the app (dist/index.html)
 *  GET /api/hiring-txt    -> fetches https://<domain>/.well-known/hiring.txt for the browser, with SSRF guards
 *  GET /healthz           -> ok
 * Env: PORT (default 8080), HOST (default 0.0.0.0)
 */
const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns').promises;
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BYTES = 16 * 1024;
const TIMEOUT_MS = 5000;
const CACHE_MS = 10 * 60 * 1000;
const RATE = { windowMs: 60 * 1000, max: 30 };
const APP_FILE = path.join(__dirname, '..', 'dist', 'index.html');

const cache = new Map(); // domain -> { at, status, body }
const hits = new Map(); // ip -> { start, n }

function validDomain(d) {
  const s = String(d || '').trim().toLowerCase();
  // The last label must contain a letter, which rules out raw IPv4 addresses.
  return /^[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})*\.[a-z0-9-]*[a-z][a-z0-9-]*$/.test(s) && s.length <= 253 && !s.endsWith('.local') && !s.endsWith('.internal') ? s : null;
}

// Blocks loopback, private, link-local, CGNAT, multicast and other non-public ranges (IPv4 and IPv6).
function isPublicIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (net.isIPv6(ip)) {
    const s = ip.toLowerCase();
    if (s === '::' || s === '::1') return false;
    if (s.startsWith('::ffff:')) return isPublicIp(s.slice(7));
    if (/^f[cd]/.test(s) || /^fe[89ab]/.test(s) || s.startsWith('ff')) return false;
    return true;
  }
  return false;
}

function rateLimited(ip) {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.start > RATE.windowMs) { hits.set(ip, { start: now, n: 1 }); return false; }
  h.n += 1;
  return h.n > RATE.max;
}

async function fetchHiringTxt(domain) {
  const addrs = await dns.lookup(domain, { all: true });
  const safe = addrs.find((a) => isPublicIp(a.address));
  if (!safe || addrs.some((a) => !isPublicIp(a.address))) throw Object.assign(new Error('Domain resolves to a non-public address'), { code: 400 });
  return new Promise((resolve, reject) => {
    const req = https.get({
      host: domain,
      servername: domain,
      path: '/.well-known/hiring.txt',
      headers: { 'user-agent': 'OfferProof/1 (+hiring.txt verifier)', accept: 'text/plain' },
      timeout: TIMEOUT_MS,
      // Pin the connection to the address we already checked (prevents DNS rebinding).
      lookup: (_h, _o, cb) => cb(null, safe.address, safe.family),
    }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return resolve({ status: res.statusCode === 404 ? 404 : 502, body: '' }); }
      let size = 0; const chunks = [];
      res.on('data', (c) => { size += c.length; if (size > MAX_BYTES) { req.destroy(); reject(Object.assign(new Error('hiring.txt too large'), { code: 502 })); } else chunks.push(c); });
      res.on('end', () => resolve({ status: 200, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('Timed out'), { code: 504 })));
    req.on('error', reject);
  });
}

// Shared by the Node server and the Netlify/Vercel functions. Returns { status, body }.
async function lookupHiringTxt(rawDomain) {
  const domain = validDomain(rawDomain);
  if (!domain) return { status: 400, body: 'Invalid domain' };
  const c = cache.get(domain);
  if (c && Date.now() - c.at < CACHE_MS) return { status: c.status, body: c.body };
  try {
    const r = await fetchHiringTxt(domain);
    const out = { status: r.status, body: r.body || (r.status === 404 ? 'No hiring.txt published' : 'Upstream error') };
    cache.set(domain, { at: Date.now(), status: out.status, body: out.body });
    return out;
  } catch (e) {
    return { status: typeof e.code === 'number' ? e.code : 502, body: 'Could not fetch hiring.txt' };
  }
}

function send(res, status, body, type) {
  res.writeHead(status, {
    'content-type': type || 'text/plain; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': status === 200 ? 'public, max-age=300' : 'no-store',
  });
  res.end(body);
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  if (url.pathname === '/healthz') return send(res, 200, 'ok');
  if (url.pathname === '/' || url.pathname === '/index.html') {
    try { return send(res, 200, fs.readFileSync(APP_FILE), 'text/html; charset=utf-8'); }
    catch (e) { return send(res, 500, 'Run "node build.js" first'); }
  }
  if (url.pathname === '/api/hiring-txt') {
    const ip = req.socket.remoteAddress || 'unknown';
    if (rateLimited(ip)) return send(res, 429, 'Too many requests');
    const r = await lookupHiringTxt(url.searchParams.get('domain'));
    return send(res, r.status, r.body);
  }
  return send(res, 404, 'Not found');
}

if (require.main === module) {
  http.createServer((req, res) => handle(req, res).catch(() => send(res, 500, 'Server error'))).listen(PORT, HOST, () => {
    console.log('OfferProof listening on http://' + HOST + ':' + PORT);
  });
}

module.exports = { validDomain, isPublicIp, handle, lookupHiringTxt };
