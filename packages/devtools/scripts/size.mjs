import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, gzipSync } from 'node:zlib'

// Gzipped size budgets in kilobytes. The build fails when a file grows past its budget.
const budgets = [
  ['dist/hinano.js', 16],
  ['dist/hinano-ui.js', 51],
  ['dist/index.js', 4],
  ['dist/plugins/elements.panel.js', 12],
  ['dist/plugins/network.panel.js', 9],
  ['dist/plugins/resources.panel.js', 10],
  ['dist/plugins/sources.panel.js', 11],
  ['dist/plugins/performance.panel.js', 5],
  ['dist/plugins/issues.panel.js', 4],
  ['dist/plugins/info.panel.js', 4],
]

const args = process.argv.slice(2)
const rootIndex = args.indexOf('--root')
const root = rootIndex === -1 ? '.' : args[rootIndex + 1]

// `--json` reports raw, gzip and brotli bytes for CI and never fails; a file that is missing is reported as null.
if (args.includes('--json')) {
  const files = budgets.map(([file, limit]) => {
    const budget = limit * 1024
    try {
      const source = readFileSync(join(root, file))
      const gzip = gzipSync(source, { level: 9 }).length
      const brotli = brotliCompressSync(source).length
      return { file, budget, raw: source.length, gzip, brotli }
    } catch {
      return { file, budget, raw: null, gzip: null, brotli: null }
    }
  })
  console.log(JSON.stringify({ files }, null, 2))
  process.exit(0)
}

let failed = false

for (const [file, limit] of budgets) {
  const size = gzipSync(readFileSync(join(root, file)), { level: 9 }).length / 1024
  const ok = size <= limit
  failed ||= !ok
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file} ${size.toFixed(1)} kB gzip (budget ${limit} kB)`)
}

if (failed) process.exit(1)
