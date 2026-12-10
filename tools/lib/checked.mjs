/**
 * When each sourced value was last compared with its source, and how old that may get. A value (`let` or `fn`) with an `@url` carries
 * a `# checked:` line among its lines; its kind (`# kind:` on the value, or else in the module's header) sets its maximum age.
 * Plain Node, no dependencies: `tools/check-docs.mjs` refuses a sourced value without a valid line, and `tools/stale.mjs` lists the
 * values that are due.
 *
 *   # checked: 2026-12-10 stated        the source states the figure
 *   # checked: 2026-12-10 not stated    the source was read and does not state the figure
 *   # checked: unverified               nobody has compared the value with its source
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

const DATE = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/;

/** `2026-12-10 stated` → `{ date, stated }`, `unverified` → `{ unverified: true }`, anything else → `{ error }`. */
export function parseChecked(value) {
  if (value === 'unverified') return { unverified: true };
  const m = /^(\S+)\s+(stated|not stated)$/.exec(value);
  if (!m)
    return {
      error: `\`# checked: ${value}\` is not \`YYYY-MM-DD stated\`, \`YYYY-MM-DD not stated\` or \`unverified\``,
    };
  const d = DATE.exec(m[1]);
  if (!d || Number(d[2]) < 1 || Number(d[2]) > 12 || (d[3] !== undefined && (Number(d[3]) < 1 || Number(d[3]) > 31)))
    return { error: `\`# checked: ${value}\` does not start with a date (YYYY-MM-DD)` };
  return { date: m[1], stated: m[2] === 'stated' };
}

/**
 * The values of a module text with what stands above each: `{ name, line, url, checked, kind }`. `checked` and `kind` are the raw
 * text of the `# checked:` and `# kind:` lines between the previous definition and this one; `kind` falls back to the header's.
 */
export function valuesOf(text) {
  const lines = text.split('\n');
  let header = true;
  let moduleKind;
  let pending = {};
  const out = [];
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (header) {
      if (line.startsWith('#')) {
        const k = /^#\s*kind:\s*(.*?)\s*$/i.exec(line);
        if (k) moduleKind = k[1];
        return;
      }
      header = false;
    }
    const checked = /^#\s*checked:\s*(.*?)\s*$/i.exec(line);
    if (checked) pending.checked = checked[1];
    const kind = /^#\s*kind:\s*(.*?)\s*$/i.exec(line);
    if (kind) pending.kind = kind[1];
    const url = /^@url\("([^"]+)"\)/.exec(line);
    if (url) pending.url = url[1];
    const def = /^(let|fn|unit|dimension)\s+([A-Za-z_]\w*)/.exec(line);
    if (def) {
      if (def[1] === 'let' || def[1] === 'fn')
        out.push({
          name: def[2],
          line: i + 1,
          url: pending.url,
          checked: pending.checked,
          kind: pending.kind ?? moduleKind,
        });
      pending = {};
    }
  });
  return out;
}

/** What is wrong with the `# checked:` and `# kind:` lines of a module text: one message for each problem. */
export function checkedIssues(text, today = new Date()) {
  const issues = [];
  const now = today.toISOString().slice(0, 10);
  for (const v of valuesOf(text)) {
    const at = `line ${v.line}: ${v.name}`;
    if (v.url === undefined) {
      if (v.checked !== undefined) issues.push(`${at} has \`# checked:\` but no \`@url\``);
      continue;
    }
    if (v.checked === undefined) {
      issues.push(
        `${at} has an \`@url\` and no \`# checked:\` line (a date and \`stated\` or \`not stated\`, or \`unverified\`)`,
      );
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

/** Whole months from a date (`YYYY-MM` or `YYYY-MM-DD`) to today. */
export function monthsSince(date, today = new Date()) {
  const [y, m, d = 1] = date.split('-').map(Number);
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
    else if (!c.stated) due.push({ name: v.name, why: `checked ${c.date}: the source does not state the figure` });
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
