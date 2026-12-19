// Optional LLM intake endpoint (Vercel-style serverless function).
// The app works fully without this: the browser falls back to the local
// deterministic parser in js/intake.js. Deploy this only with env vars set:
//   LLM_API_KEY   — provider key (server-side only, never in the client)
//   LLM_MODEL     — small/cheap model id, e.g. a mini/flash-class model
//   LLM_BASE_URL  — OpenAI-compatible chat completions base URL
//
// Abuse / cost protection (hard requirement: <= $5/day on the key):
//   - max input length 2,000 chars, max output tokens 600
//   - per-IP rate limit: 10 requests/hour (in-memory; use Redis/KV at scale)
//   - hard daily cap: DAILY_CAP requests/day (default 500). At ~2.6k tokens
//     per call on a small model (~$0.15/$0.60 per 1M) worst case is
//     500 * $0.00075 ≈ $0.38/day — far under $5. When the cap is hit the
//     endpoint returns 429 and the UI falls back to the local parser.
const MAX_CHARS = 2000;
const DAILY_CAP = Number(process.env.INTAKE_DAILY_CAP || 500);
const hits = new Map(); // ip -> [timestamps]
let day = '', dayCount = 0;

const SYSTEM_PROMPT = `You extract LLM workload lines from a user's description.
Return ONLY JSON: {"lines":[{"modelId":string,"requests":number,"inputTokens":number,"outputTokens":number,"task":"chat|classification|summarisation|code|rag|agentic","quality":"frontier|good-enough|cheapest","repeatedPrefixShare":number 0-1,"delayableShare":number 0-1}]}
modelId must be one of: gpt-6.2-sol, gpt-6.1-terra, gpt-6-luna, claude-opus-5.5, claude-sonnet-5.5, claude-haiku-5.5, gemini-3.1-pro, gemini-3.8-flash, gemini-2.5-flash-lite, mistral-large-4, mistral-small-4, ministral-3-3b, deepseek-v4-pro, deepseek-v3.2, deepseek-flash, llama-4-maverick-groq, llama-3.3-70b-groq, llama-3.1-8b-groq.
requests is per month (nightly X => X*30). Estimate token averages if unstated (chat 1000/500, classification 800/50, summarisation 4000/400). repeatedPrefixShare: 0.7 if a long/shared system prompt is mentioned, else 0.3. delayableShare: 1 for nightly/batch jobs, else 0. Never invent extra workloads.`;

export default async function handler(req, res){
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.LLM_API_KEY) return res.status(501).json({ error: 'AI intake not configured; use local parser' });
  const text = String(req.body?.text || '');
  if (!text || text.length > MAX_CHARS) return res.status(400).json({ error: `text required, max ${MAX_CHARS} chars` });

  const today = new Date().toISOString().slice(0, 10);
  if (today !== day){ day = today; dayCount = 0; }
  if (dayCount >= DAILY_CAP) return res.status(429).json({ error: 'Daily AI cap reached; local parser still works' });

  const ip = req.headers['x-forwarded-for']?.split(',')[0] || 'unknown';
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < 3600_000);
  if (recent.length >= 10) return res.status(429).json({ error: 'Rate limit: 10/hour' });
  recent.push(now); hits.set(ip, recent);

  try {
    const r = await fetch(`${process.env.LLM_BASE_URL || 'https://api.openai.com/v1'}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.LLM_API_KEY}` },
      body: JSON.stringify({
        model: process.env.LLM_MODEL || 'gpt-6-luna',
        max_tokens: 600, temperature: 0,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: text }],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return res.status(502).json({ error: 'LLM provider error; local parser still works' });
    dayCount++;
    const j = await r.json();
    const parsed = JSON.parse(j.choices[0].message.content);
    // Client re-validates against the schema in js/intake.js before use.
    return res.status(200).json(parsed);
  } catch {
    return res.status(502).json({ error: 'Intake failed; local parser still works' });
  }
}
