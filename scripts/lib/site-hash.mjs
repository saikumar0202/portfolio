// Fingerprint of everything that ships as the site (sources, public files, build and header
// config), from the working tree. The audit (recordings/v1-minimal/tools/audit-shipped.mjs)
// stores it with the commit it measured; capture-to-build-log.mjs refuses to write scores
// whose fingerprint does not match the tree it is building, so any change to the site needs a
// re-audit. The replay data itself (src/intro/build-log.json) is excluded: it carries the scores.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const SITE_PATHS = ['src', 'public', 'index.html', 'vercel.json', 'package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json']
const EXCLUDE = new Set(['src/intro/build-log.json'])

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })

export function siteFiles(root) {
  return git(root, ['ls-files', '-co', '--exclude-standard', '-z', '--', ...SITE_PATHS])
    .split('\0')
    .filter((f) => f && !EXCLUDE.has(f))
    .sort()
}

export function siteHash(root) {
  const h = createHash('sha256')
  for (const f of siteFiles(root)) {
    h.update(f + '\0')
    h.update(readFileSync(join(root, f)))
    h.update('\0')
  }
  return h.digest('hex')
}

/** Site files that differ from HEAD (uncommitted or untracked), build-log.json excluded. */
export function siteDirty(root) {
  return git(root, ['status', '--porcelain', '--', ...SITE_PATHS])
    .split('\n')
    .filter(Boolean)
    .map((l) => l.slice(3))
    .filter((f) => !EXCLUDE.has(f))
}

export const headSha = (root) => git(root, ['rev-parse', 'HEAD']).trim()
