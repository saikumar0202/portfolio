#!/usr/bin/env node
// Extracts per-agent token usage from the Claude Code session transcripts and prices it.
//
// Usage: node recordings/v1-minimal/tools/usage.mjs <session-transcript.jsonl> <subagents-dir> <agent-map.json>
//
// - Every assistant API response in a transcript carries `message.usage` exactly as the API
//   reported it (input, output, cache write 5m/1h, cache read) and `message.model`.
//   A response with several content blocks is written as several lines with the same
//   `message.id`, so rows are de-duplicated by message id.
// - Writes usage/<agent>.jsonl (one row per API response: ts, model, usage — no content)
//   and usage/summary.json (per-agent totals, cost, price table and its source).
// - The orchestrator's share is the main session transcript between the run's start and end
//   events in events.jsonl; the whole session (incl. writing the converter) is reported separately.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const [mainPath, subDir, mapPath] = process.argv.slice(2)
const R = fileURLToPath(new URL('..', import.meta.url))
const agentMap = JSON.parse(readFileSync(mapPath, 'utf8'))

// $ per million tokens. Source: Anthropic list prices as given in the claude-api skill
// bundled with Claude Code 2.1.332 (models table "cached: 2026-11-03"; prompt-caching.md:
// cache writes 1.25x input for the 5-minute TTL and 2x for the 1-hour TTL; cache reads
// $0.20 on Opus 5.5 and $0.10 on Sonnet 5.5; 0.1x input elsewhere).
const PRICES = {
  'claude-opus-5-5': { input: 4, output: 20, cacheWrite5m: 5, cacheWrite1h: 8, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheWrite5m: 2.5, cacheWrite1h: 4, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheWrite5m: 0.125, cacheWrite1h: 0.2, cacheRead: 0.01 },
}
const PRICE_SOURCE =
  'Anthropic first-party list prices from the claude-api skill bundled with Claude Code 2.1.332 (models table cached 2026-11-03; cache write = 1.25x input for 5-min TTL, 2x for 1-h TTL; cache read $0.20/MTok Opus 5.5, $0.10/MTok Sonnet 5.5). Prices in USD per million tokens.'

function rows(file, from, to) {
  const byId = new Map()
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue
    let l
    try { l = JSON.parse(line) } catch { continue }
    const m = l.message
    if (l.type !== 'assistant' || !m?.usage || !m.id) continue
    if (m.model === '<synthetic>') continue
    if (from && (l.timestamp < from || l.timestamp > to)) continue
    byId.set(m.id, { ts: l.timestamp, model: m.model, id: m.id, usage: m.usage })
  }
  return [...byId.values()].sort((a, b) => a.ts.localeCompare(b.ts))
}

function cost(r) {
  const p = PRICES[r.model]
  if (!p) throw new Error(`no price for model ${r.model}`)
  const u = r.usage
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0
  const w5m = u.cache_creation?.ephemeral_5m_input_tokens ?? (u.cache_creation_input_tokens ?? 0) - w1h
  return (
    (u.input_tokens * p.input + u.output_tokens * p.output + w5m * p.cacheWrite5m + w1h * p.cacheWrite1h + (u.cache_read_input_tokens ?? 0) * p.cacheRead) / 1e6
  )
}

function total(list) {
  const t = { responses: list.length, models: [...new Set(list.map((r) => r.model))], inputTokens: 0, outputTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 0, costUsd: 0, firstTs: list[0]?.ts, lastTs: list.at(-1)?.ts }
  for (const r of list) {
    const u = r.usage
    const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0
    t.inputTokens += u.input_tokens
    t.outputTokens += u.output_tokens
    t.cacheWrite1hTokens += w1h
    t.cacheWrite5mTokens += u.cache_creation?.ephemeral_5m_input_tokens ?? (u.cache_creation_input_tokens ?? 0) - w1h
    t.cacheReadTokens += u.cache_read_input_tokens ?? 0
    t.costUsd += cost(r)
  }
  t.costUsd = +t.costUsd.toFixed(4)
  t.activeMs = list.length ? Date.parse(t.lastTs) - Date.parse(t.firstTs) : 0
  return t
}

const events = readFileSync(join(R, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const runStart = events.find((e) => e.type === 'run' && e.status === 'start').ts
const runEnd = events.findLast((e) => e.type === 'run' && e.status === 'end')?.ts ?? new Date().toISOString()

mkdirSync(join(R, 'usage'), { recursive: true })
const perAgent = {}
const dump = (name, list) => writeFileSync(join(R, 'usage', `${name}.jsonl`), list.map((r) => JSON.stringify(r)).join('\n') + '\n')

for (const f of readdirSync(subDir).filter((f) => f.endsWith('.jsonl'))) {
  const id = f.replace(/^agent-/, '').replace(/\.jsonl$/, '')
  const name = agentMap[id]
  if (!name) continue // subagents that are not part of the recorded run (e.g. converter work)
  const list = rows(join(subDir, f))
  dump(name, list)
  perAgent[name] = total(list)
}
const orchRows = rows(mainPath, runStart, runEnd)
dump('orch', orchRows)
perAgent.orch = total(orchRows)

const sessionRows = rows(mainPath)
const sum = (o, k) => Object.values(o).reduce((a, t) => a + t[k], 0)
const run = {
  start: runStart,
  end: runEnd,
  wallMs: Date.parse(runEnd) - Date.parse(runStart),
  inputTokens: sum(perAgent, 'inputTokens'),
  outputTokens: sum(perAgent, 'outputTokens'),
  cacheWrite5mTokens: sum(perAgent, 'cacheWrite5mTokens'),
  cacheWrite1hTokens: sum(perAgent, 'cacheWrite1hTokens'),
  cacheReadTokens: sum(perAgent, 'cacheReadTokens'),
  costUsd: +sum(perAgent, 'costUsd').toFixed(4),
}
const summary = {
  prices: PRICES,
  priceSource: PRICE_SOURCE,
  method: 'Sum over every API response of usage x list price (input, output, cache writes by TTL, cache reads). Usage copied unchanged from message.usage in the Claude Code transcripts; rows de-duplicated by message id.',
  run,
  perAgent,
  orchestratorSessionTotal: { note: 'This (orchestrator) session from its first to its last API response, run + set-up + converter/QA work so far. get_session reports no cost_usd for this session.', ...total(sessionRows) },
}
writeFileSync(join(R, 'usage', 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
console.log(JSON.stringify({ run, perAgent: Object.fromEntries(Object.entries(perAgent).map(([k, t]) => [k, { model: t.models.join(','), in: t.inputTokens, out: t.outputTokens, w: t.cacheWrite5mTokens + t.cacheWrite1hTokens, r: t.cacheReadTokens, usd: t.costUsd }])) }, null, 1))
