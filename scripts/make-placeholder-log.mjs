#!/usr/bin/env node
// Dev tooling: writes a fully SIMULATED build log (both placeholder briefs, labelled
// "simulated") for working on the replay without a recording. It never touches the real log:
// by default it writes scripts/.out/build-log.placeholder.json (git-ignored).
//
//   node scripts/make-placeholder-log.mjs                 -> scripts/.out/build-log.placeholder.json
//   node scripts/make-placeholder-log.mjs --out <file>    -> <file>
//
// Writing over src/intro/build-log.json (the real recorded run the site ships) is refused unless
// --overwrite-real-log is given as well; restore it with `node scripts/capture-to-build-log.mjs`.
// The roster, choreography and motion rules live in lib/placeholder.mjs.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatLog } from './lib/format-log.mjs'
import { agents, sections, briefs, buildRun, checkMotion } from './lib/placeholder.mjs'

const REAL = fileURLToPath(new URL('../src/intro/build-log.json', import.meta.url))
const args = process.argv.slice(2)
const outArg = args.includes('--out') ? args[args.indexOf('--out') + 1] : null
if (args.includes('--out') && !outArg) throw new Error('--out needs a file path')
const OUT = outArg ? resolve(outArg) : fileURLToPath(new URL('./.out/build-log.placeholder.json', import.meta.url))
if (OUT === REAL && !args.includes('--overwrite-real-log')) {
  console.error(`refusing to overwrite the real recorded log ${REAL} with simulated data (add --overwrite-real-log if you really mean it)`)
  process.exit(1)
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
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, formatLog(log) + '\n')
for (const s of stats) console.log(`  ${s.brief}: ${s.events} events, ${s.buildWindows} build windows, ${s.glides} glides, ${s.says} says, ${s.cameraStops} camera/viewport stops`)
console.log(`wrote ${OUT} (simulated, dev only); motion rules OK`)
