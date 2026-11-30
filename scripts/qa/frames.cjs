// Deterministic frames of the intro + handoff pixel diff.
// Usage: node scripts/qa/frames.cjs <outDir> [width=1440] [height=900] [brief=Minimal] [times=ms,ms,...]
const { chromium } = require('playwright')
const fs = require('fs')
const U = process.env.BASE_URL || 'http://localhost:4173/'
const [out, vw = 1440, vh = 900, brief = 'Minimal', times = '1000,3000,5000,7500,9500,11500,14000,16500,18500'] = process.argv.slice(2)
if (!out) throw new Error('usage: frames.cjs <outDir> [width height brief times]')
fs.mkdirSync(out, { recursive: true })
;(async () => {
  const b = await chromium.launch()
  const p = await b.newPage({ viewport: { width: +vw, height: +vh } })
  await p.clock.install()
  await p.goto(U + '?intro=on')
  await p.frameLocator('.bi-window iframe').locator('#top').waitFor()
  const now0 = await p.evaluate(() => Date.now())
  await p.clock.pauseAt(now0 + 20)
  if (brief !== 'Minimal') await p.click(`.bi-brief button:has-text("${brief}")`)
  const chapter = require('../../src/intro/build-log.json').chapters.find((c) => c.id === 'v1-build')
  const briefId = chapter.briefs.find((x) => x.label === brief)?.id
  const duration = (chapter.runs.find((r) => r.brief === briefId) ?? chapter.runs[0]).durationMs
  let now = 0
  const tag = `${vw}x${vh}-${brief}`
  for (const ms of times.split(',').map(Number)) {
    await p.clock.runFor(ms - now); now = ms
    await p.waitForTimeout(120)
    await p.screenshot({ path: `${out}/${tag}-${ms}.png` })
  }
  // Run to the end; screenshot the last overlay frame and the real page after removal.
  await p.clock.runFor(Math.max(0, duration + 100 - now) + 960)
  await p.waitForTimeout(150)
  const before = await p.screenshot()
  await p.clock.runFor(300)
  await p.waitForTimeout(200)
  const removed = (await p.locator('.bi').count()) === 0
  const after = await p.screenshot()
  fs.writeFileSync(`${out}/${tag}-handoff-before.png`, before)
  fs.writeFileSync(`${out}/${tag}-handoff-after.png`, after)
  const diff = await p.evaluate(async ([a, c]) => {
    const load = (b64) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + b64 })
    const [ia, ic] = await Promise.all([load(a), load(c)])
    const cv = document.createElement('canvas'); cv.width = ia.width; cv.height = ia.height
    const g = cv.getContext('2d'); g.drawImage(ia, 0, 0); const da = g.getImageData(0, 0, cv.width, cv.height).data
    g.drawImage(ic, 0, 0); const dc = g.getImageData(0, 0, cv.width, cv.height).data
    let n = 0; for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - dc[i]) + Math.abs(da[i + 1] - dc[i + 1]) + Math.abs(da[i + 2] - dc[i + 2]) > 48) n++
    return n
  }, [before.toString('base64'), after.toString('base64')])
  console.log(JSON.stringify({ tag, overlayRemovedAfterHandoff: removed, handoffDiffPixels: diff, frames: times }))
  await b.close()
})()
