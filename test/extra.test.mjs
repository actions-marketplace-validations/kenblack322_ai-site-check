// Extra checks against a Webflow-like fixture with planted problems, and a clean twin for false positives.
import { spawn } from 'node:child_process';
import { scanSite } from '../src/scan.mjs';
import { quickCheck } from '../src/quick.mjs';
import { validateJsonLd, isTrackingHit } from '../src/extra.mjs';

const srv = [[4440, 'bad'], [4441, 'good']].map(([p, v]) => spawn(process.execPath, [new URL('../fixture/webflowish.mjs', import.meta.url).pathname, String(p), v], { stdio: 'ignore' }));
await new Promise((r) => setTimeout(r, 900));
let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
try {
  // unit
  ok(validateJsonLd(['{"a":1,}']).issues.some((i) => i.id === 'jsonld-invalid'), 'unit: invalid JSON-LD');
  ok(validateJsonLd(['{"@context":"https://schema.org","@type":"Organization","name":"X","url":"https://x.com"}']).issues.length === 0, 'unit: valid Organization passes');
  ok(isTrackingHit('https://region1.google-analytics.com/g/collect?v=2&gcs=G111') === 'Google Analytics 4', 'unit: GA hit detected');
  ok(isTrackingHit('https://region1.google-analytics.com/g/collect?v=2&gcs=G100') === null, 'unit: GA with consent denied (gcs=G100) allowed');

  const full = await scanSite('http://localhost:4440/', { maxPages: 1, blockExternal: true });
  const ids = new Set(full.findings.map((f) => f.id));
  for (const id of ['tracking-before-consent', 'analytics-duplicate', 'jsonld-invalid', 'jsonld-incomplete', 'jsonld-faq-not-visible', 'img-heavy', 'img-legacy-format', 'img-oversized', 'img-not-lazy', 'img-hero-lazy', 'duplicate-id', 'render-blocking-script', 'form-default-messages', 'keyboard-trap', 'ai-search-bots-blocked', 'ai-prompt-injection', 'llms-txt-missing', 'article-author-missing']) ok(ids.has(id), `bad: finds ${id}`);
  ok(full.findings.filter((f) => f.id === 'tracking-before-consent').length === 1, 'bad: tracking-before-consent reported once');

  const good = await scanSite('http://localhost:4441/', { maxPages: 1, blockExternal: true });
  const extraIds = ['ai-search-bots-blocked', 'ai-prompt-injection', 'llms-txt-missing', 'llms-txt-malformed', 'article-author-missing', 'article-date-missing', 'schema-sameas-missing', 'keyword-stuffing', 'tracking-before-consent', 'consent-missing', 'analytics-duplicate', 'analytics-missing', 'jsonld-invalid', 'jsonld-incomplete', 'img-heavy', 'duplicate-id', 'render-blocking-script', 'form-default-messages', 'keyboard-trap', 'focus-not-visible'];
  const fp = good.findings.filter((f) => extraIds.includes(f.id));
  ok(fp.length === 0, `good: no false positives (${fp.map((f) => f.id).join(', ') || 'none'})`);

  const q = await quickCheck('http://localhost:4440/', { allowLocal: true });
  const qi = new Set(q.findings.map((f) => f.id));
  for (const id of ['render-blocking-script', 'duplicate-id', 'form-default-messages', 'jsonld-invalid', 'jsonld-incomplete', 'analytics-duplicate', 'consent-check-full', 'ai-search-bots-blocked', 'ai-prompt-injection', 'llms-txt-missing', 'article-author-missing']) ok(qi.has(id), `quick bad: finds ${id}`);
  const qg = await quickCheck('http://localhost:4441/', { allowLocal: true });
  const qfp = qg.findings.filter((f) => ['render-blocking-script', 'duplicate-id', 'form-default-messages', 'jsonld-invalid', 'jsonld-incomplete', 'consent-missing', 'analytics-missing', 'ai-search-bots-blocked', 'ai-prompt-injection', 'llms-txt-missing', 'llms-txt-malformed', 'schema-sameas-missing', 'keyword-stuffing'].includes(f.id));
  ok(qfp.length === 0, `quick good: no false positives (${qfp.map((f) => f.id).join(', ') || 'none'})`);
} finally { srv.forEach((s) => s.kill()); }
console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
