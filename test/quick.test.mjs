// Quick check on local fixtures (no network beyond localhost + DNS-over-HTTPS for the guard tests).
import { spawn } from 'node:child_process';
import { existsSync as hasFile } from 'node:fs';
const LOVABLE_FAV = hasFile(new URL('../../runs/lov_fav.ico', import.meta.url));
import { quickCheck, validateTarget, toAiText } from '../src/quick.mjs';
const srv = [[4430, 'full'], [4431, 'fakeonly'], [4432, 'clean']].map(([p, v]) => spawn(process.execPath, [new URL('../fixture/server.mjs', import.meta.url).pathname, String(p), v], { stdio: 'ignore' }));
await new Promise((r) => setTimeout(r, 800));
let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
try {
  const ids = async (p) => new Set((await quickCheck(`http://localhost:${p}/`, { allowLocal: true })).findings.map((f) => f.id));
  const full = await ids(4430);
  for (const id of ['backend-offline', 'default-title', 'default-ogImage', ...(LOVABLE_FAV ? ['default-favicon'] : []), 'default-siteName']) ok(full.has(id), `full: ${id}`);
  ok((await ids(4431)).has('form-fake-success-static'), 'fakeonly: static fake success');
  const clean = await ids(4432);
  ok(!clean.has('backend-offline') && !clean.has('form-fake-success-static') && ![...clean].some((x) => x.startsWith('default-')), 'clean: no false positives');
  for (const bad of ['http://localhost:4430/', '127.0.0.1', 'http://169.254.169.254/', 'https://user:pw@example.org', 'http://10.0.0.1']) ok(!!(await validateTarget(bad)).error, `guard refuses ${bad}`);
  ok(/Quick site check/.test(toAiText(await quickCheck('http://localhost:4431/', { allowLocal: true }))), 'text report');
} finally { srv.forEach((s) => s.kill()); }
console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
