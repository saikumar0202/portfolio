#!/usr/bin/env node
// Phase 1: writes SIMULATED placeholder data to src/intro/build-log.json so the
// replay works end to end. Phase 2 replaces it with a converted real run
// (see scripts/capture-to-build-log.mjs). Run: node scripts/make-placeholder-log.mjs
//
// Choreography rules (checked by checkMotion() below before anything is written):
//  - the camera only moves between phases / section stops, and holds >= 1.5 s after each move
//  - at most 3 agents glide at the same time
//  - each agent's glides are >= 1 s apart, so cursors never zigzag or teleport

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { formatLog } from './lib/format-log.mjs'

const OUT = fileURLToPath(new URL('../src/intro/build-log.json', import.meta.url))
const DURATION = 19100
const CAMERA_MS = 800
const MIN_HOLD = 1400 // the plan overview may hold a touch shorter; section stops hold >= 1500
const GLIDE_MS = 1000
const MAX_MOVING = 3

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
  { key: 'nav', label: 'Header & nav', sel: '.header' },
  { key: 'hero', label: 'Hero & quick facts', sel: '#top' },
  { key: 'about', label: '01 · About', sel: '#about' },
  { key: 'experience', label: '02 · Experience', sel: '#experience' },
  { key: 'projects', label: '03 · Projects', sel: '#projects' },
  { key: 'skills', label: '04 · Skills', sel: '#skills' },
  { key: 'contact', label: '05 · Contact & footer', sel: '#contact, .footer' },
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
      '/brief minimal — content first, quiet motion, fast first paint',
      '/split 7 sections → 7 builders in parallel · order hero, about, experience, projects, skills, contact, nav',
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
      '/brief bold — big headline, accent forward, work up front',
      '/split 7 sections → 7 builders in parallel · order hero, projects, nav, experience, about, skills, contact',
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

  const tasks = [
    ...plan.order.map((k) => ({ id: `build-${k}`, title: nameOf(k).replace(' builder', ''), agent: k })),
    { id: 'style-tokens', title: 'Style', agent: 'style' },
  ]
  const allFlaws = Object.values(plan.flaws).flat()
  const flawFor = (builder) => allFlaws.filter((f) => f.builder === builder && f.css)
  const introduce = (t, builder) => flawFor(builder).forEach((f) => push(t, 'flaw', { id: f.id, css: f.css, on: true }))

  // ---------- Plan: overview, 0 – 1.5 s ----------
  push(0, 'viewport', { width: 'device' })
  push(0, 'camera', { sel: '#top', zoom: 'page' })
  for (const s of sections) section(0, s.key, 'empty')
  cursor(150, 'orch', '#top', 'move', 0.5, 0.3)
  plan.commands.forEach((c, i) => say(100 + i * 450, 'orch', c, 'all', 'command'))
  tasks.forEach((tk, i) => task(300 + i * 80, tk.id, 'assigned'))

  // ---------- Build: two camera stops; everything else builds off-camera ----------
  const B = 1500
  push(B, 'camera', { sel: '#top', zoom: 'width' })
  tasks.slice(0, 7).forEach((tk, i) => task(B + i * 60, tk.id, 'building'))
  sections.forEach((s, i) => section(B + 100 + i * 80, s.key, 'wire'))

  // Stop A (#top): nav + hero, camera arrives at B + 800.
  cursor(B + 750, 'hero', '.hero__name', 'move', 0.15, 0.5)
  cursor(B + 900, 'nav', '.logo', 'move', 0.5, 0.5)
  section(B + 1000, 'hero', 'type', 1500); introduce(B + 1000, 'hero')
  section(B + 1100, 'nav', 'type', 1200); introduce(B + 1100, 'nav')
  cursor(B + 1900, 'nav', '.nav', 'type', 0.3, 0.5)
  cursor(B + 2000, 'hero', '.facts', 'type', 0.3, 0.3)
  say(B + 1300, plan.chatter[0][0], plan.chatter[0][2], plan.chatter[0][1])
  section(B + 2300, 'nav', 'done'); task(B + 2300, 'build-nav', 'review'); commit(B + 2320, 'nav', 'feat(nav): header, nav and mobile menu')
  section(B + 2500, 'hero', 'done'); task(B + 2500, 'build-hero', 'review'); commit(B + 2520, 'hero', 'feat(hero): hero and quick facts card')

  // Stop B (#about): about + experience, camera moves at B + 2600, arrives B + 3400.
  const C = B + 2600
  push(C, 'camera', { sel: '#about', zoom: 'width' })
  cursor(C + 700, 'about', '#about .prose p:first-child', 'move', 0.1, 0.5)
  cursor(C + 850, 'experience', '.timeline__item:nth-child(1)', 'move', 0.4, 0.3)
  section(C + 900, 'about', 'type', 1200)
  section(C + 1000, 'experience', 'type', 1400); introduce(C + 1000, 'experience')
  cursor(C + 1800, 'about', '#about .prose p:last-child', 'type', 0.3, 0.5)
  cursor(C + 1900, 'experience', '.timeline__item:nth-child(2)', 'type', 0.4, 0.3)
  say(C + 1200, plan.chatter[1][0], plan.chatter[1][2], plan.chatter[1][1])
  section(C + 2100, 'about', 'done'); task(C + 2100, 'build-about', 'review'); commit(C + 2120, 'about', 'feat(about): about prose')
  section(C + 2400, 'experience', 'done'); task(C + 2400, 'build-experience', 'review'); commit(C + 2420, 'experience', 'feat(experience): timeline of 4 roles')
  // Off-camera builders finish in parallel (visible on the task chips only).
  for (const [k, t, msg] of [
    ['projects', C + 1300, 'feat(projects): featured + at-work cards'],
    ['skills', C + 1700, 'feat(skills): 4 skill groups'],
    ['contact', C + 2200, 'feat(contact): contact and footer'],
  ]) {
    introduce(t - 600, k)
    section(t, k, 'done')
    task(t, `build-${k}`, 'review')
    commit(t + 20, k, msg)
  }
  say(C + 2500, 'orch', 'All 7 sections in. Style agent: go.', 'style', 'command')

  // ---------- Style: back to the top, 1 agent moving ----------
  const S = C + 2600
  push(S, 'camera', { sel: '#top', zoom: 'width' })
  task(S, 'style-tokens', 'building')
  cursor(S + 700, 'style', '.hero__name', 'select', 0.2, 0.5)
  say(S + 800, 'style', 'Plus Jakarta Sans + DM Mono, then --accent #F5B544. Existing tokens only.', 'all')
  push(S + 1000, 'style', { layer: 'fonts' })
  introduce(S + 1000, 'style')
  cursor(S + 1700, 'style', '.hero__actions .btn--primary', 'click', 0.5, 0.5)
  push(S + 1800, 'style', { layer: 'colors' })
  task(S + 2200, 'style-tokens', 'review')
  commit(S + 2220, 'style', 'style: apply type + colour tokens')

  // ---------- Review + rework: one stop per width ----------
  const R = S + 2300
  const reviewerName = (r) => nameOf(r).replace(' reviewer', '')
  say(R, 'orch', `Review: ${plan.reviewers.map(reviewerName).join(' → ')} at 1280 · 768 · 375.`, 'all', 'command')
  const stops = [
    { w: 1280, t: R },
    { w: 768, t: R + 2900 },
    { w: 375, t: R + 5700 },
  ]
  const lastGlide = new Map()
  const glide = (t, agent, sel, act, x, y) => {
    cursor(t, agent, sel, act, x, y)
    lastGlide.set(agent, sel)
  }
  for (const stop of stops) {
    push(stop.t, 'viewport', { width: stop.w })
    const flaws = plan.flaws[stop.w]
    const cam = flaws.find((f) => f.camera)?.camera
    if (cam && cam !== '#top') push(stop.t, 'camera', { sel: cam, zoom: 'width' })
    if (stop.w === 1280) {
      // Reviewers enter once, each straight to its first target (3 agents moving).
      plan.reviewers.forEach((r, i) => {
        const f = flaws.find((g) => g.reviewer === r)
        glide(stop.t + 100 + i * 150, r, f ? f.sel : ['.hero__intro', '.hero__name', '.facts'][i], 'move', 0.7, 0.3)
      })
    }
    flaws.forEach((f, i) => {
      const at = stop.t + 900 + i * 400
      if (lastGlide.get(f.reviewer) !== f.sel) glide(at - 650, f.reviewer, f.sel, 'select', 0.7, 0.3)
      push(at, 'comment', { id: f.id, agent: f.reviewer, sel: f.sel, severity: f.severity, text: f.text, viewport: stop.w })
      say(at + 50, f.reviewer, f.text, f.builder, 'review')
      task(at + 80, f.task, 'rework')
      glide(at + 600, f.builder, f.sel, 'type', 0.25, 0.5)
      if (f.css) push(at + 1100, 'flaw', { id: f.id, css: f.css, on: false })
      say(at + 1100, f.builder, f.fix, f.reviewer, 'fix')
      commit(at + 1150, f.builder, f.commit)
      push(at + 1500, 'resolve', { id: f.id, agent: f.reviewer, text: 'Re-checked. Fixed.' })
      task(at + 1500, f.task, 'review')
    })
  }
  const flagged = new Set(allFlaws.map((f) => f.task))
  const passAt = stops[2].t + 2300
  for (const tk of tasks) task(passAt, tk.id, 'done')
  say(passAt, plan.reviewers[0], `${tasks.length - flagged.size} of ${tasks.length} passed first time, ${flagged.size} after rework. All green at 3 widths.`, 'orch')

  // ---------- Ship: device width, top of page, scores ----------
  const H = R + 8400
  push(H, 'viewport', { width: 'device' })
  push(H, 'camera', { sel: '#top', zoom: 'width' })
  say(H + 100, 'orch', 'Shipping.', 'all', 'command')
  commit(H + 200, 'orch', 'release: portfolio v1')
  push(H + 400, 'scores', {})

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
function checkMotion(run) {
  const errs = []
  const moves = run.events.filter((e) => e.type === 'camera' || e.type === 'viewport')
  const times = [...new Set(moves.map((e) => e.t))].sort((a, b) => a - b)
  for (let i = 1; i < times.length; i++) {
    // The camera's opening position at t = 0 is a placement, not a move.
    const hold = times[i] - times[i - 1] - (times[i - 1] === 0 ? 0 : CAMERA_MS)
    if (hold < MIN_HOLD) errs.push(`camera/viewport move at ${times[i]} ms only holds ${hold} ms after the previous one`)
  }
  const glides = new Map()
  for (const e of run.events.filter((e) => e.type === 'cursor')) {
    const list = glides.get(e.agent) ?? []
    const prev = list[list.length - 1]
    if (prev && e.t - prev.t < GLIDE_MS) errs.push(`${e.agent} glides again ${e.t - prev.t} ms after its last glide at ${e.t}`)
    list.push(e)
    glides.set(e.agent, list)
  }
  // A glide is an event whose target differs from the agent's previous one.
  const windows = [...glides.values()].flatMap((l) =>
    l.slice(1).filter((e, i) => JSON.stringify(e.to) !== JSON.stringify(l[i].to)).map((e) => [e.t, e.t + GLIDE_MS, e.agent]),
  )
  for (const [start] of windows) {
    const moving = new Set(windows.filter(([a, b]) => a <= start && start < b).map((w) => w[2]))
    if (moving.size > MAX_MOVING) errs.push(`${moving.size} agents moving at ${start} ms (${[...moving].join(', ')})`)
  }
  const last = Math.max(...run.events.map((e) => e.t))
  if (last > run.durationMs) errs.push(`last event at ${last} ms is after durationMs`)
  if (errs.length) throw new Error(`${run.brief}: motion rules broken\n  ${errs.join('\n  ')}`)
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

log.chapters[0].runs.forEach(checkMotion)
writeFileSync(OUT, formatLog(log) + '\n')
console.log(`wrote ${OUT} (${log.chapters[0].runs.map((r) => `${r.brief}: ${r.events.length} events`).join(', ')}); motion rules OK`)
