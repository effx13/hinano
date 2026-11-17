import { definePlugin } from '@noah/plugin-kit'

export const preactPlugin = definePlugin({
  id: 'preact',
  name: 'Preact',
  render(container) {
    container.textContent = 'Preact devtools'
  },
})

export default preactPlugin
