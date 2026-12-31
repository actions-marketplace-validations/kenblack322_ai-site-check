<p align="right">English · <a href="https://github.com/kenblack322/ai-site-check/blob/main/README.zh-CN.md">简体中文</a></p>

<p align="center">
  <a href="https://github.com/kenblack322/ai-site-check">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/kenblack322/ai-site-check/main/assets/brand/logo-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/kenblack322/ai-site-check/main/assets/brand/logo-light.svg">
      <img alt="AI Site Check" src="https://raw.githubusercontent.com/kenblack322/ai-site-check/main/assets/brand/logo-light.svg" width="446" height="80">
    </picture>
  </a>
</p>

<p align="center"><b>Free MCP server and CLI that checks a website before launch: dead backends, broken forms, leaked keys, AI crawler access, llms.txt, sitemap, plus Webflow redirect CSV and CMS CSV validation.</b></p>

<p align="center">
  <img alt="npx ai-site-check example.com --quick: real terminal output with score and issues" src="https://raw.githubusercontent.com/kenblack322/ai-site-check/main/assets/readme/cli-demo.gif" width="900">
</p>

[![npm](https://img.shields.io/npm/v/ai-site-check)](https://www.npmjs.com/package/ai-site-check) [![license: MIT](https://img.shields.io/npm/l/ai-site-check)](LICENSE) [![GitHub stars](https://img.shields.io/github/stars/kenblack322/ai-site-check?style=flat)](https://github.com/kenblack322/ai-site-check/stargazers) [![Glama](https://glama.ai/mcp/servers/kenblack322/ai-site-check/badges/score.svg)](https://glama.ai/mcp/servers/kenblack322/ai-site-check) [![mcptry](https://mcptry.com/badge/dev.misharin/ai-site-check)](https://mcptry.com/servers/dev.misharin/ai-site-check)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-kenblack322-ai-site-check-5f3d69dd/badge.svg)](https://www.tensorblock.co/mcp/servers/github-kenblack322-ai-site-check-5f3d69dd)
[![AI Site Check MCP on mcprush](https://mcprush.com/badge/ai-site-check-mcp/compact.svg)](https://mcprush.com/to/ai-site-check-mcp?ref=badge)

Built for sites made with Lovable, Bolt, v0, Replit, Framer AI, Webflow or Cursor, and works on any public site. It is also an MCP tool for Webflow redirects and CMS import: `webflow_redirects_validate` checks a 301 redirect CSV for loops, chains and duplicates before a Webflow import and returns a clean CSV, and `check_cms_csv` finds Webflow CMS CSV import errors (missing Name, bad slugs, wrong field formats, plan limits) before you import. See [Webflow tools](#webflow-tools).

CLI and MCP server. Full list of automated checks: https://misharin.dev/tools/checks

**Run it on your preview deployment before merging, not only on production.** See [Check the preview before you ship](#check-the-preview-before-you-ship).

**Jump to:** [Install](#install) · [Install in your AI](#install-in-your-ai) · [What it finds](#what-it-finds) · [Use](#use) · [MCP](#mcp) · [MCP tools](#mcp-tools) · [Webflow tools](#webflow-tools) · [GitHub Action](#github-action) · [Preview checks](#check-the-preview-before-you-ship) · [Privacy](#privacy) · [Development](#development)

## Install

| Where | Command |
| --- | --- |
| CLI (npx) | `npx ai-site-check yoursite.com` |
| Claude Code plugin | `/plugin install site-check --marketplace kenblack322/ai-site-check` |
| Claude Code MCP (local) | `claude mcp add site-check -- npx -y ai-site-check mcp` |
| Remote MCP, no install | `https://misharin.dev/mcp` |
| Web, nothing to install | https://misharin.dev/tools/site-check |

## Install in your AI

The remote server `https://misharin.dev/mcp` is free, read-only, needs no API key and no sign-in (Streamable HTTP, 14 tools). The local server (`npx -y ai-site-check mcp`) has 15: the same 14 plus `scan_site_full`. All tools are listed in [MCP tools](#mcp-tools).

[![Install in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=ai-site-check&config=eyJ1cmwiOiJodHRwczovL21pc2hhcmluLmRldi9tY3AifQ%3D%3D) [![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_Server-0098FF)](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522ai-site-check%2522%252C%2522type%2522%253A%2522http%2522%252C%2522url%2522%253A%2522https%253A%252F%252Fmisharin.dev%252Fmcp%2522%257D)

| Client | Command or setting |
| --- | --- |
| Claude (claude.ai, Desktop) | Settings, Connectors, Add custom connector, paste `https://misharin.dev/mcp`, sign-in: none |
| Claude Code | `claude mcp add --transport http ai-site-check https://misharin.dev/mcp` |
| VS Code | `code --add-mcp '{"name":"ai-site-check","type":"http","url":"https://misharin.dev/mcp"}'` |
| Cursor | `~/.cursor/mcp.json`: `{"mcpServers":{"ai-site-check":{"url":"https://misharin.dev/mcp"}}}` |
| Gemini CLI | `gemini mcp add --transport http --scope user ai-site-check https://misharin.dev/mcp`, or `gemini extensions install https://github.com/kenblack322/ai-site-check` |
| Codex CLI | `codex mcp add ai-site-check --url https://misharin.dev/mcp` |
| Cline | `{"mcpServers":{"ai-site-check":{"type":"streamableHttp","url":"https://misharin.dev/mcp"}}}` |
| Any client, local | `npx -y ai-site-check mcp` |

Steps for ChatGPT, Windsurf, Zed, Goose, LM Studio, Continue, JetBrains and more: https://misharin.dev/tools/install-mcp

## What it finds

What makes an AI-built site lose customers or look unfinished:

- **Backend offline**: the Supabase project behind the site is paused or deleted, so sign-ups and forms fail while the site still opens.
- **Forms that send nothing**: the form shows "Thanks, we'll be in touch" but the site has no code that sends data anywhere.
- **Exposed secret keys**: Stripe, OpenAI, Anthropic, Resend, Supabase service_role and more, shipped to the browser.
- **Builder leftovers**: default title, favicon, social image and X handle left by the builder, placeholder text, noindex, missing meta and sitemap.
- **Consent and analytics**: trackers without a cookie banner, tracking that fires before consent (tested in a real browser, Google Consent Mode aware), Google Analytics installed twice, GTM without a dataLayer.
- **Structured data**: invalid JSON-LD, missing fields Google requires per type, non ISO dates, FAQ schema that is not visible on the page.
- **Images**: heavy files, JPG/PNG that should be WebP, images far larger than shown, no srcset, no lazy loading, a lazy hero image.
- **Accessibility and markup**: keyboard traps and invisible focus (tested by pressing Tab), duplicate ids, render-blocking scripts, default Webflow form messages.
- **AI visibility**: AI search bots blocked in robots.txt, missing or broken llms.txt (list items that are not links, links without a description, more than 80 links, linked pages that do not answer a GET), hidden instructions aimed at AI assistants (prompt injection), articles without date or author, no sameAs profiles, blog without RSS, keyword stuffing.
- **Answer readiness** (suggestions, content pages only): share of H2/H3 headings phrased as questions, question headings not followed by a short direct answer, update date only in JSON-LD and not visible on the page, long pages without lists or tables.
- **Full scan only**: all pages in a real browser, mobile layout at 375px, broken links and buttons, accessibility (axe), speed.

Every issue comes with a prompt you can paste into your builder. Read-only: nothing is ever submitted to the site, robots.txt is respected.

## Use

```bash
npx ai-site-check yoursite.com            # full browser scan, HTML report saved locally
npx ai-site-check yoursite.com --quick    # quick check, no browser
npx ai-site-check yoursite.com --json
```

The full scan needs a headless browser once: `npx playwright install chromium-headless-shell`. Without it you get the quick check.

**Protected preview or staging.** Send extra request headers with `--header "Name: value"` (repeatable) or, better for secrets, the `AI_SITE_CHECK_HEADERS` environment variable with one `Name: value` per line, so the value stays out of shell history:

```bash
AI_SITE_CHECK_HEADERS="x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET" \
  npx ai-site-check https://my-branch-myteam.vercel.app
npx ai-site-check https://staging.example.com --header "Authorization: Basic $STAGING_BASIC"
```

Headers go only to the origin of the URL you check (scheme, host and port): homepage, robots.txt, sitemap, own JS bundles and the browser's requests to that origin. Third-party hosts, CDNs, Supabase and DNS lookups, redirects to another origin and the hosted server at misharin.dev never get them. Output, JSON and the HTML report show only the header names, never the values. Header names must be valid HTTP tokens, and values with line breaks are refused.

## Use with Claude

**Claude Code plugin** (MCP servers plus a skill that checks your site and fixes the issues in your code):

```
/plugin install site-check --marketplace kenblack322/ai-site-check
```

Then just ask: *"check mysite.com before launch"*, *"why do my Lovable form submissions not arrive?"*, *"audit the SEO and schema of this page and fix it"*.

**Claude Desktop extension**: download `ai-site-check-<version>.mcpb` from the [latest release](https://github.com/kenblack322/ai-site-check/releases/latest) and double-click it. No config files.

**Claude.ai and other MCP clients**: add the remote server `https://misharin.dev/mcp`.

## MCP

Remote, no install (Claude Code):

```bash
claude mcp add --transport http site-check https://misharin.dev/mcp
```

Local (Claude Code, Cursor, Claude Desktop):

```json
{ "mcpServers": { "site-check": { "command": "npx", "args": ["-y", "ai-site-check", "mcp"] } } }
```

### MCP tools

The hosted server at `https://misharin.dev/mcp` has 14 tools. The local server has 15: the same 14 plus `scan_site_full`. All are read-only.

| Tool | What it does | Web version |
| --- | --- | --- |
| `check_site` | Checks a website before launch: score from 0 to 100 and a list of issues, each with a fix prompt for your builder | [Free website check before launch](https://misharin.dev/tools/site-check) |
| `scan_site_full` | Local server only. Full scan of all pages in a real browser: mobile layout, broken links and buttons, accessibility (axe), speed. Falls back to the quick check when no browser is installed | none, runs on your machine |
| `check_meta` | Checks the SEO meta tags, Open Graph and Twitter card of one page | [Open Graph and meta tag tester](https://misharin.dev/tools/og-preview) |
| `generate_schema` | Creates JSON-LD schema markup to paste into Webflow or any site head | [JSON-LD schema generator](https://misharin.dev/tools/schema-generator) |
| `webflow_limits` | Looks up Webflow CMS limits per plan and other Webflow limits, each with an official source | [Webflow limits per plan](https://misharin.dev/webflow/limits) |
| `ai_crawlers` | Shows whether GPTBot, ClaudeBot, PerplexityBot and other AI bots may crawl a site | [AI crawler checker](https://misharin.dev/tools/ai-crawler-checker) |
| `llms_txt` | Validates a site's llms.txt against the llmstxt.org format | [llms.txt generator](https://misharin.dev/tools/llms-txt-generator) |
| `check_sitemap` | Validates an XML sitemap and samples its URLs for 404s, redirects and noindex | [XML sitemap validator](https://misharin.dev/tools/sitemap-validator) |
| `llms_full` | Generates an llms-full.txt from the pages in a site's sitemap | [llms-full.txt generator](https://misharin.dev/tools/llms-full-txt-generator) |
| `detect_builder` | Tells what website builder, CMS or framework a site is made with and shows the evidence | [Website builder detector](https://misharin.dev/tools/website-builder-detector) |
| `supabase_status` | Tests whether the Supabase project behind a site is paused or deleted | [Supabase paused project checker](https://misharin.dev/tools/supabase-project-checker) |
| `security_check` | Passive security check: subdomain takeover, exposed keys, readable .git and .env files, source maps | [Website security check](https://misharin.dev/tools/security-check) |
| `compare_sites` | Compares two websites side by side with the same passive checks | [Compare two websites](https://misharin.dev/tools/compare-sites) |
| `webflow_redirects_validate` | Validates a Webflow 301 redirect CSV before import and returns a clean CSV | [Webflow 301 redirect CSV builder](https://misharin.dev/tools/webflow-redirects) |
| `check_cms_csv` | Finds Webflow CMS CSV import errors before you import | [Webflow CMS CSV import checker](https://misharin.dev/tools/webflow-cms-csv-validator) |

### Webflow tools

Three tools are made for Webflow work. They take pasted text, so they also work in chat clients that cannot read files.

- **`webflow_redirects_validate`**: validates old and new URL pairs before a Webflow redirect import. Finds loops, chains (flattened by default), duplicate sources, a source of `/`, external targets, query strings in sources and trailing slashes, and can flag old paths that still exist in the sitemap. Returns the issues with line numbers and a CSV ready for Webflow's redirect import. Example prompt: *"Validate these 301 redirects for a Webflow import and give me the CSV: /old-blog/post-1 to /blog/post-1, /about-us to /about"*. Web version: [Webflow 301 redirect CSV builder](https://misharin.dev/tools/webflow-redirects).
- **`check_cms_csv`**: checks a CSV before a Webflow CMS import: missing Name, invalid or duplicate slugs, ragged rows, duplicate headers, broken encoding, switch, date, color, number, email, link and option formats, rich text tags Webflow strips, and plan limits for items, fields and references. Example prompt: *"Check this CSV for Webflow CMS import errors against the Starter plan limits"* followed by the CSV. Web version: [Webflow CMS CSV import checker](https://misharin.dev/tools/webflow-cms-csv-validator).
- **`webflow_limits`**: looks up Webflow limits by keyword and plan (CMS items, collections, fields, locales, Data API rate limits, custom code and upload sizes), each with its official source URL and check date. Example prompt: *"How many CMS items and collections does each Webflow plan allow?"*. Web version: [Webflow limits per plan](https://misharin.dev/webflow/limits).

The redirect and CSV input is processed in memory for the call and is not stored.

### How the local server works

The local server lists the same 14 tools as the hosted server plus `scan_site_full` (15 in total); the tool list is embedded in the package (`src/remote-tools.json`, refreshed with `node scripts/sync-remote-tools.mjs`), so `tools/list` works offline. `check_site` and `scan_site_full` run on your machine. Every other tool is forwarded to https://misharin.dev/mcp and needs internet access; only the tool arguments you pass (a URL, a CSV, a list of redirects) are sent.

The MCP tools take no custom headers, and the MCP server ignores `AI_SITE_CHECK_HEADERS`, so bypass secrets and passwords never pass through the model's context. Check a protected preview with the CLI or the GitHub Action instead.

## Online

- Web: https://misharin.dev/tools/site-check
- Plain text for AI assistants: https://misharin.dev/check/yoursite.com

## Privacy

Runs on your machine. The scan is passive: it loads public pages like a visitor, respects robots.txt and never submits forms.

Outbound requests, all of them:

- The site you asked to check: its public pages, robots.txt, sitemap, llms.txt (and up to 20 links in it that point to the same site, one GET each) and its own JavaScript.
- DNS over HTTPS lookups to Cloudflare's public resolver (`cloudflare-dns.com`) for the checked hostname and any Supabase project host found in its code, to tell a live backend from a deleted one. Only that hostname is sent.
- In the local MCP server, every tool except `check_site` and `scan_site_full` is forwarded to the hosted server at `https://misharin.dev/mcp` with the arguments you passed (a URL, a CSV, a list of redirects).

Nothing reads local files, environment variables or keys, and no usage data or telemetry is sent anywhere.

If it saved you a bad launch, a star helps others find it.

MIT. Made by [Iurii Misharin](https://misharin.dev/).

## Development

```bash
npm install
npx playwright install chromium-headless-shell
npm test   # quick check + full scanner against local fixture sites
```

Active form tests run only against the local fixture (`fixture/server.mjs`); on real sites the scanner is passive and never submits forms.

Conformance test suite: [conformance/](conformance/README.md)

## GitHub Action

Run it on your preview deployment before merging, not only on production. The check gets the score into the job summary and fails the build on high severity issues.

```yaml
- uses: kenblack322/ai-site-check@v1
  with:
    url: https://your-preview-or-prod-url.com
    # mode: quick            quick (default) or full (headless browser, slower)
    # fail-on: high          none | high (critical and high) | medium
    # ignore: noindex        finding ids left out of the gate and the counts (score unchanged)
    # wait-seconds: '60'     wait for a fresh deployment to answer, 0 (default) means no wait
    # comment: 'true'        sticky PR comment, needs permissions: pull-requests: write
    # headers: |             extra request headers for a protected preview, one "Name: value" per line,
    #   x-vercel-protection-bypass: ${{ secrets.VERCEL_AUTOMATION_BYPASS_SECRET }}
```

`url` takes any expression, so a URL from an earlier step or from the event payload works. Outputs: `score`, `issues-count`, `high-count`, `report-path` (full mode). To keep the HTML report from a full scan, add a follow-up step:

```yaml
- id: check
  uses: kenblack322/ai-site-check@v1
  with: { url: https://your-site.com, mode: full }
- uses: actions/upload-artifact@v4
  if: always() && steps.check.outputs.report-path != ''
  with: { name: site-check-report, path: '${{ steps.check.outputs.report-path }}' }
```

## Check the preview before you ship

In bigger projects you test the build that is about to go live, not the one everyone already sees. Point the check at the preview or staging URL and let it block the merge.

**Vercel preview.** Vercel posts a GitHub deployment status for every deployment. This runs the check when a preview is ready and fails on critical and high issues:

```yaml
name: site-check-preview
on:
  deployment_status:
permissions:
  contents: read
jobs:
  check:
    if: github.event.deployment_status.state == 'success' && startsWith(github.event.deployment_status.environment, 'Preview')
    runs-on: ubuntu-latest
    steps:
      - uses: kenblack322/ai-site-check@v1
        with:
          url: ${{ github.event.deployment_status.environment_url || github.event.deployment_status.target_url }}
          fail-on: high
          wait-seconds: '60'
          ignore: noindex,sitemap-foreign-host,canonical-foreign
          # only needed with Deployment Protection on previews, see "Protected previews" below
          headers: |
            x-vercel-protection-bypass: ${{ secrets.VERCEL_AUTOMATION_BYPASS_SECRET }}
            x-vercel-set-bypass-cookie: true
```

Vercel also sends `repository_dispatch` events (`vercel.deployment.success`, URL in `github.event.client_payload.url`). That variant is in [examples/check-on-deploy.yml](examples/check-on-deploy.yml).

**Netlify, Cloudflare Pages and other hosts.** The same `deployment_status` workflow works when the host posts deployment statuses to GitHub (they appear on the repo's Deployments page). Netlify and Cloudflare Pages document commit statuses and check runs instead, so if nothing shows up there, deploy the preview from the workflow and pass its URL: [examples/check-netlify-cloudflare.yml](examples/check-netlify-cloudflare.yml).

**Any staging URL.** Push to a staging branch or run by hand from the Actions tab:

```yaml
on:
  push:
    branches: [staging]
  workflow_dispatch:
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: kenblack322/ai-site-check@v1
        with: { url: https://staging.example.com, mode: full }
```

Full file: [examples/check-staging.yml](examples/check-staging.yml). For production on a schedule: [examples/weekly-production.yml](examples/weekly-production.yml).

**Locally.**

```bash
npx ai-site-check https://my-branch-myteam.vercel.app
```

**What to ignore on a preview.** Previews are meant to stay out of search, so some findings are correct there and wrong only on production:

| Finding id | Why it shows up on a preview |
| --- | --- |
| `noindex` | Vercel adds `X-Robots-Tag: noindex` to preview deployments. Many hosts and staging setups do the same. |
| `sitemap-foreign-host` | The sitemap lists the production domain, not the preview host. |
| `canonical-foreign` | Canonical tags point to the production domain (full mode). |

Pass them in `ignore`. Keep checking production without `ignore`, because there a `noindex` is a real launch blocker.

**Protected previews.** Vercel Deployment Protection, password protection or an access gate makes the preview answer 401 or 403, and the check reports the site as down (the job summary says the URL asks for a login). Pass the credentials in the `headers` input:

- **Vercel Deployment Protection.** In the Vercel project, open Deployment Protection and create a secret under Protection Bypass for Automation (Vercel exposes it to deployments as `VERCEL_AUTOMATION_BYPASS_SECRET`). Save the same value as a GitHub Actions secret named `VERCEL_AUTOMATION_BYPASS_SECRET` and send it in the `x-vercel-protection-bypass` header, as in the workflow above. `x-vercel-set-bypass-cookie: true` is optional: Vercel then also sets a bypass cookie, which helps the full browser scan on same-origin redirects.
- **Basic auth.** Store the whole header value as a secret, for example `Basic dXNlcjpwYXNz` (base64 of `user:password`), and pass `Authorization: ${{ secrets.STAGING_BASIC_AUTH }}`.
- **A token header** (Cloudflare Access service token, a custom gate): `CF-Access-Client-Id: ${{ secrets.CF_ACCESS_CLIENT_ID }}` and `CF-Access-Client-Secret: ${{ secrets.CF_ACCESS_CLIENT_SECRET }}`, one per line.

The Action hands the headers to the CLI through the `AI_SITE_CHECK_HEADERS` environment variable, never on the command line, and GitHub masks secrets in the log. The headers are sent only to the origin of `url`, never to other hosts, and the summary, PR comment and report show only header names. Other options without a secret: add the preview domain to Vercel Deployment Protection Exceptions, or check a staging domain without protection.
