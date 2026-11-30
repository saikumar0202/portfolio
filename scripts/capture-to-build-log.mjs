#!/usr/bin/env node
// Converts the REAL recorded agent run (recordings/v1-minimal/) into src/intro/build-log.json.
// The log holds only this run: the intro shows nothing simulated.
// Run: node scripts/capture-to-build-log.mjs
//
// Inputs (all written during the run, see README "Re-recording the build"):
//   events.jsonl        wall-clock event log (plan commands, tasks, says, comments, fixes, resolves, commits)
//   usage/*.jsonl       per-agent API usage rows copied from the Claude Code transcripts
//   usage/summary.json  per-agent totals, the price table and its source
//   audits/scores.json  final scores of the real shipped page (Lighthouse, axe, headers checklist)
//   replay-map.json     where each finding is pinned on the real page (the sandbox's selectors differ)
//
// Real timings are mapped onto a fixed calm choreography (shared with the dev generator: camera stops,
// build windows, ~19.2 s, every rule in checkMotion). The mapping is piecewise linear between real
// anchors (run start, first build, last build commit, review start, ..., run end), so the ORDER of
// everything shown is the real order; durations are compressed, never invented. Says that do not fit
// the one-line chatter (>= 900 ms apart) are dropped and listed in the provenance note.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { formatLog } from './lib/format-log.mjs'
import { agents, sections, briefs, captionsFor, checkMotion, DURATION, SAY_GAP } from './lib/placeholder.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const CAP = join(ROOT, 'recordings/v1-minimal')
const OUT = join(ROOT, 'src/intro/build-log.json')

const read = (f) => JSON.parse(readFileSync(join(CAP, f), 'utf8'))
const events = readFileSync(join(CAP, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const usage = read('usage/summary.json')
const scoresIn = read('audits/scores.json')
const pins = read('replay-map.json')
const ms = (ts) => Date.parse(ts)

// ---------- Real anchors ----------
const T0 = ms(events.find((e) => e.type === 'run' && e.status === 'start').ts)
const TEND = ms(events.findLast((e) => e.type === 'run' && e.status === 'end').ts)
const builders = sections.map((s) => s.agent)
const pieces = [...builders, 'style']
const firstBuild = ms(events.find((e) => e.type === 'task' && e.status === 'building' && pieces.includes(e.agent)).ts)
// First commit per build piece (later commits by the same agent are rework).
const buildCommit = new Map()
for (const e of events) if (e.type === 'commit' && pieces.includes(e.agent) && !buildCommit.has(e.agent)) buildCommit.set(e.agent, e)
for (const p of pieces) if (!buildCommit.has(p)) throw new Error(`no build commit for ${p}`)
const lastBuildCommit = Math.max(...[...buildCommit.values()].map((e) => ms(e.ts)))
const reviewCmd = events.find((e) => e.type === 'say' && e.agent === 'orch' && e.text.startsWith('/review'))
const comments = events.filter((e) => e.type === 'comment')
const fixCommits = events.filter((e) => e.type === 'commit' && pieces.includes(e.agent) && buildCommit.get(e.agent) !== e)
const resolves = events.filter((e) => e.type === 'resolve')
const shipCommit = events.findLast((e) => e.type === 'commit' && e.agent === 'orch')

// ---------- Choreography (replay ms) — the fixed camera stops ----------
const B = 1400 // build starts; stop 1
const C = 5300 // stop 2
const S = 8700 // assemble: style sweep
const R = 9800 // review @1280
const V768 = 12100
const V375 = 14400
const H = 16900 // device width, fixes land, re-check, ship

// Piecewise-linear real -> replay map. Anchors are added in real order and replay order.
const anchors = [[T0, 0], [firstBuild, B], [lastBuildCommit, S], [ms(reviewCmd.ts), R]]
const addAnchor = (real, t) => {
  const [pr, pt] = anchors[anchors.length - 1]
  if (real > pr && t > pt) anchors.push([real, t])
}
const toReal = (t) => {
  for (let i = 1; i < anchors.length; i++) {
    const [r0, t0] = anchors[i - 1]
    const [r1, t1] = anchors[i]
    if (t <= t1) return r0 + ((t - t0) / (t1 - t0)) * (r1 - r0)
  }
  return anchors[anchors.length - 1][0]
}

const out = []
const push = (t, type, o) => out.push({ t: Math.round(t), type, ...o })
const cursor = (t, agent, sel, act = 'move', x = 0.5, y = 0.5) => push(t, 'cursor', { agent, to: { sel, x, y }, act })
const task = (t, id, status) => push(t, 'task', { task: id, status })
const section = (t, key, state, len) => push(t, 'section', { section: key, state, ...(len ? { ms: len } : {}) })
const secSel = (key) => sections.find((s) => s.key === key).sel.split(',')[0].trim()
const taskOf = (agent) => (agent === 'style' ? 'style-tokens' : `build-${agent}`)
const commitEv = (t, e) => push(t, 'commit', { sha: e.sha, agent: e.agent, message: e.message })

// ---------- Plan ----------
const planSays = events.filter((e) => e.type === 'say' && e.agent === 'orch' && ms(e.ts) < firstBuild)
push(0, 'viewport', { width: 'device' })
push(0, 'camera', { sel: '#top', zoom: 'page' })
for (const s of sections) section(0, s.key, 'empty')
cursor(150, 'orch', '#top', 'move', 0.5, 0.3)
const assigned = events.filter((e) => e.type === 'task' && e.status === 'assigned' && pieces.includes(e.assignee))
assigned.forEach((e, i) => task(300 + i * 80, e.task, 'assigned'))
const scaffold = events.find((e) => e.type === 'commit' && e.agent === 'orch')
if (scaffold && ms(scaffold.ts) <= firstBuild) commitEv(900, scaffold)

// ---------- Build: two camera stops, sections constructed in REAL finish order ----------
// Each stop shows the two on-camera builders whose real commits are closest together; the stop
// whose sections finished first goes first. Off-camera pieces (and style's token commit, which
// really landed during the build) are committed between them in real order.
const stopDefs = [
  { cam: '#top', secs: ['hero', 'nav'] },
  { cam: '#about', secs: ['about', 'experience'] },
].sort((a, b) => Math.max(...a.secs.map((k) => ms(buildCommit.get(k).ts))) - Math.max(...b.secs.map((k) => ms(buildCommit.get(k).ts))))
const order = [...buildCommit.values()].sort((a, b) => ms(a.ts) - ms(b.ts) || a.agent.localeCompare(b.agent)).map((e) => e.agent)
const lastOfStop1 = Math.max(...stopDefs[0].secs.map((k) => order.indexOf(k)))
// An off-camera piece finishing just after stop 1 joins stop 1 if it is closer in real time to it.
let split = lastOfStop1 + 1
while (split < order.length && !stopDefs[1].secs.includes(order[split])) {
  const tReal = ms(buildCommit.get(order[split]).ts)
  const prevReal = ms(buildCommit.get(order[split - 1]).ts)
  const nextOn = order.slice(split).find((k) => stopDefs[1].secs.includes(k))
  if (tReal - prevReal < ms(buildCommit.get(nextOn).ts) - tReal) split++
  else break
}
const ranges = [
  { cam: stopDefs[0].cam, at: B, from: 4000, to: 5150, items: order.slice(0, split), secs: stopDefs[0].secs },
  { cam: stopDefs[1].cam, at: C, from: 8000, to: 8650, items: order.slice(split), secs: stopDefs[1].secs },
]
const commitT = new Map()
for (const r of ranges) {
  push(r.at, 'camera', { sel: r.cam, zoom: 'width' })
  const n = r.items.length
  r.items.forEach((k, i) => commitT.set(k, n === 1 ? r.to : r.from + ((r.to - r.from) * i) / (n - 1)))
  r.secs
    .slice()
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
    .forEach((k, i) => {
      const entry = r.at + 100 + i * 150
      const t0 = entry + 1000
      cursor(entry, k, secSel(k), 'move', 0.08, 0.2)
      section(t0, k, 'type', commitT.get(k) - t0)
    })
}
const buildStarts = events.filter((e) => e.type === 'task' && e.status === 'building' && pieces.includes(e.agent) && ms(e.ts) < lastBuildCommit)
buildStarts.forEach((e, i) => task(B + i * 60, e.task, 'building'))
for (const k of order) {
  const t = commitT.get(k)
  if (k !== 'style') {
    section(t, k, 'done')
  }
  task(t, taskOf(k), 'review')
  commitEv(t + 20, buildCommit.get(k))
}

// ---------- Says: real order, >= 900 ms apart, dropped if they don't fit ----------
const dropped = []
function placeSays(list, from, to) {
  // Spread evenly over [from, to] in real order; if that breaks the gap, drop the lowest-priority one and retry.
  let l = list.slice()
  for (;;) {
    const gap = l.length > 1 ? (to - from) / (l.length - 1) : 0
    if (l.length <= 1 || gap >= SAY_GAP) return l.map((e, i) => [l.length === 1 ? from : from + gap * i, e])
    const worst = l.reduce((w, e) => ((e.prio ?? 1) < (w.prio ?? 1) ? e : w), l[l.length - 1])
    dropped.push(worst)
    l = l.filter((e) => e !== worst)
  }
}
const sayEv = (t, e) => push(t, 'say', { agent: e.agent, ...(e.to ? { to: e.to } : {}), text: e.text, kind: e.kind ?? 'chat' })
planSays.slice(0, 1).forEach((e) => sayEv(100, e))
for (const e of planSays.slice(1)) dropped.push(e)
const buildSays = events
  .filter((e) => e.type === 'say' && ms(e.ts) >= firstBuild && ms(e.ts) < ms(reviewCmd.ts))
  .map((e) => ({ ...e, prio: e.agent === 'orch' ? 0 : 1 }))
for (const [t, e] of placeSays(buildSays, 2700, R - SAY_GAP)) sayEv(t, e)

// ---------- Assemble: the style sweep (tokens were committed during the build) ----------
cursor(S, 'style', '#top .hero__intro', 'select', 0.2, 0.5)
push(S + 300, 'style', { layer: 'fonts' })
push(S + 900, 'style', { layer: 'colors' })

// ---------- Review: 1280 -> 768 -> 375, then fixes, re-check and ship at device width ----------
// Everything after the review command is scheduled in REAL order at the earliest calm time:
// comments wait for their width's stop, says stay >= 900 ms apart, fixes and resolves follow.
// Events logged in one burst by one agent (< 2 s apart) count as simultaneous and are shown
// at the stop of their width. If the schedule runs past the end, the lowest-priority say is
// dropped (it stays in the capture) and the schedule is rebuilt.
sayEv(R, reviewCmd)
push(R, 'viewport', { width: 1280 })
push(R, 'camera', { sel: '#top', zoom: 'width' })
push(V768, 'viewport', { width: 768 })
push(V375, 'viewport', { width: 375 })
push(H, 'viewport', { width: 'device' })
const pinOf = (id) => {
  const p = pins.comments[id]
  if (!p) throw new Error(`replay-map.json has no pin for ${id}`)
  return p
}
const reviewers0 = ['perf', 'a11y', 'sec']
const settle = { 1280: R + 1000, 768: V768 + 900, 375: V375 + 900 }
const until = { 1280: V768 - 150, 768: V375 - 150, 375: H + 2000 }
// Burst id: consecutive comments by one agent less than 2 s apart share the first one's time.
const burstStart = new Map()
for (const c of comments) {
  const prev = comments.filter((p) => p.agent === c.agent && ms(p.ts) <= ms(c.ts) && p !== c).at(-1)
  burstStart.set(c, prev && ms(c.ts) - ms(prev.ts) < 2000 ? burstStart.get(prev) : ms(c.ts))
}
const reviewItems = events
  .filter((e) => ms(e.ts) > ms(reviewCmd.ts) && (['comment', 'say', 'resolve'].includes(e.type) || fixCommits.includes(e)))
  .map((e) => {
    // A burst of comments sorts at its first comment's time, widest viewport first.
    return { ...e, key: [e.type === 'comment' ? burstStart.get(e) : ms(e.ts), e.type === 'comment' ? -e.viewport : 0, ms(e.ts)] }
  })
  .sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2])
  .map((e, i, all) => ({
    ...e,
    // Drop order: orchestrator chatter first, then reviewer lines that closed the fewest findings.
    // A reviewer's first line (its round-1 verdict) is kept over its re-check line.
    prio:
      e.type !== 'say' ? 99
      : e.agent === 'orch' ? 1
      : e.kind === 'fix' ? 3
      : e.kind === 'review'
        ? 2 + resolves.filter((r) => r.agent === e.agent && ms(r.ts) <= ms(e.ts)).length + (all.find((x) => x.type === 'say' && x.agent === e.agent) === e ? 2 : 0)
        : 2,
    idx: i,
  }))
const END = DURATION - 1300 // scores must stay on screen > 1 s before the handoff
// A cursor glide (1 s) must not overlap a viewport move (800 ms): the target shifts under it and the
// cursor visibly reverses. Returns the earliest event time >= `at` whose lead-in glide is clear.
const MOVES = [R, V768, V375, H]
const clearOfMoves = (at, lead) => {
  for (let i = 0; i < 10; i++) {
    const g = at - lead
    const hit = MOVES.find((m) => g < m + 800 && g + 1000 > m)
    if (!hit) return at
    at = hit + 800 + lead
  }
  return at
}
function schedule(items) {
  let t = R + 100
  let lastSay = R
  const placed = []
  const pinAt = new Map(reviewers0.map((r) => [r, null]))
  const ownerPin = new Map()
  for (const e of items) {
    let at = t + (e.type === 'resolve' ? 150 : 100)
    if (e.type === 'comment') {
      at = Math.max(at, settle[e.viewport])
      const prev = pinAt.get(e.agent)
      if (prev && prev !== pinOf(e.id)) at = clearOfMoves(at, 1050)
      pinAt.set(e.agent, pinOf(e.id))
    }
    if (e.type === 'commit') {
      const fixed = events.find((f) => f.type === 'fix' && f.agent === e.agent)
      const sel = fixed ? pinOf(fixed.comment) : secSel(e.agent)
      if (ownerPin.get(e.agent) !== sel) at = clearOfMoves(at, 1100)
      ownerPin.set(e.agent, sel)
    }
    if (e.type === 'say') at = Math.max(at, lastSay + SAY_GAP)
    if (e.type === 'commit') at = Math.max(at, placed.findLast((p) => p.e.type === 'say' && p.e.agent === e.agent)?.t + 50 || at)
    if (e.type === 'comment' && at > until[e.viewport]) return null
    if (e.type === 'say') lastSay = at
    placed.push({ t: at, e })
    t = at
  }
  return t + 500 <= END ? placed : null
}
let live = reviewItems
let plan = schedule(live)
while (!plan) {
  const says = live.filter((e) => e.type === 'say')
  if (!says.length) throw new Error('review schedule does not fit even without says')
  const worst = says.reduce((w, e) => (e.prio < w.prio || (e.prio === w.prio && e.idx > w.idx) ? e : w))
  dropped.push(worst)
  live = live.filter((e) => e !== worst)
  plan = schedule(live)
}
// Cursors: reviewers enter once, straight to their first pin; later pins and fixes glide >= 1 s apart.
const lastGlide = new Map()
const glide = (t, agent, sel, act, x, y) => {
  const prev = lastGlide.get(agent)
  if (prev && prev.sel === sel) return
  const at = Math.round(prev ? Math.max(t, prev.t + 1000) : t)
  cursor(at, agent, sel, act, x, y)
  lastGlide.set(agent, { t: at, sel })
}
lastGlide.set('style', { t: S, sel: '#top .hero__intro' })
for (const k of ranges.flatMap((r) => r.secs)) lastGlide.set(k, { t: 0, sel: secSel(k) })
const reviewers = ['perf', 'a11y', 'sec']
reviewers.forEach((r, i) => {
  const first = plan.find((p) => p.e.type === 'comment' && p.e.agent === r)
  glide(R + 100 + i * 150, r, first ? pinOf(first.e.id) : pins.idle[r], 'move', 0.7, 0.3)
})
const fixT = new Map()
for (const { t, e } of plan) {
  if (e.type === 'comment') {
    glide(t - 1050, e.agent, pinOf(e.id), 'select', 0.7, 0.3)
    push(t, 'comment', { id: e.id, agent: e.agent, sel: pinOf(e.id), severity: e.severity, text: e.text, viewport: e.viewport })
    task(t + 80, taskOf(e.section), 'rework')
  } else if (e.type === 'say') sayEv(t, e)
  else if (e.type === 'commit') {
    const fixed = events.filter((f) => f.type === 'fix' && f.agent === e.agent).map((f) => f.comment)
    glide(t - 1100, e.agent, fixed.length ? pinOf(fixed[0]) : secSel(e.agent), 'type', 0.25, 0.5)
    task(t, taskOf(e.agent), 'review')
    commitEv(t + 20, e)
    fixT.set(e, t)
  } else if (e.type === 'resolve') push(t, 'resolve', { id: e.comment, agent: e.agent, ...(e.text ? { text: e.text } : {}) })
  addAnchor(ms(e.ts), t)
}
const lastT = plan.length ? plan[plan.length - 1].t : H
const doneT = lastT + 100
for (const p of pieces) task(doneT, taskOf(p), 'done')
const shipT = doneT + 100
if (shipCommit && shipCommit !== scaffold) commitEv(shipT, shipCommit)
push(shipT + 200, 'scores', {})
addAnchor(TEND, DURATION)

// ---------- Meter: cumulative real usage at the real time each replay moment stands for ----------
const rows = readdirSync(join(CAP, 'usage'))
  .filter((f) => f.endsWith('.jsonl'))
  .flatMap((f) => readFileSync(join(CAP, 'usage', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)))
  .filter((r) => ms(r.ts) >= T0 && ms(r.ts) <= TEND)
  .sort((a, b) => ms(a.ts) - ms(b.ts))
const price = usage.prices
const rowCost = (r) => {
  const p = price[r.model]
  const u = r.usage
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0
  const w5m = u.cache_creation?.ephemeral_5m_input_tokens ?? (u.cache_creation_input_tokens ?? 0) - w1h
  return (u.input_tokens * p.input + u.output_tokens * p.output + w5m * p.cacheWrite5m + w1h * p.cacheWrite1h + (u.cache_read_input_tokens ?? 0) * p.cacheRead) / 1e6
}
const inTok = (u) => u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
const cum = []
let ci = 0, co = 0, cc = 0
for (const r of rows) {
  ci += inTok(r.usage)
  co += r.usage.output_tokens
  cc += rowCost(r)
  cum.push([ms(r.ts), ci, co, cc])
}
const at = (real) => {
  let v = [0, 0, 0]
  for (const c of cum) if (c[0] <= real) v = c.slice(1)
  return v
}
for (let t = 0; t <= DURATION; t += 400) {
  const real = toReal(t)
  const [tin, tout, usd] = t === DURATION ? at(TEND + 1) : at(real)
  push(t, 'meter', { tokensIn: tin, tokensOut: tout, costUsd: +usd.toFixed(4), realMs: Math.round((t === DURATION ? TEND : real) - T0) })
}
const meterTotal = at(TEND + 1)

out.sort((a, b) => a.t - b.t)

// ---------- Scores of the REAL shipped page ----------
const scores = scoresIn.scores.map((s) => ({ id: s.id, label: s.label, value: s.value, max: s.max, detail: s.detail }))

// ---------- Provenance ----------
const realMs = TEND - T0
const fmt = (n) => (n >= 60_000 ? `${Math.floor(n / 60_000)} min ${Math.round((n % 60_000) / 1000)} s` : `${Math.round(n / 1000)} s`)
const models = [...new Set(Object.values(usage.perAgent).flatMap((a) => a.models))]
const droppedSays = dropped.map((e) => `${e.agent}: “${e.text}”`)
const note =
  `Real run, recorded ${new Date(T0).toISOString().slice(0, 16).replace('T', ' ')} UTC: ${fmt(realMs)} of real agent work replayed in ${(DURATION / 1000).toFixed(1)} s. ` +
  `Real: plan commands, tasks, agent messages, ${comments.length} review comments and their fixes, ${new Set(out.filter((e) => e.type === 'commit').map((e) => e.sha)).size} git commits (sandbox repo), token use and cost (${models.join(', ')}; $${meterTotal[2].toFixed(2)} at list price), and the final scores (measured on the real shipped page). ` +
  `Compressed: real order kept, times mapped piecewise onto a fixed set of calm camera stops; build windows are choreography (the builders really worked in parallel for ${fmt(lastBuildCommit - firstBuild)}); the style agent's tokens were committed during the build and are drawn as one sweep afterwards. ` +
  `The agents rebuilt the page in a sandbox; the site you see is still Sai's hand-written code. ` +
  (droppedSays.length ? `${droppedSays.length} chat lines did not fit on screen and are only in the capture (recordings/v1-minimal/events.jsonl).` : 'Every chat line is shown.')

const recordedRun = {
  brief: 'minimal',
  provenance: { kind: 'recorded', label: 'Replay of a real agent run rebuilding this page', recordedAt: new Date(T0).toISOString(), note },
  durationMs: DURATION,
  realMs,
  model: Object.entries(
    Object.entries(usage.perAgent).reduce((g, [k, a]) => ((g[a.models.join('+')] ??= []).push(k === 'orch' ? 'orchestrator' : k), g), {}),
  )
    .map(([m, who]) => `${m}: ${who.join(', ')}`)
    .join(' · '),
  phases: [
    { id: 'plan', label: 'Plan', t: 0 },
    { id: 'build', label: 'Build', t: B },
    { id: 'style', label: 'Assemble', t: S },
    { id: 'review', label: 'Review', t: R },
    { id: 'ship', label: 'Ship', t: shipT - 400 },
  ],
  tasks: [...builders.map((k) => ({ id: `build-${k}`, title: agents.find((a) => a.id === k).name.replace(' builder', ''), agent: k })), { id: 'style-tokens', title: 'Style', agent: 'style' }],
  scores,
  events: out,
}
// Plain-English captions sit beside the recorded messages; the messages themselves are unchanged.
recordedRun.captions = captionsFor(recordedRun)

const howBuilt = read('how-built.json')
const log = {
  schemaVersion: 1,
  chapters: [
    {
      id: 'v1-build',
      title: 'Building this page',
      provenance: recordedRun.provenance,
      agents,
      sections,
      briefs: briefs.filter((b) => b.id === recordedRun.brief),
      runs: [recordedRun],
      howBuilt,
    },
  ],
}

const ch = log.chapters[0]
const stats = ch.runs.map((r) => ({ brief: r.brief, events: r.events.length, ...checkMotion(r, ch.sections) }))
writeFileSync(OUT, formatLog(log) + '\n')
for (const s of stats) console.log(`  ${s.brief}: ${s.events} events, ${s.buildWindows} build windows, ${s.glides} glides, ${s.says} says, ${s.cameraStops} camera/viewport stops`)
console.log(`  minimal (recorded): real ${fmt(realMs)} -> ${DURATION} ms; ${comments.length} comments, ${fixCommits.length} fix commits, ${resolves.length} resolves; meter ${meterTotal[0]} in / ${meterTotal[1]} out / $${meterTotal[2].toFixed(2)}`)
if (dropped.length) console.log(`  dropped says (in capture only):\n    ${droppedSays.join('\n    ')}`)
console.log(`wrote ${OUT}; motion rules OK`)
