import { describe, expect, it } from 'vitest'
import { resolveBase } from '../src/base'

const VERSION = '1.2.3'

describe('resolveBase', () => {
  it.each([
    [
      'https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js',
      'https://cdn.jsdelivr.net/npm/@hinano/devtools@1.2.3/dist/',
    ],
    [
      'https://cdn.jsdelivr.net/npm/@hinano/devtools@latest/dist/hinano.js',
      'https://cdn.jsdelivr.net/npm/@hinano/devtools@1.2.3/dist/',
    ],
    [
      'https://cdn.jsdelivr.net/npm/@hinano/devtools/dist/hinano.js',
      'https://cdn.jsdelivr.net/npm/@hinano/devtools@1.2.3/dist/',
    ],
    [
      'https://cdn.jsdelivr.net/npm/@hinano/devtools',
      'https://cdn.jsdelivr.net/npm/@hinano/devtools@1.2.3/dist/',
    ],
    [
      'https://cdn.jsdelivr.net/npm/@hinano/devtools@1',
      'https://cdn.jsdelivr.net/npm/@hinano/devtools@1.2.3/dist/',
    ],
    [
      'https://unpkg.com/@hinano/devtools@^1.0.0/dist/hinano.js',
      'https://unpkg.com/@hinano/devtools@1.2.3/dist/',
    ],
    ['https://unpkg.com/@hinano/devtools', 'https://unpkg.com/@hinano/devtools@1.2.3/dist/'],
    [
      'https://unpkg.com/@hinano/devtools@1.2.3/dist/hinano.js?module#x',
      'https://unpkg.com/@hinano/devtools@1.2.3/dist/',
    ],
    [
      'https://esm.sh/v135/@hinano/devtools@1/dist/hinano.js',
      'https://esm.sh/v135/@hinano/devtools@1.2.3/dist/',
    ],
    [
      'https://cdn.jsdelivr.net/npm/@hinano/devtools@2.0.0/dist/hinano.js',
      'https://cdn.jsdelivr.net/npm/@hinano/devtools@1.2.3/dist/',
    ],
    ['', 'https://cdn.jsdelivr.net/npm/@hinano/devtools@1.2.3/dist/'],
  ])('pins %s', (src, base) => {
    expect(resolveBase(src, VERSION)).toBe(base)
  })

  it.each([
    ['https://example.com/__hinano/hinano.js', 'https://example.com/__hinano/'],
    ['https://example.com/assets/hinano.js?v=@hinano/devtools@1/x', 'https://example.com/assets/'],
    [
      'http://localhost:5173/node_modules/@hinano/devtools/dist/hinano.js',
      'http://localhost:5173/node_modules/@hinano/devtools/dist/',
    ],
    [
      'https://example.com/vendor/@hinano/devtools/dist/hinano.js',
      'https://example.com/vendor/@hinano/devtools/dist/',
    ],
    [
      'http://localhost:8080/@hinano/devtools/dist/hinano.js',
      'http://localhost:8080/@hinano/devtools/dist/',
    ],
    [
      'https://example.com/vendor/@hinano/devtools@stable/hinano.js',
      'https://example.com/vendor/@hinano/devtools@stable/',
    ],
    [
      'https://example.com/@hinano/devtools-fork/hinano.js',
      'https://example.com/@hinano/devtools-fork/',
    ],
  ])('leaves %s alone', (src, base) => {
    expect(resolveBase(src, VERSION)).toBe(base)
  })
})
