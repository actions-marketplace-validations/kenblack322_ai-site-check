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
