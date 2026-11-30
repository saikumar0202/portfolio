// CSP probe: loads /, /?intro=on (desktop + phone) and /jarvis from a server that applies
// vercel.json headers (node scripts/qa/serve-vercel.cjs dist 4180) and reports
// securitypolicyviolation events (page and preview iframe), console errors and every host requested.
const { chromium, devices } = require('playwright')
;(async () => {
  const b = await chromium.launch()
  for (const [name, url, opts] of [['/', '/', {}], ['/?intro=on', '/?intro=on', {}], ['/jarvis', '/jarvis', {}], ['/?intro=on phone', '/?intro=on', devices['iPhone 13']]]) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts })
    await ctx.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`)) })
    const p = await ctx.newPage()
    const hosts = new Set(), errs = []
    p.on('request', (r) => hosts.add(new URL(r.url()).host))
    p.on('console', (m) => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errs.push(m.text().slice(0, 160)) })
    p.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 120)))
    await p.goto('' + (process.env.BASE_URL || 'http://localhost:4180').replace(/\/$/, '') + '' + url)
    await p.waitForTimeout(name.includes('intro') ? 21500 : 2500)
    if (name === '/') { await p.evaluate(() => scrollTo(0, 99999)); await p.waitForTimeout(800) }
    const v = await p.evaluate(() => window.__csp)
    const vi = await p.evaluate(() => { const f = document.querySelector('.bi-window iframe'); return f ? f.contentWindow.__csp : 'n/a (no iframe now)' })
    console.log(JSON.stringify({ name, violations: v, iframeViolations: vi, consoleErrors: errs, hosts: [...hosts] }))
    await ctx.close()
  }
  // iframe CSP mid-intro
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`)) })
  const p = await ctx.newPage(); await p.goto('' + (process.env.BASE_URL || 'http://localhost:4180').replace(/\/$/, '') + '/?intro=on'); await p.waitForTimeout(10000)
  console.log('iframe mid-intro', JSON.stringify(await p.evaluate(() => document.querySelector('.bi-window iframe').contentWindow.__csp)), 'top', JSON.stringify(await p.evaluate(() => window.__csp)))
  await b.close()
})()
