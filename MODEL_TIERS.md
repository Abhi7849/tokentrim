# Model Tiers

Models are grouped into three quality tiers. A recommendation never goes below the tier the user's quality requirement demands for that task.

| Tier | Models | Meaning |
|---|---|---|
| 3 — Frontier | GPT-6.2 Sol, Claude Opus 5.5, Gemini 3.1 Pro, Mistral Large 4, DeepSeek V4 Pro, Llama 4 Maverick | Hardest reasoning, agentic, complex code |
| 2 — Mid | GPT-6.1 Terra, Claude Sonnet 5.5, Gemini 3.8 Flash, Mistral Small 4, DeepSeek V3.2, Llama 3.3 70B | Everyday production chat/RAG/code |
| 1 — Small | GPT-6 Luna, Claude Haiku 5.5, Gemini 2.5 Flash-Lite, Ministral 3 3B, DeepSeek Flash, Llama 3.1 8B | Classification, extraction, tagging, routing target |

## Minimum tier by task × quality requirement
- **Must stay frontier:** tier 3 for every task. No downgrade below frontier, no routing.
- **Good enough is fine:** tier 1 for classification/extraction and summarisation (well-specified, verifiable outputs where small models are routinely production-grade); tier 2 for chat, code, RAG and agentic work.
- **Cheapest that works:** tier 1 for every task, with the trade-off stated in the report.

## Sources for placements
Provider positioning and docs: OpenAI model pages (Sol/Terra/Luna as flagship/mid/small), Anthropic model overview (Opus/Sonnet/Haiku), Google Gemini model docs (Pro/Flash/Flash-Lite), Mistral model cards (Large/Small/Ministral), DeepSeek API docs (V4 Pro/V3.2/Flash), Meta Llama model cards via Groq. Public leaderboards for cross-checking relative capability: LMArena (https://lmarena.ai) and Artificial Analysis (https://artificialanalysis.ai).

## Where I used judgment
Within-provider ordering (flagship > mid > small) is provider-stated. Cross-provider equivalence inside a tier is my judgment, cross-checked against the leaderboards above — a tier means "same job class", not "identical quality". Routing assumes 60% of live requests are easy enough for a tier-1 model; that split is stated in the UI and is the single most sensitive assumption in the report. Tokenizers differ across providers, so the same prompt is not the same token count everywhere; the engine prices the user's stated averages as-is and says so.
