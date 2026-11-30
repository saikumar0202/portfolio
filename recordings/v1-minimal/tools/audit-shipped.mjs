#!/usr/bin/env node
// Quality bar on the REAL site (not the agents' sandbox copy), stamped with the commit it measured.
// Writes raw outputs to ../audits/ and audits/scores.json with { commit, siteHash, measuredAt }.
// scripts/capture-to-build-log.mjs refuses to use scores whose siteHash does not match the tree it
// builds, so ANY later change to the site (src/, public/, index.html, vercel.json, build config)
// needs a re-run of this tool before the replay data can be regenerated.
//
// What it does:
//   1. refuses if site files differ from HEAD (the commit SHA must describe what is measured);
//   2. `npm run build` of HEAD;
//   3. serves dist/ with scripts/qa/serve-vercel.cjs (vercel.json headers, cleanUrls, SPA rewrite,
//      brotli/gzip like Vercel) on a free port;
//   4. Lighthouse (mobile + desktop on the page, plus the intro), axe-core at 1280/768/375, and the
//      security headers both as configured in vercel.json and as actually served.
//
// Usage: node recordings/v1-minimal/tools/audit-shipped.mjs
// Tools: LIGHTHOUSE=<path to the lighthouse bin> and AUDIT_NODE_MODULES=<node_modules with
// playwright + axe-core> (default: the sandbox's node_modules), CHROME_PATH (default: Playwright's Chromium).
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { siteHash, siteDirty, headSha } from '../../../scripts/lib/site-hash.mjs'

const R = fileURLToPath(new URL('..', import.meta.url))
const ROOT = join(R, '../..')
const A = join(R, 'audits')
mkdirSync(A, { recursive: true })
const NM = process.env.AUDIT_NODE_MODULES ?? join(R, 'sandbox/node_modules')
const LH = process.env.LIGHTHOUSE ?? join(NM, '.bin/lighthouse')
const CHROME = process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium-1243/real/chrome-linux64/chrome'
for (const [what, p] of [['lighthouse', LH], ['node_modules', NM], ['chrome', CHROME]]) if (!existsSync(p)) throw new Error(`${what} not found at ${p}`)
const require = createRequire(join(NM, 'x.js'))

// 1. The measured tree must be a commit.
const dirty = siteDirty(ROOT)
if (dirty.length) {
  console.error(`site files differ from HEAD; commit them first so the measurement has a SHA:\n  ${dirty.join('\n  ')}`)
  process.exit(1)
}
const commit = headSha(ROOT)
const hash = siteHash(ROOT)

// 2. Build HEAD. 3. Serve it like Vercel does.
execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' })
const port = await new Promise((res) => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)) }) })
const server = spawn(process.execPath, [join(ROOT, 'scripts/qa/serve-vercel.cjs'), join(ROOT, 'dist'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((res) => server.stdout.once('data', res))
const BASE = `http://localhost:${port}/`
const PAGE = `${BASE}?intro=off`

try {
  function lighthouse(name, url, preset) {
    const out = join(A, `lighthouse-${name}.json`)
    const args = [url, '--quiet', '--output=json', `--output-path=${out}`, '--only-categories=performance,accessibility,best-practices,seo', '--chrome-flags=--headless=new --no-sandbox']
    if (preset) args.push(`--preset=${preset}`)
    execFileSync(LH, args, { env: { ...process.env, CHROME_PATH: CHROME }, stdio: 'inherit' })
    const j = JSON.parse(readFileSync(out, 'utf8'))
    const c = (k) => Math.round(j.categories[k].score * 100)
    const a = (k) => j.audits[k]?.displayValue
    return { url: url.replace(BASE, '/'), preset: preset ?? 'mobile (default)', lighthouseVersion: j.lighthouseVersion, performance: c('performance'), accessibility: c('accessibility'), bestPractices: c('best-practices'), seo: c('seo'), fcp: a('first-contentful-paint'), lcp: a('largest-contentful-paint'), tbt: a('total-blocking-time'), cls: a('cumulative-layout-shift') }
  }

  const lh = {
    mobile: lighthouse('mobile', PAGE),
    desktop: lighthouse('desktop', PAGE, 'desktop'),
    // Phones do not autoplay the intro: measure it opened with ?intro=on.
    mobileWithIntro: lighthouse('mobile-intro', `${BASE}?intro=on`),
    // Desktop first visit autoplays it.
    desktopWithIntro: lighthouse('desktop-intro', BASE, 'desktop'),
  }

  // axe-core at the three review widths.
  const { chromium } = require('playwright')
  const axePath = require.resolve('axe-core/axe.min.js')
  const browser = await chromium.launch()
  const axe = {}
  for (const [w, h] of [[1280, 900], [768, 1024], [375, 812]]) {
    // bypassCSP: the page's own CSP (script-src 'self') would block injecting axe-core.
    const p = await browser.newPage({ viewport: { width: w, height: h }, bypassCSP: true })
    await p.goto(PAGE, { waitUntil: 'networkidle' })
    await p.evaluate(async () => {
      // reveal-on-scroll content: scroll through so everything is rendered before scanning
      for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)) }
      window.scrollTo(0, 0)
    })
    await p.waitForTimeout(600)
    await p.addScriptTag({ path: axePath })
    const res = await p.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }))
    writeFileSync(join(A, `axe-${w}.json`), JSON.stringify(res, null, 1))
    axe[w] = { violations: res.violations.length, nodes: res.violations.reduce((n, v) => n + v.nodes.length, 0), rules: res.violations.map((v) => `${v.id} (${v.impact}, ${v.nodes.length})`), passes: res.passes.length }
    await p.close()
  }
  await browser.close()

  // Security headers: as configured in vercel.json, and as served for the page.
  const vercel = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'))
  const cfg = Object.fromEntries(vercel.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key.toLowerCase(), h.value]))
  const served = Object.fromEntries((await fetch(PAGE)).headers)
  const check = (hd) => [
    ['X-Content-Type-Options: nosniff', hd['x-content-type-options'] === 'nosniff'],
    ['Clickjacking: X-Frame-Options SAMEORIGIN/DENY', /^(SAMEORIGIN|DENY)$/i.test(hd['x-frame-options'] ?? '')],
    ['CSP frame-ancestors set', /frame-ancestors/.test(hd['content-security-policy'] ?? '')],
    ['CSP restricts scripts (script-src / default-src)', /(script-src|default-src)/.test(hd['content-security-policy'] ?? '')],
    ['Referrer-Policy set', !!hd['referrer-policy']],
    ['Permissions-Policy set', !!hd['permissions-policy']],
    ['Strict-Transport-Security set', /max-age=\d+/.test(hd['strict-transport-security'] ?? '')],
  ]
  const checks = check(cfg)
  const servedChecks = check(served)
  const passed = checks.filter(([, ok]) => ok).length
  const servedPassed = servedChecks.filter(([, ok]) => ok).length
  const headers = {
    source: 'vercel.json headers for /(.*), and the headers actually served for the page by scripts/qa/serve-vercel.cjs',
    checks: checks.map(([name, ok], i) => ({ name, ok, served: servedChecks[i][1] })),
    passed,
    servedPassed,
    total: checks.length,
    csp: cfg['content-security-policy'],
  }

  const measuredAt = new Date().toISOString()
  const scores = {
    commit,
    siteHash: hash,
    measuredAt,
    target: `The real site at commit ${commit.slice(0, 7)} (npm run build, served with the vercel.json headers and compression): ${PAGE.replace(BASE, '/')} — not the agents' sandbox copy`,
    lighthouse: lh,
    axe,
    headers,
    scores: [
      { id: 'perf', label: 'Performance', value: lh.mobile.performance, max: 100, detail: `Lighthouse ${lh.mobile.lighthouseVersion} performance on the real page: mobile ${lh.mobile.performance} (FCP ${lh.mobile.fcp}, LCP ${lh.mobile.lcp}, CLS ${lh.mobile.cls}) / desktop ${lh.desktop.performance}; with the intro playing: mobile ${lh.mobileWithIntro.performance} (CLS ${lh.mobileWithIntro.cls}) / desktop ${lh.desktopWithIntro.performance}` },
      { id: 'a11y', label: 'Accessibility', value: lh.mobile.accessibility, max: 100, detail: `Lighthouse accessibility ${lh.mobile.accessibility} mobile / ${lh.desktop.accessibility} desktop; axe-core WCAG 2.2 AA violations at 1280/768/375: ${axe[1280].violations}/${axe[768].violations}/${axe[375].violations}` },
      { id: 'sec', label: 'Security headers', value: passed, max: checks.length, detail: `${passed} of ${checks.length} header checks pass in vercel.json and ${servedPassed} of ${checks.length} in the served response (missing: ${checks.filter(([, ok]) => !ok).map(([n]) => n).join('; ') || 'none'}); Lighthouse best practices ${lh.mobile.bestPractices}` },
    ],
  }
  writeFileSync(join(A, 'scores.json'), JSON.stringify(scores, null, 2) + '\n')
  console.log(JSON.stringify({ commit, siteHash: hash, measuredAt, lighthouse: lh, axe, headers: `${passed}/${checks.length} configured, ${servedPassed}/${checks.length} served` }, null, 1))
} finally {
  server.kill()
}
