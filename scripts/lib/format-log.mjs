// Serialises build-log.json with one event / task / phase per line, so a
// re-recorded run produces a readable diff.
const ONE_LINE = new Set(['events', 'tasks', 'phases', 'scores', 'agents', 'sections', 'briefs'])

export function formatLog(value, indent = '', key = '') {
  const next = indent + '  '
  if (Array.isArray(value)) {
    if (!value.length) return '[]'
    if (ONE_LINE.has(key)) return `[\n${value.map((v) => next + JSON.stringify(v)).join(',\n')}\n${indent}]`
    return `[\n${value.map((v) => next + formatLog(v, next)).join(',\n')}\n${indent}]`
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
    if (!entries.length) return '{}'
    return `{\n${entries.map(([k, v]) => `${next}${JSON.stringify(k)}: ${formatLog(v, next, k)}`).join(',\n')}\n${indent}}`
  }
  return JSON.stringify(value)
}
