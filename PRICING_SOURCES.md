# Pricing Sources

All prices USD per 1M tokens, checked **2026-12-19**. Batch = discount for async/batch processing. Cache write `—` = no separate write charge published (or no cache offered). Prices change often; caveats matter and are noted per provider.

## OpenAI — https://openai.com/api/pricing/ — checked 2026-12-19
GPT-5 family shut down 11 Dec 2026; current family is GPT-6. Batch API: 50% off.
- GPT-6.2 Sol: input $2.00, output $10.00, cache read $0.10, cache write $2.50
- GPT-6.1 Terra: input $1.00, output $5.00, cache read $0.05, cache write $1.25
- GPT-6 Luna: input $0.10, output $0.50, cache read $0.01, cache write $0.125

## Anthropic — https://www.anthropic.com/pricing — checked 2026-12-19
Batch API: 50% off input and output; stacks with caching. Cache write = 5-minute write (1.25× input); 1-hour write is 2×. Haiku rate below is for prompts up to 100K tokens (over 100K: $0.50/$2.50).
- Claude Opus 5.5: input $4.00, output $20.00, cache read $0.20, cache write $5.00
- Claude Sonnet 5.5: input $2.00, output $10.00, cache read $0.10, cache write $2.50
- Claude Haiku 5.5: input $0.10, output $0.50, cache read $0.01, cache write $0.125

## Google (Gemini) — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-19
Batch: 50% off. Gemini 2.5 Pro/Flash rerouted 1 Dec 2026. Gemini 3.8 Flash is intro pricing and doubles 1 Jan 2027 ($1.50/$7.50) — flagged in the UI data.
- Gemini 3.1 Pro: input $2.00, output $12.00, cache read $0.20, cache write —
- Gemini 3.8 Flash: input $0.75, output $3.75, cache read $0.075, cache write —
- Gemini 2.5 Flash-Lite: input $0.10, output $0.40, cache read $0.01, cache write —

## Mistral — https://docs.mistral.ai/inference/pricing — checked 2026-12-19
Batch: 50% off. Cached input up to 90% off.
- Mistral Large 4: input $0.70, output $2.10, cache read $0.07, cache write —
- Mistral Small 4: input $0.15, output $0.60, cache read $0.015, cache write —
- Ministral 3 3B: input $0.10, output $0.10, cache read $0.01, cache write —

## DeepSeek — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-19
Peak/off-peak pricing: figures below are **off-peak**; peak is 2×. No batch discount published, so batch lever = 0 for DeepSeek (honest zero, not an assumed 50%).
- DeepSeek V4 Pro: input $0.66, output $1.98, cache read $0.022, cache write —
- DeepSeek V3.2: input $0.28, output $0.42, cache read $0.028, cache write —
- DeepSeek Flash: input $0.15, output $0.60, cache read $0.003, cache write —

## Meta Llama on Groq (open-weight, hosted) — https://groq.com/pricing — checked 2026-12-19
No prompt-cache discount published, so caching lever = 0 on Groq. Batch: 50% off.
- Llama 4 Maverick (Groq): input $0.20, output $0.60, cache read —, cache write —
- Llama 3.3 70B (Groq): input $0.59, output $0.79, cache read —, cache write —
- Llama 3.1 8B Instant (Groq): input $0.05, output $0.08, cache read —, cache write —

## Audit note — 2026-12-19 (internal consistency check)

A code-vs-doc audit on 2026-12-19 compared every entry in `js/models.js`
against this file: all 18 models (6 providers) are present here with
input/output/cache prices matching the code exactly, and each provider
section carries an official pricing URL and a `checked 2026-12-19` date.
Batch discounts are stated per provider in prose above and match the code
(50% everywhere except DeepSeek, 0% — no batch discount published).

Gaps flagged honestly:

- **Provider-level sources, not per-model deep links.** Each model traces
  to its provider's pricing page and check date, not to a model-specific
  URL or archived snapshot. If a provider restructures its page, re-check
  from the provider URL.
- **This audit checked internal consistency only** (code ↔ this doc). It
  did not re-fetch the live provider pages, so it does not independently
  re-verify that the recorded prices still match the live pages today.
- **`cache write —` is ambiguous by design** (see header): it means either
  no separate write charge or no cache offered; the code models both as
  `cacheWrite: null`. Groq's `cache read —` is `cacheRead: null` (no
  cache discount), which correctly zeroes the caching lever.
- **DeepSeek V3.2 note inconsistency:** this file states DeepSeek figures
  are off-peak (peak 2×), but in `js/models.js` only DeepSeek V4 Pro and
  DeepSeek Flash carry the `Off-peak rate; peak is 2x` note — V3.2 does
  not. The prices agree; the in-code note should be added for consistency.
- **Time-sensitive prices:** Gemini 3.8 Flash intro pricing doubles
  1 Jan 2027 and DeepSeek peak hours double its rates; both need a
  re-check before/after those boundaries, as does any price here if
  submission slips — prices were checked 2026-12-19 and change often.
