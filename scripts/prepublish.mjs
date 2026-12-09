// Copies LICENSE into every published package, and the README into @hinano/devtools, before publishing.
import { copyFileSync, globSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const repo = 'https://github.com/effx13/hinano/blob/main'
const raw = 'https://raw.githubusercontent.com/effx13/hinano/main'

for (const file of globSync('{packages,plugins}/*/package.json')) {
  const pkg = JSON.parse(readFileSync(file, 'utf8'))
  if (pkg.private) continue
  const dir = dirname(file)
  copyFileSync('LICENSE', join(dir, 'LICENSE'))
  if (pkg.name === '@hinano/devtools') {
    const readme = readFileSync('README.md', 'utf8')
      .replace(/\]\(\.\/([^)]+)\)/g, `](${repo}/$1)`)
      .replace(/src="\.\/([^"]+)"/g, `src="${raw}/$1"`)
    writeFileSync(join(dir, 'README.md'), readme)
  }
}
