#!/usr/bin/env node
// npx ai-site-check <url>            full browser scan (falls back to quick check if no browser is installed)
// npx ai-site-check <url> --quick    quick check, no browser
// npx ai-site-check <url> --json     machine-readable
// npx ai-site-check mcp              MCP server over stdio for Claude Code, Cursor, Claude Desktop
// Everything runs on your machine. Passive: nothing is submitted to the site.
import { createInterface } from 'node:readline';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { quickCheck, toAiText, QUICK_VERSION } from '../src/quick.mjs';
import { readFileSync } from 'node:fs';
import { makeMcpHandler, forwardToRemote } from '../src/mcp-core.mjs';
import { collectHeaders, makeScope, makeRedactor, HeaderError, HEADERS_ENV } from '../src/headers.mjs';

const REMOTE_TOOLS = JSON.parse(readFileSync(new URL('../src/remote-tools.json', import.meta.url), 'utf8'));

const args = process.argv.slice(2);

async function fullScan(url, { pages = 5, headers = null } = {}) {
  let scanSite, enrich, toHtml;
  try {
    ({ scanSite } = await import('../src/scan.mjs'));
    ({ enrich, toHtml } = await import('../src/report.mjs'));
  } catch { return null; }
  const v = await (await import('../src/quick.mjs')).validateTarget(url);
  if (v.error) return { error: v.error };
  try {
    const outDir = join(tmpdir(), 'ai-site-check', v.host);
    mkdirSync(outDir, { recursive: true });
    const red = makeRedactor(makeScope(v.url, headers));
    const r = red.deep(await scanSite(v.url, { maxPages: pages, outDir, activeForms: false, log: () => {}, headers }));
    if (r.note) return { error: r.note };
    enrich(r);
    const file = join(outDir, 'report.html');
    writeFileSync(file, red.str(toHtml(r)));
    r.reportFile = file;
    return r;
  } catch (e) {
    if (/Executable doesn't exist|browserType\.launch|playwright install/i.test(String(e?.message))) return null;
    throw e;
  }
}

const NO_BROWSER = 'Full scan needs a headless browser, one-time install: npx playwright install chromium-headless-shell. Showing the quick check instead.';

// headers: { name: value } for the target origin only. MCP tools never pass headers (secrets stay out of model context).
async function check(url, { quick = false, pages, headers = null } = {}) {
  const sent = (r) => (r?.meta?.requestHeaders?.length ? `\n\nCustom request headers sent to ${new URL(r.meta.startUrl).origin} only: ${r.meta.requestHeaders.join(', ')} (values hidden)` : '');
  if (!quick) {
    const r = await fullScan(url, { pages, headers });
    if (r) return { r, text: r.error ? `Could not check: ${r.error}` : toAiText(r, { fullScanHint: false }) + sent(r) + (r.reportFile ? `\n\nHTML report: ${r.reportFile}` : '') };
  }
  const r = await quickCheck(url, { headers });
  return { r, text: (quick ? '' : NO_BROWSER + '\n\n') + toAiText(r) + sent(r) };
}

// argv -> { url, quick, json, help, pages, headerFlags }. --header and --pages take a value ("--header X: y" or "--header=X: y").
function parseArgs(argv) {
  const o = { url: null, quick: false, json: false, help: false, pages: 5, headerFlags: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const eq = a.startsWith('--') ? a.indexOf('=') : -1;
    const flag = eq > 0 ? a.slice(0, eq) : a;
    const val = () => (eq > 0 ? a.slice(eq + 1) : argv[++i]);
    if (flag === '--header' || flag === '-H') { const v = val(); if (v === undefined) throw new HeaderError('--header needs a value: --header "Name: value"'); o.headerFlags.push(v); }
    else if (flag === '--pages') o.pages = Number(val());
    else if (a === '--quick') o.quick = true;
    else if (a === '--json') o.json = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else if (!a.startsWith('-') && !o.url) o.url = a;
  }
  return o;
}

// MCP clients and registries (Glama, Smithery) start the binary with stdin as a pipe and no arguments
if (args[0] === 'mcp' || (!args.length && !process.stdin.isTTY)) {
  const handle = makeMcpHandler({
    name: 'ai-site-check',
    title: 'AI Site Check',
    version: QUICK_VERSION,
    instructions: 'Use check_site for a fast check of any public website. Use scan_site_full for a deeper browser scan (several pages, mobile layout, links, accessibility). The other tools (check_meta, ai_crawlers, llms_txt, check_sitemap, generate_schema, webflow_limits and more) are forwarded to the free hosted server https://misharin.dev/mcp. Everything is free and never submits forms.',
    tools: [
      ...REMOTE_TOOLS.map((t) => ({
        ...t,
        run: t.name === 'check_site'
          ? async ({ url }) => toAiText(await quickCheck(String(url)))
          : (args) => forwardToRemote(t.name, args, { version: QUICK_VERSION }),
      })),
      { name: 'scan_site_full', title: 'Full browser scan of a website', description: 'Deeper free scan in a local headless browser: up to 10 pages, rendered content, mobile layout at 375px, broken internal and external links, buttons that 404, accessibility (axe), speed, placeholder text, fake testimonials, forms (markup only, never submitted), backend liveness and exposed keys. Takes 30 to 120 seconds. Returns issues with fix prompts for the builder.', inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'Public website URL' }, pages: { type: 'number', description: 'Max pages to scan, 1 to 10, default 5' } }, required: ['url'] }, annotations: { title: 'Full browser scan of a website', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }, run: async ({ url, pages = 5 }) => (await check(String(url), { pages: Math.min(10, Math.max(1, Number(pages) || 5)) })).text },
    ],
  });
  const rl = createInterface({ input: process.stdin });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n'); return; }
    const out = (await Promise.all((Array.isArray(msg) ? msg : [msg]).map(handle))).filter(Boolean);
    if (out.length) process.stdout.write(JSON.stringify(Array.isArray(msg) ? out : out[0]) + '\n');
  });
} else {
  let opts, headers;
  try {
    opts = parseArgs(args);
    headers = collectHeaders({ flags: opts.headerFlags, env: process.env[HEADERS_ENV] || '' });
  } catch (e) {
    if (!(e instanceof HeaderError)) throw e;
    console.error(`ai-site-check: ${e.message}`);
    process.exit(2);
  }
  const url = opts.url;
  if (!url || opts.help) {
    console.log(`ai-site-check ${QUICK_VERSION}: free launch check for sites built with Lovable, Bolt, v0, Replit, Framer AI, Webflow AI, Cursor

  npx ai-site-check <url>            full browser scan, HTML report saved locally
  npx ai-site-check <url> --quick    quick check without a browser
  npx ai-site-check <url> --json     JSON output
  npx ai-site-check mcp              MCP server (stdio) for Claude Code, Cursor, Claude Desktop

Protected preview or staging:
  --header "Name: value"             extra request header, repeatable, sent only to the checked URL's origin
  ${HEADERS_ENV}              same as newline-separated "Name: value" lines, keeps secrets out of shell history
  Example: ${HEADERS_ENV}="x-vercel-protection-bypass: $SECRET" npx ai-site-check https://my-app-git-x.vercel.app

Claude Code:  claude mcp add site-check -- npx -y ai-site-check mcp
Online:       https://misharin.dev/check/<domain>`);
    process.exit(url ? 0 : 2);
  }
  const red = makeRedactor(Object.keys(headers).length ? makeScope(/^https?:\/\//i.test(url) ? url : `https://${url}`, headers) : null);
  let r, text;
  try {
    ({ r, text } = await check(url, { quick: opts.quick, pages: opts.pages || 5, headers: Object.keys(headers).length ? headers : null }));
  } catch (e) {
    console.error(`ai-site-check: ${red.str(String(e?.message || e))}`);
    process.exit(1);
  }
  const asJson = opts.json;
  console.log(asJson ? JSON.stringify(red.deep(r), null, 2) : red.str(text));
  if (!asJson && !r?.error) console.log('\nUseful? A star helps others find it: https://github.com/kenblack322/ai-site-check');
  process.exit(r?.error ? 1 : 0);
}
