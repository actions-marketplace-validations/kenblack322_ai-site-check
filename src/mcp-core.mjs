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
  llms_full: 'llms-full.txt generator', scan_site_full: 'Full browser scan of a website', security_check: 'Passive security check',
};
export const CHECK_TOOL_DESCRIPTION = 'Check a website before launch, free: runs a launch check of a whole public website (list of checks at https://misharin.dev/tools/checks), especially sites built with AI builders (Lovable, Bolt, v0, Replit, Framer AI, Webflow AI, Cursor). Finds what makes a site look unfinished: backend (Supabase) offline, forms that show "sent" but send nothing, secret API keys exposed in public code, builder default title, placeholder text, noindex, missing meta and sitemap, consent and analytics problems, invalid JSON-LD, render-blocking scripts, llms.txt format, answer readiness (question headings, direct answers, visible update date). Returns an overall score from 0 to 100 and a list of issues, each with severity and a ready-to-paste fix prompt for the builder. Passive and read-only: nothing is submitted to the site. Use this for a broad overview of a whole site; for one page meta use check_meta, for the sitemap use check_sitemap, for AI bot access per bot use ai_crawlers, for llms.txt validation use llms_txt, for the Supabase backend only use supabase_status, and for exposed files, subdomain takeover and source maps use security_check instead.';

// Forward a tools/call to the hosted server (Streamable HTTP POST, JSON or SSE reply). Returns the result text.
export const REMOTE_MCP_URL = 'https://misharin.dev/mcp';
export async function forwardToRemote(name, args, { version = '0', url = REMOTE_MCP_URL, timeoutMs = 60000 } = {}) {
  let res, raw;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': `ai-site-check-cli/${version}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args || {} } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    raw = await res.text();
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new Error(`The hosted server ${url} did not answer within ${Math.round(timeoutMs / 1000)} seconds. Try again later.`);
    throw new Error(`This tool runs on the hosted server ${url} and needs internet access (${e?.cause?.code || e?.message || 'network error'}).`);
  }
  let body;
  try {
    if ((res.headers.get('content-type') || '').includes('text/event-stream')) {
      const msgs = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter(Boolean).map((l) => JSON.parse(l));
      body = msgs.find((m) => m.id === 1 && (m.result || m.error)) || msgs.pop();
    } else body = JSON.parse(raw);
  } catch {
    throw new Error(`Unexpected reply from the hosted server ${url} (HTTP ${res.status}).`);
  }
  if (body?.error) throw new Error(body.error.message || 'Hosted server error');
  const text = (body?.result?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  if (body?.result?.isError) throw new Error(text || 'Hosted server returned an error');
  return text;
}
