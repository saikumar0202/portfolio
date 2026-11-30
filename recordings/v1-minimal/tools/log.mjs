#!/usr/bin/env node
// Append one event to recordings/v1-minimal/events.jsonl with a wall-clock timestamp.
// Usage: node recordings/v1-minimal/tools/log.mjs '{"type":"task","agent":"hero","task":"build-hero","status":"building"}'
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const file = fileURLToPath(new URL('../events.jsonl', import.meta.url))
const ev = JSON.parse(process.argv[2])
if (!ev.type || !ev.agent) { console.error('event needs type and agent'); process.exit(1) }
appendFileSync(file, JSON.stringify({ ts: new Date().toISOString(), ...ev }) + '\n')
console.log('logged', ev.type)
