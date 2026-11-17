import { definePlugin } from '@noah/plugin-kit'

export const solidPlugin = definePlugin({
  id: 'solid',
  name: 'Solid',
  render(container) {
    container.textContent = 'Solid devtools'
  },
})

export default solidPlugin
