import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Construction, CursorLimiter, Memo, timeline, type Glyph, type Model } from './layers'
import { previewCss } from './previewCss'
import { ease, glideEase, lerp, type ReplayState, type Width } from './replay'
import type { Agent, Chapter, Run, Target } from './types'

type Props = {
  chapter: Chapter
  run: Run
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
/** Fastest a cursor may move on screen (px/s); a larger jump of its target becomes a glide. */
const MAX_SPEED = 1700
/** A replay-time jump bigger than this is a seek: cursors go straight to their place. */
const SEEK_MS = 250

export function Preview({ chapter, run, state, agents, deviceWidth, handoff, onReady }: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [doc, setDoc] = useState<Document | null>(null)
  const [docH, setDocH] = useState(2000)
  const [stage, setStage] = useState<Box>({ x: 0, y: 0, w: 480, h: 300 })
  const [vh, setVh] = useState(() => window.innerHeight)
  const applied = useRef<Record<string, string>>({})
  const tl = useMemo(() => timeline(chapter, run), [chapter, run])
  const limiter = useMemo(() => new CursorLimiter(), [])
  const camStops = useMemo(() => new Memo<number>(), [])
  const construction = useMemo(() => (doc ? new Construction(doc) : null), [doc])
  const readyRef = useRef(onReady)
  useEffect(() => {
    readyRef.current = onReady
  }, [onReady])

  // Where the stage slot sits inside the (full-viewport) overlay. Measured before the first
  // paint (layout effect): measuring after it painted the window at a default box first and
  // then jumped it into place, a large layout shift (mobile CLS 0.45 on a first visit).
  useLayoutEffect(() => {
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
  // Layers are measured (and cached) at the width the preview is laid out at right now.
  const model: Model | null = construction && doc ? construction.frame(chapter, tl, state, doc.documentElement.clientWidth, width) : null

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
      const st = state.sections[s.key]?.state ?? 'done'
      set(`data-b-${s.key}`, st === 'wire' ? 'empty' : st)
      // All sections start unstyled; the style agent's sweep removes these top-down.
      set(`data-uf-${s.key}`, !model || model.unstyled.fonts.has(s.key) ? '' : null)
      set(`data-uc-${s.key}`, !model || model.unstyled.colors.has(s.key) ? '' : null)
    }
    construction?.apply(model?.reveal ?? new Map())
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
    // Bring the real page's CSS animations (the live-dot pulse) into phase with the preview's.
    const realDots = [...document.querySelectorAll<HTMLElement>('.live-dot')]
    const copyDots = [...doc.querySelectorAll<HTMLElement>('.live-dot')]
    realDots.forEach((el, i) => {
      const from = copyDots[i]?.getAnimations()
      el.getAnimations().forEach((a, k) => {
        const time = from?.[k]?.currentTime
        if (time !== null && time !== undefined) a.currentTime = time
      })
    })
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

  // While the rulers show, the page sits just inside them (they fade out before the handoff).
  const inset = RULER * (model ? model.rulers : 1)
  const camFor = (c: ReplayState['camera']['to']) => {
    const fit = Math.min((win.w - inset) / width, 1)
    // 'page' zooms out to show more of the page, but never below half of fit-width.
    const s = c?.zoom === 'page' ? Math.max(fit * 0.5, Math.min(fit, (win.h - inset) / docH)) : fit
    // A stop's scroll position is fixed when the camera gets there: the page may
    // reflow under it (the font sweep), but the camera only moves on camera events.
    const key = `${c?.t}|${c?.sel}|${c?.zoom}|${width}|${Math.round(win.w)}|${Math.round(win.h)}|${inset.toFixed(2)}`
    const y = camStops.get(key, () => {
      const b = c ? box(c.sel) : null
      const maxY = Math.max(0, docH * s - (win.h - inset))
      if (c && !b) return null
      return b ? Math.min(maxY, Math.max(0, b.y * s - win.h * 0.12)) : 0
    }, 0)
    return { s, y }
  }
  const a = camFor(state.camera.from ?? state.camera.to)
  const b = camFor(state.camera.to)
  const scale = lerp(a.s, b.s, state.camera.p)
  const camY = lerp(a.y, b.y, state.camera.p)
  const offX = inset + (win.w - inset - width * scale) / 2

  const toWin = (x: number, y: number) => ({ x: offX + x * scale, y: y * scale - camY + inset })
  const point = (t: Target) => {
    const bx = box(t.sel)
    if (!bx) return null
    return toWin(bx.x + bx.w * (t.x ?? 0.5), bx.y + bx.h * (t.y ?? 0.5))
  }
  const onScreen = (p: { x: number; y: number }) => p.x > -10 && p.y > -10 && p.x < win.w + 10 && p.y < win.h + 10
  const rectWin = (r: Box) => {
    const p = toWin(r.x, r.y)
    return { left: p.x, top: p.y, width: r.w * scale, height: r.h * scale }
  }
  const visibleRect = (r: { left: number; top: number; width: number; height: number }) =>
    r.left < win.w && r.top < win.h && r.left + r.width > 0 && r.top + r.height > 0
  const colorOf = (id: string) => agents.get(id)?.color ?? '#94a3b8'
  const cursorAgents = [...new Set([...state.cursors.map((c) => c.agent), ...(model ? model.cursors.keys() : [])])]

  // ---- Cursors, in page coords: the plan drives builders, the log drives the rest ----
  const docPoint = (t: Target) => {
    const bx = box(t.sel)
    return bx ? { x: bx.x + bx.w * (t.x ?? 0.5), y: bx.y + bx.h * (t.y ?? 0.5) } : null
  }
  const targets = cursorAgents.flatMap((id) => {
    const c = state.cursors.find((x) => x.agent === id)
    const ov = model?.cursors.get(id)
    if (ov?.mode === 'plan') return [{ id, pos: ov.pos, glyph: ov.glyph, active: ov.active, moving: ov.building, typing: false }]
    if (!c) return []
    const to = docPoint(c.to)
    if (!to) return []
    const from = ov?.mode === 'from' ? ov.from : c.from ? docPoint(c.from) ?? to : to
    // Steady speed: glide time follows distance (page px, so a zoom never changes
    // a glide's progress), capped so glides never overlap.
    const dist = Math.hypot(to.x - from.x, to.y - from.y)
    const dur = Math.min(GLIDE_MAX, Math.max(GLIDE_MIN, dist / GLIDE_PX_PER_MS))
    const p = glideEase(Math.min(1, c.since / dur))
    const pos = { x: lerp(from.x, to.x, p), y: lerp(from.y, to.y, p) }
    return [{ id, pos, glyph: 'arrow' as Glyph, active: c.active, moving: p < 1 && dist > 1, typing: c.act === 'type' && c.active && p >= 1 }]
  })
  // Calm motion: see CursorLimiter (speed limit; cursors dragged by a reflow hide).
  const cursors = targets.map((c) => {
    const { pos, hidden } = limiter.step(c.id, c.pos, state.t, MAX_SPEED / 1000 / Math.max(scale, 0.01), c.moving, SEEK_MS)
    return { ...c, pos, hidden }
  })

  return (
    <>
      <div className="bi-stage" ref={stageRef} />
      <div
        className={`bi-window ${state.done ? 'is-done' : ''}`}
        aria-hidden="true"
        style={{ left: win.x, top: win.y, width: win.w, height: win.h, borderRadius: lerp(14, 0, h) }}
      >
        <div className="bi-frame" style={{ width, height: docH, transform: `translate(${offX}px, ${inset - camY}px) scale(${scale})` }}>
          <iframe ref={frameRef} src={PREVIEW_URL} title="This page, with a replay of the agents' sandbox rebuild drawn over it" tabIndex={-1} width={width} height={docH} />
        </div>

        <div className="bi-overlay-ui" style={{ opacity: 1 - Math.min(1, handoff * 3) }}>
          {model && (
            <>
              {model.chips.map((c) => {
                const p = toWin(c.at.x, c.at.y)
                return onScreen(p) ? (
                  <span key={c.key} className="bi-secchip" style={{ left: p.x, top: p.y }}>
                    {c.label}
                  </span>
                ) : null
              })}
              {model.flashes.map((f, i) => {
                const r = rectWin(f.rect)
                return visibleRect(r) ? <div key={`f${i}`} className="bi-flash" style={{ ...r, opacity: f.o, ['--c' as string]: colorOf(f.agent) }} /> : null
              })}
              {model.texts.map((tx, i) => {
                const r = rectWin(tx.rect)
                const c = tx.caret && toWin(tx.caret.x, tx.caret.y)
                return (
                  <div key={`t${i}`} style={{ opacity: tx.o, ['--c' as string]: colorOf(tx.agent) }}>
                    <div className="bi-textbox" style={r} />
                    {c && tx.caret && <div className="bi-caret" style={{ left: c.x, top: c.y, height: tx.caret.h * scale }} />}
                  </div>
                )
              })}
              {model.guides.map((g, i) => {
                const p = toWin(g.x, g.y)
                return (
                  <div key={`g${i}`} style={{ opacity: g.o }}>
                    <div className="bi-guide bi-guide--v" style={{ left: p.x }} />
                    <div className="bi-guide bi-guide--h" style={{ top: p.y }} />
                  </div>
                )
              })}
              {model.draws.map((d, i) => {
                const r = rectWin(d.rect)
                return (
                  <div key={`d${i}`} className={`bi-draw ${d.drawing ? 'is-drawing' : ''}`} style={{ ...r, opacity: d.o, ['--c' as string]: colorOf(d.agent) }}>
                    <i className="bi-handle" style={{ left: 0, top: 0 }} />
                    <i className="bi-handle" style={{ left: '100%', top: 0 }} />
                    <i className="bi-handle" style={{ left: 0, top: '100%' }} />
                    <i className="bi-handle" style={{ left: '100%', top: '100%' }} />
                    <span className="bi-dim">
                      {Math.round(d.rect.w)} × {Math.round(d.rect.h)}
                    </span>
                  </div>
                )
              })}
              {model.rulers > 0 && (
                <Rulers
                  w={win.w}
                  h={win.h}
                  x0={-offX / scale}
                  y0={(camY - inset) / scale}
                  scale={scale}
                  extent={model.extent ? { ...model.extent.rect, color: colorOf(model.extent.agent) } : null}
                  opacity={model.rulers}
                />
              )}
            </>
          )}
          <div className="bi-hud">
            {model && model.counts.total > 0 && (
              <span className="bi-hud__pill">
                {model.counts.done} / {model.counts.total} layers
              </span>
            )}
            <span className="bi-hud__pill">{width}px</span>
          </div>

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
            cursors.map((c) => {
              const ag = agents.get(c.id)
              if (!ag) return null
              const { x, y } = toWin(c.pos.x, c.pos.y)
              const visible = !c.hidden && onScreen({ x, y })
              return (
                <div
                  key={c.id}
                  className={`bi-cursor is-${c.glyph} ${c.active ? 'is-active' : 'is-idle'} ${visible ? '' : 'is-off'} ${c.typing ? 'is-typing' : ''}`}
                  style={{ transform: `translate(${x}px, ${y}px)`, ['--c' as string]: ag.color }}
                >
                  <CursorGlyph glyph={c.glyph} />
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

function CursorGlyph({ glyph }: { glyph: Glyph }) {
  if (glyph === 'cross')
    return (
      <svg className="bi-cursor__glyph" width="18" height="18" viewBox="0 0 18 18">
        <path d="M9 1v16M1 9h16" stroke="#0b0d12" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M9 1v16M1 9h16" stroke="var(--c)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    )
  if (glyph === 'ibeam')
    return (
      <svg className="bi-cursor__glyph" width="10" height="20" viewBox="0 0 10 20">
        <path d="M2 1.5h6M5 1.5v17M2 18.5h6" stroke="#0b0d12" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M2 1.5h6M5 1.5v17M2 18.5h6" stroke="var(--c)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    )
  return (
    <svg className="bi-cursor__glyph" width="16" height="18" viewBox="0 0 16 18">
      <path d="M1 1l13 7.2-5.9 1.4L5.4 16z" fill="var(--c)" stroke="#0b0d12" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

const RULER = 18
const STEPS = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000]

type RulersProps = {
  w: number
  h: number
  /** Page coords at the window's left / top edge. */
  x0: number
  y0: number
  scale: number
  extent: (Box & { color: string }) | null
  opacity: number
}

/** Figma-like rulers in page px, following the camera. */
function Rulers({ w, h, x0, y0, scale, extent, opacity }: RulersProps) {
  const step = STEPS.find((s) => s * scale >= 64) ?? 5000
  const minor = step / (step % 5 === 0 ? 5 : 2)
  const ticks = (from: number, len: number) => {
    const out: { pos: number; v: number; major: boolean }[] = []
    const to = from + len / scale
    for (let v = Math.ceil(from / minor) * minor; v <= to; v += minor) {
      out.push({ pos: (v - from) * scale, v: Math.round(v), major: Math.round(v) % step === 0 })
    }
    return out
  }
  const xt = ticks(x0, w)
  const yt = ticks(y0, h)
  const path = (list: typeof xt, horiz: boolean) =>
    list.map((k) => (horiz ? `M${k.pos.toFixed(1)} ${k.major ? 0 : RULER - 5}V${RULER}` : `M${k.major ? 0 : RULER - 5} ${k.pos.toFixed(1)}H${RULER}`)).join('')
  return (
    <div className="bi-rulers" style={{ opacity }}>
      <svg className="bi-ruler bi-ruler--top" width={w} height={RULER}>
        {extent && <rect x={(extent.x - x0) * scale} y={0} width={extent.w * scale} height={RULER} fill={extent.color} opacity={0.28} />}
        <path d={path(xt, true)} />
        {xt.filter((k) => k.major && k.v >= 0).map((k) => (
          <text key={k.v} x={k.pos + 3} y={9}>{k.v}</text>
        ))}
      </svg>
      <svg className="bi-ruler bi-ruler--left" width={RULER} height={h}>
        {extent && <rect x={0} y={(extent.y - y0) * scale} width={RULER} height={extent.h * scale} fill={extent.color} opacity={0.28} />}
        <path d={path(yt, false)} />
        {yt.filter((k) => k.major && k.v >= 0).map((k) => (
          <text key={k.v} x={9} y={k.pos + 3} transform={`rotate(-90 9 ${k.pos + 3})`} textAnchor="end">{k.v}</text>
        ))}
      </svg>
      <div className="bi-ruler-corner" />
    </div>
  )
}
