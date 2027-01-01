// Adapter: runs the ai-site-check checker (src/ of this repo) on one conformance case.
// Returns { compare: { field: [expected, observed] } }. Fields the checker has no verdict for are left out, so the case
// counts as "not covered" instead of failing. Pure functions are called directly; checks that only exist inside the
// quick check (noindex, og:image, sitemap presence) run quickCheck() against an in-memory fetch, no network.
import { robotsDecision, aiVisibility, parseLlmsLists, validateJsonLd, answerReadiness, isQuestion, isDirectAnswer, headingsWithAnswers } from '../../src/extra.mjs';
import { parseRobots, htmlToText } from '../../src/util.mjs';
import { quickCheck } from '../../src/quick.mjs';

export const name = 'ai-site-check';

async function quick({ html = '', headers = {}, sitemap = null }) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    if (u.hostname === 'cloudflare-dns.com') return new Response(JSON.stringify({ Status: 3 }), { headers: { 'content-type': 'application/dns-json' } });
    if (u.hostname === 'localhost' && u.pathname === '/') return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...headers } });
    if (u.hostname === 'localhost' && u.pathname === '/sitemap.xml' && sitemap !== null) return new Response(sitemap, { status: 200, headers: { 'content-type': 'application/xml' } });
    return new Response('not found', { status: 404 });
  };
  try {
    const r = await quickCheck('http://localhost:8080/', { allowLocal: true, llmsLinkMax: 0 });
    return new Set(r.findings.map((f) => f.id));
  } finally { globalThis.fetch = real; }
}

export function sitemapBody(input) {
  if (typeof input.sitemap_xml === 'string') return input.sitemap_xml;
  const x = input.sitemap_xml_expand;
  let s = x.prefix;
  for (let n = 1; n <= x.count; n++) s += x.item.replaceAll('{n}', String(n));
  return s + x.suffix;
}
const num = (f) => (f ? Number(/\d+/.exec(f.title)?.[0] ?? NaN) : 0);

export async function evaluate(c) {
  const e = c.expected, i = c.input, cmp = {};
  if (c.category === 'robots_txt') {
    if (i.task === 'access') cmp.allowed = [e.allowed, robotsDecision(i.robots_txt, i.user_agent, i.path).allowed];
    if (i.task === 'sitemaps') cmp.sitemaps = [e.sitemaps, parseRobots(i.robots_txt).sitemaps];
  } else if (c.category === 'llms_txt') {
    const f = aiVisibility({ html: '', text: '', robotsTxt: null, llmsTxt: i.llms_txt });
    const by = (id) => f.find((x) => x.id === id);
    const malformed = by('llms-txt-malformed'), notLink = by('llms-txt-not-link');
    const items = parseLlmsLists(i.llms_txt).filter((x) => x.link && x.url);
    cmp.h1_ok = [e.h1_ok, !(malformed && /H1/.test(malformed.title))];
    cmp.link_count = [e.link_count, items.length];
    cmp.links_without_notes = [e.links_without_notes, num(by('llms-txt-no-descriptions'))];
    cmp.non_link_items = [e.non_link_items, num(notLink)];
    cmp.optional_links = [e.optional_links, items.filter((x) => x.section === 'Optional').length];
    cmp.spec_valid = [e.spec_valid, !malformed && !notLink];
  } else if (c.category === 'sitemap') {
    const ids = await quick({ html: '<!doctype html><html lang="en"><head><title>T</title></head><body><p>x</p></body></html>', sitemap: sitemapBody(i) });
    cmp['kind (sitemap detected)'] = [e.kind !== null, !ids.has('no-sitemap')];
  } else if (c.category === 'page_meta') {
    if (i.task === 'noindex') {
      const ids = await quick({ html: i.html, headers: i.headers });
      cmp.noindex_googlebot = [e.noindex_googlebot, ids.has('noindex')];
    } else if (i.task === 'og') {
      const ids = await quick({ html: i.html, headers: i.headers });
      cmp.og_image = [e.og_image, ids.has('og-image-missing') ? 'missing' : ids.has('og-image-relative') ? 'relative' : 'absolute'];
    } else if (i.task === 'jsonld') {
      // the same extraction as src/quick.mjs
      const blocks = [...i.html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
      const v = validateJsonLd(blocks, '');
      cmp.valid_json = [e.valid_json, !v.issues.some((x) => x.id === 'jsonld-invalid')];
      if (e.valid_json) {
        cmp.has_schema_context = [e.has_schema_context, !v.issues.some((x) => x.msg.includes('"@context"'))];
        cmp.types = [e.types, [...v.types].sort()];
        const missing = [], dates = [];
        for (const x of v.issues) {
          const m = /^(\S+) is missing "(.+)", required/.exec(x.msg);
          if (m) missing.push(`${m[1]}.${m[2].split('" or "').join('|')}`);
          const d = /^(\S+)\.(\w+) ".*" is not an ISO 8601 date/.exec(x.msg);
          if (d) dates.push(`${d[1]}.${d[2]}`);
        }
        cmp.missing_required = [e.missing_required, missing.sort()];
        cmp.invalid_dates = [e.invalid_dates, dates.sort()];
      }
    }
  } else if (c.category === 'answer_readiness') {
    if (i.task === 'question_heading') cmp.is_question = [e.is_question, isQuestion(i.heading.replace(/\s+/g, ' ').trim())];
    if (i.task === 'direct_answer') cmp.direct_answer = [e.direct_answer, isDirectAnswer(i.answer)];
    if (i.task === 'page') {
      const f = answerReadiness({ html: i.html, text: htmlToText(i.html), url: i.url });
      cmp.question_headings = [e.question_headings, headingsWithAnswers(i.html).filter((h) => isQuestion(h.text)).length];
      cmp.structured_facts = [e.structured_facts, !f.some((x) => x.id === 'facts-not-structured')];
      cmp['date_machine and not date_visible'] = [e.date_machine && !e.date_visible, f.some((x) => x.id === 'date-not-visible' && x.sev === 'low')];
    }
  }
  return { compare: cmp };
}
