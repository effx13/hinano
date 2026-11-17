import { definePlugin } from '@noah/plugin-kit'

export const tanstackRouterPlugin = definePlugin({
  id: 'tanstack-router',
  name: 'TanStack Router',
  render(container) {
    container.textContent = 'TanStack Router devtools'
  },
})

export default tanstackRouterPlugin
