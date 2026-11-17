import { definePlugin } from '@noah/plugin-kit'
import { renderPanel } from './panel'

/** The official React DevTools (Components and Profiler) running inside noah. */
export const reactPlugin = definePlugin({
  id: 'react',
  name: 'React',
  render: renderPanel,
})

export default reactPlugin
