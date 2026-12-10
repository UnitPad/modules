#!/usr/bin/env node
/**
 * Which sourced values are due a check against their sources: those that say `# checked: unverified`, those whose source does not
 * state the figure, and those checked longer ago than the maximum age of their kind (`MAX_AGE_MONTHS` in `tools/lib/checked.mjs`).
 * Plain Node, no dependencies. The weekly maintenance workflow runs it with `--fail`, so a run with anything due fails and the
 * maintainer is told. It never runs on a pull request or in the UnitPad's build (a build must not depend on today's date).
 *
 *   node tools/stale.mjs [--fail]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dueValues } from './lib/checked.mjs';

const root = join(fileURLToPath(new URL('..', import.meta.url)), 'modules');

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (name.endsWith('.nbt')) files.push(full);
  }
})(root);

let count = 0;
for (const file of files.sort()) {
  const id = relative(root, file)
    .replace(/\.nbt$/, '')
    .replaceAll('/', '::');
  for (const d of dueValues(readFileSync(file, 'utf8'))) {
    console.log(`- ${id}: ${d.name}: ${d.why}`);
    count++;
  }
}

if (count === 0) console.log('No sourced value is due a check.');
else {
  console.log(`\n${count} sourced values are due a check.`);
  console.log(
    'To clear one, compare the value with its source and set its `# checked:` line: docs/style.md, section "Checked dates".',
  );
}
process.exit(count > 0 && process.argv.includes('--fail') ? 1 : 0);
