import { definePlugin } from '@noah/plugin-kit'

export const reactPlugin = definePlugin({
  id: 'react',
  name: 'React',
  render(container) {
    container.textContent = 'React devtools'
  },
})

export default reactPlugin
