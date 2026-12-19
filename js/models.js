// Model catalogue. All prices USD per 1M tokens, checked 2026-12-19.
// Sources and caveats: PRICING_SOURCES.md. cacheWrite = null means the
// provider does not charge separately for cache writes (or has no cache).
// cacheRead = null means no prompt-cache discount is offered.
// batchDiscount = fraction off list price for batch/async processing.
/** @typedef {{id:string,provider:string,name:string,tier:number,input:number,output:number,cacheRead:number|null,cacheWrite:number|null,batchDiscount:number,note?:string}} Model */

/** @type {Model[]} */
export const MODELS = [
  // OpenAI — GPT-6 family (GPT-5 family shut down 11 Dec 2026)
  { id:'gpt-6.2-sol', provider:'OpenAI', name:'GPT-6.2 Sol', tier:3, input:2.00, output:10.00, cacheRead:0.10, cacheWrite:2.50, batchDiscount:0.5 },
  { id:'gpt-6.1-terra', provider:'OpenAI', name:'GPT-6.1 Terra', tier:2, input:1.00, output:5.00, cacheRead:0.05, cacheWrite:1.25, batchDiscount:0.5 },
  { id:'gpt-6-luna', provider:'OpenAI', name:'GPT-6 Luna', tier:1, input:0.10, output:0.50, cacheRead:0.01, cacheWrite:0.125, batchDiscount:0.5 },
  // Anthropic — Claude 5.5 family (Haiku price is the <=100K prompt rate)
  { id:'claude-opus-5.5', provider:'Anthropic', name:'Claude Opus 5.5', tier:3, input:4.00, output:20.00, cacheRead:0.20, cacheWrite:5.00, batchDiscount:0.5 },
  { id:'claude-sonnet-5.5', provider:'Anthropic', name:'Claude Sonnet 5.5', tier:2, input:2.00, output:10.00, cacheRead:0.10, cacheWrite:2.50, batchDiscount:0.5 },
  { id:'claude-haiku-5.5', provider:'Anthropic', name:'Claude Haiku 5.5', tier:1, input:0.10, output:0.50, cacheRead:0.01, cacheWrite:0.125, batchDiscount:0.5, note:'Rate for prompts up to 100K tokens' },
  // Google — Gemini (3.8 Flash intro price doubles 1 Jan 2027)
  { id:'gemini-3.1-pro', provider:'Google', name:'Gemini 3.1 Pro', tier:3, input:2.00, output:12.00, cacheRead:0.20, cacheWrite:null, batchDiscount:0.5 },
  { id:'gemini-3.8-flash', provider:'Google', name:'Gemini 3.8 Flash', tier:2, input:0.75, output:3.75, cacheRead:0.075, cacheWrite:null, batchDiscount:0.5, note:'Intro price; doubles 1 Jan 2027' },
  { id:'gemini-2.5-flash-lite', provider:'Google', name:'Gemini 2.5 Flash-Lite', tier:1, input:0.10, output:0.40, cacheRead:0.01, cacheWrite:null, batchDiscount:0.5 },
  // Mistral
  { id:'mistral-large-4', provider:'Mistral', name:'Mistral Large 4', tier:3, input:0.70, output:2.10, cacheRead:0.07, cacheWrite:null, batchDiscount:0.5 },
  { id:'mistral-small-4', provider:'Mistral', name:'Mistral Small 4', tier:2, input:0.15, output:0.60, cacheRead:0.015, cacheWrite:null, batchDiscount:0.5 },
  { id:'ministral-3-3b', provider:'Mistral', name:'Ministral 3 3B', tier:1, input:0.10, output:0.10, cacheRead:0.01, cacheWrite:null, batchDiscount:0.5 },
  // DeepSeek — off-peak rates (peak is 2x; see PRICING_SOURCES.md)
  { id:'deepseek-v4-pro', provider:'DeepSeek', name:'DeepSeek V4 Pro', tier:3, input:0.66, output:1.98, cacheRead:0.022, cacheWrite:null, batchDiscount:0, note:'Off-peak rate; peak is 2x' },
  { id:'deepseek-v3.2', provider:'DeepSeek', name:'DeepSeek V3.2', tier:2, input:0.28, output:0.42, cacheRead:0.028, cacheWrite:null, batchDiscount:0, note:'Off-peak rate; peak is 2x' },
  { id:'deepseek-flash', provider:'DeepSeek', name:'DeepSeek Flash', tier:1, input:0.15, output:0.60, cacheRead:0.003, cacheWrite:null, batchDiscount:0, note:'Off-peak rate; peak is 2x' },
  // Meta Llama (open-weight) hosted on Groq — no cache discount published
  { id:'llama-4-maverick-groq', provider:'Llama (Groq)', name:'Llama 4 Maverick (Groq)', tier:3, input:0.20, output:0.60, cacheRead:null, cacheWrite:null, batchDiscount:0.5 },
  { id:'llama-3.3-70b-groq', provider:'Llama (Groq)', name:'Llama 3.3 70B (Groq)', tier:2, input:0.59, output:0.79, cacheRead:null, cacheWrite:null, batchDiscount:0.5 },
  { id:'llama-3.1-8b-groq', provider:'Llama (Groq)', name:'Llama 3.1 8B Instant (Groq)', tier:1, input:0.05, output:0.08, cacheRead:null, cacheWrite:null, batchDiscount:0.5 },
];

export const TASKS = ['chat','classification','summarisation','code','rag','agentic'];
export const TASK_LABELS = { chat:'Chat', classification:'Classification / extraction', summarisation:'Summarisation', code:'Code generation', rag:'RAG / Q&A', agentic:'Agentic / multi-step' };
export const QUALITY = ['frontier','good-enough','cheapest'];
export const QUALITY_LABELS = { frontier:'Must stay frontier', 'good-enough':'Good enough is fine', cheapest:'Cheapest that works' };

export function modelById(id){ return MODELS.find(m=>m.id===id) || null; }

/**
 * Minimum quality tier a line needs, given task + quality requirement.
 * Rationale and sources: MODEL_TIERS.md.
 */
export function requiredTier(task, quality){
  if (quality === 'frontier') return 3;
  if (quality === 'cheapest') return 1;
  // good-enough: simple, well-specified tasks are served well by small models;
  // agentic/code work still needs a mid-tier model.
  if (task === 'classification' || task === 'summarisation') return 1;
  return 2;
}
