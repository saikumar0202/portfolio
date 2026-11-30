// Pure replay engine: everything on screen at time `t` is derived from the
// run's event list. No hidden state, so the scrubber can jump anywhere.

import type { BuildEvent, Run, SectionState, Target, TaskStatus } from './types'

// Calm motion: camera and viewport changes take 800 ms with ease-in-out.
export const VIEWPORT_MS = 800
export const CAMERA_MS = 800
const SELECT_MS = 1300
const ACTIVE_MS = 1800

type Ev<T extends BuildEvent['type']> = Extract<BuildEvent, { type: T }>

export type CursorState = {
  agent: string
  from: Target | null
  to: Target
  /** ms since this glide started; the view turns it into a steady-speed glide. */
  since: number
  act: Ev<'cursor'>['act']
  active: boolean
}

export type Width = number | 'device'

export type ReplayState = {
  t: number
  phase: string
  /** The run's plain-English caption at `t` ('' if the run has none). */
  caption: string
  /** t0/ms: the build window of a section under construction ('type'). */
  sections: Record<string, { state: SectionState; progress: number; t0: number; ms: number }>
  fonts: boolean
  colors: boolean
  /** When the style agent applied fonts / colours (the renderer sweeps them down the page). */
  fontsT: number | null
  colorsT: number | null
  viewport: { from: Width; to: Width; p: number }
  camera: { from: Ev<'camera'> | null; to: Ev<'camera'> | null; p: number }
  cursors: CursorState[]
  selections: { agent: string; sel: string; p: number }[]
  messages: Ev<'say'>[]
  tasks: Record<string, TaskStatus>
  comments: (Ev<'comment'> & { resolved: Ev<'resolve'> | null })[]
  flaws: Ev<'flaw'>[]
  commits: Ev<'commit'>[]
  meter: { tokensIn: number; tokensOut: number; costUsd: number; realMs: number; cacheRead: number | null; costOrchUsd: number | null }
  showScores: boolean
  done: boolean
}

/** Cubic ease-in-out. */
export const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2)
/** Gentle sine ease for cursor glides: near-constant speed, soft start and stop. */
export const glideEase = (p: number) => -(Math.cos(Math.PI * p) - 1) / 2
const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)

export function stateAt(run: Run, t: number): ReplayState {
  const sections: ReplayState['sections'] = {}
  const tasks: ReplayState['tasks'] = {}
  const flawMap = new Map<string, Ev<'flaw'>>()
  const comments = new Map<string, Ev<'comment'> & { resolved: Ev<'resolve'> | null }>()
  const cursorTrail = new Map<string, Ev<'cursor'>[]>()
  const messages: Ev<'say'>[] = []
  const commits: Ev<'commit'>[] = []
  const selections: ReplayState['selections'] = []
  let fonts = false
  let colors = false
  let fontsT: number | null = null
  let colorsT: number | null = null
  let vpPrev: Width = 'device'
  let vpCur: Ev<'viewport'> | null = null
  let camPrev: Ev<'camera'> | null = null
  let camCur: Ev<'camera'> | null = null
  let meterPrev: Ev<'meter'> | null = null
  let meterNext: Ev<'meter'> | null = null
  let showScores = false

  for (const e of run.events) {
    if (e.t > t) {
      if (e.type === 'meter' && !meterNext) meterNext = e
      continue
    }
    switch (e.type) {
      case 'section': {
        const progress = e.state === 'type' ? clamp01((t - e.t) / (e.ms ?? 1500)) : e.state === 'done' ? 1 : 0
        sections[e.section] = { state: e.state, progress, t0: e.t, ms: e.ms ?? 1500 }
        break
      }
      case 'task':
        tasks[e.task] = e.status
        break
      case 'style':
        if (e.layer === 'fonts') {
          fonts = true
          fontsT = e.t
        } else {
          colors = true
          colorsT = e.t
        }
        break
      case 'viewport':
        vpPrev = vpCur ? vpCur.width : e.width
        vpCur = e
        break
      case 'camera':
        camPrev = camCur
        camCur = e
        break
      case 'cursor': {
        const list = cursorTrail.get(e.agent) ?? []
        list.push(e)
        cursorTrail.set(e.agent, list)
        if (e.act === 'select' && t - e.t < SELECT_MS) {
          selections.push({ agent: e.agent, sel: e.to.sel, p: (t - e.t) / SELECT_MS })
        }
        break
      }
      case 'say':
        messages.push(e)
        break
      case 'comment':
        comments.set(e.id, { ...e, resolved: null })
        break
      case 'resolve': {
        const c = comments.get(e.id)
        if (c) c.resolved = e
        break
      }
      case 'flaw':
        if (e.on) flawMap.set(e.id, e)
        else flawMap.delete(e.id)
        break
      case 'commit':
        commits.push(e)
        break
      case 'meter':
        meterPrev = e
        break
      case 'scores':
        showScores = true
        break
    }
  }

  const cursors: CursorState[] = []
  for (const [agent, list] of cursorTrail) {
    const cur = list[list.length - 1]
    const prev = list.length > 1 ? list[list.length - 2] : null
    cursors.push({
      agent,
      from: prev ? prev.to : null,
      to: cur.to,
      since: t - cur.t,
      act: cur.act,
      active: t - cur.t < ACTIVE_MS,
    })
  }

  // cacheRead / costOrchUsd are null when the run does not record them (then they are not shown).
  type M = ReplayState['meter']
  const pick = (e: Ev<'meter'>): M => ({ tokensIn: e.tokensIn, tokensOut: e.tokensOut, costUsd: e.costUsd, realMs: e.realMs, cacheRead: e.cacheRead ?? null, costOrchUsd: e.costOrchUsd ?? null })
  let meter: M = { tokensIn: 0, tokensOut: 0, costUsd: 0, realMs: 0, cacheRead: null, costOrchUsd: null }
  if (meterPrev) {
    meter = pick(meterPrev)
    if (meterNext) {
      const k = clamp01((t - meterPrev.t) / (meterNext.t - meterPrev.t || 1))
      const a = pick(meterPrev)
      const b = pick(meterNext)
      const mix = (x: number | null, y: number | null) => (x === null || y === null ? x : x + (y - x) * k)
      meter = {
        tokensIn: a.tokensIn + (b.tokensIn - a.tokensIn) * k,
        tokensOut: a.tokensOut + (b.tokensOut - a.tokensOut) * k,
        costUsd: a.costUsd + (b.costUsd - a.costUsd) * k,
        realMs: a.realMs + (b.realMs - a.realMs) * k,
        cacheRead: mix(a.cacheRead, b.cacheRead),
        costOrchUsd: mix(a.costOrchUsd, b.costOrchUsd),
      }
    }
  }

  let phase = run.phases[0]?.label ?? ''
  for (const ph of run.phases) if (ph.t <= t) phase = ph.label
  let caption = run.captions?.[0]?.text ?? ''
  for (const c of run.captions ?? []) if (c.t <= t) caption = c.text

  return {
    t,
    phase,
    caption,
    sections,
    fonts,
    colors,
    fontsT,
    colorsT,
    viewport: {
      from: vpPrev,
      to: vpCur?.width ?? 'device',
      p: vpCur ? ease(clamp01((t - vpCur.t) / VIEWPORT_MS)) : 1,
    },
    camera: { from: camPrev, to: camCur, p: camCur ? ease(clamp01((t - camCur.t) / CAMERA_MS)) : 1 },
    cursors,
    selections,
    messages,
    tasks,
    comments: [...comments.values()],
    flaws: [...flawMap.values()],
    commits,
    meter,
    showScores,
    done: t >= run.durationMs,
  }
}

export const lerp = (a: number, b: number, p: number) => a + (b - a) * p

export function formatTokens(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
  return String(Math.round(n))
}

export function formatDuration(ms: number) {
  const s = Math.round(ms / 1000)
  const m = Math.floor(s / 60)
  return m ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`
}
