/*
 * OfferProof signed proofs.
 * A company publishes an ECDSA P-256 public key at https://<domain>/.well-known/hiring.txt.
 * Recruiters sign offer details in the browser. Candidates paste the message and the proof is verified.
 * Uses WebCrypto only (browser and Node 20+). No network calls in this file.
 */
(function (root) {
  'use strict';

  const subtle = (globalThis.crypto && globalThis.crypto.subtle) || null;
  const ALG = { name: 'ECDSA', namedCurve: 'P-256' };
  const SIGN = { name: 'ECDSA', hash: 'SHA-256' };
  const BEGIN = '-----BEGIN OFFERPROOF-----';
  const END = '-----END OFFERPROOF-----';
  const FIELDS = ['v', 'iss', 'by', 'kid', 'pub', 'to', 'role', 'terms', 'iat', 'exp'];

  function need() {
    if (!subtle) throw new Error('This browser does not support WebCrypto. Use a recent Chrome, Edge, Firefox or Safari.');
  }

  function b64u(bytes) {
    let s = '';
    const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64u(str) {
    if (!/^[A-Za-z0-9_-]*$/.test(str)) throw new Error('bad base64');
    const s = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const enc = (s) => new TextEncoder().encode(s);
  const dec = (b) => new TextDecoder().decode(b);

  async function sha256hex(bytes) {
    const h = new Uint8Array(await subtle.digest('SHA-256', bytes));
    return Array.from(h, (x) => x.toString(16).padStart(2, '0')).join('');
  }

  // Canonical JSON: fixed key order, so the same payload always signs to the same bytes.
  function canonical(p) {
    const o = {};
    for (const k of FIELDS) if (p[k] !== undefined) o[k] = p[k];
    return JSON.stringify(o);
  }

  function cleanDomain(d) {
    const s = String(d || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) || s.length > 253) throw new Error('Enter a valid company domain, like example.com');
    return s;
  }

  async function generateKey() {
    need();
    const kp = await subtle.generateKey(ALG, true, ['sign', 'verify']);
    const raw = new Uint8Array(await subtle.exportKey('raw', kp.publicKey));
    const priv = await subtle.exportKey('jwk', kp.privateKey);
    const pub = b64u(raw);
    const kid = (await sha256hex(raw)).slice(0, 16);
    return { kid, pub, privateJwk: priv };
  }

  function hiringTxt(domain, key, opts) {
    const d = cleanDomain(domain);
    const o = opts || {};
    const lines = [
      '# hiring.txt for ' + d + ' (OfferProof v1)',
      '# Publish this file at https://' + d + '/.well-known/hiring.txt',
      'key: ' + key.kid + ' ' + key.pub,
    ];
    if (o.channels) lines.push('channels: ' + String(o.channels).replace(/[\r\n]+/g, ' ').trim());
    lines.push('never: ' + (o.never ? String(o.never).replace(/[\r\n]+/g, ' ').trim() : 'ask for payment, ask for bank or card details, interview over chat apps'));
    return lines.join('\n') + '\n';
  }

  // Parses a hiring.txt file into { keys: [{kid,pub}], channels, never }.
  function parseHiringTxt(text) {
    const out = { keys: [], channels: '', never: '' };
    for (const line of String(text || '').split(/\r?\n/)) {
      const m = /^\s*(key|channels|never)\s*:\s*(.+?)\s*$/i.exec(line);
      if (!m) continue;
      const k = m[1].toLowerCase();
      if (k === 'key') {
        const [kid, pub] = m[2].split(/\s+/);
        if (/^[0-9a-f]{16}$/.test(kid || '') && /^[A-Za-z0-9_-]{40,}$/.test(pub || '')) out.keys.push({ kid, pub });
      } else out[k] = m[2];
    }
    return out;
  }

  async function sign(input, privateJwk, key) {
    need();
    const p = {
      v: 1,
      iss: cleanDomain(input.domain),
      by: String(input.recruiter || '').trim().slice(0, 200),
      kid: key.kid,
      pub: key.pub,
      to: String(input.candidate || '').trim().slice(0, 200),
      role: String(input.role || '').trim().slice(0, 200),
      terms: String(input.terms || '').trim().slice(0, 1500),
      iat: Math.floor((input.now || Date.now()) / 1000),
    };
    if (!p.role) throw new Error('Role is required');
    if (!p.to) throw new Error('Candidate name or email is required');
    const days = Number(input.validDays || 30);
    if (days > 0) p.exp = p.iat + Math.round(Math.min(days, 365) * 86400);
    const pk = await subtle.importKey('jwk', privateJwk, ALG, false, ['sign']);
    const body = canonical(p);
    const sig = new Uint8Array(await subtle.sign(SIGN, pk, enc(body)));
    const token = b64u(enc(body)) + '.' + b64u(sig);
    // Wrap at 64 chars so it survives email and chat apps.
    return BEGIN + '\n' + token.match(/.{1,64}/g).join('\n') + '\n' + END;
  }

  function extract(text) {
    const s = String(text || '');
    const a = s.indexOf(BEGIN);
    if (a < 0) return null;
    const b = s.indexOf(END, a);
    if (b < 0) return { error: 'The proof block is cut off. Ask the sender to paste it again in full.' };
    return { token: s.slice(a + BEGIN.length, b).replace(/[\s>]+/g, '') };
  }

  // Returns { found:false } or { found:true, status:'valid'|'invalid'|'expired'|'malformed', payload, reason }
  async function verify(text, opts) {
    const ex = extract(text);
    if (!ex) return { found: false };
    if (ex.error) return { found: true, status: 'malformed', reason: ex.error };
    need();
    const parts = ex.token.split('.');
    if (parts.length !== 2) return { found: true, status: 'malformed', reason: 'The proof block is not in the right format.' };
    let payload, bodyBytes, sig;
    try {
      bodyBytes = unb64u(parts[0]);
      sig = unb64u(parts[1]);
      payload = JSON.parse(dec(bodyBytes));
    } catch (e) {
      return { found: true, status: 'malformed', reason: 'The proof block is damaged or was edited.' };
    }
    if (!payload || payload.v !== 1 || typeof payload.pub !== 'string' || typeof payload.iss !== 'string') {
      return { found: true, status: 'malformed', reason: 'Unknown proof version.' };
    }
    if (canonical(payload) !== dec(bodyBytes)) {
      return { found: true, status: 'invalid', payload, reason: 'The proof contents were rearranged or edited after signing.' };
    }
    let raw;
    try { raw = unb64u(payload.pub); } catch (e) { return { found: true, status: 'malformed', reason: 'Bad public key.' }; }
    const kid = (await sha256hex(raw)).slice(0, 16);
    if (kid !== payload.kid) return { found: true, status: 'invalid', payload, reason: 'The key ID does not match the key inside the proof.' };
    let ok = false;
    try {
      const pk = await subtle.importKey('raw', raw, ALG, false, ['verify']);
      ok = await subtle.verify(SIGN, pk, sig, bodyBytes);
    } catch (e) { ok = false; }
    if (!ok) return { found: true, status: 'invalid', payload, reason: 'The signature does not match. Someone changed the offer after it was signed, or forged it.' };
    const now = Math.floor(((opts && opts.now) || Date.now()) / 1000);
    if (payload.exp && now > payload.exp) return { found: true, status: 'expired', payload, reason: 'This proof has expired. Ask the company for a fresh one.' };
    return { found: true, status: 'valid', payload };
  }

  // Checks a verified payload against the company's published hiring.txt contents.
  function matchDomainFile(payload, hiringText) {
    const f = parseHiringTxt(hiringText);
    const hit = f.keys.find((k) => k.kid === payload.kid && k.pub === payload.pub);
    return { listed: !!hit, keys: f.keys.length, channels: f.channels, never: f.never };
  }

  const api = { generateKey, hiringTxt, parseHiringTxt, sign, verify, extract, matchDomainFile, cleanDomain, BEGIN, END };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OfferProofSign = api;
})(typeof self !== 'undefined' ? self : this);
