// node scripts/github-release.mjs [--dry-run]: creates one GitHub release, tagged v<version>, for all packages.
//
// Every package has the same version. The notes merge the changelog entries of all packages, without
// the dependency bumps. Does nothing when the release already exists.
import { spawnSync } from 'node:child_process'
import { appendFileSync, globSync, readFileSync } from 'node:fs'
import { EOL } from 'node:os'

const dryRun = process.argv.includes('--dry-run')
const { version } = JSON.parse(readFileSync('packages/devtools/package.json', 'utf8'))
const tag = `v${version}`
const headings = ['Major Changes', 'Minor Changes', 'Patch Changes']

function entryOf(changelog) {
  const sections = changelog.replaceAll('\r\n', '\n').split(/^## /m)
  return sections.find((section) => section.split('\n', 1)[0].trim() === version) ?? ''
}

const changes = new Map(headings.map((heading) => [heading, new Set()]))
for (const file of globSync('{packages,plugins}/*/CHANGELOG.md').sort()) {
  for (const section of entryOf(readFileSync(file, 'utf8')).split(/^### /m)) {
    const heading = headings.find((name) => section.startsWith(`${name}\n`))
    if (!heading) continue
    for (const item of section.slice(heading.length).split(/^- /m).slice(1)) {
      if (!item.startsWith('Updated dependencies')) changes.get(heading).add(item.trim())
    }
  }
}

const notes = [...changes]
  .filter(([, items]) => items.size > 0)
  .map(([heading, items]) => `## ${heading}\n\n${[...items].map((item) => `- ${item}`).join('\n')}`)
  .join('\n\n')

if (dryRun) {
  console.log(`${tag}\n\n${notes}`)
  process.exit(0)
}

const existing = spawnSync('gh', ['release', 'view', tag], { encoding: 'utf8' })
if (existing.status === 0) {
  console.log(`skip ${tag} (already released)`)
  process.exit(0)
}
if (!/release not found/.test(existing.stderr)) throw new Error(existing.stderr)

const args = ['release', 'create', tag, '--title', `Hinano ${version}`, '--notes-file', '-']
if (process.env.GITHUB_SHA) args.push('--target', process.env.GITHUB_SHA)
if (version.includes('-')) args.push('--prerelease')
const created = spawnSync('gh', args, { input: notes, stdio: ['pipe', 'inherit', 'inherit'] })
if (created.status !== 0) process.exit(created.status ?? 1)

// release.yml deploys the docs when this is set.
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `released=true${EOL}`)
