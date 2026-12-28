// Cloudflare Pages Function: POST /api/contact
// The only thing the site sends to a server is an enquiry. For each one this route:
//   1. applies a rate limit per visitor (ENQUIRIES KV namespace);
//   2. validates the fields (only the fields the form shows are accepted);
//   3. runs the invisible bot check (Cloudflare Turnstile, when TURNSTILE_SECRET_KEY is set);
//   4. stores the lead in the ENQUIRIES KV namespace, so no enquiry is lost if email fails;
//   5. emails the owner (NOTIFY_TO on previews) with Reply-To set to the visitor and sends a confirmation (Resend);
//   6. pushes the lead to LEAD_WEBHOOK_URL when set (for Konnector CRM, once it has an inbound-lead interface).
// Submissions that fill the hidden spam trap are stored under a "suspect:" key and are not emailed.
import { brief, services } from '../../walk/assets/walk/enquiry.js';

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const SECTORS = ['Public sector', 'Private sector', 'Not sure yet'];
const RATE_LIMIT = 5;
const RATE_WINDOW = 600; // seconds (KV's minimum TTL is 60)
const DEFAULT_FROM = 'Konnector Tech Website <website@konnectortech.com>';
const OWNER = 'george@konnectortech.com';
const REPLY_PROMISE = '48 hours'; // the owner's response promise since Dec 2026 (was one business day, 14 Nov 2026)

/** Schema validation. Returns { value } or { errors } keyed by field, in plain words. */
export function validate(data) {
  const { service, message, valid } = brief(clean(data.message, 4000), clean(data.service, 120));
  const value = {
    name: clean(data.name, 120),
    email: clean(data.email, 254),
    organization: clean(data.organization, 160),
    sector: SECTORS.includes(data.sector) ? data.sector : 'Not sure yet',
    service, message,
    deadline: clean(data.deadline, 120),
  };
  const errors = {};
  if (!value.name) errors.name = 'Please add your name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) errors.email = 'Please enter a valid email address.';
  if (!value.organization) errors.organization = 'Please add your organization.';
  if (service && !services.includes(service)) errors.service = 'Please choose a service.';
  if (!valid) errors.message = 'Please add at least 10 characters of your own, excluding spaces.';
  return Object.keys(errors).length ? { errors } : { value };
}

// KV is eventually consistent, so this is a soft limit that stops floods, not an exact counter.
// Pair it with a Cloudflare rate-limiting rule on /api/contact (see README).
async function rateLimited(kv, ip) {
  if (!kv || !ip) return false;
  const key = `rl:${ip}`;
  const count = Number(await kv.get(key)) || 0;
  if (count >= RATE_LIMIT) return true;
  await kv.put(key, String(count + 1), { expirationTtl: RATE_WINDOW });
  return false;
}

// Turnstile reasons that mean the check itself is broken on our side (a missing, mistyped or wrong secret key), not that
// the visitor is a bot. Real visitors are never turned away for these: the enquiry goes through and the owner is told.
const OUR_SIDE = ['missing-input-secret', 'invalid-input-secret', 'bad-request', 'internal-error'];

/** Returns { ok, codes } with Turnstile's own error codes, so a refusal can be traced (the codes hold no secrets). */
async function botCheck(env, token, ip) {
  const secret = (env.TURNSTILE_SECRET_KEY || '').trim(); // a pasted key can carry a space or line break
  if (!secret) return { ok: true, codes: [] }; // not configured (preview): the spam trap and rate limit still apply
  if (!token) return { ok: false, codes: ['missing-input-response'] };
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const out = await r.json();
    if (out.success) return { ok: true, codes: [] };
    const codes = (Array.isArray(out['error-codes']) ? out['error-codes'] : []).map((c) => clean(String(c), 60));
    if (codes.some((c) => OUR_SIDE.includes(c))) {
      console.error(`[contact] bot check misconfigured (${codes.join(', ')}): check TURNSTILE_SECRET_KEY; enquiry accepted`);
      return { ok: true, codes, misconfigured: true };
    }
    return { ok: false, codes };
  } catch (err) {
    console.error('[contact] bot check failed to run', err);
    return { ok: true, codes: [] }; // never lose a real enquiry because the check itself is down
  }
}

async function email(env, message) {
  const { RESEND_API_KEY, NOTIFY_FROM = DEFAULT_FROM } = env;
  if (!RESEND_API_KEY) return 'not_configured';
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: NOTIFY_FROM, ...message }),
    });
    if (r.ok) return 'sent';
    console.error('[contact] Resend failed', r.status, await r.text());
  } catch (err) {
    console.error('[contact] Resend error', err);
  }
  return 'failed';
}

async function pushLead(env, lead) {
  if (!env.LEAD_WEBHOOK_URL) return;
  // Never forward visitor details without signing, or follow redirects to a login page.
  const secret = env.LEAD_WEBHOOK_SECRET;
  const fail = (reason) => console.error('[contact] crm_delivery_failed', reason, lead.receivedAt);
  if (!secret?.trim()) return fail('missing_secret');
  try {
    const target = new URL(env.LEAD_WEBHOOK_URL);
    if (target.protocol !== 'https:' || target.username || target.password) return fail('invalid_destination');
    const body = JSON.stringify({ event: 'website.enquiry', stage: 'signal', source: 'inbound', lead });
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
    const signature = 'sha256=' + [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const headers = { 'Content-Type': 'application/json', 'X-Konnector-Signature': signature };
    // Only retry the signed CRM delivery, never the contact form or its email side effects.
    // Same receivedAt + email on every attempt, including when a previous response was lost.
    const delays = [0, 400, 1600];
    let reason;
    for (const delay of delays) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      let response;
      try {
        response = await fetch(target.href, { method: 'POST', headers, body, redirect: 'manual', signal: AbortSignal.timeout(5000) });
        if (response.ok) {
          const result = await response.json();
          if (result?.ok === true) return;
          return fail('missing_acknowledgement');
        }
        if (response.status < 500 && response.status !== 408 && response.status !== 429) return fail(response.status);
      } catch {
        // Network timeout or interrupted response. The owner email and stored lead are independent.
      }
      reason = response?.ok ? 'invalid_response' : response?.status || 'unreachable';
    }
    fail(reason);
  } catch {
    fail('configuration_error');
  }
}

export async function onRequestPost({ request, env, waitUntil }) {
  const kv = env.ENQUIRIES;
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const production = ['konnectortech.com', 'www.konnectortech.com'].includes(new URL(request.url).hostname);
  try {
    if (production && (!kv || !ip)) throw new Error('Missing rate-limit binding or IP');
    if (await rateLimited(kv, ip)) return json({ error: 'Too many requests' }, 429, { 'Retry-After': String(RATE_WINDOW) });
  } catch {
    // Nothing has been accepted or sent. Retrying cannot duplicate a delivery on this path.
    console.error('[contact] rate_limit_unavailable: check ENQUIRIES binding and KV availability');
    return json({ error: 'Temporarily unavailable. Please retry in a minute.' }, 503, { 'Retry-After': '60' });
  }

  let data;
  try {
    data = await request.json();
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }
  if (!data || typeof data !== 'object') return json({ error: 'Invalid request' }, 400);

  const checked = validate(data);
  if (checked.errors) return json({ error: 'Please check the form', fields: checked.errors }, 400);
  const lead = { ...checked.value, receivedAt: new Date().toISOString(), page: clean(data.page, 200) };

  const suspect = Boolean(clean(data.kt_hp, 200)); // spam trap: real visitors never see this field
  const check = suspect ? { ok: true, codes: [] } : await botCheck(env, clean(data.turnstileToken, 4096), ip);
  if (!check.ok) {
    // kept for 30 days for review, never emailed, so a real visitor who was refused can still be found
    console.warn(`[contact] bot check refused (${check.codes.join(', ') || 'no reason given'})`);
    if (kv) {
      try {
        await kv.put(`unverified:${lead.receivedAt}:${crypto.randomUUID()}`, JSON.stringify({ ...lead, codes: check.codes }), { expirationTtl: 30 * 86400 });
      } catch (err) {
        console.error('[contact] KV save failed', err);
      }
    }
    return json({ error: 'Could not verify the request', reason: check.codes }, 403);
  }

  let saved = false;
  if (kv) {
    try {
      await kv.put(`${suspect ? 'suspect' : 'enquiry'}:${lead.receivedAt}:${crypto.randomUUID()}`, JSON.stringify(lead));
      saved = true;
    } catch (err) {
      console.error('[contact] KV save failed', err);
    }
  }
  if (suspect) return json({ ok: true }); // likely a bot: stored for review (if KV is bound), not emailed

  const serviceLine = `Service: ${lead.service || 'General project enquiry'}`;
  const text = [`Name: ${lead.name}`, `Email: ${lead.email}`, `Organization: ${lead.organization}`, `Sector: ${lead.sector}`, serviceLine, `Needs to land: ${lead.deadline || '—'}`, `Received: ${lead.receivedAt}`, `Page: ${lead.page || '—'}`, '', lead.message,
    ...(check.misconfigured ? ['', `Note: the website's bot check is not set up correctly (${check.codes.join(', ')}). Check TURNSTILE_SECRET_KEY in Cloudflare Pages.`] : [])].join('\n');
  let notified = 'not_configured';
  const recipient = production ? OWNER : env.NOTIFY_TO;
  if (recipient) {
    notified = await email(env, { to: recipient.split(',').map((s) => s.trim()).filter(Boolean), reply_to: lead.email, subject: `New enquiry: ${lead.organization} (${lead.sector})`, text });
  }
  if (notified !== 'sent') console.error(`[contact] owner_notification_${notified} receivedAt=${lead.receivedAt} saved=${saved}`);

  // Only report failure when the enquiry was neither emailed nor stored, so the visitor knows to email instead.
  if (notified !== 'sent' && !saved) return json({ error: 'Could not send enquiry' }, 502);

  // After the lead is safe: confirm to the visitor and push to the CRM. Neither can fail the request.
  const after = Promise.allSettled([
    email(env, {
      to: [lead.email],
      reply_to: production ? OWNER : env.CONFIRM_REPLY_TO || OWNER,
      subject: 'We have your enquiry | Konnector Tech',
      text: `Hello ${lead.name.split(/\s+/)[0]},\n\nThank you for telling us what you need delivered. Your enquiry is with our delivery team, and we will reply within ${REPLY_PROMISE}.\n\nIf anything changes before then, reply to this email.\n\nKonnector Tech\nTechnology delivered. End2End\nhttps://www.konnectortech.com\n\n${serviceLine}\nWhat you sent us:\n${lead.message}`,
    }),
    pushLead(env, lead),
  ]);
  if (typeof waitUntil === 'function') waitUntil(after);
  else await after;

  return json({ ok: true });
}

export const onRequest = () => json({ error: 'Method not allowed' }, 405);
