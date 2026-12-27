// Regression test on local fixtures. Run: node test/fixture.test.mjs
// Starts 3 fixture servers, scans them, asserts expected findings and that nothing forbidden happened.
import { spawn } from 'node:child_process';
import { existsSync as hasFile } from 'node:fs';
const LOVABLE_FAV = hasFile(new URL('../../runs/lov_fav.ico', import.meta.url));
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { scanSite } from '../src/scan.mjs';

const LEADS = new URL('../fixture/data/leads.json', import.meta.url).pathname;
if (existsSync(LEADS)) rmSync(LEADS);
const servers = [[4410, 'full'], [4411, 'fakeonly'], [4412, 'clean']].map(([p, v]) => spawn(process.execPath, [new URL('../fixture/server.mjs', import.meta.url).pathname, String(p), v], { stdio: 'ignore' }));
await new Promise((r) => setTimeout(r, 800));
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`); if (!cond) fail++; };
const ids = (r) => new Set(r.findings.map((f) => f.id));
try {
  const full = await scanSite('http://localhost:4410/', { maxPages: 7 });
  const f = ids(full);
  for (const id of ['form-fake-success', 'form-dead', 'form-dead-backend', 'form-mailto', 'form-ok', 'default-title', 'default-ogImage', ...(LOVABLE_FAV ? ['default-favicon'] : []), 'default-siteName', 'fake-testimonials', 'borrowed-logos', 'social-placeholder', 'dead-hash-links', 'link-broken-internal', 'copyright-stale', 'spa-empty-html', 'form-auth-skipped']) ok(f.has(id), `full: finds ${id}`);
  ok(full.findings.filter((x) => x.id === 'dead-hash-links').length === 1, 'full: dead-hash-links reported once per site');
  ok(full.findings.some((x) => x.id === 'form-ok' && /Request booking/.test(x.title)), 'full: Radix booking form filled and delivered');
  const leads = existsSync(LEADS) ? JSON.parse(readFileSync(LEADS, 'utf8')) : [];
  ok(!leads.some((l) => /auth/.test(l.path)), 'full: login form never submitted');
  ok(leads.filter((l) => /leads|bookings/.test(l.path)).length === 2, `full: exactly 2 test leads delivered to own mock (got ${leads.length})`);

  const fake = await scanSite('http://localhost:4411/', { maxPages: 1, activeForms: false });
  ok(ids(fake).has('form-fake-success-static'), 'fakeonly passive: static fake-success detected');

  const clean = await scanSite('http://localhost:4412/', { maxPages: 4 });
  const bad = clean.findings.filter((x) => ['critical', 'high'].includes(x.sev) && x.id !== 'spa-shared-meta');
  ok(bad.length === 0, `clean: no critical/high false positives (${bad.map((x) => x.id).join(', ') || 'none'})`);
  ok(!ids(clean).has('fake-testimonials') && !ids(clean).has('placeholder'), 'clean: no content false positives');
} finally {
  servers.forEach((s) => s.kill());
}
console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
