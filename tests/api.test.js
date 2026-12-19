import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import leadHandler from '../api/lead.js';
import intakeHandler from '../api/intake.js';

// The handlers export no pure validation helpers, so they are unit-tested by
// invoking them directly with mock req/res (Vercel-style signature), stubbing
// global fetch, and toggling env vars. Each test uses a fresh source IP so
// the modules' in-memory per-IP rate limits cannot leak between tests.
let ipCounter = 0;
const freshIp = () => `203.0.113.${++ipCounter}`;

function mockRes() {
  const res = { statusCode: null, body: null,
    status(code) { res.statusCode = code; return res; },
    json(body) { res.body = body; return res; } };
  return res;
}
async function call(handler, req) {
  const res = mockRes();
  await handler({ headers: { 'x-forwarded-for': freshIp() }, ...req }, res);
  return res;
}

/** Run fn with env vars set (undefined = deleted), restoring afterwards. */
async function withEnv(vars, fn) {
  const saved = {};
  for (const [k, v] of Object.entries(vars)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  try { return await fn(); }
  finally {
    for (const [k, v] of Object.entries(saved))
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
}

/** Run fn with global fetch stubbed; records calls as {url, opts}. */
async function withFetch(impl, fn) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => { calls.push({ url, opts }); return impl(url, opts, calls); };
  try { return await fn(calls); }
  finally { globalThis.fetch = real; }
}

const NO_LEAD_BACKEND = { SUPABASE_URL: undefined, SUPABASE_SERVICE_KEY: undefined,
  RESEND_API_KEY: undefined, LEAD_FROM_EMAIL: undefined };
const LEAD_BACKEND = { SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_KEY: 'test-service-key', RESEND_API_KEY: undefined, LEAD_FROM_EMAIL: undefined };
const validLead = (over = {}) => ({ method: 'POST',
  body: { email: 'founder@acme.example', company: 'Acme', ...over } });

// ---------------- api/lead.js ----------------

test('lead: non-POST methods are rejected with 405', async () => {
  for (const method of ['GET', 'PUT', 'DELETE']) {
    const res = await call(leadHandler, { method, body: {} });
    assert.equal(res.statusCode, 405);
    assert.match(res.body.error, /POST only/);
  }
});

test('lead: invalid or missing email is rejected with 400', async () => {
  await withEnv(NO_LEAD_BACKEND, async () => {
    const bad = [undefined, '', 'not-an-email', 'a@b', 'a b@c.example', '@acme.example',
                 'a@.example', `${'a'.repeat(245)}@acme.example`]; // last: >254 chars
    for (const email of bad) {
      const res = await call(leadHandler, { method: 'POST', body: { email } });
      assert.equal(res.statusCode, 400, String(email));
      assert.match(res.body.error, /Valid email required/);
    }
    const noBody = await call(leadHandler, { method: 'POST' });
    assert.equal(noBody.statusCode, 400);
  });
});

test('lead: overlong company/role/spendBand rejected; exactly 100 chars passes validation', async () => {
  await withEnv(NO_LEAD_BACKEND, async () => {
    for (const field of ['company', 'role', 'spendBand']) {
      const res = await call(leadHandler, validLead({ [field]: 'x'.repeat(101) }));
      assert.equal(res.statusCode, 400, field);
      assert.match(res.body.error, new RegExp(`${field} too long`));
    }
    // 100 chars is allowed: validation passes and it reaches the (unconfigured) backend check.
    const ok = await call(leadHandler, validLead({ company: 'x'.repeat(100) }));
    assert.equal(ok.statusCode, 501);
  });
});

test('lead: valid submission with no backend configured returns 501, never fake success', async () => {
  await withEnv(NO_LEAD_BACKEND, async () => {
    const res = await call(leadHandler, validLead());
    assert.equal(res.statusCode, 501);
    assert.match(res.body.error, /not configured/);
  });
});

test('lead: valid submission stores the lead with snake_case spend_band', async () => {
  await withEnv(LEAD_BACKEND, () => withFetch(async () => ({ ok: true }), async (calls) => {
    const res = await call(leadHandler, validLead({ spendBand: '1k-5k', report: { monthlySaving: 42 } }));
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { ok: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://example.supabase.co/rest/v1/leads');
    const stored = JSON.parse(calls[0].opts.body);
    assert.equal(stored.email, 'founder@acme.example');
    assert.equal(stored.spend_band, '1k-5k');
    assert.equal(stored.role, ''); // defaults filled
    assert.deepEqual(stored.report, { monthlySaving: 42 });
  }));
});

test('lead: storage failure returns 502', async () => {
  await withEnv(LEAD_BACKEND, () => withFetch(async () => ({ ok: false }), async () => {
    const res = await call(leadHandler, validLead());
    assert.equal(res.statusCode, 502);
    assert.match(res.body.error, /Storage failed/);
  }));
});

test('lead: report-email failure does not lose a stored lead', async () => {
  const env = { ...LEAD_BACKEND, RESEND_API_KEY: 'test-resend-key', LEAD_FROM_EMAIL: 'reports@meterline.example' };
  await withEnv(env, () => withFetch(async (url) => {
    if (url.includes('resend')) throw new Error('email provider down');
    return { ok: true };
  }, async (calls) => {
    const res = await call(leadHandler, validLead());
    assert.equal(res.statusCode, 200);
    assert.equal(calls.length, 2); // insert, then email attempt
  }));
});

test('lead: per-IP rate limit allows 5/hour, sixth is 429, other IPs unaffected', async () => {
  await withEnv(NO_LEAD_BACKEND, async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) {
      const res = await call(leadHandler, { ...validLead(), headers: { 'x-forwarded-for': ip } });
      assert.equal(res.statusCode, 501, `request ${i + 1}`); // passed validation + rate limit
    }
    const sixth = await call(leadHandler, { ...validLead(), headers: { 'x-forwarded-for': ip } });
    assert.equal(sixth.statusCode, 429);
    assert.match(sixth.body.error, /Rate limit/);
    const otherIp = await call(leadHandler, validLead());
    assert.equal(otherIp.statusCode, 501);
  });
});

test('lead: rate-limit window expires after an hour', async () => {
  await withEnv(NO_LEAD_BACKEND, async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++)
      await call(leadHandler, { ...validLead(), headers: { 'x-forwarded-for': ip } });
    mock.timers.enable({ apis: ['Date'], now: Date.now() });
    try {
      mock.timers.tick(61 * 60 * 1000);
      const res = await call(leadHandler, { ...validLead(), headers: { 'x-forwarded-for': ip } });
      assert.equal(res.statusCode, 501); // allowed again (backend still unconfigured)
    } finally { mock.timers.reset(); }
  });
});

test('lead: hard daily cap of 1000 stored leads, then 429', async () => {
  // Fresh module instance (query-string import) so the shared handler's
  // day counter cannot pollute other tests. IPs rotate to stay under 5/hour.
  const { default: freshLead } = await import('../api/lead.js?daily-cap-test');
  await withEnv(LEAD_BACKEND, () => withFetch(async () => ({ ok: true }), async () => {
    for (let i = 0; i < 1000; i++) {
      const res = mockRes();
      await freshLead({ method: 'POST',
        headers: { 'x-forwarded-for': `198.51.${Math.floor(i / 5 / 256)}.${Math.floor(i / 5) % 256}` },
        body: { email: 'founder@acme.example' } }, res);
      assert.equal(res.statusCode, 200, `lead ${i + 1}`);
    }
    const over = mockRes();
    await freshLead({ method: 'POST', headers: { 'x-forwarded-for': '192.0.2.1' },
      body: { email: 'founder@acme.example' } }, over);
    assert.equal(over.statusCode, 429);
    assert.match(over.body.error, /Daily cap/);
  }));
});

// KNOWN BUG (reported, not fixed here): the Supabase insert fetch is not
// wrapped in try/catch, so a network-level failure rejects the handler
// (platform 500, no JSON error) instead of returning the documented 502.
test('lead: storage network failure returns 502 instead of throwing',
  async () => {
    await withEnv(LEAD_BACKEND, () => withFetch(async () => { throw new Error('network down'); }, async () => {
      const res = await call(leadHandler, validLead());
      assert.equal(res.statusCode, 502);
    }));
  });

// ---------------- api/intake.js ----------------

test('intake: non-POST is 405; unconfigured AI intake is 501 (checked before text validation)', async () => {
  const get = await call(intakeHandler, { method: 'GET', body: {} });
  assert.equal(get.statusCode, 405);
  await withEnv({ LLM_API_KEY: undefined }, async () => {
    const res = await call(intakeHandler, { method: 'POST', body: { text: 'support bot, 40k chats a month' } });
    assert.equal(res.statusCode, 501);
    assert.match(res.body.error, /local parser/);
    const emptyToo = await call(intakeHandler, { method: 'POST', body: {} });
    assert.equal(emptyToo.statusCode, 501); // key check precedes text check
  });
});

test('intake: empty, missing, and over-2000-char text rejected; exactly 2000 accepted', async () => {
  await withEnv({ LLM_API_KEY: 'test-key', LLM_BASE_URL: undefined, LLM_MODEL: undefined },
    () => withFetch(async () => ({ ok: true,
      json: async () => ({ choices: [{ message: { content: '{"lines":[]}' } }] }) }), async () => {
      for (const body of [{}, { text: '' }, { text: 'x'.repeat(2001) }]) {
        const res = await call(intakeHandler, { method: 'POST', body });
        assert.equal(res.statusCode, 400, JSON.stringify(body).slice(0, 40));
      }
      const atLimit = await call(intakeHandler, { method: 'POST', body: { text: 'x'.repeat(2000) } });
      assert.equal(atLimit.statusCode, 200);
    }));
});

test('intake: successful extraction passes JSON through with capped, deterministic LLM call', async () => {
  const payload = { lines: [{ modelId: 'gpt-6-luna', requests: 40000 }] };
  await withEnv({ LLM_API_KEY: 'test-key', LLM_BASE_URL: undefined, LLM_MODEL: undefined },
    () => withFetch(async () => ({ ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify(payload) } }] }) }),
    async (calls) => {
      const res = await call(intakeHandler,
        { method: 'POST', body: { text: 'support bot, 40k chats a month' } });
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, payload);
      assert.equal(calls.length, 1);
      const sent = JSON.parse(calls[0].opts.body);
      assert.equal(sent.max_tokens, 600);   // cost cap
      assert.equal(sent.temperature, 0);    // deterministic extraction
      assert.equal(calls[0].opts.headers.authorization, 'Bearer test-key');
    }));
});

test('intake: provider error, network failure, and malformed LLM JSON all return 502', async () => {
  const env = { LLM_API_KEY: 'test-key', LLM_BASE_URL: undefined, LLM_MODEL: undefined };
  const body = { text: 'support bot, 40k chats a month' };
  await withEnv(env, async () => {
    await withFetch(async () => ({ ok: false }), async () => {
      const res = await call(intakeHandler, { method: 'POST', body });
      assert.equal(res.statusCode, 502);
      assert.match(res.body.error, /local parser/);
    });
    await withFetch(async () => { throw new Error('network down'); }, async () => {
      assert.equal((await call(intakeHandler, { method: 'POST', body })).statusCode, 502);
    });
    await withFetch(async () => ({ ok: true,
      json: async () => ({ choices: [{ message: { content: 'not json at all' } }] }) }), async () => {
      assert.equal((await call(intakeHandler, { method: 'POST', body })).statusCode, 502);
    });
    await withFetch(async () => ({ ok: true, json: async () => ({}) }), async () => {
      assert.equal((await call(intakeHandler, { method: 'POST', body })).statusCode, 502);
    });
  });
});

test('intake: per-IP rate limit allows 10/hour, eleventh is 429 without calling the LLM', async () => {
  const env = { LLM_API_KEY: 'test-key', LLM_BASE_URL: undefined, LLM_MODEL: undefined };
  await withEnv(env, () => withFetch(async () => ({ ok: true,
    json: async () => ({ choices: [{ message: { content: '{"lines":[]}' } }] }) }), async (calls) => {
    const ip = freshIp();
    for (let i = 0; i < 10; i++) {
      const res = await call(intakeHandler, { method: 'POST',
        headers: { 'x-forwarded-for': ip }, body: { text: 'support bot, 40k chats' } });
      assert.equal(res.statusCode, 200, `request ${i + 1}`);
    }
    const eleventh = await call(intakeHandler, { method: 'POST',
      headers: { 'x-forwarded-for': ip }, body: { text: 'support bot, 40k chats' } });
    assert.equal(eleventh.statusCode, 429);
    assert.equal(calls.length, 10); // rate-limited request never reaches the provider
  }));
});

test('intake: hard daily cap (INTAKE_DAILY_CAP) returns 429 once reached', async () => {
  // DAILY_CAP is read at module load, so set the env var and import a fresh
  // module instance via a query string.
  await withEnv({ INTAKE_DAILY_CAP: '2', LLM_API_KEY: 'test-key',
                  LLM_BASE_URL: undefined, LLM_MODEL: undefined }, async () => {
    const { default: freshIntake } = await import('../api/intake.js?daily-cap-test');
    await withFetch(async () => ({ ok: true,
      json: async () => ({ choices: [{ message: { content: '{"lines":[]}' } }] }) }), async (calls) => {
      for (let i = 0; i < 2; i++)
        assert.equal((await call(freshIntake,
          { method: 'POST', body: { text: 'support bot, 40k chats' } })).statusCode, 200);
      const over = await call(freshIntake, { method: 'POST', body: { text: 'support bot, 40k chats' } });
      assert.equal(over.statusCode, 429);
      assert.match(over.body.error, /Daily AI cap/);
      assert.equal(calls.length, 2);
    });
  });
});
