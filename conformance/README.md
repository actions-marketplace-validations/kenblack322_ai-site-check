# AI readiness conformance suite

A public, synthetic test suite for tools that check whether a website is ready for AI crawlers, AI search and AI agents: robots.txt rules for AI crawlers, llms.txt, sitemap.xml, page meta (noindex, canonical, JSON-LD, Open Graph) and answer readiness.

Every case is small and self-contained: an input (a robots.txt, an llms.txt, a sitemap, a page with headers, or a heading) and the verdict the spec gives for it. Expected verdicts are derived from the specifications (RFC 9309, llmstxt.org, sitemaps.org, ogp.me, RFC 6596, Google Search Central documentation), never from the output of a checker. Linters, crawlers, SEO tools, AI agents and researchers can run against it and cite it.

- Version: 1.0.0 (see `SUMMARY.json`)
- Cases: 1614, of which 57 are hand-written edge cases
- Data license: CC0-1.0 (public domain dedication), see `LICENSE` in this folder
- Home: https://github.com/kenblack322/ai-site-check/tree/main/conformance

| Category | Cases | What is tested |
|---|---:|---|
| `robots_txt` | 900 | 858 allowed or blocked verdicts for 22 AI and search crawlers (GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot, Claude-User, PerplexityBot, Google-Extended, Applebot-Extended, CCBot, Bytespider, Meta-ExternalAgent and more), 42 Sitemap record extractions |
| `llms_txt` | 128 | H1, blockquote summary, sections, link items, items without links, links without notes, Optional section, many links, malformed Markdown links |
| `sitemap` | 111 | valid files, wrong or missing namespace, lastmod, changefreq, priority, relative and cross-host URLs, path scope, escaping, duplicates, index files, the 50,000 entry limit, files that are not sitemaps |
| `page_meta` | 245 | noindex in meta tags and X-Robots-Tag (82), canonical (22), JSON-LD syntax, @context, types and required properties (84), Open Graph required properties (57) |
| `answer_readiness` | 230 | question headings (86), direct first sentence (69), whole pages: question headings, lists and tables, machine and visible dates (75) |

## Files

```
conformance/
  cases/<category>.jsonl   one case per line (the data, CC0-1.0)
  SUMMARY.json             counts per category and task
  generate.mjs             deterministic generator: templates and combinations, plus handwritten.mjs
  handwritten.mjs          hand-written edge cases with explicit expected verdicts
  run.mjs                  runner: any tool through an adapter, prints pass, fail and not covered per category
  adapters/ai-site-check.mjs  adapter for ai-site-check (src/ in this repo)
  LICENSE                  CC0-1.0 for the data
```

`node conformance/generate.mjs` rewrites `cases/` and `SUMMARY.json`. The output is byte for byte the same on every run (no clock, no unseeded randomness), so a diff of `cases/` shows exactly what a generator change did.

## Case schema

Each line of a `.jsonl` file is one JSON object:

| Field | Meaning |
|---|---|
| `id` | stable identifier, for example `robots-access-0042` or `robots-hw-09` (`-hw-` marks hand-written cases) |
| `category` | `robots_txt`, `llms_txt`, `sitemap`, `page_meta` or `answer_readiness` |
| `spec_ref` | the rule the verdict comes from, see [Spec references](#spec-references) |
| `description` | one sentence in plain English |
| `input` | the input files and parameters; `input.task` says which question is asked when a category has several |
| `expected` | the verdicts; a tool is compared only on the fields it can answer |

Inputs and expected fields per category and task:

| Category / task | `input` | `expected` |
|---|---|---|
| `robots_txt` / `access` | `robots_txt`, `user_agent` (product token), `path` (path and query) | `allowed` (boolean) |
| `robots_txt` / `sitemaps` | `robots_txt` | `sitemaps`: URLs from Sitemap records, in file order |
| `llms_txt` | `llms_txt` | `h1` (title or null), `h1_ok` (an H1 is the first line), `summary` (blockquote after the H1 or null), `sections` (H2 names in order), `link_count` (link items under H2 sections), `links_without_notes` (no `: notes` after the link), `non_link_items` (list items under H2 sections that are not a link), `optional_links`, `spec_valid` (`h1_ok` and no non-link items) |
| `sitemap` | `sitemap_url` (where the file is served), `sitemap_xml`, or `sitemap_xml_expand` | `kind` (`urlset`, `sitemapindex` or null), `valid`, `url_count` (url or sitemap entries), `errors`, `warnings` (sorted code lists) |
| `page_meta` / `noindex` | `url`, `html`, `headers` (lowercase names) | `noindex_googlebot`, `noindex_all` (applies to every crawler) |
| `page_meta` / `canonical` | `url`, `html`, `headers` | `canonical` (resolved absolute URL or null), `issues` (sorted codes) |
| `page_meta` / `jsonld` | `url`, `html` | `valid_json` (every block parses as JSON); when true also `has_schema_context`, `types` (sorted `@type` of top-level nodes and `@graph` members), `missing_required` (sorted `Type.property`, alternatives joined with `|`), `invalid_dates` (sorted `Type.property`) |
| `page_meta` / `og` | `url`, `html` | `og_image` (`absolute`, `relative` or `missing`), `og_missing_required` (sorted, of og:title, og:type, og:image, og:url) |
| `answer_readiness` / `question_heading` | `heading` | `is_question` |
| `answer_readiness` / `direct_answer` | `answer` (the text after a question heading) | `direct_answer` |
| `answer_readiness` / `page` | `url`, `html` | `question_headings`, `total_headings` (H2 and H3 in the main content), `structured_facts`, `date_machine`, `date_visible` |

`sitemap_xml_expand` keeps size-limit cases small: the file is `prefix`, then `item` repeated `count` times with `{n}` replaced by 1 to `count`, then `suffix`.

Sitemap error codes: `not_well_formed`, `wrong_root`, `wrong_namespace`, `missing_namespace`, `wrong_child`, `loc_missing`, `loc_not_absolute`, `loc_too_long`, `loc_cross_host`, `loc_out_of_scope`, `lastmod_invalid`, `changefreq_invalid`, `priority_invalid`, `too_many_urls`. Warning codes: `duplicate_loc`.

Canonical issue codes: `cross_host`, `multiple_canonicals`, `empty_href`, `canonical_in_body`, `scheme_mismatch`.

## Run it against a tool

Against ai-site-check (this repo):

```sh
npm run conformance              # or: node conformance/run.mjs
node conformance/run.mjs --category robots_txt --verbose
node conformance/run.mjs --json results.json
```

Against any other tool, write an adapter module that exports `evaluate(testCase)` and returns the observed verdicts with the same field names as `expected`. Fields you leave out are not compared, so a tool that only answers `allowed` is scored only on that:

```js
// my-adapter.mjs
export const name = 'my-robots-parser';
export async function evaluate(c) {
  if (c.category === 'robots_txt' && c.input.task === 'access') {
    return { allowed: myParser(c.input.robots_txt).isAllowed(c.input.user_agent, c.input.path) };
  }
  return {}; // not covered
}
```

```sh
node conformance/run.mjs --adapter ./my-adapter.mjs
```

An adapter can also return `{ compare: { label: [expected, observed] } }` when its verdicts need mapping, as `adapters/ai-site-check.mjs` does. Values are compared as JSON with object keys sorted; arrays keep their order, and the expected arrays are sorted where order does not matter. A case passes when every compared field matches, fails when any differs, and is "not covered" when nothing was compared. Pass rate = pass / (pass + fail). `--strict` exits with code 1 on any failure.

The cases are plain JSON Lines, so tools in other languages can read `cases/*.jsonl` directly and skip `run.mjs`.

## Spec references

| `spec_ref` prefix | Source |
|---|---|
| `RFC9309#x.y` | RFC 9309, Robots Exclusion Protocol, section x.y: https://www.rfc-editor.org/rfc/rfc9309 |
| `llmstxt.org#format` | The /llms.txt file proposal, format section: https://llmstxt.org/ |
| `sitemaps.org/protocol.html#...` | Sitemaps XML format 0.9: https://www.sitemaps.org/protocol.html |
| `w3.org/TR/NOTE-datetime` | W3C Date and Time Formats, used by lastmod: https://www.w3.org/TR/NOTE-datetime |
| `developers.google.com/search/docs/crawling-indexing/robots-meta-tag` | Robots meta tag, data-nosnippet and X-Robots-Tag specifications |
| `RFC6596` and `developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls` | The canonical link relation, and how Google reads it |
| `json-ld.org`, `schema.org`, `developers.google.com/search/docs/appearance/structured-data` | JSON-LD 1.1, the schema.org vocabulary and Google's required properties per rich result type |
| `ogp.me#metadata` | The Open Graph protocol, basic metadata |
| `conformance/README.md#answer-readiness-definitions` | The definitions below (there is no external standard) |

How the main rules turn into verdicts:

- robots.txt: groups are one or more user-agent lines (blank lines between them allowed) followed by rules. A crawler uses every group that names its product token, compared case-insensitively and in full (`Claude` does not match `ClaudeBot`, `Google-Extended` does not match `Googlebot`); only without one it uses the `*` groups; with neither, nothing is disallowed. The rule with the most octets wins, Allow wins a tie, an empty value matches nothing. `*` matches any sequence and a final `$` anchors the end. Paths and patterns are normalized before matching: non-ASCII octets percent-encoded, percent-encoded unreserved characters decoded, hex digits uppercased. `/robots.txt` is always allowed. Line ends can be CR, LF or CRLF; a UTF-8 byte order mark at the start is ignored; `#` starts a comment; lines that are not records are ignored, and other records (Sitemap, Crawl-delay, unknown) do not end a group. The generated verdicts come from an independent reference matcher in `generate.mjs` written from these rules; the hand-written cases, including the RFC's own examples, are checked against it on every generation.
- llms.txt: the H1 with the project name is the only required section and comes first. File lists are optional; under an H2 every list item (`-`, `*` or `+`, nested items too) must be a Markdown link, optionally followed by `:` and notes. A link with a title (`[a](url "t")`) is a link. Items before the first H2 and inside code fences are free Markdown. Text after a link that does not start with `:` is not a note. A file with many links stays valid (the format sets no limit).
- sitemap.xml: the root is `urlset` or `sitemapindex` in the namespace `http://www.sitemaps.org/schemas/sitemap/0.9` (exactly; a prefix is allowed), XML names are case-sensitive, `loc` is an absolute URL under 2,048 characters on the same host and scheme as the sitemap and under its directory, `lastmod` is W3C Datetime (a time needs a time zone), `changefreq` is one of the seven lowercase values, `priority` is 0.0 to 1.0, at most 50,000 entries per file. Duplicates are not forbidden by the protocol, so they are a warning.
- noindex: `noindex` and `none` mean not indexed; meta tags named `robots` and the crawler's own name apply, all of them, and the most restrictive wins; in X-Robots-Tag a `name:` prefix limits the directives after it to that crawler.
- JSON-LD: a block that is not valid JSON (RFC 8259) is ignored as a whole. Required properties follow Google's documentation: Product (name, and offers or review or aggregateRating), Event (name, startDate, location), Recipe (name, image), FAQPage (mainEntity), BreadcrumbList (itemListElement), VideoObject (name, thumbnailUrl, uploadDate), LocalBusiness (name, address), JobPosting (title, datePosted, description, hiringOrganization), WebSite (name, url). Article, BlogPosting, NewsArticle and Organization have no required properties, so a missing image or date there is not an error. Date properties are ISO 8601.
- Open Graph: og:title, og:type, og:image and og:url are required; an og:image is `absolute` only with a scheme (a `//host/path` reference is relative).

## Answer readiness definitions

There is no standard for answer readiness, so this suite states its own and keeps every generated case clearly on one side of each line:

- Question heading: ends with `?` or the fullwidth `？`, or starts with an interrogative word or an auxiliary verb followed by the clause it opens ("What does it cost", "Can I cancel at any time"). Noun phrases such as "How it works", "Who we are", "Pricing" or "FAQ" are not questions. "How to ..." headings are left out on purpose.
- Direct answer: the first sentence after the heading is a statement (not a question), is short (the generated direct answers have at most 20 words and the indirect ones over 50), and does not open with a preamble ("In this article", "Great question", "Let's", "Have you ever", "When it comes to"). A one-word "Yes." or "No." is a direct answer to a yes or no question.
- Structured facts: the main content (outside header, nav, footer and aside) has a table, a definition list, or a list with at least 3 items.
- Machine date: JSON-LD `dateModified` or `datePublished`, or an `article:modified_time` or `article:published_time` meta tag. Visible date: a date in the page text (ISO, "12 December 2026", "December 12, 2026") or a `<time>` element with text. A `<time datetime>` with no text is not visible.

## Results for ai-site-check

`npm run conformance` on ai-site-check 0.4.8 with the fixes below (before them in brackets). Pass rate counts only the cases where the checker gives a verdict.

| Category | Cases | Pass | Fail | Not covered | Pass rate |
|---|---:|---:|---:|---:|---:|
| robots_txt | 900 | 900 | 0 | 0 | 100.0% (96.2%) |
| llms_txt | 128 | 128 | 0 | 0 | 100.0% (82.8%) |
| sitemap | 111 | 111 | 0 | 0 | 100.0% (98.2%) |
| page_meta | 245 | 223 | 0 | 22 | 100.0% (85.7%) |
| answer_readiness | 230 | 228 | 2 | 0 | 99.1% (99.1%) |
| total | 1614 | 1590 | 2 | 22 | 99.9% (94.2%) |

What is compared, per category (the rest of `expected` is not covered by ai-site-check):

- robots_txt: `allowed` from `robotsDecision()` in `src/extra.mjs`, `sitemaps` from `parseRobots()` in `src/util.mjs`.
- llms_txt: `h1_ok`, `link_count`, `links_without_notes`, `non_link_items`, `optional_links`, `spec_valid`. Not `h1`, `summary` or `sections`.
- sitemap: only whether a sitemap is found (`kind` is not null). The quick check looks for the root element; it does not validate namespaces, URLs, dates or limits, so most of this category tests other tools.
- page_meta: `noindex_googlebot` and `og_image` through the quick check, every JSON-LD field through `validateJsonLd()`. Canonical is only checked in the browser scan, so those 22 cases are not covered.
- answer_readiness: `is_question`, `direct_answer`, and per page `question_headings`, `structured_facts` and "machine date without a visible date".

Disagreements found and fixed in `src/` (tests in `test/spec.test.mjs`):

- robots.txt: CR-only line endings were read as one line; `/robots.txt` was blocked by `Disallow: /`; paths and patterns were compared without percent-encoding normalization (`%7E` and `~`, `%C3%A9` and `é`, `%3c` and `%3C`). `parseRobots()` also ignored a byte order mark and CR-only line endings.
- noindex: `none` was not treated as noindex, `<meta name="googlebot" content="noindex">` and a second robots meta tag were ignored, and `X-Robots-Tag: otherbot: noindex` was reported as noindex for every crawler. New `noindexFor()` in `src/extra.mjs`.
- llms.txt: an H1 after other text counted as the title; a file with only an H1 (valid, the H1 is the only required section) was reported as malformed for having no links, now an info level `llms-txt-no-links` advice; links with a title (`[a](url "t")`) were counted as plain text items.
- JSON-LD: missing headline, image or datePublished on Article, BlogPosting and NewsArticle, and name or url on Organization, were reported as "required for Google rich results". Google lists no required properties for these types; they are now low severity `jsonld-recommended`.
- sitemap: a root element with a namespace prefix (`<sm:urlset>`) was not found, and `<URLSET>` was accepted (XML names are case-sensitive).

Kept: `isDirectAnswer()` needs two words, so a first sentence of "Yes." or "No." is not counted as a direct answer (cases answer-hw-07 and answer-hw-08). Answer readiness has no external standard, so this stays a documented difference.

## Notes and limits

- All hosts are `example.com`, `example.org`, `example.net` or `.test` names. The only real names are the XML and JSON-LD vocabularies the formats require (sitemaps.org, schema.org). No scraped data, no secrets.
- Questions where the specs are silent or implementations disagree are left out rather than guessed: user-agent values with a version (`GPTBot/1.0`), patterns that do not start with `/` or `*`, other records between two user-agent lines, a `$` in the middle of a pattern, setext H1 headings and ordered lists in llms.txt, an empty urlset, JobPosting without jobLocation.
- A tool can be right and still score "not covered" on a category: the suite asks narrow questions so that a tool is never failed for a check it does not claim to make.

## Cite

AI readiness conformance suite, version 1.0.0, 2026. https://github.com/kenblack322/ai-site-check/tree/main/conformance

## License

The data (`cases/*.jsonl`, `SUMMARY.json`) is dedicated to the public domain under CC0-1.0, see `LICENSE` in this folder. The code (`generate.mjs`, `handwritten.mjs`, `run.mjs`, `adapters/`) is under the MIT license of this repository.
