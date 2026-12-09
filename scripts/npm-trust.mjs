// node scripts/npm-trust.mjs [--dry-run]: makes release.yml of effx13/hinano the trusted publisher of every public package.
//
// Run it once after the first release, and again when a new package has had its first release: a
// package has to exist on npm before it can trust a workflow. It needs npm 11.15.0 or newer and an
// `npm login` session with two-factor authentication; npm asks for the second factor as it goes.
import { spawnSync } from 'node:child_process'
import { globSync, readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const dryRun = process.argv.includes('--dry-run')
const workflow = 'release.yml'
const repository = 'effx13/hinano'

// npm and pnpm are .cmd shims on Windows, which only a shell can start.
function spawn(command, args, options) {
  if (process.platform !== 'win32') return spawnSync(command, args, options)
  const line = [command, ...args].map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)).join(' ')
  return spawnSync(line, { ...options, shell: true })
}

const names = globSync('{packages,plugins}/*/package.json')
  .map((file) => JSON.parse(readFileSync(file, 'utf8')))
  .filter((pkg) => !pkg.private)
  .map((pkg) => pkg.name)
  .sort()

const version = spawn('npm', ['--version'], { encoding: 'utf8' }).stdout.trim()
const [major, minor] = version.split('.').map(Number)
const supported = major > 11 || (major === 11 && minor >= 15)

console.log(
  `Trusting .github/workflows/${workflow} of ${repository} to publish ${names.length} packages.`,
)
console.log(
  'Needs npm 11.15.0 or newer, `npm login` with two-factor authentication, and every package already on npm.\n',
)
if (!supported && !dryRun) {
  console.error(`Found npm ${version}. Update it first: npm install --global npm@latest`)
  process.exit(1)
}

const failed = []
for (const name of names) {
  const args = ['trust', 'github', name, '--file', workflow, '--repo', repository]
  args.push('--allow-publish', '--yes')
  console.log(`npm ${args.join(' ')}`)
  if (dryRun) continue
  if (spawn('npm', args, { stdio: 'inherit' }).status !== 0) failed.push(name)
  await sleep(2000)
}

if (failed.length > 0) {
  console.error(`\nFailed for ${failed.length} packages:\n${failed.join('\n')}`)
  process.exit(1)
}
if (dryRun) console.log('\nDry run: nothing was changed.')
