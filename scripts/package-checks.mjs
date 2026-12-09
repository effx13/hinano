// Runs publint on every published package and Are the Types Wrong on the ones that ship CommonJS and ESM types.
// Needs a build first.
import { spawnSync } from 'node:child_process'
import { globSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'

const dualFormat = ['packages/bundler-plugin']

const published = globSync('{packages,plugins}/*/package.json')
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => !JSON.parse(readFileSync(file, 'utf8')).private)
  .map((file) => dirname(file))
  .sort()

// pnpm is a .cmd shim on Windows, which only a shell can start.
function spawn(command, args, options) {
  if (process.platform !== 'win32') return spawnSync(command, args, options)
  const line = [command, ...args].map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)).join(' ')
  return spawnSync(line, { ...options, shell: true })
}

function run(args) {
  console.log(`\n> pnpm ${args.join(' ')}`)
  return spawn('pnpm', args, { stdio: 'inherit' }).status === 0
}

const failed = [
  ...published.filter((dir) => !run(['exec', 'publint', 'run', dir, '--strict'])),
  ...dualFormat.filter((dir) => !run(['exec', 'attw', '--pack', dir])),
]

if (failed.length > 0) {
  console.error(`\nPackage checks failed: ${[...new Set(failed)].join(', ')}`)
  process.exit(1)
}
console.log(`\nPackage checks passed for ${published.length} packages.`)
