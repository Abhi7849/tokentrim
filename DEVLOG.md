# Devlog

## 2026-12-19 — Day 1
Chose the name TokenTrim and a zero-build vanilla stack. The interesting design problem was lever interaction: caching, batch and routing all discount overlapping token pools, so naive per-lever estimates overstate savings — exactly the kind of inflated number that would make an engineer distrust the tool. Solution: a state object (model, route model, cache share, batch share, route share) that partitions requests into non-overlapping buckets, re-priced after each lever. Deltas sum exactly; a test asserts it.

Pricing research took longer than expected because the model landscape moved this month: GPT-5 shut down 11 Dec, Gemini 2.5 was rerouted 1 Dec, DeepSeek moved to peak/off-peak pricing, and Mistral Large 4 replaced Large 3/Medium. I recorded caveats (intro prices, off-peak rates, prompt-length tiers) in PRICING_SOURCES.md instead of silently picking convenient numbers.

Intake: built the deterministic parser first so the tool works with AI off, then the optional LLM endpoint behind caps. The parser marks inferred fields; token averages are almost always inferred, and pretending otherwise would be dishonest.
