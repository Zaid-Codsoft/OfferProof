/*
 * OfferProof scoring engine.
 * Pure function, no network calls, no dependencies. Runs in the browser and in Node.
 * analyze({ text, senderEmail, company }) -> { score, verdict, flags, positives }
 * score: 0 (looks clean) .. 100 (almost certainly a scam)
 */
(function (root) {
  'use strict';

  const FREE_MAIL = [
    'gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'outlook.com', 'hotmail.com',
    'live.com', 'msn.com', 'aol.com', 'icloud.com', 'me.com', 'proton.me', 'protonmail.com',
    'gmx.com', 'mail.com', 'yandex.com', 'zoho.com', 'tutanota.com',
  ];

  // Each rule: id, title, why (shown to user), weight, patterns (case-insensitive regex sources).
  const RULES = [
    {
      id: 'upfront-fee', weight: 34, cat: 'Money',
      title: 'Asks you to pay to get the job',
      why: 'Real employers never charge a registration, training, onboarding or security fee.',
      patterns: [
        '(registration|training|onboarding|processing|joining|activation|enrol+ment|application|visa|kit)\\s*(fee|fees|charges?|amount)',
        'security\\s*(deposit|amount|fee)',
        'refundable\\s*(deposit|fee|amount)',
        'pay\\s+(a\\s+)?(small\\s+)?(one[- ]time\\s+)?(fee|amount|deposit)',
        'fee[s]?\\s+(jama|jamaa|ada)\\s*(karni|karein|karo|karen)',
        'pehle\\s+(fee|payment|paise)',
      ],
    },
    {
      id: 'wallet-transfer', weight: 22, cat: 'Money',
      title: 'Payment through mobile wallet, gift card or crypto',
      why: 'Scammers prefer channels that cannot be reversed: JazzCash, Easypaisa, gift cards, USDT, Bitcoin.',
      patterns: [
        'jazz\\s*cash', 'easy\\s*paisa', 'gift\\s*cards?', 'itunes\\s*card', 'google\\s*play\\s*card',
        '\\busdt\\b', '\\bbitcoin\\b', '\\bbtc\\b', 'crypto\\s*(wallet|transfer|payment)', 'binance',
        'western\\s*union', 'money\\s*gram', 'zelle', 'cash\\s*app',
      ],
    },
    {
      id: 'cheque-equipment', weight: 30, cat: 'Money',
      title: 'Fake cheque or equipment purchase setup',
      why: 'A common trick: they send a cheque, you buy "equipment" from their vendor, the cheque bounces.',
      patterns: [
        '(send|mail|deposit)\\s+(you\\s+)?(a\\s+)?(cheque|check)',
        '(purchase|buy)\\s+(your\\s+)?(own\\s+)?(equipment|laptop|software|supplies)\\s+(from|through)\\s+(our|the|a)\\s+(approved|certified|designated)?\\s*vendor',
        'approved\\s+vendor', 'designated\\s+vendor',
        '(equipment|laptop)\\s+(will\\s+be\\s+)?reimburs',
        'reimburs\\w*\\s+(you\\s+)?(for\\s+)?(the\\s+)?(equipment|laptop|software)',
      ],
    },
    {
      id: 'task-scam', weight: 30, cat: 'Job type',
      title: 'Task or "like and earn" scheme',
      why: 'Paying you to like videos, rate products or "boost orders" is the classic task scam. Small payouts come first, then you are asked to deposit.',
      patterns: [
        '(like|subscribe\\s+to|rate|review|follow)\\s+(youtube\\s+)?(videos?|products?|channels?|hotels?|apps?)\\s+(and|to)\\s+(earn|get\\s+paid|make)',
        'boost\\s+(orders?|products?|ratings?)', 'complete\\s+\\d+\\s+tasks', 'task\\s*(based)?\\s*(job|work|commission)',
        'commission\\s+(per|on\\s+each)\\s+task', 'optimi[sz]e\\s+(apps?|products?)\\s+data',
        'ghar\\s+baith(e|ay)\\s+(kamai|kamayen|kamaein|earn)', 'rozana\\s+\\d+',
        'daily\\s+(earning|income|profit)\\s+(of\\s+)?(rs\\.?|pkr|\\$)',
      ],
    },
    {
      id: 'reshipping', weight: 28, cat: 'Job type',
      title: 'Reshipping or money-moving role',
      why: 'Receiving packages or money and forwarding them makes you part of fraud, sometimes with legal risk to you.',
      patterns: [
        'reship', 'package\\s+(handler|forward|inspector)', 'forward\\s+(the\\s+)?(packages?|parcels?)',
        'receive\\s+(packages?|parcels?)\\s+at\\s+(your\\s+)?home',
        '(payment|financial)\\s+(processing|transfer)\\s+(agent|assistant|representative)',
        'transfer\\s+(the\\s+)?(funds|money)\\s+to', 'use\\s+your\\s+(own\\s+)?bank\\s+account\\s+to\\s+(receive|transfer)',
      ],
    },
    {
      id: 'chat-move', weight: 16, cat: 'Contact',
      title: 'Moves the conversation to WhatsApp, Telegram or Signal',
      why: 'Recruiters at real companies use company email and proper interview tools, not a stranger\'s chat app.',
      patterns: [
        'whats\\s*app', 'telegram', '\\bsignal\\s+app\\b', '\\bwickr\\b', 'add\\s+me\\s+on', 'text\\s+me\\s+(on|at)',
        'contact\\s+(me|us|our\\s+hr)\\s+(on|via)\\s+(whats|tele)', '\\bt\\.me\\/', 'wa\\.me\\/',
      ],
    },
    {
      id: 'chat-interview', weight: 18, cat: 'Process',
      title: 'Interview by text chat or no interview at all',
      why: 'Hiring without a real conversation, or "interviews" done over chat, is a strong scam signal.',
      patterns: [
        'interview\\s+(will\\s+be\\s+)?(conducted\\s+)?(via|over|on|through)\\s+(chat|text|whats\\s*app|telegram|google\\s+hangouts|teams\\s+chat)',
        'no\\s+interview', 'without\\s+(an?\\s+)?interview', 'hired\\s+immediately', 'instant\\s+(hiring|selection|joining)',
        'you\\s+have\\s+been\\s+(selected|shortlisted)\\s+(based\\s+on|from)\\s+(your\\s+)?(resume|cv|profile)\\s+(on|from)',
      ],
    },
    {
      id: 'early-pii', weight: 20, cat: 'Data',
      title: 'Wants sensitive personal data too early',
      why: 'CNIC/SSN, bank details, card numbers or OTP codes are never needed before a signed offer and proper onboarding.',
      patterns: [
        '\\bcnic\\b', 'social\\s+security', '\\bssn\\b', 'bank\\s+(account\\s+)?(details|number|login|statement)',
        '(debit|credit)\\s+card', '\\botp\\b', 'verification\\s+code', 'copy\\s+of\\s+(your\\s+)?(id|passport|driver)',
        'id\\s+card\\s+(front\\s+and\\s+back|picture|photo|copy)', 'date\\s+of\\s+birth\\s+and',
      ],
    },
    {
      id: 'urgency', weight: 10, cat: 'Pressure',
      title: 'Pressure to act fast',
      why: 'Urgency stops you from checking. Real offers give you time.',
      patterns: [
        'within\\s+(24|48|12|2|1)\\s*(hours|hrs|h)\\b', 'limited\\s+(seats|slots|positions)', 'act\\s+(now|fast|quickly)',
        'urgent(ly)?\\s+(hiring|required|need)', 'respond\\s+immediately', 'offer\\s+expires', 'only\\s+today', 'last\\s+chance',
        'jaldi\\s+(karein|karo|karen)',
      ],
    },
    {
      id: 'vague-easy', weight: 12, cat: 'Job type',
      title: 'No skills needed, high pay, work from home',
      why: 'High pay for no experience is the bait in most fake remote jobs.',
      patterns: [
        'no\\s+(experience|skills?|qualification)s?\\s+(required|needed|necessary)', 'anyone\\s+can\\s+(do|apply|join)',
        'students?\\s*,?\\s*(and\\s+)?housewives', 'part[- ]time\\s+(work|job)\\s+from\\s+(home|mobile)',
        'work\\s+(only\\s+)?\\d+\\s*(-|to)?\\s*\\d*\\s*hours?\\s+(a|per)\\s+day', 'earn\\s+(up\\s+to\\s+)?(\\$|rs\\.?|pkr)\\s*\\d',
        'just\\s+(a|your)\\s+(phone|mobile|smartphone)',
      ],
    },
    {
      id: 'guarantee', weight: 10, cat: 'Pressure',
      title: 'Guaranteed income or "100% genuine" claims',
      why: 'Legitimate employers rarely promise guarantees or insist they are genuine.',
      patterns: [
        'guaranteed\\s+(income|salary|earning|job|placement)', '100\\s*%\\s*(genuine|real|legit|guaranteed|safe)',
        'not\\s+a\\s+scam', 'no\\s+(risk|investment)\\s+(involved|required)', 'risk[- ]free',
      ],
    },
    {
      id: 'investment', weight: 24, cat: 'Money',
      title: 'Asks you to invest or deposit to unlock earnings',
      why: 'If earning requires you to put money in first, it is an investment scheme, not a job.',
      patterns: [
        '(deposit|invest|recharge|top[- ]?up)\\s+(to|and)\\s+(unlock|withdraw|start|earn|continue)',
        'withdraw(al)?\\s+(fee|tax|charges)', 'minimum\\s+(deposit|investment|recharge)', 'vip\\s+(level|package|plan)',
        'upgrade\\s+your\\s+(account|level)\\s+to', 'negative\\s+balance',
      ],
    },
  ];

  const POSITIVES = [
    { id: 'process', title: 'Describes a normal hiring process', patterns: ['(technical|coding|panel|final)\\s+(interview|round|assessment)', 'video\\s+(call|interview)\\s+with', 'hiring\\s+manager', 'reference\\s+check'] },
    { id: 'specific-skills', title: 'Lists specific skills or experience', patterns: ['\\d\\+?\\s*years?\\s+(of\\s+)?experience', 'experience\\s+(with|in)\\s+[a-z]', 'proficien(t|cy)\\s+in', 'degree\\s+in'] },
    { id: 'contract', title: 'Mentions a written contract or formal offer letter', patterns: ['(employment|written)\\s+contract', 'offer\\s+letter\\s+(will|after)', 'signed\\s+(contract|agreement)'] },
  ];

  function compile(list) {
    return list.map((r) => Object.assign({}, r, { res: r.patterns.map((p) => new RegExp(p, 'i')) }));
  }
  const C_RULES = compile(RULES);
  const C_POS = compile(POSITIVES);

  function snippet(text, idx, len) {
    const start = Math.max(0, idx - 30);
    const end = Math.min(text.length, idx + len + 30);
    return (start > 0 ? '…' : '') + text.slice(start, end).replace(/\s+/g, ' ').trim() + (end < text.length ? '…' : '');
  }

  function firstMatch(text, res) {
    for (const re of res) {
      const m = re.exec(text);
      if (m) return { index: m.index, match: m[0] };
    }
    return null;
  }

  function normalizeDomain(email) {
    const e = String(email || '').trim().toLowerCase();
    const at = e.lastIndexOf('@');
    if (at < 1 || at === e.length - 1) return '';
    return e.slice(at + 1).replace(/[^a-z0-9.-]/g, '');
  }

  function slug(s) {
    return String(s || '').toLowerCase().replace(/\b(inc|llc|ltd|limited|pvt|private|corp|corporation|co|company|group|plc|gmbh)\b/g, '').replace(/[^a-z0-9]/g, '');
  }

  // Distance used to catch look-alike domains such as amaz0n-careers or micros0ft-hr.
  function levenshtein(a, b) {
    if (a === b) return 0;
    const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = dp[j];
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return dp[b.length];
  }

  function emailFlags(email, company) {
    const out = [];
    const domain = normalizeDomain(email);
    if (!email || !String(email).trim()) return out;
    if (!domain) {
      out.push({ id: 'bad-email', weight: 6, cat: 'Contact', title: 'Sender address looks malformed', why: 'Check the full address the message came from.', evidence: String(email) });
      return out;
    }
    if (FREE_MAIL.includes(domain)) {
      out.push({ id: 'free-mail', weight: 18, cat: 'Contact', title: 'Recruiter writes from a free email account', why: 'Company recruiters use the company domain. ' + domain + ' is a free inbox anyone can create.', evidence: email });
      return out;
    }
    const co = slug(company);
    const base = domain.split('.').slice(0, -1).join('');
    const label = slug(base.replace(/(careers?|jobs?|hr|hiring|recruit(ment|ing)?|team|official|global|online|work|remote)/g, ''));
    if (co && co.length >= 3) {
      if (!base.includes(co)) {
        const d = levenshtein(label, co);
        if (d > 0 && d <= 2) {
          out.push({ id: 'lookalike', weight: 26, cat: 'Contact', title: 'Domain imitates the company name', why: '"' + domain + '" is a near copy of "' + company + '". Look-alike domains are used for impersonation.', evidence: email });
        } else {
          out.push({ id: 'domain-mismatch', weight: 12, cat: 'Contact', title: 'Email domain does not match the company', why: 'The message claims to be from ' + company + ' but comes from ' + domain + '.', evidence: email });
        }
      } else if (/(careers?|jobs?|hr|hiring|recruit)/.test(base) && base !== co) {
        out.push({ id: 'suffix-domain', weight: 8, cat: 'Contact', title: 'Company name plus "careers" or "hr" domain', why: 'Domains like company-careers.com are often registered by scammers. Check the official site lists it.', evidence: email });
      }
    }
    return out;
  }

  function payFlag(text) {
    // Catches "$45/hour" or "$900 per week" next to no-experience language.
    const re = /(\$|usd\s*)(\d{2,4})(?:\.\d+)?\s*(?:\/|per|an|a)\s*(hour|hr)\b/i;
    const m = re.exec(text);
    if (m && Number(m[2]) >= 35 && /no\s+(experience|skills?)|entry[- ]level|data\s+entry|anyone\s+can/i.test(text)) {
      return { id: 'pay-mismatch', weight: 16, cat: 'Money', title: 'Pay is far above the level of the work', why: m[0] + ' for entry-level or no-experience work is not realistic.', evidence: snippet(text, m.index, m[0].length) };
    }
    return null;
  }

  function verdictFor(score, flagCount) {
    if (score >= 60) return { level: 'scam', label: 'Very likely a scam', advice: 'Do not pay, do not share documents, stop replying. Report the post to the site where you found it.' };
    if (score >= 30) return { level: 'risky', label: 'Serious warning signs', advice: 'Verify independently before going further: find the company\'s official careers page and contact them through it, not through this message.' };
    if (flagCount > 0) return { level: 'caution', label: 'A few things to check', advice: 'Nothing conclusive, but confirm the points below before sharing personal details.' };
    return { level: 'clean', label: 'No common scam patterns found', advice: 'That is not proof it is real. Still verify the company and never pay to get a job.' };
  }

  function analyze(input) {
    const text = String((input && input.text) || '').slice(0, 20000);
    const senderEmail = String((input && input.senderEmail) || '').slice(0, 320);
    const company = String((input && input.company) || '').slice(0, 120);

    const flags = [];
    for (const r of C_RULES) {
      const m = firstMatch(text, r.res);
      if (m) flags.push({ id: r.id, weight: r.weight, cat: r.cat, title: r.title, why: r.why, evidence: snippet(text, m.index, m.match.length) });
    }
    const pf = payFlag(text);
    if (pf) flags.push(pf);
    flags.push(...emailFlags(senderEmail, company));
    // Flags from other checks (e.g. a broken signed proof) join the same score.
    const extra = Array.isArray(input && input.extraFlags) ? input.extraFlags : [];
    for (const f of extra) if (f && typeof f.weight === 'number') flags.push(f);

    const positives = [];
    for (const p of C_POS) {
      const m = firstMatch(text, p.res);
      if (m) positives.push({ id: p.id, title: p.title, evidence: snippet(text, m.index, m.match.length) });
    }

    // Diminishing combination: each flag removes part of the remaining "clean" probability.
    let clean = 1;
    for (const f of flags) clean *= 1 - f.weight / 100;
    let score = Math.round((1 - clean) * 100);
    // Positives soften only weak evidence; they cannot cancel a payment demand.
    const hardMoney = flags.some((f) => f.cat === 'Money' && f.weight >= 22);
    if (!hardMoney) score = Math.max(0, score - positives.length * 6);
    score = Math.min(100, score);

    flags.sort((a, b) => b.weight - a.weight);
    return { score, verdict: verdictFor(score, flags.length), flags, positives, checkedChars: text.length };
  }

  const api = { analyze, RULES, _internal: { levenshtein, normalizeDomain, slug } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OfferProof = api;
})(typeof self !== 'undefined' ? self : this);
