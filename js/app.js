import { MODELS, TASKS, TASK_LABELS, QUALITY, QUALITY_LABELS, modelById } from './models.js';
import { analyseWorkload } from './engine.js';
import { parseDescription, validateLines, DEFAULTS } from './intake.js';

const $ = (s) => document.querySelector(s);
const STORE_KEY = 'tokentrim-state-v1';
const MAX_LINES = 10;              // matches validateLines() in intake.js
const MAX_COUNT = 1e10;            // matches validateLines() in intake.js
const COUNT_FIELDS = ['requests', 'inputTokens', 'outputTokens'];
const SHARE_FIELDS = ['repeatedPrefixShare', 'delayableShare'];
const LINE_FIELDS = ['modelId', 'task', 'quality', ...COUNT_FIELDS, ...SHARE_FIELDS];
const FIELD_LABELS = {
  modelId: 'Current model', task: 'Task type', quality: 'Quality requirement',
  requests: 'Requests / month', inputTokens: 'Avg input tokens', outputTokens: 'Avg output tokens',
  repeatedPrefixShare: 'Repeated prefix share %', delayableShare: 'Can wait 24h %',
};
const SPEND_BANDS = ['', 'Under $100', '$100–$1,000', '$1,000–$10,000', '$10,000+'];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => {
  if (!Number.isFinite(n)) return '$—';
  const abs = Math.abs(n);
  return (n < 0 ? '-$' : '$') + abs.toLocaleString('en-US',
    { maximumFractionDigits: abs < 100 ? 2 : 0, minimumFractionDigits: abs < 100 && abs > 0 ? 2 : 0 });
};
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const scrollToEl = (el) => el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });

/** Keep only known fields, so stored/shared/API lines can't smuggle extras
 *  into localStorage, the share URL, or the lead payload. */
function pickLine(l) {
  const out = {};
  for (const f of LINE_FIELDS) out[f] = l[f];
  return out;
}
const pickLines = (ls) => ls.map(pickLine);
const clone = (ls) => pickLines(ls).map((l) => ({ ...l }));

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (!Array.isArray(s) || !s.length) return null;
    const v = validateLines(s);
    return v.lines.length ? pickLines(v.lines) : null;
  } catch { return null; }
}
let saveWarned = false;
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(pickLines(lines))); return true; }
  catch {
    if (!saveWarned) {
      saveWarned = true;
      $('#lines-msg').textContent = "Couldn't save in this browser (storage full or blocked) — your lines still work for this visit.";
    }
    return false;
  }
}

let lines = load() || [{ ...DEFAULTS, modelId: 'gpt-6.2-sol', requests: 40000, inputTokens: 2500, outputTokens: 600, task: 'chat', repeatedPrefixShare: 0.7 }];
let inferred = lines.map(() => []);
let analysedLines = null;   // snapshot the visible report/share/lead refer to
let lastLeadKey = '';

function showLineError(text) {
  const el = $('#lines-error');
  el.textContent = text || '';
  el.hidden = !text;
}
function markStale() {
  const stale = analysedLines && !$('#results').hidden
    && JSON.stringify(pickLines(lines)) !== JSON.stringify(analysedLines);
  const el = $('#stale-msg');
  el.hidden = !stale;
  if (stale) el.textContent = 'Lines changed since this report — press “Show my savings” to update it. The share link and email form still use the report shown below.';
}

function options(list, labels, value) {
  return list.map((v) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(labels[v])}</option>`).join('');
}
function modelOptions(value) {
  const groups = {};
  for (const m of MODELS) (groups[m.provider] ||= []).push(m);
  return Object.entries(groups).map(([p, ms]) =>
    `<optgroup label="${esc(p)}">${ms.map((m) => `<option value="${esc(m.id)}" ${m.id === value ? 'selected' : ''}>${esc(m.name)} — $${m.input}/$${m.output} per 1M</option>`).join('')}</optgroup>`).join('');
}
const badge = (i, f) => inferred[i]?.includes(f) ? ' <span class="badge">inferred</span>' : '';

function fieldHtml(l, i, f) {
  const id = `line-${i}-${f}`;
  const label = `<label for="${id}">${FIELD_LABELS[f]}${badge(i, f)}</label>`;
  if (f === 'modelId') return `<div>${label}<select id="${id}" data-i="${i}" data-f="${f}">${modelOptions(l.modelId)}</select></div>`;
  if (f === 'task') return `<div>${label}<select id="${id}" data-i="${i}" data-f="${f}">${options(TASKS, TASK_LABELS, l.task)}</select></div>`;
  if (f === 'quality') return `<div>${label}<select id="${id}" data-i="${i}" data-f="${f}">${options(QUALITY, QUALITY_LABELS, l.quality)}</select></div>`;
  const isShare = SHARE_FIELDS.includes(f);
  const value = isShare ? Math.round(l[f] * 100) : l[f];
  const max = isShare ? 100 : MAX_COUNT;
  return `<div>${label}<input id="${id}" type="number" inputmode="numeric" min="0" max="${max}" step="1" required data-i="${i}" data-f="${f}" value="${esc(value)}"></div>`;
}

function renderLines() {
  $('#lines').innerHTML = lines.map((l, i) => `
  <fieldset class="line-card"><legend>Workload line ${i + 1}</legend>
    <div class="grid">${LINE_FIELDS.map((f) => fieldHtml(l, i, f)).join('')}</div>
    ${lines.length > 1 ? `<button type="button" class="secondary remove-line" data-remove="${i}" aria-label="Remove workload line ${i + 1}">Remove line</button>` : ''}
  </fieldset>`).join('');
  const add = $('#add-line');
  add.disabled = lines.length >= MAX_LINES;
  add.title = add.disabled ? `Maximum ${MAX_LINES} workload lines` : '';
}

/** Validate one raw field value. Returns {value} or {error}. Never coerces
 *  empty/negative/NaN/Infinity silently to 0. */
function parseField(f, raw) {
  if (f === 'modelId') return modelById(raw) ? { value: raw } : { error: 'choose a model from the list' };
  if (f === 'task') return TASKS.includes(raw) ? { value: raw } : { error: 'choose a task type from the list' };
  if (f === 'quality') return QUALITY.includes(raw) ? { value: raw } : { error: 'choose a quality requirement from the list' };
  const text = String(raw ?? '').trim();
  if (text === '') return { error: 'enter a number (0 is allowed)' };
  const n = Number(text);
  if (!Number.isFinite(n)) return { error: 'enter a finite number' };
  if (SHARE_FIELDS.includes(f)) {
    if (n < 0 || n > 100) return { error: 'enter a percentage between 0 and 100' };
    return { value: n / 100 };
  }
  if (n < 0) return { error: 'enter 0 or more — negative volumes are not meaningful' };
  if (n > MAX_COUNT) return { error: `that is larger than this tool supports (max ${MAX_COUNT.toLocaleString('en-US')})` };
  return { value: Math.round(n) };
}

/** Read every control (catches typed-but-not-committed values), validate,
 *  and only then update state. Returns false and focuses the first problem. */
function collectFromDom() {
  const candidate = clone(lines);
  const problems = [];
  document.querySelectorAll('#lines [data-f]').forEach((el) => {
    const i = +el.dataset.i, f = el.dataset.f;
    const r = parseField(f, el.value);
    if (r.error) {
      el.setAttribute('aria-invalid', 'true');
      problems.push({ el, text: `Line ${i + 1}, ${FIELD_LABELS[f]}: ${r.error}.` });
    } else {
      el.removeAttribute('aria-invalid');
      candidate[i][f] = r.value;
      if (COUNT_FIELDS.includes(f)) el.value = String(r.value);
    }
  });
  if (problems.length) {
    showLineError(problems.length === 1 ? problems[0].text
      : `${problems[0].text} (${problems.length} fields need fixing.)`);
    problems[0].el.focus();
    return false;
  }
  showLineError('');
  lines = candidate;
  return true;
}

// Delegated handlers, bound once. Editing a field must NOT re-render the
// list: that destroyed keyboard focus on every select/number change.
$('#lines').addEventListener('change', (e) => {
  const el = e.target.closest('[data-f]');
  if (!el) return;
  const i = +el.dataset.i, f = el.dataset.f;
  const r = parseField(f, el.value);
  if (r.error) {
    el.setAttribute('aria-invalid', 'true');
    showLineError(`Line ${i + 1}, ${FIELD_LABELS[f]}: ${r.error}.`);
    return; // keep the typed value visible so it can be corrected
  }
  el.removeAttribute('aria-invalid');
  showLineError('');
  lines[i][f] = r.value;
  if (COUNT_FIELDS.includes(f)) el.value = String(r.value);
  inferred[i] = (inferred[i] || []).filter((x) => x !== f);
  el.closest('div')?.querySelector('.badge')?.remove();
  save(); markStale();
});

$('#lines').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-remove]');
  if (!btn) return;
  const i = +btn.dataset.remove;
  lines.splice(i, 1); inferred.splice(i, 1);
  save(); renderLines(); markStale();
  $('#lines-msg').textContent = `Workload line ${i + 1} removed. ${lines.length} line${lines.length === 1 ? '' : 's'} remaining.`;
  // Focus was on the removed button; land somewhere sensible, not <body>.
  const next = document.querySelector(`[data-remove="${Math.min(i, lines.length - 1)}"]`) || $('#add-line');
  next.focus();
});

$('#add-line').addEventListener('click', () => {
  if (lines.length >= MAX_LINES) {
    $('#lines-msg').textContent = `Maximum ${MAX_LINES} workload lines — combine similar workloads into one line.`;
    return;
  }
  lines.push({ ...DEFAULTS, modelId: 'claude-sonnet-5.5' });
  inferred.push([]);
  save(); renderLines(); markStale();
  $(`#line-${lines.length - 1}-modelId`)?.focus();
});

async function fetchWithTimeout(url, opts, ms = 10000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctl.signal }); }
  finally { clearTimeout(t); }
}

$('#parse-btn').addEventListener('click', async () => {
  const btn = $('#parse-btn');
  const text = $('#describe').value.trim();
  const msg = $('#parse-msg');
  if (text.length < 10) {
    msg.textContent = 'Add a sentence or two about your workload first — or just fill the form below.';
    $('#describe').focus();
    return;
  }
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  msg.textContent = 'Parsing…';
  try {
    // Optional LLM endpoint: only if the deployer configured one (see
    // /api/intake.js, and the disclosure under the textarea). Any failure,
    // timeout, or schema-invalid reply falls back to the local parser.
    let parsed = null;
    try {
      const r = await fetchWithTimeout('/api/intake', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (r.ok) {
        const j = await r.json();
        const v = validateLines(j.lines);
        if (v.lines.length && !v.errors.length) {
          parsed = {
            lines: pickLines(v.lines),
            inferred: v.lines.map(() => ['inputTokens', 'outputTokens', 'repeatedPrefixShare', 'delayableShare']),
          };
        }
      }
    } catch { /* no backend deployed — expected on static hosting */ }
    if (!parsed) {
      parsed = parseDescription(text);
      parsed = { lines: pickLines(parsed.lines), inferred: parsed.inferred };
      if (parsed.lines.length) msg.textContent = 'Parsed locally in your browser (AI endpoint off). Please check the inferred fields.';
    } else {
      msg.textContent = 'Extracted — please check the inferred fields before calculating.';
    }
    if (!parsed.lines.length) {
      msg.textContent = "Couldn't extract a workload from that — no problem, just fill the form below manually. Your existing lines are unchanged.";
      return;
    }
    lines = parsed.lines;
    inferred = lines.map((_, i) => parsed.inferred[i] || []);
    save(); renderLines(); markStale();
    $('#lines-h').focus({ preventScroll: true });
    scrollToEl($('#lines-h'));
  } finally {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
  }
});

function renderResults(report, { focus = false } = {}) {
  $('#results').hidden = false;
  $('#headline').innerHTML = `
    <div class="stat"><span>Current monthly spend</span><span class="n">${money(report.current)}</span></div>
    <div class="stat"><span>Optimised monthly spend</span><span class="n">${money(report.optimised)}</span></div>
    <div class="stat save"><span>You could save / year</span><span class="n">${money(report.annualSaving)}</span><span>${money(report.monthlySaving)}/month</span></div>`;
  $('#cta').innerHTML = report.monthlySaving > 1000
    ? `<div class="cta"><h3>You're leaving ${money(report.monthlySaving)}/month on the table.</h3><p>Meterline's committed capacity + routing gateway captures this without your team re-platforming. <strong>Book a 20-minute call with Meterline</strong> and bring this report.</p></div>`
    : report.monthlySaving < 50
      ? `<div class="cta honest"><h3>Honestly? Your setup is already efficient.</h3><p>We found under $50/month — not worth a migration. Leave your email below and we'll tell you when prices drop for your stack instead.</p></div>`
      : `<div class="cta honest"><h3>${money(report.monthlySaving)}/month is worth an afternoon.</h3><p>Start with the biggest lever below. If volume grows, Meterline's committed capacity takes another 20% off.</p></div>`;
  const levers = Object.entries(report.leverTotals).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
  const max = levers[0]?.[1] || 1;
  const labels = { downgrade: 'Model downgrade', caching: 'Prompt caching', batch: 'Batch pricing', routing: 'Routing easy requests', committed: 'Committed capacity (20%)' };
  // Text alternative carries the actual values; the bars themselves are
  // decorative (the label + amount beside each bar are real text too).
  $('#chart-desc').textContent = levers.length
    ? `Bar chart of monthly savings by lever: ${levers.map(([k, v]) => `${labels[k] || k}, ${money(v)} per month`).join('; ')}.`
    : 'No lever savings found for this workload.';
  $('#chart').innerHTML = levers.length ? levers.map(([k, v]) =>
    `<div class="bar-row"><span class="bar-label">${esc(labels[k] || k)}</span><div class="bar-track" aria-hidden="true"><div class="bar" style="width:${Math.max(2, v / max * 100)}%"></div></div><strong class="bar-amount">${money(v)}/mo</strong></div>`).join('')
    : '<p>No lever savings found for this workload.</p>';
  $('#breakdown').innerHTML = report.results.map((r, i) => `
    <div class="line-card">
      <h4>Line ${i + 1}: ${esc(r.currentModel.name)} (${money(r.currentCost)}/mo) → ${esc(r.recommendedModel.name)} (${money(r.optimisedCost)}/mo) · save ${money(r.saving)}/mo</h4>
      <p>${esc(r.reason)}</p>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Top options for workload line ${i + 1}">
      <table><caption>Top options meeting your quality bar — line ${i + 1}</caption>
      <thead><tr><th scope="col">Model</th><th scope="col">Tier</th><th scope="col">Monthly cost</th><th scope="col">Trade-off</th></tr></thead>
      <tbody>${r.options.map((o) => `<tr><td>${esc(o.model.name)}</td><td>${['', 'Small', 'Mid', 'Frontier'][o.model.tier] || ''}</td><td>${money(o.cost)}</td><td>${o.model.id === r.recommendedModel.id ? 'Cheapest that meets the bar' : o.model.provider === r.currentModel.provider ? 'Same provider, less migration' : 'Different provider — check data policy'}</td></tr>`).join('')}</tbody></table>
      </div>
    </div>`).join('');
  markStale();
  if (focus) {
    $('#results-h').focus({ preventScroll: true });
    scrollToEl($('#results'));
  }
}

$('#analyse').addEventListener('click', () => {
  if (!collectFromDom()) return;
  const hasVolume = lines.some((l) => l.requests > 0 && (l.inputTokens > 0 || l.outputTokens > 0));
  if (!hasVolume) {
    showLineError('Enter at least one line with requests per month and some input or output tokens — with all-zero volumes there is no bill to optimise.');
    document.querySelector('#lines [data-f="requests"]')?.focus();
    return;
  }
  let report;
  try { report = analyseWorkload(lines); }
  catch {
    showLineError('Something in these lines could not be priced. Check the models and numbers, then try again.');
    return;
  }
  if (![report.current, report.optimised, report.monthlySaving].every(Number.isFinite)) {
    showLineError('Those volumes produce a bill too large to price reliably — check for extra zeros.');
    return;
  }
  save();
  analysedLines = clone(lines);
  renderResults(report, { focus: true });
});

// Base64url of UTF-8 JSON. Decodes both this and the old standard-base64
// (escape/unescape) links, so previously shared reports keep working.
function encodeReport(ls) {
  const bytes = new TextEncoder().encode(JSON.stringify(pickLines(ls)));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeReport(payload) {
  if (!payload || payload.length > 20000 || !/^[A-Za-z0-9\-_+/=]+$/.test(payload)) throw new Error('bad payload');
  const b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - b64.length % 4) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

$('#share').addEventListener('click', async () => {
  // Public report: the analysed snapshot only — email/company never included,
  // and later edits don't silently change what the link describes.
  const payload = encodeReport(analysedLines || lines);
  const url = `${location.origin}${location.pathname}#report=${payload}`;
  history.replaceState(null, '', `#report=${payload}`);
  const msg = $('#share-msg');
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
    await navigator.clipboard.writeText(url);
    msg.textContent = 'Link copied.';
  } catch {
    msg.innerHTML = `Copy this link manually: <a href="${esc(url)}">${esc(url)}</a>`;
  }
});

$('#lead-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const msg = $('#lead-msg');
  const submit = $('#lead-submit');
  const fd = new FormData(form);
  const email = String(fd.get('email') || '').trim();
  const company = String(fd.get('company') || '').trim().slice(0, 100);
  const role = String(fd.get('role') || '').trim().slice(0, 100);
  const spendBand = SPEND_BANDS.includes(fd.get('spendBand')) ? fd.get('spendBand') : '';
  const emailEl = $('#lead-email');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    emailEl.setAttribute('aria-invalid', 'true');
    msg.textContent = 'Enter a valid email address so we can send the report.';
    emailEl.focus();
    return;
  }
  emailEl.removeAttribute('aria-invalid');
  const lead = {
    email, company, role, spendBand,
    report: clone(analysedLines || lines), ts: new Date().toISOString(),
  };
  const leadKey = JSON.stringify({ ...lead, ts: '' });
  if (leadKey === lastLeadKey) {
    msg.textContent = 'Already saved for that email address — no need to submit again.';
    return;
  }
  submit.disabled = true;
  form.setAttribute('aria-busy', 'true');
  msg.textContent = 'Saving…';
  let storedLocally = false;
  try {
    const all = JSON.parse(localStorage.getItem('tokentrim-leads') || '[]');
    if (Array.isArray(all)) {
      all.push(lead);
      localStorage.setItem('tokentrim-leads', JSON.stringify(all));
      storedLocally = true;
    }
  } catch { /* private mode / quota: server attempt below still runs */ }
  const localNote = storedLocally ? ' Saved on this device.' : '';
  try {
    const r = await fetchWithTimeout('/api/lead', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(lead),
    });
    if (r.ok) {
      lastLeadKey = leadKey;
      // The API stores the lead; whether an email is actually sent depends
      // on deployer config the client cannot see, so don't promise an inbox.
      msg.textContent = 'Report saved for that email address. Keep the share link above handy — it opens this exact report anywhere.';
    } else if (r.status === 400) {
      msg.textContent = `The server rejected that submission — check the email address and try again.${localNote}`;
    } else if (r.status === 429) {
      msg.textContent = `Too many submissions right now — please try again later.${localNote}`;
    } else if (r.status === 501) {
      lastLeadKey = leadKey;
      msg.textContent = `Saved on this device (email backend not deployed in this demo). Your share link above works anywhere.`;
    } else {
      msg.textContent = `Couldn't save on the server just now — please try again.${localNote}`;
    }
  } catch {
    msg.textContent = storedLocally
      ? 'Saved on this device — the server could not be reached. Your share link above works anywhere.'
      : "Couldn't save just now (server unreachable and browser storage blocked). Copy the share link above to keep this report.";
    if (storedLocally) lastLeadKey = leadKey;
  } finally {
    submit.disabled = false;
    form.removeAttribute('aria-busy');
  }
});

// Shared report in URL hash. Rendered without stealing focus/scroll on load,
// and deliberately NOT saved over the visitor's own stored lines.
renderLines();
if (location.hash.startsWith('#report=')) {
  try {
    const v = validateLines(decodeReport(location.hash.slice(8)));
    if (!v.lines.length) throw new Error('no lines');
    lines = pickLines(v.lines);
    inferred = lines.map(() => []);
    analysedLines = clone(lines);
    renderLines();
    renderResults(analyseWorkload(lines));
    $('#share-msg').textContent = v.errors.length
      ? 'Loaded shared report — some values in the link were invalid and were reset to defaults, so check the lines above.'
      : 'Loaded shared report. Edit the lines and press “Show my savings” to make it your own.';
  } catch {
    $('#lines-msg').textContent = "That shared report link couldn't be read — it may be truncated. Your own saved lines are shown instead.";
  }
}
