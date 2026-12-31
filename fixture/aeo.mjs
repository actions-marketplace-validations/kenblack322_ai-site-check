// Fixture for the llms.txt format and answer readiness checks. Run: node fixture/aeo.mjs [port] [variant]
// bad: llms.txt with text items, links without descriptions, dead and 405 links, 85 links; article page with statement
// headings, question headings answered indirectly, dateModified only in JSON-LD, no lists or tables.
// good: the same site written the way the checks suggest.
import http from 'node:http';
const PORT = Number(process.argv[2] || 4450);
const VARIANT = process.argv[3] || 'bad';
const O = `http://localhost:${PORT}`;
const filler = (n, seed) => Array.from({ length: n }, (_, i) => `${seed} ${['teams', 'plan', 'review', 'content', 'pages', 'launch', 'editors', 'design'][i % 8]} work${i % 5 ? '' : '.'}`).join(' ');
const para = (seed) => `<p>${filler(14, seed)} Each step is agreed in writing before work starts, so nobody is surprised later.</p>`;

const llmsBad = ['# Northfield Studio', '', '> Brand and Webflow web design studio in Manchester.', '', '## Pages',
  `- [Gone page](${O}/gone): removed last year`, `- [MCP endpoint](${O}/mcp): tools for agents`, `- [Work](${O}/work)`,
  ...Array.from({ length: 82 }, (_, i) => `- [Case ${i + 1}](${O}/work#c${i + 1}): project ${i + 1}`), '', '## About',
  'Questions and answers:', '- Who runs Northfield? Two designers in Manchester.', '- How do I book? Email the studio.', ''].join('\n');
const llmsGood = ['# Northfield Studio', '', '> Brand and Webflow web design studio in Manchester.', '', 'Northfield is run by two designers. Book by email.', '',
  '## Pages', `- [Work](${O}/work): selected projects`, `- [Process](${O}/process): how a project runs, step by step`, ''].join('\n');

const heads = ['Our approach', 'Discovery workshop', 'Brand system', 'Design in Figma', 'Build in Webflow', 'Content migration', 'Launch day', 'Training the team', 'Support after launch'];
const bad = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>How we run a Webflow project | Northfield</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"BlogPosting","headline":"How we run a Webflow project","datePublished":"2026-11-02","dateModified":"2026-12-03","author":{"@type":"Person","name":"Ana Lee"}}</script>
</head><body><nav><ul><li><a href="/">Home</a></li><li><a href="/work">Work</a></li><li><a href="/about">About</a></li></ul></nav>
<main><h1>How we run a Webflow project</h1>${para('Intro')}
<h2>How long does a Webflow project take?</h2><p>In this article we will look at many of the different factors that can influence how long a project takes, including scope, content readiness, the number of stakeholders involved and the time it takes to collect feedback from everyone.</p>${para('Time')}
<h2>What does a Webflow site cost?</h2><p>Great question, and one we hear a lot from founders.</p>${para('Cost')}
${heads.map((h) => `<h2>${h}</h2>${para(h)}${para(h + ' more')}`).join('\n')}
</main><footer><ul><li><a href="/privacy">Privacy</a></li><li><a href="/terms">Terms</a></li></ul></footer></body></html>`;
const good = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>How we run a Webflow project | Northfield</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"BlogPosting","headline":"How we run a Webflow project","datePublished":"2026-11-02","dateModified":"2026-12-03","author":{"@type":"Person","name":"Ana Lee"}}</script>
</head><body><nav><a href="/">Home</a><a href="/work">Work</a></nav>
<main><h1>How we run a Webflow project</h1><p>By Ana Lee. Last updated 3 December 2026.</p>${para('Intro')}
<h2>How long does a Webflow project take?</h2><p>Most projects take six to ten weeks from workshop to launch.</p>${para('Time')}
<h2>What does a Webflow site cost?</h2><p>A marketing site usually costs between 8,000 and 20,000 pounds.</p>
<table><tr><th>Size</th><th>Price</th></tr><tr><td>Small</td><td>8,000</td></tr><tr><td>Large</td><td>20,000</td></tr></table>${para('Cost')}
<h2>What happens in the discovery workshop?</h2><p>We agree goals, pages and content owners in one half-day session.</p>${para('Workshop')}
<h2>Which steps does a project have?</h2><p>A project has five steps.</p><ol><li>Workshop</li><li>Brand system</li><li>Design</li><li>Build</li><li>Launch</li></ol>${para('Steps')}${para('Steps more')}
<h2>Do you train the team?</h2><p>Yes, every project ends with a recorded Editor training.</p>${para('Training')}${para('Training more')}
</main><footer><a href="/privacy">Privacy</a></footer></body></html>`;

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (code, type, body) => { res.writeHead(code, { 'content-type': type }); res.end(req.method === 'HEAD' ? undefined : body); };
  if (u.pathname === '/robots.txt') return send(200, 'text/plain', 'User-agent: *\nAllow: /\n');
  if (u.pathname === '/llms.txt') return send(200, 'text/plain', VARIANT === 'good' ? llmsGood : llmsBad);
  if (u.pathname === '/mcp') return send(405, 'application/json', '{"error":"Method not allowed"}');
  if (['/work', '/process'].includes(u.pathname)) return send(200, 'text/html', '<!doctype html><title>Work</title><h1>Work</h1>');
  if (u.pathname === '/') return send(200, 'text/html', VARIANT === 'good' ? good : bad);
  send(404, 'text/html', '<h1>Not found</h1>');
}).listen(PORT, '127.0.0.1', () => console.log(`aeo ${VARIANT} on ${O}`));
