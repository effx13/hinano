import { describe, expect, it } from 'vitest'
import { previewDocument } from '../src/preview'

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')

const POLICY =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; form-action 'none'"

describe('previewDocument', () => {
  it('puts the policy first in head, before any content', () => {
    const html = previewDocument(
      '<!doctype html><html lang="en"><head><style>@import "https://evil.example/a.css";</style><title>T</title></head><body><img src="https://evil.example/pixel.png"><p>Hello</p></body></html>',
    )
    const doc = parse(html)
    const first = doc.head.firstElementChild!

    expect(html.startsWith('<!doctype html><html lang="en"><head><meta http-equiv=')).toBe(true)
    expect(first.getAttribute('http-equiv')).toBe('Content-Security-Policy')
    expect(first.getAttribute('content')).toBe(POLICY)
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('evil.example'))
    expect(doc.body.textContent).toContain('Hello')
  })

  it.each([
    '<meta http-equiv="refresh" content="0;url=https://evil.example/">',
    '<META HTTP-EQUIV=Refresh CONTENT="0; URL=https://evil.example/">',
    '<meta http-equiv="&#114;efresh" content="0;url=https://evil.example/">',
    '<p>text</p><meta http-equiv="refresh" content="1;https://evil.example/">',
    '<noscript><meta http-equiv="refresh" content="0;url=https://evil.example/"></noscript>',
    '<html><head><meta content="0;url=https://evil.example/" http-equiv="refresh"></head></html>',
  ])('removes the refresh in %s', (input) => {
    const doc = parse(previewDocument(input))
    const metas = [...doc.querySelectorAll('meta[http-equiv]')]
    expect(metas).toHaveLength(1)
    expect(metas[0]!.getAttribute('http-equiv')).toBe('Content-Security-Policy')
    expect(doc.documentElement.outerHTML).not.toContain('evil.example')
  })

  it('drops the response own policies and base, which could loosen or redirect the preview', () => {
    const doc = parse(
      previewDocument(
        '<head><meta http-equiv="Content-Security-Policy" content="default-src *"><base href="https://evil.example/"></head>',
      ),
    )
    expect(doc.querySelectorAll('meta[http-equiv]')).toHaveLength(1)
    expect(doc.querySelector('meta')!.getAttribute('content')).toBe(POLICY)
    expect(doc.querySelector('base')).toBeNull()
  })

  it('handles fragments, text and empty bodies', () => {
    for (const input of ['', 'plain text', '<p>fragment</p>', '<body><p>x']) {
      const html = previewDocument(input)
      expect(html.startsWith('<html><head><meta http-equiv="Content-Security-Policy"')).toBe(true)
    }
  })
})
