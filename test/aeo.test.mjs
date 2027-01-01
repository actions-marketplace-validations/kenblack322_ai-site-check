// llms.txt format and answer readiness checks: unit tests with positive and negative inputs, then the quick check and
// the full scan against fixture/aeo.mjs (bad and good variants).
import { spawn } from 'node:child_process';
import { llmsTxtFormat, llmsTxtLinkCheck, parseLlmsLists, answerReadiness, isQuestion, isDirectAnswer, aiVisibility, LLMS_MANY_LINKS } from '../src/extra.mjs';
import { quickCheck } from '../src/quick.mjs';
import { scanSite } from '../src/scan.mjs';
import { fixPrompt } from '../src/fixes.mjs';
import { htmlToText } from '../src/util.mjs';

let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
const ids = (fs) => new Set(fs.map((f) => f.id));

// ---- llms.txt format ----
const GOOD_LLMS = '# Site\n\n> What it is.\n\nIntro paragraph.\n\n- free list items before the first H2 are allowed\n\n## Pages\n- [A](https://x.com/a): page a\n  - [A1](https://x.com/a/1): sub page\n\n## Optional\n- [B](https://x.com/b): page b\n\n```\n- not a list item inside a code fence\n```\n';
ok(llmsTxtFormat(GOOD_LLMS).length === 0, 'llms good: no findings (intro list, nested link, code fence)');
const BAD_LLMS = '# Site\n\n> s\n\n## Pages\n- [A](https://x.com/a): a\n- [B](https://x.com/b)\n- [C](https://x.com/c) - dash note\n* plain text item\n\n## About\n- Who is it? Someone.\n';
const bf = llmsTxtFormat(BAD_LLMS);
const notLink = bf.find((f) => f.id === 'llms-txt-not-link');
ok(notLink && notLink.sev === 'low' && /2 list item/.test(notLink.title) && /line 9/.test(notLink.detail) && /line 12/.test(notLink.detail), 'llms bad: text list items reported with line numbers');
const noDesc = bf.find((f) => f.id === 'llms-txt-no-descriptions');
ok(noDesc && noDesc.sev === 'info' && /2 of 3/.test(noDesc.title), 'llms bad: links without ": description" counted (empty and dash)');
ok(!ids(bf).has('llms-txt-too-many-links'), 'llms bad: short file is not "too many links"');
const many = '# S\n\n> s\n\n## P\n' + Array.from({ length: LLMS_MANY_LINKS + 1 }, (_, i) => `- [P${i}](https://x.com/p${i}): p`).join('\n');
ok(ids(llmsTxtFormat(many)).has('llms-txt-too-many-links'), `llms: ${LLMS_MANY_LINKS + 1} links reported as too many`);
const enough = '# S\n\n> s\n\n## P\n' + Array.from({ length: LLMS_MANY_LINKS }, (_, i) => `- [P${i}](https://x.com/p${i}): p`).join('\n');
ok(!ids(llmsTxtFormat(enough)).has('llms-txt-too-many-links'), `llms: exactly ${LLMS_MANY_LINKS} links is fine`);
ok(parseLlmsLists(BAD_LLMS).filter((x) => x.link).length === 3, 'llms: parser finds 3 links');
const av = aiVisibility({ html: '', text: '', robotsTxt: '', llmsTxt: BAD_LLMS });
ok(ids(av).has('llms-txt-not-link') && ids(av).has('llms-txt-no-descriptions'), 'aiVisibility runs the llms.txt format rules');
ok(!ids(aiVisibility({ html: '', text: '', robotsTxt: '', llmsTxt: '<!doctype html><html>x</html>' })).has('llms-txt-not-link'), 'aiVisibility: HTML llms.txt is not format-checked');

// ---- llms.txt links ----
const LINKS = '# S\n\n> s\n\n## P\n- [Ok](https://x.com/ok): ok\n- [Moved](https://www.x.com/moved): 301\n- [Gone](https://x.com/gone): 404\n- [Api](/mcp): 405\n- [Other](https://other.org/a): offsite\n- [Dup](https://x.com/ok#top): same page\n- [Mail](mailto:a@x.com): mail\n';
const asked = [];
const fake = async (u) => { asked.push(u); return /gone/.test(u) ? 404 : /mcp/.test(u) ? 405 : /moved/.test(u) ? 301 : 200; };
const lc = await llmsTxtLinkCheck(LINKS, { origin: 'https://x.com', fetchStatus: fake });
ok(lc.checked === 4 && lc.offsite === 1 && !asked.some((u) => /other\.org|mailto/.test(u)), 'links: same-site only, deduped, offsite and mailto not requested');
ok(lc.broken.length === 2 && lc.broken.some((b) => b.status === 404) && lc.broken.some((b) => b.status === 405), 'links: 404 and 405 reported, 200 and 301 pass');
ok(lc.findings[0]?.id === 'llms-txt-broken-links' && lc.findings[0].sev === 'medium' && /documentation page/.test(lc.findings[0].detail), 'links: medium with a hint for endpoints that refuse GET');
const only405 = await llmsTxtLinkCheck('# S\n\n## P\n- [Api](https://x.com/mcp): mcp\n', { origin: 'https://x.com', fetchStatus: async () => 405 });
ok(only405.findings[0]?.sev === 'low', 'links: only 405 is low');
const clean = await llmsTxtLinkCheck('# S\n\n## P\n- [A](https://x.com/a): a\n', { origin: 'https://x.com', fetchStatus: async () => 200 });
ok(clean.findings.length === 0 && clean.checked === 1, 'links: all answering gives no finding');
const thrown = await llmsTxtLinkCheck('# S\n\n## P\n- [A](https://x.com/a): a\n', { origin: 'https://x.com', fetchStatus: async () => { throw new Error('boom'); } });
ok(thrown.broken[0]?.status === 0, 'links: a failing request counts as no answer');
let calls = 0;
const big = '# S\n\n## P\n' + Array.from({ length: 30 }, (_, i) => `- [P${i}](https://x.com/p${i}): p`).join('\n');
const capped = await llmsTxtLinkCheck(big, { origin: 'https://x.com', fetchStatus: async () => { calls++; return 200; } });
ok(calls === 20 && capped.total === 30, 'links: at most 20 requests');

// ---- answer readiness ----
const words = (n) => Array.from({ length: n }, (_, i) => `word${i % 50}`).join(' ');
const page = (body, head = '') => `<html><head>${head}</head><body><nav><ul><li>Home</li><li>Work</li><li>About</li></ul></nav><main>${body}</main></body></html>`;
const text = (html) => htmlToText(html);
const sec = (h, p) => `<h2>${h}</h2><p>${p}</p><p>${words(60)}.</p>`;
const run = (html, url = 'https://x.com/blog/post') => answerReadiness({ html, text: text(html), url });

ok(isQuestion('How long does it take?') && isQuestion('How to migrate a site') && isQuestion('Can I cancel later') && isQuestion('Is it worth it'), 'isQuestion: real questions');
ok(!isQuestion('What we do') && !isQuestion('How it works') && !isQuestion('Who we are') && !isQuestion('Do more with less') && !isQuestion('Pricing'), 'isQuestion: marketing headings are not questions');
ok(isDirectAnswer('Six to ten weeks. It depends on content.') && !isDirectAnswer('In this article we look at timelines.') && !isDirectAnswer('Great question.') && !isDirectAnswer('Want to know more?') && !isDirectAnswer(''), 'isDirectAnswer: direct vs filler');

const statements = page(['Overview', 'Process', 'Pricing', 'Team', 'Results'].map((h) => sec(h, 'We do this work.')).join(''));
ok(ids(run(statements)).has('headings-not-questions'), 'readiness: no question headings reported');
const questions = page(['How long does it take?', 'What does it cost?', 'Process', 'Team'].map((h) => sec(h, 'Six weeks for most sites.')).join('') + '<ul><li>a</li><li>b</li><li>c</li></ul>');
const qf = run(questions);
ok(!ids(qf).has('headings-not-questions') && !ids(qf).has('answer-not-direct'), 'readiness: question headings with direct answers pass');
const indirect = page(['How long does it take?', 'What does it cost?', 'Process', 'Team'].map((h, i) => sec(h, i < 2 ? 'In this article we will look at the many factors that influence the answer.' : 'We do it.')).join(''));
const inf = run(indirect).find((f) => f.id === 'answer-not-direct');
ok(inf && inf.sev === 'info' && /2 of 2/.test(inf.title), 'readiness: indirect answers after question headings reported');
const longFirst = page(['Why is my form not sending?', 'How do I fix it?'].map((h) => sec(h, words(45) + '.')).join('') + `<p>${words(100)}</p>`);
ok(ids(run(longFirst)).has('answer-not-direct'), 'readiness: a 45-word first sentence is not a direct answer');

const ldMod = '<script type="application/ld+json">{"@type":"Article","datePublished":"2026-11-02","dateModified":"2026-12-03"}</script>';
const dnv = run(page(sec('Intro', 'Text.') + sec('More', 'Text.') + `<p>${words(200)}</p>`, ldMod)).find((f) => f.id === 'date-not-visible');
ok(dnv && dnv.sev === 'low', 'readiness: dateModified only in JSON-LD reported as low');
ok(!ids(run(page('<p>Last updated 3 December 2026.</p>' + sec('Intro', 'Text.') + `<p>${words(200)}</p>`, ldMod))).has('date-not-visible'), 'readiness: visible "Last updated" date passes');
const shown = run(page('<p>Published 2 Nov 2026.</p>' + sec('Intro', 'Text.') + `<p>${words(200)}</p>`, ldMod)).find((f) => f.id === 'date-not-visible');
ok(shown && shown.sev === 'info', 'readiness: a date without an "updated" label is only info');
ok(!ids(run(page(sec('Intro', 'Text.') + `<p>${words(300)}</p>`))).has('date-not-visible'), 'readiness: no date in schema, no date finding (article-date-missing covers it)');
for (const d of ['2026-12-03', '03.12.2026', 'December 3, 2026', 'Dec 3rd, 2026', '3 Dec 2026']) ok(!run(page(`<p>Updated ${d}.</p>` + sec('A', 'x.') + `<p>${words(300)}</p>`, ldMod)).some((f) => f.id === 'date-not-visible'), `readiness: date format "${d}" seen`);

const longNoLists = page(['One', 'Two', 'Three'].map((h) => sec(h, words(150))).join(''));
ok(ids(run(longNoLists)).has('facts-not-structured'), 'readiness: long page without lists or tables reported');
ok(!ids(run(longNoLists.replace('</main>', '<table><tr><td>a</td></tr></table></main>'))).has('facts-not-structured'), 'readiness: a table passes');
ok(!ids(run(longNoLists.replace('</main>', '<ol><li>a</li><li>b</li><li>c</li></ol></main>'))).has('facts-not-structured'), 'readiness: a list passes');
ok(ids(run(longNoLists.replace('<main>', '<footer><ul><li>a</li><li>b</li><li>c</li><li>d</li></ul></footer><main>'))).has('facts-not-structured'), 'readiness: footer and nav lists do not count');

// non-content pages: nothing at all
ok(run(statements, 'https://x.com/privacy').length === 0 && run(statements, 'https://x.com/legal/terms').length === 0 && run(statements, 'https://x.com/contact').length === 0, 'readiness: privacy, terms and contact pages skipped');
ok(run(page('<h2>How long?</h2><p>In this article.</p><h2>Why?</h2><p>Great question.</p>')).length === 0, 'readiness: under 250 words nothing is reported');
ok(answerReadiness({}).length === 0, 'readiness: empty input');
ok(['llms-txt-not-link', 'llms-txt-no-descriptions', 'llms-txt-too-many-links', 'llms-txt-broken-links', 'date-not-visible'].every((id) => fixPrompt({ id, title: '' }, 'unknown')), 'fix prompts exist for the new non-info checks');

// ---- quick check and full scan on fixtures ----
const srv = [[4450, 'bad'], [4451, 'good']].map(([p, v]) => spawn(process.execPath, [new URL('../fixture/aeo.mjs', import.meta.url).pathname, String(p), v], { stdio: 'ignore' }));
await new Promise((r) => setTimeout(r, 800));
const NEW = ['llms-txt-not-link', 'llms-txt-no-descriptions', 'llms-txt-too-many-links', 'llms-txt-broken-links', 'headings-not-questions', 'answer-not-direct', 'date-not-visible', 'facts-not-structured'];
try {
  const qb = await quickCheck('http://localhost:4450/', { allowLocal: true });
  for (const id of NEW) ok(ids(qb.findings).has(id), `quick bad: finds ${id}`);
  ok(qb.meta.llmsLinks?.checked === 3 && qb.meta.llmsLinks.broken === 2, 'quick bad: 3 same-site llms.txt links checked, 2 broken (404 and 405)');
  ok(NEW.every((id) => !qb.findings.find((f) => f.id === id && ['critical', 'high'].includes(f.sev))), 'quick bad: new checks are never critical or high');
  const q0 = await quickCheck('http://localhost:4450/', { allowLocal: true, llmsLinkMax: 0 });
  ok(!ids(q0.findings).has('llms-txt-broken-links') && ids(q0.findings).has('llms-txt-not-link'), 'quick: llmsLinkMax 0 skips link requests, keeps format rules');
  const qg = await quickCheck('http://localhost:4451/', { allowLocal: true });
  const fp = qg.findings.filter((f) => NEW.includes(f.id));
  ok(fp.length === 0, `quick good: no false positives (${fp.map((f) => f.id).join(', ') || 'none'})`);
  let sb = null;
  try { sb = await scanSite('http://localhost:4450/', { maxPages: 1, blockExternal: true }); } catch (e) { console.log(`SKIP full scan (${e.message.slice(0, 80)})`); }
  if (sb && sb.meta?.mode !== 'quick') {
    for (const id of NEW) ok(ids(sb.findings).has(id), `scan bad: finds ${id}`);
    const sg = await scanSite('http://localhost:4451/', { maxPages: 1, blockExternal: true });
    const sfp = sg.findings.filter((f) => NEW.includes(f.id));
    ok(sfp.length === 0, `scan good: no false positives (${sfp.map((f) => f.id).join(', ') || 'none'})`);
  }
} finally { srv.forEach((s) => s.kill()); }
console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
