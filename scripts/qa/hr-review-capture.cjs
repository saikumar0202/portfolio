// HR/recruiter review capture: screenshots through the build intro and the page,
// timings for name/role, résumé and contact visibility, and intro UI text.
// Usage: node scripts/qa/hr-review-capture.cjs [outDir] [baseUrl]
const { chromium } = require('playwright')
const fs = require('fs')
const out = process.argv[2] || 'qa-out'
const base = process.argv[3] || 'http://localhost:4173/'
fs.mkdirSync(out, { recursive: true })

const visible = async (page, sel) => page.evaluate((sel) => {
  // true if a matching element is visible in the top document AND not covered by the intro overlay
  const els = [...document.querySelectorAll(sel)]
  return els.some((el) => {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return false
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return top && (el === top || el.contains(top))
  })
}, sel)

async function run(name, ctxOpts) {
  const browser = await chromium.launch()
  const ctx = await browser.newContext(ctxOpts)
  const page = await ctx.newPage()
  const log = { name, frames: [] }
  const t0 = Date.now()
  await page.goto(base)
  for (let i = 0; i <= 13; i++) {
    const t = ((Date.now() - t0) / 1000).toFixed(1)
    await page.screenshot({ path: `${out}/${name}-intro-${String(i).padStart(2, '0')}.png` })
    const info = await page.evaluate(() => {
      const q = (s) => document.querySelector(s)?.innerText?.replace(/\s+/g, ' ').trim()
      const fr = document.querySelector('.bi iframe')
      let inFrame = null
      try { inFrame = fr?.contentDocument?.querySelector('h1')?.innerText } catch {}
      return { phase: q('.bi-phase'), line: q('.bi-line'), skip: q('.bi-skip'), introOpen: !!document.querySelector('.bi, .bi-shell'), frameH1: inFrame }
    })
    log.frames.push({ t, ...info })
    if (!info.introOpen) break
    await page.waitForTimeout(2000)
  }
  log.afterWait = { nameVisible: await visible(page, 'h1'), resume: await visible(page, 'a[href*="Resume"]'), email: await visible(page, 'a[href^="mailto:"]') }
  await page.screenshot({ path: `${out}/${name}-after-wait.png` })
  await page.screenshot({ path: `${out}/${name}-full.png`, fullPage: true })
  log.links = await page.$$eval('a', (as) => as.map((a) => ({ text: a.innerText.trim().slice(0, 40), href: a.getAttribute('href'), h: Math.round(a.getBoundingClientRect().height) })))

  // Fresh context: skip immediately and time it.
  const ctx2 = await browser.newContext(ctxOpts)
  const p2 = await ctx2.newPage()
  const s0 = Date.now()
  await p2.goto(base)
  const skip = p2.locator('.bi-skip').first()
  await skip.waitFor()
  log.skipVisibleMs = Date.now() - s0
  const box = await skip.boundingBox()
  log.skipBox = box
  await p2.screenshot({ path: `${out}/${name}-t0-skip.png` })
  // tools buttons sizes, panels
  await p2.waitForSelector('.bi-tools button', { timeout: 10000 }).catch(() => {})
  log.toolSizes = await p2.$$eval('.bi-tools button, .bi-brief button, .bi-skip', (bs) => bs.map((b) => ({ t: b.innerText.trim(), w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height) })))
  await p2.waitForTimeout(3000)
  await p2.getByRole('button', { name: 'How I built this' }).click()
  await p2.waitForTimeout(400)
  await p2.screenshot({ path: `${out}/${name}-how.png` })
  log.howText = await p2.locator('.bi-pop').innerText()
  await p2.getByRole('button', { name: 'Details' }).click()
  await p2.waitForTimeout(400)
  await p2.screenshot({ path: `${out}/${name}-details.png` })
  log.detailsText = await p2.locator('.bi-pop').innerText()
  await p2.locator('.bi-pop__close').click()
  const k0 = Date.now()
  await p2.locator('.bi-skip').first().click()
  await p2.waitForFunction(() => !document.querySelector('.bi, .bi-shell'))
  log.skipToGoneMs = Date.now() - k0
  await p2.waitForTimeout(300)
  log.afterSkip = { nameVisible: await visible(p2, 'h1'), resume: await visible(p2, 'a[href*="Resume"]'), email: await visible(p2, 'a[href^="mailto:"]') }
  await p2.screenshot({ path: `${out}/${name}-after-skip.png` })
  log.h1 = await p2.locator('h1').innerText()
  log.heroText = await p2.locator('#top').innerText()
  await browser.close()
  fs.writeFileSync(`${out}/${name}.json`, JSON.stringify(log, null, 2))
}

;(async () => {
  await run('desktop', { viewport: { width: 1440, height: 900 } })
  await run('phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
})()
