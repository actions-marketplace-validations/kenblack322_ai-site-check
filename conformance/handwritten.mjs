// Hand-written edge cases for the conformance suite. Each one states its expected verdict explicitly, from the spec text.
// The robots.txt access cases are also checked against the reference matcher in generate.mjs when the suite is generated.
const NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const DECL = '<?xml version="1.0" encoding="UTF-8"?>\n';

// RFC 9309 section 5.1 example, hosts and bots as in the RFC
const RFC_EXAMPLE = 'User-Agent: *\nDisallow: *.gif$\nDisallow: /example/\nAllow: /publications/\n\nUser-Agent: foobot\nDisallow:/\nAllow:/example/page.html\nAllow:/example/allowed.gif\n\nUser-Agent: barbot\nUser-Agent: bazbot\nDisallow: /example/page.html\n\nUser-Agent: quxbot\n\nEOF\n';
const robots = (n, spec, description, robots_txt, user_agent, path, allowed) => ({ id: `robots-hw-${String(n).padStart(2, '0')}`, category: 'robots_txt', spec_ref: spec, description, input: { task: 'access', robots_txt, user_agent, path }, expected: { allowed } });

const ROBOTS = [
  robots(1, 'RFC9309#5.1', 'RFC example: foobot may fetch /example/page.html (longest Allow)', RFC_EXAMPLE, 'foobot', '/example/page.html', true),
  robots(2, 'RFC9309#5.1', 'RFC example: foobot may not fetch other paths', RFC_EXAMPLE, 'foobot', '/example/other.html', false),
  robots(3, 'RFC9309#5.1', 'RFC example: foobot may fetch /example/allowed.gif', RFC_EXAMPLE, 'foobot', '/example/allowed.gif', true),
  robots(4, 'RFC9309#5.1', 'RFC example: bazbot shares the barbot group', RFC_EXAMPLE, 'bazbot', '/example/page.html', false),
  robots(5, 'RFC9309#5.1', 'RFC example: barbot does not fall back to the * group', RFC_EXAMPLE, 'barbot', '/example/other.html', true),
  robots(6, 'RFC9309#5.1', 'RFC example: quxbot has an empty group, so nothing is disallowed', RFC_EXAMPLE, 'quxbot', '/example/x', true),
  robots(7, 'RFC9309#5.1', 'RFC example: other crawlers use the * group, *.gif$ blocks GIFs anywhere', RFC_EXAMPLE, 'GPTBot', '/images/a.gif', false),
  robots(8, 'RFC9309#5.1', 'RFC example: longer Allow /publications/ beats *.gif$', RFC_EXAMPLE, 'GPTBot', '/publications/a.gif', true),
  robots(9, 'RFC9309#5.2', 'RFC longest match example', 'User-Agent: foobot\nAllow: /example/page/\nDisallow: /example/page/disallowed.gif\n', 'foobot', '/example/page/disallowed.gif', false),
  robots(10, 'RFC9309#5.2', 'RFC longest match example, the allowed sibling', 'User-Agent: foobot\nAllow: /example/page/\nDisallow: /example/page/disallowed.gif\n', 'foobot', '/example/page/allowed.gif', true),
  robots(11, 'RFC9309#2.2.1', 'Blocking Google-Extended does not block Googlebot', 'User-agent: Google-Extended\nDisallow: /\n', 'Googlebot', '/', true),
  robots(12, 'RFC9309#2.2.1', 'Blocking Applebot-Extended does not block Applebot', 'User-agent: Applebot-Extended\nDisallow: /\n', 'Applebot', '/', true),
  robots(13, 'RFC9309#2.2.1', 'Common setup: GPTBot blocked, OAI-SearchBot allowed (GPTBot)', 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\n', 'GPTBot', '/pricing', false),
  robots(14, 'RFC9309#2.2.1', 'Common setup: GPTBot blocked, OAI-SearchBot allowed (OAI-SearchBot)', 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\n', 'OAI-SearchBot', '/pricing', true),
  robots(15, 'RFC9309#2.2.1', 'ClaudeBot blocked, Claude-User has its own empty group', 'User-agent: ClaudeBot\nDisallow: /\n\nUser-agent: Claude-User\nDisallow:\n\nUser-agent: *\nDisallow: /\n', 'Claude-User', '/docs', true),
  robots(16, 'RFC9309#2.2.3', 'Query parameter rule needs the "?" right before it', 'User-agent: *\nDisallow: /*?sort=\n', 'PerplexityBot', '/list?page=2&sort=asc', true),
  robots(17, 'RFC9309#2.2.3', 'Query parameter rule matches the first parameter', 'User-agent: *\nDisallow: /*?sort=\n', 'PerplexityBot', '/list?sort=asc', false),
  robots(18, 'RFC9309#2.2.2', 'RFC table: /foo/bar/%62%61%7A matches /foo/bar/baz', 'User-agent: *\nDisallow: /foo/bar/%62%61%7A\n', 'CCBot', '/foo/bar/baz', false),
  robots(19, 'RFC9309#2.2.2', 'RFC table: /foo/bar/U+30C4 matches its percent-encoded form', 'User-agent: *\nDisallow: /foo/bar/ツ\n', 'CCBot', '/foo/bar/%E3%83%84', false),
  robots(20, 'RFC9309#2.2.2', 'Percent-encoding hex digits compare case-insensitively', 'User-agent: *\nDisallow: /a%3cb\n', 'Bytespider', '/a%3Cb', false),
  robots(21, 'RFC9309#2.2', 'BOM, CRLF and comments together', '﻿# example.com\r\nUser-agent: Meta-ExternalAgent # Meta\r\nDisallow: /private/ # no\r\n', 'Meta-ExternalAgent', '/private/a', false),
  robots(22, 'RFC9309#2.2.1', 'One group lists * and a named bot: the named bot uses it', 'User-agent: *\nUser-agent: ClaudeBot\nDisallow: /x/\n\nUser-agent: GPTBot\nDisallow: /\n', 'ClaudeBot', '/x/1', false),
  robots(23, 'RFC9309#2.2.2', 'Allow: /$ keeps only the homepage open', 'User-agent: ClaudeBot\nDisallow: /\nAllow: /$\n', 'ClaudeBot', '/index.html', false),
  robots(24, 'RFC9309#2.2.2', '/robots.txt stays fetchable under Disallow: /', 'User-agent: GPTBot\nDisallow: /\n', 'GPTBot', '/robots.txt', true),
];

const llms = (n, description, text, expected) => ({ id: `llms-hw-${String(n).padStart(2, '0')}`, category: 'llms_txt', spec_ref: 'llmstxt.org#format', description, input: { llms_txt: text }, expected });
const LLMS = [
  llms(1, 'Full example in the style of llmstxt.org: H1, summary, details, two sections and Optional', '# Example Project\n\n> Example Project is a small web framework for building sites.\n\nImportant notes:\n\n- It is not compatible with some older tools\n- Templates are plain HTML\n\n## Docs\n\n- [Quick start](https://example.com/docs/start.md): a short overview of the main features\n- [Components](https://example.com/docs/components.md): every component and its options\n\n## Examples\n\n- [Todo app](https://example.com/examples/todo.md): a complete small app\n\n## Optional\n\n- [Changelog](https://example.com/changelog.md)\n', { h1: 'Example Project', h1_ok: true, summary: 'Example Project is a small web framework for building sites.', sections: ['Docs', 'Examples', 'Optional'], link_count: 4, links_without_notes: 1, non_link_items: 0, optional_links: 1, spec_valid: true }),
  llms(2, 'Only the H1 title: valid, the H1 is the only required section', '# Example Project\n', { h1: 'Example Project', h1_ok: true, summary: null, sections: [], link_count: 0, links_without_notes: 0, non_link_items: 0, optional_links: 0, spec_valid: true }),
  llms(3, 'CRLF line endings', '# Example Project\r\n\r\n> Summary.\r\n\r\n## Docs\r\n\r\n- [A](https://example.com/a.md): page a\r\n- B without a link\r\n', { h1: 'Example Project', h1_ok: true, summary: 'Summary.', sections: ['Docs'], link_count: 1, links_without_notes: 0, non_link_items: 1, optional_links: 0, spec_valid: false }),
  llms(4, 'UTF-8 byte order mark before the H1', '﻿# Example Project\n\n## Docs\n\n- [A](https://example.com/a.md): page a\n', { h1: 'Example Project', h1_ok: true, summary: null, sections: ['Docs'], link_count: 1, links_without_notes: 0, non_link_items: 0, optional_links: 0, spec_valid: true }),
  llms(5, 'Markdown link with a title attribute is still a link', '# Example Project\n\n## Docs\n\n- [A](https://example.com/a.md "Page A"): page a\n', { h1: 'Example Project', h1_ok: true, summary: null, sections: ['Docs'], link_count: 1, links_without_notes: 0, non_link_items: 0, optional_links: 0, spec_valid: true }),
  llms(6, 'Empty file: no H1', '', { h1: null, h1_ok: false, summary: null, sections: [], link_count: 0, links_without_notes: 0, non_link_items: 0, optional_links: 0, spec_valid: false }),
  llms(7, 'A paragraph that only contains a URL is not a file list', '# Example Project\n\nSee https://example.com/docs for everything.\n', { h1: 'Example Project', h1_ok: true, summary: null, sections: [], link_count: 0, links_without_notes: 0, non_link_items: 0, optional_links: 0, spec_valid: true }),
  llms(8, 'Optional section with notes on every link', '# Example Project\n\n> Summary.\n\n## Optional\n\n- [Old API](https://example.com/old-api.md): kept for reference\n- [Blog](https://example.com/blog.md): news\n', { h1: 'Example Project', h1_ok: true, summary: 'Summary.', sections: ['Optional'], link_count: 2, links_without_notes: 0, non_link_items: 0, optional_links: 2, spec_valid: true }),
];

const sm = (n, spec, description, input, expected) => ({ id: `sitemap-hw-${String(n).padStart(2, '0')}`, category: 'sitemap', spec_ref: spec, description, input: { sitemap_url: 'https://example.com/sitemap.xml', ...input }, expected });
const SITEMAP = [
  sm(1, 'sitemaps.org/protocol.html', 'Example in the style of sitemaps.org with all optional tags and an escaped query string', { sitemap_xml: `${DECL}<urlset xmlns="${NS}">\n  <url>\n    <loc>https://example.com/</loc>\n    <lastmod>2026-01-01</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n  <url>\n    <loc>https://example.com/catalog?item=12&amp;desc=vacation_hawaii</loc>\n    <changefreq>weekly</changefreq>\n  </url>\n  <url>\n    <loc>https://example.com/catalog?item=73&amp;desc=vacation_new_zealand</loc>\n    <lastmod>2026-12-23</lastmod>\n    <changefreq>weekly</changefreq>\n  </url>\n  <url>\n    <loc>https://example.com/catalog?item=74&amp;desc=vacation_newfoundland</loc>\n    <lastmod>2026-12-23T18:00:15+00:00</lastmod>\n    <priority>0.3</priority>\n  </url>\n  <url>\n    <loc>https://example.com/catalog?item=83&amp;desc=vacation_usa</loc>\n    <lastmod>2026-11-23</lastmod>\n  </url>\n</urlset>\n` }, { kind: 'urlset', valid: true, url_count: 5, errors: [], warnings: [] }),
  sm(2, 'sitemaps.org/protocol.html#index', 'Sitemap index example with gzip children', { sitemap_xml: `${DECL}<sitemapindex xmlns="${NS}">\n  <sitemap>\n    <loc>https://example.com/sitemap1.xml.gz</loc>\n    <lastmod>2026-10-01T18:23:17+00:00</lastmod>\n  </sitemap>\n  <sitemap>\n    <loc>https://example.com/sitemap2.xml.gz</loc>\n    <lastmod>2026-01-01</lastmod>\n  </sitemap>\n</sitemapindex>\n` }, { kind: 'sitemapindex', valid: true, url_count: 2, errors: [], warnings: [] }),
  sm(3, 'sitemaps.org/protocol.html#escaping', 'UTF-8 byte order mark before the XML declaration', { sitemap_xml: `﻿${DECL}<urlset xmlns="${NS}"><url><loc>https://example.com/</loc></url></urlset>\n` }, { kind: 'urlset', valid: true, url_count: 1, errors: [], warnings: [] }),
  sm(4, 'sitemaps.org/protocol.html#escaping', 'Non-ASCII path percent-encoded in loc', { sitemap_xml: `${DECL}<urlset xmlns="${NS}"><url><loc>https://example.com/caf%C3%A9</loc></url></urlset>\n` }, { kind: 'urlset', valid: true, url_count: 1, errors: [], warnings: [] }),
  sm(5, 'sitemaps.org/protocol.html#xmlTagDefinitions', 'Whole sitemap on one line', { sitemap_xml: `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="${NS}"><url><loc>https://example.com/a</loc></url><url><loc>https://example.com/b</loc></url></urlset>` }, { kind: 'urlset', valid: true, url_count: 2, errors: [], warnings: [] }),
  sm(6, 'sitemaps.org/protocol.html#xmlTagDefinitions', 'Namespace prefix on every element is still the sitemap namespace', { sitemap_xml: `${DECL}<sm:urlset xmlns:sm="${NS}"><sm:url><sm:loc>https://example.com/a</sm:loc></sm:url></sm:urlset>\n` }, { kind: 'urlset', valid: true, url_count: 1, errors: [], warnings: [] }),
];

const meta = (n, spec, description, input, expected) => ({ id: `meta-hw-${String(n).padStart(2, '0')}`, category: 'page_meta', spec_ref: spec, description, input: { url: 'https://example.com/', headers: {}, ...input }, expected });
const doc = (head) => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Example page</title>\n${head}\n</head>\n<body><main><h1>Example</h1><p>Text.</p></main></body>\n</html>\n`;
const RM = 'developers.google.com/search/docs/crawling-indexing/robots-meta-tag';
const LD = 'json-ld.org (JSON-LD 1.1); developers.google.com/search/docs/appearance/structured-data';
const META = [
  meta(1, RM, 'X-Robots-Tag value in uppercase', { task: 'noindex', html: doc(''), headers: { 'x-robots-tag': 'NOINDEX' } }, { noindex_googlebot: true, noindex_all: true }),
  meta(2, RM, 'Meta robots says index, X-Robots-Tag says noindex: the more restrictive rule applies', { task: 'noindex', html: doc('<meta name="robots" content="index, follow">'), headers: { 'x-robots-tag': 'noindex' } }, { noindex_googlebot: true, noindex_all: true }),
  meta(3, RM, 'Meta robots with extra spaces and max-snippet', { task: 'noindex', html: doc('<meta name="robots" content=" max-snippet:-1 , noindex ">') }, { noindex_googlebot: true, noindex_all: true }),
  meta(4, RM, 'noimageindex is not noindex', { task: 'noindex', html: doc('<meta name="robots" content="noimageindex">') }, { noindex_googlebot: false, noindex_all: false }),
  meta(5, LD, 'JSON-LD with leading and trailing whitespace and line breaks', { task: 'jsonld', html: doc('<script type="application/ld+json">\n\n  {"@context":"https://schema.org","@type":"WebSite","name":"Example","url":"https://example.com/"}\n\n</script>') }, { valid_json: true, has_schema_context: true, types: ['WebSite'], missing_required: [], invalid_dates: [] }),
  meta(6, LD, 'Product with @type as an array and aggregateRating instead of offers', { task: 'jsonld', html: doc('<script type="application/ld+json">{"@context":"https://schema.org","@type":["Product"],"name":"Example Widget","aggregateRating":{"@type":"AggregateRating","ratingValue":"4.5","reviewCount":"12"}}</script>') }, { valid_json: true, has_schema_context: true, types: ['Product'], missing_required: [], invalid_dates: [] }),
  meta(7, LD, 'Product with an empty offers array counts as missing', { task: 'jsonld', html: doc('<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Example Widget","offers":[]}</script>') }, { valid_json: true, has_schema_context: true, types: ['Product'], missing_required: ['Product.offers|review|aggregateRating'], invalid_dates: [] }),
  meta(8, 'ogp.me#metadata', 'og:image with a query string and uppercase scheme', { task: 'og', html: doc('<meta property="og:title" content="T">\n<meta property="og:type" content="website">\n<meta property="og:image" content="HTTPS://example.com/og.png?v=2">\n<meta property="og:url" content="https://example.com/">') }, { og_image: 'absolute', og_missing_required: [] }),
];

const ans = (n, description, input, expected) => ({ id: `answer-hw-${String(n).padStart(2, '0')}`, category: 'answer_readiness', spec_ref: 'conformance/README.md#answer-readiness-definitions', description, input, expected });
const ANSWER = [
  ans(1, 'Fullwidth question mark', { task: 'question_heading', heading: '配送には何日かかりますか？' }, { is_question: true }),
  ans(2, 'German question with a question mark', { task: 'question_heading', heading: 'Wie lange dauert der Versand?' }, { is_question: true }),
  ans(3, 'Trailing space after the question mark', { task: 'question_heading', heading: 'Do you ship abroad? ' }, { is_question: true }),
  ans(4, '"How it works" is a noun phrase, not a question', { task: 'question_heading', heading: 'How it works' }, { is_question: false }),
  ans(5, '"Who we are" is a noun phrase, not a question', { task: 'question_heading', heading: 'Who we are' }, { is_question: false }),
  ans(6, 'Single word heading "FAQ"', { task: 'question_heading', heading: 'FAQ' }, { is_question: false }),
  ans(7, 'A one-word "Yes." answers a yes or no question directly', { task: 'direct_answer', answer: 'Yes. You can cancel at any time from the billing page.' }, { direct_answer: true }),
  ans(8, 'A one-word "No." answers a yes or no question directly', { task: 'direct_answer', answer: 'No. The free plan does not include team accounts.' }, { direct_answer: true }),
  ans(9, 'Decimal number in the first sentence', { task: 'direct_answer', answer: 'The Pro plan costs 29.50 euros per month. Yearly billing saves two months.' }, { direct_answer: true }),
  ans(10, 'Empty answer', { task: 'direct_answer', answer: '' }, { direct_answer: false }),
  ans(11, 'Answer that starts with "Let\'s"', { task: 'direct_answer', answer: "Let's start with some background on how billing works." }, { direct_answer: false }),
];

export const HANDWRITTEN = [...ROBOTS, ...LLMS, ...SITEMAP, ...META, ...ANSWER];
