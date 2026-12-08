import { definePlugin } from '@hinano/plugin-kit'

const style = `
.hello { padding: 12px; display: grid; gap: 8px; font: 12px/1.5 var(--hinano-font-mono, monospace); }
.hello dt { color: var(--hinano-muted, #888); }
.hello dd { margin: 0 0 4px; word-break: break-all; }
.hello button { justify-self: start; }
`

function row(list: HTMLElement, label: string, value: string) {
  const dt = document.createElement('dt')
  const dd = document.createElement('dd')
  dt.textContent = label
  dd.textContent = value
  list.append(dt, dd)
}

export const helloPlugin = definePlugin({
  id: 'hello',
  name: 'Hello',
  render(container, { session, version }) {
    const root = document.createElement('div')
    root.className = 'hello'
    const css = document.createElement('style')
    css.textContent = style
    const list = document.createElement('dl')
    row(list, 'hinano', version)
    row(list, 'location', location.href)
    row(list, 'viewport', `${innerWidth}×${innerHeight} @${devicePixelRatio}x`)
    row(list, 'userAgent', navigator.userAgent)
    const button = document.createElement('button')
    button.textContent = 'Evaluate document.title via agent'
    const output = document.createElement('pre')
    button.addEventListener('click', async () => {
      const { result } = await session.send('Runtime.evaluate', { expression: 'document.title' })
      output.textContent = String(result.value)
    })
    root.append(css, list, button, output)
    container.append(root)
    return () => root.remove()
  },
})

export default helloPlugin
