// Real-time performance probe for the build intro.
// Usage: node scripts/qa/perf.cjs [width=1440] [height=900] [cpuThrottle=1]
// Reports frame times (p50/p95/max, frames over 33 ms) per replay phase window,
// layout reads per frame (getBoundingClientRect / getClientRects, both documents),
// and what is left behind after the overlay is removed (iframe, listeners, heap).
const { chromium } = require('playwright')
const U = process.env.BASE_URL || 'http://localhost:4173/'
const [vw = 1440, vh = 900, throttle = 1] = process.argv.slice(2)

const probe = () => {
  const w = window
  w.__perf = { frames: [], reads: 0, readsPerFrame: [] }
  const count = (proto) => {
    for (const k of ['getBoundingClientRect', 'getClientRects']) {
      const orig = proto[k]
      proto[k] = function (...a) { w.__perf.reads++; return orig.apply(this, a) }
    }
  }
  count(Element.prototype)
  count(Range.prototype)
  w.__countFrame = (fw) => { count(fw.Element.prototype); count(fw.Range.prototype) }
  let last = performance.now()
  const tick = (now) => {
    w.__perf.frames.push([now, now - last])
    w.__perf.readsPerFrame.push(w.__perf.reads)
    w.__perf.reads = 0
    last = now
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  // Listener accounting on window/document.
  w.__listeners = 0
  for (const t of [EventTarget.prototype]) {
    const add = t.addEventListener, rem = t.removeEventListener
    t.addEventListener = function (...a) { if (this === w || this === document) w.__listeners++; return add.apply(this, a) }
    t.removeEventListener = function (...a) { if (this === w || this === document) w.__listeners--; return rem.apply(this, a) }
  }
}

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: +vw, height: +vh } })
  const p = await ctx.newPage()
  const cdp = await ctx.newCDPSession(p)
  if (+throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +throttle })
  await p.addInitScript(probe)
  await p.goto(U + '?intro=on')
  await p.waitForSelector('.bi-window iframe')
  // Instrument the preview document's prototypes as soon as it exists.
  await p.frameLocator('.bi-window iframe').locator('#top').waitFor()
  await p.evaluate(() => window.__countFrame(document.querySelector('.bi-window iframe').contentWindow))
  const t0 = await p.evaluate(() => performance.now())
  const listenersDuring = await p.evaluate(() => window.__listeners)
  await p.waitForSelector('.bi', { state: 'detached', timeout: 60000 })
  const tEnd = await p.evaluate(() => performance.now())
  await p.waitForTimeout(500)
  await cdp.send('HeapProfiler.collectGarbage')
  const res = await p.evaluate(([t0, tEnd]) => {
    const f = window.__perf.frames.map(([t, d], i) => ({ t: t - t0, d, r: window.__perf.readsPerFrame[i] })).filter((x) => x.t >= 0 && x.t <= tEnd - t0)
    const stat = (list) => {
      const d = list.map((x) => x.d).sort((a, b) => a - b)
      const r = list.map((x) => x.r).sort((a, b) => a - b)
      const q = (a, k) => Math.round((a[Math.min(a.length - 1, Math.floor(a.length * k))] ?? 0) * 10) / 10
      return { frames: d.length, p50: q(d, 0.5), p95: q(d, 0.95), max: q(d, 1), over33: d.filter((x) => x > 33.4).length, readsP50: q(r, 0.5), readsP95: q(r, 0.95), readsMax: q(r, 1) }
    }
    const windows = { 'all': [0, 1e9], 'build 2.5–5.5 s': [4000, 7000], 'build 6.5–9 s': [8000, 10500], 'review/viewport 10–14 s': [11500, 15500], 'handoff': [tEnd - t0 - 1100, tEnd - t0] }
    // Times are from preview-ready; the replay starts ~1.5 s later at most.
    const out = {}
    for (const [k, [a, z]] of Object.entries(windows)) out[k] = stat(f.filter((x) => x.t >= a && x.t < z))
    return out
  }, [t0, tEnd])
  const after = await p.evaluate(() => ({
    iframes: document.querySelectorAll('iframe').length,
    overlay: document.querySelectorAll('.bi').length,
    windowDocListenersNet: window.__listeners,
    heapMB: Math.round(performance.memory.usedJSHeapSize / 1e5) / 10,
  }))
  const { metrics } = await cdp.send('Performance.getMetrics').catch(() => ({ metrics: [] }))
  console.log(JSON.stringify({ viewport: `${vw}x${vh}`, cpuThrottle: +throttle, introMs: Math.round(tEnd - t0), frameStats: res, listenersWhilePlaying: listenersDuring, after, docs: metrics.find((m) => m.name === 'Documents')?.value, frames: metrics.find((m) => m.name === 'Frames')?.value }, null, 1))
  await b.close()
})()
