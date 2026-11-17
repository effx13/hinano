export function loadScript(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = url
    script.async = true
    script.addEventListener('load', () => {
      script.remove()
      resolve()
    })
    script.addEventListener('error', () => {
      script.remove()
      reject(new Error(`Failed to load ${url}`))
    })
    ;(document.head || document.documentElement).appendChild(script)
  })
}

export function importModule(url: string): Promise<Record<string, unknown>> {
  return import(/* @vite-ignore */ url)
}

export function isUrl(value: string): boolean {
  return (
    /^(?:[a-z][a-z\d+.-]*:|\/|\.\.?\/)/i.test(value) ||
    value.endsWith('.js') ||
    value.endsWith('.mjs')
  )
}

export function scriptBase(script: HTMLOrSVGScriptElement | null): string | undefined {
  const src = script && 'src' in script ? script.src : ''
  return src ? src.slice(0, src.lastIndexOf('/') + 1) : undefined
}
