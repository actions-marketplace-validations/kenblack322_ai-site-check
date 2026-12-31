// Core scan: polite crawl of a few pages, browser render, checks, findings.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { UA, politeFetch as politeFetchRaw, parseRobots, makeCollector, sleep, sameSite, normPath, trunc, host, htmlToText } from './util.mjs';
import { detectBuilder, BUILDER_DEFAULTS, DEFAULT_FAVICON_SHA1 } from './detect.mjs';
import { createHash } from 'node:crypto';
import { makeScope, scopedFetch } from './headers.mjs';
import { promises as dnsp } from 'node:dns';
import { collectExtra, keyboardAudit, extraFindings, detectCmp, isTrackingHit, rawHtmlChecks, aiVisibility, llmsTxtLinkCheck, answerReadiness, isNoindexDirective } from './extra.mjs';
import { PLACEHOLDER_PATTERNS, STOCK_NAMES, FAKE_COMPANIES, STOCK_AVATAR_HOSTS, TESTIMONIAL_HEADING, BIG_BRANDS, SOCIAL_ROOTS, SECRET_PATTERNS, JWT_RE, SUPABASE_URL_RE, decodeJwt, mask } from './patterns.mjs';

const NOT_FOUND_TEXT = /\b404\b.{0,80}(not found|doesn't exist|does not exist)|page not found|oops! page not found|this page could not be found|we couldn't find (that|this) page/i;
const SUCCESS_TEXT = /thank(s| you)|success|sent|received|we'?ll (be in touch|get back)|submitted|subscribed|you'?re on the list|welcome aboard|message has been/i;

export async function scanSite(startUrl, opts = {}) {
  const maxPages = opts.maxPages ?? 5;
  const delay = opts.delayMs ?? 1500;
  const log = opts.log ?? (() => {});
  const col = makeCollector();
  const add = col.add;
  const t0 = Date.now();
  const meta = { startUrl, startedAt: new Date().toISOString(), pages: [], skipped: [], requests: 0 };
  // custom request headers (opts.headers): only ever sent to the origin of startUrl, see headers.mjs
  const scope = makeScope(startUrl, opts.headers);
  if (scope) meta.requestHeaders = scope.names;
  const politeFetch = (u, o = {}) => politeFetchRaw(u, { ...o, scope });

  // 1. robots.txt and sitemap, raw homepage
  const origin = new URL(startUrl).origin;
  const robotsRes = await politeFetch(origin + '/robots.txt', { accept: 'text/plain' }); meta.requests++;
  const robotsOk = robotsRes.status === 200 && !/<html/i.test(robotsRes.body.slice(0, 300));
  const robots = parseRobots(robotsOk ? robotsRes.body : '');
  const wait = Math.max(delay, (robots.crawlDelay ?? 0) * 1000);
  if (!robots.allowed(new URL(startUrl).pathname || '/')) {
    meta.blockedByRobots = true;
    return { meta, findings: [], score: null, note: 'robots.txt disallows this URL for our crawler. Nothing scanned.' };
  }

  const rawHome = await politeFetch(startUrl, { accept: 'text/html' }); meta.requests++;
  if (!rawHome.status || rawHome.status >= 400) {
    add({ id: 'site-unreachable', cat: 'trust', sev: 'critical', title: `Homepage returns ${rawHome.status || rawHome.error}`, page: startUrl });
  }
  const finalOrigin = rawHome.url ? new URL(rawHome.url).origin : origin;
  if (!robotsOk) add({ id: 'robots-missing', cat: 'seo', sev: 'low', title: 'No robots.txt', detail: `Status ${robotsRes.status}${robotsRes.status === 200 ? ' (served HTML instead of text, typical SPA fallback)' : ''}` });
  else if (robots.disallowsAll) add({ id: 'robots-disallow-all', cat: 'seo', sev: 'critical', title: 'robots.txt blocks all search engines', detail: 'Disallow: / for all agents. Google will not index the site.' });

  let sitemapUrls = [];
  const smCandidates = [...new Set([...robots.sitemaps, finalOrigin + '/sitemap.xml'])].slice(0, 2);
  for (const sm of smCandidates) {
    const r = await politeFetch(sm, { accept: 'application/xml' }); meta.requests++;
    if (r.status === 200 && /<([A-Za-z_][\w.-]{0,40}:)?(urlset|sitemapindex)[\s>]/.test(r.body)) {
      sitemapUrls = [...r.body.matchAll(/<(?:[A-Za-z_][\w.-]{0,40}:)?loc>\s*([^<\s]+)\s*<\/(?:[A-Za-z_][\w.-]{0,40}:)?loc>/gi)].map((m) => m[1]);
      const foreign = sitemapUrls.filter((u) => !sameSite(u, finalOrigin));
      if (foreign.length) add({ id: 'sitemap-foreign-host', cat: 'seo', sev: 'high', title: `Sitemap lists URLs on another domain (${host(foreign[0])})`, detail: `${foreign.length} of ${sitemapUrls.length} URLs. Google treats them as a different site.`, evidence: foreign.slice(0, 3) });
      if (!isLocalHost(finalOrigin) && sitemapUrls.some((u) => /localhost|127\.0\.0\.1|example\.com|yourdomain|your-domain/i.test(u))) add({ id: 'sitemap-placeholder-host', cat: 'seo', sev: 'high', title: 'Sitemap contains placeholder or localhost URLs', evidence: sitemapUrls.filter((u) => /localhost|example\.com|yourdomain|your-domain/i.test(u)).slice(0, 3) });
      break;
    }
  }
  if (!sitemapUrls.length) add({ id: 'sitemap-missing', cat: 'seo', sev: 'medium', title: 'No sitemap.xml found', detail: 'Search engines discover pages slower without it.' });

  // 2. Browser
  const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
  const ctx = await browser.newContext({ userAgent: UA, viewport: { width: 1366, height: 900 }, ignoreHTTPSErrors: false });
  // tests only: keep fixture pages from reaching real third-party hosts (requests are still observed, then aborted)
  if (opts.blockExternal) await ctx.route('**/*', (r) => (isLocalHost(r.request().url()) ? r.continue() : r.abort('blockedbyclient')));
  const mctx = await browser.newContext({ userAgent: UA.replace('Macintosh; Intel Mac OS X 10_15_7', 'iPhone; CPU iPhone OS 17_0 like Mac OS X') + ' Mobile', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  // Not extraHTTPHeaders: those go to every host. The route adds them only to requests for the target origin;
  // browser-followed redirects to other hosts never get them (route overrides do not apply to redirects).
  if (scope) for (const c of [ctx, mctx]) await c.route('**/*', (r) => { const req = r.request(); let same = false; try { same = new URL(req.url()).origin === scope.origin; } catch {} return same ? r.fallback({ headers: { ...req.headers(), ...scope.headers } }) : r.fallback(); });

  const scriptBodies = new Map(); // url -> text
  const deadHosts = new Set();
  // Do not hand out third-party project ids in reports: show only a hint, full value after ownership verification.
  const showHost = (h) => (opts.verified || isLocalHost(startUrl) ? h : h.replace(/^([a-z0-9]{4})[a-z0-9]+/, '$1****'));
  const consoleErrors = [];
  const failed = [];
  let builderInfo = null;
  const pageData = [];
  const internalLinks = new Map(); // path -> from pages
  const externalLinks = new Map();

  const queue = [startUrl];
  const seen = new Set([normPath(startUrl)]);
  // Prefer sitemap pages for coverage, but homepage links first.
  for (const u of sitemapUrls) if (sameSite(u, finalOrigin) && queue.length < maxPages * 3) { const k = normPath(u); if (!seen.has(k)) { seen.add(k); queue.push(u); } }

  try {
    while (queue.length && pageData.length < maxPages) {
      queue.sort((a, b) => pagePriority(b) - pagePriority(a));
      const url = queue.shift();
      const path = new URL(url).pathname;
      if (!robots.allowed(path)) { meta.skipped.push({ url, reason: 'robots.txt' }); continue; }
      if (/^\/(404|not-found|_not-found)\/?$/i.test(path)) { add({ id: 'sitemap-lists-404', cat: 'seo', sev: 'low', title: 'Sitemap lists your 404 page', detail: url }); continue; }
      log(`page ${pageData.length + 1}/${maxPages}: ${url}`);
      const pd = await auditPage(url);
      if (pd) {
        pageData.push(pd);
        for (const l of pd.links) {
          if (l.internal && l.href) {
            const k = normPath(l.href);
            if (!internalLinks.has(k)) internalLinks.set(k, new Set());
            internalLinks.get(k).add(url);
            if (!seen.has(k) && !/\.(pdf|jpg|png|zip|svg|webp|mp4)$/i.test(k)) { seen.add(k); queue.push(l.href.split('#')[0]); }
          } else if (l.href && /^https?:/.test(l.href)) {
            if (!externalLinks.has(l.href)) externalLinks.set(l.href, new Set());
            externalLinks.get(l.href).add(url);
          }
        }
      }
      await sleep(wait);
    }

    // 3. Site-level checks across pages
    siteLevel();
    // 4. Links: internal routes not crawled (render to catch SPA 404), external (HEAD)
    await checkInternalLinks();
    await checkExternalLinks();
    // 5. Soft 404
    await checkSoft404();
    await checkFavicon();
    // 6. Secrets in shipped code + backend DNS health
    await checkSecrets();
    // 7. Forms (on crawled pages), knowing which backends are dead
    await checkForms();
  } finally {
    await browser.close();
  }

  meta.pages = pageData.map((p) => ({ url: p.url, title: p.title, status: p.status }));
  meta.builder = builderInfo;
  meta.durationSec = Math.round((Date.now() - t0) / 1000);
  meta.screens = pageData[0]?.screens ?? null;
  return { meta, findings: col.findings };

  // ---------------- per page ----------------
  async function auditPage(url) {
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(trunc(m.text(), 200)); });
    page.on('pageerror', (e) => errs.push(trunc('Uncaught: ' + e.message, 200)));
    page.on('requestfailed', (r) => { const f = r.failure()?.errorText || ''; if (!/ERR_ABORTED|net::ERR_BLOCKED_BY_CLIENT/.test(f)) failed.push({ url: r.url(), err: f, page: url }); });
    const trackingHits = [];
    page.on('request', (r) => { const h = isTrackingHit(r.url()); if (h) trackingHits.push(h); });
    let bytes = 0; let jsBytes = 0;
    page.on('response', async (r) => {
      meta.requests++;
      const len = Number(r.headers()['content-length'] || 0); bytes += len;
      const type = r.request().resourceType();
      if (type === 'script') jsBytes += len;
      if (r.status() >= 400 && sameSite(r.url(), url) && type !== 'document') failed.push({ url: r.url(), err: `HTTP ${r.status()}`, page: url });
      if ((type === 'script' || type === 'document') && !scriptBodies.has(r.url()) && r.status() < 400 && scriptBodies.size < 60) {
        try { const b = await r.text(); if (b.length < 8e6) scriptBodies.set(r.url(), b); } catch {}
      }
    });
    let resp;
    try {
      resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
      await page.waitForTimeout(800);
    } catch (e) {
      add({ id: 'page-load-failed', cat: 'trust', sev: 'critical', title: 'Page failed to load', detail: trunc(e.message, 200), page: url });
      await page.close();
      return null;
    }
    // pages that redirect themselves with JS destroy the context; wait and retry evaluate calls
    const settle = async () => { await page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {}); await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); };
    const safe = async (fn, ...a) => { for (let i = 0; i < 3; i++) { try { return await fn(...a); } catch (e) { if (!/context was destroyed|navigation/i.test(e.message) || i === 2) throw e; await settle(); } } };
    const status = resp?.status() ?? 0;
    if (status >= 400) add({ id: 'page-status', cat: 'trust', sev: 'critical', title: `Page returns HTTP ${status}`, page: url });

    // raw HTML (no JS), what link previews and most AI crawlers see
    const raw = url === startUrl ? rawHome : await politeFetch(url, { accept: 'text/html' });
    meta.requests++;
    if (!builderInfo) {
      const srcs = await safe(() => page.$$eval('script[src]', (s) => s.map((x) => x.src)));
      builderInfo = detectBuilder({ rawHtml: raw.body, headers: raw.headers, scriptSrcs: srcs, finalUrl: page.url() });
    }

    // scroll to trigger lazy content, then extract
    await safe(() => page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight && y < 20000; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 90)); } window.scrollTo(0, 0); }));
    await page.waitForTimeout(400);
    const d = await safe(() => page.evaluate(extractDom));
    // extra checks: consent and tracking (nothing is clicked, so any hit happened before consent), images, JSON-LD, ids, keyboard
    try {
      const isFirst = pageData.length === 0;
      const x = await safe(() => page.evaluate(collectExtra));
      const cmp = detectCmp(x.html);
      const keyboard = isFirst ? await keyboardAudit(page).catch(() => null) : null;
      if (isFirst) await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
      const SITE_LEVEL = ['consent-missing', 'tracking-before-consent', 'analytics-missing', 'analytics-duplicate', 'datalayer-missing', 'keyboard-trap', 'focus-not-visible', 'form-default-messages'];
      for (const f of extraFindings(x, { pageUrl: url, pageText: d.text, trackingHits, cmp, keyboard })) add({ ...f, dedupe: f.dedupe || (SITE_LEVEL.includes(f.id) ? f.id : `${f.id}|${url}`) });
      for (const f of answerReadiness({ html: x.html || raw.body || '', text: d.text || '', url })) add({ ...f, page: url, dedupe: `${f.id}|${url}` });
      if (isFirst) {
        const o = new URL(url).origin;
        const rb = await politeFetch(`${o}/robots.txt`, { timeout: 8000 }); meta.requests++;
        const lb = await politeFetch(`${o}/llms.txt`, { timeout: 8000 }); meta.requests++;
        const llmsTxt = lb.status === 200 && !/<html|<!doctype/i.test((lb.body || '').slice(0, 300)) ? lb.body : null;
        for (const f of aiVisibility({ html: raw.body || '', text: d.text || '', robotsTxt: rb.status === 200 ? rb.body : '', llmsTxt, isHome: true })) add({ ...f, page: url, dedupe: f.id });
        if (llmsTxt) {
          const lc = await llmsTxtLinkCheck(llmsTxt, { origin: o, fetchStatus: async (u) => { meta.requests++; return (await politeFetch(u, { timeout: 8000 })).status; } });
          for (const f of lc.findings) add({ ...f, page: `${o}/llms.txt`, dedupe: f.id });
        }
      }
      if (isFirst) for (const f of rawHtmlChecks(raw.body).findings) if (['render-blocking-script', 'analytics-missing', 'analytics-duplicate'].includes(f.id) && !(f.id === 'analytics-missing' && trackingHits.length)) add({ ...f, page: url, dedupe: f.id });
    } catch (e) { /* extra checks must never break the main scan */ }
    const perf = await page.evaluate(() => new Promise((res) => {
      let lcp = 0, cls = 0;
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) lcp = Math.max(lcp, e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch {}
      setTimeout(() => res({ lcp: Math.round(lcp), cls: Math.round(cls * 1000) / 1000 }), 300);
    }));

    // axe (WCAG A/AA), keep serious and critical
    let axe = [];
    try {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      axe = r.violations.filter((v) => ['critical', 'serious'].includes(v.impact)).map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, sample: trunc(v.nodes[0]?.html, 160) }));
    } catch {}

    let screens = null;
    if (url === startUrl && opts.outDir) {
      try { await page.screenshot({ path: `${opts.outDir}/desktop.png`, fullPage: false }); screens = { desktop: 'desktop.png' }; } catch {}
    }
    await page.close();

    // mobile pass
    const mp = await mctx.newPage();
    let mob = null;
    try {
      await mp.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await mp.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await mp.waitForTimeout(600);
      mob = await mp.evaluate(extractMobile);
      if (url === startUrl && opts.outDir) { try { await mp.screenshot({ path: `${opts.outDir}/mobile.png` }); screens = { ...(screens || {}), mobile: 'mobile.png' }; } catch {} }
    } catch {}
    await mp.close();

    const pd = { url, status, ...d, raw, perf, axe, mob, errs, bytes, jsBytes, screens };
    pageChecks(pd);
    return pd;
  }

  function pageChecks(p) {
    const u = p.url;
    // builder leftovers
    const vals = { siteName: p.og['og:site_name'], title: p.title, description: p.description, ogImage: p.og['og:image'], author: p.author, twitterSite: p.twitter['twitter:site'], favicon: p.favicon };
    for (const bd of BUILDER_DEFAULTS) if (vals[bd.where] && bd.re.test(vals[bd.where].trim())) add({ id: `default-${bd.where}`, cat: 'trust', sev: ['favicon', 'author', 'siteName'].includes(bd.where) ? 'medium' : 'high', title: bd.label, detail: `Found: "${trunc(vals[bd.where], 100)}"`, page: u, dedupe: `default-${bd.where}` });
    if (p.badge) add({ id: 'builder-badge', cat: 'trust', sev: 'low', title: `"${p.badge}" badge is visible`, detail: 'Fine for a side project. For a business site it tells visitors the site was generated.', dedupe: 'builder-badge' });

    // meta and sharing
    if (p.title && /^[a-z0-9]+(-[a-z0-9]+){1,6}$/.test(p.title.trim())) add({ id: 'title-slug', cat: 'trust', sev: 'high', title: `Page title is the raw project name "${p.title}"`, detail: 'Browser tabs, bookmarks and Google show this. Typical leftover from the builder project name.', page: u, dedupe: 'title-slug' });
    if (!p.title) add({ id: 'title-missing', cat: 'seo', sev: 'high', title: 'Missing <title>', page: u });
    else if (p.title.length > 65) add({ id: 'title-long', cat: 'seo', sev: 'low', title: `Title is ${p.title.length} characters, Google cuts at about 60`, detail: p.title, page: u });
    if (!p.description) add({ id: 'description-missing', cat: 'seo', sev: 'medium', title: 'Missing meta description', page: u });
    else if (p.description.length > 170) add({ id: 'description-long', cat: 'seo', sev: 'low', title: `Meta description is ${p.description.length} characters`, page: u });
    const missingOg = ['og:title', 'og:description', 'og:image'].filter((k) => !p.og[k]);
    if (missingOg.length) add({ id: 'og-missing', cat: 'seo', sev: missingOg.includes('og:image') ? 'medium' : 'low', title: `Link preview tags missing: ${missingOg.join(', ')}`, detail: 'Shared links on Slack, LinkedIn, X, WhatsApp will look empty.', page: u });
    if (p.og['og:image'] && !/^https?:\/\//.test(p.og['og:image'])) add({ id: 'og-image-relative', cat: 'seo', sev: 'medium', title: 'og:image is a relative URL, most platforms ignore it', detail: p.og['og:image'], page: u });
    if (!p.viewport) add({ id: 'viewport-missing', cat: 'mobile', sev: 'high', title: 'No viewport meta tag, phones render the desktop layout', page: u });
    if (!p.lang) add({ id: 'lang-missing', cat: 'a11y', sev: 'medium', title: 'Missing <html lang>', dedupe: 'lang-missing', page: u });
    if (p.h1s.length === 0) add({ id: 'h1-missing', cat: 'seo', sev: 'medium', title: 'No H1 heading', page: u });
    else if (p.h1s.length > 1) add({ id: 'h1-multiple', cat: 'seo', sev: 'low', title: `${p.h1s.length} H1 headings`, detail: p.h1s.slice(0, 3).join(' | '), page: u });
    if (isNoindexDirective(p.robotsMeta)) { const home = new URL(u).pathname === '/' || u === startUrl; add({ id: 'noindex', cat: 'seo', sev: home ? 'critical' : 'medium', title: home ? 'Your homepage is set to noindex, Google will drop the site' : 'Pages set to noindex (check this is intended)', detail: p.robotsMeta, page: u, dedupe: home ? 'noindex-home' : 'noindex-pages' }); }
    if (p.canonical) {
      try {
        const c = new URL(p.canonical, u);
        if (!sameSite(c.href, u)) add({ id: 'canonical-foreign', cat: 'seo', sev: 'high', title: `Canonical points to another domain (${c.host})`, detail: 'Google will credit that domain instead of yours. Typical after moving from a builder subdomain to a custom domain.', page: u, dedupe: 'canonical-foreign' });
      } catch {}
    }

    // SPA: what crawlers without JavaScript see
    const rawText = visibleTextFromHtml(p.raw.body);
    p.rawTextLen = rawText.length;
    p.rawTitle = (p.raw.body.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1]?.trim() ?? '';
    p.rawDesc = (p.raw.body.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)/i) || [])[1] ?? '';
    p.rawOgTitle = (p.raw.body.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)/i) || [])[1] ?? '';
    if (rawText.length < 200 && p.textLen > 300 && /lovable/i.test(builderInfo?.builder || '')) add({ id: 'spa-empty-html', cat: 'seo', sev: 'low', title: 'Without JavaScript the page is empty for most tools', detail: `Raw HTML has ${rawText.length} characters of text, the rendered page has ${p.textLen}. Lovable serves a pre-rendered version to verified search and AI crawlers, so Google and ChatGPT search are covered. Other tools (some link previews, smaller AI agents, SEO checkers) still see an empty page.`, page: u, dedupe: 'spa-empty-html' });
    else if (rawText.length < 200 && p.textLen > 300) add({ id: 'spa-empty-html', cat: 'seo', sev: 'high', title: 'Without JavaScript this page is empty', detail: `Raw HTML has ${rawText.length} characters of text, the rendered page has ${p.textLen}. AI crawlers (ChatGPT, Claude, Perplexity) and link previews do not run JavaScript, and Google indexes such pages slowly.`, page: u, dedupe: 'spa-empty-html' });

    // content
    const text = p.text;
    for (const pat of PLACEHOLDER_PATTERNS) {
      const m = text.match(pat.re);
      if (m) add({ id: 'placeholder', cat: 'trust', sev: pat.sev, title: pat.label, detail: `"${trunc(contextAround(text, m.index, m[0].length), 160)}"`, page: u, dedupe: `ph|${pat.label}|${m[0].toLowerCase()}` });
    }
    const yr = new Date().getFullYear();
    const cm = text.match(/(?:©|\(c\)|copyright)\s*(?:\d{4}\s*[-–]\s*)?(20\d\d)/i);
    if (cm && Number(cm[1]) < yr - 0 && Number(cm[1]) < yr) add({ id: 'copyright-stale', cat: 'trust', sev: 'low', title: `Footer says © ${cm[1]}`, detail: 'Looks abandoned to visitors. Use the current year or render it dynamically.', dedupe: 'copyright-stale' });
    if (p.hashLinks > 2) add({ id: 'dead-hash-links', cat: 'links', sev: 'medium', title: `Links that go nowhere (href="#"): ${p.hashLinkTexts.slice(0, 6).join(', ')}`, detail: `${p.hashLinks} on ${new URL(u).pathname}`, page: u, dedupe: 'dead-hash-links' });
    const socialRoots = p.links.filter((l) => SOCIAL_ROOTS.test(l.href || ''));
    if (socialRoots.length) add({ id: 'social-placeholder', cat: 'links', sev: 'medium', title: `${socialRoots.length} social icons link to the platform homepage, not your profile`, detail: [...new Set(socialRoots.map((l) => l.href))].join(', '), dedupe: 'social-placeholder' });
    const mailBad = p.links.filter((l) => /^mailto:/i.test(l.href || '') && !/^mailto:[^@\s]+@[^@\s]+\.[a-z]{2,}/i.test(l.href));
    if (mailBad.length) add({ id: 'mailto-malformed', cat: 'links', sev: 'high', title: 'Malformed email link', detail: mailBad[0].href, page: u });

    // testimonials
    for (const t of p.testimonials) {
      const signals = [];
      const stock = t.names.filter((n) => STOCK_NAMES.some((s) => s.toLowerCase() === n.toLowerCase()));
      if (stock.length) signals.push(`stock names LLMs often invent (${stock.slice(0, 3).join(', ')})`);
      if (t.avatars.some((a) => STOCK_AVATAR_HOSTS.test(a))) signals.push('avatars from stock or random-face services');
      const fc = t.text.match(FAKE_COMPANIES);
      if (fc) signals.push(`placeholder company name "${fc[0]}"`);
      if (t.cards >= 3 && t.allFiveStars) signals.push('every review is 5 stars');
      if (t.cards >= 2 && !t.hasSourceLink) signals.push('no link to a review source (Google, Trustpilot, G2)');
      const strong = signals.filter((s) => !/5 stars|review source/.test(s)).length;
      if (strong >= 1) add({ id: 'fake-testimonials', cat: 'trust', sev: strong >= 2 ? 'high' : 'medium', title: 'Testimonials look AI-generated', evidence: [...t.names.slice(0, 4), ...t.avatars.filter((a) => STOCK_AVATAR_HOSTS.test(a)).slice(0, 2)], detail: `Signals: ${signals.join('; ')}. Invented reviews break the FTC rule on fake reviews (US) and EU consumer law, and visitors spot them.`, page: u, dedupe: 'fake-testimonials' });
    }
    if (p.bigBrandLogos.length >= 2) add({ id: 'borrowed-logos', cat: 'trust', sev: 'medium', title: `"Trusted by" strip shows big-brand logos: ${p.bigBrandLogos.slice(0, 5).join(', ')}`, detail: 'If these are not real customers, remove them. AI builders add them by default.', dedupe: 'borrowed-logos' });

    // images
    const brokenImgs = p.images.filter((i) => i.broken);
    if (brokenImgs.length) add({ id: 'img-broken', cat: 'trust', sev: 'high', title: `${brokenImgs.length} broken image(s)`, evidence: brokenImgs.slice(0, 4).map((i) => i.src), page: u });
    const stockPh = p.images.filter((i) => /placeholder\.svg|placehold\.co|via\.placeholder|dummyimage|picsum\.photos/i.test(i.src));
    if (stockPh.length) add({ id: 'img-placeholder', cat: 'trust', sev: 'high', title: `${stockPh.length} placeholder image(s) still on the page`, evidence: stockPh.slice(0, 3).map((i) => i.src), page: u });
    const noAlt = p.images.filter((i) => i.alt === null && i.visible);
    if (noAlt.length) add({ id: 'img-alt-missing', cat: 'a11y', sev: 'medium', title: `${noAlt.length} image(s) without alt text`, evidence: noAlt.slice(0, 3).map((i) => i.src), page: u });

    // mobile
    if (p.mob) {
      if (p.mob.hScroll) add({ id: 'mobile-hscroll', cat: 'mobile', sev: 'high', title: `Page scrolls sideways on a phone (content ${p.mob.scrollWidth}px wide on a 375px screen)`, evidence: p.mob.overflow.slice(0, 4), page: u });
      if (p.mob.smallTaps.length >= 3) add({ id: 'mobile-tap-targets', cat: 'mobile', sev: 'low', title: `Small tap targets on phones (${p.mob.smallTaps.length} on ${new URL(u).pathname})`, detail: 'Buttons or links under 20px in one direction. Hard to hit with a thumb.', evidence: p.mob.smallTaps.slice(0, 5), page: u, dedupe: 'mobile-tap-targets' });
      if (p.mob.smallText >= 5) add({ id: 'mobile-small-text', cat: 'mobile', sev: 'low', title: `${p.mob.smallText} text blocks under 12px on a phone`, page: u });
    }

    // a11y
    for (const v of p.axe) add({ id: `axe-${v.id}`, cat: 'a11y', sev: v.impact === 'critical' ? 'high' : 'medium', title: `${v.help} (${v.nodes} element${v.nodes > 1 ? 's' : ''})`, evidence: [v.sample], page: u, dedupe: `axe-${v.id}` });

    // perf and errors
    if (p.perf.lcp > 4000) add({ id: 'slow-lcp', cat: 'perf', sev: p.perf.lcp > 6000 ? 'high' : 'medium', title: `Main content appears after ${(p.perf.lcp / 1000).toFixed(1)}s (desktop, local test)`, page: u });
    if (p.perf.cls > 0.25) add({ id: 'cls', cat: 'perf', sev: 'medium', title: `Layout jumps while loading (CLS ${p.perf.cls})`, page: u });
    if (p.jsBytes > 1.5e6) add({ id: 'heavy-js', cat: 'perf', sev: 'medium', title: `${Math.round(p.jsBytes / 1024)} KB of JavaScript (compressed)`, page: u, dedupe: 'heavy-js' });
    const heavy = p.images.filter((i) => i.bytes > 500 * 1024);
    const META_HDR = /is ignored when delivered via a <meta> element|may only be set via an HTTP header/i;
    if (p.errs.some((e) => META_HDR.test(e))) add({ id: 'meta-security-headers', cat: 'security', sev: 'low', title: 'Security headers set in <meta> tags do nothing', detail: 'frame-ancestors and X-Frame-Options only work as HTTP headers. The site is not protected from clickjacking the way the code suggests.', dedupe: 'meta-security-headers' });
    const realErrs = p.errs.filter((e) => !META_HDR.test(e) && !/User attempted to access non-existent route|favicon|chrome-extension|Download the React DevTools|third-party cookie|was preloaded using link preload|Failed to load resource: net::ERR_BLOCKED_BY_CLIENT/i.test(e));
    if (realErrs.length) add({ id: 'console-errors', cat: 'trust', sev: 'medium', title: 'JavaScript errors in the console', detail: `${realErrs.length} on ${new URL(u).pathname}`, evidence: realErrs.slice(0, 4), page: u, dedupe: 'console-errors' });
    if (p.mixed.length) add({ id: 'mixed-content', cat: 'security', sev: 'medium', title: `${p.mixed.length} resource(s) loaded over http on an https page`, evidence: p.mixed.slice(0, 3), page: u });
  }

  function siteLevel() {
    if (!pageData.length) return;
    // same raw title/description on every route = link previews wrong
    if (pageData.length >= 2) {
      const rawTitles = new Set(pageData.map((p) => p.rawTitle));
      const renderedTitles = new Set(pageData.map((p) => p.title));
      if (rawTitles.size === 1 && renderedTitles.size > 1) add({ id: 'spa-shared-meta', cat: 'seo', sev: 'high', title: 'Every page shares the same title and preview in the HTML', detail: `Your app sets per-page titles with JavaScript, but the HTML that Slack, LinkedIn, X and AI crawlers read always says "${trunc([...rawTitles][0], 70)}". Shared links to any page show the homepage preview.` });
      else if (renderedTitles.size === 1) add({ id: 'title-duplicate', cat: 'seo', sev: 'medium', title: `All ${pageData.length} scanned pages have the same title`, detail: [...renderedTitles][0] });
      const descs = pageData.map((p) => p.description).filter(Boolean);
      if (descs.length >= 2 && new Set(descs).size === 1 && renderedTitles.size > 1) add({ id: 'description-duplicate', cat: 'seo', sev: 'low', title: 'All scanned pages share one meta description' });
    }
    const hostNow = host(pageData[0].url);
    if (/\.(lovable\.app|bolt\.host|netlify\.app|vercel\.app|replit\.app|framer\.website|webflow\.io)$/.test(hostNow)) add({ id: 'builder-subdomain', cat: 'trust', sev: 'info', title: `Site runs on a builder subdomain (${hostNow})`, detail: 'Fine for testing. A custom domain is needed for trust, email deliverability and SEO.' });
    const deadApis = [...new Set(failed.filter((f) => /ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_REFUSED/.test(f.err) && !sameSite(f.url, pageData[0].url) && !/google-analytics|googletagmanager|doubleclick|facebook|hotjar|clarity|sentry|posthog|segment|mixpanel|fonts\./i.test(f.url)).map((f) => host(f.url)))];
    const deadSupa = deadApis.filter((h) => /supabase\.co$|firebaseio\.com$|convex\.cloud$|appwrite/.test(h));
    if (deadSupa.length) add({ id: 'backend-offline', cat: 'forms', sev: 'critical', title: `Your backend is offline (${showHost(deadSupa[0])} does not exist)`, detail: 'The site loads, but everything that saves or loads data fails: sign-ups, forms, content from the database. Usually a paused or deleted Supabase project. Restore it in the Supabase dashboard or reconnect the project.' });
    else if (deadApis.length) add({ id: 'api-unreachable', cat: 'forms', sev: 'high', title: `A service your site calls does not respond (${deadApis.slice(0, 2).join(', ')})`, detail: 'The domain does not resolve or refuses connections. Features that depend on it are broken.' });
    const fs = failed.filter((f) => sameSite(f.url, pageData[0].url));
    if (fs.length) add({ id: 'failed-requests', cat: 'trust', sev: 'high', title: `${fs.length} of your own files fail to load`, evidence: [...new Set(fs.map((f) => `${f.url} (${f.err})`))].slice(0, 5) });
  }

  async function renderStatus(url) {
    const page = await ctx.newPage();
    try {
      const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
      const info = await page.evaluate(() => ({ text: document.body?.innerText?.slice(0, 3000) ?? '', len: document.body?.innerText?.length ?? 0, title: document.title }));
      return { status: r?.status() ?? 0, notFound: NOT_FOUND_TEXT.test(info.text) && info.len < 2500, ...info };
    } catch (e) { return { status: 0, error: e.message }; } finally { await page.close(); }
  }

  async function checkInternalLinks() {
    const crawled = new Set(pageData.map((p) => normPath(p.url)));
    const perSeg = {};
    const todo = [...internalLinks.keys()].filter((k) => {
      if (crawled.has(k) || !robots.allowed(new URL(k).pathname)) return false;
      const seg = new URL(k).pathname.split('/').filter(Boolean).slice(0, -1).join('/') || '/';
      perSeg[seg] = (perSeg[seg] ?? 0) + 1;
      return perSeg[seg] <= 2;
    }).slice(0, opts.maxLinkRenders ?? 8);
    // crawled pages that themselves render a 404 view
    for (const p of pageData) if (NOT_FOUND_TEXT.test(p.text.slice(0, 2500)) && p.textLen < 2500) add({ id: 'link-broken-internal', cat: 'links', sev: 'high', title: `Internal page shows "not found": ${new URL(p.url).pathname}`, detail: `Linked from: ${[...(internalLinks.get(normPath(p.url)) || [])].slice(0, 3).join(', ') || 'sitemap'}` });
    for (const k of todo) {
      log(`link ${k}`);
      const r = await renderStatus(k);
      if (r.status >= 400 || r.notFound || r.status === 0) add({ id: 'link-broken-internal', cat: 'links', sev: 'high', title: `Broken internal link: ${new URL(k).pathname}`, detail: `${r.status ? 'HTTP ' + r.status : r.error ?? ''}${r.notFound ? ' shows a "page not found" screen' : ''}. Linked from: ${[...internalLinks.get(k)].slice(0, 3).join(', ')}` });
      await sleep(wait);
    }
  }

  async function checkExternalLinks() {
    const BOT_HOSTILE = /(^|\.)(facebook|instagram|linkedin|x|twitter|tiktok|medium|pinterest|reddit|threads)\.(com|net)$/i;
    const list = [...externalLinks.keys()].filter((u) => !SOCIAL_ROOTS.test(u) && !BOT_HOSTILE.test(host(u))).slice(0, opts.maxExternal ?? 20);
    for (const u of list) {
      let r = await politeFetch(u, { method: 'HEAD', timeout: 10000 }); meta.requests++;
      if (r.status === 405 || r.status === 0) { r = await politeFetch(u, { timeout: 10000 }); meta.requests++; }
      const fine = r.ok || [401, 403, 429, 999].includes(r.status) || (r.status >= 300 && r.status < 400);
      if (!fine) add({ id: 'link-broken-external', cat: 'links', sev: 'medium', title: `Broken outgoing link: ${trunc(u, 90)}`, detail: `${r.status || r.error}. On: ${[...externalLinks.get(u)].slice(0, 2).join(', ')}` });
      await sleep(400);
    }
  }

  async function checkFavicon() {
    const declared = pageData[0]?.favicon;
    const favUrl = declared ? new URL(declared, pageData[0].url).href : finalOrigin + '/favicon.ico';
    const r = await scopedFetch(favUrl, { headers: { 'user-agent': UA } }, scope).catch(() => null); meta.requests++;
    if (!r || !r.ok) { add({ id: 'favicon-missing', cat: 'trust', sev: 'low', title: 'No favicon', detail: `${favUrl} returns ${r?.status ?? 'error'}. Browser tabs and bookmarks show a blank icon.` }); return; }
    const buf = Buffer.from(await r.arrayBuffer());
    const sha = createHash('sha1').update(buf).digest('hex');
    if (DEFAULT_FAVICON_SHA1[sha]) add({ id: 'default-favicon', cat: 'trust', sev: 'medium', title: `Favicon is the builder default (${DEFAULT_FAVICON_SHA1[sha]})`, detail: `${favUrl}. Visitors see the builder logo in the browser tab, not yours.` });
  }

  async function checkSoft404() {
    const probe = finalOrigin + '/qa-check-' + Math.random().toString(36).slice(2, 8);
    const r = await renderStatus(probe); meta.requests++;
    const homeLen = pageData[0]?.textLen ?? 0;
    if (r.status === 200 && !r.notFound && homeLen && Math.abs(r.len - homeLen) < homeLen * 0.2) add({ id: 'soft-404-home', cat: 'seo', sev: 'medium', title: 'Unknown URLs show the homepage instead of a 404', detail: 'Mistyped links look fine to users but Google sees endless duplicate pages.' });
    else if (r.status === 200 && r.notFound) add({ id: 'soft-404', cat: 'seo', sev: 'low', title: 'Your 404 page returns status 200', detail: 'Typical for single page apps. Google may index error pages as real ones. Fix with a server rule or SSR.' });
    else if (r.status === 200 && !r.notFound) add({ id: 'no-404-page', cat: 'links', sev: 'low', title: 'No real "page not found" screen for unknown URLs', detail: `Visited ${probe}, got status 200 and no not-found message.` });
    await sleep(wait);
  }

  // Forms: fill with test data, intercept every outgoing write so nothing is sent, observe what the site does.
  // Forms. Third-party sites: PASSIVE ONLY (markup, endpoint health without writing, static code analysis).
  // Real submit (still intercepted) is allowed only on our own local fixture sites (localhost / 127.0.0.1).
  async function checkForms() {
    const local = isLocalHost(finalOrigin);
    const active = local && opts.activeForms !== false;
    const seenForms = new Set();
    let tested = 0;
    let authSkipped = 0;
    const endpoints = new Map();
    for (const p of pageData) {
      for (const f of p.forms) {
        if (f.auth) { authSkipped++; continue; }
        if (f.search) continue;
        const key = `${f.label}|${f.fields}|${f.action}`;
        if (seenForms.has(key)) continue;
        seenForms.add(key);
        const name = f.label || `form ${f.idx + 1}`;
        if (/^mailto:/i.test(f.action)) { add({ id: 'form-mailto', cat: 'forms', sev: 'medium', title: `Form "${name}" opens the visitor's email app instead of sending`, detail: 'Most visitors on phones and web mail abandon here.', page: p.url }); continue; }
        if (!f.hasSubmit) add({ id: 'form-no-submit', cat: 'forms', sev: 'info', title: `Form "${name}" has no standard submit button`, detail: 'It may send through a click handler, which is fine. If not, pressing Enter is the only way to send it.', page: p.url });
        if (/^https?:/i.test(f.action) && !sameSite(f.action, p.url)) endpoints.set(f.action, { name, page: p.url });
        if (!active || tested >= (local ? 12 : 4)) continue;
        tested++;
        const res = await testForm(p.url, f.idx, f);
        reportActive(res, name, p.url);
        await sleep(wait);
      }
    }
    // endpoint health without sending data: DNS + one GET (never POST)
    for (const [ep, info] of endpoints) {
      const h = host(ep);
      try { await dnsp.lookup(h); } catch { add({ id: 'form-dead-backend', cat: 'forms', sev: 'critical', title: `Form "${info.name}" posts to a domain that does not exist (${h})`, detail: 'Every submission fails.', page: info.page }); continue; }
      const r = await politeFetch(ep, { timeout: 10000 }); meta.requests++;
      if (r.status === 404 || r.status === 410 || r.status >= 500 || r.status === 0) add({ id: 'form-endpoint-down', cat: 'forms', sev: 'high', title: `Form "${info.name}" posts to an endpoint that answers ${r.status || r.error}`, detail: `${ep}. Checked with a read-only request, nothing was submitted.`, page: info.page });
    }
    // dead backend + forms on the page = forms cannot save anything
    if (deadHosts.size && pageData.some((p) => p.forms.some((f) => !f.auth && !f.search))) add({ id: 'form-dead-backend', cat: 'forms', sev: 'critical', title: 'Your forms save to a backend that no longer exists', detail: `${[...deadHosts].map(showHost).join(', ')} does not resolve. Found without submitting anything.`, dedupe: 'form-dead-backend-site' });
    // static analysis: success messages in code with no network call nearby = form likely fakes success
    staticFormAnalysis();
    const formlessPages = pageData.filter((p) => p.formless > 0);
    if (formlessPages.length) add({ id: 'form-unwrapped', cat: 'forms', sev: 'info', title: 'Input fields outside a <form>', detail: `On ${formlessPages.map((p) => new URL(p.url).pathname).join(', ')}. Check by hand that submitting them works.` });
    if (authSkipped) add({ id: 'form-auth-skipped', cat: 'forms', sev: 'info', title: 'Login or sign-up forms are not checked', detail: 'We never fill or submit forms with a password field. Test sign-up and password reset yourself.' });
    if (!active && seenForms.size) add({ id: 'form-passive', cat: 'forms', sev: 'info', title: `${seenForms.size} form(s) checked passively, nothing was submitted`, detail: 'We read the form markup and your site code and checked that the backend answers. To test real delivery to your inbox, verify you own the domain.' });
  }

  function staticFormAnalysis() {
    const code = [...scriptBodies.entries()].filter(([u]) => sameSite(u, finalOrigin)).map(([, b]) => b).join('\n;\n');
    if (!code) return;
    const SUCC = /["'`]([^"'`\n]{0,60}?\b(thank you|thanks|message (has been |was )?sent|we'?ll (be in touch|get back|reply|contact you|confirm)|request received|received your|successfully (sent|submitted)|you'?re on the (list|waitlist)|enquiry is in|booking (is )?confirmed|subscribed)\b[^"'`\n]{0,80})["'`]/gi;
    const NET = /fetch\(|\.insert\(|\.upsert\(|functions\.invoke|\.rpc\(|axios|XMLHttpRequest|emailjs|formspree|web3forms|getform|formsubmit|\.post\(|sendBeacon|mutateAsync|\.mutate\(|\/api\/|supabase\.from|\.from\(["'`][a-z_]+["'`]\)/i;
    const SIM = /new Promise\(\s*\(?\w*\)?\s*=>\s*setTimeout\(\w+,\s*\d{3,4}\)\)/;
    const WRITE = /\.insert\(|\.upsert\(|functions\.invoke|\.rpc\(|method:\s*["'`](POST|PUT|PATCH)|emailjs|formspree|web3forms|getform|formsubmit|basin|axios\.post|\.post\(|sendBeacon|XMLHttpRequest|mutateAsync|hsforms|mailchimp|convertkit|resend|httpsCallable|addDoc\(|setDoc\(|\.from\(["'`][a-z_]+["'`]\)/i;
    const canWrite = WRITE.test(code);
    const succ = [];
    const seen = new Set();
    let simulated = false;
    for (const m of code.matchAll(SUCC)) {
      const lit = m[1].trim();
      if (seen.has(lit.toLowerCase()) || lit.length > 140) continue;
      const win = code.slice(Math.max(0, m.index - 2500), m.index + 600);
      if (!/preventDefault|onSubmit|handleSubmit/i.test(win)) continue;
      seen.add(lit.toLowerCase());
      succ.push(lit);
      if (SIM.test(win) && !NET.test(win)) simulated = true;
    }
    if (!succ.length || canWrite) return; // if the code can send data anywhere, we cannot tell passively: stay silent
    add({ id: 'form-fake-success-static', cat: 'forms', sev: 'high', title: 'Your form shows "sent" but the site has no code that sends data anywhere', detail: `After submit the site shows ${succ.slice(0, 3).map((l) => `"${trunc(l, 60)}"`).join(', ')}, but the site code contains no database write, API call or form service${simulated ? ' and simulates sending with a delay (setTimeout)' : ''}. Every enquiry is lost. Found by reading the code, nothing was submitted.` });
  }

  function reportActive(res, name, pageUrl) {
    if (res.result === 'fake-success') add({ id: 'form-fake-success', cat: 'forms', sev: 'critical', title: `Form "${name}" shows a success message but sends nothing`, detail: `After submit the page said "${trunc(res.message, 80)}" and made no network request.`, page: pageUrl });
    else if (res.result === 'dead') add({ id: 'form-dead', cat: 'forms', sev: 'high', title: `Form "${name}" does nothing on submit`, detail: 'No request, no message, no navigation after a valid submit.', page: pageUrl });
    else if (res.result === 'dead-backend') add({ id: 'form-dead-backend', cat: 'forms', sev: 'critical', title: `Form "${name}" sends to a backend that no longer exists (${res.endpoint})`, page: pageUrl });
    else if (res.result === 'sent') add({ id: 'form-ok', cat: 'forms', sev: 'pass', title: `Form "${name}" is connected (${res.endpoint})`, page: pageUrl, dedupe: `form-ok|${name}|${res.endpoint}` });
    else if (res.result === 'invalid') add({ id: 'form-untested', cat: 'forms', sev: 'info', title: `Form "${name}" could not be auto-filled`, detail: res.message, page: pageUrl });
  }

  async function testForm(url, index, info) {
    if (!isLocalHost(url)) throw new Error('Active form tests are only allowed on local fixture sites');
    const page = await ctx.newPage();
    const writes = [];
    let armed = false;
    await page.route('**/*', (route) => {
      const req = route.request();
      const isWrite = req.method() !== 'GET' && req.method() !== 'HEAD' && req.method() !== 'OPTIONS';
      const carriesTest = /qa-test|QA%20Test|QA\+Test/i.test(req.url());
      if (armed && (isWrite || carriesTest || (req.isNavigationRequest() && req.frame() === page.mainFrame() && req.url() !== url))) {
        writes.push({ method: req.method(), url: req.url(), nav: req.isNavigationRequest() });
        // our own local fixture backend may receive the test submission, so delivery can be verified end to end
        if (isLocalHost(req.url()) && !req.isNavigationRequest()) return route.continue();
        return route.abort('blockedbyclient');
      }
      return route.continue();
    });
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(600);
      const before = await page.evaluate(() => document.body.innerText);
      const filled = await page.evaluate(fillForm, index);
      if (filled.action && /^mailto:/i.test(filled.action)) return { result: 'mailto' };
      armed = true;
      const clicked = await page.evaluate(submitForm, index);
      await page.waitForTimeout(3000);
      const after = await page.evaluate(() => document.body.innerText).catch(() => '');
      const added = diffText(before, after);
      if (writes.length) { const eh = host(writes[0].url); return { result: deadHosts.has(eh) ? 'dead-backend' : 'sent', endpoint: eh || writes[0].url }; }
      const validity = await page.evaluate((i) => { const f = document.querySelectorAll('form')[i]; return f ? { valid: f.checkValidity(), msg: [...f.querySelectorAll(':invalid')].map((x) => x.name || x.type).join(',') } : { valid: true }; }, index).catch(() => ({ valid: true }));
      if (!validity.valid) return { result: 'invalid', message: `Fields still invalid after fill: ${validity.msg}` };
      const invalidMarks = await page.evaluate((i) => { const f = document.querySelectorAll('form')[i]; return f ? f.querySelectorAll('[aria-invalid="true"],[data-invalid],[data-error="true"]').length : 0; }, index).catch(() => 0);
      if (invalidMarks || /required|invalid|please (enter|fill|provide|choose|select|pick|add|tell|check|agree|accept|complete)|must (be|have|contain)|is not valid|can'?t be (empty|blank)/i.test(added)) return { result: 'invalid', message: trunc(added || `${invalidMarks} fields marked invalid`, 120) };
      if (filled.combos) return { result: 'invalid', message: 'Form has custom dropdowns we do not fill automatically' };
      if (SUCCESS_TEXT.test(added)) return { result: 'fake-success', message: added };
      if (!clicked) return { result: 'invalid', message: 'No submit button found' };
      return { result: 'dead' };
    } catch (e) {
      return { result: 'invalid', message: trunc(e.message, 120) };
    } finally { await page.close(); }
  }

  async function checkSecrets() {
    const supaProjects = new Set();
    const found = new Map();
    for (const [src, body] of scriptBodies) {
      if (!sameSite(src, finalOrigin) && !/supabase|firebase/i.test(body.slice(0, 2e5)) && !/lovable|vercel|netlify/i.test(src)) continue;
      for (const pat of SECRET_PATTERNS) {
        for (const m of body.matchAll(pat.re)) {
          const k = pat.id + m[0];
          if (found.has(k)) continue;
          let sev = pat.sev;
          if (pat.id === 'google-key' && /generativelanguage\.googleapis\.com|gemini/i.test(body)) sev = 'high';
          found.set(k, { pat, sev, src, value: m[0] });
        }
      }
      for (const m of body.matchAll(JWT_RE)) {
        const p = decodeJwt(m[0]);
        if (!p) continue;
        if (p.role === 'service_role') found.set('sr' + m[0], { pat: { id: 'supabase-service-role', label: 'Supabase service_role key (full database access, bypasses all security rules)' }, sev: 'critical', src, value: m[0] });
        else if (p.role === 'anon' && p.iss === 'supabase') supaProjects.add(p.ref || 'unknown');
      }
      for (const m of body.matchAll(SUPABASE_URL_RE)) supaProjects.add(m[1]);
      if (/sb_secret_[A-Za-z0-9_-]{20,}/.test(body)) found.set('sbsecret' + src, { pat: { id: 'supabase-secret', label: 'Supabase secret key (sb_secret_)' }, sev: 'critical', src, value: body.match(/sb_secret_[A-Za-z0-9_-]{20,}/)[0] });
      const smUrl = body.slice(-300).match(/\/\/# sourceMappingURL=([^\s]+\.map)/);
      if (smUrl && sameSite(src, finalOrigin) && !found.has('map')) {
        const mu = new URL(smUrl[1], src).href;
        const r = await politeFetch(mu, { method: 'HEAD', timeout: 8000 }); meta.requests++;
        if (r.status === 200) found.set('map', { pat: { id: 'source-maps', label: 'Source maps are public: anyone can read your original source code' }, sev: 'low', src: mu, value: '' });
      }
    }
    for (const { pat, sev, src, value } of found.values()) {
      add({ id: `secret-${pat.id}`, cat: 'security', sev, title: pat.label, detail: value ? `Value ${mask(value)} in ${trunc(src, 100)}` : trunc(src, 120), dedupe: `secret-${pat.id}-${value.slice(0, 12)}` });
    }
    for (const ref of supaProjects) {
      const h = `${ref}.supabase.co`;
      try { await dnsp.lookup(h); } catch { deadHosts.add(h); }
    }
    if (deadHosts.size && !col.findings.some((f) => f.id === 'backend-offline')) add({ id: 'backend-offline', cat: 'forms', sev: 'critical', title: `Your backend is offline (${showHost([...deadHosts][0])} does not exist)`, detail: 'The site loads, but everything that saves or loads data fails: sign-ups, forms, content from the database. Supabase pauses free projects after 7 days of low activity (supabase.com/docs/guides/platform/free-project-pausing), or the project was deleted. Restore it in the Supabase dashboard.' });
    if (supaProjects.size && !deadHosts.size) add({ id: 'supabase-detected', cat: 'security', sev: 'info', title: `Site talks to Supabase (${[...supaProjects].slice(0, 2).map((r) => showHost(r + '.supabase.co')).join(', ')}) with a public anon key`, detail: 'This is normal. Your data is safe only if Row Level Security is on for every table. We do not test your database without ownership verification. Run Lovable Security Scan or verify ownership for the deep check.' });
  }
}

export function isLocalHost(u) { try { const h = new URL(u).hostname; return h === 'localhost' || h === '127.0.0.1' || h === '[::1]'; } catch { return false; } }

// Pages where launch problems hurt most come first: forms, sign-up, pricing.
const PRIORITY = [[/contact|kontakt|get-in-touch|enquir|inquir/i, 10], [/book|order|quote|reserv|appointment|visit|demo|waitlist|apply/i, 9], [/sign-?up|register|get-started|start|join|trial/i, 8], [/pricing|plans/i, 7], [/about|team/i, 4], [/privacy|terms|policy|policies|legal|cookie|imprint/i, -5]];
function pagePriority(u) {
  let p = 0;
  try { const path = new URL(u).pathname; for (const [re, w] of PRIORITY) if (re.test(path)) p = Math.max(p, w) || (w < 0 ? w : p); p -= path.split('/').filter(Boolean).length; } catch {}
  return p;
}

// ---------- in-browser extractors ----------
function extractDom() {
  const q = (s) => document.querySelector(s);
  const metaC = (sel) => q(sel)?.getAttribute('content')?.trim() || '';
  const og = {}; document.querySelectorAll('meta[property^="og:"]').forEach((m) => { og[m.getAttribute('property')] = m.getAttribute('content'); });
  const twitter = {}; document.querySelectorAll('meta[name^="twitter:"]').forEach((m) => { twitter[m.getAttribute('name')] = m.getAttribute('content'); });
  const text = document.body?.innerText || '';
  const links = [...document.querySelectorAll('a')].map((a) => ({ href: a.getAttribute('href') === null ? null : a.href, rawHref: a.getAttribute('href'), text: (a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 60), internal: a.href ? new URL(a.href, location.href).host.replace(/^www\./, '') === location.host.replace(/^www\./, '') && /^https?:/.test(a.href) : false }));
  const hashLinkEls = [...document.querySelectorAll('a')].filter((a) => { const h = a.getAttribute('href'); return (h === '#' || h === '' || h === 'javascript:void(0)' || h === null) && !a.getAttribute('role') && !a.getAttribute('aria-controls') && !a.onclick && a.offsetParent !== null; });
  const images = [...document.querySelectorAll('img')].map((i) => { const r = i.getBoundingClientRect(); const e = performance.getEntriesByName(i.currentSrc || i.src)[0]; return { src: i.currentSrc || i.src, alt: i.getAttribute('alt'), broken: i.complete && i.naturalWidth === 0 && !!i.getAttribute('src') && i.loading !== 'lazy', visible: r.width > 2 && r.height > 2, bytes: e?.encodedBodySize || 0 }; });
  const forms = [...document.querySelectorAll('form')].map((f, idx) => { const sb = f.querySelector('button[type=submit],input[type=submit]') || [...f.querySelectorAll('button')].pop(); return { idx, hasSubmit: !!f.querySelector('button:not([type=button]):not([type=reset]),input[type=submit],input[type=image]'), action: f.getAttribute('action') ? new URL(f.getAttribute('action'), location.href).href : '', fields: f.querySelectorAll('input:not([type=hidden]),textarea,select').length, auth: !!f.querySelector('input[type=password]'), search: !!f.querySelector('input[type=search]') || /search/i.test(f.getAttribute('role') || ''), label: (sb?.innerText || sb?.value || f.getAttribute('aria-label') || f.querySelector('h1,h2,h3,label')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40) }; }).filter((f) => f.fields > 0);
  const formless = [...document.querySelectorAll('input[type=email],input[type=tel],textarea')].filter((i) => !i.closest('form') && i.offsetParent !== null).length;
  // testimonials: a section whose heading matches, collect card names, avatars, stars
  const testimonials = [];
  const headRe = /testimonial|what (our )?(customers|clients|users|people|students|members|parents|patients) (say|are saying)|loved by|hear from|reviews|success stories|why (people|customers) love/i;
  document.querySelectorAll('section, div[class*="testimonial" i], [id*="testimonial" i]').forEach((s) => {
    const h = s.querySelector('h1,h2,h3');
    if (!(h && headRe.test(h.innerText)) && !/testimonial/i.test((s.className || '') + ' ' + (s.id || ''))) return;
    if (testimonials.some((t) => t.el.contains(s) || s.contains(t.el))) return;
    const names = [...s.querySelectorAll('h3,h4,h5,strong,b,p,span,cite,div')].filter((e) => e.children.length === 0).map((e) => e.innerText.trim()).filter((t) => /^[A-Z][a-z]+(?: [A-Z]\.?)?(?: [A-Z][a-z]+)?$/.test(t) && t.split(' ').length <= 3 && t.length < 30);
    const avatars = [...s.querySelectorAll('img')].map((i) => i.currentSrc || i.src);
    const svgStars = s.querySelectorAll('svg[class*="star" i], svg.lucide-star, [class*="star" i] svg').length;
    const cards = Math.max(1, Math.min(names.length, avatars.length || names.length));
    testimonials.push({ el: s, names: [...new Set(names)].slice(0, 12), avatars: avatars.slice(0, 12), text: s.innerText.slice(0, 3000), cards, allFiveStars: svgStars >= cards * 5 && cards >= 3, hasSourceLink: !!s.querySelector('a[href*="google.com/maps"],a[href*="trustpilot"],a[href*="g2.com"],a[href*="capterra"],a[href*="yelp"],a[href*="producthunt"],a[href*="x.com"],a[href*="twitter.com"],a[href*="linkedin.com"]') });
  });
  // big-brand logos in a "trusted by" area
  const bigRe = /\b(google|microsoft|amazon|apple|meta|facebook|netflix|airbnb|stripe|shopify|spotify|uber|slack|notion|salesforce|ibm|oracle|adobe|nike|tesla|openai)\b/i;
  const trust = [...document.querySelectorAll('section,div')].find((s) => /trusted by|used by|loved by teams|our (clients|partners)|as seen (in|on)|companies (that )?trust/i.test((s.querySelector('h2,h3,p,span')?.innerText || '').slice(0, 120)) && s.querySelectorAll('img,svg').length >= 3 && s.innerText.length < 600);
  const bigBrandLogos = trust ? [...new Set([...trust.querySelectorAll('img')].map((i) => ((i.alt || '') + ' ' + (i.src.split('/').pop() || '')).match(bigRe)?.[0]?.toLowerCase()).concat((trust.innerText.match(new RegExp(bigRe.source, 'gi')) || []).map((x) => x.toLowerCase())).filter(Boolean))] : [];
  const badgeEl = document.querySelector('#lovable-badge, a[href*="lovable.dev"][class*="badge" i], a[href*="bolt.new"], a[href*="framer.com"][class*="badge" i], a.w-webflow-badge, #__framer-badge-container');
  const badge = badgeEl && badgeEl.getBoundingClientRect().width > 0 ? (badgeEl.innerText || badgeEl.getAttribute('href') || 'builder').trim().slice(0, 40) : '';
  const mixed = location.protocol === 'https:' ? [...document.querySelectorAll('img[src^="http:"],script[src^="http:"],link[href^="http:"][rel=stylesheet],iframe[src^="http:"]')].map((e) => e.src || e.href) : [];
  return {
    title: document.title.trim(), description: metaC('meta[name="description"]'), og, twitter,
    canonical: q('link[rel="canonical"]')?.href || '', robotsMeta: metaC('meta[name="robots"]'), lang: document.documentElement.lang,
    viewport: metaC('meta[name="viewport"]'), author: metaC('meta[name="author"]'),
    favicon: q('link[rel~="icon"]')?.getAttribute('href') || '',
    h1s: [...document.querySelectorAll('h1')].map((h) => h.innerText.trim()).filter(Boolean),
    text: text.slice(0, 60000), textLen: text.length, links, hashLinks: hashLinkEls.length, hashLinkTexts: hashLinkEls.map((a) => (a.innerText || a.getAttribute('aria-label') || '?').trim().slice(0, 30)),
    images, forms, formless, testimonials: testimonials.map(({ el, ...t }) => t), bigBrandLogos, badge, mixed,
  };
}

function extractMobile() {
  const vw = window.innerWidth;
  const sw = document.documentElement.scrollWidth;
  const overflow = [];
  if (sw > vw + 2) {
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 2 && r.width > 0 && getComputedStyle(el).position !== 'fixed') {
        overflow.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''} (${Math.round(r.right)}px)`);
        if (overflow.length > 6) break;
      }
    }
  }
  const smallTaps = [...document.querySelectorAll('a[href],button,input[type=checkbox],input[type=radio]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.width < 20 || r.height < 20) && getComputedStyle(e).display !== 'inline' && !e.closest('p,li > p'); }).map((e) => `${(e.innerText || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 25)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
  let smallText = 0;
  for (const el of document.querySelectorAll('p,span,a,li,td')) { if (el.children.length === 0 && el.innerText?.trim().length > 15 && parseFloat(getComputedStyle(el).fontSize) < 12) smallText++; }
  return { hScroll: sw > vw + 2, scrollWidth: sw, overflow, smallTaps, smallText };
}

function fillForm(index) {
  const f = document.querySelectorAll('form')[index];
  if (!f) return {};
  const setVal = (el, v) => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  for (const el of f.querySelectorAll('input,textarea,select')) {
    const t = (el.type || '').toLowerCase();
    const n = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '') + ' ' + (el.getAttribute('aria-label') || '')).toLowerCase();
    if (['hidden', 'submit', 'button', 'file', 'image', 'reset'].includes(t)) continue;
    if (el.tagName === 'SELECT') { if (el.options.length > 1) { el.selectedIndex = 1; el.dispatchEvent(new Event('change', { bubbles: true })); } continue; }
    if (t === 'checkbox' || t === 'radio') { if (!el.checked) el.click(); continue; }
    let v = 'QA Test';
    if (t === 'email' || /mail/.test(n)) v = 'qa-test@example.com';
    else if (t === 'tel' || /phone|tel/.test(n)) v = '+10000000000';
    else if (t === 'number') v = '1';
    else if (t === 'url' || /website|url/.test(n)) v = 'https://example.com';
    else if (t === 'date') v = '2027-01-15';
    else if (el.tagName === 'TEXTAREA') v = 'QA Test message, automated check, please ignore.';
    else if (/name/.test(n)) v = 'QA Test';
    setVal(el, v);
  }
  // Radix/shadcn components: radio groups pick the first option, consent-like checkboxes get ticked
  for (const g of f.querySelectorAll('[role=radiogroup]')) { const r = g.querySelector('[role=radio]'); if (r && r.getAttribute('aria-checked') !== 'true') r.click(); }
  for (const c of f.querySelectorAll('button[role=checkbox]')) { const lbl = (c.closest('label')?.innerText || document.querySelector(`label[for="${CSS.escape(c.id)}"]`)?.innerText || '').toLowerCase(); if (c.getAttribute('aria-required') === 'true' || /agree|consent|terms|privacy|accept/.test(lbl)) { if (c.getAttribute('aria-checked') !== 'true') c.click(); } }
  const combos = [...f.querySelectorAll('[role=combobox]')].filter((c) => /select|choose|pick/i.test(c.innerText || '') || !c.innerText.trim()).length;
  return { action: f.getAttribute('action') || '', combos };
}

function submitForm(index) {
  const f = document.querySelectorAll('form')[index];
  if (!f) return false;
  const btn = f.querySelector('button[type=submit],input[type=submit]') || [...f.querySelectorAll('button')].pop();
  if (btn) { btn.click(); return true; }
  try { f.requestSubmit(); return true; } catch { return false; }
}

function diffText(before, after) {
  const b = new Set(before.split('\n').map((s) => s.trim()));
  return after.split('\n').map((s) => s.trim()).filter((s) => s && !b.has(s)).join(' | ').slice(0, 300);
}

function contextAround(text, i, len) { return text.slice(Math.max(0, i - 40), i + len + 60).replace(/\s+/g, ' ').trim(); }

function visibleTextFromHtml(html) {
  return htmlToText(html);
}
