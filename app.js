{
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = self.OfferProofSign;
  const KEY_STORE = 'offerproof.companyKey.v1';
  const SAMPLES = [
    { text: 'Assalam o Alaikum! Ghar baithe kamai karein. Like YouTube videos and earn Rs 3000 daily. Students and housewives can join. Registration fee sirf Rs 1500 JazzCash pe bhejein, refundable. 100% genuine. Limited seats, jaldi karein. Contact our HR on WhatsApp: wa.me/923000000000', email: '', co: '' },
    { text: 'Congratulations! You have been selected based on your resume on Indeed for a remote Data Entry Clerk position. No experience required, $45/hour, 4 hours a day. The interview will be conducted via Telegram chat. After hiring we will send you a check to purchase your equipment from our approved vendor. Please reply within 24 hours with your bank account details.', email: 'hr.recruitment.dept@gmail.com', co: 'Microsoft' },
    { text: 'Hi Sara, thanks for applying to the Backend Engineer role. The next step is a 45 minute video call with the hiring manager, followed by a technical interview. The role needs 3+ years experience with PostgreSQL and Node.js. If it goes well you will receive an offer letter after reference checks.', email: 'talent@stripe.com', co: 'Stripe' },
  ];
  const UR = { scam: 'Yeh scam lagta hai. Paise na bhejein, documents na dein.', risky: 'Is mein khatray ki nishaniyan hain. Pehle company ki official website se tasdeeq karein.', caution: 'Kuch cheezen check karni hongi.', clean: 'Aam scam wali nishaniyan nahi milin, phir bhi tasdeeq zaroor karein.' };
  let last = null;
  let lastProof = null;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  };

  async function copy(text, out) {
    try { await navigator.clipboard.writeText(text); if (out) out.textContent = 'Copied'; }
    catch (e) { if (out) out.textContent = 'Copy was blocked. Select the text and copy it yourself.'; }
  }

  // ---------- views ----------
  function show(view) {
    const v = view === 'companies' ? 'companies' : 'check';
    $('v-check').hidden = v !== 'check';
    $('v-companies').hidden = v !== 'companies';
    document.querySelectorAll('header nav a[data-v]').forEach((a) => a.classList.toggle('on', a.dataset.v === v));
  }
  const route = () => { const h = location.hash.slice(1); if (h === 'companies' || h === 'check' || !h) show(h); };
  addEventListener('hashchange', route);
  route();

  // ---------- checker ----------
  function renderProof(p) {
    const box = $('proof');
    if (!p || !p.found) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.classList.toggle('bad', p.status !== 'valid');
    if (p.status === 'valid') {
      const d = p.payload;
      const url = 'https://' + d.iss + '/.well-known/hiring.txt';
      box.innerHTML = '<b>Signed with a key that claims ' + esc(d.iss) + '</b>' +
        '<span>For ' + esc(d.to) + ', role: ' + esc(d.role) + (d.by ? ', from ' + esc(d.by) : '') + '</span>' +
        (d.terms ? '<span>Signed terms: ' + esc(d.terms) + '</span>' : '') +
        '<span id="domainCheck">Last step: open <a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(url) + '</a> and check it lists key <code>' + esc(d.kid) + '</code>. If it does, this offer really came from ' + esc(d.iss) + ' and was not changed.</span>';
      checkDomainOnline(d);
    } else {
      box.innerHTML = '<b>' + (p.status === 'expired' ? 'Signed proof has expired' : 'Signed proof is broken') + '</b><span>' + esc(p.reason) + '</span>';
    }
  }

  // Works only when the app runs on its own server (see server/). In the hosted demo this quietly does nothing.
  async function checkDomainOnline(d) {
    try {
      const r = await fetch('/api/hiring-txt?domain=' + encodeURIComponent(d.iss), { headers: { accept: 'text/plain' } });
      if (!r.ok || !(r.headers.get('content-type') || '').startsWith('text/plain')) return;
      const m = S.matchDomainFile(d, await r.text());
      const el = $('domainCheck');
      if (!el) return;
      el.innerHTML = m.listed
        ? '<strong>Confirmed:</strong> ' + esc(d.iss) + ' publishes this key. The offer is genuine and unchanged.' + (m.never ? ' The company says it will never: ' + esc(m.never) + '.' : '')
        : '<strong>Not confirmed:</strong> ' + esc(d.iss) + ' does not publish this key. Treat the offer as fake.';
      if (!m.listed) $('proof').classList.add('bad');
    } catch (e) { /* no server available: keep the manual step */ }
  }

  function render(r) {
    last = r;
    $('score').innerHTML = r.score + '<small> / 100 risk</small>';
    $('bar').style.width = r.score + '%';
    $('verdict').textContent = r.verdict.label;
    $('advice').textContent = r.verdict.advice;
    $('advice').classList.remove('idle');
    $('results').hidden = false;
    $('rh').textContent = r.flags.length ? r.flags.length + (r.flags.length === 1 ? ' red flag' : ' red flags') + ' found' : 'No red flags found';
    $('flags').innerHTML = r.flags.length
      ? r.flags.map((f) => '<article class="flag"><div class="meta"><b class="' + (f.weight < 15 ? 'w' : '') + '">' + (f.weight >= 22 ? 'Strong signal' : f.weight >= 15 ? 'Signal' : 'Weak signal') + '</b><span>' + esc(f.cat) + '</span></div><h3>' + esc(f.title) + '</h3><p>' + esc(f.why) + '</p><q>' + esc(f.evidence) + '</q></article>').join('')
      : '<p class="empty">None of the common scam patterns appear in this message.</p>';
    $('posWrap').hidden = !r.positives.length;
    $('pos').innerHTML = r.positives.map((p) => '<article class="flag good"><div class="meta"><b>Looks normal</b></div><h3>' + esc(p.title) + '</h3><q>' + esc(p.evidence) + '</q></article>').join('');
    $('copied').textContent = '';
  }

  async function run() {
    const text = $('msg').value.trim();
    if (!text) { $('msg').focus(); $('verdict').textContent = 'Paste a message first'; return; }
    try {
      let proof = { found: false };
      try { proof = S ? await S.verify(text) : proof; } catch (e) { proof = { found: true, status: 'malformed', reason: e.message }; }
      lastProof = proof;
      const extraFlags = [];
      if (proof.found && proof.status !== 'valid') {
        extraFlags.push({ id: 'broken-proof', weight: proof.status === 'expired' ? 15 : 45, cat: 'Proof', title: proof.status === 'expired' ? 'Signed proof has expired' : 'Signed proof does not check out', why: proof.reason, evidence: 'OfferProof block in the message' });
      }
      // The signed terms are scanned too, so a demand hidden inside the proof is not missed.
      const signed = proof.payload ? '\n' + [proof.payload.role, proof.payload.terms].filter((x) => typeof x === 'string').join('\n') : '';
      const r = OfferProof.analyze({ text: text + signed, senderEmail: $('email').value, company: $('co').value, extraFlags });
      render(r);
      renderProof(proof);
      if (innerWidth < 860) $('score').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      $('verdict').textContent = 'Something went wrong checking this message';
      console.error(e);
    }
  }

  $('f').addEventListener('submit', (e) => { e.preventDefault(); run(); });
  $('clear').addEventListener('click', () => {
    for (const id of ['msg', 'email', 'co']) $(id).value = '';
    $('results').hidden = true; $('score').innerHTML = '–<small> / 100 risk</small>'; $('bar').style.width = '0';
    $('verdict').textContent = 'Waiting for a message'; $('advice').textContent = 'Paste something on the left and press Check.'; $('advice').classList.add('idle');
    renderProof(null); $('msg').focus();
  });
  document.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
    const s = SAMPLES[Number(b.dataset.s)];
    $('msg').value = s.text; $('email').value = s.email; $('co').value = s.co; run();
  }));

  async function demoBlock() {
    const k = await S.generateKey();
    return S.sign({ domain: 'example.com', recruiter: 'sara@example.com', candidate: 'Ali Khan', role: 'Backend Engineer', terms: 'PKR 450,000 a month, remote, start 1 February', validDays: 30 }, k.privateJwk, k);
  }
  const demoText = (block) => 'Hi Ali, congratulations! Your offer details are below. Please reply to this email with any questions.\n\n' + block + '\n\nSara, Talent team, Example';
  $('demoSigned').addEventListener('click', async () => {
    try { $('msg').value = demoText(await demoBlock()); $('email').value = 'sara@example.com'; $('co').value = 'Example'; run(); }
    catch (e) { $('verdict').textContent = e.message; }
  });
  $('demoForged').addEventListener('click', async () => {
    try {
      const block = await demoBlock();
      const lines = block.split('\n');
      const token = lines.slice(1, -1).join('');
      const [body, sig] = token.split('.');
      const bin = atob(body.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((body.length + 3) % 4));
      const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
      j.terms = 'PKR 450,000 a month. Pay Rs 5,000 onboarding fee by JazzCash first';
      const nb = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(j)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      $('msg').value = demoText(S.BEGIN + '\n' + (nb + '.' + sig).match(/.{1,64}/g).join('\n') + '\n' + S.END);
      $('email').value = 'sara@example.com'; $('co').value = 'Example'; run();
    } catch (e) { $('verdict').textContent = e.message; }
  });

  $('copy').addEventListener('click', () => {
    if (!last) return;
    const lines = ['OfferProof report: ' + last.score + '/100 risk, ' + last.verdict.label, UR[last.verdict.level] || '', last.verdict.advice, ''];
    if (lastProof && lastProof.found) lines.push('Signed proof: ' + lastProof.status + (lastProof.reason ? ' (' + lastProof.reason + ')' : ''));
    for (const f of last.flags) lines.push('- ' + f.title + ': "' + f.evidence + '"');
    copy(lines.join('\n'), $('copied'));
  });

  // ---------- companies ----------
  let company = null; // { domain, channels, key: {kid,pub,privateJwk} }

  function showKey() {
    if (!company) return;
    const txt = S.hiringTxt(company.domain, company.key, { channels: company.channels });
    $('kid').textContent = company.key.kid;
    $('kpath').textContent = 'https://' + company.domain + '/.well-known/hiring.txt';
    $('txt').textContent = txt;
    $('kout').hidden = false;
    $('sf').classList.remove('disabled');
    if (!$('srec').value) $('srec').placeholder = 'name@' + company.domain;
  }

  function loadSaved() {
    const raw = store.get(KEY_STORE);
    if (!raw) return;
    try {
      const c = JSON.parse(raw);
      if (c && c.domain && c.key && c.key.privateJwk) { company = c; $('cdom').value = c.domain; $('cch').value = c.channels || ''; showKey(); $('kmsg').textContent = 'Using the key saved in this browser.'; }
    } catch (e) { /* ignore broken storage */ }
  }

  $('kf').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('kmsg').className = 'msg';
    try {
      if (company && !confirmReplace()) return;
      const domain = S.cleanDomain($('cdom').value);
      company = { domain, channels: $('cch').value.trim(), key: await S.generateKey() };
      const saved = store.set(KEY_STORE, JSON.stringify(company));
      showKey();
      $('kmsg').textContent = saved ? 'Key created and saved in this browser.' : 'Key created. This browser cannot save it, so copy the key backup now.';
    } catch (err) { $('kmsg').textContent = err.message; $('kmsg').className = 'msg err'; }
  });

  let replaceArmed = false;
  function confirmReplace() {
    if (replaceArmed) { replaceArmed = false; return true; }
    replaceArmed = true;
    $('kmsg').textContent = 'You already have a key. Press Create key again to replace it. Old signed offers will stop matching your website.';
    $('kmsg').className = 'msg err';
    return false;
  }

  $('copyTxt').addEventListener('click', () => copy($('txt').textContent, $('kmsg')));
  $('copyBk').addEventListener('click', () => company && copy('OFFERPROOF-KEY-BACKUP ' + btoa(JSON.stringify(company)), $('kmsg')));
  $('restore').addEventListener('click', () => {
    $('kmsg').className = 'msg';
    try {
      const t = $('privateKey').value.trim().replace(/^OFFERPROOF-KEY-BACKUP\s+/, '');
      const c = JSON.parse(atob(t));
      if (!c.domain || !c.key || !c.key.privateJwk || !c.key.kid) throw new Error('bad');
      company = c; $('cdom').value = c.domain; $('cch').value = c.channels || '';
      store.set(KEY_STORE, JSON.stringify(c)); showKey(); $('privateKey').value = '';
      $('kmsg').textContent = 'Key restored.';
    } catch (e) { $('kmsg').textContent = 'That is not a valid key backup.'; $('kmsg').className = 'msg err'; }
  });

  $('sf').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('smsg').className = 'msg'; $('smsg').textContent = '';
    if (!company) { $('smsg').textContent = 'Create or restore your company key first.'; $('smsg').className = 'msg err'; return; }
    try {
      const block = await S.sign({ domain: company.domain, recruiter: $('srec').value, candidate: $('scand').value, role: $('srole').value, terms: $('sterms').value, validDays: $('sdays').value }, company.key.privateJwk, company.key);
      $('block').textContent = block; $('sout').hidden = false;
    } catch (err) { $('smsg').textContent = err.message; $('smsg').className = 'msg err'; }
  });
  $('copyBlock').addEventListener('click', () => copy($('block').textContent, $('smsg')));
  $('tryIt').addEventListener('click', () => {
    $('msg').value = 'Offer message from ' + (company ? company.domain : '') + '\n\n' + $('block').textContent;
    $('email').value = $('srec').value; $('co').value = '';
    location.hash = 'check'; show('check'); run(); scrollTo({ top: 0 });
  });

  loadSaved();
}
