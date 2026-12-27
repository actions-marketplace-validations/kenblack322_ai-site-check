// Serves a directory as a SPA (every unknown route -> index.html with 200, like Lovable hosting) + mock Supabase.
// Run: node fixture/static.mjs <dir> [port]
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
const DIR = process.argv[2]; const PORT = Number(process.argv[3] || 4420);
const LEADS = join(DIR, '..', 'leads.json');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.xml': 'application/xml', '.txt': 'text/plain', '.json': 'application/json' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/mock-supabase/')) {
    if (req.method === 'GET') { res.writeHead(404); return res.end(); }
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { const l = existsSync(LEADS) ? JSON.parse(readFileSync(LEADS, 'utf8')) : []; l.push({ at: new Date().toISOString(), path: u.pathname, body: b }); writeFileSync(LEADS, JSON.stringify(l, null, 2)); res.writeHead(201, { 'content-type': 'application/json' }); res.end('[]'); });
    return;
  }
  let fp = normalize(join(DIR, decodeURIComponent(u.pathname)));
  if (existsSync(fp) && statSync(fp).isDirectory() && existsSync(join(fp, 'index.html'))) fp = join(fp, 'index.html');
  if (fp.startsWith(normalize(DIR)) && existsSync(fp) && statSync(fp).isFile()) { res.writeHead(200, { 'content-type': TYPES[extname(fp)] || 'application/octet-stream' }); return res.end(readFileSync(fp)); }
  res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(DIR, 'index.html')));
}).listen(PORT, '127.0.0.1', () => console.log(`static ${DIR} on http://localhost:${PORT}`));
