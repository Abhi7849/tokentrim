// Plain-English intake: deterministic local parser (default, free, works
// offline) + schema validation shared by the local parser and the optional
// LLM endpoint (/api/intake.js). The LLM only *extracts* fields; all cost
// maths stays in engine.js. Extracted lines are always shown for review
// before any calculation, with inferred fields marked.
import { MODELS, TASKS, QUALITY } from './models.js';

export const DEFAULTS = {
  requests: 10000, inputTokens: 1000, outputTokens: 500,
  task: 'chat', quality: 'good-enough',
  repeatedPrefixShare: 0.3, delayableShare: 0,
};

const MODEL_ALIASES = [
  [/gpt|openai|chatgpt/i, 'gpt-6.2-sol'],
  [/claude|anthropic|opus|sonnet|haiku/i, 'claude-sonnet-5.5'],
  [/gemini|google/i, 'gemini-3.8-flash'],
  [/mistral|ministral/i, 'mistral-large-4'],
  [/deepseek/i, 'deepseek-v3.2'],
  [/llama|groq/i, 'llama-3.3-70b-groq'],
];
const TASK_KEYWORDS = [
  [/classif|tag|extract|label|categor/i, 'classification'],
  [/summar/i, 'summarisation'],
  [/code|coding|programming/i, 'code'],
  [/rag|retrieval|search|q&a|knowledge base|docs/i, 'rag'],
  [/agent|multi-step|workflow|autonom/i, 'agentic'],
  [/chat|bot|support|assistant|conversation/i, 'chat'],
];

/** Parse "40k", "1.5 million", "200,000" style numbers near a keyword. */
export function parseCount(text){
  const m = String(text).replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(k|thousand|m|million)?/i);
  if (!m) return null;
  let n = parseFloat(m[1]);
  const unit = (m[2] || '').toLowerCase();
  if (unit === 'k' || unit === 'thousand') n *= 1e3;
  if (unit === 'm' || unit === 'million') n *= 1e6;
  return Math.round(n);
}

function requestsIn(segment){
  // Look for a number tied to a volume word, else first big number.
  const tied = segment.match(/([\d.,]+\s*(?:k|thousand|m|million)?)\s*(?:requests|chats|calls|tickets|jobs|queries|messages|users|documents|docs|emails|items|conversations)?\s*(?:a|per|\/)\s*(?:month|mo\b)/i)
    || segment.match(/([\d.,]+\s*(?:k|thousand|m|million)?)\s*(?:requests|chats|calls|tickets|jobs|queries|messages|documents|docs|emails|conversations)/i);
  const nightly = /nightly|daily|every night|each night/i.test(segment);
  const explicitMonthly = /(?:a|per|\/)\s*(?:month|mo\b)/i.test(segment);
  if (tied) return nightly && !explicitMonthly ? parseCount(tied[1]) * 30 : parseCount(tied[1]);
  const any = segment.match(/([\d.,]+\s*(?:k|thousand|m|million))/i);
  if (any){ const n = parseCount(any[1]); return nightly ? n * 30 : n; }
  return null;
}

/**
 * Deterministic parser: splits the description into workload segments and
 * extracts what it can. Returns { lines, inferred: [fieldNames per line] }.
 * Never throws; empty result means "couldn't parse — use the manual form".
 */
export function parseDescription(text){
  const clean = String(text || '').trim();
  if (clean.length < 10) return { lines: [], inferred: [] };
  const segments = clean.split(/\band\b|;|\n|,\s*(?=a |an |the |we |our )/i).map(s => s.trim()).filter(s => s.length > 8);
  const parts = segments.length ? segments : [clean];
  const lines = [], inferred = [];
  for (const seg of parts.slice(0, 6)){
    const line = { ...DEFAULTS, modelId: 'gpt-6.2-sol' };
    const inf = new Set(Object.keys(DEFAULTS).concat('modelId'));
    for (const [re, id] of MODEL_ALIASES) if (re.test(seg) || re.test(clean)){ line.modelId = id; inf.delete('modelId'); break; }
    for (const [re, task] of TASK_KEYWORDS) if (re.test(seg)){ line.task = task; inf.delete('task'); break; }
    const req = requestsIn(seg);
    if (req){ line.requests = req; inf.delete('requests'); }
    if (/long (system )?prompt|big (system )?prompt|large context/i.test(seg)){ line.inputTokens = 4000; line.repeatedPrefixShare = 0.7; }
    if (/short prompt|small prompt/i.test(seg)){ line.inputTokens = 300; line.repeatedPrefixShare = 0.2; }
    if (/nightly|batch|offline|overnight|can wait|not urgent/i.test(seg)){ line.delayableShare = 1; inf.delete('delayableShare'); }
    if (/frontier|best quality|must be perfect|highest quality/i.test(seg)){ line.quality = 'frontier'; inf.delete('quality'); }
    if (/cheapest|as cheap as possible/i.test(seg)){ line.quality = 'cheapest'; inf.delete('quality'); }
    // Skip segments with no signal at all (no task, no volume, no model)
    if (inf.has('task') && inf.has('requests') && inf.has('modelId')) continue;
    lines.push(line); inferred.push([...inf]);
  }
  return { lines, inferred };
}

/** Schema validation for intake output (local or LLM). Returns {ok, errors, lines}. */
export function validateLines(input){
  const errors = [];
  if (!Array.isArray(input) || input.length === 0) return { ok:false, errors:['No workload lines'], lines:[] };
  if (input.length > 10) errors.push('Too many lines (max 10)');
  const lines = input.slice(0, 10).map((raw, i) => {
    const l = { ...DEFAULTS, ...(raw || {}) };
    if (!MODELS.some(m => m.id === l.modelId)){ errors.push(`Line ${i+1}: unknown model "${l.modelId}"`); l.modelId = 'gpt-6.2-sol'; }
    if (!TASKS.includes(l.task)){ errors.push(`Line ${i+1}: unknown task "${l.task}"`); l.task = 'chat'; }
    if (!QUALITY.includes(l.quality)){ errors.push(`Line ${i+1}: unknown quality "${l.quality}"`); l.quality = 'good-enough'; }
    for (const f of ['requests','inputTokens','outputTokens']){
      l[f] = Number(l[f]);
      if (!Number.isFinite(l[f]) || l[f] < 0 || l[f] > 1e10){ errors.push(`Line ${i+1}: ${f} out of range`); l[f] = DEFAULTS[f]; }
    }
    for (const f of ['repeatedPrefixShare','delayableShare']){
      l[f] = Number(l[f]);
      if (!Number.isFinite(l[f]) || l[f] < 0 || l[f] > 1){ errors.push(`Line ${i+1}: ${f} must be 0–1`); l[f] = DEFAULTS[f]; }
    }
    return l;
  });
  return { ok: errors.length === 0, errors, lines };
}
