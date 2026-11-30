#!/usr/bin/env node
// Quality bar on the REAL shipped page (not the agents' sandbox): run against `npm run build` +
// `npx vite preview --port 4173` of this branch. Writes raw outputs and audits/scores.json.
// Usage: node recordings/v1-minimal/tools/audit-shipped.mjs [baseUrl]
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const R = fileURLToPath(new URL('..', import.meta.url))
const ROOT = join(R, '../..')
const A = join(R, 'audits')
mkdirSync(A, { recursive: true })
const BASE = process.argv[2] ?? 'http://localhost:4173/'
const PAGE = `${BASE}?intro=off`
const LH = join(R, 'sandbox/node_modules/.bin/lighthouse')
const CHROME = '/opt/pw-browsers/chromium-1243/real/chrome-linux64/chrome'
const require = createRequire(join(R, 'sandbox/package.json'))

function lighthouse(name, url, preset) {
  const out = join(A, `lighthouse-${name}.json`)
  const args = [url, '--quiet', '--output=json', `--output-path=${out}`, '--only-categories=performance,accessibility,best-practices,seo', '--chrome-flags=--headless=new --no-sandbox']
  if (preset) args.push(`--preset=${preset}`)
  execFileSync(LH, args, { env: { ...process.env, CHROME_PATH: CHROME }, stdio: 'inherit' })
  const j = JSON.parse(readFileSync(out, 'utf8'))
  const c = (k) => Math.round(j.categories[k].score * 100)
  const a = (k) => j.audits[k]?.displayValue
  return { url, preset: preset ?? 'mobile (default)', lighthouseVersion: j.lighthouseVersion, performance: c('performance'), accessibility: c('accessibility'), bestPractices: c('best-practices'), seo: c('seo'), fcp: a('first-contentful-paint'), lcp: a('largest-contentful-paint'), tbt: a('total-blocking-time'), cls: a('cumulative-layout-shift') }
}

const lh = {
  mobile: lighthouse('mobile', PAGE),
  desktop: lighthouse('desktop', PAGE, 'desktop'),
  // First visit with the intro playing (what a new visitor actually loads).
  mobileWithIntro: lighthouse('mobile-intro', BASE),
}

// axe-core at the three review widths.
const { chromium } = require('playwright')
const axePath = require.resolve('axe-core/axe.min.js')
const browser = await chromium.launch()
const axe = {}
for (const [w, h] of [[1280, 900], [768, 1024], [375, 812]]) {
  const p = await browser.newPage({ viewport: { width: w, height: h } })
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

// Security headers checklist against vercel.json (what production serves for the page).
const vercel = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'))
const pageHeaders = Object.fromEntries(vercel.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key.toLowerCase(), h.value]))
const checks = [
  ['X-Content-Type-Options: nosniff', pageHeaders['x-content-type-options'] === 'nosniff'],
  ['Clickjacking: X-Frame-Options SAMEORIGIN/DENY', /^(SAMEORIGIN|DENY)$/i.test(pageHeaders['x-frame-options'] ?? '')],
  ['CSP frame-ancestors set', /frame-ancestors/.test(pageHeaders['content-security-policy'] ?? '')],
  ['CSP restricts scripts (script-src / default-src)', /(script-src|default-src)/.test(pageHeaders['content-security-policy'] ?? '')],
  ['Referrer-Policy set', !!pageHeaders['referrer-policy']],
  ['Permissions-Policy set', !!pageHeaders['permissions-policy']],
  ['Strict-Transport-Security in vercel.json', !!pageHeaders['strict-transport-security']],
]
const passed = checks.filter(([, ok]) => ok).length
const headers = { source: 'vercel.json headers for /(.*)', checks: checks.map(([name, ok]) => ({ name, ok })), passed, total: checks.length, note: 'Config check only: Vercel adds HSTS on its own domains, but it is not set in vercel.json, so it is counted as missing.' }

const scores = {
  measuredAt: new Date().toISOString(),
  target: `${PAGE} — production build of this branch (npm run build + vite preview), Sai's real page`,
  lighthouse: lh,
  axe,
  headers,
  scores: [
    { id: 'perf', label: 'Performance', value: lh.mobile.performance, max: 100, detail: `Lighthouse ${lh.mobile.lighthouseVersion} performance on the real page, mobile ${lh.mobile.performance} (FCP ${lh.mobile.fcp}, LCP ${lh.mobile.lcp}, CLS ${lh.mobile.cls}) / desktop ${lh.desktop.performance}; first visit with the intro: mobile ${lh.mobileWithIntro.performance}` },
    { id: 'a11y', label: 'Accessibility', value: lh.mobile.accessibility, max: 100, detail: `Lighthouse accessibility ${lh.mobile.accessibility} mobile / ${lh.desktop.accessibility} desktop; axe-core WCAG 2.2 AA violations at 1280/768/375: ${axe[1280].violations}/${axe[768].violations}/${axe[375].violations}` },
    { id: 'sec', label: 'Security headers', value: passed, max: checks.length, detail: `${passed} of ${checks.length} header checks pass in vercel.json (missing: ${checks.filter(([, ok]) => !ok).map(([n]) => n).join('; ') || 'none'}); Lighthouse best practices ${lh.mobile.bestPractices}` },
  ],
}
writeFileSync(join(A, 'scores.json'), JSON.stringify(scores, null, 2) + '\n')
console.log(JSON.stringify({ lighthouse: lh, axe, headers: `${passed}/${checks.length}` }, null, 1))
