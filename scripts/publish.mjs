// node scripts/publish.mjs [--dry-run]: publishes every public package whose version is not on npm yet.
//
// Packages are packed with pnpm, which resolves the `workspace:` and `catalog:` ranges, and published
// with the npm CLI, which authenticates through trusted publishing (OIDC) and attaches provenance.
// Set NPM_TOKEN to publish with a token instead, as the first release of a new package needs.
// `changeset tag` then creates the git tags, and reports them to changesets/action.
import { spawnSync } from 'node:child_process'
import { globSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const dryRun = process.argv.includes('--dry-run')
const registry = 'https://registry.npmjs.org/'
const work = mkdtempSync(join(tmpdir(), 'hinano-publish-'))

const env = { ...process.env, NPM_CONFIG_USERCONFIG: join(work, 'npmrc') }
// An empty or placeholder token would be sent instead of the OIDC exchange.
delete env.NODE_AUTH_TOKEN
if (process.env.NPM_TOKEN) {
  env.NODE_AUTH_TOKEN = process.env.NPM_TOKEN
  writeFileSync(env.NPM_CONFIG_USERCONFIG, '//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}\n')
} else {
  writeFileSync(env.NPM_CONFIG_USERCONFIG, '')
}

// npm and pnpm are .cmd shims on Windows, which only a shell can start.
function spawn(command, args, options) {
  if (process.platform !== 'win32') return spawnSync(command, args, options)
  const line = [command, ...args].map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)).join(' ')
  return spawnSync(line, { ...options, shell: true })
}

function run(command, args, options = {}) {
  return spawn(command, args, { encoding: 'utf8', env, ...options })
}

function isPublished(name, version) {
  const result = run('npm', ['view', `${name}@${version}`, 'version', '--registry', registry])
  if (result.status === 0) return result.stdout.trim() !== ''
  if (/E404/.test(result.stderr)) return false
  throw new Error(`npm view ${name}@${version} failed:\n${result.stderr}`)
}

function pack(dir, destination) {
  const result = run('pnpm', ['pack', '--pack-destination', destination], { cwd: dir })
  if (result.status !== 0) throw new Error(`pnpm pack failed in ${dir}:\n${result.stderr}`)
  const tarball = readdirSync(destination).find((file) => file.endsWith('.tgz'))
  return join(destination, tarball)
}

const [major, minor, patch] = run('npm', ['--version']).stdout.trim().split('.').map(Number)
if (major < 11 || (major === 11 && (minor < 5 || (minor === 5 && patch < 1))))
  throw new Error(`Trusted publishing needs npm 11.5.1 or newer, found ${major}.${minor}.${patch}`)

const packages = globSync('{packages,plugins}/*/package.json')
  .map((file) =>
    Object.assign(JSON.parse(readFileSync(file, 'utf8')), { dir: resolve(dirname(file)) }),
  )
  .filter((pkg) => !pkg.private)
  .sort((a, b) => a.name.localeCompare(b.name))

let failed = 0
let published = 0

try {
  console.log(
    `${dryRun ? 'Dry run: ' : ''}publishing with ${env.NODE_AUTH_TOKEN ? 'NPM_TOKEN' : 'trusted publishing (OIDC)'}`,
  )
  for (const [index, { dir, name, version }] of packages.entries()) {
    if (isPublished(name, version)) {
      console.log(`skip ${name}@${version} (already on npm)`)
      continue
    }
    const tarball = pack(dir, join(work, String(index)))
    const args = ['publish', tarball, '--access', 'public', '--registry', registry]
    if (dryRun) args.push('--dry-run')
    const result = run('npm', args, { stdio: 'inherit' })
    if (result.status === 0) {
      published++
      console.log(`${dryRun ? 'would publish' : 'published'} ${name}@${version}`)
    } else {
      failed++
      console.error(`FAILED ${name}@${version}`)
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}

console.log(`${published} ${dryRun ? 'would be published' : 'published'}, ${failed} failed`)
if (failed > 0) process.exit(1)
if (dryRun) process.exit(0)

// Tags every version that has no tag yet and writes them to CHANGESETS_OUTPUT for changesets/action.
const tagged = spawn('pnpm', ['exec', 'changeset', 'tag'], { stdio: 'inherit' })
process.exit(tagged.status ?? 1)
