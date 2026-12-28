// Regenerates src/remote-tools.json from the hosted server's tools/list.
// Run manually (node scripts/sync-remote-tools.mjs) when the hosted tools change. Never run at runtime.
import { writeFileSync } from 'node:fs';
const URL_ = process.env.REMOTE_MCP || 'https://misharin.dev/mcp';
const res = await fetch(URL_, {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': 'ai-site-check-sync' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
});
const raw = await res.text();
let body;
if ((res.headers.get('content-type') || '').includes('text/event-stream')) {
  const data = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter(Boolean).pop();
  body = JSON.parse(data);
} else body = JSON.parse(raw);
const tools = body?.result?.tools;
if (!Array.isArray(tools) || !tools.length) throw new Error('No tools in response');
writeFileSync(new URL('../src/remote-tools.json', import.meta.url), JSON.stringify(tools, null, 2) + '\n');
console.log(`Wrote ${tools.length} tools: ${tools.map((t) => t.name).join(', ')}`);
