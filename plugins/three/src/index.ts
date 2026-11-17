import { definePlugin } from '@noah/plugin-kit'

export const threePlugin = definePlugin({
  id: 'three',
  name: 'Three.js',
  render(container) {
    container.textContent = 'Three.js devtools'
  },
})

export default threePlugin
