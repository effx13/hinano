import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

// Gzipped size budgets in kilobytes. The build fails when a file grows past its budget.
const budgets = [
  ['dist/noah.js', 20],
  ['dist/noah-ui.js', 80],
  ['dist/index.js', 40],
]

let failed = false

for (const [file, limit] of budgets) {
  const size = gzipSync(readFileSync(file), { level: 9 }).length / 1024
  const ok = size <= limit
  failed ||= !ok
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file} ${size.toFixed(1)} kB gzip (budget ${limit} kB)`)
}

if (failed) process.exit(1)
