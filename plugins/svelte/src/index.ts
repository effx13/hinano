import { definePlugin } from '@noah/plugin-kit'

export const sveltePlugin = definePlugin({
  id: 'svelte',
  name: 'Svelte',
  render(container) {
    container.textContent = 'Svelte devtools'
  },
})

export default sveltePlugin
