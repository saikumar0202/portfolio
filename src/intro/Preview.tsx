import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { previewCss } from './previewCss'
import { lerp, type ReplayState } from './replay'
import type { Agent, Chapter, Target } from './types'

type Props = { chapter: Chapter; state: ReplayState; agents: Map<string, Agent> }
type Box = { x: number; y: number; w: number; h: number }

const PREVIEW_URL = '/?intro=off'
const COMMENT_BUBBLE_MS = 2600

export function Preview({ chapter, state, agents }: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [doc, setDoc] = useState<Document | null>(null)
  const [docH, setDocH] = useState(2000)
  const [stage, setStage] = useState({ w: 480, h: 300 })
  const applied = useRef<Record<string, string>>({})

  // Stage size.
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setStage({ w: entry.contentRect.width, h: entry.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Wire up the same-origin preview once it has loaded.
  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    let ro: ResizeObserver | undefined
    const onLoad = () => {
      const d = frame.contentDocument
      const w = frame.contentWindow as (Window & typeof globalThis) | null
      if (!d || !w) return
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
    }
    frame.addEventListener('load', onLoad)
    if (frame.contentDocument?.readyState === 'complete' && frame.contentDocument.getElementById('root')?.childElementCount) onLoad()
    return () => {
      frame.removeEventListener('load', onLoad)
      ro?.disconnect()
    }
  }, [chapter.sections])

  const width = Math.round(lerp(state.viewport.from, state.viewport.to, state.viewport.p))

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

  // ---- Geometry: preview document coords → stage coords ----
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
    const fit = Math.min(stage.w / width, 1)
    // 'page' zooms out to show more of the page, but never below half of fit-width (stays legible).
    const s = c?.zoom === 'page' ? Math.max(fit * 0.5, Math.min(fit, stage.h / docH)) : fit
    const b = c ? box(c.sel) : null
    const maxY = Math.max(0, docH * s - stage.h)
    const y = b ? Math.min(maxY, Math.max(0, b.y * s - stage.h * 0.16)) : 0
    return { s, y }
  }
  const a = camFor(state.camera.from ?? state.camera.to)
  const b = camFor(state.camera.to)
  const scale = lerp(a.s, b.s, state.camera.p)
  const camY = lerp(a.y, b.y, state.camera.p)
  const offX = (stage.w - width * scale) / 2

  const toStage = (x: number, y: number) => ({ x: offX + x * scale, y: y * scale - camY })
  const point = (t: Target) => {
    const bx = box(t.sel)
    if (!bx) return null
    return toStage(bx.x + bx.w * (t.x ?? 0.5), bx.y + bx.h * (t.y ?? 0.5))
  }

  return (
    <div className={`bi-stage ${state.done ? 'is-done' : ''}`} ref={stageRef} aria-hidden="true">
      <div
        className="bi-frame"
        style={{ width, height: docH, transform: `translate(${offX}px, ${-camY}px) scale(${scale})` }}
      >
        <iframe ref={frameRef} src={PREVIEW_URL} title="Preview of this page being built" tabIndex={-1} width={width} height={docH} />
      </div>
      <div className="bi-vp-label">{width}px</div>

      {doc &&
        state.selections.map((sel, i) => {
          const bx = box(sel.sel)
          const ag = agents.get(sel.agent)
          if (!bx || !ag) return null
          const p0 = toStage(bx.x, bx.y)
          return (
            <div
              key={`${sel.agent}-${sel.sel}-${i}`}
              className="bi-select"
              style={{
                left: p0.x,
                top: p0.y,
                width: bx.w * scale,
                height: bx.h * scale,
                borderColor: ag.color,
                background: `color-mix(in srgb, ${ag.color} 10%, transparent)`,
                opacity: 1 - sel.p * 0.8,
              }}
            />
          )
        })}

      {doc &&
        state.comments.map((c, i) => {
          const resolvedFor = c.resolved ? state.t - c.resolved.t : -1
          if (resolvedFor > 1200) return null
          const p = point({ sel: c.sel, x: 1, y: 0 })
          const ag = agents.get(c.agent)
          if (!p || !ag) return null
          const fresh = !c.resolved && state.t - c.t < COMMENT_BUBBLE_MS
          return (
            <div key={c.id} className={`bi-pin ${c.resolved ? 'is-resolved' : ''}`} style={{ left: clampX(p.x, stage.w), top: clampY(p.y, stage.h), ['--c' as string]: ag.color }}>
              <span className="bi-pin__dot">{c.resolved ? '✓' : i + 1}</span>
              {fresh && <span className="bi-pin__bubble">{c.text}</span>}
            </div>
          )
        })}

      {doc &&
        state.cursors.map((c) => {
          const ag = agents.get(c.agent)
          const to = point(c.to)
          if (!ag || !to) return null
          const from = c.from ? point(c.from) ?? to : to
          const x = lerp(from.x, to.x, c.p)
          const y = lerp(from.y, to.y, c.p)
          const cx = clampX(x, stage.w)
          const cy = clampY(y, stage.h)
          const off = cx !== x || cy !== y
          return (
            <div
              key={c.agent}
              className={`bi-cursor ${c.active ? 'is-active' : 'is-idle'} ${off ? 'is-off' : ''} ${c.act === 'type' && c.active ? 'is-typing' : ''} ${c.act === 'click' && c.p < 1 ? 'is-click' : ''}`}
              style={{ transform: `translate(${cx}px, ${cy}px)`, ['--c' as string]: ag.color }}
            >
              <svg width="16" height="18" viewBox="0 0 16 18"><path d="M1 1l13 7.2-5.9 1.4L5.4 16z" fill="var(--c)" stroke="#0b0d12" strokeWidth="1.4" strokeLinejoin="round" /></svg>
              <span className="bi-cursor__label">{ag.name}</span>
            </div>
          )
        })}
    </div>
  )
}

const clampX = (x: number, w: number) => Math.min(w - 14, Math.max(4, x))
const clampY = (y: number, h: number) => Math.min(h - 20, Math.max(4, y))
