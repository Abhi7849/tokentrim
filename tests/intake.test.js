import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDescription, parseCount, validateLines } from '../js/intake.js';

test('parses the brief example into two lines with inferred fields marked', () => {
  const { lines, inferred } = parseDescription(
    'We run a support bot on GPT-4-class models, about 40k chats a month, long system prompt, and a nightly job that tags 200k tickets.');
  assert.ok(lines.length >= 1);
  assert.ok(lines.some(l => l.requests === 40000));
  assert.ok(lines.some(l => l.task === 'classification' || l.delayableShare === 1));
  assert.ok(inferred.flat().includes('outputTokens')); // guessed values are marked
});

test('parseCount handles k / million / commas', () => {
  assert.equal(parseCount('40k'), 40000);
  assert.equal(parseCount('1.5 million'), 1500000);
  assert.equal(parseCount('200,000'), 200000);
  assert.equal(parseCount('no numbers here'), null);
});

test('gibberish parses to zero lines (manual-form fallback)', () => {
  assert.equal(parseDescription('hello there').lines.length, 0);
  assert.equal(parseDescription('').lines.length, 0);
});

test('schema validation rejects/repairs bad LLM output', () => {
  const bad = validateLines([{ modelId:'not-a-model', task:'dancing', quality:'perfect',
    requests:-5, inputTokens:'x', outputTokens:100, repeatedPrefixShare:7, delayableShare:-1 }]);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 4);
  const l = bad.lines[0]; // repaired to safe values, never crashes the engine
  assert.ok(l.requests >= 0 && l.repeatedPrefixShare <= 1 && l.delayableShare >= 0);
  const good = validateLines([{ modelId:'gpt-6-luna', task:'chat', quality:'cheapest',
    requests:1000, inputTokens:500, outputTokens:200, repeatedPrefixShare:0.2, delayableShare:0 }]);
  assert.equal(good.ok, true);
});
