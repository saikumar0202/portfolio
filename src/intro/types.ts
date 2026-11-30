// Schema for src/intro/build-log.json — the single source of truth for the
// build replay. The animation code only ever reads this shape.
//
// The file is a list of chapters so later runs (for example "v2: Ask about
// Sai") can be appended without touching the v1 build.

export type BuildLog = {
  schemaVersion: 1
  chapters: Chapter[]
}

export type Provenance = {
  /** 'simulated' = placeholder data, 'recorded' = converted from a real agent run. */
  kind: 'simulated' | 'recorded'
  /** Shown as the badge on the replay, e.g. "Replay of a real agent run that rebuilt a sandbox copy of this page". */
  label: string
  /** The badge on narrow screens, e.g. "Real run, sandbox copy". */
  shortLabel?: string
  recordedAt?: string
  /** Short note shown in the details panel (what is real, what is compressed). */
  note?: string
}

export type Chapter = {
  id: string
  title: string
  provenance: Provenance
  agents: Agent[]
  sections: SectionDef[]
  briefs: BriefDef[]
  /** One run per brief. */
  runs: Run[]
  howBuilt: { title: string; intro: string; steps: { title: string; body: string }[] }
}

export type AgentRole = 'orchestrator' | 'builder' | 'style' | 'reviewer'

export type Agent = {
  id: string
  name: string
  role: AgentRole
  color: string
}

export type SectionDef = {
  key: string
  label: string
  /** CSS selector list inside the preview page that this section owns. */
  sel: string
  /** The builder agent that constructs it (defaults to the section key). */
  agent?: string
}

export type BriefDef = { id: string; label: string; summary: string }

export type TaskStatus = 'assigned' | 'building' | 'review' | 'rework' | 'done'

export type Task = { id: string; title: string; agent: string }

export type ScoreDef = { id: string; label: string; value: number; max: number; detail?: string }

export type Run = {
  brief: string
  /** Per-run provenance; overrides the chapter's (e.g. one brief recorded, another simulated). */
  provenance?: Provenance
  durationMs: number
  /** Real wall-clock length of the run this replay compresses. */
  realMs: number
  model?: string
  phases: { id: string; label: string; t: number }[]
  /**
   * Plain-English captions for non-engineers ("7 builder agents build the sections in
   * parallel"), shown in the strip from `t` until the next one. Written by the generators,
   * never by hand, and separate from the agents' own (recorded) messages, which stay as-is.
   */
  captions?: { t: number; text: string }[]
  tasks: Task[]
  scores: ScoreDef[]
  /** Where the end scores come from, e.g. { label: "Real site, measured 30 Nov 2026 (abc1234)" }:
   *  a measurement of the real site's code at that commit, not the agents' sandbox copy. */
  scoresSource?: { label: string; measuredAt: string; commit: string; note?: string }
  /** Caveat shown with the cost (what is measured, what is an estimate). */
  costNote?: string
  events: BuildEvent[]
}

/** A point inside the preview: a selector plus an optional anchor (0..1) in its box. */
export type Target = { sel: string; x?: number; y?: number }

export type SectionState = 'empty' | 'wire' | 'type' | 'done'

export type BuildEvent =
  | { t: number; type: 'cursor'; agent: string; to: Target; act?: 'move' | 'click' | 'select' | 'type' }
  | { t: number; type: 'say'; agent: string; to?: string; text: string; kind?: 'command' | 'chat' | 'review' | 'fix' }
  | { t: number; type: 'task'; task: string; status: TaskStatus }
  | { t: number; type: 'section'; section: string; state: SectionState; ms?: number }
  | { t: number; type: 'style'; layer: 'fonts' | 'colors' }
  /** 'device' = the visitor's own layout width, used for building and for the final handoff. */
  | { t: number; type: 'viewport'; width: number | 'device' }
  | { t: number; type: 'camera'; sel: string; zoom: 'page' | 'width' }
  | {
      t: number
      type: 'comment'
      id: string
      agent: string
      sel: string
      severity: 'high' | 'medium' | 'low'
      text: string
      viewport: number
    }
  | { t: number; type: 'resolve'; id: string; agent: string; text?: string }
  | { t: number; type: 'flaw'; id: string; css: string; on: boolean }
  | { t: number; type: 'commit'; sha: string; agent: string; message: string }
  /** Cumulative usage so far. tokensIn includes cache reads (cacheRead, mostly re-read context);
   *  costOrchUsd is the orchestrator's share of costUsd (an estimate), the rest is measured. */
  | { t: number; type: 'meter'; tokensIn: number; tokensOut: number; costUsd: number; realMs: number; cacheRead?: number; costOrchUsd?: number }
  | { t: number; type: 'scores' }
