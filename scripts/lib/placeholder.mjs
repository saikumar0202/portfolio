// Shared by make-placeholder-log.mjs (simulated data) and capture-to-build-log.mjs (a real
// recorded run): the agent roster, sections, briefs, the simulated choreography and the
// motion rules every run must pass (checkMotion).
//
// Choreography rules (checked by checkMotion() before anything is written):
//  - the camera only moves between phases / section stops, and holds >= 1.5 s after each move
//  - at most 3 agents move at the same time; a builder constructing an on-camera section
//    (its 'type' build window, t0 .. t0 + ms) counts as moving for the whole window
//  - each on-camera builder glides in once, >= 1 s before its window, and has no cursor
//    events inside it (the renderer drives its cursor while it constructs the section)
//  - each agent's glides are >= 1 s apart, so cursors never zigzag or teleport
//  - says are >= 900 ms apart (the UI shows one chatter line); no 'wire' states

export const DURATION = 19200 // the UI adds a 1 s handoff, so ~20 s on screen
export const CAMERA_MS = 800
export const MIN_HOLD = 1500 // every camera / viewport stop holds >= 1.5 s after its 800 ms move
export const PLAN_HOLD = 1400 // ...except the plan overview, which starts in place at t = 0
export const GLIDE_MS = 1000
export const MAX_MOVING = 3
export const SAY_GAP = 900 // the UI shows one chatter line, so says are >= 900 ms apart
export const CAPTION_GAP = 1000 // plain-English captions stay up >= 1 s each

// Plain-English caption per phase, for visitors who are not engineers. They describe what the
// replay shows; the agents' own messages (real ones in a recorded run) are never rewritten.
// Shared by both generators so every run carries them in build-log.json.
export function captionsFor(run) {
  const at = Object.fromEntries(run.phases.map((p) => [p.id, p.t]))
  const builders = run.tasks.filter((t) => t.id.startsWith('build-')).length
  const end = run.events.find((e) => e.type === 'scores')?.t ?? at.ship
  // First fix after review starts: a builder's fix line or a non-release commit.
  const fixT = run.events.find((e) => e.t >= at.review && ((e.type === 'say' && e.kind === 'fix') || (e.type === 'commit' && e.agent !== 'orch')))?.t
  const caps = [
    { t: 0, text: 'Planning the page: one task per section' },
    { t: at.build, text: `${builders} builder agents build the sections in parallel` },
    { t: at.style, text: 'A style agent applies the site’s fonts and colours' },
    { t: at.review, text: 'Reviewers check speed, accessibility and security on desktop, tablet and phone' },
  ]
  if (fixT !== undefined) {
    const t = Math.min(fixT, end - CAPTION_GAP)
    if (t >= at.review + CAPTION_GAP) caps.push({ t, text: 'Fixing what the reviewers found, then checking again' })
  }
  caps.push({ t: end, text: 'Done: the agents’ copy passed review. The page you’re about to see is the real site.' })
  return caps.filter((c) => c.t !== undefined).map((c) => ({ t: Math.round(c.t), text: c.text }))
}

export const agents = [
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
export const nameOf = (id) => agents.find((a) => a.id === id).name

export const sections = [
  { key: 'nav', label: 'Header & nav', sel: '.header', agent: 'nav' },
  { key: 'hero', label: 'Hero & quick facts', sel: '#top', agent: 'hero' },
  { key: 'about', label: '01 · About', sel: '#about', agent: 'about' },
  { key: 'experience', label: '02 · Experience', sel: '#experience', agent: 'experience' },
  { key: 'projects', label: '03 · Projects', sel: '#projects', agent: 'projects' },
  { key: 'skills', label: '04 · Skills', sel: '#skills', agent: 'skills' },
  { key: 'contact', label: '05 · Contact & footer', sel: '#contact, .footer', agent: 'contact' },
]

export const briefs = [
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
      'Bold brief: big headline, work up front. 7 sections, one builder each, all working in parallel.',
      'After the build: accessibility, speed and security checks on desktop, tablet and phone.',
    ],
    // Simulated run: chat lines are written in plain English (the recorded Minimal run keeps its real lines).
    styleSay: 'Applying the site’s own fonts and colours. No new styles.',
    reviewSay: 'Checks start: accessibility, then speed, then security, on desktop, tablet and phone.',
    summary: (first, fixed) => `${first} of ${first + fixed} tasks passed first time, ${fixed} after fixes. Every check passes on desktop, tablet and phone.`,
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
          text: 'The tagline is too faint to read (contrast 1.9:1, needs 4.5:1).',
          fix: 'Tagline is readable again: contrast 5.0:1.', commit: 'a11y(hero): tagline contrast to --subtle',
        },
        {
          id: 'f-rel', reviewer: 'sec', builder: 'nav', task: 'build-nav', sel: '.header .btn', severity: 'medium',
          css: '',
          text: 'The Résumé link opens a new tab without the usual safety setting (rel="noreferrer"). Add it.',
          fix: 'Added rel="noreferrer" to the Résumé link.', commit: 'sec(nav): rel=noreferrer on résumé link',
        },
      ],
      768: [
        {
          id: 'f-perf', reviewer: 'perf', builder: 'hero', task: 'build-hero', sel: '.hero__name', severity: 'medium',
          css: '#top .hero__name{text-shadow:0 0 28px rgba(245,181,68,.55),0 0 56px rgba(245,181,68,.35)}',
          text: 'The headline glow slows down drawing the page on tablets (~11 ms a frame). The headline is bold enough without it.',
          fix: 'Removed the glow, kept the heavy font weight.', commit: 'perf(hero): remove headline text-shadow',
        },
      ],
      375: [
        {
          id: 'f-mobile', reviewer: 'a11y', builder: 'hero', task: 'build-hero', sel: '.hero__name', severity: 'high',
          css: '@media (max-width:720px){#top .hero__name{white-space:nowrap;font-size:64px}}',
          text: 'On phones the headline is too long: “Anapuram.” runs off the screen.',
          fix: 'The name wraps onto two lines on phones again.', commit: 'fix(hero): let the headline wrap on mobile',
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

export function buildRun(briefId) {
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
  say(S + 100, 'style', plan.styleSay ?? 'Plus Jakarta Sans + DM Mono, then --accent #F5B544. Existing tokens only.', 'all')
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
  say(R, 'orch', plan.reviewSay ?? `Review: ${plan.reviewers.map(reviewerName).join(' → ')} at 1280 · 768 · 375.`, 'all', 'command')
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
  say(passAt, plan.reviewers[0], plan.summary ? plan.summary(tasks.length - flagged.size, flagged.size) : `${tasks.length - flagged.size} of ${tasks.length} passed first time, ${flagged.size} after rework. All green at 3 widths.`, 'orch')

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

  const run = {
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
  return { ...run, captions: captionsFor(run) }
}

// Fails loudly if a run breaks the motion rules.
export function checkMotion(run, sectionDefs) {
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

  const caps = run.captions ?? []
  if (!caps.length) errs.push('no plain-English captions')
  for (let i = 1; i < caps.length; i++) {
    const gap = caps[i].t - caps[i - 1].t
    if (gap < CAPTION_GAP) errs.push(`caption at ${caps[i].t} ms is only ${gap} ms after the previous one`)
  }

  const last = Math.max(...run.events.map((e) => e.t))
  if (last > run.durationMs) errs.push(`last event at ${last} ms is after durationMs`)
  if (errs.length) throw new Error(`${run.brief}: motion rules broken\n  ${errs.join('\n  ')}`)
  return { buildWindows: buildWindows.length, glides: glideWindows.length, says: says.length, cameraStops: times.length }
}

