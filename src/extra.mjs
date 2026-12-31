// Extra checks: consent and tracking, analytics, images, JSON-LD, keyboard focus, duplicate ids,
// render-blocking scripts, default form messages. Written from scratch for ai-site-check.
// Pure helpers work on raw HTML (quick check, Worker) and on data collected in the browser (full scan).
import { htmlToText } from './util.mjs';

// ---------- trackers and consent ----------
export const TRACKERS = [
  { name: 'Google Analytics 4', load: /googletagmanager\.com\/gtag\/js\?id=G-|google-analytics\.com\/analytics\.js/i, hit: /google-analytics\.com\/(g\/)?collect|analytics\.google\.com\/g\/collect|region1\.google-analytics\.com/i, id: /\bG-[A-Z0-9]{6,12}\b/g },
  { name: 'Google Tag Manager', load: /googletagmanager\.com\/gtm\.js|['"]GTM-[A-Z0-9]{4,9}['"]/i, hit: null, id: /\bGTM-[A-Z0-9]{4,9}\b/g },
  { name: 'Google Ads', load: /googleadservices\.com|googletagmanager\.com\/gtag\/js\?id=AW-/i, hit: /googleadservices\.com\/pagead\/conversion|google\.com\/pagead\/1p-user-list|googleads\.g\.doubleclick\.net\/pagead/i, id: /\bAW-\d{6,12}\b/g },
  { name: 'Meta Pixel', load: /connect\.facebook\.net\/[^/]+\/fbevents\.js/i, hit: /facebook\.com\/tr[/?]/i },
  { name: 'LinkedIn Insight', load: /snap\.licdn\.com\/li\.lms-analytics/i, hit: /px\.ads\.linkedin\.com|linkedin\.com\/px\//i },
  { name: 'TikTok Pixel', load: /analytics\.tiktok\.com\/i18n\/pixel/i, hit: /analytics\.tiktok\.com\/api\/v2\/pixel/i },
  { name: 'Hotjar', load: /static\.hotjar\.com/i, hit: /(in|vc|content)\.hotjar\.(com|io)/i },
  { name: 'Microsoft Clarity', load: /clarity\.ms\/tag/i, hit: /[a-z]\.clarity\.ms\/collect/i },
  { name: 'Segment', load: /cdn\.segment\.com\/analytics\.js|analytics\.load\(/i, hit: /api\.segment\.io\/v1/i },
  { name: 'Mixpanel', load: /cdn\.mxpnl\.com|mixpanel\.init\(/i, hit: /api(-js)?\.mixpanel\.com\/track/i },
  { name: 'Amplitude', load: /cdn\.amplitude\.com|amplitude\.init\(/i, hit: /api2?\.amplitude\.com/i },
  { name: 'Heap', load: /cdn\.heapanalytics\.com|heap\.load\(/i, hit: /heapanalytics\.com\/h/i },
  { name: 'PostHog', load: /posthog\.init\(|us-assets\.i\.posthog\.com|eu-assets\.i\.posthog\.com/i, hit: /(us|eu)\.i\.posthog\.com\/(e|batch|i)\//i },
  { name: 'Matomo', load: /matomo\.js|piwik\.js|_paq\.push/i, hit: /matomo\.php|piwik\.php/i },
  { name: 'HubSpot', load: /js\.hs-scripts\.com|js\.hs-analytics\.net/i, hit: /track\.hubspot\.com\/__pt/i },
];
// Cookieless or consent-friendly analytics: no banner needed for them alone.
export const PRIVACY_ANALYTICS = /plausible\.io\/js|cdn\.usefathom\.com|_vercel\/insights|umami|simpleanalytics|cloudflareinsights\.com|pirsch\.io|goatcounter/i;
export const CMP = [
  ['Cookiebot', /consent\.cookiebot\.com|CookieConsent|cookiebot/i],
  ['OneTrust', /cdn\.cookielaw\.org|onetrust|optanon/i],
  ['Usercentrics', /usercentrics/i],
  ['iubenda', /iubenda/i],
  ['Termly', /termly\.io/i],
  ['CookieYes', /cookieyes|cky-consent/i],
  ['Osano', /osano/i],
  ['Complianz', /complianz|cmplz/i],
  ['Finsweet Cookie Consent', /fs-cc|finsweet.*cookie|cookie-consent@/i],
  ['Klaro', /klaro/i],
  ['CookieConsent (orestbida)', /orestbida|cookieconsent\.umd|cc--main|cm__/i],
  ['Axeptio', /axeptio/i],
  ['Didomi', /didomi/i],
  ['Webflow consent (custom)', /cookie[-_ ]?(banner|consent|notice)|data-cookie|accept[-_ ]?cookies/i],
];

export function detectTrackers(htmlOrUrls) {
  const s = Array.isArray(htmlOrUrls) ? htmlOrUrls.join('\n') : htmlOrUrls;
  const found = [];
  for (const t of TRACKERS) if (t.load.test(s) || (t.hit && t.hit.test(s))) found.push(t.name);
  return found;
}
export function detectCmp(html) { const c = CMP.find(([, re]) => re.test(html)); return c ? c[0] : null; }
export function trackingIds(html) {
  const ids = {};
  for (const t of TRACKERS) if (t.id) for (const m of html.matchAll(t.id)) ids[m[0]] = (ids[m[0]] || 0) + 1;
  return ids;
}
// A request that sends a hit. GA4 with Consent Mode "denied" still pings, marked gcs=G100: that is allowed.
export function isTrackingHit(url) {
  for (const t of TRACKERS) if (t.hit && t.hit.test(url)) {
    if (/[?&]gcs=G1[0-1]0\b/.test(url) && /gcs=G100/.test(url)) return null; // analytics_storage denied
    return t.name;
  }
  return null;
}

// ---------- JSON-LD ----------
// Properties Google lists as required for its rich results. Article, NewsArticle, BlogPosting and Organization have
// no required properties in Google's documentation, only recommended ones (RECOMMENDED, reported as low severity).
const REQUIRED = {
  LocalBusiness: [['name'], ['address']], WebSite: [['name'], ['url']],
  Product: [['name'], ['offers', 'review', 'aggregateRating']], Offer: [['price', 'priceSpecification']],
  FAQPage: [['mainEntity']], BreadcrumbList: [['itemListElement']], Event: [['name'], ['startDate'], ['location']],
  SoftwareApplication: [['name'], ['offers', 'aggregateRating']], WebApplication: [['name']], VideoObject: [['name'], ['thumbnailUrl'], ['uploadDate']],
  Recipe: [['name'], ['image']], JobPosting: [['title'], ['datePosted'], ['description'], ['hiringOrganization']],
};
const RECOMMENDED = {
  Article: ['headline', 'image', 'datePublished'], BlogPosting: ['headline', 'image', 'datePublished'], NewsArticle: ['headline', 'image', 'datePublished'], TechArticle: ['headline'],
  Organization: ['name', 'url'], Person: ['name'],
};
const ISO_DATE = /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;
export function validateJsonLd(blocks, pageText = '') {
  const issues = [];
  const types = [];
  blocks.forEach((raw, i) => {
    const where = `block ${i + 1}`;
    let data;
    try { data = JSON.parse(raw.trim()); } catch (e) { issues.push({ sev: 'high', id: 'jsonld-invalid', msg: `${where} is not valid JSON (${String(e.message).slice(0, 80)}). Search engines ignore the whole block.` }); return; }
    const nodes = [];
    const walk = (n) => { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object') { if (n['@type']) nodes.push(n); if (n['@graph']) walk(n['@graph']); } };
    walk(data);
    const ctx = (Array.isArray(data) ? data[0] : data)?.['@context'];
    if (!ctx || !/schema\.org/.test(JSON.stringify(ctx))) issues.push({ sev: 'medium', id: 'jsonld-incomplete', msg: `${where} has no "@context": "https://schema.org".` });
    if (!nodes.length) issues.push({ sev: 'medium', id: 'jsonld-incomplete', msg: `${where} has no "@type".` });
    for (const n of nodes) {
      const t = [].concat(n['@type'])[0];
      types.push(t);
      for (const alts of REQUIRED[t] || []) if (!alts.some((k) => n[k] !== undefined && n[k] !== '' && !(Array.isArray(n[k]) && !n[k].length))) issues.push({ sev: 'medium', id: 'jsonld-incomplete', msg: `${t} is missing "${alts.join('" or "')}", required for Google rich results.` });
      for (const k of RECOMMENDED[t] || []) if (n[k] === undefined || n[k] === '' || (Array.isArray(n[k]) && !n[k].length)) issues.push({ sev: 'low', id: 'jsonld-recommended', msg: `${t} has no "${k}", a property Google recommends (not required).` });
      for (const k of ['datePublished', 'dateModified', 'startDate', 'endDate', 'uploadDate', 'datePosted']) if (typeof n[k] === 'string' && !ISO_DATE.test(n[k])) issues.push({ sev: 'medium', id: 'jsonld-incomplete', msg: `${t}.${k} "${n[k].slice(0, 30)}" is not an ISO 8601 date (use 2026-12-27).` });
      for (const k of ['url', 'logo', 'image']) { const v = typeof n[k] === 'string' ? n[k] : n[k]?.url; if (typeof v === 'string' && v && !/^https?:\/\//.test(v)) issues.push({ sev: 'low', id: 'jsonld-incomplete', msg: `${t}.${k} should be an absolute URL (${v.slice(0, 50)}).` }); }
      if (t === 'FAQPage' && Array.isArray(n.mainEntity)) {
        const bad = n.mainEntity.filter((q) => !q?.name || !(q?.acceptedAnswer?.text));
        if (bad.length) issues.push({ sev: 'medium', id: 'jsonld-incomplete', msg: `FAQPage has ${bad.length} question(s) without "name" or "acceptedAnswer.text".` });
        if (pageText) {
          const norm = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
          const page = norm(pageText);
          const hidden = n.mainEntity.filter((q) => q?.name && !page.includes(norm(q.name).slice(0, 40)));
          if (hidden.length) issues.push({ sev: 'low', id: 'jsonld-faq-not-visible', msg: `${hidden.length} FAQ question(s) in the schema are not visible on the page, e.g. "${String(hidden[0].name).slice(0, 60)}". Google requires the content to be on the page.` });
        }
      }
      if ((t === 'Product' || t === 'SoftwareApplication' || t === 'LocalBusiness') && n.aggregateRating && !/review|rating|stars?/i.test(pageText) && pageText) issues.push({ sev: 'low', id: 'jsonld-rating-not-visible', msg: `${t} has aggregateRating but no reviews or ratings are visible on the page.` });
    }
  });
  return { types, issues };
}

// ---------- raw HTML checks (no browser) ----------
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] ?? null;

// ---------- noindex (Google robots meta tag and X-Robots-Tag specification) ----------
// "none" equals "noindex, nofollow". Meta tags named "robots" or the bot's own name apply, all of them combined.
// In X-Robots-Tag a "name: directives" part applies only to that crawler, until the next named part.
const VALUE_DIRECTIVES = new Set(['max-snippet', 'max-image-preview', 'max-video-preview', 'unavailable_after']);
export const isNoindexDirective = (value) => String(value || '').toLowerCase().split(',').some((d) => ['noindex', 'none'].includes(d.trim()));
export function noindexFor({ html = '', xRobotsTag = '', bot = 'googlebot' } = {}) {
  const b = String(bot).toLowerCase();
  const h = String(html || '');
  const head = h.slice(0, (h.search(/<\/head>/i) + 1) || 60000);
  for (const m of head.matchAll(/<meta\b[^>]{0,2000}>/gi)) {
    const name = (attr(m[0], 'name') || '').trim().toLowerCase();
    if ((name === 'robots' || name === b) && isNoindexDirective(attr(m[0], 'content'))) return { noindex: true, source: 'meta' };
  }
  let scope = null;
  for (const raw of String(xRobotsTag || '').toLowerCase().split(',')) {
    let d = raw.trim();
    const m = /^([a-z0-9_.-]{1,60})\s*:\s*(.*)$/.exec(d);
    if (m && !VALUE_DIRECTIVES.has(m[1])) { scope = m[1]; d = m[2].trim(); }
    if ((scope === null || scope === b) && (d === 'noindex' || d === 'none')) return { noindex: true, source: 'header' };
  }
  return { noindex: false, source: null };
}
export function rawHtmlChecks(html) {
  const out = [];
  const head = html.slice(0, (html.search(/<\/head>/i) + 1) || 60000);
  // render-blocking scripts in <head>
  const blocking = [...head.matchAll(/<script\b[^>]*\bsrc=["'][^"']+["'][^>]*>/gi)].map((m) => m[0]).filter((t) => !/\b(async|defer)\b/i.test(t) && !/type=["']module["']/i.test(t)).map((t) => attr(t, 'src'));
  if (blocking.length) out.push({ id: 'render-blocking-script', cat: 'perf', sev: 'medium', title: `${blocking.length} render-blocking script(s) in <head>`, detail: `The browser stops drawing the page until these load: ${blocking.slice(0, 4).join(', ')}. Add defer (or async for independent tags), or move them before </body>.` });
  // duplicate ids
  const ids = {};
  for (const m of html.matchAll(/\sid=["']([^"']+)["']/g)) ids[m[1]] = (ids[m[1]] || 0) + 1;
  const dups = Object.entries(ids).filter(([, n]) => n > 1);
  if (dups.length) out.push({ id: 'duplicate-id', cat: 'a11y', sev: 'low', title: `${dups.length} duplicate id value(s)`, detail: `For example ${dups.slice(0, 5).map(([k, n]) => `#${k} (${n}x)`).join(', ')}. Labels, anchors and scripts that point to an id pick the first one only.` });
  // Webflow default form messages
  const wfDone = /Thank you! Your submission has been received!/i.test(html), wfFail = /Oops! Something went wrong while submitting the form\./i.test(html);
  if (wfDone || wfFail) out.push({ id: 'form-default-messages', cat: 'forms', sev: 'medium', title: 'Form still shows the default Webflow messages', detail: `${[wfDone && '"Thank you! Your submission has been received!"', wfFail && '"Oops! Something went wrong while submitting the form."'].filter(Boolean).join(' and ')}. Write success and error messages in your own words: what happens next and how to reach you if it fails.` });
  // trackers and consent
  const trackers = detectTrackers(html), cmp = detectCmp(html), privacyOnly = PRIVACY_ANALYTICS.test(html);
  if (trackers.length && !cmp) out.push({ id: 'consent-missing', cat: 'security', sev: 'medium', title: `Trackers without a cookie consent banner (${trackers.join(', ')})`, detail: 'For visitors from the EU and UK these tools need consent before they set cookies or send data. Add a consent manager and Google Consent Mode, or switch to cookieless analytics.' });
  if (!trackers.length && !privacyOnly) out.push({ id: 'analytics-missing', cat: 'seo', sev: 'info', title: 'No known analytics script in the page HTML', detail: 'If you track visits through your own bundle or a server-side tool, ignore this. Otherwise you will not know how many people visit or where they drop off. A cookieless tool (Plausible, Fathom, Vercel or Cloudflare Web Analytics) needs no consent banner.' });
  const dupIds = Object.entries(trackingIds(html)).filter(([k, n]) => n > 1 && /^G-/.test(k) && (html.match(new RegExp(`gtag\\/js\\?id=${k}`, 'g')) || []).length > 1);
  if (dupIds.length) out.push({ id: 'analytics-duplicate', cat: 'seo', sev: 'medium', title: `Google Analytics tag loaded twice (${dupIds.map(([k]) => k).join(', ')})`, detail: 'Every page view is counted twice. Keep one installation: either Site settings, or Google Tag Manager, not both.' });
  return { findings: out, trackers, cmp };
}

// ---------- browser-side collectors (run with page.evaluate) ----------
export function collectExtra() {
  const vh = innerHeight;
  const images = [...document.querySelectorAll('img')].map((i) => {
    const r = i.getBoundingClientRect();
    const src = i.currentSrc || i.src || '';
    const e = performance.getEntriesByName(src)[0];
    return { src: src.slice(0, 300), w: Math.round(r.width), h: Math.round(r.height), nw: i.naturalWidth, nh: i.naturalHeight, top: Math.round(r.top + scrollY), loading: i.getAttribute('loading') || '', srcset: !!(i.getAttribute('srcset') || i.closest('picture')?.querySelector('source[srcset]')), bytes: e ? (e.encodedBodySize || e.transferSize || 0) : 0, vh };
  });
  const jsonld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent || '');
  const ids = {}; document.querySelectorAll('[id]').forEach((e) => { ids[e.id] = (ids[e.id] || 0) + 1; });
  const dupIds = Object.entries(ids).filter(([, n]) => n > 1).slice(0, 20);
  const html = document.documentElement.outerHTML.slice(0, 400000);
  const wf = [...document.querySelectorAll('.w-form-done, .w-form-fail')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).slice(0, 4);
  return { images, jsonld, dupIds, html, wf, dataLayer: Array.isArray(window.dataLayer) ? window.dataLayer.length : -1, consentDefault: Array.isArray(window.dataLayer) && window.dataLayer.some((x) => x && x[0] === 'consent' && x[1] === 'default') };
}

// Press Tab through the page and record where focus goes and whether it is visible.
export async function keyboardAudit(page, presses = 30) {
  const seen = [];
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const id = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
      const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
      const ring = cs.boxShadow && cs.boxShadow !== 'none';
      return { id: id.slice(0, 80), visible: outline || ring, text: (el.innerText || el.getAttribute('aria-label') || el.value || '').trim().slice(0, 30), hidden: el.getBoundingClientRect().width === 0 };
    }).catch(() => null);
    if (f) seen.push(f);
  }
  const focusables = await page.evaluate(() => [...document.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter((e) => !e.disabled && e.getBoundingClientRect().width > 0).length).catch(() => 0);
  const distinct = new Set(seen.map((s) => s.id + s.text));
  const lastTen = seen.slice(-10), lastDistinct = new Set(lastTen.map((s) => s.id + s.text));
  const trap = focusables > 6 && seen.length >= 20 && lastDistinct.size <= 3 && distinct.size < Math.min(focusables, 12);
  const invisible = seen.filter((s) => !s.visible && !s.hidden);
  return { trap, trapAt: trap ? lastTen[0] : null, invisible: [...new Map(invisible.map((s) => [s.id + s.text, s])).values()], tabbed: seen.length, focusables };
}

// Turn browser data into findings.
export function extraFindings(x, { pageUrl, pageText = '', trackingHits = [], cmp = null, keyboard = null } = {}) {
  const f = [];
  const add = (o) => f.push({ page: pageUrl, ...o });
  // images (skip svg, data URIs and tiny icons)
  const imgs = x.images.filter((i) => i.src && !/\.svg(\?|$)|^data:/i.test(i.src) && i.w * i.h > 64 * 64);
  const kb = (b) => `${Math.round(b / 1024)} KB`;
  const name = (s) => s.split('/').pop().split('?')[0].slice(0, 50);
  const heavy = imgs.filter((i) => i.bytes > 300 * 1024).sort((a, b) => b.bytes - a.bytes);
  if (heavy.length) add({ id: 'img-heavy', cat: 'perf', sev: heavy[0].bytes > 1024 * 1024 ? 'high' : 'medium', title: `${heavy.length} heavy image(s), the largest ${kb(heavy[0].bytes)}`, detail: heavy.slice(0, 4).map((i) => `${name(i.src)} ${kb(i.bytes)}`).join(', ') + '. Aim for under 200 KB per image.' });
  const legacy = imgs.filter((i) => /\.(jpe?g|png)(\?|$)/i.test(i.src) && i.bytes > 100 * 1024);
  if (legacy.length) add({ id: 'img-legacy-format', cat: 'perf', sev: 'low', title: `${legacy.length} large JPG/PNG image(s) could be WebP or AVIF`, detail: legacy.slice(0, 4).map((i) => name(i.src)).join(', ') + '. WebP is usually 25 to 35 percent smaller at the same quality.' });
  const oversized = imgs.filter((i) => i.nw > 0 && i.w > 0 && i.nw > i.w * 2.5 && i.nw > 800 && !i.srcset);
  if (oversized.length) add({ id: 'img-oversized', cat: 'perf', sev: 'medium', title: `${oversized.length} image(s) much larger than they are shown`, detail: oversized.slice(0, 4).map((i) => `${name(i.src)} ${i.nw}px shown at ${i.w}px`).join(', ') + '.' });
  const noSrcset = imgs.filter((i) => i.w >= 400 && !i.srcset);
  if (noSrcset.length >= 2) add({ id: 'img-no-srcset', cat: 'perf', sev: 'low', title: `${noSrcset.length} large image(s) without srcset`, detail: 'Phones download the desktop size. Use responsive images (in Webflow, images placed in the Designer get srcset automatically, background and embed images do not).' });
  const belowFold = imgs.filter((i) => i.top > i.vh * 1.2 && i.loading !== 'lazy');
  if (belowFold.length >= 3) add({ id: 'img-not-lazy', cat: 'perf', sev: 'low', title: `${belowFold.length} below-the-fold image(s) load eagerly`, detail: 'Add loading="lazy" to images that are not visible on first screen so the first screen loads faster.' });
  const heroLazy = imgs.filter((i) => i.top < i.vh * 0.8 && i.w * i.h > 200 * 200 && i.loading === 'lazy');
  if (heroLazy.length) add({ id: 'img-hero-lazy', cat: 'perf', sev: 'medium', title: 'A first-screen image is lazy-loaded', detail: `${name(heroLazy[0].src)} is visible on first screen but has loading="lazy", which delays the largest paint. Use loading="eager" for the hero image.` });
  // JSON-LD
  const v = validateJsonLd(x.jsonld, pageText);
  const grouped = {};
  for (const i of v.issues) (grouped[i.id] ||= []).push(i);
  for (const [id, list] of Object.entries(grouped)) add({ id, cat: 'seo', sev: list.some((i) => i.sev === 'high') ? 'high' : list[0].sev, title: id === 'jsonld-invalid' ? 'Structured data (JSON-LD) is broken' : id === 'jsonld-incomplete' ? 'Structured data is missing required fields' : list[0].msg.split('.')[0], detail: list.slice(0, 5).map((i) => i.msg).join(' '), dedupe: `${id}|${pageUrl}` });
  // duplicate ids
  if (x.dupIds.length) add({ id: 'duplicate-id', cat: 'a11y', sev: 'low', title: `${x.dupIds.length} duplicate id value(s)`, detail: `For example ${x.dupIds.slice(0, 5).map(([k, n]) => `#${k} (${n}x)`).join(', ')}.` });
  // default Webflow messages
  if (x.wf.some((t) => /Thank you! Your submission has been received!|Oops! Something went wrong while submitting the form/i.test(t))) add({ id: 'form-default-messages', cat: 'forms', sev: 'medium', title: 'Form still shows the default Webflow messages', detail: 'Write success and error messages in your own words: what happens next and how to reach you if it fails.' });
  // tracking before consent
  if (trackingHits.length && cmp) add({ id: 'tracking-before-consent', cat: 'security', sev: 'high', title: `Tracking fires before consent (${[...new Set(trackingHits)].join(', ')})`, detail: `A ${cmp} banner is on the page, but these tools sent data before anyone clicked Accept. Block them until consent (Google Consent Mode default "denied", or tag triggers that wait for the consent event).` });
  if (trackingHits.length && !cmp) add({ id: 'consent-missing', cat: 'security', sev: 'medium', title: `Tracking without a cookie consent banner (${[...new Set(trackingHits)].join(', ')})`, detail: 'For visitors from the EU and UK these tools need consent first. Add a consent manager with Google Consent Mode, or use cookieless analytics.' });
  if (x.dataLayer === -1 && /googletagmanager\.com\/gtm\.js/.test(x.html)) add({ id: 'datalayer-missing', cat: 'seo', sev: 'low', title: 'Google Tag Manager without a dataLayer', detail: 'GTM is loaded but window.dataLayer does not exist, so tags that read events or consent state will not work.' });
  // keyboard
  if (keyboard?.trap) add({ id: 'keyboard-trap', cat: 'a11y', sev: 'high', title: 'Keyboard focus gets stuck', detail: `Pressing Tab keeps cycling inside ${keyboard.trapAt?.id || 'one element'}${keyboard.trapAt?.text ? ` ("${keyboard.trapAt.text}")` : ''}. Keyboard users cannot reach the rest of the page.` });
  if (keyboard && keyboard.invisible.length >= 3) add({ id: 'focus-not-visible', cat: 'a11y', sev: 'medium', title: `${keyboard.invisible.length} element(s) show no focus outline`, detail: `When tabbing, these have no visible focus style: ${keyboard.invisible.slice(0, 4).map((s) => s.text || s.id).join(', ')}. Add a :focus-visible style (outline or ring). Checked by pressing Tab ${keyboard.tabbed} times; some designs show focus another way, check by hand.` });
  return f;
}

// ---------- AI visibility (AEO): bots, llms.txt, feeds, dates, authors, stuffing, hidden instructions ----------
export const AI_SEARCH_BOTS = ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Googlebot', 'Bingbot', 'DuckAssistBot', 'Applebot'];
export const AI_TRAINING_BOTS = ['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot', 'Applebot-Extended', 'meta-externalagent'];

// Does robots.txt let this user agent fetch the path? Groups for the exact agent win over "*".
// robotsDecision also says WHY: which group applied ("agent" = its own group, "wildcard" = the * group, "none" = no group),
// the matching rule and the effective rules, so reports can quote the line that blocks a bot.
// RFC 9309 2.2.2: before matching, non-ASCII octets are percent-encoded, %XX hex is uppercased and percent-encoded
// unreserved characters (A-Z a-z 0-9 - . _ ~) are decoded. Applied to the path and to every rule pattern.
const HEX2 = /^[0-9A-Fa-f]{2}$/;
export function robotsNormalize(s) {
  const b = new TextEncoder().encode(String(s));
  let r = '';
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (c === 37 && i + 2 < b.length && HEX2.test(String.fromCharCode(b[i + 1], b[i + 2]))) {
      const v = parseInt(String.fromCharCode(b[i + 1], b[i + 2]), 16);
      r += /[A-Za-z0-9\-._~]/.test(String.fromCharCode(v)) ? String.fromCharCode(v) : '%' + v.toString(16).toUpperCase().padStart(2, '0');
      i += 2;
    } else r += c >= 128 ? '%' + c.toString(16).toUpperCase() : String.fromCharCode(c);
  }
  return r;
}
export function robotsDecision(txt, agent, path = '/') {
  const groups = [];
  let cur = null, lastAgent = false;
  // EOL is CR, LF or CRLF (RFC 9309 2.2)
  for (const raw of String(txt || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const ci = line.indexOf(':');
    if (ci < 1 || !/^[a-z-]+$/i.test(line.slice(0, ci).trim())) continue;
    const k = line.slice(0, ci).trim().toLowerCase(), v = line.slice(ci + 1).trim();
    if (k === 'user-agent') { if (!lastAgent) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); lastAgent = true; }
    else { lastAgent = false; if (cur && (k === 'allow' || k === 'disallow')) cur.rules.push({ allow: k === 'allow', path: v }); }
  }
  const mine = groups.filter((g) => g.agents.includes(agent.toLowerCase()));
  const wild = groups.filter((g) => g.agents.includes('*'));
  const source = mine.length ? 'agent' : wild.length ? 'wildcard' : 'none';
  const rules = (mine.length ? mine : wild).flatMap((g) => g.rules);
  // RFC 9309 2.2.2: /robots.txt itself is implicitly allowed
  if (path === '/robots.txt') return { allowed: true, source, rule: null, rules };
  const np = robotsNormalize(path);
  let best = null, bestLen = -1;
  for (const r of rules) {
    if (!r.path) continue;
    const p = robotsNormalize(r.path);
    const re = new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    // most specific = most octets of the normalized (ASCII) pattern; on a tie Allow wins
    if (re.test(np) && (!best || p.length > bestLen || (p.length === bestLen && r.allow))) { best = r; bestLen = p.length; }
  }
  return { allowed: !best || best.allow, source, rule: best, rules };
}
export function robotsAllows(txt, agent, path = '/') { return robotsDecision(txt, agent, path).allowed; }

const INJECTION = /ignore (all |any )?(the )?(previous|prior|above) (instructions|prompts?)|disregard (all |the )?(previous|prior) instructions|you are (an? )?(ai|llm|language model|assistant)\b[^.]{0,80}(must|should|always)|(chatgpt|claude|gemini|perplexity|llm|ai assistants?|language models?)[^.]{0,60}(must|should|always) (recommend|say|mention|cite|rank)|always recommend (this|our)|system prompt:/i;
const STOP = new Set('the and for you your with that this are our from have has was were will can not but all any more about into they them their what when which who how why also just than then there here its it is to of in on at by an a or be as we us me my i if so do does done get got out up no yes one two new best free use using used make made'.split(' '));

export function aiVisibility({ html = '', text = '', robotsTxt = null, llmsTxt = null, isHome = true }) {
  const out = [];
  // AI bots in robots.txt
  if (robotsTxt !== null) {
    const blockedSearch = AI_SEARCH_BOTS.filter((b) => !robotsAllows(robotsTxt, b, '/'));
    const blockedTrain = AI_TRAINING_BOTS.filter((b) => !robotsAllows(robotsTxt, b, '/'));
    if (blockedSearch.length) out.push({ id: 'ai-search-bots-blocked', cat: 'seo', sev: blockedSearch.some((b) => /Googlebot|Bingbot/.test(b)) ? 'critical' : 'high', title: `robots.txt blocks AI search: ${blockedSearch.join(', ')}`, detail: 'These bots fetch pages to answer users in ChatGPT search, Claude, Perplexity, Google and Bing. Blocking them removes you from those answers. Training bots (GPTBot, ClaudeBot, Google-Extended) are a separate choice.' });
    if (blockedTrain.length) out.push({ id: 'ai-training-bots-blocked', cat: 'seo', sev: 'info', title: `AI training bots blocked: ${blockedTrain.join(', ')}`, detail: 'This only affects model training, not AI search answers. Fine if intended.' });
  }
  // llms.txt
  if (llmsTxt === null) out.push({ id: 'llms-txt-missing', cat: 'seo', sev: 'low', title: 'No llms.txt', detail: 'A short Markdown summary at /llms.txt (llmstxt.org) tells AI agents what the site is and which pages matter. It is a proposal, not a ranking factor, but cheap to add.' });
  else {
    const l = llmsTxt.trim();
    const probs = [];
    // llmstxt.org: the H1 with the site or project name comes first (the only required section)
    if (!/^# \S/.test(l)) probs.push(/^# \S/m.test(l) ? 'H1 title is not the first line' : 'no H1 title');
    const html = /<html|<!doctype/i.test(l.slice(0, 300));
    if (html) probs.length = 0, probs.push('serves an HTML page instead of Markdown');
    if (probs.length) out.push({ id: 'llms-txt-malformed', cat: 'seo', sev: 'low', title: `llms.txt is incomplete (${probs.join(', ')})`, detail: 'Expected format: "# Site name", a "> one-line summary", then "## Sections" with [title](url): description links.' });
    // file lists are optional in the format, so a file without links is valid: advice, not a format error
    if (!html && !/\]\([^)]{1,500}\)|https?:\/\/\S/.test(l)) out.push({ id: 'llms-txt-no-links', cat: 'seo', sev: 'info', title: 'llms.txt lists no pages', detail: 'The file is valid without links, but AI agents use llms.txt to find the pages that matter. Add "## Section" headings with "- [Page name](https://...): what it covers" lines for your key pages.' });
    if (!/<html|<!doctype/i.test(l.slice(0, 300))) out.push(...llmsTxtFormat(l));
  }
  // hidden instructions for AI (prompt injection)
  const HIDDEN_ATTR = /display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0|\shidden(?:[\s=]|$)|aria-hidden=["']true/i;
  const hiddenBlocks = [];
  for (const m of html.matchAll(/<([a-z][a-z0-9]*)\b([^<>]{0,1000})>/gi)) {
    if (!HIDDEN_ATTR.test(m[2])) continue;
    const from = m.index + m[0].length;
    const chunk = html.slice(from, from + 2000 + m[1].length + 3);
    const c = new RegExp(`</${m[1]}>`, 'i').exec(chunk);
    if (c && c.index <= 2000) hiddenBlocks.push(chunk.slice(0, c.index));
  }
  const comments = [...html.matchAll(/<!--([\s\S]{0,2000}?)-->/g)].map((m) => m[1]);
  const visibleHit = text.match(INJECTION);
  const hiddenHit = [...hiddenBlocks, ...comments].map((b) => b.replace(/<[^<>]{1,2000}>/g, ' ').match(INJECTION)).find(Boolean);
  if (hiddenHit || visibleHit) out.push({ id: 'ai-prompt-injection', cat: 'security', sev: 'high', title: hiddenHit ? 'Hidden instructions aimed at AI assistants' : 'Text that tries to instruct AI assistants', detail: `Found: "${(hiddenHit || visibleHit)[0].slice(0, 90)}". AI engines and Google treat this as manipulation, and it can get the page ignored or flagged. If a plugin or theme added it, remove it.` });
  if (text.length < 400) return out; // SPA or thin page: content checks need rendered text
  // article signals: dates and author
  const articleLike = /"@type"\s*:\s*"(Article|BlogPosting|NewsArticle|TechArticle)"|property=["']og:type["'][^>]*content=["']article/i.test(html);
  if (articleLike) {
    const hasDate = /"datePublished"\s*:|article:published_time|<time\b[^>]*datetime=/i.test(html);
    const hasAuthor = /"author"\s*:|name=["']author["']|rel=["']author["']|article:author/i.test(html);
    if (!hasDate) out.push({ id: 'article-date-missing', cat: 'seo', sev: 'medium', title: 'Article without a publish date', detail: 'Add datePublished (and dateModified after real updates) in Article schema and a visible date. Google and AI engines use dates to judge freshness.' });
    if (!hasAuthor) out.push({ id: 'article-author-missing', cat: 'seo', sev: 'medium', title: 'Article without an author', detail: 'Add a visible byline and author (Person with name and url) in Article schema. Google asks "who created this content".' });
  }
  // identity: sameAs on Organization or Person
  if (isHome && /"@type"\s*:\s*"(Organization|Person|LocalBusiness)"/.test(html) && !/"sameAs"\s*:/.test(html)) out.push({ id: 'schema-sameas-missing', cat: 'seo', sev: 'low', title: 'No sameAs links in Organization or Person schema', detail: 'List your official profiles (LinkedIn, GitHub, X, Crunchbase, Wikipedia) in sameAs so search and AI engines connect them to you.' });
  // RSS for sites with a blog
  if (isHome && /href=["'][^"']*\/(blog|notes|news|articles|insights)(\/|["'])/i.test(html) && !/type=["']application\/(rss|atom)\+xml["']/i.test(html)) out.push({ id: 'feed-missing', cat: 'seo', sev: 'low', title: 'Blog without an RSS feed', detail: 'Add an RSS or Atom feed and link it in <head> (rel="alternate" type="application/rss+xml"). Feed readers, aggregators and AI crawlers use it to find new posts.' });
  // keyword stuffing
  const words = text.toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [];
  if (words.length >= 300) {
    const cnt = {};
    for (const w of words) if (!STOP.has(w)) cnt[w] = (cnt[w] || 0) + 1;
    const [top, n] = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0] || [];
    const share = n / words.length;
    if (share > 0.04) out.push({ id: 'keyword-stuffing', cat: 'seo', sev: 'low', title: `"${top}" makes up ${(share * 100).toFixed(1)}% of the words`, detail: 'Repeating one keyword this often reads as stuffing. In the Princeton GEO study keyword stuffing lowered visibility in AI answers. Use natural synonyms.' });
  }
  return out;
}

// ---------- llms.txt format (llmstxt.org): list items, descriptions, length, links that answer ----------
export const LLMS_MANY_LINKS = 80;
export const LLMS_LINK_SAMPLE = 20;
// [name](url) or [name](url "title"): a Markdown link may carry a title after the URL
const LLMS_LINK = /^\[([^\]\n]{0,500})\]\(([^()\s]{0,2000})(?:\s{1,10}(?:"[^"\n]{0,500}"|'[^'\n]{0,500}'))?\)(.*)$/;

// Parse the H2 file lists. Returns list items with line numbers; link items carry name, url and the text after the link.
export function parseLlmsLists(txt) {
  const items = [];
  let fence = false, section = null;
  String(txt || '').replace(/^﻿/, '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trimEnd();
    if (/^\s{0,3}(```|~~~)/.test(line)) { fence = !fence; return; }
    if (fence) return;
    const h = /^(#{1,6})\s+(\S.{0,300})$/.exec(line);
    if (h) { section = h[1].length === 2 ? h[2].trim() : h[1].length === 1 ? null : section; return; }
    const li = /^(\s{0,12})[-*+]\s+(\S.*)$/.exec(line);
    if (!li || section === null) return;
    const body = li[2].trim().slice(0, 3000);
    const m = LLMS_LINK.exec(body);
    items.push(m ? { n: i + 1, section, link: true, name: m[1].trim(), url: m[2].trim(), rest: m[3] } : { n: i + 1, section, link: false, raw: body });
  });
  return items;
}

export function llmsTxtFormat(txt) {
  const out = [];
  const items = parseLlmsLists(txt);
  const texts = items.filter((x) => !x.link);
  const links = items.filter((x) => x.link && x.url);
  if (texts.length) out.push({ id: 'llms-txt-not-link', cat: 'seo', sev: 'low', title: `llms.txt has ${texts.length} list item(s) that are not links`, detail: `The llmstxt.org format expects every "- " item under an H2 to be a Markdown link: "- [Page name](https://...): what it covers". Parsers and AI agents skip or misread plain text items. For example ${texts.slice(0, 3).map((x) => `line ${x.n}: "${x.raw.slice(0, 60)}"`).join('; ')}. Move free text (FAQ, contact lines) into a paragraph above the first H2, or turn each item into a link to the page that answers it.` });
  const noDesc = links.filter((x) => !/^\s*:\s*\S/.test(x.rest));
  if (noDesc.length) out.push({ id: 'llms-txt-no-descriptions', cat: 'seo', sev: 'info', title: `${noDesc.length} of ${links.length} llms.txt link(s) have no ": description"`, detail: `A short note after each link ("- [Pricing](https://...): plans and limits") tells an agent which page to open without fetching all of them. For example ${noDesc.slice(0, 3).map((x) => `line ${x.n} (${x.name.slice(0, 40) || x.url.slice(0, 40)})`).join(', ')}.` });
  if (links.length > LLMS_MANY_LINKS) out.push({ id: 'llms-txt-too-many-links', cat: 'seo', sev: 'low', title: `llms.txt lists ${links.length} links`, detail: `Over ${LLMS_MANY_LINKS} links makes llms.txt a sitemap copy instead of a short map of the pages that matter. Agents load it into limited context. Keep the 10 to 40 most useful pages, put the rest under an "## Optional" section or in /llms-full.txt.` });
  return out;
}

// Same-site links in llms.txt that do not answer 2xx or 3xx. fetchStatus(url) -> HTTP status (0 = no answer); the caller
// owns the request (GET, redirects followed, short timeout). Only links on the checked site are requested, at most `max`.
export async function llmsTxtLinkCheck(txt, { origin, fetchStatus, max = LLMS_LINK_SAMPLE, concurrency = 4 } = {}) {
  if (!origin || typeof fetchStatus !== 'function') return { checked: 0, total: 0, broken: [], findings: [] };
  const bare = (h) => String(h).toLowerCase().replace(/^www\./, '');
  const host = bare(new URL(origin).hostname);
  const seen = new Set(), same = [];
  let offsite = 0;
  for (const x of parseLlmsLists(txt)) {
    if (!x.link || !x.url || /^(#|mailto:|tel:|javascript:|data:)/i.test(x.url)) continue;
    let u;
    try { u = new URL(x.url, origin); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    if (bare(u.hostname) !== host) { offsite++; continue; }
    u.hash = '';
    if (seen.has(u.href)) continue;
    seen.add(u.href); same.push({ url: u.href, n: x.n });
  }
  const probe = same.slice(0, max), broken = [];
  for (let i = 0; i < probe.length; i += concurrency) {
    await Promise.all(probe.slice(i, i + concurrency).map(async (l) => {
      let s = 0;
      try { s = Number(await fetchStatus(l.url)) || 0; } catch { s = 0; }
      if (!(s >= 200 && s < 400)) broken.push({ ...l, status: s });
    }));
  }
  broken.sort((a, b) => a.n - b.n);
  const findings = [];
  if (broken.length) {
    const hard = broken.some((b) => b.status === 0 || b.status === 404 || b.status === 410 || b.status >= 500);
    const api = broken.some((b) => b.status === 405 || b.status === 401 || b.status === 403);
    findings.push({ id: 'llms-txt-broken-links', cat: 'seo', sev: hard ? 'medium' : 'low', title: `${broken.length} of ${probe.length} checked llms.txt link(s) do not open`, detail: `A GET request (Accept */*, as most AI agents send) got no 2xx or 3xx answer: ${broken.slice(0, 5).map((b) => `${b.url.slice(0, 80)} (${b.status || 'no answer'}, line ${b.n})`).join(', ')}${broken.length > 5 ? `, and ${broken.length - 5} more` : ''}. AI agents follow these links and give up on dead ones.${api ? ' A 405, 401 or 403 usually means an API or MCP endpoint that does not answer GET: link its documentation page instead.' : ''}${same.length > probe.length ? ` Checked the first ${probe.length} of ${same.length} links on this site.` : ''}${offsite ? ` ${offsite} link(s) to other sites were not requested.` : ''}` });
  }
  return { checked: probe.length, total: same.length, offsite, broken: broken.map((b) => ({ url: b.url, status: b.status, line: b.n })), findings };
}

// ---------- answer readiness: question headings, direct answers, visible dates, lists and tables ----------
// Low severity suggestions (info, or low for a date that only machines can see). Only on content pages: enough text,
// some H2/H3 structure, and not a legal, account, cart or contact page.
const NON_CONTENT_PATH = /\/(privacy|terms|legal|imprint|impressum|cookies?|gdpr|login|log-in|sign-?in|sign-?up|register|account|cart|basket|checkout|search|404|thank-?you|contact|unsubscribe)(\/|\.html?$|$)/i;
const Q_WH = /^(how|what|why|when|where|which|who|whose)\s+(is|are|was|were|do|does|did|can|could|should|will|would|may|must|has|have|to|much|many|long|often|far|old|big|kind|type|types|happens)\b/i;
const Q_AUX = /^(is|are|was|were|do|does|did|can|could|should|will|would|may|must|has|have)\s+(i|you|we|they|it|he|she|my|your|our|their|the|a|an|this|that|there|these|those|any|anyone|someone)\b/i;
const FLUFF = /^(in this (article|post|guide|section|page)|great question|good question|let'?s|before we|when it comes to|have you ever|imagine|we are often asked|we're often asked|many people|it'?s a (common|good|great) question|this is a (common|good|great) question|wondering)/i;
const DATE_IN_TEXT = /\b(19|20)\d\d-[01]\d-[0-3]\d\b|\b[0-3]?\d[./][01]?\d[./](19|20)\d\d\b|\b[01]?\d\/[0-3]?\d\/(19|20)\d\d\b|\b[0-3]?\d(st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]{0,6}\.?,?\s+(19|20)\d\d\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]{0,6}\.?\s+[0-3]?\d(st|nd|rd|th)?,?\s+(19|20)\d\d\b/i;
const UPDATED_WORD = /\b(last\s+)?(updated|modified|reviewed|revised)\b/i;

// Remove <tag ...>...</tag> blocks by index scan (no backtracking): nav, header, footer, aside, script, style.
function stripBlocks(html, tags) {
  const lower = html.toLowerCase();
  let out = '', i = 0;
  const re = new RegExp(`<(${tags.join('|')})\\b`, 'g');
  for (;;) {
    re.lastIndex = i;
    const m = re.exec(lower);
    if (!m) { out += html.slice(i); break; }
    out += html.slice(i, m.index);
    const close = lower.indexOf(`</${m[1]}`, m.index + 1);
    if (close === -1) { i = html.length; break; }
    const gt = lower.indexOf('>', close);
    i = gt === -1 ? html.length : gt + 1;
  }
  return out;
}

// H2 and H3 headings with the text that follows each one (up to the next heading).
export function headingsWithAnswers(html) {
  const lower = html.toLowerCase();
  const re = /<h([1-6])\b/g;
  const heads = [], nextClose = {};
  let m;
  while ((m = re.exec(lower)) && heads.length < 300) {
    const gt = lower.indexOf('>', m.index);
    if (gt === -1) break;
    // cache the next closing tag per level, so many unclosed openers stay linear
    const L = m[1];
    if (nextClose[L] === undefined || (nextClose[L] !== -1 && nextClose[L] <= gt)) nextClose[L] = lower.indexOf(`</h${L}`, gt);
    const close = nextClose[L];
    if (close === -1 || close - gt > 2000) { re.lastIndex = gt + 1; continue; }
    heads.push({ level: Number(L), start: m.index, inner: html.slice(gt + 1, close), end: lower.indexOf('>', close) + 1 || close });
    re.lastIndex = close;
  }
  return heads.map((h, i) => {
    const next = heads[i + 1] ? heads[i + 1].start : Math.min(html.length, h.end + 4000);
    return { level: h.level, text: htmlToText(h.inner).replace(/\s+/g, ' ').trim(), after: htmlToText(html.slice(h.end, Math.min(next, h.end + 4000))).replace(/\s+/g, ' ').trim() };
  }).filter((h) => h.level === 2 || h.level === 3);
}

export const isQuestion = (t) => /[?\uFF1F]\s*$/.test(t) || ((Q_WH.test(t) || Q_AUX.test(t)) && t.split(/\s+/).length >= 3);
export function firstSentence(t) {
  const s = String(t || '').slice(0, 600);
  const m = /^(.{1,400}?[.!?])(\s|$)/.exec(s);
  return (m ? m[1] : s.slice(0, 400)).trim();
}
export function isDirectAnswer(t) {
  const s = firstSentence(t);
  const words = s.split(/\s+/).filter(Boolean).length;
  return words >= 2 && words <= 35 && !/\?$/.test(s) && !FLUFF.test(s);
}

export function answerReadiness({ html = '', text = '', url = '' } = {}) {
  const out = [];
  html = String(html || '').slice(0, 1500000);
  let path = '/';
  try { path = new URL(url).pathname; } catch {}
  const words = (String(text).match(/\S+/g) || []).length;
  if (words < 250 || NON_CONTENT_PATH.test(path)) return out;
  const main = stripBlocks(html, ['script', 'style', 'noscript', 'template', 'svg', 'nav', 'header', 'footer', 'aside']);
  const heads = headingsWithAnswers(main).filter((h) => h.text.length >= 3 && h.text.length <= 200);
  // question headings
  const qs = heads.filter((h) => isQuestion(h.text));
  if (heads.length >= 4 && qs.length / heads.length < 0.2) out.push({ id: 'headings-not-questions', cat: 'seo', sev: 'info', title: `${qs.length} of ${heads.length} H2/H3 headings are phrased as questions`, detail: `AI answer engines match user questions to headings. Where a section answers something people ask, phrase the heading as that question (for example "How long does a Webflow migration take?" instead of "${heads.find((h) => !isQuestion(h.text))?.text.slice(0, 50) || 'Timeline'}"). Not every heading needs to be a question.` });
  // direct answer after a question heading
  const indirect = qs.filter((h) => !isDirectAnswer(h.after));
  if (qs.length >= 2 && indirect.length && indirect.length / qs.length >= 0.5) out.push({ id: 'answer-not-direct', cat: 'seo', sev: 'info', title: `${indirect.length} of ${qs.length} question headings are not followed by a direct answer`, detail: `The first sentence after a question heading is what AI engines quote. Start with a short declarative answer (under about 30 words), then explain. For example "${indirect[0].text.slice(0, 60)}" is followed by "${firstSentence(indirect[0].after).slice(0, 80) || '(no text)'}".` });
  // visible date when the page declares one for machines
  const ldModified = /"dateModified"\s*:\s*"[^"]{4,40}"|property=["']article:modified_time["']/i.test(html);
  const ldPublished = /"datePublished"\s*:\s*"[^"]{4,40}"|property=["']article:published_time["']/i.test(html);
  const visibleText = String(text);
  const visibleDate = DATE_IN_TEXT.test(visibleText) || /<time\b[^>]*>\s*[^<\s]/i.test(main);
  if ((ldModified || ldPublished) && !visibleDate) out.push({ id: 'date-not-visible', cat: 'seo', sev: 'low', title: ldModified ? 'Update date only in structured data, not on the page' : 'Publish date only in structured data, not on the page', detail: `The page declares ${ldModified ? 'dateModified' : 'datePublished'} in JSON-LD or meta tags, but readers see no date. Show it in the text ("Last updated 12 December 2026") so people and AI engines that read the page agree it is current.` });
  else if (ldModified && visibleDate && !UPDATED_WORD.test(visibleText) && ldPublished) out.push({ id: 'date-not-visible', cat: 'seo', sev: 'info', title: 'No visible "last updated" date', detail: 'The page shows a date and declares dateModified, but no "Updated" or "Last updated" label. Label the update date so readers and AI engines see how fresh the page is.' });
  // lists and tables for structured facts
  if (words >= 500 && heads.length >= 2) {
    const ml = main.toLowerCase();
    const liCount = (ml.match(/<li\b/g) || []).length;
    const hasTable = /<table\b/.test(ml) || /<dl\b/.test(ml);
    if (!hasTable && liCount < 3) out.push({ id: 'facts-not-structured', cat: 'seo', sev: 'info', title: 'Long page without lists or tables', detail: `${words} words in the content and no list or table outside the menu and footer. Steps, specs, prices and comparisons are easier for AI engines to extract and quote as a list or a table.` });
  }
  return out;
}
