// Unit tests for the form route: validation, spam trap, storage, email, bot check and failure behaviour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost, validate } from '../../functions/api/contact.js';
import { services } from '../../walk/assets/walk/enquiry.js';

const good = { name: 'Ada Example', email: 'ada@example.org', organization: 'Example County', sector: 'Public sector', message: 'We need a records system delivered by June.', deadline: 'June' };
const kv = () => { const m = new Map(); return { m, get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v) }; };
const post = (body, env = {}, ip = '203.0.113.9') => onRequestPost({ request: new Request('https://x/api/contact', { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) }), env });
const stubFetch = (t, handler) => { const calls = []; const orig = globalThis.fetch; globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return handler(String(url), init); }; t.after(() => (globalThis.fetch = orig)); return calls; };
const ok = () => new Response(JSON.stringify({ success: true, ok: true }), { status: 200 });

test('descriptions exclude legacy prompts, spacing and invisible characters', () => {
  for (const prefix of ['', 'Integration assessment: ', ...services.map((s,i) => 'Service 0' + (i+1) + ', ' + s + ': ')]) {
    for (const words of ['', '12345 6789', '123456789\u200b']) {
      assert.ok(validate({ ...good, message: prefix + words }).errors.message);
    }
    assert.equal(validate({ ...good, message: prefix + '1234567890' }).value.message, '1234567890');
  }
  assert.equal(validate({ ...good, message: 'Integration assessment: ' + good.message }).value.service, services[0]);
  assert.ok(validate({ ...good, service: 'unknown' }).errors.service);
});

test('live host routes one structured lead to George, the visitor and CRM', async t => {
  const calls = stubFetch(t, ok);
  const store = kv();
  const data = { ...good, name:'Zoë Test', sector:'Private sector', service:services[0], message:'Connect systems\nwithout retyping', deadline:'Test only' };
  const request = new Request('https://www.konnectortech.com/api/contact', {
    method:'POST', headers:{ 'CF-Connecting-IP':'192.0.2.1' }, body:JSON.stringify(data)
  });
  const result = await onRequestPost({ request, env:{ ENQUIRIES:store, RESEND_API_KEY:'mock', NOTIFY_TO:'stale@example.com', LEAD_WEBHOOK_URL:'https://crm.example/hook', LEAD_WEBHOOK_SECRET:'test-only' } });
  assert.equal(result.status, 200);
  const saved = [...store.m].filter(([key]) => key.startsWith('enquiry:'));
  assert.equal(saved.length, 1);
  const lead = JSON.parse(saved[0][1]);
  for (const [key, value] of Object.entries(data)) assert.equal(lead[key], value);
  const [owner, visitor, hook] = calls.map(c => JSON.parse(c.init.body));
  assert.equal(calls.length, 3);
  assert.deepEqual(owner.to, ['george@konnectortech.com']);
  assert.equal(owner.reply_to, data.email);
  assert.deepEqual(visitor.to, [data.email]);
  assert.equal(visitor.reply_to, owner.to[0]);
  for (const mail of [owner, visitor]) {
    assert.ok(mail.text.includes(data.service));
    assert.ok(mail.text.includes(data.message));
  }
  assert.deepEqual(hook.lead, lead);
});

for (const operation of ['get','put']) {
  test('rate-limit ' + operation + ' outage stops before delivery, then permits one safe retry', async t => {
    const calls = stubFetch(t, ok);
    const store = kv();
    const env = { ENQUIRIES:store, RESEND_API_KEY:'mock', NOTIFY_TO:'team@example.com', LEAD_WEBHOOK_URL:'https://crm.example/hook', LEAD_WEBHOOK_SECRET:'test-only' };
    const working = store[operation];
    store[operation] = async () => { throw new Error('offline'); };
    const response = await post(good, env);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('Retry-After'), '60');
    assert.equal((await response.json()).ok, undefined);
    assert.equal(calls.length, 0);
    assert.equal(store.m.size, 0);
    store[operation] = working;
    assert.equal((await post(good, env)).status, 200);
    assert.equal([...store.m.keys()].filter(k => k.startsWith('enquiry:')).length, 1);
    assert.equal(calls.length, 3);
  });
}

test('a lead write outage still permits owner delivery, without success if mail also fails', async t => {
  const store = kv();
  const put = store.put;
  store.put = (key, value) => { if (key.startsWith('enquiry:')) throw new Error('offline'); return put(key, value); };
  const env = { ENQUIRIES:store, RESEND_API_KEY:'mock', NOTIFY_TO:'team@example.com' };
  let available = true;
  const calls = stubFetch(t, () => available ? ok() : new Response('', { status:500 }));
  assert.equal((await post(good, env)).status, 200);
  assert.equal(calls.length, 2);
  available = false;
  assert.equal((await post(good, env)).status, 502);
  assert.equal(calls.length, 3);
});

test('validate: accepts a complete enquiry and trims it', () => {
  const r = validate({ ...good, name: '  Ada Example ' });
  assert.equal(r.value.name, 'Ada Example');
  assert.equal(r.errors, undefined);
});
test('validate: explains each problem in plain words', () => {
  const r = validate({ name: '', email: 'nope', organization: '', message: 'short' });
  assert.deepEqual(Object.keys(r.errors).sort(), ['email', 'message', 'name', 'organization']);
});
test('validate: unknown sector falls back, extra fields are dropped', () => {
  const r = validate({ ...good, sector: 'Other', extra: 'x' });
  assert.equal(r.value.sector, 'Not sure yet');
  assert.equal('extra' in r.value, false);
});
test('rejects invalid JSON and invalid fields with 400', async () => {
  assert.equal((await post('not json')).status, 400);
  const r = await post({ ...good, email: 'bad' });
  assert.equal(r.status, 400);
  assert.ok((await r.json()).fields.email);
});
test('stores the lead, notifies Konnector and confirms to the visitor', async (t) => {
  const calls = stubFetch(t, ok);
  const store = kv();
  const r = await post(good, { ENQUIRIES: store, RESEND_API_KEY: 'k', NOTIFY_TO: 'team@example.com' });
  assert.equal(r.status, 200);
  const saved = [...store.m.keys()].filter((k) => k.startsWith('enquiry:'));
  assert.equal(saved.length, 1);
  assert.equal(JSON.parse(store.m.get(saved[0])).deadline, 'June');
  const mails = calls.filter((c) => c.url.includes('resend.com')).map((c) => JSON.parse(c.init.body));
  assert.equal(mails.length, 2);
  assert.deepEqual(mails[0].to, ['team@example.com']);
  assert.equal(mails[0].reply_to, 'ada@example.org');
  assert.deepEqual(mails[1].to, ['ada@example.org']);
  assert.match(mails[1].text, /within 48 hours/);
});
test('spam trap: stored as suspect, never emailed', async (t) => {
  const calls = stubFetch(t, ok);
  const store = kv();
  const r = await post({ ...good, kt_hp: 'http://spam' }, { ENQUIRIES: store, RESEND_API_KEY: 'k', NOTIFY_TO: 'team@example.com' });
  assert.equal(r.status, 200);
  assert.equal([...store.m.keys()].filter((k) => k.startsWith('suspect:')).length, 1);
  assert.equal(calls.length, 0);
});
test('reports failure only when the enquiry was neither stored nor emailed', async (t) => {
  stubFetch(t, () => new Response('down', { status: 500 }));
  assert.equal((await post(good, { RESEND_API_KEY: 'k', NOTIFY_TO: 'team@example.com' })).status, 502);
  assert.equal((await post(good, { ENQUIRIES: kv(), RESEND_API_KEY: 'k', NOTIFY_TO: 'team@example.com' })).status, 200);
});
test('bot check: rejects a missing or failed token when the secret is set', async (t) => {
  stubFetch(t, (url) => (url.includes('siteverify') ? new Response(JSON.stringify({ success: false })) : ok()));
  assert.equal((await post(good, { ENQUIRIES: kv(), TURNSTILE_SECRET_KEY: 's' })).status, 403);
  assert.equal((await post({ ...good, turnstileToken: 'bad' }, { ENQUIRIES: kv(), TURNSTILE_SECRET_KEY: 's' })).status, 403);
});
test('bot check: a refused token says why and keeps the lead for review, unemailed', async (t) => {
  const calls = stubFetch(t, (url) => (url.includes('siteverify') ? new Response(JSON.stringify({ success: false, 'error-codes': ['timeout-or-duplicate'] })) : ok()));
  const store = kv();
  const r = await post({ ...good, turnstileToken: 'old' }, { ENQUIRIES: store, TURNSTILE_SECRET_KEY: 's', RESEND_API_KEY: 'k', NOTIFY_TO: 'team@example.com' });
  assert.equal(r.status, 403);
  assert.deepEqual((await r.json()).reason, ['timeout-or-duplicate']);
  assert.equal([...store.m.keys()].filter((k) => k.startsWith('unverified:')).length, 1);
  assert.equal(calls.filter((c) => c.url.includes('resend.com')).length, 0);
  assert.deepEqual((await (await post(good, { ENQUIRIES: kv(), TURNSTILE_SECRET_KEY: 's' })).json()).reason, ['missing-input-response']);
});
test('bot check: a wrong secret key on our side never turns a visitor away, and the owner is told', async (t) => {
  const calls = stubFetch(t, (url) => (url.includes('siteverify') ? new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-secret'] })) : ok()));
  const r = await post({ ...good, turnstileToken: 'real' }, { ENQUIRIES: kv(), TURNSTILE_SECRET_KEY: 'wrong', RESEND_API_KEY: 'k', NOTIFY_TO: 'team@example.com' });
  assert.equal(r.status, 200);
  const mails = calls.filter((c) => c.url.includes('resend.com')).map((c) => JSON.parse(c.init.body));
  assert.equal(mails.length, 2);
  assert.match(mails[0].text, /bot check is not set up correctly \(invalid-input-secret\)/);
});
test('bot check: the secret key is sent without stray spaces or line breaks', async (t) => {
  const calls = stubFetch(t, (url) => (url.includes('siteverify') ? ok() : ok()));
  assert.equal((await post({ ...good, turnstileToken: 'tok' }, { ENQUIRIES: kv(), TURNSTILE_SECRET_KEY: '  0xSECRET\n' })).status, 200);
  assert.equal(new URLSearchParams(calls.find((c) => c.url.includes('siteverify')).init.body.toString()).get('secret'), '0xSECRET');
});
test('rate limit: the sixth enquiry in the window gets 429', async () => {
  const env = { ENQUIRIES: kv() };
  for (let i = 0; i < 5; i++) assert.equal((await post(good, env, '198.51.100.7')).status, 200);
  assert.equal((await post(good, env, '198.51.100.7')).status, 429);
});
test('lead push: signed webhook carries the Signal stage', async (t) => {
  const calls = stubFetch(t, ok);
  await post(good, { ENQUIRIES: kv(), LEAD_WEBHOOK_URL: 'https://crm.example/hook', LEAD_WEBHOOK_SECRET: 'shh' });
  const hook = calls.find((c) => c.url === 'https://crm.example/hook');
  assert.ok(hook);
  assert.match(hook.init.headers['X-Konnector-Signature'], /^sha256=[0-9a-f]{64}$/);
  assert.equal(JSON.parse(hook.init.body).stage, 'signal');
});
