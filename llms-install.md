# Install ai-site-check in Cline

ai-site-check is a read-only MCP server for checking a website before launch. The remote server has 14 tools (launch check, meta tags, sitemap, llms.txt, AI crawlers, schema, security, builder detection, Supabase status, site comparison, Webflow limits, Webflow redirect CSV and CMS CSV validation); the local server has 15, the same 14 plus `scan_site_full`. No API key or environment variables are needed.

## Option 1: remote server (recommended)

Add this to `cline_mcp_settings.json`. Set `type` to `streamableHttp`; without it Cline falls back to SSE.

```json
{
  "mcpServers": {
    "ai-site-check": {
      "type": "streamableHttp",
      "url": "https://misharin.dev/mcp",
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

## Option 2: local stdio

Requires Node.js 18 or newer.

```json
{
  "mcpServers": {
    "ai-site-check": {
      "command": "npx",
      "args": ["-y", "ai-site-check", "mcp"],
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

## Verify

Ask Cline: "Use ai-site-check to run check_meta on https://example.com".

Docs: https://misharin.dev/tools/install-mcp
