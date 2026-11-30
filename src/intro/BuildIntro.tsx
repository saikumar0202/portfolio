import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import logJson from './build-log.json'
import { IntroTop } from './IntroHeader'
import { Preview } from './Preview'
import { formatDuration, formatTokens, stateAt, type ReplayState } from './replay'
import type { Agent, BuildLog, Provenance, Run, TaskStatus } from './types'
import './intro.css'

const log = logJson as unknown as BuildLog
const CHAPTER_ID = 'v1-build'
const HANDOFF_MS = 1000
const READY_TIMEOUT_MS = 1500

const STATUS: Record<TaskStatus, { glyph: string; label: string }> = {
  assigned: { glyph: '○', label: 'Assigned' },
  building: { glyph: '◐', label: 'Building' },
  review: { glyph: '◎', label: 'Review' },
  rework: { glyph: '↺', label: 'Rework' },
  done: { glyph: '✓', label: 'Done' },
}

type Props = { onClose: () => void; reducedMotion: boolean }
type Pop = 'details' | 'how' | null

export default function BuildIntro({ onClose, reducedMotion }: Props) {
  const chapter = log.chapters.find((c) => c.id === CHAPTER_ID) ?? log.chapters[0]
  // The intro shows the real recorded run (the converter writes only that one).
  const run = chapter.runs.find((r) => (r.provenance ?? chapter.provenance).kind === 'recorded') ?? chapter.runs[0]
  const [t, setT] = useState(reducedMotion ? run.durationMs : 0)
  const [playing, setPlaying] = useState(false)
  const [pop, setPop] = useState<Pop>(null)
  const [handoff, setHandoff] = useState(0)
  const [deviceWidth, setDeviceWidth] = useState(() => document.documentElement.clientWidth)
  const rootRef = useRef<HTMLDivElement>(null)
  const skipRef = useRef<HTMLButtonElement>(null)
  const tRef = useRef(t)
  const agents = useMemo(() => new Map(chapter.agents.map((a) => [a.id, a])), [chapter])

  // While the overlay covers the page: page is inert (no hidden focus targets) and
  // sits at the top, so the final frame of the preview matches it exactly.
  // Skip gets focus first, so Enter skips straight to the portfolio.
  useEffect(() => {
    const page = document.querySelector<HTMLElement>('.page')
    if (page) page.inert = true
    if (window.scrollY) window.scrollTo({ top: 0, behavior: 'instant' })
    skipRef.current?.focus({ preventScroll: true })
    return () => {
      if (page) page.inert = false
    }
  }, [])

  useEffect(() => {
    const onResize = () => setDeviceWidth(document.documentElement.clientWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Esc skips from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      if (pop) setPop(null)
      else onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, pop])

  // The overlay covers the page: wheel / touch must not scroll the page behind it.
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const block = (e: Event) => {
      if (!(e.target as HTMLElement).closest('.bi-pop')) e.preventDefault()
    }
    el.addEventListener('wheel', block, { passive: false })
    el.addEventListener('touchmove', block, { passive: false })
    return () => {
      el.removeEventListener('wheel', block)
      el.removeEventListener('touchmove', block)
    }
  }, [])

  // Start once the preview has rendered (or after a short timeout), never under reduced motion.
  const started = useRef(false)
  const onReady = useCallback(() => {
    if (started.current || reducedMotion) return
    started.current = true
    setPlaying(true)
  }, [reducedMotion])
  useEffect(() => {
    const id = setTimeout(onReady, READY_TIMEOUT_MS)
    return () => clearTimeout(id)
  }, [onReady])

  // Replay clock.
  const [finished, setFinished] = useState(false)
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const next = Math.min(run.durationMs, tRef.current + (now - last))
      last = now
      tRef.current = next
      setT(next)
      if (next >= run.durationMs) {
        setPlaying(false)
        setFinished(true)
      } else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, run.durationMs])

  // Played to the end: grow the preview to full screen, then hand over to the real page.
  useEffect(() => {
    if (!finished || pop || reducedMotion) return
    let raf = 0
    let painted = false
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / HANDOFF_MS)
      setHandoff(p)
      // Paint one frame at exactly full size before the overlay goes.
      if (p < 1 || !painted) {
        painted = p >= 1
        raf = requestAnimationFrame(tick)
      } else onClose()
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [finished, pop, reducedMotion, onClose])

  const state = stateAt(run, t)
  const provenance = run.provenance ?? chapter.provenance
  // Only placeholder data from the dev generator is 'simulated'; it stays labelled if ever loaded.
  const simulated = provenance.kind === 'simulated'

  // Replay time lives in the rAF loop (tRef); only explicit seeks write it from here.
  const seek = (ms: number) => {
    const next = Math.max(0, Math.min(run.durationMs, ms))
    setPlaying(false)
    setFinished(false)
    tRef.current = next
    setT(next)
  }

  const togglePlay = () => {
    if (t >= run.durationMs) {
      setT(0)
      tRef.current = 0
    }
    setFinished(false)
    setPlaying((p) => !p || t >= run.durationMs)
  }

  const last = state.messages[state.messages.length - 1]

  return (
    <div
      ref={rootRef}
      className={`bi ${handoff > 0 ? 'is-handoff' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Intro: watch AI agents rebuild this page in a sandbox"
      style={{ ['--chrome' as string]: String(1 - Math.min(1, handoff * 2.5)) }}
    >
      <IntroTop onSkip={onClose} skipRef={skipRef} done={state.done} />

      <Preview chapter={chapter} run={run} state={state} agents={agents} deviceWidth={deviceWidth} handoff={handoff} onReady={onReady} />

      <footer className="bi-strip">
        <ul className="bi-chips" aria-label="Tasks">
          {run.tasks.map((task) => {
            const st = state.tasks[task.id]
            return (
              <li key={task.id} className={`bi-chip ${st ? `is-${st}` : 'is-none'}`} style={{ ['--c' as string]: agents.get(task.agent)?.color }} aria-label={`${task.title}: ${st ? STATUS[st].label : 'not started'}`}>
                <span className="bi-chip__glyph" aria-hidden="true">{st ? STATUS[st].glyph : '·'}</span>
                {task.title}
              </li>
            )
          })}
        </ul>
        <p className="bi-now">
          <span className="bi-phase">{state.done ? 'Built' : state.phase}</span>
          <span className="bi-now__text">{state.caption}</span>
        </p>
        {/* Always visible, every width: what this is and how much it is sped up. */}
        <p className="bi-prov">
          <span className={`bi-badge ${simulated ? 'is-sim' : ''}`} title={provenance.note}>
            <span className="bi-badge__long">{provenance.label}</span>
            <span className="bi-badge__short">{provenance.shortLabel ?? (simulated ? 'Simulated' : 'Real run')}</span>
          </span>
          <span className="bi-prov__time">
            {formatDuration(run.realMs)} of real work shown in {formatDuration(run.durationMs)}
          </span>
        </p>
        <div className="bi-line">
          {state.showScores ? (
            <Scores run={run} simulated={simulated} />
          ) : last ? (
            <ChatLine key={state.messages.length} msg={last} agents={agents} />
          ) : null}
        </div>
        <div className="bi-tools">
          <button type="button" aria-expanded={pop === 'details'} onClick={() => setPop(pop === 'details' ? null : 'details')}>Details</button>
          <button type="button" aria-expanded={pop === 'how'} onClick={() => setPop(pop === 'how' ? null : 'how')}>How I built this</button>
        </div>
        {pop && (
          <div className="bi-pop" role="region" aria-label={pop === 'details' ? 'Build details' : chapter.howBuilt.title}>
            <button type="button" className="bi-pop__close" onClick={() => setPop(null)} aria-label="Close panel">✕</button>
            {pop === 'details' ? (
              <Details provenance={provenance} run={run} state={state} simulated={simulated} playing={playing} togglePlay={togglePlay} seek={seek} />
            ) : (
              <div className="bi-how">
                <h2>{chapter.howBuilt.title}</h2>
                <p>{chapter.howBuilt.intro}</p>
                <ol>
                  {chapter.howBuilt.steps.map((s) => (
                    <li key={s.title}><strong>{s.title}.</strong> {s.body}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </footer>

      <p className="bi-sr" aria-live="polite">
        {state.done ? `Build complete. ${run.scores.map((s) => `${s.label} ${s.value}${s.max !== 100 ? ` of ${s.max}` : ''}`).join(', ')}.` : `${state.phase} phase`}
      </p>
    </div>
  )
}

function ChatLine({ msg, agents }: { msg: ReplayState['messages'][number]; agents: Map<string, Agent> }) {
  const from = agents.get(msg.agent)
  const to = msg.to && msg.to !== 'all' ? agents.get(msg.to) : null
  return (
    <p className={`bi-msg bi-msg--${msg.kind ?? 'chat'}`}>
      <span className="bi-msg__who" style={{ color: from?.color }}>{from?.name}</span>
      {to && <span className="bi-msg__to"> → {to.name}</span>}
      <span className="bi-msg__sep">: </span>
      <span className="bi-msg__text">{msg.text}</span>
    </p>
  )
}

function Scores({ run, simulated }: { run: Run; simulated: boolean }) {
  return (
    <div className="bi-scores" aria-label={run.scoresSource ? `Scores: ${run.scoresSource.label}` : 'Scores'}>
      {run.scoresSource && <span className="bi-scores__src">{run.scoresSource.label}:</span>}
      {run.scores.map((s) => (
        <span key={s.id} className="bi-score" title={s.detail}>
          <b>{s.value}{s.max !== 100 ? `/${s.max}` : ''}</b> {s.label}
        </span>
      ))}
      {simulated && <span className="bi-sim">Simulated</span>}
    </div>
  )
}

type DetailsProps = {
  provenance: Provenance
  run: Run
  state: ReplayState
  simulated: boolean
  playing: boolean
  togglePlay: () => void
  seek: (ms: number) => void
}

function Details({ provenance, run, state, simulated, playing, togglePlay, seek }: DetailsProps) {
  const m = state.meter
  const orch = m.costOrchUsd
  return (
    <div className="bi-details">
      <h2>Build details {simulated && <span className="bi-sim">Simulated</span>}</h2>
      <h3 id="bi-meter-title">So far in this run, at this point of the replay</h3>
      <div className="bi-meter" role="group" aria-labelledby="bi-meter-title">
        {m.cacheRead !== null ? (
          <>
            <div><span>New input tokens so far</span><b>{formatTokens(m.tokensIn - m.cacheRead)}</b></div>
            <div><span>Cache reads so far (re-read context)</span><b>{formatTokens(m.cacheRead)}</b></div>
          </>
        ) : (
          <div><span>Tokens in so far</span><b>{formatTokens(m.tokensIn)}</b></div>
        )}
        <div><span>Tokens out so far</span><b>{formatTokens(m.tokensOut)}</b></div>
        <div><span>Real time elapsed so far</span><b>{formatDuration(m.realMs)}</b></div>
        {orch !== null ? (
          <div className="bi-meter__wide">
            <span>Cost so far, at list prices</span>
            <b>${(m.costUsd - orch).toFixed(2)} measured <small>(sub-agents)</small> + ~${orch.toFixed(2)} <small>orchestrator share (estimate)</small></b>
          </div>
        ) : (
          <div><span>Cost so far</span><b>${m.costUsd.toFixed(2)}</b></div>
        )}
      </div>
      {run.costNote && <p className="bi-note">{run.costNote}</p>}
      <p className="bi-note">
        Whole run: {formatDuration(run.realMs)} of real agent work, replayed here in {formatDuration(run.durationMs)}.
        {provenance.note ? ` ${provenance.note}` : ''}
      </p>

      <div className="bi-scrub">
        <button type="button" onClick={togglePlay}>{playing ? 'Pause' : state.done ? 'Replay' : 'Play'}</button>
        <input
          type="range"
          min={0}
          max={run.durationMs}
          step={50}
          value={Math.round(state.t)}
          aria-label="Replay position"
          aria-valuetext={`${state.phase}, ${(state.t / 1000).toFixed(1)} seconds`}
          onChange={(e) => seek(Number(e.target.value))}
        />
      </div>
      <div className="bi-phases">
        {run.phases.map((p) => (
          <button key={p.id} type="button" className={state.phase === p.label ? 'is-current' : ''} onClick={() => seek(p.t + 1)}>
            {p.label}
          </button>
        ))}
      </div>

      <p className="bi-legend">
        {Object.values(STATUS).map((s) => (
          <span key={s.label}><span aria-hidden="true">{s.glyph}</span> {s.label}</span>
        ))}
      </p>

      <h3>Scores{run.scoresSource ? `: ${run.scoresSource.label}` : ''}</h3>
      {run.scoresSource?.note && <p className="bi-note">{run.scoresSource.note}</p>}
      <ul className="bi-score-list">
        {run.scores.map((s) => (
          <li key={s.id}><b>{s.label} {s.value}{s.max !== 100 ? `/${s.max}` : ''}</b>{s.detail ? ` — ${s.detail}` : ''}</li>
        ))}
      </ul>
      {run.model && <p className="bi-note">Models: {run.model}</p>}

      <h3>Commits</h3>
      <ol className="bi-commits">
        {[...state.commits].reverse().map((c) => (
          <li key={c.sha}><code>{c.sha}</code> {c.message}</li>
        ))}
        {!state.commits.length && <li className="bi-empty">No commits yet</li>}
      </ol>
    </div>
  )
}
