// Starts the local MCP server over stdio: initialize, tools/list (15 tools), tools/call check_meta (network, skipped offline) and check_site.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const child = spawn(process.execPath, [new URL('../bin/ai-site-check.mjs', import.meta.url).pathname, 'mcp'], { stdio: ['pipe', 'pipe', 'inherit'] });
const pending = new Map();
createInterface({ input: child.stdout }).on('line', (l) => { const m = JSON.parse(l); pending.get(m.id)?.(m); pending.delete(m.id); });
let nextId = 1;
const rpc = (method, params = {}) => new Promise((res) => { const id = nextId++; pending.set(id, res); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
try {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  ok(init.result?.serverInfo?.name === 'ai-site-check', 'initialize');
  const { result } = await rpc('tools/list');
  const tools = result.tools;
  ok(tools.length === 15, `tools/list returns 15 tools (${tools.length})`);
  const expected = ['check_site', 'check_meta', 'generate_schema', 'webflow_limits', 'ai_crawlers', 'llms_txt', 'check_sitemap', 'llms_full', 'detect_builder', 'supabase_status', 'webflow_redirects_validate', 'check_cms_csv', 'security_check', 'scan_site_full'];
  ok(expected.every((n) => tools.some((t) => t.name === n)), 'all expected tool names present');
  ok(tools.every((t) => t.title && t.annotations && typeof t.annotations.readOnlyHint === 'boolean' && t.description && t.inputSchema), 'every tool has title, annotations, description, inputSchema');

  const local = await rpc('tools/call', { name: 'check_site', arguments: { url: 'http://localhost:1/' } });
  ok(local.result && Array.isArray(local.result.content), 'check_site runs locally and answers');

  const online = await fetch('https://misharin.dev/', { method: 'HEAD', signal: AbortSignal.timeout(8000) }).then(() => true, () => false);
  if (!online) console.log('SKIP check_meta forwarding (offline)');
  else {
    const r = await rpc('tools/call', { name: 'check_meta', arguments: { url: 'https://misharin.dev' } });
    const text = r.result?.content?.[0]?.text || '';
    ok(r.result?.isError === false && text.length > 50, `check_meta forwarded to hosted server (${text.length} chars)`);
  }
} finally { child.kill(); }
process.exit(fail ? 1 : 0);
