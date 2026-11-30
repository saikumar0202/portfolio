// Construction layer: turns "builder X builds section Y between t0 and t0+ms"
// (from build-log.json) into design-tool actions on real elements of the page.
//
// - extract(): walks a section of the live preview DOM into layers: boxes
//   (backgrounds / borders), text blocks and media, in document order.
// - plan(): picks the few "major" layers the builder's cursor works on (drag a
//   box out, type a heading) and cascades the rest around them, fitting the
//   window without speeding anything up (it drops majors instead).
// - The view reads plan() at time t: which layers are visible, what is being
//   drawn or typed, and where the cursor is.

export type LayerKind = 'box' | 'text' | 'media'

export type Layer = {
  el: HTMLElement
  kind: LayerKind
  /** Reveal the whole subtree with this layer (text blocks, buttons, media). */
  subtree: boolean
  chars: number
  idx: number
  score: number
}

export type Planned = Layer & { start: number; dur: number; major: boolean }
export type Pt = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }

export type Seg =
  | { kind: 'transit'; start: number; dur: number; to: Planned }
  | { kind: 'action'; start: number; dur: number; layer: Planned }

export type SectionPlan = { layers: Planned[]; segs: Seg[]; end: number }

const MS_PER_MAJOR = 800
const MAX_MAJORS = 6
// Average cursor speeds (page px per ms). With moveEase the peak is 4/3 of these,
// so transits stay under ~1,000 px/s and drags under ~1,100 px/s, whatever the size.
const TRANSIT_PX_PER_MS = 0.75
const DRAW_PX_PER_MS = 0.8
const MINOR_STEP = 110
/** A short rest before and after each drag / typing run (mouse down, mouse up), so turns happen at rest. */
const DWELL = 140
/** Minimum gap between two layers appearing, so nothing pops in as a group. */
const MIN_GAP = 22
const GAP = 45

/**
 * Steady-speed move with short soft ramps: accelerate over the first quarter,
 * glide at constant speed, settle over the last quarter (peak = 4/3 of average).
 */
export function moveEase(p: number) {
  const a = 0.25
  const v = 1 / (1 - a)
  if (p <= 0) return 0
  if (p >= 1) return 1
  if (p < a) return (v * p * p) / (2 * a)
  if (p > 1 - a) return 1 - (v * (1 - p) * (1 - p)) / (2 * a)
  return v * (a / 2 + (p - a))
}

function alpha(c: string) {
  if (!c || c === 'transparent') return 0
  const m = c.match(/rgba?\(([^)]+)\)/)
  if (!m) return 1
  const parts = m[1].split(/[,/ ]+/).filter(Boolean)
  return parts.length > 3 ? parseFloat(parts[3]) : 1
}

function isBoxy(cs: CSSStyleDeclaration) {
  if (alpha(cs.backgroundColor) > 0.02 || cs.backgroundImage !== 'none') return true
  const bw = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderBottomWidth)
  return bw > 0 && alpha(cs.borderTopColor || cs.borderBottomColor) > 0.02
}

const hasOwnText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())
const MEDIA_CLASSES = ['visual', 'facts__photo']

/** Layers of a section, in document order. */
export function extract(roots: HTMLElement[], win: Window): Layer[] {
  const out: Layer[] = []
  const push = (el: HTMLElement, kind: LayerKind, subtree: boolean) => {
    const r = el.getBoundingClientRect()
    const tag = el.tagName.toLowerCase()
    const chars = (el.textContent ?? '').trim().length
    let score = 10
    if (tag === 'h1') score = 100
    else if (tag === 'h2') score = 90
    else if (kind === 'box' && r.width * r.height > 25000) score = 70
    else if (kind === 'media' && r.width * r.height > 15000) score = 60
    else if (kind === 'text' && chars > 80) score = 55
    else if (tag === 'h3') score = 40
    else if (el.classList.contains('btn')) score = 25
    out.push({ el, kind, subtree, chars, idx: out.length, score })
  }
  const walk = (el: HTMLElement) => {
    const cs = win.getComputedStyle(el)
    // Visibility is ignored on purpose: sections are hidden while they are built.
    if (cs.display === 'none') return
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return
    const tag = el.tagName.toLowerCase()
    if (tag === 'img' || tag === 'svg' || MEDIA_CLASSES.some((c) => el.classList.contains(c))) {
      push(el, 'media', true)
      return
    }
    const boxy = isBoxy(cs)
    if (hasOwnText(el)) {
      push(el, boxy ? 'box' : 'text', true)
      return
    }
    if (boxy) push(el, 'box', false)
    for (const child of el.children) walk(child as HTMLElement)
  }
  roots.forEach(walk)
  return out
}

const center = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
export const startPoint = (l: Layer, r: Rect): Pt => (l.kind === 'text' ? { x: r.x, y: r.y + Math.min(r.h, 28) / 2 } : { x: r.x, y: r.y })

function actionMs(l: Layer, r: Rect) {
  if (l.kind === 'text') return Math.min(950, Math.max(420, l.chars * 9))
  // The drag goes corner to corner: its time follows the diagonal, never capped.
  return Math.max(l.kind === 'media' ? 520 : 420, Math.hypot(r.w, r.h) / DRAW_PX_PER_MS)
}
const transitMs = (dist: number) => Math.max(300, dist / TRANSIT_PX_PER_MS)

/**
 * Fit a builder's work into [t0, t0 + ms]. Majors are worked on one at a time by
 * the cursor; every other layer cascades in around the major it follows.
 */
export function plan(layers: Layer[], t0: number, ms: number, from: Pt, rectOf: (el: HTMLElement) => Rect): SectionPlan {
  if (!layers.length) return { layers: [], segs: [], end: t0 }
  const count = Math.max(1, Math.min(MAX_MAJORS, Math.floor(ms / MS_PER_MAJOR)))
  const byScore = [...layers].sort((a, b) => b.score - a.score || a.idx - b.idx)

  // The cursor's work on a set of majors, in document order.
  const sequence = (list: Layer[]) => {
    const out: Seg[] = []
    let t = t0
    let at = from
    for (const m of list) {
      const r = rectOf(m.el)
      const sp = startPoint(m, r)
      const tr = transitMs(Math.hypot(sp.x - at.x, sp.y - at.y))
      const ac = actionMs(m, r)
      out.push({ kind: 'transit', start: t, dur: tr, to: m as Planned })
      out.push({ kind: 'action', start: t + tr + DWELL, dur: ac, layer: m as Planned })
      t += tr + DWELL + ac + DWELL
      at = m.kind === 'text' ? { x: r.x, y: r.y + r.h - 10 } : { x: r.x + r.w, y: r.y + r.h }
    }
    return { segs: out, end: t }
  }
  // Take majors by importance while the work still fits (with room left for the
  // cascade after the last one). A major that does not fit is skipped: steps are
  // cut, nothing is ever sped up. If none fits, the section only cascades.
  let majors: Layer[] = []
  let segs: Seg[] = []
  for (const cand of byScore) {
    if (majors.length >= count) break
    const next = [...majors, cand].sort((a, b) => a.idx - b.idx)
    const seq = sequence(next)
    if (seq.end - t0 > ms * 0.8) continue
    majors = next
    segs = seq.segs
  }

  const majorIdx = new Set(majors.map((m) => m.idx))
  const actionOf = new Map(segs.filter((s) => s.kind === 'action').map((s) => [(s as Extract<Seg, { kind: 'action' }>).layer.idx, s]))
  const planned: Planned[] = layers.map((l) => ({ ...l, major: majorIdx.has(l.idx), start: 0, dur: 0 }))

  // Majors take their action slot.
  for (const p of planned) {
    const s = actionOf.get(p.idx)
    if (s) {
      p.start = s.start
      p.dur = s.dur
    }
  }
  // Minors attach to the last major before them (or the first one) and cascade.
  const groups = new Map<number, Planned[]>()
  for (const p of planned) {
    if (p.major || !majors.length) continue
    const owner = [...majors].reverse().find((m) => m.idx < p.idx) ?? majors[0]
    const list = groups.get(owner.idx) ?? []
    list.push(p)
    groups.set(owner.idx, list)
  }
  const end = t0 + ms
  if (!majors.length) {
    const list = planned
    const step = Math.min(MINOR_STEP, Math.max(25, (ms - 400) / Math.max(1, list.length)))
    list.forEach((p, k) => {
      p.start = t0 + 200 + k * step
      p.dur = p.kind === 'text' ? Math.min(420, Math.max(220, p.chars * 4)) : 280
    })
  }
  majors.forEach((m, i) => {
    const list = groups.get(m.idx) ?? []
    const s = actionOf.get(m.idx)!
    const from0 = s.start + Math.min(260, s.dur * 0.4)
    const until = i + 1 < majors.length ? actionOf.get(majors[i + 1].idx)!.start + 200 : end - 120
    const step = Math.min(MINOR_STEP, Math.max(25, (until - from0 - 280) / Math.max(1, list.length)))
    list.forEach((p, k) => {
      p.start = Math.min(end - 300, from0 + k * step)
      p.dur = p.kind === 'text' ? Math.min(420, Math.max(220, p.chars * 4)) : 280
    })
  })
  // Containers before contents: a box that holds a major is in place before the
  // major is worked on, and nothing appears before the box it sits in.
  const byEl = new Map(planned.map((p) => [p.el, p]))
  const parentLayer = (p: Planned) => {
    for (let el = p.el.parentElement; el; el = el.parentElement) {
      const hit = byEl.get(el)
      if (hit) return hit
    }
    return null
  }
  /** When a layer becomes visible: text as typing starts, boxes once drawn. */
  const appear = (p: Planned) => (p.kind === 'text' ? p.start : p.start + p.dur)
  const pinned = new Set<Planned>()
  for (const p of planned) {
    if (!p.major) continue
    for (let a = parentLayer(p); a; a = parentLayer(a)) {
      if (a.major) continue
      pinned.add(a)
      if (appear(a) <= p.start) continue
      a.start = Math.max(t0, p.start - a.dur)
      if (a.start + a.dur > p.start) a.dur = Math.max(60, p.start - a.start)
    }
  }
  // Re-stagger strictly in document order, after the container clamp, so layers
  // appear one after another (never several in the same instant).
  const minors = planned.filter((p) => !p.major && !pinned.has(p))
  const room = end - 60 - (t0 + 300)
  const gap = Math.max(MIN_GAP, Math.min(GAP, room / Math.max(1, minors.length)))
  let last = -Infinity
  for (const p of planned) {
    if (p.major) continue
    const a = parentLayer(p)
    if (pinned.has(p)) {
      last = Math.max(last, appear(p))
      continue
    }
    const latest = p.kind === 'text' ? end - p.dur - 20 : end - 40
    const at = Math.min(latest, Math.max(appear(p), last + gap, a ? appear(a) + 20 : -Infinity))
    p.start = p.kind === 'text' ? at : at - p.dur
    last = at
  }

  // Rewrap: re-point the segments at the planned (timed) layer objects.
  const byIdx = new Map(planned.map((p) => [p.idx, p]))
  segs = segs.map((s) => (s.kind === 'action' ? { ...s, layer: byIdx.get(s.layer.idx)! } : { ...s, to: byIdx.get(s.to.idx)! }))
  return { layers: planned, segs, end }
}

/** Visual line boxes of a text layer (merged per line), in its own document coords. */
export function lineRects(el: HTMLElement): Rect[] {
  const range = el.ownerDocument.createRange()
  range.selectNodeContents(el)
  const lines: Rect[] = []
  for (const r of range.getClientRects()) {
    if (r.width < 1 || r.height < 1) continue
    const line = lines.find((l) => Math.abs(l.y + l.h / 2 - (r.top + r.height / 2)) < Math.max(4, r.height / 3))
    if (line) {
      const x2 = Math.max(line.x + line.w, r.right)
      line.x = Math.min(line.x, r.left)
      line.w = x2 - line.x
      line.y = Math.min(line.y, r.top)
      line.h = Math.max(line.h, r.height)
    } else lines.push({ x: r.left, y: r.top, w: r.width, h: r.height })
  }
  return lines.sort((a, b) => a.y - b.y)
}

/** Where the typing caret is at progress p (0..1) through a text layer's lines. */
export function caretAt(lines: Rect[], p: number) {
  const total = lines.reduce((s, l) => s + l.w, 0)
  let left = p * total
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (left <= l.w || i === lines.length - 1) {
      // Advance in ~character steps so it reads as typing, not a wipe.
      const x = l.x + Math.min(l.w, Math.round(left / 7) * 7)
      return { line: i, x, y: l.y, h: l.h }
    }
    left -= l.w
  }
  return { line: 0, x: lines[0]?.x ?? 0, y: lines[0]?.y ?? 0, h: lines[0]?.h ?? 16 }
}

/** clip-path that shows full lines above the caret and the current line up to it. */
export function typingClip(el: Rect, caret: { x: number; y: number; h: number }) {
  const top = caret.y - el.y
  const bottom = top + caret.h
  const x = caret.x - el.x
  return `polygon(0 0, 100% 0, 100% ${top}px, ${x}px ${top}px, ${x}px ${bottom}px, 0 ${bottom}px)`
}

export const centerOf = center
