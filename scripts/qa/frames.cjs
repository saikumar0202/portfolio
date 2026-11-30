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
  // Click via the DOM so the mouse never enters the page: a real pointer would leave
  // :hover on whatever real-page element sits under it after the handoff.
  if (brief !== 'Minimal') await p.locator(`.bi-brief button:has-text("${brief}")`).evaluate((el) => el.click())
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
  // Run to the end of the replay, then step the handoff one rAF (16 ms) at a time and keep
  // the very last frame the overlay paints before it is removed. Capturing at a fixed time
  // instead lands mid-grow (scale < 1) and measures interpolation, not a mismatch.
  await p.clock.runFor(Math.max(0, duration - now))
  let before = null
  let beforeStatic = null
  let handoffFrames = 0
  for (let i = 0; i < 400; i++) {
    const state = await p.evaluate(() => {
      const bi = document.querySelector('.bi')
      return bi ? (bi.classList.contains('is-handoff') ? 'handoff' : 'replay') : 'gone'
    })
    if (state === 'gone') break
    if (state === 'handoff') {
      handoffFrames++
      await p.waitForTimeout(30)
      before = await p.screenshot()
      // Same frame with infinite CSS animations reset in both documents (the hero's pulsing
      // live dot runs on its own clock in the iframe and on the page, so its phase differs).
      beforeStatic = await p.screenshot({ animations: 'disabled' })
    }
    await p.clock.runFor(16)
  }
  await p.waitForTimeout(200)
  const removed = (await p.locator('.bi').count()) === 0
  const after = await p.screenshot()
  const afterStatic = await p.screenshot({ animations: 'disabled' })
  if (!before) throw new Error('never saw a handoff frame')
  fs.writeFileSync(`${out}/${tag}-handoff-before.png`, before)
  fs.writeFileSync(`${out}/${tag}-handoff-after.png`, after)
  const diffOf = (x, y) => p.evaluate(async ([a, c]) => {
    const load = (b64) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + b64 })
    const [ia, ic] = await Promise.all([load(a), load(c)])
    const cv = document.createElement('canvas'); cv.width = ia.width; cv.height = ia.height
    const g = cv.getContext('2d'); g.drawImage(ia, 0, 0); const da = g.getImageData(0, 0, cv.width, cv.height).data
    g.drawImage(ic, 0, 0); const dc = g.getImageData(0, 0, cv.width, cv.height).data
    let n = 0, x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1
    for (let i = 0; i < da.length; i += 4) {
      if (Math.abs(da[i] - dc[i]) + Math.abs(da[i + 1] - dc[i + 1]) + Math.abs(da[i + 2] - dc[i + 2]) <= 48) continue
      n++
      const px = (i / 4) % cv.width, py = Math.floor(i / 4 / cv.width)
      x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py)
    }
    return { pixels: n, bbox: n ? [x0, y0, x1, y1] : null }
  }, [x.toString('base64'), y.toString('base64')])
  const diff = await diffOf(before, after)
  const diffStatic = await diffOf(beforeStatic, afterStatic)
  console.log(JSON.stringify({ tag, overlayRemovedAfterHandoff: removed, handoffFrames, handoffDiffPixels: diff.pixels, handoffDiffBbox: diff.bbox, handoffDiffStaticPixels: diffStatic.pixels, handoffDiffStaticBbox: diffStatic.bbox, frames: times }))
  await b.close()
})()
