import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { previewCss } from './previewCss'
import { ease, glideEase, lerp, type ReplayState, type Width } from './replay'
import type { Agent, Chapter, Target } from './types'

type Props = {
  chapter: Chapter
  state: ReplayState
  agents: Map<string, Agent>
  /** The visitor's layout width (document.documentElement.clientWidth). */
  deviceWidth: number
  /** 0 → 1 while the preview grows to fill the screen at the end. */
  handoff: number
  onReady: () => void
}
type Box = { x: number; y: number; w: number; h: number }

const PREVIEW_URL = '/?intro=off'
const COMMENT_BUBBLE_MS = 2600
const BUBBLE_W = 280
const GLIDE_PX_PER_MS = 0.6
const GLIDE_MIN = 380
const GLIDE_MAX = 1000

export function Preview({ chapter, state, agents, deviceWidth, handoff, onReady }: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [doc, setDoc] = useState<Document | null>(null)
  const [docH, setDocH] = useState(2000)
  const [stage, setStage] = useState<Box>({ x: 0, y: 0, w: 480, h: 300 })
  const [vh, setVh] = useState(() => window.innerHeight)
  const applied = useRef<Record<string, string>>({})
  const readyRef = useRef(onReady)
  useEffect(() => {
    readyRef.current = onReady
  }, [onReady])

  // Where the stage slot sits inside the (full-viewport) overlay.
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      setStage({ x: r.left, y: r.top, w: r.width, h: r.height })
      setVh(window.innerHeight)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    measure()
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  // Wire up the same-origin preview once it has loaded and rendered.
  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    let ro: ResizeObserver | undefined
    let raf = 0
    const onLoad = () => {
      const d = frame.contentDocument
      const w = frame.contentWindow as (Window & typeof globalThis) | null
      if (!d || !w || d.getElementById('bi-base')) return
      const style = d.createElement('style')
      style.id = 'bi-base'
      style.textContent = previewCss(chapter.sections)
      const flaws = d.createElement('style')
      flaws.id = 'bi-flaws'
      d.head.append(style, flaws)
      applied.current = {}
      const measure = () => setDocH(Math.max(400, d.documentElement.scrollHeight))
      ro = new w.ResizeObserver(measure)
      ro.observe(d.body)
      measure()
      setDoc(d)
      const waitForApp = () => {
        if (d.getElementById('top')) readyRef.current()
        else raf = requestAnimationFrame(waitForApp)
      }
      waitForApp()
    }
    frame.addEventListener('load', onLoad)
    if (frame.contentDocument?.readyState === 'complete' && frame.contentDocument.getElementById('root')) onLoad()
    return () => {
      frame.removeEventListener('load', onLoad)
      cancelAnimationFrame(raf)
      ro?.disconnect()
    }
  }, [chapter.sections])

  const resolve = (w: Width) => (w === 'device' ? deviceWidth : w)
  const width = Math.round(lerp(resolve(state.viewport.from), resolve(state.viewport.to), state.viewport.p))

  // Push replay state into the preview document (only what changed).
  useLayoutEffect(() => {
    if (!doc) return
    const root = doc.documentElement
    const set = (name: string, value: string | null) => {
      const key = value === null ? '\u0000removed' : value
      if (applied.current[name] === key) return
      applied.current[name] = key
      if (value === null) root.removeAttribute(name)
      else root.setAttribute(name, value)
    }
    for (const s of chapter.sections) {
      const st = state.sections[s.key]
      set(`data-b-${s.key}`, st ? st.state : 'done')
      root.style.setProperty(`--tp-${s.key}`, `${Math.round((st?.progress ?? 1) * 100)}%`)
    }
    set('data-b-fonts', state.fonts ? '' : null)
    set('data-b-colors', state.colors ? '' : null)
    const css = state.flaws.map((f) => f.css).join('\n')
    const flawEl = doc.getElementById('bi-flaws')
    if (flawEl && flawEl.textContent !== css) flawEl.textContent = css
  })

  // At handoff, match the real page's cursor glow so the last frame is identical.
  const handingOff = handoff > 0
  useEffect(() => {
    if (!handingOff || !doc) return
    const real = document.querySelector<HTMLElement>('.page')
    const copy = doc.querySelector<HTMLElement>('.page')
    if (!real || !copy) return
    for (const v of ['--mx', '--my']) {
      const val = real.style.getPropertyValue(v)
      if (val) copy.style.setProperty(v, val)
    }
  }, [handingOff, doc])

  // ---- Window: the stage slot, growing to the full viewport during handoff ----
  const h = ease(handoff)
  const win: Box = {
    x: lerp(stage.x, 0, h),
    y: lerp(stage.y, 0, h),
    w: lerp(stage.w, deviceWidth, h),
    h: lerp(stage.h, vh, h),
  }

  // ---- Geometry: preview document coords → window coords ----
  const box = (sel: string): Box | null => {
    if (!doc) return null
    let el = doc.querySelector(sel) as HTMLElement | null
    while (el) {
      const r = el.getBoundingClientRect()
      if (r.width > 1 && r.height > 1) return { x: r.left, y: r.top, w: r.width, h: r.height }
      el = el.parentElement
    }
    return null
  }

  const camFor = (c: ReplayState['camera']['to']) => {
    const fit = Math.min(win.w / width, 1)
    // 'page' zooms out to show more of the page, but never below half of fit-width.
    const s = c?.zoom === 'page' ? Math.max(fit * 0.5, Math.min(fit, win.h / docH)) : fit
    const b = c ? box(c.sel) : null
    const maxY = Math.max(0, docH * s - win.h)
    const y = b ? Math.min(maxY, Math.max(0, b.y * s - win.h * 0.12)) : 0
    return { s, y }
  }
  const a = camFor(state.camera.from ?? state.camera.to)
  const b = camFor(state.camera.to)
  const scale = lerp(a.s, b.s, state.camera.p)
  const camY = lerp(a.y, b.y, state.camera.p)
  const offX = (win.w - width * scale) / 2

  const toWin = (x: number, y: number) => ({ x: offX + x * scale, y: y * scale - camY })
  const point = (t: Target) => {
    const bx = box(t.sel)
    if (!bx) return null
    return toWin(bx.x + bx.w * (t.x ?? 0.5), bx.y + bx.h * (t.y ?? 0.5))
  }
  const onScreen = (p: { x: number; y: number }) => p.x > -10 && p.y > -10 && p.x < win.w + 10 && p.y < win.h + 10

  return (
    <>
      <div className="bi-stage" ref={stageRef} />
      <div
        className={`bi-window ${state.done ? 'is-done' : ''}`}
        aria-hidden="true"
        style={{ left: win.x, top: win.y, width: win.w, height: win.h, borderRadius: lerp(14, 0, h) }}
      >
        <div className="bi-frame" style={{ width, height: docH, transform: `translate(${offX}px, ${-camY}px) scale(${scale})` }}>
          <iframe ref={frameRef} src={PREVIEW_URL} title="Preview of this page being built" tabIndex={-1} width={width} height={docH} />
        </div>

        <div className="bi-overlay-ui" style={{ opacity: 1 - Math.min(1, handoff * 3) }}>
          <div className="bi-vp-label">{width}px</div>

          {doc &&
            state.selections.map((sel, i) => {
              const bx = box(sel.sel)
              const ag = agents.get(sel.agent)
              if (!bx || !ag) return null
              const p0 = toWin(bx.x, bx.y)
              return (
                <div
                  key={`${sel.agent}-${sel.sel}-${i}`}
                  className="bi-select"
                  style={{ left: p0.x, top: p0.y, width: bx.w * scale, height: bx.h * scale, borderColor: ag.color, opacity: 1 - sel.p }}
                />
              )
            })}

          {doc &&
            state.comments.map((c, i) => {
              const resolvedFor = c.resolved ? state.t - c.resolved.t : -1
              if (resolvedFor > 1400) return null
              const p = point({ sel: c.sel, x: 1, y: 0 })
              const ag = agents.get(c.agent)
              if (!p || !ag || !onScreen(p)) return null
              const fresh = !c.resolved && state.t - c.t < COMMENT_BUBBLE_MS
              const px = clampX(p.x, win.w)
              const py = clampY(p.y, win.h)
              // Keep the comment bubble fully inside the preview window.
              const bw = Math.min(BUBBLE_W, win.w - 24)
              const bx = Math.min(win.w - 12 - bw, Math.max(12, px - bw + 12))
              const below = py + 140 < win.h
              return (
                <div key={c.id}>
                  <div className={`bi-pin ${c.resolved ? 'is-resolved' : ''}`} style={{ left: px, top: py, ['--c' as string]: ag.color }}>
                    <span className="bi-pin__dot">{c.resolved ? '✓' : i + 1}</span>
                  </div>
                  {fresh && (
                    <span
                      className="bi-pin__bubble"
                      style={{ left: bx, width: bw, ['--c' as string]: ag.color, ...(below ? { top: py + 16 } : { bottom: win.h - py + 16 }) }}
                    >
                      {c.text}
                    </span>
                  )}
                </div>
              )
            })}

          {doc &&
            state.cursors.map((c) => {
              const ag = agents.get(c.agent)
              const to = point(c.to)
              if (!ag || !to) return null
              const from = c.from ? point(c.from) ?? to : to
              // Steady speed: glide time follows distance, capped so glides never overlap.
              const dist = Math.hypot(to.x - from.x, to.y - from.y)
              const dur = Math.min(GLIDE_MAX, Math.max(GLIDE_MIN, dist / GLIDE_PX_PER_MS))
              const p = glideEase(Math.min(1, c.since / dur))
              const x = lerp(from.x, to.x, p)
              const y = lerp(from.y, to.y, p)
              const visible = onScreen({ x, y })
              return (
                <div
                  key={c.agent}
                  className={`bi-cursor ${c.active ? 'is-active' : 'is-idle'} ${visible ? '' : 'is-off'} ${c.act === 'type' && c.active && p >= 1 ? 'is-typing' : ''}`}
                  style={{ transform: `translate(${x}px, ${y}px)`, ['--c' as string]: ag.color }}
                >
                  <svg width="16" height="18" viewBox="0 0 16 18"><path d="M1 1l13 7.2-5.9 1.4L5.4 16z" fill="var(--c)" stroke="#0b0d12" strokeWidth="1.4" strokeLinejoin="round" /></svg>
                  <span className="bi-cursor__label">{ag.name}</span>
                </div>
              )
            })}
        </div>
      </div>
    </>
  )
}

const clampX = (x: number, w: number) => Math.min(w - 14, Math.max(14, x))
const clampY = (y: number, h: number) => Math.min(h - 20, Math.max(14, y))
