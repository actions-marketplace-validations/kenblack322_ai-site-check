// Ready-to-paste fix prompts per finding, phrased for the builder the site was made with.
const TOOL = (b) => (/lovable/i.test(b) ? 'Lovable' : /bolt/i.test(b) ? 'Bolt' : /v0|nextjs/i.test(b) ? 'v0' : /replit/i.test(b) ? 'Replit Agent' : /framer/i.test(b) ? 'Framer' : /webflow/i.test(b) ? 'Webflow' : 'your AI editor (Cursor, Lovable, Bolt)');
const NOCODE = (b) => /framer|webflow/i.test(b);

const T = {
  'default-title': (f, b) => NOCODE(b) ? 'Open Site settings, SEO, and set a real site title and per-page titles (50 to 60 characters, brand at the end).' : 'Replace the default <title> in index.html with "<Brand> | <what you do in 5 words>". Then add a per-page title for every route (use react-helmet-async or the router\'s head API). Keep each under 60 characters.',
  'default-description': (f, b) => NOCODE(b) ? 'In page settings write a meta description for every page, 140 to 160 characters, saying what the page offers and to whom.' : 'Replace the default meta description in index.html with a real one (140 to 160 characters). Add a unique description per route.',
  'default-ogImage': (f, b) => NOCODE(b) ? 'Upload a 1200x630 social image with your logo and headline in Site settings, Open Graph image.' : 'Create a 1200x630 social preview image with my logo and headline, save it as public/og.png, and set og:image and twitter:image in index.html to the ABSOLUTE URL https://<my-domain>/og.png. Remove any lovable.dev or builder og image URLs.',
  'default-author': () => 'In index.html change <meta name="author"> to my company name, and remove twitter:site if it points to the builder\'s account.',
  'default-twitterSite': () => 'Remove or replace the twitter:site meta tag that points to the builder\'s X account with my own handle.',
  'default-favicon': () => 'Replace the template favicon (vite.svg / placeholder) with my logo: add favicon.ico, a 32x32 PNG and a 180x180 apple-touch-icon in public/, and update the <link rel="icon"> tags.',
  'builder-badge': (f, b) => `Hide the "${TOOL(b)}" badge in project settings (on Lovable: Project settings, Hide badge, needs a paid plan).`,
  'title-slug': (f) => `Replace the page title "${f.title.match(/"(.+)"/)?.[1] ?? ''}" with my brand name and what the page offers, for example "<Brand> | <benefit in 5 words>", in index.html and in every route.`,
  'backend-offline': () => 'URGENT. My Supabase project is unreachable (paused or deleted). Steps: 1) open supabase.com dashboard and restore or unpause the project; 2) if it was deleted, create a new project, run the migrations from the repo, and update VITE_SUPABASE_URL and the anon key; 3) add a visible error state so users see "something went wrong" instead of a silent failure.',
  'selfhosted-backend-offline': () => 'URGENT. The Supabase API the site uses (self-hosted or on a custom domain) does not answer. Steps: 1) on the server, check that the Supabase containers run (docker compose ps) and look at the API gateway and auth logs; 2) check the domain DNS record, the TLS certificate and the reverse proxy in front of the gateway; 3) if it is a Supabase Cloud custom domain, check the project and the custom domain in the Supabase dashboard; 4) add a visible error state so users see "something went wrong" instead of a silent failure.',
  'secret-supabase-demo-key': () => 'URGENT. My self-hosted Supabase runs with the demo JWT secret and keys from the official .env.example, which are public. 1) Generate a new JWT secret and new anon and service_role keys as the Supabase self-hosting docs describe; 2) update the server .env and restart; 3) update the anon key in the frontend; 4) review the database for unknown changes.',
  'api-unreachable': (f) => `${f.title}. Check if the service still exists and the URL is right, update it, and show a friendly error state when it fails.`,
  'meta-security-headers': () => 'Remove Content-Security-Policy frame-ancestors and X-Frame-Options from <meta> tags (they do nothing there). If hosting allows, set them as real HTTP headers (Netlify _headers, Vercel vercel.json headers).',
  'title-missing': () => 'Add a unique <title> for this page.',
  'description-missing': () => 'Add a unique meta description (140 to 160 characters) for each route.',
  'og-missing': (f, b) => NOCODE(b) ? 'Set Open Graph title, description and image in page settings.' : 'Add og:title, og:description, og:image (absolute URL, 1200x630), og:url and twitter:card=summary_large_image meta tags for every route.',
  'og-image-relative': () => 'Make og:image an absolute URL (https://<domain>/og.png). Relative paths are ignored by Facebook, LinkedIn and Slack.',
  'viewport-missing': () => 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to the <head>.',
  'lang-missing': () => 'Set <html lang="en"> (or the site language) in index.html.',
  'favicon-missing': () => 'Add a favicon and apple-touch-icon.',
  'h1-missing': () => 'Make the main headline of this page an <h1> (exactly one per page). Keep the visual style.',
  'h1-multiple': () => 'Keep exactly one <h1> per page. Turn the other H1 headings into <h2> without changing how they look.',
  noindex: () => 'Remove the noindex robots meta tag from production pages.',
  'canonical-foreign': () => 'Set the canonical URL of every page to my custom domain (https://<my-domain>/<path>), not the builder subdomain. Also update og:url and sitemap.xml.',
  'spa-empty-html': (f, b) => /lovable/i.test(b) ? 'Optional: Lovable already serves a pre-rendered version to Google and AI crawlers. If link previews and other tools matter to you, ask Lovable: "Add prerendering for all public routes so the served HTML contains the page text, title and meta tags."' : 'Add server-side rendering or static prerendering for all public routes so the served HTML contains the text, title and meta tags (Next.js SSG, vite-plugin-ssr / vike, or a prerender step at build time).',
  'spa-shared-meta': (f, b) => 'Per-page titles are set only after JavaScript runs. Prerender each public route at build time (or move to SSR) so each URL serves its own <title>, description and og: tags in the raw HTML. Verify with: curl -s https://<domain>/<route> | grep -i "<title"',
  'title-duplicate': () => 'Give every page a unique title that says what that page is about.',
  'description-duplicate': () => 'Write a unique meta description per page.',
  placeholder: (f) => `Find and replace placeholder content on the site: ${f.title}. Text found: ${f.detail}. Replace with my real details (ask me for them if you don't have them). Do not invent addresses, phone numbers or emails.`,
  'copyright-stale': () => 'In the footer render the copyright year dynamically: © {new Date().getFullYear()} <Company>.',
  'dead-hash-links': (f) => `These links have href="#" and go nowhere: ${f.detail}. Point each to its real page or section, or remove it. List any you can't resolve and ask me.`,
  'social-placeholder': (f) => `Social icons link to platform homepages (${f.detail}). Replace with my real profile URLs, or remove icons for networks I don't use. Ask me for the URLs.`,
  'mailto-malformed': () => 'Fix the email link to mailto:<real address>.',
  'fake-testimonials': () => 'The testimonials section contains invented reviews. Remove it until I have real customer quotes, OR replace it with a section that uses only real quotes I provide (name, role, company, photo with permission). Never generate fictional testimonials.',
  'borrowed-logos': () => 'Remove the "Trusted by" logo strip with big-brand logos unless they are real customers. Replace with real customer logos I provide, or with a metric I can prove.',
  'img-broken': () => 'Fix or remove broken images listed in the report. Check the file paths and that the files exist in public/ or storage.',
  'img-placeholder': () => 'Replace placeholder images (placeholder.svg, placehold.co, picsum) with real images. Ask me for them, or use clearly licensed photos.',
  'img-alt-missing': () => 'Add descriptive alt text to every meaningful image and alt="" to decorative ones.',
  'mobile-hscroll': (f) => `On a 375px wide phone the page scrolls sideways. Elements wider than the screen: ${(f.evidence || []).join(', ')}. Fix with max-width: 100%, flex-wrap, overflow-wrap: anywhere on long words, and remove fixed widths. Test at 375px.`,
  'mobile-tap-targets': () => 'Make all buttons and links at least 44x44px touch area on mobile (padding, not font size). WCAG 2.2 minimum is 24x24px.',
  'mobile-small-text': () => 'Set minimum body text to 16px and small text to 12px or more on mobile.',
  'slow-lcp': () => 'Speed up the hero: serve the hero image as WebP/AVIF under 200 KB with width/height set and fetchpriority="high", preload the main font, lazy-load images below the fold, and defer non-critical scripts.',
  cls: () => 'Stop layout jumps: set width and height on all images and embeds, reserve space for banners and dynamic content, and use font-display: swap with a size-matched fallback.',
  'heavy-js': () => 'Reduce JavaScript: lazy-load routes with React.lazy, remove unused libraries, and import icons individually.',
  'console-errors': (f) => `Fix these console errors: ${(f.evidence || []).join(' | ')}`,
  'mixed-content': () => 'Load all images, scripts and styles over https.',
  'failed-requests': (f) => `These files fail to load: ${(f.evidence || []).join(', ')}. Fix the paths or remove the references.`,
  'robots-missing': () => 'Add public/robots.txt with "User-agent: *", "Allow: /" and "Sitemap: https://<domain>/sitemap.xml".',
  'robots-disallow-all': () => 'robots.txt blocks everything. Change it to allow crawling on production.',
  'sitemap-missing': () => 'Generate public/sitemap.xml listing every public route with my custom domain, and reference it in robots.txt. Regenerate it on each build.',
  'sitemap-foreign-host': () => 'Regenerate sitemap.xml so every URL uses my custom domain.',
  'sitemap-placeholder-host': () => 'sitemap.xml contains placeholder/localhost URLs. Regenerate it with my real domain.',
  'soft-404-home': () => 'Add a catch-all route that renders a real "Page not found" page with a link home, instead of showing the homepage for unknown URLs.',
  'soft-404': () => 'Make unknown URLs return HTTP 404 (host rule or SSR). If not possible, add <meta name="robots" content="noindex"> to the NotFound page.',
  'no-404-page': () => 'Add a NotFound page for unknown routes.',
  'link-broken-internal': (f) => `${f.title}. ${f.detail}. Either create that page or change the link to an existing one.`,
  'link-broken-external': (f) => `${f.title}. Update or remove the link.`,
  'form-fake-success': (f, b) => /lovable/i.test(b) ? `The form "${f.title.match(/"(.+?)"/)?.[1] ?? ''}" shows a success toast but never sends data. Connect it: store submissions in a Supabase table (with RLS: anon can insert only, never select) and send me an email notification via a Supabase Edge Function using Resend. Show the success message only after the insert succeeds, and an error message if it fails.` : 'Connect this form to a real backend (database insert, Formspree, or an email API called from a server function, never with a secret key in the browser). Show success only after the request succeeds.',
  'form-dead-backend': (f, b) => 'URGENT. My form posts to a Supabase project that no longer exists. Restore or unpause the project in the Supabase dashboard (free projects pause after 7 days of low activity), or connect a new project and update the Supabase URL and anon key. Then show an error message to the user if saving fails.',
  'form-dead': () => 'This form does nothing on submit. Wire the submit handler to a backend (database or email via a server function), add loading, success and error states, and validate required fields.',
  'form-mailto': () => 'Replace the mailto: form action with a real submission (database or email API from a server function).',
  'secret-supabase-service-role': () => 'URGENT. The Supabase service_role key is in the browser bundle. 1) In Supabase dashboard rotate the JWT secret / service_role key now. 2) Remove it from all frontend code and .env files prefixed with VITE_ or NEXT_PUBLIC_. 3) Move any code that needed it into a Supabase Edge Function. 4) Check database logs for unknown access.',
  'secret-supabase-secret': () => 'URGENT. A Supabase secret key (sb_secret_) is in the browser. Revoke it in the Supabase dashboard, remove it from frontend code, move privileged calls into an Edge Function.',
  'secret-stripe-secret': () => 'URGENT. Your Stripe secret key is public. Roll it in the Stripe dashboard now, then move all Stripe server calls into a backend function. The browser may only use pk_live.',
  'secret-openai-key': () => 'URGENT. Your OpenAI key is in the browser: anyone can spend your credits. Revoke it at platform.openai.com, then call OpenAI from a Supabase Edge Function or server route that holds the key as a secret.',
  'secret-anthropic-key': () => 'URGENT. Revoke the Anthropic key in the console and move the calls to a server function with the key stored as a secret.',
  'secret-openrouter-key': () => 'URGENT. Revoke the OpenRouter key and proxy calls through a server function.',
  'secret-github-token': () => 'URGENT. Revoke the GitHub token in GitHub settings now and remove it from the code.',
  'secret-resend-key': () => 'URGENT. Revoke the Resend key, then send email only from a server function.',
  'secret-sendgrid-key': () => 'URGENT. Revoke the SendGrid key, then send email only from a server function.',
  'secret-google-key': () => 'Restrict this Google API key in Google Cloud Console (HTTP referrer = your domain, only the APIs you need). If it is used for Gemini, move calls to a server function: referrer restrictions do not protect a generative API key.',
  'secret-source-maps': () => 'Disable production source maps (vite.config: build.sourcemap = false) unless you want your source public.',
  'secret-aws-key': () => 'Deactivate the AWS access key in IAM now and use server-side credentials.',
  'secret-groq-key': () => 'Revoke the Groq key and move calls to a server function.',
  'secret-gitlab-token': () => 'URGENT. Revoke the GitLab token in GitLab settings now and remove it from the code.',
  'secret-slack-webhook': () => 'Delete this incoming webhook in your Slack app settings and create a new one. Post to Slack only from a server function that keeps the webhook URL as a secret.',
  'secret-huggingface-token': () => 'Revoke the Hugging Face token in your Hugging Face settings and call the model from a server function that holds the token as a secret.',
  'secret-xai-key': () => 'URGENT. Revoke the xAI key in the xAI console and move the calls to a server function with the key stored as a secret.',
  'secret-perplexity-key': () => 'URGENT. Revoke the Perplexity key in the Perplexity API settings and move the calls to a server function.',
  'secret-replicate-token': () => 'URGENT. Revoke the Replicate token in your Replicate account and move the calls to a server function.',
  'secret-private-key': () => 'URGENT. A private key is in the public code. Treat it as compromised: replace the key pair or certificate it belongs to, and keep private keys only on the server.',
  'secret-elevenlabs-key': () => 'Revoke the ElevenLabs key and move calls to a server function.',
  'secret-mapbox-secret': () => 'Revoke the Mapbox secret token, use a public pk. token restricted to your domain.',
  'supabase-detected': () => 'Ask the builder: "Run a security review of all Supabase tables. Confirm Row Level Security is enabled on every table and that no policy allows anon SELECT on tables with personal data." On Lovable use Security, Run deep scan.',
};

// ---- extra checks (consent, images, JSON-LD, keyboard, ids, render-blocking, default messages) ----
Object.assign(T, {
  'render-blocking-script': (f, b) => NOCODE(b) ? 'In Site settings and Page settings, Custom code: add defer to every <script src> in the head (or move them to "Before </body>"). For analytics tags use async.' : 'Make every <script src> in index.html <head> non-blocking: add defer (or async for independent tags like analytics), or move it before </body>. Keep the main app bundle as type="module".',
  'duplicate-id': (f, b) => NOCODE(b) ? 'Find elements that share the same ID (Element settings, ID field) and make each ID unique, especially on symbols and components used more than once.' : `Make every id attribute unique across the page. ${f.detail || ''} Where a component renders more than once, generate ids with React useId() instead of hardcoding them.`,
  'form-default-messages': () => 'Select the form, open the Success and Error states and rewrite both messages: say what happens next ("I will reply within one working day") and give an alternative contact if sending fails.',
  'consent-missing': (f, b) => NOCODE(b) ? 'Add a consent manager (Finsweet Cookie Consent is free for Webflow, or Cookiebot/CookieYes), set Google Consent Mode defaults to "denied" before any tag loads, and load marketing tags only after consent. Or replace Google Analytics with a cookieless tool such as Plausible or Fathom.' : 'Add a cookie consent banner (for example orestbida/cookieconsent) and Google Consent Mode v2: set gtag("consent","default",{ad_storage:"denied",analytics_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"}) before any Google tag, update to "granted" only after the visitor accepts, and load Meta, LinkedIn or TikTok pixels only after consent. Or switch to cookieless analytics (Plausible, Fathom, Vercel Analytics).',
  'tracking-before-consent': (f, b) => NOCODE(b) ? 'Tracking sends data before the visitor accepts. In your consent tool, mark the tracking scripts as "marketing" or "analytics" so they are blocked until consent (Finsweet: fs-cc-categories on the script tag; Cookiebot: type="text/plain" data-cookieconsent). In GTM, use consent-aware triggers and set Consent Mode defaults to denied.' : 'Tracking fires before consent. Load the listed pixels only inside the consent "accept" callback, and set Google Consent Mode default to denied before the Google tag loads. Then test: open the site in a private window, do not click the banner, and confirm no requests go to google-analytics.com/g/collect (unless gcs=G100), facebook.com/tr or similar.',
  'analytics-duplicate': (f, b) => NOCODE(b) ? 'Google Analytics is installed twice. Keep one: either the GA field in Site settings, Integrations, or the tag in Google Tag Manager, and remove the other.' : 'Remove the duplicate Google Analytics installation so the gtag/js script and config run once per page.',
  'datalayer-missing': () => 'Add window.dataLayer = window.dataLayer || []; before the GTM snippet, and push consent defaults into it before GTM loads.',
  'jsonld-invalid': (f, b) => `Fix the JSON-LD block so it is valid JSON (check quotes, trailing commas, unescaped line breaks in CMS text). ${NOCODE(b) ? 'On CMS template pages, rich text or long text fields with quotes break JSON: use plain text fields or escape them.' : ''} Validate at validator.schema.org. Generate a clean block at misharin.dev/tools/schema-generator.`,
  'jsonld-incomplete': (f) => `Complete the structured data: ${f.detail || ''} Validate with Google Rich Results Test. A ready block can be generated at misharin.dev/tools/schema-generator.`,
  'jsonld-recommended': (f) => `Add the recommended structured data properties: ${f.detail || ''} They are optional, but help search engines show the page with a title, image and date.`,
  'jsonld-faq-not-visible': () => 'Only include questions in FAQPage schema that are visible on the page, word for word, or remove the FAQ schema.',
  'jsonld-rating-not-visible': () => 'Remove aggregateRating from the schema unless the reviews are shown on the page and are real.',
  'jsonld-missing': (f, b) => NOCODE(b) ? 'Add Organization and WebSite JSON-LD in Site settings, Custom code, Head (generate it at misharin.dev/tools/schema-generator), and Article schema on blog CMS templates.' : 'Add JSON-LD to index.html: Organization (name, url, logo, sameAs) and WebSite (name, url). Generate it at misharin.dev/tools/schema-generator.',
  'img-heavy': (f, b) => NOCODE(b) ? `Compress and resize these images before upload (Webflow can convert to WebP in the Assets panel, select images, Convert to WebP). ${f.detail || ''}` : `Compress and resize these images, convert to WebP or AVIF and keep each under 200 KB. ${f.detail || ''}`,
  'img-legacy-format': (f, b) => NOCODE(b) ? 'In the Assets panel select the JPG and PNG images and use Convert to WebP, then republish.' : 'Convert the large JPG and PNG images to WebP (or AVIF with a WebP fallback in <picture>).',
  'img-oversized': (f) => `Export these images at about twice the size they are displayed, not larger, or serve responsive sizes with srcset. ${f.detail || ''}`,
  'img-no-srcset': (f, b) => NOCODE(b) ? 'Use Image elements instead of background images or embeds for content images, so Webflow generates responsive srcset automatically.' : 'Serve responsive images: add srcset and sizes (or use your framework image component) for every large image.',
  'img-not-lazy': () => 'Add loading="lazy" to images below the first screen. Keep the first-screen hero image eager.',
  'img-hero-lazy': (f, b) => NOCODE(b) ? 'Select the hero image, open Element settings and set Load to "Eager".' : 'Remove loading="lazy" from the first-screen hero image and add fetchpriority="high".',
  'keyboard-trap': (f) => `Keyboard focus gets stuck (${f.detail || ''}). Check the element: it may intercept Tab with keydown handlers, or a hidden modal or menu keeps focus. Focus must move to the next element on Tab, and modals must release focus when closed.`,
  'focus-not-visible': (f, b) => NOCODE(b) ? 'Add a visible focus style: select links and buttons, Focus (Keyboard) state, add an outline or box shadow. Remove any global outline: none.' : 'Remove outline: none from global CSS and add a visible :focus-visible style for links, buttons and inputs (for example outline: 2px solid currentColor; outline-offset: 2px).',
});

// ---- AI visibility ----
Object.assign(T, {
  'ai-search-bots-blocked': (f, b) => NOCODE(b) ? 'Open Site settings, SEO, robots.txt and remove the Disallow rules for these AI search bots (keep them allowed). Training bots like GPTBot or Google-Extended can stay blocked if you prefer.' : 'Edit public/robots.txt: remove Disallow rules for OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot, Googlebot and Bingbot. Keep training bots (GPTBot, ClaudeBot, Google-Extended) as you prefer.',
  'llms-txt-missing': (f, b) => NOCODE(b) ? 'Webflow serves llms.txt from a file: create a Markdown llms.txt ("# Site name", "> one-line summary", then "## Pages" with [title](url): description lines) and host it at /llms.txt (in Webflow via a reverse proxy or a redirect to a hosted file).' : 'Create public/llms.txt in Markdown: "# <Site name>", a "> one-line summary", then "## Pages" with "- [Title](https://...): what it is" for the 5 to 15 most important pages.',
  'llms-txt-no-links': () => 'Add the key pages to /llms.txt: "## Section" headings with "- [Page name](absolute URL): short description" lines, 10 to 40 pages that answer what visitors ask most.',
  'llms-txt-malformed': () => 'Rewrite /llms.txt to the llmstxt.org format: "# Site name", "> summary", then "## Section" headings with "- [Title](absolute URL): short description" lines. Serve it as plain text, not HTML.',
  'ai-prompt-injection': () => 'Remove the hidden text or HTML comment that gives instructions to AI assistants. Search and AI engines treat it as manipulation. Check plugins, embeds and custom code for where it comes from.',
  'article-date-missing': (f, b) => NOCODE(b) ? 'On the blog CMS template add a visible date (bind the Published date field) and add datePublished and dateModified to the Article JSON-LD in page settings.' : 'Add a visible publish date to article pages and datePublished (plus dateModified after real updates) to the Article JSON-LD.',
  'article-author-missing': (f, b) => NOCODE(b) ? 'Add an Author reference field to the blog collection, show the author on the template, and add "author": {"@type": "Person", "name": ..., "url": ...} to the Article JSON-LD.' : 'Add a visible byline to article pages and "author": {"@type":"Person","name":"...","url":"..."} to the Article JSON-LD.',
  'schema-sameas-missing': () => 'Add "sameAs": [LinkedIn, GitHub, X, Crunchbase or Wikipedia profile URLs] to your Organization or Person JSON-LD.',
  'feed-missing': (f, b) => NOCODE(b) ? 'Webflow generates RSS for CMS collections: enable it in the collection settings and add <link rel="alternate" type="application/rss+xml" href="..."> to the head.' : 'Generate an RSS feed for blog posts (for example /blog/feed.xml) and link it in <head> with rel="alternate" type="application/rss+xml".',
  'keyword-stuffing': (f) => `Rewrite the page so ${f.title.split('"')[1] || 'the main keyword'} appears naturally, use synonyms and say things once.`,
  'llms-txt-not-link': () => 'Edit /llms.txt so every "- " item under an H2 is a link: "- [Page name](https://absolute-url): what it covers". Move free text such as FAQ answers or contact lines into a paragraph above the first H2 section, or link each item to the page that answers it.',
  'llms-txt-no-descriptions': () => 'In /llms.txt add a short ": description" after each link, for example "- [Pricing](https://example.com/pricing): plans, limits and what is included".',
  'llms-txt-too-many-links': () => 'Cut /llms.txt down to the 10 to 40 pages that matter most. Move the rest under an "## Optional" section or into /llms-full.txt.',
  'llms-txt-broken-links': () => 'Fix or remove the llms.txt links that do not open: update moved pages to their new address, remove deleted ones, and for API or MCP endpoints that refuse GET link their documentation page instead.',
  'date-not-visible': (f, b) => NOCODE(b) ? 'On the page or CMS template show the date as text near the title ("Last updated" bound to the Updated date field), matching dateModified in the JSON-LD.' : 'Show the publish and update dates as visible text near the title ("Last updated 12 December 2026"), from the same value as dateModified in the JSON-LD.',
});

export function fixPrompt(f, builder) {
  const key = f.id.startsWith('axe-') ? 'axe' : f.id;
  if (key === 'axe') return `Fix this accessibility issue across the site: ${f.title}. Example element: ${(f.evidence || [])[0] ?? ''}`;
  const fn = T[key];
  return fn ? fn(f, builder) : null;
}

export function fixPack(findings, builder) {
  const tool = TOOL(builder);
  const items = findings.filter((f) => f.sev !== 'pass' && f.sev !== 'info' && f.fix).sort((a, b) => sevRank(a.sev) - sevRank(b.sev));
  const lines = [
    `You are fixing launch issues on my website, found by an automated QA scan. Work through the list in order. Make minimal, focused changes. Do not invent business details (names, phone numbers, addresses, reviews): if something real is needed, list it at the end as a question for me. After the changes, summarise what you changed per item.`,
    '',
  ];
  items.forEach((f, i) => lines.push(`${i + 1}. [${f.sev.toUpperCase()}] ${f.title}${f.pages?.length ? ` (pages: ${f.pages.slice(0, 3).map((p) => new URL(p).pathname).join(', ')})` : ''}\n   ${f.fix}`));
  return { tool, text: lines.join('\n') };
}
const sevRank = (s) => ({ critical: 0, high: 1, medium: 2, low: 3 })[s] ?? 9;
