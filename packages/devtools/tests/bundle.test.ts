import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Window } from 'happy-dom'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = resolve(root, 'dist')
const read = (path: string) => readFileSync(resolve(dist, path), 'utf8')
const sri = (path: string) =>
  `sha384-${createHash('sha384')
    .update(readFileSync(resolve(dist, path)))
    .digest('base64')}`

const PANELS = ['elements', 'network', 'resources', 'sources', 'info']

interface SourceMap {
  sources: string[]
  ignoreList?: number[]
}

const mapNameOf = (code: string) => /\/\/# sourceMappingURL=(\S+)\s*$/.exec(code)?.[1]

const scripts = () => [
  ...readdirSync(dist).filter((name) => /^noah.*\.js$/.test(name)),
  ...readdirSync(resolve(dist, 'plugins'))
    .filter((name) => name.endsWith('.js'))
    .map((name) => `plugins/${name}`),
]

beforeAll(() => {
  for (const file of ['noah.js', 'noah-ui.js', 'plugins']) {
    if (!existsSync(resolve(dist, file))) {
      throw new Error(`${resolve(dist, file)} is missing; build @noah/devtools before testing it`)
    }
  }
})

describe('noah.js', () => {
  let window: Window | undefined

  afterEach(async () => {
    await window?.happyDOM.close()
    window = undefined
  })

  it('defines window.Noah when Object.prototype has an enumerable extra', () => {
    window = new Window({
      url: 'https://example.com/',
      settings: {
        enableJavaScriptEvaluation: true,
        suppressInsecureJavaScriptEnvironmentWarning: true,
        disableJavaScriptFileLoading: true,
      },
    })
    const realm = window as unknown as {
      Object: ObjectConstructor
      Noah?: Record<string, unknown>
      eval(code: string): unknown
    }
    ;(realm.Object.prototype as Record<string, unknown>).polluted = 'x'
    expect(realm.eval('(() => { for (const key in {}) return key })()')).toBe('polluted')

    expect(() => realm.eval(`${read('noah.js')}\n`)).not.toThrow()
    delete (realm.Object.prototype as Record<string, unknown>).polluted
    expect(Object.keys(realm.Noah ?? {}).sort()).toEqual([
      'definePlugin',
      'destroy',
      'get',
      'init',
      'registerPlugin',
      'version',
    ])
    expect(typeof realm.Noah!.init).toBe('function')
    expect(typeof realm.Noah!.get).toBe('function')
    expect(realm.Noah!.version).toMatch(/^\d+\.\d+\.\d+/)
  })
})

describe('noah-ui.js', () => {
  it.each(PANELS)('loads the %s panel from a file whose hash it pins', (id) => {
    const ui = read('noah-ui.js')
    expect(ui).toContain(`__NOAH_SHARED__.loadPanel(\`${id}\`)`)
    const panel = `plugins/${id}.panel.js`
    expect(existsSync(resolve(dist, panel))).toBe(true)
    expect(ui).toContain(sri(panel))
  })
})

const ignoredCount = (path: string) => {
  const map = JSON.parse(readFileSync(path, 'utf8')) as SourceMap
  return map.sources.length > 0 ? (map.ignoreList?.length ?? 0) : -1
}

const mapOf = (name: string) => {
  const mapName = mapNameOf(read(name))
  if (!mapName) throw new Error(`${name} has no sourceMappingURL`)
  return mapName
}

describe('source maps', () => {
  it('hide noah from stack traces in noah.js and noah-ui.js', () => {
    const unignored = ['noah.js', 'noah-ui.js']
      .map((name) => resolve(dist, mapOf(name)))
      .filter((path) => ignoredCount(path) <= 0)
    expect(unignored).toEqual([])
  })

  it('are published next to every script that links one, and ignore their sources', () => {
    expect(scripts().filter((name) => name.startsWith('plugins/')).length).toBeGreaterThan(
      PANELS.length,
    )
    const maps = scripts().map((name) => resolve(dirname(resolve(dist, name)), mapOf(name)))
    expect(maps.filter((path) => !existsSync(path))).toEqual([])
    expect(maps.filter((path) => ignoredCount(path) <= 0)).toEqual([])
  })
})
