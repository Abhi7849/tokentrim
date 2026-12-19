// Lead capture endpoint (Vercel-style). Storage: set SUPABASE_URL +
// SUPABASE_SERVICE_KEY (table `leads`: email, company, role, spend_band,
// report jsonb, created_at) or swap the insert for Neon/D1/Postgres.
// Transactional email: set RESEND_API_KEY + LEAD_FROM_EMAIL to send the
// report link. Without env vars this returns 501 and the client keeps the
// lead in localStorage only — the demo never silently loses the signup.
//
// Abuse protection: email format + max lengths validated server-side,
// per-IP rate limit 5/hour, hard daily cap 1,000 leads/day.
const hits = new Map();
let day = '', dayCount = 0;
const DAILY_CAP = 1000;

export default async function handler(req, res){
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { email, company = '', role = '', spendBand = '', report } = req.body || {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '')) || String(email).length > 254)
    return res.status(400).json({ error: 'Valid email required' });
  for (const [f, v] of [['company', company], ['role', role], ['spendBand', spendBand]])
    if (String(v).length > 100) return res.status(400).json({ error: `${f} too long` });

  const today = new Date().toISOString().slice(0, 10);
  if (today !== day){ day = today; dayCount = 0; }
  if (dayCount >= DAILY_CAP) return res.status(429).json({ error: 'Daily cap reached' });
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || 'unknown';
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < 3600_000);
  if (recent.length >= 5) return res.status(429).json({ error: 'Rate limit: 5/hour' });
  recent.push(now); hits.set(ip, recent);

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY)
    return res.status(501).json({ error: 'Lead backend not configured' });

  let insert;
  try { insert = await fetch(`${process.env.SUPABASE_URL}/rest/v1/leads`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: process.env.SUPABASE_SERVICE_KEY, authorization: `Bearer ${process.env.SUPABASE_SERVICE_KEY}` },
    body: JSON.stringify({ email, company, role, spend_band: spendBand, report }),
  }); } catch { return res.status(502).json({ error: 'Storage failed' }); }
  if (!insert.ok) return res.status(502).json({ error: 'Storage failed' });
  dayCount++;

  if (process.env.RESEND_API_KEY && process.env.LEAD_FROM_EMAIL){
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      body: JSON.stringify({ from: process.env.LEAD_FROM_EMAIL, to: email,
        subject: 'Your TokenTrim report',
        text: 'Your LLM cost report is saved. Re-run it any time prices change — TokenTrim by Meterline.' }),
    }).catch(() => {}); // email failure must not lose the lead
  }
  return res.status(200).json({ ok: true });
}
