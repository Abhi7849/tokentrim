import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyseLine, analyseWorkload, baseCost, stateCost,
  rankedOptions, cheapestSmall, ROUTING_EASY_SHARE, COMMITTED_DISCOUNT,
} from '../js/engine.js';
import { modelById } from '../js/models.js';

const line = (over = {}) => ({ modelId:'gpt-6.2-sol', requests:40000, inputTokens:2500, outputTokens:600,
  task:'chat', quality:'good-enough', repeatedPrefixShare:0.7, delayableShare:0, ...over });
const lever = (r, key) => r.levers.find(l => l.key === key).saving;
const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('zero-volume line: every cost and lever is exactly zero, model kept', () => {
  const r = analyseLine(line({ requests: 0, delayableShare: 1 }));
  assert.equal(r.currentCost, 0);
  assert.equal(r.optimisedCost, 0);
  assert.equal(r.saving, 0);
  assert.ok(r.levers.every(l => l.saving === 0));
  assert.equal(r.recommendedModel.id, 'gpt-6.2-sol'); // no fake "downgrade" at $0
});

test('zero-token line (requests but no tokens) costs zero', () => {
  const r = analyseLine(line({ inputTokens: 0, outputTokens: 0 }));
  assert.equal(r.currentCost, 0);
  assert.equal(r.optimisedCost, 0);
  // Input-only and output-only lines price only the non-zero side.
  assert.equal(baseCost(line({ outputTokens: 0 }), modelById('gpt-6.2-sol')), 200); // 100M in * $2
  assert.equal(baseCost(line({ inputTokens: 0 }), modelById('gpt-6.2-sol')), 240);  // 24M out * $10
});

test('boundary cache share: 0% is list price, 100% bills prefix at cache-read + amortised write', () => {
  const sol = modelById('gpt-6.2-sol');
  const state = { model: sol, routeModel: sol, batchShare: 0, routeShare: 0 };
  assert.equal(stateCost(line(), { ...state, cacheShare: 0 }), 440);
  // 100M in * ($0.10 cacheRead + 1% * $2.50 cacheWrite) = $12.50, + $240 output
  assert.ok(close(stateCost(line(), { ...state, cacheShare: 1 }), 252.5));
  const full = analyseLine(line({ repeatedPrefixShare: 1 }));
  const none = analyseLine(line({ repeatedPrefixShare: 0 }));
  assert.ok(lever(full, 'caching') > lever(none, 'caching'));
});

test('boundary batch share: 100% delayable gets the full batch discount, 0% gets none', () => {
  const sol = modelById('gpt-6.2-sol');
  const state = { model: sol, routeModel: sol, cacheShare: 0, routeShare: 0 };
  assert.equal(stateCost(line(), { ...state, batchShare: 0 }), 440);
  assert.equal(stateCost(line(), { ...state, batchShare: 1 }), 220); // 50% batch discount
  assert.equal(stateCost(line(), { ...state, batchShare: 0.5 }), 330);
});

test('batch lever is zero on a provider with no batch discount, even at 100% delayable', () => {
  // DeepSeek batchDiscount is 0; cheapest-quality classification stays on it
  // only if it is the recommended model, so price the state directly too.
  const ds = modelById('deepseek-v3.2');
  assert.equal(ds.batchDiscount, 0);
  const state = { model: ds, routeModel: ds, cacheShare: 0, routeShare: 0 };
  assert.equal(stateCost(line(), { ...state, batchShare: 1 }),
               stateCost(line(), { ...state, batchShare: 0 }));
});

test('caching lever is zero when the model offers no cache discount', () => {
  // Llama on Groq has cacheRead: null — a 100% repeated prefix saves nothing.
  const r = analyseLine(line({ modelId: 'llama-3.1-8b-groq', task: 'classification',
    quality: 'cheapest', repeatedPrefixShare: 1 }));
  assert.equal(r.recommendedModel.cacheRead, null);
  assert.equal(lever(r, 'caching'), 0);
});

test('out-of-range shares are clamped: >1 behaves as 1, <0 and NaN behave as 0', () => {
  assert.ok(close(lever(analyseLine(line({ repeatedPrefixShare: 5 })), 'caching'),
                  lever(analyseLine(line({ repeatedPrefixShare: 1 })), 'caching')));
  assert.equal(lever(analyseLine(line({ repeatedPrefixShare: -2 })), 'caching'), 0);
  assert.equal(lever(analyseLine(line({ repeatedPrefixShare: NaN })), 'caching'), 0);
  assert.ok(close(lever(analyseLine(line({ delayableShare: 2 })), 'batch'),
                  lever(analyseLine(line({ delayableShare: 1 })), 'batch')));
  assert.equal(lever(analyseLine(line({ delayableShare: -1 })), 'batch'), 0);
  assert.equal(lever(analyseLine(line({ delayableShare: 'soon' })), 'batch'), 0);
});

test('unknown model id throws instead of silently pricing something else', () => {
  assert.throws(() => analyseLine(line({ modelId: 'gpt-99-ultra' })), /Unknown model: gpt-99-ultra/);
  assert.throws(() => analyseWorkload([line(), line({ modelId: undefined })]), /Unknown model/);
});

test('frontier quality keeps tier 3 even for a simple task, and never routes', () => {
  // Classification would normally allow tier 1; frontier must override that.
  const r = analyseLine(line({ task: 'classification', quality: 'frontier', outputTokens: 50 }));
  assert.equal(r.recommendedModel.tier, 3);
  assert.equal(lever(r, 'routing'), 0);
  assert.ok(rankedOptions(line({ quality: 'frontier' })).every(o => o.model.tier === 3));
});

test('annual saving is exactly monthly saving x 12 (single line and zero line)', () => {
  const w = analyseWorkload([line()]);
  assert.ok(close(w.annualSaving, w.monthlySaving * 12));
  assert.ok(w.monthlySaving > 0);
  const zero = analyseWorkload([line({ requests: 0 })]);
  assert.equal(zero.monthlySaving, 0);
  assert.equal(zero.annualSaving, 0);
});

test('committed-capacity lever is exactly 20% of the pre-committed remainder', () => {
  assert.equal(COMMITTED_DISCOUNT, 0.2);
  // Isolated: already-cheapest tier-1 model, no cache/batch/routing, so the
  // only saving is committed capacity: $6.92 -> $5.536.
  const r = analyseLine(line({ modelId: 'llama-3.1-8b-groq', task: 'classification',
    quality: 'cheapest', repeatedPrefixShare: 0, delayableShare: 0 }));
  assert.ok(close(r.currentCost, 6.92));
  assert.ok(close(lever(r, 'committed'), r.currentCost * 0.2));
  assert.ok(close(r.optimisedCost, r.currentCost * 0.8));
  // General case: committed is 20% of (optimised / 0.8), i.e. of what remained
  // after the other four levers — not 20% of the original bill.
  const g = analyseLine(line({ delayableShare: 0.5 }));
  assert.ok(close(lever(g, 'committed'), (g.optimisedCost / 0.8) * 0.2));
  assert.ok(lever(g, 'committed') < g.currentCost * 0.2);
});

test('routing split: 60% of live requests price on the small model, 40% stay', () => {
  assert.equal(ROUTING_EASY_SHARE, 0.6);
  const sol = modelById('gpt-6.2-sol'), luna = modelById('gpt-6-luna');
  // Sol bucket $440, Luna bucket 100M*$0.10 + 24M*$0.50 = $22.
  // 0.4*440 + 0.6*22 = 176 + 13.2 = 189.2
  const cost = stateCost(line(), { model: sol, routeModel: luna,
    cacheShare: 0, batchShare: 0, routeShare: ROUTING_EASY_SHARE });
  assert.ok(close(cost, 189.2));
  // Routing is skipped once already on a tier-1 model.
  const small = analyseLine(line({ modelId: 'llama-3.1-8b-groq', task: 'classification', quality: 'cheapest' }));
  assert.equal(lever(small, 'routing'), 0);
});

test('routing applies only to the non-batch remainder', () => {
  const live = lever(analyseLine(line({ delayableShare: 0 })), 'routing');
  const half = lever(analyseLine(line({ delayableShare: 0.5 })), 'routing');
  const allBatch = lever(analyseLine(line({ delayableShare: 1 })), 'routing');
  assert.ok(live > 0);
  assert.ok(close(half, live / 2, 1e-6), `${half} !== ${live / 2}`);
  assert.equal(allBatch, 0); // nothing live left to route
});

test('multi-line aggregation edge cases: empty, duplicated, and zero lines', () => {
  const empty = analyseWorkload([]);
  assert.deepEqual(
    { current: empty.current, optimised: empty.optimised,
      monthlySaving: empty.monthlySaving, annualSaving: empty.annualSaving },
    { current: 0, optimised: 0, monthlySaving: 0, annualSaving: 0 });
  assert.deepEqual(empty.leverTotals, {});

  const one = analyseWorkload([line()]);
  const twice = analyseWorkload([line(), line()]);
  assert.ok(close(twice.current, one.current * 2));
  assert.ok(close(twice.optimised, one.optimised * 2));
  assert.ok(close(twice.annualSaving, one.annualSaving * 2));

  const withZero = analyseWorkload([line(), line({ requests: 0 })]);
  assert.ok(close(withZero.current, one.current));
  assert.ok(close(withZero.optimised, one.optimised));

  // Lever totals carry all five levers and sum to the monthly saving.
  assert.deepEqual(Object.keys(one.leverTotals).sort(),
    ['batch', 'caching', 'committed', 'downgrade', 'routing']);
  const leverSum = Object.values(one.leverTotals).reduce((s, v) => s + v, 0);
  assert.ok(close(leverSum, one.monthlySaving, 1e-6));
});

test('rankedOptions is cheapest-first, tier-filtered, and respects the limit', () => {
  const opts = rankedOptions(line(), 3); // chat + good-enough needs tier >= 2
  assert.equal(opts.length, 3);
  assert.ok(opts.every(o => o.model.tier >= 2));
  assert.ok(opts[0].cost <= opts[1].cost && opts[1].cost <= opts[2].cost);
  assert.equal(rankedOptions(line(), 1).length, 1);
  assert.equal(rankedOptions(line({ quality: 'cheapest' }), 50).length, 18); // whole catalogue
  const small = cheapestSmall(line());
  assert.equal(small.tier, 1);
});

test('costs scale linearly with request volume', () => {
  const a = analyseLine(line());
  const b = analyseLine(line({ requests: 80000 }));
  assert.ok(close(b.currentCost, a.currentCost * 2));
  assert.ok(close(b.optimisedCost, a.optimisedCost * 2));
  assert.ok(close(b.saving, a.saving * 2));
});

// KNOWN BUG (reported, not fixed here): when the recommended model has a
// cache discount but the cheapest small routing target has none, routing can
// RAISE the cost. analyseLine clamps the reported routing saving at 0 but
// still advances to the pricier state, so optimisedCost goes up and the
// lever savings no longer sum to the total saving. Example below: pre-routing
// remainder is ~$1.50, optimised comes out ~$2.88 instead of ~$1.20.
test('routing never raises the optimised cost / lever savings always sum to total',
  () => {
    const r = analyseLine(line({ modelId: 'mistral-small-4', requests: 1000,
      inputTokens: 100000, outputTokens: 1, repeatedPrefixShare: 1, delayableShare: 0 }));
    const sum = r.levers.reduce((s, l) => s + l.saving, 0);
    assert.ok(close(sum, r.saving, 1e-9), `lever sum ${sum} !== saving ${r.saving}`);
  });

// KNOWN LIMITATION: the engine itself does not guard negative volume —
// analyseLine({requests:-1000}) returns negative costs. Both real entry
// points guard it (validateLines repairs negatives, the manual form clamps
// at 0), so this is defence-in-depth rather than a reachable bug today.
test('engine rejects or clamps negative request volume',
  () => {
    const r = analyseLine(line({ requests: -1000 }));
    assert.ok(r.currentCost >= 0 && r.optimisedCost >= 0);
  });
