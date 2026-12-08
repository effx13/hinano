import { afterEach, describe, expect, it, vi } from 'vitest'
import { isOwnNode, isOwnShift, isOwnSource } from '../src/own'

const rect = { left: 10, top: 20, width: 100, height: 40 } as DOMRectReadOnly

function mountHost() {
  const host = document.createElement('hinano-devtools')
  const inner = document.createElement('button')
  host.attachShadow({ mode: 'open' }).append(inner)
  document.documentElement.append(host)
  return { host, inner }
}

describe('isOwnNode', () => {
  afterEach(() => document.querySelector('hinano-devtools')?.remove())

  it('recognises the host and nodes inside its shadow root', () => {
    const { host, inner } = mountHost()
    expect(isOwnNode(host)).toBe(true)
    expect(isOwnNode(inner)).toBe(true)
    expect(isOwnNode(inner.ownerDocument.createTextNode('x'))).toBe(false)
  })

  it('leaves page nodes and missing nodes alone', () => {
    expect(isOwnNode(document.body)).toBe(false)
    expect(isOwnNode(null)).toBe(false)
    expect(isOwnNode(undefined)).toBe(false)
  })
})

describe('isOwnShift', () => {
  afterEach(() => {
    document.querySelector('hinano-devtools')?.remove()
    vi.restoreAllMocks()
  })

  it('judges exposed nodes by where they are', () => {
    const { host } = mountHost()
    expect(isOwnSource({ node: host, currentRect: rect }, document)).toBe(true)
    expect(isOwnSource({ node: document.body, currentRect: rect }, document)).toBe(false)
    expect(
      isOwnShift(
        {
          sources: [
            { node: host, currentRect: rect },
            { node: document.body, currentRect: rect },
          ],
        },
        document,
      ),
    ).toBe(false)
  })

  it('hit-tests regions whose node the browser hides', () => {
    const { host } = mountHost()
    const doc = { elementFromPoint: vi.fn<(x: number, y: number) => Element | null>(() => host) }
    expect(isOwnShift({ sources: [{ node: null, currentRect: rect }] }, doc as never)).toBe(true)
    expect(doc.elementFromPoint).toHaveBeenCalledWith(60, 40)

    doc.elementFromPoint.mockReturnValue(document.body)
    expect(isOwnShift({ sources: [{ node: null, currentRect: rect }] }, doc as never)).toBe(false)
    doc.elementFromPoint.mockReturnValue(null)
    expect(isOwnShift({ sources: [{ node: null, currentRect: rect }] }, doc as never)).toBe(false)
  })

  it('counts shifts without sources as the page’s', () => {
    expect(isOwnShift({}, document)).toBe(false)
    expect(isOwnShift({ sources: [] }, document)).toBe(false)
  })
})
