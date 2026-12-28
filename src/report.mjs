// Score + HTML/Markdown/JSON report.
import { fixPrompt, fixPack } from './fixes.mjs';
import { SEV_ORDER } from './util.mjs';

export const CATS = { trust: 'Trust and content', forms: 'Forms', links: 'Links', seo: 'SEO and link previews', mobile: 'Mobile', a11y: 'Accessibility', security: 'Security', perf: 'Speed' };
const PENALTY = { critical: 20, high: 8, medium: 3, low: 1, info: 0, pass: 0 };

export function score(findings) {
  const byCat = {};
  for (const c of Object.keys(CATS)) byCat[c] = 100;
  let total = 100;
  const capPerCat = {};
  for (const f of findings) {
    const p = PENALTY[f.sev] ?? 0;
    capPerCat[f.cat] = (capPerCat[f.cat] ?? 0) + p;
    byCat[f.cat] = Math.max(0, (byCat[f.cat] ?? 100) - p * 2);
  }
  // each category can take at most 30 points off the total, so one noisy area does not sink everything
  for (const c of Object.keys(capPerCat)) total -= Math.min(30, capPerCat[c]);
  // a critical finding caps the overall score
  if (findings.some((f) => f.sev === 'critical')) total = Math.min(total, 49);
  return { total: Math.max(0, Math.round(total)), byCat };
}

export function enrich(result) {
  const builder = result.meta.builder?.builder ?? 'unknown';
  for (const f of result.findings) f.fix = fixPrompt(f, builder);
  result.findings.sort((a, b) => (SEV_ORDER[a.sev] ?? 9) - (SEV_ORDER[b.sev] ?? 9));
  result.score = score(result.findings);
  result.pack = fixPack(result.findings, builder);
  return result;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function toHtml(r, { free = false } = {}) {
  const real = r.findings.filter((f) => !['pass', 'info'].includes(f.sev));
  const passes = r.findings.filter((f) => f.sev === 'pass');
  const infos = r.findings.filter((f) => f.sev === 'info');
  const counts = ['critical', 'high', 'medium', 'low'].map((s) => [s, real.filter((f) => f.sev === s).length]);
  const grade = r.score.total >= 85 ? 'Ready to launch' : r.score.total >= 65 ? 'Almost there' : r.score.total >= 40 ? 'Needs work' : 'Not ready';
  const card = (f) => `<details class="f ${f.sev}"><summary><span class="sev">${f.sev}</span><span class="cat">${esc(CATS[f.cat] ?? f.cat)}</span> ${esc(f.title)}</summary>
    ${f.detail ? `<p>${esc(f.detail)}</p>` : ''}${f.evidence?.length ? `<ul class="ev">${f.evidence.map((e) => `<li><code>${esc(typeof e === 'string' ? e : JSON.stringify(e))}</code></li>`).join('')}</ul>` : ''}
    ${f.pages?.length ? `<p class="pg">Pages: ${f.pages.slice(0, 5).map((p) => esc(new URL(p).pathname)).join(', ')}</p>` : ''}
    ${f.fix ? (free ? `<div class="fix locked">Fix prompt for ${esc(r.pack.tool)} is in the paid report</div>` : `<div class="fix"><b>Paste into ${esc(r.pack.tool)}:</b><pre>${esc(f.fix)}</pre></div>`) : ''}</details>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Launch check: ${esc(new URL(r.meta.startUrl).host)}</title>
<style>
:root{--bg:#fbfaf7;--fg:#1d1d1b;--mut:#6b6a66;--card:#fff;--line:#e7e4dc;--crit:#b42318;--high:#c4320a;--med:#b54708;--low:#475467;--ok:#067647}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--fg:#eceae4;--mut:#a3a19a;--card:#1e1e1c;--line:#2f2e2b}}
body{background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,system-ui,sans-serif;margin:0;padding:24px 16px}main{max-width:880px;margin:0 auto}
h1{font-size:22px;margin:0 0 4px}.mut{color:var(--mut)}.top{display:flex;gap:20px;align-items:center;flex-wrap:wrap;margin:16px 0}
.score{font-size:56px;font-weight:700;line-height:1}.chips span{display:inline-block;padding:2px 10px;border-radius:99px;border:1px solid var(--line);margin:2px;font-size:13px}
.cats{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:12px 0}.cats div{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-size:13px}.cats b{font-size:20px;display:block}
.f{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--low);border-radius:8px;margin:8px 0;padding:10px 14px}.f.critical{border-left-color:var(--crit)}.f.high{border-left-color:var(--high)}.f.medium{border-left-color:var(--med)}
summary{cursor:pointer;font-weight:600}.sev{text-transform:uppercase;font-size:11px;letter-spacing:.04em;margin-right:8px;color:var(--mut)}.cat{font-size:12px;color:var(--mut);margin-right:6px;font-weight:400}
pre{white-space:pre-wrap;background:var(--bg);border:1px solid var(--line);padding:10px;border-radius:6px;font-size:13px}code{font-size:12px;word-break:break-all}.fix.locked{color:var(--mut);font-style:italic}
.shots{display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap}.shots img{border:1px solid var(--line);border-radius:6px;max-width:100%}.shots .m{width:180px}.shots .d{width:min(100%,560px)}
.ok li{color:var(--ok)}
</style></head><body><main>
<h1>Launch check: ${esc(new URL(r.meta.startUrl).host)}</h1>
<div class="mut">Built with: ${esc(r.meta.builder?.builder)} · ${r.meta.pages.length} pages scanned · ${r.meta.durationSec}s · ${esc(r.meta.startedAt.slice(0, 16).replace('T', ' '))} UTC</div>
<div class="top"><div><div class="score">${r.score.total}</div><div class="mut">${grade}</div></div>
<div class="chips">${counts.map(([s, n]) => `<span>${n} ${s}</span>`).join('')}</div></div>
<div class="cats">${Object.entries(CATS).map(([k, v]) => `<div>${esc(v)}<b>${r.score.byCat[k]}</b></div>`).join('')}</div>
${r.meta.screens ? `<div class="shots">${r.meta.screens.desktop ? `<img class="d" src="${r.meta.screens.desktop}" alt="Desktop screenshot">` : ''}${r.meta.screens.mobile ? `<img class="m" src="${r.meta.screens.mobile}" alt="Mobile screenshot">` : ''}</div>` : ''}
<h2>Issues (${real.length})</h2>${real.map(card).join('')}
${passes.length ? `<h2>Working</h2><ul class="ok">${passes.map((f) => `<li>${esc(f.title)}</li>`).join('')}</ul>` : ''}
${infos.length ? `<h2>Good to know</h2>${infos.map(card).join('')}` : ''}
${free ? '' : `<h2>Fix everything in one go</h2><p class="mut">Paste into ${esc(r.pack.tool)}. It goes through the list in order and asks you for real details it should not invent.</p><pre>${esc(r.pack.text)}</pre>`}
<p class="mut">Passive scan: we loaded ${r.meta.pages.length} public pages like a visitor, respected robots.txt and sent nothing through your forms (every submit was intercepted).</p>
<p class="mut" style="font-size:12px">Useful? <a href="https://github.com/kenblack322/ai-site-check">A star on GitHub</a> helps others find it.</p>
</main></body></html>`;
}

export function toMarkdown(r) {
  const real = r.findings.filter((f) => !['pass', 'info'].includes(f.sev));
  let s = `# ${r.meta.startUrl}\nbuilder: ${r.meta.builder?.builder} (${(r.meta.builder?.signals || []).join(', ')}) · score ${r.score.total} · pages ${r.meta.pages.length} · ${r.meta.durationSec}s · requests ${r.meta.requests}\n\n`;
  for (const f of r.findings) s += `- [${f.sev}] (${f.cat}) ${f.id}: ${f.title}${f.detail ? ` :: ${f.detail.slice(0, 220)}` : ''}${f.evidence ? ` :: ${JSON.stringify(f.evidence).slice(0, 200)}` : ''}\n`;
  s += `\ncounts: ${['critical', 'high', 'medium', 'low'].map((x) => `${x}=${real.filter((f) => f.sev === x).length}`).join(' ')}\n`;
  return s;
}
