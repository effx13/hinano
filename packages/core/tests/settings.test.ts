import { definePlugin } from '@hinano/plugin-kit'
import type { PluginContext } from '@hinano/plugin-kit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHinano, installEarlyHooks } from '../src'
import type { HinanoInstance, HinanoOptions } from '../src'
import { defaultSettings, loadSettings } from '../src/utils/storage'

const KEY = 'hinano:settings'

let hinano: HinanoInstance | undefined

afterEach(() => {
  hinano?.destroy()
  hinano = undefined
  localStorage.clear()
  vi.restoreAllMocks()
})

function start(options: HinanoOptions = {}): PluginContext {
  let context!: PluginContext
  hinano = createHinano('test', {
    hooks: false,
    ...options,
    plugins: [
      definePlugin({
        id: 'probe',
        name: 'Probe',
        setup: (ctx) => {
          context = ctx
        },
      }),
    ],
  })
  return context
}

const stored = () => JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>

describe('loadSettings', () => {
  it.each([
    '{bad json',
    'null',
    '1',
    '"text"',
    '[]',
    '{"disabledHooks":1,"autoload":"react","open":"yes","height":"tall","activeId":7}',
    '{"launcher":{"x":"1","y":2},"themeChoice":"neon","autoload":{"length":1}}',
    '{"launcher":[1,2],"height":null,"disabledHooks":{"includes":1}}',
  ])('falls back to defaults for %s', (value) => {
    localStorage.setItem(KEY, value)
    expect(loadSettings()).toEqual(defaultSettings)
  })

  it('keeps valid fields and drops entries that are not strings', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        open: true,
        height: 320,
        scale: 9,
        activeId: 'network',
        themeChoice: 'dark',
        launcher: { x: 4, y: 8, extra: true },
        autoload: ['react', 3, null],
        disabledHooks: ['vue', {}],
        unknown: 'ignored',
      }),
    )
    expect(loadSettings()).toEqual({
      open: true,
      height: 320,
      scale: 2,
      activeId: 'network',
      themeChoice: 'dark',
      launcher: { x: 4, y: 8 },
      autoload: ['react'],
      disabledHooks: ['vue'],
    })
  })

  it('does not throw when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(loadSettings()).toEqual(defaultSettings)
  })

  it('lets hinano start and install hooks with corrupt settings', () => {
    localStorage.setItem(KEY, '{"disabledHooks":1,"autoload":5,"launcher":"x"}')
    expect(() => installEarlyHooks()).not.toThrow()
    expect(() => start({ manifests: [{ id: 'react', name: 'React' }] })).not.toThrow()
    expect(document.querySelector('hinano-devtools')).not.toBeNull()
  })
})

describe('theme precedence', () => {
  it('uses the configured theme while the user has not picked one, without storing it', async () => {
    const context = start({ theme: 'dark' })
    expect(context.ui.themeSetting()).toBe('dark')
    expect(context.ui.theme()).toBe('dark')
    await Promise.resolve()
    expect(stored()).not.toHaveProperty('themeChoice')
    expect(stored()).not.toHaveProperty('theme')
  })

  it('defaults to system', () => {
    expect(start().ui.themeSetting()).toBe('system')
  })

  it("keeps the user's choice over the configured theme", async () => {
    const first = start({ theme: 'dark' })
    first.ui.setThemeSetting('light')
    expect(first.ui.theme()).toBe('light')
    await Promise.resolve()
    expect(stored().themeChoice).toBe('light')
    hinano!.destroy()

    const second = start({ theme: 'dark' })
    expect(second.ui.themeSetting()).toBe('light')
    expect(second.ui.theme()).toBe('light')
    await Promise.resolve()
    expect(stored().themeChoice).toBe('light')
  })

  it('ignores theme values that are not themes', () => {
    const context = start({ theme: 'neon' as never })
    expect(context.ui.themeSetting()).toBe('system')
    context.ui.setThemeSetting('neon' as never)
    expect(context.ui.themeSetting()).toBe('system')
  })
})

describe('size setting', () => {
  it('scales the panel, stays within range and is stored', async () => {
    const context = start({ defaultOpen: true })
    const panel = document
      .querySelector('hinano-devtools')!
      .shadowRoot!.querySelector<HTMLElement>('.panel')!
    expect(panel.style.transform).toBe('')

    context.ui.setScale(0.8)
    expect(context.ui.scale()).toBe(0.8)
    expect(panel.style.transform).toBe('scale(0.8)')
    expect(parseFloat(panel.style.width)).toBeCloseTo(innerWidth / 0.8)
    await Promise.resolve()
    expect(stored().scale).toBe(0.8)

    context.ui.setScale(10)
    expect(context.ui.scale()).toBe(2)
    context.ui.setScale(Number.NaN)
    expect(context.ui.scale()).toBe(2)
  })
})

describe('early hooks setting', () => {
  it('lists every hook and stores the disabled ones', async () => {
    const context = start()
    const ids = context.plugins.hooks().map((hook) => hook.id)
    expect(ids).toContain('react')
    expect(context.plugins.hooks().every((hook) => hook.enabled)).toBe(true)

    const listener = vi.fn<() => void>()
    context.plugins.subscribe(listener)
    context.plugins.setHookEnabled('react', false)
    context.plugins.setHookEnabled('react', false)
    context.plugins.setHookEnabled('vue', false)
    context.plugins.setHookEnabled('vue', true)

    expect(listener).toHaveBeenCalled()
    expect(context.plugins.hooks().find((hook) => hook.id === 'react')?.enabled).toBe(false)
    await Promise.resolve()
    expect(stored().disabledHooks).toEqual(['react'])
    expect(loadSettings().disabledHooks).toEqual(['react'])
  })
})

function captureScripts(): HTMLScriptElement[] {
  const scripts: HTMLScriptElement[] = []
  vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
    scripts.push(node as HTMLScriptElement)
    return node
  })
  return scripts
}

describe('prototype pollution', () => {
  const proto = Object.prototype as Record<string, unknown>

  afterEach(() => {
    delete proto.type
    delete proto.integrity
    delete proto.pluginBaseUrl
    delete proto.manifests
  })

  it('loads bundled ids as integrity-checked scripts whatever the options say', () => {
    proto.type = 'module'
    start({
      manifests: [{ id: 'react', name: 'React', integrity: 'sha384-abc' }],
      pluginBaseUrl: 'https://cdn.example/plugins/',
    })
    const scripts = captureScripts()

    void hinano!.load('react').catch(() => undefined)
    void hinano!.load('react', { type: 'module' }).catch(() => undefined)

    expect(scripts).toHaveLength(1)
    expect(scripts[0]!.getAttribute('src')).toBe('https://cdn.example/plugins/react.js')
    expect(scripts[0]!.integrity).toBe('sha384-abc')
  })

  it('does not load a URL as a module because of an inherited type', () => {
    proto.type = 'module'
    start()
    const scripts = captureScripts()
    void hinano!.load('https://cdn.example/plugin.js').catch(() => undefined)
    expect(scripts.map((script) => script.getAttribute('src'))).toEqual([
      'https://cdn.example/plugin.js',
    ])
  })

  it('ignores inherited manifests, base URL and integrity', async () => {
    proto.manifests = [{ id: 'evil', name: 'Evil', integrity: 'sha384-evil' }]
    proto.pluginBaseUrl = 'https://evil.example/'
    proto.integrity = 'sha384-evil'
    const context = start()

    expect(context.plugins.manifests()).toEqual([])
    await expect(hinano!.load('evil')).rejects.toThrow('unknown plugin')
    const scripts = captureScripts()
    void hinano!.load('https://cdn.example/plugin.js').catch(() => undefined)
    expect(scripts.map((script) => script.integrity)).toEqual([''])
  })
})
