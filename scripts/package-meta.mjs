// node scripts/package-meta.mjs [dir...]: sets the shared npm metadata on every published package.
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, sep } from 'node:path'

const repo = 'https://github.com/effx13/hinano'
const files =
  process.argv.length > 2
    ? process.argv.slice(2).map((dir) => `${dir.replace(/\/+$/, '')}/package.json`)
    : globSync('{packages,plugins}/*/package.json')

for (const file of files) {
  const pkg = JSON.parse(readFileSync(file, 'utf8'))
  if (pkg.private) continue
  const meta = {
    homepage: 'https://effx13.github.io/hinano/',
    bugs: `${repo}/issues`,
    repository: {
      type: 'git',
      url: `git+${repo}.git`,
      directory: dirname(file).split(sep).join('/'),
    },
    keywords: [
      ...new Set([
        'hinano',
        'devtools',
        'mobile',
        'debug',
        ...(pkg.name === '@hinano/devtools' ? ['console', 'eruda', 'bookmarklet', 'ios'] : []),
        ...(pkg.keywords ?? []).filter((word) => !['console', 'eruda'].includes(word)),
      ]),
    ],
  }
  const out = {}
  for (const [key, value] of Object.entries(pkg)) {
    if (key in meta) continue
    out[key] = value
    if (key === 'license') Object.assign(out, meta)
  }
  writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`)
}
