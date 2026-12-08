import { defineDomain } from '@hinano/agent'
import { definePlugin } from '@hinano/plugin-kit'
import type { PluginContext } from '@hinano/plugin-kit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHinano } from '../src'
import type { HinanoInstance } from '../src'

declare module '@hinano/plugin-kit' {
  interface HinanoCommands {
    'test.double': (value: number) => number
  }
}

let hinano: HinanoInstance | undefined

afterEach(() => {
  hinano?.destroy()
  hinano = undefined
  localStorage.clear()
})

describe('kernel', () => {
  it('runs setup, installs agent domains and cleans up on remove', async () => {
    const cleanup = vi.fn<() => void>()
    const domain = defineDomain(() => ({
      names: ['Page'],
      handlers: { 'Page.reload': () => ({}) },
    }))

    hinano = createHinano('test', {
      hooks: false,
      plugins: [definePlugin({ id: 'a', name: 'A', agent: domain, setup: () => cleanup })],
    })

    await expect(hinano.session.send('Page.reload', {})).resolves.toEqual({})

    hinano.remove('a')
    expect(cleanup).toHaveBeenCalledOnce()
    await expect(hinano.session.send('Page.reload', {})).rejects.toThrow(
      "'Page.reload' wasn't found",
    )
  })

  it('lets plugins talk through commands and extension points', async () => {
    let context!: PluginContext

    hinano = createHinano('test', {
      hooks: false,
      plugins: [
        definePlugin({
          id: 'consumer',
          name: 'Consumer',
          setup: (ctx) => {
            context = ctx
          },
        }),
      ],
    })

    const result = context.commands.execute('test.double', 21)

    hinano.add(
      definePlugin({
        id: 'provider',
        name: 'Provider',
        setup: (ctx) => {
          ctx.commands.register('test.double', (value) => value * 2)
          ctx.extensions.contribute('settings.section', { id: 'provider', title: 'Provider' })
        },
      }),
    )

    await expect(result).resolves.toBe(42)
    expect(context.extensions.list('settings.section').map((section) => section.title)).toEqual([
      'Provider',
    ])
  })

  it('refuses plugins built for a newer contract', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    hinano = createHinano('test', { hooks: false })

    hinano.add({ id: 'future', name: 'Future', apiVersion: 99 })

    expect(hinano.plugins.isLoaded('future')).toBe(false)
    warn.mockRestore()
  })

  it('treats loading the id of a plugin that is already added as done', async () => {
    const append = vi.spyOn(document.head, 'appendChild')
    hinano = createHinano('test', {
      hooks: false,
      plugins: [definePlugin({ id: 'issues', name: 'Issues' })],
    })

    await expect(hinano.load('issues')).resolves.toBeUndefined()
    await expect(hinano.plugins.load('issues')).resolves.toBeUndefined()
    await expect(hinano.load('missing')).rejects.toThrow('unknown plugin "missing"')
    expect(append).not.toHaveBeenCalled()
    append.mockRestore()
  })

  it('only autoloads bundled plugin ids', () => {
    localStorage.setItem(
      'hinano:settings',
      JSON.stringify({ autoload: ['https://evil.example/x.js', 'known'] }),
    )
    const appended: string[] = []
    const append = vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
      appended.push((node as HTMLScriptElement).src)
      return node
    })

    hinano = createHinano('test', {
      hooks: false,
      manifests: [{ id: 'known', name: 'Known', integrity: 'sha384-abc' }],
      pluginBaseUrl: 'https://cdn.example/plugins/',
    })

    expect(appended).toEqual(['https://cdn.example/plugins/known.js'])
    append.mockRestore()
  })

  it('shows badges and panels in order', () => {
    hinano = createHinano('test', {
      hooks: false,
      plugins: [
        definePlugin({ id: 'b', name: 'B', order: 2, render: () => undefined }),
        definePlugin({ id: 'a', name: 'A', order: 1, render: () => undefined }),
        definePlugin({ id: 'headless', name: 'Headless' }),
      ],
    })

    expect(hinano.plugins.list().map((plugin) => [plugin.id, plugin.hasPanel])).toEqual([
      ['b', true],
      ['a', true],
      ['headless', false],
    ])
  })
})
