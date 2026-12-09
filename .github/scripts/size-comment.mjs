// Renders the bundle size comment from two `size.mjs --json` reports.
// The reports come from a pull request build, so every field is validated before it is used.
import { readFileSync, statSync } from 'node:fs'

const MARKER = '<!-- hinano-size -->'
const MAX_REPORT_BYTES = 64 * 1024
const MAX_FILES = 100
const FILE_NAME = /^dist\/[\w.-]+(?:\/[\w.-]+)*\.js$/

function option(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? undefined : process.argv[index + 1]
}

function bytes(value) {
  if (value === null) return null
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('size is not a byte count')
  return value
}

function readReport(path) {
  if (statSync(path).size > MAX_REPORT_BYTES) throw new Error(`${path} is too large`)
  const { files } = JSON.parse(readFileSync(path, 'utf8'))
  if (!Array.isArray(files) || files.length > MAX_FILES) throw new Error(`${path} is malformed`)
  return files.map((entry) => {
    if (typeof entry.file !== 'string' || entry.file.length > 120 || !FILE_NAME.test(entry.file))
      throw new Error(`${path} has an invalid file name`)
    const budget = bytes(entry.budget)
    if (budget === null) throw new Error(`${path} has an invalid budget`)
    return {
      file: entry.file,
      budget,
      raw: bytes(entry.raw),
      gzip: bytes(entry.gzip),
      brotli: bytes(entry.brotli),
    }
  })
}

function readOptionalReport(path) {
  try {
    return readReport(path)
  } catch {
    return []
  }
}

function kB(value) {
  return value === null ? '-' : `${(value / 1024).toFixed(2)} kB`
}

function signed(value) {
  if (value === 0) return '0 B'
  return `${value > 0 ? '+' : '-'}${Math.abs(value).toLocaleString('en-US')} B`
}

function diff(base, head) {
  if (head === null) return base === null ? '-' : 'removed'
  if (base === null) return 'new'
  const delta = head - base
  if (delta === 0) return '0 B'
  const percent =
    base === 0 ? '' : ` (${delta > 0 ? '+' : ''}${((delta / base) * 100).toFixed(2)}%)`
  return `${signed(delta)}${percent}`
}

function status(entry) {
  if (entry.gzip === null) return 'missing'
  const used = `${((entry.gzip / entry.budget) * 100).toFixed(1)}%`
  return entry.gzip <= entry.budget ? `ok (${used})` : `**over budget** (${used})`
}

function total(entries, key) {
  return entries.reduce((sum, entry) => sum + (entry?.[key] ?? 0), 0)
}

function render(head, base, sha) {
  const baseByFile = new Map(base.map((entry) => [entry.file, entry]))
  const pairs = head.map((entry) => [entry, baseByFile.get(entry.file)])
  const hasBase = base.some((entry) => entry.gzip !== null)

  const rows = pairs.map(
    ([entry, before]) =>
      `| \`${entry.file}\` | ${kB(before?.gzip ?? null)} | ${kB(entry.gzip)} | ${diff(before?.gzip ?? null, entry.gzip)} | ${kB(entry.budget)} | ${status(entry)} |`,
  )
  const detailRows = pairs.map(
    ([entry, before]) =>
      `| \`${entry.file}\` | ${kB(entry.raw)} | ${diff(before?.raw ?? null, entry.raw)} | ${kB(entry.brotli)} | ${diff(before?.brotli ?? null, entry.brotli)} |`,
  )

  const comparable = pairs.filter(([entry, before]) => entry.gzip !== null && before?.gzip != null)
  const headTotal = total(head, 'gzip')
  const comparedHead = total(
    comparable.map(([entry]) => entry),
    'gzip',
  )
  const comparedBase = total(
    comparable.map(([, before]) => before),
    'gzip',
  )
  const scope =
    comparable.length === head.length ? '' : ` for the ${comparable.length} files in both builds`
  const over = head.filter((entry) => entry.gzip !== null && entry.gzip > entry.budget).length
  const missing = head.filter((entry) => entry.gzip === null).length

  const summary = [
    hasBase
      ? `Total gzip${scope}: ${kB(comparedBase)} → ${kB(comparedHead)} (${diff(comparedBase, comparedHead)}).`
      : `Total gzip: ${kB(headTotal)}. The base build has no sizes to compare with.`,
    over === 0
      ? 'Every file is within its budget.'
      : `**${over} ${over === 1 ? 'file is' : 'files are'} over budget.**`,
    missing === 0 ? '' : `${missing} ${missing === 1 ? 'file was' : 'files were'} not built.`,
  ]
    .filter(Boolean)
    .join(' ')

  return [
    MARKER,
    '### Bundle size',
    '',
    summary,
    '',
    '| File | Base | Head | Diff | Budget | Status |',
    '| :--- | ---: | ---: | ---: | ---: | :--- |',
    ...rows,
    '',
    '<details>',
    '<summary>Raw and brotli sizes</summary>',
    '',
    '| File | Raw | Diff | Brotli | Diff |',
    '| :--- | ---: | ---: | ---: | ---: |',
    ...detailRows,
    '',
    '</details>',
    '',
    `<sub>Gzip at level 9, as measured by <code>packages/devtools/scripts/size.mjs</code>${/^[0-9a-f]{40}$/.test(sha ?? '') ? `, for ${sha}` : ''}.</sub>`,
    '',
  ].join('\n')
}

const headPath = option('head')
const basePath = option('base')
if (!headPath)
  throw new Error('usage: size-comment.mjs --head <json> [--base <json>] [--sha <sha>]')

process.stdout.write(
  render(readReport(headPath), basePath ? readOptionalReport(basePath) : [], option('sha')),
)
