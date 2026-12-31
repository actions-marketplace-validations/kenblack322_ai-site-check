// Quick passive check without a browser. Runs anywhere with fetch + crypto.subtle:
// Node 18+, Cloudflare Workers, Deno. Never submits forms, never sends data, only GETs.
// Requests per check: robots.txt, homepage, up to 3 own JS bundles, favicon, sitemap, DNS-over-HTTPS lookups.
import { detectBuilder, BUILDER_DEFAULTS, DEFAULT_FAVICON_SHA1 } from './detect.mjs';
import { PLACEHOLDER_PATTERNS, SECRET_PATTERNS, JWT_RE, SUPABASE_URL_RE, mask, findSupabaseBackends } from './patterns.mjs';
import { parseRobots, makeCollector, trunc, UA_TOKEN, htmlToText } from './util.mjs';
import { enrich } from './report.mjs';
import { scopedFetch, makeScope } from './headers.mjs';
import { rawHtmlChecks, validateJsonLd, aiVisibility, llmsTxtLinkCheck, answerReadiness, LLMS_LINK_SAMPLE } from './extra.mjs';

export const QUICK_VERSION = '0.4.8';
const UA = `Mozilla/5.0 (compatible; ${UA_TOKEN.replace('Prototype/0.1', 'Check/' + QUICK_VERSION)}; +https://misharin.dev/tools/site-check)`;
const MAX_HTML = 2e6;
const MAX_JS = 4e6;

// scope: custom headers, added only on requests to the target origin (headers.mjs)
async function getRaw(url, { timeout = 10000, accept = '*/*', binary = false, scope = null } = {}) {
  try {
    const res = await scopedFetch(url, { headers: { 'user-agent': UA, accept }, redirect: 'follow', signal: AbortSignal.timeout(timeout) }, scope);
    const body = binary ? new Uint8Array(await res.arrayBuffer()) : (await res.text()).slice(0, accept.includes('javascript') ? MAX_JS : MAX_HTML);
    return { ok: res.ok, status: res.status, url: res.url || url, headers: Object.fromEntries(res.headers), body };
  } catch (e) {
    return { ok: false, status: 0, url, headers: {}, body: binary ? new Uint8Array() : '', error: String(e?.message || e).slice(0, 120) };
  }
}

// DNS over HTTPS. Returns 'ok', 'nxdomain' or 'error'.
export async function dohResolve(name) {
  try {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(6000) });
    const j = await r.json();
    if (j.Status === 3) return { status: 'nxdomain', ips: [] };
    if (j.Status !== 0) return { status: 'error', ips: [] };
    return { status: 'ok', ips: (j.Answer || []).filter((a) => a.type === 1).map((a) => a.data) };
  } catch { return { status: 'error', ips: [] }; }
}

const PRIVATE_V4 = /^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
// Refuse anything that is not a public website. Protects the hosted endpoint from being used to probe private networks.
export async function validateTarget(input) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`); } catch { return { error: 'Not a valid URL' }; }
  if (!/^https?:$/.test(u.protocol)) return { error: 'Only http and https URLs' };
  const h = u.hostname.toLowerCase();
  if (u.port && !['80', '443'].includes(u.port)) return { error: 'Only standard ports' };
  if (u.username || u.password) return { error: 'URLs with credentials are not allowed' };
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':') || !h.includes('.') || /(^|\.)(localhost|local|internal|lan|home|test|invalid|example)$/.test(h)) return { error: 'Only public domain names' };
  const d = await dohResolve(h);
  if (d.status === 'nxdomain') return { error: `${h} does not exist (DNS)` };
  if (d.ips.some((ip) => PRIVATE_V4.test(ip))) return { error: 'Domain points to a private address' };
  u.hash = '';
  return { url: u.href, host: h };
}

// Health of a Supabase base outside *.supabase.co (self-hosted or custom domain). Polite and keyless: one DNS lookup
// (validateTarget, which also refuses private addresses) and at most 2 GETs, redirects not followed, no apikey header,
// nothing sent. The self-hosted gateway (Kong or Envoy, supabase/supabase docker) guards /auth/v1/ and /rest/v1/ with
// key auth, so 401 without a key is the normal answer of a running gateway. It proves the gateway answers, not that the
// database, auth or backups work.
export const SUPABASE_PROBE_PATHS = ['/auth/v1/health', '/rest/v1/'];
async function probeGet(url) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(8000) });
    let body = '';
    try { body = (await res.text()).slice(0, 2000); } catch {}
    return { status: res.status, body };
  } catch (e) { return { status: 0, body: '', error: String(e?.name === 'TimeoutError' ? 'timeout' : e?.cause?.code || e?.message || e).slice(0, 80) }; }
}
// Pure: what one answer means.
export function probeMeaning(path, r) {
  const st = r?.status || 0;
  if (!st) return { status: 0, state: 'down', meaning: `no answer (${r?.error || 'connection failed or timed out'})` };
  if (st === 401 || st === 403) return { status: st, state: 'up', meaning: 'gateway answers, this path needs an API key (normal without a key)' };
  if (st >= 200 && st < 300) {
    let j = null; try { j = JSON.parse(r.body || ''); } catch {}
    if (path.includes('/auth/v1/health') && j && /gotrue|auth/i.test(String(j.name || j.description || ''))) return { status: st, state: 'up', meaning: 'auth service health check answers OK' };
    return { status: st, state: 'up', meaning: 'answers' };
  }
  if (st >= 500) return { status: st, state: 'down', meaning: 'server error: the gateway or the service behind it is failing' };
  if (st >= 300 && st < 400) return { status: st, state: 'unclear', meaning: 'redirects elsewhere (not followed)' };
  if (st === 404) return { status: st, state: 'unclear', meaning: 'host answers, but there is no Supabase route at this path' };
  return { status: st, state: 'unclear', meaning: `answers HTTP ${st}` };
}
// Pure: overall verdict from the DNS step and the answers. 'up' | 'down' | 'unclear'.
export function probeVerdict(checks) {
  if (checks.some((c) => c.state === 'up')) return 'up';
  if (checks.length && checks.every((c) => c.state === 'down')) return 'down';
  return 'unclear';
}
// Strip trailing slashes without a regex (a /\/+$/ scan is quadratic on long runs of slashes).
const trimTrailingSlashes = (s) => { let e = s.length; while (e > 0 && s.charCodeAt(e - 1) === 47) e--; return s.slice(0, e); };

export async function probeSupabaseBase(base, { getter = probeGet, allowLocal = false } = {}) {
  const out = { base, checked: false, result: 'not-checked', reason: '', requests: 0, checks: [] };
  if (!allowLocal) {
    const v = await validateTarget(base); out.requests++;
    if (v.error) {
      if (/does not exist \(DNS\)/.test(v.error)) return { ...out, checked: true, result: 'down', reason: 'the domain does not resolve in DNS' };
      return { ...out, reason: `not checked: ${v.error}` };
    }
  }
  out.checked = true;
  for (const p of SUPABASE_PROBE_PATHS) {
    const r = await getter(trimTrailingSlashes(base) + p); out.requests++;
    out.checks.push({ path: p, ...probeMeaning(p, r) });
  }
  out.result = probeVerdict(out.checks);
  out.degraded = out.result === 'up' && out.checks.some((c) => c.state === 'down');
  return out;
}

const ALL_CODE_RE = new RegExp([...SECRET_PATTERNS.map((p) => p.re.source), JWT_RE.source, SUPABASE_URL_RE.source, 'sb_secret_[A-Za-z0-9_-]{20,}'].map((x) => `(?:${x})`).join('|'), 'g');
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
function decodeJwtPayload(t) {
  try {
    const s = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(s + '='.repeat((4 - (s.length % 4)) % 4)));
  } catch { return null; }
}
const attr = (tag, name) => tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] ?? null;
function metaContent(html, key) {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const t = m[0];
    if ((attr(t, 'name') || attr(t, 'property') || '').toLowerCase() === key) return attr(t, 'content');
  }
  return null;
}
function visibleText(html) {
  return htmlToText(html);
}

export async function quickCheck(input, { log = () => {}, maxCodeBytes = Infinity, allowLocal = false, llmsLinkMax = LLMS_LINK_SAMPLE, headers = null } = {}) {
  const t0 = Date.now();
  const v = allowLocal && /^http:\/\/localhost:\d+/.test(input) ? { url: new URL(input).href, host: 'localhost' } : await validateTarget(input);
  if (v.error) return { error: v.error };
  const { add, findings } = makeCollector();
  const meta = { startUrl: v.url, mode: 'quick', version: QUICK_VERSION, startedAt: new Date().toISOString(), pages: [v.url], requests: 1, cpuHeavy: 0 };
  const origin = new URL(v.url).origin;
  const scope = makeScope(v.url, headers);
  if (scope) meta.requestHeaders = scope.names;
  const get = (u, o = {}) => getRaw(u, { ...o, scope });

  const robotsRes = await get(`${origin}/robots.txt`, { timeout: 6000 }); meta.requests++;
  const robots = parseRobots(robotsRes.status === 200 ? robotsRes.body : '');
  if (!robots.allowed(new URL(v.url).pathname)) return { error: `robots.txt of ${v.host} does not allow automated checks of this page` };

  log('homepage');
  const home = await get(v.url, { accept: 'text/html' }); meta.requests++;
  if (!home.status || home.status >= 400) {
    add({ id: 'site-down', cat: 'links', sev: 'critical', title: `Homepage answers ${home.status || home.error}`, detail: 'Visitors cannot open the site.' });
    return finish();
  }
  meta.finalUrl = home.url;
  const html = home.body;
  const head = html.slice(0, (html.search(/<\/head>/i) + 1) || 60000);
  const scriptSrcs = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((m) => { try { return new URL(m[1], home.url).href; } catch { return null; } }).filter(Boolean);
  meta.builder = detectBuilder({ rawHtml: html, headers: home.headers, scriptSrcs, finalUrl: home.url });
  const builder = meta.builder.builder;

  // head meta
  const vals = {
    title: head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? null,
    description: metaContent(head, 'description'),
    ogImage: metaContent(head, 'og:image'),
    author: metaContent(head, 'author'),
    siteName: metaContent(head, 'og:site_name'),
    twitterSite: metaContent(head, 'twitter:site'),
    favicon: (() => { const l = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => /rel=["'][^"']*icon/i.test(t)); return l ? attr(l, 'href') : null; })(),
  };
  for (const d of BUILDER_DEFAULTS) if (vals[d.where] && d.re.test(vals[d.where])) add({ id: `default-${d.where}`, cat: 'seo', sev: d.where === 'title' || d.where === 'ogImage' ? 'high' : 'medium', title: d.label, detail: `Found: ${trunc(vals[d.where], 100)}` });
  if (!vals.title) add({ id: 'meta-title-missing', cat: 'seo', sev: 'high', title: 'Homepage has no <title>' });
  if (!vals.description) add({ id: 'meta-description-missing', cat: 'seo', sev: 'medium', title: 'Homepage has no meta description' });
  if (!vals.ogImage) add({ id: 'og-image-missing', cat: 'seo', sev: 'medium', title: 'No social preview image (og:image)', detail: 'Links shared in WhatsApp, Slack, LinkedIn or X show no picture.' });
  else if (!/^https?:\/\//i.test(vals.ogImage)) add({ id: 'og-image-relative', cat: 'seo', sev: 'medium', title: 'og:image is a relative URL', detail: `${trunc(vals.ogImage, 80)}. Most link previews need an absolute https URL.` });
  const robotsMeta = metaContent(head, 'robots') || '';
  if (/noindex/i.test(robotsMeta) || /noindex/i.test(home.headers['x-robots-tag'] || '')) add({ id: 'noindex', cat: 'seo', sev: 'critical', title: 'Homepage tells search engines not to index it (noindex)', detail: 'Google and AI search will not show the site.' });
  if (!/<meta[^>]+name=["']viewport/i.test(head)) add({ id: 'no-viewport', cat: 'mobile', sev: 'high', title: 'No mobile viewport tag', detail: 'Phones render the desktop layout zoomed out.' });
  if (!/<html[^>]+lang=/i.test(html.slice(0, 2000))) add({ id: 'no-lang', cat: 'a11y', sev: 'low', title: 'Page language is not set (<html lang>)' });
  if (home.url.startsWith('http:')) add({ id: 'no-https', cat: 'security', sev: 'high', title: 'Site is served over plain http' });

  // raw HTML text: what crawlers, link previews and AI tools that do not run JavaScript see
  const text = visibleText(html);
  meta.rawTextLen = text.length;
  const isSpa = /<div id=["'](root|app)["']>\s*<\/div>/i.test(html) || text.length < 200;
  if (isSpa && text.length < 200) {
    if (/lovable/i.test(builder)) add({ id: 'spa-empty-html', cat: 'seo', sev: 'low', title: 'Without JavaScript the page is empty for most tools', detail: `Raw HTML has ${text.length} characters of text. Lovable serves a pre-rendered version to verified search and AI crawlers, so Google and ChatGPT search are covered. Other tools (some link previews, smaller AI agents, SEO checkers) still see an empty page.` });
    else add({ id: 'spa-empty-html', cat: 'seo', sev: 'high', title: 'Without JavaScript the page is empty', detail: `Raw HTML has ${text.length} characters of text. AI crawlers (ChatGPT, Claude, Perplexity) and link previews do not run JavaScript, so they see nothing. Google indexes such pages slowly.` });
  }
  for (const p of PLACEHOLDER_PATTERNS) { const m = text.match(p.re); if (m) add({ id: 'placeholder', cat: 'trust', sev: p.sev, title: p.label, detail: `"${trunc(text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 40), 120)}"`, dedupe: `placeholder-${p.label}` }); }
  const yr = new Date().getUTCFullYear();
  const cm = text.match(/(?:©|&copy;|copyright)\s*(\d{4})(?!\s*[-–]\s*\d)/i);
  if (cm && Number(cm[1]) < yr - 1) add({ id: 'copyright-stale', cat: 'trust', sev: 'low', title: `Footer says © ${cm[1]}`, detail: 'Makes the site look abandoned.' });

  // consent, analytics, render-blocking, duplicate ids, default form messages, JSON-LD (raw HTML only)
  const rc = rawHtmlChecks(html);
  for (const f of rc.findings) add(f);
  meta.trackers = rc.trackers; meta.cmp = rc.cmp;
  if (rc.trackers.length && rc.cmp) add({ id: 'consent-check-full', cat: 'security', sev: 'info', title: `Consent banner (${rc.cmp}) and trackers (${rc.trackers.join(', ')}) found`, detail: 'Whether tracking waits for consent can only be tested in a browser: run the full scan (npx ai-site-check <url>).' });
  // AI visibility: AI bots in robots.txt, llms.txt, hidden instructions, dates, authors, sameAs, feeds, stuffing
  const llms = await get(`${origin}/llms.txt`, { timeout: 6000 }); meta.requests++;
  const llmsTxt = llms.status === 200 && !/<html|<!doctype/i.test(llms.body.slice(0, 300)) ? llms.body.slice(0, 200000) : null;
  for (const f of aiVisibility({ html, text, robotsTxt: robotsRes.status === 200 ? robotsRes.body : '', llmsTxt, isHome: true })) add(f);
  // llms.txt links on this site: GET, up to llmsLinkMax (20; the hosted Worker passes 0 for its subrequest budget), 4 at a time, body not read
  if (llmsTxt && llmsLinkMax > 0) {
    const linkStatus = async (u) => { meta.requests++; try { const r = await scopedFetch(u, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(5000) }, scope); try { await r.body?.cancel(); } catch {} return r.status; } catch { return 0; } };
    const lc = await llmsTxtLinkCheck(llmsTxt, { origin, fetchStatus: linkStatus, max: llmsLinkMax });
    meta.llmsLinks = { checked: lc.checked, total: lc.total, broken: lc.broken.length };
    for (const f of lc.findings) add(f);
  }
  // answer readiness: question headings, direct answers, visible dates, lists and tables (content pages only)
  for (const f of answerReadiness({ html, text, url: home.url })) add(f);

  const ldBlocks = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  if (ldBlocks.length) {
    const v = validateJsonLd(ldBlocks, text.length > 500 ? text : ''); // SPA: no visible text without a browser, skip visibility checks
    const by = {};
    for (const i of v.issues) (by[i.id] ||= []).push(i);
    for (const [id, list] of Object.entries(by)) add({ id, cat: 'seo', sev: list.some((i) => i.sev === 'high') ? 'high' : list[0].sev, title: id === 'jsonld-invalid' ? 'Structured data (JSON-LD) is broken' : id === 'jsonld-incomplete' ? 'Structured data is missing required fields' : list[0].msg.split('.')[0], detail: list.slice(0, 5).map((i) => i.msg).join(' ') });
    meta.schemaTypes = v.types;
  } else if (!isSpa) add({ id: 'jsonld-missing', cat: 'seo', sev: 'low', title: 'No structured data (JSON-LD)', detail: 'Search engines and AI assistants understand the page better with Organization, WebSite or Article markup. Generate it at misharin.dev/tools/schema-generator.' });

  // forms in raw HTML (non-SPA sites)
  const endpoints = new Set();
  for (const m of html.matchAll(/<form\b[^>]*>/gi)) {
    const a = attr(m[0], 'action') || '';
    if (/^mailto:/i.test(a)) add({ id: 'form-mailto', cat: 'forms', sev: 'high', title: 'A form uses mailto:', detail: 'It opens the visitor\'s email app instead of sending. Many visitors give up.' });
    else if (/^https?:/i.test(a)) { try { endpoints.add(new URL(a).hostname); } catch {} }
  }

  // own JS bundles: secrets, backend, fake form success
  const ownSrcs = scriptSrcs.filter((s) => { try { return new URL(s).origin === new URL(home.url).origin; } catch { return false; } })
    .sort((a, b) => Number(/\/assets\/index|_next\/static\/chunks\/(main|pages\/_app|app\/)/.test(b)) - Number(/\/assets\/index|_next\/static\/chunks\/(main|pages\/_app|app\/)/.test(a))).slice(0, 3);
  let code = html;
  for (const s of ownSrcs) { log(`bundle ${s}`); const b = await get(s, { accept: 'application/javascript', timeout: 15000 }); meta.requests++; if (b.ok) code += '\n;\n' + b.body; }
  meta.codeBytes = code.length;
  // Hosted mode has a small CPU budget: keep the HTML plus the END of the code, where Vite puts app code (Supabase client, keys, forms)
  if (code.length > maxCodeBytes) { code = html + '\n;\n' + code.slice(-(maxCodeBytes - html.length)); meta.codeTruncated = true; }

  const tc = performance.now();
  const { found, supa } = findSecrets(code);
  for (const { pat, sev, value } of found) add({ id: `secret-${pat.id}`, cat: 'security', sev, title: pat.label, detail: `Value ${mask(value)} is in the public site code.`, dedupe: `secret-${pat.id}-${value.slice(0, 12)}` });
  const fake = staticFakeSuccess(code);
  meta.cpuHeavy = Math.round(performance.now() - tc);

  // backend liveness: DNS only, no data sent
  const dead = [];
  for (const ref of [...supa].slice(0, 3)) { const d = await dohResolve(`${ref}.supabase.co`); meta.requests++; if (d.status === 'nxdomain') dead.push(ref); }
  for (const h of [...endpoints].slice(0, 3)) { const d = await dohResolve(h); meta.requests++; if (d.status === 'nxdomain') add({ id: 'form-dead-backend', cat: 'forms', sev: 'critical', title: `A form posts to a domain that does not exist (${h})`, detail: 'Every submission fails.' }); }
  // Supabase outside *.supabase.co (self-hosted or custom domain): probe the first base found, keyless, 1 DNS + 2 GETs.
  const sh = findSupabaseBackends(code);
  let shDown = null, shUp = null;
  if (sh.backends.length) {
    const b = sh.backends[0];
    const pr = await probeSupabaseBase(b.base, { allowLocal }); meta.requests += pr.requests;
    meta.supabaseBackend = { base: b.base, kind: b.kind, result: pr.result };
    if (pr.result === 'down') shDown = { b, pr }; else if (pr.result === 'up') shUp = { b, pr };
  }
  if (sh.demoKeyInCode) add({ id: 'secret-supabase-demo-key', cat: 'security', sev: 'critical', title: 'Self-hosted Supabase still uses the demo keys from the official example', detail: 'The anon key in the public code is the demo key from the Supabase self-hosting .env.example. Its JWT secret is public, so anyone can create a service_role key and bypass all security rules. The key is not shown here.' });
  if (shDown) add({ id: 'selfhosted-backend-offline', cat: 'forms', sev: 'critical', title: `Your backend is offline: the Supabase API at ${shDown.b.host} does not answer`, detail: `The site code talks to Supabase at ${shDown.b.base} (${shDown.b.kind === 'self-hosted' ? 'self-hosted' : 'custom domain, self-hosted or Supabase Cloud'}). ${shDown.pr.reason ? shDown.pr.reason[0].toUpperCase() + shDown.pr.reason.slice(1) + '.' : shDown.pr.checks.map((c) => `${c.path}: ${c.meaning}`).join('; ') + '.'} Sign-ups, logins and forms that need it fail. Checked with 2 GET requests without a key, nothing submitted.` });
  if (dead.length) add({ id: 'backend-offline', cat: 'forms', sev: 'critical', title: 'Your backend is offline: the Supabase project does not exist or is paused', detail: 'The site opens, but sign-ups, forms and anything stored in the database fail. Supabase pauses free projects after 7 days of low activity (supabase.com/docs/guides/platform/free-project-pausing), or the project was deleted. Restore it in the Supabase dashboard. Found by DNS lookup only, nothing was submitted.' });
  else if (shUp && !supa.size) add({ id: 'supabase-detected', cat: 'security', sev: 'info', title: `Site uses Supabase on ${shUp.b.kind === 'self-hosted' ? 'a self-hosted server' : 'a custom domain'} (${shUp.b.host}), and its API gateway answers`, detail: 'The gateway answered without a key, which proves it is up, not that the database, auth or backups work. Data is safe only if Row Level Security is on for every table. This quick check does not test the database.' });
  else if (supa.size) add({ id: 'supabase-detected', cat: 'security', sev: 'info', title: 'Site uses Supabase with a public anon key (normal)', detail: 'Data is safe only if Row Level Security is on for every table. This quick check does not test the database.' });
  if (fake) add(fake);

  // favicon fingerprint
  const favUrl = (() => { try { return new URL(vals.favicon || '/favicon.ico', home.url).href; } catch { return null; } })();
  if (favUrl && !/\.svg($|\?)/.test(favUrl)) {
    const f = await get(favUrl, { binary: true, timeout: 6000 }); meta.requests++;
    if (f.ok && f.body.length) { const sha = hex(await crypto.subtle.digest('SHA-1', f.body)); if (DEFAULT_FAVICON_SHA1[sha]) add({ id: 'default-favicon', cat: 'seo', sev: 'medium', title: `Favicon is the builder default (${DEFAULT_FAVICON_SHA1[sha]})`, detail: 'Browser tabs and Google results show the builder logo instead of yours.' }); }
  }

  // sitemap
  const sm = robots.sitemaps[0] || `${origin}/sitemap.xml`;
  const smr = await get(sm, { timeout: 6000 }); meta.requests++;
  if (smr.status !== 200 || !/<urlset|<sitemapindex/i.test(smr.body)) add({ id: 'no-sitemap', cat: 'seo', sev: 'low', title: 'No sitemap.xml', detail: 'Search engines find new pages slower.' });

  return finish();

  function finish() {
    meta.durationSec = Math.round((Date.now() - t0) / 100) / 10;
    const result = enrich({ meta, findings });
    for (const f of result.findings) delete f._key;
    return result;
  }
}

// One pass over public code with every key pattern combined; each hit is classified afterwards on the short match.
// Returns { found: [{ pat, sev, value }] (deduplicated by pattern and value), supa: Set of Supabase project refs }.
// Shared with the Worker security check so both report the same keys.
export function findSecrets(code) {
  const found = new Map();
  const supa = new Set();
  for (const m of code.matchAll(ALL_CODE_RE)) {
    const v = m[0];
    if (v.startsWith('eyJ')) {
      const p = decodeJwtPayload(v);
      if (p?.role === 'service_role') found.set('sr', { pat: { id: 'supabase-service-role', label: 'Supabase service_role key (full database access, bypasses all security rules)' }, sev: 'critical', value: v });
      else if (p?.iss === 'supabase' && p.ref) supa.add(p.ref);
      continue;
    }
    if (v.startsWith('https://') && v.endsWith('.supabase.co')) { supa.add(v.slice(8, 28)); continue; }
    if (v.startsWith('sb_secret_')) { found.set('sbs', { pat: { id: 'supabase-secret', label: 'Supabase secret key (sb_secret_)' }, sev: 'critical', value: v }); continue; }
    const pat = SECRET_PATTERNS.find((x) => new RegExp(`^(?:${x.re.source})$`).test(v));
    if (!pat || found.has(pat.id + v)) continue;
    let sev = pat.sev;
    if (pat.id === 'google-key' && /generativelanguage\.googleapis\.com|gemini/i.test(code)) sev = 'high';
    found.set(pat.id + v, { pat, sev, value: v });
  }
  return { found: [...found.values()], supa };
}

function staticFakeSuccess(code) {
  const SUCC = /["'`]([^"'`\n]{0,60}?\b(thank you|thanks|message (has been |was )?sent|we'?ll (be in touch|get back|reply|contact you|confirm)|request received|received your|successfully (sent|submitted)|you'?re on the (list|waitlist)|enquiry is in|booking (is )?confirmed|subscribed)\b[^"'`\n]{0,80})["'`]/gi;
  const WRITE = /\.insert\(|\.upsert\(|functions\.invoke|\.rpc\(|method:\s*["'`](POST|PUT|PATCH)|emailjs|formspree|web3forms|getform|formsubmit|basin|axios\.post|\.post\(|sendBeacon|XMLHttpRequest|mutateAsync|hsforms|mailchimp|convertkit|resend|httpsCallable|addDoc\(|setDoc\(|\.from\(["'`][a-z_]+["'`]\)/i;
  if (WRITE.test(code)) return null; // the code can send data somewhere: we cannot tell passively, stay silent
  const succ = [];
  const seen = new Set();
  for (const m of code.matchAll(SUCC)) {
    const lit = m[1].trim();
    if (seen.has(lit.toLowerCase()) || lit.length > 140) continue;
    if (!/preventDefault|onSubmit|handleSubmit/i.test(code.slice(Math.max(0, m.index - 2500), m.index + 600))) continue;
    seen.add(lit.toLowerCase());
    succ.push(lit);
    if (succ.length >= 3) break;
  }
  if (!succ.length) return null;
  return { id: 'form-fake-success-static', cat: 'forms', sev: 'high', title: 'Your form shows "sent" but the site has no code that sends data anywhere', detail: `After submit the site shows ${succ.map((l) => `"${trunc(l, 60)}"`).join(', ')}, but the site code has no database write, API call or form service. Every enquiry is lost. Found by reading the public code, nothing was submitted.` };
}

// Plain-text report for AI assistants and terminals.
export function toAiText(r, { fullScanHint = true } = {}) {
  if (r.error) return `Could not check: ${r.error}`;
  const real = r.findings.filter((f) => !['pass', 'info'].includes(f.sev));
  const info = r.findings.filter((f) => f.sev === 'info');
  const host = new URL(r.meta.startUrl).host;
  const L = [];
  const quick = r.meta.mode === 'quick';
  L.push(`# ${quick ? 'Quick site check' : 'Full site scan'}: ${host}`);
  L.push(`Score ${r.score.total}/100. Built with: ${r.meta.builder?.builder ?? 'unknown'}. ${real.length} issue(s). Checked ${r.meta.startedAt.slice(0, 16).replace('T', ' ')} UTC in ${r.meta.durationSec}s.`);
  L.push(quick ? 'Passive check: public HTML and JS only, DNS lookups, nothing was submitted.' : `Browser scan of ${r.meta.pages?.length ?? 1} page(s), desktop and mobile. Forms were read, never submitted.`);
  L.push('');
  if (!real.length) L.push('No issues found by the quick check.');
  for (const f of real) {
    L.push(`## [${f.sev.toUpperCase()}] ${f.title}`);
    if (f.detail) L.push(f.detail);
    if (f.fix) L.push(`Fix prompt for ${r.pack.tool}: ${f.fix}`);
    L.push('');
  }
  if (info.length) { L.push('## Good to know'); for (const f of info) L.push(`- ${f.title}${f.detail ? `. ${f.detail}` : ''}`); L.push(''); }
  if (fullScanHint) {
    L.push('## Deeper check');
    L.push('This quick check reads only the homepage and its code. A full browser scan (all pages, mobile layout, broken links and buttons, accessibility, form markup) runs free on your own machine: `npx ai-site-check <url>`, or add the MCP server `npx ai-site-check mcp` to Cursor or Claude Code.');
    L.push('Free web version: https://misharin.dev/tools/site-check');
  }
  return L.join('\n');
}
