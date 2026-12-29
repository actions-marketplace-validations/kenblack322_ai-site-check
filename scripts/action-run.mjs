#!/usr/bin/env node
// Used by action.yml. Reads the CLI --json output, writes outputs, job summary,
// optional sticky PR comment, and sets the exit code from fail-on.
// Usage: node action-run.mjs <result.json>
import { readFileSync, appendFileSync } from 'node:fs';

const file = process.argv[2];
const env = process.env;
const failOn = (env.INPUT_FAIL_ON || 'high').toLowerCase();
const ignore = parseIgnore(env.INPUT_IGNORE);
const wantComment = String(env.INPUT_COMMENT).toLowerCase() === 'true';
const MARK = '<!-- ai-site-check-action -->';
const STAR = 'Useful? A star helps others find it: https://github.com/kenblack322/ai-site-check';
const ORDER = ['critical', 'high', 'medium', 'low'];

// "noindex, sitemap-foreign-host" -> ['noindex', 'sitemap-foreign-host']
export function parseIgnore(v) {
  return String(v || '').split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
}

export function summarize(r, { failOn = 'high', ignore = [] } = {}) {
  if (!r || r.error) return { error: r?.error || 'No result', score: 0, issues: 0, high: 0, bySev: {}, top: [], fail: true };
  const all = (r.findings || []).filter((f) => !['pass', 'info'].includes(f.sev));
  const real = all.filter((f) => !ignore.includes(String(f.id || '').toLowerCase()));
  const ignored = [...new Set(all.filter((f) => !real.includes(f)).map((f) => f.id))];
  const locked = all.some((f) => f.id === 'site-down' && /\b(401|403)\b/.test(String(f.title)));
  const bySev = Object.fromEntries(ORDER.map((s) => [s, real.filter((f) => f.sev === s).length]));
  const high = bySev.critical + bySev.high;
  const limit = failOn === 'none' ? null : failOn === 'medium' ? ['critical', 'high', 'medium'] : ['critical', 'high'];
  const fail = limit ? real.some((f) => limit.includes(f.sev)) : false;
  const top = [...real].sort((a, b) => ORDER.indexOf(a.sev) - ORDER.indexOf(b.sev)).slice(0, 8);
  return { score: r.score?.total ?? 0, issues: real.length, high, bySev, top, fail, url: r.meta?.startUrl, builder: r.meta?.builder?.builder, mode: r.meta?.mode, reportFile: r.reportFile || '', ignored, locked };
}

export function markdown(s, { failOn = 'high' } = {}) {
  if (s.error) return `## AI Site Check\n\nCould not check: ${s.error}\n`;
  const L = [];
  L.push(`## AI Site Check: ${s.score}/100`);
  L.push('');
  L.push(`${s.url || ''}${s.builder && s.builder !== 'unknown' ? ` (built with ${s.builder})` : ''}`);
  L.push('');
  L.push('| Severity | Issues |', '| --- | --- |');
  for (const k of ORDER) L.push(`| ${k} | ${s.bySev[k]} |`);
  L.push('');
  if (s.top.length) {
    L.push('### Top issues', '');
    for (const f of s.top) L.push(`- **${f.sev}**: ${String(f.title).replace(/\s+/g, ' ')}`);
  } else L.push('No issues found.');
  L.push('');
  if (s.ignored?.length) L.push(`Ignored by config: ${s.ignored.join(', ')}.`, '');
  if (s.locked) L.push('The URL asks for a login. Preview deployments are often protected (Vercel Deployment Protection, Netlify password, Cloudflare Access). Pass the bypass secret or credentials in the headers input (for Vercel: x-vercel-protection-bypass), or make this URL reachable without a login, see https://github.com/kenblack322/ai-site-check#check-the-preview-before-you-ship', '');
  L.push(failOn === 'none' ? 'Gate: off (fail-on none).' : `Gate: ${s.fail ? 'failed' : 'passed'} (fail-on ${failOn}).`);
  L.push('');
  L.push(STAR);
  return L.join('\n') + '\n';
}

async function upsertComment(body) {
  const token = env.GITHUB_TOKEN, repo = env.GITHUB_REPOSITORY;
  let num = null;
  try { num = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).pull_request?.number; } catch {}
  if (!token || !repo || !num) { console.log('comment: not a pull_request run, skipped'); return; }
  const api = `https://api.github.com/repos/${repo}/issues`;
  const h = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'ai-site-check-action' };
  try {
    const list = await (await fetch(`${api}/${num}/comments?per_page=100`, { headers: h })).json();
    const mine = Array.isArray(list) ? list.find((c) => c.body?.includes(MARK)) : null;
    const res = mine
      ? await fetch(`${api}/comments/${mine.id}`, { method: 'PATCH', headers: h, body: JSON.stringify({ body: MARK + '\n' + body }) })
      : await fetch(`${api}/${num}/comments`, { method: 'POST', headers: h, body: JSON.stringify({ body: MARK + '\n' + body }) });
    if (!res.ok) console.log(`::warning::PR comment failed (${res.status}). The job needs permissions: pull-requests: write`);
  } catch (e) { console.log(`::warning::PR comment failed: ${e.message}`); }
}

if (file) {
  let r = null;
  try { r = JSON.parse(readFileSync(file, 'utf8')); } catch { r = { error: 'The CLI did not return valid JSON' }; }
  const s = summarize(r, { failOn, ignore });
  const md = markdown(s, { failOn });
  console.log(md);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, md);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `score=${s.score}\nissues-count=${s.issues}\nhigh-count=${s.high}\nreport-path=${s.reportFile}\n`);
  if (wantComment) await upsertComment(md);
  if (s.error) { console.log(`::error::${s.error}`); process.exit(1); }
  if (s.fail) { console.log(`::error::AI Site Check found issues at or above "${failOn}" (score ${s.score}/100)`); process.exit(1); }
}
