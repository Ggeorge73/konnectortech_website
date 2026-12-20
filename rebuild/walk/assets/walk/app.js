import { services, brief } from './enquiry.js';

(() => {
  const dlg = document.getElementById('planDlg'), form = document.getElementById('planForm'), done = document.getElementById('planDone');
  const service = document.getElementById('pService');
  const labels = ['Technology integration', 'Sales and sourcing', 'Project and program delivery',
    'Product strategy', 'Implementation and adoption', 'Staffing and teaming'];
  services.forEach((name, i) => service.add(new Option(labels[i], name)));
  const open = number => {
    service.value = services[number - 1] || '';
    msg.textContent = '';
    Object.keys(checks).forEach(id => err(id, ''));
    form.hidden = false; done.hidden = true;
    if (dlg.showModal) { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    dlg.querySelector('.dlg').scrollTop = 0;
    document.getElementById('pName').focus({ preventScroll: true });
  };
  window.__openPlan = open;
  document.querySelectorAll('[data-form]').forEach(b => b.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); open(b.dataset.service);
  }));
  const close = () => dlg.close ? dlg.close() : dlg.removeAttribute('open');
  dlg.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
  const err = (id, warning) => {
    const field = document.getElementById(id);
    document.getElementById(id + 'E').textContent = warning;
    if (warning) {
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', id + 'E' + (id === 'pNeed' ? ' pNeedH' : ''));
    } else {
      field.removeAttribute('aria-invalid');
      if (id === 'pNeed') field.setAttribute('aria-describedby', 'pNeedH');
      else field.removeAttribute('aria-describedby');
    }
  };
  const checks = {
    pName: v => v ? '' : 'Please add your name.',
    pMail: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Please add a work email we can reply to.',
    pOrg: v => v ? '' : 'Please add your organization.',
    pService: v => !v || services.includes(v) ? '' : 'Please choose a service.',
    pNeed: v => brief(v).valid ? '' : 'Please add at least 10 characters of your own, excluding spaces.',
  };
  const validate = id => err(id, checks[id](document.getElementById(id).value.trim()));
  for (const id of Object.keys(checks)) {
    const field = document.getElementById(id);
    const recheck = () => { if (field.hasAttribute('aria-invalid')) validate(id); };
    field.addEventListener('input', recheck);
    field.addEventListener('blur', recheck);
  }
  // On konnectortech.com (and its Cloudflare Pages previews) the form posts to the site's /api/contact, with the fields
  // that handler accepts: name, email, organization, sector, message, deadline, page, kt_hp (spam trap) and, where the
  // build carries a bot-check site key (<meta name="kt-turnstile">), the invisible Cloudflare Turnstile token.
  const LIVE = location.protocol === 'https:' && /(^|\.)konnectortech\.com$|\.pages\.dev$/.test(location.hostname);
  const TS_KEY = (document.querySelector('meta[name=kt-turnstile]') || {}).content || '';
  let tsToken = '', tsWidget = null;
  const botCheck = () => { // loaded only when someone opens the form; no puzzle is shown
    if (!LIVE || !TS_KEY || document.getElementById('cf-turnstile-js')) return;
    const sc = document.createElement('script'); sc.id = 'cf-turnstile-js'; sc.async = true;
    sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    sc.onload = () => { try { tsWidget = window.turnstile.render(document.getElementById('pTs'), { sitekey: TS_KEY, appearance: 'interaction-only', callback: t => { tsToken = t; }, 'expired-callback': () => { tsToken = ''; } }); } catch (e) { /* the server decides */ } };
    document.head.appendChild(sc);
  };
  dlg.addEventListener('focusin', botCheck);
  // the widget may still be working (or renewing an expired token) when the visitor presses Send: wait up to 10 s for it
  const token = async () => {
    if (!LIVE || !TS_KEY) return '';
    botCheck();
    for (let i = 0; i < 40 && !tsToken; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!tsToken && tsWidget !== null) { try { tsToken = window.turnstile.getResponse(tsWidget) || ''; } catch (e) { /* not ready */ } }
    }
    return tsToken;
  };
  const msg = document.getElementById('pMsg'), btn = form.querySelector('button[type=submit]'), BTN = btn.textContent;
  const showDone = (v, live) => {
    document.getElementById('doneT').textContent = 'Thanks, ' + v.name.trim().split(/\s+/)[0] + '.';
    document.getElementById('pNote').hidden = live; document.getElementById('mailIt').hidden = live;
    form.hidden = true; done.hidden = false; done.focus();
  };
  form.addEventListener('submit', async e => {
    e.preventDefault(); msg.textContent = '';
    const v = Object.fromEntries(new FormData(form));
    if (btn.disabled) return;
    Object.keys(checks).forEach(validate);
    const bad = form.querySelector('[aria-invalid=true]');
    if (bad) { bad.focus(); return; }
    const need = v.need.trim();
    const message = (v.service || 'General project enquiry') + '\n' + need + (v.when.trim() ? '\n\nWhen does it need to land? ' + v.when.trim() : '');
    const body = `Name: ${v.name}\nWork email: ${v.email}\nOrganization: ${v.organization || '-'}\nSector: ${v.sector}\n\nWhat do you need delivered?\n${message}`;
    document.getElementById('mailIt').href = 'mailto:george@konnectortech.com?subject=' + encodeURIComponent('Delivery plan request: ' + (v.organization || v.name)) + '&body=' + encodeURIComponent(body);
    if (!LIVE) { showDone(v, false); return; } // preview: no server here, so offer the same details by email
    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: v.name.trim(), email: v.email.trim(), organization: v.organization.trim(), sector: v.sector, service: v.service, message: need, deadline: v.when.trim(), page: location.pathname, kt_hp: v.kt_hp || '', turnstileToken: await token() }) });
      if (r.status === 503) { msg.textContent = 'We could not accept your request. Your details are still here. Try again in a minute or email george@konnectortech.com.'; return; }
      if (r.status === 429) { msg.textContent = 'You have sent several requests in a short time. Please try again in a few minutes, or email george@konnectortech.com.'; return; }
      if (r.status === 400) { // the server names the fields it could not accept
        const f = ((await r.json().catch(() => ({}))).fields) || {}, ids = { name: 'pName', email: 'pMail', organization: 'pOrg', service: 'pService', message: 'pNeed' };
        Object.entries(ids).forEach(([k, id]) => { if (f[k]) err(id, f[k]); });
        const bad = form.querySelector('[aria-invalid=true]'); if (bad) { bad.focus(); return; }
        throw new Error('rejected');
      }
      if (r.status === 403) { msg.textContent = 'We could not verify the request. Please try again, or email george@konnectortech.com and we will reply within 48 hours.'; return; }
      if (!r.ok || (await r.json()).ok !== true) throw new Error('send failed');
      form.reset();
      showDone(v, true);
    } catch {
      msg.textContent = 'Something went wrong sending your request. Please email george@konnectortech.com and we will reply within 48 hours.';
    } finally {
      btn.disabled = false; btn.textContent = BTN;
      if (tsWidget !== null) { tsToken = ''; try { window.turnstile.reset(tsWidget); } catch (e) { /* optional */ } }
    }
  });
})();
(() => {
  const S = [{"n": 1, "title": "Technology Integration Specialist", "summary": "Systems integration and interoperability let your applications exchange data and act on it across vendors and platforms.", "cta": "Request an integration assessment", "covers": ["Systems integration", "Interoperability", "APIs and connectors", "Data mapping", "Workflow automation", "Device and cloud integration"], "secs": [{"h": "What needs to work together?", "c": [{"p": "We connect legacy systems, cloud applications and devices. We start with a task your team performs, trace the information it needs and identify where people still copy data or reconcile conflicting records."}, {"p": "**Systems integration** creates the connection. **Interoperability** means the receiving system understands the information and can use it correctly. We test both."}]}, {"h": "What you receive", "c": [{"ul": ["An integration assessment showing which systems can connect, where adapters are needed and which system owns each record.", "Configured connectors or APIs with rules for missing fields, duplicate records and failed transfers.", "End-to-end tests and a support guide showing how to spot and resolve exceptions."]}]}, {"h": "From approved order to invoice", "c": [{"p": "When sales approves an order, finance needs the correct customer ID, currency and total. We test that the order creates one invoice, that a retry does not create a duplicate and that staff can see when a transfer fails."}]}], "where": "Stage 03 · Build & integrate"}, {"n": 2, "title": "Technology sales and sourcing", "summary": "Buy hardware, software and licenses that fit your existing systems.", "cta": "Request a quote", "covers": ["Product selection", "Compatibility checks", "Quotes and licensing", "Delivery coordination"], "secs": [{"h": "What should you buy?", "c": [{"p": "Send a bill of materials for a quote, or describe the work your team needs to do. We compare options against your current equipment, software versions, user count and budget."}]}, {"h": "What you receive", "c": [{"ul": ["A recommended configuration with quantities, dependencies and alternatives.", "An itemized quote separating one-time purchases from recurring license costs, with availability and lead times.", "A delivery schedule and an optional scope for installation, integration and training."]}]}, {"h": "Before you order", "c": [{"p": "For a branch opening, we can check whether the proposed devices support your business applications and whether existing licenses cover the new staff. You can then decide what to reuse and what to purchase."}]}], "where": "Stage 03 · Build & integrate"}, {"n": 3, "title": "Project and program management", "summary": "Keep teams and vendors working to one schedule, budget and definition of done.", "cta": "Discuss a project", "covers": ["Delivery planning", "PMO support", "Agile and SAFe delivery", "Project recovery"], "secs": [{"h": "Who owns the next decision?", "c": [{"p": "We lead individual projects and coordinate programs that span teams, contracts and vendors. If work is already behind, we start by identifying the decisions and dependencies blocking delivery."}]}, {"h": "What you receive", "c": [{"ul": ["An integrated schedule with milestones, owners, budget assumptions and acceptance criteria.", "A risk and decision log with escalation paths and regular progress reports for sponsors.", "A recovery plan when needed, plus acceptance records and a handover checklist at close."]}]}, {"h": "When a deadline is at risk", "c": [{"p": "If a vendor delay threatens launch, we identify the affected milestones, show what can proceed in parallel and give the sponsor options with the cost and timing of each."}]}], "where": "The site office"}, {"n": 4, "title": "Product management and strategy", "summary": "Decide what to build next and measure whether it helps users.", "cta": "Plan a product workshop", "covers": ["User research", "Roadmaps", "Backlog prioritization", "Release planning"], "secs": [{"h": "Which problem is worth solving first?", "c": [{"p": "We work with users, business owners and engineering teams to understand where a product falls short. Together we choose a measurable outcome and define the smallest release that can test it."}]}, {"h": "What you receive", "c": [{"ul": ["A product brief identifying users, unmet needs and success measures.", "A prioritized roadmap and backlog with user stories and acceptance criteria.", "A release plan and a review of usage and feedback to guide the next iteration."]}]}, {"h": "Example product decision", "c": [{"p": "If customers abandon an application halfway through, we can test whether saving progress helps more people finish. Completion rates and user interviews guide the next release."}]}], "where": "Stage 01 · Discover"}, {"n": 5, "title": "Technology implementation and adoption", "summary": "Roll out new technology with tested data, trained users and a support plan.", "cta": "Plan a rollout", "covers": ["Configuration", "Data migration", "User acceptance testing", "Go-live support"], "secs": [{"h": "What has to work on day one?", "c": [{"p": "We configure the solution around the tasks your people perform. We rehearse the migration, test critical workflows with users and agree on the conditions for launch."}]}, {"h": "What you receive", "c": [{"ul": ["A configuration record and migration report reconciling source and destination data.", "User acceptance scenarios, a defect log and a launch checklist with rollback steps.", "Role-based training, operating guides and a support handover after launch."]}]}, {"h": "A phased rollout", "c": [{"p": "For a new records platform, we can pilot one department, compare migrated records against the originals and have staff retrieve and update sample files before expanding to other locations."}]}], "where": "Stages 04–05 · Test, accept & hand over"}, {"n": 6, "title": "Specialist staffing and teaming", "summary": "Add specialists to your team or bring us into a bid as a delivery partner.", "cta": "Discuss a teaming opportunity", "covers": ["Role definition", "Consultant placement", "Subcontracting", "Knowledge transfer"], "secs": [{"h": "Where do you need extra capacity?", "c": [{"p": "We help organizations and prime contractors define the work a specialist or delivery team should own. Engage us for a project phase, a specific skill or a defined portion of a larger contract."}]}, {"h": "What you receive", "c": [{"ul": ["A staffing plan with role requirements, availability needs and reporting lines.", "A proposed team or subcontract scope with responsibilities, milestones and deliverables.", "An onboarding plan and a knowledge transfer checklist for your permanent team."]}]}, {"h": "Responding to a solicitation", "c": [{"p": "Share the scope, submission deadline and teaming requirements. We can review the integration or implementation work, identify dependencies and outline the portion Konnector can take on."}]}], "where": "Stage 03 · Build & integrate"}];
  const dlg = document.getElementById('svcDlg'), $ = id => document.getElementById(id);
  const esc = x => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const md = x => esc(x).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  let cur = 1;
  const H = { 1: ['Technology', 'integration specialist.'], 2: ['Technology', 'sales & sourcing.'], 3: ['Project &', 'program management.'], 4: ['Product management', '& strategy.'], 5: ['Technology', 'implementation & adoption.'], 6: ['Specialist', 'staffing & teaming.'] };
  const LBL = ['The question', 'You receive', 'Example'];
  const show = n => {
    cur = (n + 5) % 6 + 1; const d = S[cur - 1], nn = String(d.n).padStart(2, '0');
    $('svcE').innerHTML = '<span class="gate">Service ' + nn + ' / 06</span> On the walk · ' + esc(d.where);
    $('svcT').innerHTML = esc(H[d.n][0]) + '<span>' + esc(H[d.n][1]) + '</span>';
    $('svcT').setAttribute('aria-label', d.title);
    $('svcS').textContent = d.summary;
    $('svcC').textContent = d.covers.join(' · ');
    $('svcB').innerHTML = d.secs.map((sec, i) => '<div><dt>' + (i === 2 && d.n === 6 ? 'Teaming' : LBL[i]) + '</dt><dd><strong>' + esc(sec.h) + '</strong>' +
      sec.c.map(b => b.ul ? '<ul class="ticks">' + b.ul.map(li => '<li class="on">' + md(li) + '</li>').join('') + '</ul>' : '<p>' + md(b.p) + '</p>').join('') + '</dd></div>').join('');
    $('svcGo').textContent = d.cta;
    dlg.querySelector('.dlg').scrollTop = 0;
  };
  const open = n => { show(n); if (dlg.showModal) { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', ''); setTimeout(() => dlg.querySelector('.x').focus(), 30); };
  const close = () => dlg.close ? dlg.close() : dlg.removeAttribute('open');
  document.querySelectorAll('button.sv').forEach(b => b.addEventListener('click', () => open(+b.dataset.svc)));
  dlg.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
  $('svcPrev').addEventListener('click', () => show(cur - 1));
  $('svcNext').addEventListener('click', () => show(cur + 1));
  $('svcGo').addEventListener('click', () => { close(); window.__openPlan(cur); });
})();
