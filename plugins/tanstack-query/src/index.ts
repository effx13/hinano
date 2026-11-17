import { definePlugin } from '@noah/plugin-kit'

export const tanstackQueryPlugin = definePlugin({
  id: 'tanstack-query',
  name: 'TanStack Query',
  render(container) {
    container.textContent = 'TanStack Query devtools'
  },
})

export default tanstackQueryPlugin
