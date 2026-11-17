import { definePlugin } from '@noah/plugin-kit'

export const graphqlPlugin = definePlugin({
  id: 'graphql',
  name: 'GraphQL',
  render(container) {
    container.textContent = 'GraphQL devtools'
  },
})

export default graphqlPlugin
