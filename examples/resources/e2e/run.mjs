import { launch } from './cdp.mjs'
import { testInfo } from './info.mjs'
import { testStorage } from './storage.mjs'
import { testDatabases } from './databases.mjs'
import { testSources } from './sources.mjs'

const suites = {
  info: testInfo,
  storage: testStorage,
  databases: testDatabases,
  sources: testSources,
}
const only = process.argv.slice(2)
const page = await launch()

try {
  for (const [name, run] of Object.entries(suites)) {
    if (only.length && !only.includes(name)) continue
    console.log(`\n# ${name}`)
    await page.open('/')
    await page.waitFor('window.seeded', 10_000)
    await run(page)
  }
} catch (error) {
  console.error(error)
  page.failures.push(String(error))
} finally {
  page.close()
}

console.log(page.failures.length ? `\n${page.failures.length} failed` : '\nall passed')
process.exit(page.failures.length ? 1 : 0)
