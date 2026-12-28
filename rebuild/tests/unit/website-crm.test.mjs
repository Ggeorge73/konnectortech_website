import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { onRequestPost } from '../../functions/api/contact.js';

const url = 'https://crm.example.org/api/integrations/website-enquiry';
const secret = 'test-only';
async function submit(t, responses, config = {}) {
  const calls = [];
  const mock = t.mock.method(globalThis, 'fetch', async (target, init) => {
    if (target !== url) return Response.json({ id: 'test-email' });
    calls.push(init);
    const status = responses.shift();
    if (!status) throw new Error('connection interrupted');
    return Response.json({ ok: status === 200 }, { status });
  });
  const request = new Request('https://www.konnectortech.com/api/contact', {
    method: 'POST', headers: { 'CF-Connecting-IP': '192.0.2.2' },
    body: JSON.stringify({ name: 'QA', email: 'qa@example.org', organization: 'Example', message: 'Please discuss an integration assessment.' }),
  });
  const env = {
    ENQUIRIES: { get: async () => null, put: async () => {} },
    NOTIFY_TO: 'owner@example.org', RESEND_API_KEY: 'fake',
    LEAD_WEBHOOK_SECRET: secret, LEAD_WEBHOOK_URL: url, ...config,
  };
  const response = await onRequestPost({ request, env });
  assert.equal(response.status, 200);
  assert.equal(mock.mock.callCount(), 2 + calls.length);
  return calls;
}

test('retries CRM only and preserves signature, lead identity and message', async (t) => {
  const calls = await submit(t, [503, 0, 200]);
  assert.equal(calls.length, 3);
  const expected = 'sha256=' + createHmac('sha256', secret).update(calls[0].body).digest('hex');
  for (const init of calls) {
    assert.equal(init.body, calls[0].body);
    assert.equal(init.headers['X-Konnector-Signature'], expected);
    assert.equal(init.redirect, 'manual');
  }
});
test('does not retry rejected signatures', async (t) => {
  assert.equal((await submit(t, [401])).length, 1);
});
test('will not send an unsigned request', async (t) => {
  assert.equal((await submit(t, [], { LEAD_WEBHOOK_SECRET: '' })).length, 0);
});
test('will not forward over HTTP', async (t) => {
  assert.equal((await submit(t, [], { LEAD_WEBHOOK_URL: 'http://crm.example.org' })).length, 0);
});
