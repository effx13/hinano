import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

// Gzipped size budgets in kilobytes. The build fails when a file grows past its budget.
const budgets = [
  ['dist/hinano.js', 16],
  ['dist/hinano-ui.js', 50],
  ['dist/index.js', 4],
  ['dist/plugins/elements.panel.js', 12],
  ['dist/plugins/network.panel.js', 9],
  ['dist/plugins/resources.panel.js', 10],
  ['dist/plugins/sources.panel.js', 11],
  ['dist/plugins/performance.panel.js', 5],
  ['dist/plugins/issues.panel.js', 4],
  ['dist/plugins/info.panel.js', 4],
]

let failed = false

for (const [file, limit] of budgets) {
  const size = gzipSync(readFileSync(file), { level: 9 }).length / 1024
  const ok = size <= limit
  failed ||= !ok
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file} ${size.toFixed(1)} kB gzip (budget ${limit} kB)`)
}

if (failed) process.exit(1)
