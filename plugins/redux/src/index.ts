import { definePlugin } from '@noah/plugin-kit'

export const reduxPlugin = definePlugin({
  id: 'redux',
  name: 'Redux',
  render(container) {
    container.textContent = 'Redux devtools'
  },
})

export default reduxPlugin
