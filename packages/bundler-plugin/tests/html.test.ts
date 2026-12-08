import { describe, expect, it } from 'vitest'
import { MARKER, canInject, injectIntoHtml, scriptAttributes, scriptTag } from '../src/html'
import { resolveOptions } from '../src/options'

const tag = scriptTag(scriptAttributes(resolveOptions(), '/__hinano/hinano.js'))

describe('html injection', () => {
  it('puts the tag first in head', () => {
    const html = '<!doctype html><html><head lang="x"><script src="/app.js"></script></head></html>'
    const out = injectIntoHtml(html, tag)
    expect(out).toContain(`<head lang="x">${tag}<script src="/app.js">`)
  })

  it('does not match <header>', () => {
    const out = injectIntoHtml('<html><body><header></header></body></html>', tag)
    expect(out.startsWith(`<html>${tag}`)).toBe(true)
  })

  it('is idempotent', () => {
    const once = injectIntoHtml('<head></head>', tag)
    expect(injectIntoHtml(once, tag)).toBe(once)
    expect(once).toContain(MARKER)
  })

  it('renders options as data attributes', () => {
    const attributes = scriptAttributes(
      resolveOptions({
        plugins: ['react', 'tanstack-query'],
        open: true,
        theme: 'dark',
        hooks: false,
        nonce: 'n"1',
      }),
      'https://cdn.example/hinano.js',
    )
    const rendered = scriptTag(attributes)
    expect(rendered).toContain('data-plugins="react,tanstack-query"')
    expect(rendered).toContain('data-open="true"')
    expect(rendered).toContain('data-theme="dark"')
    expect(rendered).toContain('data-hooks="false"')
    expect(rendered).toContain('nonce="n&quot;1"')
    expect(rendered).toContain('crossorigin="anonymous"')
  })

  it('waits for the tag after <head> before injecting into a stream', () => {
    expect(canInject('<!doctype html><html lang="en">')).toBe(false)
    expect(canInject('<html><head')).toBe(false)
    expect(canInject('<html><head>\n  ')).toBe(false)
    expect(canInject('<html><head>\n  <script src="/x.js" data-hinano-injected')).toBe(false)
    expect(canInject('<html><head><script src="/x.js" data-hinano-injected>')).toBe(true)
    expect(canInject('<html><head></head>')).toBe(true)
    expect(canInject('<html><body>')).toBe(true)
  })
})
