import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyseLine, analyseWorkload, baseCost } from '../js/engine.js';
import { modelById } from '../js/models.js';

const line = (over = {}) => ({ modelId:'gpt-6.2-sol', requests:40000, inputTokens:2500, outputTokens:600,
  task:'chat', quality:'good-enough', repeatedPrefixShare:0.7, delayableShare:0, ...over });

test('current cost matches hand calculation', () => {
  // 40k req * 2500 in = 100M tokens * $2/1M = $200; 40k*600=24M out * $10 = $240
  assert.equal(baseCost(line(), modelById('gpt-6.2-sol')), 440);
  assert.equal(analyseLine(line()).currentCost, 440);
});

test('no double-counting: lever savings sum exactly to total saving', () => {
  const r = analyseLine(line({ delayableShare: 0.5 }));
  const sum = r.levers.reduce((s, l) => s + l.saving, 0);
  assert.ok(Math.abs(sum - r.saving) < 1e-9, `${sum} !== ${r.saving}`);
  assert.ok(r.optimisedCost < r.currentCost);
});

test('frontier requirement never downgrades below tier 3 and never routes', () => {
  const r = analyseLine(line({ quality:'frontier', task:'agentic' }));
  assert.equal(r.recommendedModel.tier, 3);
  assert.equal(r.levers.find(l => l.key === 'routing').saving, 0);
});

test('classification good-enough can use a small model', () => {
  const r = analyseLine(line({ task:'classification', outputTokens:50, requests:200000 }));
  assert.equal(r.recommendedModel.tier, 1);
});

test('caching saving is zero with no repeated prefix, positive with one', () => {
  const noCache = analyseLine(line({ repeatedPrefixShare: 0 }));
  const cache = analyseLine(line({ repeatedPrefixShare: 0.9 }));
  assert.equal(noCache.levers.find(l => l.key === 'caching').saving, 0);
  assert.ok(cache.levers.find(l => l.key === 'caching').saving > 0);
});

test('batch saving only on delayable share', () => {
  const none = analyseLine(line({ delayableShare: 0 }));
  const half = analyseLine(line({ delayableShare: 0.5 }));
  assert.equal(none.levers.find(l => l.key === 'batch').saving, 0);
  assert.ok(half.levers.find(l => l.key === 'batch').saving > 0);
});

test('already-cheapest model is kept, savings only from levers', () => {
  const r = analyseLine(line({ modelId:'llama-3.1-8b-groq', task:'classification', quality:'cheapest' }));
  assert.equal(r.recommendedModel.id, 'llama-3.1-8b-groq');
  assert.equal(r.levers.find(l => l.key === 'downgrade').saving, 0);
});

test('workload totals and annual saving aggregate correctly', () => {
  const w = analyseWorkload([line(), line({ task:'classification', requests:200000, outputTokens:50, delayableShare:1 })]);
  assert.ok(Math.abs(w.monthlySaving - (w.current - w.optimised)) < 1e-9);
  assert.ok(Math.abs(w.annualSaving - w.monthlySaving * 12) < 1e-9);
  const leverSum = Object.values(w.leverTotals).reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(leverSum - w.monthlySaving) < 1e-9);
});
