/**
 * When each sourced value was last compared with its source, and how old that may get. A value (`let` or `fn`) with an `@url` carries
 * a `# checked:` line directly above its `@url`; its kind (a `# kind:` line directly above the `# checked:` line, or else the one in
 * the module's header) sets its maximum age. Plain Node, no dependencies: `tools/check-docs.mjs` refuses a sourced value without a
 * valid line and any other layout, and `tools/stale.mjs` lists the values that are due.
 *
 *   # checked: 2026-12-10 stated        the source states the figure
 *   # checked: 2026-12-10 derived       the source states the relation that the value is worked out from
 *   # checked: 2026-12-10 in range "…"  the source states a range or a bound, quoted, and the value is an estimate inside it
 *   # checked: 2026-12-10 not stated    the source was read and does not state the figure
 *   # checked: unverified               nobody has compared the value with its source
 *
 * After the status, a dated line may carry a quote: the source's own words, in straight double quotes, so that a reader can judge
 * the status again (`# checked: 2026-12-10 stated "SET: 180180.17 requests per second"`).
 */

/** The maximum age of a check, in months, by kind of value. The one place that sets it. */
export const MAX_AGE_MONTHS = {
  llm: 3, // a model's speed, tokenizer or price: vendors change them every few months
  price: 6, // a list price
  quota: 6, // a cloud quota, limit or SLA that a vendor can change
  benchmark: 24, // a measured rate or latency on hardware of its time
  spec: 36, // a published hardware or product specification
  standard: 120, // a standard, a law of queueing, a unit of time: they do not change
};

/** The statuses after a date, and whether the source backs the value (a value it does not back is due at once). */
const STATUSES = { stated: true, derived: true, 'in range': true, 'not stated': false };

/**
 * `2026-12-10 stated "words"` → `{ date, status, backed, quote }` (`quote` undefined when there is none), `unverified` →
 * `{ unverified: true }`, anything else → `{ error }`.
 */
export function parseChecked(value) {
  if (value === 'unverified') return { unverified: true };
  if (value.startsWith('unverified')) return { error: `\`# checked: ${value}\`: an unverified line has no quote` };
  const m = /^(\S+)\s+(stated|derived|in range|not stated)(?:\s+(.*))?$/.exec(value);
  if (!m)
    return {
      error: `\`# checked: ${value}\` is not \`YYYY-MM-DD\` and \`stated\`, \`derived\`, \`in range\` or \`not stated\`, nor \`unverified\``,
    };
  const q = m[3] === undefined ? undefined : /^"([^"]*\S[^"]*)"$/.exec(m[3]);
  if (m[3] !== undefined && !q)
    return {
      error: `\`# checked: ${value}\`: the quote after the status is one "…" with words in it; write a double quote of the source as “ or ”`,
    };
  // The range is the claim: without its words a reader cannot tell the estimate from a pick.
  if (m[2] === 'in range' && !q)
    return { error: `\`# checked: ${value}\`: an \`in range\` line quotes the range the source states` };
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(m[1]);
  const real =
    d && new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]))).toISOString().slice(0, 10) === m[1];
  if (!real) return { error: `\`# checked: ${value}\` does not start with a real date (YYYY-MM-DD)` };
  return { date: m[1], status: m[2], backed: STATUSES[m[2]], quote: q?.[1] };
}

const KIND = /^#\s*kind:\s*(.*?)\s*$/i;
const CHECKED = /^#\s*checked:\s*(.*?)\s*$/i;
const URL_LINE = /^@url\("([^"]+)"\)\s*$/;
const DEF = /^(let|fn|unit|dimension)\s+([A-Za-z_]\w*)/;

/**
 * The values of a module text with what stands above each, `{ name, line, url, checked, kind }`, and what breaks the layout,
 * `issues` (`line N: …`). `kind` falls back to the header's.
 */
export function readValues(text) {
  const lines = text.split('\n').map((l) => l.trim());
  const issues = [];
  let header = true;
  let moduleKind;
  let pending = {};
  const values = [];
  lines.forEach((line, i) => {
    const at = `line ${i + 1}`;
    if (header) {
      if (line.startsWith('#')) {
        const k = KIND.exec(line);
        if (k && moduleKind !== undefined) issues.push(`${at}: the header has a second \`# kind:\``);
        if (k) moduleKind = k[1];
        return;
      }
      header = false;
    }
    const kind = KIND.exec(line);
    if (kind) {
      if (!CHECKED.test(lines[i + 1] ?? ''))
        issues.push(`${at}: a value's \`# kind:\` stands directly above its \`# checked:\` line`);
      pending.kind = kind[1];
    }
    const checked = CHECKED.exec(line);
    if (checked) {
      if (!URL_LINE.test(lines[i + 1] ?? ''))
        issues.push(`${at}: \`# checked:\` stands directly above an \`@url("…")\` line`);
      pending.checked = checked[1];
    }
    if (line.startsWith('@url')) {
      const url = URL_LINE.exec(line);
      if (!url) issues.push(`${at}: write \`@url("…")\` whole on its own line`);
      else if (pending.url !== undefined) issues.push(`${at}: a value has one \`@url\``);
      else pending.url = url[1];
    }
    if (line.startsWith('@') && /\)\s*(let|fn|unit|dimension)\s/.test(line.replace(/"(?:[^"\\]|\\.)*"/g, '""')))
      issues.push(`${at}: a decorator stands on its own line, above the definition`);
    const def = DEF.exec(line);
    if (def) {
      if (def[1] === 'let' || def[1] === 'fn')
        values.push({
          name: def[2],
          line: i + 1,
          url: pending.url,
          checked: pending.checked,
          kind: pending.kind ?? moduleKind,
        });
      pending = {};
    }
  });
  return { values, issues };
}

/** The values of a module text with what stands above each (`readValues` without the layout issues). */
export const valuesOf = (text) => readValues(text).values;

/** What is wrong with the `# checked:` and `# kind:` lines of a module text: one message for each problem. */
export function checkedIssues(text, today = new Date()) {
  const { values, issues } = readValues(text);
  const now = today.toISOString().slice(0, 10);
  for (const v of values) {
    const at = `line ${v.line}: ${v.name}`;
    if (v.url === undefined) {
      if (v.checked !== undefined) issues.push(`${at} has \`# checked:\` but no \`@url\``);
      continue;
    }
    if (v.checked === undefined) {
      issues.push(`${at} has an \`@url\` and no \`# checked:\` line (a date and a status, or \`unverified\`)`);
      continue;
    }
    const c = parseChecked(v.checked);
    if (c.error) issues.push(`${at}: ${c.error}`);
    else if (c.date && c.date > now) issues.push(`${at}: \`# checked: ${v.checked}\` is in the future`);
    if (v.kind === undefined) issues.push(`${at} has no kind: put \`# kind:\` in the header or above the value`);
    else if (!(v.kind in MAX_AGE_MONTHS))
      issues.push(`${at}: kind \`${v.kind}\` is not one of ${Object.keys(MAX_AGE_MONTHS).join(', ')}`);
  }
  return issues;
}

/** Whole months from a date (`YYYY-MM-DD`) to today. */
export function monthsSince(date, today = new Date()) {
  const [y, m, d] = date.split('-').map(Number);
  let months = (today.getUTCFullYear() - y) * 12 + (today.getUTCMonth() + 1 - m);
  if (today.getUTCDate() < d) months--;
  return months;
}

/** The sourced values of a module text that are due a check: `{ name, why }`. */
export function dueValues(text, today = new Date()) {
  const due = [];
  for (const v of valuesOf(text)) {
    if (v.url === undefined) continue;
    const c = v.checked === undefined ? { error: 'no `# checked:` line' } : parseChecked(v.checked);
    if (c.error) due.push({ name: v.name, why: c.error });
    else if (c.unverified) due.push({ name: v.name, why: 'never checked' });
    else if (!c.backed) due.push({ name: v.name, why: `checked ${c.date}: the source does not state the figure` });
    else {
      const max = MAX_AGE_MONTHS[v.kind];
      const age = monthsSince(c.date, today);
      if (max === undefined) due.push({ name: v.name, why: `kind \`${v.kind}\` has no maximum age` });
      else if (age >= max)
        due.push({ name: v.name, why: `checked ${c.date}, ${age} months ago (${v.kind}: at most ${max})` });
    }
  }
  return due;
}
