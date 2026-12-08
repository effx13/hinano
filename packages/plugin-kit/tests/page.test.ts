import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  copyText,
  downloadText,
  h,
  TRUSTED_KEY,
  trustedHtml,
  trustedScript,
  trustedScriptUrl,
} from '../src'

const host = globalThis as unknown as Record<string, unknown>

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
  document.querySelectorAll('hinano-devtools').forEach((element) => element.remove())
  delete host[TRUSTED_KEY]
})

function watchPage() {
  const added: Node[] = []
  const observer = new MutationObserver((records) => {
    for (const record of records) added.push(...record.addedNodes)
  })
  observer.observe(document.documentElement, { childList: true, subtree: true })
  return {
    added,
    stop() {
      for (const record of observer.takeRecords()) added.push(...record.addedNodes)
      observer.disconnect()
    },
  }
}

const roots = () => {
  const shadow = document.querySelector('hinano-devtools')?.shadowRoot
  return shadow ? [shadow, document] : [document]
}

function mountHost(): ShadowRoot {
  const element = document.documentElement.appendChild(document.createElement('hinano-devtools'))
  return element.attachShadow({ mode: 'open' })
}

function withoutClipboard() {
  vi.stubGlobal('isSecureContext', false)
  const copied: string[] = []
  const where: Array<Node | null> = []
  ;(document as unknown as { execCommand: unknown }).execCommand = () => {
    const active = roots()
      .map((root) => root.querySelector('textarea'))
      .find((area) => area !== null)
    copied.push(active?.value ?? '')
    where.push(active?.parentNode ?? null)
    return true
  }
  return { copied, where }
}

describe('copyText fallback', () => {
  it('puts the textarea in the devtools shadow root, never in the page', async () => {
    const shadow = mountHost()
    const { copied, where } = withoutClipboard()
    const page = watchPage()

    await expect(copyText('hello')).resolves.toBe(true)
    page.stop()

    expect(copied).toEqual(['hello'])
    expect(where).toEqual([shadow])
    expect(page.added).toEqual([])
    expect(shadow.querySelector('textarea')).toBeNull()
  })

  it('uses the root it is given', async () => {
    mountHost()
    const other = document.body.appendChild(document.createElement('div')).attachShadow({
      mode: 'open',
    })
    withoutClipboard()
    const found: boolean[] = []
    ;(document as unknown as { execCommand: unknown }).execCommand = () => {
      found.push(!!other.querySelector('textarea'))
      return true
    }
    await expect(copyText('hello', other)).resolves.toBe(true)
    expect(found).toEqual([true])
    expect(other.querySelector('textarea')).toBeNull()
  })

  it('cleans up when copying fails', async () => {
    ;(document as unknown as { execCommand: unknown }).execCommand = () => {
      throw new Error('denied')
    }
    vi.stubGlobal('isSecureContext', false)

    await expect(copyText('hello')).resolves.toBe(false)
    expect(document.querySelector('textarea')).toBeNull()
  })
})

describe('downloadText', () => {
  it('clicks a link that is never attached to the page', () => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }),
    )
    const pageClicks = vi.fn<() => void>()
    document.addEventListener('click', pageClicks, true)
    const clicked: HTMLAnchorElement[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this)
    })
    const page = watchPage()

    downloadText('log.txt', 'hello')
    page.stop()
    document.removeEventListener('click', pageClicks, true)

    expect(clicked).toHaveLength(1)
    expect(clicked[0]!.download).toBe('log.txt')
    expect(clicked[0]!.isConnected).toBe(false)
    expect(page.added).toEqual([])
    expect(pageClicks).not.toHaveBeenCalled()
  })
})

describe('h', () => {
  it('applies string styles through cssText', () => {
    const cssText = vi.spyOn(CSSStyleDeclaration.prototype, 'cssText', 'set')
    const el = h('div', { style: 'color: red; padding: 4px' })
    expect(cssText).toHaveBeenCalledWith('color: red; padding: 4px')
    expect(el.style.color).toBe('red')
    expect(el.style.padding).toBe('4px')
  })
})

describe('trusted types', () => {
  it('returns plain strings where Trusted Types do not exist', () => {
    expect(trustedScriptUrl('https://example.com/a.js')).toBe('https://example.com/a.js')
    expect(trustedHtml('<p>x</p>')).toBe('<p>x</p>')
    expect(trustedScript('let a = 1')).toBe('let a = 1')
  })

  it('creates one policy named hinano and reuses it', () => {
    type Rules = Record<string, (value: string) => string>
    const createPolicy = vi.fn<(name: string, rules: Rules) => Record<string, unknown>>(
      (name, rules) => ({
        createHTML: (value: string) => ({ trusted: rules.createHTML!(value), name }),
        createScript: (value: string) => ({ trusted: rules.createScript!(value), name }),
        createScriptURL: (value: string) => ({ trusted: rules.createScriptURL!(value), name }),
      }),
    )
    vi.stubGlobal('trustedTypes', { createPolicy })

    expect(trustedScriptUrl('https://example.com/a.js')).toEqual({
      trusted: 'https://example.com/a.js',
      name: 'hinano',
    })
    expect(trustedHtml('<p>x</p>')).toEqual({ trusted: '<p>x</p>', name: 'hinano' })
    expect(trustedScript('let a = 1')).toEqual({ trusted: 'let a = 1', name: 'hinano' })
    expect(createPolicy).toHaveBeenCalledOnce()
  })

  it('falls back to strings when the page does not allow the policy', () => {
    vi.stubGlobal('trustedTypes', {
      createPolicy() {
        throw new TypeError('Policy "hinano" disallowed')
      },
    })
    expect(trustedScriptUrl('https://example.com/a.js')).toBe('https://example.com/a.js')
  })
})
