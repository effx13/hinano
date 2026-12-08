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

const PANELS = ['elements', 'network', 'resources', 'sources', 'performance', 'issues', 'info']

interface SourceMap {
  sources: string[]
  ignoreList?: number[]
}

const mapNameOf = (code: string) => /\/\/# sourceMappingURL=(\S+)\s*$/.exec(code)?.[1]

const scripts = () => [
  ...readdirSync(dist).filter((name) => /^hinano.*\.js$/.test(name)),
  ...readdirSync(resolve(dist, 'plugins'))
    .filter((name) => name.endsWith('.js'))
    .map((name) => `plugins/${name}`),
]

beforeAll(() => {
  for (const file of ['hinano.js', 'hinano-ui.js', 'plugins']) {
    if (!existsSync(resolve(dist, file))) {
      throw new Error(`${resolve(dist, file)} is missing; build @hinano/devtools before testing it`)
    }
  }
})

describe('hinano.js', () => {
  let window: Window | undefined

  afterEach(async () => {
    await window?.happyDOM.close()
    window = undefined
  })

  it('defines window.Hinano when Object.prototype has an enumerable extra', () => {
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
      Hinano?: Record<string, unknown>
      eval(code: string): unknown
    }
    ;(realm.Object.prototype as Record<string, unknown>).polluted = 'x'
    expect(realm.eval('(() => { for (const key in {}) return key })()')).toBe('polluted')

    expect(() => realm.eval(`${read('hinano.js')}\n`)).not.toThrow()
    delete (realm.Object.prototype as Record<string, unknown>).polluted
    expect(Object.keys(realm.Hinano ?? {}).sort()).toEqual([
      'definePlugin',
      'destroy',
      'get',
      'init',
      'registerPlugin',
      'version',
    ])
    expect(typeof realm.Hinano!.init).toBe('function')
    expect(typeof realm.Hinano!.get).toBe('function')
    expect(realm.Hinano!.version).toMatch(/^\d+\.\d+\.\d+/)
  })

  const open = () => {
    window = new Window({
      url: 'https://example.com/',
      settings: {
        enableJavaScriptEvaluation: true,
        suppressInsecureJavaScriptEnvironmentWarning: true,
        disableJavaScriptFileLoading: true,
      },
    })
    return window as unknown as {
      Hinano?: { init(): Promise<unknown> }
      __HINANO_HOOKS__?: Record<string, unknown>
      localStorage: Storage
      console: Console
      eval(code: string): unknown
    }
  }

  it.each([
    '{"disabledHooks":1,"autoload":5,"launcher":"x"}',
    '{"disabledHooks":{"includes":true}}',
    'null',
    '[]',
    '{broken',
  ])('boots and installs hooks with %s in hinano:settings', (stored) => {
    const realm = open()
    realm.localStorage.setItem('hinano:settings', stored)

    expect(() => realm.eval(`${read('hinano.js')}\n`)).not.toThrow()
    expect(typeof realm.Hinano?.init).toBe('function')
    expect(realm.__HINANO_HOOKS__?.react).toBeDefined()
  })

  it('skips the hooks turned off in Settings', () => {
    const realm = open()
    realm.localStorage.setItem('hinano:settings', '{"disabledHooks":["react"]}')
    realm.eval(`${read('hinano.js')}\n`)
    expect(realm.__HINANO_HOOKS__?.react).toBeUndefined()
    expect(realm.__HINANO_HOOKS__?.vue).toBeDefined()
  })

  it('reports a version mismatch when hinano-ui.js cannot be loaded', async () => {
    const realm = open()
    const errors: unknown[][] = []
    realm.console.error = (...args: unknown[]) => void errors.push(args)
    realm.eval(`${read('hinano.js')}\n`)

    await expect(realm.Hinano!.init()).rejects.toThrow(/hinano-ui\.js.*version mismatch/)
    const reported = errors.filter(([tag]) => tag === '[hinano]')
    expect(reported).toHaveLength(1)
    expect(String(reported[0]![1])).toContain(
      `https://cdn.jsdelivr.net/npm/@hinano/devtools@${String((realm.Hinano as unknown as { version: string }).version)}/dist/hinano-ui.js`,
    )
  })
})

describe('hinano-ui.js', () => {
  it.each(PANELS)('loads the %s panel from a file whose hash it pins', (id) => {
    const ui = read('hinano-ui.js')
    expect(ui).toContain(`__HINANO_SHARED__.loadPanel(\`${id}\`)`)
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
  it('hide hinano from stack traces in hinano.js and hinano-ui.js', () => {
    const unignored = ['hinano.js', 'hinano-ui.js']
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
