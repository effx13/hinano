import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dist = 'dist'
const RELATIVE = /(\bfrom\s+|\bimport\()(['"])(\.{1,2}\/[^'"]+)\2/g
const DEFAULT_EXPORT = /^export default (\w+);$/m
const TYPE_REEXPORT = /^export type \{([^}]+)\} from (['"][^'"]+['"]);\n/gm

function withExtension(code, extension) {
  return code
    .split('\n')
    .map((line) =>
      /^\s*(\*|\/\*|\/\/)/.test(line)
        ? line
        : line.replace(
            RELATIVE,
            (_, lead, quote, path) => `${lead}${quote}${path}${extension}${quote}`,
          ),
    )
    .join('\n')
}

// A chunk that only has a default export is emitted as `module.exports = value`.
function exportAssignment(code, name) {
  const members = []
  const body = code.replace(TYPE_REEXPORT, (_, names, from) => {
    for (const item of names.split(',')) {
      const [source, alias = source] = item.trim().split(/\s+as\s+/)
      members.push(`    export type ${alias} = import(${from}).${source};`)
    }
    return ''
  })
  const merged = members.length ? `declare namespace ${name} {\n${members.join('\n')}\n}\n` : ''
  return body.replace(DEFAULT_EXPORT, `${merged}export = ${name};`)
}

for (const file of readdirSync(dist)) {
  if (!file.endsWith('.d.ts')) continue
  const name = file.slice(0, -'.d.ts'.length)
  const source = readFileSync(join(dist, file), 'utf8')
  if (/from '\.\/[^']+\.js'/.test(source)) continue

  const cjsFile = join(dist, `${name}.cjs`)
  const defaultName = DEFAULT_EXPORT.exec(source)?.[1]
  const assigned =
    defaultName && existsSync(cjsFile) && /^module\.exports = /m.test(readFileSync(cjsFile, 'utf8'))

  const commonjs = withExtension(assigned ? exportAssignment(source, defaultName) : source, '.cjs')
  writeFileSync(join(dist, `${name}.d.cts`), commonjs.replace(`${file}.map`, `${name}.d.cts.map`))
  writeFileSync(join(dist, file), withExtension(source, '.js'))

  const mapFile = join(dist, `${file}.map`)
  if (existsSync(mapFile)) {
    const map = JSON.parse(readFileSync(mapFile, 'utf8'))
    writeFileSync(
      join(dist, `${name}.d.cts.map`),
      JSON.stringify({ ...map, file: `${name}.d.cts` }),
    )
  }
}
