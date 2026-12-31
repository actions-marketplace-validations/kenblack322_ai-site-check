#!/usr/bin/env node
// Deterministic generator for the AI readiness conformance suite.
// Writes conformance/cases/<category>.jsonl and conformance/SUMMARY.json.
// Expected verdicts come from the specs (RFC 9309, llmstxt.org, sitemaps.org, ogp.me, RFC 6596, Google Search Central
// documentation for robots meta tags and structured data), either by construction or from the independent RFC 9309
// reference matcher below. Nothing here imports or calls the ai-site-check checker.
// Run: node conformance/generate.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HANDWRITTEN } from './handwritten.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const SUITE_VERSION = '1.0.0';
const out = { robots_txt: [], llms_txt: [], sitemap: [], page_meta: [], answer_readiness: [] };
const counters = {};
function add(category, prefix, spec_ref, description, input, expected) {
  counters[prefix] = (counters[prefix] || 0) + 1;
  out[category].push({ id: `${prefix}-${String(counters[prefix]).padStart(4, '0')}`, category, spec_ref, description, input, expected });
}

// ============================================================================================
// robots.txt: independent reference matcher written from RFC 9309
// ============================================================================================
const isHex = (b) => (b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x46) || (b >= 0x61 && b <= 0x66);
const isUnreserved = (v) => (v >= 0x41 && v <= 0x5a) || (v >= 0x61 && v <= 0x7a) || (v >= 0x30 && v <= 0x39) || v === 0x2d || v === 0x2e || v === 0x5f || v === 0x7e;
const hex2 = (v) => v.toString(16).toUpperCase().padStart(2, '0');
// RFC 9309 2.2.2: non-ASCII octets are percent-encoded, percent-encoded unreserved ASCII is decoded, before comparison.
export function refNormalize(s) {
  const b = Buffer.from(String(s), 'utf8');
  let r = '';
  for (let i = 0; i < b.length; i++) {
    if (b[i] === 0x25 && i + 2 < b.length && isHex(b[i + 1]) && isHex(b[i + 2])) {
      const v = parseInt(String.fromCharCode(b[i + 1], b[i + 2]), 16);
      r += isUnreserved(v) ? String.fromCharCode(v) : '%' + hex2(v);
      i += 2;
    } else if (b[i] >= 0x80) r += '%' + hex2(b[i]);
    else r += String.fromCharCode(b[i]);
  }
  return r;
}
// "*" matches any sequence of characters, a final "$" anchors the end (RFC 9309 2.2.3). Set based, no regex.
function refGlob(pat, path) {
  let anchored = false;
  if (pat.endsWith('$')) { anchored = true; pat = pat.slice(0, -1); }
  let pos = new Set([0]);
  for (const ch of pat) {
    const next = new Set();
    if (ch === '*') { const min = Math.min(...pos); for (let k = min; k <= path.length; k++) next.add(k); }
    else for (const p of pos) if (path[p] === ch) next.add(p + 1);
    pos = next;
    if (!pos.size) return false;
  }
  return anchored ? pos.has(path.length) : true;
}
// Groups: one or more user-agent lines (blank lines allowed between them) followed by rules (RFC 9309 2.1, 2.2).
export function refGroups(txt) {
  let s = String(txt);
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  const groups = [];
  let cur = null, afterRule = true;
  for (const raw of s.split(/\r\n|\r|\n/)) {
    const h = raw.indexOf('#');
    const line = (h >= 0 ? raw.slice(0, h) : raw).trim();
    if (!line) continue;
    const m = /^([A-Za-z_-]+)[ \t]*:[ \t]*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'user-agent') {
      if (!cur || afterRule) { cur = { agents: [], rules: [] }; groups.push(cur); afterRule = false; }
      cur.agents.push(val.toLowerCase());
    } else if (key === 'allow' || key === 'disallow') {
      if (cur) { cur.rules.push({ allow: key === 'allow', pattern: val }); afterRule = true; }
    }
  }
  return groups;
}
export function refAllowed(txt, agent, path) {
  if (path === '/robots.txt') return true; // RFC 9309 2.2.2: implicitly allowed
  const groups = refGroups(txt);
  const mine = groups.filter((g) => g.agents.includes(agent.toLowerCase()));
  const use = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  const np = refNormalize(path);
  let best = null;
  for (const g of use) for (const r of g.rules) {
    if (!r.pattern) continue;
    const pp = refNormalize(r.pattern);
    if (!refGlob(pp, np)) continue;
    const len = Buffer.byteLength(pp);
    if (!best || len > best.len || (len === best.len && r.allow && !best.allow)) best = { len, allow: r.allow };
  }
  return !best || best.allow;
}

export const BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'anthropic-ai', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Googlebot', 'Bingbot', 'Applebot', 'Applebot-Extended', 'CCBot', 'Bytespider', 'Meta-ExternalAgent', 'Meta-ExternalFetcher', 'Amazonbot', 'DuckAssistBot', 'cohere-ai', 'MistralAI-User'];

// [name, spec_ref, description, text(T, O), paths]
const R = (name, spec, desc, text, paths) => ({ name, spec, desc, text, paths });
const ROBOTS_TEMPLATES = [
  R('block-all-star', 'RFC9309#2.2.1', 'The * group disallows everything', () => 'User-agent: *\nDisallow: /\n', ['/', '/blog/post', '/robots.txt']),
  R('allow-all-empty-disallow', 'RFC9309#2.2.2', 'An empty Disallow value disallows nothing', () => 'User-agent: *\nDisallow:\n', ['/', '/private/x']),
  R('empty-file', 'RFC9309#2.2.1', 'An empty file has no groups, so everything is allowed', () => '', ['/', '/a/b']),
  R('comments-only', 'RFC9309#2.2.1', 'A file with only comments has no groups', () => '# nothing here\n# only comments\n', ['/', '/x']),
  R('block-target', 'RFC9309#2.2.1', 'Only the named crawler is disallowed', (T) => `User-agent: ${T}\nDisallow: /\n`, ['/', '/docs/a']),
  R('block-target-star-allow', 'RFC9309#2.2.1', 'The named group wins over the * group', (T) => `User-agent: *\nAllow: /\n\nUser-agent: ${T}\nDisallow: /\n`, ['/', '/docs/a']),
  R('star-block-target-allow', 'RFC9309#2.2.1', 'The * group blocks, the named group allows', (T) => `User-agent: *\nDisallow: /\n\nUser-agent: ${T}\nAllow: /\n`, ['/', '/x/y']),
  R('star-block-target-empty', 'RFC9309#2.2.2', 'The * group blocks, the named group has an empty Disallow', (T) => `User-agent: *\nDisallow: /\n\nUser-agent: ${T}\nDisallow:\n`, ['/', '/x/y']),
  R('target-dir', 'RFC9309#2.2.2', 'Directory prefix rule', (T) => `User-agent: ${T}\nDisallow: /private/\n`, ['/private/', '/private/a.html', '/private', '/public/a']),
  R('longest-allow-wins', 'RFC9309#2.2.2', 'The longer Allow overrides the shorter Disallow', (T) => `User-agent: ${T}\nDisallow: /docs/\nAllow: /docs/public/\n`, ['/docs/a', '/docs/public/a', '/docs/publicity']),
  R('longest-disallow-wins', 'RFC9309#2.2.2', 'The longer Disallow overrides the shorter Allow', (T) => `User-agent: ${T}\nAllow: /shop/\nDisallow: /shop/cart\n`, ['/shop/item', '/shop/cart', '/shop/cart/1', '/shop/carton']),
  R('order-independent', 'RFC9309#2.2.2', 'Rule order does not matter, the longest match does', (T) => `User-agent: ${T}\nAllow: /docs/public/\nDisallow: /docs/\n`, ['/docs/a', '/docs/public/a']),
  R('tie-allow-wins', 'RFC9309#2.2.2', 'Equivalent Allow and Disallow: Allow is used', (T) => `User-agent: ${T}\nDisallow: /page\nAllow: /page\n`, ['/page', '/page2', '/other']),
  R('wildcard-ext-anchor', 'RFC9309#2.2.3', 'Wildcard with end anchor', (T) => `User-agent: ${T}\nDisallow: /*.pdf$\n`, ['/a.pdf', '/docs/b.pdf', '/a.pdf?x=1', '/a.pdfx', '/a.PDF']),
  R('wildcard-mid', 'RFC9309#2.2.3', 'Wildcard in the middle of a pattern', (T) => `User-agent: ${T}\nDisallow: /*/drafts/\n`, ['/blog/drafts/1', '/drafts/1', '/blog/x/drafts/', '/blog/draft']),
  R('wildcard-query', 'RFC9309#2.2.3', 'Wildcard before a query string', (T) => `User-agent: ${T}\nDisallow: /*?\n`, ['/search?q=1', '/search', '/?a=b']),
  R('anchor-root-only', 'RFC9309#2.2.3', 'Disallow: /$ blocks only the root', (T) => `User-agent: ${T}\nDisallow: /$\n`, ['/', '/about', '/?x=1']),
  R('allow-root-only', 'RFC9309#2.2.3', 'Allow: /$ with Disallow: / opens only the root', (T) => `User-agent: ${T}\nDisallow: /\nAllow: /$\n`, ['/', '/about']),
  R('trailing-star-redundant', 'RFC9309#2.2.3', 'A trailing * is the same as a plain prefix', (T) => `User-agent: ${T}\nDisallow: /fish*\n`, ['/fish', '/fish.html', '/fishheads/x', '/Fish', '/catfish']),
  R('star-vs-root', 'RFC9309#2.2.2', 'Disallow: /* (2 octets) is longer than Allow: / (1 octet)', (T) => `User-agent: ${T}\nAllow: /\nDisallow: /*\n`, ['/', '/a']),
  R('directive-case', 'RFC9309#2.2', 'Record names are case-insensitive', (T) => `USER-AGENT: ${T}\nDISALLOW: /\n`, ['/', '/a']),
  R('directive-mixed-case', 'RFC9309#2.2', 'Record names in mixed case', (T) => `uSeR-aGeNt: ${T}\ndisallow: /a/\nALLOW: /a/b\n`, ['/a/x', '/a/b', '/c']),
  R('agent-value-lower', 'RFC9309#2.2.1', 'User-agent values match case-insensitively (lowercase)', (T) => `User-agent: ${T.toLowerCase()}\nDisallow: /\n`, ['/']),
  R('agent-value-upper', 'RFC9309#2.2.1', 'User-agent values match case-insensitively (uppercase)', (T) => `User-agent: ${T.toUpperCase()}\nDisallow: /\n`, ['/']),
  R('path-case-sensitive', 'RFC9309#2.2.2', 'Path patterns are case-sensitive', (T) => `User-agent: ${T}\nDisallow: /Private\n`, ['/Private/x', '/private/x', '/PRIVATE']),
  R('bom', 'RFC9309#2.3', 'A UTF-8 byte order mark before the first record', (T) => `﻿User-agent: ${T}\nDisallow: /\n`, ['/', '/a']),
  R('comments-inline', 'RFC9309#2.2', 'Comments after # are ignored, also at the end of records', (T) => `# robots for example.com\nUser-agent: ${T} # our bot\n# full line comment\nDisallow: /secret # keep out\nAllow: /secret/ok#looks like a fragment\n`, ['/secret/x', '/secret/ok', '/public']),
  R('multi-agent-group', 'RFC9309#2.1', 'Several user-agent lines share one group', (T, O) => `User-agent: ${O}\nUser-agent: ${T}\nDisallow: /\n`, ['/', '/a']),
  R('multi-agent-group-blank-line', 'RFC9309#2.2', 'A blank line between user-agent lines does not end the group', (T, O) => `User-agent: ${O}\n\nUser-agent: ${T}\nDisallow: /\n`, ['/']),
  R('merge-groups', 'RFC9309#2.2.1', 'Several groups for the same crawler are combined', (T, O) => `User-agent: ${T}\nDisallow: /a/\n\nUser-agent: ${O}\nDisallow: /\n\nUser-agent: ${T}\nDisallow: /b/\n`, ['/a/1', '/b/1', '/c/1']),
  R('specific-ignores-star', 'RFC9309#2.2.1', 'A crawler with its own group ignores the * group', (T) => `User-agent: *\nDisallow: /private/\nDisallow: /tmp/\n\nUser-agent: ${T}\nDisallow: /tmp/\n`, ['/private/x', '/tmp/x']),
  R('invalid-lines', 'RFC9309#2.2', 'Lines that are not records are ignored', (T) => `User-agent: ${T}\nthis line is not a rule\n:::\nDisallow: /x/\nNoindex: /y/\n`, ['/x/1', '/y/1']),
  R('unknown-records-in-group', 'RFC9309#2.2.4', 'Other records inside a group do not end it', (T) => `User-agent: ${T}\nCrawl-delay: 10\nDisallow: /slow/\nHost: example.com\nDisallow: /tmp/\n`, ['/slow/a', '/tmp/a', '/a']),
  R('sitemap-in-group', 'RFC9309#2.2.4', 'A Sitemap line inside a group does not end it', (T) => `User-agent: ${T}\nDisallow: /a/\nSitemap: https://example.com/sitemap.xml\nDisallow: /b/\n`, ['/a/1', '/b/1', '/c']),
  R('rules-before-agent', 'RFC9309#2.1', 'Rules before the first user-agent line belong to no group', (T, O) => `Disallow: /\n\nUser-agent: ${O}\nDisallow: /o/\n`, ['/', '/o/1']),
  R('no-star-unlisted', 'RFC9309#2.2.1', 'No matching group and no * group: no rules apply', (T, O) => `User-agent: ${O}\nDisallow: /\n`, ['/', '/a']),
  R('prefix-token', 'RFC9309#2.2.1', 'A group for a shorter token does not match a longer product token', (T) => `User-agent: ${T.slice(0, Math.max(3, T.length - 3))}\nDisallow: /\n`, ['/']),
  R('suffix-token', 'RFC9309#2.2.1', 'A group for a longer token does not match a shorter product token', (T) => `User-agent: ${T}-Preview\nDisallow: /\n`, ['/']),
  R('crlf', 'RFC9309#2.2', 'CRLF line endings', (T) => `User-agent: ${T}\r\nDisallow: /a/\r\nAllow: /a/b\r\n`, ['/a/x', '/a/b', '/']),
  R('cr-only', 'RFC9309#2.2', 'CR-only line endings (EOL = CR, LF or CRLF)', (T) => `User-agent: ${T}\rDisallow: /a/\rAllow: /a/b\r`, ['/a/x', '/a/b', '/']),
  R('whitespace', 'RFC9309#2.2', 'Whitespace before records, around the colon and tabs', (T) => `  User-agent :\t${T}\n\tDisallow :   /a/\n`, ['/a/x', '/b']),
  R('no-space-after-colon', 'RFC9309#2.2', 'No space after the colon', (T) => `User-agent:${T}\nDisallow:/a/\n`, ['/a/x', '/b']),
  R('empty-allow-ignored', 'RFC9309#2.2.2', 'An empty Allow value matches nothing', (T) => `User-agent: ${T}\nDisallow: /\nAllow:\n`, ['/', '/a']),
  R('percent-unreserved', 'RFC9309#2.2.2', 'Percent-encoded unreserved characters are decoded before matching', (T) => `User-agent: ${T}\nDisallow: /%7Ejoe/\n`, ['/~joe/index.html', '/%7Ejoe/x', '/%7ejoe/x', '/joe/']),
  R('percent-utf8', 'RFC9309#2.2.2', 'Non-ASCII characters are percent-encoded before matching', (T) => `User-agent: ${T}\nDisallow: /café/\n`, ['/caf%C3%A9/menu', '/café/menu', '/cafe/menu']),
  R('percent-reserved-kept', 'RFC9309#2.2.2', 'Percent-encoded reserved characters stay encoded', (T) => `User-agent: ${T}\nDisallow: /a%2Fb\n`, ['/a%2Fb', '/a/b']),
  R('robots-txt-implicit', 'RFC9309#2.2.2', '/robots.txt is implicitly allowed', () => 'User-agent: *\nDisallow: /robots.txt\nDisallow: /\n', ['/robots.txt', '/']),
];

function genRobots() {
  const seen = new Set();
  ROBOTS_TEMPLATES.forEach((tpl, ti) => {
    for (let k = 0; k < 4; k++) {
      const T = BOTS[(ti * 5 + k * 7) % BOTS.length];
      const O = BOTS[(ti * 5 + k * 7 + 3) % BOTS.length];
      let X = BOTS[(ti * 5 + k * 7 + 11) % BOTS.length];
      if (X === T || X === O) X = 'ExampleBot';
      const txt = tpl.text(T, O);
      const checks = [...tpl.paths.map((p) => [T, p]), [O, tpl.paths[0]], [X, tpl.paths[0]]];
      for (const [agent, path] of checks) {
        const key = `${txt}\u0000${agent.toLowerCase()}\u0000${path}`;
        if (seen.has(key)) continue;
        seen.add(key);
        add('robots_txt', 'robots-access', path === '/robots.txt' ? 'RFC9309#2.2.2' : tpl.spec, `${tpl.desc}. ${agent} requests ${JSON.stringify(path)}.`, { task: 'access', robots_txt: txt, user_agent: agent, path }, { allowed: refAllowed(txt, agent, path) });
      }
    }
  });
  // Sitemap records (sitemaps.org "Specifying the Sitemap location in your robots.txt file", RFC 9309 2.2.4)
  const S = [
    ['single sitemap at the end', (h) => `User-agent: *\nDisallow: /tmp/\n\nSitemap: https://${h}/sitemap.xml\n`, (h) => [`https://${h}/sitemap.xml`]],
    ['two sitemaps', (h) => `Sitemap: https://${h}/sitemap-pages.xml\nSitemap: https://${h}/sitemap-posts.xml\nUser-agent: *\nAllow: /\n`, (h) => [`https://${h}/sitemap-pages.xml`, `https://${h}/sitemap-posts.xml`]],
    ['sitemap inside a group', (h) => `User-agent: GPTBot\nDisallow: /a/\nSitemap: https://${h}/s.xml\nDisallow: /b/\n`, (h) => [`https://${h}/s.xml`]],
    ['lowercase record name', (h) => `sitemap: https://${h}/sitemap.xml\n`, (h) => [`https://${h}/sitemap.xml`]],
    ['uppercase record name', (h) => `SITEMAP: https://${h}/sitemap.xml\n`, (h) => [`https://${h}/sitemap.xml`]],
    ['trailing comment', (h) => `Sitemap: https://${h}/sitemap.xml # main sitemap\n`, (h) => [`https://${h}/sitemap.xml`]],
    ['no space after colon', (h) => `Sitemap:https://${h}/sitemap.xml\n`, (h) => [`https://${h}/sitemap.xml`]],
    ['byte order mark before the sitemap record', (h) => `﻿Sitemap: https://${h}/sitemap.xml\nUser-agent: *\nDisallow:\n`, (h) => [`https://${h}/sitemap.xml`]],
    ['no sitemap record', () => 'User-agent: *\nDisallow: /private/\n', () => []],
    ['sitemap index on another host', (h) => `Sitemap: https://cdn.${h}/sitemaps/index.xml\n`, (h) => [`https://cdn.${h}/sitemaps/index.xml`]],
    ['CRLF line endings', (h) => `User-agent: *\r\nDisallow:\r\nSitemap: https://${h}/sitemap.xml\r\n`, (h) => [`https://${h}/sitemap.xml`]],
    ['leading whitespace', (h) => `   Sitemap: https://${h}/sitemap.xml\n`, (h) => [`https://${h}/sitemap.xml`]],
    ['commented out sitemap', (h) => `# Sitemap: https://${h}/old.xml\nSitemap: https://${h}/new.xml\n`, (h) => [`https://${h}/new.xml`]],
    ['gzip sitemap', (h) => `Sitemap: https://${h}/sitemap.xml.gz\n`, (h) => [`https://${h}/sitemap.xml.gz`]],
  ];
  for (const h of ['example.com', 'www.example.org', 'shop.example.test']) for (const [d, t, e] of S) add('robots_txt', 'robots-sitemaps', 'RFC9309#2.2.4; sitemaps.org/protocol.html#submit_robots', `Sitemap records: ${d}`, { task: 'sitemaps', robots_txt: t(h) }, { sitemaps: e(h) });
}

// ============================================================================================
// llms.txt (llmstxt.org): built from parts, expected values computed from the parts
// ============================================================================================
const ITEM = {
  L: (i) => ({ lines: [`- [Page ${i}](https://example.com/docs/page-${i}.md): what page ${i} covers`], link: 1 }),
  N: (i) => ({ lines: [`- [Page ${i}](https://example.com/docs/page-${i}.md)`], link: 1, nonotes: 1 }),
  D: (i) => ({ lines: [`- [Page ${i}](https://example.com/docs/page-${i}.md) - a dash, not a colon`], link: 1, nonotes: 1 }),
  T: (i) => ({ lines: [`- Plain text item number ${i} without a link`], nonlink: 1 }),
  S: (i) => ({ lines: [`* [Page ${i}](https://example.com/docs/page-${i}.md): star bullet`], link: 1 }),
  P: (i) => ({ lines: [`+ [Page ${i}](https://example.com/docs/page-${i}.md): plus bullet`], link: 1 }),
  R: (i) => ({ lines: [`- [Page ${i}](/docs/page-${i}.md): relative URL`], link: 1 }),
  B: (i) => ({ lines: [`- [Page ${i}](https://example.com/docs/page-${i}.md: missing closing parenthesis`], nonlink: 1 }),
  W: (i) => ({ lines: [`- [Page ${i}] (https://example.com/docs/page-${i}.md): space between text and URL`], nonlink: 1 }),
  E: (i) => ({ lines: [`- See [page ${i}](https://example.com/docs/page-${i}.md) for details`], nonlink: 1 }),
  I: (i) => ({ lines: [`  - [Sub page ${i}](https://example.com/docs/sub-${i}.md): nested item`], link: 1 }),
  C: (i) => ({ lines: ['```', `- not a list item ${i}, inside a code fence`, '```'] }),
  H: (i) => ({ lines: [`### Subsection ${i}`] }),
};
const SECTION_SETS = [
  [['Docs', 'LLL']], [['Docs', 'LN'], ['Optional', 'LL']], [['Docs', 'LT']], [['Docs', 'SPL']], [['Docs', 'LDN']],
  [['Docs', 'LII']], [['Docs', 'LB']], [['Docs', 'WEL']], [['Docs', 'LCL']], [['API', 'RR'], ['Examples', 'L'], ['Optional', 'N']],
  [], [['Docs', '']], [['Docs', 'TT']], [['Optional', 'LT']], [['Docs', 'L'], ['Guides', 'NNN']], [['Docs', 'L'.repeat(120)]],
  [['Docs', 'N'.repeat(40)]], [['Docs', 'LHL']],
];
function buildLlms({ title, summary, details, sections }) {
  const L = [];
  let i = 0;
  if (title === 'after-intro') L.push('Intro text before the title.', '', '# Example Docs');
  else if (title === 'ok') L.push('# Example Docs');
  else if (title === 'nospace') L.push('#Example Docs');
  else if (title === 'h2') L.push('## Example Docs');
  const hasH1 = title === 'ok' || title === 'after-intro';
  if (summary) L.push('', '> Example Docs is a synthetic project used in conformance tests.');
  if (details) L.push('', 'Some details about the project, in plain Markdown.', '', '- A free list item before the first H2 section is allowed');
  const e = { h1: hasH1 ? 'Example Docs' : null, h1_ok: title === 'ok', summary: hasH1 && summary ? 'Example Docs is a synthetic project used in conformance tests.' : null, sections: [], link_count: 0, links_without_notes: 0, non_link_items: 0, optional_links: 0 };
  for (const [name, kinds] of sections) {
    L.push('', `## ${name}`, '');
    e.sections.push(name);
    for (const k of kinds) {
      const it = ITEM[k](++i);
      L.push(...it.lines);
      e.link_count += it.link || 0;
      e.links_without_notes += it.nonotes || 0;
      e.non_link_items += it.nonlink || 0;
      if (name === 'Optional') e.optional_links += it.link || 0;
    }
  }
  if (title === 'h2') e.sections.unshift('Example Docs');
  e.spec_valid = e.h1_ok && e.non_link_items === 0;
  return { text: L.join('\n') + '\n', expected: e };
}
function genLlms() {
  const describe = (t, s, d, set) => `${{ ok: 'H1 title', 'after-intro': 'H1 after a paragraph', none: 'no H1', nospace: '"#Title" without a space (not a heading)', h2: 'H2 instead of H1' }[t]}${s ? ', summary blockquote' : ''}${d ? ', details' : ''}; sections: ${set.length ? set.map(([n, k]) => `${n} [${k.length > 12 ? `${k.length} items` : k.split('').join(',') || 'empty'}]`).join(' ') : 'none'}`;
  for (const set of SECTION_SETS) for (const summary of [true, false]) for (const details of [true, false]) {
    const { text, expected } = buildLlms({ title: 'ok', summary, details, sections: set });
    add('llms_txt', 'llms', 'llmstxt.org#format', describe('ok', summary, details, set), { llms_txt: text }, expected);
  }
  const few = [SECTION_SETS[0], SECTION_SETS[1], SECTION_SETS[2], SECTION_SETS[9], SECTION_SETS[10], SECTION_SETS[4]];
  for (const title of ['after-intro', 'none', 'nospace', 'h2']) for (const set of few) for (const summary of [true, false]) {
    const { text, expected } = buildLlms({ title, summary, details: false, sections: set });
    add('llms_txt', 'llms', 'llmstxt.org#format', describe(title, summary, false, set), { llms_txt: text }, expected);
  }
}

// ============================================================================================
// sitemap.xml (sitemaps.org protocol 0.9)
// ============================================================================================
const NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const DECL = '<?xml version="1.0" encoding="UTF-8"?>\n';
const urlEl = (loc, extra = '') => `  <url>\n    <loc>${loc}</loc>${extra}\n  </url>`;
const smEl = (loc, extra = '') => `  <sitemap>\n    <loc>${loc}</loc>${extra}\n  </sitemap>`;
const urlset = (items, ns = `xmlns="${NS}"`, decl = DECL) => `${decl}<urlset${ns ? ' ' + ns : ''}>\n${items.join('\n')}\n</urlset>\n`;
const smindex = (items, ns = `xmlns="${NS}"`) => `${DECL}<sitemapindex${ns ? ' ' + ns : ''}>\n${items.join('\n')}\n</sitemapindex>\n`;
const SM_URL = 'https://example.com/sitemap.xml';
const smExp = (kind, count, errors = [], warnings = []) => ({ kind, valid: kind !== null && errors.length === 0, url_count: count, errors: [...new Set(errors)].sort(), warnings: [...new Set(warnings)].sort() });
function genSitemap() {
  const S = 'sitemaps.org/protocol.html';
  const pages = (n, extra = () => '') => Array.from({ length: n }, (_, i) => urlEl(`https://example.com/page-${i + 1}`, extra(i)));
  // valid lastmod formats (W3C Datetime)
  const goodDates = ['2026', '2026-12', '2026-12-01', '2026-12-01T10:30+01:00', '2026-12-01T10:30:15Z', '2026-12-01T10:30:15.25-05:00'];
  for (const n of [1, 3, 10]) for (const d of goodDates) add('sitemap', 'sitemap', `${S}#lastmoddef; w3.org/TR/NOTE-datetime`, `${n} URL(s) with lastmod ${d}`, { sitemap_url: SM_URL, sitemap_xml: urlset(pages(n, () => `\n    <lastmod>${d}</lastmod>`)) }, smExp('urlset', n));
  const badDates = ['2026/12/01', '01-12-2026', '2026-13-01', '2026-12-01T10:30', '2026-12-01 10:30:00', 'yesterday', '', '2026-12-1'];
  for (const n of [1, 4]) for (const d of badDates) add('sitemap', 'sitemap', `${S}#lastmoddef; w3.org/TR/NOTE-datetime`, `${n} URL(s), lastmod "${d}" is not W3C Datetime`, { sitemap_url: SM_URL, sitemap_xml: urlset(pages(n, (i) => (i === 0 ? `\n    <lastmod>${d}</lastmod>` : ''))) }, smExp('urlset', n, ['lastmod_invalid']));
  for (const f of ['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never']) add('sitemap', 'sitemap', `${S}#changefreqdef`, `changefreq ${f}`, { sitemap_url: SM_URL, sitemap_xml: urlset(pages(2, () => `\n    <changefreq>${f}</changefreq>`)) }, smExp('urlset', 2));
  for (const f of ['sometimes', 'Daily', 'every day', '1d']) add('sitemap', 'sitemap', `${S}#changefreqdef`, `changefreq "${f}" is not an allowed value`, { sitemap_url: SM_URL, sitemap_xml: urlset(pages(2, (i) => (i ? '' : `\n    <changefreq>${f}</changefreq>`))) }, smExp('urlset', 2, ['changefreq_invalid']));
  for (const p of ['0.0', '0.5', '1.0', '1', '0.85']) add('sitemap', 'sitemap', `${S}#prioritydef`, `priority ${p}`, { sitemap_url: SM_URL, sitemap_xml: urlset(pages(2, () => `\n    <priority>${p}</priority>`)) }, smExp('urlset', 2));
  for (const p of ['1.5', '-0.1', 'high', '2']) add('sitemap', 'sitemap', `${S}#prioritydef`, `priority "${p}" is outside 0.0 to 1.0`, { sitemap_url: SM_URL, sitemap_xml: urlset(pages(2, (i) => (i ? '' : `\n    <priority>${p}</priority>`))) }, smExp('urlset', 2, ['priority_invalid']));
  // namespaces
  const wrongNs = [['xmlns="http://www.example.com/schemas/sitemap/0.84"', 'wrong_namespace', 'a namespace other than the sitemaps.org 0.9 one'], ['xmlns="https://www.sitemaps.org/schemas/sitemap/0.9"', 'wrong_namespace', 'https instead of http in the namespace'], ['xmlns="http://www.sitemaps.org/schemas/sitemap/0.9/"', 'wrong_namespace', 'trailing slash in the namespace'], ['', 'missing_namespace', 'no xmlns attribute']];
  for (const [ns, code, d] of wrongNs) {
    add('sitemap', 'sitemap', `${S}#xmlTagDefinitions`, `urlset with ${d}`, { sitemap_url: SM_URL, sitemap_xml: urlset(pages(3), ns) }, smExp('urlset', 3, [code]));
    add('sitemap', 'sitemap', `${S}#index`, `sitemapindex with ${d}`, { sitemap_url: SM_URL, sitemap_xml: smindex([smEl('https://example.com/sitemap-1.xml'), smEl('https://example.com/sitemap-2.xml')], ns) }, smExp('sitemapindex', 2, [code]));
  }
  add('sitemap', 'sitemap', `${S}#xmlTagDefinitions`, 'Extra extension namespaces next to the sitemap namespace are allowed', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/a', '\n    <image:image><image:loc>https://example.com/a.jpg</image:loc></image:image>')], `xmlns="${NS}" xmlns:image="https://example.org/schemas/sitemap-image/1.1"`) }, smExp('urlset', 1));
  add('sitemap', 'sitemap', `${S}#xmlTagDefinitions`, 'No XML declaration (it is optional in XML 1.0)', { sitemap_url: SM_URL, sitemap_xml: urlset(pages(2), undefined, '') }, smExp('urlset', 2));
  add('sitemap', 'sitemap', `${S}#xmlTagDefinitions`, 'A comment between the declaration and the root element', { sitemap_url: SM_URL, sitemap_xml: urlset(pages(2), undefined, DECL + '<!-- generated by a static site tool -->\n') }, smExp('urlset', 2));
  // loc
  for (const [loc, d] of [['/about', 'root-relative'], ['about', 'path-relative'], ['example.com/about', 'no scheme'], ['//example.com/about', 'protocol-relative']]) {
    add('sitemap', 'sitemap', `${S}#locdef`, `loc is ${d} (${loc})`, { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/'), urlEl(loc)]) }, smExp('urlset', 2, ['loc_not_absolute']));
  }
  for (const [loc, d] of [['https://example.org/about', 'another domain'], ['https://www.example.com/about', 'www host while the sitemap is on the bare host'], ['https://shop.example.com/about', 'a subdomain'], ['http://example.com/about', 'http while the sitemap is on https']]) {
    add('sitemap', 'sitemap', `${S}#location`, `loc on ${d}`, { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/'), urlEl(loc)]) }, smExp('urlset', 2, ['loc_cross_host']));
  }
  add('sitemap', 'sitemap', `${S}#location`, 'Sitemap in /catalog/ lists a URL outside /catalog/', { sitemap_url: 'https://example.com/catalog/sitemap.xml', sitemap_xml: urlset([urlEl('https://example.com/catalog/shirts'), urlEl('https://example.com/images/logo.png')]) }, smExp('urlset', 2, ['loc_out_of_scope']));
  add('sitemap', 'sitemap', `${S}#location`, 'Sitemap in /catalog/ lists only URLs under /catalog/', { sitemap_url: 'https://example.com/catalog/sitemap.xml', sitemap_xml: urlset([urlEl('https://example.com/catalog/shirts'), urlEl('https://example.com/catalog/hats/red')]) }, smExp('urlset', 2));
  add('sitemap', 'sitemap', `${S}#location`, 'Sitemap at the root may list any path on the host', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/catalog/shirts'), urlEl('https://example.com/a/b/c/d')]) }, smExp('urlset', 2));
  add('sitemap', 'sitemap', `${S}#escaping`, 'Unescaped & in loc makes the XML not well-formed', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/list?a=1&b=2')]) }, smExp('urlset', 1, ['not_well_formed']));
  add('sitemap', 'sitemap', `${S}#escaping`, 'Escaped &amp; in loc is correct', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/list?a=1&amp;b=2')]) }, smExp('urlset', 1));
  add('sitemap', 'sitemap', `${S}#escaping`, 'Unescaped < in loc makes the XML not well-formed', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/a<b')]) }, smExp('urlset', 1, ['not_well_formed']));
  add('sitemap', 'sitemap', `${S}#escaping`, 'Missing closing tag for url', { sitemap_url: SM_URL, sitemap_xml: `${DECL}<urlset xmlns="${NS}">\n  <url>\n    <loc>https://example.com/</loc>\n</urlset>\n` }, smExp('urlset', 1, ['not_well_formed']));
  for (const n of [2, 5]) add('sitemap', 'sitemap', `${S}#locdef`, `${n} identical loc values (duplicates are not forbidden, but redundant)`, { sitemap_url: SM_URL, sitemap_xml: urlset([...pages(1), ...Array.from({ length: n }, () => urlEl('https://example.com/dup'))]) }, smExp('urlset', n + 1, [], ['duplicate_loc']));
  add('sitemap', 'sitemap', `${S}#locdef`, 'url element without loc', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/'), '  <url>\n    <lastmod>2026-12-01</lastmod>\n  </url>']) }, smExp('urlset', 2, ['loc_missing']));
  add('sitemap', 'sitemap', `${S}#locdef`, 'loc of 2000 characters (under the limit)', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/' + 'a'.repeat(2000 - 20))]) }, smExp('urlset', 1));
  add('sitemap', 'sitemap', `${S}#locdef`, 'loc of 2100 characters (over the 2,048 limit)', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/' + 'a'.repeat(2100 - 20))]) }, smExp('urlset', 1, ['loc_too_long']));
  // index files
  for (const n of [1, 3, 20]) add('sitemap', 'sitemap', `${S}#index`, `Sitemap index with ${n} child sitemap(s)`, { sitemap_url: SM_URL, sitemap_xml: smindex(Array.from({ length: n }, (_, i) => smEl(`https://example.com/sitemap-${i + 1}.xml`, '\n    <lastmod>2026-12-01</lastmod>'))) }, smExp('sitemapindex', n));
  add('sitemap', 'sitemap', `${S}#index`, 'Sitemap index with url children instead of sitemap children', { sitemap_url: SM_URL, sitemap_xml: smindex([urlEl('https://example.com/a')]) }, smExp('sitemapindex', 0, ['wrong_child']));
  add('sitemap', 'sitemap', `${S}#xmlTagDefinitions`, 'urlset with sitemap children instead of url children', { sitemap_url: SM_URL, sitemap_xml: urlset([smEl('https://example.com/sitemap-1.xml')]) }, smExp('urlset', 0, ['wrong_child']));
  add('sitemap', 'sitemap', `${S}#index`, 'Sitemap index with a bad lastmod', { sitemap_url: SM_URL, sitemap_xml: smindex([smEl('https://example.com/sitemap-1.xml', '\n    <lastmod>12/01/2026</lastmod>')]) }, smExp('sitemapindex', 1, ['lastmod_invalid']));
  add('sitemap', 'sitemap', `${S}#index`, 'Sitemap index with a relative loc', { sitemap_url: SM_URL, sitemap_xml: smindex([smEl('/sitemap-1.xml')]) }, smExp('sitemapindex', 1, ['loc_not_absolute']));
  add('sitemap', 'sitemap', `${S}#index`, 'Sitemap index child on another host', { sitemap_url: SM_URL, sitemap_xml: smindex([smEl('https://example.org/sitemap-1.xml')]) }, smExp('sitemapindex', 1, ['loc_cross_host']));
  // size limits through the expand form
  const exp = (count, kind) => ({ sitemap_url: SM_URL, sitemap_xml_expand: kind === 'urlset'
    ? { prefix: `${DECL}<urlset xmlns="${NS}">\n`, item: '<url><loc>https://example.com/p/{n}</loc></url>\n', count, suffix: '</urlset>\n' }
    : { prefix: `${DECL}<sitemapindex xmlns="${NS}">\n`, item: '<sitemap><loc>https://example.com/sitemaps/{n}.xml</loc></sitemap>\n', count, suffix: '</sitemapindex>\n' } });
  for (const [count, kind] of [[50000, 'urlset'], [50001, 'urlset'], [60000, 'urlset'], [50000, 'sitemapindex'], [50001, 'sitemapindex']]) add('sitemap', 'sitemap', `${S}#index`, `${kind} with ${count} entries (limit is 50,000)`, exp(count, kind), smExp(kind, count, count > 50000 ? ['too_many_urls'] : []));
  // not sitemaps
  add('sitemap', 'sitemap', `${S}#xmlTagDefinitions`, 'An HTML page served at /sitemap.xml', { sitemap_url: SM_URL, sitemap_xml: '<!doctype html><html><head><title>Not found</title></head><body><h1>Page not found</h1></body></html>' }, smExp(null, 0, ['wrong_root']));
  add('sitemap', 'sitemap', `${S}#xmlTagDefinitions`, 'Empty body', { sitemap_url: SM_URL, sitemap_xml: '' }, smExp(null, 0, ['not_well_formed']));
  add('sitemap', 'sitemap', `${S}#xmlTagDefinitions`, 'RSS feed served at /sitemap.xml', { sitemap_url: SM_URL, sitemap_xml: `${DECL}<rss version="2.0"><channel><title>Example</title><link>https://example.com/</link><item><link>https://example.com/a</link></item></channel></rss>\n` }, smExp(null, 0, ['wrong_root']));
  add('sitemap', 'sitemap', `${S}#xmlTagDefinitions`, 'Root element name in uppercase (XML is case-sensitive)', { sitemap_url: SM_URL, sitemap_xml: `${DECL}<URLSET xmlns="${NS}">\n${urlEl('https://example.com/')}\n</URLSET>\n` }, smExp(null, 0, ['wrong_root']));
  // combined errors
  add('sitemap', 'sitemap', S, 'Relative loc and bad lastmod in one file', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('/a', '\n    <lastmod>2026/12/01</lastmod>'), urlEl('https://example.com/b')]) }, smExp('urlset', 2, ['loc_not_absolute', 'lastmod_invalid']));
  add('sitemap', 'sitemap', S, 'Wrong namespace and a priority out of range', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/a', '\n    <priority>5</priority>')], 'xmlns="http://www.example.com/schemas/sitemap/0.84"') }, smExp('urlset', 1, ['wrong_namespace', 'priority_invalid']));
  add('sitemap', 'sitemap', S, 'Duplicate URLs and a cross-host URL', { sitemap_url: SM_URL, sitemap_xml: urlset([urlEl('https://example.com/a'), urlEl('https://example.com/a'), urlEl('https://example.org/b')]) }, smExp('urlset', 3, ['loc_cross_host'], ['duplicate_loc']));
}

// ============================================================================================
// page meta: noindex, canonical, JSON-LD, Open Graph
// ============================================================================================
const page = (head, body = '<main><h1>Example page</h1><p>Example content for a conformance test page.</p></main>') => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Example page</title>\n${head}\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
function genMeta() {
  const RM = 'developers.google.com/search/docs/crawling-indexing/robots-meta-tag';
  // [label, head html, noindex for Googlebot, noindex for every crawler]
  const metas = [
    ['no robots meta', '', false, false],
    ['robots index, follow', '<meta name="robots" content="index, follow">', false, false],
    ['robots noindex', '<meta name="robots" content="noindex">', true, true],
    ['robots NOINDEX, FOLLOW in uppercase', '<meta name="ROBOTS" content="NOINDEX, FOLLOW">', true, true],
    ['robots none (equals noindex, nofollow)', '<meta name="robots" content="none">', true, true],
    ['robots nofollow only', '<meta name="robots" content="nofollow">', false, false],
    ['robots all', '<meta name="robots" content="all">', false, false],
    ['robots noarchive, nosnippet', '<meta name="robots" content="noarchive, nosnippet">', false, false],
    ['content before name', '<meta content="noindex" name="robots">', true, true],
    ['googlebot noindex', '<meta name="googlebot" content="noindex">', true, false],
    ['bingbot noindex', '<meta name="bingbot" content="noindex">', false, false],
    ['two robots tags, the second says noindex', '<meta name="robots" content="index, follow">\n<meta name="robots" content="noindex">', true, true],
    ['description mentions noindex', '<meta name="description" content="How to use noindex on a page">', false, false],
  ];
  const headers = [
    ['no X-Robots-Tag', null, false, false],
    ['X-Robots-Tag: noindex', 'noindex', true, true],
    ['X-Robots-Tag: none', 'none', true, true],
    ['X-Robots-Tag: index, follow', 'index, follow', false, false],
    ['X-Robots-Tag: googlebot: noindex', 'googlebot: noindex', true, false],
    ['X-Robots-Tag: otherbot: noindex', 'otherbot: noindex', false, false],
  ];
  for (const [ml, mh, mg, ma] of metas) for (const [hl, hv, hg, ha] of headers) {
    add('page_meta', 'meta-noindex', RM, `${ml}; ${hl}`, { task: 'noindex', url: 'https://example.com/', html: page(mh), headers: hv === null ? {} : { 'x-robots-tag': hv } }, { noindex_googlebot: mg || hg, noindex_all: ma || ha });
  }
  // canonical (RFC 6596, Google canonicalization docs)
  const CAN = 'RFC6596; developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls';
  for (const pu of ['https://example.com/products/blue-shirt', 'https://example.org/docs/intro']) {
    const o = new URL(pu).origin;
    const cs = [
      ['no canonical', '', {}, null, []],
      ['self-referencing absolute canonical', `<link rel="canonical" href="${pu}">`, {}, pu, []],
      ['relative canonical (resolved against the page URL)', `<link rel="canonical" href="${new URL(pu).pathname}">`, {}, pu, []],
      ['canonical to another URL on the same host', `<link rel="canonical" href="${o}/main">`, {}, `${o}/main`, []],
      ['canonical to another host', `<link rel="canonical" href="https://other.example.net${new URL(pu).pathname}">`, {}, `https://other.example.net${new URL(pu).pathname}`, ['cross_host']],
      ['two different canonicals', `<link rel="canonical" href="${pu}">\n<link rel="canonical" href="${o}/other">`, {}, null, ['multiple_canonicals']],
      ['empty href', '<link rel="canonical" href="">', {}, null, ['empty_href']],
      ['canonical in a Link header', '', { link: `<${pu}>; rel="canonical"` }, pu, []],
      ['Link header and link element disagree', `<link rel="canonical" href="${pu}">`, { link: `<${o}/other>; rel="canonical"` }, null, ['multiple_canonicals']],
      ['canonical to http while the page is https', `<link rel="canonical" href="${pu.replace('https:', 'http:')}">`, {}, pu.replace('https:', 'http:'), ['scheme_mismatch']],
    ];
    for (const [d, h, hd, canon, issues] of cs) add('page_meta', 'meta-canonical', CAN, `${d} (${pu})`, { task: 'canonical', url: pu, html: page(h), headers: hd }, { canonical: canon, issues: [...issues].sort() });
    add('page_meta', 'meta-canonical', CAN, `canonical link in <body> is ignored (${pu})`, { task: 'canonical', url: pu, html: page('', `<main><link rel="canonical" href="${o}/other"><p>Body text.</p></main>`) , headers: {} }, { canonical: null, issues: ['canonical_in_body'] });
  }
  // JSON-LD (JSON syntax per RFC 8259, @context per JSON-LD 1.1, required properties per Google structured data docs)
  const LD = 'json-ld.org (JSON-LD 1.1); schema.org; developers.google.com/search/docs/appearance/structured-data';
  const TYPES = {
    Product: [{ name: 'Example Widget', image: 'https://example.com/w.jpg', offers: { '@type': 'Offer', price: '19.00', priceCurrency: 'EUR' } }, [['name'], ['offers', 'review', 'aggregateRating']]],
    Event: [{ name: 'Example Meetup', startDate: '2026-12-01T19:00:00+01:00', location: { '@type': 'Place', name: 'Example Hall', address: 'Example Street 1, Example City' } }, [['name'], ['startDate'], ['location']]],
    Recipe: [{ name: 'Example Soup', image: 'https://example.com/soup.jpg', recipeIngredient: ['water', 'salt'] }, [['name'], ['image']]],
    FAQPage: [{ mainEntity: [{ '@type': 'Question', name: 'Is it free?', acceptedAnswer: { '@type': 'Answer', text: 'Yes.' } }] }, [['mainEntity']]],
    BreadcrumbList: [{ itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.com/' }, { '@type': 'ListItem', position: 2, name: 'Docs', item: 'https://example.com/docs' }] }, [['itemListElement']]],
    VideoObject: [{ name: 'Example video', thumbnailUrl: 'https://example.com/t.jpg', uploadDate: '2026-11-02', description: 'A demo.' }, [['name'], ['thumbnailUrl'], ['uploadDate']]],
    LocalBusiness: [{ name: 'Example Bakery', address: { '@type': 'PostalAddress', streetAddress: 'Example Street 1' } }, [['name'], ['address']]],
    JobPosting: [{ title: 'Example Engineer', datePosted: '2026-12-01', description: '<p>Build things.</p>', hiringOrganization: { '@type': 'Organization', name: 'Example Inc' }, jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressCountry: 'NL' } } }, [['title'], ['datePosted'], ['description'], ['hiringOrganization']]],
    WebSite: [{ name: 'Example', url: 'https://example.com/' }, [['name'], ['url']]],
    // Google lists no required properties for these types: removing a property is not an error.
    Article: [{ headline: 'Example headline', image: 'https://example.com/a.jpg', datePublished: '2026-11-02', author: { '@type': 'Person', name: 'Ana Example' } }, [], ['headline', 'image', 'datePublished']],
    BlogPosting: [{ headline: 'Example post', image: 'https://example.com/b.jpg', datePublished: '2026-11-02' }, [], ['image', 'datePublished']],
    NewsArticle: [{ headline: 'Example news', image: 'https://example.com/n.jpg', datePublished: '2026-11-02' }, [], ['image']],
    Organization: [{ name: 'Example Inc', url: 'https://example.com/', logo: 'https://example.com/logo.png' }, [], ['name', 'url']],
    Person: [{ name: 'Ana Example' }, [], ['name']],
  };
  const ldCase = (desc, blocks, exp) => add('page_meta', 'meta-jsonld', LD, desc, { task: 'jsonld', url: 'https://example.com/', html: page(blocks.map((b) => `<script type="application/ld+json">${b}</script>`).join('\n')) }, exp);
  const ok = (types, missing = [], extra = {}) => ({ valid_json: true, has_schema_context: true, types: [...types].sort(), missing_required: [...missing].sort(), invalid_dates: [], ...extra });
  for (const [t, [base, req, optional = []]] of Object.entries(TYPES)) {
    const obj = { '@context': 'https://schema.org', '@type': t, ...base };
    ldCase(`${t} with all required properties`, [JSON.stringify(obj)], ok([t]));
    ldCase(`${t} with all required properties inside @graph`, [JSON.stringify({ '@context': 'https://schema.org', '@graph': [{ '@type': t, ...base }] })], ok([t]));
    for (const alts of req) {
      const o = { ...obj };
      for (const k of alts) delete o[k];
      ldCase(`${t} without ${alts.join(' or ')} (required by Google)`, [JSON.stringify(o)], ok([t], [`${t}.${alts.join('|')}`]));
    }
    for (const k of optional) {
      const o = { ...obj };
      delete o[k];
      ldCase(`${t} without ${k} (recommended, not required, by Google)`, [JSON.stringify(o)], ok([t]));
    }
  }
  for (const [ctx, d] of [['http://schema.org', 'http'], ['https://schema.org/', 'trailing slash'], [{ '@vocab': 'https://schema.org/' }, '@vocab object'], [['https://schema.org', { ex: 'https://example.com/ns#' }], 'array']]) {
    ldCase(`@context as ${d}`, [JSON.stringify({ '@context': ctx, '@type': 'WebSite', name: 'Example', url: 'https://example.com/' })], ok(['WebSite']));
  }
  ldCase('No @context', [JSON.stringify({ '@type': 'WebSite', name: 'Example', url: 'https://example.com/' })], ok(['WebSite'], [], { has_schema_context: false }));
  ldCase('@context is another vocabulary', [JSON.stringify({ '@context': 'https://example.com/vocab', '@type': 'WebSite', name: 'Example', url: 'https://example.com/' })], ok(['WebSite'], [], { has_schema_context: false }));
  const broken = [
    ['trailing comma', '{"@context":"https://schema.org","@type":"Organization","name":"Example Inc",}'],
    ['single quotes', "{'@context':'https://schema.org','@type':'Organization','name':'Example Inc'}"],
    ['unquoted keys', '{"@context":"https://schema.org",type:"Organization"}'],
    ['JavaScript comment inside', '{"@context":"https://schema.org", /* org */ "@type":"Organization","name":"Example Inc"}'],
    ['truncated block', '{"@context":"https://schema.org","@type":"Organization","name":"Exam'],
    ['raw line break inside a string', '{"@context":"https://schema.org","@type":"Organization","name":"Example\nInc"}'],
    ['two objects without an array', '{"@context":"https://schema.org","@type":"Organization","name":"A"}{"@context":"https://schema.org","@type":"WebSite","name":"B","url":"https://example.com/"}'],
    ['empty block', ''],
  ];
  for (const [d, raw] of broken) ldCase(`Broken JSON: ${d}`, [raw], { valid_json: false });
  ldCase('One valid and one broken block', [JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Example', url: 'https://example.com/' }), '{"@context":"https://schema.org",'], { valid_json: false });
  ldCase('Top-level array of two nodes', [JSON.stringify([{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Example', url: 'https://example.com/' }, { '@context': 'https://schema.org', '@type': 'Product', name: 'Example Widget', offers: { '@type': 'Offer', price: '1' } }])], ok(['Product', 'WebSite']));
  ldCase('Three blocks, one type each', ['WebSite', 'Recipe', 'Person'].map((t) => JSON.stringify({ '@context': 'https://schema.org', '@type': t, ...TYPES[t][0] })), ok(['Person', 'Recipe', 'WebSite']));
  for (const [k, t, v, bad] of [['startDate', 'Event', '2026-12-01', false], ['startDate', 'Event', 'December 1, 2026', true], ['startDate', 'Event', '01/12/2026', true], ['uploadDate', 'VideoObject', '2026-11-02T08:00:00Z', false], ['uploadDate', 'VideoObject', '2 Nov 2026', true], ['datePosted', 'JobPosting', '2026-12-01T09:00:00+01:00', false], ['datePosted', 'JobPosting', '1.12.2026', true]]) {
    ldCase(`${t}.${k} "${v}"${bad ? ' is not ISO 8601' : ''}`, [JSON.stringify({ '@context': 'https://schema.org', '@type': t, ...TYPES[t][0], [k]: v })], ok([t], [], { invalid_dates: bad ? [`${t}.${k}`] : [] }));
  }
  // Open Graph (ogp.me): og:title, og:type, og:image, og:url are required
  const OG = 'ogp.me#metadata';
  const imgs = [['absolute https', 'https://example.com/og.png', 'absolute'], ['absolute http', 'http://example.com/og.png', 'absolute'], ['protocol-relative', '//cdn.example.com/og.png', 'relative'], ['root-relative', '/og.png', 'relative'], ['path-relative', 'images/og.png', 'relative'], ['empty', '', 'missing'], ['missing', null, 'missing']];
  for (const [d, v, state] of imgs) for (let mask = 0; mask < 8; mask++) {
    const tags = [];
    const missing = [];
    if (mask & 1) tags.push('<meta property="og:title" content="Example page">'); else missing.push('og:title');
    if (mask & 2) tags.push('<meta property="og:type" content="website">'); else missing.push('og:type');
    if (v !== null) tags.push(`<meta property="og:image" content="${v}">`);
    if (state === 'missing') missing.push('og:image');
    if (mask & 4) tags.push('<meta property="og:url" content="https://example.com/">'); else missing.push('og:url');
    add('page_meta', 'meta-og', OG, `og:image ${d}; ${missing.length ? 'missing ' + missing.join(', ') : 'all four required properties present'}`, { task: 'og', url: 'https://example.com/', html: page(tags.join('\n')) }, { og_image: state, og_missing_required: missing.sort() });
  }
}

// ============================================================================================
// answer readiness (definitions in README: this suite's own, plainly stated)
// ============================================================================================
const SENT = [
  'The team plans each project in short weekly cycles.', 'Every page is checked for speed and clarity before launch.', 'Clients get a shared board with tasks and owners.',
  'Designs start as rough sketches and become full layouts.', 'Content is written with the client and edited for plain language.', 'Images are compressed and served in modern formats.',
  'The build uses a small set of reusable components.', 'Forms send messages to a shared inbox and a backup address.', 'Search settings are set for every page and template.',
  'Training covers editing pages, adding posts and changing menus.', 'Support continues for a month after the site goes live.', 'Larger changes are scoped and priced as a new phase.',
];
const para = (n, off = 0) => Array.from({ length: n }, (_, i) => SENT[(i + off) % SENT.length]).join(' ');
function genAnswer() {
  const AR = 'conformance/README.md#answer-readiness-definitions';
  const topics = ['shipping', 'the free plan', 'a website migration', 'the API', 'data export', 'the mobile app', 'team accounts', 'invoices'];
  const q = [
    (x) => [`How long does ${x} take?`, true], (x) => [`What is ${x}?`, true], (x) => [`Is ${x} included in every plan?`, true], (x) => [`What does ${x} cost`, true],
    (x) => [`Can I cancel ${x} at any time`, true], (x) => [`Why is ${x} slow?`, true], (x) => [`${x[0].toUpperCase() + x.slice(1)} pricing`, false], (x) => [`About ${x}`, false],
    (x) => [`${x[0].toUpperCase() + x.slice(1)} in three steps`, false], (x) => [`Our approach to ${x}`, false],
  ];
  for (const x of topics) for (const f of q) {
    const [h, isQ] = f(x);
    add('answer_readiness', 'answer-heading', AR, `Heading "${h}"`, { task: 'question_heading', heading: h }, { is_question: isQ });
  }
  const direct = [
    (x) => [`${x[0].toUpperCase() + x.slice(1)} takes two to five working days. Orders placed on a Friday start on Monday.`, true],
    (x) => [`Yes, ${x} is included in every paid plan. The free plan has a limited version.`, true],
    (x) => [`${x[0].toUpperCase() + x.slice(1)} costs 9 euros per month, billed yearly.`, true],
    (x) => [`In this article we will look at ${x} from several angles before we answer.`, false],
    (x) => [`Great question! Many teams ask about ${x}.`, false],
    (x) => [`Have you ever wondered how ${x} works? Read on.`, false],
    (x) => [`When it comes to ${x}, there are many things to consider.`, false],
    (x) => [`${x[0].toUpperCase() + x.slice(1)} depends on ${Array.from({ length: 12 }, (_, i) => ['the plan', 'the region', 'the season', 'the carrier', 'the size', 'the weight'][i % 6]).join(', ')}, and on several other factors that we explain in detail in the sections below this one.`, false],
  ];
  for (const x of topics) for (const f of direct) {
    const [a, d] = f(x);
    add('answer_readiness', 'answer-direct', AR, `First sentence: "${a.slice(0, 70)}${a.length > 70 ? '...' : ''}"`, { task: 'direct_answer', answer: a }, { direct_answer: d });
  }
  // page level
  const STRUCT = {
    none: ['', false], table: ['<table><tr><th>Plan</th><th>Price</th></tr><tr><td>Basic</td><td>9 euros</td></tr><tr><td>Pro</td><td>29 euros</td></tr></table>', true],
    ul5: ['<ul>' + ['Plan', 'Design', 'Build', 'Test', 'Launch'].map((s) => `<li>${s}</li>`).join('') + '</ul>', true], ol3: ['<ol><li>Sign up</li><li>Connect your domain</li><li>Publish</li></ol>', true],
    dl: ['<dl><dt>Basic</dt><dd>9 euros</dd><dt>Pro</dt><dd>29 euros</dd></dl>', true], ul2: ['<ul><li>Basic</li><li>Pro</li></ul>', false], footer: ['', false],
  };
  const MACHINE = { none: '', jsonld: '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"Guide","dateModified":"2026-12-12"}</script>', meta: '<meta property="article:published_time" content="2026-11-02T08:00:00Z">' };
  const VISIBLE = { none: ['', false], iso: ['<p>Last updated 2026-12-12.</p>', true], long: ['<p>Last updated 12 December 2026.</p>', true], us: ['<p>Updated December 12, 2026.</p>', true], time: ['<p>Updated <time datetime="2026-12-12">12 December 2026</time>.</p>', true], timeempty: ['<p><time datetime="2026-12-12"></time></p>', false] };
  const QH = ['How long does a project take?', 'What does a website cost?', 'Can we edit the site ourselves?', 'Who owns the finished site?'];
  const NH = ['Project timeline', 'Pricing', 'Editing and training', 'Ownership'];
  const buildPage = (qn, st, ma, vi) => {
    const secs = [0, 1, 2, 3].map((i) => `<h2>${i < qn ? QH[i] : NH[i]}</h2>\n<p>${para(14, i * 3)}</p>${i === 1 ? STRUCT[st][0] : ''}`);
    return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Guide</title>\n${MACHINE[ma]}\n</head>\n<body>\n<header><nav><ul><li><a href="/">Home</a></li><li><a href="/work">Work</a></li><li><a href="/about">About</a></li><li><a href="/blog">Blog</a></li></ul></nav></header>\n<main>\n<h1>A guide to working with us</h1>\n${VISIBLE[vi][0]}\n<p>${para(6, 5)}</p>\n${secs.join('\n')}\n</main>\n<footer>${st === 'footer' ? '<ul><li>Privacy</li><li>Terms</li><li>Imprint</li><li>Cookies</li></ul>' : '<p>Example Studio</p>'}</footer>\n</body>\n</html>\n`;
  };
  const pageCase = (qn, st, ma, vi) => add('answer_readiness', 'answer-page', AR, `Page: ${qn} of 4 H2 headings are questions; facts: ${st}; machine date: ${ma}; visible date: ${vi}`, { task: 'page', url: 'https://example.com/guide', html: buildPage(qn, st, ma, vi) }, { question_headings: qn, total_headings: 4, structured_facts: STRUCT[st][1], date_machine: ma !== 'none', date_visible: VISIBLE[vi][1] });
  for (const st of Object.keys(STRUCT)) for (const qn of [0, 4]) pageCase(qn, st, 'none', 'none');
  for (const ma of Object.keys(MACHINE)) for (const vi of Object.keys(VISIBLE)) pageCase(2, 'table', ma, vi);
  for (const qn of [1, 2, 3]) pageCase(qn, 'ul5', 'jsonld', 'long');
  // deterministic mix (mulberry32)
  let seed = 20261231;
  const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (o) => { const k = Object.keys(o); return k[Math.floor(rnd() * k.length)]; };
  for (let i = 0; i < 40; i++) pageCase(Math.floor(rnd() * 5), pick(STRUCT), pick(MACHINE), pick(VISIBLE));
}

// ============================================================================================
genRobots();
genLlms();
genSitemap();
genMeta();
genAnswer();

// hand-written edge cases; robots expectations are cross-checked against the reference matcher
for (const c of HANDWRITTEN) {
  if (c.category === 'robots_txt' && c.input.task === 'access') {
    const ref = refAllowed(c.input.robots_txt, c.input.user_agent, c.input.path);
    if (ref !== c.expected.allowed) throw new Error(`reference matcher disagrees with hand-written case ${c.id}`);
  }
  out[c.category].push(c);
}
const ids = new Set();
for (const list of Object.values(out)) for (const c of list) { if (ids.has(c.id)) throw new Error(`duplicate id ${c.id}`); ids.add(c.id); }

mkdirSync(join(HERE, 'cases'), { recursive: true });
const summary = { suite: 'ai-readiness-conformance', version: SUITE_VERSION, generator: 'conformance/generate.mjs', license: 'CC0-1.0', total: 0, handwritten: 0, categories: {} };
for (const [cat, list] of Object.entries(out)) {
  writeFileSync(join(HERE, 'cases', `${cat}.jsonl`), list.map((c) => JSON.stringify(c)).join('\n') + '\n');
  const tasks = {};
  for (const c of list) { const t = c.input.task || 'file'; tasks[t] = (tasks[t] || 0) + 1; }
  const hw = list.filter((c) => c.id.includes('-hw-')).length;
  summary.categories[cat] = { cases: list.length, handwritten: hw, tasks };
  summary.total += list.length;
  summary.handwritten += hw;
}
writeFileSync(join(HERE, 'SUMMARY.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`wrote ${summary.total} cases (${summary.handwritten} hand-written)`);
for (const [cat, s] of Object.entries(summary.categories)) console.log(`  ${cat}: ${s.cases}`);
