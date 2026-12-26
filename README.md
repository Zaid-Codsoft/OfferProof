# OfferProof

A trust layer for job offers and recruiter messages.

1. **Check:** anyone pastes a job post, recruiter email or WhatsApp message and gets a 0 to 100 scam risk score. Each red flag comes with the exact line that triggered it. The detection rules cover global scams and South Asian ones: JazzCash or Easypaisa fees, "ghar baithe kamai" task scams, and Roman Urdu phrasing.
2. **Proof:** a company signs its offers and interview invites with its own key and publishes the public key at `https://<domain>/.well-known/hiring.txt`. A candidate pastes the message, and OfferProof shows whether the offer really came from that company and was not changed.

Job scam checkers that guess from text already exist. What is new here is proof issued by the employer and tied to its own domain.

## Run it

```bash
node build.js                         # builds dist/index.html (one self-contained file)
node --test engine.test.js proof.test.js server/server.test.js
node server/server.js                 # http://localhost:8080 (PORT to change)
```

You can also open `dist/index.html` directly in a browser. Everything works except the automatic domain check, which needs the server.

Requires Node 20 or newer. There are no npm dependencies.

## Files

| File | What it is |
|---|---|
| `engine.js` | Rule-based scam scoring. A pure function that works in the browser and in Node. |
| `proof.js` | Signing and verification with ECDSA P-256 through WebCrypto, plus the `hiring.txt` format |
| `app.js` | UI logic: the checker and the "For companies" page |
| `page.html` | Page template. `build.js` inlines the three scripts into it. |
| `server/server.js` | Zero-dependency server. It serves the app and fetches `hiring.txt`, with guards against server-side request forgery (SSRF). |
| `SETUP.md` | Everything that still needs an outside account or integration |

## hiring.txt format

```
# hiring.txt for example.com (OfferProof v1)
key: <16-hex key id> <base64url raw P-256 public key>
channels: careers@example.com, linkedin.com/company/example
never: ask for payment, ask for bank or card details, interview over chat apps
```

A domain can list several `key:` lines, for example one per recruiting team, or old and new keys during a rotation.

## Proof format

```
-----BEGIN OFFERPROOF-----
base64url(canonical JSON payload) . base64url(ECDSA signature)
-----END OFFERPROOF-----
```

The payload fields are `v, iss (domain), by (recruiter), kid, pub, to (candidate), role, terms, iat, exp`. The JSON is canonical, with a fixed key order, so any edit breaks the signature. Lines are wrapped at 64 characters so the proof survives email and chat apps. Quoted replies (`> `) still verify.

## Business model

- Free for job seekers.
- Companies pay $9 per recruiter per month for branded verify pages, team key management and impersonation alerts. One recruiter is free.
- Job boards and universities pay per scan through an API. They can also show "Signed by employer" on listings.
