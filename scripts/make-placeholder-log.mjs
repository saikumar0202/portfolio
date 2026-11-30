#!/usr/bin/env node
// Phase 1: writes SIMULATED placeholder data to src/intro/build-log.json so the
// replay works end to end. Phase 2 replaces it with a converted real run
// (see scripts/capture-to-build-log.mjs). Run: node scripts/make-placeholder-log.mjs
//
// Choreography rules (checked by checkMotion() below before anything is written):
//  - the camera only moves between phases / section stops, and holds >= 1.5 s after each move
//  - at most 3 agents move at the same time; a builder constructing an on-camera section
//    (its 'type' build window, t0 .. t0 + ms) counts as moving for the whole window
//  - each on-camera builder glides in once, >= 1 s before its window, and has no cursor
//    events inside it (the renderer drives its cursor while it constructs the section)
//  - each agent's glides are >= 1 s apart, so cursors never zigzag or teleport
//  - says are >= 900 ms apart (the UI shows one chatter line); no 'wire' states

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { formatLog } from './lib/format-log.mjs'

const OUT = fileURLToPath(new URL('../src/intro/build-log.json', import.meta.url))
const DURATION = 19200 // the UI adds a 1 s handoff, so ~20 s on screen
const CAMERA_MS = 800
const MIN_HOLD = 1500 // every camera / viewport stop holds >= 1.5 s after its 800 ms move
const PLAN_HOLD = 1400 // ...except the plan overview, which starts in place at t = 0
const GLIDE_MS = 1000
const MAX_MOVING = 3
const SAY_GAP = 900 // the UI shows one chatter line, so says are >= 900 ms apart

const agents = [
  { id: 'orch', name: 'Orchestrator', role: 'orchestrator', color: '#e879f9' },
  { id: 'nav', name: 'Nav builder', role: 'builder', color: '#60a5fa' },
  { id: 'hero', name: 'Hero builder', role: 'builder', color: '#f472b6' },
  { id: 'about', name: 'About builder', role: 'builder', color: '#a78bfa' },
  { id: 'experience', name: 'Experience builder', role: 'builder', color: '#34d399' },
  { id: 'projects', name: 'Projects builder', role: 'builder', color: '#fb923c' },
  { id: 'skills', name: 'Skills builder', role: 'builder', color: '#22d3ee' },
  { id: 'contact', name: 'Contact builder', role: 'builder', color: '#a3e635' },
  { id: 'style', name: 'Style agent', role: 'style', color: '#fde047' },
  { id: 'perf', name: 'Perf reviewer', role: 'reviewer', color: '#f87171' },
  { id: 'a11y', name: 'A11y reviewer', role: 'reviewer', color: '#f8fafc' },
  { id: 'sec', name: 'Security reviewer', role: 'reviewer', color: '#2dd4bf' },
]
const nameOf = (id) => agents.find((a) => a.id === id).name

const sections = [
  { key: 'nav', label: 'Header & nav', sel: '.header', agent: 'nav' },
  { key: 'hero', label: 'Hero & quick facts', sel: '#top', agent: 'hero' },
  { key: 'about', label: '01 · About', sel: '#about', agent: 'about' },
  { key: 'experience', label: '02 · Experience', sel: '#experience', agent: 'experience' },
  { key: 'projects', label: '03 · Projects', sel: '#projects', agent: 'projects' },
  { key: 'skills', label: '04 · Skills', sel: '#skills', agent: 'skills' },
  { key: 'contact', label: '05 · Contact & footer', sel: '#contact, .footer', agent: 'contact' },
]

const briefs = [
  { id: 'minimal', label: 'Minimal', summary: 'Content first, quiet motion, fastest first paint.' },
  { id: 'bold', label: 'Bold', summary: 'Headline and work up front, accent forward.' },
]

// Per-brief plan: commands, build order, review order, chatter and the scripted
// flaws the reviewers catch (one stop per review width).
const plans = {
  minimal: {
    commands: [
      '/brief minimal — content first, quiet motion, fast first paint · /split 7 sections → 7 builders in parallel · order hero, about, experience, projects, skills, contact, nav',
      '/review perf → a11y → security @ 1280 · 768 · 375',
    ],
    order: ['hero', 'about', 'experience', 'projects', 'skills', 'contact', 'nav'],
    reviewers: ['perf', 'a11y', 'sec'],
    chatter: [
      ['hero', 'orch', 'On it: name, tagline, intro, then the facts card.'],
      ['experience', 'about', 'Sharing the .tags chip with Projects, not restyling it.'],
    ],
    flaws: {
      1280: [
        {
          id: 'f-perf', reviewer: 'perf', builder: 'hero', task: 'build-hero', sel: '.facts', severity: 'medium',
          css: '#top .facts{filter:drop-shadow(0 0 42px rgba(245,181,68,.45))}',
          text: 'Facts card: drop-shadow filter repaints on every scroll (~14 ms paint). Drop the filter.',
          fix: 'Removed the filter. The card border is enough.', commit: 'perf(hero): drop repainting filter on facts card',
        },
        {
          id: 'f-rel', reviewer: 'sec', builder: 'nav', task: 'build-nav', sel: '.header .btn', severity: 'medium',
          css: '',
          text: 'Header “Résumé” opens a new tab without rel. Add rel="noreferrer".',
          fix: '+ rel="noreferrer" on the Résumé link.', commit: 'sec(nav): rel=noreferrer on résumé link',
        },
      ],
      768: [
        {
          id: 'f-contrast', reviewer: 'a11y', builder: 'style', task: 'style-tokens', sel: '.eyebrow', severity: 'high',
          css: '#top .eyebrow{color:#6b5326!important}',
          text: '“Hi, my name is” #6B5326 on #0B0D12 is 2.6:1. Contrast too low, needs 4.5:1.',
          fix: 'Eyebrow back on --accent (#F5B544), 10.4:1.', commit: 'a11y(style): eyebrow uses --accent',
        },
      ],
      375: [
        {
          id: 'f-mobile', reviewer: 'a11y', builder: 'experience', task: 'build-experience', sel: '.timeline__item:nth-child(1)', severity: 'high',
          css: '@media (max-width:720px){#experience .timeline__item{grid-template-columns:150px minmax(0,1fr)!important}}',
          text: '375 px: the dates column squeezes the job text into a 150 px strip. Fails reflow (WCAG 1.4.10).',
          fix: 'Dates now stack above the role under 720 px.', commit: 'fix(experience): stack dates above role on mobile',
          camera: '#experience',
        },
      ],
    },
  },
  bold: {
    commands: [
      '/brief bold — big headline, accent forward, work up front · /split 7 sections → 7 builders in parallel · order hero, projects, nav, experience, about, skills, contact',
      '/review a11y → perf → security @ 1280 · 768 · 375',
    ],
    order: ['hero', 'projects', 'nav', 'experience', 'about', 'skills', 'contact'],
    reviewers: ['a11y', 'perf', 'sec'],
    chatter: [
      ['hero', 'orch', 'Headline first. It carries the bold brief.'],
      ['projects', 'orch', 'J.A.R.V.I.S and EchoWave featured, 4 work cards below.'],
    ],
    flaws: {
      1280: [
        {
          id: 'f-contrast', reviewer: 'a11y', builder: 'hero', task: 'build-hero', sel: '.hero__tagline', severity: 'high',
          css: '#top .hero__tagline{color:#3d4352!important}',
          text: 'Tagline #3D4352 on #0B0D12 is 1.9:1. Contrast too low.',
          fix: 'Tagline back on --subtle (#7E8698), 5.0:1.', commit: 'a11y(hero): tagline contrast to --subtle',
        },
        {
          id: 'f-rel', reviewer: 'sec', builder: 'nav', task: 'build-nav', sel: '.header .btn', severity: 'medium',
          css: '',
          text: 'Header “Résumé” opens a new tab without rel. Add rel="noreferrer".',
          fix: '+ rel="noreferrer" on the Résumé link.', commit: 'sec(nav): rel=noreferrer on résumé link',
        },
      ],
      768: [
        {
          id: 'f-perf', reviewer: 'perf', builder: 'hero', task: 'build-hero', sel: '.hero__name', severity: 'medium',
          css: '#top .hero__name{text-shadow:0 0 28px rgba(245,181,68,.55),0 0 56px rgba(245,181,68,.35)}',
          text: 'Headline glow: two large text-shadows cost ~11 ms paint at 768 px. The headline is bold enough without it.',
          fix: 'Dropped the glow, kept the 800 weight.', commit: 'perf(hero): remove headline text-shadow',
        },
      ],
      375: [
        {
          id: 'f-mobile', reviewer: 'a11y', builder: 'hero', task: 'build-hero', sel: '.hero__name', severity: 'high',
          css: '@media (max-width:720px){#top .hero__name{white-space:nowrap;font-size:64px}}',
          text: '375 px: headline too long. “Anapuram.” runs off screen and gets clipped.',
          fix: 'The name wraps again and uses the clamp() size.', commit: 'fix(hero): let the headline wrap on mobile',
          camera: '#top',
        },
      ],
    },
  },
}

// Deterministic pseudo-random so the file is stable between runs.
let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const sha = () => Array.from({ length: 7 }, () => '0123456789abcdef'[Math.floor(rand() * 16)]).join('')

function buildRun(briefId) {
  const plan = plans[briefId]
  const events = []
  const push = (t, type, o) => events.push({ t: Math.round(t), type, ...o })
  const cursor = (t, agent, sel, act = 'move', x = 0.5, y = 0.5) => push(t, 'cursor', { agent, to: { sel, x, y }, act })
  const say = (t, agent, text, to, kind = 'chat') => push(t, 'say', { agent, ...(to ? { to } : {}), text, kind })
  const commit = (t, agent, message) => push(t, 'commit', { sha: sha(), agent, message })
  const task = (t, id, status) => push(t, 'task', { task: id, status })
  const section = (t, key, state, ms) => push(t, 'section', { section: key, state, ...(ms ? { ms } : {}) })
  const secSel = (key) => sections.find((s) => s.key === key).sel.split(',')[0].trim()

  const tasks = [
    ...plan.order.map((k) => ({ id: `build-${k}`, title: nameOf(k).replace(' builder', ''), agent: k })),
    { id: 'style-tokens', title: 'Style', agent: 'style' },
  ]
  const allFlaws = Object.values(plan.flaws).flat()
  const flawFor = (builder) => allFlaws.filter((f) => f.builder === builder && f.css)
  const introduce = (t, builder) => flawFor(builder).forEach((f) => push(t, 'flaw', { id: f.id, css: f.css, on: true }))

  // ---------- Plan: overview, 0 – 1.4 s ----------
  push(0, 'viewport', { width: 'device' })
  push(0, 'camera', { sel: '#top', zoom: 'page' })
  for (const s of sections) section(0, s.key, 'empty')
  cursor(150, 'orch', '#top', 'move', 0.5, 0.3)
  // 900 ms apart (one chatter line on screen), so the second command lands at 1000.
  plan.commands.forEach((c, i) => say(100 + i * 900, 'orch', c, 'all', 'command'))
  tasks.forEach((tk, i) => task(300 + i * 80, tk.id, 'assigned'))

  // ---------- Build: two camera stops. On camera, each builder glides in, then the
  // renderer drives its cursor and constructs the section inside the build window
  // (the 'type' state, t0 .. t0 + ms). Off camera, sections go empty -> done. ----------
  const B = 1400
  push(B, 'camera', { sel: '#top', zoom: 'width' })
  plan.order.forEach((k, i) => task(B + i * 60, `build-${k}`, 'building'))
  const construct = (key, entry, t0, end, msg) => {
    cursor(entry, key, secSel(key), 'move', 0.08, 0.2)
    section(t0, key, 'type', end - t0)
    introduce(t0, key)
    section(end, key, 'done')
    task(end, `build-${key}`, 'review')
    commit(end + 20, key, msg)
  }
  // Stop A (#top): hero + nav.
  construct('hero', 1500, 2500, 5300, 'feat(hero): hero and quick facts card')
  construct('nav', 1650, 2650, 4500, 'feat(nav): header, nav and mobile menu')
  say(2700, plan.chatter[0][0], plan.chatter[0][2], plan.chatter[0][1])

  // Stop B (#about): about + experience; the rest finish off camera.
  const C = 5300
  push(C, 'camera', { sel: '#about', zoom: 'width' })
  construct('about', 5700, 6700, 8100, 'feat(about): about prose')
  construct('experience', 5850, 6850, 8650, 'feat(experience): timeline of 4 roles')
  say(6900, plan.chatter[1][0], plan.chatter[1][2], plan.chatter[1][1])
  const offCamera = {
    projects: 'feat(projects): featured + at-work cards',
    skills: 'feat(skills): 4 skill groups',
    contact: 'feat(contact): contact and footer',
  }
  plan.order
    .filter((k) => k in offCamera)
    .forEach((k, i) => {
      const t = 7000 + i * 600
      introduce(t, k)
      section(t, k, 'done')
      task(t, `build-${k}`, 'review')
      commit(t + 20, k, offCamera[k])
    })

  // ---------- Style: same camera stop; the renderer sweeps fonts, then colours, down the page ----------
  const S = 8700
  task(S, 'style-tokens', 'building')
  // One glide only: a second one (at S + 1000) would still be moving when the three
  // reviewers enter, and its say sits >= 900 ms before the review command.
  cursor(S, 'style', '#about .prose p:first-child', 'select', 0.2, 0.5)
  say(S + 100, 'style', 'Plus Jakarta Sans + DM Mono, then --accent #F5B544. Existing tokens only.', 'all')
  push(S + 300, 'style', { layer: 'fonts' })
  introduce(S + 300, 'style')
  push(S + 900, 'style', { layer: 'colors' })
  task(S + 1000, 'style-tokens', 'review')
  commit(S + 1020, 'style', 'style: apply type + colour tokens')

  // ---------- Review + rework: one stop per width ----------
  // Only one chatter line shows at a time (says >= 900 ms apart), so at a stop with
  // two flaws only the first gets the review / fix lines; the second shows as its
  // comment pin and commit.
  const R = 9800
  const reviewerName = (r) => nameOf(r).replace(' reviewer', '')
  say(R, 'orch', `Review: ${plan.reviewers.map(reviewerName).join(' → ')} at 1280 · 768 · 375.`, 'all', 'command')
  const lastGlide = new Map()
  const glide = (t, agent, sel, act, x, y) => {
    cursor(t, agent, sel, act, x, y)
    lastGlide.set(agent, sel)
  }
  const stops = [
    // comment / fix-glide / resolve times per flaw; says: whether this flaw gets the review + fix lines
    { w: 1280, t: R, flaws: [{ c: R + 900, g: R + 1400, r: R + 2300, says: true }, { c: R + 1100, g: R + 1600, r: R + 2450, says: false }] },
    { w: 768, t: R + 2500, flaws: [{ c: R + 3400, g: R + 3800, r: R + 4700, says: true }] },
    // The 375 fix line is cut: it would sit 500 ms before the reviewers' summary.
    { w: 375, t: R + 4800, flaws: [{ c: R + 5700, g: R + 6100, r: R + 7000, says: true, noFixSay: true }] },
  ]
  for (const stop of stops) {
    push(stop.t, 'viewport', { width: stop.w })
    const flaws = plan.flaws[stop.w]
    const cam = flaws.find((f) => f.camera)?.camera
    if (stop.w === 1280) push(stop.t, 'camera', { sel: '#top', zoom: 'width' })
    else if (cam && cam !== '#top') push(stop.t, 'camera', { sel: cam, zoom: 'width' })
    if (stop.w === 1280) {
      // Reviewers enter once, each straight to its first target.
      plan.reviewers.forEach((r, i) => {
        const f = flaws.find((g) => g.reviewer === r)
        glide(stop.t + 100 + i * 150, r, f ? f.sel : ['.hero__intro', '.hero__name', '.facts'][i], 'move', 0.7, 0.3)
      })
    }
    flaws.forEach((f, i) => {
      const at = stop.flaws[i]
      if (lastGlide.get(f.reviewer) !== f.sel) glide(at.c - 650, f.reviewer, f.sel, 'select', 0.7, 0.3)
      push(at.c, 'comment', { id: f.id, agent: f.reviewer, sel: f.sel, severity: f.severity, text: f.text, viewport: stop.w })
      if (at.says) say(at.c, f.reviewer, f.text, f.builder, 'review')
      task(at.c + 80, f.task, 'rework')
      glide(at.g, f.builder, f.sel, 'type', 0.25, 0.5)
      const off = at.g + 500
      if (f.css) push(off, 'flaw', { id: f.id, css: f.css, on: false })
      if (at.says && !at.noFixSay) say(off, f.builder, f.fix, f.reviewer, 'fix')
      commit(off + 50, f.builder, f.commit)
      push(at.r, 'resolve', { id: f.id, agent: f.reviewer, text: 'Re-checked. Fixed.' })
      task(at.r, f.task, 'review')
    })
  }
  const flagged = new Set(allFlaws.map((f) => f.task))
  const passAt = R + 7100
  for (const tk of tasks) task(passAt, tk.id, 'done')
  say(passAt, plan.reviewers[0], `${tasks.length - flagged.size} of ${tasks.length} passed first time, ${flagged.size} after rework. All green at 3 widths.`, 'orch')

  // ---------- Ship: device width, top of page, scores ----------
  // (No "Shipping." line: it would land 100 ms after the summary. The release commit says it.)
  const H = R + 7100 // lands at H + 800 and holds 1.5 s before the handoff at DURATION
  push(H, 'viewport', { width: 'device' })
  push(H, 'camera', { sel: '#top', zoom: 'width' })
  commit(H + 200, 'orch', 'release: portfolio v1')
  push(H + 600, 'scores', {})

  // ---------- Meter (simulated) ----------
  const totalIn = briefId === 'bold' ? 428_000 : 396_000
  const totalOut = briefId === 'bold' ? 61_000 : 54_000
  const realMs = briefId === 'bold' ? 14 * 60_000 + 52_000 : 13 * 60_000 + 37_000
  for (let t = 0; t <= DURATION; t += 500) {
    const k = 1 - (1 - t / DURATION) ** 1.7
    const tin = Math.round(totalIn * k)
    const tout = Math.round(totalOut * k)
    push(t, 'meter', { tokensIn: tin, tokensOut: tout, costUsd: +((tin * 3 + tout * 15) / 1e6).toFixed(4), realMs: Math.round(realMs * (t / DURATION)) })
  }

  events.sort((a, b) => a.t - b.t)

  return {
    brief: briefId,
    durationMs: DURATION,
    realMs,
    phases: [
      { id: 'plan', label: 'Plan', t: 0 },
      { id: 'build', label: 'Build', t: B },
      { id: 'style', label: 'Style', t: S },
      { id: 'review', label: 'Review', t: R },
      { id: 'ship', label: 'Ship', t: H },
    ],
    tasks,
    scores: [
      { id: 'perf', label: 'Performance', value: briefId === 'bold' ? 97 : 99, max: 100, detail: 'Simulated' },
      { id: 'a11y', label: 'Accessibility', value: 100, max: 100, detail: 'Simulated' },
      { id: 'sec', label: 'Security', value: 100, max: 100, detail: 'Simulated' },
    ],
    events,
  }
}

// Fails loudly if a run breaks the motion rules.
function checkMotion(run, sectionDefs) {
  const errs = []
  const moves = run.events.filter((e) => e.type === 'camera' || e.type === 'viewport')
  // The handoff (the preview growing to fill the screen at durationMs) is a camera move too.
  const times = [...new Set([...moves.map((e) => e.t), run.durationMs])].sort((a, b) => a - b)
  for (let i = 1; i < times.length; i++) {
    // The camera's opening position at t = 0 is a placement, not a move.
    const placement = times[i - 1] === 0
    const hold = times[i] - times[i - 1] - (placement ? 0 : CAMERA_MS)
    const min = placement ? PLAN_HOLD : MIN_HOLD
    const what = times[i] === run.durationMs ? 'handoff' : 'camera/viewport move'
    if (hold < min) errs.push(`${what} at ${times[i]} ms only holds ${hold} ms after the previous one (min ${min})`)
  }
  for (const e of run.events) if (e.type === 'section' && e.state === 'wire') errs.push(`section ${e.section} still uses 'wire' at ${e.t} ms`)

  const cursorsOf = new Map()
  for (const e of run.events.filter((e) => e.type === 'cursor')) {
    const list = cursorsOf.get(e.agent) ?? []
    const prev = list[list.length - 1]
    if (prev && e.t - prev.t < GLIDE_MS) errs.push(`${e.agent} glides again ${e.t - prev.t} ms after its last glide at ${e.t}`)
    list.push(e)
    cursorsOf.set(e.agent, list)
  }

  // Build windows: an on-camera section under construction; its builder's cursor is
  // driven by the renderer for the whole window, so it counts as moving throughout.
  const builderOf = (key) => sectionDefs.find((s) => s.key === key)?.agent ?? key
  const buildWindows = run.events
    .filter((e) => e.type === 'section' && e.state === 'type')
    .map((e) => [e.t, e.t + (e.ms ?? 1500), builderOf(e.section)])
  for (const [t0, t1, agent] of buildWindows) {
    const list = cursorsOf.get(agent) ?? []
    const before = list.filter((e) => e.t < t0)
    const inside = list.filter((e) => e.t >= t0 && e.t <= t1)
    if (before.length !== 1) errs.push(`${agent} needs exactly one entry glide before its build window at ${t0} ms (has ${before.length})`)
    else if (before[0].t + GLIDE_MS > t0) errs.push(`${agent}'s entry glide at ${before[0].t} ms ends after its build window starts at ${t0} ms`)
    for (const e of inside) errs.push(`${agent} has a cursor event at ${e.t} ms inside its build window ${t0}–${t1}`)
  }

  // A glide is a cursor event whose target differs from the agent's previous one
  // (an agent's first event is its entry glide).
  const glideWindows = [...cursorsOf.values()].flatMap((l) =>
    l.filter((e, i) => i === 0 || JSON.stringify(e.to) !== JSON.stringify(l[i - 1].to)).map((e) => [e.t, e.t + GLIDE_MS, e.agent]),
  )
  const windows = [...glideWindows, ...buildWindows]
  for (const [start] of windows) {
    const moving = new Set(windows.filter(([a, b]) => a <= start && start < b).map((w) => w[2]))
    if (moving.size > MAX_MOVING) errs.push(`${moving.size} agents moving at ${start} ms (${[...moving].join(', ')})`)
  }

  const says = run.events.filter((e) => e.type === 'say')
  for (let i = 1; i < says.length; i++) {
    const gap = says[i].t - says[i - 1].t
    if (gap < SAY_GAP) errs.push(`say at ${says[i].t} ms is only ${gap} ms after the previous one (one chatter line on screen)`)
  }

  const last = Math.max(...run.events.map((e) => e.t))
  if (last > run.durationMs) errs.push(`last event at ${last} ms is after durationMs`)
  if (errs.length) throw new Error(`${run.brief}: motion rules broken\n  ${errs.join('\n  ')}`)
  return { buildWindows: buildWindows.length, glides: glideWindows.length, says: says.length, cameraStops: times.length }
}

const log = {
  schemaVersion: 1,
  chapters: [
    {
      id: 'v1-build',
      title: 'Building this page',
      provenance: {
        kind: 'simulated',
        label: 'Simulated build · placeholder data',
        note: 'Placeholder data. Tokens, cost, time, commits and scores are made up until a real agent run replaces this file.',
      },
      agents,
      sections,
      briefs,
      runs: briefs.map((b) => buildRun(b.id)),
      howBuilt: {
        title: 'How I built this',
        intro:
          'I build with an orchestrator and a set of specialised agents, and I keep a human (me) at the merge button. This replay shows that loop on this page.',
        steps: [
          { title: 'Orchestrator', body: 'Reads the brief, splits the page into sections, and posts the plan as short commands. It owns the task board and decides when work is ready for review.' },
          { title: 'Builders in parallel', body: 'One agent per section, each with a narrow brief and the shared content file. They work at the same time and commit separately.' },
          { title: 'Style agent', body: 'Applies the existing design tokens (colours, fonts) after the structure is in, so builders never invent styles.' },
          { title: 'Three reviewers', body: 'Performance, accessibility and security each check the page at 1280, 768 and 375 px and send concrete comments back. Nothing ships until all three pass.' },
          { title: 'Rework loop', body: 'Flagged tasks go back to the builder who owns them, then to the same reviewer for a re-check.' },
        ],
      },
    },
  ],
}

const ch = log.chapters[0]
const stats = ch.runs.map((r) => ({ brief: r.brief, events: r.events.length, ...checkMotion(r, ch.sections) }))
writeFileSync(OUT, formatLog(log) + '\n')
for (const s of stats) console.log(`  ${s.brief}: ${s.events} events, ${s.buildWindows} build windows, ${s.glides} glides, ${s.says} says, ${s.cameraStops} camera/viewport stops`)
console.log(`wrote ${OUT}; motion rules OK`)
