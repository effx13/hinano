import { definePlugin } from '@noah/plugin-kit'

export const angularPlugin = definePlugin({
  id: 'angular',
  name: 'Angular',
  render(container) {
    container.textContent = 'Angular devtools'
  },
})

export default angularPlugin
