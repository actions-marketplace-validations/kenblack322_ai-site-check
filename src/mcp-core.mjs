// Minimal MCP (Model Context Protocol) JSON-RPC handler, transport-agnostic.
// Used by the hosted Worker (Streamable HTTP, stateless) and by the local stdio server.
export const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

export function makeMcpHandler({ name, title, version, instructions, tools }) {
  return async function handle(msg) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return msg && 'id' in msg ? err(msg.id ?? null, -32600, 'Invalid request') : null;
    const isNotification = !('id' in msg);
    if (isNotification) return null; // notifications/initialized, cancelled etc. need no answer
    const { id, method, params = {} } = msg;
    try {
      if (method === 'initialize') {
        const asked = params.protocolVersion;
        return ok(id, {
          protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: title ? { name, title, version } : { name, version },
          instructions,
        });
      }
      if (method === 'ping') return ok(id, {});
      if (method === 'tools/list') return ok(id, { tools: tools.map(({ run, ...t }) => ({ ...t, annotations: { title: t.title || TOOL_TITLES[t.name] || t.name, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true, ...(t.annotations || {}) } })) });
      if (method === 'tools/call') {
        const tool = tools.find((t) => t.name === params.name);
        if (!tool) return err(id, -32602, `Unknown tool: ${params.name}`);
        try {
          const text = await tool.run(params.arguments || {});
          return ok(id, { content: [{ type: 'text', text }], isError: false });
        } catch (e) {
          return ok(id, { content: [{ type: 'text', text: `Error: ${e?.message || e}` }], isError: true });
        }
      }
      if (method === 'resources/list') return ok(id, { resources: [] });
      if (method === 'prompts/list') return ok(id, { prompts: [] });
      return err(id, -32601, `Method not found: ${method}`);
    } catch (e) {
      return err(id, -32603, String(e?.message || e));
    }
  };
}

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const err = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

// Human-readable names for directory listings (annotations.title)
const TOOL_TITLES = {
  check_site: 'Website launch check', check_meta: 'Page meta and Open Graph check', generate_schema: 'JSON-LD schema generator',
  webflow_limits: 'Webflow plan and CMS limits', ai_crawlers: 'AI crawler access check', llms_txt: 'llms.txt validator',
  check_sitemap: 'Sitemap check', detect_builder: 'Website builder detector', supabase_status: 'Supabase project status',
  webflow_redirects_validate: 'Webflow 301 redirect validator', check_cms_csv: 'Webflow CMS CSV import check',
  llms_full: 'llms-full.txt generator', scan_site_full: 'Full browser scan of a website',
};
export const CHECK_TOOL_DESCRIPTION = 'Free launch check for a public website (full list of checks at https://misharin.dev/tools/checks), especially sites built with AI builders (Lovable, Bolt, v0, Replit, Framer AI, Webflow AI, Cursor). Finds what makes a site look unfinished or lose customers: backend (Supabase) offline, forms that show "sent" but send nothing, secret API keys exposed in public code, builder default title, favicon and social image, placeholder text, noindex, missing meta and sitemap, consent and analytics problems, invalid JSON-LD, render-blocking scripts, duplicate ids, default form messages. Returns issues with ready-to-paste fix prompts for the builder. Passive and read-only: nothing is submitted to the site. Use this for a broad overview of a whole site; for one topic in depth use check_meta (meta tags of one page), check_sitemap (sitemap audit with URL sample), ai_crawlers (AI bot access), llms_txt (llms.txt validation) or supabase_status (backend only).';
