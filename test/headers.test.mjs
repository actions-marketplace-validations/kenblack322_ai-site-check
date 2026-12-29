// Custom request headers: parsing, origin scoping (never sent to another origin, also across redirects and in the
// browser), and that values never show up in output. Local servers only. Run: node test/headers.test.mjs
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { parseHeaderLine, parseHeaderBlock, collectHeaders, makeScope, scopedFetch, makeRedactor, HeaderError } from '../src/headers.mjs';
import { quickCheck, toAiText } from '../src/quick.mjs';
import { toHtml, toMarkdown, enrich } from '../src/report.mjs';

let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
const throwsClean = (fn, secret) => { try { fn(); return false; } catch (e) { return e instanceof HeaderError && !String(e.message).includes(secret); } };
const SECRET = 'S3cretBypassValue1234567890abcdef';

// 1. parsing and validation
ok(JSON.stringify(parseHeaderLine('x-vercel-protection-bypass: abc def ')) === JSON.stringify({ name: 'x-vercel-protection-bypass', value: 'abc def' }), 'parse: name and trimmed value');
ok(parseHeaderLine('Authorization: Basic dXNlcjpwYXNz').value === 'Basic dXNlcjpwYXNz', 'parse: value keeps inner spaces and colons');
ok(parseHeaderLine('X-Token: a:b:c').value === 'a:b:c', 'parse: value may contain colons');
ok(throwsClean(() => parseHeaderLine(`Bad Name: ${SECRET}`), SECRET), 'reject: space in name, value not in error');
ok(throwsClean(() => parseHeaderLine(`x-é: ${SECRET}`), SECRET), 'reject: non-token name');
ok(throwsClean(() => parseHeaderLine(SECRET), SECRET), 'reject: no colon, value not in error');
ok(throwsClean(() => parseHeaderLine(`: ${SECRET}`), SECRET), 'reject: empty name');
ok(throwsClean(() => parseHeaderLine(`x-a: ${SECRET}\r\nx-b: y`), SECRET), 'reject: CRLF in value');
ok(throwsClean(() => parseHeaderLine(`x-a: ${SECRET}\nx-b`), SECRET), 'reject: LF in value');
ok(throwsClean(() => parseHeaderLine(`x-a: ${SECRET}\rx`), SECRET), 'reject: CR in value');
ok(throwsClean(() => parseHeaderLine(`Host: ${SECRET}`), SECRET), 'reject: reserved Host');
ok(throwsClean(() => parseHeaderLine('x-a:   '), SECRET), 'reject: empty value');
ok(parseHeaderBlock('\n# comment\nx-a: 1\r\n\r\nx-b: 2\n').length === 2, 'block: newline separated, blanks, CRLF and comments skipped');
ok(throwsClean(() => parseHeaderBlock(`x-a: 1\nnot a header ${SECRET}`), SECRET), 'block: bad line rejected without echoing it');
const merged = collectHeaders({ env: 'X-A: env\nx-b: env', flags: ['x-a: flag'] });
ok(merged['x-a'] === 'flag' && merged['x-b'] === 'env' && Object.keys(merged).length === 2, 'collect: names lowercased, flag wins over env');
ok(makeScope('https://a.example/', {}) === null, 'scope: none without headers');

// 2. origin scoping with two local origins: A is the target, B is "third party"
const seen = { A: [], B: [] };
const mk = (tag, handler) => http.createServer((req, res) => { seen[tag].push({ path: req.url, bypass: req.headers['x-vercel-protection-bypass'] ?? null, auth: req.headers.authorization ?? null }); handler(req, res); });
let B = 0, A = 0;
const srvB = mk('B', (req, res) => { res.writeHead(200, { 'content-type': req.url.endsWith('.js') ? 'application/javascript' : 'text/plain' }); res.end(req.url.endsWith('.js') ? 'console.log(1)' : 'ok'); });
const srvA = mk('A', (req, res) => {
  if (req.headers['x-vercel-protection-bypass'] !== SECRET) { res.writeHead(401); res.end('locked'); return; }
  if (req.url === '/to-b') { res.writeHead(302, { location: `http://127.0.0.1:${B}/landing` }); res.end(); return; }
  if (req.url === '/hop') { res.writeHead(307, { location: '/robots.txt', 'set-cookie': '_vercel_jwt=abc; Path=/; HttpOnly' }); res.end(); return; }
  if (req.url === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('User-agent: *\nAllow: /\n'); return; }
  if (req.url === '/' || req.url.startsWith('/?')) {
    res.writeHead(200, { 'content-type': 'text/html' });
    // the page reflects the secret, like a debug banner would: output must still never show it
    res.end(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>Preview ${SECRET}</title><meta name="description" content="Token ${SECRET}"><link rel="icon" href="http://127.0.0.1:${B}/fav.ico"><link rel="sitemap" href="http://127.0.0.1:${B}/sitemap.xml"></head><body><h1>Hello ${SECRET}</h1><img src="http://127.0.0.1:${B}/img.png" alt=""><script src="http://127.0.0.1:${B}/vendor.js"></script><script src="/app.js"></script></body></html>`);
    return;
  }
  if (req.url === '/app.js') { res.writeHead(200, { 'content-type': 'application/javascript' }); res.end('fetch("http://127.0.0.1:' + B + '/api")'); return; }
  res.writeHead(404); res.end('nf');
});
await new Promise((r) => srvB.listen(0, '127.0.0.1', () => { B = srvB.address().port; r(); }));
await new Promise((r) => srvA.listen(0, 'localhost', () => { A = srvA.address().port; r(); }));
const target = `http://localhost:${A}/`;
const scope = makeScope(target, { 'x-vercel-protection-bypass': SECRET, 'x-vercel-set-bypass-cookie': 'true' });
const bClean = () => seen.B.every((x) => x.bypass === null);

try {
  let r = await scopedFetch(`${target}to-b`, {}, scope);
  ok(r.status === 200 && seen.A.some((x) => x.path === '/to-b' && x.bypass === SECRET), 'fetch: header sent to the target origin');
  ok(seen.B.some((x) => x.path === '/landing') && bClean(), 'fetch: cross-origin redirect hop gets no header');
  r = await scopedFetch(`${target}hop`, {}, scope);
  ok(r.status === 200 && (await r.text()).includes('User-agent'), 'fetch: same-origin redirect followed with header');
  r = await scopedFetch(`http://127.0.0.1:${B}/direct`, {}, scope);
  ok(bClean(), 'fetch: request to another origin gets no header');

  // quick check end to end
  const q = await quickCheck(target, { allowLocal: true, headers: scope.headers });
  ok(!q.error && !q.findings.some((f) => f.id === 'site-down'), `quick: protected target opened with the header (${q.error || 'ok'})`);
  ok(bClean(), `quick: third-party origin never got the header (${seen.B.length} requests to B)`);
  ok(JSON.stringify(q.meta.requestHeaders) === JSON.stringify(['x-vercel-protection-bypass', 'x-vercel-set-bypass-cookie']), 'quick: meta lists header names');
  // a finding that quotes the page (as many do) carries the reflected secret before redaction
  q.findings.push({ id: 'reflected', cat: 'trust', sev: 'high', title: `Title says Preview ${SECRET}`, detail: `Found: ${SECRET}`, evidence: [SECRET], pages: [target] });
  ok(JSON.stringify(q).includes(SECRET), 'redact: test result really contains the value before redaction');
  const red = makeRedactor(scope);
  const qr = red.deep(q);
  const outs = [JSON.stringify(qr), toAiText(qr), toMarkdown({ ...qr, meta: { ...qr.meta, pages: qr.meta.pages || [] } })];
  ok(outs.every((o) => !o.includes(SECRET)), 'redact: JSON, text and markdown output never contain the value');
  ok(outs[0].includes('x-vercel-protection-bypass'), 'redact: header names stay visible');
  const basic = makeRedactor(makeScope(target, { authorization: 'Basic ' + Buffer.from('admin:hunter2pass').toString('base64') }));
  ok(!basic.str('user admin:hunter2pass in log').includes('hunter2pass'), 'redact: decoded basic auth credentials hidden');
  ok(makeRedactor(scope).str('flag true stays') === 'flag true stays', 'redact: short values like "true" left alone');

  // browser scan: navigation gets the header, third-party subresources do not
  let scanSite = null;
  try { ({ scanSite } = await import('../src/scan.mjs')); } catch {}
  if (!scanSite) console.log('SKIP browser scoping (playwright not installed)');
  else {
    const before = seen.A.length;
    let s = null;
    try { s = await scanSite(target, { maxPages: 1, activeForms: false, delayMs: 0, maxExternal: 0, maxLinkRenders: 0, headers: scope.headers }); }
    catch (e) { if (/Executable doesn't exist|playwright install/i.test(String(e?.message))) console.log('SKIP browser scoping (no browser)'); else throw e; }
    if (s) {
      ok(seen.A.slice(before).filter((x) => x.path === '/').every((x) => x.bypass === SECRET) && !s.findings.some((f) => f.id === 'page-status'), 'browser: target pages loaded with the header');
      ok(seen.B.some((x) => x.path === '/img.png' || x.path === '/vendor.js') && bClean(), 'browser: third-party subresources got no header');
      s.findings.push({ id: 'reflected', cat: 'trust', sev: 'high', title: `Heading ${SECRET}`, detail: SECRET, pages: [target] });
      enrich(s);
      const html = makeRedactor(scope).str(toHtml(makeRedactor(scope).deep(s)));
      ok(!html.includes(SECRET) && !JSON.stringify(makeRedactor(scope).deep(s)).includes(SECRET), 'browser: HTML report and JSON never contain the value');
    }
  }

  // CLI: bad header in env or flag fails with exit 2 and never echoes the value
  const cli = new URL('../bin/ai-site-check.mjs', import.meta.url).pathname;
  const run = (args, env) => spawnSync(process.execPath, [cli, ...args], { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 20000 });
  let c = run(['https://example.org', '--json'], { AI_SITE_CHECK_HEADERS: `x-ok: 1\nbroken ${SECRET}` });
  ok(c.status === 2 && !(c.stdout + c.stderr).includes(SECRET) && /AI_SITE_CHECK_HEADERS line 2/.test(c.stderr), 'cli: bad env line rejected, value not printed');
  c = run(['--header', `x-a: ${SECRET}\r\nx-b: y`, 'https://example.org'], {});
  ok(c.status === 2 && !(c.stdout + c.stderr).includes(SECRET), 'cli: CRLF in --header rejected, value not printed');
  c = run(['--header', `x-vercel-protection-bypass: ${SECRET}`, 'https://localhost', '--json'], {});
  ok(c.status === 1 && !(c.stdout + c.stderr).includes(SECRET) && /localhost|public/i.test(c.stdout), 'cli: url found after --header value, value never printed');
} finally {
  srvA.close(); srvB.close();
}
console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
