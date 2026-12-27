# What still needs setting up

Everything in this repo runs today with no accounts or keys. The items below are the parts that need an outside service. They are listed in the order I would do them.

## 1. GitHub (done)

The code is at https://github.com/Zaid-Codsoft/OfferProof. It was created as a private repo; switch it to public under Settings if you want.

## 2. Deploy (needed for the automatic domain check)

The hosted demo cannot fetch other websites, so in the demo the candidate does the last step themselves: they open `hiring.txt`. With the server running, OfferProof checks the key automatically.

- **Netlify (ready):** Add new site → Import from GitHub → pick `OfferProof`. `netlify.toml` already sets the build (`node build.js`), the publish folder (`dist`) and the `/api/hiring-txt` function. No settings to fill in.
- **Vercel (ready):** Add New → Project → import `OfferProof`. `vercel.json` sets the build and output folder, and `api/hiring-txt.js` is picked up as a function. No settings to fill in.
- **Render, Railway or Fly.io:** start command `node build.js && node server/server.js`. Set `PORT` if the host requires it. No database is needed.
- **Any VPS:** run the same command under `pm2` or `systemd`, behind Caddy or Nginx for HTTPS.
- Add a custom domain, for example `offerproof.app`. Then publish **your own** `hiring.txt` on it, so the project uses its own method from day one.

## 3. Payments (for the Company plan)

Stripe and PayPal do not onboard Pakistan-based accounts directly. These options work from Pakistan:

- **Paddle** or **Lemon Squeezy** (merchant of record: they handle global tax and pay out to Payoneer or a bank). Best fit for $9 per recruiter seat subscriptions.
- **Stripe via a US LLC** (Stripe Atlas or a similar service), if you form one later.
- Integration point: add `POST /api/billing/webhook` in `server/server.js` and a `plan` field on company accounts (see 4). Gate seats above 1 recruiter behind an active subscription.

## 4. Accounts and a database (for teams, alerts and analytics)

v1 keeps the company key only in the browser, which is the safest default. Team features need:

- **Auth:** email magic links (Resend or Postmark for sending), or Google sign-in.
- **Database:** Postgres (Neon or Supabase free tiers). Tables: `companies(domain, verified_at, plan)`, `recruiters(company_id, email, key_id)`, `verifications(kid, at, result)` (counts only, no message text).
- **Domain ownership check:** before showing a company as "verified", confirm it controls the domain with a DNS TXT record `offerproof-verify=<token>`. Use Node's `dns.resolveTxt`, which needs no service.
- **Impersonation alerts:** when a proof claims `iss=acme.com` but its `kid` is not in acme.com's `hiring.txt`, record it and email the company.

## 5. Community scam reports (later, needs moderation)

Hash phone numbers and wallet IDs on the device before upload, never store raw message text, and require two independent reports before anything is shown publicly. Get legal advice on takedown handling first.

## 6. Distribution partners (no code)

University career offices and placement cells, smaller job boards (regional ones such as Rozee), and digital-rights NGOs. Offer them the checker for free, and ask the companies that hire from them to sign their offers.

## 7. Browser extension (later)

Reuse `engine.js` and `proof.js` unchanged in a Manifest V3 extension. It would add a "Check with OfferProof" button on LinkedIn, Indeed and Gmail.
