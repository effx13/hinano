// Run in a published package after tsc: copies the type declarations it takes from private workspace
// packages to dist/internal, and points every import at a file, as moduleResolution nodenext needs.
// See bundledEntries.
import {
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { bundledEntries, publicNames, readPackage } from '../src/index.ts'

const SPECIFIER =
  /\/\*[\s\S]*?\*\/|\/\/.*|(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\bdeclare module\s+)(['"])([^'"]+)\2/g
const DEFAULT_EXPORT = /^export default |\bas default\b/m

const dist = resolve('dist')
const own = readPackage()
const published = new Set([own.name, ...Object.keys(own.dependencies ?? {})])
const outputs = new Map()

const posix = (path) => path.split(sep).join('/')
const outputOf = (file, dir) =>
  join(
    dist,
    'internal',
    readPackage(dir).name.slice('@hinano/'.length),
    relative(join(dir, 'dist'), file),
  )

function importPath(from, to) {
  const path = posix(relative(dirname(from), to)).replace(/\.d\.ts$/, '.js')
  return path.startsWith('.') ? path : `./${path}`
}

function typesOf(specifier, dir) {
  const [, name, subpath] = /^(@hinano\/[^/]+)(\/.*)?$/.exec(specifier)
  const target = realpathSync(join(dir, 'node_modules', name))
  const { exports } = readPackage(target)
  const exact = exports[`.${subpath ?? ''}`]
  const types = exact ? exact.types : exports['./*'].types.replaceAll('*', subpath.slice(1))
  return { file: resolve(target, types), dir: target }
}

function relativeTypes(specifier, file) {
  const path = resolve(dirname(file), specifier.replace(/\.js$/, ''))
  return [`${path}.d.ts`, join(path, 'index.d.ts')].find((item) => existsSync(item))
}

// Adds a declaration file and everything it imports to outputs, and returns where it goes.
function add(file, dir, output = outputOf(file, dir)) {
  if (outputs.has(file)) return outputs.get(file).output
  const entry = { output, code: '' }
  outputs.set(file, entry)

  const rename = (specifier) => {
    if (specifier in publicNames) return publicNames[specifier]
    if (specifier.startsWith('.')) {
      const target = relativeTypes(specifier, file)
      if (!target) throw new Error(`${file} imports ${specifier}, which has no types`)
      return importPath(output, add(target, dir, dir === process.cwd() ? target : undefined))
    }
    const name = specifier.split('/', 2).join('/')
    if (!specifier.startsWith('@hinano/') || published.has(name)) return specifier
    const target = typesOf(specifier, dir)
    return importPath(output, add(target.file, target.dir))
  }

  entry.code = readFileSync(file, 'utf8')
    .replace(/^\/\/# sourceMappingURL=.*\n?/m, '')
    .replace(SPECIFIER, (match, lead, quote, specifier) =>
      lead ? `${lead}${quote}${rename(specifier)}${quote}` : match,
    )
  return output
}

const bundled = bundledEntries()
for (const [subpath, { types }] of Object.entries(own.exports)) {
  if (!types || bundled.some(({ path }) => subpath === `./${path}`)) continue
  add(resolve(types), process.cwd(), resolve(types))
}

const entries = bundled.map(({ path, dir, types }) => {
  const output = join(dist, `${path}.d.ts`)
  const from = importPath(output, add(types, dir))
  const code = DEFAULT_EXPORT.test(readFileSync(types, 'utf8'))
    ? `export * from '${from}'\nexport { default } from '${from}'\n`
    : `export * from '${from}'\n`
  return { output, code }
})

for (const file of globSync('dist/**/*.d.ts{,.map}')) rmSync(file)
for (const { output, code } of [...outputs.values(), ...entries]) {
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, code)
}
