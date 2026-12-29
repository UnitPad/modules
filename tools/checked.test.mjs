/** The checked dates (`lib/checked.mjs`): what check-docs refuses, and what stale lists as due. Run with `pnpm test`. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { checkedIssues, dueValues, MAX_AGE_MONTHS, monthsSince, parseChecked, valuesOf } from './lib/checked.mjs';

const today = new Date('2026-12-10T12:00:00Z');
const module = (lines, kind = 'spec') => `# title: T\n# kind: ${kind}\n\n${lines.join('\n')}\n`;
const sourced = (checked) => [
  ...(checked === undefined ? [] : [`# checked: ${checked}`]),
  '@url("https://example.com/")',
  '@description("d")',
  'let m_x = 1',
];

test('reads a checked line as a date and whether the source states the figure, or as unverified', () => {
  const at = (status, backed, quote) => ({ date: '2026-12-10', status, backed, quote });
  assert.deepEqual(parseChecked('2026-12-10 stated'), at('stated', true, undefined));
  assert.deepEqual(parseChecked('2026-12-10 derived'), at('derived', true, undefined));
  assert.deepEqual(
    parseChecked('2026-12-10 in range "single-digit millisecond"'),
    at('in range', true, 'single-digit millisecond'),
  );
  assert.ok(parseChecked('2026-12-10 in range').error, 'an in range line without its range');
  assert.deepEqual(parseChecked('2026-12-10 not stated'), at('not stated', false, undefined));
  assert.deepEqual(parseChecked('unverified'), { unverified: true });
  assert.match(parseChecked('2026-12-10').error, /stated/);
  assert.match(parseChecked('2026-12-10 guessed').error, /stated/);
  assert.match(parseChecked('2026-10 stated').error, /real date/);
  assert.match(parseChecked('2026-13-01 stated').error, /real date/);
  assert.match(parseChecked('2026-02-31 stated').error, /real date/);
});

test('reads a quote of the source after the status, and refuses one that is not a single straight-quoted text', () => {
  assert.equal(
    parseChecked('2026-12-10 stated "SET: 180180.17 requests per second"').quote,
    'SET: 180180.17 requests per second',
  );
  assert.equal(parseChecked('2026-12-10 not stated "Expected: 20,000-100,000 ops/sec per node"').backed, false);
  assert.match(parseChecked('2026-12-10 stated SET: 180180').error, /quote/);
  assert.match(parseChecked('2026-12-10 stated ""').error, /quote/);
  assert.match(parseChecked('2026-12-10 stated " "').error, /quote/);
  assert.equal(parseChecked('2026-12-10 stated "an 11” MacBook Air"').quote, 'an 11” MacBook Air');
  assert.match(parseChecked('2026-12-10 stated "a "b" c"').error, /quote/);
  assert.match(parseChecked('unverified "words"').error, /no quote/);
  assert.deepEqual(checkedIssues(module(sourced('2026-12-10 derived "ρ = λ/(c μ)"')), today), []);
});

test('ties each checked line, url and kind to the value under it, with the header kind as the default', () => {
  const values = valuesOf(
    module([
      ...sourced('unverified'),
      '',
      '# kind: quota',
      '# checked: unverified',
      '@url("u")',
      'let m_y = 2',
      '',
      'let m_z = 3',
    ]),
  );
  assert.deepEqual(
    values.map((v) => [v.name, v.checked, v.kind, v.url]),
    [
      ['m_x', 'unverified', 'spec', 'https://example.com/'],
      ['m_y', 'unverified', 'quota', 'u'],
      ['m_z', undefined, 'spec', undefined],
    ],
  );
});

test('refuses a sourced value without a checked line, a bad line, a future date and an unknown kind', () => {
  assert.deepEqual(checkedIssues(module(sourced('2026-12-10 stated')), today), []);
  assert.deepEqual(checkedIssues(module(sourced('unverified')), today), []);
  assert.deepEqual(checkedIssues(module(['@description("d")', 'let m_x = 1']), today), []);
  assert.match(checkedIssues(module(sourced()), today)[0], /no `# checked:`/);
  assert.match(checkedIssues(module(sourced('soon')), today)[0], /is not/);
  assert.match(checkedIssues(module(sourced('2027-01-01 stated')), today)[0], /future/);
  assert.match(checkedIssues(module(sourced('unverified'), 'vibes'), today)[0], /not one of/);
  assert.match(checkedIssues(`# title: T\n\n${sourced('unverified').join('\n')}`, today)[0], /no kind/);
});

test('refuses a layout that the format does not have, so no value slips past the check', () => {
  const issues = (lines) => checkedIssues(module(lines), today);
  assert.match(issues(['# checked: unverified', '@url("u") let m_x = 1']).join(), /above the definition/);
  assert.match(issues(['# checked: unverified', '@url ("u")', 'let m_x = 1']).join(), /whole on its own line/);
  assert.match(issues(['# checked: unverified', '@url(', '  "u")', 'let m_x = 1']).join(), /whole on its own line/);
  assert.match(
    issues(['# checked: unverified', '@url("u")', '# checked: unverified', '@url("v")', 'let m_x = 1']).join(),
    /one `@url`/,
  );
  assert.match(issues(['# kind: quota', '', ...sourced('unverified')]).join(), /directly above its `# checked:`/);
  assert.match(
    issues(['# checked: unverified', '@description("d")', '@url("u")', 'let m_x = 1']).join(),
    /directly above an `@url/,
  );
  assert.match(
    checkedIssues(`# title: T\n# kind: spec\n# kind: price\n\n${sourced('unverified').join('\n')}`, today)[0],
    /second/,
  );
  assert.deepEqual(issues(['@description("let m_y be") ', ...sourced('unverified')]), []);
});

test('lists as due a value never checked, one whose source does not state it, and one older than its kind allows', () => {
  assert.equal(monthsSince('2026-10-11', today), 1);
  assert.deepEqual(dueValues(module(sourced('2026-12-10 stated')), today), []);
  assert.deepEqual(dueValues(module(sourced('2026-12-10 derived')), today), []);
  assert.match(dueValues(module(sourced('unverified')), today)[0].why, /never/);
  assert.match(dueValues(module(sourced('2026-12-10 not stated')), today)[0].why, /does not state/);
  const old = `2026-${String(12 - MAX_AGE_MONTHS.price).padStart(2, '0')}-10 stated`;
  assert.match(dueValues(module(sourced(old), 'price'), today)[0].why, /months ago/);
  assert.deepEqual(dueValues(module(sourced(old), 'spec'), today), []);
});

test('every module of this repository passes check-docs, and stale lists what is due, with the count and how to clear an item, and never fails', () => {
  execFileSync('node', [new URL('./check-docs.mjs', import.meta.url).pathname], { encoding: 'utf8' });
  const out = execFileSync('node', [new URL('./stale.mjs', import.meta.url).pathname], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const due = /^(\d+) sourced values? (?:is|are) due a check\.$/m.exec(out);
  if (due) assert.match(out, /To clear one.*Checked dates/);
  else assert.match(out, /^No sourced value is due a check\.$/m);
});
