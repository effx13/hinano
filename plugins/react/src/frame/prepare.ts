import { frameGlobals } from '@hinano/plugin-kit'

// Runs before the DevTools frontend is evaluated: its style-loader injects <style> tags at
// import time, and they need the page's CSP nonce.
const { nonce } = frameGlobals<{ nonce?: string }>()

if (nonce) {
  const create = document.createElement
  document.createElement = function (
    this: Document,
    tag: string,
    options?: ElementCreationOptions,
  ) {
    const element = create.call(this, tag, options)
    if (tag.toLowerCase() === 'style') element.setAttribute('nonce', nonce)
    return element
  } as typeof document.createElement
}

// Touch screens get DevTools' "comfortable" density, with rows tall enough to tap.
if (matchMedia('(pointer: coarse)').matches) {
  ;(globalThis as Record<string, unknown>).__HINANO_REACT_ROW_HEIGHT__ = '32px'
  try {
    const key = 'React::DevTools::displayDensity'
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify('comfortable'))
  } catch {}
}
