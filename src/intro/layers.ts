// Renderer side of the construction layer: given the replay state at time t,
// works out which layers of the preview page are visible, what each builder is
// drawing or typing, where its cursor is, and the design-tool overlay around it.
// Everything is a pure function of t (plus the live layout of the preview), so
// scrubbing and brief switches restore exactly; apply() diffs the DOM changes.

import { caretAt, extract, lineRects, plan, typingClip, type Layer, type Pt, type Rect, type SectionPlan } from './construct'
import { glideEase, type ReplayState } from './replay'
import type { BuildEvent, Chapter, Run, SectionDef, Target } from './types'

type CursorEv = Extract<BuildEvent, { type: 'cursor' }>
export type Glyph = 'arrow' | 'cross' | 'ibeam'
export type BuildWindow = { key: string; agent: string; t0: number; ms: number }

const FADE_MS = 180
const HANDLE_LINGER_MS = 350
const GUIDE_MS = 450
const FLASH_MS = 220
const ACTIVE_MS = 1800
const STYLE_STAGGER_MS = 140
const RULER_FADE_MS = 500

export type Timeline = {
  windows: BuildWindow[]
  cursorEvents: Map<string, CursorEv[]>
  /** First time every section is done (rulers fade out after it). */
  buildEnd: number
}

export const builderOf = (s: SectionDef) => s.agent ?? s.key

export function timeline(chapter: Chapter, run: Run): Timeline {
  const windows: BuildWindow[] = []
  const cursorEvents = new Map<string, CursorEv[]>()
  const states = new Map<string, string>()
  let buildEnd = Infinity
  for (const e of run.events) {
    if (e.type === 'cursor') {
      const list = cursorEvents.get(e.agent) ?? []
      list.push(e)
      cursorEvents.set(e.agent, list)
    } else if (e.type === 'section') {
      const def = chapter.sections.find((s) => s.key === e.section)
      if (e.state === 'type' && def) windows.push({ key: e.section, agent: builderOf(def), t0: e.t, ms: e.ms ?? 1500 })
      states.set(e.section, e.state)
      if (buildEnd === Infinity && chapter.sections.every((s) => states.get(s.key) === 'done')) buildEnd = e.t
    }
  }
  return { windows, cursorEvents, buildEnd }
}

export type Reveal = { bi: '1' | 'sub'; opacity: number; clip: string | null }

export type CursorOverride =
  /** Driven by the construction plan (or holding at its end point). */
  | { mode: 'plan'; pos: Pt; glyph: Glyph; active: boolean }
  /** The log's next glide, starting from where construction ended. */
  | { mode: 'from'; from: Pt }

export type Model = {
  reveal: Map<HTMLElement, Reveal>
  cursors: Map<string, CursorOverride>
  draws: { agent: string; rect: Rect; o: number; drawing: boolean }[]
  flashes: { agent: string; rect: Rect; o: number }[]
  texts: { agent: string; rect: Rect; caret: { x: number; y: number; h: number } | null; o: number }[]
  guides: { x: number; y: number; o: number }[]
  extent: { agent: string; rect: Rect } | null
  chips: { key: string; label: string; at: Pt }[]
  counts: { done: number; total: number }
  rulers: number
  /** Sections still unstyled (fonts / colours) at time t. */
  unstyled: { fonts: Set<string>; colors: Set<string> }
}

const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.top, w: r.width, h: r.height }
}
const lerpPt = (a: Pt, b: Pt, p: number): Pt => ({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p })
const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)

type Touch = { bi: string | null; op: string | null; clip: string | null; origOp: string; origClip: string }

export class Construction {
  // One entry per section / build window, re-measured when the width settles on a new value.
  private layerCache = new Map<string, { width: number; layers: Layer[] }>()
  private planCache = new Map<string, { width: number; plan: SectionPlan; from: Pt }>()
  /** False while the viewport width is animating: reuse the last measurement instead of re-measuring every frame. */
  private stable = true
  private touched = new Map<HTMLElement, Touch>()
  private doc: Document
  private win: Window

  constructor(doc: Document) {
    this.doc = doc
    this.win = doc.defaultView!
  }

  /** A log target as a point in preview document coords. */
  targetPt(t: Target): Pt | null {
    let el = this.doc.querySelector(t.sel) as HTMLElement | null
    while (el) {
      const r = el.getBoundingClientRect()
      if (r.width > 1 && r.height > 1) return { x: r.left + r.width * (t.x ?? 0.5), y: r.top + r.height * (t.y ?? 0.5) }
      el = el.parentElement
    }
    return null
  }

  private roots(s: SectionDef) {
    return [...this.doc.querySelectorAll<HTMLElement>(s.sel)]
  }

  layers(s: SectionDef, width: number): Layer[] {
    const hit = this.layerCache.get(s.key)
    const fresh = hit && (hit.layers.length === 0 || hit.layers[0].el.isConnected)
    if (fresh && (hit.width === width || !this.stable)) return hit.layers
    const roots = this.roots(s)
    if (!roots.length) return []
    const layers = extract(roots, this.win)
    this.layerCache.set(s.key, { width, layers })
    return layers
  }

  private planFor(s: SectionDef, w: BuildWindow, width: number, tl: Timeline) {
    const key = `${s.key}|${w.t0}|${w.ms}`
    const hit = this.planCache.get(key)
    const fresh = hit && (hit.plan.layers.length === 0 || hit.plan.layers[0].el.isConnected)
    if (fresh && (hit.width === width || !this.stable)) return hit
    const layers = this.layers(s, width)
    if (!layers.length) return null
    // Start from the builder's log cursor point at t0 (its entry glide), else the section's corner.
    const evs = tl.cursorEvents.get(w.agent) ?? []
    const last = [...evs].reverse().find((e) => e.t <= w.t0)
    let from = last ? this.targetPt(last.to) : null
    if (!from) {
      const r = rectOf(this.roots(s)[0])
      from = { x: r.x + 12, y: r.y + 12 }
    }
    const entry = { width, plan: plan(layers, w.t0, w.ms, from, rectOf), from }
    this.planCache.set(key, entry)
    return entry
  }

  private lines(l: Layer) {
    const lines = lineRects(l.el)
    if (lines.length) return lines
    const r = rectOf(l.el)
    return [{ x: r.x, y: r.y, w: r.w, h: Math.min(r.h, 24) }]
  }

  private startPos(l: Layer): Pt {
    if (l.kind === 'text') {
      const c = caretAt(this.lines(l), 0)
      return { x: c.x, y: c.y + c.h / 2 }
    }
    const r = rectOf(l.el)
    return { x: r.x, y: r.y }
  }

  private endPos(l: Layer): Pt {
    if (l.kind === 'text') {
      const c = caretAt(this.lines(l), 1)
      return { x: c.x, y: c.y + c.h / 2 }
    }
    const r = rectOf(l.el)
    return { x: r.x + r.w, y: r.y + r.h }
  }

  /** The cursor of a plan at time t (document coords). */
  private cursorAt(p: SectionPlan, from: Pt, t: number): { pos: Pt; glyph: Glyph } {
    let at = from
    for (const s of p.segs) {
      if (t < s.start) return { pos: at, glyph: 'arrow' }
      const k = (t - s.start) / s.dur
      if (s.kind === 'transit') {
        const to = this.startPos(s.to)
        if (k < 1) return { pos: lerpPt(at, to, glideEase(k)), glyph: 'arrow' }
        at = to
      } else {
        const l = s.layer
        if (k < 1) {
          if (l.kind === 'text') {
            const c = caretAt(this.lines(l), k)
            return { pos: { x: c.x, y: c.y + c.h / 2 }, glyph: 'ibeam' }
          }
          return { pos: lerpPt(this.startPos(l), this.endPos(l), glideEase(k)), glyph: 'cross' }
        }
        at = this.endPos(l)
      }
    }
    return { pos: at, glyph: 'arrow' }
  }

  /** `width` is the preview's current layout width, `target` the width this frame asks for. */
  frame(chapter: Chapter, tl: Timeline, state: ReplayState, width: number, target: number): Model {
    const t = state.t
    // Only measure afresh once the preview is laid out at a settled width.
    this.stable = state.viewport.p >= 1 && width === target
    const m: Model = {
      reveal: new Map(),
      cursors: new Map(),
      draws: [],
      flashes: [],
      texts: [],
      guides: [],
      extent: null,
      chips: [],
      counts: { done: 0, total: 0 },
      rulers: t < tl.buildEnd ? 1 : clamp01(1 - (t - tl.buildEnd) / RULER_FADE_MS),
      unstyled: { fonts: new Set(), colors: new Set() },
    }
    let extentStart = -Infinity

    chapter.sections.forEach((s, i) => {
      if (state.fontsT === null || t < state.fontsT + i * STYLE_STAGGER_MS) m.unstyled.fonts.add(s.key)
      if (state.colorsT === null || t < state.colorsT + i * STYLE_STAGGER_MS) m.unstyled.colors.add(s.key)

      const st = state.sections[s.key]
      const layers = this.layers(s, width)
      m.counts.total += layers.length
      const phase = st?.state ?? 'done'
      if (phase === 'done') {
        m.counts.done += layers.length
        return
      }
      if (phase === 'empty' || phase === 'wire') {
        const root = this.roots(s)[0]
        if (root) {
          const r = rectOf(root)
          if (r.w > 1 && r.h > 1) m.chips.push({ key: s.key, label: s.label, at: { x: r.x + 14, y: r.y + 14 } })
        }
        return
      }
      // 'type': under construction in [t0, t0 + ms].
      const agent = builderOf(s)
      const entry = this.planFor(s, { key: s.key, agent, t0: st.t0, ms: st.ms }, width, tl)
      if (!entry) return
      const { plan: p, from } = entry
      for (const l of p.layers) {
        const end = l.start + l.dur
        if (l.kind === 'text') {
          if (t < l.start) continue
          m.counts.done++
          const k = (t - l.start) / l.dur
          let clip: string | null = null
          let caret = null
          if (k < 1) {
            caret = caretAt(this.lines(l), k)
            clip = typingClip(rectOf(l.el), caret)
          }
          m.reveal.set(l.el, { bi: 'sub', opacity: 1, clip })
          if (l.major && t < end + 200) m.texts.push({ agent, rect: rectOf(l.el), caret, o: k < 1 ? 1 : 1 - (t - end) / 200 })
          if (l.major && k < 1 && l.start > extentStart) {
            extentStart = l.start
            m.extent = { agent, rect: rectOf(l.el) }
          }
          if (!l.major && t < l.start + FLASH_MS) m.flashes.push({ agent, rect: rectOf(l.el), o: 0.8 * (1 - (t - l.start) / FLASH_MS) })
          continue
        }
        // Boxes and media: drawn over [start, end], revealed with a short fade once they land.
        if (t >= end) {
          m.counts.done++
          m.reveal.set(l.el, { bi: l.subtree ? 'sub' : '1', opacity: clamp01((t - end) / FADE_MS), clip: null })
        }
        if (t < l.start) continue
        if (l.major) {
          const r = rectOf(l.el)
          if (t < end) {
            const cur = this.cursorAt(p, from, t).pos
            m.draws.push({ agent, rect: { x: r.x, y: r.y, w: Math.max(0, cur.x - r.x), h: Math.max(0, cur.y - r.y) }, o: 1, drawing: true })
            if (l.start > extentStart) {
              extentStart = l.start
              m.extent = { agent, rect: r }
            }
          } else if (t < end + HANDLE_LINGER_MS) {
            m.draws.push({ agent, rect: r, o: 1 - (t - end) / HANDLE_LINGER_MS, drawing: false })
          }
          if (t >= end && t < end + GUIDE_MS) m.guides.push({ x: r.x, y: r.y, o: 1 - (t - end) / GUIDE_MS })
        } else if (t < end + FLASH_MS) {
          m.flashes.push({ agent, rect: rectOf(l.el), o: 0.8 * (t < end ? 1 : 1 - (t - end) / FLASH_MS) })
        }
      }
    })

    // Builders' cursors: the plan drives them inside their window, they hold at the
    // end point afterwards, and their next log glide starts from that end point.
    const byAgent = new Map<string, BuildWindow>()
    for (const w of tl.windows) if (w.t0 <= t) byAgent.set(w.agent, w)
    for (const [agent, w] of byAgent) {
      const s = chapter.sections.find((d) => d.key === w.key)!
      const entry = this.planFor(s, w, width, tl)
      if (!entry) continue
      const wEnd = w.t0 + w.ms
      if (t < wEnd) {
        const c = this.cursorAt(entry.plan, entry.from, t)
        m.cursors.set(agent, { mode: 'plan', pos: c.pos, glyph: c.glyph, active: true })
        continue
      }
      const evs = (tl.cursorEvents.get(agent) ?? []).filter((e) => e.t <= t)
      const last = evs[evs.length - 1]
      const end = this.cursorAt(entry.plan, entry.from, Infinity).pos
      if (!last || last.t <= w.t0) {
        m.cursors.set(agent, { mode: 'plan', pos: end, glyph: 'arrow', active: t - wEnd < ACTIVE_MS })
      } else {
        const prev = evs[evs.length - 2]
        if (!prev || prev.t <= w.t0) m.cursors.set(agent, { mode: 'from', from: end })
      }
    }
    return m
  }

  /** Push a frame's layer state into the preview DOM (only what changed). */
  apply(reveal: Map<HTMLElement, Reveal>) {
    for (const [el, rec] of this.touched) {
      if (reveal.has(el)) continue
      el.removeAttribute('data-bi')
      el.style.opacity = rec.origOp
      el.style.clipPath = rec.origClip
      this.touched.delete(el)
    }
    for (const [el, d] of reveal) {
      let rec = this.touched.get(el)
      if (!rec) {
        rec = { bi: null, op: null, clip: null, origOp: el.style.opacity, origClip: el.style.clipPath }
        this.touched.set(el, rec)
      }
      if (rec.bi !== d.bi) el.setAttribute('data-bi', (rec.bi = d.bi))
      const op = d.opacity >= 1 ? null : d.opacity.toFixed(3)
      if (rec.op !== op) el.style.opacity = (rec.op = op) ?? rec.origOp
      if (rec.clip !== d.clip) el.style.clipPath = (rec.clip = d.clip) ?? rec.origClip
    }
  }
}
