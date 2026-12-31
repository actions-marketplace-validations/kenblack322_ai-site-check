---
name: site-launch-check
description: Check a website before launch or when it loses leads, then fix what is found. Use when the user asks to check, audit, QA or review a site, is about to launch or publish, or reports that forms do not arrive, sign-ups fail, a shared link has no image, the site is not on Google, or a Lovable, Bolt, v0, Webflow or Framer site "looks unfinished".
---

# Site launch check

Free, read-only checks by ai-site-check (127 checks, list at https://misharin.dev/tools/checks). Nothing is ever submitted to the site.

## Pick the right check

- **Quick check** (seconds, no browser): MCP tool `check_site` with the URL. Backend liveness, fake forms, exposed keys, builder defaults, meta, sitemap, JSON-LD, render-blocking scripts, consent tools found, llms.txt format, answer readiness (question headings, direct answers, visible update date).
- **Full scan** (30 to 120 s, local browser): MCP tool `scan_site_full` from the `site-check-local` server. Several pages, mobile layout, broken links, accessibility (axe), keyboard traps, images, tracking before consent. If it reports that no browser is installed, ask before running `npx playwright install chromium-headless-shell`.
- **One page's SEO and link preview**: `check_meta`.
- **Structured data**: `generate_schema` writes valid JSON-LD for Organization, Article, FAQPage, Product, Event and more.
- **Webflow plan, CMS and API limits**: `webflow_limits`.

Default: start with `check_site`. Offer the full scan when the site is the user's own or they are about to launch.

## Report

1. Lead with critical and high issues in plain words: what is broken and what it costs (lost leads, hidden from Google, keys anyone can use).
2. Group the rest by category, briefly.
3. Say what was not checked (for example: forms were read, not submitted).

## Fix

If the site's code is in the current project:
1. Propose a fix plan ordered by severity and ask before editing.
2. Use the fix prompt that comes with each issue as the brief, apply minimal changes, never invent business details (names, phones, reviews), ask the user for them.
3. Secrets: tell the user to rotate the key first, then remove it from the frontend and move the call to a server function.
4. After fixing and redeploying, run the check again and show before and after.

If the code is not here (Lovable, Bolt, Webflow, Framer), give the user the ready prompts or the exact UI steps from the report, in order.
