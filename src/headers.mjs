// Custom request headers for protected previews and staging (Vercel Deployment Protection bypass, basic auth, token headers).
// Headers are sent only to the target origin (scheme + host + port of the checked URL), never to third-party hosts,
// never to the hosted server. Values are secrets: nothing in this module ever puts a value into an error message.
export const HEADERS_ENV = 'AI_SITE_CHECK_HEADERS';
const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
// Set by the HTTP stack itself; overriding them breaks requests or smuggles a second one.
const RESERVED = new Set(['host', 'content-length', 'transfer-encoding', 'connection', 'keep-alive', 'upgrade', 'te', 'trailer', 'proxy-connection']);

export class HeaderError extends Error {}

// "Name: value" -> { name, value }. `where` names the source in errors (for example "--header #2"), never the value.
export function parseHeaderLine(line, where = 'header') {
  const s = String(line ?? '');
  const i = s.indexOf(':');
  if (i < 1) throw new HeaderError(`${where} is not in the form "Name: value"`);
  const name = s.slice(0, i).trim();
  const value = s.slice(i + 1).trim();
  if (!TOKEN.test(name)) throw new HeaderError(`${where} has an invalid header name (letters, digits and !#$%&'*+.^_\`|~- only)`);
  if (RESERVED.has(name.toLowerCase())) throw new HeaderError(`${where}: the ${name.toLowerCase()} header cannot be set`);
  if (/[\r\n\0]/.test(value)) throw new HeaderError(`${where} (${name}): the value contains a line break or NUL`);
  if (!value) throw new HeaderError(`${where} (${name}): the value is empty`);
  return { name, value };
}

// Newline-separated "Name: value" lines, as in the AI_SITE_CHECK_HEADERS env var or a multiline Action input.
// Blank lines and lines starting with # are skipped.
export function parseHeaderBlock(text, where = HEADERS_ENV) {
  const out = [];
  String(text ?? '').split(/\r?\n/).forEach((line, n) => {
    if (!line.trim() || line.trim().startsWith('#')) return;
    out.push(parseHeaderLine(line, `${where} line ${n + 1}`));
  });
  return out;
}

// Combine env lines and --header flags (flags win on the same name). Returns a plain object, lowercase names.
export function collectHeaders({ flags = [], env = '' } = {}) {
  const all = [...parseHeaderBlock(env), ...flags.map((f, i) => parseHeaderLine(f, `--header #${i + 1}`))];
  const out = {};
  for (const { name, value } of all) out[name.toLowerCase()] = value;
  return out;
}

// Scope: which origin gets the headers. Returns null when there are no headers.
export function makeScope(targetUrl, headers) {
  if (!headers || !Object.keys(headers).length) return null;
  const origin = new URL(targetUrl).origin;
  return Object.freeze({ origin, headers: Object.freeze({ ...headers }), names: Object.keys(headers) });
}

export function headersFor(scope, url) {
  if (!scope) return {};
  try { return new URL(url).origin === scope.origin ? scope.headers : {}; } catch { return {}; }
}

// fetch() that adds the scope headers only on hops to the target origin. Redirects are followed by hand, because
// fetch() keeps custom headers on a cross-origin redirect. Cookies set by the target origin on a hop (for example
// the Vercel bypass cookie) are carried to the next same-origin hop of this one request.
export async function scopedFetch(url, init = {}, scope = null) {
  if (!scope) return fetch(url, init);
  const follow = (init.redirect ?? 'follow') === 'follow';
  let cur = String(url);
  const jar = new Map();
  for (let hop = 0; hop < 10; hop++) {
    const same = (() => { try { return new URL(cur).origin === scope.origin; } catch { return false; } })();
    const headers = { ...(init.headers || {}) };
    if (same) {
      Object.assign(headers, scope.headers);
      if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    }
    const res = await fetch(cur, { ...init, headers, redirect: 'manual' });
    const loc = res.headers.get('location');
    if (!follow || res.status < 300 || res.status >= 400 || !loc) return res;
    if (same) for (const c of res.headers.getSetCookie?.() || []) { const m = c.match(/^\s*([^=;\s]+)=([^;]*)/); if (m) jar.set(m[1], m[2]); }
    await res.body?.cancel().catch(() => {});
    cur = new URL(loc, cur).href;
  }
  throw new Error('Too many redirects');
}

// Last line of defence: replace header values that are long enough to be secrets in any string of a result.
// Short values (true, 1, yes) are left alone so normal text is not mangled.
export function makeRedactor(scope) {
  const vals = scope ? Object.values(scope.headers).filter((v) => v.length >= 6).sort((a, b) => b.length - a.length) : [];
  const parts = new Set(vals);
  // basic auth: also hide the decoded user:password
  for (const v of vals) {
    const m = v.match(/^basic\s+([A-Za-z0-9+/=]+)$/i);
    if (m) { try { const d = Buffer.from(m[1], 'base64').toString('utf8'); if (d.length >= 6) parts.add(d); } catch {} }
    const b = v.match(/^bearer\s+(\S{6,})$/i);
    if (b) parts.add(b[1]);
  }
  const list = [...parts].sort((a, b) => b.length - a.length);
  const str = (s) => { let o = s; for (const v of list) o = o.split(v).join('[redacted]'); return o; };
  const deep = (x) => {
    if (typeof x === 'string') return str(x);
    if (Array.isArray(x)) return x.map(deep);
    if (x && typeof x === 'object') { const o = {}; for (const [k, v] of Object.entries(x)) o[k] = deep(v); return o; }
    return x;
  };
  return list.length ? { str, deep } : { str: (s) => s, deep: (x) => x };
}
