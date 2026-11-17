import { definePlugin } from '@noah/plugin-kit'

export const vuePlugin = definePlugin({
  id: 'vue',
  name: 'Vue',
  render(container) {
    container.textContent = 'Vue devtools'
  },
})

export default vuePlugin
