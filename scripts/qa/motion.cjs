// Motion & construction probe for the build intro (paused clock, samples every STEP ms).
// Usage: node scripts/qa/motion.cjs [width=1440] [height=900] [brief=Minimal] [step=48]
// step defaults to 48 ms = 3 fake rAF frames, so sample times equal replay times (no drift).
// Reports, from the rendered overlay (not the log):
//  - cursors: peak / p95 speed (screen px/s, camera motion removed), teleports (> 2000 px/s), direction
//    reversals (> 120° between consecutive fast samples), max cursors moving at once
//  - camera: when the preview transform changes, and the holds between changes
//  - pops: samples where many page elements become visible at once while on screen
//  - order: elements visible while a boxy ancestor inside the same section is not
//  - overlay alignment: handles / text boxes vs the element they outline (px error)
const { chromium } = require('playwright')
const U = process.env.BASE_URL || 'http://localhost:4173/'
const [vw = 1440, vh = 900, brief = 'Minimal', step = 48] = process.argv.slice(2)
const log = require('../../src/intro/build-log.json')
const chapter = log.chapters.find((c) => c.id === 'v1-build')
const briefId = chapter.briefs.find((x) => x.label === brief)?.id
const run = chapter.runs.find((r) => r.brief === briefId) ?? chapter.runs[0]
const sections = chapter.sections.map((s) => ({ key: s.key, sel: s.sel }))

function sample(sections) {
  const ifr = document.querySelector('.bi-window iframe')
  if (!ifr) return null
  const d = ifr.contentDocument
  const fr = ifr.getBoundingClientRect()
  const sc = fr.width / ifr.offsetWidth
  const win = document.querySelector('.bi-window').getBoundingClientRect()
  const toMain = (r) => ({ x: fr.left + r.left * sc, y: fr.top + r.top * sc, w: r.width * sc, h: r.height * sc })
  const onScreen = (m) => m.x < win.right && m.y < win.bottom && m.x + m.w > win.left && m.y + m.h > win.top && m.w > 0.5 && m.h > 0.5
  const cursors = [...document.querySelectorAll('.bi-cursor')].map((c) => {
    const m = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec(c.style.transform)
    // Also in page coords (camera removed), scaled back to screen px at the current zoom.
    const wx = +m[1] + win.left, wy = +m[2] + win.top
    return { name: c.querySelector('.bi-cursor__label')?.textContent, x: +m[1], y: +m[2], px: (wx - fr.left) / sc, py: (wy - fr.top) / sc, sc, op: +getComputedStyle(c).opacity, off: c.classList.contains('is-off') || (c.classList.contains('is-idle') && !!c.closest('.bi-window.is-done')), tr: getComputedStyle(c).transitionProperty + ' ' + getComputedStyle(c).transitionDuration }
  })
  const alpha = (c) => {
    if (!c || c === 'transparent') return 0
    const m = c.match(/rgba?\(([^)]+)\)/)
    if (!m) return 1
    const parts = m[1].split(/[,/ ]+/).filter(Boolean)
    return parts.length > 3 ? parseFloat(parts[3]) : 1
  }
  const boxy = (el) => {
    const cs = getComputedStyle(el)
    if (alpha(cs.backgroundColor) > 0.02 || cs.backgroundImage !== 'none') return true
    return parseFloat(cs.borderTopWidth) + parseFloat(cs.borderLeftWidth) > 0 && alpha(cs.borderTopColor) > 0.02
  }
  const vis = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
  const html = d.documentElement
  const states = {}
  const visible = []
  const order = []
  for (const s of sections) {
    states[s.key] = html.getAttribute(`data-b-${s.key}`)
    for (const [ri, root] of [...d.querySelectorAll(s.sel)].entries()) {
      for (const [ei, el] of [...root.querySelectorAll('*')].entries()) {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
        const leaf = own || ['IMG', 'SVG'].includes(el.tagName.toUpperCase())
        if (!leaf || !vis(el)) continue
        const r = el.getBoundingClientRect()
        if (r.width < 2 || r.height < 2) continue
        const id = `${s.key}:${ri}:${ei}`
        visible.push({ id, sec: s.key, on: onScreen(toMain(r)) })
        if (states[s.key] === 'type') {
          for (let a = el.parentElement; a && a !== root.parentElement; a = a.parentElement) {
            if (boxy(a) && !vis(a)) {
              order.push(`${s.key}: <${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 24)}"> visible inside hidden box <${a.tagName.toLowerCase()}.${a.className}>`)
              break
            }
          }
        }
      }
    }
  }
  // Overlay alignment: finished draw boxes and text boxes vs the closest revealed element.
  const cands = [...d.querySelectorAll(sections.map((x) => `${x.sel}, ${x.sel} *`).join(','))].map((el) => toMain(el.getBoundingClientRect()))
  const align = []
  for (const o of document.querySelectorAll('.bi-draw:not(.is-drawing), .bi-textbox, .bi-flash')) {
    const r = o.getBoundingClientRect()
    let best = Infinity
    for (const c of cands) best = Math.min(best, Math.max(Math.abs(c.x - r.left), Math.abs(c.y - r.top), Math.abs(c.x + c.w - r.right), Math.abs(c.y + c.h - r.bottom)))
    align.push({ cls: o.className, err: best })
  }
  const caret = [...document.querySelectorAll('.bi-caret')].map((c) => c.getBoundingClientRect())
  return {
    cursors,
    frame: document.querySelector('.bi-frame').style.transform,
    states,
    visible,
    order,
    align,
    carets: caret.length,
    draws: document.querySelectorAll('.bi-draw').length,
    guides: document.querySelectorAll('.bi-guide--v').length,
    rulers: document.querySelector('.bi-rulers')?.style.opacity ?? null,
    layers: document.querySelector('.bi-hud__pill')?.textContent,
  }
}

;(async () => {
  const b = await chromium.launch()
  const p = await b.newPage({ viewport: { width: +vw, height: +vh } })
  await p.clock.install()
  await p.goto(U + '?intro=on')
  await p.frameLocator('.bi-window iframe').locator('#top').waitFor()
  const now0 = await p.evaluate(() => Date.now())
  await p.clock.pauseAt(now0 + 20)
  if (brief !== 'Minimal') await p.locator(`.bi-brief button:has-text("${brief}")`).evaluate((el) => el.click())
  // Find replay t = 0: the run starts when the preview is ready (or after 1.5 s).
  const samples = []
  for (let t = 0; t <= run.durationMs; t += +step) {
    const s = await p.evaluate(sample, sections)
    if (!s) break
    samples.push({ t, ...s })
    await p.clock.runFor(+step)
    // React commits on a MessageChannel task (not on the fake clock): let it flush.
    await p.waitForTimeout(25)
  }
  await b.close()

  // ---- Cursors ----
  const dt = +step / 1000
  const byName = new Map()
  for (const s of samples) for (const c of s.cursors) {
    const l = byName.get(c.name) ?? []
    l.push({ t: s.t, ...c })
    byName.set(c.name, l)
  }
  const report = { tag: `${vw}x${vh}-${brief}`, samples: samples.length, cursors: {}, maxMovingAtOnce: 0, movingOver3: [], teleports: [], reversals: [], over1700: [], reappear: [] }
  const moving = new Map()
  for (const [name, l] of byName) {
    const speeds = []
    let prevV = null
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], c = l[i]
      if (c.t - a.t !== +step) { prevV = null; continue }
      // Agent motion only: page-space displacement at screen scale (camera pans excluded).
      const vx = ((c.px - a.px) * c.sc) / dt, vy = ((c.py - a.py) * c.sc) / dt
      const sp = Math.hypot(vx, vy)
      // Visibility by class: CSS opacity transitions run on real time, not on the paused clock.
      const shown = !c.off
      if (shown) speeds.push(sp)
      if (shown && sp > 20) moving.set(c.t, [...(moving.get(c.t) ?? []), name])
      if (shown && sp > 1750) report.over1700.push(`${name} @${c.t}ms ${Math.round(sp)} px/s`)
      if (shown && !(a.off === false)) report.reappear.push(`${name} @${c.t}ms (transition: ${c.tr})`)
      if (shown && sp > 2000) report.teleports.push(`${name} @${c.t}ms ${Math.round(sp)} px/s window (${Math.round(a.x)},${Math.round(a.y)})→(${Math.round(c.x)},${Math.round(c.y)})`)
      if (prevV && sp > 100 && Math.hypot(prevV.vx, prevV.vy) > 100 && shown) {
        const cos = (vx * prevV.vx + vy * prevV.vy) / (sp * Math.hypot(prevV.vx, prevV.vy))
        if (cos < -0.5) report.reversals.push(`${name} @${c.t}ms`)
      }
      prevV = { vx, vy }
    }
    speeds.sort((x, y) => x - y)
    const q = (f) => Math.round(speeds[Math.min(speeds.length - 1, Math.floor(speeds.length * f))] ?? 0)
    report.cursors[name] = { p50: q(0.5), p95: q(0.95), max: q(1) }
  }
  for (const [t, names] of [...moving].sort((a, b) => a[0] - b[0])) {
    report.maxMovingAtOnce = Math.max(report.maxMovingAtOnce, names.length)
    if (names.length > 3) report.movingOver3.push(`${t}ms: ${names.join(', ')}`)
  }

  // ---- Camera: runs of samples where the preview transform changes ----
  const moves = []
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].frame === samples[i - 1].frame) continue
    const last = moves[moves.length - 1]
    if (last && last.end === samples[i - 1].t) last.end = samples[i].t
    else moves.push({ start: samples[i - 1].t, end: samples[i].t })
  }
  report.camera = moves.map((m, i) => `${m.start}–${m.end} (${m.end - m.start} ms move, hold ${(moves[i + 1]?.start ?? run.durationMs) - m.end} ms)`)

  // ---- Pops: many elements newly visible in one sample while on screen ----
  report.pops = []
  let prevVis = new Set()
  for (const s of samples) {
    const now = new Set(s.visible.map((v) => v.id))
    const fresh = s.visible.filter((v) => v.on && !prevVis.has(v.id))
    const bySec = {}
    for (const v of fresh) bySec[v.sec] = (bySec[v.sec] ?? 0) + 1
    for (const [sec, n] of Object.entries(bySec)) if (n >= 4) report.pops.push(`${s.t}ms ${sec}: ${n} elements appear at once (state ${s.states[sec]})`)
    prevVis = now
  }
  // ---- State transitions per section ----
  report.sectionStates = {}
  for (const sec of sections) {
    const seq = []
    for (const s of samples) if (seq[seq.length - 1]?.split('@')[0] !== String(s.states[sec.key])) seq.push(`${s.states[sec.key]}@${s.t}`)
    report.sectionStates[sec.key] = seq.join(' → ')
  }
  const orderHits = [...new Set(samples.flatMap((s) => s.order.map((o) => o)))]
  report.orderViolations = orderHits.length
  report.orderExamples = orderHits.slice(0, 8)
  const errs = samples.flatMap((s) => s.align.map((a) => ({ t: s.t, ...a })))
  errs.sort((a, b) => b.err - a.err)
  report.overlayAlignWorst = errs.slice(0, 5).map((e) => `${e.t}ms ${e.cls} off by ${e.err.toFixed(1)} px`)
  report.overlayAlignOver2px = errs.filter((e) => e.err > 2).length + ' / ' + errs.length
  report.rulerOpacity = [...new Set(samples.map((s) => s.rulers))].slice(0, 6)
  console.log(JSON.stringify(report, null, 1))
})()
