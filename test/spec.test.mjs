// Spec conformance fixes found by conformance/ (RFC 9309, llmstxt.org, Google robots meta and structured data docs,
// sitemaps.org). Unit tests on the pure functions, plus the quick check against an in-memory fetch (no network).
import { robotsDecision, robotsNormalize, noindexFor, isNoindexDirective, aiVisibility, parseLlmsLists, validateJsonLd } from '../src/extra.mjs';
import { parseRobots } from '../src/util.mjs';
import { quickCheck } from '../src/quick.mjs';

let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
const allowed = (txt, bot, path) => robotsDecision(txt, bot, path).allowed;

// ---- robots.txt (RFC 9309) ----
ok(!allowed('User-agent: GPTBot\rDisallow: /a/\rAllow: /a/b\r', 'GPTBot', '/a/x'), 'robots: CR-only line endings split records (2.2)');
ok(allowed('User-agent: GPTBot\rDisallow: /a/\rAllow: /a/b\r', 'GPTBot', '/a/b'), 'robots: CR-only file, longer Allow wins');
ok(allowed('User-agent: *\nDisallow: /\n', 'ClaudeBot', '/robots.txt') && !allowed('User-agent: *\nDisallow: /\n', 'ClaudeBot', '/'), 'robots: /robots.txt implicitly allowed, everything else still blocked (2.2.2)');
ok(!allowed('User-agent: *\nDisallow: /%7Ejoe/\n', 'CCBot', '/~joe/a'), 'robots: %7E in the rule matches ~ in the path');
ok(!allowed('User-agent: *\nDisallow: /~joe/\n', 'CCBot', '/%7ejoe/a'), 'robots: lowercase %7e in the path matches ~ in the rule');
ok(!allowed('User-agent: *\nDisallow: /foo/bar/%62%61%7A\n', 'CCBot', '/foo/bar/baz'), 'robots: RFC table, encoded unreserved letters decode');
ok(!allowed('User-agent: *\nDisallow: /foo/bar/ツ\n', 'CCBot', '/foo/bar/%E3%83%84'), 'robots: RFC table, non-ASCII rule matches its percent-encoded path');
ok(!allowed('User-agent: *\nDisallow: /caf%C3%A9/\n', 'CCBot', '/café/menu'), 'robots: non-ASCII path matches the percent-encoded rule');
ok(allowed('User-agent: *\nDisallow: /a%2Fb\n', 'CCBot', '/a/b') && !allowed('User-agent: *\nDisallow: /a%2Fb\n', 'CCBot', '/a%2fb'), 'robots: reserved %2F stays encoded, hex case ignored');
ok(robotsNormalize('/a%3cb/ü/%41') === '/a%3Cb/%C3%BC/A', 'robots: normalize uppercases hex, encodes UTF-8, decodes unreserved');
ok(allowed('User-agent: GPTBot\nAllow: /x\nDisallow: /x\n', 'GPTBot', '/x'), 'robots: equal length Allow and Disallow, Allow wins');
const pr = parseRobots('﻿User-agent: *\rDisallow: /private/\rSitemap: https://example.com/s.xml\r');
ok(!pr.allowed('/private/a') && pr.allowed('/public') && pr.sitemaps[0] === 'https://example.com/s.xml', 'parseRobots: BOM and CR-only line endings');

// ---- noindex (Google robots meta tag and X-Robots-Tag) ----
const head = (m) => `<html><head><title>T</title>${m}</head><body></body></html>`;
ok(noindexFor({ html: head('<meta name="robots" content="none">') }).noindex, 'noindex: "none" equals noindex, nofollow');
ok(noindexFor({ html: head('<meta name="googlebot" content="noindex">') }).noindex, 'noindex: meta name="googlebot" applies to Googlebot');
ok(!noindexFor({ html: head('<meta name="bingbot" content="noindex">') }).noindex, 'noindex: meta name="bingbot" does not apply to Googlebot');
ok(noindexFor({ html: head('<meta name="robots" content="index"><meta name="robots" content="noindex">') }).noindex, 'noindex: all robots meta tags count, not only the first');
ok(!noindexFor({ html: head('<meta name="robots" content="noimageindex, nofollow">') }).noindex, 'noindex: noimageindex and nofollow are not noindex');
ok(!noindexFor({ html: head('<meta name="description" content="use noindex wisely">') }).noindex, 'noindex: the word in another meta tag is ignored');
ok(noindexFor({ xRobotsTag: 'none' }).noindex && noindexFor({ xRobotsTag: 'NOINDEX' }).noindex, 'noindex: X-Robots-Tag none and uppercase NOINDEX');
ok(noindexFor({ xRobotsTag: 'googlebot: noindex' }).noindex, 'noindex: X-Robots-Tag scoped to googlebot');
ok(!noindexFor({ xRobotsTag: 'otherbot: noindex, nofollow' }).noindex, 'noindex: X-Robots-Tag scoped to another crawler does not apply');
ok(!noindexFor({ xRobotsTag: 'max-snippet: 50, unavailable_after: 2030-01-01' }).noindex, 'noindex: value directives with a colon are not crawler names');
ok(isNoindexDirective('NONE') && isNoindexDirective('follow, noindex') && !isNoindexDirective('') && !isNoindexDirective(null), 'isNoindexDirective');

// ---- llms.txt (llmstxt.org) ----
const ids = (fs) => new Set(fs.map((f) => f.id));
const av = (t) => aiVisibility({ html: '', text: '', robotsTxt: null, llmsTxt: t });
const after = av('Intro first.\n\n# Site\n\n## Docs\n- [A](https://example.com/a): a\n').find((f) => f.id === 'llms-txt-malformed');
ok(after && /H1 title is not the first line/.test(after.title), 'llms: H1 after a paragraph is reported');
ok(!ids(av('﻿# Site\n\n## Docs\n- [A](https://example.com/a): a\n')).has('llms-txt-malformed'), 'llms: BOM before the H1 is fine');
const onlyH1 = av('# Site\n\n> Summary.\n');
ok(!ids(onlyH1).has('llms-txt-malformed') && onlyH1.find((f) => f.id === 'llms-txt-no-links')?.sev === 'info', 'llms: a file with only H1 and summary is valid, no links is advice (info)');
ok(ids(av('no title\n\n## Docs\n- [A](https://example.com/a): a\n')).has('llms-txt-malformed'), 'llms: no H1 still malformed');
const titled = parseLlmsLists('# S\n\n## Docs\n- [A](https://example.com/a "Page A"): a\n- [B](https://example.com/b \'B\')\n');
ok(titled.length === 2 && titled.every((x) => x.link) && titled[0].url === 'https://example.com/a' && /^: a/.test(titled[0].rest), 'llms: links with a title attribute are links');

// ---- JSON-LD required vs recommended (Google structured data docs) ----
const ld = (o) => validateJsonLd([JSON.stringify({ '@context': 'https://schema.org', ...o })]).issues;
const art = ld({ '@type': 'Article', headline: 'H' });
ok(!art.some((i) => i.id === 'jsonld-incomplete') && art.filter((i) => i.id === 'jsonld-recommended' && i.sev === 'low').length === 2, 'jsonld: Article without image and date is recommended (low), not required');
ok(!ld({ '@type': 'Organization' }).some((i) => i.id === 'jsonld-incomplete'), 'jsonld: Organization has no required properties');
ok(ld({ '@type': 'Product', name: 'P' }).some((i) => i.id === 'jsonld-incomplete' && /offers/.test(i.msg)), 'jsonld: Product without offers, review or rating is still required');
ok(ld({ '@type': 'BlogPosting', headline: 'H', datePublished: '27.12.2026', image: 'https://example.com/i.png' }).some((i) => i.id === 'jsonld-incomplete' && /ISO 8601/.test(i.msg)), 'jsonld: a non-ISO date is still an error');

// ---- quick check: noindex and sitemap root (in-memory fetch) ----
async function quick(html, headers = {}, sitemap = null) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    if (u.hostname === 'cloudflare-dns.com') return new Response('{"Status":3}', { headers: { 'content-type': 'application/dns-json' } });
    if (u.hostname === 'localhost' && u.pathname === '/') return new Response(html, { status: 200, headers: { 'content-type': 'text/html', ...headers } });
    if (u.hostname === 'localhost' && u.pathname === '/sitemap.xml' && sitemap !== null) return new Response(sitemap, { status: 200 });
    return new Response('not found', { status: 404 });
  };
  try { return ids((await quickCheck('http://localhost:8080/', { allowLocal: true, llmsLinkMax: 0 })).findings); } finally { globalThis.fetch = real; }
}
ok((await quick(head('<meta name="robots" content="none">'))).has('noindex'), 'quick: robots none is noindex');
ok(!(await quick(head(''), { 'x-robots-tag': 'otherbot: noindex' })).has('noindex'), 'quick: X-Robots-Tag for another crawler is not noindex');
ok(!(await quick(head(''), {}, '<?xml version="1.0"?><sm:urlset xmlns:sm="http://www.sitemaps.org/schemas/sitemap/0.9"><sm:url><sm:loc>https://example.com/</sm:loc></sm:url></sm:urlset>')).has('no-sitemap'), 'quick: sitemap with a namespace prefix is found');
ok((await quick(head(''), {}, '<?xml version="1.0"?><URLSET><url><loc>https://example.com/</loc></url></URLSET>')).has('no-sitemap'), 'quick: uppercase URLSET is not a sitemap (XML is case-sensitive)');
ok(!(await quick(head(''), {}, '<?xml version="1.0"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>https://example.com/</loc></url></urlset>')).has('no-sitemap'), 'quick: plain sitemap still found');

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
