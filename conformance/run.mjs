#!/usr/bin/env node
// Runs a tool against every conformance case and prints pass, fail and not covered per category.
// Usage: node conformance/run.mjs [--adapter ./my-adapter.mjs] [--category robots_txt] [--verbose] [--json results.json] [--strict]
// An adapter exports evaluate(testCase) -> { field: observedValue } (fields named as in "expected"), or
// { compare: { label: [expected, observed] } } for verdicts that need mapping. Fields it leaves out are not compared.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const verbose = args.includes('--verbose');
const adapterPath = opt('--adapter') ? resolve(opt('--adapter')) : join(HERE, 'adapters', 'ai-site-check.mjs');
const only = opt('--category');
const adapter = await import(pathToFileURL(adapterPath).href);

const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));
const files = readdirSync(join(HERE, 'cases')).filter((f) => f.endsWith('.jsonl')).sort();
const stats = {}, failures = [], results = [];
for (const f of files) {
  for (const line of readFileSync(join(HERE, 'cases', f), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const c = JSON.parse(line);
    if (only && c.category !== only) continue;
    const key = `${c.category}/${c.input.task || 'file'}`;
    const s = (stats[key] ||= { cases: 0, pass: 0, fail: 0, skip: 0 });
    s.cases++;
    let r;
    try { r = await adapter.evaluate(c); } catch (err) { r = { error: String(err?.stack || err) }; }
    const pairs = r?.error ? {} : r?.compare ? r.compare : Object.fromEntries(Object.entries(r || {}).filter(([k]) => k in c.expected).map(([k, v]) => [k, [c.expected[k], v]]));
    const bad = Object.entries(pairs).filter(([, [a, b]]) => canon(a) !== canon(b));
    const status = r?.error ? 'fail' : !Object.keys(pairs).length ? 'skip' : bad.length ? 'fail' : 'pass';
    s[status]++;
    results.push({ id: c.id, status, ...(bad.length ? { diff: Object.fromEntries(bad) } : {}), ...(r?.error ? { error: r.error } : {}) });
    if (status === 'fail') failures.push({ c, bad, error: r?.error });
  }
}

const pct = (s) => (s.pass + s.fail ? `${((s.pass / (s.pass + s.fail)) * 100).toFixed(1)}%` : 'n/a');
const cats = {};
for (const [k, s] of Object.entries(stats)) { const c = (cats[k.split('/')[0]] ||= { cases: 0, pass: 0, fail: 0, skip: 0 }); for (const x of ['cases', 'pass', 'fail', 'skip']) c[x] += s[x]; }
const total = Object.values(cats).reduce((a, s) => ({ cases: a.cases + s.cases, pass: a.pass + s.pass, fail: a.fail + s.fail, skip: a.skip + s.skip }), { cases: 0, pass: 0, fail: 0, skip: 0 });
console.log(`Conformance run: ${adapter.name || adapterPath}`);
console.log(`${'category/task'.padEnd(34)}${'cases'.padStart(7)}${'pass'.padStart(7)}${'fail'.padStart(7)}${'n/c'.padStart(7)}  pass rate`);
for (const cat of Object.keys(cats)) {
  console.log(`${cat.padEnd(34)}${String(cats[cat].cases).padStart(7)}${String(cats[cat].pass).padStart(7)}${String(cats[cat].fail).padStart(7)}${String(cats[cat].skip).padStart(7)}  ${pct(cats[cat])}`);
  for (const [k, s] of Object.entries(stats)) if (k.startsWith(cat + '/')) console.log(`  ${k.slice(cat.length + 1).padEnd(32)}${String(s.cases).padStart(7)}${String(s.pass).padStart(7)}${String(s.fail).padStart(7)}${String(s.skip).padStart(7)}  ${pct(s)}`);
}
console.log(`${'total'.padEnd(34)}${String(total.cases).padStart(7)}${String(total.pass).padStart(7)}${String(total.fail).padStart(7)}${String(total.skip).padStart(7)}  ${pct(total)}`);
console.log('n/c = not covered: the tool gives no verdict for any expected field of the case. Pass rate = pass / (pass + fail).');

if (failures.length) {
  console.log(`\nDisagreements with the spec (${failures.length} case(s))${verbose ? '' : ', first 3 per category and field, --verbose for all'}:`);
  const shown = {};
  for (const { c, bad, error } of failures) {
    const k = `${c.category}:${bad.map(([f]) => f).join(',') || 'error'}`;
    shown[k] = (shown[k] || 0) + 1;
    if (!verbose && shown[k] > 3) continue;
    console.log(`- ${c.id} (${c.spec_ref}) ${c.description}`);
    for (const [f, [a, b]] of bad) console.log(`    ${f}: expected ${canon(a)}, got ${canon(b)}`);
    if (error) console.log(`    error: ${error.split('\n')[0]}`);
  }
  if (!verbose) for (const [k, n] of Object.entries(shown)) if (n > 3) console.log(`  ... ${n - 3} more for ${k}`);
}
if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ tool: adapter.name || adapterPath, stats, categories: cats, total, results }, null, 2) + '\n');
if (args.includes('--strict') && total.fail) process.exit(1);
