import { useEffect, useMemo, useRef, useState } from 'react'
import logJson from './build-log.json'
import { Preview } from './Preview'
import { formatDuration, formatTokens, stateAt, type ReplayState } from './replay'
import type { Agent, BuildLog, Chapter, Run, TaskStatus } from './types'
import './intro.css'

const log = logJson as unknown as BuildLog
const CHAPTER_ID = 'v1-build'

const COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'assigned', label: 'Assigned' },
  { id: 'building', label: 'Building' },
  { id: 'review', label: 'Review' },
  { id: 'rework', label: 'Rework' },
  { id: 'done', label: 'Done' },
]

type Props = { onClose: () => void; reducedMotion: boolean }

export default function BuildIntro({ onClose, reducedMotion }: Props) {
  const chapter = log.chapters.find((c) => c.id === CHAPTER_ID) ?? log.chapters[0]
  const [brief, setBrief] = useState(chapter.briefs[0].id)
  const run = chapter.runs.find((r) => r.brief === brief) ?? chapter.runs[0]
  const [t, setT] = useState(reducedMotion ? run.durationMs : 0)
  const [playing, setPlaying] = useState(!reducedMotion)
  const [tab, setTab] = useState<'board' | 'chatter'>('board')
  const panelRef = useRef<HTMLElement>(null)
  const agents = useMemo(() => new Map(chapter.agents.map((a) => [a.id, a])), [chapter])

  const tRef = useRef(t)
  useEffect(() => {
    tRef.current = t
  }, [t])

  // Replay clock.
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const next = Math.min(run.durationMs, tRef.current + (now - last))
      last = now
      tRef.current = next
      setT(next)
      if (next >= run.durationMs) setPlaying(false)
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, run.durationMs])

  // Escape closes, but only when focus is inside the panel (the page stays usable).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && panelRef.current?.contains(document.activeElement)) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const state = stateAt(run, t)
  const simulated = chapter.provenance.kind === 'simulated'

  const chooseBrief = (id: string) => {
    if (id === brief) return
    setBrief(id)
    const next = chapter.runs.find((r) => r.brief === id) ?? run
    setT(reducedMotion ? next.durationMs : 0)
    setPlaying(!reducedMotion)
  }

  const seek = (ms: number) => {
    setPlaying(false)
    setT(Math.max(0, Math.min(run.durationMs, ms)))
  }

  const togglePlay = () => {
    if (t >= run.durationMs) setT(0)
    setPlaying((p) => !p || t >= run.durationMs)
  }

  return (
    <aside ref={panelRef} className="bi" aria-label="Build replay: watch this page build itself">
      <header className="bi-head">
        <div className="bi-head__title">
          <span className="bi-phase">{state.done ? 'Built' : state.phase}</span>
          <span className={`bi-badge ${simulated ? 'is-sim' : ''}`} title={chapter.provenance.note}>
            {chapter.provenance.label}
          </span>
        </div>
        <div className="bi-brief" role="group" aria-label="Brief">
          {chapter.briefs.map((b) => (
            <button key={b.id} type="button" aria-pressed={brief === b.id} title={b.summary} onClick={() => chooseBrief(b.id)}>
              {b.label}
            </button>
          ))}
        </div>
        <button type="button" className="bi-skip" onClick={onClose}>
          {state.done ? 'Close' : 'Skip'} <span aria-hidden="true">✕</span>
        </button>
      </header>

      <Preview chapter={chapter} state={state} agents={agents} />

      <div className="bi-body">
        {state.showScores && <Scores run={run} simulated={simulated} />}
        {state.done && <p className="bi-done">Built. The page behind this panel is the finished, working portfolio.</p>}

        <div className="bi-tabs" role="tablist" aria-label="Build views">
          <button type="button" role="tab" aria-selected={tab === 'board'} onClick={() => setTab('board')}>Task board</button>
          <button type="button" role="tab" aria-selected={tab === 'chatter'} onClick={() => setTab('chatter')}>Agent chatter</button>
        </div>
        <div className="bi-split">
          <Board run={run} state={state} agents={agents} hidden={tab !== 'board'} />
          <Chatter state={state} agents={agents} hidden={tab !== 'chatter'} />
        </div>

        <details className="bi-more">
          <summary>Details: tokens, cost, commits, timeline</summary>
          <Details chapter={chapter} run={run} state={state} simulated={simulated} playing={playing} togglePlay={togglePlay} seek={seek} />
        </details>

        <details className="bi-more">
          <summary>{chapter.howBuilt.title}</summary>
          <div className="bi-how">
            <p>{chapter.howBuilt.intro}</p>
            <ol>
              {chapter.howBuilt.steps.map((s) => (
                <li key={s.title}><strong>{s.title}.</strong> {s.body}</li>
              ))}
            </ol>
          </div>
        </details>
      </div>

      <p className="bi-sr" aria-live="polite">{state.done ? `Build complete. ${run.scores.map((s) => `${s.label} ${s.value}`).join(', ')}.` : ''}</p>
    </aside>
  )
}

function Board({ run, state, agents, hidden }: { run: Run; state: ReplayState; agents: Map<string, Agent>; hidden: boolean }) {
  return (
    <div className={`bi-board ${hidden ? 'is-tab-hidden' : ''}`} role="tabpanel" aria-label="Task board">
      {COLUMNS.map((col) => {
        const items = run.tasks.filter((task) => state.tasks[task.id] === col.id)
        return (
          <div key={col.id} className={`bi-col bi-col--${col.id}`}>
            <p className="bi-col__head">{col.label} <span>{items.length}</span></p>
            <ul>
              {items.map((task) => (
                <li key={task.id} style={{ ['--c' as string]: agents.get(task.agent)?.color }}>{task.title}</li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

function Chatter({ state, agents, hidden }: { state: ReplayState; agents: Map<string, Agent>; hidden: boolean }) {
  const listRef = useRef<HTMLOListElement>(null)
  const count = state.messages.length
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count])
  return (
    <ol ref={listRef} className={`bi-chat ${hidden ? 'is-tab-hidden' : ''}`} role="tabpanel" aria-label="Agent chatter">
      {state.messages.map((m, i) => {
        const from = agents.get(m.agent)
        const to = m.to && m.to !== 'all' ? agents.get(m.to) : null
        return (
          <li key={i} className={`bi-msg bi-msg--${m.kind ?? 'chat'}`}>
            <span className="bi-msg__who" style={{ color: from?.color }}>{from?.name}</span>
            {to && <span className="bi-msg__to"> → {to.name}</span>}
            <span className="bi-msg__text">{m.text}</span>
          </li>
        )
      })}
    </ol>
  )
}

function Scores({ run, simulated }: { run: Run; simulated: boolean }) {
  return (
    <div className="bi-scores" aria-label="Review scores">
      {run.scores.map((s) => (
        <div key={s.id} className="bi-score">
          <span className="bi-score__value">{s.value}</span>
          <span className="bi-score__label">{s.label}</span>
        </div>
      ))}
      {simulated && <span className="bi-sim">Simulated</span>}
    </div>
  )
}

type DetailsProps = {
  chapter: Chapter
  run: Run
  state: ReplayState
  simulated: boolean
  playing: boolean
  togglePlay: () => void
  seek: (ms: number) => void
}

function Details({ chapter, run, state, simulated, playing, togglePlay, seek }: DetailsProps) {
  const m = state.meter
  return (
    <div className="bi-details">
      <div className="bi-meter">
        <div><span>Tokens in</span><b>{formatTokens(m.tokensIn)}</b></div>
        <div><span>Tokens out</span><b>{formatTokens(m.tokensOut)}</b></div>
        <div><span>Cost</span><b>${m.costUsd.toFixed(2)}</b></div>
        <div><span>Real time</span><b>{formatDuration(m.realMs)}</b></div>
        {simulated && <span className="bi-sim">Simulated</span>}
      </div>
      <p className="bi-note">
        {formatDuration(run.realMs)} of real work replayed in {formatDuration(run.durationMs)}.
        {chapter.provenance.note ? ` ${chapter.provenance.note}` : ''}
      </p>

      <div className="bi-scrub">
        <button type="button" onClick={togglePlay}>
          {playing ? 'Pause' : state.done ? 'Replay' : 'Play'}
        </button>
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

      <p className="bi-sub">Commits {simulated && <span className="bi-sim">Simulated</span>}</p>
      <ol className="bi-commits">
        {[...state.commits].reverse().map((c) => (
          <li key={c.sha}><code>{c.sha}</code> {c.message}</li>
        ))}
        {!state.commits.length && <li className="bi-empty">Nothing shipped yet.</li>}
      </ol>
    </div>
  )
}
