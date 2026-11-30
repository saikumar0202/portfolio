#!/usr/bin/env node
// Phase 1: writes SIMULATED placeholder data to src/intro/build-log.json so the
// replay works end to end. Phase 2 replaces it with a converted real run
// (see scripts/capture-to-build-log.mjs). Run: node scripts/make-placeholder-log.mjs

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { formatLog } from './lib/format-log.mjs'

const OUT = fileURLToPath(new URL('../src/intro/build-log.json', import.meta.url))
const DURATION = 19000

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

const sections = [
  { key: 'nav', label: 'Header & nav', sel: '.header' },
  { key: 'hero', label: 'Hero & quick facts', sel: '#top' },
  { key: 'about', label: '01 · About', sel: '#about' },
  { key: 'experience', label: '02 · Experience', sel: '#experience' },
  { key: 'projects', label: '03 · Projects', sel: '#projects' },
  { key: 'skills', label: '04 · Skills', sel: '#skills' },
  { key: 'contact', label: '05 · Contact & footer', sel: '#contact, .footer' },
]

// Spots inside each section the builder's cursor visits while it types.
const spots = {
  nav: ['.logo', '.nav', '.header .btn'],
  hero: ['.hero__name', '.hero__intro', '.facts'],
  about: ['#about .prose p:first-child', '#about .prose p:last-child'],
  experience: ['.timeline__item:nth-child(1)', '.timeline__item:nth-child(2)', '.timeline__item:nth-child(4)'],
  projects: ['#projects .feature', '#projects .subhead', '#projects .mini-grid'],
  skills: ['#skills .skills > div:nth-child(1)', '#skills .skills > div:nth-child(3)'],
  contact: ['.contact__title', '.contact__actions', '.footer'],
}

const sectionSel = Object.fromEntries(sections.map((s) => [s.key, s.sel.split(',')[0].trim()]))

const briefs = [
  { id: 'minimal', label: 'Minimal', summary: 'Content first, quiet motion, fastest first paint.' },
  { id: 'bold', label: 'Bold', summary: 'Headline and work up front, accent forward.' },
]

// Per-brief plan: build order, review order, and the scripted flaws reviewers catch.
const plans = {
  minimal: {
    commands: [
      '/brief minimal — content first, quiet motion, fast first paint',
      '/split page → 7 sections, 7 builders, run in parallel',
      '/order hero · about · experience · projects · skills · contact · nav',
      '/style after build — existing tokens only, no new colours',
      '/review perf → a11y → security @ 1280 · 768 · 375',
    ],
    order: ['hero', 'about', 'experience', 'projects', 'skills', 'contact', 'nav'],
    reviewers: ['perf', 'a11y', 'sec'],
    chatter: [
      ['hero', 'orch', 'On it — name, tagline, intro, then the facts card.'],
      ['about', 'style', 'Two paragraphs, plain prose. Any token for max width?'],
      ['style', 'about', 'Keep .prose as is, it already caps the measure.'],
      ['nav', 'orch', 'Nav last per plan. Menu button + aria-expanded wired.'],
      ['projects', 'experience', 'Sharing the .tags chip with you, don’t restyle it.'],
    ],
    flaws: [
      {
        id: 'f-perf', reviewer: 'perf', builder: 'hero', task: 'build-hero', vp: 1280, sel: '.facts', severity: 'medium',
        css: '#top .facts{filter:drop-shadow(0 0 42px rgba(245,181,68,.45))}',
        text: 'Facts card: drop-shadow filter repaints on every scroll (~14 ms paint). Drop the filter.',
        fix: 'Removed the filter — the card border is enough.', commit: 'perf(hero): drop repainting filter on facts card',
      },
      {
        id: 'f-contrast', reviewer: 'a11y', builder: 'skills', task: 'build-skills', vp: 768, sel: '#skills .skills > div:nth-child(1)', severity: 'high',
        css: '#skills .skills__items{color:#454b59!important}',
        text: 'Skills text #454B59 on #0B0D12 is 2.2:1 — contrast too low, needs 4.5:1.',
        fix: 'Switched to --text-2 (#B4BACA), 10.6:1.', commit: 'a11y(skills): raise item text contrast to --text-2',
      },
      {
        id: 'f-rel', reviewer: 'sec', builder: 'projects', task: 'build-projects', vp: 1280, sel: '#projects .feature:nth-of-type(2) .link-above', severity: 'medium',
        css: '',
        text: 'EchoWave “GitHub profile” opens a new tab without rel — add rel="noreferrer".',
        fix: '+ rel="noreferrer" on every target="_blank" link.', commit: 'sec(projects): add rel=noreferrer to external links',
      },
      {
        id: 'f-mobile', reviewer: 'a11y', builder: 'experience', task: 'build-experience', vp: 375, sel: '.timeline__item:nth-child(1)', severity: 'high',
        css: '@media (max-width:720px){#experience .timeline__item{grid-template-columns:150px minmax(0,1fr)!important}}',
        text: '375 px: dates column squeezes the job text into a 150 px strip — fails reflow (WCAG 1.4.10).',
        fix: 'Stacked dates above the role under 720 px.', commit: 'fix(experience): stack dates above role on mobile',
      },
    ],
  },
  bold: {
    commands: [
      '/brief bold — big headline, accent forward, work up front',
      '/split page → 7 sections, 7 builders, run in parallel',
      '/order hero · projects · nav · experience · about · skills · contact',
      '/style after build — push the accent, keep existing tokens',
      '/review a11y → perf → security @ 1280 · 768 · 375',
    ],
    order: ['hero', 'projects', 'nav', 'experience', 'about', 'skills', 'contact'],
    reviewers: ['a11y', 'perf', 'sec'],
    chatter: [
      ['hero', 'orch', 'Headline first — it carries the bold brief.'],
      ['projects', 'orch', 'J.A.R.V.I.S + EchoWave as featured, 4 work cards below.'],
      ['style', 'hero', 'Accent goes on the eyebrow and primary CTA only.'],
      ['nav', 'projects', 'Linking Projects in the nav to #projects.'],
      ['contact', 'style', 'Big “Let’s build something” title, same scale as hero?'],
    ],
    flaws: [
      {
        id: 'f-contrast', reviewer: 'a11y', builder: 'projects', task: 'build-projects', vp: 1280, sel: '#projects .kicker', severity: 'high',
        css: '#projects .kicker{color:#474d5b!important}',
        text: 'Project kickers #474D5B on #0B0D12 are 2.3:1 — contrast too low.',
        fix: 'Kickers back on --muted (#9AA1B2), 7.4:1.', commit: 'a11y(projects): kicker contrast to --muted',
      },
      {
        id: 'f-perf', reviewer: 'perf', builder: 'hero', task: 'build-hero', vp: 768, sel: '.hero__name', severity: 'medium',
        css: '#top .hero__name{text-shadow:0 0 28px rgba(245,181,68,.55),0 0 56px rgba(245,181,68,.35)}',
        text: 'Headline glow: two large text-shadows cost ~11 ms paint at 768 px. Headline is bold enough without it.',
        fix: 'Dropped the glow, kept 800 weight.', commit: 'perf(hero): remove headline text-shadow',
      },
      {
        id: 'f-rel', reviewer: 'sec', builder: 'nav', task: 'build-nav', vp: 1280, sel: '.header .btn', severity: 'medium',
        css: '',
        text: 'Header “Résumé” opens a new tab without rel — add rel="noreferrer".',
        fix: '+ rel="noreferrer" on the Résumé link.', commit: 'sec(nav): rel=noreferrer on résumé link',
      },
      {
        id: 'f-mobile', reviewer: 'a11y', builder: 'hero', task: 'build-hero', vp: 375, sel: '.hero__name', severity: 'high',
        css: '@media (max-width:720px){#top .hero__name{white-space:nowrap;font-size:64px}}',
        text: '375 px: headline too long — “Anapuram.” runs off screen and gets clipped.',
        fix: 'Let the name wrap and use the clamp() size.', commit: 'fix(hero): let the headline wrap on mobile',
      },
    ],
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
  const cursor = (t, agent, sel, act = 'move', x, y) =>
    push(t, 'cursor', { agent, to: { sel, ...(x != null ? { x } : {}), ...(y != null ? { y } : {}) }, act })
  const say = (t, agent, text, to, kind = 'chat') => push(t, 'say', { agent, ...(to ? { to } : {}), text, kind })
  const commit = (t, agent, message) => push(t, 'commit', { sha: sha(), agent, message })

  const tasks = [
    ...plan.order.map((k) => ({ id: `build-${k}`, title: agents.find((a) => a.id === k).name.replace(' builder', ''), agent: k })),
    { id: 'style-tokens', title: 'Style', agent: 'style' },
  ]

  // ---------- Plan (0 – 2 s) ----------
  push(0, 'viewport', { width: 1280 })
  push(0, 'camera', { sel: '#top', zoom: 'page' })
  for (const s of sections) push(0, 'section', { section: s.key, state: 'empty' })
  cursor(120, 'orch', '#top', 'move', 0.5, 0.3)
  plan.commands.forEach((c, i) => say(200 + i * 330, 'orch', c, 'all', 'command'))
  tasks.forEach((task, i) => push(500 + i * 120, 'task', { task: task.id, status: 'assigned' }))
  cursor(900, 'orch', '#experience', 'select', 0.3, 0.2)
  cursor(1500, 'orch', '#projects', 'select', 0.3, 0.2)

  // ---------- Parallel build (2 – 8 s) ----------
  push(2000, 'camera', { sel: '#top', zoom: 'width' })
  const buildEnd = {}
  plan.order.forEach((key, i) => {
    const start = 2000 + i * 260
    const typeMs = 2300 + rand() * 900
    push(start, 'task', { task: `build-${key}`, status: 'building' })
    cursor(start, key, sectionSel[key], 'move', 0.15, 0.2)
    cursor(start + 420, key, sectionSel[key], 'select', 0.85, 0.85)
    push(start + 450, 'section', { section: key, state: 'wire' })
    const typeAt = start + 1100
    push(typeAt, 'section', { section: key, state: 'type', ms: Math.round(typeMs) })
    spots[key].forEach((sel, j) => cursor(typeAt + (j * typeMs) / spots[key].length, key, sel, 'type', 0.1, 0.5))
    // Flaws are introduced while building (unknowingly).
    for (const f of plan.flaws) if (f.builder === key && f.css && !events.some((e) => e.type === 'flaw' && e.id === f.id)) push(typeAt, 'flaw', { id: f.id, css: f.css, on: true })
    const end = typeAt + typeMs + 80
    push(end, 'section', { section: key, state: 'done' })
    push(end, 'task', { task: `build-${key}`, status: 'review' })
    commit(end + 40, key, `feat(${key}): build ${sections.find((s) => s.key === key).label.replace(/^\d+ · /, '').toLowerCase()}`)
    buildEnd[key] = end
  })
  plan.chatter.forEach(([from, to, text], i) => say(2600 + i * 900, from, text, to))
  push(4300, 'camera', { sel: '#experience', zoom: 'width' })
  push(5700, 'camera', { sel: '#projects', zoom: 'width' })
  push(6900, 'camera', { sel: '#skills', zoom: 'width' })
  const lastBuild = Math.max(...Object.values(buildEnd))
  say(lastBuild + 100, 'orch', `All 7 sections in. Style agent: go.`, 'style', 'command')

  // ---------- Style (8 – 10 s) ----------
  const st = Math.max(8000, lastBuild + 150)
  push(st, 'task', { task: 'style-tokens', status: 'building' })
  push(st, 'camera', { sel: '#top', zoom: 'width' })
  cursor(st, 'style', '.hero__name', 'select', 0.2, 0.5)
  say(st + 150, 'style', 'Fonts: Plus Jakarta Sans for text, DM Mono for labels.', 'all')
  push(st + 600, 'style', { layer: 'fonts' })
  cursor(st + 800, 'style', '.eyebrow', 'click', 0.5, 0.5)
  say(st + 900, 'style', 'Colours: --accent #F5B544 on #0B0D12, existing tokens only.', 'all')
  push(st + 1200, 'style', { layer: 'colors' })
  cursor(st + 1350, 'style', '.hero__actions .btn--primary', 'click', 0.5, 0.5)
  push(st + 1700, 'task', { task: 'style-tokens', status: 'review' })
  commit(st + 1750, 'style', 'style: apply type + colour tokens')

  // ---------- Review at 1280 → 768 → 375 (10 – 15 s) ----------
  const rv = 10000
  say(rv, 'orch', `Review round 1: ${plan.reviewers.map((r) => agents.find((a) => a.id === r).name.replace(' reviewer', '')).join(' → ')}.`, 'all', 'command')
  const widths = [1280, 768, 375]
  const vpAt = { 1280: rv, 768: rv + 1700, 375: rv + 3300 }
  for (const w of widths) push(vpAt[w], 'viewport', { width: w })
  const roam = ['#top', '#experience', '#projects', '#contact', '.header', '#skills']
  plan.reviewers.forEach((r, ri) => {
    for (const w of widths) {
      for (let k = 0; k < 2; k++) {
        cursor(vpAt[w] + 150 + ri * 220 + k * 650, r, roam[(ri * 2 + k + w) % roam.length], 'move', 0.3 + ri * 0.2, 0.25)
      }
    }
  })
  const flagged = new Map()
  plan.flaws.forEach((f, i) => {
    const sameVp = plan.flaws.filter((g, j) => g.vp === f.vp && j < i).length
    const t = vpAt[f.vp] + 750 + sameVp * 520
    push(t - 300, 'camera', { sel: f.sel, zoom: 'width' })
    cursor(t - 300, f.reviewer, f.sel, 'select', 0.5, 0.5)
    push(t, 'comment', { id: f.id, agent: f.reviewer, sel: f.sel, severity: f.severity, text: f.text, viewport: f.vp })
    say(t + 50, f.reviewer, f.text, f.builder, 'review')
    push(t + 80, 'task', { task: f.task, status: 'rework' })
    flagged.set(f.task, true)
  })
  const passAt = rv + 4700
  for (const task of tasks) if (!flagged.has(task.id)) push(passAt, 'task', { task: task.id, status: 'done' })
  say(passAt, plan.reviewers[0], `${tasks.length - flagged.size} of ${tasks.length} tasks pass at all 3 widths. Sent ${plan.flaws.length} issues back.`, 'orch')

  // ---------- Rework (15 – 17.5 s) ----------
  const order = [...plan.flaws].sort((a, b) => (a.vp === 375 ? -1 : b.vp === 375 ? 1 : 0))
  let rt = 15000
  let vpNow = 375
  for (const f of order) {
    if (f.vp !== 375 && vpNow === 375) {
      push(rt, 'viewport', { width: 1280 })
      vpNow = 1280
      rt += 350
    }
    push(rt, 'camera', { sel: f.sel, zoom: 'width' })
    cursor(rt, f.builder, f.sel, 'type', 0.3, 0.5)
    if (f.css) push(rt + 350, 'flaw', { id: f.id, css: f.css, on: false })
    say(rt + 100, f.builder, f.fix, f.reviewer, 'fix')
    commit(rt + 380, f.builder, f.commit)
    cursor(rt + 420, f.reviewer, f.sel, 'select', 0.6, 0.5)
    push(rt + 520, 'resolve', { id: f.id, agent: f.reviewer, text: 'Re-checked — fixed.' })
    rt += 600
  }
  for (const task of flagged.keys()) {
    push(rt, 'task', { task, status: 'review' })
    push(rt + 350, 'task', { task, status: 'done' })
  }

  // ---------- Ship (17.5 – 19 s) ----------
  const sh = 17500
  push(sh, 'camera', { sel: '#top', zoom: 'page' })
  cursor(sh, 'orch', '#top', 'click', 0.5, 0.2)
  say(sh + 50, 'orch', 'All reviewers green at 1280 · 768 · 375. Shipping.', 'all', 'command')
  commit(sh + 150, 'orch', 'release: portfolio v1')
  push(sh + 400, 'scores', {})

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
      { id: 'build', label: 'Build', t: 2000 },
      { id: 'style', label: 'Style', t: st },
      { id: 'review', label: 'Review', t: rv },
      { id: 'rework', label: 'Rework', t: 15000 },
      { id: 'ship', label: 'Ship', t: sh },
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

writeFileSync(OUT, formatLog(log) + '\n')
console.log(`wrote ${OUT} (${log.chapters[0].runs.map((r) => `${r.brief}: ${r.events.length} events`).join(', ')})`)
