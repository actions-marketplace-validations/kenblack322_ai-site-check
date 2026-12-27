// Local fixture: a Lovable-like SPA with known, deliberate problems, plus a mock Supabase.
// Only target for ACTIVE form tests. Submissions land in fixture/data/leads.json.
// Run: node fixture/server.mjs [port] [variant]   variant: full (default) | fakeonly | clean
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const PORT = Number(process.argv[2] || 4400);
const VARIANT = process.argv[3] || 'full';
const DATA = new URL('./data', import.meta.url).pathname;
mkdirSync(DATA, { recursive: true });
const LEADS = `${DATA}/leads.json`;
// The real Lovable favicon is not redistributed; put a copy at ../../runs/lov_fav.ico to test fingerprinting.
const FAV_PATH = new URL('../../runs/lov_fav.ico', import.meta.url);
export const HAS_LOVABLE_FAV = existsSync(FAV_PATH);
const FAV = HAS_LOVABLE_FAV ? readFileSync(FAV_PATH) : Buffer.from('AAABAAEAAQEAAAEAIAAwAAAAFgAAACgAAAABAAAAAgAAAAEAIAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8AAAAAAA==', 'base64');

const shell = (title, desc) => `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title><meta name="description" content="${desc}"><meta name="author" content="Lovable">
<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:image" content="https://lovable.dev/opengraph-image-p98pqg.png"><meta property="og:site_name" content="Lovable">
<meta name="twitter:site" content="@lovable_dev"></head><body><div id="root"></div><script type="module" src="/assets/index-fx01.js"></script></body></html>`;

const CLEAN_SHELL = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Brightline Plumbing | Same-day repairs in Leeds</title><meta name="description" content="Licensed plumbers in Leeds. Same-day repairs, boiler service and fixed prices. Call or book online in two minutes."><meta property="og:title" content="Brightline Plumbing"><meta property="og:description" content="Same-day plumbing repairs in Leeds."><meta property="og:image" content="http://localhost:${PORT}/og.png"><link rel="icon" href="/icon.svg"></head><body><div id="root"><h1>Brightline Plumbing</h1><p>Same-day repairs in Leeds. Fixed prices, licensed engineers, honest advice.</p></div><script type="module" src="/assets/index-fx01.js"></script></body></html>`;

// The "bundle": a tiny router that renders pages client side, like a Vite React app.
const bundle = (variant) => `
const SUPABASE_URL = "http://localhost:${PORT}/mock-supabase";
const DEAD_SUPABASE_URL = "https://zzqqxxyywwvvuuttssrr.supabase.co";
const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF4Zml4dHVyZSIsInJvbGUiOiJhbm9uIn0.fixturesignature000";
const root = document.getElementById('root');
const nav = '<nav><a href="/">Home</a> <a href="/contact">Contact</a> <a href="/pricing">Pricing</a> <a href="/login">Log in</a> <a href="#">Blog</a> <a href="#">Careers</a> <a href="#">Press</a> <a href="https://facebook.com">Facebook</a></nav>';
const footer = '<footer><p>© 2024 Your Company. All rights reserved.</p><a href="mailto:hello@yourcompany.com">hello@yourcompany.com</a></footer>';
function toast(msg){ const t=document.createElement('div'); t.setAttribute('role','status'); t.textContent=msg; document.body.appendChild(t); }
const pages = {
  '/': () => nav + '<h1>Grow faster with AI</h1><p>Lorem ipsum dolor sit amet, consectetur adipiscing elit. Call us at (555) 123-4567 or visit 123 Main Street.</p>'
    + '<section><h2>Trusted by</h2><img alt="Google" src="/logo/google.svg" width="80" height="30"><img alt="Microsoft" src="/logo/microsoft.svg" width="80" height="30"><img alt="Stripe" src="/logo/stripe.svg" width="80" height="30"></section>'
    + '<section class="testimonials"><h2>What our customers say</h2>'
    + '<div><img src="https://i.pravatar.cc/80?img=1" alt=""><p>"This changed our business completely."</p><strong>Sarah Chen</strong><span>CEO at TechCorp</span></div>'
    + '<div><img src="https://i.pravatar.cc/80?img=2" alt=""><p>"Incredible results in two weeks."</p><strong>Michael Rodriguez</strong><span>Founder, StartupXYZ</span></div>'
    + '<div><img src="https://i.pravatar.cc/80?img=3" alt=""><p>"Best tool we have ever used."</p><strong>Emily Davis</strong><span>CMO at InnovateCo</span></div></section>'
    + '<p><a href="/signup">Get started</a> <a href="/book">Book a call</a></p>' + footer,
  '/contact': () => nav + '<h1>Contact</h1>'
    + '<h2>Real form</h2><form id="ok"><input name="name" required placeholder="Name"><input name="email" type="email" required placeholder="Email"><textarea name="message" required></textarea><button type="submit">Send message</button></form>'
    + '<h2>Newsletter</h2><form id="fake"><input name="email" type="email" required placeholder="Email"><button type="submit">Subscribe</button></form>'
    + '<h2>Callback</h2><form id="dead"><input name="phone" type="tel" required placeholder="Phone"><button type="submit">Call me back</button></form>'
    + '<h2>Quote</h2><form id="deadbackend"><input name="email" type="email" required><button type="submit">Get a quote</button></form>'
    + '<h2>Email us</h2><form action="mailto:hello@yourcompany.com" method="post"><input name="subject"><button type="submit">Open email</button></form>' + footer,
  '/book': () => nav + '<h1>Book</h1><form id="radix"><input name="name" required><input name="email" type="email" required>'
    + '<div role="radiogroup" aria-required="true"><button type="button" role="radio" aria-checked="false" value="a">Office A</button><button type="button" role="radio" aria-checked="false" value="b">Office B</button></div>'
    + '<button type="submit">Request booking</button></form>' + footer,
  '/login': () => nav + '<h1>Log in</h1><form id="login"><input type="email" name="email" required><input type="password" name="password" required><button type="submit">Log in</button></form>' + footer,
  '/pricing': () => nav + '<h1>Pricing</h1><p>[Insert pricing here]</p><p>Contact john@example.com for enterprise.</p>' + footer,
};
const notFound = () => '<h1>404</h1><p>Oops! Page not found</p><a href="/">Return to Home</a>';
function render(){ document.title = location.pathname === '/' ? document.title : document.title; root.innerHTML = (pages[location.pathname] || notFound)(); wire(); if(!pages[location.pathname]) console.error('404 Error: User attempted to access non-existent route:', location.pathname); }
async function insert(base, table, row){ const r = await fetch(base + '/rest/v1/' + table, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify(row) }); if(!r.ok) throw new Error('insert failed'); }
function data(f){ return Object.fromEntries(new FormData(f)); }
function wire(){
  const ok = document.getElementById('ok'); if (ok) ok.onsubmit = async (e) => { e.preventDefault(); try { await insert(SUPABASE_URL, 'leads', data(ok)); toast('Thanks! Your message has been sent.'); } catch { toast('Something went wrong, try again.'); } };
  ${variant === 'fakeonly' ? '' : ''}
  const fake = document.getElementById('fake'); if (fake) fake.onsubmit = async (e) => { e.preventDefault(); await new Promise((r) => setTimeout(r, 800)); toast("You're on the list! We'll be in touch."); };
  const dead = document.getElementById('dead'); if (dead) dead.onsubmit = (e) => { e.preventDefault(); };
  const db = document.getElementById('deadbackend'); if (db) db.onsubmit = async (e) => { e.preventDefault(); try { await insert(DEAD_SUPABASE_URL, 'quotes', data(db)); toast('Quote request sent!'); } catch { /* silent failure, typical */ } };
  const rx = document.getElementById('radix'); if (rx) { rx.querySelectorAll('[role=radio]').forEach((b) => b.onclick = () => { rx.querySelectorAll('[role=radio]').forEach((x) => x.setAttribute('aria-checked','false')); b.setAttribute('aria-checked','true'); }); rx.onsubmit = async (e) => { e.preventDefault(); if (!rx.querySelector('[aria-checked=true]')) { toast('Please choose an office.'); return; } await insert(SUPABASE_URL, 'bookings', data(rx)); toast('Booking requested, thank you!'); }; }
  const lg = document.getElementById('login'); if (lg) lg.onsubmit = (e) => { e.preventDefault(); toast('LOGIN WAS SUBMITTED, scanner must never do this'); fetch('/mock-supabase/auth/v1/token', { method: 'POST' }); };
}
document.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && a.origin === location.origin && !a.getAttribute('href').startsWith('#')) { e.preventDefault(); history.pushState({}, '', a.href); render(); } });
window.onpopstate = render;
render();
`;

const FAKEONLY_BUNDLE = `const root=document.getElementById('root');root.innerHTML='<h1>Book a table</h1><form id="f"><input name="name" required><input type="email" name="email" required><button type="submit">Reserve</button></form>';
document.getElementById('f').onsubmit=async(e)=>{e.preventDefault();await new Promise((r)=>setTimeout(r,1000));const t=document.createElement('p');t.textContent="Request received. We'll confirm your table by email.";document.body.appendChild(t);};`;

const CLEAN_BUNDLE = `const root=document.getElementById('root');
const nav='<nav><a href="/">Home</a> <a href="/contact">Contact</a></nav>';
const foot='<footer><p>© '+new Date().getFullYear()+' Brightline Plumbing Ltd. 14 Kirkgate, Leeds LS1 6BY. <a href="tel:+441130000000">0113 000 0000</a></p></footer>';
const pages={'/':()=>nav+'<h1>Brightline Plumbing</h1><p>Same-day repairs in Leeds. Fixed prices, licensed engineers, honest advice. We have fixed boilers, leaks and blocked drains across West Yorkshire since 2011.</p><p><a href="/contact">Book a visit</a></p>'+foot,
'/contact':()=>nav+'<h1>Book a visit</h1><form id="c"><label>Name <input name="name" required></label><label>Email <input type="email" name="email" required></label><label>What needs fixing <textarea name="msg" required></textarea></label><button type="submit">Send request</button></form>'+foot};
function render(){document.title=location.pathname==='/contact'?'Book a visit | Brightline Plumbing':'Brightline Plumbing | Same-day repairs in Leeds';root.innerHTML=(pages[location.pathname]||(()=>'<h1>Page not found</h1><a href="/">Home</a>'))();const c=document.getElementById('c');if(c)c.onsubmit=async(e)=>{e.preventDefault();const r=await fetch('/mock-supabase/rest/v1/leads',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(c)))});const p=document.createElement('p');p.textContent=r.ok?'Thanks, we will call you within an hour.':'Sorry, sending failed. Please call us.';c.after(p);};}
document.addEventListener('click',(e)=>{const a=e.target.closest('a');if(a&&a.origin===location.origin){e.preventDefault();history.pushState({},'',a.href);render();}});window.onpopstate=render;render();`;

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (code, body, type = 'text/html') => { res.writeHead(code, { 'content-type': type }); res.end(body); };
  if (u.pathname.startsWith('/mock-supabase/')) {
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); return res.end(); }
    if (req.method === 'GET') return send(404, '{"message":"no route"}', 'application/json');
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const leads = existsSync(LEADS) ? JSON.parse(readFileSync(LEADS, 'utf8')) : [];
      leads.push({ at: new Date().toISOString(), path: u.pathname, body: b });
      writeFileSync(LEADS, JSON.stringify(leads, null, 2));
      res.writeHead(201, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end('[]');
    });
    return;
  }
  if (u.pathname === '/assets/index-fx01.js') return send(200, VARIANT === 'fakeonly' ? FAKEONLY_BUNDLE : VARIANT === 'clean' ? CLEAN_BUNDLE : bundle(VARIANT), 'text/javascript');
  if (u.pathname === '/favicon.ico') return send(200, FAV, 'image/x-icon');
  if (u.pathname === '/icon.svg' || u.pathname.startsWith('/logo/')) return send(200, '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="30"><rect width="80" height="30" fill="#888"/></svg>', 'image/svg+xml');
  if (u.pathname === '/robots.txt') return send(200, VARIANT === 'clean' ? 'User-agent: *\nAllow: /\n' : '<!doctype html><html><body><div id="root"></div></body></html>'); // SPA fallback, like Lovable
  if (u.pathname === '/sitemap.xml') return VARIANT === 'clean' ? send(200, `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>http://localhost:${PORT}/</loc></url><url><loc>http://localhost:${PORT}/contact</loc></url></urlset>`, 'application/xml') : send(200, shell('x', 'x'));
  if (VARIANT === 'clean' && !['/', '/contact', '/og.png'].includes(u.pathname) && !u.pathname.startsWith('/assets')) return send(404, CLEAN_SHELL);
  // every route returns the same SPA shell with 200 (soft 404), like Lovable hosting
  return send(200, VARIANT === 'clean' ? CLEAN_SHELL : VARIANT === 'fakeonly' ? shell('table-booking-app', 'Book a table') : shell('Vite + React + TS', 'Lovable Generated Project'));
}).listen(PORT, '127.0.0.1', () => console.log(`fixture ${VARIANT} on http://localhost:${PORT}`));
