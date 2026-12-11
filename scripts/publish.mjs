// node scripts/publish.mjs [--dry-run]: publishes every public package whose version is not on npm yet.
//
// Packages are packed with pnpm, which resolves the `workspace:` and `catalog:` ranges, and published
// with the npm CLI, which authenticates through trusted publishing (OIDC) and attaches provenance.
// Packages go out in parallel, each after the workspace packages it depends on, so a failure never
// leaves a package on npm whose dependencies are missing. Failed ones are retried.
// Set NPM_TOKEN to publish with a token instead, as the first release of a new package needs.
// scripts/github-release.mjs then creates one tag and GitHub release for all of them.
import { spawn } from 'node:child_process'
import { globSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const dryRun = process.argv.includes('--dry-run')
const concurrency = 8
const attempts = 3
const retryDelay = 15_000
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
function run(command, args, options = {}) {
  const shell = process.platform === 'win32'
  const line = [command, ...args].map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)).join(' ')
  const child = spawn(shell ? line : command, shell ? [] : args, {
    env,
    shell,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  })
  const result = { status: null, stdout: '', stderr: '' }
  for (const stream of ['stdout', 'stderr']) {
    child[stream].setEncoding('utf8').on('data', (chunk) => (result[stream] += chunk))
  }
  return new Promise((done, reject) => {
    child.on('error', reject)
    child.on('close', (status) => done({ ...result, status }))
  })
}

async function isPublished(name, version) {
  const result = await run('npm', ['view', `${name}@${version}`, 'version', '--registry', registry])
  if (result.status === 0) return result.stdout.trim() !== ''
  if (/E404/.test(result.stderr)) return false
  throw new Error(`npm view ${name}@${version} failed:\n${result.stderr}`)
}

async function pack(dir, destination) {
  const result = await run('pnpm', ['pack', '--pack-destination', destination], { cwd: dir })
  if (result.status !== 0)
    throw new Error(`pnpm pack failed in ${dir}:\n${result.stdout}${result.stderr}`)
  const tarball = readdirSync(destination).find((file) => file.endsWith('.tgz'))
  return join(destination, tarball)
}

let running = 0
const waiting = []

async function limited(task) {
  if (running < concurrency) running++
  else await new Promise((start) => waiting.push(start))
  try {
    return await task()
  } finally {
    const next = waiting.shift()
    if (next) next()
    else running--
  }
}

async function publishOnce({ dir, name, version }) {
  if (await isPublished(name, version)) return 'skipped'
  const destination = join(work, name.replace('/', '-'))
  rmSync(destination, { recursive: true, force: true })
  const tarball = await pack(dir, destination)
  const args = ['publish', tarball, '--access', 'public', '--registry', registry]
  if (dryRun) args.push('--dry-run')
  const result = await run('npm', args)
  if (result.status === 0) return 'published'
  // npm view lags behind, so a version can be on npm before isPublished sees it.
  if (/previously published version/.test(result.stderr)) return 'skipped'
  throw new Error(result.stderr.replace(/^npm (notice|warn).*\n?/gm, '').trim())
}

async function publish(pkg) {
  const id = `${pkg.name}@${pkg.version}`
  const dependencies = await Promise.all(dependenciesOf(pkg).map((name) => tasks.get(name)))
  if (dependencies.includes('failed')) {
    console.error(`FAILED ${id}: a dependency was not published`)
    return 'failed'
  }
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const outcome = await limited(() => publishOnce(pkg))
      if (outcome === 'skipped') console.log(`skip ${id} (already on npm)`)
      else console.log(`${dryRun ? 'would publish' : 'published'} ${id}`)
      return outcome
    } catch (error) {
      console.error(`FAILED ${id} (attempt ${attempt}/${attempts})\n${error.message}`)
      if (attempt < attempts) await sleep(retryDelay * attempt)
    }
  }
  return 'failed'
}

const [major, minor, patch] = (await run('npm', ['--version'])).stdout.trim().split('.').map(Number)
if (major < 11 || (major === 11 && (minor < 5 || (minor === 5 && patch < 1))))
  throw new Error(`Trusted publishing needs npm 11.5.1 or newer, found ${major}.${minor}.${patch}`)

const packages = globSync('{packages,plugins}/*/package.json')
  .map((file) =>
    Object.assign(JSON.parse(readFileSync(file, 'utf8')), { dir: resolve(dirname(file)) }),
  )
  .filter((pkg) => !pkg.private)
  .sort((a, b) => a.name.localeCompare(b.name))

const byName = new Map(packages.map((pkg) => [pkg.name, pkg]))

function dependenciesOf({ dependencies, peerDependencies, optionalDependencies }) {
  const names = Object.keys({ ...dependencies, ...peerDependencies, ...optionalDependencies })
  return names.filter((name) => byName.has(name))
}

function assertAcyclic(pkg, path = []) {
  if (path.includes(pkg.name))
    throw new Error(`Dependency cycle: ${[...path, pkg.name].join(' > ')}`)
  for (const name of dependenciesOf(pkg)) assertAcyclic(byName.get(name), [...path, pkg.name])
}

for (const pkg of packages) assertAcyclic(pkg)

const tasks = new Map()

function schedule(pkg) {
  if (tasks.has(pkg.name)) return
  for (const name of dependenciesOf(pkg)) schedule(byName.get(name))
  tasks.set(pkg.name, publish(pkg))
}

console.log(
  `${dryRun ? 'Dry run: ' : ''}publishing with ${env.NODE_AUTH_TOKEN ? 'NPM_TOKEN' : 'trusted publishing (OIDC)'}`,
)

let outcomes
try {
  for (const pkg of packages) schedule(pkg)
  outcomes = await Promise.all(tasks.values())
} finally {
  rmSync(work, { recursive: true, force: true })
}

const count = (outcome) => outcomes.filter((other) => other === outcome).length
const failed = count('failed')
console.log(
  `${count('published')} ${dryRun ? 'would be published' : 'published'}, ${count('skipped')} skipped, ${failed} failed`,
)
if (failed > 0) process.exit(1)
if (dryRun) process.exit(0)

// changesets/action expects this file. No tags in it: the packages share one, made with the release.
if (process.env.CHANGESETS_OUTPUT) writeFileSync(process.env.CHANGESETS_OUTPUT, '')
