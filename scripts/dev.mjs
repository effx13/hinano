// pnpm dev [example...] [--no-watch] [--no-build]: build once, rebuild on change, and serve every
// example from one process. --no-watch builds once and skips the watcher; --no-build serves the
// existing build as it is (what `pnpm e2e` uses).
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { networkInterfaces } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const examplesDir = join(root, 'examples')
const distDir = join(root, 'packages/devtools/dist')
const argv = process.argv.slice(2)
const wanted = argv.filter((arg) => !arg.startsWith('--'))
const build = !argv.includes('--no-build')
const watch = build && !argv.includes('--no-watch')

const examples = readdirSync(examplesDir, { withFileTypes: true })
  .filter(
    (entry) => entry.isDirectory() && existsSync(join(examplesDir, entry.name, 'vite.config.ts')),
  )
  .map((entry) => entry.name)
  .filter((name) => wanted.length === 0 || wanted.includes(name))

if (examples.length === 0) {
  console.error(`No example matches ${wanted.join(', ')}`)
  process.exit(1)
}

const dim = (text) => `\x1b[2m${text}\x1b[22m`
const bold = (text) => `\x1b[1m${text}\x1b[22m`
const cyan = (text) => `\x1b[36m${text}\x1b[39m`

const children = new Set()
const servers = []

let closing = false
async function close(code = 0) {
  if (closing) return
  closing = true
  for (const child of children) {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'])
    else child.kill('SIGTERM')
  }
  await Promise.all(servers.map(({ server }) => server.close()))
  process.exit(code)
}

function turbo(args) {
  const child = spawn(`pnpm exec turbo ${args.join(' ')}`, {
    cwd: root,
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (chunk) => {
    for (const line of String(chunk).split('\n')) {
      if (/error|failed/i.test(line)) process.stdout.write(`${line}\n`)
    }
  })
  child.stderr.pipe(process.stderr)
  children.add(child)
  child.on('exit', () => children.delete(child))
  return child
}

const turboArgs = ['--filter=@hinano/devtools', '--output-logs=errors-only', '--log-prefix=task']

if (build) {
  console.log(dim('building packages…'))
  const started = Date.now()
  const firstBuild = await new Promise((done) =>
    turbo(['run', 'build:js-all', ...turboArgs]).on('exit', done),
  )
  if (firstBuild !== 0) process.exit(firstBuild ?? 1)
  console.log(dim(`built in ${((Date.now() - started) / 1000).toFixed(1)}s`))
} else if (!existsSync(join(distDir, 'hinano.js'))) {
  console.error('packages/devtools/dist is missing. Run `pnpm build` first.')
  process.exit(1)
}

if (watch) turbo(['watch', 'build:js-all', ...turboArgs])

const require = createRequire(join(examplesDir, examples[0], 'package.json'))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)

for (const name of examples) {
  const dir = join(examplesDir, name)
  const server = await createServer({
    root: dir,
    configFile: join(dir, 'vite.config.ts'),
    logLevel: 'warn',
    clearScreen: false,
    server: { host: true },
  })
  servers.push({ name, server })
  try {
    await server.listen()
  } catch (error) {
    console.error(`\n  ${name}: ${error.message}. Is another dev server still running?\n`)
    await close(1)
  }
  if (!watch) continue
  server.watcher.add(distDir)
  let timer
  server.watcher.on('change', (file) => {
    if (!resolve(file).startsWith(distDir)) return
    clearTimeout(timer)
    timer = setTimeout(() => server.ws.send({ type: 'full-reload', path: '*' }), 300)
  })
}

const PRIVATE = /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./
const addresses = Object.values(networkInterfaces())
  .flat()
  .filter((address) => address && address.family === 'IPv4' && !address.internal)
  .map((address) => address.address)
const lan = addresses.find((address) => PRIVATE.test(address)) ?? addresses[0]

const width = Math.max(...servers.map(({ name }) => name.length))
const mode = watch ? 'rebuilds on change and reloads open pages' : 'serves the current build'
console.log(`\n  ${bold('hinano dev')} ${dim(mode)}\n`)
for (const { name, server } of servers) {
  const port = server.config.server.port
  const network = lan ? dim(`  http://${lan}:${port}/`) : ''
  console.log(`  ${name.padEnd(width)}  ${cyan(`http://localhost:${port}/`)}${network}`)
}
console.log(
  dim(
    `\n  pnpm dev ${examples.length > 1 ? '<name>' : examples[0]} to serve only some examples, ctrl+c to stop\n`,
  ),
)

process.on('SIGINT', () => close())
process.on('SIGTERM', () => close())
