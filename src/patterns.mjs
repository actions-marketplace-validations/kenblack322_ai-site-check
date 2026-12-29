// Strip trailing slashes without a regex (avoids quadratic backtracking on long slash runs).
const trimSlashesEnd = (s) => { let e = s.length; while (e > 0 && s.charCodeAt(e - 1) === 47) e--; return s.slice(0, e); };
// Text and code patterns. Kept separate so false positives can be tuned in one place.

export const PLACEHOLDER_PATTERNS = [
  { re: /lorem ipsum|dolor sit amet|consectetur adipiscing/i, label: 'Lorem ipsum filler text', sev: 'high' },
  { re: /\[\s*(your|insert|add|company|name|placeholder|enter|client|brand|product)\b[^\]]{0,40}\]/i, label: 'Bracket placeholder like [Your Company]', sev: 'high' },
  { re: /\{\{\s*[\w.]+\s*\}\}/, label: 'Unrendered template variable {{ }}', sev: 'high' },
  { re: /\b(Your Company( Name)?|Company Name|Your Brand|Your Name Here|Business Name)\b/, label: 'Generic company name placeholder', sev: 'high' },
  { re: /\bAcme( Inc\.?| Corp\.?| Co\.?)?\b/, label: '"Acme" placeholder company (fine inside a product demo, check)', sev: 'low' },
  { re: /\b(John|Jane) Doe\b/, label: '"John Doe" placeholder name', sev: 'medium' },
  { re: /[\w.+-]+@(example|yourdomain|yourcompany|company|domain|email)\.(com|org|net)\b/i, label: 'Placeholder email address', sev: 'high' },
  { re: /\b(123|1234) (Main|Business|Market|Street|Example) (St|Street|Ave|Avenue|Rd|Road)\b|\b123 Street\b/i, label: 'Placeholder street address', sev: 'high' },
  { re: /\(?555\)?[-.\s]\d{3}[-.\s]?\d{4}|\+1 ?\(?555\)?|\+1 ?\(?123\)? ?456[- ]?7890|\(123\) 456-7890|123-456-7890/, label: 'Placeholder phone number (555 or 123-456-7890)', sev: 'high' },
  { re: /\b(TODO|TBD|FIXME)\b/, label: 'TODO/TBD left in visible text', sev: 'medium' },
  { re: /\b(sample text|placeholder text|dummy text|insert (text|image|content) here)\b/i, label: 'Placeholder wording', sev: 'high' },
];

// Names LLMs reach for when inventing testimonials. Matching one is weak evidence alone.
export const STOCK_NAMES = [
  'Sarah Johnson', 'Sarah Chen', 'Sarah Mitchell', 'Sarah Williams', 'Michael Chen', 'Michael Rodriguez', 'Michael Brown',
  'Emily Rodriguez', 'Emily Davis', 'Emily Chen', 'David Kim', 'David Thompson', 'David Park', 'Jessica Williams', 'Jessica Lee',
  'Alex Thompson', 'Alex Johnson', 'Alex Rivera', 'Emma Wilson', 'Emma Thompson', 'James Wilson', 'James Rodriguez', 'Lisa Anderson',
  'Lisa Wang', 'Robert Taylor', 'Robert Chen', 'Maria Garcia', 'Maria Rodriguez', 'John Smith', 'Jennifer Lee', 'Daniel Kim',
  'Rachel Green', 'Marcus Johnson', 'Priya Patel', 'Priya Sharma', 'Amanda Foster', 'Chris Martinez', 'Olivia Martinez',
  'Sophia Martinez', 'Kevin Zhang', 'Jason Lee', 'Mark Thompson', 'Anna Kowalski', 'Tom Anderson', 'Laura Bennett',
];
export const FAKE_COMPANIES = /\b(TechCorp|TechStart|StartupXYZ|InnovateCo|InnovateTech|GrowthLabs|Acme|TechFlow|DataCorp|CloudScale|NextGen Solutions|Startup Inc|Company Inc|XYZ Corp|ABC Company|Global Tech|Digital Agency Co)\b/i;
export const STOCK_AVATAR_HOSTS = /randomuser\.me|pravatar\.cc|i\.pravatar|ui-avatars\.com|api\.dicebear|robohash|xsgames\.co\/randomusers|this-person-does-not-exist|placehold|placekitten|picsum\.photos|images\.unsplash\.com\/photo|unsplash\.com\/photos/i;
export const TESTIMONIAL_HEADING = /testimonial|what (our )?(customers|clients|users|people|students|members|parents|patients) (say|are saying)|loved by|hear from|reviews|success stories|why (people|customers) love|trusted by .* (people|users|customers)/i;

// Big-brand logo strips on brand-new sites ("Trusted by Google, Microsoft") are a common AI default.
export const BIG_BRANDS = /\b(google|microsoft|amazon|apple|meta|facebook|netflix|airbnb|stripe|shopify|spotify|uber|slack|notion|salesforce|ibm|oracle|adobe|nike|tesla|openai)\b/i;

export const SOCIAL_ROOTS = /^https?:\/\/(www\.)?(facebook|twitter|x|instagram|linkedin|youtube|tiktok|github|dribbble|behance|discord)\.(com|gg)\/?(#.*)?$/i;

// Secrets in shipped JS/HTML. type: secret = must never be in browser; public = fine but worth knowing.
export const SECRET_PATTERNS = [
  { id: 'stripe-secret', re: /\b(sk|rk)_live_[0-9a-zA-Z]{20,}/g, sev: 'critical', label: 'Stripe secret key' },
  { id: 'openai-key', re: /\bsk-(proj-)?[A-Za-z0-9_-]{32,}T3BlbkFJ[A-Za-z0-9_-]{10,}|\bsk-proj-[A-Za-z0-9_-]{40,}/g, sev: 'critical', label: 'OpenAI API key' },
  { id: 'anthropic-key', re: /\bsk-ant-(api|admin|oat)\d{2}-[A-Za-z0-9_-]{40,}/g, sev: 'critical', label: 'Anthropic API key' },
  { id: 'openrouter-key', re: /\bsk-or-v1-[a-f0-9]{40,}/g, sev: 'critical', label: 'OpenRouter API key' },
  { id: 'github-token', re: /\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,})/g, sev: 'critical', label: 'GitHub token' },
  { id: 'gitlab-token', re: /\bglpat-[A-Za-z0-9_-]{20,}/g, sev: 'critical', label: 'GitLab access token' },
  { id: 'slack-token', re: /\bxox[baprs]-[0-9A-Za-z-]{20,}/g, sev: 'critical', label: 'Slack token' },
  { id: 'slack-webhook', re: /https:\/\/hooks\.slack\.com\/services\/T[A-Za-z0-9]{6,}\/B[A-Za-z0-9]{6,}\/[A-Za-z0-9]{20,}/g, sev: 'high', label: 'Slack incoming webhook URL (anyone can post to your Slack)' },
  { id: 'huggingface-token', re: /\bhf_[A-Za-z0-9]{34,}/g, sev: 'high', label: 'Hugging Face token' },
  { id: 'xai-key', re: /\bxai-[A-Za-z0-9]{70,}/g, sev: 'critical', label: 'xAI (Grok) API key' },
  { id: 'perplexity-key', re: /\bpplx-[A-Za-z0-9]{40,}/g, sev: 'critical', label: 'Perplexity API key' },
  { id: 'replicate-token', re: /\br8_[A-Za-z0-9]{37}\b/g, sev: 'critical', label: 'Replicate API token' },
  { id: 'private-key', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----(?:\\[rn]|\s){1,4}[A-Za-z0-9+\/]{40}/g, sev: 'critical', label: 'Private key (PEM)' },
  { id: 'aws-key', re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g, sev: 'high', label: 'AWS access key id' },
  { id: 'resend-key', re: /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/g, sev: 'critical', label: 'Resend API key (anyone can send email as you)' },
  { id: 'sendgrid-key', re: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}/g, sev: 'critical', label: 'SendGrid API key' },
  { id: 'mapbox-secret', re: /\bsk\.eyJ[A-Za-z0-9_-]{20,}/g, sev: 'high', label: 'Mapbox secret token' },
  { id: 'groq-key', re: /\bgsk_[A-Za-z0-9]{40,}/g, sev: 'critical', label: 'Groq API key' },
  { id: 'elevenlabs-key', re: /\bsk_[a-f0-9]{48}\b/g, sev: 'high', label: 'Possible ElevenLabs API key' },
  { id: 'google-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g, sev: 'info', label: 'Google API key (fine for Maps/Firebase if restricted, dangerous for Gemini)' },
  { id: 'stripe-publishable', re: /\bpk_live_[0-9a-zA-Z]{20,}/g, sev: 'info', label: 'Stripe publishable key (public by design)' },
];
export const JWT_RE = /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
export const SUPABASE_URL_RE = /https:\/\/([a-z0-9]{20})\.supabase\.co/g;

export function decodeJwt(t) {
  try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString('utf8')); } catch { return null; }
}
export const mask = (s) => (s.length <= 12 ? s.slice(0, 4) + '…' : s.slice(0, 8) + '…' + s.slice(-4));

// Supabase outside *.supabase.co: Supabase Cloud on a custom domain, or self-hosted Supabase on the team's own domain.
// Pure and passive. Input is public site code (HTML plus own JS bundles). Key values never leave this function: only
// hints about them (role, issuer, whether the project ref is inside, whether it is the public demo key).
// Strong signals: a SUPABASE_URL style constant assigned to a URL, or a URL literal passed together with a Supabase key
// (the createClient("<url>", "<key>") shape, also after minification). Weak signal: a URL literal followed by
// /rest/v1, /auth/v1, /storage/v1, /realtime/v1 or /functions/v1. A weak signal counts only with a second, independent
// one: two different API paths on the same base, a Supabase anon key anywhere in the code, or supabase-js in the code.
const SB_JWT = 'eyJ[A-Za-z0-9_-]{10,}\\.eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}';
const SB_URL = 'https?:\\/\\/[A-Za-z0-9.-]+(?::\\d{1,5})?(?:\\/[A-Za-z0-9._~%-]+)*\\/?';
const SB_ENV_RE = new RegExp(`(?:\\b(?:VITE_|NEXT_PUBLIC_|PUBLIC_|REACT_APP_|EXPO_PUBLIC_|NUXT_PUBLIC_|GATSBY_)?SUPABASE_URL|\\bsupabaseUrl)["']?\\s*[:=]\\s*["'\`](${SB_URL})["'\`]`, 'g');
const SB_PAIR_RE = new RegExp(`["'\`](${SB_URL})["'\`]\\s*,\\s*["'\`](${SB_JWT}|sb_publishable_[A-Za-z0-9_-]{20,})["'\`]`, 'g');
const SB_PATH_RE = new RegExp(`["'\`](${SB_URL.replace('\\/?', '')})\\/(rest|auth|storage|realtime|functions)\\/v1(?=[/"'\`?#]|$)`, 'g');
const SB_LIB_RE = /@supabase\/(?:supabase-js|auth-js|postgrest-js|gotrue-js)|supabase-js(?:-web|-node)?\/\d|sb-[a-z0-9-]{3,40}-auth-token/;
const SB_API_SUFFIX = /\/(?:rest|auth|storage|realtime|functions)\/v1(?:\/.*)?$/;
// Placeholder, docs and local hosts that are never a real backend.
const SB_SKIP_HOST = /(^|\.)(supabase\.(co|com|io|in|net)|localhost|local|internal|lan|test|invalid|example|example\.(com|org|net)|your-?domain\.com|yourdomain\.com|domain\.com|mysite\.com|your-?project\.com|github\.com|githubusercontent\.com|w3\.org|schema\.org)$/;
const SB_PLACEHOLDER = /your|<|>|\$\{|xxx|placeholder|project-?ref|changeme/i;
// The anon key from the official self-hosting .env.example (iss supabase-demo, iat 1641769200). Its JWT secret is public.
const DEMO_IAT = 1641769200;

function sbDecode(t) {
  try {
    const s = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(s + '='.repeat((4 - (s.length % 4)) % 4)));
  } catch { return null; }
}
// Key hint without the key: { type, role, iss, hasRef, demoDefault }. null when it is not a Supabase key.
export function supabaseKeyHint(key) {
  if (/^sb_publishable_/.test(key)) return { type: 'publishable', role: 'anon', iss: null, hasRef: false, demoDefault: false };
  const p = sbDecode(key);
  if (!p || !/^supabase(-demo)?$/.test(String(p.iss || ''))) return null;
  return { type: 'jwt', role: String(p.role || ''), iss: p.iss, hasRef: typeof p.ref === 'string' && /^[a-z0-9]{20}$/.test(p.ref), demoDefault: p.iss === 'supabase-demo' && Number(p.iat) === DEMO_IAT };
}
// Normalise a found URL into a backend base: lower-case host, no API suffix, no trailing slash. null when it is skipped.
export function supabaseBase(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || /^\d+\.\d+\.\d+\.\d+$/.test(host) || SB_SKIP_HOST.test(host) || SB_PLACEHOLDER.test(raw)) return null;
  const path = trimSlashesEnd(u.pathname.replace(SB_API_SUFFIX, ''));
  return { base: `${u.protocol}//${host}${u.port ? ':' + u.port : ''}${path}`, host };
}

// Returns { backends: [{ base, host, kind, evidence, key }], anonKeys, libInCode }.
// kind: 'self-hosted' (key evidence points to a self-hosted setup) or 'custom-domain' (Supabase Cloud custom domain or
// self-hosted, the code alone cannot tell). key: hint of the key seen with this base, never the key itself.
export function findSupabaseBackends(code) {
  const s = String(code || '');
  const map = new Map();
  const at = (raw) => {
    const b = supabaseBase(raw);
    if (!b) return null;
    if (!map.has(b.base)) map.set(b.base, { ...b, strong: new Set(), paths: new Set(), key: null });
    return map.get(b.base);
  };
  for (const m of s.matchAll(SB_ENV_RE)) at(m[1])?.strong.add('SUPABASE_URL constant');
  for (const m of s.matchAll(SB_PAIR_RE)) {
    const hint = supabaseKeyHint(m[2]);
    if (!hint || hint.role !== 'anon') continue;
    const e = at(m[1]);
    if (e) { e.strong.add('URL passed together with a Supabase anon key (createClient)'); e.key = hint; }
  }
  for (const m of s.matchAll(SB_PATH_RE)) at(m[1])?.paths.add(`/${m[2]}/v1`);
  const anonKeys = [];
  for (const m of s.matchAll(new RegExp(SB_JWT, 'g'))) { const h = supabaseKeyHint(m[0]); if (h && h.role === 'anon') anonKeys.push(h); }
  for (const m of s.matchAll(/sb_publishable_[A-Za-z0-9_-]{20,}/g)) anonKeys.push(supabaseKeyHint(m[0]));
  const libInCode = SB_LIB_RE.test(s);
  const backends = [];
  for (const e of map.values()) {
    const weakOk = e.paths.size >= 2 || (e.paths.size >= 1 && (anonKeys.length > 0 || libInCode));
    if (!e.strong.size && !weakOk) continue;
    const evidence = [...e.strong];
    if (e.paths.size) evidence.push(`API path${e.paths.size > 1 ? 's' : ''} ${[...e.paths].join(', ')} in code`);
    backends.push({ base: e.base, host: e.host, evidence, key: e.key, kind: 'custom-domain' });
  }
  // A key seen anywhere belongs to the backend only when there is exactly one candidate.
  if (backends.length === 1 && !backends[0].key && anonKeys.length) backends[0].key = anonKeys.find((k) => k.demoDefault) || anonKeys.find((k) => !k.hasRef) || anonKeys[0];
  for (const b of backends) {
    if (b.key?.demoDefault) { b.kind = 'self-hosted'; b.evidence.push('anon key is the demo key from the official self-hosting example (issuer supabase-demo)'); }
    else if (b.key?.iss === 'supabase-demo') { b.kind = 'self-hosted'; b.evidence.push('anon key issuer is supabase-demo, used by self-hosted setups'); }
    else if (b.key?.type === 'jwt' && !b.key.hasRef) { b.kind = 'self-hosted'; b.evidence.push('anon key has no Supabase Cloud project ref'); }
    else if (b.key?.hasRef) b.evidence.push('anon key belongs to a Supabase Cloud project, so this is likely a Cloud custom domain');
    if (b.key) b.key = { role: b.key.role, issuer: b.key.iss, cloudRef: b.key.hasRef, demoDefault: b.key.demoDefault, type: b.key.type };
  }
  return { backends, anonKeys: anonKeys.length, demoKeyInCode: anonKeys.some((k) => k.demoDefault), libInCode };
}
