import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDescription, parseCount, validateLines, DEFAULTS } from '../js/intake.js';
import { analyseLine } from '../js/engine.js';

const validLine = (over = {}) => ({ modelId: 'gpt-6-luna', task: 'chat', quality: 'cheapest',
  requests: 1000, inputTokens: 500, outputTokens: 200,
  repeatedPrefixShare: 0.2, delayableShare: 0, ...over });

test('validateLines rejects non-array, empty, and null input', () => {
  for (const bad of [null, undefined, 'a workload', 42, {}, []]) {
    const r = validateLines(bad);
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.deepEqual(r.lines, []);
    assert.ok(r.errors.length >= 1);
  }
});

test('validateLines caps at 10 lines and reports the overflow', () => {
  const r = validateLines(Array.from({ length: 11 }, () => validLine()));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => /Too many lines/.test(e)));
  assert.equal(r.lines.length, 10);
  assert.equal(validateLines(Array.from({ length: 10 }, () => validLine())).ok, true);
});

test('validateLines fills missing fields from defaults; missing modelId is an error', () => {
  const r = validateLines([{ modelId: 'gpt-6-luna' }]);
  assert.equal(r.ok, true);
  assert.equal(r.lines[0].requests, DEFAULTS.requests);
  assert.equal(r.lines[0].task, DEFAULTS.task);
  assert.equal(r.lines[0].quality, DEFAULTS.quality);

  const noModel = validateLines([{}]);
  assert.equal(noModel.ok, false);
  assert.ok(noModel.errors.some(e => /unknown model/.test(e)));
  assert.equal(noModel.lines[0].modelId, 'gpt-6.2-sol'); // repaired, engine-safe
});

test('validateLines survives null/garbage entries and coerces numeric strings', () => {
  const r = validateLines([null, 'junk', validLine({ requests: '5000', repeatedPrefixShare: '0.5' })]);
  assert.equal(r.ok, false); // first two lines have no model
  assert.equal(r.lines.length, 3);
  assert.equal(r.lines[2].requests, 5000);
  assert.equal(r.lines[2].repeatedPrefixShare, 0.5);
  for (const l of r.lines) assert.ok(Number.isFinite(l.requests) && l.requests >= 0);
});

test('validateLines boundary values: exact limits pass, just outside fails', () => {
  assert.equal(validateLines([validLine({ requests: 0 })]).ok, true);
  assert.equal(validateLines([validLine({ requests: 1e10 })]).ok, true);
  assert.equal(validateLines([validLine({ repeatedPrefixShare: 0, delayableShare: 1 })]).ok, true);

  for (const over of [{ requests: 1e10 + 1 }, { requests: -1 }, { inputTokens: Infinity },
                      { outputTokens: NaN }, { repeatedPrefixShare: 1.0001 },
                      { delayableShare: -0.1 }, { delayableShare: 'later' }]) {
    const r = validateLines([validLine(over)]);
    assert.equal(r.ok, false, JSON.stringify(over));
    const l = r.lines[0]; // repaired back inside the valid range
    assert.ok(l.requests >= 0 && l.requests <= 1e10);
    assert.ok(l.repeatedPrefixShare >= 0 && l.repeatedPrefixShare <= 1);
    assert.ok(l.delayableShare >= 0 && l.delayableShare <= 1);
  }
});

test('repaired validateLines output always prices safely in the engine', () => {
  const bad = validateLines([{ modelId: 'nope', task: 'dancing', quality: 'perfect',
    requests: -5, inputTokens: 'x', outputTokens: 100, repeatedPrefixShare: 7, delayableShare: -1 }]);
  assert.equal(bad.ok, false);
  const r = analyseLine(bad.lines[0]);
  assert.ok(Number.isFinite(r.currentCost) && r.currentCost >= 0);
  assert.ok(Number.isFinite(r.optimisedCost) && r.optimisedCost >= 0);
});

test('parseCount edge cases: units, commas, rounding, no-number', () => {
  assert.equal(parseCount('0'), 0);
  assert.equal(parseCount('2.5k'), 2500);
  assert.equal(parseCount('40 K'), 40000);
  assert.equal(parseCount('1 thousand'), 1000);
  assert.equal(parseCount('3m'), 3000000);
  assert.equal(parseCount('2 million'), 2000000);
  assert.equal(parseCount('10,00,000'), 1000000); // Indian comma grouping
  assert.equal(parseCount('1.5'), 2);             // rounds to whole requests
  assert.equal(parseCount(''), null);
  assert.equal(parseCount('k'), null);            // unit with no number
  assert.equal(parseCount('no numbers here'), null);
});

test('empty, short, and non-string input falls back to zero lines without throwing', () => {
  for (const input of ['', '   ', 'hi', 'hello there', null, undefined, 123456789012, {}]) {
    const r = parseDescription(input);
    assert.deepEqual(r.lines, [], String(input));
    assert.deepEqual(r.inferred, []);
  }
});

test('long gibberish with no workload signal parses to zero lines', () => {
  const r = parseDescription('the quick brown fox jumps over the lazy dog repeatedly every single day');
  assert.equal(r.lines.length, 0);
});

test('inferred marking: stated fields are not marked, guessed fields are', () => {
  const { lines, inferred } = parseDescription(
    'We use Claude for agentic work, 5k requests a month, must be perfect quality');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].modelId, 'claude-sonnet-5.5');
  assert.equal(lines[0].task, 'agentic');
  assert.equal(lines[0].requests, 5000);
  assert.equal(lines[0].quality, 'frontier');
  for (const stated of ['modelId', 'task', 'requests', 'quality'])
    assert.ok(!inferred[0].includes(stated), `${stated} should not be inferred`);
  for (const guessed of ['inputTokens', 'outputTokens', 'repeatedPrefixShare'])
    assert.ok(inferred[0].includes(guessed), `${guessed} should be inferred`);
});

test('nightly/batch wording sets delayableShare 1; nightly volume scales to monthly', () => {
  const nightly = parseDescription('a nightly classification job processing 10k');
  assert.equal(nightly.lines[0].delayableShare, 1);
  assert.equal(nightly.lines[0].requests, 300000); // 10k/night x 30
  assert.ok(!nightly.inferred[0].includes('delayableShare'));

  const batch = parseDescription('an offline summarisation batch job, 20k documents a month, can wait');
  assert.equal(batch.lines[0].delayableShare, 1);
  assert.equal(batch.lines[0].task, 'summarisation');
});

test('quality wording: frontier and cheapest are extracted', () => {
  const frontier = parseDescription('a support chat bot on GPT models, 40k chats a month, highest quality');
  assert.equal(frontier.lines[0].quality, 'frontier');
  const cheapest = parseDescription('a classification job tagging 40k tickets a month, as cheap as possible');
  assert.equal(cheapest.lines[0].quality, 'cheapest');
});

test('model aliases and task keywords map to catalogue values', () => {
  const cases = [
    ['Gemini chat assistant handling 10k chats a month', 'gemini-3.8-flash', 'chat'],
    ['DeepSeek code generation, 10k requests a month', 'deepseek-v3.2', 'code'],
    ['Llama on Groq for RAG search over docs, 10k queries a month', 'llama-3.3-70b-groq', 'rag'],
    ['Mistral summarisation of 10k documents a month', 'mistral-large-4', 'summarisation'],
  ];
  for (const [text, modelId, task] of cases) {
    const { lines } = parseDescription(text);
    assert.equal(lines[0].modelId, modelId, text);
    assert.equal(lines[0].task, task, text);
  }
});

test('prompt-size wording adjusts token and prefix estimates (still marked inferred)', () => {
  const long = parseDescription('a support chat bot, 40k chats a month, long system prompt');
  assert.equal(long.lines[0].inputTokens, 4000);
  assert.equal(long.lines[0].repeatedPrefixShare, 0.7);
  assert.ok(long.inferred[0].includes('inputTokens')); // estimate, not stated

  const short = parseDescription('a support chat bot, 40k chats a month, short prompt');
  assert.equal(short.lines[0].inputTokens, 300);
  assert.equal(short.lines[0].repeatedPrefixShare, 0.2);
});

test('parser caps output at 6 workload lines', () => {
  const text = Array.from({ length: 8 },
    () => 'a support chat bot handling 10k chats a month').join('; ');
  const { lines, inferred } = parseDescription(text);
  assert.ok(lines.length <= 6, `got ${lines.length}`);
  assert.equal(inferred.length, lines.length);
});

// KNOWN INCONSISTENCY (reported, not fixed here): a nightly volume tied to a
// noun ("tags 10k tickets") is taken as the monthly figure, while an untied
// nightly volume ("processing 10k") is scaled x30 — the LLM intake prompt
// specifies nightly X => X*30 in both cases.
test('nightly volume tied to a noun also scales to monthly',
  () => {
    const { lines } = parseDescription('a nightly job that tags 10k tickets');
    assert.equal(lines[0].requests, 300000);
  });
