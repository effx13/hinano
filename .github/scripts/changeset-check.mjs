// Fails when a pull request changes a published package, or a private one that ships inside it, without adding a changeset.
import { execFileSync } from 'node:child_process'
import { appendFileSync, globSync, readFileSync } from 'node:fs'
import { dirname, sep } from 'node:path'

const base = process.argv[2] ?? 'origin/main'
const IGNORED = /(^|\/)(tests|e2e)\/|\.test\.[cm]?[jt]sx?$|(^|\/)CHANGELOG\.md$/

// Private packages that a published package takes in count as published too.
const packages = new Map(
  globSync('{packages,plugins}/*/package.json').map((file) => {
    const pkg = JSON.parse(readFileSync(file, 'utf8'))
    return [pkg.name, { ...pkg, dir: `${dirname(file).split(sep).join('/')}/` }]
  }),
)
const shipped = new Set([...packages.values()].filter((pkg) => !pkg.private))
for (const { dependencies, devDependencies } of shipped) {
  for (const name of Object.keys({ ...dependencies, ...devDependencies })) {
    if (packages.has(name) && name !== '@hinano/vite-config') shipped.add(packages.get(name))
  }
}
const shippedDirs = [...shipped].map(({ dir }) => dir)

const changes = execFileSync('git', ['diff', '--name-status', '--no-renames', base, 'HEAD'], {
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean)
  .map((line) => line.split('\t'))

const addsChangeset = changes.some(
  ([status, file]) =>
    status === 'A' && /^\.changeset\/[^/]+\.md$/.test(file) && !file.endsWith('/README.md'),
)
const changedPackages = [
  ...new Set(
    changes
      .map(([, file]) => file)
      .filter((file) => !IGNORED.test(file))
      .map((file) => shippedDirs.find((dir) => file.startsWith(dir)))
      .filter(Boolean),
  ),
]

if (changedPackages.length === 0 || addsChangeset) {
  console.log(
    changedPackages.length === 0
      ? 'No published package changed.'
      : 'Published packages changed and the pull request adds a changeset.',
  )
  process.exit(0)
}

const message = [
  'This pull request changes published packages but adds no changeset.',
  '',
  ...changedPackages.map((dir) => `- \`${dir}\``),
  '',
  'Run `pnpm changeset`, pick the published packages (`@hinano/devtools` for a panel or an internal package) and the bump type, and commit the generated `.changeset/*.md` file.',
  'If the change needs no release (tooling, internal refactor), run `pnpm changeset --empty` instead.',
].join('\n')

console.error(message)
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Changeset missing\n\n${message}\n`)
if (process.env.GITHUB_ACTIONS)
  console.log(
    '::error title=Changeset missing::Published packages changed but no changeset was added. Run `pnpm changeset` (or `pnpm changeset --empty`).',
  )
process.exit(1)
