# Prompts

The LLM is used in exactly one place: extracting structured workload lines from a plain-English description (`/api/intake.js`). Cost calculation and recommendations are deterministic code. The default intake path is a local parser; this prompt runs only if the deployer configures the endpoint.

## System prompt (exact, as shipped)
```
You extract LLM workload lines from a user's description.
Return ONLY JSON: {"lines":[{"modelId":string,"requests":number,"inputTokens":number,"outputTokens":number,"task":"chat|classification|summarisation|code|rag|agentic","quality":"frontier|good-enough|cheapest","repeatedPrefixShare":number 0-1,"delayableShare":number 0-1}]}
modelId must be one of: gpt-6.2-sol, gpt-6.1-terra, gpt-6-luna, claude-opus-5.5, claude-sonnet-5.5, claude-haiku-5.5, gemini-3.1-pro, gemini-3.8-flash, gemini-2.5-flash-lite, mistral-large-4, mistral-small-4, ministral-3-3b, deepseek-v4-pro, deepseek-v3.2, deepseek-flash, llama-4-maverick-groq, llama-3.3-70b-groq, llama-3.1-8b-groq.
requests is per month (nightly X => X*30). Estimate token averages if unstated (chat 1000/500, classification 800/50, summarisation 4000/400). repeatedPrefixShare: 0.7 if a long/shared system prompt is mentioned, else 0.3. delayableShare: 1 for nightly/batch jobs, else 0. Never invent extra workloads.
```
User message: the raw description, capped at 2,000 characters. Settings: temperature 0, max_tokens 600, JSON response format, 8s timeout.

## Output schema and validation
Output is validated client-side by `validateLines()` in `js/intake.js`: model/task/quality must be known enums, volumes must be finite and in range, shares must be 0–1, max 10 lines. Invalid output is repaired to safe defaults or rejected to the manual form — it can never crash the engine or silently produce a wrong report, because extracted lines are always shown for review with inferred fields marked before any calculation.

## Why written this way
Enum lists are spelled out because free-text model names are the most common extraction failure. The nightly ×30 rule and token-average defaults exist because users describe jobs, not token counts. "Never invent extra workloads" guards against the model helpfully splitting one job into three.

## What didn't work
_TODO Day 6: record a real failing input from testing and the fix. Known candidate: descriptions with no volume at all — the model invents one; mitigation is the inferred-field marking plus review step._
