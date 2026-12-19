// Deterministic cost engine. No LLM anywhere near the maths.
//
// Lever order (documented in ARCHITECTURE.md and shown in the UI):
//   1. Model downgrade  — pick the cheapest model meeting the quality tier.
//   2. Prompt caching   — on the *recommended* model, repeated prefix only.
//   3. Batch pricing    — on the delayable share of what remains.
//   4. Routing          — easy share of the non-batch remainder to a small model.
//   5. Committed capacity — flat 20% off the final figure (Meterline).
// Each lever's saving is (cost before lever) - (cost after lever), computed
// by re-pricing the whole line from a state object. Because every delta is
// measured on the already-discounted remainder, levers cannot double-count:
// sum(lever savings) === currentCost - optimisedCost, exactly (tested).
import { MODELS, modelById, requiredTier } from './models.js';

export const ROUTING_EASY_SHARE = 0.6; // 60% of requests are "easy" (see MODEL_TIERS.md)
export const COMMITTED_DISCOUNT = 0.2; // flat 20% off list, per brief
const CACHE_WRITE_AMORTISATION = 0.01; // assume prefix rewritten ~1% as often as read

/** Monthly cost of one line on one model, no levers. */
export function baseCost(line, model){
  const inTok = line.requests * line.inputTokens / 1e6;
  const outTok = line.requests * line.outputTokens / 1e6;
  return inTok * model.input + outTok * model.output;
}

/**
 * Price a line from a lever state. Requests are partitioned, never overlapped:
 *  - batchShare of requests run async at (1-batchDiscount) on `model`;
 *  - of the remaining requests, routeShare go to `routeModel`, rest to `model`;
 *  - cacheShare of input tokens (the repeated prefix) bill at cacheRead
 *    (plus amortised cache writes) instead of full input price, in every bucket.
 */
export function stateCost(line, state){
  const { model, routeModel, cacheShare, batchShare, routeShare } = state;
  const bucket = (m) => {
    const inTok = line.requests * line.inputTokens / 1e6;
    const outTok = line.requests * line.outputTokens / 1e6;
    let inputCost;
    if (cacheShare > 0 && m.cacheRead !== null){
      const writeCost = m.cacheWrite ? m.cacheWrite * CACHE_WRITE_AMORTISATION : 0;
      inputCost = inTok * ((1 - cacheShare) * m.input + cacheShare * (m.cacheRead + writeCost));
    } else {
      inputCost = inTok * m.input;
    }
    return inputCost + outTok * m.output;
  };
  const batchPart = batchShare * (1 - model.batchDiscount) * bucket(model);
  const livePart = (1 - batchShare) * ((1 - routeShare) * bucket(model) + routeShare * bucket(routeModel));
  return batchPart + livePart;
}

/** Cheapest models meeting the line's quality tier, cheapest first. */
export function rankedOptions(line, limit = 3){
  const tier = requiredTier(line.task, line.quality);
  return MODELS
    .filter(m => m.tier >= tier)
    .map(m => ({ model: m, cost: baseCost(line, m) }))
    .sort((a, b) => a.cost - b.cost)
    .slice(0, limit);
}

/** Cheapest small (tier-1) model for routing easy requests. */
export function cheapestSmall(line){
  return MODELS.filter(m => m.tier === 1)
    .map(m => ({ model: m, cost: baseCost(line, m) }))
    .sort((a, b) => a.cost - b.cost)[0].model;
}

export function analyseLine(rawLine){
  const line = { ...rawLine,
    requests: Math.max(0, Number(rawLine.requests) || 0),
    inputTokens: Math.max(0, Number(rawLine.inputTokens) || 0),
    outputTokens: Math.max(0, Number(rawLine.outputTokens) || 0) };
  const current = modelById(line.modelId);
  if (!current) throw new Error(`Unknown model: ${line.modelId}`);
  const options = rankedOptions(line, 3);
  const recommended = options[0].model;
  const small = cheapestSmall(line);

  const levers = [];
  let state = { model: current, routeModel: current, cacheShare: 0, batchShare: 0, routeShare: 0 };
  let prev = stateCost(line, state);
  const currentCost = prev;
  const step = (key, label, next) => {
    const cost = stateCost(line, next);
    if (cost <= prev){ levers.push({ key, label, saving: prev - cost }); state = next; prev = cost; }
    else levers.push({ key, label, saving: 0 }); // lever would raise cost (e.g. routing loses cache discount): skip it
  };

  // 1. Downgrade (only if actually cheaper; never recommend a pricier model)
  if (baseCost(line, recommended) < baseCost(line, current)){
    step('downgrade', 'Model downgrade', { ...state, model: recommended, routeModel: recommended });
  } else {
    levers.push({ key:'downgrade', label:'Model downgrade', saving: 0 });
    state = { ...state, model: current, routeModel: current };
  }
  // 2. Caching on the recommended model
  step('caching', 'Prompt caching', { ...state, cacheShare: clamp01(line.repeatedPrefixShare) });
  // 3. Batch on the delayable share
  step('batch', 'Batch pricing', { ...state, batchShare: clamp01(line.delayableShare) });
  // 4. Routing easy share of the live remainder to a small model.
  //    Skipped (saving 0) if we already downgraded to a small model, or if
  //    the user said quality must stay frontier.
  const canRoute = line.quality !== 'frontier' && state.model.tier > 1;
  step('routing', 'Routing easy requests', canRoute
    ? { ...state, routeModel: small, routeShare: ROUTING_EASY_SHARE }
    : state);
  // 5. Committed capacity: flat 20% off what remains
  const committedSaving = prev * COMMITTED_DISCOUNT;
  levers.push({ key:'committed', label:'Committed capacity (Meterline, 20% off)', saving: committedSaving });
  const optimisedCost = prev - committedSaving;

  const chosen = state.model;
  const reason = chosen.id === current.id
    ? `Keep ${current.name} — it is already the cheapest model that meets your quality bar; savings come from pricing levers.`
    : `Switch ${current.name} → ${chosen.name}: cheapest model that meets your quality bar for ${line.task} work.`;

  return {
    line, currentModel: current, recommendedModel: chosen,
    currentCost, optimisedCost, saving: currentCost - optimisedCost,
    levers, options, reason,
  };
}

export function analyseWorkload(lines){
  const results = lines.map(analyseLine);
  const current = sum(results.map(r => r.currentCost));
  const optimised = sum(results.map(r => r.optimisedCost));
  const leverTotals = {};
  for (const r of results) for (const l of r.levers) leverTotals[l.key] = (leverTotals[l.key] || 0) + l.saving;
  return {
    results, current, optimised,
    monthlySaving: current - optimised,
    annualSaving: (current - optimised) * 12,
    leverTotals,
  };
}

function clamp01(x){ const n = Number(x); return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0; }
function sum(a){ return a.reduce((s, x) => s + x, 0); }
